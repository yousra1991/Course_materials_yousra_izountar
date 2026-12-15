# Pose Coach: lat pulldown form analysis

Analyses a **lat pulldown filmed from behind** with **MediaPipe Pose Landmarker Heavy**
(33 body landmarks). NumPy turns the landmarks into joint angles and distances in
centimetres, the reps are cut into phases, and every rep gets a form checklist and a
score out of 100, drawn live beside the video.

![demo](docs/demo_frame.png)

## Quick start
```bash
pip install -r requirements.txt
python -m pose_coach --demo --output demo.mp4                 # synthetic athlete, no camera
python -m pose_coach --input my_set.mp4 --output analysed.mp4 # your video
python -m pose_coach --webcam 0 --show                         # live, Q to quit
```
The Heavy model (about 30 MB) downloads once into `~/.cache/pose_coach/`.
Options: `--shoulder-cm 36` (athlete's shoulder width, sets the cm scale),
`--model lite|full|heavy`, `--model-path file.task`, `--report out.json`.

**Filming:** camera behind the athlete at shoulder height, whole upper body and hips
in the frame, still camera, good light.

## How it works
```
video frame ─▶ Pose Landmarker Heavy ─▶ 33 landmarks (x, y, visibility)
            ─▶ NumPy geometry: angles, tilts, cm via shoulder width
            ─▶ bar height vs shoulders (wrist midpoint) + speed (linear fit, m/s)
            ─▶ rep phases  top → pull → bottom → return → top
            ─▶ checks at the bottom and at the end of each rep ─▶ score /100
            ─▶ overlay + panel ─▶ video, JSON report
```

| File | Role |
|---|---|
| `pose_coach/pose.py` | MediaPipe Tasks wrapper, model download |
| `pose_coach/geometry.py` | landmark indices, `angle`, `from_vertical`, cm `Scale`, `Slope` (smoothed value + speed) |
| `pose_coach/reps.py` | phase state machine with hysteresis; partial pulls under 15 cm are ignored |
| `pose_coach/lat_pulldown.py` | live metrics, rep numbers, 10 form checks, score |
| `pose_coach/render.py` | skeleton, numbered markers, dashboard panel |
| `pose_coach/synth.py` | synthetic athlete for tests and `--demo` |

## Live metrics
| # | Metric | How |
|---|---|---|
| 1 | Bar tilt (cm) | height difference of the two wrists |
| 2 | Elbow difference (°) | left vs right elbow angle (shoulder-elbow-wrist) |
| 3 | Shoulder tilt (cm) | height difference of the two shoulders |
| 4 | Elbows (°) | mean elbow angle |
| | Bar vs shoulders (cm) | wrist midpoint height above the shoulder line |

## Rep checks (score = passed / evaluated)
| Check | Pass when (defaults in `Config`) |
|---|---|
| Hands below the shoulder line | bar ≤ 3 cm above the shoulder line at the bottom |
| Bar level at the bottom | bar tilt ≤ 3 cm |
| Elbows even at the bottom | elbow difference ≤ 10° |
| Shoulders level at the bottom | shoulder tilt ≤ 2.5 cm |
| Shoulders pulled down | ears-to-shoulders gap grows ≥ 0.5 cm vs the top |
| Forearms vertical at the bottom | both forearms ≤ 15° from vertical |
| Hips stay on the seat | hips move ≤ 3 cm during the rep |
| Controlled return | return time ≥ 0.5 s and ≥ 0.8 × pull time |
| Hold at the bottom | ≥ 0.2 s |
| Grip vs shoulder joints | grip width 1.3 to 2.2 × shoulder width |

Rep numbers: pull time, hold, return time, peak and average pull speed, range of motion.

## Limits
- One camera gives 2D image positions, so depth is not measured. The cm values come from the shoulder width you enter, so set `--shoulder-cm` for each athlete.
- The bar is not detected directly: it is assumed to be in the hands (the midpoint of the two wrists).
- The thresholds are starting values. Tune them in `Config` with a coach.

## Tests
```bash
pytest
```
The 11 tests use the synthetic athlete: rep counting, timings, the deliberately flawed reps 3 and 4, noise, missing frames, partial pulls, and rendering.
