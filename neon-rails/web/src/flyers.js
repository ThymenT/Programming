import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { make, toTex, glowTexture } from './textures.js';

// The things that hold the hanging walkways up in the sky run, built as real models: a cargo drone, a
// hot-air balloon, a news helicopter and a blimp. Each returns { g, anchor, moving, anim } where anchor is
// the point (in g's space) the walkway cables hang from and anim(time) turns rotors and flickers flames.

const M = {};
const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.1, ...o });
const lit = (hex, k = 1.6) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), toneMapped: false });
function mats() {
  if (M.ok) return M;
  Object.assign(M, {
    ok: true,
    white: std({ color: 0xf1f4f8, roughness: 0.32, metalness: 0.15 }),
    grey: std({ color: 0x8a93a3, roughness: 0.4, metalness: 0.55 }),
    dark: std({ color: 0x1f2430, roughness: 0.45, metalness: 0.5 }),
    rubber: std({ color: 0x15171c, roughness: 0.85 }),
    glass: std({ color: 0x0f2236, roughness: 0.06, metalness: 0.7, envMapIntensity: 1.6 }),
    tint: std({ color: 0x58d8ff, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.55, envMapIntensity: 1.5 }),
    blade: std({ color: 0x2a2f3a, roughness: 0.35, metalness: 0.6 }),
    blur: new THREE.MeshBasicMaterial({ color: 0xc8d2e0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
    cyan: lit(0x3ff6ff, 1.7), red: lit(0xff2a2a, 1.8), green: lit(0x2aff6a, 1.6), strobe: lit(0xffffff, 2.2), beacon: lit(0xff2a2a, 2.0), amber: lit(0xffa21a, 1.8),
    rope: std({ color: 0x5a4632, roughness: 0.9 }),
    orange: std({ color: 0xff7a1a, roughness: 0.35, metalness: 0.15 }),
  });
  return M;
}
const glowSprite = (hex, s) => {
  M.glowTex = M.glowTex || glowTexture('#ffffff');
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: M.glowTex, color: hex, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
  sp.scale.set(s, s, 1);
  return sp;
};
const mesh = (geo, mat, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; return m; };
// a rod from a to b
function rod(r, a, b, seg = 8) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = new THREE.Vector3().subVectors(B, A);
  const g = new THREE.CylinderGeometry(r, r, d.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
}
const merge = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));

// a two-blade prop with a hub; spins about its local y
function prop(len, chord, mat) {
  const g = new THREE.Group();
  const blades = [];
  for (const s of [1, -1]) {
    const b = new THREE.BoxGeometry(len / 2, 0.025, chord).translate(s * len / 4, 0, 0);
    b.rotateX(s * 0.12); // a little pitch
    blades.push(b);
  }
  blades.push(new THREE.CylinderGeometry(chord * 0.55, chord * 0.55, 0.07, 10));
  g.add(mesh(merge(blades), mat, false));
  // the faint disc a spinning prop leaves
  g.add(new THREE.Mesh(new THREE.CircleGeometry(len / 2, 28).rotateX(-Math.PI / 2), mats().blur));
  return g;
}

