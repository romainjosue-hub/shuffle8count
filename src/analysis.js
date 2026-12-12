// ---- Analyse du rythme : enveloppe d'attaques, tempo, grille de temps, "1" ----
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), h = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < h; j++) {
        const a = i + j, b = a + h;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

function normDetrend(a, fps) {
  const n = a.length, w = Math.max(1, Math.round(fps * 0.25));
  const ps = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) ps[i + 1] = ps[i] + a[i];
  const out = new Float32Array(n);
  let mx = 0;
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - w), hi = Math.min(n, i + w + 1);
    const v = a[i] - (ps[hi] - ps[lo]) / (hi - lo);
    out[i] = v > 0 ? v : 0;
    if (out[i] > mx) mx = out[i];
  }
  // normalise sur le 98e centile (pas le maximum) : un seul bruit très fort n'écrase plus le reste
  const sorted = Float32Array.from(out).sort();
  const ref = sorted[Math.floor(n * 0.98)] || mx;
  if (ref > 0) for (let i = 0; i < n; i++) out[i] = Math.min(out[i] / ref, 1.5);
  return out;
}

const ONSET_N = 1024, ONSET_H = 256;
function onsetEnvelope(x, sr) {
  const N = ONSET_N, H = ONSET_H, half = N / 2;
  const nF = Math.max(1, Math.floor((x.length - N) / H) + 1);
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  const lowBin = Math.max(3, Math.round(170 * N / sr));
  const re = new Float32Array(N), im = new Float32Array(N);
  let prev = new Float32Array(half), cur = new Float32Array(half);
  const full = new Float32Array(nF), low = new Float32Array(nF);
  for (let f = 0; f < nF; f++) {
    const s = f * H;
    for (let i = 0; i < N; i++) { re[i] = (x[s + i] || 0) * win[i]; im[i] = 0; }
    fft(re, im);
    let a = 0, b = 0;
    for (let k = 1; k < half; k++) {
      const m = Math.log1p(100 * Math.hypot(re[k], im[k]));
      cur[k] = m;
      const d = m - prev[k];
      if (d > 0) { a += d; if (k < lowBin) b += d; }
    }
    if (f > 0) { full[f] = a; low[f] = b; }
    const t = prev; prev = cur; cur = t;
  }
  const fps = sr / H;
  const nf = normDetrend(full, fps), nl = normDetrend(low, fps);
  const env = new Float32Array(nF);
  for (let i = 0; i < nF; i++) env[i] = 0.4 * nf[i] + nl[i];
  return { env, low: nl, fps, off: ONSET_OFF * N / sr };
}
// position (en fraction de N) de l'attaque par rapport au début de la trame ; calibré sur signal test
var ONSET_OFF = 0.73;

function estimatePeriod(env, fps) {
  const n = env.length;
  const minL = Math.floor(60 * fps / 200), maxL = Math.ceil(60 * fps / 65);
  const L = Math.min(n - 2, maxL * 4 + 2);
  const acf = new Float32Array(L + 1);
  for (let l = 1; l <= L; l++) {
    let s = 0;
    for (let i = 0; i + l < n; i++) s += env[i] * env[i + l];
    acf[l] = s / (n - l);
  }
  const top = Math.min(maxL, L);
  const sc = new Float32Array(top + 2);
  let best = -1, bl = minL;
  for (let l = minL; l <= top; l++) {
    const bpm = 60 * fps / l;
    // centré sur 110 BPM : couvre la musique normale (115-140) et les vidéos déjà ralenties (70-110)
    const w = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 110) / 0.45, 2));
    const s = acf[l] + (2 * l <= L ? 0.5 * acf[2 * l] : 0) + (4 * l <= L ? 0.25 * acf[4 * l] : 0);
    sc[l] = s * w;
    if (sc[l] > best) { best = sc[l]; bl = l; }
  }
  let lr = bl;
  if (bl > minL && bl < top) {
    const a = sc[bl - 1], b = sc[bl], c = sc[bl + 1], d = a - 2 * b + c;
    if (d < 0) lr = bl + 0.5 * (a - c) / d;
  }
  return lr / fps;
}


