"""Concept video of the interactive board architecture: Pose -> hand crop -> Hand -> homography -> action.

A synthetic teacher (seen from the projector camera, behind) uses the projected board:
raise arm = control on, near mode (index fingertip = cursor, pinch = click, pinch+move = drag,
open-hand swipe = next slide), far mode (arm ray + dwell = click, arms spread = zoom).

    python make_board_demo.py out.mp4
"""
import math
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

FPS, DUR = 30, 24.0
VW, VH, PW = 960, 720, 400
BX0, BY0, BW, BH = 200, 70, 560, 315            # projected board in the image

# colours (RGB)
NAVY, CARD = (28, 34, 66), (42, 50, 88)
LIME, CYAN, PURPLE, ORANGE = (200, 240, 60), (60, 200, 240), (150, 140, 230), (255, 120, 40)
WHITE, DIM, MUTED, GREEN, RED = (245, 245, 245), (160, 170, 185), (105, 115, 130), (120, 220, 120), (245, 90, 90)
SKIN, SHIRT, PANTS, HAIR = (205, 165, 135), (70, 105, 140), (45, 50, 62), (40, 32, 28)


def bgr(c):
    return (c[2], c[1], c[0])


def font(size, bold=False):
    for f in (["Inter-Bold.otf", "DejaVuSans-Bold.ttf"] if bold else ["Inter-Medium.otf", "DejaVuSans.ttf"]):
        for d in ("/usr/share/fonts/opentype/inter/", "/usr/share/fonts/truetype/dejavu/", ""):
            try:
                return ImageFont.truetype(d + f, size)
            except OSError:
                pass
    return ImageFont.load_default()


FT = {k: font(*v) for k, v in {"h1": (24, True), "h2": (15, True), "b": (13,), "s": (11,), "big": (30, True),
                               "cap": (19, True), "capb": (17,), "toast": (26, True), "slt": (26, True),
                               "slb": (17,), "sls": (13,)}.items()}


def ease(k):
    k = min(max(k, 0.0), 1.0)
    return 0.5 - 0.5 * math.cos(math.pi * k)


def track(keys, t):
    """Piecewise eased interpolation of tuples: keys = [(time, value), ...]."""
    if t <= keys[0][0]:
        return np.array(keys[0][1], float)
    for (t0, a), (t1, b) in zip(keys, keys[1:]):
        if t <= t1:
            k = ease((t - t0) / max(t1 - t0, 1e-6))
            return np.array(a, float) + (np.array(b, float) - a) * k
    return np.array(keys[-1][1], float)


def board_pt(u, v):
    """Board coordinates (0-1) to image pixels."""
    return np.array([BX0 + u * BW, BY0 + v * BH])


# ---------------------------------------------------------------- script
POS = [(0, (850, 505, .78)), (1.5, (600, 505, .78)), (6.7, (600, 505, .78)), (7.4, (420, 505, .78)),
       (11.9, (420, 505, .78)), (12.0, (440, 505, .78)), (14.2, (470, 640, 1.2)), (24, (470, 640, 1.2))]
ELLIPSE_C, ELLIPSE_R = board_pt(.42, .73), (62, 16)
P_START, P_BTN = board_pt(.71, .74), board_pt(.82, .86)
BARS = [board_pt(.18 + i * .16, .62) for i in range(5)]

# (time, gesture vector name)
GESTURES = [(0, "relaxed"), (3.6, "relaxed"), (3.9, "point"), (5.95, "point"), (6.15, "pinch"), (6.45, "pinch"),
            (6.65, "point"), (6.8, "relaxed"), (7.5, "relaxed"), (7.8, "point"), (7.95, "pinch"), (9.55, "pinch"),
            (9.75, "point"), (10.0, "point"), (10.2, "open"), (11.3, "open"), (11.6, "relaxed"), (14.4, "relaxed"),
            (14.7, "point"), (18.6, "point"), (18.9, "open"), (20.6, "open"), (20.9, "relaxed"), (24, "relaxed")]