// ------------------------------------------------------------------ cargo drone
// a chunky white quadcopter: rounded body with a glass canopy and two glowing eyes, ducted props,
// nav lights, landing skids and a winch the walkway cable hangs from
export function buildCargoDrone(accent = 0x3ff6ff) {
  const m = mats();
  const g = new THREE.Group();
  const acc = lit(accent, 1.7);
  g.add(mesh(new RoundedBoxGeometry(1.15, 0.46, 1.25, 3, 0.16), m.white));
  // canopy dome
  const dome = new THREE.SphereGeometry(0.46, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1.05).translate(0, 0.2, 0.02);
  g.add(mesh(dome, m.tint, false));
  g.add(mesh(new THREE.CylinderGeometry(0.47, 0.5, 0.06, 24).translate(0, 0.21, 0.02), m.dark));
  // the glowing accent band and the face (two eyes behind a dark visor)
  g.add(mesh(new THREE.BoxGeometry(1.18, 0.05, 1.28).translate(0, -0.05, 0), acc, false));
  g.add(mesh(new RoundedBoxGeometry(0.8, 0.24, 0.06, 2, 0.05).translate(0, 0.02, 0.63), m.glass, false));
  for (const x of [-0.18, 0.18]) g.add(mesh(new THREE.CircleGeometry(0.075, 16).translate(x, 0.03, 0.665), acc, false));
  // belly pack, winch drum and hook
  g.add(mesh(new RoundedBoxGeometry(0.7, 0.2, 0.7, 2, 0.06).translate(0, -0.32, 0), m.grey));
  g.add(mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.36, 12).rotateZ(Math.PI / 2).translate(0, -0.48, 0), m.dark));
  g.add(mesh(new THREE.TorusGeometry(0.07, 0.022, 6, 14).translate(0, -0.62, 0), m.grey));
  // arms, motors, ducts and props
  const arms = [], motors = [], ducts = [];
  const P = 0.98;
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const px = x * P, pz = z * P;
    arms.push(rod(0.055, [x * 0.4, 0.02, z * 0.42], [px, 0.1, pz]));
    motors.push(new THREE.CylinderGeometry(0.11, 0.13, 0.2, 14).translate(px, 0.13, pz));
    ducts.push(new THREE.TorusGeometry(0.5, 0.045, 8, 32).rotateX(Math.PI / 2).translate(px, 0.2, pz));
    ducts.push(rod(0.02, [px - 0.5, 0.2, pz], [px + 0.5, 0.2, pz], 5)); // the guard's cross brace
    const p = prop(0.9, 0.09, m.blade); p.position.set(px, 0.25, pz); p.rotation.y = (x * 1.7 + z * 0.6) % Math.PI; g.add(p); // a spinning prop reads as its blur disc
  }
  g.add(mesh(merge(arms), m.grey));
  g.add(mesh(merge(motors), m.dark));
  g.add(mesh(merge(ducts), m.white));
  // landing skids
  const sk = [];
  for (const x of [-0.42, 0.42]) {
    sk.push(rod(0.03, [x * 0.8, -0.2, -0.3], [x, -0.62, -0.32]), rod(0.03, [x * 0.8, -0.2, 0.3], [x, -0.62, 0.32]));
    sk.push(rod(0.035, [x, -0.62, -0.6], [x, -0.62, 0.6]));
  }
  g.add(mesh(merge(sk), m.dark));
  // nav lights: red left, green right, white strobe on top
  const red = mesh(new THREE.SphereGeometry(0.06, 8, 6).translate(-P, 0.26, -P - 0.02), m.red, false);
  const grn = mesh(new THREE.SphereGeometry(0.06, 8, 6).translate(P, 0.26, -P - 0.02), m.green, false);
  const str = mesh(new THREE.SphereGeometry(0.05, 8, 6).translate(0, 0.38, -0.3), m.strobe, false);
  g.add(red, grn, str);
  g.scale.setScalar(1.25);
  return { g, anchor: new THREE.Vector3(0, -0.62 * 1.25, 0), moving: [], anim: null };
}