// Choix du tempo : parmi les candidats de l'autocorrélation (et leurs doubles / moitiés),
// garde celui dont les temps sont nettement plus forts que les contretemps.
function chooseTempo(A) {
  const env = A.env, fps = A.fps, n = env.length;
  const minL = Math.floor(60 * fps / 200), maxL = Math.ceil(60 * fps / 55);
  const acf = l => { let s = 0; for (let i = 0; i + l < n; i++) s += env[i] * env[i + l]; return s / (n - l); };
  const vals = [];
  for (let l = minL; l <= Math.min(maxL, n - 2); l++) vals.push([l, acf(l)]);
  const peaks = vals.filter((v, i) => i > 0 && i < vals.length - 1 && v[1] >= vals[i - 1][1] && v[1] >= vals[i + 1][1])
    .sort((a, b) => b[1] - a[1]).slice(0, 6);
  const cands = new Set();
  for (const [l] of peaks) [l, l * 2, l / 2, l * 1.5, l / 1.5].forEach(c => { const bpm = 60 * fps / c; if (bpm >= 55 && bpm <= 200) cands.add(Math.round(bpm * 10) / 10); });
  let best = null, bs = -Infinity;
  for (const bpm of cands) {
    const P = 60 * fps / bpm;
    const { ph } = combBest(env, P);
    let on = 0, offb = 0, c = 0;
    for (let f = ph; f + P / 2 < n; f += P) { on += envAt(env, f); offb += envAt(env, f + P / 2); c++; }
    if (!c) continue;
    const w = bpm < 65 ? Math.exp(-0.5 * Math.pow(Math.log2(65 / bpm) / 0.25, 2))
            : bpm > 160 ? Math.exp(-0.5 * Math.pow(Math.log2(bpm / 160) / 0.25, 2)) : 1;
    const sc = (on - offb) / c * w;
    if (sc > bs) { bs = sc; best = bpm; }
  }
  return best ? 60 / best : estimatePeriod(env, fps);
}

function envAt(env, f) {
  const i = Math.floor(f);
  if (i < 0 || i + 1 >= env.length) return 0;
  const u = f - i;
  return env[i] * (1 - u) + env[i + 1] * u;
}

function combBest(env, P) {
  let bp = 0, bs = -1;
  for (let ph = 0; ph < P; ph += 0.25) {
    let s = 0;
    for (let f = ph; f < env.length; f += P) s += envAt(env, f);
    if (s > bs) { bs = s; bp = ph; }
  }
  return { ph: bp, score: bs };
}
function phaseSearch(env, fps, off, T) {
  return combBest(env, T * fps).ph / fps + off;
}
// Affine la période : cherche le peigne de temps qui colle le mieux (±2,5 %)
function fineTempo(env, fps, off, T) {
  let best = T, bs = -1, bph = 0;
  for (let i = -50; i <= 50; i++) {
    const Tc = T * (1 + i * 0.0005);
    const r = combBest(env, Tc * fps);
    if (r.score > bs) { bs = r.score; best = Tc; bph = r.ph; }
  }
  return { T: best, t0: bph / fps + off };
}

// Recale une grille régulière sur les attaques réelles (moindres carrés pondérés)
function refineGrid(env, fps, off, t0, T, dur) {
  for (let it = 0; it < 3; it++) {
    const win = 0.12 * T;
    let sw = 0, sk = 0, st = 0, skk = 0, skt = 0, cnt = 0;
    const k0 = Math.ceil(-t0 / T);
    for (let k = k0; ; k++) {
      const tp = t0 + k * T;
      if (tp > dur) break;
      const f0 = Math.max(0, Math.floor((tp - win - off) * fps));
      const f1 = Math.min(env.length - 1, Math.ceil((tp + win - off) * fps));
      let m = 0, mf = -1;
      for (let f = f0; f <= f1; f++) if (env[f] > m) { m = env[f]; mf = f; }
      if (mf < 0 || m < 0.15) continue;
      // affinage parabolique du pic
      let fp = mf;
      if (mf > 0 && mf < env.length - 1) {
        const a = env[mf - 1], b = env[mf], c = env[mf + 1], d = a - 2 * b + c;
        if (d < 0) fp = mf + 0.5 * (a - c) / d;
      }
      const t = fp / fps + off;
      sw += m; sk += m * k; st += m * t; skk += m * k * k; skt += m * k * t; cnt++;
    }
    if (cnt < 6) break;
    const den = sw * skk - sk * sk;
    if (Math.abs(den) < 1e-9) break;
    const b = (sw * skt - sk * st) / den, a = (st - b * sk) / sw;
    if (Math.abs(b - T) / T > 0.05) break;
    T = b; t0 = a;
  }
  return { t0, T };
}

function makeBeats(t0, T, dur) {
  const out = [];
  for (let k = Math.ceil(-t0 / T - 1e-9); ; k++) {
    const t = t0 + k * T;
    if (t > dur + 1e-3) break;
    if (t >= 0) out.push(t);
  }
  return out;
}

function strengthAt(arr, fps, off, t) {
  const f = Math.round((t - off) * fps);
  let m = 0;
  for (let i = f - 2; i <= f + 2; i++) if (i >= 0 && i < arr.length && arr[i] > m) m = arr[i];
  return m;
}

