# Sculpt a runner, mesh it, weight it to the skeleton and write web/assets/art/model-<id>.bin
import sys, json, struct, time
import numpy as np
from skimage.measure import marching_cubes
import fast_simplification
from sdf import Grid, combine, labels_at
from scipy.ndimage import map_coordinates
import rig
import pack
from runners import build, build_drone

OUT = '/home/user/Programming/neon-rails/web/assets/art/'

def vnormals(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    N = np.zeros_like(V)
    for k in range(3): np.add.at(N, F[:, k], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)

def mesh(G, D, target_tris):
    v, f, _, _ = marching_cubes(D, 0.0, spacing=(G.h, G.h, G.h), allow_degenerate=False)
    v = v + G.lo
    # outward faces: the field must rise along the face normal
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    c = v[f].mean(1)
    samp = np.random.default_rng(0).choice(len(f), min(4000, len(f)), replace=False)
    def at(p):
        i = np.clip(np.round((p - G.lo) / G.h).astype(int), 0, G.n - 1)
        return D[i[:, 0], i[:, 1], i[:, 2]]
    if (at(c[samp] + n[samp] * G.h) < at(c[samp] - n[samp] * G.h)).mean() > 0.5: f = f[:, ::-1].copy()
    if target_tris and len(f) > target_tris:
        v, f = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32), target_reduction=1 - target_tris / len(f))
    return np.asarray(v, np.float64), np.asarray(f, np.int64)

def grad_normals(G, D, V, fallback):
    """smooth normals from the sculpt's distance field (central differences, trilinear)"""
    e = G.h
    def at(P): return map_coordinates(D, ((P - G.lo) / G.h).T, order=1, mode='nearest')
    g = np.stack([at(V + [e, 0, 0]) - at(V - [e, 0, 0]), at(V + [0, e, 0]) - at(V - [0, e, 0]), at(V + [0, 0, e]) - at(V - [0, 0, e])], 1)
    ln = np.linalg.norm(g, axis=1, keepdims=True)
    N = np.where(ln > 1e-9, g / np.maximum(ln, 1e-12), fallback)
    return N

def sample(G, A, V, N):
    p = V - N * G.h * 0.45
    i = np.clip(np.round((p - G.lo) / G.h).astype(int), 0, G.n - 1)
    return A[i[:, 0], i[:, 1], i[:, 2]]

def split_by_face_label(V, F, N, comps, I4, W4, inset=0.0015):
    """one colour per triangle (looked up exactly at its centre), vertices split where colours meet,
    so colour regions have clean edges instead of blending across a triangle"""
    fn = vnormals(V, F)
    c = V[F].mean(1); cn = N[F].mean(1); cn /= np.maximum(np.linalg.norm(cn, axis=1, keepdims=True), 1e-9)
    fl, _ = labels_at(comps, c - cn * inset)
    fl = fl.astype(np.int64)
    key = F * 65536 + fl[:, None]
    uk, inv = np.unique(key.ravel(), return_inverse=True)
    vid = uk // 65536; lab = (uk % 65536).astype(np.uint16)
    F2 = inv.reshape(F.shape)
    return V[vid], F2, N[vid], lab, I4[vid], W4[vid]

def top4(bones_idx, ws):
    """bones_idx: list of bone indices, ws: (N, k) weights -> (N,4) indices and weights (u8)"""
    ws = np.asarray(ws, float); bi = np.asarray(bones_idx)
    order = np.argsort(-ws, axis=1)[:, :4]
    I = bi[order]; W = np.take_along_axis(ws, order, 1)
    if W.shape[1] < 4:
        pad = 4 - W.shape[1]; I = np.pad(I, ((0, 0), (0, pad))); W = np.pad(W, ((0, 0), (0, pad)))
    W = W / np.maximum(W.sum(1, keepdims=True), 1e-9)
    Wq = np.round(W * 255).astype(int); Wq[:, 0] += 255 - Wq.sum(1)
    return I.astype(np.uint8), np.clip(Wq, 0, 255).astype(np.uint8)