// ------------------------------------------------------------------ hot-air balloon
function envelopeTexture(cols, band) {
  const key = 'env' + cols.join() + band;
  if (M[key]) return M[key];
  const [c, x] = make(512, 256);
  const n = 16, w = 512 / n;
  for (let i = 0; i < n; i++) { x.fillStyle = cols[i % cols.length]; x.fillRect(i * w, 0, w + 1, 256); }
  // a band of diamonds round the widest part, a dark crown at the top
  x.fillStyle = band; x.fillRect(0, 120, 512, 34);
  x.fillStyle = 'rgba(255,255,255,0.9)';
  for (let i = 0; i < n * 2; i++) { const cx = (i + 0.5) * w / 2; x.beginPath(); x.moveTo(cx, 124); x.lineTo(cx + 6, 137); x.lineTo(cx, 150); x.lineTo(cx - 6, 137); x.fill(); }
  x.fillStyle = band; x.fillRect(0, 238, 512, 18);
  // load tapes between the gores and round the panels
  x.fillStyle = 'rgba(40,24,20,0.45)';
  for (let i = 0; i <= n; i++) x.fillRect(i * w - 1, 0, 2, 256);
  for (const y of [40, 80, 118, 156, 196]) x.fillRect(0, y, 512, 1.5);
  // soft shading: darker toward the mouth
  const gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, 'rgba(0,0,0,0.28)'); gr.addColorStop(0.35, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(255,255,255,0.05)');
  x.fillStyle = gr; x.fillRect(0, 0, 512, 256);
  return (M[key] = toTex(c));
}
function wickerTexture() {
  if (M.wicker) return M.wicker;
  const [c, x] = make(128, 128);
  x.fillStyle = '#7a5530'; x.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) for (let i = 0; i < 128; i += 16) {
    const o = (y / 8) % 2 ? 8 : 0;
    const gr = x.createLinearGradient(i + o, y, i + o + 16, y + 8); gr.addColorStop(0, '#a77a45'); gr.addColorStop(0.5, '#c79a5e'); gr.addColorStop(1, '#8a6236');
    x.fillStyle = gr; x.beginPath(); x.ellipse(i + o + 8, y + 4, 7.5, 3.4, 0, 0, Math.PI * 2); x.fill();
  }
  x.fillStyle = 'rgba(60,38,18,0.6)'; for (let i = 0; i < 128; i += 16) x.fillRect(i + 7, 0, 2, 128);
  const t = toTex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2);
  return (M.wicker = t);
}
const BALLOON_COLS = [
  [['#ff4d5a', '#ffd21a', '#fff4e0'], '#2a3a8a'],
  [['#3ff6ff', '#ff4df0', '#ffffff'], '#26214f'],
  [['#ff9d1a', '#ffe14d', '#ff5a3a'], '#5a2a12'],
  [['#7dff4d', '#2f9bff', '#ffffff'], '#123a2a'],
];
export function buildBalloon(variant = 0) {
  const m = mats();
  const [cols, band] = BALLOON_COLS[variant % BALLOON_COLS.length];
  const g = new THREE.Group();
  // the envelope: a lathe of a classic balloon profile, 16 gores
  const prof = [];
  const H = 7.2;
  for (let i = 0; i <= 28; i++) {
    const t = i / 28, y = t * H;
    // narrow mouth, swelling to the widest point two thirds up, a round crown
    const r = t < 0.62 ? 0.85 + (3.25 - 0.85) * Math.sin((t / 0.62) * Math.PI / 2) ** 1.25 : 3.25 * Math.sqrt(Math.max(0, 1 - ((t - 0.62) / 0.38) ** 2));
    prof.push(new THREE.Vector2(Math.max(r, 0.001), y));
  }
  const env = new THREE.LatheGeometry(prof, 32);
  const envMat = std({ map: envelopeTexture(cols, band), roughness: 0.62, side: THREE.DoubleSide });
  const e = mesh(env, envMat); e.position.y = 1.9; g.add(e);
  // scoop and the ring at the mouth
  g.add(mesh(new THREE.TorusGeometry(0.86, 0.05, 6, 32).rotateX(Math.PI / 2).translate(0, 1.92, 0), m.dark));
  // basket, rim, burner frame, ropes
  const bk = std({ map: wickerTexture(), roughness: 0.95 });
  g.add(mesh(new RoundedBoxGeometry(1.15, 0.9, 1.15, 2, 0.08).translate(0, -0.05, 0), bk));
  g.add(mesh(new RoundedBoxGeometry(1.24, 0.12, 1.24, 2, 0.05).translate(0, 0.42, 0), std({ color: 0x4a2e1a, roughness: 0.7 })));
  const ropes = [], frame = [];
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    ropes.push(rod(0.022, [x * 0.55, 0.45, z * 0.55], [x * 0.62, 1.92, z * 0.62], 5));
    frame.push(rod(0.03, [x * 0.55, 0.45, z * 0.55], [x * 0.28, 1.15, z * 0.28], 6));
  }
  g.add(mesh(merge(ropes), m.rope, false));
  g.add(mesh(merge(frame), m.grey, false));
  g.add(mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.22, 14).translate(0, 1.22, 0), m.grey));
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.9, 12, 1, true).translate(0, 1.75, 0),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa040).multiplyScalar(1.8), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  g.add(flame);
  const fg = glowSprite(0xff9a3a, 2.2); fg.position.y = 1.7; g.add(fg);
  return {
    g, anchor: new THREE.Vector3(0, -0.5, 0), moving: [flame, fg],
    anim(t) { const k = 0.75 + 0.25 * Math.sin(t * 23) * Math.sin(t * 7.3); flame.scale.set(1, k, 1); fg.material.opacity = 0.5 + 0.4 * k; },
  };
}

