import threading
import time

import numpy as np

from hand_board.capture import CameraCapture, LatestQueue


class FakeCamera:
    def __init__(self, n=50, opened=True):
        self.n, self.i, self.opened, self.released = n, 0, opened, False
        self.lock = threading.Lock()

    def isOpened(self):
        return self.opened

    def set(self, *_):
        return True

    def read(self):
        with self.lock:
            if self.i >= self.n:
                time.sleep(0.01)
                return False, None
            img = np.zeros((4, 6, 3), np.uint8)
            img[:, 0] = self.i % 255          # left column marks the frame number
            self.i += 1
        time.sleep(0.001)
        return True, img

    def release(self):
        self.released = True


def test_latest_queue_keeps_only_newest():
    q = LatestQueue()
    for i in range(5):
        q.put(i)
    assert q.get(timeout=0.1) == 4
    assert q.dropped == 4
    assert q.get(timeout=0.01) is None


def test_capture_thread_delivers_latest_mirrored_frames():
    cam = FakeCamera(n=30)
    with CameraCapture(0, mirror=True, opener=lambda i: cam) as cap:
        frame = cap.read(timeout=1.0)
        assert frame is not None
        assert frame.image.shape == (4, 6, 3)
        # mirrored: the marked column is now on the right
        assert (frame.image[:, -1] == frame.index % 255).all()
        time.sleep(0.2)
        last = cap.read(timeout=1.0)
        assert last.index >= frame.index
        assert last.t >= frame.t
    assert cam.released
    assert cap.frames_read == 30


def test_capture_without_camera_raises():
    try:
        CameraCapture(7, opener=lambda i: FakeCamera(opened=False)).start()
    except RuntimeError as exc:
        assert "Camera 7" in str(exc)
    else:
        raise AssertionError("expected RuntimeError")
