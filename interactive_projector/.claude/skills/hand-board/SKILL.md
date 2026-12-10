---
name: hand-board
description: Architecture, precision rules, gesture dictionary, tests and roadmap of the Hand Board project, which turns a projected image into an interactive board using only hand tracking (MediaPipe Hand Landmarker, 21 points; no body, no head, no face). Use for any work on this project, including starting it, adding or tuning a gesture, calibration, cursor smoothing, click accuracy, writing tests, evaluating precision, or planning the next roadmap step.
---

# Hand Board

An ordinary webcam watches the projected image. The **hand is the only input**: the index
fingertip is the cursor, and hand gestures are click, drag, scroll and slide changes. They are
sent to the OS as mouse and keyboard events, so every application works.

## Hard rules
- **Hand only.** Use MediaPipe **Hand Landmarker** (Tasks API, `hand_landmarker.task`, 21 points).
  Never add Pose, face or head detection, and never add body gestures. Remove the head, keep the hand.
- **Privacy.** Never save camera frames. A debug view may show frames, but it must blur everything outside the hand box.
- **Mouse safety.** Real mouse control is OFF at start; key M toggles it. Tests never inject input.
- **No camera in cloud sessions.** Every logic change is covered by synthetic-hand tests (`tests/`), and `pytest` must pass before each commit.
- **Precision is the product.** Every change that touches the cursor path reports the effect on the metrics below.

## Pipeline (one module each, `hand_board/`)
| # | Module | Role |
|---|---|---|
| 1 | `capture.py` | Camera thread, 1280×720, 60 fps if available; queue of size 1 (latest frame only) |
| 2 | `calibration.py` | Projects 4 ArUco markers full-screen, detects them, computes homography H, saves `calib.json` with its reprojection error |
| 3 | `hand_tracker.py` | Hand Landmarker in VIDEO mode, **ROI tracking** (see Precision), choice of dominant hand |
| 4 | `mapper.py` | Fingertip → screen through H, One-Euro filter, dead zone, click-position freeze |
| 5 | `gestures.py` | 21 points → POINT / PINCH / TWO / OPEN / FIST / OTHER, with hysteresis |
| 6 | `state_machine.py` | IDLE → HOVER → PRESSED → DRAGGING, plus SCROLL, SWIPE, CLUTCH |
| 7 | `actions.py` | pynput mouse and keyboard; does nothing while control is off |
| 8 | `overlay.py` | Transparent cursor ring that changes colour with the state |
| - | `config.json` | Camera, thresholds, gesture → action table, dominant hand |
| - | `tools/evaluate.py` | Jitter, click accuracy and latency report |
| - | `synth.py` | Synthetic 21-point hands for tests (open, point, pinch, two, fist; rotation, scale, noise) |

## Precision techniques (all required)
1. **ROI tracking:** after the first detection, crop around the previous hand box (margin ×1.8), upscale it to 256 px and run the landmarker on the crop. Fall back to the full frame when the hand is lost. This gives more pixels per finger and so a steadier fingertip.
2. **Camera placement:** the camera sits close to the board area, so the hand measures **≥ 60 px** in the image. Below 40 px the cursor turns grey and clicks are disabled (warn the user).
3. **Calibration quality:** reprojection error **< 3 px**, otherwise ask the user to recalibrate. Recalibrate if the camera moves (marker check on demand, key C).
4. **One-Euro filter** on the screen point (start: `min_cutoff=1.0`, `beta=0.015`), and a **dead zone of 2 px** when the hand is still.
5. **Click-position freeze:** pinching pulls the index tip toward the thumb. The click therefore uses the cursor position from **~100 ms before pinch start** (ring buffer), not the position at the pinch.
6. **Pinch hysteresis:** pinch = dist(thumb tip 4, index tip 8) / hand size (wrist 0 → middle MCP 9). It enters below **0.30** and exits above **0.42**.
7. **Gesture stability:** a gesture counts after **3 identical frames**, and a click is accepted only if the pinch lasts **60–600 ms** without moving more than 15 px.
8. **Clutch:** FIST freezes the cursor, like lifting a mouse to reposition the hand without moving the cursor.

## Gesture dictionary
| Gesture | Rule (on the 21 points) | Action |
|---|---|---|
| POINT | index extended, the others folded | move the cursor |
| PINCH short | pinch for 60–600 ms, still | left click (at the frozen position) |
| PINCH + move | pinch with movement > 15 px | drag (mouse down, move, up) |
| PINCH twice in 400 ms | two short pinches | double click |
| TWO | index and middle extended | scroll (vertical movement, 40 px = 1 notch) |
| OPEN + fast horizontal | open hand moving > 1.8 screen widths/s | Right / Left arrow (next / previous slide), 0.8 s cooldown |
| FIST | all folded | clutch: freeze the cursor |
| OPEN held 1.5 s | open hand, still | toggle control on/off |

Finger extended: dist(wrist, tip) > 1.1 × dist(wrist, PIP). These rules work under hand rotation. A new gesture needs a rule in `gestures.py`, a transition in `state_machine.py`, a row in `config.json`, a synthetic test, and a row in the README table.

## Precision targets (`tools/evaluate.py`)
| Metric | How | Target |
|---|---|---|
| Jitter | screen std of a still pointing hand over 3 s | < 3 px |
| Click accuracy | 9 projected targets; distance from the click to the centre | median < 10 px, 95% < 20 px |
| Latency | capture timestamp → mouse event | < 80 ms |
| False clicks | 60 s of pointing without pinching | 0 |

## Starting the project (first session checklist, done in step 2)
1. Read `README.md`, `docs/architecture.html` and `step1_finger_tracking.py`. The prototype uses the old `mp.solutions` API, which MediaPipe 1.x has removed.
2. Create the package `hand_board/` with the modules above, porting the logic of step 1 to the **Tasks API** (`vision.HandLandmarker`, `RunningMode.VIDEO`). The model downloads once into `~/.cache/hand_board/`.
3. Write `synth.py` and port `tests/test_step1_logic.py` to the new modules.
4. `python -m hand_board --demo` must run without a camera (synthetic hand), and `--camera 0` with one.
5. Keep `step1_finger_tracking.py` until the package replaces it, then delete it (deleted in step 2).
6. Update the roadmap checkboxes in the README.

## Roadmap
1. done: single-file prototype (white wall, clicked-corner calibration)
2. done: `hand_board/` package on the Tasks API, config.json, capture thread, synthetic tests
3. ArUco auto-calibration with a reprojection error check
4. Precision pack: ROI tracking, click freeze, pinch hysteresis, clutch, `tools/evaluate.py`
5. Overlay ring (PyQt), dominant-hand choice, two-hand pinch zoom
6. Optional: touch detection through finger-shadow contact
