const { read } = require('./reader'), { STEPS, summary } = require('./check');
const testFace = require('./test-face.jpg');
const $ = (id) => document.getElementById(id);
const W = 640, H = 360, WINDOW = 90, FRESH = 6000, TRUST = 50;
const now = () => performance.now(), wait = (s) => new Promise((ok) => setTimeout(ok, s * 1000));
let guide = ''; // what the four-minute check is asking for right now

const filter = { mode: 'raw', bpm: 64 }, pixels = new Worker('../dist/pixels.js'); // what the worker was told
const real = [], seen = []; // {t, v, c}
let cfg, pc, box = null, boxAt = 0, seenNote = 'Connecting…', realNote = 'Reading…', changedAt = -1e9, size = { w: W, h: H }, onStats, warned = { text: '', at: -1e9 };

// ---- where the frames come from
async function camera() {
  const s = await navigator.mediaDevices.getUserMedia({ video: { width: W, height: H, frameRate: 30 }, audio: false });
  $('source').textContent = 'Camera on'; return s;
}
// A still photo with a known pulse painted on it. The worker paints it.
async function test({ bpm = 72, amp = 0.008, sway = 0, noise = 0 } = {}) {
  const img = new Image(); img.src = testFace; await img.decode(); const photo = await createImageBitmap(img);
  const gen = new MediaStreamTrackGenerator({ kind: 'video' });
  pixels.postMessage({ t: 'test', photo, writable: gen.writable, bpm, amp, sway, noise }, [photo, gen.writable]);
  $('source').textContent = bpm ? `Test face: a still photo with ${bpm} beats per minute painted on` : 'Test face: a still photo with no pulse';
  return new MediaStream([gen]);
}

// ---- where the face is
function onFace(points, sx = 1, sy = 1) {
  let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
  for (const p of points) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  x0 *= sx; x1 *= sx; y0 *= sy; y1 *= sy; // camera pixels to canvas pixels
  const w = x1 - x0, h = y1 - y0; if (!(w > 20 && h > 20)) return;
  const b = [x0 - w * 0.25, y0 - h * 0.35, w * 1.5, h * 1.55]; // the landmarks stop at the hairline, the skin does not
  box = box && now() - boxAt < 1000 ? box.map((v, i) => v + 0.35 * (b[i] - v)) : b; boxAt = now();
  pixels.postMessage({ t: 'box', box });
}
pixels.onmessage = ({ data: m }) => {
  if (m.t === 'size') size = m;
  else if (m.t === 'stats') onStats(m);
  else if (m.t === 'probe') alibi.log({ probe: 'sent', at: m.at, a: m.a, b: m.b, mode: filter.mode });
  else { const c = $('small'); if (c.width !== m.bitmap.width) { c.width = m.bitmap.width; c.height = m.bitmap.height; } c.getContext('2d').drawImage(m.bitmap, 0, 0); m.bitmap.close(); }
};
const stats = () => new Promise((ok) => { onStats = ok; pixels.postMessage({ t: 'stats' }); });

// ---- the call
async function call(stream) {
  pc = new RTCPeerConnection(); const track = stream.getVideoTracks()[0]; track.contentHint = cfg.rig?.hint ?? 'motion';
  const sender = pc.addTrack(track, stream);
  // Codecs treat a faint pulse differently, so both are negotiated and the menu switches between them.
  const all = RTCRtpReceiver.getCapabilities('video').codecs, offer = [...new Set([$('codec').value, 'VP9', 'VP8'])];
  pc.getTransceivers()[0].setCodecPreferences(offer.flatMap((name) => all.filter((c) => c.mimeType === `video/${name}`)));
  const gathered = new Promise((ok) => { pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && ok(); });
  await pc.setLocalDescription(await pc.createOffer()); await gathered;
  alibi.toPeer({ t: 'offer', sdp: pc.localDescription.toJSON() });
  const p = sender.getParameters(); if (p.encodings[0]) { p.encodings[0].maxBitrate = (cfg.rig?.kbps || 2500) * 1000; p.degradationPreference = 'maintain-resolution'; await sender.setParameters(p); }
}

