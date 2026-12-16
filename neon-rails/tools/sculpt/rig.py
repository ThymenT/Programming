# The runner skeleton, exactly as the game builds it (characters.js / runners3d.js), and the bind pose
# the models are sculpted in: arms out in an A-pose, legs a touch apart, feet flat.
import numpy as np
from sdf import rotz

A_ARM, A_LEG = 0.42, 0.05

# name: (parent, local position, bind rotation z)
BONES = {
    'hips': (None, (0, 0.81, 0), 0.0),
    'torso': ('hips', (0, 0.08, 0), 0.0),
    'chest': ('torso', (0, 0.26, 0), 0.0),          # upper spine: lets the back curl and the ribs breathe
    'head': ('chest', (0, 0.34, 0), 0.0),
    'shoulderL': ('chest', (-0.29, 0.18, 0), -A_ARM),
    'elbowL': ('shoulderL', (0, -0.27, 0), 0.0),
    'wristL': ('elbowL', (0, -0.2, 0), 0.0),
    'shoulderR': ('chest', (0.29, 0.18, 0), A_ARM),
    'elbowR': ('shoulderR', (0, -0.27, 0), 0.0),
    'wristR': ('elbowR', (0, -0.2, 0), 0.0),
    'hipL': ('hips', (-0.12, 0, 0), -A_LEG),
    'kneeL': ('hipL', (0, -0.38, 0), 0.0),
    'ankleL': ('kneeL', (0, -0.36, 0), A_LEG),
    'hipR': ('hips', (0.12, 0, 0), A_LEG),
    'kneeR': ('hipR', (0, -0.38, 0), 0.0),
    'ankleR': ('kneeR', (0, -0.36, 0), -A_LEG),
}
ORDER = list(BONES)

def world(bones=BONES):
    """bind-pose world (body space) position and rotation of every bone"""
    out = {}
    def solve(n):
        if n in out: return out[n]
        par, p, rz = bones[n]
        if par is None: R = rotz(rz); P = np.array(p, float)
        else:
            PP, PR = solve(par)
            P = PP + PR @ np.array(p, float); R = PR @ rotz(rz)
        out[n] = (P, R)
        return out[n]
    for n in bones: solve(n)
    return out

def limbs(bones=BONES):
    W = world(bones)
    J = {k: v[0] for k, v in W.items()}
    d = {}
    for s in 'LR':
        d['arm' + s] = W['shoulder' + s][1] @ np.array([0, -1.0, 0])
        d['leg' + s] = W['hip' + s][1] @ np.array([0, -1.0, 0])
    return J, d

def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def chain_weights(V, start, dirv, bones, joints, widths):
    """weights along a straight limb: bones[0] before joints[0], bones[1] between, ... (arc positions)"""
    u = (V - start) @ dirv
    n = len(bones)
    W = np.zeros((len(V), n))
    # cumulative: share of each bone = s_i - s_{i+1}, with s_i = smoothstep around joint i-1
    s = [np.ones(len(V))] + [smoothstep(j - w / 2, j + w / 2, u) for j, w in zip(joints, widths)] + [np.zeros(len(V))]
    for i in range(n): W[:, i] = s[i] - s[i + 1]
    return W
