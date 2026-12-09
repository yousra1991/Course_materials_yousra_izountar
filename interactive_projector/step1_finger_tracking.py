"""
Step 1 - Finger tracking on a white wall (no projector needed).

What it does
  1. You click the 4 corners of the white area in the camera image (calibration).
  2. The index fingertip is tracked with MediaPipe Hands.
  3. Its position is translated to screen coordinates (homography).
  4. Gestures are recognised: POINT, PINCH, TWO, OPEN, FIST, SWIPE_L / SWIPE_R.
  5. Events (move, click, drag, scroll, swipe) are printed, shown on a virtual
     screen, and optionally sent to the real mouse (key M).

Keys
  C  recalibrate (click TL, TR, BR, BL)     M  mouse control on / off
  Q  quit                                   (mouse control is OFF at start)
"""
import json, math, os, time
from collections import deque

import cv2
import numpy as np
import mediapipe as mp

CAM_ID = 0
CALIB_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "calib.json")
PINCH_RATIO = 0.35        # thumb-index distance / hand size below this = pinch
STABLE_FRAMES = 3         # a gesture must last this many frames to count
CLICK_MAX_MS = 600        # pinch released before this (without moving) = click
DRAG_MIN_PX = 15          # movement during pinch above this = drag
SWIPE_SPEED = 1.8         # screen widths per second
SWIPE_COOLDOWN = 0.8      # seconds

try:
    from pynput.mouse import Controller, Button
    mouse = Controller()
except Exception:  # pynput missing or no display
    mouse = None

try:
    import tkinter
    _r = tkinter.Tk(); SCREEN_W, SCREEN_H = _r.winfo_screenwidth(), _r.winfo_screenheight(); _r.destroy()
except Exception:
    SCREEN_W, SCREEN_H = 1920, 1080


# ---------- smoothing: One-Euro filter ----------
class OneEuro:
    def __init__(self, min_cutoff=1.2, beta=0.02, d_cutoff=1.0):
        self.mc, self.beta, self.dc = min_cutoff, beta, d_cutoff
        self.x = self.dx = self.t = None

    @staticmethod
    def _a(cutoff, dt):
        tau = 1.0 / (2 * math.pi * cutoff)
        return 1.0 / (1.0 + tau / dt)

    def __call__(self, x, t):
        x = np.asarray(x, float)
        if self.t is None:
            self.x, self.dx, self.t = x, np.zeros_like(x), t
            return x
        dt = max(t - self.t, 1e-3)
        dx = (x - self.x) / dt
        self.dx = self.dx + self._a(self.dc, dt) * (dx - self.dx)
        cutoff = self.mc + self.beta * np.linalg.norm(self.dx)
        self.x = self.x + self._a(cutoff, dt) * (x - self.x)
        self.t = t
        return self.x

    def reset(self):
        self.t = None


# ---------- calibration ----------
def load_calib():
    if os.path.exists(CALIB_FILE):
        with open(CALIB_FILE) as f:
            return np.array(json.load(f)["corners"], np.float32)
    return None


def homography(corners):
    dst = np.array([[0, 0], [SCREEN_W, 0], [SCREEN_W, SCREEN_H], [0, SCREEN_H]], np.float32)
    return cv2.getPerspectiveTransform(corners, dst)


def calibrate(cap):
    pts = []
    names = ["TOP-LEFT", "TOP-RIGHT", "BOTTOM-RIGHT", "BOTTOM-LEFT"]
    win = "Calibration"
    cv2.namedWindow(win)
    cv2.setMouseCallback(win, lambda e, x, y, *_: pts.append((x, y)) if e == cv2.EVENT_LBUTTONDOWN and len(pts) < 4 else None)
    while len(pts) < 4:
        ok, frame = cap.read()
        if not ok:
            continue
        frame = cv2.flip(frame, 1)
        for p in pts:
            cv2.circle(frame, p, 8, (0, 80, 255), -1)
        if len(pts) > 1:
            cv2.polylines(frame, [np.array(pts)], False, (0, 80, 255), 2)
        cv2.putText(frame, f"Click {names[len(pts)]} corner of the white area", (20, 40),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 80, 255), 2)
        cv2.imshow(win, frame)
        if cv2.waitKey(1) & 0xFF == 27:
            break
    cv2.destroyWindow(win)
    if len(pts) < 4:
        return None
    corners = np.array(pts, np.float32)
    with open(CALIB_FILE, "w") as f:
        json.dump({"corners": corners.tolist(), "screen": [SCREEN_W, SCREEN_H]}, f)
    print("[calib] saved", CALIB_FILE)
    return corners


