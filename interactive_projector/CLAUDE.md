# Hand Board

An interactive board driven by **hand gestures only**, with just a webcam and a PC
(MediaPipe Hand Landmarker, 21 points; no body, no head, no face). The web board is in `app/`,
the Python mouse driver in `hand_board/`.

Before any change, load the project skill `.claude/skills/hand-board/SKILL.md`. It contains
the architecture, the precision rules, the gesture dictionary, the tests, the manual and the roadmap.

- Before each commit, all of these must pass: `npm test`, `npm run test:e2e` and `pytest`.
  There is no camera in cloud sessions, so use synthetic hands (and the fake-webcam photos).
- A UI change that shows in the manual's screenshots: run `npm run manual` and check the pages.
- Real mouse control (Python driver) stays OFF by default (key M).
- Never save or send camera frames. Everything stays offline (vendored dependencies, localhost only).
- UI text and the manual are in French; code, comments and docs are in English.
