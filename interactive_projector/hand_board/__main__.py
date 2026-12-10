"""python -m hand_board --demo          synthetic hand, no camera
python -m hand_board --camera 0      real camera (clicked-corner calibration on first run)"""
import argparse

from .config import load_config


def main(argv=None):
    ap = argparse.ArgumentParser(prog="hand_board", description="Hand-gesture interactive board.")
    src = ap.add_mutually_exclusive_group()
    src.add_argument("--demo", action="store_true", help="synthetic hand, no camera needed")
    src.add_argument("--camera", type=int, metavar="N", help="camera index (default: config.json)")
    ap.add_argument("--config", metavar="PATH", help="JSON file overriding hand_board/config.json")
    ap.add_argument("--headless", action="store_true", help="no windows, print events only")
    ap.add_argument("--frames", type=int, metavar="N", help="stop after N frames")
    ap.add_argument("--recalibrate", action="store_true", help="click the 4 corners again")
    args = ap.parse_args(argv)

    cfg = load_config(args.config)
    show = False if args.headless else None
    from . import app
    if args.demo:
        app.run_demo(cfg, show=show, frames=args.frames)
    else:
        app.run_camera(cfg, index=args.camera, show=show, recalibrate=args.recalibrate, frames=args.frames)


if __name__ == "__main__":
    main()
