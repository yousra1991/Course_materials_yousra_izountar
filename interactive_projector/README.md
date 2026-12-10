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

## Run
```bash
pip install -r requirements.txt          # Python 3.9-3.13
python -m hand_board --demo              # synthetic hand, no camera needed
python -m hand_board --camera 0          # real camera
```
On first camera run the Hand Landmarker model (`hand_landmarker.task`, ~8 MB) is downloaded once
into `~/.cache/hand_board/`, and you click the 4 corners of the projected area
(TL, TR, BR, BL). The calibration is saved in `~/.config/hand_board/calib.json`.
On a headless Linux box MediaPipe may need `apt-get install -y libegl1 libgles2`.

Keys: **M** mouse control on/off (OFF at start; an OPEN hand held 1.5 s also toggles it),
**C** recalibrate, **Q** quit. Other options: `--headless` (no windows, events printed),
`--frames N`, `--recalibrate`, `--config my.json` (overrides `hand_board/config.json`).
The camera view is blurred everywhere except around the hand, and no frame is ever saved.
In `--demo` mouse control can never be turned on.

### Package `hand_board/`
| Module | Role |
|---|---|
| `capture.py` | camera thread, 1280×720, latest frame only (queue of size 1), mirror |
| `calibration.py` | clicked-corner calibration, homography, reprojection error, `calib.json` |
| `hand_tracker.py` | MediaPipe Tasks `vision.HandLandmarker`, `RunningMode.VIDEO`, model cache, dominant-hand choice |
| `mapper.py` | fingertip → screen, One-Euro filter, 2 px dead zone, position history |
| `gestures.py` | 21 points → POINT / PINCH / TWO / OPEN / FIST / OTHER, 3-frame stabiliser |
| `state_machine.py` | IDLE → HOVER → PRESSED → DRAGGING, scroll, swipe, double click, OPEN-hold toggle |
| `actions.py` | events → pynput mouse/keyboard via the `actions` table of `config.json`; OFF by default |
| `app.py`, `__main__.py` | main loop, privacy-blurred camera view, virtual screen, CLI |
| `synth.py` | synthetic 21-point hands (rotation, scale, noise) and the demo script |
| `config.json` | camera, model, filter, thresholds, event → action table, dominant hand |

## Tests
```bash
pytest
```
One test file per module in `tests/`. They use synthetic hands, so no camera is needed;
the MediaPipe integration tests are skipped if the model is not cached.

## Roadmap
- [x] 1. Single-file prototype (white wall; replaced by the package and removed)
- [x] 2. `hand_board/` package on the MediaPipe Tasks API, config.json, capture thread, tests
- [ ] 3. ArUco auto-calibration with an error check
- [ ] 4. Precision pack: ROI tracking, click freeze, hysteresis, clutch, evaluation tool
- [ ] 5. Overlay ring, dominant hand, two-hand zoom
- [ ] 6. Optional: touch detection via the finger's shadow

`demo/make_hand_demo.py` renders the hand-only concept video (`python make_hand_demo.py out.mp4`).
`demo/make_board_demo.py` renders the concept video of the earlier Pose + Hand design.
That design is no longer used; the project is now hand-only.
