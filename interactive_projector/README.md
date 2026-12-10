# Hand Board

Turn any projected image into an interactive board with an ordinary webcam and
**hand gestures only**. Hand tracking uses MediaPipe Hand Landmarker (21 points): no body,
no head, no face. The index fingertip is the cursor; gestures click, drag, scroll and change slides.
It works with any application, because it drives the real mouse and keyboard.

Project rules, architecture and roadmap: [`.claude/skills/hand-board/SKILL.md`](.claude/skills/hand-board/SKILL.md).
Illustrated architecture: [`docs/architecture.html`](docs/architecture.html).

## Gestures
| Gesture | Action |
|---|---|
| POINT (index up) | move the cursor |
| short PINCH | click |
| PINCH + move | drag |
| two PINCHes | double click |
| TWO fingers + move up/down | scroll |
| OPEN hand + fast swipe | next / previous slide |
| FIST | clutch: freeze the cursor |
| OPEN held 1.5 s | control on / off |

## Precision
ROI tracking on the hand crop, ArUco calibration (< 3 px error), One-Euro filter, a dead zone,
click-position freeze, pinch hysteresis. Targets: jitter < 3 px, median click error < 10 px,
latency < 80 ms, no false clicks.

## Current prototype (step 1)
```bash
pip install -r requirements.txt   # Python 3.9–3.12 (mediapipe 0.10.21, old API)
python step1_finger_tracking.py
```
Click the 4 corners of the white area, then move your hand. Keys: **M** mouse on/off,
**C** recalibrate, **Q** quit.

## Tests
```bash
pytest
```
The tests use synthetic hand points, so no camera is needed.

## Roadmap
- [x] 1. Single-file prototype (white wall)
- [ ] 2. `hand_board/` package on the MediaPipe Tasks API, config.json, capture thread, tests
- [ ] 3. ArUco auto-calibration with an error check
- [ ] 4. Precision pack: ROI tracking, click freeze, hysteresis, clutch, evaluation tool
- [ ] 5. Overlay ring, dominant hand, two-hand zoom
- [ ] 6. Optional: touch detection via the finger's shadow

`demo/make_hand_demo.py` renders the hand-only concept video (`python make_hand_demo.py out.mp4`).
`demo/make_board_demo.py` renders the concept video of the earlier Pose + Hand design.
That design is no longer used; the project is now hand-only.
