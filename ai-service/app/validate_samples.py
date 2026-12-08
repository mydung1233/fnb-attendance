"""Compare detectors on explicitly authorized local samples."""

import argparse
import json
from pathlib import Path

from .face_service import MAX_IMAGE_BYTES, FaceService, VerificationError

CASES = ("same-person", "different-person", "genuine", "printed-photo", "screen-photo", "unconfirmed")


def read_image(path: Path) -> bytes:
    with path.open("rb") as file:
        return file.read(MAX_IMAGE_BYTES + 1)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference", type=Path, required=True)
    for case in CASES:
        parser.add_argument(f"--{case}", type=Path, help="Authorized capture paired with the reference")
    args = parser.parse_args()
    try:
        reference = read_image(args.reference)
    except OSError:
        parser.exit(1, "Could not read the reference image.\n")

    failed = False
    for detector in ("opencv", "yunet"):
        service = FaceService(detector=detector)
        service.initialize()
        for case in CASES:
            path = getattr(args, case.replace("-", "_"))
            row = {"detector": detector, "sample": case}
            if path is None:
                row["status"] = "NOT RUN"
            else:
                try:
                    row.update(service.verify(reference, read_image(path)))
                    row["status"] = "SPOOF REJECTED" if row.get("code") else "MEASURED"
                except OSError:
                    row.update(status="ERROR", code="sample_unreadable")
                    failed = True
                except VerificationError as error:
                    row.update(status="ERROR", code=error.code, image=error.image)
                    failed = True
            print(json.dumps(row))
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
