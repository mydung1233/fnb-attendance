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


def test_duplicate_check_uses_its_explicit_threshold_across_supplied_templates(monkeypatch):
    service = FaceService(detector="yunet")
    distances = Mock(side_effect=[0.1, 0.4])
    monkeypatch.setattr(service, "_embedding_distance", distances)
    candidate = template(1, 0)

    assert service.has_duplicate_enrollment(candidate, [template(1, 0)], threshold=0.15)
    assert not service.has_duplicate_enrollment(candidate, [template(0, 1)], threshold=0.15)
    assert distances.call_args_list[0].args == (candidate.embedding, candidate.embedding)
    assert distances.call_args_list[1].args == (template(0, 1).embedding, candidate.embedding)


def test_duplicate_check_fails_closed_for_invalid_threshold_or_incompatible_template():
    service = FaceService(detector="yunet")
    candidate = template(1, 0)

    with pytest.raises(VerificationError, match="duplicate_check_unavailable"):
        service.has_duplicate_enrollment(candidate, [], threshold=float("nan"))
    with pytest.raises(VerificationError, match="template_incompatible"):
        service.has_duplicate_enrollment(candidate, [EnrollmentTemplate(
            candidate.embedding, FACENET, "opencv", PREPROCESSING_VERSION,
        )], threshold=0.15)