async function setCodec() {
  const sender = pc?.getSenders()[0], p = sender?.getParameters(); if (!p?.encodings[0]) return;
  p.encodings[0].codec = p.codecs.find((c) => c.mimeType === `video/${$('codec').value}`); await sender.setParameters(p); changedAt = now();
}

async function start(source) {
  $('consent').hidden = true; $('live').hidden = false;
  const input = await source;
  const sent = new MediaStreamTrackGenerator({ kind: 'video' }), { readable } = new MediaStreamTrackProcessor({ track: input.getVideoTracks()[0].clone(), maxBufferSize: 2 });
  pixels.postMessage({ t: 'run', readable, writable: sent.writable }, [readable, sent.writable]);
  alibi.onPeer(async (m) => {
    if (m.t === 'ready') { sendBlur(); await call(new MediaStream([sent])); }
    else if (m.t === 'answer') await pc.setRemoteDescription(m.sdp);
    else if (m.t === 'pulse') push(seen, m.v, m.c, 'them');
    else if (m.t === 'note') { seenNote = m.note; hint('them', m.note); }
    else if (m.t === 'gone') { seenNote = 'The other window was closed'; seen.length = 0; }
  });
  alibi.call();
  if (cfg.rig?.probe) { pixels.postMessage({ t: 'probe' }); setInterval(() => pixels.postMessage({ t: 'box', box: cfg.rig.probe }), 200); return; }
  await read({ key: cfg.key, stream: input, face: true, onFace: (p) => onFace(p, W / size.w, H / size.h), onPulse: (v, c) => push(real, v, c, 'you'), onHint: (code, h) => { if (code) warned = { text: h, at: now() }; realNote = code ? h || 'No reading' : 'Reading…'; hint('you', `${code} ${h}`); }, onError: (e) => { realNote = e; hint('you', e); } });
}
const saving = () => cfg.rig || $('save').checked;
const hint = (who, text) => { if (saving()) alibi.log({ who, hint: text, t: +(now() / 1000).toFixed(1) }); };
function push(list, v, c, who) { list.push({ t: now(), v, c }); while (list[0].t < now() - WINDOW * 1000) list.shift(); if (saving()) alibi.log({ who, t: +(now() / 1000).toFixed(1), v: +v.toFixed(1), c: Math.round(c), mode: filter.mode, bpm: filter.bpm, box: box?.map(Math.round) }); }

