// ---- Extraction de la piste audio d'un MP4 / MOV (y compris fragmenté) sans dépendre du navigateur ----
// Renvoie { kind: 'aac'|'mp3'|'other'|'none', adts?: Uint8Array, asc?, frames?: [...] }
function demuxAudio(buffer) {
  const u8 = new Uint8Array(buffer), dv = new DataView(buffer), len = u8.length;
  const fourcc = o => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
  function boxes(start, end) {
    const out = [];
    let o = start;
    while (o + 8 <= end) {
      let size = dv.getUint32(o), hdr = 8;
      const type = fourcc(o + 4);
      if (size === 1) { size = Number(dv.getBigUint64(o + 8)); hdr = 16; }
      else if (size === 0) size = end - o;
      if (size < hdr || o + size > end) { if (size >= hdr) out.push({ type, start: o, body: o + hdr, end: end }); break; }
      out.push({ type, start: o, body: o + hdr, end: o + size });
      o += size;
    }
    return out;
  }
  const child = (b, t) => boxes(b.body, b.end).find(x => x.type === t);
  const children = (b, t) => boxes(b.body, b.end).filter(x => x.type === t);
  const path = (b, ...ts) => { for (const t of ts) { if (!b) return null; b = child(b, t); } return b; };

  const top = boxes(0, len);
  const moov = top.find(b => b.type === 'moov');
  if (!moov) return { kind: 'none', reason: 'nomoov' };

  // Piste son
  let trak = null, tkId = 0;
  for (const t of children(moov, 'trak')) {
    const hdlr = path(t, 'mdia', 'hdlr');
    if (hdlr && fourcc(hdlr.body + 8) === 'soun') { trak = t; break; }
  }
  if (!trak) return { kind: 'none', reason: 'notrack' };
  const tkhd = child(trak, 'tkhd');
  if (tkhd) tkId = dv.getUint32(tkhd.body + (u8[tkhd.body] === 1 ? 20 : 12));
  const stbl = path(trak, 'mdia', 'minf', 'stbl');
  const stsd = child(stbl, 'stsd');
  const entryStart = stsd.body + 8;
  const entryType = fourcc(entryStart + 4);
  const entryEnd = entryStart + dv.getUint32(entryStart);

  // Recherche de la boîte esds (directe ou dans 'wave' pour les .mov)
  let asc = null, oti = 0;
  for (let o = entryStart + 8; o < entryEnd - 4; o++) {
    if (u8[o] === 0x65 && fourcc(o) === 'esds') {
      const end = o - 4 + dv.getUint32(o - 4);
      let p = o + 8;
      const readLen = () => { let n = 0; for (let i = 0; i < 4; i++) { const b = u8[p++]; n = (n << 7) | (b & 0x7f); if (!(b & 0x80)) break; } return n; };
      while (p < end) {
        const tag = u8[p++], l = readLen();
        if (tag === 0x03) { p += 2; const fl = u8[p++]; if (fl & 0x80) p += 2; if (fl & 0x40) p += 1 + u8[p]; if (fl & 0x20) p += 2; }
        else if (tag === 0x04) { oti = u8[p]; p += 13; }
        else if (tag === 0x05) { asc = u8.slice(p, p + l); break; }
        else p += l;
      }
      break;
    }
  }

  // Table des échantillons (fichier classique)
  const frames = [];
  const stsz = child(stbl, 'stsz'), stco = child(stbl, 'stco') || child(stbl, 'co64'), stsc = child(stbl, 'stsc');
  const count = stsz ? dv.getUint32(stsz.body + 8) : 0;
  if (count && stco && stsc) {
    const fixed = dv.getUint32(stsz.body + 4);
    const sizeOf = i => fixed || dv.getUint32(stsz.body + 12 + 4 * i);
    const is64 = stco.type === 'co64';
    const nChunks = dv.getUint32(stco.body + 4);
    const chunkOff = i => is64 ? Number(dv.getBigUint64(stco.body + 8 + 8 * i)) : dv.getUint32(stco.body + 8 + 4 * i);
    const nRuns = dv.getUint32(stsc.body + 4);
    const runs = [];
    for (let r = 0; r < nRuns; r++) runs.push([dv.getUint32(stsc.body + 8 + 12 * r), dv.getUint32(stsc.body + 12 + 12 * r)]);
    let s = 0, r = 0;
    for (let c = 1; c <= nChunks && s < count; c++) {
      while (r + 1 < runs.length && runs[r + 1][0] <= c) r++;
      let off = chunkOff(c - 1);
      for (let k = 0; k < runs[r][1] && s < count; k++, s++) { const z = sizeOf(s); frames.push([off, z]); off += z; }
    }
  }

  // MP4 fragmenté (moof / trun)
  if (!frames.length) {
    let defSize = 0;
    const mvex = child(moov, 'mvex');
    if (mvex) for (const trex of children(mvex, 'trex')) if (dv.getUint32(trex.body + 4) === tkId) defSize = dv.getUint32(trex.body + 16);
    for (const moof of top.filter(b => b.type === 'moof')) {
      for (const traf of children(moof, 'traf')) {
        const tfhd = child(traf, 'tfhd'); if (!tfhd) continue;
        const ff = dv.getUint32(tfhd.body) & 0xffffff;
        if (dv.getUint32(tfhd.body + 4) !== tkId && tkId) continue;
        let p = tfhd.body + 8, base = moof.start, dSize = defSize;
        if (ff & 0x1) { base = Number(dv.getBigUint64(p)); p += 8; }
        if (ff & 0x2) p += 4;
        if (ff & 0x8) p += 4;
        if (ff & 0x10) { dSize = dv.getUint32(p); p += 4; }
        for (const trun of children(traf, 'trun')) {
          const tf = dv.getUint32(trun.body) & 0xffffff, n = dv.getUint32(trun.body + 4);
          let q = trun.body + 8, off = base;
          if (tf & 0x1) { off = base + dv.getInt32(q); q += 4; }
          if (tf & 0x4) q += 4;
          for (let i = 0; i < n; i++) {
            if (tf & 0x100) q += 4;
            let z = dSize;
            if (tf & 0x200) { z = dv.getUint32(q); q += 4; }
            if (tf & 0x400) q += 4;
            if (tf & 0x800) q += 4;
            frames.push([off, z]); off += z;
          }
        }
      }
    }
  }
  if (!frames.length) return { kind: 'none', reason: 'nosamples' };

  const isMp3 = oti === 0x69 || oti === 0x6b || entryType === '.mp3';
  if (isMp3) {
    const total = frames.reduce((s, f) => s + f[1], 0), out = new Uint8Array(total);
    let o = 0; for (const [off, z] of frames) { out.set(u8.subarray(off, off + z), o); o += z; }
    return { kind: 'mp3', data: out };
  }
  if (!asc || (oti && oti !== 0x40 && oti !== 0x66 && oti !== 0x67)) return { kind: 'other', entryType, frames, asc, u8 };

  // AudioSpecificConfig -> paramètres ADTS
  let bit = 0;
  const rd = n => { let v = 0; for (let i = 0; i < n; i++) { v = (v << 1) | ((asc[bit >> 3] >> (7 - (bit & 7))) & 1); bit++; } return v; };
  const FREQS = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
  let aot = rd(5); if (aot === 31) aot = 32 + rd(6);
  let sfi = rd(4), freq = sfi === 15 ? rd(24) : FREQS[sfi];
  const chan = rd(4);
  if (aot === 5 || aot === 29) { let e = rd(4); if (e === 15) rd(24); aot = rd(5); if (aot === 31) aot = 32 + rd(6); }
  if (sfi === 15) { let best = 0; FREQS.forEach((f, i) => { if (Math.abs(f - freq) < Math.abs(FREQS[best] - freq)) best = i; }); sfi = best; }
  const profile = Math.min(3, Math.max(0, aot - 1));
  const ch = chan || 2;
  const total = frames.reduce((s, f) => s + f[1] + 7, 0), out = new Uint8Array(total);
  let o = 0;
  for (const [off, z] of frames) {
    const L = z + 7;
    out[o] = 0xff; out[o + 1] = 0xf1;
    out[o + 2] = (profile << 6) | (sfi << 2) | ((ch >> 2) & 1);
    out[o + 3] = ((ch & 3) << 6) | ((L >> 11) & 3);
    out[o + 4] = (L >> 3) & 0xff;
    out[o + 5] = ((L & 7) << 5) | 0x1f;
    out[o + 6] = 0xfc;
    out.set(u8.subarray(off, off + z), o + 7);
    o += L;
  }
  return { kind: 'aac', data: out, asc, freq: FREQS[sfi], channels: ch, frames, u8 };
}
if (typeof module !== 'undefined') module.exports = { demuxAudio };
