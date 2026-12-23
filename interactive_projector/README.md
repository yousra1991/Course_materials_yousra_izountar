# Hand Board

An interactive board driven by **hand gestures only**, with nothing but a webcam and a PC.
Hand tracking uses MediaPipe Hand Landmarker (21 points): no body, no head, no face.

The project has two parts:

- **The board (`app/`)**: a web app that runs offline in Edge or Chrome. Teachers write, draw,
  annotate PDFs and calculate with gestures, on the PC screen, on a projector, or directly on the
  projected image. This is the main product.
- **The mouse driver (`hand_board/`)**: a Python program that turns the hand into the real mouse
  and keyboard, to control any other application. Its control is OFF by default.

**Manual with screenshots: French [`docs/manuel/Manuel-HandBoard.pdf`](docs/manuel/Manuel-HandBoard.pdf),
Arabic [`docs/manuel/Manuel-HandBoard-AR.pdf`](docs/manuel/Manuel-HandBoard-AR.pdf).
Tutorial video (French captions): [`docs/video/Tutoriel-HandBoard.mp4`](docs/video/Tutoriel-HandBoard.mp4).**
The board speaks French or Arabic (right to left): **Réglages → Langue → العربية**.
Project rules, architecture and roadmap: [`.claude/skills/hand-board/SKILL.md`](.claude/skills/hand-board/SKILL.md).

## Quick start (Windows)
1. Download the repository (**Code → Download ZIP**), extract it and open `interactive_projector`.
2. Double-click **`HandBoard.exe`**. The first time, Windows SmartScreen may warn about an unknown
   publisher: **More info → Run anyway**. If the program is blocked, use `HandBoard-secours.bat`
   (same thing with PowerShell). On macOS or Linux, run `./handboard.sh` (Python 3).
3. Allow the camera, choose **Mode Air** (the webcam faces you) or **Mode Mur** (the webcam faces
   the projected image), and pinch thumb and index to write. In Mode Mur, calibrate first (a yellow
   banner offers **Calibrer maintenant**; without calibration the hand is ignored), then point the index
   at 5 targets (*affiner au doigt*), then write with the index alone and open the hand to lift the pen.

The launcher serves `app/` on `http://localhost:8765`, on 127.0.0.1 only, and opens Edge or Chrome
as an app window. Browsers give the webcam only to secure pages, and localhost is one. Keep the same
address: the board is saved per browser and per address. No camera frame is stored or sent.

## Board gestures (`app/`)
| Gesture | Action |
|---|---|
| any pose | move the cursor (Mode Air: middle of the hand; Mode Mur: index fingertip) |
| 🤏 pinch | write with the current tool; a short pinch on a button clicks it |
| ☝️ index alone (Mode Mur, setting *Écrire avec → Index*, default) | writes; OPEN hand lifts the pen; pointing at a button clicks it once. The end of the line is drawn ~60 ms ahead of the camera to hide its delay |
| ✊ fist | pause: reposition the hand without moving the cursor |
| 👎 held 0.8 s | undo (repeats every 0.65 s while held) |
| 👍 held 0.8 s | redo |
| ✌️ held 0.9 s | eraser ⇄ pen |
| ✌️ fast to the left / right | next / previous page |
| 3 fingers held 0.8 s | colour wheel (8 colours; aim and pinch) |
| 🤙 held 1 s | gesture calculator |
| 🤏🤏 both hands pinch (setting *Deux mains → Zoom*, default) | zoom (×1 to ×5) and pan the page; nothing is drawn |

A held pose fills a ring around the cursor and acts when the ring is full; moving the hand cancels
it. The in-app help (button **Gestes**, key `?`) shows the same table.

## Gesture calculator
Show a sign and hold it 0.75 s.

| Sign | Gesture | Colour |
|---|---|---|
| 0 | ✊ fist | |
| 1–5 | fingers of one hand | |
| 6–9 | two hands (5 + n) | |
| + | 👍 thumb up | green `#16a34a` |
| − | 👎 thumb down | red `#dc2626` |
| × | 🤘 horns | blue `#2563eb` |
| ÷ | 🤙 shaka | purple `#9333ea` |
| = | 👌 OK | orange `#ea580c` |
| C | 🙌 both hands open | |

To type the same digit twice, lower the hand in between. × and ÷ come before + and − (no `eval`),
and division by zero gives an error instead of a result. **Écrire au tableau** writes the calculation
on the page in the same colours. The keys can also be pinched, clicked or typed on the keyboard.

