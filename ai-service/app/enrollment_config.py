"""Backend-only configuration for duplicate enrollment checks."""

import math
import os
from pathlib import Path

KEY = "FACE_ENROLLMENT_DUPLICATE_THRESHOLD"
ENV_FILE = Path(__file__).resolve().parents[1] / ".env"


def parse_threshold(raw: str) -> float:
    value = float(raw)
    if not math.isfinite(value) or not 0 <= value <= 2:
        raise ValueError(KEY)
    return value


def load_threshold(path: Path = ENV_FILE) -> float:
    # Read only this setting. A stale terminal override must not change the cutoff.
    values = []
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        name, _, raw = line.partition("=")
        if name.strip() == KEY:
            values.append(raw.partition("#")[0].strip())
    if len(values) != 1:
        raise ValueError(KEY)
    raw = values[0]
    if len(raw) >= 2 and raw[0] in ("'", '"') and raw[-1] == raw[0]:
        raw = raw[1:-1]
    value = parse_threshold(raw)
    os.environ[KEY] = str(value)
    return value


if __name__ == "__main__":
    try:
        print(f"AI Service: {KEY}={load_threshold()} (ai-service/.env)")
    except (OSError, ValueError):
        raise SystemExit(f"Check ai-service/.env: set {KEY} exactly once to a finite number from 0 to 2.")
