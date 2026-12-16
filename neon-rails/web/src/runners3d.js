import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// The runners, modelled from scratch in code: every part is real geometry (lathed torsos, tapered
// limbs, sculpted heads with eyes, lids, brows, noses and mouths, hair from dozens of spikes, clumps
// or curls, clothes with collars, zips, pockets, cuffs and piping, sneakers with soles, toe caps and
// laces), coloured per vertex. The paintings were only the reference for shapes and colours.
// Parts are merged per joint and material at the end, so a runner stays a few dozen draw calls.

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const col = (h) => new THREE.Color(h);

// ---------------------------------------------------------------- geometry kit
function paint(geo, c) {
  const pos = geo.attributes.position, n = pos.count, arr = new Float32Array(n * 3), tmp = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const h = typeof c === 'function' ? c(pos.getX(i), pos.getY(i), pos.getZ(i)) : c;
    tmp.set(h);
    arr[i * 3] = tmp.r; arr[i * 3 + 1] = tmp.g; arr[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}
const ell = (rx, ry, rz, ws = 28, hs = 20) => new THREE.SphereGeometry(1, ws, hs).scale(rx, ry, rz);
const capPart = (r, phiLen, ws = 30, hs = 16) => new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, phiLen);
// a tapered limb from y = 0 down to y = -len, rounded ends
function limb(r0, r1, len, seg = 22) {
  const pts = [];
  const n = 10;
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; pts.push(new THREE.Vector2(Math.sin(a) * r0, Math.cos(a) * r0 * 0.6)); }
  for (let i = 1; i < 8; i++) { const t = i / 8; pts.push(new THREE.Vector2(r0 + (r1 - r0) * t, -len * t)); }
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; pts.push(new THREE.Vector2(Math.cos(a) * r1, -len - Math.sin(a) * r1 * 0.6)); }
  return new THREE.LatheGeometry(pts.reverse(), seg);
}
// a lathed body from [radius, y] pairs, squashed front to back
function lathe(profile, zs = 0.75, seg = 36) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  g.scale(1, 1, zs);
  return g;
}
function tube(points, r, segs = 40, rs = 10, closed = false) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => V3(...p)), closed), segs, r, rs, closed);
}
const rbox = (w, h, d, r = 0.03, s = 3) => new RoundedBoxGeometry(w, h, d, s, r);
const cone = (r, h, s = 12) => new THREE.ConeGeometry(r, h, s);
const torus = (R, r, rs = 12, ts = 36, arc = Math.PI * 2) => new THREE.TorusGeometry(R, r, rs, ts, arc);
const cyl = (r0, r1, h, s = 24, open = false) => new THREE.CylinderGeometry(r0, r1, h, s, 1, open);
function place(g, { p = [0, 0, 0], r = [0, 0, 0], s = null } = {}) {
  if (s) g.scale(...(Array.isArray(s) ? s : [s, s, s]));
  if (r[0] || r[1] || r[2]) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r[0], r[1], r[2])));
  g.translate(...p);
  return g;
}

// ---------------------------------------------------------------- materials
function makeMats(rim) {
  const base = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.02 });
  const gloss = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.08 });
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0 });
  for (const m of [base, gloss, skin]) m.onBeforeCompile = rim;
  return { base, gloss, skin };
}