Divisions also give the exact fraction (`1 ÷ 3 + 1 ÷ 6 = 1/2`, BigInt arithmetic). **Table ×**
writes the multiplication table of the number shown (1 to 20) on a new page. **Exercices** asks
questions at 5 levels (+ to 10, + to 20, − to 20, × tables, mixed); the pupil shows the answer with
the fingers, then 👌, and a score is kept.

## Board features
- **Modes:** Mode Air (a zone of the camera picture is stretched over the screen, mirrored; three
  sizes or set with two pinches), Mode Mur (20 dots: homography plus the webcam lens distortion, then a finger fine-tuning on 5 targets;
  automatic calibration with 20 projected dots in about 15 s, or the 4 corners clicked with the
  mouse), and a no-camera mode for mouse, pen and touch.
- **Tools:** pen, highlighter, eraser (partial erasing), shapes (line, arrow, rectangle, ellipse),
  text, laser pointer; 8 colours and 3 widths; backgrounds white, grid, Seyès, dots, black, chalk
  green, axes ("Repère").
- **Keyboard on the board:** the Text tool opens a keyboard typed with the hand (French AZERTY,
  Arabic, digits and maths signs); the text is previewed live on the page.
- **Formes nettes** (on by default): a hand-drawn line, arrow, circle or ellipse, rectangle,
  triangle or other polygon becomes a clean shape (`shapes.js`); one undo brings the stroke back.
- **Écriture nette** (off by default, Réglages → Options): after a 1.1 s pause, the digits, signs
  (+ − × ÷ = ( )) and Latin letters (with French accents) just written with the pen become typed
  text, at the same place, size and colour. `handwriting.js` splits the strokes into lines and
  characters and matches each one with the $P point-cloud recognizer; height on the line and
  neighbours settle look-alikes (o/0, l/1, x/×, c/C). A line changes only when every character is
  recognised; scribbles stay. One undo brings the hand writing back. `node tools/ink_eval.mjs`
  measures it on synthetic handwriting (98 % of lines exact, none wrong).
- **Maths:** a ruler (the pen follows its edge), a protractor, a compass, and curves y = f(x) typed
  on the keyboard and drawn on the axes (`expr.js`: a recursive-descent parser, no `eval`).
- **Two hands** (*Réglages → Deux mains*): zoom and pan, or two people writing at once, each with a
  cursor and a colour, or one hand only (the fastest).
- **Filmer la leçon:** records the board (never the camera) and the microphone as a WebM video.
- **Pages and files:** 300 undo steps; open a PDF (PDF.js, up to 120 pages) or a picture as pages;
  save a page as PNG or the whole board as PDF (jsPDF); automatic saving in IndexedDB.
- **Keyboard:** `P H E S T L` tools, `1`–`8` colours, `W` width, `←/→` and Page Up/Down pages (a
  presentation clicker works), `N` new page, `C` calculator, `K` keyboard on the board, `M` maths menu, `V` camera preview, `F` full screen, `Ctrl`+wheel zoom,
  `?`/`F1` help, `Ctrl+Z`/`Ctrl+Y` undo/redo, `Ctrl+S` save as PDF.
- **Privacy:** the camera preview blurs everything outside the hand; frames are only drawn into a
  canvas for the landmarker. Settings live in localStorage and the board in IndexedDB.
- **Screens:** the layout is tested from 1024×768 to 1920×1080 (`tests/e2e/layout.e2e.mjs`).