HANDS = {"relaxed": ([.45, .35, .3, .3, .3], 0), "point": ([.35, 1, 0, 0, 0], 0),
         "pinch": ([.6, .6, 0, 0, 0], 1), "open": ([1, 1, 1, 1, 1], 0)}
GNAME = {"relaxed": "RELAXED", "point": "POINT", "pinch": "PINCH", "open": "OPEN"}

EVENTS = [(0.5, "POSE", "33 landmarks"), (3.0, "CONTROL ON", "arm raised 1 s"),
          (3.9, "MODE NEAR", "hand 26 px, crop x6"), (6.2, "CLICK", "Lancer le quiz"),
          (8.0, "DRAG START", "annotate"), (9.6, "DRAG END", "circle drawn"), (10.85, "SWIPE", "next slide"),
          (13.2, "MODE FAR", "2 m from board"), (17.4, "DWELL CLICK", "bar Q3"), (19.5, "ZOOM", "x1.35"),
          (22.4, "CONTROL OFF", "arm raised 1 s")]

CAPTIONS = [(0, "1. La caméra du projecteur détecte l'enseignant : Pose Landmarker, 33 points"),
            (1.6, "2. Bras levé 1 seconde : activation du contrôle"),
            (3.7, "3. Mode PROCHE : la main fait ~26 px, on recadre autour du poignet (zoom x6) pour Hand Landmarker"),
            (5.6, "4. Le bout de l'index est le curseur. Pincer = clic"),
            (7.4, "5. Pincer + déplacer = glisser : annoter la diapositive"),
            (10.0, "6. Main ouverte + geste rapide = diapositive suivante"),
            (11.9, "7. L'enseignant s'éloigne : il ne peut plus toucher, mode LOIN (direction épaule → poignet)"),
            (14.6, "8. Pointer avec le bras + rester 1 seconde = clic à distance"),
            (18.6, "9. Les deux bras écartés = zoom"),
            (20.7, "10. Bras levé 1 seconde : désactivation")]


def gesture(t):
    """Finger extensions (5) and pinch amount, smoothly interpolated, plus the dominant name."""
    keys = [(tk, HANDS[n][0] + [HANDS[n][1]]) for tk, n in GESTURES]
    v = track(keys, t)
    name = min(HANDS, key=lambda n: np.abs(np.array(HANDS[n][0] + [HANDS[n][1]]) - v).sum())
    return v[:5], v[5], name


def cursor_target(t):
    if t < 3.9:
        return P_START
    if t < 5.9:
        return track([(3.9, P_START), (5.0, board_pt(.62, .78)), (5.9, P_BTN)], t)
    if t < 6.8:
        return P_BTN
    if t < 8.0:
        return ELLIPSE_C + [ELLIPSE_R[0], 0]
    if t < 9.6:
        a = (t - 8.0) / 1.6 * 2 * math.pi
        return ELLIPSE_C + [ELLIPSE_R[0] * math.cos(a), -ELLIPSE_R[1] * math.sin(a)]
    if t < 10.4:
        return track([(9.6, ELLIPSE_C + [ELLIPSE_R[0], 0]), (10.4, board_pt(.5, .76))], t)
    if t < 11.4:
        return track([(10.45, board_pt(.5, .76)), (10.9, board_pt(.2, .74))], t)
    return track([(14.7, BARS[0]), (15.7, BARS[1]), (16.3, BARS[2]), (17.6, BARS[2]), (18.5, BARS[3])], t)


def arm_mode(t):
    """Blend weights for the right arm: down, raise, touch, ray, spread."""
    keys = [(0, (1, 0, 0, 0, 0)), (1.6, (1, 0, 0, 0, 0)), (2.0, (0, 1, 0, 0, 0)), (3.3, (0, 1, 0, 0, 0)),
            (3.8, (0, 0, 1, 0, 0)), (6.7, (0, 0, 1, 0, 0)), (6.9, (1, 0, 0, 0, 0)), (7.4, (1, 0, 0, 0, 0)),
            (7.7, (0, 0, 1, 0, 0)), (11.3, (0, 0, 1, 0, 0)), (11.8, (1, 0, 0, 0, 0)), (14.3, (1, 0, 0, 0, 0)),
            (14.7, (0, 0, 0, 1, 0)), (18.5, (0, 0, 0, 1, 0)), (19.0, (0, 0, 0, 0, 1)), (20.6, (0, 0, 0, 0, 1)),
            (21.0, (1, 0, 0, 0, 0)), (21.2, (1, 0, 0, 0, 0)), (21.6, (0, 1, 0, 0, 0)), (22.6, (0, 1, 0, 0, 0)),
            (23.1, (1, 0, 0, 0, 0)), (24, (1, 0, 0, 0, 0))]
    return track(keys, t)


