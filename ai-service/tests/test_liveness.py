import asyncio
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import Mock
from uuid import UUID

import pytest
from httpx import ASGITransport, AsyncClient

from app.enrollment import CONSENT_VERSION, create_enrollment_app
from app.face_service import VerificationError
from app.liveness import ChallengeBook, ChallengeError, check_pose, nose_offset

ACTOR = UUID(int=1)
SCHEDULE = UUID(int=2)
PATH = f"/face-liveness/{SCHEDULE}/CHECK_IN"


def test_only_one_concurrent_submission_can_consume_a_challenge():
    book = ChallengeBook()
    issued = book.issue(ACTOR, SCHEDULE, "CHECK_IN", 0)

    def use():
        try:
            book.consume(ACTOR, SCHEDULE, "CHECK_IN", issued.id, 0)
            return True
        except ChallengeError:
            return False

    with ThreadPoolExecutor(max_workers=8) as pool:
        assert sum(pool.map(lambda _: use(), range(8))) == 1


def test_expiration_and_scope_are_enforced():
    now = [0]
    book = ChallengeBook(lambda: now[0])
    challenge = book.issue(ACTOR, SCHEDULE, "CHECK_IN", 0)
    for actor, schedule, action, revision in (
        (UUID(int=3), SCHEDULE, "CHECK_IN", 0), (ACTOR, UUID(int=4), "CHECK_IN", 0),
        (ACTOR, SCHEDULE, "CHECK_OUT", 0), (ACTOR, SCHEDULE, "CHECK_IN", 1),
    ):
        with pytest.raises(ChallengeError, match="challenge_unavailable"):
            book.consume(actor, schedule, action, challenge.id, revision)
    now[0] = challenge.deadline
    with pytest.raises(ChallengeError, match="challenge_expired"):
        book.consume(ACTOR, SCHEDULE, "CHECK_IN", challenge.id, 0)


def test_new_challenge_invalidates_an_inflight_result():
    book = ChallengeBook()
    original = book.issue(ACTOR, SCHEDULE, "CHECK_IN", 0)
    book.consume(ACTOR, SCHEDULE, "CHECK_IN", original.id, 0)
    book.issue(ACTOR, SCHEDULE, "CHECK_IN", 0)
    with pytest.raises(ChallengeError, match="challenge_unavailable"):
        book.confirm(ACTOR, original)


def test_landmark_yaw_rejects_static_and_wrong_order():
    eyes = (100, 200, 200, 200)
    straight = nose_offset((*eyes, 150, 250))
    left = nose_offset((*eyes, 174, 250))
    right = nose_offset((*eyes, 126, 250))
    for pose, offset in zip(("STRAIGHT", "LEFT", "STRAIGHT", "RIGHT", "STRAIGHT"),
                            (straight, left, straight, right, straight), strict=True):
        check_pose(pose, offset, straight)
    for wrong in (straight, right):
        with pytest.raises(VerificationError, match="movement_mismatch"):
            check_pose("LEFT", wrong, straight)


def test_endpoint_matches_then_rejects_duplicate_and_replayed_frames():
    async def exercise():
        models = Mock()
        template = Mock(return_value=object())
        app = create_enrollment_app(models, identify=Mock(return_value=ACTOR),
                                    state=Mock(return_value=["ACTIVE", 7]), persist=Mock(),
                                    template=template, eligible_schedule=Mock(return_value=True))
        headers = {"Authorization": "Bearer test", "X-Face-Consent": CONSENT_VERSION}
        upload = [(f"frame{i}", ("capture.jpg", bytes([i + 1]))) for i in range(5)]
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://127.0.0.1") as client:
            assert (await client.post(PATH)).status_code == 401
            issued = (await client.post(PATH, headers=headers)).json()
            assert issued["poses"][0::2] == ["STRAIGHT"] * 3
            target = PATH + "/" + issued["challenge_id"]
            result = await client.post(target, headers=headers, files=upload)
            assert result.json() == {"face_match": True, "liveness_verified": True}
            assert (await client.post(target, headers=headers, files=upload)).status_code == 409
            retried = (await client.post(PATH, headers=headers)).json()
            replay = await client.post(PATH + "/" + retried["challenge_id"], headers=headers, files=upload)
            assert replay.json() == {"detail": {"code": "frames_repeated"}}
            duplicate = (await client.post(PATH, headers=headers)).json()
            duplicates = [(f"frame{i}", ("capture.jpg", b"same")) for i in range(5)]
            response = await client.post(PATH + "/" + duplicate["challenge_id"], headers=headers, files=duplicates)
            assert response.json() == {"detail": {"code": "frames_repeated"}}
        template.assert_called_once_with(ACTOR)
        models.verify_liveness.assert_called_once()
    asyncio.run(exercise())


def test_mvp_finalizer_requires_successful_mvp_liveness_for_the_same_actor_and_action():
    async def exercise():
        models = Mock()
        finish = Mock(return_value={"outcome": "ACCEPTED"})
        app = create_enrollment_app(models, identify=lambda token: ACTOR if token == "test" else UUID(int=3),
                                    state=Mock(return_value=["ACTIVE", 7]), template=Mock(return_value=object()),
                                    eligible_schedule=Mock(return_value=True),
                                    attendance_begin=Mock(return_value={"outcome": "PENDING"}),
                                    attendance_finish=finish)
        path = f"/attendance-mvp/{SCHEDULE}/CHECK_IN"
        headers = {"Authorization": "Bearer test", "X-Face-Consent": CONSENT_VERSION}
        report = {"sample": {"latitude": 10, "longitude": 106, "accuracy": 5, "timestamp": 1000},
                  "reportedIpv4": "8.8.8.8"}
        upload = [(f"frame{i}", ("capture.jpg", bytes([i + 1]))) for i in range(5)]
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://127.0.0.1") as client:
            challenge = (await client.post(path, headers=headers)).json()["challenge_id"]
            target = f"{path}/{challenge}"
            assert (await client.post(f"{target}/submit", headers=headers, json=report)).status_code == 409
            preview = target.replace("/attendance-mvp/", "/face-liveness/")
            assert (await client.post(preview, headers=headers, files=upload)).status_code == 409
            finish.assert_not_called()
            assert (await client.post(target, headers=headers, files=upload)).status_code == 200
            assert (await client.post(f"{target}/submit", headers={"Authorization": "Bearer other"},
                                      json=report)).status_code == 409
            assert (await client.post(f"{target}/submit".replace("CHECK_IN", "CHECK_OUT"), headers=headers,
                                      json=report)).status_code == 409
            result = await client.post(f"{target}/submit", headers=headers, json=report)
            assert result.json() == {"outcome": "ACCEPTED", "ipv4_evidence_source": "CLIENT_REPORTED"}
        finish.assert_called_once()
    asyncio.run(exercise())
