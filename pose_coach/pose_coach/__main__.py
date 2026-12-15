"""Command line: analyse a lat pulldown video, a webcam, or the built-in synthetic demo.

  python -m pose_coach --input video.mp4 --output analysed.mp4
  python -m pose_coach --webcam 0 --show
  python -m pose_coach --demo --output demo.mp4        (no camera, no model needed)
"""
import argparse
import json
import os
import time

import cv2

from .lat_pulldown import Config, LatPulldown
from .render import compose


def main(argv=None):
    ap = argparse.ArgumentParser(prog="pose_coach", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("--input", help="video file to analyse")
    src.add_argument("--webcam", type=int, help="camera index for live analysis")
    src.add_argument("--demo", action="store_true", help="synthetic athlete, 4 reps")
    ap.add_argument("--output", help="annotated video to write (.mp4)")
    ap.add_argument("--report", help="JSON report path (default: next to the output)")
    ap.add_argument("--show", action="store_true", help="show a live window (Q to quit)")
    ap.add_argument("--shoulder-cm", type=float, default=36.0,
                    help="athlete's shoulder joint width in cm, sets the cm scale (default 36)")
    ap.add_argument("--model", choices=["lite", "full", "heavy"], default="heavy")
    ap.add_argument("--model-path", help="local .task model file (skips the download)")
    a = ap.parse_args(argv)

    ex = LatPulldown(Config(shoulder_cm=a.shoulder_cm))
    writer, est, cap = None, None, None
    if a.demo:
        from . import synth
        fps, n = 30.0, int(synth.DURATION * 30)
        frames = ((i / fps, None) for i in range(n))
    else:
        from .pose import PoseEstimator
        est = PoseEstimator(a.model, a.model_path)
        cap = cv2.VideoCapture(a.webcam if a.webcam is not None else a.input)
        if not cap.isOpened():
            raise SystemExit(f"cannot open {a.input if a.webcam is None else 'camera ' + str(a.webcam)}")
        fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        live = a.webcam is not None
        start = time.time()

        def gen():
            i = 0
            while True:
                ok, fr = cap.read()
                if not ok:
                    return
                yield (time.time() - start if live else i / fps), fr
                i += 1
        frames = gen()

    t = 0.0
    try:
        for t, fr in frames:
            if a.demo:
                pts = synth.landmarks(t)
                fr = synth.frame(t, pts)
            else:
                pts = est(fr, t)
            if not ex.update(pts, t):
                pts = None
            out = compose(fr, pts, ex, t)
            if a.output:
                if writer is None:
                    writer = cv2.VideoWriter(a.output, cv2.VideoWriter_fourcc(*"mp4v"), fps,
                                             (out.shape[1], out.shape[0]))
                writer.write(out)
            if a.show:
                cv2.imshow("Pose Coach", out)
                if cv2.waitKey(1) & 0xFF == ord("q"):
                    break
    finally:
        if writer:
            writer.release()
        if cap:
            cap.release()
        if est:
            est.close()
        if a.show:
            cv2.destroyAllWindows()

    summary = ex.summary()
    report = a.report or (os.path.splitext(a.output)[0] + "_report.json" if a.output else None)
    if report:
        with open(report, "w") as f:
            json.dump(summary, f, indent=2)
    print(f"{summary['exercise']}: {summary['reps']} reps, average score {summary['average_score']}")
    for r in summary["rep_details"]:
        bad = [k for k, v in r["checks"].items() if v == "fail"]
        print(f"  rep {r['index']}: {r['score']}/100  pull {r['pull_time']:.2f}s  hold {r['hold_time']:.2f}s"
              f"  return {r['return_time']:.2f}s" + (f"  fix: {', '.join(bad)}" if bad else ""))
    if a.output:
        print("video:", a.output)
    if report:
        print("report:", report)
    return summary


if __name__ == "__main__":
    main()
