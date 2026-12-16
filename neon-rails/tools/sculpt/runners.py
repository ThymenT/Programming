# The eight runners as sculpts: body regions blended like clay, clothes, hair, faces, hands and shoes.
# Colours are slots (skin, hair, top, top2, pants, shoes, sole, hat, glow) so outfits recolour them,
# or fixed colours. Coordinates are the body space of the bind pose (y up, the runner faces +z).
import numpy as np
from sdf import (Component, ellipsoid, sphere, rbox, torus, cylinder, RoundCone, capsule, Chain, Inter, Shell, Local,
                 frame_from_y, rotx, roty, rotz, norm, smin)
from rig import limbs, BONES, chain_weights, smoothstep, A_ARM, A_LEG

SLOT = {'fixed': 0, 'skin': 1, 'hair': 2, 'top': 3, 'top2': 4, 'pants': 5, 'shoes': 6, 'sole': 7, 'hat': 8, 'glow': 9}

class Labels:
    def __init__(self): self.t = [(0, 128, 128, 128, 150, 0)]; self.k = {}
    def __call__(self, slot, tone=1.0, rough=0.6, emis=0.0, rgb=None):
        if rgb is not None:
            c = ((rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255); s = 0
        else:
            tn = tone if isinstance(tone, tuple) else (tone, tone, tone)
            c = tuple(int(np.clip(round(v * 128), 0, 255)) for v in tn); s = SLOT[slot]
        key = (s, *c, int(rough * 255), int(emis * 255))
        if key not in self.k: self.k[key] = len(self.t); self.t.append(key)
        return self.k[key]

def ellcyl(c, rx, rz, h, M=None):
    """an upright elliptic cylinder (for bands round the body)"""
    def f(x, y, z):
        k0 = np.sqrt((x / rx) ** 2 + (z / rz) ** 2); k1 = np.sqrt((x / rx ** 2) ** 2 + (z / rz ** 2) ** 2)
        de = k0 * (k0 - 1) / np.maximum(k1, 1e-9)
        dy = np.abs(y) - h
        return np.minimum(np.maximum(de, dy), 0) + np.sqrt(np.maximum(de, 0) ** 2 + np.maximum(dy, 0) ** 2)
    return Local(c, M, (rx + 0.02, h + 0.02, rz + 0.02), f)

def band(c, rx, rz, h, t, M=None, ribs=0, rib_amp=0.0):
    """a rounded ring hugging an elliptic body: a hem, a cuff, a waistband"""
    def f(x, y, z):
        k0 = np.sqrt((x / rx) ** 2 + (z / rz) ** 2); k1 = np.sqrt((x / rx ** 2) ** 2 + (z / rz ** 2) ** 2)
        de = k0 * (k0 - 1) / np.maximum(k1, 1e-9)
        d = np.sqrt(np.maximum(np.abs(de) - 0, 0) ** 2 * 0 + de ** 2 + (np.maximum(np.abs(y) - h, 0)) ** 2) - t
        d = np.where(np.abs(y) <= h, np.abs(de) - t, d)
        if ribs: d = d - rib_amp * (0.5 + 0.5 * np.cos(np.arctan2(z, x) * ribs))
        return d
    return Local(c, M, (rx + t + 0.02, h + t + 0.02, rz + t + 0.02), f)

def plane_keep(p0, n):
    """keep the side of a plane the normal points to (for Inter cuts)"""
    p0 = np.asarray(p0, float); n = norm(n)
    return lambda X, Y, Z: -((X - p0[0]) * n[0] + (Y - p0[1]) * n[1] + (Z - p0[2]) * n[2])

def lerp(a, b, t): return np.asarray(a) * (1 - t) + np.asarray(b) * t

# ---- skin-weight helpers for the extra bones
def spine_split(out, V, T):
    """the upper ribcage follows the chest bone, the belly the torso bone"""
    w = smoothstep(T[1] + 0.17, T[1] + 0.33, V[:, 1])
    out['chest'] = out.get('chest', 0) + out['torso'] * w
    out['torso'] = out['torso'] * (1 - w)
    return out

def to_bone(out, V, b, w):
    """move a share w of every vertex's weight onto bone b"""
    out = {k: v * (1 - w) for k, v in out.items()}
    out[b] = out.get(b, 0) + w
    return out

def box_w(V, c, half, soft=0.006):
    q = np.abs(V - np.asarray(c)) - np.asarray(half)
    d = np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0)
    return 1 - smoothstep(-soft, soft, d)

def onto(comp, p, dirv, depth=0.0):
    """slide p along dirv until it sits on the component's surface (then sink it in by depth)"""
    from sdf import comp_points
    dirv = norm(dirv); p = np.asarray(p, float)
    a = p + dirv * 0.25; b = p - dirv * 0.25
    da = comp_points(comp, a[None])[0][0]; db = comp_points(comp, b[None])[0][0]
    if da < 0 or db > 0: return p
    for _ in range(30):
        m = (a + b) / 2; dm = comp_points(comp, m[None])[0][0]
        if dm > 0: a = m
        else: b = m
    return (a + b) / 2 - dirv * depth

def dashed(u, period=0.016, duty=0.55):
    return np.mod(u, period) < period * duty


