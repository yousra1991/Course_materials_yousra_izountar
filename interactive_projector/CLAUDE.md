# Hand Board

Turns a projected image into an interactive board with **hand gestures only**
(MediaPipe Hand Landmarker, 21 points; no body, no head, no face).

Before any change, load the project skill `.claude/skills/hand-board/SKILL.md`. It contains
the architecture, the precision rules, the gesture dictionary, the tests and the roadmap.

- `pytest` must pass before each commit. There is no camera in cloud sessions, so use synthetic hands.
- Real mouse control stays OFF by default (key M).
- Never save camera frames.
