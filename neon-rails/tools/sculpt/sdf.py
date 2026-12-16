# Signed-distance sculpting: primitives, smooth unions, carving, colour regions, marching cubes.
# Everything is evaluated on a dense grid, each primitive only inside its own bounding box.
import numpy as np

# ------------------------------------------------------------------ maths
def norm(v): v = np.asarray(v, float); return v / np.linalg.norm(v)
def rotz(a): c, s = np.cos(a), np.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.0]])
def rotx(a): c, s = np.cos(a), np.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def roty(a): c, s = np.cos(a), np.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def frame_from_y(y, hint=(0, 0, 1.0)):
    """rotation matrix whose columns are local x, y, z; local y = y"""
    y = norm(y); h = np.asarray(hint, float)
    if abs(np.dot(h, y)) > 0.95: h = np.array([1.0, 0, 0])
    x = norm(np.cross(y, h)); z = np.cross(x, y)
    return np.stack([x, y, z], 1)

def smin(a, b, k):
    if np.isscalar(k) and k <= 0: return np.minimum(a, b)
    k = np.maximum(k, 1e-6)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)
def smax(a, b, k):
    return -smin(-a, -b, k)

# ------------------------------------------------------------------ primitives
class Prim:
    """a shape with a bounding box; d(X, Y, Z) gives the distance on broadcast grid arrays"""
    def __init__(self, lo, hi): self.lo = np.asarray(lo, float); self.hi = np.asarray(hi, float)

class Local(Prim):
    def __init__(self, c, M, ext, f, disp=None):
        c = np.asarray(c, float); M = np.eye(3) if M is None else np.asarray(M, float)
        e = np.abs(M) @ np.asarray(ext, float)
        super().__init__(c - e, c + e)
        self.c, self.M, self.f, self.disp = c, M, f, disp
    def d(self, X, Y, Z):
        dx, dy, dz = X - self.c[0], Y - self.c[1], Z - self.c[2]
        M = self.M
        lx = M[0, 0] * dx + M[1, 0] * dy + M[2, 0] * dz
        ly = M[0, 1] * dx + M[1, 1] * dy + M[2, 1] * dz
        lz = M[0, 2] * dx + M[1, 2] * dy + M[2, 2] * dz
        d = self.f(lx, ly, lz)
        if self.disp is not None: d = d + self.disp(lx, ly, lz)
        return d

def ellipsoid(c, r, M=None, disp=None):
    r = np.asarray(r, float)
    def f(x, y, z):
        k0 = np.sqrt((x / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2)
        k1 = np.sqrt((x / r[0] ** 2) ** 2 + (y / r[1] ** 2) ** 2 + (z / r[2] ** 2) ** 2)
        return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)
    return Local(c, M, r * 1.05 + 0.01, f, disp)
def sphere(c, r): return ellipsoid(c, (r, r, r))

def rbox(c, half, rad, M=None, disp=None):
    b = np.asarray(half, float) - rad
    def f(x, y, z):
        qx, qy, qz = np.abs(x) - b[0], np.abs(y) - b[1], np.abs(z) - b[2]
        out = np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qy, 0) ** 2 + np.maximum(qz, 0) ** 2)
        return out + np.minimum(np.maximum(qx, np.maximum(qy, qz)), 0) - rad
    return Local(c, M, np.asarray(half) + 0.01, f, disp)

def torus(c, R, r, M=None, disp=None, sy=1.0):
    def f(x, y, z):
        q = np.sqrt(x * x + z * z) - R
        return np.sqrt(q * q + (y / sy) ** 2) * min(1, sy) - r
    return Local(c, M, (R + r + 0.01, r * sy + 0.01, R + r + 0.01), f, disp)

def cylinder(c, r, h, rad=0.0, M=None, disp=None):
    def f(x, y, z):
        dx = np.sqrt(x * x + z * z) - (r - rad); dy = np.abs(y) - (h - rad)
        return np.minimum(np.maximum(dx, dy), 0) + np.sqrt(np.maximum(dx, 0) ** 2 + np.maximum(dy, 0) ** 2) - rad
    return Local(c, M, (r + 0.01, h + 0.01, r + 0.01), f, disp)