// ------------------------------------------------------------------ news helicopter
function heliDecal() {
  if (M.heliDecal) return M.heliDecal;
  const [c, x] = make(256, 96);
  x.clearRect(0, 0, 256, 96);
  x.fillStyle = '#ff7a1a'; x.beginPath(); x.moveTo(18, 14); x.arcTo(252, 14, 252, 82, 14); x.arcTo(252, 82, 4, 82, 14); x.arcTo(4, 82, 4, 14, 14); x.arcTo(4, 14, 252, 14, 14); x.fill();
  x.fillStyle = '#ffffff'; x.font = 'bold 50px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('NEWS 7', 128, 50);
  return (M.heliDecal = toTex(c));
}
export function buildHelicopter() {
  const m = mats();
  const g = new THREE.Group();
  // fuselage: a teardrop lathe lying along x (nose toward +x), white over an orange belly
  const prof = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, x = t * 4.4;
    const r = Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 0.7 * (t < 0.5 ? 1.0 : 1.0 - (t - 0.5) * 0.9) * 0.98;
    prof.push(new THREE.Vector2(Math.max(r, 0.001), x));
  }
  const body = new THREE.LatheGeometry(prof, 28).rotateZ(-Math.PI / 2).translate(-2.0, 0, 0).scale(1, 0.95, 0.82);
  // vertex colours: orange below a gently curving line
  const pos = body.attributes.position, col = new Float32Array(pos.count * 3);
  const W = new THREE.Color(0xf4f6fa), O = new THREE.Color(0xff7a1a), S = new THREE.Color(0x1d2230);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), x = pos.getX(i), line = -0.18 + x * 0.04;
    const c = y < line - 0.06 ? O : y < line + 0.02 ? S : W;
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  body.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.add(mesh(body, std({ vertexColors: true, roughness: 0.3, metalness: 0.2 })));
  // the bubble canopy at the nose
  const can = new THREE.SphereGeometry(0.98, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1.3, 0.8, 0.8).translate(0.95, 0.1, 0);
  g.add(mesh(can, m.glass, false));
  // tail boom, fin, stabiliser, tail rotor
  g.add(mesh(new THREE.CylinderGeometry(0.13, 0.3, 3.9, 14).rotateZ(Math.PI / 2).translate(-3.6, 0.22, 0), m.white));
  const fin = new THREE.Shape(); fin.moveTo(0, 0); fin.lineTo(0.7, 0); fin.lineTo(0.35, 1.25); fin.lineTo(-0.15, 1.3); fin.lineTo(-0.3, 0.1);
  g.add(mesh(new THREE.ExtrudeGeometry(fin, { depth: 0.07, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 }).translate(-5.9, 0.2, -0.035), m.orange));
  g.add(mesh(new RoundedBoxGeometry(0.55, 0.05, 1.5, 2, 0.02).translate(-4.9, 0.25, 0), m.orange));
  const tr = prop(0.95, 0.08, m.blade); tr.rotation.x = Math.PI / 2; tr.position.set(-5.75, 0.85, 0.14);
  const trWrap = new THREE.Group(); trWrap.add(tr); g.add(trWrap);
  // mast, hub and the main rotor (4 blades)
  g.add(mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.5, 10).translate(-0.2, 1.05, 0), m.dark));
  g.add(mesh(new RoundedBoxGeometry(1.2, 0.32, 0.7, 2, 0.12).translate(-0.4, 0.82, 0), m.white));
  const rotor = new THREE.Group();
  const bl = [new THREE.CylinderGeometry(0.18, 0.18, 0.12, 12)];
  for (let i = 0; i < 4; i++) bl.push(new THREE.BoxGeometry(5.4, 0.04, 0.22).translate(2.7, 0, 0).rotateY(i * Math.PI / 2));
  rotor.add(mesh(merge(bl), m.blade, false));
  rotor.add(new THREE.Mesh(new THREE.CircleGeometry(5.4, 40).rotateX(-Math.PI / 2), m.blur));
  rotor.position.set(-0.2, 1.33, 0); g.add(rotor);
  // skids
  const sk = [];
  for (const z of [-0.72, 0.72]) {
    sk.push(rod(0.05, [-1.6, -1.15, z], [1.5, -1.15, z]), rod(0.05, [1.5, -1.15, z], [1.85, -0.98, z]));
    for (const x of [-0.9, 0.8]) sk.push(rod(0.045, [x, -0.6, z * 0.6], [x, -1.15, z]));
  }
  g.add(mesh(merge(sk), m.dark));
  // NEWS decals both sides, a camera ball under the nose, a red beacon and nav lights
  const dm = new THREE.MeshBasicMaterial({ map: heliDecal(), transparent: true, alphaTest: 0.1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const s of [1, -1]) { const d = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.56), dm); d.position.set(-1.05, 0.05, s * 0.82); if (s < 0) d.rotation.y = Math.PI; g.add(d); }
  g.add(mesh(new THREE.SphereGeometry(0.2, 14, 10).translate(1.8, -0.62, 0), m.dark));
  g.add(mesh(new THREE.SphereGeometry(0.08, 10, 8).translate(1.98, -0.64, 0), m.glass, false));
  g.add(mesh(new THREE.SphereGeometry(0.09, 8, 6).translate(-1.3, 0.92, 0), m.beacon, false));
  g.add(mesh(new THREE.SphereGeometry(0.06, 8, 6).translate(-4.9, 0.28, 0.75), m.green, false), mesh(new THREE.SphereGeometry(0.06, 8, 6).translate(-4.9, 0.28, -0.75), m.red, false));
  // winch under the belly
  g.add(mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.4, 10).rotateX(Math.PI / 2).translate(-0.3, -0.8, 0), m.grey));
  return {
    g, anchor: new THREE.Vector3(-0.3, -0.92, 0), moving: [rotor, trWrap],
    anim(t) { rotor.rotation.y = t * 22; tr.rotation.y = t * 60; },
  };
}

