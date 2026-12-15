import json

from hand_board.config import DEFAULT_CONFIG_PATH, load_config, screen_size


def test_defaults_have_every_section():
    cfg = load_config()
    for key in ("camera", "model", "filter", "gestures", "interaction", "actions"):
        assert key in cfg
    assert cfg["camera"]["width"] == 1280 and cfg["camera"]["height"] == 720
    assert cfg["filter"]["min_cutoff"] == 1.0 and cfg["filter"]["beta"] == 0.015
    assert cfg["filter"]["dead_zone_px"] == 2.0
    assert cfg["gestures"]["stable_frames"] == 3


def test_config_is_hand_only():
    text = DEFAULT_CONFIG_PATH.read_text().lower()
    for word in ("pose", "face", "head", "body"):
        assert word not in text
    assert "hand_landmarker.task" in text


def test_user_file_is_merged(tmp_path):
    user = tmp_path / "my.json"
    user.write_text(json.dumps({"filter": {"beta": 0.5}, "dominant_hand": "right"}))
    cfg = load_config(user)
    assert cfg["filter"]["beta"] == 0.5
    assert cfg["filter"]["min_cutoff"] == 1.0          # untouched keys survive
    assert cfg["dominant_hand"] == "right"


def test_screen_size_from_config():
    assert screen_size({"screen": [1280, 800]}) == (1280, 800)
