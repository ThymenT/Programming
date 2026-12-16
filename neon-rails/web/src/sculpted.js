import * as THREE from 'three';
import { readModel } from './sculptpack.js';

// Sculpted runners (assets/art/model-<id>.bin): each runner is one smooth skinned surface sculpted
// from signed-distance shapes and meshed by the art pipeline, plus finely meshed parts (the four
// faces, hands, shoes) riding on single bones. The skeleton is the game's usual rig, so all
// animation works unchanged; bones are bound in the sculpt's A-pose and then reset to rest.
// Colours are per-vertex slots (skin, hair, top, top2, pants, shoes, sole, hat, glow) filled from
// the runner's outfit, so every outfit and Rail Pass set recolours the same model.

const cache = {}, waiting = {};
export function sculptedModel(id) { return cache[id] || null; }
export function loadSculpted(id) {
  if (cache[id]) return Promise.resolve(cache[id]);
  if (!waiting[id]) {
    waiting[id] = fetch(`assets/art/model-${id}.bin`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then((buf) => {
      const m = readModel(buf); // (packed losslessly for the APK: see sculptpack.js)
      return (cache[id] = m);
    }).catch(() => null);
  }
  return waiting[id];
}

const SLOTS = [null, 'skin', 'hair', 'top', 'top2', 'pants', 'shoes', 'sole', 'hat', 'glow'];

// glowK: how hard the glowing parts (visor, trims) shine. Byte is mostly glowing panels, so his
// is lower: at full strength he blooms into a white smear right in the middle of the view
function sculptMaterial(rim, glowK = 1.6) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0.02 });
  const uGlow = { value: glowK };
  m.userData.glowK = uGlow;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGlowK = uGlow;
    sh.vertexShader = 'attribute vec2 aMat;\nvarying vec2 vMat;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMat = aMat;');
    sh.fragmentShader = 'varying vec2 vMat;\nuniform float uGlowK;\n' + sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(0.06, vMat.x);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vMat.y * uGlowK;');
    if (rim) rim(sh);
  };
  return m;
}

