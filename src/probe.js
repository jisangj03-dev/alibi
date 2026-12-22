// Rig only: the mean colour of forehead and cheeks in one frame, so a run can be checked without the SDK.
const R = [[270, 55, 60, 30], [265, 120, 25, 40], [325, 120, 22, 40]];
exports.mean = (ctx, sx = 1, sy = 1) => {
  const a = [0, 0, 0]; let n = 0;
  for (const [x, y, w, h] of R) { const d = ctx.getImageData(x * sx, y * sy, w * sx, h * sy).data; for (let i = 0; i < d.length; i += 4, n++) for (let c = 0; c < 3; c++) a[c] += d[i + c]; }
  return a.map((v) => +(v / n).toFixed(4));
};
