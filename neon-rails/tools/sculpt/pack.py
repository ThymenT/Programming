"""Lossless packing for the sculpted models (web/assets/art/model-*.bin).

The models are written by build.py as plain arrays (int16 positions, int8 normals, uint16 labels, uint8 skin
indices and weights, uint16/uint32 triangle indices). Those barely shrink in the APK's zip. Packing rearranges
the same numbers so zip can squeeze them: each position and normal component becomes the difference from the
previous vertex (zigzag-coded, split into byte planes), labels are split into byte planes, and the triangle
indices become zigzag varints of their differences. Nothing is rounded or dropped: unpack(pack(x)) == x, byte
for byte, and the game decodes it back into the very same arrays (web/src/sculpted.js, unpackModel).

    python3 tools/sculpt/pack.py web/assets/art/model-*.bin     # packs in place (checks the round trip first)
    python3 tools/sculpt/pack.py --check web/assets/art/model-*.bin
"""
import json, struct, sys
import numpy as np

MAGIC = b'NRP2'


def _read_raw(buf):
    hl = struct.unpack_from('<I', buf, 0)[0]
    head = json.loads(buf[4:4 + hl])
    off = 4 + hl
    parts = []

    def take(dt, n):
        nonlocal off
        a = np.frombuffer(buf, dtype=dt, count=n, offset=off)
        off += ((n * np.dtype(dt).itemsize + 3) // 4) * 4
        return a
    for p in head['parts']:
        nv, nt = p['nv'], p['nt']
        parts.append(dict(pos=take('<i2', nv * 3), nrm=take('i1', nv * 4), lab=take('<u2', nv), si=take('u1', nv * 4),
                          sw=take('u1', nv * 4), idx=take('<u4' if p.get('big') else '<u2', nt * 3)))
    assert off == len(buf), 'trailing bytes'
    return buf[4:4 + hl], head, parts


def _zz(d, bits):
    d = d.astype(np.int64)
    return ((d << 1) ^ (d >> (bits - 1))) & ((1 << bits) - 1)


def _unzz(z):
    z = z.astype(np.int64)
    return (z >> 1) ^ -(z & 1)


def _delta_wrap(a, comps, bits):
    """per-component differences from the previous vertex, wrapped to `bits` and zigzag-coded"""
    a = a.reshape(-1, comps).astype(np.int64)
    d = np.diff(a, axis=0, prepend=np.zeros((1, comps), np.int64))
    d = ((d + (1 << (bits - 1))) % (1 << bits)) - (1 << (bits - 1))  # wrap like the int16/int8 arithmetic does
    return _zz(d, bits)


def _planes(z, comps, nbytes):
    out = []
    for c in range(comps):
        col = np.ascontiguousarray(z[:, c])
        for k in range(nbytes):
            out.append(((col >> (8 * k)) & 0xff).astype(np.uint8).tobytes())
    return b''.join(out)


def _varint(u):
    u = u.astype(np.uint64)
    n = np.ones(len(u), np.int64)
    for k in range(1, 10):
        n += (u >= np.uint64(1 << (7 * k)))
    res = np.zeros(int(n.sum()), np.uint8)
    pos = np.concatenate([[0], np.cumsum(n)[:-1]])
    v = u.copy()
    for k in range(int(n.max())):
        m = n > k
        res[pos[m] + k] = (v[m] & np.uint64(0x7f)).astype(np.uint8) | ((n[m] > k + 1) * 0x80).astype(np.uint8)
        v >>= np.uint64(7)
    return res.tobytes()


def _unvarint(b, count):
    b = np.frombuffer(b, np.uint8)
    ends = np.nonzero(b < 0x80)[0]
    assert len(ends) >= count
    ends = ends[:count]
    starts = np.concatenate([[0], ends[:-1] + 1])
    out = np.zeros(count, np.uint64)
    for k in range(int((ends - starts).max()) + 1):
        m = starts + k <= ends
        out[m] |= (b[starts[m] + k] & 0x7f).astype(np.uint64) << np.uint64(7 * k)
    return out, int(ends[-1]) + 1 if count else 0


def is_packed(buf):
    return buf[:4] == MAGIC


def pack(buf):
    hj, head, parts = _read_raw(buf)
    out = [MAGIC, struct.pack('<I', len(hj)), hj]
    for p in parts:
        out.append(_planes(_delta_wrap(p['pos'], 3, 16), 3, 2))
        out.append(_planes(_delta_wrap(p['nrm'], 4, 8), 4, 1))
        out.append(_planes(p['lab'].reshape(-1, 1).astype(np.int64), 1, 2))
        out.append(p['si'].tobytes())
        out.append(p['sw'].tobytes())
        idx = p['idx'].astype(np.int64)
        v = _varint(_zz(np.diff(idx, prepend=0), 40))
        out.append(struct.pack('<I', len(v)))
        out.append(v)
    return b''.join(out)


def unpack(buf):
    assert is_packed(buf)
    hl = struct.unpack_from('<I', buf, 4)[0]
    hj = buf[8:8 + hl]
    head = json.loads(hj)
    off = 8 + hl
    blobs = []

    def planes(comps, nbytes, n):
        nonlocal off
        z = np.zeros((n, comps), np.int64)
        for c in range(comps):
            for k in range(nbytes):
                z[:, c] |= np.frombuffer(buf, np.uint8, n, off).astype(np.int64) << (8 * k)
                off += n
        return z

    def undelta(z, bits):
        d = _unzz(z)
        a = np.cumsum(d, axis=0)
        return ((a + (1 << (bits - 1))) % (1 << bits)) - (1 << (bits - 1))
    for p in head['parts']:
        nv, nt = p['nv'], p['nt']
        pos = undelta(planes(3, 2, nv), 16).astype('<i2')
        nrm = undelta(planes(4, 1, nv), 8).astype('i1')
        lab = planes(1, 2, nv).astype('<u2')
        si = np.frombuffer(buf, np.uint8, nv * 4, off); off += nv * 4
        sw = np.frombuffer(buf, np.uint8, nv * 4, off); off += nv * 4
        n = struct.unpack_from('<I', buf, off)[0]; off += 4
        u, used = _unvarint(buf[off:off + n], nt * 3)
        assert used == n
        off += n
        idx = np.cumsum(_unzz(u)).astype('<u4' if p.get('big') else '<u2')
        for arr in (pos, nrm, lab, si, sw, idx):
            b = arr.tobytes(); b += b'\0' * ((-len(b)) % 4); blobs.append(b)
    assert off == len(buf), 'trailing bytes'
    return struct.pack('<I', len(hj)) + hj + b''.join(blobs)


if __name__ == '__main__':
    check = '--check' in sys.argv
    for fn in [a for a in sys.argv[1:] if not a.startswith('--')]:
        buf = open(fn, 'rb').read()
        if is_packed(buf):
            raw = unpack(buf)
            assert pack(raw) == buf, fn + ': round trip differs'
            print(fn, 'packed, round trip ok')
            continue
        packed = pack(buf)
        assert unpack(packed) == buf, fn + ': round trip differs'
        if check:
            print(fn, 'raw, would pack', len(buf), '->', len(packed))
            continue
        open(fn, 'wb').write(packed)
        print(fn, len(buf), '->', len(packed), 'round trip ok')
