import os

import pytest

from app.enrollment_config import KEY, load_threshold


@pytest.mark.parametrize("raw", ["", "invalid", "nan", "inf", "-0.1", "2.1", "0.4\n" + KEY + "=1"])
def test_invalid_backend_config_stops_startup(tmp_path, raw, monkeypatch):
    monkeypatch.setenv(KEY, "0.5")
    path = tmp_path / ".env"
    path.write_text(f"{KEY}={raw}")
    with pytest.raises(ValueError):
        load_threshold(path)


def test_only_duplicate_cutoff_loaded(tmp_path, monkeypatch):
    monkeypatch.setenv(KEY, "0.12")
    monkeypatch.delenv("UNRELATED_SETTING", raising=False)
    path = tmp_path / ".env"
    path.write_text(f"UNRELATED_SETTING=ignored\n{KEY}=0.4\n")
    assert load_threshold(path) == 0.4
    assert os.environ[KEY] == "0.4"
    assert "UNRELATED_SETTING" not in os.environ