// ------------------------------------------------------------------ blimp
function blimpTexture() {
  if (M.blimpTex) return M.blimpTex;
  // u runs round the envelope, v along it (tail at 0, nose at 1)
  const [c, x] = make(1024, 512);
  const gr = x.createLinearGradient(0, 0, 1024, 0);
  gr.addColorStop(0, '#c9d1de'); gr.addColorStop(0.25, '#f2f5fa'); gr.addColorStop(0.5, '#c9d1de'); gr.addColorStop(0.75, '#f2f5fa'); gr.addColorStop(1, '#c9d1de');
  x.fillStyle = gr; x.fillRect(0, 0, 1024, 512);
  // the panel seams along the length
  x.fillStyle = 'rgba(40,50,70,0.18)';
  for (let i = 0; i < 1024; i += 64) x.fillRect(i, 0, 2, 512);
  // a magenta + cyan stripe pair along both flanks, and the name
  // the flanks sit at u = 0 (= 1) and 0.5 once the lathe is laid along x
  for (const u of [0, 512, 1024]) {
    x.fillStyle = '#ff4df0'; x.fillRect(u - 92, 60, 14, 400);
    x.fillStyle = '#3ff6ff'; x.fillRect(u + 78, 60, 14, 400);
    x.save(); x.translate(u, 256); x.rotate(u === 512 ? Math.PI / 2 : -Math.PI / 2);
    x.fillStyle = '#1b1f3a'; x.font = 'bold 52px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('NEON RAILS', 0, 0);
    x.restore();
  }
  return (M.blimpTex = toTex(c));
}
export function buildBlimp() {
  const m = mats();
  const g = new THREE.Group();
  const L = 22, R = 3.6, prof = [];
  for (let i = 0; i <= 36; i++) {
    const t = i / 36;
    // a fuller nose than tail
    const r = R * (t < 0.62 ? Math.sin((t / 0.62) * Math.PI / 2) ** 0.75 : Math.sqrt(Math.max(0, 1 - ((t - 0.62) / 0.38) ** 2)));
    prof.push(new THREE.Vector2(Math.max(r, 0.001), t * L));
  }
  // lathe along y, then laid along x: tail at -x, nose at +x
  const env = new THREE.LatheGeometry(prof, 36).rotateZ(-Math.PI / 2).translate(-L / 2, 0, 0);
  g.add(mesh(env, std({ map: blimpTexture(), roughness: 0.4, metalness: 0.2 })));
  // four tail fins in a cross
  const fin = new THREE.Shape(); fin.moveTo(0, 0); fin.lineTo(3.4, 0); fin.lineTo(2.6, 2.6); fin.lineTo(0.6, 2.7); fin.lineTo(-0.4, 1.4);
  const fg = new THREE.ExtrudeGeometry(fin, { depth: 0.14, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 }).translate(0, 0, -0.07);
  const finMat = std({ color: 0x1b1f3a, roughness: 0.4, metalness: 0.3 });
  for (let i = 0; i < 4; i++) {
    // each fin's root sits inside the narrowing tail
    const fw = new THREE.Group(), f = mesh(fg, finMat);
    f.position.set(-L / 2 + 1.2, 0.7, 0); fw.add(f); fw.rotation.x = i * Math.PI / 2; g.add(fw);
  }
  // the gondola with a strip of lit windows, and two engine pods with props
  g.add(mesh(new RoundedBoxGeometry(4.4, 1.2, 1.5, 3, 0.4).translate(1.6, -R - 0.35, 0), m.white));
  const win = new THREE.BoxGeometry(3.4, 0.36, 1.52).translate(1.7, -R - 0.25, 0);
  g.add(mesh(win, m.glass, false));
  const wl = [];
  for (let i = 0; i < 7; i++) wl.push(new THREE.BoxGeometry(0.32, 0.26, 1.54).translate(0.2 + i * 0.5, -R - 0.25, 0));
  g.add(mesh(merge(wl), lit(0xffe2a0, 1.2), false));
  const spin = [];
  for (const z of [-1, 1]) {
    g.add(mesh(rod(0.07, [0.6, -R + 0.2, z * 0.6], [0.4, -R - 0.15, z * 1.6]), m.grey));
    g.add(mesh(new THREE.CapsuleGeometry(0.32, 0.9, 4, 12).rotateZ(Math.PI / 2).translate(0.3, -R - 0.2, z * 1.75), m.white));
    const p = prop(1.5, 0.12, m.blade); p.rotation.z = Math.PI / 2; p.position.set(-0.45, -R - 0.2, z * 1.75);
    g.add(p); spin.push(p);
  }
  g.add(mesh(new THREE.SphereGeometry(0.16, 8, 6).translate(0, R + 0.05, 0), m.beacon, false), mesh(new THREE.SphereGeometry(0.16, 8, 6).translate(L / 2 - 0.1, 0, 0), m.strobe, false));
  return {
    g, anchor: new THREE.Vector3(0, -R - 1.0, 0), moving: spin,
    anim(t) { for (const p of spin) p.rotation.y = t * 30; },
  };
}

