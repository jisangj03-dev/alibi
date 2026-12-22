// node test/rig.js '{"face":{"bpm":88},"steps":[{"mode":"raw","s":35},{"mode":"decoy","bpm":64,"s":40}]}'
// Runs the real app on the test face, then prints what each end read in the last 15 s of every step.
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const rig = JSON.parse(process.argv[2]); rig.log = path.join(os.tmpdir(), `alibi-rig-${process.pid}.jsonl`); fs.writeFileSync(rig.log, '');
spawnSync(require('electron'), [path.join(__dirname, '..'), '--rig=' + Buffer.from(JSON.stringify(rig)).toString('base64')], { stdio: 'inherit' });
let you = [], them = []; const hints = {};
const sum = (l) => { const end = l.at(-1)?.t, x = l.filter((p) => p.t > end - 15); if (!x.length) return 'no reading'; const v = x.map((p) => p.v), c = x.map((p) => p.c); return `${Math.min(...v)}-${Math.max(...v)} (confidence ${Math.min(...c)}-${Math.max(...c)}, n=${x.length})`; };
for (const line of fs.readFileSync(rig.log, 'utf8').trim().split('\n').map((l) => JSON.parse(l))) {
  if (line.who === 'you' && line.v) you.push(line); else if (line.who === 'them' && line.v) them.push(line); else if (line.hint) hints[line.who + ': ' + line.hint] = (hints[line.who + ': ' + line.hint] || 0) + 1; else if (line.console) console.log('  console', line.who, line.console.slice(0, 200));
  else if (line.step) { console.log(JSON.stringify(line.step), `\n  you : ${sum(you)}\n  them: ${sum(them)}\n  ${line.fps} fps, ${line.msPerFrame} ms/frame, ${line.kbps} kbps, ${line.sent}, qp ${line.qp}`); you = []; them = []; }
}
console.log('hints', hints, '\nlog', rig.log);