export function buildSculpted(spec, data, { rim, mats, geos }) {
  const H = data.head;
  const mat = sculptMaterial(rim, spec.style === 'robot' ? 0.85 : 1.6);
  mats.push(mat);
  const root = new THREE.Group();
  const spin = new THREE.Group(); spin.position.y = 0.85; root.add(spin);
  const body = new THREE.Group(); body.position.y = -0.85; body.rotation.y = Math.PI; spin.add(body);
  // the skeleton, posed as sculpted
  const bones = {}, list = [];
  for (const b of H.bones) {
    const bone = new THREE.Bone();
    bone.name = b.name;
    bone.position.set(b.pos[0], b.pos[1], b.pos[2]);
    bone.rotation.z = b.rz;
    (b.parent ? bones[b.parent] : body).add(bone);
    bones[b.name] = bone; list.push(bone);
  }
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(list);
  // colours of the labels for this outfit
  const tmp = new THREE.Color();
  const labCol = H.labels.map(([slot, r, g, b]) => {
    if (!slot) return tmp.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace).toArray();
    const c = new THREE.Color(spec[SLOTS[slot]] ?? 0xffffff);
    return [c.r * r / 128, c.g * g / 128, c.b * b / 128];
  });
  const labMat = H.labels.map(([, , , , rough, emis]) => [rough / 255, emis / 255]);
  const faces = [], hands = { L: [], R: [] };
  for (const p of data.parts) {
    const n = p.nv;
    const g = new THREE.BufferGeometry();
    const P = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) P[i] = p.pos[i] / 12000;
    const N = new Float32Array(n * 3); for (let i = 0; i < n; i++) { N[i * 3] = p.nrm[i * 4] / 127; N[i * 3 + 1] = p.nrm[i * 4 + 1] / 127; N[i * 3 + 2] = p.nrm[i * 4 + 2] / 127; }
    const Cc = new Float32Array(n * 3), Am = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const c = labCol[p.lab[i]] || labCol[0], m = labMat[p.lab[i]] || labMat[0]; Cc[i * 3] = c[0]; Cc[i * 3 + 1] = c[1]; Cc[i * 3 + 2] = c[2]; Am[i * 2] = m[0]; Am[i * 2 + 1] = m[1]; }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
    g.setAttribute('aMat', new THREE.BufferAttribute(Am, 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(p.si), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(p.sw).map((v) => v / 255), 4));
    g.setIndex(new THREE.BufferAttribute(p.idx, 1));
    geos.push(g);
    const m = new THREE.SkinnedMesh(g, mat);
    m.castShadow = true;
    m.frustumCulled = false;
    body.add(m);
    m.updateMatrixWorld(true);
    m.bind(skeleton, m.matrixWorld);
    if (p.face != null) { (faces[p.face] || (faces[p.face] = [])).push(m); m.visible = p.face === 0; }
    if (p.hand) { hands[p.hand[0]][p.hand[1]] = m; m.visible = p.hand[1] === 0; }
  }
  // Byte's screen: six faces drawn on a glowing panel in front of the dark glass. The eyes are a layer
  // of their own, so they can slide around the screen when Byte looks at something.
  let byteEyes = null;
  const gaugeSlats = [];
  if (spec.style === 'robot') {
    const col = '#' + new THREE.Color(spec.glow ?? 0x3ff6ff).getHexString();
    byteEyes = new THREE.Group(); byteEyes.position.set(0, 0.27, 0.215); bones.head.add(byteEyes);
    const draw = (fn) => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 176;
      const x = c.getContext('2d');
      x.strokeStyle = x.fillStyle = col; x.lineWidth = 13; x.lineCap = 'round'; x.lineJoin = 'round';
      x.shadowColor = col; x.shadowBlur = 22;
      fn(x);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const fm = new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, depthWrite: false });
      mats.push(fm);
      const fg = new THREE.PlaneGeometry(0.36, 0.25); geos.push(fg);
      return new THREE.Mesh(fg, fm);
    };
    const ey = 70, ex = [84, 172];
    const eyes = [
      (x) => { for (const e of ex) { x.beginPath(); x.ellipse(e, ey, 15, 19, 0, 0, 7); x.fill(); } },
      (x) => { for (const e of ex) { x.beginPath(); x.moveTo(e - 18, ey); x.lineTo(e + 18, ey); x.stroke(); } },
      (x) => { for (const e of ex) { x.beginPath(); x.moveTo(e - 18, ey + 8); x.lineTo(e, ey - 10); x.lineTo(e + 18, ey + 8); x.stroke(); } },
      (x) => { for (const e of ex) { x.beginPath(); x.moveTo(e - 14, ey - 14); x.lineTo(e + 14, ey + 14); x.moveTo(e + 14, ey - 14); x.lineTo(e - 14, ey + 14); x.stroke(); } },
      (x) => { x.lineWidth = 9; for (const e of ex) { x.beginPath(); x.arc(e, ey, 24, 0, 7); x.stroke(); x.beginPath(); x.arc(e, ey, 6, 0, 7); x.fill(); } },
      (x) => { for (const [i, e] of ex.entries()) { const s = i ? -1 : 1; x.beginPath(); x.moveTo(e - 20, ey - 6 * s); x.lineTo(e + 20, ey + 6 * s); x.stroke(); x.beginPath(); x.ellipse(e, ey + 12, 11, 8, 0, 0, Math.PI); x.fill(); } },
    ];
    const mouths = [
      (x) => { x.beginPath(); x.arc(128, 104, 34, 0.25, Math.PI - 0.25); x.stroke(); },
      (x) => { x.beginPath(); x.arc(128, 104, 34, 0.25, Math.PI - 0.25); x.stroke(); },
      (x) => { x.beginPath(); x.arc(128, 96, 42, 0.15, Math.PI - 0.15); x.closePath(); x.fill(); },
      (x) => { x.beginPath(); x.moveTo(88, 128); for (let i = 0; i <= 8; i++) x.lineTo(88 + i * 10, 128 + (i % 2 ? -9 : 9)); x.stroke(); },
      (x) => { x.lineWidth = 8; x.beginPath(); x.rect(82, 116, 92, 26); x.stroke(); for (let i = 1; i < 5; i++) { x.beginPath(); x.moveTo(82 + i * 18.4, 116); x.lineTo(82 + i * 18.4, 142); x.stroke(); } },
      (x) => { x.beginPath(); x.moveTo(96, 128); x.lineTo(150, 128); x.quadraticCurveTo(164, 128, 170, 118); x.stroke(); },
    ];
    // the vent slats sculpted into Byte's back are his Overclock gauge: they light up from the
    // bottom as the ability charges and all pulse while it runs; the head vent glows softly
    if (bones.chest || bones.torso) {
      const sg = new THREE.PlaneGeometry(0.128, 0.011).rotateY(Math.PI); geos.push(sg);
      const host = bones.chest || bones.torso;
      for (let i = 0; i < 5; i++) {
        const m = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.12, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending });
        mats.push(m);
        const slat = new THREE.Mesh(sg, m);
        slat.position.set(0.016, -0.024 + i * 0.028, -0.268);
        host.add(slat); gaugeSlats.push(slat);
      }
      const hg = new THREE.PlaneGeometry(0.085, 0.032).rotateY(Math.PI); geos.push(hg);
      const hm = new THREE.MeshBasicMaterial({ color: spec.glow ?? 0x3ff6ff, transparent: true, opacity: 0.35, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending });
      mats.push(hm);
      const hv = new THREE.Mesh(hg, hm); hv.position.set(-0.002, 0.289, -0.238); bones.head.add(hv);
    }
    for (let k = 0; k < 6; k++) {
      const e = draw(eyes[k]); e.visible = k === 0; e.position.z = 0.001; byteEyes.add(e);
      const m = draw(mouths[k]); m.visible = k === 0; m.position.set(0, 0.27, 0.214); bones.head.add(m);
      faces[k] = [e, m];
    }
  }
  // from the sculpt's A-pose back to the rest pose the animation works from
  for (const b of H.bones) bones[b.name].rotation.z = 0;
  const wobble = (H.wobble || []).filter((w) => bones[w[0]]).map(([b, axis, base, amp, k, c, kind]) => ({ obj: bones[b], axis, base, amp, k, c, kind: kind || 'stream' }));
  let handK = [0, 0];
  // eye bones turn the irises; a pivot further behind the eye (Zip's visor) turns less for the same look
  const eyeBones = [bones.eyeL, bones.eyeR].filter(Boolean);
  for (const e of eyeBones) e.userData.k = Math.min(1, 0.055 / Math.max(0.055, 0.245 - e.position.z));
  return {
    root, spin, body, hips: bones.hips, torso: bones.torso, head: bones.head, wobble,
    chest: bones.chest || null,
    L: { shoulder: bones.shoulderL, elbow: bones.elbowL, wrist: bones.wristL || null }, R: { shoulder: bones.shoulderR, elbow: bones.elbowR, wrist: bones.wristR || null },
    LL: { hip: bones.hipL, knee: bones.kneeL, ankle: bones.ankleL }, RL: { hip: bones.hipR, knee: bones.kneeR, ankle: bones.ankleR },
    sculpted: true,
    // expressions: 0 neutral, 1 blink, 2 happy, 3 ouch, 4 scared, 5 determined (older models: 4 -> 3, 5 -> 0)
    setFace(k) {
      if (!faces.length) return;
      if (!faces[k]) k = k === 4 ? 3 : 0;
      faces.forEach((arr, i) => { if (arr) for (const m of arr) m.visible = i === k; });
    },
    // where the eyes look: yaw (+ toward the runner's right... their +x) and pitch (+ up), in radians
    hasEyes: !!(bones.eyeL || byteEyes),
    setLook(yaw, pitch) {
      if (byteEyes) { byteEyes.position.x = Math.max(-0.05, Math.min(0.05, yaw * 0.12)); byteEyes.position.y = 0.27 + Math.max(-0.025, Math.min(0.03, pitch * 0.1)); return; }
      for (const e of eyeBones) { e.rotation.y = yaw * e.userData.k; e.rotation.x = -pitch * e.userData.k; }
    },
    // Byte's back gauge: frac 0..1 lights the slats bottom-up, on = the ability is running
    setGauge(frac, on, t = 0) {
      if (!gaugeSlats.length) return;
      gaugeSlats.forEach((sl, i) => {
        const lit = on ? 1 : Math.max(0, Math.min(1, frac * 5 - i));
        const full = !on && frac >= 1;
        sl.material.opacity = 0.12 + 0.88 * lit * (on ? 0.65 + 0.35 * Math.sin(t * 18 - i) : full ? 0.75 + 0.25 * Math.sin(t * 8) : 1);
      });
    },
    // hand poses: 0 relaxed, 1 open, 2 fist (models without the variants keep the relaxed hand)
    setHands(kl, kr) {
      const set = (side, k) => { const hs = hands[side]; if (!hs[k]) k = 0; hs.forEach((m, i) => { if (m) m.visible = i === k; }); };
      if (kl !== handK[0]) { handK[0] = kl; set('L', kl); }
      if (kr !== handK[1]) { handK[1] = kr; set('R', kr); }
    },
  };
}

