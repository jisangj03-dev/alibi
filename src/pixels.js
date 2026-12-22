// Worker: every pixel is touched here, off the window's thread, so drawing the page or running the reader
// never delays a frame, and a covered or minimised window keeps its protection and its frame rate.
const { Alibi } = require('./alibi'), { mean } = require('./probe');
const W = 640, H = 360; // an ordinary call size; both readers keep up with it on a four-core laptop
const canvas = (w = W, h = H) => { const c = new OffscreenCanvas(w, h); return [c, c.getContext('2d', { willReadFrequently: true })]; };
const now = () => performance.now();
const filter = new Alibi();
let box = null, boxAt = 0, frames = 0, cost = 0, preview = 320, shownAt = 0, plant = null, probe = false;

const grain = Float32Array.from({ length: 65536 }, () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.2832 * Math.random())); // what a webcam sensor adds
const pen = (writable) => { const w = writable.getWriter(); return (c, timestamp) => { if (w.desiredSize > 0) { const f = new VideoFrame(c, { timestamp }); w.write(f).catch(() => f.close()); } }; };

function cover(c, ctx) {
  if (filter.mode === 'raw') return;
  if (!box || now() - boxAt > 1000) { // fail closed: no face box means no cover, so send no picture
    ctx.fillStyle = '#1b1c1e'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#fff'; ctx.font = '28px Georgia'; ctx.textAlign = 'center';
    ctx.fillText('Video paused: face not found', W / 2, H / 2); return;
  }
  const x = Math.max(0, box[0] | 0), y = Math.max(0, box[1] | 0), w = Math.min(W - x, box[2] | 0), h = Math.min(H - y, box[3] | 0);
  if (w > 20 && h > 20) { const d = ctx.getImageData(x, y, w, h); filter.process(d.data, w, h, 4, now() / 1000); ctx.putImageData(d, x, y); }
}

async function run({ readable, writable }) {
  const [out, ctx] = canvas(), send = pen(writable); let size = '';
  for await (const f of readable) {
    const t0 = now(), s = f.displayWidth + 'x' + f.displayHeight;
    if (s !== size) { size = s; postMessage({ t: 'size', w: f.displayWidth, h: f.displayHeight }); }
    ctx.drawImage(f, 0, 0, W, H); const ts = f.timestamp; f.close(); const a = probe && mean(ctx); cover(out, ctx); if (probe) postMessage({ t: 'probe', at: ts / 1e6, a, b: mean(ctx) }); send(out, ts);
    frames++; cost += now() - t0;
    if (t0 - shownAt > 100) { shownAt = t0; const [p, g] = canvas(preview, preview * 9 / 16); g.drawImage(out, 0, 0, p.width, p.height); const bitmap = p.transferToImageBitmap(); postMessage({ t: 'preview', bitmap }, [bitmap]); }
  }
}

// A still photo with a known pulse painted on it, by the same pixel code the filter uses.
function test({ photo, writable, bpm, amp, sway, noise }) {
  const [vis, g] = canvas(), [still, s] = canvas(), send = pen(writable);
  s.drawImage(photo, 0, 0, W, H);
  plant = bpm ? new Alibi({ mode: 'decoy', bpm, amp }) : null;
  setInterval(() => {
    const t = now() / 1000, dx = sway * Math.sin(t * 0.9), dy = sway * 0.3 * Math.sin(t * 0.7);
    g.drawImage(still, 0, 0); g.drawImage(still, dx, dy);
    if (plant) { const w = 102, h = 156, x = Math.round(252 + dx), y = Math.round(42 + dy), d = g.getImageData(x, y, w, h); plant.process(d.data, w, h, 4, t); g.putImageData(d, x, y); }
    if (noise) { const d = g.getImageData(0, 0, W, H), b = d.data; let q = Math.random() * 60000 | 0; for (let i = 0; i < b.length; i += 4, q += 3) { b[i] += grain[q & 65535] * noise; b[i + 1] += grain[q + 1 & 65535] * noise; b[i + 2] += grain[q + 2 & 65535] * noise; } g.putImageData(d, 0, 0); }
    send(vis, Math.round(t * 1e6));
  }, 33);
}

onmessage = ({ data: m }) => {
  if (m.t === 'run') run(m);
  else if (m.t === 'test') test(m);
  else if (m.t === 'box') { box = m.box; boxAt = now(); }
  else if (m.t === 'mode') { if (m.mode !== filter.mode) filter.reset(); Object.assign(filter, m.set); }
  else if (m.t === 'probe') probe = true;
  else if (m.t === 'preview') preview = m.width;
  else if (m.t === 'plant' && plant) plant.bpm = m.bpm;
  else if (m.t === 'stats') { postMessage({ t: 'stats', frames, cost }); frames = cost = 0; }
};
