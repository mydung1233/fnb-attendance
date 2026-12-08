import asyncio
import math
import struct
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from httpx import ASGITransport, AsyncClient

from app.face_service import (
    ANTISPOOF, FACENET, MAX_IMAGE_BYTES, PREPROCESSING_VERSION,
    FaceService, VerificationError, decode_image,
)
from app.main import create_app


@pytest.fixture
def images():
    import cv2
    import numpy as np

    pixels = np.zeros((12, 16, 3), dtype=np.uint8)
    return cv2.imencode(".png", pixels)[1].tobytes(), cv2.imencode(".jpg", pixels)[1].tobytes()


@pytest.fixture
def service():
    import numpy as np

    service = FaceService(detector="opencv")
    service.status.update({FACENET: "ready", ANTISPOOF: "ready"})
    crop = np.zeros((12, 16, 3), dtype=np.float32)
    service._deepface = SimpleNamespace(
        extract_faces=Mock(return_value=[{"face": crop, "facial_area": {"x": 1, "y": 2, "w": 8, "h": 9}}]),
        represent=Mock(return_value=[{"embedding": [1.0] + [0.0] * 511}]),
        build_model=Mock(return_value=SimpleNamespace(analyze=Mock(return_value=(True, 0.9)))),
    )
    return service


def post(service, reference, capture, *, host="127.0.0.1"):
    async def request():
        transport = ASGITransport(app=create_app(service), client=(host, 10000))
        async with AsyncClient(transport=transport, base_url="http://127.0.0.1") as client:
            return await client.post("/verify", files={
                "reference": ("private-reference.jfif", reference, "application/octet-stream"),
                "capture": ("private-capture.png", capture, "image/png"),
            })
    return asyncio.run(request())


@pytest.mark.parametrize(("cosine_distance", "match"), [(0.0, True), (0.3, True), (0.300001, False)])
def test_comparison_uses_installed_threshold_with_mocked_embeddings(service, images, cosine_distance, match):
    similarity = 1 - cosine_distance
    service._deepface.represent.side_effect = [
        [{"embedding": [1.0] + [0.0] * 511}],
        [{"embedding": [similarity, math.sqrt(1 - similarity ** 2)] + [0.0] * 510}],
    ]
    response = post(service, images[1], images[0])
    assert response.status_code == 200
    payload = response.json()
    assert payload.pop("inference_ms") >= 0
    assert payload == {
        "face_match": match, "distance": cosine_distance, "threshold": 0.3,
        "model": "Facenet512", "metric": "cosine", "liveness_verified": False,
        "detector": "opencv", "anti_spoofing": {"model": ANTISPOOF, "is_real": True, "score": 0.9},
        "face_counts": {"reference": 1, "capture": 1},
    }
    for call in service._deepface.extract_faces.call_args_list:
        assert call.kwargs["align"] is True and call.kwargs["normalize_face"] is True
        assert call.kwargs["anti_spoofing"] is False
    for call in service._deepface.represent.call_args_list:
        assert call.kwargs["detector_backend"] == "skip" and call.kwargs["normalization"] == "base"
    analysis = service._deepface.build_model.return_value.analyze
    analysis.assert_called_once()
    assert analysis.call_args.kwargs["img"] is service._deepface.extract_faces.call_args.kwargs["img_path"]
    assert analysis.call_args.kwargs["facial_area"] == (1, 2, 8, 9)


def test_decodes_actual_png_and_jfif_content_independently_of_extension(images):
    png, jpeg = images
    assert b"JFIF" in jpeg[:20]
    assert decode_image(png, "reference").shape == (12, 16, 3)
    assert decode_image(jpeg, "capture").shape == (12, 16, 3)


def test_jpeg_decode_honors_exif_orientation_and_keeps_bgr():
    import cv2
    import numpy as np

    pixels = np.zeros((12, 16, 3), dtype=np.uint8)
    pixels[:, :8] = (255, 0, 0)
    jpeg = cv2.imencode(".jpg", pixels)[1].tobytes()
    # EXIF orientation 6 rotates the stored pixels 90 degrees clockwise.
    tiff = b"II" + struct.pack("<HIHHHIH", 42, 8, 1, 0x0112, 3, 1, 6)
    exif = b"Exif\x00\x00" + tiff + bytes(6)
    oriented = jpeg[:2] + b"\xff\xe1" + struct.pack(">H", len(exif) + 2) + exif + jpeg[2:]

    decoded = decode_image(oriented, "reference")
    unrotated = cv2.imdecode(
        np.frombuffer(oriented, dtype=np.uint8), cv2.IMREAD_COLOR | cv2.IMREAD_IGNORE_ORIENTATION
    )
    np.testing.assert_array_equal(decoded, np.rot90(unrotated, k=3))
    assert decoded[2, 2, 0] > 240
    assert decoded[2, 2, 2] < 15


def test_normalized_rgb_crops_are_passed_to_representation_in_bgr_order(service, images):
    import numpy as np

    crops = [
        np.array([[[0.125, 0.25, 0.75]]], dtype=np.float32),
        np.array([[[0.875, 0.5, 0.375]]], dtype=np.float32),
    ]
    face = service._deepface.extract_faces.return_value[0]
    service._deepface.extract_faces.side_effect = [[dict(face, face=crop)] for crop in crops]

    assert post(service, *images).status_code == 200
    for extraction, representation, crop in zip(
        service._deepface.extract_faces.call_args_list,
        service._deepface.represent.call_args_list,
        crops,
        strict=True,
    ):
        assert extraction.kwargs["color_face"] == "rgb"
        np.testing.assert_array_equal(representation.kwargs["img_path"], crop[..., [2, 1, 0]])


