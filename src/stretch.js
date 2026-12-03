// ---- Ralenti du son sans changer la hauteur (WSOLA), calculé hors ligne pour l'export ----
// chs : canaux Float32Array (même longueur), r : vitesse (0.5 = moitié), sr : fréquence d'échantillonnage.
// La sortie dure exactement n / r échantillons : l'instant τ de la sortie correspond à τ·r dans la source
// (à ±12 ms près), donc le son reste calé sur les images.
function stretchAudio(chs, r, sr, onProgress) {
  const n = chs[0].length, outLen = Math.round(n / r);
  if (Math.abs(r - 1) < 1e-6) return chs.map(c => c.slice(0, outLen));
  const win = 2 * Math.round(sr * 0.021), hs = win / 2, ha = hs * r;
  const delta = Math.round(sr * 0.012);
  const D = 4, wd = Math.floor(win / D), dd = Math.ceil(delta / D);
  // mono décimé pour chercher vite le meilleur recalage, puis affinage à pleine résolution
  const pad = win * 2 + delta * 2, mono = new Float32Array(n + pad);
  for (const c of chs) for (let i = 0; i < n; i++) mono[i] += c[i] / chs.length;
  const md = new Float32Array(Math.floor((n + pad) / D));
  for (let i = 0; i < md.length; i++) { let s = 0; for (let j = 0; j < D; j++) s += mono[i * D + j]; md[i] = s / D; }
  const w = new Float32Array(win);
  for (let i = 0; i < win; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / win);
  const outs = chs.map(() => new Float32Array(outLen + win));
  const norm = new Float32Array(outLen + win);
  const corrD = (a, b) => { let s = 0; for (let i = 0; i < wd; i++) s += md[a + i] * md[b + i]; return s; };
  const corrF = (a, b) => { let s = 0; for (let i = 0; i < win; i += 2) s += mono[a + i] * mono[b + i]; return s; };
  const frames = Math.ceil(outLen / hs) + 1;
  let prev = 0;
  for (let k = 0; k < frames; k++) {
    // centre de la trame de sortie (k·hs + win/2) ↔ centre de la trame source (·r), sans biais
    const nominal = Math.max(0, Math.round(k * ha + (win / 2) * (r - 1)));
    let pos = nominal;
    if (k > 0) {
      const target = Math.min(prev + hs, n); // suite naturelle de la trame précédente
      let best = -Infinity, bp = nominal;
      const lo = Math.max(0, Math.floor((nominal - delta) / D)), hi = Math.floor((nominal + delta) / D);
      const tg = Math.round(target / D);
      for (let p = lo; p <= hi; p++) { const c = corrD(p, tg); if (c > best) { best = c; bp = p * D; } }
      best = -Infinity; let fp = bp;
      for (let p = Math.max(0, bp - D); p <= bp + D; p++) { const c = corrF(p, target); if (c > best) { best = c; fp = p; } }
      pos = Math.min(Math.max(nominal - delta, fp), nominal + delta);
    }
    pos = Math.max(0, Math.min(pos, n - 1));
    const m = Math.min(win, n - pos);
    const o = k * hs;
    for (let ci = 0; ci < chs.length; ci++) {
      const src = chs[ci], dst = outs[ci];
      for (let i = 0; i < m; i++) dst[o + i] += src[pos + i] * w[i];
    }
    for (let i = 0; i < win; i++) norm[o + i] += w[i];
    prev = pos;
    if (onProgress && (k & 255) === 0) onProgress(k / frames);
  }
  return outs.map(a => { const b = new Float32Array(outLen); for (let i = 0; i < outLen; i++) b[i] = norm[i] > 1e-3 ? a[i] / Math.max(norm[i], 0.5) : 0; return b; });
}
if (typeof module !== 'undefined') module.exports = { stretchAudio };
