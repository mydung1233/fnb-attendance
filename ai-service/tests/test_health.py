import asyncio
import sys
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from httpx import ASGITransport, AsyncClient

from app.face_service import ANTISPOOF, FACENET, MODELS, FaceService, InferenceError
from app.main import create_app


def probe(service):
    api = create_app(service)

    async def request():
        async with api.router.lifespan_context(api), AsyncClient(
            transport=ASGITransport(app=api), base_url="http://127.0.0.1",
        ) as client:
            return await client.get("/health"), await client.post("/verify"), await client.get("/docs")

    return asyncio.run(request())


@pytest.fixture
def backend(monkeypatch):
    build = Mock()
    monkeypatch.setitem(sys.modules, "deepface", SimpleNamespace(DeepFace=SimpleNamespace(build_model=build)))
    monkeypatch.setitem(sys.modules, "onnxruntime", SimpleNamespace(get_available_providers=lambda: ["CPUExecutionProvider"]))
    for name in ("DEEPFACE_HOME", "DEEPFACE_BACKEND_ENGINE", "DEEPFACE_ONNX_PROVIDERS"):
        monkeypatch.delenv(name, raising=False)
    return build


def test_health_without_weights_serves_api_and_does_not_download(tmp_path, backend):
    response, verify, docs = probe(FaceService(tmp_path, detector="opencv"))
    assert response.status_code == 200
    assert response.json() == {
        "api": "available", "backend": "onnx-cpu", "models_ready": False,
        "models": {FACENET: "weights_missing", ANTISPOOF: "weights_missing"},
    }
    assert verify.status_code == 415
    assert docs.status_code == 404
    backend.assert_not_called()


def test_health_when_both_cached_models_load_on_cpu(tmp_path, backend):
    weights_dir = tmp_path / ".deepface" / "weights"
    weights_dir.mkdir(parents=True)
    for _, files in MODELS.values():
        for name in files:
            (weights_dir / name).touch()
    cpu = SimpleNamespace(get_providers=lambda: ["CPUExecutionProvider"])
    backend.side_effect = [SimpleNamespace(model=cpu), SimpleNamespace(first_model=cpu, second_model=cpu)]
    response, _, _ = probe(FaceService(tmp_path, detector="opencv"))
    health = response.json()
    assert health["models_ready"] is True
    assert health["models"] == {FACENET: "ready", ANTISPOOF: "ready"}
    assert backend.call_count == 2


def test_explicit_preparation_reports_partial_model_failure(tmp_path, backend):
    cpu = SimpleNamespace(get_providers=lambda: ["CPUExecutionProvider"])
    backend.side_effect = [SimpleNamespace(model=cpu), ValueError("invalid weight file")]
    service = FaceService(tmp_path, detector="opencv")
    service.initialize(download=True)
    assert service.health()["models_ready"] is False
    assert service.health()["models"] == {FACENET: "ready", ANTISPOOF: "initialization_failed"}


def test_missing_dependency_keeps_health_available(tmp_path, backend, monkeypatch):
    monkeypatch.setitem(sys.modules, "deepface", None)
    response, _, _ = probe(FaceService(tmp_path, detector="opencv"))
    assert response.status_code == 200
    assert response.json()["models"] == dict.fromkeys(MODELS, "dependencies_unavailable")


def test_image_check_requires_models_before_opening_any_file(tmp_path):
    with pytest.raises(InferenceError, match="Both models must be ready"):
        FaceService(tmp_path).check_image(tmp_path / "unused.jpg")


def test_configured_yunet_requires_cached_weights(tmp_path, backend, monkeypatch):
    monkeypatch.setenv("FACE_VERIFY_DETECTOR", "yunet")
    response, _, _ = probe(FaceService(tmp_path))
    assert response.json()["models"]["YuNet"] == "weights_missing"
    assert response.json()["models_ready"] is False
    backend.assert_not_called()


def test_development_detector_defaults_to_yunet(tmp_path, monkeypatch):
    monkeypatch.delenv("FACE_VERIFY_DETECTOR", raising=False)
    assert FaceService(tmp_path).detector == "yunet"
