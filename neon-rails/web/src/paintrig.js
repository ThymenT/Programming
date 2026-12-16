import * as THREE from 'three';
import { RUNNER_ART, SRC_W, SRC_H } from './runnerart.js';

// Painted runners: the runner's turnaround paintings are projected onto the toy-block body.
// Every body part takes its colour from the matching part of the front painting (on faces that
// point forward) and of the back painting (on faces that point back), blended across the sides.
// Limbs are mapped along their own axis, so the A-pose arms of the paintings follow the arms
// of the model whatever pose it is in. The head's front shows one of four painted faces, which
// the game swaps (blink, grin, ouch).

// the classic look is keyed by the runner id; painted outfits by id-outfit ("zip-midnight")
export function paintedArt(spec) {
  const classic = !spec.outfitName || spec.outfitName === 'Classic';
  const key = classic ? spec.id : `${spec.id}-${spec.outfitName.toLowerCase().replace(/[^a-z]/g, '')}`;
  const art = RUNNER_ART[key];
  return art ? { ...art, key } : null;
}

const texCache = {};
function atlasTexture(id) {
  if (texCache[id]) return texCache[id];
  const t = new THREE.TextureLoader().load(`assets/art/runner-${id}.webp`);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return (texCache[id] = t);
}

// the paintings carry their own shading, so the toon ramp is much gentler than on the plain runners
let ramp = null;
function softRamp() {
  if (ramp) return ramp;
  ramp = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255, 200, 200, 200, 255, 236, 236, 236, 255, 255, 255, 255, 255]), 4, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.generateMipmaps = false;
  ramp.needsUpdate = true;
  return ramp;
}

// The paintings are drawn as painted: unlit (they carry their own light and shade, so lighting them
// again only muddied them), tinted a little for night and tunnels by the game (setLight).
function paintMaterial(map, uFace) {
  const m = new THREE.MeshBasicMaterial({ map });
  m.userData.keepMap = true;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFace = uFace;
    sh.vertexShader = 'attribute vec2 uvF;\nattribute vec2 uvB;\nattribute float aW;\nvarying vec2 vUvF;\nvarying vec2 vUvB;\nvarying float vW;\n' +
      sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvUvF = uvF; vUvB = uvB; vW = aW;');
    sh.fragmentShader = 'uniform vec2 uFace;\nvarying vec2 vUvF;\nvarying vec2 vUvB;\nvarying float vW;\n' +
      sh.fragmentShader.replace('#include <map_fragment>', 'diffuseColor *= mix(texture2D(map, vUvB), texture2D(map, vUvF + uFace), vW);');
  };
  return m;
}

// ---- where a point of a body part lands in the paintings (pixels of the 768 x 1376 source) ----
// the face cells: ear to ear is 360 px (= the model's ears, about 0.66 across) and the chin sits at
// 480 px; the paintings' heads are taller than the model's ball, so the vertical scale is larger
const FACE_KX = 180 / 0.33, FACE_KY = 640, FACE_CHIN = 480;
const ARM_LEN = 0.6, ARM_R = 0.075, LEG_LEN = 0.74, LEG_R = 0.1;

function limb(seg, t, x, r, mirror) {
  const sx = seg[0] * SRC_W, sy = seg[1] * SRC_H, dx = seg[2] * SRC_W - sx, dy = seg[3] * SRC_H - sy;
  const len = Math.hypot(dx, dy) || 1;
  let nx = -dy / len, ny = dx / len;
  if (nx < 0) { nx = -nx; ny = -ny; }
  const k = (seg[4] * SRC_W) / 2 / r * mirror;
  return [sx + dx * t + nx * x * k, sy + dy * t + ny * x * k];
}