### Web app modules (`app/js/`)
| Module | Role |
|---|---|
| `hands.js` | 21 points → finger curls from the image and world landmarks, poses (POINT, PINCH, TWO, THREE, FOUR, OPEN, FIST, THUMB_UP/DOWN, HORNS, SHAKA, ILY, L, OK), pinch hysteresis 0.30 / 0.42 |
| `engine.js` | hands → cursor and events: pose stabiliser, pinch start frozen 90 ms earlier, held poses, swipe, calculator symbols, zone setup (pure, no DOM) |
| `filters.js` | One-Euro filter, dead zone, position history |
| `homography.js` | normalised DLT with outlier rejection |
| `calibration.js` | Mode Air zone and mirrored mapper; Mode Mur dot detection, auto and 4-corner calibration |
| `tracker.js` | webcam and MediaPipe Hand Landmarker (GPU or CPU), smart crop: search tiles, then a square that follows the hand |
| `calc.js` | calculator tokens, precedence, French number format, exact fractions, exercises, tables |
| `shapes.js` | Formes nettes: recognises a line, arrow, ellipse, rectangle or polygon in a stroke (pure) |
| `handwriting.js` | Écriture nette: handwritten digits, signs and letters to text ($P recognizer, pure) |
| `pagehand.js` | hand control of ordinary web pages (the SSD / XML course decks and labs page): ✋ button, cursor, click, ink per slide, swipes, scrolling. Reuses `engine.js` and `tracker.js` |
| `expr.js` | y = f(x) parser (implicit products, ² ³ √, sin cos tan ln log exp…) and curve sampling (pure) |
| `keyboard.js` | the on-board keyboard (French, Arabic, digits and maths) |
| `instruments.js` | ruler and protractor: drawing, dragging, turning, snapping the pen to the ruler edge |
| `recorder.js` | lesson video: board canvases + microphone → MediaRecorder WebM |
| `boardmodel.js` | the document: pages of immutable objects, partial erasing, undo / redo |
| `board.js` | drawing on three canvases; hand, mouse, touch and pen input |
| `files.js` | PDF / picture import, PNG and PDF export, picture cache |
| `diag.js` | diagnostic report (File menu): speed, webcam delay, hand size, jitter, poses, calibration; numbers only, never a picture |
| `i18n.js`, `lang-ar.js` | interface language: `tr('French text')` returns the Arabic text when Arabic is on; `lang-ar.js` is the French → Arabic dictionary |
| `store.js`, `sound.js`, `icons.js`, `ui.js` | storage, feedback sounds, Lucide icons, panels, help, settings, cursor, camera preview |
| `main.js` | wires everything; URL options for tests (`?test=1&mode=…&delegate=CPU|GPU&camera=1`) |
| `synth.js` | synthetic 3D hands for tests and demos |

Offline dependencies are in `app/vendor/` (MediaPipe tasks-vision, PDF.js, jsPDF, each with its
licence) and the model in `app/models/hand_landmarker.task`.

### Launchers
| File | What it is |
|---|---|
| `HandBoard.exe` | Go program (`launcher/main.go`): static server on 127.0.0.1:8765 (and the course folder under `/cours/` when it is next to `interactive_projector`), then Edge or Chrome with `--app`. Options `-port`, `-dir`, `-no-browser`, `-tab`. Rebuild: `npm run build:exe` (Go ≥ 1.21, reproducible) |
| `HandBoard-secours.bat` | the same with PowerShell (`launcher/serve.ps1`), for PCs that block unknown programs |
| `handboard.sh` | macOS / Linux, `launcher/serve.py` (Python 3) |
| `tools/serve.mjs` | development server: `npm run serve` |

## Tests
```bash
npm test             # unit tests: hands, engine, calculator, filters, homography, board model, calibration, shapes, curves, Arabic texts
npm run test:e2e     # Chromium (Playwright): gestures, calculator, files, keyboard, shapes, zoom, two writers, maths, video, real hand photos seen by a fake webcam, layout
pytest               # Python package
```
There is no camera in cloud sessions. The end-to-end tests drive the app with synthetic hands, and
`camera.e2e.mjs` feeds real hand photos (`tests/fixtures/photos/`) to Chromium's fake webcam
(`tools/y4m.mjs`). The e2e tests need Playwright with Chromium (`npm i -D playwright && npx playwright install chromium`).

## Manual
`docs/manuel/manuel.html` (French) and `docs/manuel/manuel-ar.html` (Arabic) are the sources of the
PDF manuals; they share `manuel.css`. `npm run manual` retakes the screenshots from the real app
(`docs/manuel/img/` in French, `docs/manuel/img-ar/` in Arabic, with synthetic hands, a real hand
photo and a simulated wall camera) and prints both PDFs; `npm run manual:pdf` only prints them.
One language only: `node tools/make_manual.mjs all|shots|pdf fr|ar`. Real classroom photos can
replace the pictures (same names), then run `npm run manual:pdf`. The Arabic PDF needs an Arabic
font (on Linux: `apt-get install fonts-noto-core`).

## Course pages driven by the hand (SSD / XML)