def build(id):
    lab = Labels()
    J, D = limbs()
    T = J['torso']; Hd = J['head']; HP = J['hips']
    up = np.array([0, 1.0, 0]); fw = np.array([0, 0, 1.0])
    comps, joins, fine = [], [], []
    extra = {}   # extra bones: name -> (parent, local pos)
    wobble = []  # [bone, axis, base, amp, k, c, kind]: kind is stream (tails, scarf), swing (bags) or jiggle (hair, ears)
    # bags hang from their own bone so they swing as the runner moves
    bag_box = {'zip': (T + np.array([-0.272, -0.09, 0.05]), (0.06, 0.11, 0.14)), 'kiko': (T + np.array([-0.252, -0.05, 0.1]), (0.042, 0.056, 0.066))}.get(id)
    bag_top = {'zip': T + np.array([-0.27, 0.01, 0.05]), 'kiko': T + np.array([-0.25, 0.0, 0.1]), 'juno': HP + np.array([-0.17, 0.06, 0.1])}.get(id)
    if bag_top is not None and id != 'byte':
        extra['bag'] = ('hips', tuple(bag_top - HP))
        wobble += [['bag', 'x', 0.0, 0.55, 42, 3.2, 'swing'], ['bag', 'z', 0.0, 0.45, 42, 3.2, 'swing']]
    # spiky or clumpy hair bounces a little on its own bone (roots stay on the scalp, tips move most)
    hc = Hd + np.array([0, 0.27, -0.02])
    hair_r = {'zip': (0.25, 0.36), 'rex': (0.25, 0.37), 'nova': (0.25, 0.36), 'mika': (0.272, 0.36)}.get(id)
    if hair_r:
        extra['hair'] = ('head', (0, 0.3, -0.02))
        wobble += [['hair', 'x', 0.0, 0.1, 150, 8, 'jiggle'], ['hair', 'z', 0.0, 0.08, 150, 8, 'jiggle']]
    def hair_w(V):
        out = {'head': np.ones(len(V))}
        if id == 'pip':
            for s_, side in ((-1, 'L'), (1, 'R')):
                b = Hd + np.array([s_ * 0.15, 0.5, -0.06]); a = np.array([s_ * 0.07, 0.2, -0.02])
                t = (V - b) @ a / (a @ a)
                rad = np.linalg.norm((V - b) - np.outer(t, a), axis=1)
                out = to_bone(out, V, 'ear' + side, smoothstep(0.3, 0.6, t) * (rad < 0.12))
            return out
        if not hair_r: return out
        r = np.linalg.norm(V - hc, axis=1)
        w = smoothstep(hair_r[0], hair_r[1], r)
        if id == 'zip': w = w * smoothstep(Hd[1] + 0.355, Hd[1] + 0.4, V[:, 1])
        if id == 'mika': w = w * (1 - box_w(V, Hd + np.array([0, 0.46, 0.23]), (0.16, 0.07, 0.06), 0.01))
        return to_bone(out, V, 'hair', w)
    if id == 'pip':
        for s_, side in ((-1, 'L'), (1, 'R')):
            piv = np.array([s_ * 0.15, 0.5, -0.06]) + 0.3 * np.array([s_ * 0.07, 0.2, -0.02])
            extra['ear' + side] = ('head', tuple(piv))
            wobble += [['ear' + side, 'x', 0.0, 0.3, 90, 6, 'jiggle'], ['ear' + side, 'z', 0.0, 0.25, 90, 6, 'jiggle']]

    # ---------------- colours
    skin = lab('skin', 1.0, 0.55)
    skin_d = lab('skin', 0.86, 0.6)
    lip = lab('skin', (0.93, 0.74, 0.74), 0.45)
    hair = lab('hair', 1.0, 0.45)
    hair_d = lab('hair', 0.78, 0.5)
    top = lab('top', 1.0, 0.72); top_d = lab('top', 0.88, 0.75); top_l = lab('top', 1.1, 0.7)
    top2 = lab('top2', 1.0, 0.7); top2_d = lab('top2', 0.88, 0.72)
    pants = lab('pants', 1.0, 0.8); pants_d = lab('pants', 0.86, 0.82)
    shoes = lab('shoes', 1.0, 0.45); shoes_d = lab('shoes', 0.85, 0.5)
    sole = lab('sole', 1.0, 0.5)
    hat = lab('hat', 1.0, 0.85); hat_d = lab('hat', 0.86, 0.9)
    glow = lab('glow', 1.0, 0.3, 0.9)
    white = lab('fixed', rgb=0xf7f8fb, rough=0.45)
    dark = lab('fixed', rgb=0x1d1e28, rough=0.6)
    navy = lab('fixed', rgb=0x232b4e, rough=0.65)
    zipper = lab('fixed', rgb=0x2a2d38, rough=0.35)

    # ---------------- head (skull, jaw, cheeks, nose, ears)
    H = Component('head', lambda V: rigid(V, 'head'))
    hp = lambda x, y, z: Hd + np.array([x, y, z])
    H.add(ellipsoid(hp(0, 0.275, -0.015), (0.232, 0.25, 0.236)), skin)
    H.add(ellipsoid(hp(0, 0.15, 0.035), (0.18, 0.15, 0.175)), skin, 0.07)
    H.add(ellipsoid(hp(0, 0.075, 0.085), (0.085, 0.06, 0.075)), skin, 0.05)
    for s in (-1, 1):
        H.add(ellipsoid(hp(s * 0.105, 0.165, 0.13), (0.075, 0.065, 0.07)), skin, 0.05)
    H.add(ellipsoid(hp(0, 0.198, 0.222), (0.024, 0.026, 0.026)), skin, 0.03)        # nose
    for s in (-1, 1): H.paint(ellipsoid(hp(s * 0.12, 0.18, 0.17), (0.05, 0.03, 0.06)), lab('skin', (1.06, 0.9, 0.88), 0.55), only=[skin])   # blush
    H.add(ellipsoid(hp(0, 0.345, 0.17), (0.16, 0.04, 0.06)), skin, 0.05)          # brow ridge
    for s in (-1, 1):
        H.sub(ellipsoid(hp(s * 0.088, 0.268, 0.238), (0.054, 0.06, 0.042)), None, 0.025)  # eye sockets
        H.add(ellipsoid(hp(s * 0.232, 0.215, -0.008), (0.03, 0.062, 0.048), M=roty(-s * 0.35)), skin, 0.02)  # ears
        H.sub(ellipsoid(hp(s * 0.255, 0.215, 0.0), (0.016, 0.04, 0.028), M=roty(-s * 0.35)), skin_d, 0.012)
        H.add(torus(hp(s * 0.24, 0.222, -0.006), 0.04, 0.0085, M=roty(-s * 0.35) @ rotz(np.pi / 2)), skin, 0.008)   # ear rim
        H.add(ellipsoid(hp(s * 0.236, 0.165, 0.004), (0.016, 0.018, 0.016)), skin, 0.01)                         # lobe
        H.sub(ellipsoid(hp(s * 0.011, 0.176, 0.228), (0.0068, 0.0045, 0.0062), M=rotx(0.5)), lab('skin', 0.8, 0.6), 0.003)                                       # nostril
    comps.append(H)
    # neck: blends from the torso into the head
    N = Component('neck', lambda V: blend_y(V, 'chest', 'head', Hd[1] - 0.1, Hd[1] + 0.02))
    N.add(capsule(hp(0, 0.06, -0.012), hp(0, -0.13, -0.005), 0.07), skin)
    comps.append(N)
    joins.append(('neck', 'head', 0.05, hp(0, 0.03, 0), 0.12))

    # ---------------- faces (fine parts, one per expression)
    # 0 neutral, 1 blink, 2 happy, 3 ouch, 4 scared, 5 determined. The irises sit on their own eye bones
    # (eyeL/eyeR) so the runner can look around; the whites, lids and lashes stay on the head.
    NF = 6
    face_static, face_sets = [], [[] for _ in range(NF)]
    eye_sets = {}
    def fadd(i, p, l, k=0.0):
        (face_static if i is None else face_sets[i]).append(('add', p, l, k))
    def eadd(side, i, p, l, k=0.0):
        eye_sets.setdefault((side, i), []).append(('add', p, l, k))
    iris_col = {'kiko': 0x5a3a20, 'nova': 0x4a2a18, 'rex': 0x3a2414, 'juno': 0x6a4a2c, 'mika': 0x2a1a14, 'pip': 0x5a3418}.get(id, 0x3a2a1e)
    sclera = lab('fixed', rgb=0xfbfbfd, rough=0.12)
    iris = lab('fixed', rgb=iris_col, rough=0.08)
    pupil = lab('fixed', rgb=0x0c0c10, rough=0.05)
    shine = lab('fixed', rgb=0xffffff, rough=0.05, emis=0.6)
    lash = lab('fixed', rgb=0x18121a, rough=0.5)
    mouthc = lab('fixed', rgb=0x5a1d24, rough=0.5)
    teeth = lab('fixed', rgb=0xf4f2ee, rough=0.3)
    tongue = lab('fixed', rgb=0xc8505a, rough=0.4)
    brow = hair if id != 'pip' else lab('fixed', rgb=0x2a1a10)
    if id == 'zip':
        # the visor carries his eyes: shapes of light, sliding over the visor when he looks around
        lit = lab('fixed', rgb=0xffffff, rough=0.2, emis=1.0)
        for s in (-1, 1):
            x = s * 0.09; z = 0.252; side = 'L' if s < 0 else 'R'
            extra['eye' + side] = ('head', (x, 0.3, z - 0.2))
            eadd(side, 0, ellipsoid(hp(x, 0.3, z), (0.034, 0.024, 0.006)), lit)
            fadd(1, rbox(hp(x, 0.3, z), (0.032, 0.006, 0.005), 0.004), lit)
            fadd(2, Chain([hp(x - 0.034, 0.29, z - 0.003), hp(x, 0.316, z + 0.003), hp(x + 0.034, 0.29, z - 0.003)], [0.0065, 0.0075, 0.0065]), lit)
            eadd(side, 3, torus(hp(x, 0.3, z), 0.026, 0.0065, M=rotx(np.pi / 2)), lit)
            eadd(side, 4, ellipsoid(hp(x, 0.302, z), (0.04, 0.032, 0.006)), lit)
            eadd(side, 5, Chain([hp(x - s * 0.034, 0.291, z), hp(x + s * 0.034, 0.307, z - 0.002)], [0.009, 0.009]), lit)
    else:
        # per expression: eye size, iris and pupil scale, where the upper lid's edge sits (None: no lid)
        EYE = {0: (1.0, 1.0, 1.0, 0.026), 3: (1.14, 0.85, 0.7, None), 4: (1.16, 0.8, 0.55, 0.04), 5: (1.0, 1.0, 0.92, 0.008)}
        for s in (-1, 1):
            x = s * 0.088; ey, ez = 0.268, 0.206; side = 'L' if s < 0 else 'R'
            extra['eye' + side] = ('head', (x + s * 0.003, ey - 0.004, ez - 0.016))
            for i, (big, ir, pu, lid) in EYE.items():
                fadd(i, ellipsoid(hp(x, ey, ez), (0.05 * big, 0.058 * big, 0.034)), sclera)
                eadd(side, i, ellipsoid(hp(x + s * 0.003, ey - 0.004, ez + 0.03), (0.031 * ir, 0.036 * ir, 0.009)), iris)
                eadd(side, i, ellipsoid(hp(x + s * 0.003, ey - 0.004, ez + 0.037), (0.016 * pu, 0.019 * pu, 0.005)), pupil)
                eadd(side, i, sphere(hp(x + s * 0.013 + 0.004, ey + 0.016, ez + 0.039), 0.0075), shine)
                eadd(side, i, sphere(hp(x - s * 0.01, ey - 0.018, ez + 0.038), 0.0035), shine)                         # second glint
                eadd(side, i, torus(hp(x + s * 0.003, ey - 0.004, ez + 0.0335), 0.0295 * ir, 0.0028, M=rotx(np.pi / 2)), lab('fixed', rgb=0x140c08, rough=0.1))  # limbal ring
                eadd(side, i, torus(hp(x + s * 0.003, ey - 0.004, ez + 0.036), 0.021 * ir, 0.0022, M=rotx(np.pi / 2)), lab('fixed', rgb=min(0xffffff, iris_col + 0x302010), rough=0.1))  # inner iris ring
                # lower lid crease
                fadd(i, Chain([hp(x - s * 0.04, ey - 0.042, ez + 0.012), hp(x, ey - 0.052, ez + 0.02), hp(x + s * 0.042, ey - 0.04, ez + 0.012)], [0.0025, 0.003, 0.0025]), skin_d)
                # the upper lid: a skin cap over the top of the eye (thick enough to cover the iris when
                # it looks up), a dark lash line on its edge
                if lid is not None:
                    dy = lid - 0.026
                    fadd(i, Inter(ellipsoid(hp(x, ey + 0.004, ez - 0.002), (0.055, 0.062, 0.043)), plane_keep(hp(x, ey + lid, 0), (0, 1, -0.25))), skin)
                    fadd(i, Chain([hp(x - s * 0.05, ey + 0.012 + dy * 0.6, ez + 0.014), hp(x - s * 0.02, ey + 0.03 + dy, ez + 0.035), hp(x + s * 0.02, ey + 0.03 + dy, ez + 0.036), hp(x + s * 0.054, ey + 0.016 + dy * 0.6, ez + 0.014)], [0.004, 0.0055, 0.0055, 0.0045]), lash)
                    for k, (ox, oy) in enumerate(((0.035, 0.024), (0.046, 0.019), (0.054, 0.012))):   # lashes flicking out
                        b0 = hp(x + s * ox, ey + oy + dy * 0.7, ez + 0.022 - k * 0.003)
                        fadd(i, RoundCone(b0, b0 + np.array([s * 0.016, 0.012 - k * 0.002, 0.004]), 0.003, 0.001), lash, 0.002)
            # closed (blink) and happy: lids over the whole eye, with a lash curve
            for i, curve in ((1, -1), (2, 1)):
                fadd(i, ellipsoid(hp(x, ey, ez - 0.002), (0.054, 0.06, 0.036)), skin)
                c = 0.012 * curve
                fadd(i, Chain([hp(x - 0.048, ey - c * 0.2, ez + 0.016), hp(x, ey + c, ez + 0.036), hp(x + 0.048, ey - c * 0.2, ez + 0.016)], [0.004, 0.006, 0.004]), lash)
        # brows: neutral, blink, happy (raised a little), ouch (raised and tilted), scared (high, inner ends up),
        # determined (low, inner ends down)
        for i, (dy, tilt) in enumerate(((0, 0.0), (-0.004, 0.0), (0.012, -0.004), (0.026, 0.012), (0.03, -0.014), (0.0, 0.014))):
            for s in (-1, 1):
                x = s * 0.09
                fadd(i, Chain([hp(x - s * 0.045, 0.335 + dy - tilt, 0.208), hp(x, 0.352 + dy, 0.222), hp(x + s * 0.05, 0.342 + dy + tilt, 0.205)], [0.008, 0.011, 0.007]), brow)
        if id == 'kiko':
            # freckles
            for s in (-1, 1):
                for k in range(5):
                    fadd(None, sphere(hp(s * (0.075 + (k % 3) * 0.022), 0.205 + (k // 3) * 0.02 - (k % 2) * 0.006, 0.213 - (k % 3) * 0.012), 0.0045), lab('fixed', rgb=0xc2703a, rough=0.6))
        if id == 'juno':
            # round glasses on every expression
            gl = lab('fixed', rgb=0x1a1418, rough=0.25)
            for s in (-1, 1):
                fadd(None, torus(hp(s * 0.09, 0.27, 0.247), 0.058, 0.0065, M=rotx(np.pi / 2)), gl)
                fadd(None, Chain([hp(s * 0.148, 0.275, 0.24), hp(s * 0.215, 0.285, 0.15), hp(s * 0.235, 0.27, 0.02)], [0.0055, 0.005, 0.005]), gl)
            fadd(None, Chain([hp(-0.032, 0.282, 0.255), hp(0, 0.29, 0.262), hp(0.032, 0.282, 0.255)], [0.005, 0.005, 0.005]), gl)
    # mouths: a smile, the same for the blink, an open grin, an "o"
    sm = [hp(-0.066, 0.13, 0.19), hp(-0.03, 0.111, 0.208), hp(0.03, 0.111, 0.208), hp(0.066, 0.13, 0.19)]
    for i in (0, 1):
        fadd(i, Chain(sm, [0.005, 0.0075, 0.0075, 0.005]), mouthc)
        fadd(i, ellipsoid(hp(0, 0.097, 0.2), (0.032, 0.011, 0.012)), lip, 0.006)                               # lower lip
        fadd(i, Chain([hp(-0.022, 0.13, 0.208), hp(0, 0.126, 0.213), hp(0.022, 0.13, 0.208)], [0.004, 0.005, 0.004]), lip, 0.004)   # upper lip
        for sx in (-1, 1): fadd(i, sphere(hp(sx * 0.074, 0.127, 0.183), 0.005), skin_d)                     # dimples
    fadd(2, ellipsoid(hp(0, 0.082, 0.203), (0.034, 0.012, 0.012)), lip, 0.006)
    fadd(2, rbox(hp(0, 0.097, 0.208), (0.034, 0.006, 0.005), 0.004), teeth)
    fadd(2, Inter(ellipsoid(hp(0, 0.125, 0.2), (0.058, 0.04, 0.022)), plane_keep(hp(0, 0.135, 0), (0, -1, 0))), mouthc)
    fadd(2, rbox(hp(0, 0.128, 0.214), (0.046, 0.008, 0.006), 0.005), teeth)
    fadd(2, ellipsoid(hp(0, 0.1, 0.21), (0.028, 0.012, 0.008)), tongue)
    fadd(3, torus(hp(0, 0.118, 0.205), 0.016, 0.007, M=rotx(np.pi / 2)), mouthc)
    fadd(3, ellipsoid(hp(0, 0.118, 0.2), (0.016, 0.016, 0.008)), lab('fixed', rgb=0x2a0a10))
    # scared: a wide grimace, clenched teeth
    fadd(4, ellipsoid(hp(0, 0.088, 0.199), (0.04, 0.011, 0.012)), lip, 0.006)
    fadd(4, Inter(ellipsoid(hp(0, 0.114, 0.2), (0.062, 0.024, 0.02)), plane_keep(hp(0, 0.137, 0), (0, -1, 0))), mouthc)
    fadd(4, rbox(hp(0, 0.121, 0.212), (0.05, 0.009, 0.005), 0.004), teeth)
    fadd(4, rbox(hp(0, 0.106, 0.211), (0.045, 0.008, 0.005), 0.004), teeth)
    # determined: lips pressed into a flat line with a half smirk
    fadd(5, Chain([hp(-0.052, 0.117, 0.197), hp(-0.02, 0.114, 0.209), hp(0.026, 0.116, 0.209), hp(0.06, 0.128, 0.194)], [0.0045, 0.006, 0.006, 0.0045]), mouthc)
    fadd(5, ellipsoid(hp(0, 0.1, 0.2), (0.03, 0.009, 0.011)), lip, 0.006)
    fadd(5, sphere(hp(0.068, 0.127, 0.184), 0.005), skin_d)
    if id != 'byte':
        for (side, i), ops in eye_sets.items():
            c = Component('eye%s%d' % (side, i), None)
            for op in ops: c.ops.append(op)
            fine.append(dict(name=c.name, comp=c, bone='eye' + side, face=i, h=0.0005, tris=24000))
        for i in range(NF):
            c = Component('face%d' % i, None)
            for op in face_static + face_sets[i]: c.ops.append(op)
            fine.append(dict(name='face%d' % i, comp=c, bone='head', face=i, h=0.0007, tris=80000))

    # ---------------- hair and headwear (on the head bone)
    HR = Component('hair', lambda V: hair_w(V))
    def scalp_cap(sc=1.04, front=0.36, back=0.1, lab_=hair):
        # a cap of hair over the skull, with a hairline higher at the front than the back
        cap = ellipsoid(hp(0, 0.283, -0.02), (0.238 * sc, 0.255 * sc, 0.24 * sc))
        p0 = hp(0, front, 0.2); p1 = hp(0, back, -0.22)
        n = np.cross(p1 - p0, (1, 0, 0)); n = n if n[1] > 0 else -n
        HR.add(Inter(cap, plane_keep(p0, n)), lab_)
    grooves = lambda t, ang: (0.0012 * np.cos(ang * 5) - 0.0005 * np.cos(ang * 9)) * (1 - t) ** 2
    def spike(base, tip, r1, r2=0.006, l=hair, k=0.03):
        HR.add(RoundCone(base, tip, r1, r2, disp=grooves), l, k)
    def on_head(theta, phi, r=0.245, cy=0.283):
        # a point on the skull: theta from the top, phi round (0 = front)
        return hp(np.sin(theta) * np.sin(phi) * r, cy + np.cos(theta) * r * 1.04, np.sin(theta) * np.cos(phi) * r - 0.02)
    rng = np.random.default_rng({'zip': 3, 'rex': 7, 'nova': 11, 'mika': 5, 'juno': 2, 'kiko': 4, 'pip': 9}.get(id, 1))
    if id in ('zip', 'rex'):
        scalp_cap(1.05, 0.39 if id == 'zip' else 0.37, 0.08)
        # spikes: a crown sweeping up and back, smaller ones at the front
        for i in range(48 if id == 'zip' else 54):
            th = rng.uniform(0.15, 1.15); ph = rng.uniform(-2.9, 2.9) if i > 4 else rng.uniform(-0.9, 0.9)
            if abs(ph) < 0.9 and th > 0.9: th = 0.75
            base = on_head(th, ph, 0.22)
            out = norm(base - hp(0, 0.24, -0.03))
            dirv = norm(out + np.array([0, 0.9, -0.55]) * (0.8 if id == 'zip' else 1.0))
            L = rng.uniform(0.11, 0.2) * (1.15 if id == 'rex' else 1.0)
            spike(base, base + dirv * L, rng.uniform(0.032, 0.056))
        for x in (-0.11, -0.04, 0.04, 0.11):
            b = hp(x, 0.43, 0.15); spike(b, b + norm([x * 1.5, 0.55, 0.8]) * 0.11, 0.04)
        if id == 'rex':   # sideburns
            for s in (-1, 1): HR.add(ellipsoid(hp(s * 0.215, 0.27, 0.05), (0.03, 0.08, 0.045)), hair, 0.03)
    elif id == 'nova':
        scalp_cap(1.06, 0.4, 0.06)
        # a choppy cut swept over to one side: long clumps lying on the head
        for i in range(44):
            th = rng.uniform(0.2, 1.4); ph = rng.uniform(-3.0, 3.0)
            base = on_head(th, ph, 0.235)
            sweep = norm(np.array([0.85, -0.25, 0.35]) + norm(base - hp(0, 0.28, -0.02)) * 0.7)
            spike(base, base + sweep * rng.uniform(0.1, 0.17), rng.uniform(0.035, 0.05), 0.008, hair, 0.035)
        for i in range(6):   # the fringe falling over the right brow
            b = hp(-0.12 + i * 0.045, 0.45, 0.13)
            spike(b, b + norm([0.6, -0.55, 0.55]) * (0.12 + i * 0.008), 0.035, 0.007, hair, 0.03)
        for s in (-1, 1):
            spike(hp(s * 0.2, 0.33, 0.05), hp(s * 0.225, 0.17, 0.08), 0.04, 0.01, hair, 0.03)   # side locks
    elif id == 'mika':
        scalp_cap(1.05, 0.39, 0.07)
        for i in range(50):
            th = rng.uniform(0.15, 1.35); ph = rng.uniform(-3.1, 3.1)
            base = on_head(th, ph, 0.225)
            out = norm(base - hp(0, 0.25, -0.03))
            dirv = norm(out + rng.normal(0, 0.35, 3) + np.array([0, 0.2, 0]))
            spike(base, base + dirv * rng.uniform(0.08, 0.14), rng.uniform(0.035, 0.05), 0.008, hair, 0.03)
        # goggles pushed up: strap, frame, a glowing lens
        HR.add(Inter(Shell(ellipsoid(hp(0, 0.39, -0.02), (0.262, 0.07, 0.262)), 0.012), plane_keep(hp(0, 0.39, 0), (0, 1, 0)), plane_keep(hp(0, 0.41, 0), (0, -1, 0))), dark, 0.005)
        HR.add(rbox(hp(0, 0.46, 0.215), (0.14, 0.05, 0.035), 0.03, M=rotx(-0.35)), white, 0.01)
        HR.add(rbox(hp(0, 0.46, 0.245), (0.12, 0.036, 0.012), 0.02, M=rotx(-0.35)), glow, 0.0)
    elif id == 'juno':
        # curls round the back and sides under a cap
        for i in range(46):
            th = rng.uniform(0.8, 1.95); ph = rng.uniform(0.95, 5.33)
            c = on_head(th, ph, 0.232 + rng.uniform(0, 0.025))
            HR.add(sphere(c, rng.uniform(0.048, 0.064)), hair if i % 5 else hair_d, 0.035)
        for i in range(70):   # spirals on the curls
            th = rng.uniform(0.85, 1.95); ph = rng.uniform(0.95, 5.33)
            c = on_head(th, ph, 0.282 + rng.uniform(0, 0.02))
            HR.add(torus(c, 0.016, 0.006, M=frame_from_y(c - hp(0, 0.27, -0.02))), hair_d if i % 3 else hair, 0.008)
        scalp_cap(1.03, 0.38, 0.12)
        # the cap: crown, brim and button
        crown = ellipsoid(hp(0, 0.3, -0.01), (0.255, 0.27, 0.258))
        HR.add(Inter(crown, plane_keep(hp(0, 0.37, 0), (0, 1, 0.18))), hat, 0.0)
        HR.add(ellipsoid(hp(0, 0.375, 0.2), (0.19, 0.014, 0.13), M=rotx(0.12)), hat_d, 0.01)
        HR.add(sphere(hp(0, 0.575, 0.0), 0.025), hat, 0.01)
        for a in range(6):   # seams
            ang = a * np.pi / 3
            HR.paint(Chain([hp(0, 0.575, 0), hp(np.sin(ang) * 0.17, 0.5, np.cos(ang) * 0.17), hp(np.sin(ang) * 0.25, 0.4, np.cos(ang) * 0.25)], [0.006, 0.006, 0.006]), hat_d, only=[hat])
    elif id == 'kiko':
        # ginger tufts under a knitted beanie
        for i in range(40):
            ph = rng.uniform(0.9, 2.9) * rng.choice([-1, 1]); th = rng.uniform(1.15, 1.55)
            base = on_head(th, ph, 0.24)
            dirv = norm(norm(base - hp(0, 0.3, -0.02)) + np.array([0, -0.6, 0]))
            spike(base, base + dirv * rng.uniform(0.05, 0.09), rng.uniform(0.028, 0.038), 0.007, hair, 0.02)
        ribs = lambda x, y, z: -0.0035 * np.cos(np.arctan2(z, x) * 40)
        HR.add(Inter(ellipsoid(hp(0, 0.315, -0.012), (0.258, 0.27, 0.262), disp=ribs), plane_keep(hp(0, 0.36, 0), (0, 1, 0.12))), hat, 0.0)
        HR.add(torus(hp(0, 0.37, -0.005), 0.252, 0.038, M=rotx(0.06), disp=ribs), hat_d, 0.01)
    elif id == 'pip':
        # a few dark locks under the hood
        for x in (-0.08, 0.0, 0.08):
            b = hp(x, 0.44, 0.15); spike(b, b + norm([x, -0.7, 0.6]) * 0.08, 0.035, 0.008, hair, 0.02)
        scalp_cap(1.02, 0.42, 0.2)
        # the fox hood: round, open at the face, cream trim, pointed ears with cream insides
        hood = ellipsoid(hp(0, 0.28, -0.035), (0.298, 0.315, 0.3))
        HR.add(hood, hat, 0.0)
        HR.sub(ellipsoid(hp(0, 0.2, 0.25), (0.19, 0.25, 0.2)), None, 0.03)
        HR.add(Inter(torus(hp(0, 0.21, 0.2), 0.21, 0.03, M=rotx(np.pi / 2 - 0.25), sy=1.0), plane_keep(hp(0, 0.0, 0), (0, 1, 0))), top2, 0.012)
        for s in (-1, 1):
            b = hp(s * 0.15, 0.5, -0.06)
            HR.add(RoundCone(b, b + np.array([s * 0.07, 0.2, -0.02]), 0.085, 0.012), hat, 0.03)
            HR.paint(ellipsoid(b + np.array([s * 0.04, 0.1, 0.06]), (0.045, 0.085, 0.04)), top2, only=[hat])
    else:
        scalp_cap()
    if id == 'zip':
        # the visor: a glowing band round the front of the head, its strap round the back
        def visor(rad, t, lab_):
            ring = Shell(ellcyl(hp(0, 0.3, -0.015), rad, rad + 0.005, 0.048), t)
            HR.add(Inter(ring, plane_keep(hp(0, 0, -0.03), (0, 0, 1))), lab_, 0.004)
        visor(0.252, 0.012, lab('glow', 0.75, 0.15, 0.55))
        HR.add(Inter(Shell(ellcyl(hp(0, 0.31, -0.02), 0.25, 0.255, 0.026), 0.012), plane_keep(hp(0, 0, -0.02), (0, 0, -1))), lab('fixed', rgb=0x2a3b52), 0.004)
        for s in (-1, 1): HR.add(ellipsoid(hp(s * 0.25, 0.3, -0.02), (0.02, 0.05, 0.04)), lab('fixed', rgb=0x2a3b52), 0.005)
    comps.append(HR)
    joins.append(('hair', 'head', 0.014, hp(0, 0.25, 0), 0.5))

    # ---------------- torso and clothes
    tp = lambda x, y, z: T + np.array([x, y, z])
    TO = Component('torso', lambda V: torso_w(V))
    puffy = 1.08 if id == 'mika' else 1.0
    quilt = (lambda x, y, z: -0.012 * (0.5 + 0.5 * np.cos((y) * 2 * np.pi / 0.085))) if id == 'mika' else None
    TO.add(ellipsoid(tp(0, 0.34, 0.005), (0.215 * puffy, 0.19, 0.152 * puffy), disp=quilt), top)
    waist_folds = (lambda x, y, z: 0.0032 * np.sin(x * 38 + y * 9) * np.clip((-y - 0.02) / 0.1, 0, 1) + 0.002 * np.sin(x * 21 - y * 30) * np.clip((-y + 0.02) / 0.1, 0, 1))
    TO.add(ellipsoid(tp(0, 0.14, 0.01), (0.19 * puffy, 0.17, 0.148 * puffy), disp=quilt if quilt else waist_folds), top, 0.08)
    TO.add(ellipsoid(tp(0, 0.37, -0.04), (0.2 * puffy, 0.16, 0.14 * puffy)), top, 0.06)
    for s in (-1, 1):
        TO.add(ellipsoid(tp(s * 0.205, 0.425, 0), (0.095, 0.075, 0.1)), top, 0.05)
    hem_y = 0.0 if id != 'nova' else 0.17
    # collar / neckline
    if id in ('zip', 'nova', 'juno'):
        TO.add(cylinder(tp(0, 0.575, 0.0), 0.118, 0.045, 0.02), top, 0.02)
        TO.sub(cylinder(tp(0, 0.6, 0.01), 0.083, 0.08), None, 0.01)
    elif id == 'mika':
        TO.add(torus(tp(0, 0.565, 0.0), 0.11, 0.05), top, 0.03)
    else:
        TO.add(torus(tp(0, 0.55, 0.0), 0.1, 0.028), top_d, 0.02)   # ribbed neckline
    # hems and waistbands
    if id == 'nova':
        TO.recolor(lambda X, Y, Z: Y < T[1] + 0.15, skin, only=[top])
        TO.add(band(tp(0, 0.17, 0.01), 0.193, 0.15, 0.022, 0.012), top, 0.01)
    elif id in ('rex', 'pip'):
        TO.add(band(tp(0, -0.02, 0.01), 0.192, 0.15, 0.035, 0.014, ribs=60, rib_amp=0.003), top2 if id == 'rex' else top, 0.01)
    else:
        TO.add(band(tp(0, -0.02, 0.01), 0.19, 0.149, 0.03, 0.01), top if id != 'kiko' else top, 0.01)
    # garment details
    if id == 'zip':
        # track jacket: teal front, navy sides; navy back with teal sides; zip; glowing piping and a chevron
        TO.recolor(lambda X, Y, Z: ((Z > 0) & (np.abs(X) > 0.13)) | ((Z <= 0) & (np.abs(X) < 0.125)), top2, only=[top])
        TO.sub(rbox(tp(0, 0.28, 0.16), (0.004, 0.3, 0.04), 0.003), zipper, 0.004)
        for s in (-1, 1):
            TO.paint(Chain([tp(s * 0.13, 0.5, 0.12), tp(s * 0.135, 0.3, 0.16), tp(s * 0.13, 0.05, 0.155)], [0.008, 0.008, 0.008]), glow)
        for y in (0.33, 0.24):
            TO.paint(Chain([tp(-0.075, y + 0.05, -0.2), tp(0, y, -0.2), tp(0.075, y + 0.05, -0.2)], [0.016, 0.016, 0.016]), glow)
    elif id == 'kiko':
        TO.recolor(lambda X, Y, Z: np.abs(X) > 0.175, top2, only=[top])
        TO.paint(Chain([tp(-0.15, 0.36, -0.2), tp(0, 0.2, -0.2), tp(0.15, 0.36, -0.2)], [0.022, 0.022, 0.022]), top2)
    elif id == 'nova':
        TO.sub(rbox(tp(0, 0.37, 0.16), (0.004, 0.2, 0.04), 0.003), zipper, 0.004)
        for s in (-1, 1):
            TO.paint(Chain([tp(s * 0.07, 0.53, 0.11), tp(s * 0.15, 0.42, 0.15), tp(s * 0.17, 0.24, 0.14)], [0.007, 0.007, 0.007]), glow)
        TO.paint(Chain([tp(-0.17, 0.4, -0.12), tp(0, 0.32, -0.2), tp(0.17, 0.4, -0.12)], [0.007, 0.007, 0.007]), glow)
    elif id in ('rex', 'pip'):
        # hoodie: kangaroo pocket, drawstrings, the hood lying on the back
        TO.add(rbox(tp(0, 0.09, 0.14), (0.13, 0.065, 0.02), 0.02, M=rotx(-0.15)), top_d if id == 'rex' else top2, 0.012)
        TO.sub(rbox(tp(0, 0.13, 0.163), (0.1, 0.004, 0.02), 0.003, M=rotx(-0.15)), top_d, 0.003)
        if id == 'pip': TO.recolor(lambda X, Y, Z: (Z > 0.05) & (np.abs(X) < 0.1) & (Y > T[1] + 0.05), top2, only=[top])
        TO.add(ellipsoid(tp(0, 0.5, -0.135), (0.16, 0.09, 0.09)), top, 0.05)
        TO.sub(ellipsoid(tp(0, 0.52, -0.1), (0.1, 0.05, 0.05)), top_d, 0.02)
        for s in (-1, 1):
            TO.add(Chain([tp(s * 0.04, 0.52, 0.12), tp(s * 0.045, 0.42, 0.16), tp(s * 0.04, 0.33, 0.165)], [0.008, 0.008, 0.01]), white, 0.004)
    elif id == 'juno':
        # long-sleeve top under a utility vest with pockets
        for e in (ellipsoid(tp(0, 0.34, 0.005), (0.226, 0.19, 0.162)), ellipsoid(tp(0, 0.14, 0.01), (0.2, 0.17, 0.158))):
            TO.add(Inter(e, plane_keep(tp(0, 0.06, 0), (0, 1, 0)), plane_keep(tp(0, 0.52, 0), (0, -1, 0))), top2, 0.03)
        TO.recolor(lambda X, Y, Z: (Z > 0.1) & (np.abs(X) < 0.035), top, only=[top2])
        for x, y in ((-0.11, 0.33), (0.11, 0.33), (-0.12, 0.15), (0.12, 0.15)):
            TO.add(rbox(tp(x, y, 0.155), (0.045, 0.04, 0.018), 0.012), top2_d, 0.008)
            TO.add(rbox(tp(x, y + 0.035, 0.168), (0.047, 0.012, 0.012), 0.006), top2, 0.004)
    elif id == 'mika':
        TO.sub(rbox(tp(0, 0.28, 0.17), (0.004, 0.3, 0.05), 0.003), lab('top2', 1.0, 0.3), 0.004)
    # crossbody strap and bag
    if id in ('zip', 'kiko', 'juno'):
        sc = navy if id != 'juno' else lab('fixed', rgb=0x5a3a20, rough=0.7)
        strap = [tp(0.21, 0.5, 0.06), tp(0.1, 0.42, 0.165), tp(-0.08, 0.24, 0.175), tp(-0.21, 0.04, 0.14), tp(-0.25, -0.04, 0.03)]
        back = [tp(-0.25, -0.04, 0.03), tp(-0.2, 0.05, -0.12), tp(-0.04, 0.27, -0.175), tp(0.13, 0.43, -0.135), tp(0.21, 0.5, 0.06)]
        TO.add(Chain(strap, [0.015] * 5), sc, 0.006); TO.add(Chain(back, [0.015] * 5), sc, 0.006)
        if id == 'zip':
            TO.add(rbox(tp(-0.27, -0.09, 0.05), (0.055, 0.1, 0.13), 0.035), navy, 0.01)
            TO.add(rbox(tp(-0.275, -0.035, 0.05), (0.06, 0.05, 0.134), 0.03), lab('fixed', rgb=0x1c2244), 0.006)
        elif id == 'kiko':
            TO.add(rbox(tp(-0.25, -0.05, 0.1), (0.04, 0.05, 0.06), 0.025), top2, 0.008)
    if id == 'rex':
        # the scarf: wound round the neck, a front end hanging down, a tail streaming behind (its own bone)
        stripes = lambda X, Y, Z: (np.floor((Y * 20) + (np.arctan2(Z - T[2], X) * 2.5)) % 2) == 0
        TO.add(torus(tp(0, 0.57, 0.01), 0.125, 0.058, M=rotx(-0.15)), top, 0.02)
        TO.add(rbox(tp(0.05, 0.4, 0.17), (0.055, 0.12, 0.02), 0.015, M=rotx(0.12) @ rotz(0.08)), top, 0.02)
        TO.recolor(lambda X, Y, Z: stripes(X, Y, Z) & (Y > T[1] + 0.25) & ((np.abs(X) < 0.12) & (Z > 0.12) | (Y > T[1] + 0.51)), top2, only=[top])
        extra['scarf'] = ('chest', (0.07, 0.30, -0.15))
        SC = Component('scarf', lambda V: rigid(V, 'scarf'))
        sp = T + np.array([0.07, 0.56, -0.15])
        SC.add(Chain([sp, sp + np.array([0.01, -0.12, -0.05]), sp + np.array([0.03, -0.28, -0.07]), sp + np.array([0.04, -0.42, -0.06])], [0.045, 0.042, 0.04, 0.036]), top, 0.02)
        SC.recolor(lambda X, Y, Z: (np.floor(Y * 18) % 2) == 0, top2, only=[top])
        end = sp + np.array([0.04, -0.42, -0.06])
        for k in range(7):
            fx = -0.03 + k * 0.01
            SC.add(capsule(end + np.array([fx, -0.02, 0]), end + np.array([fx * 1.3, -0.07, 0.005 * (k % 2)]), 0.0045), top2 if k % 2 else top, 0.003)
        fr = T + np.array([0.05, 0.27, 0.165])
        for k in range(6):
            fx = -0.025 + k * 0.01
            TO.add(capsule(fr + np.array([fx, 0.0, 0]), fr + np.array([fx * 1.2, -0.05, 0.004]), 0.0045), top2 if k % 2 else top, 0.003)
        comps.append(SC)
        wobble.append(['scarf', 'x', 0.4, 1.5, 55, 4, 'stream'])
    # seams: side seams and shoulder seams, stitched in a darker thread
    cloth = [top, top2, top_d, top_l]
    TO.recolor(lambda X, Y, Z: (np.abs(Z - T[2]) < 0.0035) & (np.abs(X) > 0.1) & dashed(Y + np.abs(X)), top_d, only=cloth)
    if id in ('zip', 'nova', 'mika'):
        # zipper teeth either side of the zip and a pull tab at the top
        ztop = 0.55 if id != 'nova' else 0.56; zbot = -0.01 if id != 'nova' else 0.18
        TO.recolor(lambda X, Y, Z: (np.abs(X) > 0.0035) & (np.abs(X) < 0.0095) & (Z > T[2] + 0.1) & (Y > T[1] + zbot) & (Y < T[1] + ztop) & (np.floor((Y - T[1]) * 170 + (X > 0) * 0.5) % 2 == 0), lab('fixed', rgb=0xb8bcc6, rough=0.25), only=cloth + [zipper])
        zp = onto(TO, tp(0, 0.5, 0.0), (0, 0, 1), 0.002)
        TO.add(rbox(zp + np.array([0, -0.022, 0.006]), (0.009, 0.02, 0.004), 0.003, M=rotx(0.25)), lab('fixed', rgb=0xc8ccd4, rough=0.2), 0.002)
    if id == 'zip':
        # a lightning bolt emblem on the left chest
        bolt = [(-0.07, 0.44), (-0.095, 0.39), (-0.075, 0.39), (-0.1, 0.33)]
        pts = [onto(TO, tp(bx, by, 0), (0, 0, 1), 0.0) for bx, by in bolt]
        TO.paint(Chain(pts, [0.007] * 4), glow)
    if id in ('rex', 'pip'):
        for sx in (-1, 1):
            e = tp(sx * 0.04, 0.33, 0.165)
            TO.add(cylinder(e + np.array([0, -0.014, 0.003]), 0.011, 0.012, 0.003), lab('fixed', rgb=0xc8ccd4, rough=0.2), 0.002)   # aglets
        TO.recolor(lambda X, Y, Z: (np.abs(Y - (T[1] + 0.15)) < 0.003) & (np.abs(X) < 0.12) & (Z > T[2] + 0.12) & dashed(X, 0.012), top_l, only=cloth)   # pocket stitching
    if id == 'juno':
        for x, y in ((-0.11, 0.33), (0.11, 0.33), (-0.12, 0.15), (0.12, 0.15)):
            TO.add(sphere(tp(x, y + 0.035, 0.18), 0.0065), lab('fixed', rgb=0xd8b46a, rough=0.2), 0.002)   # snaps
    comps.append(TO)
    joins.append(('torso', 'neck', 0.03, tp(0, 0.56, 0), 0.1))

    # hips (trouser seat and waistband)
    HI = Component('hips', lambda V: hips_w(V))
    HI.add(ellipsoid(HP + np.array([0, 0.0, -0.005]), (0.2, 0.15, 0.152)), pants)
    HI.add(band(HP + np.array([0, 0.085, 0.0]), 0.186, 0.142, 0.025, 0.008), pants_d if id != 'juno' else lab('fixed', rgb=0x5a3a20), 0.008)
    if id == 'juno':
        HI.add(rbox(HP + np.array([-0.17, 0.0, 0.1]), (0.06, 0.06, 0.04), 0.02), lab('fixed', rgb=0x7a5230), 0.01)   # hip bag
        HI.add(cylinder(HP + np.array([-0.17, 0.08, 0.1]), 0.022, 0.05, 0.01), lab('fixed', rgb=0xf0e6d0), 0.0)   # rolled map
    for sx in (-1, 1):
        bp = onto(HI, HP + np.array([sx * 0.085, -0.035, 0]), (0, 0, -1), 0.0)
        HI.add(rbox(bp + np.array([0, 0, -0.002]), (0.05, 0.055, 0.006), 0.006, M=rotx(0.25)), pants_d, 0.006)
        HI.paint(rbox(bp + np.array([0, 0.045, -0.006]), (0.048, 0.0035, 0.01), 0.002, M=rotx(0.25)), pants)
    comps.append(HI)

    # ---------------- arms (sleeves down to the wrist) and hands (fine parts)
    for s, side in ((-1, 'L'), (1, 'R')):
        S = J['shoulder' + side]; d = D['arm' + side]
        E = S + 0.27 * d; Wr = E + 0.2 * d
        inward = -s * np.array([np.cos(s * A_ARM), np.sin(s * A_ARM), 0])
        A = Component('arm' + side, (lambda S, d, side: lambda V: chain_w(V, S, d, ['chest', 'shoulder' + side, 'elbow' + side, 'wrist' + side], [0.0, 0.27, 0.47], [0.09, 0.07, 0.035]))(S, d, side))
        short = id == 'kiko'
        bare_fore = id in ('kiko', 'nova')
        folds = lambda t, ang: 0.004 * np.sin(ang * 3 + t * 30) * smoothstep(0.65, 0.95, t)
        A.add(RoundCone(S - 0.03 * d, E, 0.09 * (1.06 if id == 'mika' else 1), 0.077 * (1.08 if id == 'mika' else 1), disp=None if short else folds), skin if short else top)
        A.add(RoundCone(E, Wr, 0.074 * (1.08 if id == 'mika' else 1), 0.06, disp=None if bare_fore else lambda t, ang: 0.003 * np.sin(ang * 2 + t * 22) * smoothstep(0.7, 1.0, t)), skin if bare_fore else top, 0.03)
        if short:
            A.add(RoundCone(S - 0.03 * d, S + 0.13 * d, 0.104, 0.098), top, 0.02)
            A.add(torus(S + 0.125 * d, 0.094, 0.014, M=frame_from_y(d)), top2, 0.008)
            A.add(RoundCone(E - 0.045 * d, E + 0.055 * d, 0.083, 0.08), navy, 0.012)   # elbow guard
            A.add(RoundCone(Wr - 0.07 * d, Wr + 0.0 * d, 0.065, 0.064), navy, 0.01)    # wrist guard
        elif id == 'nova':
            # taped forearm, pink and white
            tape = RoundCone(E + 0.06 * d, Wr + 0.01 * d, 0.071, 0.064)
            A.add(tape, white, 0.01)
            A.recolor((lambda E, d: lambda X, Y, Z: (np.floor(((X - E[0]) * d[0] + (Y - E[1]) * d[1] + (Z - E[2]) * d[2] + (Z - E[2]) * 0.6) * 38) % 2) == 0)(E, d), lab('fixed', rgb=0xff8ad8, rough=0.6), only=[white])
            A.add(RoundCone(S - 0.03 * d, E + 0.02 * d, 0.092, 0.079), top, 0.01)   # sleeve ends at the elbow
            A.paint(Chain([S + 0.08 * inward * -1 + 0.0 * d, S + 0.12 * d - 0.088 * inward, E - 0.07 * inward], [0.007, 0.007, 0.007]), glow)
        else:
            cuffl = top2 if id in ('zip', 'rex') else top_d
            A.add(torus(Wr - 0.025 * d, 0.058, 0.016, M=frame_from_y(d)), cuffl, 0.01)
            if id == 'zip':
                A.paint(Chain([S + 0.03 * d - 0.09 * inward, E - 0.078 * inward, Wr - 0.04 * d - 0.062 * inward], [0.012, 0.012, 0.012]), top2)
                A.paint(Chain([S + 0.03 * d + 0.0 * inward + 0.09 * fw, E + 0.076 * fw, Wr - 0.04 * d + 0.06 * fw], [0.006, 0.006, 0.006]), glow)
        A.recolor((lambda S, d, inward: lambda X, Y, Z: (np.abs(Z - S[2]) < 0.0035) & (((X - S[0]) * inward[0] + (Y - S[1]) * inward[1]) > 0.02) & dashed((X - S[0]) * d[0] + (Y - S[1]) * d[1]))(S, d, inward), top_d, only=[top, top2])
        if not short:
            A.add(RoundCone(E - 0.04 * d, E + 0.05 * d, 0.079, 0.075, disp=lambda t, ang: 0.0045 * np.sin(ang * 4 + t * 9) - 0.002), top, 0.02)   # bunched cloth at the elbow
        comps.append(A)
        joins.append(('arm' + side, 'torso', 0.06, S + 0.02 * d, 0.13))
        # the hand: palm, four fingers in two joints, a thumb. Three poses (relaxed, open, fist), each its
        # own fine part on the wrist bone; the game shows one at a time.
        glove = {'zip': navy, 'kiko': dark, 'nova': white, 'rex': dark, 'juno': lab('fixed', rgb=0x1e5a5f), 'mika': lab('fixed', rgb=0x2a3256), 'pip': dark}.get(id, dark)
        full_glove = id in ('mika',)
        nail = lab('skin', (1.12, 1.02, 1.0), 0.25)
        M_h = np.stack([norm(np.cross(d, fw)), d, fw], 1)
        Pc = Wr + 0.055 * d
        for pose in range(3):
            HC = Component('hand' + side + ('' if pose == 0 else str(pose)), None)
            HC.add(RoundCone(Wr - 0.04 * d, Wr + 0.01 * d, 0.056, 0.05), glove, 0.0)
            HC.add(ellipsoid(Pc, (0.03, 0.055, 0.05), M=M_h), glove, 0.02)
            a1, a2 = ((0.4, 1.1), (0.1, 0.22), (1.4, 2.6))[pose]
            spread = (1.0, 1.15, 0.95)[pose]
            tips = []
            for i, off in enumerate((0.034, 0.012, -0.011, -0.032)):
                L1 = 0.036 * (0.85 if i == 3 else 1.0); L2 = 0.03 * (0.85 if i == 3 else 1.0)
                k0 = Pc + d * 0.045 + fw * off * spread - inward * 0.004
                splay = fw * off * (1.6 if pose == 1 else 0.0)
                d1 = norm(d * np.cos(a1) + inward * np.sin(a1) + splay); d2 = norm(d * np.cos(a2) + inward * np.sin(a2) + splay)
                k1 = k0 + d1 * L1; k2 = k1 + d2 * L2
                HC.add(RoundCone(k0, k1, 0.0125, 0.0115), glove, 0.006)
                HC.add(RoundCone(k1, k2, 0.0115, 0.0095), glove if full_glove else skin, 0.005)
                HC.add(sphere(k0 - inward * 0.011, 0.0105), glove, 0.006)                                      # knuckle
                tips.append((k2, d2))
            t0 = Pc + fw * 0.038 + inward * 0.014 - d * 0.012
            if pose == 0: td1, td2 = norm(d * 0.45 + fw * 0.6 + inward * 0.5), norm(d * 0.7 + fw * 0.2 + inward * 0.6)
            elif pose == 1: td1, td2 = norm(d * 0.3 + fw * 0.9 + inward * 0.2), norm(d * 0.6 + fw * 0.7 + inward * 0.1)
            else: td1, td2 = norm(d * 0.25 + fw * 0.3 + inward * 0.9), norm(-fw * 0.8 + d * 0.35 + inward * 0.35)
            t1 = t0 + td1 * 0.04
            t2 = t1 + td2 * 0.028
            HC.add(RoundCone(t0, t1, 0.016, 0.0135), glove, 0.008)
            HC.add(RoundCone(t1, t2, 0.0135, 0.011), glove if full_glove else skin, 0.005)
            if not full_glove:
                for k2, d2 in tips:
                    bk = norm(-inward - d2 * np.dot(-inward, d2))
                    HC.paint(ellipsoid(k2 - d2 * 0.007 + bk * 0.009, (0.0075, 0.0085, 0.0075)), nail)          # fingernail
                bk = norm(-inward - td2 * np.dot(-inward, td2))
                HC.paint(ellipsoid(t2 - td2 * 0.007 + bk * 0.01, (0.008, 0.009, 0.008)), nail)
            HC.add(rbox(Wr + 0.005 * d - inward * 0.05, (0.006, 0.016, 0.035), 0.004, M=M_h), lab('fixed', rgb=0x3a3f52, rough=0.6), 0.003)   # wrist strap
            fine.append(dict(name=HC.name, comp=HC, bone='wrist' + side, h=0.0009, tris=80000, hand=[side, pose]))

    # ---------------- legs (trousers down to a gathered cuff) and shoes (fine parts)
    for s, side in ((-1, 'L'), (1, 'R')):
        Hj = J['hip' + side]; dl = D['leg' + side]
        K = Hj + 0.38 * dl; Aj = K + 0.36 * dl
        LG = Component('leg' + side, (lambda Hj, dl, side: lambda V: chain_w(V, Hj, dl, ['hips', 'hip' + side, 'knee' + side, 'ankle' + side], [0.0, 0.38, 0.74], [0.1, 0.08, 0.05]))(Hj, dl, side))
        bag = 1.0 if id != 'mika' else 1.05
        wr = lambda t, ang: 0.006 * np.sin(ang * 2.5 + t * 26) * smoothstep(0.55, 1.0, t)
        LG.add(RoundCone(Hj + 0.04 * up, K, 0.122 * bag, 0.103 * bag), pants)
        LG.add(RoundCone(K, Aj - 0.035 * dl, 0.104 * bag, 0.09 * bag, disp=wr), pants, 0.04)
        LG.add(RoundCone(Aj - 0.07 * dl, Aj + 0.005 * dl, 0.083, 0.078, disp=lambda t, ang: -0.003 * (0.5 + 0.5 * np.cos(ang * 18))), pants_d, 0.02)   # gathered cuff
        # cargo pocket with a flap on the outside of the thigh
        out = np.array([s * 1.0, 0, 0])
        pc = Hj + dl * 0.22 + out * 0.112
        LG.add(rbox(pc, (0.018, 0.07, 0.055), 0.014, M=frame_from_y(dl, (1, 0, 0))), pants_d, 0.01)
        LG.add(rbox(pc + dl * -0.06 + out * 0.006, (0.018, 0.016, 0.058), 0.008, M=frame_from_y(dl, (1, 0, 0))), pants, 0.006)
        if id == 'kiko':
            LG.add(ellipsoid(K + fw * 0.075 + dl * 0.01, (0.078, 0.085, 0.05)), navy, 0.02)
            LG.add(torus(K + fw * 0.112 + dl * 0.01, 0.062, 0.011, M=rotx(np.pi / 2)), top, 0.004)
        if id == 'mika':
            LG.add(ellipsoid(K + fw * 0.07, (0.08, 0.085, 0.045)), pants_d, 0.03)
        if id in ('nova', 'pip'):
            LG.paint(Chain([Hj + out * 0.12, K + out * 0.1, Aj + out * 0.088 - dl * 0.05], [0.009, 0.009, 0.009]), glow if id == 'nova' else top2)
        LG.recolor((lambda Hj: lambda X, Y, Z: (np.abs(Z - Hj[2]) < 0.0035) & dashed(Y))(Hj), pants_d, only=[pants])
        LG.add(RoundCone(K - 0.05 * dl, K + 0.06 * dl, 0.1 * bag, 0.098 * bag, disp=lambda t, ang: 0.004 * np.sin(ang * 3 + t * 14) - 0.003), pants, 0.025)   # knee wrinkles
        comps.append(LG)
        joins.append(('leg' + side, 'hips', 0.06, Hj + 0.02 * up, 0.17))
        # the shoe
        SH = Component('shoe' + side, None)
        ap = lambda x, y, z: Aj + np.array([x * 1.1, y * 1.05, z * 1.12 + 0.01])
        boot = id == 'mika'
        SH.add(rbox(ap(0, -0.052, 0.045), (0.098, 0.022, 0.178), 0.02), lab('sole', 0.8, 0.8), 0.0)   # outsole
        SH.add(rbox(ap(0, -0.024, 0.045), (0.103, 0.026, 0.183), 0.024), sole, 0.01)                   # chunky midsole
        if boot:
            SH.add(ellipsoid(ap(0, 0.03, 0.045), (0.098, 0.09, 0.16)), shoes, 0.03)
            SH.add(RoundCone(ap(0, 0.02, -0.01), ap(0, 0.16, -0.015), 0.09, 0.088), shoes, 0.03)
            SH.add(torus(ap(0, 0.16, -0.015), 0.088, 0.02), lab('fixed', rgb=0xe8eef6, rough=0.9), 0.01)
            for y in (0.04, 0.1): SH.add(Inter(Shell(ellcyl(ap(0, y, 0.0), 0.096, 0.12, 0.012), 0.006), plane_keep(ap(0, 0, -0.05), (0, 0, 1))), top2 if False else sole, 0.004)
        else:
            SH.add(ellipsoid(ap(0, 0.012, 0.045), (0.094, 0.072, 0.162)), shoes, 0.02)
            SH.add(ellipsoid(ap(0, 0.055, -0.035), (0.084, 0.06, 0.085)), shoes, 0.03)        # ankle collar
            SH.sub(ellipsoid(ap(0, 0.11, -0.03), (0.07, 0.04, 0.07)), dark, 0.01)              # opening
            SH.add(ellipsoid(ap(0, -0.008, 0.15), (0.088, 0.05, 0.075)), shoes_d, 0.015)        # toe box
            SH.add(rbox(ap(0, 0.078, 0.065), (0.042, 0.01, 0.055), 0.008, M=rotx(-0.55)), shoes, 0.006)   # tongue
            for i in range(4):   # laces
                z = 0.03 + i * 0.026
                SH.add(capsule(ap(-0.036, 0.062 - i * 0.012, z), ap(0.036, 0.062 - i * 0.012, z), 0.0065), white, 0.003)
            SH.add(rbox(ap(0, 0.06, -0.12), (0.03, 0.04, 0.014), 0.01), sole, 0.008)            # heel tab
            stripe = {'zip': lab('fixed', rgb=0x3ff6ff, emis=0.4), 'rex': lab('fixed', rgb=0xffc928), 'nova': glow, 'kiko': white, 'juno': lab('top', 1.0), 'pip': lab('sole', 1.0)}.get(id, white)
            for sx in (-1, 1):
                SH.paint(Chain([ap(sx * 0.098, -0.004, 0.13), ap(sx * 0.1, 0.03, 0.04), ap(sx * 0.096, 0.0, -0.06)], [0.012, 0.012, 0.012]), stripe, only=[shoes, shoes_d])
        osol = lab('sole', 0.62, 0.85); metal = lab('fixed', rgb=0xc0c6d0, rough=0.25)
        for i in range(14):                                                                         # tread
            z = -0.12 + i * 0.025
            SH.sub(rbox(ap(0, -0.074, z), (0.095, 0.0045, 0.005), 0.002, M=roty(0.25 if i % 2 else -0.25)), osol, 0.0015)
        for sx in (-1, 1):                                                                          # midsole grooves
            for y in (-0.022, -0.036):
                SH.sub(rbox(ap(sx * 0.0936, y, 0.045), (0.004, 0.0028, 0.15), 0.002), lab('sole', 0.85, 0.5), 0.0015)
        if not boot:
            for i in range(4):                                                                      # eyelets
                z = 0.03 + i * 0.026
                for sx in (-1, 1): SH.add(torus(ap(sx * 0.04, 0.064 - i * 0.012, z), 0.0075, 0.0026, M=rotx(-0.55)), metal, 0.001)
            for sx in (-1, 1):                                                                      # lace ends
                SH.add(Chain([ap(sx * 0.02, 0.068, 0.03), ap(sx * 0.045, 0.075, 0.01), ap(sx * 0.07, 0.05, 0.0), ap(sx * 0.082, 0.02, 0.008)], [0.006, 0.0058, 0.0055, 0.005]), white, 0.002)
                SH.add(cylinder(ap(sx * 0.083, 0.012, 0.009), 0.0058, 0.008, 0.002), metal, 0.001)
            SH.add(torus(ap(0, 0.105, -0.118), 0.018, 0.0055, M=rotz(np.pi / 2)), sole, 0.002)         # heel pull loop
            SH.recolor((lambda Aj: lambda X, Y, Z: (np.abs(Y - Aj[1]) < 0.0028) & dashed(np.arctan2(Z - Aj[2], X - Aj[0]) * 0.1, 0.0016))(Aj), shoes_d, only=[shoes])   # stitching
            SH.recolor((lambda Aj: lambda X, Y, Z: (Z > Aj[2] + 0.13) & (np.sin(X * 520) * np.sin(Z * 520) > 0.75))(Aj), lab('shoes', 0.7, 0.6), only=[shoes_d])   # toe perforations
        else:
            for y in (0.04, 0.1):
                SH.add(rbox(ap(0.098, y, -0.02), (0.006, 0.013, 0.018), 0.003), metal, 0.002)              # buckles
        fine.append(dict(name='shoe' + side, comp=SH, bone='ankle' + side, h=0.001, tris=120000))

    # ---------------- Pip's two fox tails (their own bones)
    if id == 'pip':
        for s, nm in ((-1, 'tailL'), (1, 'tailR')):
            base = HP + np.array([s * 0.09, -0.02, -0.13])
            extra[nm] = ('hips', (s * 0.09, -0.02, -0.13))
            TL = Component(nm, (lambda nm: lambda V: rigid(V, nm))(nm))
            pts = [base + np.array([s * 0.0, 0, 0]), base + np.array([s * 0.06, 0.02, -0.12]), base + np.array([s * 0.13, 0.07, -0.24]), base + np.array([s * 0.18, 0.16, -0.32]), base + np.array([s * 0.2, 0.26, -0.35])]
            rs = [0.045, 0.085, 0.1, 0.085, 0.03]
            for i in range(len(pts) - 1):
                TL.add(RoundCone(pts[i], pts[i + 1], rs[i], rs[i + 1], disp=lambda t, ang: 0.0035 * np.cos(ang * 13 + t * 1.5) + 0.0012 * np.cos(ang * 29 - t * 2)), hat, 0.04)
            tip = pts[-1]
            TL.recolor((lambda tip: lambda X, Y, Z: (X - tip[0]) ** 2 + (Y - tip[1]) ** 2 + (Z - tip[2]) ** 2 < 0.1 ** 2)(tip), top2, only=[hat])
            comps.append(TL)
            wobble.append([nm, 'y', s * 0.25, 0.8, 50, 4, 'stream'])

    # ---------------- skin weights
    def rigid(V, b): return {b: np.ones(len(V))}
    def blend_y(V, b0, b1, y0, y1):
        w = smoothstep(y0, y1, V[:, 1]); return {b0: 1 - w, b1: w}
    def chain_w(V, start, dirv, bones, joints, widths):
        W = chain_weights(V, start, dirv, bones, joints, widths)
        return {b: W[:, i] for i, b in enumerate(bones)}
    def torso_w(V):
        w_h = 1 - smoothstep(T[1] - 0.07, T[1] + 0.06, V[:, 1])
        out = {'torso': 1 - w_h, 'hips': w_h}
        # near the shoulders the cloth follows the arm a little
        for side in 'LR':
            S = J['shoulder' + side]
            r = np.linalg.norm(V - S, axis=1)
            w = 0.45 * np.clip(1 - r / 0.11, 0, 1) ** 2
            out['shoulder' + side] = w
            out['torso'] = out['torso'] * (1 - w); out['hips'] = out['hips'] * (1 - w)
        out = spine_split(out, V, T)
        if bag_box is not None: out = to_bone(out, V, 'bag', box_w(V, *bag_box))
        return out
    def hips_w(V):
        sx = smoothstep(-0.03, 0.03, V[:, 0])
        out = {'hips': np.zeros(len(V))}
        for side, f in (('L', 1 - sx), ('R', sx)):
            W = chain_weights(V, J['hip' + side], D['leg' + side], ['hips', 'hip' + side], [0.0], [0.12])
            out['hips'] += W[:, 0] * f; out['hip' + side] = W[:, 1] * f
        if id == 'juno': out = to_bone(out, V, 'bag', box_w(V, HP + np.array([-0.17, 0.035, 0.1]), (0.075, 0.1, 0.06)))
        return out

    # Byte is a robot: replace everything above
    if id == 'byte':
        return build_byte(lab, J, D)
    return dict(labels=lab.t, comps=comps, joins=joins, fine=fine, extra=extra, wobble=wobble)


def build_byte(lab, J, D):
    T = J['torso']; Hd = J['head']; HP = J['hips']
    up = np.array([0, 1.0, 0]); fw = np.array([0, 0, 1.0])
    g1 = lab('skin', 1.0, 0.3); g1d = lab('skin', 0.82, 0.35); g2 = lab('shoes', 1.0, 0.32); g3 = lab('pants', 1.0, 0.4)
    glow = lab('glow', 1.0, 0.25, 1.0); scr = lab('fixed', rgb=0x0c1018, rough=0.1); dark = lab('fixed', rgb=0x22262f, rough=0.5)
    comps, joins, fine, extra = [], [], [], {}
    def rigid(b): return lambda V: {b: np.ones(len(V))}
    hp = lambda x, y, z: Hd + np.array([x, y, z])
    def head_w(V):
        w = smoothstep(Hd[1] + 0.47, Hd[1] + 0.62, V[:, 1]) * (np.abs(V[:, 0] - 0.12) < 0.06) * (np.abs(V[:, 2] - Hd[2]) < 0.06)
        return {'head': 1 - w, 'antenna': w}
    extra['antenna'] = ('head', (0.12, 0.47, 0.0))
    H = Component('head', head_w)
    H.add(rbox(hp(0, 0.27, 0), (0.25, 0.21, 0.21), 0.1), g1)
    H.sub(rbox(hp(0, 0.27, 0.215), (0.2, 0.14, 0.03), 0.06), scr, 0.01)
    H.add(rbox(hp(0, 0.27, 0.19), (0.19, 0.13, 0.02), 0.05), scr, 0.0)
    for s in (-1, 1):
        H.add(cylinder(hp(s * 0.255, 0.27, 0), 0.085, 0.035, 0.012, M=rotz(np.pi / 2)), g2, 0.01)
        H.add(torus(hp(s * 0.293, 0.27, 0), 0.05, 0.01, M=rotz(np.pi / 2)), glow, 0.002)
    pts = [hp(0.12 + np.cos(t * 30) * 0.018, 0.47 + t * 0.2, np.sin(t * 30) * 0.018) for t in np.linspace(0, 1, 40)]
    H.add(Chain(pts, [0.0075] * 40), g2, 0.0)
    H.add(sphere(hp(0.12, 0.7, 0), 0.035), glow)
    H.add(rbox(hp(0, 0.27, -0.215), (0.12, 0.08, 0.02), 0.015), g1d, 0.01)   # vents at the back
    for i in range(4): H.sub(rbox(hp(0, 0.24 + i * 0.022, -0.235), (0.09, 0.005, 0.02), 0.003), dark, 0.002)
    bolt = lab('fixed', rgb=0x9aa3b4, rough=0.22)
    for x in (-0.205, 0.205):                                                    # screws round the visor
        for y in (0.15, 0.39):
            H.add(cylinder(hp(x, y, 0.2), 0.011, 0.012, 0.003, M=rotx(np.pi / 2)), bolt, 0.002)
            H.sub(rbox(hp(x, y, 0.213), (0.008, 0.0017, 0.004), 0.0008), dark, 0.0)
    H.sub(Inter(Shell(rbox(hp(0, 0.27, 0), (0.25, 0.21, 0.21), 0.1), 0.0025), lambda X, Y, Z: np.abs(Y - (Hd[1] + 0.43)) - 0.0035), dark, 0.001)   # panel seam
    H.sub(Inter(Shell(rbox(hp(0, 0.27, 0), (0.25, 0.21, 0.21), 0.1), 0.0025), lambda X, Y, Z: np.abs(Z - (Hd[2] - 0.1)) - 0.0035), dark, 0.001)
    for s in (-1, 1):
        for k in range(8):                                                       # ear grille
            a = k * np.pi / 4
            H.sub(rbox(hp(s * 0.293, 0.27 + np.sin(a) * 0.03, np.cos(a) * 0.03), (0.02, 0.004, 0.004), 0.002), dark, 0.001)
    comps.append(H)
    N = Component('neck', lambda V: {'chest': 1 - (w := np.clip((V[:, 1] - Hd[1] + 0.1) / 0.12, 0, 1)), 'head': w})
    N.add(cylinder(hp(0, -0.05, 0), 0.075, 0.08, 0.01), g2); comps.append(N)
    tp = lambda x, y, z: T + np.array([x, y, z])
    TO = Component('torso', lambda V: spine_split({'torso': 1 - (w := 1 - np.clip((V[:, 1] - T[1] + 0.07) / 0.13, 0, 1)), 'hips': w}, V, T))
    TO.add(rbox(tp(0, 0.28, 0), (0.23, 0.24, 0.16), 0.09), g1)
    TO.add(rbox(tp(0, 0.3, 0.155), (0.15, 0.11, 0.02), 0.035), g2, 0.01)
    TO.add(torus(tp(0, 0.3, 0.18), 0.055, 0.014, M=rotx(np.pi / 2)), glow)
    for y in (0.08, 0.46): TO.paint(Inter(Shell(ellcyl(tp(0, y, 0), 0.24, 0.17, 0.008), 0.03), lambda X, Y, Z: X * 0 - 1), glow)
    TO.add(Chain([tp(0.2, 0.5, 0.12), tp(0.0, 0.3, 0.175), tp(-0.2, 0.06, 0.15)], [0.016] * 3), dark, 0.006)
    TO.add(rbox(tp(-0.22, 0.02, 0.1), (0.05, 0.05, 0.05), 0.02), dark, 0.01)
    for s in (-1, 1): TO.add(sphere(tp(s * 0.24, 0.43, 0), 0.1), g2, 0.03)
    for i in range(5): TO.sub(rbox(tp(0, 0.18 + i * 0.03, -0.16), (0.12, 0.006, 0.03), 0.004), dark, 0.002)   # back vents
    for x in (-0.13, 0.13):
        for y in (0.21, 0.39):
            TO.add(cylinder(tp(x, y, 0.175), 0.009, 0.01, 0.003, M=rotx(np.pi / 2)), bolt, 0.002)
    TO.sub(Inter(Shell(rbox(tp(0, 0.28, 0), (0.23, 0.24, 0.16), 0.09), 0.0025), lambda X, Y, Z: np.abs(X) - 0.0035), dark, 0.001)   # centre seam
    for k in range(6): TO.add(sphere(tp(-0.12 + k * 0.048, 0.06, 0.162), 0.007), glow, 0.0)   # status lights
    comps.append(TO)
    HI = Component('hips', lambda V: {'hips': np.ones(len(V))})
    HI.add(rbox(HP + np.array([0, 0.0, 0]), (0.18, 0.1, 0.13), 0.06), g3)
    comps.append(HI)
    for s, side in ((-1, 'L'), (1, 'R')):
        S = J['shoulder' + side]; d = D['arm' + side]; E = S + 0.27 * d; Wr = E + 0.2 * d
        A = Component('arm' + side, (lambda S, d, side: lambda V: {b: w for b, w in zip(['chest', 'shoulder' + side, 'elbow' + side, 'wrist' + side], (lambda W: [W[:, 0], W[:, 1], W[:, 2], W[:, 3]])(__import__('rig').chain_weights(V, S, d, ['chest', 'shoulder' + side, 'elbow' + side, 'wrist' + side], [0.0, 0.27, 0.47], [0.06, 0.06, 0.03])))})(S, d, side))
        A.add(RoundCone(S, E - 0.02 * d, 0.075, 0.068), g1)
        A.add(torus(E, 0.06, 0.014, M=frame_from_y(d)), glow, 0.004)
        A.add(sphere(E, 0.062), g2, 0.01)
        A.add(RoundCone(E + 0.02 * d, Wr, 0.066, 0.058), g1, 0.01)
        A.sub(Inter(Shell(RoundCone(S, E - 0.02 * d, 0.075, 0.068), 0.0025), (lambda S, d: lambda X, Y, Z: np.abs((X - S[0]) * d[0] + (Y - S[1]) * d[1] - 0.13) - 0.003)(S, d)), dark, 0.001)
        A.add(capsule(S + 0.06 * d + fw * 0.07, E - 0.04 * d + fw * 0.07, 0.012), bolt, 0.004)     # piston
        A.add(capsule(E + 0.05 * d + fw * 0.062, Wr - 0.03 * d + fw * 0.055, 0.01), bolt, 0.004)
        comps.append(A)
        inward = -s * np.array([np.cos(s * A_ARM), np.sin(s * A_ARM), 0])
        for pose in range(3):
            HC = Component('hand' + side + ('' if pose == 0 else str(pose)), None)
            HC.add(rbox(Wr + 0.05 * d, (0.055, 0.05, 0.045), 0.02, M=np.stack([norm(np.cross(d, fw)), d, fw], 1)), g2)
            for f in (-1, 0, 1):
                k0 = Wr + 0.085 * d + fw * f * 0.03 * (1.15 if pose == 1 else 1.0)
                if pose == 0: k1 = k0 + 0.035 * d + inward * 0.008; k2 = k1 + 0.028 * norm(d + inward * 0.8)
                elif pose == 1: k1 = k0 + 0.036 * norm(d + fw * f * 0.25); k2 = k1 + 0.03 * norm(d + fw * f * 0.3 + inward * 0.1)
                else: k1 = k0 + 0.03 * norm(d * 0.35 + inward); k2 = k1 + 0.026 * norm(-d * 0.75 + inward * 0.45)
                HC.add(capsule(k0, k1, 0.013), g1d, 0.004); HC.add(sphere(k1, 0.0135), dark, 0.003); HC.add(capsule(k1, k2, 0.012), g1d, 0.004)
            t0 = Wr + 0.05 * d + fw * 0.06
            t1 = t0 + norm((d * 0.5 + fw * 0.5 + inward * 0.4, d * 0.3 + fw * 0.9 + inward * 0.1, d * 0.2 + fw * 0.2 + inward * 0.9)[pose]) * 0.04
            HC.add(capsule(t0, t1, 0.014), g1d, 0.005)
            HC.add(torus(Wr + 0.005 * d, 0.058, 0.008, M=frame_from_y(d)), glow, 0.002)
            fine.append(dict(name=HC.name, comp=HC, bone='wrist' + side, h=0.0012, tris=60000, hand=[side, pose]))
    for s, side in ((-1, 'L'), (1, 'R')):
        Hj = J['hip' + side]; dl = D['leg' + side]; K = Hj + 0.38 * dl; Aj = K + 0.36 * dl
        LG = Component('leg' + side, (lambda Hj, dl, side: lambda V: (lambda W: {'hips': W[:, 0], 'hip' + side: W[:, 1], 'knee' + side: W[:, 2], 'ankle' + side: W[:, 3]})(__import__('rig').chain_weights(V, Hj, dl, ['hips', 'hip' + side, 'knee' + side, 'ankle' + side], [0.0, 0.38, 0.74], [0.06, 0.06, 0.04])))(Hj, dl, side))
        LG.add(RoundCone(Hj, K - 0.02 * dl, 0.092, 0.085), g1)
        LG.add(torus(K, 0.082, 0.014, M=frame_from_y(dl)), glow, 0.004)
        LG.add(sphere(K, 0.08), g2, 0.01)
        LG.add(RoundCone(K + 0.02 * dl, Aj, 0.085, 0.078), g1, 0.01)
        LG.add(capsule(Hj + 0.08 * dl + fw * 0.085, K - 0.06 * dl + fw * 0.08, 0.013), bolt, 0.004)   # piston
        LG.add(capsule(K + 0.07 * dl - fw * 0.076, Aj - 0.07 * dl - fw * 0.072, 0.011), bolt, 0.004)
        for u in (0.12, 0.5):
            LG.sub(Inter(Shell(RoundCone(Hj, Aj, 0.092, 0.078), 0.0025), (lambda Hj, dl, u: lambda X, Y, Z: np.abs((X - Hj[0]) * dl[0] + (Y - Hj[1]) * dl[1] + (Z - Hj[2]) * dl[2] - u) - 0.003)(Hj, dl, u)), dark, 0.001)
        comps.append(LG)
        SH = Component('shoe' + side, None)
        ap = lambda x, y, z: Aj + np.array([x, y, z])
        SH.add(rbox(ap(0, 0.0, 0.05), (0.1, 0.075, 0.18), 0.05), g2)
        SH.add(rbox(ap(0, -0.055, 0.05), (0.105, 0.022, 0.185), 0.018), dark, 0.006)
        SH.paint(rbox(ap(0, 0.07, 0.1), (0.11, 0.008, 0.1), 0.004), glow)
        for i in range(12): SH.sub(rbox(ap(0, -0.077, -0.1 + i * 0.03), (0.095, 0.004, 0.006), 0.002), dark, 0.0015)   # tread
        SH.sub(Inter(Shell(rbox(ap(0, 0.0, 0.05), (0.1, 0.075, 0.18), 0.05), 0.0025), lambda X, Y, Z, z0=Aj[2] + 0.13: np.abs(Z - z0) - 0.003), dark, 0.001)   # toe cap seam
        for sx in (-1, 1):
            for z in (-0.06, 0.04, 0.14): SH.add(cylinder(ap(sx * 0.1, 0.0, z), 0.009, 0.008, 0.003, M=rotz(np.pi / 2)), bolt, 0.002)
        fine.append(dict(name='shoe' + side, comp=SH, bone='ankle' + side, h=0.0012, tris=80000))
    return dict(labels=lab.t, comps=comps, joins=joins, fine=fine, extra=extra, wobble=[['antenna', 'x', 0.0, 0.45, 70, 2.5, 'jiggle'], ['antenna', 'z', 0.0, 0.45, 70, 2.5, 'jiggle']])


def build_drone():
    """the chaser drone: a round gunmetal body with a yellow hazard band, one big red camera eye
    (faces -z), four arms to motor pods with guard rings, grabber claws, a siren dome on top"""
    lab = Labels()
    body = lab('fixed', rgb=0x2b2f3a, rough=0.32); body_d = lab('fixed', rgb=0x1c1f27, rough=0.4); body_l = lab('fixed', rgb=0x3a404e, rough=0.3)
    yel = lab('fixed', rgb=0xffc21a, rough=0.35); blk = lab('fixed', rgb=0x15161b, rough=0.4)
    metal = lab('fixed', rgb=0x8a93a3, rough=0.25); rubber = lab('fixed', rgb=0x111216, rough=0.8)
    red = lab('fixed', rgb=0xff2a40, rough=0.1, emis=1.0); lens = lab('fixed', rgb=0x2a0408, rough=0.05); ring = lab('fixed', rgb=0x0c0d10, rough=0.2)
    shine = lab('fixed', rgb=0xffffff, rough=0.05, emis=0.8); amber = lab('fixed', rgb=0xffa21a, rough=0.2, emis=0.9)
    rigid = lambda V: {'root': np.ones(len(V))}
    B = Component('drone', rigid)
    B.add(ellipsoid((0, 0, 0), (0.56, 0.47, 0.56)), body)
    B.add(ellipsoid((0, 0.16, 0.02), (0.42, 0.34, 0.42)), body_l, 0.05)                 # upper shell
    B.add(band((0, -0.02, 0), 0.585, 0.585, 0.06, 0.035), yel, 0.02)                      # the hazard belt
    B.recolor(lambda X, Y, Z: (np.floor((np.arctan2(Z, X) * 6 + Y * 18)) % 2 == 0) & (np.abs(Y + 0.02) < 0.1), blk, only=[yel])
    for ang in np.linspace(0, 2 * np.pi, 9)[:-1]:                                          # panel seams
        B.sub(Inter(Shell(ellipsoid((0, 0, 0), (0.565, 0.475, 0.565)), 0.004), lambda X, Y, Z, a=ang: np.abs(np.sin(np.arctan2(Z, X) - a)) * np.sqrt(X * X + Z * Z) - 0.006, lambda X, Y, Z: -(Y - 0.06)), body_d, 0.0)
    for y in (0.3, -0.28):
        for ang in np.linspace(0, 2 * np.pi, 13)[:-1]:                                     # rivets
            r = np.sqrt(max(0, 1 - (y / 0.47) ** 2)) * 0.56
            B.add(sphere((np.cos(ang) * r, y, np.sin(ang) * r), 0.014), metal, 0.004)
    # the eye socket (front is -z): a deep housing ring
    B.add(torus((0, 0.02, -0.47), 0.2, 0.05, M=rotx(np.pi / 2)), ring, 0.03)
    B.sub(sphere((0, 0.02, -0.56), 0.2), ring, 0.02)
    # top: siren mount and an antenna; back: battery pack and vents
    B.add(cylinder((0, 0.46, 0.0), 0.12, 0.04, 0.02), body_d, 0.03)
    B.add(capsule((0.18, 0.4, 0.22), (0.26, 0.75, 0.3), 0.012), metal, 0.006)
    B.add(sphere((0.26, 0.76, 0.3), 0.025), amber, 0.004)
    B.add(rbox((0, 0.02, 0.52), (0.22, 0.14, 0.07), 0.04), body_d, 0.04)
    for i in range(5): B.sub(rbox((0, -0.06 + i * 0.04, 0.59), (0.16, 0.007, 0.03), 0.004), blk, 0.003)
    B.paint(rbox((0.13, 0.12, 0.59), (0.04, 0.012, 0.03), 0.005), amber)
    # four arms to motor pods with guard rings
    for sx in (-1, 1):
        for sz in (-1, 1):
            a = np.array([sx * 0.3, 0.18, sz * 0.3]); b = np.array([sx * 0.8, 0.26, sz * 0.5])
            B.add(RoundCone(a, b, 0.065, 0.045), body_d, 0.06)
            B.add(cylinder(b + [0, 0.02, 0], 0.085, 0.07, 0.03), body, 0.02)
            B.add(cylinder(b + [0, 0.1, 0], 0.035, 0.02, 0.01), metal, 0.01)                 # rotor hub
            B.add(torus(b + [0, 0.07, 0], 0.46, 0.022), body_d, 0.0)                       # guard ring
            B.paint(torus(b + [0, 0.07, 0], 0.46, 0.026, disp=lambda x, y, z: 0), yel, only=[body_d]) if False else None
            for k in range(3):                                                              # guard spokes
                ang = k * 2 * np.pi / 3 + 0.4
                B.add(capsule(b + [0, 0.07, 0], b + [np.cos(ang) * 0.46, 0.07, np.sin(ang) * 0.46], 0.012), body_d, 0.006)
            B.add(sphere(b + [0, -0.06, 0], 0.025), red, 0.0)                              # nav light
            for k in range(16):                                                             # motor cooling fins
                ang = k * 2 * np.pi / 16
                B.sub(rbox(b + [np.cos(ang) * 0.088, 0.02, np.sin(ang) * 0.088], (0.004, 0.05, 0.012), 0.002, M=roty(-ang)), blk, 0.0015)
            for k in range(6):                                                              # hub bolts
                ang = k * np.pi / 3
                B.add(sphere(b + [np.cos(ang) * 0.06, 0.092, np.sin(ang) * 0.06], 0.008), metal, 0.002)
            mid = (a + b) / 2                                                               # cable along the arm
            B.add(Chain([a + [0, -0.06, 0], mid + [0, -0.075, 0], b + [0, -0.06, 0]], [0.011, 0.011, 0.011]), rubber, 0.004)
            B.paint(Inter(Shell(torus(b + [0, 0.07, 0], 0.46, 0.022), 0.003), lambda X, Y, Z, b=b: -((np.floor(np.arctan2(Z - b[2], X - b[0]) * 8 / np.pi)) % 2 - 0.5)), yel)
    # grabber claws underneath
    for sx in (-1, 1):
        s0 = np.array([sx * 0.12, -0.4, -0.05])
        B.add(Chain([s0, s0 + [sx * 0.08, -0.16, -0.04], s0 + [sx * 0.02, -0.3, -0.12]], [0.035, 0.028, 0.016]), metal, 0.03)
    B.add(sphere((0, -0.44, 0.0), 0.09), body_d, 0.05)                                    # gimbal
    comps = [B]
    # the eye: a glowing red lens with rings, a pupil and a glint
    E = Component('eye', None)
    E.add(sphere((0, 0.02, -0.38), 0.19), lens)
    E.add(ellipsoid((0, 0.02, -0.565), (0.15, 0.15, 0.02)), red, 0.01)
    E.add(torus((0, 0.02, -0.58), 0.1, 0.012, M=rotx(np.pi / 2)), lab('fixed', rgb=0xff7080, rough=0.1, emis=1.0), 0.004)
    E.add(ellipsoid((0, 0.02, -0.585), (0.055, 0.055, 0.012)), lens, 0.004)
    E.add(sphere((0.05, 0.08, -0.585), 0.022), shine)
    E.add(sphere((-0.04, -0.03, -0.585), 0.009), shine)
    for k in range(8):                                                                     # aperture blades
        ang = k * np.pi / 4
        c = np.array([np.cos(ang) * 0.075, 0.02 + np.sin(ang) * 0.075, -0.576])
        E.add(rbox(c, (0.035, 0.004, 0.003), 0.0015, M=rotz(ang + 1.1)), lab('fixed', rgb=0x5a0a14, rough=0.1, emis=0.6), 0.001)
    E.add(torus((0, 0.02, -0.552), 0.165, 0.006, M=rotx(np.pi / 2)), lab('fixed', rgb=0x8a93a3, rough=0.25), 0.002)
    for k in range(24):                                                                    # focus ring knurl
        ang = k * 2 * np.pi / 24
        E.add(sphere((np.cos(ang) * 0.17, 0.02 + np.sin(ang) * 0.17, -0.545), 0.007), lab('fixed', rgb=0x3a404e, rough=0.3), 0.002)
    # the siren dome (its own part: the game flashes its colour)
    S = Component('siren', None)
    S.add(ellipsoid((0, 0.53, 0.0), (0.11, 0.1, 0.11)), white_lab := lab('fixed', rgb=0xffffff, rough=0.1))
    fine = [dict(name='eye', comp=E, bone='root', h=0.0012, tris=120000), dict(name='siren', comp=S, bone='root', h=0.0015, tris=0)]
    return dict(labels=lab.t, comps=comps, joins=[], fine=fine, extra={}, wobble=[],
                bones={'root': (None, (0, 0, 0), 0.0)}, bounds=((-1.4, -0.85, -1.05), (1.4, 0.95, 1.05)))
