"""Concept video of the hand-only Hand Board (no head, no body): 21 hand points drive the board.

Shows ROI crop, One-Euro filtering (raw vs filtered), click-position freeze, pinch hysteresis,
and every gesture of the skill: open-hold toggle, point, click, drag, scroll, double click,
swipe, fist pause.

    python make_hand_demo.py out.mp4
"""
import math
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw

from make_board_demo import (FT, HAND_LINKS, NAVY, CARD, LIME, CYAN, ORANGE, WHITE, DIM, MUTED, GREEN, RED,
                             SKIN, bgr, chip, ease, font, hand_points, text, track)

FPS, DUR = 30, 25.5
VW, VH, PW = 960, 720, 400
BX0, BY0, BW, BH = 60, 36, 840, 472
YELLOW = (255, 214, 60)
FT.update({"t1": font(30, True), "t2": font(21), "t3": font(16), "t4": font(14)})
rng = np.random.default_rng(3)


def B(x, y):
    return np.array([BX0 + x, BY0 + y], float)


TGT = [(0, B(790, 560)), (1.5, B(600, 300)), (3.0, B(600, 300)), (4.8, B(650, 405)), (6.2, B(650, 405)),
       (6.6, B(375, 212)), (6.85, B(375, 212))]
ELL_C, ELL_R = B(200, 212), (175, 26)
TGT2 = [(9.0, B(375, 212)), (9.35, B(640, 140)), (11.5, B(640, 290)), (12.0, B(318, 150)), (12.95, B(318, 150)),
        (13.35, B(620, 290)), (13.6, B(620, 290)), (14.05, B(240, 300)), (14.9, B(420, 250)), (15.5, B(420, 250)),
        (16.3, B(720, 140)), (17.1, B(440, 255)), (17.5, B(420, 250)), (18.6, B(420, 300)), (21.5, B(420, 300)),
        (21.9, B(600, 260)), (23.6, B(600, 260)), (25.2, B(800, 600))]

GEST = [(0, "relaxed"), (1.4, "relaxed"), (1.6, "open"), (3.1, "open"), (3.4, "point"), (5.25, "point"),
        (5.4, "pinch"), (5.7, "pinch"), (5.85, "point"), (6.6, "point"), (6.75, "pinch"), (8.95, "pinch"),
        (9.1, "point"), (9.3, "two"), (11.6, "two"), (11.8, "point"), (12.2, "point"), (12.3, "pinch"),
        (12.42, "pinch"), (12.5, "point"), (12.62, "pinch"), (12.74, "pinch"), (12.85, "point"), (13.2, "point"),
        (13.4, "open"), (14.4, "open"), (14.7, "point"), (15.3, "point"), (15.5, "fist"), (17.3, "fist"),
        (17.55, "point"), (19.1, "point"), (19.25, "pinch"), (19.5, "pinch"), (19.65, "point"), (21.6, "point"),
        (21.9, "open"), (23.6, "open"), (24.0, "relaxed"), (26, "relaxed")]
HANDS = {"relaxed": [.45, .35, .3, .3, .3, 0], "point": [.35, 1, 0, 0, 0, 0], "pinch": [.6, .6, 0, 0, 0, 1],
         "two": [.3, 1, 1, 0, 0, 0], "open": [1, 1, 1, 1, 1, 0], "fist": [.15, 0, 0, 0, 0, 0]}
ACTION = {"relaxed": "no action", "point": "move cursor", "pinch": "click / drag", "two": "scroll",
          "open": "swipe / hold = on-off", "fist": "pause cursor"}

EVENTS = [(0.6, "HAND", "21 points, ROI on"), (3.0, "CONTROL ON", "open hand 1.5 s"),
          (5.45, "CLICK", "Lancer le quiz"), (6.85, "DRAG START", "annotate"), (8.9, "DRAG END", "circle drawn"),
          (9.45, "SCROLL", "list"), (12.75, "DOUBLE CLICK", "word selected"), (14.0, "SWIPE", "next slide"),
          (15.55, "PAUSE", "cursor frozen"), (17.55, "RESUME", "cursor follows"), (19.3, "CLICK", "bar Q3"),
          (23.5, "CONTROL OFF", "open hand 1.5 s")]