def ik(sh, wr, l1, l2, side):
    d = np.linalg.norm(wr - sh)
    if d > l1 + l2 - 1:
        wr = sh + (wr - sh) / d * (l1 + l2 - 1)
        d = l1 + l2 - 1
    d = max(d, abs(l1 - l2) + 1)
    a = (l1 ** 2 - l2 ** 2 + d ** 2) / (2 * d)
    h = math.sqrt(max(l1 ** 2 - a ** 2, 0))
    u = (wr - sh) / (np.linalg.norm(wr - sh) + 1e-9)
    p, n = sh + a * u, np.array([-u[1], u[0]])
    e1, e2 = p + h * n, p - h * n
    return (e1 if e1[1] + .3 * (e1[0] - sh[0]) * side > e2[1] + .3 * (e2[0] - sh[0]) * side else e2), wr


def body(t):
    hx, hy, s = track(POS, t)
    v = (track(POS, t + .05) - track(POS, t - .05))[:2] / .1
    walking = np.linalg.norm(v) > 20
    k = {}
    k["hipL"], k["hipR"] = np.array([hx - 30 * s, hy]), np.array([hx + 30 * s, hy])
    k["shL"], k["shR"] = np.array([hx - 55 * s, hy - 150 * s]), np.array([hx + 55 * s, hy - 150 * s])
    k["head"] = np.array([hx, hy - 200 * s])
    sw = math.sin(t * 9) * 18 * s if walking else 0
    for side, sg in (("L", 1), ("R", -1)):
        k["knee" + side] = k["hip" + side] + [sg * sw * .3, 105 * s]
        k["ank" + side] = k["knee" + side] + [sg * sw, 100 * s]
    l1, l2 = 85 * s, 80 * s
    w = arm_mode(t)
    sh = k["shR"]
    tgt = cursor_target(t)
    ray_dir = (tgt - sh) / (np.linalg.norm(tgt - sh) + 1e-9)
    cands = [sh + [14 * s, 160 * s], sh + [8 * s, -162 * s], tgt + [6 * s, 26 * s],
             sh + ray_dir * (l1 + l2) * .4, sh + [162 * s, -8 * s]]
    wr = sum(wi * c for wi, c in zip(w, cands))
    k["elR"], k["wrR"] = ik(sh, wr, l1, l2, 1)
    k["elR"] = k["elR"] + ((sh + k["wrR"]) / 2 - k["elR"]) * w[3]   # arm pointing away: straight, foreshortened
    wl = (1 - w[4]) * (k["shL"] + [-14 * s, 160 * s]) + w[4] * (k["shL"] + [-162 * s, -8 * s])
    k["elL"], k["wrL"] = ik(k["shL"], wl, l1, l2, -1)
    ext, pinch, gname = gesture(t)
    d = k["wrR"] - k["elR"]
    k["tip"] = k["wrR"] + d / (np.linalg.norm(d) + 1e-9) * 24 * s * (0.4 + 0.6 * ext[1])
    return k, s, w, (ext, pinch, gname)


