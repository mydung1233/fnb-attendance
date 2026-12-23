"""CPU model initialization and local-only image smoke checks."""

import math
import logging
import os
from dataclasses import dataclass, field
from pathlib import Path
from threading import Lock
from time import perf_counter
from typing import Any

MODEL_CACHE = Path(__file__).resolve().parents[1] / ".cache"
FACENET = "Facenet512"
ANTISPOOF = "Fasnet"
MODELS = {
    FACENET: ("facial_recognition", ("facenet512_weights.onnx",)),
    ANTISPOOF: ("spoofing", ("2.7_80x80_MiniFASNetV2.onnx", "4_0_0_80x80_MiniFASNetV1SE.onnx")),
}
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_SIDE = 4096
MAX_IMAGE_PIXELS = 16_000_000
METRIC = "cosine"
ENROLLED_FACE_THRESHOLD = 0.30
PREPROCESSING_VERSION = "deepface-0.0.103-align-base-v1"
logger = logging.getLogger("uvicorn.error")
DETECTION_LOCK = Lock()

# OpenCV reads these decoder limits when its native module is initialized.
os.environ["OPENCV_IO_MAX_IMAGE_WIDTH"] = str(MAX_IMAGE_SIDE)
os.environ["OPENCV_IO_MAX_IMAGE_HEIGHT"] = str(MAX_IMAGE_SIDE)
os.environ["OPENCV_IO_MAX_IMAGE_PIXELS"] = str(MAX_IMAGE_PIXELS)


class InferenceError(Exception):
    """Safe, non-identifying failure reported by the local smoke script."""


class VerificationError(InferenceError):
    def __init__(self, code: str, image: str | None = None) -> None:
        super().__init__(code)
        self.code = code
        self.image = image


@dataclass(frozen=True)
class EnrollmentTemplate:
    """In-memory result for a future trusted enrollment writer."""

    embedding: tuple[float, ...] = field(repr=False)
    model: str
    detector: str
    preprocessing_version: str


def log_diagnostic(stage: str, error: Exception) -> None:
    if os.environ.get("FACE_VERIFY_DIAGNOSTICS") == "1":
        logger.warning("Face verification failed at %s (%s)", stage, type(error).__name__)