// view = the landmarks of one painting; mirror = +1 for the front, -1 for the back (the runner's
// left, +x, is on the right of the front painting and on the left of the back one)
function project(region, view, mirror, x, y) {
  const lerp = (a, b, t) => a + (b - a) * t;
  switch (region.kind) {
    case 'head': {
      // ear to ear across, neck to the top of the hair (spikes and hats included) down
      const [x0, y0, x1, y1] = view.head;
      const kx = ((x1 - x0) * SRC_W) / 0.66, ky = ((y1 - y0) * SRC_H) / 0.77;
      return [(x0 + x1) / 2 * SRC_W + x * kx * mirror, y1 * SRC_H - (y + 0.32) * ky];
    }
    case 'torso': {
      const [t0, t1] = view.torso, f = x / 0.25 * 0.5 + 0.5;
      return [lerp(t0, t1, mirror > 0 ? f : 1 - f) * SRC_W, lerp(view.sh, view.waist, (0.47 - y) / 0.47) * SRC_H];
    }
    case 'hips': {
      const hl = view.legA[0] - view.legA[4] / 2, hr = view.legB[0] + view.legB[4] / 2, f = x / 0.22 * 0.5 + 0.5;
      return [lerp(hl, hr, mirror > 0 ? f : 1 - f) * SRC_W, lerp(view.waist, view.crotch, (0.14 - y) / 0.24) * SRC_H];
    }
    case 'arm': case 'leg': {
      // the limb on the picture's left is the runner's right (-x) from the front, the left from behind
      const left = (region.side < 0) === (mirror > 0);
      const seg = region.kind === 'arm' ? (left ? view.armA : view.armB) : (left ? view.legA : view.legB);
      const L = region.kind === 'arm' ? ARM_LEN : LEG_LEN;
      return limb(seg, (region.from - y) / L, x, region.kind === 'arm' ? ARM_R : LEG_R, mirror);
    }
    case 'shoe': {
      const left = (region.side < 0) === (mirror > 0);
      const [x0, y0, x1, y1] = left ? view.shoeA : view.shoeB;
      const f = x * mirror / 0.21 + 0.5;
      return [lerp(x0, x1, f) * SRC_W, lerp(y0, y1, (0.105 - y) / 0.17) * SRC_H];
    }
  }
  return [0, 0];
}

// atlas: front | back | faces (2 x 2 cells of 512 in a 2048 x 1024 image)
const FC = 688, AW = 2 * SRC_W + 2 * FC; // atlas: front | back | 2 x 2 faces of 688 px, all SRC_H tall
const toFront = ([px, py]) => [px / AW, 1 - py / SRC_H];
const toBack = ([px, py]) => [(SRC_W + px) / AW, 1 - py / SRC_H];
const toFace = (x, y) => [(2 * SRC_W + (256 + x * FACE_KX) * FC / 512) / AW, 1 - Math.max(4, FACE_CHIN - (y + 0.27) * FACE_KY) * FC / 512 / SRC_H];
export const FACE_OFFSETS = [[0, 0], [FC / AW, 0], [0, -0.5], [FC / AW, -0.5]]; // neutral, blink, happy, ouch

// paint every listed mesh: `regions` maps rig groups to body parts
export function paintRig(meshes, regions, spec, art, rim) {
  const map = atlasTexture(art.key);
  const uFace = { value: new THREE.Vector2() };
  const bodyMat = paintMaterial(map, { value: new THREE.Vector2() });
  const headMat = paintMaterial(map, uFace);
  const M = new THREE.Matrix4(), N = new THREE.Matrix3(), p = new THREE.Vector3(), n = new THREE.Vector3();
  for (const mesh of meshes) {
    // the nearest rig group above the mesh decides which body part it is
    let o = mesh, region = null;
    M.identity();
    while (o) {
      if (regions.has(o)) { region = regions.get(o); break; }
      o.updateMatrix();
      M.premultiply(o.matrix);
      o = o.parent;
    }
    if (!region) continue;
    N.getNormalMatrix(M);
    const geo = mesh.geometry.clone();
    const pos = geo.attributes.position, nor = geo.attributes.normal, cnt = pos.count;
    const uvF = new Float32Array(cnt * 2), uvB = new Float32Array(cnt * 2), w = new Float32Array(cnt);
    for (let i = 0; i < cnt; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(M);
      n.fromBufferAttribute(nor, i).applyMatrix3(N).normalize();
      const f = region.kind === 'head' ? toFace(p.x, p.y) : toFront(project(region, art.front, 1, p.x, p.y));
      const b = toBack(project(region, art.back, -1, p.x, p.y));
      uvF[i * 2] = f[0]; uvF[i * 2 + 1] = f[1];
      uvB[i * 2] = b[0]; uvB[i * 2 + 1] = b[1];
      const t = Math.min(1, Math.max(0, (n.z + 0.35) / 0.7));
      w[i] = t * t * (3 - 2 * t);
    }
    geo.setAttribute('uvF', new THREE.BufferAttribute(uvF, 2));
    geo.setAttribute('uvB', new THREE.BufferAttribute(uvB, 2));
    geo.setAttribute('aW', new THREE.BufferAttribute(w, 1));
    mesh.geometry = geo;
    mesh.material = region.kind === 'head' ? headMat : bodyMat;
  }
  return {
    mats: [bodyMat, headMat], key: art.key,
    setFace(k) { const o = FACE_OFFSETS[k] || FACE_OFFSETS[0]; uFace.value.set(o[0], o[1]); },
    setLight(c) { bodyMat.color.copy(c); headMat.color.copy(c); },
  };
}