// Merge every part that never moves into one mesh per material (a rig of six drones would otherwise be
// a hundred draw calls). Parts under `keep` stay as they are. Returns the merged meshes by material.
export function bakeStatic(root, keep) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map(), drop = [];
  const kept = (o) => { for (let p = o; p && p !== root; p = p.parent) if (keep.has(p)) return true; return false; };
  root.traverse((o) => {
    if (!o.isMesh || kept(o) || Array.isArray(o.material)) return;
    let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') geo.deleteAttribute(k);
    const e = groups.get(o.material) || { list: [], shadow: false };
    e.list.push(geo); e.shadow = e.shadow || o.castShadow; groups.set(o.material, e);
    drop.push(o);
  });
  for (const o of drop) o.parent.remove(o);
  const out = new Map();
  for (const [mat, { list, shadow }] of groups) {
    // every geometry in a group needs the same attributes
    const keys = ['position', 'normal', 'uv', 'color'].filter((k) => list.every((g) => g.attributes[k]));
    for (const g of list) for (const k of Object.keys(g.attributes)) if (!keys.includes(k)) g.deleteAttribute(k);
    const m = new THREE.Mesh(mergeGeometries(list), mat); m.castShadow = shadow;
    root.add(m); out.set(mat, m);
  }
  return out;
}
export const flyerMats = mats;

