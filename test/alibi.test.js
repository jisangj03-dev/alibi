// npm test. No key, no camera, no credits: paints a known pulse on flat skin, runs the filter, measures what is left.
const assert = require('assert'), { Alibi } = require('../src/alibi');
const W = 60, H = 80, FPS = 30, SECONDS = 40, REAL = 88, FAKE = 60;

// size of one beat in the green channel, in percent of the mean, over the last 20 s
function strength(green, bpm) {
  const x = green.slice(-20 * FPS), mean = x.reduce((a, b) => a + b) / x.length; let re = 0, im = 0;
  x.forEach((v, i) => { const p = 2 * Math.PI * bpm / 60 * i / FPS; re += (v - mean) * Math.cos(p); im += (v - mean) * Math.sin(p); });
  return 200 * Math.hypot(re, im) / x.length / mean;
}
function run(mode, bpm = FAKE) {
  const heart = new Alibi({ mode: 'decoy', bpm: REAL }), filter = new Alibi({ mode, bpm }), green = [];
  for (let n = 0; n < SECONDS * FPS; n++) {
    const d = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < d.length; i += 4) { d[i] = 190; d[i + 1] = 140; d[i + 2] = 110; d[i + 3] = 255; }
    heart.process(d, W, H, 4, n / FPS); filter.process(d, W, H, 4, n / FPS);
    let s = 0, c = 0; for (let y = 25; y < 55; y++) for (let x = 20; x < 40; x++, c++) s += d[(y * W + x) * 4 + 1]; green.push(s / c);
  }
  return { real: strength(green, REAL), fake: strength(green, FAKE) };
}
const raw = run('raw'), erase = run('erase'), decoy = run('decoy');
console.table({ raw, erase, decoy });
assert(raw.real > 0.6 && raw.fake < 0.05, 'the painted pulse should be there and the decoy should not');
assert(erase.real < raw.real * 0.2 && erase.real > 0.02, 'erasing shrinks the pulse but leaves a trace, which is why it is not enough');
assert(decoy.fake > 5 * decoy.real, 'the decoy should bury what is left of the real pulse');
const still = new Uint8ClampedArray(W * H * 4).fill(120), copy = still.slice(); new Alibi({ mode: 'raw' }).process(still, W, H, 4, 0);
assert.deepStrictEqual(still, copy, 'raw mode must not touch a pixel');

// how the four-minute check words each result
const { summary } = require('../src/check'), at = (v, c = 90) => [1, 2, 3].map(() => ({ v, c })), says = (you, call, mode, bpm) => summary(you, call, { mode, bpm }).says;
assert.equal(says(at(70), at(71), 'raw'), 'The call reads your pulse');
assert.equal(says(at(95), at(72), 'decoy', 72), 'The call reads the alibi, not you');
assert.equal(says(at(95), at(94), 'decoy', 72), 'Your pulse got through');
assert.equal(says(at(73), at(72), 'decoy', 72), 'Alibi and pulse are too close to tell');
assert.equal(says(at(95), at(72, 30), 'decoy', 72), 'The call has no steady reading');
console.log('ok');
