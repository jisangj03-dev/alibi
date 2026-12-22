// Rebuilds the README table from the raw log of the demo run: node results/table.js
const fs = require('fs'), path = require('path');
const rows = fs.readFileSync(path.join(__dirname, 'demo-run.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
const steps = rows.filter((r) => r.step), out = [];
let start = 0;
for (const s of steps) {
  const at = rows.indexOf(s), part = rows.slice(start, at).filter((r) => r.v); start = at + 1;
  const last = Math.max(...part.map((r) => r.t)), row = { sent: `${s.step.mode} ${s.step.codec || 'VP9'}` };
  for (const who of ['you', 'them']) {
    const w = part.filter((r) => r.who === who && r.t > last - 15), v = w.map((r) => r.v), c = w.map((r) => r.c);
    row[who] = `${Math.min(...v)} to ${Math.max(...v)}`; row[who + ' confidence'] = `${Math.min(...c)} to ${Math.max(...c)}`; row[who + ' n'] = v.length;
  }
  out.push(row);
}
console.table(out);
