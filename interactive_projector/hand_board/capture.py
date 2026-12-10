"""Camera thread: always hands out the latest frame only (queue of size 1).

Frames live in memory only. They are never written to disk.
"""
import queue
import threading
import time
from dataclasses import dataclass

import numpy as np


@dataclass
class Frame:
    image: np.ndarray      # BGR, already mirrored if configured
    t: float               # capture timestamp (time.monotonic seconds)
    index: int


class LatestQueue:
    """Queue of size 1: a new item replaces the one not yet consumed."""

    def __init__(self):
        self._q = queue.Queue(maxsize=1)
        self.dropped = 0

    def put(self, item):
        while True:
            try:
                self._q.put_nowait(item)
                return
            except queue.Full:
                try:
                    self._q.get_nowait()
                    self.dropped += 1
                except queue.Empty:
                    pass

    def get(self, timeout=None):
        try:
            return self._q.get(timeout=timeout)
        except queue.Empty:
            return None


def _default_opener(index):
    import cv2
    return cv2.VideoCapture(index)


class CameraCapture:
    """Reads the camera in a background thread. `read()` returns the newest Frame."""

    def __init__(self, index=0, width=1280, height=720, fps=60, mirror=True,
                 opener=None, clock=time.monotonic):
        self.index, self.width, self.height, self.fps = index, width, height, fps
        self.mirror, self._opener, self._clock = mirror, opener, clock
        self._cap = None
        self._latest = LatestQueue()
        self._stop = threading.Event()
        self._thread = None
        self.frames_read = 0
        self.error = None

    def start(self):
        cap = (self._opener or _default_opener)(self.index)
        if cap is None or not cap.isOpened():
            raise RuntimeError(f"Camera {self.index} not found (try --camera 1)")
        try:
            import cv2
            cap.set(cv2.CAP_PROP_FRAME_WIDTH, self.width)
            cap.set(cv2.CAP_PROP_FRAME_HEIGHT, self.height)
            cap.set(cv2.CAP_PROP_FPS, self.fps)
        except Exception:
            pass
        self._cap = cap
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, name="hand-board-capture", daemon=True)
        self._thread.start()
        return self

    def _run(self):
        misses = 0
        while not self._stop.is_set():
            ok, image = self._cap.read()
            if not ok or image is None:
                misses += 1
                if misses > 100:
                    self.error = "camera stopped sending frames"
                    break
                time.sleep(0.005)
                continue
            misses = 0
            if self.mirror:
                image = image[:, ::-1].copy()
            self._latest.put(Frame(image, self._clock(), self.frames_read))
            self.frames_read += 1

    def read(self, timeout=1.0):
        """Newest frame, or None if none arrived within `timeout` seconds."""
        return self._latest.get(timeout=timeout)

    @property
    def dropped(self):
        return self._latest.dropped

    def stop(self):
        self._stop.set()
        if self._thread is not None:
            self._thread.join(timeout=2)
            self._thread = None
        if self._cap is not None:
            self._cap.release()
            self._cap = None

    def __enter__(self):
        return self.start()

    def __exit__(self, *exc):
        self.stop()
