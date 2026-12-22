// Rebuilds the README table from a raw log: node results/table.js [log file]
// Each row covers the last 15 seconds of one stretch of the run.
const fs = require('fs'), path = require('path');
const file = process.argv[2] || path.join(__dirname, 'demo-run.jsonl');
const rows = fs.readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse);
const out = [];
let start = 0, planted = '';
rows.forEach((s, at) => {
  if (s.planted) planted = s.planted;
  if (!s.step) return;
  const part = rows.slice(start, at), state = part.filter((r) => r.filter).at(-1); start = at + 1;
  const last = Math.max(...part.filter((r) => r.t).map((r) => r.t));
  const row = { sent: state ? `${state.filter}${state.filter === 'decoy' ? ' ' + state.bpm : ''} ${state.codec}` : `${s.step.mode}${s.step.bpm ? ' ' + s.step.bpm : ''} ${s.step.codec || '(codec not logged)'}`, until: last };
  if (planted) row.planted = planted;
  for (const who of ['you', 'them']) {
    const w = part.filter((r) => r.v && r.who === who && r.t > last - 15), v = w.map((r) => r.v), c = w.map((r) => r.c);
    row[who] = v.length ? `${Math.min(...v)} to ${Math.max(...v)}` : 'no reading';
    row[who + ' confidence'] = c.length ? `${Math.min(...c)} to ${Math.max(...c)}` : ''; row[who + ' n'] = v.length;
  }
  out.push(row);
});
console.table(out);