// ---- painted bodies: meshes built from the paintings by the art pipeline (assets/art/runner-<key>.bin) ----
// Each part (head, torso, hips, upper/lower arms, thighs, shins, shoes) comes in its joint's frame,
// with front and back painting coordinates; the joints say where the shoulders, elbows, hips and
// head sit for this runner.
const meshCache = {}, meshWait = {};
// how smooth the painted bodies are: each step of Loop subdivision splits every triangle into four
// and rounds the surface off (Ultra 2 steps, High and Medium 1, Fast none). Done on the phone when a
// body loads, so the files stay small.
let DETAIL = 1;
export function setRunnerDetail(n) { DETAIL = Math.max(0, Math.min(2, n | 0)); }
export function runnerDetail() { return DETAIL; }

// Loop subdivision of an indexed triangle mesh, carrying two UV sets along (UVs are interpolated,
// never smoothed, so the paintings stay where they are). Open edges (the joint cuts) keep their line.
function loopSubdivide(P, UF, UB, I) {
  const n = P.length / 3, m = I.length / 3;
  const edges = new Map(), nb = Array.from({ length: n }, () => new Set());
  const ekey = (a, b) => (a < b ? a * n + b : b * n + a);
  for (let t = 0; t < m; t++) {
    const v = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]];
    for (let k = 0; k < 3; k++) {
      const a = v[k], b = v[(k + 1) % 3], o = v[(k + 2) % 3], key = ekey(a, b);
      let e = edges.get(key);
      if (!e) { e = { a, b, o1: o, o2: -1, idx: -1 }; edges.set(key, e); } else e.o2 = o;
      nb[a].add(b); nb[b].add(a);
    }
  }
  const boundary = new Uint8Array(n), bnb = Array.from({ length: n }, () => []);
  for (const e of edges.values()) if (e.o2 < 0) { boundary[e.a] = boundary[e.b] = 1; bnb[e.a].push(e.b); bnb[e.b].push(e.a); }
  const total = n + edges.size;
  const NP = new Float32Array(total * 3), NF = new Float32Array(total * 2), NB = new Float32Array(total * 2);
  // old vertices, moved toward their neighbours
  for (let i = 0; i < n; i++) {
    let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    if (boundary[i] && bnb[i].length === 2) {
      const [a, b] = bnb[i];
      x = 0.75 * x + 0.125 * (P[a * 3] + P[b * 3]); y = 0.75 * y + 0.125 * (P[a * 3 + 1] + P[b * 3 + 1]); z = 0.75 * z + 0.125 * (P[a * 3 + 2] + P[b * 3 + 2]);
    } else if (!boundary[i]) {
      const k = nb[i].size, beta = k === 3 ? 3 / 16 : 3 / (8 * k);
      let sx = 0, sy = 0, sz = 0;
      for (const j of nb[i]) { sx += P[j * 3]; sy += P[j * 3 + 1]; sz += P[j * 3 + 2]; }
      x = (1 - k * beta) * x + beta * sx; y = (1 - k * beta) * y + beta * sy; z = (1 - k * beta) * z + beta * sz;
    }
    NP[i * 3] = x; NP[i * 3 + 1] = y; NP[i * 3 + 2] = z;
    NF[i * 2] = UF[i * 2]; NF[i * 2 + 1] = UF[i * 2 + 1]; NB[i * 2] = UB[i * 2]; NB[i * 2 + 1] = UB[i * 2 + 1];
  }
  // a new vertex on every edge
  let w = n;
  for (const e of edges.values()) {
    const { a, b, o1, o2 } = e, i = (e.idx = w++);
    for (let c = 0; c < 3; c++) {
      NP[i * 3 + c] = o2 < 0 ? 0.5 * (P[a * 3 + c] + P[b * 3 + c]) : 0.375 * (P[a * 3 + c] + P[b * 3 + c]) + 0.125 * (P[o1 * 3 + c] + P[o2 * 3 + c]);
    }
    for (let c = 0; c < 2; c++) { NF[i * 2 + c] = 0.5 * (UF[a * 2 + c] + UF[b * 2 + c]); NB[i * 2 + c] = 0.5 * (UB[a * 2 + c] + UB[b * 2 + c]); }
  }
  const NI = new (total > 65535 ? Uint32Array : Uint16Array)(m * 12);
  for (let t = 0; t < m; t++) {
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
    const ab = edges.get(ekey(a, b)).idx, bc = edges.get(ekey(b, c)).idx, ca = edges.get(ekey(c, a)).idx;
    NI.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], t * 12);
  }
  return [NP, NF, NB, NI];
}