// The chaser drone, sculpted (assets/art/model-drone.bin): a static model, plus spinning rotor
// blades and the siren dome whose colour the game flashes.
export function buildSculptedDrone(data) {
  const root = new THREE.Group();
  const mat = sculptMaterial(null);
  const H = data.head, tmp = new THREE.Color();
  const labCol = H.labels.map(([, r, g, b]) => tmp.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace).toArray());
  const labMat = H.labels.map(([, , , , rough, emis]) => [rough / 255, emis / 255]);
  let siren = null, eye = null;
  for (const p of data.parts) {
    const n = p.nv, g = new THREE.BufferGeometry();
    const P = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) P[i] = p.pos[i] / 12000;
    const N = new Float32Array(n * 3); for (let i = 0; i < n; i++) { N[i * 3] = p.nrm[i * 4] / 127; N[i * 3 + 1] = p.nrm[i * 4 + 1] / 127; N[i * 3 + 2] = p.nrm[i * 4 + 2] / 127; }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setIndex(new THREE.BufferAttribute(p.idx, 1));
    let m;
    if (p.name === 'siren') {
      m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x2060ff, toneMapped: false }));
      siren = m;
    } else {
      const Cc = new Float32Array(n * 3), Am = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { const c = labCol[p.lab[i]] || labCol[0], q = labMat[p.lab[i]] || labMat[0]; Cc.set(c, i * 3); Am[i * 2] = q[0]; Am[i * 2 + 1] = q[1]; }
      g.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
      g.setAttribute('aMat', new THREE.BufferAttribute(Am, 2));
      m = new THREE.Mesh(g, mat);
      if (p.name === 'eye') eye = m;
    }
    m.castShadow = true;
    root.add(m);
  }
  // rotor blades: two tapered blades and a faint blur disc per motor, spun by the game
  const rotors = [];
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x23262e, roughness: 0.4, metalness: 0.4 });
  const blurMat = new THREE.MeshBasicMaterial({ color: 0xa0a8b8, transparent: true, opacity: 0.22, depthWrite: false });
  const blade = new THREE.BoxGeometry(0.8, 0.012, 0.07);
  const blur = new THREE.CircleGeometry(0.42, 32).rotateX(-Math.PI / 2);
  for (const [x, z] of [[-0.8, -0.5], [0.8, -0.5], [-0.8, 0.5], [0.8, 0.5]]) {
    const r = new THREE.Group();
    r.position.set(x, 0.38, z);
    for (const a of [0, Math.PI / 2]) { const b = new THREE.Mesh(blade, bladeMat); b.rotation.y = a; b.rotation.x = 0.08; r.add(b); }
    r.add(new THREE.Mesh(blur, blurMat));
    root.add(r); rotors.push(r);
  }
  return { root, rotors, siren, eye };
}
