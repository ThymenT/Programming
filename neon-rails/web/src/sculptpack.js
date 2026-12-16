// Reading the sculpted model files (assets/art/model-<id>.bin).
// They're stored packed (tools/sculpt/pack.py): the same numbers rearranged so the APK's zip can shrink
// them. Positions and normals are differences from the previous vertex (zigzag-coded, in byte planes),
// labels are byte planes and triangle indices are zigzag varints of their differences. Decoding gives
// back exactly the arrays the sculpt pipeline wrote: nothing is rounded or simplified.
// The older plain layout (a JSON header followed by the arrays) still reads too.
const MAGIC = 0x3250524e; // 'NRP2'

export function readModel(buf) {
  const dv = new DataView(buf);
  return dv.getUint32(0, true) === MAGIC ? unpackModel(buf) : readPlain(buf);
}

function readPlain(buf) {
  const dv = new DataView(buf), hl = dv.getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  let off = 4 + hl;
  const take = (Ctor, n) => { const a = new Ctor(buf, off, n); off += Math.ceil((n * Ctor.BYTES_PER_ELEMENT) / 4) * 4; return a; };
  const parts = head.parts.map((p) => ({
    ...p,
    pos: take(Int16Array, p.nv * 3), nrm: take(Int8Array, p.nv * 4), lab: take(Uint16Array, p.nv),
    si: take(Uint8Array, p.nv * 4), sw: take(Uint8Array, p.nv * 4), idx: take(p.big ? Uint32Array : Uint16Array, p.nt * 3),
  }));
  return { head, parts };
}

export function unpackModel(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  const hl = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + hl)));
  let o = 8 + hl;
  const parts = head.parts.map((p) => {
    const nv = p.nv, ni = p.nt * 3;
    // positions: int16 per component, running sums of zigzag deltas (wrapping like int16 does)
    const pos = new Int16Array(nv * 3);
    for (let c = 0; c < 3; c++) {
      const lo = o + c * 2 * nv, hi = lo + nv;
      let v = 0;
      for (let i = 0; i < nv; i++) {
        const z = u8[lo + i] | (u8[hi + i] << 8);
        v = ((v + ((z >>> 1) ^ -(z & 1))) << 16) >> 16;
        pos[i * 3 + c] = v;
      }
    }
    o += nv * 6;
    const nrm = new Int8Array(nv * 4);
    for (let c = 0; c < 4; c++) {
      const b = o + c * nv;
      let v = 0;
      for (let i = 0; i < nv; i++) {
        const z = u8[b + i];
        v = ((v + ((z >>> 1) ^ -(z & 1))) << 24) >> 24;
        nrm[i * 4 + c] = v;
      }
    }
    o += nv * 4;
    const lab = new Uint16Array(nv);
    for (let i = 0; i < nv; i++) lab[i] = u8[o + i] | (u8[o + nv + i] << 8);
    o += nv * 2;
    const si = u8.slice(o, o + nv * 4); o += nv * 4;
    const sw = u8.slice(o, o + nv * 4); o += nv * 4;
    const n = dv.getUint32(o, true); o += 4;
    // triangle indices: zigzag varints of the difference from the previous index (can pass 32 bits,
    // so plain arithmetic, not bit operations)
    const idx = p.big ? new Uint32Array(ni) : new Uint16Array(ni);
    let q = o, v = 0;
    for (let i = 0; i < ni; i++) {
      let b = u8[q++], z = b & 127;
      if (b & 128) {
        let mul = 128;
        do { b = u8[q++]; z += (b & 127) * mul; mul *= 128; } while (b & 128);
      }
      v += z % 2 ? -(z + 1) / 2 : z / 2;
      idx[i] = v;
    }
    if (q !== o + n) throw new Error('model index stream');
    o += n;
    return { ...p, pos, nrm, lab, si, sw, idx };
  });
  if (o !== buf.byteLength) throw new Error('model length');
  return { head, parts };
}