# ---------------------------------------------------------------- slides
def slide(n, clicked=False, highlight=False):
    im = Image.new("RGB", (BW, BH), (252, 252, 250))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, BW, 46], fill=(28, 60, 110))
    if n == 1:
        d.text((22, 9), "Chapitre 3 : Interaction gestuelle", font=FT["slt"], fill=WHITE)
        for i, s in enumerate(["Entrées : main, corps, regard", "Retour visuel immédiat",
                               "Latence < 100 ms et précision", "Robustesse à la lumière"]):
            d.ellipse([30, 79 + i * 42, 38, 87 + i * 42], fill=(28, 60, 110))
            d.text((50, 70 + i * 42), s, font=FT["slb"], fill=(30, 30, 40))
        x0, y0 = int(.82 * BW - 70), int(.86 * BH - 18)
        d.rounded_rectangle([x0, y0, x0 + 140, y0 + 36], 8, fill=(40, 170, 90) if clicked else (255, 120, 40))
        d.text((x0 + 12, y0 + 8), "Quiz lancé ✓" if clicked else "Lancer le quiz", font=FT["sls"], fill=WHITE)
    else:
        d.text((22, 9), "Résultats du quiz", font=FT["slt"], fill=WHITE)
        vals = [.55, .72, .9, .64, .8]
        base = int(.86 * BH)
        for i, v in enumerate(vals):
            x = int((.18 + i * .16) * BW) - 26
            top = base - int(v * 170)
            col = (255, 120, 40) if highlight and i == 2 else (28, 60, 110)
            d.rectangle([x, top, x + 52, base], fill=col)
            d.text((x + 12, base + 6), f"Q{i + 1}", font=FT["sls"], fill=(60, 60, 70))
            if highlight and i == 2:
                d.rounded_rectangle([x - 20, top - 34, x + 74, top - 8], 6, fill=(30, 30, 40))
                d.text((x - 10, top - 30), "90 % réussite", font=FT["sls"], fill=WHITE)
        d.line([30, base, BW - 30, base], fill=(120, 120, 130), width=2)
    return cv2.cvtColor(np.array(im), cv2.COLOR_RGB2BGR)


SL = {"1": slide(1), "1c": slide(1, clicked=True), "2": slide(2), "2h": slide(2, highlight=True)}


