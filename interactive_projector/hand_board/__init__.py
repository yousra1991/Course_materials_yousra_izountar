"""Hand Board: an interactive projected board driven by hand gestures only.

MediaPipe Hand Landmarker (21 points) is the only tracker: no body, head or face.
Pipeline: capture -> hand_tracker -> gestures -> mapper -> state_machine -> actions.
"""
from .config import load_config, DEFAULT_CONFIG_PATH  # noqa: F401

__version__ = "0.2.0"