// ---- what you see
const fresh = (l) => { const p = l[l.length - 1]; return p && now() - p.t < FRESH ? p : null; };
function setMode(mode, bpm = filter.bpm) {
  filter.mode = mode; filter.bpm = bpm; changedAt = now(); pixels.postMessage({ t: 'mode', mode, set: { mode, bpm, ...cfg.rig?.filter } });
  document.querySelector(`[name=mode][value=${mode}]`).checked = true; $('bpm').value = bpm; $('bpmOut').textContent = bpm;
  if (saving() && !cfg.rig) alibi.log({ t: +(now() / 1000).toFixed(1), filter: mode, bpm, codec: $('codec').value });
}
function verdict(r, s) {
  if (guide) return guide;
  if (!s || s.c < TRUST) return r ? 'The other end has no steady reading right now. That does not mean your pulse is hidden.' : 'Hold still for a moment. The first reading takes a few seconds.';
  const R = r && Math.round(r.v), S = Math.round(s.v);
  if (now() - changedAt < 14000) return 'Switching. The reader averages the last 12 seconds, so give it a moment.';
  if (filter.mode === 'raw') return !r || Math.abs(r.v - s.v) < 4 ? `The call can read your pulse: ${S}.` : `Your heart is at ${R} and the call reads ${S} for now. Do not count on that lasting.`;
  if (filter.mode === 'erase') return r && Math.abs(r.v - s.v) < 4 ? `Erasing did not work. The call still reads ${S}.` : `The call reads ${S}.`;
  if (Math.abs(s.v - filter.bpm) < 4) return r && Math.abs(r.v - s.v) >= 4 ? `Your heart is at ${R}. The call thinks it is ${S}.` : `The call reads your alibi: ${S}.`;
  return `The alibi is not holding. The call reads ${S}, not ${filter.bpm}.`;
}
function draw() {
  const r = fresh(real), s = fresh(seen);
  for (const [p, id, note] of [[r, 'real', realNote], [s, 'seen', seenNote]]) {
    const ok = p && p.c >= TRUST, sdk = id === 'real' && warned.text && now() - warned.at < 3000 ? ` SDK: ${warned.text}` : '';
    $(id).textContent = ok ? Math.round(p.v) : '--';
    $(id + 'Note').textContent = !p ? note : (ok ? `beats per minute, confidence ${Math.round(p.c)} of 100.` : `No steady reading, confidence ${Math.round(p.c)} of 100.`) + sdk;
  }
  const text = verdict(r, s); if ($('verdict').textContent !== text) $('verdict').textContent = text;
  const c = $('chart'), k = devicePixelRatio, w = c.width = c.clientWidth * k, h = c.height = c.clientHeight * k, g = c.getContext('2d');
  const X = (t) => w - (now() - t) / 1000 / WINDOW * w, Y = (v) => h - 8 * k - (v - 40) / 80 * (h - 16 * k);
  g.font = `${12 * k}px "Segoe UI"`; g.fillStyle = '#5f5c53'; g.strokeStyle = '#dcd7c9'; g.lineWidth = k;
  for (const v of [40, 60, 80, 100, 120]) { g.beginPath(); g.moveTo(30 * k, Y(v)); g.lineTo(w, Y(v)); g.stroke(); g.fillText(v, 0, Y(v) + 4 * k); }
  for (const [l, col, wide] of [[real, '#b8301c', 6], [seen, '#0a6470', 2.5]]) {
    g.strokeStyle = col; g.lineWidth = wide * k; g.lineJoin = 'round'; g.beginPath(); let prev = 0;
    for (const p of l) { if (p.c < TRUST) continue; p.t - prev > 4000 ? g.moveTo(X(p.t), Y(p.v)) : g.lineTo(X(p.t), Y(p.v)); prev = p.t; } g.stroke();
  }
}
const sendBlur = () => { pixels.postMessage({ t: 'preview', width: $('blur').checked ? 20 : 320 }); document.body.classList.toggle('blur', $('blur').checked); alibi.toPeer({ t: 'blur', on: $('blur').checked }); };

$('agree').onchange = () => { $('useCam').disabled = !$('agree').checked || !cfg?.key; };
const go = (src) => start(src).catch((e) => { $('verdict').textContent = `Could not start: ${e.message}`; });
const begin = (src) => { if ($('covered').checked) setMode('decoy'); go(src); }; // covered from the first frame
$('useCam').onclick = () => { $('check').hidden = false; begin(camera()); };
$('useTest').onclick = () => { $('climb').hidden = false; go(test()); }; // a photo has nothing to protect, so it starts uncovered

// The test face's heart. ramp: seconds it takes to get there.
let beat = 72;
async function paint(to, ramp = 0) {
  const from = beat;
  for (let i = 1; i <= Math.max(1, ramp); i++) {
    beat = ramp ? from + (to - from) * i / ramp : to; pixels.postMessage({ t: 'plant', bpm: beat });
    if (saving()) alibi.log({ t: +(now() / 1000).toFixed(1), planted: +beat.toFixed(1) });
    $('source').textContent = `Test face: a still photo with ${Math.round(beat)} beats per minute painted on`; if (ramp) await wait(1);
  }
}
$('climb').onclick = async () => {
  const up = beat < 90; $('climb').disabled = true; await paint(up ? 95 : 72, 40);
  $('climb').textContent = up ? 'Slow this heart to 72' : 'Speed this heart up to 95'; $('climb').disabled = false;
};