class RoundCone(Prim):
    """iq's round cone between a (radius r1) and b (radius r2); disp(t, ang) adds detail"""
    def __init__(self, a, b, r1, r2, disp=None, hint=(0, 0, 1.0)):
        a = np.asarray(a, float); b = np.asarray(b, float)
        R = max(r1, r2) + 0.01
        super().__init__(np.minimum(a, b) - R, np.maximum(a, b) + R)
        self.a, self.b, self.r1, self.r2, self.disp = a, b, r1, r2, disp
        self.F = frame_from_y(b - a, hint)
    def d(self, X, Y, Z):
        a, b, r1, r2 = self.a, self.b, self.r1, self.r2
        ba = b - a; l2 = ba @ ba; rr = r1 - r2; a2 = l2 - rr * rr; il2 = 1.0 / l2
        px, py, pz = X - a[0], Y - a[1], Z - a[2]
        y = px * ba[0] + py * ba[1] + pz * ba[2]
        z = y - l2
        vx, vy, vz = px * l2 - ba[0] * y, py * l2 - ba[1] * y, pz * l2 - ba[2] * y
        x2 = vx * vx + vy * vy + vz * vz
        y2 = y * y * l2; z2 = z * z * l2
        k = np.sign(rr) * rr * rr * x2
        d1 = np.sqrt(x2 + z2) * il2 - r2
        d2 = np.sqrt(x2 + y2) * il2 - r1
        d3 = (np.sqrt(np.maximum(x2 * a2 * il2, 0)) + y * rr) * il2 - r1
        d = np.where(np.sign(z) * a2 * z2 > k, d1, np.where(np.sign(y) * a2 * y2 < k, d2, d3))
        if self.disp is not None:
            t = np.clip(y * il2, 0, 1)
            F = self.F
            lx = F[0, 0] * px + F[1, 0] * py + F[2, 0] * pz
            lz = F[0, 2] * px + F[1, 2] * py + F[2, 2] * pz
            d = d + self.disp(t, np.arctan2(lz, lx))
        return d
def capsule(a, b, r, disp=None): return RoundCone(a, b, r, r, disp)

class Chain(Prim):
    """a tapering tube along a polyline: round cones between successive points"""
    def __init__(self, pts, rs):
        self.parts = [RoundCone(pts[i], pts[i + 1], rs[i], rs[i + 1]) for i in range(len(pts) - 1)]
        super().__init__(np.min([p.lo for p in self.parts], 0), np.max([p.hi for p in self.parts], 0))
    def d(self, X, Y, Z):
        out = None
        for p in self.parts:
            # each piece only inside its own box (others stay "far")
            dd = np.full(np.broadcast(X, Y, Z).shape, 1.0, np.float32)
            sl = box_slice(p, X, Y, Z)
            if sl is None: continue
            dd[sl] = p.d(X[sl[0]], Y[:, sl[1]], Z[:, :, sl[2]])
            out = dd if out is None else np.minimum(out, dd)
        return out if out is not None else np.full(np.broadcast(X, Y, Z).shape, 1.0, np.float32)

def dpoints(p, P):
    """distance at an (N,3) array of points"""
    if isinstance(p, Chain): return np.min([dpoints(q, P) for q in p.parts], 0)
    if isinstance(p, Inter):
        d = dpoints(p.a, P)
        for c in p.cuts: d = smax(d, c(P[:, 0], P[:, 1], P[:, 2]), p.k) if p.k else np.maximum(d, c(P[:, 0], P[:, 1], P[:, 2]))
        return d
    if isinstance(p, Shell): return np.abs(dpoints(p.a, P)) - p.t
    return p.d(P[:, 0], P[:, 1], P[:, 2])

def box_slice(p, X, Y, Z):
    xs, ys, zs = X[:, 0, 0], Y[0, :, 0], Z[0, 0, :]
    i0, i1 = np.searchsorted(xs, p.lo[0]), np.searchsorted(xs, p.hi[0])
    j0, j1 = np.searchsorted(ys, p.lo[1]), np.searchsorted(ys, p.hi[1])
    k0, k1 = np.searchsorted(zs, p.lo[2]), np.searchsorted(zs, p.hi[2])
    if i1 <= i0 or j1 <= j0 or k1 <= k0: return None
    return (slice(i0, i1), slice(j0, j1), slice(k0, k1))

