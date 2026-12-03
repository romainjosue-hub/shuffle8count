// Ralenti du son (WSOLA) : durée exacte n/r et clics retrouvés à t/r (±20 ms)
const { stretchAudio } = require('../src/stretch.js');
const sr = 22050, x = new Float32Array(sr * 10);
for (let t = 0.25; t < 9.8; t += 0.5) { const i = Math.round(t * sr); for (let j = 0; j < 40; j++) x[i + j] = (j % 2 ? 1 : -1) * Math.exp(-j / 10); }
let ok = true;
for (const r of [0.5, 0.6, 0.7, 0.8, 0.9, 1]) {
  const o = stretchAudio([x], r, sr)[0];
  const errs = [];
  for (let t = 0.25; t < 9.5; t += 0.5) {
    const c = Math.round(t / r * sr); let bi = 0, bv = 0;
    for (let j = c - 1500; j < c + 1500; j++) if (Math.abs(o[j]) > bv) { bv = Math.abs(o[j]); bi = j; }
    errs.push((bi / sr - t / r) * 1000);
  }
  const mx = Math.max(...errs.map(Math.abs)), lenOk = o.length === Math.round(x.length / r);
  if (mx > 20 || !lenOk) ok = false;
  console.log(`r ${r}: length ${lenOk ? 'ok' : 'WRONG'} | max error ${mx.toFixed(1)} ms`);
}
process.exit(ok ? 0 : 1);
