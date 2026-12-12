# Test photos

`pointing_up.jpg` and `victory.jpg` are test images of the MediaPipe project
(https://storage.googleapis.com/mediapipe-assets/, Apache License 2.0). The end-to-end test
`tests/e2e/camera.e2e.mjs` turns one of them into a fake webcam stream for Chromium, so the real
MediaPipe Hand Landmarker runs inside the real page without a camera.
