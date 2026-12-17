// recorder.js — films the lesson: the board only (background, ink, the line being written, the
// hand cursor), never the camera picture, with the microphone's sound if allowed. The board's
// three canvases are copied into one 1600 x 900 canvas every animation frame; MediaRecorder turns
// that canvas (and the sound) into a WebM file.

export class LessonRecorder {
  constructor(board) {
    this.board = board;
    this.rec = null;
    this.t0 = 0;
  }

  get on() {
    return !!this.rec;
  }

  elapsed() {
    return this.rec ? performance.now() - this.t0 : 0;
  }

  // Starts recording; resolves to {sound: bool}. mic: try the microphone (2.5 s at most to answer).
  async start({ mic = true } = {}) {
    if (this.rec) return { sound: !!this.mic };
    if (typeof MediaRecorder === 'undefined') throw new Error('MediaRecorder');
    const cv = document.createElement('canvas');
    cv.width = 1600;
    cv.height = 900;
    this.cv = cv;
    this.ctx = cv.getContext('2d');
    this.frame(null);
    const stream = cv.captureStream(30);
    this.mic = null;
    if (mic && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      const ask = navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
      const timeout = new Promise((r) => setTimeout(() => r(null), 2500));
      try {
        this.mic = await Promise.race([ask, timeout]);
      } catch {
        this.mic = null;
      }
      if (!this.mic) ask.then((s) => s && s.getTracks().forEach((t) => t.stop())).catch(() => {});
      if (this.mic) for (const t of this.mic.getAudioTracks()) stream.addTrack(t);
    }
    const types = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    this.type = types.find((t) => MediaRecorder.isTypeSupported(t)) || '';
    this.chunks = [];
    this.rec = new MediaRecorder(stream, { mimeType: this.type || undefined, videoBitsPerSecond: 2500000 });
    this.rec.ondataavailable = (e) => {
      if (e.data && e.data.size) this.chunks.push(e.data);
    };
    this.rec.start(1000);
    this.t0 = performance.now();
    return { sound: !!this.mic };
  }

  // Copies the board into the recording (called every animation frame). cursor: {x, y, visible} px.
  frame(cursor) {
    const ctx = this.ctx;
    const b = this.board;
    if (!ctx || !b.view) return;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 1600, 900);
    for (const c of [b.cv.bg, b.cv.ink, b.cv.live]) if (c.width) ctx.drawImage(c, 0, 0, 1600, 900);
    if (cursor && cursor.visible) {
      const v = b.view;
      const x = ((cursor.x - v.ox) / v.w) * 1600;
      const y = ((cursor.y - v.oy) / v.h) * 900;
      if (x > -20 && y > -20 && x < 1620 && y < 920) {
        ctx.save();
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(8, 145, 178, 0.9)';
        ctx.beginPath();
        ctx.arc(x, y, 16, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // Stops; resolves to the video Blob.
  stop() {
    const rec = this.rec;
    if (!rec) return Promise.resolve(null);
    this.rec = null;
    return new Promise((resolve) => {
      rec.onstop = () => {
        if (this.mic) this.mic.getTracks().forEach((t) => t.stop());
        this.mic = null;
        for (const t of rec.stream.getTracks()) t.stop();
        this.ctx = null;
        resolve(new Blob(this.chunks, { type: this.type || 'video/webm' }));
      };
      rec.stop();
    });
  }
}
