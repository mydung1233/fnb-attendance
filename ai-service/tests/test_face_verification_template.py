from unittest.mock import Mock

import pytest

from app.face_service import FACENET, PREPROCESSING_VERSION, EnrollmentTemplate, FaceService, VerificationError


def template(first, second):
    return EnrollmentTemplate((first, second, *((0.0,) * 510)), FACENET, "yunet", PREPROCESSING_VERSION)


@pytest.mark.parametrize(("other", "matched"), [(template(1, 0), True), (template(0, 1), False)])
def test_real_cosine_comparison_on_synthetic_vectors(monkeypatch, other, matched):
    service = FaceService(detector="yunet")
    # These vectors exercise real cosine distance, not image inference.
    monkeypatch.setattr(service, "prepare_enrollment", Mock(return_value=other))
    assert service.verify_enrolled(b"capture", template(1, 0)) is matched


def test_spoof_stops_before_embedding(monkeypatch):
    service = FaceService(detector="yunet")
    service._deepface = object()
    service.status = dict.fromkeys(service.status, "ready")
    monkeypatch.setattr("app.face_service.decode_image", Mock(return_value=object()))
    monkeypatch.setattr(service, "_detect_one", Mock(return_value={}))
    monkeypatch.setattr(service, "_screen_capture", Mock(return_value={"is_real": False}))
    embed = Mock()
    monkeypatch.setattr(service, "_embed_one", embed)
    with pytest.raises(VerificationError, match="spoof_detected"):
        service.verify_enrolled(b"capture", template(1, 0))
    embed.assert_not_called()