def run(id, h_main=0.005, main_tris=110000, fine_scale=1.0):
    t0 = time.time()
    R = build_drone() if id == 'drone' else build(id)
    bones = dict(R.get('bones') or rig.BONES)
    for nm, (par, pos) in R['extra'].items(): bones[nm] = (par, pos, 0.0)
    order = list(bones)
    BI = {b: i for i, b in enumerate(order)}
    parts = []
    # ---- the body: one skinned surface
    lo, hi = R.get('bounds') or ((-0.64, -0.09, -0.62), (0.64, 2.2, 0.48))
    G = Grid(lo, hi, h_main)
    D, L, C = combine(G, R['comps'], R['joins'])
    V, F = mesh(G, D, main_tris)
    N = grad_normals(G, D, V, vnormals(V, F))
    _, comp = labels_at(R['comps'], V - N * 0.0015)
    W = np.zeros((len(V), len(order)))
    for ci, c in enumerate(R['comps']):
        m = comp == ci
        if not m.any(): continue
        for b, w in c.bone_fn(V[m]).items(): W[m, BI[b]] += w
    lost = W.sum(1) < 1e-6
    W[lost, BI['torso' if 'torso' in BI else order[0]]] = 1
    I4, W4 = top4(list(range(len(order))), W)
    V, F, N, lab, I4, W4 = split_by_face_label(V, F, N, R['comps'], I4, W4)
    parts.append(dict(name='body', V=V, F=F, N=N, L=lab, I=I4, W=W4))
    print(id, 'body', len(V), 'verts', len(F), 'tris', '%.1fs' % (time.time() - t0)); sys.stdout.flush()
    # ---- fine parts: faces, hands, shoes (rigid on one bone)
    for fp in R['fine']:
        c = fp['comp']
        lo, hi = c.bbox()
        g = Grid(lo, hi, fp['h'] * fine_scale)
        d, l, _ = combine(g, [c], [])
        if (d < 0).sum() == 0: continue
        v, f = mesh(g, d, fp.get('tris', 0))
        n = grad_normals(g, d, v, vnormals(v, f))
        I4 = np.zeros((len(v), 4), np.uint8); I4[:, 0] = BI[fp['bone']]
        W4 = np.zeros((len(v), 4), np.uint8); W4[:, 0] = 255
        v, f, n, lb, I4, W4 = split_by_face_label(v, f, n, [c], I4, W4, 0.0008)
        parts.append(dict(name=fp['name'], V=v, F=f, N=n, L=lb, I=I4, W=W4, face=fp.get('face'), hand=fp.get('hand')))
        print(' ', fp['name'], len(v), 'verts', len(f), 'tris'); sys.stdout.flush()
    write(id, order, bones, R, parts)
    print(id, 'done %.1fs' % (time.time() - t0))

def write(id, order, bones, R, parts):
    head = {'bones': [{'name': b, 'parent': bones[b][0], 'pos': [float(x) for x in bones[b][1]], 'rz': float(bones[b][2])} for b in order],
            'labels': [list(map(int, t)) for t in R['labels']], 'wobble': R['wobble'], 'parts': []}
    blobs = []
    for p in parts:
        nv, nt = len(p['V']), len(p['F'])
        big = nv > 65535
        Vq = np.clip(np.round(p['V'] * 12000), -32767, 32767).astype(np.int16)
        Nq = np.zeros((nv, 4), np.int8); Nq[:, :3] = np.clip(np.round(p['N'] * 127), -127, 127)
        Lq = p['L'].astype(np.uint16)
        Fq = p['F'].astype(np.uint32 if big else np.uint16)
        for arr in (Vq, Nq, Lq, p['I'], p['W'], Fq):
            b = arr.tobytes(); b += b'\0' * ((-len(b)) % 4); blobs.append(b)
        head['parts'].append({'name': p['name'], 'nv': nv, 'nt': nt, 'big': big, 'face': p.get('face'), 'hand': p.get('hand')})
    hj = json.dumps(head).encode(); hj += b' ' * ((-len(hj)) % 4)
    raw = struct.pack('<I', len(hj)) + hj + b''.join(blobs)
    # stored packed (lossless: the game decodes exactly these arrays back, see pack.py)
    packed = pack.pack(raw)
    assert pack.unpack(packed) == raw
    with open(OUT + 'model-%s.bin' % id, 'wb') as f:
        f.write(packed)

if __name__ == '__main__':
    ids = sys.argv[1].split(',')
    h = float(sys.argv[2]) if len(sys.argv) > 2 else 0.005
    tris = int(sys.argv[3]) if len(sys.argv) > 3 else 110000
    fs = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
    for id in ids: run(id, h, tris, fs)
