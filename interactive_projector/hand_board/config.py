"""Configuration: hand_board/config.json, optionally overridden by a user file."""
import copy
import json
import os
from pathlib import Path

DEFAULT_CONFIG_PATH = Path(__file__).with_name("config.json")


def _merge(base, override):
    for key, value in override.items():
        if isinstance(value, dict) and isinstance(base.get(key), dict):
            _merge(base[key], value)
        else:
            base[key] = value
    return base


def load_config(path=None, overrides=None):
    """Defaults from config.json, then the user file at `path`, then `overrides` (dicts are merged)."""
    with open(DEFAULT_CONFIG_PATH, encoding="utf-8") as f:
        cfg = json.load(f)
    if path:
        with open(path, encoding="utf-8") as f:
            _merge(cfg, json.load(f))
    if overrides:
        _merge(cfg, copy.deepcopy(overrides))
    return cfg


def expand(path):
    return Path(os.path.expanduser(str(path)))


def screen_size(cfg):
    """Screen size in pixels: config value, else detected with tkinter, else 1920x1080."""
    if cfg.get("screen"):
        w, h = cfg["screen"]
        return int(w), int(h)
    try:
        import tkinter
        root = tkinter.Tk()
        size = root.winfo_screenwidth(), root.winfo_screenheight()
        root.destroy()
        return size
    except Exception:
        return 1920, 1080
