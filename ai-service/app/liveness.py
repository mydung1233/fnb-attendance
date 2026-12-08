"""Short-lived liveness challenges owned by the single enrollment API process."""

import hashlib
import math
import secrets
import time
from dataclasses import dataclass
from threading import Lock
from uuid import UUID, uuid4

from .face_service import VerificationError

TTL_SECONDS = 90
FRAME_COUNT = 5
MAX_FRAME_BYTES = 3 * 1024 * 1024


class ChallengeError(Exception):
    def __init__(self, status: int, code: str):
        super().__init__(code)
        self.status = status
        self.code = code


@dataclass
class Challenge:
    id: str
    schedule: UUID
    action: str
    revision: int
    poses: tuple[str, ...]
    deadline: float
    consumed: bool = False
    attendance_attempt: tuple[UUID, bytes] | None = None
    verified_until: float = 0


class ChallengeBook:
    def __init__(self, clock=time.monotonic):
        self.clock = clock
        self.lock = Lock()
        self.challenges: dict[UUID, Challenge] = {}
        self.recent_frames: dict[tuple[UUID, bytes], float] = {}

    def issue(self, actor: UUID, schedule: UUID, action: str, revision: int, attendance=False) -> Challenge:
        first, second = secrets.choice((("LEFT", "RIGHT"), ("RIGHT", "LEFT")))
        with self.lock:
            now = self.clock()
            self.challenges = {uid: item for uid, item in self.challenges.items() if item.deadline > now}
            if actor not in self.challenges and len(self.challenges) >= 256:
                raise ChallengeError(503, "liveness_busy")
            challenge = Challenge(secrets.token_urlsafe(24), schedule, action, revision,
                                  ("STRAIGHT", first, "STRAIGHT", second, "STRAIGHT"), now + TTL_SECONDS,
                                  attendance_attempt=(uuid4(), secrets.token_bytes(32)) if attendance else None)
            self.challenges[actor] = challenge
            return challenge

    def consume(self, actor: UUID, schedule: UUID, action: str, challenge_id: str, revision: int,
                attendance=False) -> Challenge:
        with self.lock:
            challenge = self.challenges.get(actor)
            if (challenge is None or challenge.id != challenge_id or challenge.schedule != schedule
                    or challenge.action != action or challenge.revision != revision or challenge.consumed
                    or attendance != (challenge.attendance_attempt is not None)):
                raise ChallengeError(409, "challenge_unavailable")
            self.check_deadline(challenge)
            challenge.consumed = True
            return challenge

    def check_deadline(self, challenge: Challenge):
        if self.clock() >= challenge.deadline:
            raise ChallengeError(410, "challenge_expired")

    def confirm(self, actor: UUID, challenge: Challenge):
        with self.lock:
            self.check_deadline(challenge)
            if self.challenges.get(actor) is not challenge:
                raise ChallengeError(409, "challenge_unavailable")
            if challenge.attendance_attempt:
                challenge.verified_until = self.clock() + 45
                challenge.deadline = challenge.verified_until

    def verified_attendance(self, actor: UUID, schedule: UUID, action: str, challenge_id: str,
                            revision: int) -> Challenge:
        with self.lock:
            item = self.challenges.get(actor)
            if (item is None or item.id != challenge_id or item.schedule != schedule or item.action != action
                    or item.revision != revision or item.attendance_attempt is None or item.verified_until == 0):
                raise ChallengeError(409, "challenge_unavailable")
            self.check_deadline(item)
            return item

    def confirm_for_submit(self, actor: UUID, challenge: Challenge):
        self.verified_attendance(actor, challenge.schedule, challenge.action, challenge.id, challenge.revision)

    def reserve_frames(self, actor: UUID, challenge: Challenge, frames: list[bytes]):
        keys = {(actor, hashlib.sha256(frame).digest()) for frame in frames}
        if len(keys) != FRAME_COUNT:
            raise ChallengeError(422, "frames_repeated")
        with self.lock:
            self.check_deadline(challenge)
            now = self.clock()
            self.recent_frames = {key: end for key, end in self.recent_frames.items() if end > now}
            if keys.intersection(self.recent_frames):
                raise ChallengeError(422, "frames_repeated")
            if len(self.recent_frames) + len(keys) > 1280:
                raise ChallengeError(503, "liveness_busy")
            self.recent_frames.update(dict.fromkeys(keys, now + TTL_SECONDS * 2))


def nose_offset(landmarks) -> float:
    """Roll-invariant nose displacement along the eye axis, in eye distances."""
    ax, ay, bx, by, nx, ny = map(float, landmarks[:6])
    if ax > bx:
        ax, ay, bx, by = bx, by, ax, ay
    dx, dy = bx - ax, by - ay
    span = dx * dx + dy * dy
    if not math.isfinite(span) or span < 20 ** 2 or abs(dy) > dx * 0.55:
        raise VerificationError("pose_unclear")
    offset = ((nx - (ax + bx) / 2) * dx + (ny - (ay + by) / 2) * dy) / span
    if not math.isfinite(offset):
        raise VerificationError("pose_unclear")
    return offset


def check_pose(pose: str, offset: float, baseline: float) -> None:
    # For unmirrored input, the subject's anatomical left is image-right.
    if pose == "STRAIGHT":
        ok = abs(offset) <= 0.16 and abs(offset - baseline) <= 0.13
    elif pose == "LEFT":
        ok = offset >= 0.12 and offset - baseline >= 0.16
    else:
        ok = offset <= -0.12 and offset - baseline <= -0.16
    if not ok:
        raise VerificationError("movement_mismatch")