def board_image(t, ann):
    s1 = SL["1c"] if t >= 6.2 else SL["1"]
    s2 = SL["2h"] if 17.4 <= t < 21.0 else SL["2"]
    s1 = s1.copy()
    if len(ann) > 1:
        pts = np.array([(p[0] - BX0, p[1] - BY0) for p in ann], np.int32)
        cv2.polylines(s1, [pts], False, bgr(RED), 3, cv2.LINE_AA)
    k = ease((t - 10.85) / 0.45)
    if k <= 0:
        img = s1
    elif k >= 1:
        img = s2
    else:
        off = int(k * BW)
        img = np.hstack([s1, s2])[:, off:off + BW]
    z = 1 + .35 * (ease((t - 19.2) / 1.2) - ease((t - 20.8) / .6))
    if z > 1.001:
        cx, cy = int(.5 * BW), int(.62 * BH)
        w, h = int(BW / z), int(BH / z)
        x0, y0 = min(max(cx - w // 2, 0), BW - w), min(max(cy - h // 2, 0), BH - h)
        img = cv2.resize(img[y0:y0 + h, x0:x0 + w], (BW, BH))
    return img


# ---------------------------------------------------------------- drawing
def scene(t, k, s, ann):
    img = np.zeros((VH, VW, 3), np.uint8)
    for y in range(VH):
        c = 214 - y * 0.05
        img[y] = (c - 6, c - 2, c)
    cv2.rectangle(img, (0, 560), (VW, VH), (150, 160, 172), -1)
    cv2.rectangle(img, (BX0 + 8, BY0 + 8), (BX0 + BW + 8, BY0 + BH + 8), (170, 172, 178), -1)
    img[BY0:BY0 + BH, BX0:BX0 + BW] = board_image(t, ann)
    cv2.rectangle(img, (BX0, BY0), (BX0 + BW, BY0 + BH), (90, 90, 95), 2)
    # teacher (rear view)
    P = {n: tuple(np.int32(v)) for n, v in k.items()}
    lw = max(int(26 * s), 6)
    for side in "LR":
        cv2.line(img, P["hip" + side], P["knee" + side], bgr(PANTS), lw, cv2.LINE_AA)
        cv2.line(img, P["knee" + side], P["ank" + side], bgr(PANTS), lw - 4, cv2.LINE_AA)
        cv2.ellipse(img, P["ank" + side], (int(14 * s), int(7 * s)), 0, 0, 360, (30, 30, 30), -1)
    torso = np.int32([k["shL"] - [10 * s, 0], k["shR"] + [10 * s, 0], k["hipR"] + [6 * s, 0], k["hipL"] - [6 * s, 0]])
    cv2.fillConvexPoly(img, torso, bgr(SHIRT), cv2.LINE_AA)
    for side in "LR":
        cv2.line(img, P["sh" + side], P["el" + side], bgr(SHIRT), int(20 * s), cv2.LINE_AA)
        cv2.line(img, P["el" + side], P["wr" + side], bgr(SKIN), int(15 * s), cv2.LINE_AA)
        cv2.circle(img, P["wr" + side], int(10 * s), bgr(SKIN), -1, cv2.LINE_AA)
    cv2.line(img, P["wrR"], P["tip"], bgr(SKIN), max(int(6 * s), 2), cv2.LINE_AA)
    cv2.circle(img, P["head"], int(32 * s), bgr(SKIN), -1, cv2.LINE_AA)
    cv2.ellipse(img, P["head"], (int(33 * s), int(34 * s)), 0, 160, 380, bgr(HAIR), -1, cv2.LINE_AA)
    cv2.circle(img, tuple(np.int32(k["head"] - [0, 6 * s])), int(31 * s), bgr(HAIR), -1, cv2.LINE_AA)
    return img


def skeleton(img, k, s):
    P = {n: tuple(np.int32(v)) for n, v in k.items()}
    for a, b in (("shL", "shR"), ("shL", "hipL"), ("shR", "hipR"), ("hipL", "hipR"), ("hipL", "kneeL"),
                 ("kneeL", "ankL"), ("hipR", "kneeR"), ("kneeR", "ankR"), ("shL", "elL"), ("elL", "wrL")):
        cv2.line(img, P[a], P[b], bgr(LIME), 3, cv2.LINE_AA)
    for a, b in (("shR", "elR"), ("elR", "wrR")):
        cv2.line(img, P[a], P[b], bgr(PURPLE), 3, cv2.LINE_AA)
    neck = tuple(np.int32((k["shL"] + k["shR"]) / 2))
    cv2.line(img, neck, tuple(np.int32((k["hipL"] + k["hipR"]) / 2)), bgr(LIME), 2, cv2.LINE_AA)
    for n in ("shL", "shR", "elL", "elR", "wrL", "wrR", "hipL", "hipR", "kneeL", "kneeR", "ankL", "ankR"):
        cv2.circle(img, P[n], 5, (255, 255, 255), -1, cv2.LINE_AA)
        cv2.circle(img, P[n], 5, (40, 40, 40), 1, cv2.LINE_AA)


def marker(d, p, n, col):
    x, y = int(p[0]), int(p[1])
    d.ellipse([x - 12, y - 12, x + 12, y + 12], fill=col, outline=(25, 25, 25), width=2)
    d.text((x - 4, y - 9), str(n), font=FT["h2"], fill=(20, 20, 20))


def hand_points(ext, pinch):
    """21 hand landmarks in a 150 x 150 box (wrist at the bottom)."""
    pts = np.zeros((21, 2))
    pts[0] = (75, 138)
    bases = [(58, 118), (55, 86), (72, 80), (88, 84), (102, 92)]
    lens = [(16, 14, 12), (24, 18, 15), (26, 19, 16), (24, 18, 15), (19, 14, 12)]
    for f in range(5):
        b = np.array(bases[f], float)
        ang = math.radians([-135, -97, -90, -83, -75][f])
        e = ext[f]
        start = 1 + 4 * f
        pts[start] = b if f else pts[0] + (b - pts[0]) * .6
        cur, a = pts[start].copy(), ang
        if f == 0:
            pts[start] = b
            cur = b.copy()
        for j, L in enumerate(lens[f]):
            a = a + (1 - e) * math.radians(75 if f else 35)
            cur = cur + L * np.array([math.cos(a), math.sin(a)])
            pts[start + 1 + j] = cur
    meet = np.array([47, 58])
    for idx, (tip, sub) in enumerate(((4, 3), (8, 7))):
        pts[tip] = pts[tip] + (meet - pts[tip]) * pinch
        pts[sub] = pts[sub] + ((meet + pts[sub]) / 2 - pts[sub]) * pinch * .6
    return pts


HAND_LINKS = [(0, 1), (1, 2), (2, 3), (3, 4), (0, 5), (5, 6), (6, 7), (7, 8), (5, 9), (9, 10), (10, 11), (11, 12),
              (9, 13), (13, 14), (14, 15), (15, 16), (13, 17), (0, 17), (17, 18), (18, 19), (19, 20)]


def hand_inset(ext, pinch, active):
    im = np.full((150, 150, 3), bgr((22, 26, 50)), np.uint8)
    pts = hand_points(ext, pinch)
    cols = [bgr(SKIN)] if not active else None
    poly = np.int32(pts[[0, 1, 5, 9, 13, 17]])
    cv2.fillConvexPoly(im, poly, bgr((120, 95, 80)), cv2.LINE_AA)
    for a, b in HAND_LINKS:
        cv2.line(im, tuple(np.int32(pts[a])), tuple(np.int32(pts[b])), bgr((120, 95, 80)), 9, cv2.LINE_AA)
    if active:
        for a, b in HAND_LINKS:
            cv2.line(im, tuple(np.int32(pts[a])), tuple(np.int32(pts[b])), bgr(CYAN), 2, cv2.LINE_AA)
        for i, p in enumerate(pts):
            c = ORANGE if i == 8 else (GREEN if i == 4 and pinch > .5 else WHITE)
            cv2.circle(im, tuple(np.int32(p)), 4 if i == 8 else 3, bgr(c), -1, cv2.LINE_AA)
    return im


def text(d, xy, s, f, col, anchor="la"):
    d.text(xy, s, font=FT[f], fill=col, anchor=anchor)


def chip(d, x, y, w, h, label, on, f="s"):
    d.rounded_rectangle([x, y, x + w, y + h], 6, fill=CYAN if on else CARD)
    text(d, (x + w / 2, y + h / 2), label, f, (15, 25, 40) if on else DIM, "mm")


def frame_at(t, ann, dwell_start):
    k, s, w, (ext, pinch, gname) = body(t)
    control = 3.0 <= t < 22.4
    far = t >= 13.2
    touching = control and not far and w[2] > .6
    pointing_far = control and far and w[3] > .6
    tip = k["tip"]
    pinch_ratio = 0.12 + 0.8 * (1 - pinch) + 0.3 * (ext[0] - .35)
    pressed = touching and pinch > .6
    dragging = pressed and 8.0 <= t < 9.6
    if dragging:
        ann.append(tuple(tip))
    state = "idle" if not control or (not touching and not pointing_far) else (
        "drag" if dragging else "pressed" if pressed else "hover")
    img = scene(t, k, s, ann)
    skeleton(img, k, s)
    # hand crop box
    hc = (k["wrR"] + tip) / 2
    half = int(46 * s)
    crop_on = control and (touching or w[3] > .6)
    if t > .5:
        cv2.rectangle(img, tuple(np.int32(hc - half)), tuple(np.int32(hc + half)),
                      bgr(CYAN) if crop_on else bgr(MUTED), 2, cv2.LINE_AA)
    # cursor
    tgt = cursor_target(t)
    dwell = 0.0
    if touching:
        col = GREEN if pressed else ORANGE
        cv2.circle(img, tuple(np.int32(tip)), 13, bgr(col), 3, cv2.LINE_AA)
        cv2.circle(img, tuple(np.int32(tip)), 4, bgr(col), -1, cv2.LINE_AA)
    if pointing_far:
        p0, p1 = tip, tgt
        n = 24
        for i in range(0, n, 2):
            a, b = p0 + (p1 - p0) * i / n, p0 + (p1 - p0) * (i + 1) / n
            cv2.line(img, tuple(np.int32(a)), tuple(np.int32(b)), bgr(ORANGE), 2, cv2.LINE_AA)
        if np.linalg.norm(tgt - BARS[2]) < 6 and 16.3 <= t < 17.6:
            dwell = min((t - 16.4) / 1.0, 1.0)
        cv2.circle(img, tuple(np.int32(tgt)), 9, bgr(ORANGE), -1, cv2.LINE_AA)
        if dwell > 0:
            cv2.ellipse(img, tuple(np.int32(tgt)), (18, 18), -90, 0, 360 * dwell, bgr(GREEN), 3, cv2.LINE_AA)
    # flash on click
    for te, name, _ in EVENTS:
        if name in ("CLICK", "DWELL CLICK") and 0 <= t - te < .4:
            r = int(14 + (t - te) * 80)
            c = tuple(np.int32(tip if name == "CLICK" else tgt))
            cv2.circle(img, c, r, bgr(GREEN), 2, cv2.LINE_AA)

    # text layer on the video
    pil = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    d = ImageDraw.Draw(pil, "RGBA")
    if t > .5:
        marker(d, hc + [half + 16, -half - 4], 1, CYAN)
        marker(d, k["shR"] + [26 * s + 8, -14], 2, PURPLE)
        marker(d, (k["hipL"] + k["hipR"]) / 2 + [0, -40 * s], 3, LIME)
        text(d, tuple(hc + [-half, -half - 16]), f"hand crop x{160 / (34 * s):.0f}", "s", (30, 60, 90))
    d.rectangle([14, 14, 160, 36], fill=(20, 24, 40, 170))
    d.ellipse([22, 20, 32, 30], fill=RED)
    text(d, (38, 17), f"CAMERA  {t:05.2f} s", "b", WHITE)
    for te, name, det in EVENTS:
        if 0 <= t - te < 1.0 and name not in ("POSE",):
            a = int(255 * (1 - max(0, (t - te) - .7) / .3))
            wdt = d.textlength(name, font=FT["toast"]) + 40
            d.rounded_rectangle([VW / 2 - wdt / 2, 400, VW / 2 + wdt / 2, 446], 12, fill=(20, 24, 40, int(a * .85)))
            text(d, (VW / 2, 423), name, "toast", (*CYAN, a), "mm")
    cap = [c for tc, c in CAPTIONS if t >= tc][-1]
    d.rectangle([0, VH - 56, VW, VH], fill=(15, 18, 32, 215))
    text(d, (20, VH - 28), cap, "capb", WHITE, "lm")

    # panel
    pan = Image.new("RGB", (PW, VH), NAVY)
    q = ImageDraw.Draw(pan)
    x0, x1 = 18, PW - 18
    text(q, (x0, 16), "INTERACTIVE BOARD", "h1", WHITE)
    q.rounded_rectangle([x1 - 108, 18, x1, 42], 12, fill=GREEN if control else CARD)
    text(q, (x1 - 54, 30), "CONTROL ON" if control else "CONTROL OFF", "s", (15, 30, 15) if control else DIM, "mm")
    text(q, (x0, 50), "projector camera, rear view  ·  Pose + Hand", "s", DIM)
    tw = (x1 - x0 - 6) / 2
    chip(q, x0, 72, tw, 26, "NEAR  ·  fingertip", control and not far, "b")
    chip(q, x0 + tw + 6, 72, tw, 26, "FAR  ·  arm ray", control and far, "b")
    sw = (x1 - x0 - 9) / 4
    for i, st in enumerate(["idle", "hover", "pressed", "drag"]):
        chip(q, x0 + i * (sw + 3), 104, sw, 22, st, st == state)
    text(q, (x0, 136), "Pipeline", "h2", WHITE)
    stages = [("Pose", t > .5), ("Crop", crop_on), ("Hand", crop_on), ("Homography", touching or pointing_far),
              ("Action", state in ("pressed", "drag") or dwell >= 1 or any(0 <= t - te < .4 for te, *_ in EVENTS))]
    cw = (x1 - x0 - 12) / 5
    for i, (nm, on) in enumerate(stages):
        chip(q, x0 + i * (cw + 3), 158, cw, 24, nm, on)
    # hand inset
    inset = hand_inset(ext, pinch, crop_on)
    pan.paste(Image.fromarray(cv2.cvtColor(inset, cv2.COLOR_BGR2RGB)), (x0, 196))
    q.rectangle([x0, 196, x0 + 150, 346], outline=CYAN if crop_on else CARD, width=2)
    text(q, (x0 + 166, 198), "Hand Landmarker", "h2", WHITE)
    text(q, (x0 + 166, 218), "21 points on the wrist crop", "s", DIM)
    text(q, (x0 + 166, 248), GNAME[gname] if crop_on else "--", "big", ORANGE if crop_on else MUTED)
    act = {"point": "move cursor", "pinch": "drag" if dragging else "click", "open": "swipe / zoom",
           "relaxed": "no action"}[gname]
    text(q, (x0 + 166, 288), act if crop_on else "waiting for control", "b", WHITE if crop_on else DIM)
    text(q, (x0 + 166, 316), "index tip", "s", DIM)
    q.ellipse([x0 + 230, 319, x0 + 238, 327], fill=ORANGE)
    # live metrics
    text(q, (x0, 360), "Live", "h2", WHITE)
    text(q, (x1, 362), "now", "s", DIM, "ra")
    dist = .3 + (s - .78) / .42 * 2.2
    handpx = 34 * s
    dirdeg = math.degrees(math.atan2(-(k["wrR"] - k["shR"])[0], -(k["wrR"] - k["shR"])[1]))
    cur = tip if touching else (tgt if pointing_far else None)
    rows = [(3, "Distance to board", f"{dist:.1f} m"), (1, "Hand size in frame", f"{handpx:.0f} px"),
            (1, "Crop zoom", f"x{160 / handpx:.1f}"), (None, "Pinch ratio", f"{pinch_ratio:.2f}"),
            (2, "Arm direction", f"{dirdeg:+.0f}°"),
            (None, "Cursor on board", "--" if cur is None else f"{(cur[0] - BX0) / BW * 1920:.0f}, {(cur[1] - BY0) / BH * 1080:.0f}")]
    for i, (n, lab, val) in enumerate(rows):
        y = 386 + i * 22
        if n:
            c = {1: CYAN, 2: PURPLE, 3: LIME}[n]
            q.ellipse([x0, y + 2, x0 + 14, y + 16], fill=c)
            text(q, (x0 + 7, y + 9), str(n), "s", (20, 20, 20), "mm")
        text(q, (x0 + 22, y + 1), lab, "b", WHITE)
        text(q, (x1, y + 1), val, "b", LIME, "ra")
    # events
    text(q, (x0, 528), "Events", "h2", WHITE)
    text(q, (x1, 530), "sent to the PC", "s", DIM, "ra")
    past = [e for e in EVENTS if e[0] <= t][-6:][::-1]
    for i, (te, name, det) in enumerate(past):
        y = 552 + i * 20
        fresh = t - te < 1.0
        text(q, (x0, y), f"{te:05.2f}s", "s", CYAN if fresh else MUTED)
        text(q, (x0 + 58, y - 1), name, "b", WHITE if fresh else DIM)
        text(q, (x1, y), det, "s", DIM, "ra")
    text(q, (x0, VH - 26), "Simulated scene · same pipeline as the real system", "s", MUTED)
    return np.hstack([cv2.cvtColor(np.array(pil), cv2.COLOR_RGB2BGR), cv2.cvtColor(np.array(pan), cv2.COLOR_RGB2BGR)])


def main(out="board_demo.mp4"):
    wr = cv2.VideoWriter(out, cv2.VideoWriter_fourcc(*"mp4v"), FPS, (VW + PW, VH))
    ann = []
    for i in range(int(DUR * FPS)):
        wr.write(frame_at(i / FPS, ann, None))
    wr.release()
    print("written", out)


if __name__ == "__main__":
    main(*sys.argv[1:])