class Inter(Prim):
    """intersection of shapes (e.g. a band cut to an angle range)"""
    def __init__(self, a, *cuts, k=0.0):
        super().__init__(a.lo, a.hi); self.a, self.cuts, self.k = a, cuts, k
    def d(self, X, Y, Z):
        d = self.a.d(X, Y, Z)
        for c in self.cuts: d = smax(d, c(X, Y, Z), self.k) if self.k else np.maximum(d, c(X, Y, Z))
        return d

class Shell(Prim):
    """a hollow version of a shape: |d| - t"""
    def __init__(self, a, t):
        super().__init__(a.lo - t, a.hi + t); self.a, self.t = a, t
    def d(self, X, Y, Z): return np.abs(self.a.d(X, Y, Z)) - self.t

# ------------------------------------------------------------------ the grid and the sculpt
class Grid:
    def __init__(self, lo, hi, h):
        self.lo = np.asarray(lo, float); self.h = h
        self.n = np.ceil((np.asarray(hi, float) - self.lo) / h).astype(int) + 1
        self.xs = self.lo[0] + h * np.arange(self.n[0])
        self.ys = self.lo[1] + h * np.arange(self.n[1])
        self.zs = self.lo[2] + h * np.arange(self.n[2])
    def sub(self, lo, hi):
        i0 = max(0, int(np.floor((lo[0] - self.lo[0]) / self.h))); i1 = min(self.n[0], int(np.ceil((hi[0] - self.lo[0]) / self.h)) + 1)
        j0 = max(0, int(np.floor((lo[1] - self.lo[1]) / self.h))); j1 = min(self.n[1], int(np.ceil((hi[1] - self.lo[1]) / self.h)) + 1)
        k0 = max(0, int(np.floor((lo[2] - self.lo[2]) / self.h))); k1 = min(self.n[2], int(np.ceil((hi[2] - self.lo[2]) / self.h)) + 1)
        if i1 <= i0 or j1 <= j0 or k1 <= k0: return None
        return (slice(i0, i1), slice(j0, j1), slice(k0, k1))
    def coords(self, sl):
        return (self.xs[sl[0]][:, None, None].astype(np.float32), self.ys[sl[1]][None, :, None].astype(np.float32), self.zs[sl[2]][None, None, :].astype(np.float32))

class Component:
    """a group of shapes blended together (a body region); ops run in order"""
    def __init__(self, name, bone_fn):
        self.name, self.bone_fn, self.ops = name, bone_fn, []
    def add(self, p, label, k=0.0): self.ops.append(('add', p, label, k)); return self
    def sub(self, p, label=None, k=0.0): self.ops.append(('sub', p, label, k)); return self
    def paint(self, p, label, only=None): self.ops.append(('paint', p, label, only)); return self
    def recolor(self, fn, label, only=None): self.ops.append(('recolor', fn, label, only)); return self
    def bbox(self):
        ps = [o[1] for o in self.ops if o[0] in ('add',)]
        lo = np.min([p.lo for p in ps], 0) - 0.03; hi = np.max([p.hi for p in ps], 0) + 0.03
        return lo, hi
    def evaluate(self, G):
        lo, hi = self.bbox()
        sl = G.sub(lo, hi)
        X, Y, Z = G.coords(sl)
        shape = (X.shape[0], Y.shape[1], Z.shape[2])
        D = np.full(shape, 1.0, np.float32); RAW = np.full(shape, 1.0, np.float32); L = np.zeros(shape, np.int16)
        for op in self.ops:
            kind, p = op[0], op[1]
            if kind == 'recolor':
                fn, lab, only = op[1], op[2], op[3]
                m = fn(X, Y, Z)
                m = np.broadcast_to(m, shape)
                if only is not None: m = m & np.isin(L, only)
                L[m] = lab; continue
            s2 = G.sub(np.maximum(p.lo, lo), np.minimum(p.hi, hi))
            if s2 is None: continue
            ls = (slice(s2[0].start - sl[0].start, s2[0].stop - sl[0].start), slice(s2[1].start - sl[1].start, s2[1].stop - sl[1].start), slice(s2[2].start - sl[2].start, s2[2].stop - sl[2].start))
            x, y, z = G.coords(s2)
            d = p.d(x, y, z).astype(np.float32)
            if kind == 'add':
                lab, k = op[2], op[3]
                Ds = D[ls]
                L[ls] = np.where(d < RAW[ls], lab, L[ls]); RAW[ls] = np.minimum(RAW[ls], d)
                D[ls] = smin(Ds, d, k) if k else np.minimum(Ds, d)
            elif kind == 'sub':
                lab, k = op[2], op[3]
                Ds = D[ls]
                nd = smax(Ds, -d, k) if k else np.maximum(Ds, -d)
                if lab is not None: L[ls] = np.where((d < 0.006) & (nd > Ds + 1e-5) | (d < 0.0), lab, L[ls])
                D[ls] = nd
            elif kind == 'paint':
                lab, only = op[2], op[3]
                m = d < 0
                if only is not None: m &= np.isin(L[ls], only)
                L[ls] = np.where(m, lab, L[ls])
        return sl, D, L

