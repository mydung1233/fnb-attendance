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
        upload = [("frame0", ("capture.jpg", b"\x01"))]
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://127.0.0.1") as client:
            assert (await client.post(PATH)).status_code == 401
            issued = (await client.post(PATH, headers=headers)).json()
            assert issued["poses"] == ["STRAIGHT"]
            target = PATH + "/" + issued["challenge_id"]
            result = await client.post(target, headers=headers, files=upload)
            assert result.json() == {"face_match": True, "liveness_verified": True}
            assert (await client.post(target, headers=headers, files=upload)).status_code == 409
            retried = (await client.post(PATH, headers=headers)).json()
            replay = await client.post(PATH + "/" + retried["challenge_id"], headers=headers, files=upload)
            assert replay.json() == {"detail": {"code": "frames_repeated"}}
            extra = (await client.post(PATH, headers=headers)).json()
            multi = [(f"frame{i}", ("capture.jpg", bytes([i + 2]))) for i in range(2)]
            response = await client.post(PATH + "/" + extra["challenge_id"], headers=headers, files=multi)
            assert response.status_code == 400
            assert response.json() == {"detail": {"code": "invalid_multipart"}}
        template.assert_called_once_with(ACTOR)
        models.verify_liveness.assert_called_once()
    asyncio.run(exercise())


def test_pending_enrollment_cannot_start_attendance_challenge():
    async def exercise():
        begin = Mock()
        app = create_enrollment_app(
            identify=Mock(return_value=ACTOR), state=Mock(return_value=("PENDING", 7)),
            eligible_schedule=Mock(return_value=True), attendance_begin=begin,
        )
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://127.0.0.1") as client:
            response = await client.post(PATH, headers={"Authorization": "Bearer test"})
        assert response.status_code == 409
        assert response.json() == {"detail": {"code": "not_enrolled"}}
        begin.assert_not_called()
    asyncio.run(exercise())


def test_mvp_finalizer_requires_successful_mvp_liveness_for_the_same_actor_and_action():
    async def exercise():
        models = Mock()
        finish = Mock(return_value={"outcome": "ACCEPTED", "decided_at": "2026-12-15T05:00:00Z"})
        app = create_enrollment_app(models, identify=lambda token: ACTOR if token == "test" else UUID(int=3),
                                    state=Mock(return_value=["ACTIVE", 7]), template=Mock(return_value=object()),
                                    eligible_schedule=Mock(return_value=True),
                                    attendance_begin=Mock(return_value={"outcome": "PENDING"}),
                                    attendance_finish=finish)
        path = f"/attendance-mvp/{SCHEDULE}/CHECK_IN"
        headers = {"Authorization": "Bearer test", "X-Face-Consent": CONSENT_VERSION}
        report = {"sample": {"latitude": 10, "longitude": 106, "accuracy": 5, "timestamp": 1000}}
        upload = [("frame0", ("capture.jpg", b"\x01"))]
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
            assert result.json() == {
                "outcome": "ACCEPTED",
                "decided_at": "2026-12-15T05:00:00Z",
                "ipv4_evidence_source": "NOT_REQUIRED",
            }
        finish.assert_called_once()
    asyncio.run(exercise())


def test_finalize_attendance_calls_db_directly_without_edge_roundtrip(monkeypatch):
    from fastapi import HTTPException
    from app.enrollment import finalize_attendance
    from app.liveness import Challenge

    post_mock = Mock(side_effect=AssertionError("httpx.post should not be called"))
    monkeypatch.setattr("app.enrollment.httpx.post", post_mock)
    db_mock = Mock(return_value=[{"outcome": "ACCEPTED", "decided_at": "2026-12-15T05:00:00Z"}])
    monkeypatch.setattr("app.enrollment.db_call", db_mock)

    challenge = Challenge("c" * 32, SCHEDULE, "CHECK_IN", 7, ("STRAIGHT",), 999.0,
                          attendance_attempt=(UUID(int=9), b"x" * 32))
    report = {"sample": {"latitude": 10.77, "longitude": 106.7, "accuracy": 8.0, "timestamp": 1700000000000}}

    assert finalize_attendance("user-jwt", ACTOR, challenge, report) == {
        "outcome": "ACCEPTED",
        "decided_at": "2026-12-15T05:00:00Z",
    }
    post_mock.assert_not_called()
    assert db_mock.call_args.args[1][6] is None

    db_mock.return_value = [{"outcome": "REJECTED", "reason_code": "GPS_OUTSIDE_RADIUS"}]
    assert finalize_attendance("user-jwt", ACTOR, challenge, report) == {
        "outcome": "REJECTED",
        "reason_code": "GPS_OUTSIDE_RADIUS",
    }

    with pytest.raises(HTTPException) as err:
        finalize_attendance("user-jwt", ACTOR, challenge, {"sample": {"latitude": True, "longitude": 106.7}})
    assert err.value.status_code == 422
    assert err.value.detail == {"code": "GPS_INVALID_SAMPLE"}


def test_single_straight_verify_liveness_skips_head_offset_but_enforces_spoof_and_match(monkeypatch):
    from app.face_service import FACENET, PREPROCESSING_VERSION, EnrollmentTemplate, FaceService

    service = FaceService(detector="yunet")
    service._deepface = object()
    service.status = dict.fromkeys(service.status, "ready")
    stored = EnrollmentTemplate((1.0, *((0.0,) * 511)), FACENET, "yunet", PREPROCESSING_VERSION)

    monkeypatch.setattr("app.face_service.decode_image", Mock(return_value=object()))
    head_offset = Mock()
    monkeypatch.setattr(service, "_head_offset", head_offset)
    monkeypatch.setattr(service, "_detect_one", Mock(return_value={"facial_area": {"x": 0, "y": 0, "w": 10, "h": 10}}))
    screen = Mock(return_value={"is_real": True})
    monkeypatch.setattr(service, "_screen_capture", screen)
    monkeypatch.setattr(service, "_embed_one", Mock(return_value=[1.0] + [0.0] * 511))

    service.verify_liveness([b"frame0"], ("STRAIGHT",), stored)
    head_offset.assert_not_called()
    screen.assert_called_once()

    screen.return_value = {"is_real": False}
    with pytest.raises(VerificationError, match="spoof_detected"):
        service.verify_liveness([b"frame0"], ("STRAIGHT",), stored)

    screen.return_value = {"is_real": True}
    monkeypatch.setattr(service, "_embed_one", Mock(return_value=[0.0, 1.0] + [0.0] * 510))
    with pytest.raises(VerificationError, match="face_mismatch"):
        service.verify_liveness([b"frame0"], ("STRAIGHT",), stored)