function makePartGeo(raw, level) {
  let { P, F, B, I } = raw;
  for (let k = 0; k < level; k++) [P, F, B, I] = loopSubdivide(P, F, B, I);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(F, 2));
  g.setAttribute('uvF', new THREE.BufferAttribute(F, 2));
  g.setAttribute('uvB', new THREE.BufferAttribute(B, 2));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  g.computeVertexNormals();
  // front painting on faces that look forward, back painting on faces that look back
  const nrm = g.attributes.normal, cnt = nrm.count, wt = new Float32Array(cnt);
  for (let i = 0; i < cnt; i++) { const t = Math.min(1, Math.max(0, (nrm.getZ(i) + 0.3) / 0.6)); wt[i] = t * t * (3 - 2 * t); }
  g.setAttribute('aW', new THREE.BufferAttribute(wt, 1));
  g.computeBoundingSphere();
  return g;
}

// the body at the current detail (subdivided once per detail level, then kept)
export function runnerMesh(key) {
  const base = meshCache[key];
  if (!base) return null;
  const lvl = DETAIL;
  if (!base.levels[lvl]) {
    const parts = {};
    for (const [name, raw] of Object.entries(base.raw)) parts[name] = makePartGeo(raw, lvl);
    base.levels[lvl] = { joints: base.joints, parts };
  }
  return base.levels[lvl];
}
export function loadRunnerMesh(key) {
  if (meshCache[key]) return Promise.resolve(runnerMesh(key));
  if (!meshWait[key]) {
    meshWait[key] = fetch(`assets/art/runner-${key}.bin`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then((buf) => {
      const dv = new DataView(buf), hl = dv.getUint32(0, true);
      const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
      let off = 4 + hl;
      const take = (Ctor, n) => { const a = new Ctor(buf.slice(off, off + n * Ctor.BYTES_PER_ELEMENT)); off += Math.ceil((n * Ctor.BYTES_PER_ELEMENT) / 4) * 4; return a; };
      const raw = {};
      for (const p of head.parts) {
        const pos = take(Int16Array, p.nv * 3), uf = take(Uint16Array, p.nv * 2), ub = take(Uint16Array, p.nv * 2), idx = take(Uint16Array, p.nt * 3);
        const P = new Float32Array(p.nv * 3); for (let i = 0; i < P.length; i++) P[i] = pos[i] / 8000;
        const F = new Float32Array(p.nv * 2), B = new Float32Array(p.nv * 2);
        for (let i = 0; i < F.length; i++) { F[i] = uf[i] / 65535; B[i] = ub[i] / 65535; }
        raw[p.name] = { P, F, B, I: idx };
      }
      meshCache[key] = { joints: head.joints, raw, levels: [] };
      return runnerMesh(key);
    }).catch(() => null);
  }
  return meshWait[key];
}

// swap the toy-block parts of a built rig for the painted body (rig groups by side: -1 = picture-left)
export function fitPaintedBody(rig, mesh, mats, old) {
  for (const m of old) if (m.parent) m.parent.remove(m);
  const J = mesh.joints;
  rig.shoulderL.position.set(J.shoulderA[0], J.shoulderA[1], 0);
  rig.shoulderR.position.set(J.shoulderB[0], J.shoulderB[1], 0);
  rig.elbowL.position.y = J.elbowA; rig.elbowR.position.y = J.elbowB;
  rig.hipL.position.x = J.hipA; rig.hipR.position.x = J.hipB;
  rig.head.position.y = J.head;
  const where = {
    head: rig.head, torso: rig.torso, hips: rig.hips,
    uarmA: rig.shoulderL, uarmB: rig.shoulderR, farmA: rig.elbowL, farmB: rig.elbowR,
    thighA: rig.hipL, thighB: rig.hipR, shinA: rig.kneeL, shinB: rig.kneeR, shoeA: rig.ankleL, shoeB: rig.ankleR,
  };
  for (const [name, g] of Object.entries(mesh.parts)) {
    const m = new THREE.Mesh(g, name === 'head' ? mats[1] : mats[0]);
    m.castShadow = true;
    where[name].add(m);
  }
}
