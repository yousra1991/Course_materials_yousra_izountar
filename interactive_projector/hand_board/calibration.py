"""Camera -> screen calibration.

Step 2: the user clicks the 4 corners of the projected area in the camera image.
Step 3 will replace the clicks with 4 projected ArUco markers; the file format
(`calib.json`) and the reprojection-error check are already in place for it.
"""
import json
import time
from dataclasses import dataclass, field

import numpy as np

CORNER_NAMES = ("TOP-LEFT", "TOP-RIGHT", "BOTTOM-RIGHT", "BOTTOM-LEFT")
MAX_REPROJECTION_PX = 3.0


def screen_corners(screen_w, screen_h):
    return np.array([[0, 0], [screen_w, 0], [screen_w, screen_h], [0, screen_h]], np.float64)


def homography_from_points(src, dst):
    """Least-squares homography (DLT) for >= 4 point pairs. Pure numpy, normalised."""
    src = np.asarray(src, np.float64).reshape(-1, 2)
    dst = np.asarray(dst, np.float64).reshape(-1, 2)
    if len(src) < 4 or len(src) != len(dst):
        raise ValueError("need at least 4 matching points")

    def normaliser(p):
        c = p.mean(axis=0)
        s = np.sqrt(2) / max(np.mean(np.linalg.norm(p - c, axis=1)), 1e-12)
        return np.array([[s, 0, -s * c[0]], [0, s, -s * c[1]], [0, 0, 1]])

    ts, td = normaliser(src), normaliser(dst)
    ps = apply_homography(ts, src)
    pd = apply_homography(td, dst)
    rows = []
    for (x, y), (u, v) in zip(ps, pd):
        rows.append([-x, -y, -1, 0, 0, 0, u * x, u * y, u])
        rows.append([0, 0, 0, -x, -y, -1, v * x, v * y, v])
    _, _, vt = np.linalg.svd(np.asarray(rows))
    hn = vt[-1].reshape(3, 3)
    h = np.linalg.inv(td) @ hn @ ts
    return h / h[2, 2]


def apply_homography(h, pts):
    """Map (N, 2) points (or one (2,) point) through the 3x3 homography `h`."""
    pts = np.asarray(pts, np.float64)
    single = pts.ndim == 1
    p = pts.reshape(-1, 2)
    q = np.hstack([p, np.ones((len(p), 1))]) @ np.asarray(h).T
    out = q[:, :2] / q[:, 2:3]
    return out[0] if single else out


def reprojection_error(h, src, dst):
    """Mean distance (pixels in `dst` space) between h(src) and dst."""
    return float(np.mean(np.linalg.norm(apply_homography(h, src) - np.asarray(dst, float), axis=1)))


@dataclass
class Calibration:
    corners: np.ndarray                 # (4, 2) camera pixels: TL, TR, BR, BL
    screen_w: int
    screen_h: int
    method: str = "clicked"
    created: float = field(default_factory=time.time)

    def __post_init__(self):
        self.corners = np.asarray(self.corners, np.float64).reshape(4, 2)
        self.H = homography_from_points(self.corners, screen_corners(self.screen_w, self.screen_h))
        self.error_px = reprojection_error(self.H, self.corners, screen_corners(self.screen_w, self.screen_h))

    @property
    def ok(self):
        return self.error_px < MAX_REPROJECTION_PX

    def to_screen(self, pts):
        return apply_homography(self.H, pts)

    def contains(self, screen_pt, margin=0.0):
        x, y = screen_pt
        return -margin <= x <= self.screen_w + margin and -margin <= y <= self.screen_h + margin

    def to_dict(self):
        return {"corners": self.corners.tolist(), "screen": [self.screen_w, self.screen_h],
                "method": self.method, "error_px": round(self.error_px, 4), "created": self.created}

    @classmethod
    def from_dict(cls, d):
        w, h = d["screen"]
        return cls(np.array(d["corners"]), int(w), int(h), d.get("method", "clicked"), d.get("created", 0.0))

    def save(self, path):
        from .config import expand
        p = expand(path)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(self.to_dict(), indent=2))
        return p


def load_calibration(path, screen_size=None):
    """Saved calibration, or None if missing, broken, or made for another screen size."""
    from .config import expand
    p = expand(path)
    if not p.exists():
        return None
    try:
        calib = Calibration.from_dict(json.loads(p.read_text()))
    except (ValueError, KeyError, TypeError):
        return None
    if screen_size is not None and (calib.screen_w, calib.screen_h) != tuple(screen_size):
        return None
    return calib


def click_corners(capture, screen_w, screen_h, window="Calibration - click 4 corners"):
    """Interactive clicked-corner calibration (needs a display). Esc cancels -> None.

    The full camera image is shown here only so the corners can be clicked; nothing is saved
    except the 4 corner coordinates.
    """
    import cv2
    pts = []

    def on_mouse(event, x, y, *_):
        if event == cv2.EVENT_LBUTTONDOWN and len(pts) < 4:
            pts.append((x, y))

    cv2.namedWindow(window)
    cv2.setMouseCallback(window, on_mouse)
    while len(pts) < 4:
        frame = capture.read(timeout=0.5)
        if frame is None:
            continue
        img = frame.image.copy()
        for p in pts:
            cv2.circle(img, p, 8, (0, 80, 255), -1)
        if len(pts) > 1:
            cv2.polylines(img, [np.array(pts, np.int32)], False, (0, 80, 255), 2)
        cv2.putText(img, f"Click the {CORNER_NAMES[len(pts)]} corner of the board (Esc = cancel)",
                    (20, 40), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 80, 255), 2)
        cv2.imshow(window, img)
        if cv2.waitKey(1) & 0xFF == 27:
            break
    cv2.destroyWindow(window)
    if len(pts) < 4:
        return None
    return Calibration(np.array(pts, np.float64), screen_w, screen_h, method="clicked")