def comp_points(comp, P):
    """a component's distance and colour label at exact points"""
    n = len(P)
    D = np.full(n, 1.0); RAW = np.full(n, 1.0); L = np.zeros(n, np.int16)
    for op in comp.ops:
        kind, p = op[0], op[1]
        if kind == 'recolor':
            fn, lab, only = op[1], op[2], op[3]
            m = np.broadcast_to(fn(P[:, 0], P[:, 1], P[:, 2]), (n,)).copy()
            if only is not None: m &= np.isin(L, only)
            L[m] = lab; continue
        inb = np.all((P >= p.lo) & (P <= p.hi), 1)
        if not inb.any(): continue
        d = np.full(n, 1.0); d[inb] = dpoints(p, P[inb])
        if kind == 'add':
            lab, k = op[2], op[3]
            L = np.where(d < RAW, lab, L).astype(np.int16); RAW = np.minimum(RAW, d)
            D = smin(D, d, k) if k else np.minimum(D, d)
        elif kind == 'sub':
            lab, k = op[2], op[3]
            nd = smax(D, -d, k) if k else np.maximum(D, -d)
            if lab is not None: L = np.where(((d < 0.006) & (nd > D + 1e-5)) | (d < 0.0), lab, L).astype(np.int16)
            D = nd
        elif kind == 'paint':
            lab, only = op[2], op[3]
            m = d < 0
            if only is not None: m &= np.isin(L, only)
            L = np.where(m, lab, L).astype(np.int16)
    return D, L

def labels_at(comps, P):
    best = np.full(len(P), 9.0); L = np.zeros(len(P), np.int16); C = np.zeros(len(P), np.int16)
    for ci, c in enumerate(comps):
        d, l = comp_points(c, P)
        m = d < best
        best = np.where(m, d, best); L = np.where(m, l, L); C = np.where(m, ci, C)
    return L, C

def combine(G, comps, joins):
    """union of the components; smooth only near the listed joints"""
    D = np.full(tuple(G.n), 1.0, np.float32); L = np.zeros(tuple(G.n), np.int16); C = np.full(tuple(G.n), -1, np.int8)
    names = [c.name for c in comps]
    for ci, comp in enumerate(comps):
        sl, Dc, Lc = comp.evaluate(G)
        Ds = D[sl]
        kfield = 0.0
        X, Y, Z = G.coords(sl)
        for (a, b, k, center, radius) in joins:
            if comp.name not in (a, b): continue
            other = b if comp.name == a else a
            if other not in names[:ci]: continue
            r = np.sqrt((X - center[0]) ** 2 + (Y - center[1]) ** 2 + (Z - center[2]) ** 2)
            w = np.clip(1 - r / radius, 0, 1) ** 2
            kfield = np.maximum(kfield, k * w)
        new = smin(Ds, Dc, kfield) if not np.isscalar(kfield) else np.minimum(Ds, Dc)
        take = Dc < Ds
        L[sl] = np.where(take, Lc, L[sl]); C[sl] = np.where(take, ci, C[sl])
        D[sl] = new
    return D, L, C
