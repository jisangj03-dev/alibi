// The four-minute check a person can run on their own face, and how each row is judged.
const TRUST = 50, NEAR = 4; // confidence out of 100, beats per minute
const STEPS = [
  { name: 'Real pulse, sitting still', mode: 'raw', s: 45, say: 'Sit still and breathe. The call is getting your real pulse.' },
  { name: 'Alibi on, sitting still', mode: 'hold', s: 40, say: 'Keep still. The call now stays at the pulse you had.' },
  { name: 'moving', s: 45, skip: true, say: 'Get up and do squats or run on the spot. Your picture pauses while you are away.' },
  { name: 'Alibi on, heart up', s: 40, say: 'Sit back down and keep still. Your heart should be faster now.' },
  { name: 'Alibi on, talking', s: 40, say: 'Stay seated and talk out loud, as you would in a call.' },
  { name: 'Alibi on, moving your head', s: 35, say: 'Look around and nod slowly.' },
];
const median = (l) => l.map((p) => p.v).sort((a, b) => a - b)[l.length >> 1];
function summary(real, seen, { mode, bpm }) {
  const r = real.filter((p) => p.c >= TRUST), s = seen.filter((p) => p.c >= TRUST), you = median(r), call = median(s);
  const show = (v, ok, all) => `${v === undefined ? '--' : Math.round(v)} (${ok.length} of ${all.length} readings steady)`;
  const says = call === undefined ? 'The call has no steady reading'
    : mode === 'raw' ? (you === undefined ? 'Nothing to compare with' : Math.abs(call - you) < NEAR ? 'The call reads your pulse' : 'The call reads something else')
    : Math.abs(call - bpm) < NEAR ? (you !== undefined && Math.abs(you - bpm) < NEAR ? 'Alibi and pulse are too close to tell' : you === undefined ? 'The call reads the alibi' : 'The call reads the alibi, not you')
    : you !== undefined && Math.abs(call - you) < NEAR ? 'Your pulse got through' : 'The call reads neither';
  return { you: show(you, r, real), call: show(call, s, seen), says };
}
module.exports = { STEPS, summary };