def decode_image(data: bytes, image: str):
    import cv2
    import numpy as np

    if len(data) > MAX_IMAGE_BYTES:
        raise VerificationError("image_too_large", image)
    # JFIF is JPEG. Check the content and let OpenCV decode it independently of MIME or extension.
    if not data.startswith((b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n")):
        raise VerificationError("invalid_image", image)
    try:
        decoded = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    except cv2.error as error:
        log_diagnostic("decode", error)
        raise VerificationError("invalid_image", image) from error
    if decoded is None or decoded.ndim != 3 or decoded.shape[2] != 3:
        raise VerificationError("invalid_image", image)
    height, width = decoded.shape[:2]
    if not (1 <= width <= MAX_IMAGE_SIDE and 1 <= height <= MAX_IMAGE_SIDE
            and width * height <= MAX_IMAGE_PIXELS):
        raise VerificationError("invalid_image", image)
    return decoded


def _downscale_for_inference(image, max_side: int = 960):
    if not hasattr(image, "shape") or len(image.shape) < 2:
        return image
    height, width = image.shape[:2]
    longest = max(height, width)
    if longest <= max_side:
        return image
    import cv2

    scale = max_side / longest
    return cv2.resize(
        image,
        (max(1, int(round(width * scale))), max(1, int(round(height * scale)))),
        interpolation=cv2.INTER_AREA,
    )


class FaceService:
    def __init__(self, cache: Path = MODEL_CACHE, *, detector: str | None = None) -> None:
        self.cache = cache
        self.detector = detector if detector is not None else os.environ.get("FACE_VERIFY_DETECTOR", "yunet")
        if self.detector not in {"opencv", "yunet"}:
            raise ValueError("FACE_VERIFY_DETECTOR must be opencv or yunet.")
        self.status = {name: "not_initialized" for name in MODELS}
        if self.detector == "yunet":
            self.status["YuNet"] = "not_initialized"
        self._deepface: Any = None

    def health(self) -> dict[str, Any]:
        return {
            "api": "available",
            "backend": "onnx-cpu",
            "models_ready": all(status == "ready" for status in self.status.values()),
            "models": dict(self.status),
        }

    def initialize(self, *, download: bool = False) -> None:
        try:
            self.cache.mkdir(parents=True, exist_ok=True)
        except OSError:
            self.status = dict.fromkeys(self.status, "model_cache_unavailable")
            return
        os.environ["DEEPFACE_HOME"] = str(self.cache.resolve())
        os.environ["DEEPFACE_BACKEND_ENGINE"] = "onnx"
        os.environ["DEEPFACE_ONNX_PROVIDERS"] = "cpu"

        try:
            from deepface import DeepFace
            from onnxruntime import get_available_providers

            if "CPUExecutionProvider" not in get_available_providers():
                self.status = dict.fromkeys(self.status, "cpu_backend_unavailable")
                return
            self._deepface = DeepFace
        except Exception:
            self.status = dict.fromkeys(self.status, "dependencies_unavailable")
            return

        weights = self.cache / ".deepface" / "weights"
        for name, (task, filenames) in MODELS.items():
            if not download and any(not (weights / filename).is_file() for filename in filenames):
                self.status[name] = "weights_missing"
                continue
            try:
                model = self._deepface.build_model(model_name=name, task=task)
                sessions = (model.model,) if name == FACENET else (model.first_model, model.second_model)
                if any(session.get_providers() != ["CPUExecutionProvider"] for session in sessions):
                    self.status[name] = "cpu_backend_unavailable"
                    continue
            except Exception:
                self.status[name] = "initialization_failed"
                continue
            self.status[name] = "ready"
        if self.detector == "yunet":
            if not download and not (weights / "face_detection_yunet_2023mar.onnx").is_file():
                self.status["YuNet"] = "weights_missing"
                return
            try:
                self._deepface.build_model(model_name="yunet", task="face_detector")
            except Exception as error:
                log_diagnostic("detector initialization", error)
                self.status["YuNet"] = "initialization_failed"
                return
            self.status["YuNet"] = "ready"

    def verify(self, reference: bytes, capture: bytes) -> dict[str, Any]:
        if self._deepface is None or any(status != "ready" for status in self.status.values()):
            raise VerificationError("model_unavailable")

        from deepface.modules.verification import find_distance, find_threshold

        started = perf_counter()
        reference_image = decode_image(reference, "reference")
        capture_image = decode_image(capture, "capture")
        reference_face = self._detect_one(reference_image, "reference")
        capture_face = self._detect_one(capture_image, "capture")
        antispoof = self._screen_capture(capture_image, capture_face)
        result = {
            "model": FACENET,
            "metric": METRIC,
            "detector": self.detector,
            "anti_spoofing": antispoof,
            "liveness_verified": False,
            "face_counts": {"reference": 1, "capture": 1},
            "face_match": None,
            "distance": None,
            "threshold": None,
        }
        if not antispoof["is_real"]:
            return dict(result, code="spoof_detected", inference_ms=round((perf_counter() - started) * 1000, 2))

        reference_embedding = self._embed_one(reference_face, "reference")
        capture_embedding = self._embed_one(capture_face, "capture")
        try:
            distance = float(find_distance(reference_embedding, capture_embedding, METRIC))
            threshold = float(find_threshold(FACENET, METRIC))
            if not math.isfinite(distance) or not math.isfinite(threshold):
                raise ValueError("Non-finite comparison")
        except Exception as error:
            log_diagnostic("comparison", error)
            raise VerificationError("inference_failed") from error

        return dict(result, face_match=distance <= threshold, distance=distance, threshold=threshold,
                    inference_ms=round((perf_counter() - started) * 1000, 2))

    def prepare_enrollment(self, data: bytes, *, consent: bool) -> EnrollmentTemplate:
        if consent is not True:
            raise VerificationError("consent_required")
        if self._deepface is None or not self.health()["models_ready"]:
            raise VerificationError("model_unavailable")
        image = _downscale_for_inference(decode_image(data, "capture"))
        face = self._detect_one(image, "capture")
        if not self._screen_capture(image, face)["is_real"]:
            raise VerificationError("spoof_detected", "capture")
        return EnrollmentTemplate(
            embedding=tuple(self._embed_one(face, "capture")),
            model=FACENET,
            detector=self.detector,
            preprocessing_version=PREPROCESSING_VERSION,
        )

    def verify_enrolled(self, data: bytes, stored: EnrollmentTemplate) -> bool:
        self._check_template_configuration(stored)
        # Enrollment and verification share one-face detection, FasNet,
        # alignment and the same embedding pipeline.
        capture = self.prepare_enrollment(data, consent=True)
        return self._matches_embedding(stored.embedding, capture.embedding)

    def _check_template_configuration(self, stored: EnrollmentTemplate) -> None:
        if (stored.model, stored.detector, stored.preprocessing_version) != (
            FACENET, self.detector, PREPROCESSING_VERSION
        ):
            raise VerificationError("template_incompatible")

    def _matches_embedding(self, reference, candidate) -> bool:
        return self._embedding_distance(reference, candidate) <= ENROLLED_FACE_THRESHOLD

    def has_duplicate_enrollment(
        self,
        candidate: EnrollmentTemplate,
        enrolled: list[EnrollmentTemplate],
        threshold: float,
    ) -> bool:
        self._check_template_configuration(candidate)
        if not math.isfinite(threshold) or not 0 <= threshold <= 2:
            raise VerificationError("duplicate_check_unavailable")
        for stored in enrolled:
            self._check_template_configuration(stored)
            if self._embedding_distance(stored.embedding, candidate.embedding) <= threshold:
                return True
        return False

    def _embedding_distance(self, reference, candidate) -> float:
        try:
            from deepface.modules.verification import find_distance

            if len(reference) != 512 or not all(math.isfinite(value) for value in reference):
                raise ValueError("Invalid stored template")
            distance = float(find_distance(list(reference), list(candidate), METRIC))
            if not math.isfinite(distance):
                raise ValueError("Non-finite comparison")
        except Exception as error:
            log_diagnostic("enrolled comparison", error)
            raise VerificationError("inference_failed") from error
        return distance

    def verify_liveness(self, frames: list[bytes], poses: tuple[str, ...], stored: EnrollmentTemplate) -> None:
        from .liveness import check_pose

        self._check_template_configuration(stored)
        if self.detector != "yunet" or not self.health()["models_ready"]:
            raise VerificationError("model_unavailable")
        single_straight = len(poses) == 1 and poses[0] == "STRAIGHT"
        baseline = 0.0
        first_embedding = None
        for index, (frame, pose) in enumerate(zip(frames, poses, strict=True)):
            image = _downscale_for_inference(decode_image(frame, "capture"))
            if not single_straight:
                offset = self._head_offset(image)
                if index == 0:
                    baseline = offset
                check_pose(pose, offset, baseline)
            face = self._detect_one(image, "capture")
            if not self._screen_capture(image, face)["is_real"]:
                raise VerificationError("spoof_detected")
            embedding = self._embed_one(face, "capture")
            if not self._matches_embedding(stored.embedding, embedding) or (
                first_embedding is not None and not self._matches_embedding(first_embedding, embedding)
            ):
                raise VerificationError("face_mismatch")
            if first_embedding is None:
                first_embedding = embedding

    def _head_offset(self, image) -> float:
        import cv2

        from .liveness import nose_offset

        height, width = image.shape[:2]
        if max(height, width) > 640:
            scale = 640 / max(height, width)
            image = cv2.resize(image, (max(1, int(width * scale)), max(1, int(height * scale))))
        detector = self._deepface.build_model(model_name="yunet", task="face_detector").model
        with DETECTION_LOCK:
            detector.setInputSize((image.shape[1], image.shape[0]))
            detector.setScoreThreshold(0.9)
            _, faces = detector.detect(image)
        if faces is None or len(faces) == 0:
            raise VerificationError("face_not_found")
        if len(faces) != 1:
            raise VerificationError("multiple_faces")
        return nose_offset(faces[0][4:10])

    def _detect_one(self, decoded, image: str) -> dict[str, Any]:
        from deepface.modules.exceptions import FaceNotDetected

        try:
            # YuNet changes the cached detector's input size for every image.
            with DETECTION_LOCK:
                faces = self._deepface.extract_faces(
                    img_path=decoded, detector_backend=self.detector, enforce_detection=True,
                    align=True, anti_spoofing=False, color_face="rgb", normalize_face=True,
                )
        except FaceNotDetected as error:
            raise VerificationError("face_not_found", image) from error
        except Exception as error:
            log_diagnostic("detection", error)
            raise VerificationError("inference_failed", image) from error
        if not faces:
            raise VerificationError("face_not_found", image)
        if len(faces) != 1:
            raise VerificationError("multiple_faces", image)
        return faces[0]

    def _screen_capture(self, decoded, face: dict[str, Any]) -> dict[str, Any]:
        try:
            area = face["facial_area"]
            model = self._deepface.build_model(model_name=ANTISPOOF, task="spoofing")
            is_real, score = model.analyze(img=decoded, facial_area=(area["x"], area["y"], area["w"], area["h"]))
            score = float(score)
            if not isinstance(is_real, bool) or not 0 <= score <= 1:
                raise ValueError("Invalid FasNet output")
        except Exception as error:
            log_diagnostic("anti-spoofing", error)
            raise VerificationError("inference_failed", "capture") from error
        return {"model": ANTISPOOF, "is_real": is_real, "score": score}

    def _embed_one(self, face: dict[str, Any], image: str) -> list[float]:
        try:
            # Follow DeepFace verification's RGB-to-BGR hand-off to representation.
            results = self._deepface.represent(
                img_path=face["face"][:, :, ::-1], model_name=FACENET,
                detector_backend="skip", normalization="base", anti_spoofing=False,
            )
            embedding = results[0]["embedding"]
            if len(results) != 1 or len(embedding) != 512 or not all(math.isfinite(value) for value in embedding):
                raise ValueError("Invalid embedding")
        except Exception as error:
            log_diagnostic("embedding", error)
            raise VerificationError("inference_failed", image) from error
        return embedding

    def check_image(self, path: Path) -> None:
        """Run recognition and still-image anti-spoofing without exporting results."""
        if not self.health()["models_ready"] or self._deepface is None:
            raise InferenceError("Both models must be ready.")
        if path.suffix.lower() not in {".jpg", ".jpeg", ".jfif", ".png"} or not path.is_file():
            raise InferenceError("Supply an authorized local JPEG or PNG file.")

        import cv2
        import numpy as np

        try:
            with path.open("rb") as file:
                data = file.read(MAX_IMAGE_BYTES + 1)
            if not 0 < len(data) <= MAX_IMAGE_BYTES:
                raise InferenceError("Image must be nonempty and at most 10 MiB.")
            image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
        except (OSError, cv2.error) as error:
            raise InferenceError("Could not decode the local image.") from error
        if image is None:
            raise InferenceError("Could not decode the local image.")

        try:
            faces = self._deepface.extract_faces(
                img_path=image, detector_backend="opencv", enforce_detection=True,
                anti_spoofing=True, color_face="bgr", normalize_face=False,
            )
            if len(faces) != 1:
                raise InferenceError("The sample must contain one detectable face.")
            face = faces[0]
            if not isinstance(face.get("is_real"), bool) or not math.isfinite(face["antispoof_score"]):
                raise InferenceError("Anti-spoofing did not return a valid classification.")
            results = self._deepface.represent(
                img_path=face["face"], model_name=FACENET, detector_backend="skip",
            )
            embedding = results[0]["embedding"]
            if len(results) != 1 or len(embedding) != 512 or not all(math.isfinite(value) for value in embedding):
                raise InferenceError("FaceNet512 did not return a valid embedding.")
        except InferenceError:
            raise
        except Exception as error:
            raise InferenceError("Inference failed. Check that the authorized image contains one clear face.") from error