CAPTIONS = [(0, "1. La caméra ne suit que la main : Hand Landmarker, 21 points. Pas de tête, pas de corps."),
            (1.5, "2. Main ouverte immobile 1,5 s : activation du contrôle"),
            (3.2, "3. Recadrage autour de la main (ROI) : plus de pixels par doigt, curseur stable"),
            (5.2, "4. Pincer = clic, à la position d'avant le pincement : aucun décalage"),
            (6.6, "5. Pincer + déplacer = glisser : annoter la diapositive"),
            (9.1, "6. Deux doigts = défiler"),
            (11.8, "7. Deux pincements rapides = double-clic"),
            (13.2, "8. Main ouverte + geste rapide = diapositive suivante"),
            (15.0, "9. Poing = pause : le curseur reste figé pendant que la main bouge"),
            (18.4, "10. Précision : gigue < 3 px, erreur de clic < 10 px"),
            (21.7, "11. Main ouverte 1,5 s : désactivation")]
CLICK_TARGETS = {5.45: B(650, 405), 19.3: B(420, 300)}
LIST = ["Amel B.", "Yacine K.", "Sara M.", "Nassim T.", "Lina H.", "Rayan D.", "Ines F.", "Walid S.",
        "Meriem A.", "Karim Z.", "Dounia R.", "Anis L."]


def target(t):
    if t < 6.85:
        return track(TGT, t)
    if t < 8.9:
        a = (t - 6.85) / 2.05 * 2 * math.pi
        return ELL_C + [ELL_R[0] * math.cos(a), -ELL_R[1] * math.sin(a)]
    return track(TGT2, t)


def gesture(t):
    v = track([(tk, HANDS[n]) for tk, n in GEST], t)
    name = min(HANDS, key=lambda n: np.abs(np.array(HANDS[n]) - v).sum())
    return v[:5], v[5], name


SCALE, ROT = 1.15, math.radians(-12)
R = np.array([[math.cos(ROT), -math.sin(ROT)], [math.sin(ROT), math.cos(ROT)]])
POINT_TIP = R @ ((hand_points(HANDS["point"][:5], 0)[8] - [75, 138]) * SCALE)


def hand_image_points(t):
    """21 hand points in image pixels; the wrist follows the target as if pointing."""
    ext, pinch, name = gesture(t)
    wrist = target(t) - POINT_TIP
    local = (hand_points(ext, pinch) - [75, 138]) * SCALE
    return wrist + local @ R.T, ext, pinch, name


# ------------------------------------------------------------------ slides
def slide(t, ann, scroll, clicked, word_sel, bar_sel):
    k = ease((t - 13.75) / .35)
    if 0 < k < 1:                        # slide transition: slide 1 leaves to the left
        both = np.hstack([render(False, ann, scroll, clicked, word_sel, bar_sel),
                          render(True, ann, scroll, clicked, word_sel, bar_sel)])
        off = int(k * BW)
        return both[:, off:off + BW].copy()
    return render(k >= 1, ann, scroll, clicked, word_sel, bar_sel)


def render(s2, ann, scroll, clicked, word_sel, bar_sel):
    im = Image.new("RGB", (BW, BH), (252, 252, 250))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, BW, 64], fill=(28, 60, 110))
    if not s2:
        d.text((28, 14), "Chapitre 3 : Interaction gestuelle", font=FT["t1"], fill=WHITE)
        for i, s in enumerate(["Entrées gestuelles", "Retour visuel immédiat", "Latence < 80 ms", "Précision < 10 px"]):
            y = 100 + i * 56
            d.ellipse([34, y + 10, 44, y + 20], fill=(28, 60, 110))
            if i == 1 and word_sel:
                d.rectangle([258, y - 2, 386, y + 30], fill=YELLOW)
            d.text((58, y), s, font=FT["t2"], fill=(30, 30, 40))
        d.rounded_rectangle([470, 84, 810, 330], 10, outline=(180, 185, 195), width=2)
        d.text((486, 92), "Étudiants présents", font=FT["t4"], fill=(90, 95, 110))
        box = Image.new("RGB", (320, 206), (252, 252, 250))
        bd = ImageDraw.Draw(box)
        for i, n in enumerate(LIST):
            y = 6 + i * 34 - scroll
            bd.text((14, y), f"{i + 1:02d}   {n}", font=FT["t3"], fill=(40, 40, 50))
            bd.line([10, y + 28, 310, y + 28], fill=(225, 228, 232))
        im.paste(box, (480, 118))
        d.rounded_rectangle([540, 380, 760, 430], 10, fill=(40, 170, 90) if clicked else (255, 120, 40))
        d.text((650, 405), "Quiz lancé ✓" if clicked else "Lancer le quiz", font=FT["t3"], fill=WHITE, anchor="mm")
        if len(ann) > 1:
            d.line([(p[0] - BX0, p[1] - BY0) for p in ann], fill=RED, width=4, joint="curve")
    else:
        d.text((28, 14), "Résultats du quiz", font=FT["t1"], fill=WHITE)
        for i, v in enumerate([.55, .72, .9, .64, .8]):
            x, top = 140 + i * 140, 400 - int(v * 290)
            hl = bar_sel and i == 2
            d.rectangle([x - 40, top, x + 40, 400], fill=(255, 120, 40) if hl else (28, 60, 110))
            d.text((x, 416), f"Q{i + 1}", font=FT["t4"], fill=(70, 70, 80), anchor="mt")
            if hl:
                d.rounded_rectangle([x - 70, top - 44, x + 70, top - 10], 8, fill=(30, 30, 40))
                d.text((x, top - 27), "90 % de réussite", font=FT["t4"], fill=WHITE, anchor="mm")
        d.line([60, 400, 780, 400], fill=(120, 120, 130), width=2)
    return cv2.cvtColor(np.array(im), cv2.COLOR_RGB2BGR)