// Devine le "1" : premier temps fort de la musique, calé sur la position la plus marquée dans la mesure
function guessOne(beats, A) {
  if (!beats.length) return 0;
  const st = beats.map(t => strengthAt(A.env, A.fps, A.off, t));
  const lo = beats.map(t => strengthAt(A.low, A.fps, A.off, t));
  const sorted = [...st].sort((a, b) => a - b);
  const thr = 0.35 * sorted[Math.floor(sorted.length * 0.9)];
  let first = st.findIndex(v => v > thr);
  if (first < 0) first = 0;
  const sc = [0, 0, 0, 0], cnt = [0, 0, 0, 0];
  for (let k = first; k < beats.length; k++) { sc[k % 4] += lo[k]; cnt[k % 4]++; }
  const avg = sc.map((v, o) => v / (cnt[o] || 1));
  let best = first % 4, bv = avg[best];
  for (let o = 0; o < 4; o++) if (avg[o] > bv * 1.15) { bv = avg[o]; best = o; }
  let k1 = first;
  while (k1 % 4 !== best) k1++;
  return Math.min(k1, beats.length - 1);
}

function fitTaps(times) {
  const n = times.length;
  let sk = 0, st = 0, skk = 0, skt = 0;
  for (let k = 0; k < n; k++) { sk += k; st += times[k]; skk += k * k; skt += k * times[k]; }
  const T = (n * skt - sk * st) / (n * skk - sk * sk);
  const t0 = (st - T * sk) / n;
  return { t0, T };
}

function nearestIndex(arr, t) {
  if (!arr.length) return 0;
  let lo = 0, hi = arr.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < t) lo = m + 1; else hi = m; }
  if (lo > 0 && Math.abs(arr[lo - 1] - t) < Math.abs(arr[lo] - t)) lo--;
  return lo;
}

function gridStrength(arr, fps, off, t0, T, dur) {
  let s = 0, c = 0;
  for (let k = Math.ceil(-t0 / T); ; k++) { const t = t0 + k * T; if (t > dur) break; if (t < 0) continue; s += strengthAt(arr, fps, off, t); c++; }
  return c ? s / c : 0;
}
function analyseSignal(x, sr, dur) {
  const A = onsetEnvelope(x, sr);
  const T0 = estimatePeriod(A.env, A.fps);
  // Teste le tempo trouvé et ses multiples simples (×2, ÷2, ×3/2, ×4/3…) : garde la grille qui tombe le mieux sur les attaques.
  // Indispensable pour les vidéos déjà ralenties, dont le tempo sort de la plage habituelle.
  let best = null, bs = -1;
  for (const m of [1, 0.75, 4 / 3, 2 / 3, 1.5, 0.5, 2]) {
    const T = T0 / m, bpm = 60 / T;
    if (bpm < 55 || bpm > 200) continue;
    const f = fineTempo(A.env, A.fps, A.off, T);
    const g = refineGrid(A.env, A.fps, A.off, f.t0, f.T, dur);
    const s = gridStrength(A.env, A.fps, A.off, g.t0, g.T, dur);
    // ×3/2, ×4/3… (pas une octave) : seulement s'ils sont nettement meilleurs. Sinon une musique syncopée
    // (rythme 3+3+2) fait choisir un faux tempo (105 BPM lu 140, déc. 2026).
    const octave = m === 1 || m === 0.5 || m === 2;
    if (s > bs * (octave ? 1.04 : 1.2)) { bs = s; best = g; }
  }
  // Si les basses tapent aussi au milieu de chaque temps, le vrai tempo est le double
  for (let i = 0; i < 2 && 120 / best.T <= 160; i++) {
    const on = gridStrength(A.low, A.fps, A.off, best.t0, best.T, dur);
    const mid = gridStrength(A.low, A.fps, A.off, best.t0 + best.T / 2, best.T, dur);
    if (mid < 0.6 * on) break;
    best = refineGrid(A.env, A.fps, A.off, best.t0, best.T / 2, dur);
  }
  // Au-delà de 160 BPM, on compte en réalité un temps sur deux
  while (60 / best.T > 160) {
    const T2 = best.T * 2;
    const sa = gridStrength(A.low, A.fps, A.off, best.t0, T2, dur) + gridStrength(A.env, A.fps, A.off, best.t0, T2, dur);
    const sb = gridStrength(A.low, A.fps, A.off, best.t0 + best.T, T2, dur) + gridStrength(A.env, A.fps, A.off, best.t0 + best.T, T2, dur);
    best = refineGrid(A.env, A.fps, A.off, sb > sa ? best.t0 + best.T : best.t0, T2, dur);
  }
  A.T = best.T; A.t0 = best.t0;
  return A;
}

if (typeof module !== 'undefined') module.exports = { analyseSignal, makeBeats, guessOne, fitTaps, nearestIndex, refineGrid, phaseSearch, estimatePeriod, onsetEnvelope, setOff: v => { ONSET_OFF = v; } };
