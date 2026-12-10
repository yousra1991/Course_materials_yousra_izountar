"""Main loop: landmarks -> gesture -> screen position -> events -> actions, plus the views.

Privacy: frames are never saved. The camera debug view blurs everything outside the hand box.
"""
import os
import sys
import time
from collections import Counter, deque
from dataclasses import dataclass, field

import numpy as np

from .actions import Actions
from .calibration import Calibration, click_corners, load_calibration
from .config import screen_size
from .gestures import classify, cursor_point
from .mapper import Mapper
from .state_machine import DRAGGING, PRESSED, Interaction
from . import synth

PREVIEW_W = 480
LOUD_EVENTS = ("click", "drag_start", "drag_end", "scroll", "swipe_left", "swipe_right", "toggle_control")


@dataclass
class StepResult:
    gesture: str = None          # raw gesture of this frame (None = no hand on the board)
    pos: tuple = None            # filtered screen position
    events: list = field(default_factory=list)


class Pipeline:
    """Everything after the tracker. Pure logic: testable with synthetic landmarks."""

    def __init__(self, cfg, calibration, actions, screen):
        self.cfg, self.calibration, self.actions, self.screen = cfg, calibration, actions, screen
        self.mapper = Mapper.from_config(calibration, cfg["filter"])
        self.interaction = Interaction.from_config(cfg, screen[0])
        g = cfg["gestures"]
        self._classify_kw = dict(pinch_ratio_max=g["pinch_ratio"], extended_ratio=g["extended_ratio"],
                                 thumb_ratio=g["thumb_ratio"])

    def set_calibration(self, calibration):
        self.calibration = calibration
        self.mapper = Mapper.from_config(calibration, self.cfg["filter"])

    def step(self, landmarks, t):
        res = StepResult()
        if landmarks is not None:
            res.gesture = classify(landmarks, **self._classify_kw)
            res.pos = self.mapper.map(cursor_point(landmarks, res.gesture), t)
            if res.pos is None:
                res.gesture = None                     # finger outside the board
        else:
            self.mapper.reset()
        res.events = self.interaction.update(res.gesture, res.pos, t)
        self.actions.apply(res.events)
        return res