def draw_hand(img, P, active):
    skin, edge = bgr(SKIN), bgr((150, 112, 90))
    wrist = P[0]
    arm_dir = np.array([.55, 1.0]) / np.linalg.norm([.55, 1.0])
    a, b = wrist - [34, -8], wrist + [30, 12]
    poly = np.int32([a, b, b + arm_dir * 500, a + arm_dir * 500])
    cv2.fillConvexPoly(img, poly, bgr((70, 105, 140)), cv2.LINE_AA)       # sleeve
    cv2.fillConvexPoly(img, np.int32([a, b, b + arm_dir * 70, a + arm_dir * 70]), skin, cv2.LINE_AA)
    palm = np.int32(P[[0, 1, 2, 5, 9, 13, 17]])
    cv2.fillPoly(img, [cv2.convexHull(palm)], skin, cv2.LINE_AA)
    for w, c in ((22, edge), (18, skin)):
        for f in range(5):
            chain = [1, 2, 3, 4] if f == 0 else list(range(4 * f + 1, 4 * f + 5))
            cv2.polylines(img, [np.int32(P[chain])], False, c, w, cv2.LINE_AA)
    cv2.fillPoly(img, [cv2.convexHull(palm)], skin, cv2.LINE_AA)
    if active:
        for i, j in HAND_LINKS:
            cv2.line(img, tuple(np.int32(P[i])), tuple(np.int32(P[j])), bgr(CYAN), 2, cv2.LINE_AA)
        for i, p in enumerate(P):
            c = ORANGE if i == 8 else (GREEN if i == 4 else WHITE)
            cv2.circle(img, tuple(np.int32(p)), 5 if i in (4, 8) else 4, bgr(c), -1, cv2.LINE_AA)
            cv2.circle(img, tuple(np.int32(p)), 5 if i in (4, 8) else 4, (40, 40, 40), 1, cv2.LINE_AA)


class Sim:
    def __init__(self):
        self.filt = None
        self.hist = []
        self.ann = []
        self.freeze = None
        self.prev_name = "relaxed"
        self.paused_at = None
        self.scroll, self.scroll_ref = 0.0, None
        self.click_err = None
        self.jitter = 0.0
        self.pinch_in = False
        self.open_since = None


