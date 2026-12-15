"""MediaPipe Hand Landmarker (Tasks API, VIDEO mode). Hand only: 21 points, nothing else.

The model is downloaded once into ~/.cache/hand_board/. `mediapipe` is imported lazily so
that the rest of the package (and the tests) work without it.
ROI tracking on the hand crop arrives with roadmap step 4.
"""
import os
import tempfile
import urllib.request
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from .config import expand

MODEL_NAME = "hand_landmarker.task"
MODEL_URL = ("https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
             "hand_landmarker/float16/1/hand_landmarker.task")
DEFAULT_CACHE = "~/.cache/hand_board"
MIN_MODEL_BYTES = 1_000_000


def model_path(cache_dir=DEFAULT_CACHE):
    return expand(cache_dir) / MODEL_NAME


def ensure_model(cache_dir=DEFAULT_CACHE, url=MODEL_URL, fetch=None):
    """Path to the model, downloading it once (atomic write) if it is not cached yet."""
    path = model_path(cache_dir)
    if path.exists() and path.stat().st_size >= MIN_MODEL_BYTES:
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    fetch = fetch or (lambda u, dest: urllib.request.urlretrieve(u, dest))
    fd, tmp = tempfile.mkstemp(dir=path.parent, suffix=".part")
    os.close(fd)
    try:
        print(f"[hand_tracker] downloading model to {path}")
        fetch(url, tmp)
        if Path(tmp).stat().st_size < MIN_MODEL_BYTES:
            raise RuntimeError("downloaded model is too small, the download probably failed")
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
    return path


@dataclass
class Hand:
    landmarks: np.ndarray     # (21, 2) image pixels
    handedness: str           # "Left" / "Right" as reported by MediaPipe
    score: float

    @property
    def size(self):
        """Hand size in pixels: wrist (0) -> middle finger MCP (9)."""
        return float(np.linalg.norm(self.landmarks[9] - self.landmarks[0]))

    def box(self, margin=1.0):
        """(x0, y0, x1, y1) bounding box, scaled by `margin` around its centre."""
        lo, hi = self.landmarks.min(axis=0), self.landmarks.max(axis=0)
        c, half = (lo + hi) / 2, (hi - lo) / 2 * margin
        return (*(c - half), *(c + half))


def hands_from_result(result, width, height):
    """Convert a HandLandmarkerResult to a list of Hand in pixel coordinates."""
    hands = []
    for i, lms in enumerate(result.hand_landmarks or []):
        pts = np.array([[p.x * width, p.y * height] for p in lms], np.float64)
        label, score = "Unknown", 0.0
        if result.handedness and i < len(result.handedness) and result.handedness[i]:
            cat = result.handedness[i][0]
            label = cat.category_name or cat.display_name or "Unknown"
            score = float(cat.score or 0.0)
        hands.append(Hand(pts, label, score))
    return hands


def pick_hand(hands, dominant="any"):
    """The hand to follow: the dominant one if asked for and seen, else the most confident."""
    if not hands:
        return None
    if dominant and dominant.lower() in ("left", "right"):
        same = [h for h in hands if h.handedness.lower() == dominant.lower()]
        if same:
            return max(same, key=lambda h: h.score)
    return max(hands, key=lambda h: h.score)


class HandTracker:
    """Wraps vision.HandLandmarker in RunningMode.VIDEO. Call `close()` (or use `with`)."""

    def __init__(self, model_cfg=None, dominant="any", landmarker=None):
        cfg = dict(model_cfg or {})
        self.dominant = dominant
        self._last_ms = -1
        if landmarker is not None:          # injected (tests)
            self._landmarker, self._mp = landmarker, None
            return
        import mediapipe as mp
        from mediapipe.tasks.python import BaseOptions, vision
        path = ensure_model(cfg.get("cache_dir", DEFAULT_CACHE), cfg.get("url", MODEL_URL))
        options = vision.HandLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=str(path)),
            running_mode=vision.RunningMode.VIDEO,
            num_hands=int(cfg.get("num_hands", 1)),
            min_hand_detection_confidence=float(cfg.get("min_detection_confidence", 0.6)),
            min_hand_presence_confidence=float(cfg.get("min_presence_confidence", 0.5)),
            min_tracking_confidence=float(cfg.get("min_tracking_confidence", 0.5)),
        )
        self._mp = mp
        self._landmarker = vision.HandLandmarker.create_from_options(options)

    def _timestamp_ms(self, t):
        ms = int(round(t * 1000))
        ms = max(ms, self._last_ms + 1)       # VIDEO mode needs strictly increasing timestamps
        self._last_ms = ms
        return ms

    def process(self, image_bgr, t):
        """Detect hands in a BGR frame captured at time `t` (seconds). Returns Hand or None."""
        h, w = image_bgr.shape[:2]
        rgb = np.ascontiguousarray(image_bgr[:, :, ::-1])
        if self._mp is not None:
            image = self._mp.Image(image_format=self._mp.ImageFormat.SRGB, data=rgb)
        else:
            image = rgb
        result = self._landmarker.detect_for_video(image, self._timestamp_ms(t))
        return pick_hand(hands_from_result(result, w, h), self.dominant)

    def close(self):
        if self._landmarker is not None:
            self._landmarker.close()
            self._landmarker = None

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()