// ---------------------------------------------------------------- the model
// returns the rig groups (same layout as before, so all animation keeps working) with the meshes added
export function buildRunnerModel(spec, { rim, outline, mats, geos }) {
  const S = spec;
  const robot = S.style === 'robot';
  const M = makeMats(rim);
  const glowMat = new THREE.MeshBasicMaterial({ color: S.glow, toneMapped: false });
  const eyeMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  mats.push(M.base, M.gloss, M.skin, glowMat, eyeMat);
  const wobble = [];

  // rig groups (unchanged positions)
  const root = new THREE.Group();
  const spin = new THREE.Group(); spin.position.y = 0.85; root.add(spin);
  const body = new THREE.Group(); body.position.y = -0.85; body.rotation.y = Math.PI; spin.add(body);
  const hips = new THREE.Group(); hips.position.y = 0.81; body.add(hips);
  const torso = new THREE.Group(); torso.position.y = 0.08; hips.add(torso);
  const head = new THREE.Group(); head.position.y = 0.6; torso.add(head);
  const mkArm = (side) => { const sh = new THREE.Group(); sh.position.set(side * 0.29, 0.44, 0); torso.add(sh); const el = new THREE.Group(); el.position.y = -0.27; sh.add(el); return { shoulder: sh, elbow: el }; };
  const mkLeg = (side) => { const hp = new THREE.Group(); hp.position.set(side * 0.12, 0, 0); hips.add(hp); const kn = new THREE.Group(); kn.position.y = -0.38; hp.add(kn); const an = new THREE.Group(); an.position.y = -0.36; kn.add(an); return { hip: hp, knee: kn, ankle: an }; };
  const L = mkArm(-1), R = mkArm(1), LL = mkLeg(-1), RL = mkLeg(1);

  // parts are collected per group and material, merged at the end
  const bins = new Map();
  const add = (group, geo, mat = M.base, c = 0xffffff, ink = false) => {
    if (!geo.attributes.color) paint(geo, c);
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.deleteAttribute('uv1'); g.deleteAttribute('uv2');
    const key = group.uuid + mat.uuid + (ink ? 'i' : '');
    if (!bins.has(key)) bins.set(key, { group, mat, ink, list: [] });
    bins.get(key).list.push(g);
  };
  // pieces that switch on and off (faces, eyelids): kept as separate meshes
  const extra = (group, geo, mat, c) => {
    if (!geo.attributes.color) paint(geo, c);
    const m = new THREE.Mesh(geo, mat);
    group.add(m); geos.push(geo);
    return m;
  };

  const C = {
    skin: S.skin, hair: S.hair, top: S.top, top2: S.top2, pants: S.pants, shoes: S.shoes, sole: S.sole, hat: S.hat, glow: S.glow,
    dark: 0x1c1d26, white: 0xf6f7fb, glove: S.glove ?? 0x22243a,
  };
  const id = S.id;
  let faceSet = null;

  if (robot) buildRobot();
  else buildHuman();

  // merge every bin into one mesh (and one outline mesh where wanted)
  for (const { group, mat, ink, list } of bins.values()) {
    const geo = mergeGeometries(list);
    geos.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    group.add(m);
    if (ink) { const o = new THREE.Mesh(geo, outline); o.castShadow = false; m.add(o); }
  }

  // ------------------------------------------------------------ human
  function buildHuman() {
    torsoAndClothes();
    for (const [side, A] of [[-1, L], [1, R]]) armFor(side, A);
    for (const [side, Lg] of [[-1, LL], [1, RL]]) legFor(side, Lg);
    headFor();
  }

  // torso, hips and everything worn on them
  function torsoAndClothes() {
    const crop = id === 'nova';
    const puffer = id === 'mika';
    const hoodie = id === 'rex' || id === 'pip';
    // hips / trousers seat
    add(hips, place(ell(0.205, 0.15, 0.155), { p: [0, 0.0, 0] }), M.base, C.pants, true);
    add(hips, place(cyl(0.2, 0.205, 0.07, 32), { p: [0, 0.1, 0], s: [1, 1, 0.78] }), M.base, id === 'juno' ? 0x6a4a2a : C.dark); // waistband / belt
    if (id === 'juno') add(hips, place(rbox(0.07, 0.05, 0.02, 0.008), { p: [0, 0.1, 0.13] }), M.gloss, 0xd8b46a); // buckle
    // the torso: a lathed shape, waist to collar
    const prof = [[0.0, -0.08], [0.17, -0.07], [0.18, 0.02], [0.2, 0.14], [0.225, 0.27], [0.235, 0.38], [0.215, 0.46], [0.15, 0.52], [0.085, 0.56], [0.0, 0.57]];
    const torsoGeo = lathe(puffer ? prof.map(([r, y]) => [r * 1.08, y]) : prof, 0.74, 48);
    // colour by region (front panel, side panels, piping): x right, y up, z forward
    const front = (x, y, z) => z > 0;
    const torsoCol = (x, y, z) => {
      if (crop && y < 0.12) return C.skin; // cropped jacket: midriff shows
      if (id === 'zip') return front(x, y, z) && Math.abs(x) < 0.12 ? C.top : C.top2;
      if (id === 'kiko' || id === 'nova') return Math.abs(x) > 0.18 && y > 0.05 ? C.top2 : C.top;
      if (hoodie) return y < 0.0 ? C.top2 : C.top;
      if (id === 'juno') return C.top;
      if (puffer) return C.top;
      return C.top;
    };
    add(torso, paint(torsoGeo, torsoCol), M.base, 0, true);
    // shoulders (deltoids)
    for (const s of [-1, 1]) add(torso, place(ell(0.095, 0.085, 0.09), { p: [s * 0.255, 0.43, 0] }), M.base, C.top);
    // neck
    add(torso, place(cyl(0.07, 0.08, 0.12, 20), { p: [0, 0.6, 0] }), M.skin, C.skin);
    if (id === 'zip') {
      // track jacket: high collar, zip, glowing piping, navy back panel with a chevron
      add(torso, place(cyl(0.11, 0.125, 0.1, 32, true), { p: [0, 0.57, 0.0], s: [1, 1, 0.85] }), M.base, C.top);
      add(torso, place(rbox(0.018, 0.5, 0.012, 0.005), { p: [0, 0.27, 0.172] }), M.gloss, 0x2a2f45);
      for (const s of [-1, 1]) add(torso, tube([[s * 0.12, 0.5, 0.15], [s * 0.13, 0.3, 0.172], [s * 0.12, 0.08, 0.16], [s * 0.1, -0.02, 0.14]], 0.008, 30, 6), glowMat);
      add(torso, tube([[-0.08, 0.32, -0.17], [0, 0.26, -0.18], [0.08, 0.32, -0.17]], 0.016, 20, 6), glowMat); // chevron
      add(torso, tube([[-0.09, 0.22, -0.172], [0, 0.16, -0.18], [0.09, 0.22, -0.172]], 0.016, 20, 6), glowMat);
      add(torso, place(cyl(0.2, 0.2, 0.06, 40, true), { p: [0, -0.02, 0], s: [1, 1, 0.76] }), M.base, C.top); // hem band
    }
    if (id === 'kiko') {
      // tee: white sleeve panels and hem, a V on the back
      add(torso, place(cyl(0.188, 0.188, 0.05, 40, true), { p: [0, -0.04, 0], s: [1, 1, 0.76] }), M.base, C.top);
      add(torso, tube([[-0.14, 0.3, -0.16], [0, 0.18, -0.18], [0.14, 0.3, -0.16]], 0.02, 20, 6), M.base, C.white);
    }
    if (crop) {
      // cropped jacket: hem above the navel, zip, pink piping, high collar
      add(torso, place(cyl(0.21, 0.205, 0.05, 40, true), { p: [0, 0.13, 0], s: [1, 1, 0.77] }), M.base, C.top);
      add(torso, place(cyl(0.11, 0.12, 0.09, 32, true), { p: [0, 0.57, 0.0], s: [1, 1, 0.85] }), M.base, C.top);
      add(torso, place(rbox(0.014, 0.4, 0.01, 0.004), { p: [0, 0.34, 0.174] }), M.gloss, 0xd0d4dc);
      for (const s of [-1, 1]) add(torso, tube([[s * 0.06, 0.52, 0.12], [s * 0.15, 0.4, 0.165], [s * 0.18, 0.2, 0.15], [s * 0.15, 0.14, 0.15]], 0.007, 30, 6), glowMat);
      add(torso, tube([[-0.17, 0.4, -0.13], [0, 0.32, -0.185], [0.17, 0.4, -0.13]], 0.007, 24, 6), glowMat);
    }
    if (hoodie) {
      // hoodie: ribbed hem and kangaroo pocket, hood lying on the back, drawstrings
      add(torso, place(cyl(0.2, 0.19, 0.07, 40, true), { p: [0, -0.04, 0], s: [1, 1, 0.78] }), M.base, C.top2);
      add(torso, place(rbox(0.26, 0.12, 0.04, 0.02), { p: [0, 0.08, 0.135], r: [-0.12, 0, 0] }), M.base, id === 'pip' ? C.top2 : C.top);
      if (id === 'pip') add(torso, place(rbox(0.22, 0.3, 0.03, 0.03), { p: [0, 0.27, 0.16], r: [-0.08, 0, 0] }), M.base, C.top2);
      for (const s of [-1, 1]) add(torso, tube([[s * 0.04, 0.52, 0.12], [s * 0.05, 0.4, 0.17], [s * 0.045, 0.32, 0.18]], 0.008, 12, 6), M.base, C.white);
      if (id === 'rex') add(torso, place(torus(0.14, 0.055, 12, 30, Math.PI * 1.1), { p: [0, 0.5, -0.12], r: [Math.PI / 2 + 0.5, 0, Math.PI * 0.95] }), M.base, C.top);
    }
    if (id === 'juno') {
      // utility vest over the top, with pockets
      const vest = lathe([[0.0, 0.0], [0.19, 0.0], [0.205, 0.14], [0.228, 0.27], [0.235, 0.38], [0.2, 0.47], [0.0, 0.48]], 0.76, 48);
      add(torso, paint(vest, (x, y, z) => (z > 0 && Math.abs(x) < 0.03 ? C.top : 0xc89a5a)), M.base, 0, true);
      for (const [x, y] of [[-0.11, 0.3], [0.11, 0.3], [-0.12, 0.13], [0.12, 0.13]]) add(torso, place(rbox(0.09, 0.08, 0.035, 0.012), { p: [x, y, 0.16] }), M.base, 0xb7864a);
      add(torso, place(cyl(0.1, 0.11, 0.07, 32, true), { p: [0, 0.56, 0], s: [1, 1, 0.85] }), M.base, C.top);
    }
    if (puffer) {
      // puffer jacket: quilted rings all the way up, a high padded collar, cyan zip
      for (let y = 0.0; y < 0.48; y += 0.075) {
        const r = 0.2 + Math.sin(Math.min(1, (y + 0.05) / 0.4) * Math.PI / 2) * 0.04;
        add(torso, place(torus(r, 0.04, 12, 44), { p: [0, y, 0], r: [Math.PI / 2, 0, 0], s: [1, 0.78, 1] }), M.base, C.top);
      }
      add(torso, place(torus(0.115, 0.05, 12, 36), { p: [0, 0.56, 0], r: [Math.PI / 2, 0, 0], s: [1, 0.85, 1] }), M.base, C.top);
      add(torso, place(rbox(0.016, 0.52, 0.012, 0.005), { p: [0, 0.27, 0.205] }), M.gloss, C.top2);
    }
    // crossbody strap and bag / pouch
    if (id === 'zip' || id === 'kiko' || id === 'juno') {
      const strap = [[0.2, 0.5, 0.12], [0.08, 0.38, 0.19], [-0.08, 0.2, 0.2], [-0.2, 0.02, 0.17], [-0.25, -0.05, 0.05], [-0.22, -0.04, -0.12], [-0.05, 0.2, -0.2], [0.12, 0.4, -0.17], [0.2, 0.5, 0.12]];
      add(torso, tube(strap, 0.016, 80, 6, true), M.base, id === 'kiko' ? 0x23253a : 0x1e2a4a);
      if (id === 'zip') {
        add(torso, place(rbox(0.1, 0.2, 0.26, 0.035), { p: [-0.27, -0.06, 0.04] }), M.base, 0x24305a, true);
        add(torso, place(rbox(0.105, 0.09, 0.27, 0.03), { p: [-0.275, 0.04, 0.04] }), M.base, 0x1c2648);
      } else if (id === 'kiko') {
        add(torso, place(rbox(0.07, 0.1, 0.12, 0.03), { p: [-0.25, -0.02, 0.1] }), M.base, C.white, true);
      } else add(hips, place(rbox(0.16, 0.12, 0.1, 0.03), { p: [-0.18, 0.02, 0.1] }), M.base, 0xc89a5a, true);
    }
    // the scarf (Rex): wound round the neck, one long striped tail that flaps behind
    if (id === 'rex') {
      const stripe = (x, y, z) => (Math.floor((y + z * 1.5 + 1) * 18) % 2 ? C.top2 : C.top);
      add(torso, paint(place(torus(0.13, 0.06, 14, 40), { p: [0, 0.58, 0.01], r: [Math.PI / 2 - 0.15, 0, 0], s: [1, 1, 0.9] }), (x, y, z) => (Math.floor((Math.atan2(z, x) + 4) * 4) % 2 ? 0xffc928 : 0xe8402c)), M.base, 0, true);
      add(torso, paint(place(rbox(0.11, 0.24, 0.04, 0.015), { p: [0.05, 0.4, 0.17], r: [0.15, 0, 0.1] }), (x, y, z) => (Math.floor((y + 1) * 22) % 2 ? 0xffc928 : 0xe8402c)), M.base, 0);
      const tailPivot = new THREE.Group(); tailPivot.position.set(0.08, 0.55, -0.16); torso.add(tailPivot);
      add(tailPivot, paint(place(rbox(0.11, 0.42, 0.04, 0.015), { p: [0, -0.2, 0] }), (x, y, z) => (Math.floor((y + 1) * 20) % 2 ? 0xffc928 : 0xe8402c)), M.base, 0, true);
      wobble.push({ obj: tailPivot, axis: 'x', base: 0.4, amp: 1.5, k: 55, c: 4 });
    }
    // two fluffy fox tails (Pip)
    if (id === 'pip') {
      for (const s of [-1, 1]) {
        const piv = new THREE.Group(); piv.position.set(s * 0.1, -0.02, -0.14); hips.add(piv);
        const tail = [];
        for (let i = 0; i <= 8; i++) {
          const t = i / 8, r = 0.05 + Math.sin(t * Math.PI) * 0.07;
          tail.push(paint(place(ell(r, r, r, 16, 12), { p: [s * t * 0.18, -0.05 + t * 0.12, -t * 0.32] }), t > 0.82 ? 0xfff0dc : C.top));
        }
        for (const g of tail) add(piv, g, M.base);
        wobble.push({ obj: piv, axis: 'y', base: s * 0.25, amp: 0.8, k: 50, c: 4 });
      }
    }
  }

  // arms: deltoid sleeve, forearm, cuff, hand with fingers
  function armFor(side, A) {
    const shortSleeve = id === 'kiko';
    const sleeveCol = id === 'zip' ? C.top : id === 'pip' ? C.top2 : C.top;
    add(A.shoulder, limb(0.092, 0.078, 0.27, 24), M.base, shortSleeve ? C.skin : sleeveCol, true);
    if (shortSleeve) {
      add(A.shoulder, place(limb(0.095, 0.088, 0.11, 24), { p: [0, 0.01, 0] }), M.base, C.top, true);
      add(A.shoulder, place(cyl(0.09, 0.09, 0.035, 24, true), { p: [0, -0.115, 0] }), M.base, C.white);
      add(A.shoulder, place(cyl(0.078, 0.08, 0.07, 24), { p: [0, -0.2, 0] }), M.base, 0x2a2c40); // elbow pad
    }
    if (id === 'zip') add(A.shoulder, tube([[side * 0.055, 0, 0.06], [side * 0.07, -0.15, 0.04], [side * 0.06, -0.27, 0.03]], 0.008, 16, 6), glowMat);
    if (id === 'nova') add(A.shoulder, tube([[side * 0.08, -0.02, 0], [side * 0.072, -0.14, 0], [side * 0.066, -0.27, 0]], 0.007, 16, 6), glowMat);
    const foreCol = shortSleeve || id === 'nova' ? C.skin : sleeveCol;
    add(A.elbow, limb(0.076, 0.062, 0.2, 24), M.base, foreCol, true);
    if (id === 'nova') {
      // taped forearms, pink and white
      add(A.elbow, paint(place(cyl(0.064, 0.058, 0.13, 24), { p: [0, -0.15, 0] }), (x, y, z) => (Math.floor((y + x * 0.5 + 1) * 40) % 2 ? 0xff7ad9 : 0xf4f0f4)), M.base, 0);
    } else if (id === 'zip' || id === 'rex' || id === 'pip' || id === 'mika' || id === 'juno') {
      add(A.elbow, place(cyl(0.068, 0.064, 0.05, 24), { p: [0, -0.17, 0] }), M.base, id === 'zip' ? C.top2 : id === 'rex' ? C.top2 : C.top);
    }
    // the hand: palm, four fingers, a thumb (gloves leave the fingers bare where they're fingerless)
    const gloveCol = id === 'mika' ? 0x2a3256 : id === 'juno' ? 0x1e5a5f : id === 'nova' ? 0xf4f0f4 : C.glove;
    const fingerCol = id === 'mika' || id === 'nova' ? gloveCol : C.skin;
    add(A.elbow, place(ell(0.06, 0.07, 0.038, 18, 12), { p: [0, -0.255, 0.0] }), M.skin, gloveCol, true);
    for (let f = 0; f < 4; f++) {
      const x = (f - 1.5) * 0.024 * -side;
      add(A.elbow, place(limb(0.015, 0.013, 0.05, 10), { p: [x * 1.15, -0.31, 0.008], r: [0.25, 0, 0] }), M.skin, fingerCol);
    }
    add(A.elbow, place(limb(0.013, 0.012, 0.04, 10), { p: [side * -0.045, -0.26, 0.02], r: [0.3, 0, side * 0.7] }), M.skin, fingerCol);
  }

  // legs: baggy trousers with cargo pockets, cuffs, knee pads; chunky sneakers or boots
  function legFor(side, Lg) {
    const pantsCol = C.pants;
    const baggy = id !== 'mika';
    add(Lg.hip, limb(baggy ? 0.118 : 0.11, baggy ? 0.1 : 0.098, 0.37, 26), M.base, pantsCol, true);
    if (id !== 'kiko' || true) add(Lg.hip, place(rbox(0.05, 0.13, 0.1, 0.02), { p: [side * 0.112, -0.2, 0.01] }), M.base, pantsCol); // cargo pocket
    if (id === 'nova' || id === 'pip') add(Lg.hip, place(rbox(0.012, 0.36, 0.03, 0.005), { p: [side * 0.117, -0.18, 0] }), id === 'nova' ? glowMat : M.base, 0xfff0dc); // side stripe
    add(Lg.knee, limb(baggy ? 0.104 : 0.098, 0.085, 0.3, 26), M.base, pantsCol, true);
    // a gathered cuff at the ankle (joggers) or a padded boot top
    add(Lg.knee, place(cyl(0.075, 0.07, 0.05, 24), { p: [0, -0.31, 0] }), M.base, id === 'kiko' ? C.white : pantsCol);
    if (id === 'kiko') {
      add(Lg.knee, place(ell(0.08, 0.085, 0.05, 20, 14), { p: [0, 0.0, 0.07] }), M.gloss, 0x24263c, true); // knee pad
      add(Lg.knee, place(torus(0.062, 0.012, 8, 24), { p: [0, 0.0, 0.11] }), M.base, 0xff8a2a);
    }
    if (id === 'mika') add(Lg.knee, place(ell(0.075, 0.08, 0.04, 20, 14), { p: [0, 0.0, 0.075] }), M.base, pantsCol); // padded knee
    if (id === 'nova') add(Lg.knee, tube([[side * 0.1, 0.05, 0], [side * 0.095, -0.15, 0], [side * 0.085, -0.3, 0]], 0.007, 16, 6), glowMat);
    shoeFor(side, Lg.ankle);
  }

  function shoeFor(side, An) {
    const boot = id === 'mika';
    const sh = C.shoes, so = C.sole;
    // sole, upper, toe cap, tongue, laces, heel tab, side stripe
    add(An, place(rbox(0.19, 0.06, 0.36, 0.025), { p: [0, -0.05, 0.05] }), M.gloss, so, true);
    add(An, place(rbox(0.195, 0.015, 0.365, 0.006), { p: [0, -0.02, 0.05] }), M.gloss, id === 'kiko' || id === 'pip' ? 0xffffff : sh);
    add(An, place(ell(0.098, boot ? 0.13 : 0.085, 0.17, 26, 16), { p: [0, boot ? 0.05 : 0.02, 0.04] }), M.gloss, sh, true);
    add(An, place(ell(0.085, 0.05, 0.08, 20, 12), { p: [0, 0.0, 0.17] }), M.gloss, so); // toe cap
    if (!boot) {
      add(An, place(rbox(0.09, 0.09, 0.05, 0.02), { p: [0, 0.08, 0.09], r: [-0.5, 0, 0] }), M.base, sh); // tongue
      for (let i = 0; i < 3; i++) add(An, place(rbox(0.09, 0.012, 0.014, 0.004), { p: [0, 0.07 - i * 0.022, 0.11 + i * 0.022], r: [-0.6, 0, 0] }), M.base, 0xffffff);
      add(An, place(rbox(0.06, 0.08, 0.03, 0.012), { p: [0, 0.06, -0.1] }), M.base, id === 'rex' ? 0xffc928 : so); // heel tab
      add(An, tube([[side * 0.099, -0.005, 0.12], [side * 0.1, 0.03, 0.03], [side * 0.098, 0.0, -0.06]], 0.012, 16, 6), M.base, id === 'zip' ? 0x3ff6ff : id === 'rex' ? 0xffc928 : id === 'nova' ? 0xff4df0 : 0xffffff);
    } else {
      add(An, place(cyl(0.09, 0.095, 0.06, 24), { p: [0, 0.14, 0.0] }), M.base, 0xdfe8f2); // boot cuff
      for (const y of [0.02, 0.08]) add(An, place(rbox(0.205, 0.02, 0.2, 0.008), { p: [0, y, 0.03] }), M.base, C.top2);
    }
  }

  // the head: skull and jaw, ears, nose, eyes with lids, brows, mouth; then hair and headwear
  function headFor() {
    const sk = C.skin;
    add(head, place(ell(0.245, 0.265, 0.245, 40, 30), { p: [0, 0.28, 0] }), M.skin, sk, true);
    add(head, place(ell(0.19, 0.15, 0.18, 32, 22), { p: [0, 0.15, 0.045] }), M.skin, sk); // jaw and cheeks
    for (const s of [-1, 1]) {
      add(head, place(ell(0.035, 0.065, 0.05, 16, 12), { p: [s * 0.245, 0.25, -0.01] }), M.skin, sk);
      add(head, place(ell(0.018, 0.04, 0.03, 12, 10), { p: [s * 0.262, 0.25, 0.0] }), M.skin, new THREE.Color(sk).multiplyScalar(0.8).getHex());
    }
    add(head, place(ell(0.028, 0.035, 0.032, 16, 12), { p: [0, 0.205, 0.255] }), M.skin, new THREE.Color(sk).multiplyScalar(0.95).getHex()); // nose
    if (id !== 'zip') faceSet = humanFace(); else faceSet = visorFace();
    hairFor();
  }

  function humanFace() {
    const eyeY = 0.29, eyeX = 0.088, eyeZ = 0.222;
    const irisCol = { kiko: 0x5a3a20, nova: 0x4a2a18, rex: 0x3a2414, juno: 0x5a4430, mika: 0x2a1a14, pip: 0x3a2414 }[id] || 0x3a2a1e;
    const open = new THREE.Group(), closed = new THREE.Group(), happy = new THREE.Group(), ouch = new THREE.Group();
    for (const g of [open, closed, happy, ouch]) head.add(g);
    for (const s of [-1, 1]) {
      // open eyes: white, iris, pupil, a highlight, an upper lid line
      const x = s * eyeX;
      extra(open, place(ell(0.048, 0.06, 0.03, 24, 16), { p: [x, eyeY, eyeZ] }), eyeMat, 0xffffff);
      extra(open, place(new THREE.CircleGeometry(0.03, 24), { p: [x + s * 0.002, eyeY - 0.004, eyeZ + 0.031] }), eyeMat, irisCol);
      extra(open, place(new THREE.CircleGeometry(0.016, 20), { p: [x + s * 0.002, eyeY - 0.004, eyeZ + 0.032] }), eyeMat, 0x101014);
      extra(open, place(new THREE.CircleGeometry(0.008, 12), { p: [x + s * 0.012, eyeY + 0.012, eyeZ + 0.033] }), eyeMat, 0xffffff);
      extra(open, tube([[x - 0.045, eyeY + 0.035, eyeZ + 0.004], [x, eyeY + 0.058, eyeZ + 0.022], [x + 0.045, eyeY + 0.035, eyeZ + 0.004]], 0.007, 12, 6), eyeMat, 0x1a1418);
      // closed (blink): a lid line; happy: arcs; ouch: wide eyes
      extra(closed, tube([[x - 0.045, eyeY + 0.004, eyeZ + 0.016], [x, eyeY - 0.012, eyeZ + 0.03], [x + 0.045, eyeY + 0.004, eyeZ + 0.016]], 0.008, 12, 6), eyeMat, 0x1a1418);
      extra(happy, tube([[x - 0.045, eyeY - 0.008, eyeZ + 0.016], [x, eyeY + 0.022, eyeZ + 0.032], [x + 0.045, eyeY - 0.008, eyeZ + 0.016]], 0.009, 12, 6), eyeMat, 0x1a1418);
      extra(ouch, place(ell(0.056, 0.07, 0.03, 24, 16), { p: [x, eyeY + 0.004, eyeZ] }), eyeMat, 0xffffff);
      extra(ouch, place(new THREE.CircleGeometry(0.018, 20), { p: [x, eyeY + 0.004, eyeZ + 0.031] }), eyeMat, 0x101014);
      // brows, slightly angled per runner
      const tilt = id === 'rex' || id === 'nova' ? 0.012 : 0;
      add(head, tube([[x - s * 0.04, eyeY + 0.085 - tilt, eyeZ + 0.012], [x, eyeY + 0.1, eyeZ + 0.022], [x + s * 0.045, eyeY + 0.09 + tilt, eyeZ + 0.008]], 0.011, 12, 6), M.base, C.hair);
    }
    // mouths
    extra(open, tube([[-0.05, 0.135, 0.236], [0, 0.118, 0.247], [0.05, 0.138, 0.236]], 0.008, 16, 6), eyeMat, 0x6a2a2a);
    extra(closed, tube([[-0.05, 0.135, 0.236], [0, 0.118, 0.247], [0.05, 0.138, 0.236]], 0.008, 16, 6), eyeMat, 0x6a2a2a);
    extra(happy, place(ell(0.06, 0.035, 0.02, 20, 12, ), { p: [0, 0.13, 0.238] }), eyeMat, 0x5a1a22);
    extra(happy, place(rbox(0.08, 0.016, 0.01, 0.004), { p: [0, 0.148, 0.252] }), eyeMat, 0xffffff);
    extra(ouch, place(torus(0.02, 0.008, 8, 20), { p: [0, 0.125, 0.244] }), eyeMat, 0x5a1a22);
    // freckles for Kiko
    if (id === 'kiko') for (const s of [-1, 1]) for (let i = 0; i < 4; i++) add(head, place(new THREE.CircleGeometry(0.005, 8), { p: [s * (0.1 + (i % 2) * 0.02), 0.22 + Math.floor(i / 2) * 0.016, 0.228] }), M.skin, 0xc8763c);
    return { sets: [open, closed, happy, ouch] };
  }

  // Zip's visor: a glowing band round the front of the head; his eyes are shapes of light on it
  function visorFace() {
    add(head, place(cyl(0.258, 0.258, 0.095, 48, true, ), { p: [0, 0.3, 0.0], s: [1, 1, 1] }), M.gloss, 0x2a3b52);
    const glass = new THREE.MeshBasicMaterial({ color: new THREE.Color(C.glow).multiplyScalar(0.9), transparent: true, opacity: 0.85, toneMapped: false });
    mats.push(glass);
    const band = new THREE.CylinderGeometry(0.262, 0.262, 0.09, 48, 1, true, -1.25, 2.5);
    const vm = new THREE.Mesh(paint(place(band, { p: [0, 0.3, 0] }), 0xffffff), glass); head.add(vm); geos.push(band);
    const open = new THREE.Group(), closed = new THREE.Group(), happy = new THREE.Group(), ouch = new THREE.Group();
    for (const g of [open, closed, happy, ouch]) head.add(g);
    const lit = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); mats.push(lit);
    for (const s of [-1, 1]) {
      const x = s * 0.09, z = 0.252;
      extra(open, place(ell(0.034, 0.024, 0.01, 18, 10), { p: [x, 0.3, z] }), lit, 0xffffff);
      extra(closed, place(rbox(0.06, 0.012, 0.01, 0.004), { p: [x, 0.3, z] }), lit, 0xffffff);
      extra(happy, tube([[x - 0.035, 0.288, z], [x, 0.318, z + 0.006], [x + 0.035, 0.288, z]], 0.007, 12, 6), lit, 0xffffff);
      extra(ouch, place(torus(0.026, 0.007, 8, 20), { p: [x, 0.3, z] }), lit, 0xffffff);
    }
    extra(open, tube([[-0.045, 0.14, 0.236], [0, 0.125, 0.246], [0.045, 0.142, 0.236]], 0.008, 16, 6), eyeMat, 0x6a2a2a);
    extra(closed, tube([[-0.045, 0.14, 0.236], [0, 0.125, 0.246], [0.045, 0.142, 0.236]], 0.008, 16, 6), eyeMat, 0x6a2a2a);
    extra(happy, place(ell(0.055, 0.032, 0.02, 20, 12), { p: [0, 0.135, 0.238] }), eyeMat, 0x5a1a22);
    extra(ouch, place(torus(0.018, 0.007, 8, 20), { p: [0, 0.13, 0.244] }), eyeMat, 0x5a1a22);
    return { sets: [open, closed, happy, ouch] };
  }

  // hair and headwear
  function hairFor() {
    const hc = C.hair;
    const spikes = (n, len, spread, back = 0.0) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, ring = i % 3;
        const tilt = 0.35 + ring * 0.35;
        const r = 0.05 + ring * 0.07;
        const x = Math.cos(a) * r, z = Math.sin(a) * r - back;
        const L = len * (0.75 + ((i * 37) % 10) / 25);
        add(head, place(cone(0.055 - ring * 0.008, L, 10), { p: [x * 1.6, 0.47 + (2 - ring) * 0.02 - ring * 0.05, z * 1.6], r: [Math.sin(a) * tilt * spread, 0, -Math.cos(a) * tilt * spread] }), M.base, hc);
      }
    };
    const cap = (phi, sc = 1.04, p = [0, 0.3, -0.012], rx = -0.25) => add(head, place(capPart(0.255 * sc, phi, 36, 18), { p, r: [rx, 0, 0] }), M.base, hc, true);
    // the back of the head: hair all the way down to the nape (the run camera sees this side most)
    const backHair = (sc = 1.05) => add(head, place(new THREE.SphereGeometry(0.255 * sc, 36, 20, Math.PI + 0.25, Math.PI - 0.5, 0, Math.PI * 0.78), { p: [0, 0.29, -0.01] }), M.base, hc, true);
    if (id !== 'pip' && id !== 'kiko') backHair(id === 'juno' ? 1.1 : id === 'nova' ? 1.07 : 1.05);
    if (id === 'zip' || id === 'rex') {
      cap(Math.PI * 0.52);
      spikes(22, 0.2, 1.0, 0.03);
      // a few short ones over the forehead
      for (const x of [-0.12, -0.04, 0.05, 0.13]) add(head, place(cone(0.045, 0.12, 10), { p: [x, 0.47, 0.17], r: [0.9, 0, -x * 2] }), M.base, hc);
    } else if (id === 'nova') {
      // choppy hot-pink cut, swept to one side
      cap(Math.PI * 0.55, 1.06);
      for (let i = 0; i < 16; i++) {
        const a = -0.4 + (i / 15) * 3.4, r = 0.24;
        add(head, place(cone(0.06, 0.2, 10), { p: [Math.cos(a) * r * 0.9 + 0.03, 0.44 - Math.abs(Math.sin(a)) * 0.04, Math.sin(a) * r * 0.9 - 0.04], r: [Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.5] }), M.base, hc);
      }
      add(head, place(ell(0.17, 0.06, 0.08, 20, 12), { p: [0.06, 0.44, 0.18], r: [0.5, 0, -0.35] }), M.base, hc); // fringe sweep
    } else if (id === 'juno') {
      // curls under a teal cap
      for (let i = 0; i < 26; i++) {
        const a = Math.PI * 0.15 + (i / 25) * Math.PI * 1.7;
        const y = 0.2 + (i % 3) * 0.05;
        add(head, place(ell(0.05, 0.05, 0.05, 12, 10), { p: [Math.cos(a) * 0.25, y, -Math.abs(Math.sin(a)) * 0.2 + 0.02] }), M.base, hc);
      }
      add(head, place(capPart(0.27, Math.PI * 0.5, 36, 16), { p: [0, 0.33, 0] }), M.base, C.hat, true);
      add(head, place(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 30, 1, false, -Math.PI / 2, Math.PI), { p: [0, 0.37, 0.2], r: [-0.18, 0, 0], s: [1, 1, 0.9] }), M.base, C.hat);
      add(head, place(ell(0.03, 0.02, 0.03, 10, 8), { p: [0, 0.6, 0] }), M.base, C.hat);
      // round glasses
      for (const s of [-1, 1]) add(head, place(torus(0.05, 0.008, 8, 28), { p: [s * 0.088, 0.29, 0.255] }), M.gloss, 0x1a1418);
      add(head, place(rbox(0.05, 0.01, 0.01, 0.003), { p: [0, 0.3, 0.262] }), M.gloss, 0x1a1418);
      for (const s of [-1, 1]) add(head, tube([[s * 0.137, 0.29, 0.25], [s * 0.24, 0.3, 0.1], [s * 0.25, 0.29, 0.0]], 0.006, 10, 6), M.gloss, 0x1a1418);
    } else if (id === 'kiko') {
      // knitted beanie (ribbed), a rolled cuff, ginger tufts poking out
      const beanie = place(capPart(0.275, Math.PI * 0.53, 48, 20), { p: [0, 0.33, -0.01] });
      add(head, paint(beanie, (x, y, z) => (Math.floor((Math.atan2(z, x) + 4) * 14) % 2 ? C.hat : new THREE.Color(C.hat).multiplyScalar(0.86).getHex())), M.base, 0, true);
      add(head, place(torus(0.262, 0.04, 12, 48), { p: [0, 0.34, -0.01], r: [Math.PI / 2, 0, 0] }), M.base, C.hat);
      for (let i = 0; i < 12; i++) {
        const a = Math.PI * 0.1 + (i / 11) * Math.PI * 0.8;
        add(head, place(cone(0.04, 0.11, 8), { p: [Math.cos(a) * 0.22, 0.29, Math.sin(a) * 0.2 + 0.02], r: [Math.sin(a) * 1.9, 0, -Math.cos(a) * 1.9] }), M.base, hc);
      }
      for (let i = 0; i < 8; i++) {
        const a = Math.PI * 1.1 + (i / 7) * Math.PI * 0.8;
        add(head, place(cone(0.045, 0.12, 8), { p: [Math.cos(a) * 0.23, 0.25, Math.sin(a) * 0.23], r: [Math.sin(a) * 2.3, 0, -Math.cos(a) * 2.3] }), M.base, hc);
      }
    } else if (id === 'mika') {
      // messy black hair and ski goggles pushed up on the forehead
      cap(Math.PI * 0.55, 1.05);
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        add(head, place(cone(0.05, 0.15, 8), { p: [Math.cos(a) * 0.2, 0.47, Math.sin(a) * 0.2], r: [Math.sin(a) * 1.3, 0, -Math.cos(a) * 1.3] }), M.base, hc);
      }
      add(head, place(torus(0.262, 0.022, 10, 48), { p: [0, 0.41, 0], r: [Math.PI / 2 - 0.2, 0, 0] }), M.base, 0x23253a);
      add(head, place(rbox(0.28, 0.1, 0.06, 0.035), { p: [0, 0.46, 0.235], r: [-0.35, 0, 0] }), M.gloss, 0xeef3f8, true);
      const lens = new THREE.MeshBasicMaterial({ color: new THREE.Color(C.glow), toneMapped: false }); mats.push(lens);
      add(head, place(rbox(0.24, 0.07, 0.02, 0.025), { p: [0, 0.46, 0.268], r: [-0.35, 0, 0] }), lens, 0xffffff);
    } else if (id === 'pip') {
      // fox hood: a big hood round the head, pointed ears with cream insides, a cream trim round the face
      add(head, place(new THREE.SphereGeometry(0.305, 40, 22, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0, Math.PI * 0.74), { p: [0, 0.28, -0.02] }), M.base, C.hat, true);
      add(head, place(torus(0.24, 0.035, 10, 44, Math.PI * 1.3), { p: [0, 0.27, 0.19], r: [0, 0, -Math.PI * 0.15] }), M.base, 0xfff0dc);
      for (const s of [-1, 1]) {
        add(head, place(cone(0.1, 0.24, 4), { p: [s * 0.17, 0.66, -0.04], r: [0, Math.PI / 4, s * -0.35] }), M.base, C.hat, true);
        add(head, place(cone(0.055, 0.14, 4), { p: [s * 0.168, 0.64, 0.03], r: [0, Math.PI / 4, s * -0.35] }), M.base, 0xfff0dc);
      }
      for (const x of [-0.08, 0, 0.08]) add(head, place(cone(0.05, 0.12, 8), { p: [x, 0.47, 0.18], r: [1.1, 0, -x * 3] }), M.base, hc); // fringe under the hood
    } else {
      cap(Math.PI * 0.55);
    }
  }

  // ------------------------------------------------------------ robot (Byte)
  function buildRobot() {
    const g1 = C.skin, g2 = 0x8a94a3, cy = C.glow;
    // pelvis and torso: rounded armour with a chest panel and a glowing core
    add(hips, place(rbox(0.36, 0.2, 0.26, 0.06), { p: [0, 0.02, 0] }), M.gloss, g2, true);
    add(torso, place(rbox(0.46, 0.46, 0.32, 0.09), { p: [0, 0.27, 0] }), M.gloss, g1, true);
    add(torso, place(rbox(0.3, 0.22, 0.04, 0.04), { p: [0, 0.3, 0.16] }), M.gloss, g2);
    add(torso, place(torus(0.055, 0.014, 10, 28), { p: [0, 0.3, 0.185] }), glowMat);
    for (const y of [0.1, 0.45]) add(torso, place(rbox(0.47, 0.018, 0.33, 0.006), { p: [0, y, 0] }), glowMat);
    add(torso, tube([[0.2, 0.5, 0.14], [0, 0.3, 0.19], [-0.2, 0.06, 0.15]], 0.016, 30, 6), M.base, 0x2a2f3a);
    add(torso, place(cyl(0.07, 0.08, 0.14, 20), { p: [0, 0.56, 0] }), M.gloss, g2);
    // head: a rounded monitor with a dark screen, antenna, ear discs
    add(head, place(rbox(0.5, 0.42, 0.42, 0.1, 4), { p: [0, 0.27, 0] }), M.gloss, g1, true);
    add(head, place(rbox(0.4, 0.28, 0.03, 0.06), { p: [0, 0.27, 0.205] }), M.gloss, 0x10141c);
    for (const s of [-1, 1]) { add(head, place(cyl(0.085, 0.085, 0.06, 28), { p: [s * 0.27, 0.27, 0], r: [0, 0, Math.PI / 2] }), M.gloss, g2); add(head, place(torus(0.05, 0.01, 8, 24), { p: [s * 0.302, 0.27, 0], r: [0, Math.PI / 2, 0] }), glowMat); }
    const helix = [];
    for (let i = 0; i <= 40; i++) { const t = i / 40; helix.push([0.12 + Math.cos(t * 30) * 0.018, 0.48 + t * 0.2, Math.sin(t * 30) * 0.018]); }
    add(head, tube(helix, 0.006, 120, 5), M.gloss, g2);
    add(head, place(ell(0.035, 0.035, 0.035), { p: [0.12, 0.7, 0] }), glowMat);
    // the screen face: drawn in code, four expressions
    const faces = [];
    const S2 = 128;
    for (let k = 0; k < 4; k++) {
      const c = document.createElement('canvas'); c.width = S2; c.height = S2 * 0.7;
      const x = c.getContext('2d');
      x.strokeStyle = x.fillStyle = '#' + new THREE.Color(cy).getHexString(); x.lineWidth = 7; x.lineCap = 'round';
      x.shadowColor = x.fillStyle; x.shadowBlur = 10;
      const ey = 34, ex = [40, 88];
      if (k === 0) { for (const e of ex) { x.beginPath(); x.arc(e, ey, 7, 0, 7); x.fill(); } x.beginPath(); x.arc(64, 52, 16, 0.2, Math.PI - 0.2); x.stroke(); }
      if (k === 1) { for (const e of ex) { x.beginPath(); x.moveTo(e - 9, ey); x.lineTo(e + 9, ey); x.stroke(); } x.beginPath(); x.arc(64, 52, 16, 0.2, Math.PI - 0.2); x.stroke(); }
      if (k === 2) { for (const e of ex) { x.beginPath(); x.moveTo(e - 9, ey + 4); x.lineTo(e, ey - 5); x.lineTo(e + 9, ey + 4); x.stroke(); } x.beginPath(); x.arc(64, 50, 20, 0.1, Math.PI - 0.1); x.stroke(); }
      if (k === 3) { for (const e of ex) { x.beginPath(); x.moveTo(e - 7, ey - 7); x.lineTo(e + 7, ey + 7); x.moveTo(e + 7, ey - 7); x.lineTo(e - 7, ey + 7); x.stroke(); } x.beginPath(); x.moveTo(44, 66); for (let i = 0; i <= 8; i++) x.lineTo(44 + i * 5, 66 + (i % 2 ? -5 : 5)); x.stroke(); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false }); mats.push(m);
      const geo = new THREE.PlaneGeometry(0.36, 0.25); geos.push(geo);
      const mesh = new THREE.Mesh(geo, m); mesh.position.set(0, 0.27, 0.222); mesh.visible = k === 0;
      head.add(mesh); faces.push(mesh);
    }
    faceSet = { sets: faces };
    // limbs: segmented, glowing joint rings, claw hands; legs into chunky boots
    for (const [side, A] of [[-1, L], [1, R]]) {
      add(A.shoulder, place(ell(0.1, 0.1, 0.1, 24, 16), { p: [0, 0, 0] }), M.gloss, g2, true);
      add(A.shoulder, limb(0.075, 0.068, 0.24, 20), M.gloss, g1, true);
      add(A.shoulder, place(torus(0.075, 0.012, 8, 24), { p: [0, -0.26, 0], r: [Math.PI / 2, 0, 0] }), glowMat);
      add(A.elbow, limb(0.068, 0.06, 0.18, 20), M.gloss, g1, true);
      add(A.elbow, place(rbox(0.11, 0.1, 0.09, 0.03), { p: [0, -0.25, 0] }), M.gloss, g2, true);
      for (let f = 0; f < 3; f++) add(A.elbow, place(rbox(0.025, 0.06, 0.03, 0.01), { p: [(f - 1) * 0.032, -0.32, 0.02] }), M.gloss, g2);
    }
    for (const [side, Lg] of [[-1, LL], [1, RL]]) {
      add(Lg.hip, limb(0.095, 0.085, 0.34, 20), M.gloss, g1, true);
      add(Lg.hip, place(torus(0.088, 0.012, 8, 24), { p: [0, -0.37, 0], r: [Math.PI / 2, 0, 0] }), glowMat);
      add(Lg.knee, limb(0.088, 0.08, 0.3, 20), M.gloss, g1, true);
      add(Lg.ankle, place(rbox(0.2, 0.15, 0.36, 0.05), { p: [0, 0.03, 0.05] }), M.gloss, g2, true);
      add(Lg.ankle, place(rbox(0.21, 0.05, 0.37, 0.02), { p: [0, -0.04, 0.05] }), M.gloss, 0x2a2f3a);
      add(Lg.ankle, place(rbox(0.2, 0.015, 0.2, 0.005), { p: [0, 0.07, 0.1] }), glowMat);
    }
  }

  return {
    root, spin, body, hips, torso, head, wobble, L, R, LL, RL,
    setFace(k) {
      if (!faceSet) return;
      faceSet.sets.forEach((g, i) => { g.visible = i === k; });
    },
  };
}
