// Alibi: hold skin colour still inside a face box, then (optionally) write a decoy pulse over it.
// Pure pixels in, pixels out. No SDK, no DOM, so the rig and the app run the same code.
(function (root) {
  const GX = 8, GY = 10, MAX = 0.04, CH = [0.35, 1, 0.6]; // CH: how strongly blood volume shows in R, G, B
  const noise = Float32Array.from({ length: 65536 }, () => Math.random());
  const wave = (p) => Math.sin(p) + 0.3 * Math.sin(2 * p + 0.6);
  class Alibi {
    constructor({ mode = 'raw', bpm = 60, amp = 0.008, tau = 1.5 } = {}) {
      Object.assign(this, { mode, bpm, amp, tau, phase: 0, last: null, ema: null });
    }
    reset() { this.ema = null; this.last = null; }
    // data: 8-bit pixels (bpp 3 or 4) for a w*h region that IS the face box; t in seconds
    process(data, w, h, bpp, t) {
      const dt = this.last === null ? 0 : Math.min(0.2, t - this.last); this.last = t;
      this.phase += 2 * Math.PI * this.bpm / 60 * dt;
      if (this.mode === 'raw') return 0;
      const n = GX * GY, sum = new Float64Array(n * 3), cnt = new Float64Array(n);
      const cx = new Uint8Array(w); for (let x = 0; x < w; x++) cx[x] = x * GX / w;
      for (let y = 0; y < h; y += 2) { const r = (y * GY / h | 0) * GX;
        for (let x = 0; x < w; x += 2) { const i = (y * w + x) * bpp, c = r + cx[x];
          sum[c * 3] += data[i]; sum[c * 3 + 1] += data[i + 1]; sum[c * 3 + 2] += data[i + 2]; cnt[c]++; } }
      const a = this.ema ? 1 - Math.exp(-dt / this.tau) : 1; this.ema ||= new Float64Array(n * 3);
      const g = new Float32Array(n * 3), beat = this.mode === 'decoy' ? wave(this.phase) * this.amp : 0;
      let peak = 0;
      for (let k = 0; k < n * 3; k++) { const m = Math.max(1, sum[k] / cnt[k / 3 | 0]);
        this.ema[k] += a * (m - this.ema[k]);
        const hold = Math.max(-MAX, Math.min(MAX, this.ema[k] / m - 1)); peak = Math.max(peak, Math.abs(hold));
        g[k] = (1 + hold) * (1 - beat * CH[k % 3]) - 1; }
      let q = Math.random() * 65536 | 0;
      for (let y = 0; y < h; y++) {
        const v = Math.max(0, Math.min(GY - 1.001, (y + 0.5) * GY / h - 0.5)), y0 = v | 0, fy = v - y0, ey = (y + 0.5) / h * 2 - 1;
        for (let x = 0; x < w; x++) {
          const ex = (x + 0.5) / w * 2 - 1, r = ex * ex + ey * ey; if (r >= 1) continue;
          const f = Math.min(1, (1 - r) * 5); // feathered ellipse
          const u = Math.max(0, Math.min(GX - 1.001, (x + 0.5) * GX / w - 0.5)), x0 = u | 0, fx = u - x0;
          const A = (y0 * GX + x0) * 3, C = A + GX * 3, i = (y * w + x) * bpp;
          for (let c = 0; c < 3; c++) {
            const s = (g[A + c] * (1 - fx) + g[A + 3 + c] * fx) * (1 - fy) + (g[C + c] * (1 - fx) + g[C + 3 + c] * fx) * fy;
            data[i + c] = Math.max(0, Math.min(255, Math.floor(data[i + c] * (1 + s * f) + noise[q++ & 65535]))); // dither, or 8 bits eat the signal
          } } }
      return peak;
    }
  }
  root.Alibi = Alibi; if (typeof module !== 'undefined') module.exports = { Alibi };
})(globalThis);
