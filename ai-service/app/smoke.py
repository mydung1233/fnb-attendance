import argparse
import json
from pathlib import Path

from .face_service import FaceService, InferenceError


def main() -> int:
    parser = argparse.ArgumentParser(description="Initialize and check local DeepFace models.")
    parser.add_argument("--download-models", action="store_true", help="Fetch missing weights from DeepFace's model sources.")
    parser.add_argument("--image", type=Path, help="Optional explicitly authorized local JPEG or PNG.")
    args = parser.parse_args()
    service = FaceService()
    service.initialize(download=args.download_models)
    state = service.health()
    print(json.dumps({"backend": state["backend"], "models_ready": state["models_ready"], "models": state["models"]}))
    if args.image is None or not state["models_ready"]:
        print("Image inference: NOT RUN.")
        return 0 if state["models_ready"] else 1
    try:
        service.check_image(args.image)
    except InferenceError as error:
        print(f"Image inference: FAIL. {error}")
        return 1
    print("Image inference: PASS. FaceNet512 and Fasnet both completed; no verdict or embedding was exported.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
