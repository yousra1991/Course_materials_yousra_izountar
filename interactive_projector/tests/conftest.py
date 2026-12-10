import pytest

from hand_board.config import load_config


@pytest.fixture
def cfg(tmp_path):
    """Default config with a fixed screen and a calibration file inside tmp_path."""
    return load_config(overrides={"screen": [1920, 1080],
                                  "calibration_file": str(tmp_path / "calib.json")})