# ---------- gestures ----------
def _d(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def classify(lm):
    """lm: 21 (x, y) points in camera pixels. Returns gesture name."""
    wrist = lm[0]
    hand = _d(wrist, lm[9]) or 1.0
    if _d(lm[4], lm[8]) / hand < PINCH_RATIO:
        return "PINCH"
    up = [_d(wrist, lm[t]) > _d(wrist, lm[p]) * 1.1 for t, p in ((8, 6), (12, 10), (16, 14), (20, 18))]
    thumb = _d(lm[4], lm[5]) > _d(lm[3], lm[5]) * 1.05
    if all(up):
        return "OPEN"
    if up == [True, False, False, False]:
        return "POINT"
    if up == [True, True, False, False]:
        return "TWO"
    if not any(up) and not thumb:
        return "FIST"
    return "OTHER"


# ---------- interaction (state machine) ----------
class Interaction:
    def __init__(self):
        self.state = "IDLE"
        self.cand, self.count, self.gesture = None, 0, None
        self.press_t, self.press_pos = 0, None
        self.hist = deque(maxlen=8)
        self.last_swipe = 0
        self.last_scroll_y = None
        self.mouse_on = False

    def stable(self, g):
        if g == self.cand:
            self.count += 1
        else:
            self.cand, self.count = g, 1
        if self.count >= STABLE_FRAMES:
            self.gesture = g
        return self.gesture

    def send(self, kind, pos=None, amount=0):
        if not (self.mouse_on and mouse):
            return
        if pos is not None:
            mouse.position = (int(pos[0]), int(pos[1]))
        if kind == "down":
            mouse.press(Button.left)
        elif kind == "up":
            mouse.release(Button.left)
        elif kind == "click":
            mouse.click(Button.left)
        elif kind == "scroll":
            mouse.scroll(0, amount)

    def update(self, g, pos, t):
        """Returns a list of event strings for this frame."""
        ev = []
        if g is None:                                   # no hand
            if self.state == "DRAGGING":
                self.send("up"); ev.append("drag_end")
            self.state, self.gesture, self.cand = "IDLE", None, None
            self.hist.clear(); self.last_scroll_y = None
            return ev
        g = self.stable(g)
        self.hist.append((t, pos[0]))

        if g == "OPEN" and len(self.hist) >= 4 and t - self.last_swipe > SWIPE_COOLDOWN:
            (t0, x0), (t1, x1) = self.hist[0], self.hist[-1]
            v = (x1 - x0) / SCREEN_W / max(t1 - t0, 1e-3)
            if abs(v) > SWIPE_SPEED:
                self.last_swipe = t
                ev.append("SWIPE_R" if v > 0 else "SWIPE_L")
                if self.mouse_on and mouse:
                    from pynput.keyboard import Controller as K, Key
                    K().tap(Key.right if v > 0 else Key.left)

        if self.state in ("IDLE", "HOVER"):
            self.state = "HOVER"
            if g == "PINCH":
                self.state, self.press_t, self.press_pos = "PRESSED", t, pos
                ev.append("pinch_start")
            elif g == "POINT":
                self.send("move", pos); ev.append("move")
            if g == "TWO":
                if self.last_scroll_y is not None:
                    dy = (self.last_scroll_y - pos[1]) / 40
                    if abs(dy) >= 1:
                        self.send("scroll", amount=int(dy)); ev.append(f"scroll {int(dy)}")
                        self.last_scroll_y = pos[1]
                else:
                    self.last_scroll_y = pos[1]
            else:
                self.last_scroll_y = None
        elif self.state == "PRESSED":
            if g != "PINCH":
                if (t - self.press_t) * 1000 < CLICK_MAX_MS:
                    self.send("click", self.press_pos); ev.append("CLICK")
                self.state = "HOVER"
            elif _d(pos, self.press_pos) > DRAG_MIN_PX:
                self.state = "DRAGGING"
                self.send("down", self.press_pos); ev.append("drag_start")
        elif self.state == "DRAGGING":
            if g == "PINCH":
                self.send("move", pos); ev.append("drag")
            else:
                self.send("up", pos); ev.append("drag_end"); self.state = "HOVER"
        return ev


# ---------- main ----------
def main():
    cap = cv2.VideoCapture(CAM_ID)
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280); cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
    if not cap.isOpened():
        raise SystemExit("Camera not found: change CAM_ID at the top of the file.")
    corners = load_calib()
    if corners is None:
        corners = calibrate(cap)
        if corners is None:
            return
    H = homography(corners)

    hands = mp.solutions.hands.Hands(max_num_hands=1, model_complexity=0,
                                     min_detection_confidence=0.6, min_tracking_confidence=0.5)
    draw = mp.solutions.drawing_utils
    filt, inter = OneEuro(), Interaction()
    vs_scale = 480 / SCREEN_W                       # virtual screen preview size
    trail = deque(maxlen=60)
    fps_t, fps = time.time(), 0.0

    print("x, y, gesture, state, events   (M = mouse on/off, C = recalibrate, Q = quit)")
    while True:
        ok, frame = cap.read()
        if not ok:
            continue
        frame = cv2.flip(frame, 1)
        t = time.time()
        res = hands.process(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
        h, w = frame.shape[:2]
        cv2.polylines(frame, [corners.astype(int)], True, (0, 80, 255), 2)

        g, spos, events = None, None, []
        if res.multi_hand_landmarks:
            hl = res.multi_hand_landmarks[0]
            draw.draw_landmarks(frame, hl, mp.solutions.hands.HAND_CONNECTIONS)
            lm = [(p.x * w, p.y * h) for p in hl.landmark]
            g = classify(lm)
            tip = lm[8] if g != "PINCH" else ((lm[4][0] + lm[8][0]) / 2, (lm[4][1] + lm[8][1]) / 2)
            sp = cv2.perspectiveTransform(np.array([[tip]], np.float32), H)[0][0]
            if 0 <= sp[0] <= SCREEN_W and 0 <= sp[1] <= SCREEN_H:
                spos = filt(sp, t)
                cv2.circle(frame, (int(tip[0]), int(tip[1])), 10, (0, 80, 255), 2)
            else:
                g = None                                 # finger outside the white area
        if spos is None:
            filt.reset()
            events = inter.update(None, None, t)
        else:
            events = inter.update(g, (float(spos[0]), float(spos[1])), t)
            trail.append((int(spos[0] * vs_scale), int(spos[1] * vs_scale)))
            print(f"{spos[0]:7.1f}, {spos[1]:7.1f}, {inter.gesture or g:6s}, {inter.state:8s}, {' '.join(events)}")

        # virtual screen: shows where the cursor would be on the real screen
        vs = np.full((int(SCREEN_H * vs_scale), int(SCREEN_W * vs_scale), 3), 255, np.uint8)
        for i in range(1, len(trail)):
            cv2.line(vs, trail[i - 1], trail[i], (200, 200, 200), 2)
        if trail and spos is not None:
            col = (0, 160, 0) if inter.state in ("PRESSED", "DRAGGING") else (255, 120, 0)
            cv2.circle(vs, trail[-1], 9, col, -1)
        if any(e in ("CLICK", "SWIPE_L", "SWIPE_R") for e in events):
            cv2.putText(vs, events[-1], (20, 60), cv2.FONT_HERSHEY_SIMPLEX, 1.4, (0, 80, 255), 3)

        fps = 0.9 * fps + 0.1 / max(t - fps_t, 1e-3); fps_t = t
        info = f"{inter.gesture or '-'} | {inter.state} | mouse {'ON' if inter.mouse_on else 'off'} | {fps:4.1f} fps"
        cv2.putText(frame, info, (20, 40), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 80, 255), 2)
        cv2.imshow("Camera", frame)
        cv2.imshow("Virtual screen", vs)

        k = cv2.waitKey(1) & 0xFF
        if k == ord("q"):
            break
        if k == ord("m"):
            inter.mouse_on = not inter.mouse_on and mouse is not None
            print("[mouse]", "ON" if inter.mouse_on else "off")
        if k == ord("c"):
            c = calibrate(cap)
            if c is not None:
                corners, H = c, homography(c)

    cap.release(); cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
