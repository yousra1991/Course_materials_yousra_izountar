"""MediaPipe Pose Landmarker (heavy) wrapper: BGR frame -> (33, 3) array [x px, y px, visibility]."""
import os
import urllib.request

import numpy as np

MODELS = {
    v: f"https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_{v}/float16/latest/pose_landmarker_{v}.task"
    for v in ("lite", "full", "heavy")
}
CACHE = os.path.join(os.path.expanduser("~"), ".cache", "pose_coach")


def model_path(variant="heavy", path=None):
    if path:
        return path
    os.makedirs(CACHE, exist_ok=True)
    p = os.path.join(CACHE, f"pose_landmarker_{variant}.task")
    if not os.path.exists(p):
        print(f"[pose] downloading {variant} model (once) ...")
        urllib.request.urlretrieve(MODELS[variant], p + ".part")
        os.replace(p + ".part", p)
    return p


class PoseEstimator:
    def __init__(self, variant="heavy", path=None):
        import mediapipe as mp
        from mediapipe.tasks.python import BaseOptions, vision
        self._mp = mp
        opts = vision.PoseLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=model_path(variant, path)),
            running_mode=vision.RunningMode.VIDEO, num_poses=1,
            min_pose_detection_confidence=0.5, min_tracking_confidence=0.5)
        self._lm = vision.PoseLandmarker.create_from_options(opts)
        self._last_ms = -1

    def __call__(self, frame_bgr, t_s):
        h, w = frame_bgr.shape[:2]
        ms = max(int(t_s * 1000), self._last_ms + 1)     # timestamps must increase
        self._last_ms = ms
        img = self._mp.Image(image_format=self._mp.ImageFormat.SRGB,
                             data=np.ascontiguousarray(frame_bgr[:, :, ::-1]))
        res = self._lm.detect_for_video(img, ms)
        if not res.pose_landmarks:
            return None
        return np.array([[p.x * w, p.y * h, p.visibility if p.visibility is not None else 1.0]
                         for p in res.pose_landmarks[0]], float)

    def close(self):
        self._lm.close()

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()
