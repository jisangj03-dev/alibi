const { read } = require('./reader'), { mean } = require('./probe');
const $ = (id) => document.getElementById(id);
let pc, last = 0, blur = true;
const say = (note) => { $('note').textContent = note; alibi.toPeer({ t: 'note', note }); };

alibi.onPeer(async (m) => {
  if (m.t === 'blur') { blur = m.on; return; }
  if (m.t !== 'offer') return;
  const { key, rig } = await alibi.config();
  pc = new RTCPeerConnection();
  pc.ontrack = async ({ track }) => {
    const stream = new MediaStream([track]); $('v').srcObject = stream;
    if (rig?.probe) return probe(track.clone());
    say('Reading…');
    try {
      await read({
        key, stream,
        onPulse: (v, c) => { last = performance.now(); const ok = c >= 50; $('n').textContent = ok ? Math.round(v) : '--'; $('note').textContent = `${ok ? 'beats per minute' : 'No steady reading'}, confidence ${Math.round(c)} of 100`; alibi.toPeer({ t: 'pulse', v, c }); },
        onHint: (code, hint) => { if (code && performance.now() - last > 4000) { $('n').textContent = '--'; say(hint || 'No reading'); } },
        onError: say,
      });
    } catch (e) { say(e.message); }
  };
  await pc.setRemoteDescription(m.sdp);
  await pc.setLocalDescription(await pc.createAnswer());
  await gathered(pc);
  alibi.toPeer({ t: 'answer', sdp: pc.localDescription.toJSON() });
});
const gathered = (pc) => new Promise((ok) => { const f = () => pc.iceGatheringState === 'complete' && ok(); pc.onicegatheringstatechange = f; f(); });
alibi.toPeer({ t: 'ready' });
setInterval(() => { const c = $('small'), n = blur ? 28 : 480; if (c.width !== n) { c.width = n; c.height = n * 9 / 16; } if ($('v').videoWidth) c.getContext('2d').drawImage($('v'), 0, 0, c.width, c.height); }, 100);
async function probe(track) {
  const g = new OffscreenCanvas(640, 360).getContext('2d', { willReadFrequently: true });
  for await (const f of new MediaStreamTrackProcessor({ track }).readable) { g.drawImage(f, 0, 0, 640, 360); alibi.log({ probe: 'got', at: f.timestamp / 1e6, b: mean(g), w: f.displayWidth }); f.close(); }
}