// ------------------------------------------------------------------ the chaser (fallback)
// The patrol drone used when the sculpted model is late to load: a gunmetal hull with yellow hazard
// trim, a red scanner eye in a visor, four ducted rotors on swept arms, grabber claws and a siren.
// Same contract as the sculpted one: { root, rotors, siren, eye }.
export function buildChaserDrone() {
  const m = mats();
  const root = new THREE.Group();
  const hull = std({ color: 0x2b2f3a, metalness: 0.7, roughness: 0.3 });
  const yellow = std({ color: 0xffd21a, metalness: 0.4, roughness: 0.35 });
  const add = (geo, mat, sh = true) => { const x = mesh(geo, mat, sh); root.add(x); return x; };
  // hull: a squashed sphere with a raised spine and a belly plate
  add(new THREE.SphereGeometry(0.56, 28, 18).scale(1.05, 0.72, 1.15), hull);
  add(new RoundedBoxGeometry(0.34, 0.16, 0.9, 2, 0.06).translate(0, 0.38, -0.05), hull);
  add(new THREE.TorusGeometry(0.6, 0.06, 10, 36).scale(1.02, 1.12, 1).rotateX(Math.PI / 2).translate(0, -0.02, 0), yellow);
  add(new THREE.CylinderGeometry(0.34, 0.42, 0.14, 24).translate(0, -0.42, 0), m.dark);
  // visor and the scanner eye (faces +z... the game turns the drone to look at you)
  add(new THREE.SphereGeometry(0.3, 20, 12, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.3, Math.PI * 0.4).scale(1.4, 0.9, 1).translate(0, 0.02, -0.33), m.glass, false);
  const eye = add(new THREE.SphereGeometry(0.15, 16, 12).scale(1, 0.75, 0.6).translate(0, 0.02, -0.58), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2040).multiplyScalar(1.6), toneMapped: false }), false);
  // arms, motor pods, ducts and rotors
  const rotors = [], arms = [], pods = [], ducts = [];
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const px = x * 0.92, pz = z * 0.66;
    arms.push(rod(0.06, [x * 0.42, 0.05, z * 0.32], [px, 0.24, pz]));
    pods.push(new THREE.CylinderGeometry(0.1, 0.12, 0.2, 14).translate(px, 0.24, pz));
    ducts.push(new THREE.TorusGeometry(0.44, 0.04, 8, 30).rotateX(Math.PI / 2).translate(px, 0.32, pz));
    const p = prop(0.8, 0.08, m.blade); p.position.set(px, 0.35, pz); root.add(p); rotors.push(p);
  }
  add(merge(arms), hull);
  add(merge(pods), m.dark);
  add(merge(ducts), yellow);
  // grabber claws folded under the belly
  const claws = [];
  for (const s of [-1, 1]) {
    claws.push(rod(0.035, [s * 0.18, -0.45, 0], [s * 0.26, -0.68, 0.06]), rod(0.03, [s * 0.26, -0.68, 0.06], [s * 0.14, -0.8, 0.12]));
  }
  add(merge(claws), m.grey);
  const siren = add(new THREE.SphereGeometry(0.12, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.46, 0.25), new THREE.MeshBasicMaterial({ color: 0x2060ff }), false);
  return { root, rotors, siren, eye };
}
export { rod as rodGeo, merge as mergeAll, prop as propGeo };