// A guided check on the person in the chair. Each row uses the last 15 seconds of its step.
async function check(scale = 1) {
  $('check').disabled = true; $('results').hidden = false; $('results').tBodies[0].replaceChildren();
  for (const s of STEPS) {
    if (s.mode === 'hold') { $('hold').click(); if (filter.mode !== 'decoy') setMode('decoy'); } else if (s.mode) setMode(s.mode);
    if (saving()) alibi.log({ t: +(now() / 1000).toFixed(1), check: s.name });
    for (let left = Math.ceil(s.s * scale); left > 0; left--) { guide = `${s.say} ${left} s`; await wait(1); }
    if (s.skip) continue;
    const from = now() - 15000, r = summary(real.filter((p) => p.t > from), seen.filter((p) => p.t > from), filter), tr = $('results').tBodies[0].insertRow();
    for (const c of [s.name, r.you, r.call, r.says]) tr.insertCell().textContent = c;
    if (saving()) alibi.log({ t: +(now() / 1000).toFixed(1), result: s.name, ...r });
  }
  guide = ''; $('check').disabled = false;
}
$('check').onclick = () => check();
$('stop').onclick = () => alibi.done();
$('blur').onchange = sendBlur;
$('codec').onchange = () => setCodec().catch((e) => { $('verdict').textContent = `Could not switch the codec: ${e.message}`; });
document.querySelectorAll('[name=mode]').forEach((el) => { el.onchange = () => setMode(el.value); });
$('bpm').oninput = () => setMode('decoy', +$('bpm').value);
$('hold').onclick = () => {
  const v = real.filter((p) => p.c >= TRUST && p.t > now() - 20000).map((p) => p.v).sort((a, b) => a - b);
  if (v.length) setMode('decoy', Math.max(45, Math.min(110, Math.round(v[v.length >> 1])))); else $('verdict').textContent = 'No steady reading yet. Hold still and try again in a few seconds.';
};
setInterval(draw, 250);

alibi.config().then(async (c) => {
  cfg = c; $('keyMissing').hidden = !!c.key; $('useTest').disabled = !c.key;
  if (!c.rig) return;
  // Rig: scripted run on the test face only. It never opens the camera.
  if (c.rig.blur === false) $('blur').checked = false;
  if (c.rig.codec) $('codec').value = c.rig.codec;
  go(test(c.rig.face));
  beat = c.rig.face?.bpm;
  if (c.rig.check) { await wait(4); await check(c.rig.check); await alibi.shot(); }
  for (const s of c.rig.steps) {
    if (s.plant) paint(s.plant, s.ramp); // ramp: seconds the painted heart takes to get there
    if (s.codec) { $('codec').value = s.codec; await setCodec(); }
    if (s.hold) $('hold').click(); else if (s.mode) setMode(s.mode, s.bpm);
    alibi.log({ t: +(now() / 1000).toFixed(1), epoch: Date.now(), filter: filter.mode, bpm: filter.bpm, codec: $('codec').value });
    await stats(); let b0 = 0, t0 = now(); const st = async () => { let o = {}; for (const r of (await pc?.getStats())?.values() || []) if (r.type === 'outbound-rtp') o = r; return o; };
    b0 = (await st()).bytesSent || 0; await wait(s.s); const o = await st(), { frames, cost } = await stats();
    await alibi.shot?.(); alibi.log({ step: s, fps: +(frames / s.s).toFixed(1), msPerFrame: +(cost / frames).toFixed(1), kbps: Math.round((o.bytesSent - b0) * 8 / (now() - t0)), sent: `${o.frameWidth}x${o.frameHeight}`, qp: +(o.qpSum / o.framesEncoded).toFixed(1) });
  }
  alibi.done();
});
