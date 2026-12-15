"""Extract real MediaPipe hand landmarks from public MediaPipe test photos -> tests/fixtures/real_hands.json.

The photos are only read, never stored in the repo: run with the folder that holds them
(download with --download). The JSON keeps the 21 image points (normalised) and the 21 world
points (metres) of every detected hand, for every photo and for flipped/rotated variants.

    python tools/make_real_fixtures.py --images /path/to/folder --model /path/hand_landmarker.task
"""
import argparse
import json
import os
import urllib.request

import cv2
import numpy as np

BASE = "https://storage.googleapis.com/mediapipe-assets/"
# photo -> expected label(s) for the variants built below
PHOTOS = {
    "pointing_up.jpg": "POINT", "victory.jpg": "TWO", "thumb_up.jpg": "THUMB_UP", "fist.jpg": "FIST",
    "pointing_up_rotated.jpg": "POINT", "right_hands.jpg": "OPEN", "left_hands.jpg": "OPEN",
    "right_hands_rotated.jpg": "OPEN", "left_hands_rotated.jpg": "OPEN", "man-woman-okay.jpg": "OK",
    # no expected pose (relaxed or partly hidden hands): used for detection and robustness only
    "male_full_height_hands.jpg": None, "hand-woman-man.jpg": None, "woman_hands.jpg": None,
}


def variants(name, img):
    """(variant name, image, expected label) for one photo."""
    label = PHOTOS[name]
    out = [(name, img, label), (name + ":mirror", cv2.flip(img, 1), label)]
    if name == "thumb_up.jpg":
        out.append((name + ":upside_down", cv2.flip(img, 0), "THUMB_DOWN"))
        out.append((name + ":upside_down_mirror", cv2.flip(img, -1), "THUMB_DOWN"))
    if label in ("POINT", "TWO", "FIST", "OPEN", "THUMB_UP", "OK"):
        h, w = img.shape[:2]
        for ang in (-25, 25):
            m = cv2.getRotationMatrix2D((w / 2, h / 2), ang, 1.0)
            out.append((f"{name}:rot{ang}", cv2.warpAffine(img, m, (w, h), borderMode=cv2.BORDER_REPLICATE), label))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--images", required=True)
    ap.add_argument("--model", required=True)
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "tests", "fixtures", "real_hands.json"))
    ap.add_argument("--download", action="store_true")
    a = ap.parse_args()
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision
    if a.download:
        os.makedirs(a.images, exist_ok=True)
        for p in PHOTOS:
            urllib.request.urlretrieve(BASE + p, os.path.join(a.images, p))
    opts = vision.HandLandmarkerOptions(base_options=BaseOptions(model_asset_path=a.model),
                                        running_mode=vision.RunningMode.IMAGE, num_hands=2,
                                        min_hand_detection_confidence=0.3)
    rows = []
    with vision.HandLandmarker.create_from_options(opts) as lm:
        for name in PHOTOS:
            img = cv2.imread(os.path.join(a.images, name))
            for vname, im, label in variants(name, img):
                res = lm.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(im[:, :, ::-1])))
                hands = []
                for i, pts in enumerate(res.hand_landmarks):
                    hands.append({
                        "image": [[round(p.x, 5), round(p.y, 5), round(p.z, 5)] for p in pts],
                        "world": [[round(p.x, 5), round(p.y, 5), round(p.z, 5)] for p in res.hand_world_landmarks[i]],
                        "handedness": res.handedness[i][0].category_name,
                        "score": round(res.handedness[i][0].score, 3),
                    })
                rows.append({"name": vname, "label": label, "width": im.shape[1], "height": im.shape[0], "hands": hands})
                print(f"{vname:42s} {str(label):11s} hands={len(hands)}")
    with open(a.out, "w") as f:
        json.dump({"source": BASE, "model": "hand_landmarker.task (float16)", "photos": rows}, f, separators=(",", ":"))
    print("written", a.out)


if __name__ == "__main__":
    main()