def test_invalid_image_does_not_reach_inference(service, images):
    response = post(service, b"\x89PNG\r\n\x1a\n" + b"not a PNG", images[0])
    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "invalid_image", "image": "reference"}}
    service._deepface.extract_faces.assert_not_called()


def test_rejects_excessive_decoded_dimensions(service, images):
    import cv2
    import numpy as np

    wide = cv2.imencode(".png", np.zeros((12, 4097, 3), dtype=np.uint8))[1].tobytes()
    response = post(service, wide, images[0])
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "invalid_image"
    service._deepface.extract_faces.assert_not_called()


def test_missing_face(service, images):
    from deepface.modules.exceptions import FaceNotDetected

    service._deepface.extract_faces.side_effect = FaceNotDetected("detector detail")
    response = post(service, *images)
    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "face_not_found", "image": "reference"}}
    assert "detector detail" not in response.text


def test_multiple_faces_are_rejected_before_embedding(service, images):
    service._deepface.extract_faces.return_value = [{}, {}]
    response = post(service, *images)
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "multiple_faces"
    service._deepface.represent.assert_not_called()


def test_oversized_part_rejected_without_spooling_to_disk(service, images, monkeypatch):
    from tempfile import SpooledTemporaryFile

    def fail_rollover(_file):
        pytest.fail("Biometric upload attempted to roll over to disk")

    monkeypatch.setattr(SpooledTemporaryFile, "rollover", fail_rollover)
    response = post(service, b"z" * (MAX_IMAGE_BYTES + 1), images[0])
    assert response.status_code == 413
    assert response.json() == {"detail": {"code": "image_too_large", "image": "reference"}}


def test_model_unavailable(images):
    response = post(FaceService(), *images)
    assert response.status_code == 503
    assert response.json() == {"detail": {"code": "model_unavailable"}}


def test_spoof_rejection_skips_matching(service, images):
    service._deepface.build_model.return_value.analyze.return_value = (False, 0.97)
    response = post(service, *images)
    assert response.status_code == 422
    result = response.json()
    assert result["code"] == "spoof_detected"
    assert result["face_match"] is None and result["distance"] is None
    assert result["anti_spoofing"] == {"model": ANTISPOOF, "is_real": False, "score": 0.97}
    assert result["liveness_verified"] is False
    service._deepface.represent.assert_not_called()


@pytest.mark.parametrize("model", [FACENET, ANTISPOOF])
def test_required_model_unavailable_fails_closed(service, images, model):
    service.status[model] = "weights_missing"
    assert post(service, *images).status_code == 503
    service._deepface.extract_faces.assert_not_called()


@pytest.mark.parametrize("invalid_result", [(True, float("nan")), ("true", 0.8), (True, 1.2)])
def test_invalid_fasnet_output_fails_closed(service, images, invalid_result):
    service._deepface.build_model.return_value.analyze.return_value = invalid_result
    response = post(service, *images)
    assert response.status_code == 500
    assert response.json() == {"detail": {"code": "inference_failed", "image": "capture"}}
    service._deepface.represent.assert_not_called()


def test_fasnet_inference_error_fails_closed(service, images):
    service._deepface.build_model.return_value.analyze.side_effect = RuntimeError("private model detail")
    response = post(service, *images)
    assert response.status_code == 500 and "private model detail" not in response.text
    service._deepface.represent.assert_not_called()


def test_capture_multiple_faces_rejected_before_screening(service, images):
    single = service._deepface.extract_faces.return_value
    service._deepface.extract_faces.side_effect = [single, single * 2]
    response = post(service, *images)
    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "multiple_faces", "image": "capture"}}
    service._deepface.build_model.assert_not_called()


def test_failures_and_diagnostic_logs_do_not_leak_private_data(service, images, monkeypatch, caplog):
    monkeypatch.setenv("FACE_VERIFY_DIAGNOSTICS", "1")
    service._deepface.represent.side_effect = ValueError("private filename or raw embedding")
    response = post(service, *images)
    assert response.status_code == 500
    assert response.json() == {"detail": {"code": "inference_failed", "image": "reference"}}
    assert "failed at embedding (ValueError)" in caplog.text
    assert "private filename" not in caplog.text
    assert "private-reference.jfif" not in response.text


def test_verification_denies_non_loopback_client(service, images):
    response = post(service, *images, host="192.0.2.1")
    assert response.status_code == 403
    assert response.json() == {"detail": {"code": "loopback_required"}}


def test_local_enrollment_prepares_template_without_exposing_it(service, images):
    template = service.prepare_enrollment(images[0], consent=True)
    assert len(template.embedding) == 512
    assert (template.model, template.detector, template.preprocessing_version) == (
        FACENET, "opencv", PREPROCESSING_VERSION,
    )
    assert "embedding" not in repr(template)
    service._deepface.build_model.return_value.analyze.assert_called_once()
    service._deepface.represent.assert_called_once()

    async def probe():
        async with AsyncClient(transport=ASGITransport(app=create_app(service)),
                               base_url="http://127.0.0.1") as client:
            return await client.post("/enroll")

    assert asyncio.run(probe()).status_code == 404


@pytest.mark.parametrize(("case", "code"), [
    ("no-consent", "consent_required"), ("bad-image", "invalid_image"),
    ("spoof", "spoof_detected"), ("multiple", "multiple_faces"),
])
def test_enrollment_denials_never_generate_a_template(service, images, case, code):
    image = images[0]
    if case == "bad-image":
        image = b"invalid"
    elif case == "spoof":
        service._deepface.build_model.return_value.analyze.return_value = (False, 0.99)
    elif case == "multiple":
        service._deepface.extract_faces.return_value *= 2
    with pytest.raises(VerificationError, match=f"^{code}$"):
        service.prepare_enrollment(image, consent=case != "no-consent")
    service._deepface.represent.assert_not_called()