# ------------------------------------------------------------------ drawing helpers
def privacy_view(image, box=None, margin=1.3, block=24):
    """Copy of `image` pixelated everywhere except inside the hand `box` (x0, y0, x1, y1)."""
    import cv2
    h, w = image.shape[:2]
    small = cv2.resize(image, (max(1, w // block), max(1, h // block)), interpolation=cv2.INTER_AREA)
    out = cv2.resize(small, (w, h), interpolation=cv2.INTER_NEAREST)
    out = cv2.GaussianBlur(out, (0, 0), block / 2)
    if box is not None:
        x0, y0, x1, y1 = box
        cx, cy, hw, hh = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2 * margin, (y1 - y0) / 2 * margin
        x0, x1 = int(max(0, cx - hw)), int(min(w, cx + hw))
        y0, y1 = int(max(0, cy - hh)), int(min(h, cy + hh))
        if x1 > x0 and y1 > y0:
            out[y0:y1, x0:x1] = image[y0:y1, x0:x1]
    return out


def draw_hand(img, lm, color=(0, 200, 255)):
    import cv2
    pts = [(int(x), int(y)) for x, y in lm]
    for a, b in synth.HAND_CONNECTIONS:
        cv2.line(img, pts[a], pts[b], color, 2)
    for p in pts:
        cv2.circle(img, p, 3, (255, 255, 255), -1)


class VirtualScreen:
    """Small window that shows where the cursor would be on the real screen."""

    def __init__(self, screen):
        self.screen = screen
        self.scale = PREVIEW_W / screen[0]
        self.trail = deque(maxlen=60)
        self.banner, self.banner_until = "", 0.0

    def render(self, res, state, t, control_on):
        import cv2
        sw, sh = self.screen
        vs = np.full((int(sh * self.scale), int(sw * self.scale), 3), 255, np.uint8)
        if res.pos is not None:
            self.trail.append((int(res.pos[0] * self.scale), int(res.pos[1] * self.scale)))
        else:
            self.trail.clear()
        for a, b in zip(self.trail, list(self.trail)[1:]):
            cv2.line(vs, a, b, (200, 200, 200), 2)
        if self.trail:
            col = (0, 160, 0) if state in (PRESSED, DRAGGING) else (255, 120, 0)
            cv2.circle(vs, self.trail[-1], 9, col, -1)
        for ev in res.events:
            if ev.kind in LOUD_EVENTS:
                self.banner, self.banner_until = ev.label, t + 0.8
        if t < self.banner_until:
            cv2.putText(vs, self.banner, (20, 60), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (0, 80, 255), 3)
        cv2.putText(vs, f"control {'ON' if control_on else 'off'}", (10, vs.shape[0] - 12),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 200) if control_on else (120, 120, 120), 1)
        return vs


def display_available():
    if sys.platform in ("win32", "darwin"):
        return True
    return bool(os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY"))


def _log(res, interaction):
    loud = [e.label for e in res.events if e.kind in LOUD_EVENTS]
    if loud:
        pos = f"{res.pos[0]:7.1f}, {res.pos[1]:7.1f}" if res.pos else "      -,       -"
        print(f"{pos}  {interaction.gesture or '-':6s} {interaction.state:8s} {' '.join(loud)}")


# ------------------------------------------------------------------ demo (no camera)
def demo_calibration(screen):
    return Calibration(np.array(synth.DEMO_BOARD, float), screen[0], screen[1], method="demo")


def run_demo(cfg, show=None, frames=None, realtime=None, loop=None):
    """Synthetic hand through the whole pipeline. Mouse control can never turn on here.
    Returns a Counter of event labels."""
    show = display_available() if show is None else show
    realtime = show if realtime is None else realtime
    loop = show if loop is None else loop
    screen = screen_size(cfg)
    actions = Actions(cfg["actions"], available=False)
    pipe = Pipeline(cfg, demo_calibration(screen), actions, screen)
    vscreen = VirtualScreen(screen) if show else None
    counts, n, fps, t_offset = Counter(), 0, 30, 0.0
    print("[demo] synthetic hand, no camera. Mouse control is disabled in the demo. Q = quit")
    try:
        while True:
            last_t = 0.0
            for t, lm, _ in synth.demo_frames(fps):
                t += t_offset
                last_t = t
                start = time.monotonic()
                res = pipe.step(lm, t)
                counts.update(e.label for e in res.events if e.kind in LOUD_EVENTS)
                _log(res, pipe.interaction)
                if show and not _show_demo(lm, res, pipe, vscreen, t):
                    return counts
                n += 1
                if frames is not None and n >= frames:
                    return counts
                if realtime:
                    time.sleep(max(0.0, 1 / fps - (time.monotonic() - start)))
            if not loop:
                return counts
            t_offset = last_t + 1.0 / fps
    finally:
        if show:
            import cv2
            cv2.destroyAllWindows()
        print("[demo] events:", dict(counts))


def _show_demo(lm, res, pipe, vscreen, t):
    import cv2
    cw, ch = synth.DEMO_CAMERA
    cam = np.full((ch, cw, 3), 40, np.uint8)
    cv2.polylines(cam, [np.array(synth.DEMO_BOARD, np.int32)], True, (0, 80, 255), 2)
    if lm is not None:
        draw_hand(cam, lm)
    cv2.putText(cam, f"SYNTHETIC  {pipe.interaction.gesture or '-'} | {pipe.interaction.state}",
                (20, 40), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 200, 255), 2)
    try:
        cv2.imshow("Hand Board demo - synthetic camera", cv2.resize(cam, (cw // 2, ch // 2)))
        cv2.imshow("Virtual screen", vscreen.render(res, pipe.interaction.state, t, False))
        return (cv2.waitKey(1) & 0xFF) not in (ord("q"), 27)
    except cv2.error as exc:
        print(f"[demo] no display ({exc}); use --headless")
        return False


# ------------------------------------------------------------------ camera
def run_camera(cfg, index=None, show=None, recalibrate=False, frames=None):
    from .capture import CameraCapture
    from .hand_tracker import HandTracker
    import cv2

    show = display_available() if show is None else show
    cam_cfg = dict(cfg["camera"])
    if index is not None:
        cam_cfg["index"] = index
    screen = screen_size(cfg)
    calib_file = cfg["calibration_file"]
    actions = Actions(cfg["actions"])                       # control OFF at start
    with CameraCapture(cam_cfg["index"], cam_cfg["width"], cam_cfg["height"], cam_cfg["fps"],
                       cam_cfg["mirror"]) as cap, \
            HandTracker(cfg["model"], cfg.get("dominant_hand", "any")) as tracker:
        calib = None if recalibrate else load_calibration(calib_file, screen)
        if calib is None:
            if not show:
                raise SystemExit("No calibration found: run once with a display to click the 4 corners.")
            calib = click_corners(cap, *screen)
            if calib is None:
                return
            print("[calib] saved", calib.save(calib_file), f"(error {calib.error_px:.2f} px)")
        pipe = Pipeline(cfg, calib, actions, screen)
        vscreen = VirtualScreen(screen)
        fps, prev_t, n = 0.0, None, 0
        print("x, y, gesture, state, events   (M = mouse on/off, C = recalibrate, Q = quit)")
        while True:
            frame = cap.read(timeout=1.0)
            if frame is None:
                if cap.error:
                    raise SystemExit(cap.error)
                continue
            hand = tracker.process(frame.image, frame.t)
            res = pipe.step(hand.landmarks if hand is not None else None, frame.t)
            _log(res, pipe.interaction)
            if prev_t is not None:
                fps = 0.9 * fps + 0.1 / max(frame.t - prev_t, 1e-3)
            prev_t = frame.t
            n += 1
            if frames is not None and n >= frames:
                break
            if not show:
                continue
            view = privacy_view(frame.image, hand.box() if hand is not None else None)
            cv2.polylines(view, [calib.corners.astype(np.int32)], True, (0, 80, 255), 2)
            if hand is not None:
                draw_hand(view, hand.landmarks)
            info = (f"{pipe.interaction.gesture or '-'} | {pipe.interaction.state} | "
                    f"mouse {'ON' if actions.enabled else 'off'} | {fps:4.1f} fps")
            cv2.putText(view, info, (20, 40), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 80, 255), 2)
            cv2.imshow("Camera (blurred outside the hand)", view)
            cv2.imshow("Virtual screen", vscreen.render(res, pipe.interaction.state, frame.t, actions.enabled))
            k = cv2.waitKey(1) & 0xFF
            if k in (ord("q"), 27):
                break
            if k == ord("m"):
                print("[mouse]", "ON" if actions.toggle() else "off")
            if k == ord("c"):
                actions.set_enabled(False)
                new = click_corners(cap, *screen)
                if new is not None:
                    print("[calib] saved", new.save(calib_file), f"(error {new.error_px:.2f} px)")
                    pipe.set_calibration(new)
                    calib = new
        actions.set_enabled(False)
        if show:
            cv2.destroyAllWindows()