def frame_at(t, S):
    P, ext, pinch, name = hand_image_points(t)
    control = 3.0 <= t < 23.5
    tip = P[8]
    raw = tip + rng.normal(0, 2.2, 2)
    S.filt = raw if S.filt is None else S.filt + .3 * (raw - S.filt)
    hand_px = float(np.linalg.norm(P[0] - P[9])) * 2.1
    ratio = float(np.linalg.norm(P[4] - P[8]) / (np.linalg.norm(P[0] - P[9]) + 1e-6))
    S.pinch_in = ratio < .30 if not S.pinch_in else ratio < .42
    cursor, ccol = S.filt.copy(), ORANGE
    if name == "pinch" and S.prev_name != "pinch":
        S.freeze = (S.hist[-3] if len(S.hist) >= 3 else S.filt).copy()
        S.freeze_tip = S.filt.copy()
    if name == "pinch" and S.freeze is not None:
        cursor = S.freeze + (S.filt - S.freeze_tip) if 6.85 <= t < 8.9 else S.freeze
        ccol = GREEN
        if 6.85 <= t < 8.9:
            S.ann.append(tuple(cursor))
    if name == "fist":
        if S.paused_at is None:
            S.paused_at = S.filt.copy()
        cursor, ccol = S.paused_at, MUTED
    elif name != "fist" and S.paused_at is not None and t > 17.5:
        S.paused_at = None
    if name == "two":
        S.scroll_ref = tip[1] if S.scroll_ref is None else S.scroll_ref
        S.scroll = float(np.clip((tip[1] - S.scroll_ref) * 1.2, 0, 34 * len(LIST) - 206))
    S.hist.append(S.filt.copy())
    S.hist = S.hist[-30:]
    if name == "point" and len(S.hist) >= 15:
        h = np.array(S.hist[-15:])
        x = np.arange(len(h))
        resid = h - np.array([np.polyval(np.polyfit(x, h[:, k], 1), x) for k in (0, 1)]).T
        S.jitter = float(np.sqrt((resid ** 2).sum(1).mean()))   # spread around the hand's own path
    for te, tgt in CLICK_TARGETS.items():
        if abs(t - te) < 1 / FPS / 2 + 1e-9 or (S.click_err is None and t > te and te == 5.45):
            S.click_err = float(np.linalg.norm(cursor - tgt))
    if 19.3 <= t < 19.3 + 1 / FPS:
        S.click_err = float(np.linalg.norm(cursor - CLICK_TARGETS[19.3]))
    S.prev_name = name

    # open-hand hold progress (on / off toggles)
    hold = 0.0
    for t0 in (1.6, 22.0):
        if t0 <= t < t0 + 1.5:
            hold = (t - t0) / 1.5
    state = "idle"
    if control:
        state = {"point": "hover", "two": "hover", "pinch": "drag" if 6.85 <= t < 8.9 else "pressed"}.get(name, "idle")

    # ---- video
    img = np.zeros((VH, VW, 3), np.uint8)
    for y in range(VH):
        c = 210 - y * .04
        img[y] = (c - 5, c - 1, c)
    cv2.rectangle(img, (BX0 + 8, BY0 + 8), (BX0 + BW + 8, BY0 + BH + 8), (168, 170, 176), -1)
    img[BY0:BY0 + BH, BX0:BX0 + BW] = slide(t, S.ann, S.scroll, t >= 5.45, 12.75 <= t < 18, t >= 19.3)
    cv2.rectangle(img, (BX0, BY0), (BX0 + BW, BY0 + BH), (90, 90, 95), 2)
    draw_hand(img, P, t > .6)
    # ROI box
    lo, hi = P.min(0), P.max(0)
    c, half = (lo + hi) / 2, max(hi - lo) * .9
    if t > .6:
        cv2.rectangle(img, tuple(np.int32(c - half)), tuple(np.int32(c + half)), bgr(CYAN), 2, cv2.LINE_AA)
    # raw vs filtered cursor
    if control and name in ("point", "pinch", "two", "fist"):
        cv2.circle(img, tuple(np.int32(raw)), 3, bgr(RED), -1, cv2.LINE_AA)
        cv2.circle(img, tuple(np.int32(cursor)), 15, bgr(ccol), 3, cv2.LINE_AA)
        cv2.circle(img, tuple(np.int32(cursor)), 4, bgr(ccol), -1, cv2.LINE_AA)
        if name == "pinch" and not 6.85 <= t < 8.9:
            cv2.line(img, tuple(np.int32(cursor)), tuple(np.int32(tip)), bgr(GREEN), 1, cv2.LINE_AA)
    if hold > 0:
        pc = tuple(np.int32((P[0] + P[9]) / 2))
        cv2.ellipse(img, pc, (46, 46), -90, 0, 360 * hold, bgr(LIME), 4, cv2.LINE_AA)
    for te, nm, _ in EVENTS:
        if nm in ("CLICK", "DOUBLE CLICK") and 0 <= t - te < .4:
            cv2.circle(img, tuple(np.int32(cursor)), int(16 + (t - te) * 90), bgr(GREEN), 2, cv2.LINE_AA)

    pil = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    d = ImageDraw.Draw(pil, "RGBA")
    d.rectangle([14, 14, 168, 36], fill=(20, 24, 40, 170))
    d.ellipse([22, 20, 32, 30], fill=RED)
    text(d, (38, 17), f"CAMERA  {t:05.2f} s", "b", WHITE)
    if t > .6:
        text(d, tuple(c + [-half, -half - 18]), f"ROI  x{256 / (2 * half):.1f}", "s", (20, 70, 100))
    if control and name in ("point", "pinch", "two", "fist"):
        d.rounded_rectangle([VW - 250, 14, VW - 14, 36], 8, fill=(20, 24, 40, 170))
        d.ellipse([VW - 242, 21, VW - 234, 29], fill=RED)
        text(d, (VW - 228, 17), "raw fingertip", "s", WHITE)
        d.ellipse([VW - 140, 19, VW - 128, 31], outline=ORANGE, width=2)
        text(d, (VW - 122, 17), "filtered cursor", "s", WHITE)
    for te, nm, det in EVENTS:
        if 0 <= t - te < 1.0 and nm != "HAND":
            a = int(255 * (1 - max(0, (t - te) - .7) / .3))
            w = d.textlength(nm, font=FT["toast"]) + 40
            d.rounded_rectangle([VW / 2 - w / 2, 560, VW / 2 + w / 2, 606], 12, fill=(20, 24, 40, int(a * .85)))
            text(d, (VW / 2, 583), nm, "toast", (*CYAN, a), "mm")
    cap = [x for tc, x in CAPTIONS if t >= tc][-1]
    d.rectangle([0, VH - 56, VW, VH], fill=(15, 18, 32, 215))
    text(d, (20, VH - 28), cap, "capb", WHITE, "lm")

    # ---- panel
    pan = Image.new("RGB", (PW, VH), NAVY)
    q = ImageDraw.Draw(pan)
    x0, x1 = 18, PW - 18
    text(q, (x0, 16), "HAND BOARD", "h1", WHITE)
    q.rounded_rectangle([x1 - 108, 18, x1, 42], 12, fill=GREEN if control else CARD)
    text(q, (x1 - 54, 30), "CONTROL ON" if control else "CONTROL OFF", "s", (15, 30, 15) if control else DIM, "mm")
    text(q, (x0, 50), "hand only  ·  21 points  ·  no head, no body", "s", DIM)
    sw = (x1 - x0 - 9) / 4
    for i, st in enumerate(["idle", "hover", "pressed", "drag"]):
        chip(q, x0 + i * (sw + 3), 72, sw, 22, st, st == state)
    text(q, (x0, 104), "Pipeline", "h2", WHITE)
    stages = ["Capture", "ROI", "Hand 21", "Homog.", "Filter", "Action"]
    act = any(0 <= t - te < .4 for te, *_ in EVENTS) or state in ("pressed", "drag")
    on = [True, t > .6, t > .6, control and state != "idle", control and state != "idle", act and control]
    cw = (x1 - x0 - 15) / 6
    for i, (nm, o) in enumerate(zip(stages, on)):
        chip(q, x0 + i * (cw + 3), 126, cw, 24, nm, o)
    # ROI inset: the hand as the landmarker sees it
    inset = np.full((150, 150, 3), bgr((22, 26, 50)), np.uint8)
    hp = hand_points(ext, pinch)
    cv2.fillPoly(inset, [cv2.convexHull(np.int32(hp[[0, 1, 2, 5, 9, 13, 17]]))], bgr((120, 95, 80)), cv2.LINE_AA)
    for i, j in HAND_LINKS:
        cv2.line(inset, tuple(np.int32(hp[i])), tuple(np.int32(hp[j])), bgr((120, 95, 80)), 9, cv2.LINE_AA)
    for i, j in HAND_LINKS:
        cv2.line(inset, tuple(np.int32(hp[i])), tuple(np.int32(hp[j])), bgr(CYAN), 2, cv2.LINE_AA)
    for i, p in enumerate(hp):
        cv2.circle(inset, tuple(np.int32(p)), 4 if i in (4, 8) else 3,
                   bgr(ORANGE if i == 8 else GREEN if i == 4 else WHITE), -1, cv2.LINE_AA)
    pan.paste(Image.fromarray(cv2.cvtColor(inset, cv2.COLOR_BGR2RGB)), (x0, 162))
    q.rectangle([x0, 162, x0 + 150, 312], outline=CYAN, width=2)
    text(q, (x0 + 166, 164), "ROI crop, 256 px", "h2", WHITE)
    text(q, (x0 + 166, 184), "Hand Landmarker input", "s", DIM)
    text(q, (x0 + 166, 212), name.upper(), "big", ORANGE)
    text(q, (x0 + 166, 252), ACTION[name] if control else "waiting for control", "b", WHITE if control else DIM)
    # gesture chips
    gw = (x1 - x0 - 166 - 6) / 3
    for i, g in enumerate(["point", "pinch", "two", "open", "fist", "relaxed"]):
        if g == "relaxed":
            continue
        cx, cy = x0 + 166 + (i % 3) * (gw + 3), 276 + (i // 3) * 20
        q.rounded_rectangle([cx, cy, cx + gw, cy + 16], 5, fill=CYAN if g == name else CARD)
        text(q, (cx + gw / 2, cy + 8), g, "s", (15, 25, 40) if g == name else DIM, "mm")
    # pinch meter with hysteresis
    text(q, (x0, 326), "Pinch ratio", "h2", WHITE)
    text(q, (x1, 328), f"{ratio:.2f}  {'IN' if S.pinch_in else 'OUT'}", "b", GREEN if S.pinch_in else LIME, "ra")
    mx0, mx1, my = x0, x1, 352
    q.rounded_rectangle([mx0, my, mx1, my + 10], 5, fill=CARD)
    fx = mx0 + (mx1 - mx0) * min(ratio / 1.2, 1)
    q.rounded_rectangle([mx0, my, fx, my + 10], 5, fill=GREEN if S.pinch_in else CYAN)
    for th, lab, anc, dx in ((.30, "in 0.30", "ra", -4), (.42, "out 0.42", "la", 4)):
        x = mx0 + (mx1 - mx0) * th / 1.2
        q.line([x, my - 4, x, my + 14], fill=WHITE, width=2)
        text(q, (x + dx, my + 15), lab, "s", DIM, anc)
    # precision
    text(q, (x0, 394), "Precision", "h2", WHITE)
    text(q, (x1, 396), "target", "s", DIM, "ra")
    rows = [("Hand size in frame", f"{hand_px:.0f} px", "≥ 60", hand_px >= 60),
            ("Jitter (still hand)", f"{S.jitter:.1f} px", "< 3", S.jitter < 3),
            ("Last click error", "--" if S.click_err is None else f"{S.click_err:.0f} px", "< 10",
             S.click_err is None or S.click_err < 10),
            ("Latency", "46 ms", "< 80", True),
            ("Calibration error", "1.8 px", "< 3", True)]
    for i, (lab, val, tg, ok) in enumerate(rows):
        y = 416 + i * 21
        text(q, (x0, y), lab, "b", WHITE)
        text(q, (x1 - 60, y), val, "b", LIME if ok else RED, "ra")
        text(q, (x1, y + 1), tg, "s", DIM, "ra")
    # events
    text(q, (x0, 528), "Events", "h2", WHITE)
    text(q, (x1, 530), "sent to the PC", "s", DIM, "ra")
    for i, (te, nm, det) in enumerate([e for e in EVENTS if e[0] <= t][-6:][::-1]):
        y = 552 + i * 20
        fresh = t - te < 1.0
        text(q, (x0, y), f"{te:05.2f}s", "s", CYAN if fresh else MUTED)
        text(q, (x0 + 58, y - 1), nm, "b", WHITE if fresh else DIM)
        text(q, (x1, y), det, "s", DIM, "ra")
    text(q, (x0, VH - 26), "Simulated scene · hand-only pipeline", "s", MUTED)
    return np.hstack([cv2.cvtColor(np.array(pil), cv2.COLOR_RGB2BGR), cv2.cvtColor(np.array(pan), cv2.COLOR_RGB2BGR)])


def main(out="hand_demo.mp4"):
    wr = cv2.VideoWriter(out, cv2.VideoWriter_fourcc(*"mp4v"), FPS, (VW + PW, VH))
    S = Sim()
    for i in range(int(DUR * FPS)):
        wr.write(frame_at(i / FPS, S))
    wr.release()
    print("written", out)


if __name__ == "__main__":
    main(*sys.argv[1:])