The decks of the course **Semi-structured data (XML)** (`lectures/ssd/chapter1.html` … `chapter9.html`,
through `lectures/ssd/deck.js`) and the SSD labs page (`Labs/ssd/ssd-lab.html`) load
`app/js/pagehand.js`. A **✋ Main** button (bottom left, or key H) starts the webcam in Mode Air:
the open hand moves a cursor, a short pinch clicks (◀ ▶, links, **▶ Run** of the Try boxes,
**▶ Check** of the labs, a code box gets the text cursor), pinch and move writes on the slide
(each slide keeps its ink), ✌️ fast sideways changes slide, ✌️ up / down scrolls, held 👎 / 👍
remove / restore the last line, three fingers held change the colour, the fist pauses. The hand
stays on from one chapter to the next. **Local use (no Internet):** when the launcher runs from the
downloaded repository (the folder that holds `interactive_projector` and `lectures`), all three
launchers also serve that folder under `/cours/`; the board's **Fichier → Mes cours** opens it in
the same window (a hand click cannot open a new tab), and the course pages get **↩ Retour** and
**🖍️ Tableau** (back to the board). The course portal (`index.html` at the repository root) has the
hand too. Same origin, so the board's Mode Air settings (zone, mirror, camera, GPU/CPU) are reused.
Online, GitHub Pages works as well (https). On phones the ✋ button is hidden.
Tests: `tests/e2e/pages.e2e.mjs` (served like the launchers). Manual: chapter 15.

## Tutorial video
`npm run video` films the real app driven by synthetic hands in real time (Chromium screencast,
then ffmpeg) and writes `docs/video/Tutoriel-HandBoard.mp4`: 1280x720, silent, with French
captions and an inset that shows the hand as the camera sees it. Eleven chapters, from launching
the app to Mode Mur; `node tools/make_video.mjs 6` records chapter 6 alone (`test-6.mp4`). The
script checks that every gesture shown really did its action, and stops if one did not.

## Conference paper
`docs/paper/handboard-ieee.tex` (IEEEtran), committed as `docs/paper/HandBoard-IEEE.pdf`. Build in `docs/paper/`:
`pdflatex handboard-ieee && bibtex handboard-ieee && pdflatex handboard-ieee && pdflatex handboard-ieee`
(Linux: `texlive-publishers texlive-latex-extra texlive-science`). Every number of its evaluation comes from
`node tools/paper_eval.mjs` (deterministic, no camera), which writes `docs/paper/results.json`.

## Mouse driver (`hand_board/`, Python)
Drives the real mouse and keyboard, so it works with any application (slides, browser).
```bash
pip install -r requirements.txt          # Python 3.9-3.13
python -m hand_board --demo              # synthetic hand, no camera needed
python -m hand_board --camera 0          # real camera
```
On first camera run the Hand Landmarker model (~8 MB) is downloaded once into `~/.cache/hand_board/`,
and you click the 4 corners of the projected area (TL, TR, BR, BL). The calibration is saved in
`~/.config/hand_board/calib.json`. On a headless Linux box MediaPipe may need `apt-get install -y libegl1 libgles2`.

Keys: **M** mouse control on/off (OFF at start; an OPEN hand held 1.5 s also toggles it),
**C** recalibrate, **Q** quit. Other options: `--headless` (no windows, events printed),
`--frames N`, `--recalibrate`, `--config my.json` (overrides `hand_board/config.json`).
The camera view is blurred everywhere except around the hand, and no frame is ever saved.
In `--demo` mouse control can never be turned on.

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

## Roadmap
- [x] 1. Single-file prototype (white wall; replaced by the package and removed)
- [x] 2. `hand_board/` package on the MediaPipe Tasks API, config.json, capture thread, tests
- [x] 3. Web board: gestures, colour calculator, PDF annotation, Mode Air / Mode Mur with automatic calibration, launchers, French and Arabic interface and manual
- [ ] 4. Test in a real classroom (webcam + projector) and tune the thresholds with the measurements
- [ ] 5. Python driver: ArUco auto-calibration, ROI tracking, `tools/evaluate.py`
- [x] 6. Board extras: keyboard on the board, Formes nettes, maths tools, lesson video, two-hand zoom, two writers, fractions, tables and exercises
- [ ] 7. Optional: touch detection via the finger's shadow

`demo/make_hand_demo.py` renders the hand-only concept video (`python make_hand_demo.py out.mp4`).
`demo/make_board_demo.py` renders the concept video of the earlier Pose + Hand design, which is no longer used.
