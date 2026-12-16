import * as THREE from 'three';
import { onArt } from './art.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import * as T from './textures.js';
import { stage } from './diag.js';
import { buildCargoDrone, buildBalloon, buildHelicopter, buildBlimp, buildChaserDrone, bakeStatic, flyerMats } from './flyers.js';
const DRONE_ACCENTS = [0x3ff6ff, 0xff4df0, 0xffd21a, 0x7dff4d];

export const LANE_W = 2.6;
export const TRAIN_H = 3.4;
export const TRAIN_W = 2.35;
export const CAR_LEN = 11;
export const CAR_GAP = 0.7;
export const RAMP_LEN = 9;
const BODY_Y = 0.45;
const BODY_H = TRAIN_H - BODY_Y;

// Merge faces that share a material so each mesh costs as few draw calls as possible.
export function regroupGeo(geo, faceMat) {
  const idx = geo.index ? geo.index.array : null;
  const buckets = new Map();
  for (const gr of geo.groups) {
    const m = faceMat[gr.materialIndex];
    if (!buckets.has(m)) buckets.set(m, []);
    const b = buckets.get(m);
    for (let i = gr.start; i < gr.start + gr.count; i++) b.push(idx ? idx[i] : i);
  }
  geo.clearGroups();
  const out = [];
  for (const m of [...buckets.keys()].sort((a, b) => a - b)) {
    geo.addGroup(out.length, buckets.get(m).length, m);
    out.push(...buckets.get(m));
  }
  geo.setIndex(out);
  return geo;
}

export function boxes(list) {
  return mergeGeometries(list.map(([w, h, d, x, y, z, rx = 0, ry = 0, rz = 0]) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rx || ry || rz) { g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); }
    g.translate(x, y, z);
    return g.toNonIndexed();
  }));
}

export function cyl(rt, rb, h, x, y, z, rotZ = 0, seg = 12, rotX = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (rotZ) g.rotateZ(rotZ);
  if (rotX) g.rotateX(rotX);
  g.translate(x, y, z);
  return g.toNonIndexed();
}

// Every standard material is registered so reflections can be switched off globally.
export const STD_MATS = [];
export const std = (o) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.1, ...o }); STD_MATS.push(m); return m; };

export class Assets {
  constructor() {
    this.glow = T.glowTexture('#ffffff');
    this.blob = T.blobShadowTexture();
    this.streak = T.streakTexture();
    this.nightMats = []; // [material, intensity at full night]
    // soft contact shadows that ground trains and obstacles even without shadow maps
    this.contactMat = new THREE.MeshBasicMaterial({ map: this.blob, transparent: true, depthWrite: false, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -2 });
    this.carShadowGeo = new THREE.PlaneGeometry(3.4, 12.6).rotateX(-Math.PI / 2).translate(0, 0.085, 0);
    this.smallShadowGeo = new THREE.PlaneGeometry(3.0, 1.4).rotateX(-Math.PI / 2).translate(0, 0.085, 0);
    this.rampShadowGeo = new THREE.PlaneGeometry(3.0, RAMP_LEN + 1).rotateX(-Math.PI / 2).translate(0, 0.085, 0);
    stage('assets:trains'); this.buildTrains();
    stage('assets:barriers'); this.buildBarriers();
    stage('assets:pickups'); this.buildPickups();
  }

  buildTrains() {
    // slate bodies tinted toward their neon colour, after the commuter-train concept art
    const slate = (tint) => { const a = new THREE.Color(0x5a6576), b = new THREE.Color(tint); return a.lerp(b, 0.2).getHex(); };
    const schemes = [
      { body: slate(0x3ff6ff), stripe: 0x2fc8ff, accent: 0xff9d3c, trim: 0x3ff6ff, label: 'NR-01', graffiti: false },
      { body: slate(0xff4df0), stripe: 0xff4df0, accent: 0xffffff, trim: 0xff4df0, label: 'NR-12', graffiti: true },
      { body: slate(0x4dff8a), stripe: 0x36e07a, accent: 0x1a2430, trim: 0x4dff8a, label: 'NR-27', graffiti: false },
      { body: slate(0xff9d3c), stripe: 0xff9d3c, accent: 0xffffff, trim: 0xffb24d, label: 'NR-33', graffiti: true },
      { body: slate(0xa77bff), stripe: 0xa77bff, accent: 0x3ff6ff, trim: 0xb994ff, label: 'NR-48', graffiti: false },
    ];
    const roof = T.roofTextures();
    this.roofMat = std({ map: roof.map, normalMap: roof.normal, roughness: 0.55, metalness: 0.5 });
    // painted roof panels (assets/art/train-roof.webp), a 2 m tile repeated along the 11 m car
    onArt('train-roof', (im) => {
      const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1, CAR_LEN / TRAIN_W); t.anisotropy = 4; t.needsUpdate = true;
      this.roofMat.map = t; this.roofMat.normalMap = null; this.roofMat.needsUpdate = true;
    });
    const mk = (s, express, seed) => {
      const side = T.trainSideTextures(s, seed);
      const front = T.trainFrontTextures(s, s.label, express);
      const sideMat = std({ map: side.map, normalMap: side.normal, emissiveMap: side.emissive, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.38, metalness: 0.35 });
      this.nightMats.push([sideMat, 0.9]);
      const frontMat = std({ map: front.map, emissiveMap: front.emissive, emissive: 0xffffff, emissiveIntensity: express ? 3 : 0.8, roughness: 0.3, metalness: 0.3 }); // (ordinary cabs glow softly: only an oncoming express glares)
      const endMat = std({ map: T.trainEndTexture(s), roughness: 0.5, metalness: 0.3 });
      onArt('train-end', (im) => { const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; endMat.map = t; endMat.needsUpdate = true; });
      // painted skins replace the drawn ones once loaded (the drawn normal map no longer lines up)
      T.paintTrainArt(express ? 'train-side-express' : 'train-side', side.map, side.emissive, s.trim ?? 0x3ff6ff, !express && s.trim !== 0x3ff6ff, false);
      T.paintTrainArt(express ? 'train-front-express' : 'train-front', front.map, front.emissive, s.trim ?? 0x3ff6ff, !express && s.trim !== 0x3ff6ff, true);
      onArt(express ? 'train-side-express' : 'train-side', () => { sideMat.normalMap = null; sideMat.roughness = 0.45; sideMat.needsUpdate = true; });
      return [sideMat, this.roofMat, frontMat, endMat];
    };
    this.trainMats = schemes.map((s, i) => mk(s, false, 100 + i));
    this.expressMats = mk({ body: 0xf2b51f, stripe: 0x1a1a1a, accent: 0xffffff, trim: 0xffe27a, label: 'EXPRESS', warn: true }, true, 999);

    const lead = new RoundedBoxGeometry(TRAIN_W, BODY_H, CAR_LEN, 3, 0.22);
    lead.translate(0, BODY_Y + BODY_H / 2, 0);
    this.leadGeo = regroupGeo(lead, [0, 0, 1, 0, 2, 3]);
    const mid = new RoundedBoxGeometry(TRAIN_W, BODY_H, CAR_LEN, 3, 0.22);
    mid.translate(0, BODY_Y + BODY_H / 2, 0);
    this.midGeo = regroupGeo(mid, [0, 0, 1, 0, 3, 3]);

    const under = [boxes([[TRAIN_W * 0.85, 0.28, CAR_LEN * 0.92, 0, 0.32, 0], [1.4, 0.2, 2.4, 0, 0.3, -3.6], [1.4, 0.2, 2.4, 0, 0.3, 3.6]])];
    for (const z of [-4.3, -2.9, 2.9, 4.3]) for (const x of [-0.53, 0.53]) under.push(cyl(0.3, 0.3, 0.12, x, 0.3, z, Math.PI / 2, 14));
    this.underGeo = mergeGeometries(under);
    this.underMat = std({ color: 0x24262c, roughness: 0.7, metalness: 0.6 });
    this.roofGearLead = boxes([
      [1.3, 0.28, 2.6, 0, TRAIN_H + 0.12, -2.4], [0.9, 0.2, 1.6, 0, TRAIN_H + 0.08, 3],
      [0.06, 0.06, 1.6, 0, TRAIN_H + 0.55, 1.2, 0.5, 0, 0], [0.06, 0.06, 1.6, 0, TRAIN_H + 0.55, 2.4, -0.5, 0, 0],
      [1.2, 0.05, 0.1, 0, TRAIN_H + 0.92, 1.8],
    ]);
    this.roofGearMid = boxes([[1.3, 0.28, 2.6, 0, TRAIN_H + 0.12, 0], [0.9, 0.2, 1.4, 0, TRAIN_H + 0.08, -3.6]]);
    this.gearMat = std({ color: 0x7b8088, roughness: 0.45, metalness: 0.7 });
    this.beaconGeo = new THREE.SphereGeometry(0.2, 12, 8);
    this.beaconMat = new THREE.MeshBasicMaterial({ color: 0xffa500 });
  }

  buildBarriers() {
    this.lowBoardMat = std({ map: T.stripesTexture('#f4f4f4', '#e3262e', 6), roughness: 0.35 });
    this.lowBoardGeo = new RoundedBoxGeometry(TRAIN_W, 0.7, 0.12, 2, 0.04); // tall enough to show the painted face
    // painted barrier faces (assets/art/barrier-*.webp)
    const artMap = (name, mat, em) => new THREE.TextureLoader().load(`assets/art/${name}.webp`, (t) => {
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
      mat.map = t; if (em) { mat.emissiveMap = t; mat.emissiveIntensity = em; } mat.needsUpdate = true;
    });
    this.lowLegGeo = boxes([
      [0.08, 1.1, 0.08, -0.95, 0.5, 0.18, -0.35], [0.08, 1.1, 0.08, -0.95, 0.5, -0.18, 0.35],
      [0.08, 1.1, 0.08, 0.95, 0.5, 0.18, -0.35], [0.08, 1.1, 0.08, 0.95, 0.5, -0.18, 0.35],
    ]);
    this.postMat = std({ color: 0x3a3d44, roughness: 0.5, metalness: 0.6 });
    this.amberMat = new THREE.MeshBasicMaterial({ color: 0xffaa00 });
    this.lampGeo = new THREE.SphereGeometry(0.09, 10, 8);

    const sign = T.chevronSignTextures();
    this.highSignMat = std({ map: sign.map, emissiveMap: sign.emissive, emissive: 0xffffff, emissiveIntensity: 1.6, roughness: 0.4 });
    artMap('barrier-low', this.lowBoardMat);
    artMap('barrier-high', this.highSignMat, 0.35);
    this.highSignGeo = new RoundedBoxGeometry(TRAIN_W + 0.2, 1.1, 0.2, 2, 0.05);
    this.highPostGeo = boxes([[0.16, 2.8, 0.16, -1.3, 1.4, 0], [0.16, 2.8, 0.16, 1.3, 1.4, 0], [2.8, 0.1, 0.1, 0, 2.75, 0]]);
    this.redMat = new THREE.MeshBasicMaterial({ color: 0xff2040 });
    this.highLampGeo = mergeGeometries([new THREE.SphereGeometry(0.1, 10, 8).translate(-1.3, 2.9, 0), new THREE.SphereGeometry(0.1, 10, 8).translate(1.3, 2.9, 0)]);

    // silhouettes that read at a glance, even before the painted faces: a high gate gets a neon
    // underline with chevrons hanging down from it (duck under), a low hurdle a chunky yellow and
    // black hazard cap (jump over)
    {
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
      const x = cv.getContext('2d');
      x.strokeStyle = '#ff6af4'; x.lineWidth = 10; x.lineJoin = 'round'; x.lineCap = 'round'; x.shadowColor = '#ff2df0'; x.shadowBlur = 12;
      for (let i = 0; i < 3; i++) { const cx = 43 + i * 85; x.beginPath(); x.moveTo(cx - 26, 12); x.lineTo(cx, 48); x.lineTo(cx + 26, 12); x.stroke(); }
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
      this.duckMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
      this.duckGeo = new THREE.PlaneGeometry(1.5, 0.375).translate(0, 1.27, 0.11);
      this.gateNeonMat = new THREE.MeshBasicMaterial({ color: 0xff4df0, toneMapped: false });
      this.gateNeonGeo = new THREE.BoxGeometry(TRAIN_W + 0.24, 0.07, 0.24).translate(0, 1.47, 0);
      this.lowCapMat = std({ map: T.stripesTexture('#ffb31a', '#1c1c1c', 8), roughness: 0.4, emissive: 0x3a2400 });
      // a lit hazard tape along the top front edge of crates and barrels: they still read at night and in tunnels
      this.tapeMat = new THREE.MeshBasicMaterial({ map: T.stripesTexture('#ffd21a', '#151515', 8), color: 0xd8c070, toneMapped: false });
      this.lowCapGeo = new RoundedBoxGeometry(TRAIN_W + 0.14, 0.17, 0.26, 2, 0.04).translate(0, 1.0, 0);
    }

    const ramp = T.rampTextures();
    this.rampMat = std({ map: ramp.map, normalMap: ramp.normal, roughness: 0.4, metalness: 0.6 });
    this.rampSideMat = std({ color: 0x4a4f58, roughness: 0.5, metalness: 0.6 });
    // painted ramp: chevrons up the slope, and steel truss sides
    onArt('ramp-top', (im) => { const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; this.rampMat.map = t; this.rampMat.normalMap = null; this.rampMat.needsUpdate = true; });
    onArt('ramp-side', (im) => { const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; this.rampSideMat.map = t; this.rampSideMat.color.setHex(0xffffff); this.rampSideMat.needsUpdate = true; });
    this.rampGeo = makeRampGeo();
    const supports = [];
    for (let i = 1; i < 4; i++) {
      const z = RAMP_LEN / 2 - i * RAMP_LEN / 4;
      const h = TRAIN_H * (i / 4);
      supports.push(boxes([[0.12, h, 0.12, -0.95, h / 2, z], [0.12, h, 0.12, 0.95, h / 2, z]]));
    }
    this.rampSupportGeo = mergeGeometries(supports);
  }

  buildPickups() {
    const pts = [[0, -0.035], [0.3, -0.035], [0.33, -0.06], [0.42, -0.055], [0.44, 0], [0.42, 0.055], [0.33, 0.06], [0.3, 0.035], [0, 0.035]].map(([x, y]) => new THREE.Vector2(x, y));
    this.coinGeo = new THREE.LatheGeometry(pts, 24);
    this.coinGeo.rotateX(Math.PI / 2);
    // flat-projected UVs so the painted coin face (rail emblem, assets/art/coin-face.webp) sits on both sides
    { const pos = this.coinGeo.attributes.position, uv = this.coinGeo.attributes.uv;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 0.9 + 0.5, pos.getY(i) / 0.9 + 0.5); }
    // 3.41: a fifth smaller, so trails read as a line and don't crowd the runner (pickup radius unchanged)
    this.coinGeo.scale(0.8, 0.8, 0.8);
    this.coinMat = std({ color: 0xffd23c, metalness: 0.8, roughness: 0.26, emissive: 0xc07a08, emissiveIntensity: 0.5 });
    new THREE.TextureLoader().load('assets/art/coin-face.webp', (t) => {
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
      const m = this.coinMat;
      m.map = t; m.emissiveMap = t; m.color.setHex(0xffffff); m.emissive.setHex(0xffb020); m.metalness = 0.45; m.roughness = 0.35;
      m.needsUpdate = true;
    });
    this.nightMats.push([this.coinMat, 0.35, 0.5]); // coins stay bright gold after dark

    this.icons = {};
    this.tokens = {};
    const rimGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.16, 32);
    rimGeo.rotateX(Math.PI / 2);
    this.tokenGeo = rimGeo;
    for (const k of ['magnet', 'jetpack', 'spring', 'x2', 'shield', 'turbo', 'slowmo']) {
      this.icons[k] = T.iconTexture(k);
      const col = new THREE.Color(T.PCOLORS[k]);
      const rim = std({ color: col, metalness: 0.8, roughness: 0.25, emissive: col, emissiveIntensity: 0.4 });
      const face = std({ map: this.icons[k], emissiveMap: this.icons[k], emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 0.3 });
      this.tokens[k] = [rim, face, face];
    }
    this.mysteryMat = std({ map: T.mysteryTextures(), emissive: 0x3a0a70, emissiveIntensity: 0.6, roughness: 0.3, metalness: 0.2 });
    this.mysteryGeo = new RoundedBoxGeometry(0.8, 0.8, 0.8, 2, 0.08);
    this.letterTex = {};
  }

  letter(ch) {
    if (!this.letterTex[ch]) this.letterTex[ch] = T.letterTexture(ch);
    return this.letterTex[ch];
  }
}

function makeRampGeo() {
  const w = TRAIN_W / 2, L = RAMP_LEN, h = TRAIN_H;
  const g = new THREE.BufferGeometry();
  const p = [
    -w, 0, L / 2, w, 0, L / 2, w, h, -L / 2,
    -w, 0, L / 2, w, h, -L / 2, -w, h, -L / 2,
    -w, 0, L / 2, -w, h, -L / 2, -w, 0, -L / 2,
    w, 0, L / 2, w, 0, -L / 2, w, h, -L / 2,
  ];
  const uv = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1, 0, 0, 0, 1, 0, 1, 1];
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.addGroup(0, 6, 0);
  g.addGroup(6, 6, 1);
  g.computeVertexNormals();
  return g;
}

// ---------------- builders used by the pools ----------------
// The World draws its train cars through TrainInstancer (one instanced mesh per material part), so
// its pooled car is only a positioned group holding the express extras (beacon, headlight, beam).
// The city's viaduct trains still use full meshes (instanced = false).
export function buildTrainCar(a, express, scheme, isLead, instanced = false) {
  const g = new THREE.Group();
  if (instanced) {
    g.userData.car = { s: express ? 5 : scheme % a.trainMats.length, lead: isLead };
    if (express && isLead) addExpressExtras(a, g);
    return g;
  }
  const mats = express ? a.expressMats : a.trainMats[scheme % a.trainMats.length];
  const car = new THREE.Mesh(isLead ? a.leadGeo : a.midGeo, mats);
  car.castShadow = true; car.receiveShadow = true;
  g.add(car);
  const under = new THREE.Mesh(a.underGeo, a.underMat);
  g.add(under);
  const contact = new THREE.Mesh(a.carShadowGeo, a.contactMat);
  g.add(contact);
  const gear = new THREE.Mesh(isLead ? a.roofGearLead : a.roofGearMid, a.gearMat);
  gear.castShadow = true;
  g.add(gear);
  g.userData.lod = [under, contact, gear]; // small parts the world hides on far-away cars
  if (express && isLead) addExpressExtras(a, g);
  return g;
}

function addExpressExtras(a, g) {
  {
    const beacon = new THREE.Mesh(a.beaconGeo, a.beaconMat);
    beacon.position.set(0, TRAIN_H + 0.25, CAR_LEN / 2 - 0.7);
    g.add(beacon);
    g.userData.beacon = beacon;
    const light = new THREE.Sprite(new THREE.SpriteMaterial({ map: a.glow, color: 0xfff3b0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    light.scale.set(4.5, 2.6, 1);
    light.position.set(0, 1.2, CAR_LEN / 2 + 0.3);
    g.add(light);
    // headlight beam washing over the track ahead of an oncoming express
    if (!a.beamGeo) {
      a.beamGeo = new THREE.PlaneGeometry(3.2, 14).rotateX(-Math.PI / 2);
      a.beamMat = new THREE.MeshBasicMaterial({ map: a.glow, color: 0xfff0b0, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3 });
    }
    const beam = new THREE.Mesh(a.beamGeo, a.beamMat);
    beam.position.set(0, 0.05, CAR_LEN / 2 + 7);
    g.add(beam);
  }
}

// ---------------- instanced train cars ----------------
// Every car part with the same material shares one InstancedMesh: bodies split into side / roof /
// front / end faces (per colour scheme), plus undercarriage, roof gear and contact shadow. A dozen
// trains on screen cost about a dozen draw calls instead of seven per car.
function subGeo(geo, matIndex) {
  const gr = geo.groups.find((x) => x.materialIndex === matIndex);
  const g = new THREE.BufferGeometry();
  for (const k of Object.keys(geo.attributes)) g.setAttribute(k, geo.attributes[k]);
  g.setIndex(geo.index);
  g.setDrawRange(gr.start, gr.count);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);
  return g;
}

export class TrainInstancer {
  constructor(a, draw) {
    this.a = a; this.draw = draw;
    const side = subGeo(a.leadGeo, 0), roof = subGeo(a.leadGeo, 1), front = subGeo(a.leadGeo, 2), leadEnd = subGeo(a.leadGeo, 3), midEnd = subGeo(a.midGeo, 3);
    this.geo = { side, roof, front, leadEnd, midEnd };
    this.mats = [...a.trainMats, a.expressMats];
  }

  // one car: its group's matrix, scheme (5 = express), lead or not, and whether it's far away
  add(matrix, car, far) {
    const a = this.a, G = this.geo, mats = this.mats[car.s], D = this.draw;
    D.push(G.side, mats[0], matrix, null, true, true);
    D.push(G.roof, a.roofMat, matrix, null, true, true);
    if (car.lead) {
      D.push(G.front, mats[2], matrix, null, true, true);
      D.push(G.leadEnd, mats[3], matrix, null, true, true);
    } else D.push(G.midEnd, mats[3], matrix, null, true, true);
    if (far) return; // small parts aren't worth drawing in the distance
    D.push(a.underGeo, a.underMat, matrix);
    D.push(a.carShadowGeo, a.contactMat, matrix);
    if (car.lead) D.push(a.roofGearLead, a.gearMat, matrix, null, true, false);
    else D.push(a.roofGearMid, a.gearMat, matrix, null, true, false);
  }
}

export function buildLowBarrier(a) {
  const g = new THREE.Group();
  const board = new THREE.Mesh(a.lowBoardGeo, a.lowBoardMat);
  board.position.y = 0.7;
  board.castShadow = true;
  g.add(board);
  // the back of the board (seen after you jump it): painted bracing (assets/art/barrier-low-back.webp)
  const back = new THREE.Mesh(a.lowBackGeo || (a.lowBackGeo = new THREE.PlaneGeometry(TRAIN_W - 0.05, 0.66).rotateY(Math.PI)), a.lowBackMat || (a.lowBackMat = std({ map: artTexture('barrier-low-back', false), roughness: 0.5 })));
  back.position.set(0, 0.7, -0.065);
  g.add(back);
  const legs = new THREE.Mesh(a.lowLegGeo, a.postMat);
  legs.castShadow = true;
  g.add(legs);
  g.add(new THREE.Mesh(a.smallShadowGeo, a.contactMat));
  const cap = new THREE.Mesh(a.lowCapGeo, a.lowCapMat);
  cap.castShadow = true;
  g.add(cap);
  const lamp = new THREE.Mesh(a.lampGeo, a.amberMat);
  lamp.position.set(0.9, 1.17, 0);
  g.add(lamp);
  g.userData.blink = lamp;
  return g;
}

export function buildHighBarrier(a) {
  const g = new THREE.Group();
  const sign = new THREE.Mesh(a.highSignGeo, a.highSignMat);
  sign.position.y = 2.05;
  sign.castShadow = true;
  g.add(sign);
  const posts = new THREE.Mesh(a.highPostGeo, a.highPostMat || (a.highPostMat = std({ map: artTexture('barrier-high-side', false), roughness: 0.5, metalness: 0.4 })));
  posts.castShadow = true;
  g.add(posts);
  g.add(new THREE.Mesh(a.highLampGeo, a.redMat));
  g.add(new THREE.Mesh(a.gateNeonGeo, a.gateNeonMat));
  g.add(new THREE.Mesh(a.duckGeo, a.duckMat));
  return g;
}

// A holo-glass gate: the same frame and roll sign as a high barrier, but the panel is a sheet of
// cracked cyan glass. Roll through it (or run into it in FLOW, or on a Turbo) and it shatters.
let glassMats = null;
function getGlassMats() {
  if (glassMats) return glassMats;
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, 'rgba(120,240,255,0.42)'); grd.addColorStop(1, 'rgba(40,170,255,0.22)');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 128);
  // faint hex grid
  g.strokeStyle = 'rgba(190,250,255,0.22)'; g.lineWidth = 1;
  for (let y = 0; y < 140; y += 14) for (let x = (y / 14) % 2 ? 8 : 0; x < 270; x += 16) { g.beginPath(); for (let i = 0; i < 6; i++) { const ang = Math.PI / 3 * i; g.lineTo(x + Math.cos(ang) * 7, y + Math.sin(ang) * 7); } g.closePath(); g.stroke(); }
  // cracks running out from an impact point
  const rnd = (() => { let t = 7; return () => ((t = (t * 16807) % 2147483647) / 2147483647); })();
  g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 1.6;
  const cx = 150, cy = 58;
  for (let i = 0; i < 9; i++) {
    let x = cx, y = cy; const ang = (i / 9) * Math.PI * 2 + rnd() * 0.5;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 5; k++) { const r = 12 + rnd() * 22; x += Math.cos(ang + (rnd() - 0.5) * 0.8) * r; y += Math.sin(ang + (rnd() - 0.5) * 0.8) * r; g.lineTo(x, y); }
    g.stroke();
  }
  g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, 9, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(cx, cy, 20, 0.4, 4.2); g.stroke();
  // bright edges
  g.fillStyle = 'rgba(160,250,255,0.9)'; g.fillRect(0, 0, 256, 4); g.fillRect(0, 124, 256, 4);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  glassMats = {
    pane: new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    frame: std({ color: 0x0b2a3a, emissive: 0x3ff6ff, emissiveIntensity: 1.2, roughness: 0.3, metalness: 0.6 }),
  };
  return glassMats;
}

export function buildGlassGate(a) {
  const M = getGlassMats();
  const g = new THREE.Group();
  const posts = new THREE.Mesh(a.highPostGeo, a.highPostMat || (a.highPostMat = std({ map: artTexture('barrier-high-side', false), roughness: 0.5, metalness: 0.4 })));
  posts.castShadow = true;
  g.add(posts);
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(TRAIN_W + 0.1, 1.24).translate(0, 2.08, 0), M.pane);
  pane.renderOrder = 3;
  g.add(pane);
  g.add(new THREE.Mesh(boxes([[TRAIN_W + 0.24, 0.07, 0.14, 0, 1.45, 0], [TRAIN_W + 0.24, 0.07, 0.14, 0, 2.71, 0]]), M.frame));
  g.add(new THREE.Mesh(a.duckGeo, a.duckMat)); // the roll sign: roll through to smash it
  return g;
}

export function buildRamp(a) {
  const g = new THREE.Group();
  const ramp = new THREE.Mesh(a.rampGeo, [a.rampMat, a.rampSideMat]);
  ramp.castShadow = true; ramp.receiveShadow = true;
  g.add(ramp);
  g.add(new THREE.Mesh(a.rampSupportGeo, a.postMat));
  g.add(new THREE.Mesh(a.rampShadowGeo, a.contactMat));
  return g;
}

export function buildPowerup(a, type) {
  const g = new THREE.Group();
  const token = new THREE.Mesh(a.tokenGeo, a.tokens[type]);
  token.castShadow = true;
  g.add(token);
  g.userData.spin = token;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: a.glow, color: new THREE.Color(T.PCOLORS[type]), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.set(2.6, 2.6, 1);
  g.add(halo);
  return g;
}

export function buildMystery(a) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(a.mysteryGeo, a.mysteryMat);
  box.castShadow = true;
  g.add(box);
  g.userData.spin = box;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: a.glow, color: 0xb56bff, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.set(2.6, 2.6, 1);
  g.add(halo);
  // a column of violet light standing up from the track, so a box reads from far down the line,
  // and a glowing ring on the ground under it that shows the box is floating
  if (!a.mysteryBeam) {
    const c = document.createElement('canvas'); c.width = 4; c.height = 128;
    const x = c.getContext('2d'), gr = x.createLinearGradient(0, 128, 0, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 4, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    a.mysteryBeam = {
      geo: new THREE.CylinderGeometry(0.42, 0.55, 9, 16, 1, true).translate(0, 4.5 - 1.15, 0),
      mat: new THREE.MeshBasicMaterial({ map: t, color: 0x9a52ff, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: true }),
      ring: new THREE.RingGeometry(0.42, 0.62, 32).rotateX(-Math.PI / 2).translate(0, -1.1, 0),
      ringMat: new THREE.MeshBasicMaterial({ color: 0xc48cff, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    };
  }
  const beam = new THREE.Mesh(a.mysteryBeam.geo, a.mysteryBeam.mat.clone()); // own material: it fades as you reach it
  beam.renderOrder = 2;
  g.userData.beam = beam;
  g.add(beam);
  const ring = new THREE.Mesh(a.mysteryBeam.ring, a.mysteryBeam.ringMat);
  g.add(ring);
  g.userData.tilt = box;
  g.userData.ground = ring; // stays on the ground while the box bobs
  return g;
}

export function buildLetter(a, ch) {
  const g = new THREE.Group();
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: a.letter(ch), transparent: true }));
  s.scale.set(1.2, 1.2, 1);
  g.add(s);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: a.glow, color: 0xffc040, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.set(2.6, 2.6, 1);
  g.add(halo);
  return g;
}

// ---------------- the chaser drone ----------------
export function buildDrone() {
  return buildChaserDrone(); // flyers.js
}

// ---------------- district-themed obstacle variants (same collision as the basic ones) ----------------
function variantMats(a) {
  if (a._v) return a._v;
  const haz = T.hazardTexture();
  haz.repeat.set(3, 1);
  const duck = T.duckSignTextures();
  a._v = {
    crate: std({ map: T.crateTexture(), roughness: 0.85 }),
    // painted drums (assets/art/barrel-<colour>.webp wrap round the side, barrel-lid.webp on top)
    barrelCols: ['blue', 'red', 'green', 'yellow'].map((c) => std({ map: artTexture('barrel-' + c), roughness: 0.45, metalness: 0.35 })),
    lid: std({ map: artTexture('barrel-lid', false), roughness: 0.45, metalness: 0.35 }),
    ring: std({ color: 0x2a2c33, roughness: 0.5, metalness: 0.7 }),
    cone: std({ map: artTexture('cone'), roughness: 0.5 }),
    coneBase: std({ color: 0xff6a1a, roughness: 0.5 }),
    pipeArt: (() => { const t = artTexture('pipe'); t.repeat.set(1, 0.7); return std({ map: t, roughness: 0.4, metalness: 0.5 }); })(),
    white: std({ color: 0xf4f4f4, roughness: 0.4 }),
    pipe: std({ map: haz, roughness: 0.4, metalness: 0.6 }),
    duck: std({ map: artTexture('duck-sign', false), emissiveMap: artTexture('duck-sign', false), emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.4 }),
  };
  return a._v;
}

export function buildCrates(a) {
  const m = variantMats(a);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(a.smallShadowGeo, a.contactMat));
  const geo = new RoundedBoxGeometry(1.0, 1.0, 1.0, 2, 0.04);
  for (const [x, y, z, ry] of [[-0.55, 0.5, 0, 0.08], [0.55, 0.5, 0.05, -0.05]]) {
    const b = new THREE.Mesh(geo, m.crate);
    b.position.set(x, y, z); b.rotation.y = ry; b.castShadow = true;
    g.add(b);
  }
  if (a.tapeMat) g.add(new THREE.Mesh(a.tapeGeo || (a.tapeGeo = new THREE.BoxGeometry(2.2, 0.12, 0.04)), a.tapeMat).translateY(0.93).translateZ(0.54));
  return g;
}

export function buildBarrels(a) {
  const m = variantMats(a);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(a.smallShadowGeo, a.contactMat));
  const body = new THREE.CylinderGeometry(0.42, 0.42, 1.0, 18, 1, true);
  const lid = new THREE.CircleGeometry(0.42, 18).rotateX(-Math.PI / 2).translate(0, 0.5, 0);
  for (const x of [-0.75, 0, 0.75]) {
    const b = new THREE.Mesh(body, m.barrelCols[Math.floor(Math.random() * 4)]);
    b.position.set(x, 0.5, (Math.random() - 0.5) * 0.2); b.rotation.y = Math.random() * 6.28; b.castShadow = true;
    g.add(b);
    const l = new THREE.Mesh(lid, m.lid); l.position.copy(b.position); l.rotation.y = b.rotation.y; g.add(l);
  }
  if (a.tapeMat) g.add(new THREE.Mesh(a.tapeBarGeo || (a.tapeBarGeo = new THREE.BoxGeometry(2.3, 0.1, 0.04)), a.tapeMat).translateY(0.9).translateZ(0.47));
  return g;
}

export function buildCones(a) {
  const m = variantMats(a);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(a.smallShadowGeo, a.contactMat));
  const cone = new THREE.ConeGeometry(0.2, 0.75, 14).translate(0, 0.375 + 0.05, 0);
  const base = new THREE.BoxGeometry(0.42, 0.05, 0.42).translate(0, 0.025, 0);
  for (const x of [-0.95, 0, 0.95]) {
    const c = new THREE.Mesh(cone, m.cone); c.position.x = x; c.castShadow = true; g.add(c); // painted bands (assets/art/cone.webp)
    const s = new THREE.Mesh(base, m.coneBase); s.position.x = x; g.add(s);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 0.08), m.pipe);
  bar.position.y = 0.92; bar.castShadow = true;
  g.add(bar);
  return g;
}

// every roll-under obstacle wears the same cue as the high gate: a pink neon underline with
// chevrons hanging from it. (dx, dy, dz) moves it, for the crossing arm that swings down.
function rollCue(a, parent, dx = 0, dy = 0, dz = 0) {
  const k = `${dx},${dy},${dz}`;
  a.rollCueGeo = a.rollCueGeo || {};
  const geos = a.rollCueGeo[k] || (a.rollCueGeo[k] = [a.gateNeonGeo.clone().translate(dx, dy, dz), a.duckGeo.clone().translate(dx, dy, dz)]);
  parent.add(new THREE.Mesh(geos[0], a.gateNeonMat));
  parent.add(new THREE.Mesh(geos[1], a.duckMat));
}

export function buildPipe(a) {
  const m = variantMats(a);
  const g = new THREE.Group();
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 2.9, 20).rotateZ(Math.PI / 2), m.pipeArt);
  pipe.position.y = 2.05; pipe.castShadow = true;
  g.add(pipe);
  g.add(new THREE.Mesh(boxes([[0.2, 2.6, 0.5, -1.35, 1.3, 0], [0.2, 2.6, 0.5, 1.35, 1.3, 0]]), a.postMat));
  rollCue(a, g, 0, 0, 0.2);
  return g;
}

export function buildDuckSign(a) {
  const m = variantMats(a);
  const g = new THREE.Group();
  const sign = new THREE.Mesh(a.highSignGeo, m.duck);
  sign.position.y = 2.05; sign.castShadow = true;
  g.add(sign);
  g.add(new THREE.Mesh(a.highPostGeo, a.postMat));
  g.add(new THREE.Mesh(a.highLampGeo, a.redMat));
  rollCue(a, g);
  return g;
}

// golden arch that announces a Coin Frenzy stretch
const shared = {};
export function buildFrenzyGate(a) {
  const g = new THREE.Group();
  const gold = shared.gold || (shared.gold = std({ color: 0xffc928, metalness: 1, roughness: 0.25, emissive: 0x7a4a00, emissiveIntensity: 0.8 }));
  g.add(new THREE.Mesh(boxes([[0.35, 9, 0.35, -5.6, 4.5, 0], [0.35, 9, 0.35, 5.6, 4.5, 0], [11.6, 0.4, 0.4, 0, 9, 0]]), gold));
  // the painted marquee (assets/art/frenzy-gate.webp, 800 x 512 cut-out)
  const signMat = shared.gateSign || (shared.gateSign = new THREE.MeshBasicMaterial({ map: artTexture('frenzy-gate', false), color: new THREE.Color(0xffffff).multiplyScalar(1.15), transparent: true, alphaTest: 0.05, toneMapped: false, side: THREE.DoubleSide }));
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 3.84), signMat);
  sign.position.set(0, 7.55, 0.3);
  g.add(sign);
  const bulbs = [];
  for (let i = 0; i < 13; i++) bulbs.push(new THREE.SphereGeometry(0.14, 8, 6).translate(-5.4 + i * 0.9, 9.35, 0.25));
  for (let i = 0; i < 9; i++) for (const x of [-5.6, 5.6]) bulbs.push(new THREE.SphereGeometry(0.14, 8, 6).translate(x, 0.8 + i, 0.25));
  g.add(new THREE.Mesh(mergeGeometries(bulbs), new THREE.MeshBasicMaterial({ color: 0xfff0a0, toneMapped: false })));
  return g;
}

// rolling maintenance cart: a low obstacle that trundles toward you. Its sides are the painted cart
// (assets/art/cart-side.webp, a cut-out with wheels and beacon) over a yellow body.
export function buildCart(a) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(a.smallShadowGeo, a.contactMat));
  const body = shared.cartBody || (shared.cartBody = std({ color: 0xffb21a, roughness: 0.45, metalness: 0.2 }));
  const dark = shared.cartDark || (shared.cartDark = std({ color: 0x23262e, roughness: 0.6, metalness: 0.4 }));
  const side = shared.cartSide || (shared.cartSide = std({ map: artTexture('cart-side', false), transparent: true, alphaTest: 0.4, roughness: 0.5, side: THREE.DoubleSide }));
  const box = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.72, 2.0, 2, 0.06), body);
  box.position.y = 0.62; box.castShadow = true;
  g.add(box);
  g.add(new THREE.Mesh(boxes([[1.72, 0.1, 2.02, 0, 0.3, 0], [1.2, 0.18, 0.04, 0, 0.62, 1.01], [1.2, 0.18, 0.04, 0, 0.62, -1.01]]), dark));
  const wheels = [];
  for (const x of [-0.7, 0.7]) for (const z of [-0.65, 0.65]) wheels.push(cyl(0.2, 0.2, 0.14, x, 0.2, z, Math.PI / 2, 12));
  g.add(new THREE.Mesh(mergeGeometries(wheels), a.underMat));
  const geo = shared.cartSideGeo || (shared.cartSideGeo = new THREE.PlaneGeometry(2.3, 1.57));
  for (const sx of [-1, 1]) {
    const p = new THREE.Mesh(geo, side);
    p.position.set(sx * 0.87, 0.72, 0); p.rotation.y = sx * Math.PI / 2;
    g.add(p);
  }
  const lamp = new THREE.Mesh(a.lampGeo, a.amberMat);
  lamp.position.set(0, 1.12, 0.55);
  g.add(lamp);
  g.userData.blink = lamp;
  return g;
}

// ---------------- grind rails ----------------
export const RAIL_H = 1.2;   // top of the rail
export const RAIL_IN = 3.6;  // length of the sloped lead-in
const railShared = {};
function railMats() {
  if (!railShared.pipe) {
    railShared.pipe = std({ map: artTexture('grind-rail', false), metalness: 0.7, roughness: 0.22 }); // painted steel tube
    railShared.lead = std({ color: 0xffc400, metalness: 0.4, roughness: 0.4, emissive: 0x553300, emissiveIntensity: 0.5 });
    railShared.post = std({ color: 0x30343c, metalness: 0.6, roughness: 0.45 });
    railShared.glow = new THREE.MeshBasicMaterial({ color: 0x3ff6ff, toneMapped: false });
  }
  return railShared;
}
function segment(r, a, b, seg = 10) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  g.translate(mid.x, mid.y, mid.z);
  return g.toNonIndexed();
}
export function buildRail(a, len) {
  const M = railMats();
  const g = new THREE.Group();
  const V = (y, z) => new THREE.Vector3(0, y, z);
  // the obstacle's front is at z = 0 and the rail runs away from the camera (negative z)
  g.add(new THREE.Mesh(mergeGeometries([segment(0.1, V(0.06, 0.2), V(RAIL_H, -RAIL_IN)), new THREE.SphereGeometry(0.13, 10, 8).translate(0, 0.06, 0.2).toNonIndexed()]), M.lead));
  const pipe = new THREE.Mesh(mergeGeometries([segment(0.1, V(RAIL_H, -RAIL_IN), V(RAIL_H, -len), 12), new THREE.SphereGeometry(0.11, 10, 8).translate(0, RAIL_H, -len).toNonIndexed()]), M.pipe);
  // the far end bends down into the ground like a handrail end and stands on a chunky striped
  // foot, so it reads as a finished rail with a clear exit, not a pipe cut off in mid-air
  g.add(new THREE.Mesh(mergeGeometries([
    segment(0.1, V(RAIL_H, -len), V(RAIL_H - 0.22, -len - 0.32)),
    new THREE.SphereGeometry(0.1, 10, 8).translate(0, RAIL_H - 0.22, -len - 0.32).toNonIndexed(),
    segment(0.1, V(RAIL_H - 0.22, -len - 0.32), V(0.16, -len - 0.5)),
  ]), M.pipe));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.46).translate(0, 0.1, -len - 0.5), M.lead));
  pipe.castShadow = true;
  g.add(pipe);
  const posts = [];
  for (let z = RAIL_IN; z <= len - 0.3; z += 4) {
    posts.push(new THREE.BoxGeometry(0.12, RAIL_H, 0.12).translate(0, RAIL_H / 2, -z).toNonIndexed());
    posts.push(new THREE.BoxGeometry(0.42, 0.06, 0.3).translate(0, 0.1, -z).toNonIndexed());
  }
  posts.push(new THREE.BoxGeometry(0.1, RAIL_H, 0.1).translate(0, RAIL_H / 2, -len + 0.1).toNonIndexed());
  const pm = new THREE.Mesh(mergeGeometries(posts), M.post);
  pm.castShadow = true;
  g.add(pm);
  // a thin neon strip under the rail so it reads at night and in tunnels
  for (const sx of [-0.09, 0.09]) g.add(new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, len - RAIL_IN).translate(sx, RAIL_H - 0.05, -(RAIL_IN + len) / 2), M.glow));
  // chevrons on the lead-in so you can read it from far away
  const chev = [];
  for (let i = 0; i < 3; i++) chev.push(new THREE.BoxGeometry(0.5, 0.04, 0.12).translate(0, 0.095, 0.9 + i * 0.5).toNonIndexed());
  g.add(new THREE.Mesh(mergeGeometries(chev), M.lead));
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, len).rotateX(-Math.PI / 2).translate(0, 0.1, -len / 2), a.contactMat);
  g.add(sh);
  return g;
}

// ---------------- island platform ----------------
// A station platform in the middle lane: you run up the sloped end onto it and along it while trains
// pass on the tracks either side. Its front is at z = 0 and it runs away from the camera (negative z).
export const ISL_H = 1.0;     // platform height
export const ISL_IN = 5;      // length of each sloped end
export const ISL_HW = 1.3;    // half width (the trains either side start 1.43 m out)
const islShared = {};
function islMats() {
  if (!islShared.floor) {
    islShared.floor = std({ map: artTexture('platform-floor'), roughness: 0.55, metalness: 0.05 });
    islShared.side = std({ color: 0x6c707a, roughness: 0.85 });
    islShared.dark = std({ color: 0x23262d, roughness: 0.7, metalness: 0.3 });
    islShared.edge = std({ color: 0xffc62a, roughness: 0.5, emissive: 0x553a00, emissiveIntensity: 0.45 });
    islShared.post = std({ color: 0x2c3038, metalness: 0.65, roughness: 0.35 });
    islShared.glow = new THREE.MeshBasicMaterial({ color: 0x3ff6ff, toneMapped: false });
    islShared.lamp = new THREE.MeshBasicMaterial({ color: 0xfff2d8, toneMapped: false });
  }
  return islShared;
}
// a box whose UVs repeat every `tile` metres along its top (so long platforms don't stretch the paving)
function tiledTop(w, len, y, z, tile = 2.4) {
  const g = new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2).translate(0, y, z);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tile, uv.getY(i) * len / tile);
  return g.toNonIndexed();
}
// a sloped end: rises from the track at z0 to the platform top `dir` metres on. Each triangle is wound to
// face the way it should (`out`), whichever end it is.
function islRamp(z0, dir, w, tile = 2.4) {
  const H = ISL_H, L = ISL_IN, z1 = z0 + dir * L;
  const make = (tris) => {
    const pos = [], uv = [];
    const v = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    for (const [A, B, C, out] of tris) {
      e1.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]); e2.set(C[0] - A[0], C[1] - A[1], C[2] - A[2]);
      v.crossVectors(e1, e2);
      const list = v.x * out[0] + v.y * out[1] + v.z * out[2] < 0 ? [A, C, B] : [A, B, C];
      for (const q of list) { pos.push(q[0], q[1], q[2]); uv.push((q[0] + w) / tile, Math.abs(q[2] - z0) / tile); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  };
  const up = [0, 1, -dir * 0.2];
  const top = make([
    [[-w, 0, z0], [w, 0, z0], [w, H, z1], up],
    [[-w, 0, z0], [w, H, z1], [-w, H, z1], up],
  ]);
  const side = make([
    [[-w, 0, z0], [-w, 0, z1], [-w, H, z1], [-1, 0, 0]],
    [[w, 0, z0], [w, 0, z1], [w, H, z1], [1, 0, 0]],
  ]);
  return { top, side };
}
export function buildIsland(a, len) {
  const M = islMats();
  const g = new THREE.Group();
  const H = ISL_H, IN = ISL_IN, W = ISL_HW;
  const mesh = (geo, mat, shadow = false) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; g.add(m); return m; };
  const mid = len - 2 * IN;
  // the platform body: concrete sides under a dark recess, paved top, a yellow edge with a tactile strip
  mesh(boxes([[2 * W - 0.2, H - 0.12, mid, 0, (H - 0.12) / 2, -len / 2]]), M.side); // (no shadow: a low sun behind it blacked out the whole ramp)
  mesh(boxes([[2 * W - 0.05, 0.3, mid, 0, 0.15, -len / 2]]), M.dark); // shadow recess at the foot of the wall
  mesh(tiledTop(2 * W - 0.7, mid, H, -len / 2), M.floor);
  const lip = [];
  for (const sx of [-1, 1]) {
    lip.push([0.36, 0.12, mid, sx * (W - 0.18), H - 0.06, -len / 2]);
  }
  mesh(boxes(lip), M.edge);
  // tactile dots along the yellow strip, and a dark gap between the paving and the strip
  const dots = [];
  for (let z = IN + 0.4; z < len - IN - 0.2; z += 0.6) for (const sx of [-1, 1]) dots.push([0.22, 0.03, 0.22, sx * (W - 0.2), H + 0.012, -z]);
  mesh(boxes(dots), M.edge);
  mesh(boxes([[0.04, 0.02, mid, -(W - 0.37), H + 0.002, -len / 2], [0.04, 0.02, mid, W - 0.37, H + 0.002, -len / 2]]), M.dark);
  // a neon line tucked under the edge so the platform reads in tunnels and at night
  mesh(boxes([[0.04, 0.04, mid, -(W - 0.06), H - 0.16, -len / 2], [0.04, 0.04, mid, W - 0.06, H - 0.16, -len / 2]]), M.glow);
  // sloped ends with yellow chevrons
  const ends = [islRamp(0, -1, W - 0.05), islRamp(-len, 1, W - 0.05)];
  for (const e of ends) { mesh(e.top, M.floor); mesh(e.side, M.side); }
  const chev = [];
  for (let i = 0; i < 3; i++) {
    const z = 0.8 + i * 1.3, y = H * z / IN;
    for (const sx of [-1, 1]) chev.push([0.9, 0.03, 0.16, sx * 0.42, y + 0.02, -z, Math.atan2(H, IN), sx * 0.5, 0]);
  }
  mesh(boxes(chev), M.edge);
  // lamp posts along the edges (alternating sides, the arm reaching in over the platform), and a pair of
  // timetable boards half way along. No canopy: the camera rides above the platform at roof height.
  const posts = [], heads = [], glows = [];
  const n = Math.max(2, Math.round((len - 2 * IN - 6) / 11));
  for (let i = 0; i <= n; i++) {
    const z = IN + 3 + (len - 2 * IN - 6) * i / n, sx = i % 2 ? 1 : -1, px = sx * (W - 0.13);
    // a proper station lamp: stout post on a plinth, a collar, a bracket arm and a lantern head
    posts.push([0.17, 3.9, 0.17, px, H + 1.95, -z]);
    posts.push([0.34, 0.3, 0.34, px, H + 0.15, -z]);
    posts.push([0.24, 0.1, 0.24, px, H + 0.35, -z]);
    posts.push([0.23, 0.12, 0.23, px, H + 3.62, -z]);
    posts.push([0.08, 0.08, 0.7, px - sx * 0.3, H + 3.86, -z, 0, Math.PI / 2, 0]);
    heads.push([0.44, 0.16, 0.28, px - sx * 0.6, H + 3.8, -z]);
    heads.push([0.06, 0.2, 0.06, px - sx * 0.6, H + 3.95, -z]);
    glows.push([0.36, 0.04, 0.22, px - sx * 0.6, H + 3.71, -z]);
  }
  mesh(boxes(posts), M.post, true);
  mesh(boxes(heads), M.dark);
  mesh(boxes(glows), M.lamp);
  const tt = a.islBoardMat || (a.islBoardMat = new THREE.MeshBasicMaterial({ map: artTexture('station-timetable', false), toneMapped: false }));
  const zb = len / 2;
  for (const sx of [-1, 1]) {
    const bx = sx * (W - 0.13);
    mesh(boxes([[0.1, 2.6, 0.1, bx, H + 1.3, -zb], [0.08, 0.66, 1.06, bx, H + 2.3, -zb]]), M.post, true);
    mesh(new THREE.PlaneGeometry(0.95, 0.56).rotateY(-sx * Math.PI / 2).translate(bx - sx * 0.05, H + 2.3, -zb), tt);
  }
  mesh(new THREE.PlaneGeometry(2 * W + 0.5, mid).rotateX(-Math.PI / 2).translate(0, 0.06, -len / 2), a.contactMat);
  return g;
}

// ---------------- sticker pickup ----------------
let stickerTex = null;
function stickerTexture() {
  if (stickerTex) return stickerTex;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d', { willReadFrequently: true });
  const grd = x.createLinearGradient(0, 0, 256, 256);
  ['#ff4df0', '#ffd21a', '#3ff6ff', '#7dff4d', '#b56bff'].forEach((col, i) => grd.addColorStop(i / 4, col));
  x.beginPath(); x.arc(128, 128, 118, 0, Math.PI * 2); x.fillStyle = '#ffffff'; x.fill();
  x.beginPath(); x.arc(128, 128, 104, 0, Math.PI * 2); x.fillStyle = grd; x.fill();
  // peeled corner highlight
  x.beginPath(); x.moveTo(200, 40); x.lineTo(226, 92); x.lineTo(176, 70); x.closePath(); x.fillStyle = 'rgba(255,255,255,0.85)'; x.fill();
  x.fillStyle = '#ffffff'; x.strokeStyle = '#1a1030'; x.lineWidth = 10; x.lineJoin = 'round';
  x.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 30 : 70, ang = -Math.PI / 2 + (i * Math.PI) / 5;
    x.lineTo(128 + Math.cos(ang) * r, 132 + Math.sin(ang) * r);
  }
  x.closePath(); x.stroke(); x.fill();
  stickerTex = new THREE.CanvasTexture(c);
  stickerTex.colorSpace = THREE.SRGBColorSpace;
  return stickerTex;
}
export function buildSticker(a) {
  const g = new THREE.Group();
  const s = new THREE.Mesh(new THREE.CircleGeometry(0.62, 32), new THREE.MeshBasicMaterial({ map: stickerTexture(), transparent: true, side: THREE.DoubleSide, toneMapped: false }));
  g.add(s);
  g.userData.spin = s;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: a.glow, color: 0xff9df5, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.set(3, 3, 1);
  g.add(halo);
  return g;
}

// ---------------- level crossing ----------------
// A boom gate that swings down as you approach: once it's down it is an overhead barrier you roll under.
let crossingShared = null;
export function buildCrossing(a) {
  if (!crossingShared) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 16;
    const x = c.getContext('2d', { willReadFrequently: true });
    for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#f4f4f4' : '#e3262e'; x.fillRect(i * 32, 0, 32, 16); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    crossingShared = {
      arm: std({ map: artTexture('crossing-arm', false), roughness: 0.4 }),
      signArt: std({ map: artTexture('crossing-sign', false), roughness: 0.5 }),
      armGeo: new THREE.BoxGeometry(2.75, 0.32, 0.16).translate(1.375, 0, 0),
      lampOff: new THREE.MeshBasicMaterial({ color: 0x401010 }),
      lampOn: new THREE.MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false }),
      sign: std({ color: 0xf4f4f4, roughness: 0.5 }),
    };
  }
  const S = crossingShared;
  const g = new THREE.Group();
  g.add(new THREE.Mesh(a.smallShadowGeo, a.contactMat));
  // post with counterweight housing on the left, a short catch post on the right
  const post = new THREE.Mesh(mergeGeometries([
    boxes([[0.22, 2.4, 0.22, -1.35, 1.2, 0], [0.5, 0.6, 0.4, -1.35, 2.15, 0], [0.12, 1.2, 0.12, 1.4, 0.6, 0], [0.3, 0.12, 0.3, 1.4, 1.25, 0]]),
  ]), a.postMat);
  post.castShadow = true;
  g.add(post);
  // crossbuck sign on top of the post
  // painted crossing sign (two red lamps over the crossbuck) on a board on top of the post
  const sign = new THREE.Mesh(S.signGeo || (S.signGeo = boxes([[0.95, 0.95, 0.05, -1.35, 3.0, 0.13]])), S.signArt);
  g.add(sign);
  const lamps = [];
  for (const lx of [-1.6, -1.1]) {
    const l = new THREE.Mesh(a.lampGeo, S.lampOff);
    l.scale.setScalar(1.4);
    l.position.set(lx, 2.45, 0.24);
    g.add(l);
    lamps.push(l);
  }
  const pivot = new THREE.Group();
  pivot.position.set(-1.35, 2.0, 0.18);
  const arm = new THREE.Mesh(S.armGeo, S.arm);
  arm.castShadow = true;
  pivot.add(arm);
  // the roll cue rides on the arm, just under it, so it drops into place with the arm
  rollCue(a, pivot, 1.375, -0.2 - 1.47, 0);
  pivot.rotation.z = Math.PI / 2; // starts raised
  g.add(pivot);
  g.userData.crossing = { pivot, lamps, on: S.lampOn, off: S.lampOff };
  return g;
}

// ---------------- verticality and track features ----------------
// Skyways: catwalks hung from cables above a lane, reached from a steam vent or a train roof.
// Vents launch you up, rush pads give a burst of speed, hatches burst open when you ground-pound them.
export const SKY_H = 6.2;   // top of a skyway deck
export const VENT_H = 8.4;  // how high a steam vent throws you
// a repeating painted texture from assets/art (loaded once, shared)
const artTexCache = {};
export function artTexture(name, repeat = true) {
  if (artTexCache[name]) return artTexCache[name];
  const t = new THREE.TextureLoader().load(`assets/art/${name}.webp`);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return (artTexCache[name] = t);
}

// Painted shipping containers (assets/art/container-<colour>-side/end.webp), packed into one atlas per
// colour: the long side across the top half, the door end bottom-left, plain ribbed steel bottom-right
// for the roof. containerUV() points a box's faces at the right part of the atlas.
export const CONTAINER_COLOURS = [['blue', 0x2f6bff], ['red', 0xe3262e], ['green', 0x18b86b], ['yellow', 0xffb400], ['violet', 0x8f4dff]];
const containerCache = {};
export function containerMaterial(i) {
  const [name, hexc] = CONTAINER_COLOURS[i % CONTAINER_COLOURS.length];
  if (containerCache[name]) return containerCache[name];
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#' + hexc.toString(16).padStart(6, '0'); g.fillRect(0, 0, 1024, 512);
  g.fillStyle = 'rgba(0,0,0,0.18)'; for (let x = 520; x < 1024; x += 16) g.fillRect(x, 256, 5, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  onArt(`container-${name}-side`, (im) => { g.drawImage(im, 0, 0, 1024, 256); t.needsUpdate = true; });
  onArt(`container-${name}-end`, (im) => { g.drawImage(im, 0, 256, 256, 256); t.needsUpdate = true; });
  return (containerCache[name] = std({ map: t, roughness: 0.5, metalness: 0.35 }));
}
// remap a box geometry's UVs onto the container atlas (len = the box's length in metres, along z)
export function containerUV(geo, len) {
  const uv = geo.attributes.uv, n = geo.attributes.normal;
  const crop = Math.min(1, len / 10.4); // the side art shows a 10.4 m container; shorter ones show part of it
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i), nx = Math.abs(n.getX(i)), nz = Math.abs(n.getZ(i));
    if (nx > 0.5) uv.setXY(i, u * crop, 0.5 + v * 0.5);
    else if (nz > 0.5) uv.setXY(i, u * 0.25, v * 0.5);
    else uv.setXY(i, 0.51 + u * 0.48, 0.01 + v * 0.48);
  }
  uv.needsUpdate = true;
  return geo;
}

let featShared = null;
// a soft column of steam: fades out at the top, wisps that the game scrolls upward
function steamTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const x = c.getContext('2d');
  // soft white wisps first, then fade the whole column out towards the top
  x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 30; i++) {
    const r = 10 + Math.random() * 22, cx = Math.random() * 64, cy = Math.random() * 256;
    const gr = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  x.globalCompositeOperation = 'destination-in';
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,1)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 256);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
// alpha that is solid at the bottom of a box's side faces and fades out towards the top
function fadeUpTexture() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 64;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, '#000'); g.addColorStop(0.55, '#666'); g.addColorStop(1, '#fff');
  x.fillStyle = g; x.fillRect(0, 0, 4, 64);
  return new THREE.CanvasTexture(c);
}
// the skybridge floor: large pale composite tiles (1 m) with fine seams, a 2 m repeat
function skybridgeFloorTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  const tones = ['#c7ccd3', '#cdd2d9', '#c3c9d0', '#cacfd6'];
  for (let i = 0; i < 4; i++) {
    const tx = (i % 2) * 128, ty = Math.floor(i / 2) * 128;
    x.fillStyle = tones[i]; x.fillRect(tx, ty, 128, 128);
    for (let k = 0; k < 220; k++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '60,70,80'},${0.03 + Math.random() * 0.05})`; x.fillRect(tx + Math.random() * 128, ty + Math.random() * 128, 2, 2); }
  }
  x.fillStyle = '#8b939d';
  for (const v of [0, 128]) { x.fillRect(v, 0, 2, 256); x.fillRect(0, v, 256, 2); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function featMats() {
  if (featShared) return featShared;
  featShared = {
    plume: new THREE.MeshBasicMaterial({ map: steamTexture(), color: 0xfff1e0, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false }),
    ring: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff8a2a).multiplyScalar(1.8), toneMapped: false }),
    under: new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3ff6ff).multiplyScalar(1.1), toneMapped: false }),
    deck: std({ color: 0x6a7488, metalness: 0.45, roughness: 0.45 }),
    edge: new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3ff6ff).multiplyScalar(1.5), toneMapped: false }),
    cable: std({ color: 0x7d8699, metalness: 0.8, roughness: 0.35 }),
    grate: std({ color: 0x34363c, metalness: 0.7, roughness: 0.5 }),
    steam: std({ color: 0x241a12, emissive: 0xff7a2a, emissiveIntensity: 1.4 }),
    padBase: std({ color: 0x191c24, roughness: 0.6 }),
    pad: new THREE.MeshBasicMaterial({ map: artTexture('pad-rush', false), color: 0xffffff, toneMapped: false }), // painted (assets/art/pad-rush.webp)
    ventTop: std({ map: artTexture('vent-grate', false), emissiveMap: artTexture('vent-grate', false), emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.5, metalness: 0.4 }),
    hatchTop: std({ map: artTexture('hatch', false), emissiveMap: artTexture('hatch', false), emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 0.45, metalness: 0.5 }),
    hatch: std({ color: 0x5c5248, metalness: 0.75, roughness: 0.45 }),
    seam: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff9a3c).multiplyScalar(1.4), toneMapped: false }),
    // skyway styles
    glass: std({ color: 0x7fe8ff, metalness: 0.2, roughness: 0.08, transparent: true, opacity: 0.42, emissive: 0x1a6a80, emissiveIntensity: 0.6, depthWrite: false }),
    frame: std({ color: 0xe8eef6, metalness: 0.6, roughness: 0.3 }),
    plank: std({ color: 0x9a6a3e, roughness: 0.8 }),
    rope: std({ color: 0x5a4028, roughness: 0.9 }),
    lantern: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb84a).multiplyScalar(1.6), toneMapped: false }),
    snow: std({ color: 0xf4f8ff, roughness: 0.9 }),
    girder: std({ color: 0x3a3f48, metalness: 0.7, roughness: 0.45 }),
    hazard: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc21a).multiplyScalar(1.3), toneMapped: false }),
    goldDeck: std({ color: 0x241a3a, metalness: 0.6, roughness: 0.35 }),
    gold: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd21a).multiplyScalar(1.7), toneMapped: false }),
    // the skybridge (glass style): graphite box girder, satin white steel, clear glass panes
    sbGirder: std({ color: 0x2a2f38, metalness: 0.55, roughness: 0.42 }),
    sbSteel: std({ color: 0xdfe4ea, metalness: 0.75, roughness: 0.28 }),
    sbGlass: std({ color: 0xcfeef5, metalness: 0.1, roughness: 0.03, transparent: true, opacity: 0.17, depthWrite: false, envMapIntensity: 1.6 }),
    sbEdge: std({ color: 0xffffff, metalness: 0.2, roughness: 0.1, transparent: true, opacity: 0.4, depthWrite: false }),
    warm: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe2b0).multiplyScalar(1.5), toneMapped: false }),
    timber: std({ color: 0x5a3e26, roughness: 0.85 }),
    // hanging cables that fade out as they rise, instead of ending in a hard line in the sky
    cableFade: std({ color: 0x7d8699, metalness: 0.8, roughness: 0.35, transparent: true, alphaMap: fadeUpTexture(), depthWrite: false }),
    ropeFade: std({ color: 0x5a4028, roughness: 0.9, transparent: true, alphaMap: fadeUpTexture(), depthWrite: false }),
  };
  return featShared;
}

// Skyways: walkable decks above the track, in a style per district. Each style has its own deck,
// railings, supports and lights, so a skyway in Old Town reads differently from one Downtown.
// All geometry is built at SKY_H; higher decks are the same meshes lifted (world.js sets the y).
//   steel  - the original: grey deck, cables up into the dark, cyan neon edges
//   glass  - a see-through glass walkway with white frames and glowing cyan lips (Downtown, Neon Market)
//   wood   - a plank bridge with rope rails and warm lanterns (Old Town, Boardwalk; snowy on Frost Line)
//   girder - an industrial truss with hazard-striped edges (Harbor, Rooftop Line)
//   gold   - the high bonus deck of a two-level skyway: dark deck, gold edges and lights
// painted deck surface per skyway style (a 2 m tile seen from above)
const DECK_ART = { glass: 'deck-glass', wood: 'deck-wood', snow: 'deck-wood', girder: 'deck-steel', gold: 'deck-gold', steel: 'deck-steel' };
const deckTopMats = {};
function deckTopMat(style) {
  if (deckTopMats[style]) return deckTopMats[style];
  const map = artTexture(DECK_ART[style] || 'deck-steel');
  const m = style === 'glass'
    ? std({ map: skybridgeFloorTexture(), roughness: 0.32, metalness: 0.08 })
    : std({ map, roughness: style === 'gold' ? 0.35 : 0.7, metalness: style === 'girder' || style === 'steel' || style === 'gold' ? 0.5 : 0, color: style === 'snow' ? 0xdfe8f4 : style === 'bridge' ? 0xc4c8d0 : 0xffffff });
  return (deckTopMats[style] = m);
}

export function buildSkyway(a, len, style = 'steel', W = TRAIN_W + 0.25, opt = {}) {
  const M = featMats();
  const g = new THREE.Group();
  const Y = SKY_H;
  const CABLES = opt.cables !== false; // hanging decks get their cables from what holds them up
  if (style === 'net') return buildNet(len, W);
  // the walking surface: one plane with the painted deck texture, its UVs in metres / 2 so a tile is 2 m
  {
    const top = new THREE.PlaneGeometry(W - 0.1, len).rotateX(-Math.PI / 2).translate(0, Y + 0.012, -len / 2);
    const uv = top.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (W - 0.1) / 2, uv.getY(i) * len / 2);
    const tm = new THREE.Mesh(top, deckTopMat(style));
    tm.receiveShadow = true;
    g.add(tm);
  }
  const add = (list, mat, shadow = false) => { if (!list.length) return; const m = new THREE.Mesh(boxes(list), mat); m.castShadow = shadow; g.add(m); };
  const deck = [], rail = [], edge = [], extra = [], extra2 = [], under = [];
  if (style === 'glass') {
    // a modern skybridge: a slim graphite box girder under a pale tiled floor, satin steel posts every
    // 2.5 m holding clear glass balustrade panes, a round-ish steel handrail, thin LED lines along the
    // floor edges and warm downlights underneath
    add([[W, 0.34, len, 0, Y - 0.17, -len / 2], [W * 0.5, 0.42, len, 0, Y - 0.55, -len / 2]], M.sbGirder, true);
    for (const s of [-1, 1]) {
      deck.push([0.08, 0.46, len, s * (W / 2 + 0.03), Y - 0.12, -len / 2]); // fascia, a little proud of the deck
      deck.push([0.13, 0.1, len, s * (W / 2 - 0.07), Y + 0.05, -len / 2]); // the shoe channel the glass stands in
      deck.push([0.1, 0.08, len, s * (W / 2 - 0.07), Y + 1.06, -len / 2]); // handrail
      for (let z = 0; z <= len + 0.01; z += 2.5) deck.push([0.07, 1.02, 0.07, s * (W / 2 - 0.07), Y + 0.55, -Math.min(z, len)]);
    }
    deck.push([W + 0.14, 0.46, 0.08, 0, Y - 0.12, 0.03]); // nose
    add(deck, M.sbSteel, true);
    const panes = [], glint = [];
    for (const s of [-1, 1]) for (let z = 0; z + 2.5 <= len + 0.01; z += 2.5) {
      panes.push([0.025, 0.88, 2.38, s * (W / 2 - 0.07), Y + 0.54, -z - 1.25]);
      glint.push([0.03, 0.02, 2.38, s * (W / 2 - 0.07), Y + 0.99, -z - 1.25]);
    }
    add(panes, M.sbGlass);
    add(glint, M.sbEdge);
    for (const s of [-1, 1]) edge.push([0.035, 0.02, len, s * (W / 2 - 0.2), Y + 0.022, -len / 2]);
    add(edge, M.edge);
    for (let z = 3; z < len; z += 6) under.push([0.5, 0.04, 0.22, 0, Y - 0.77, -z]);
    add(under, M.warm);
  } else if (style === 'wood' || style === 'snow') {
    // plank bridge: planks across, side beams, posts with rope rails, lanterns every 8 m
    for (let z = 0.3; z < len; z += 0.62) deck.push([W, 0.14, 0.52, 0, Y - 0.07, -z]);
    deck.push([0.22, 0.4, len, -W / 2 + 0.11, Y - 0.25, -len / 2], [0.22, 0.4, len, W / 2 - 0.11, Y - 0.25, -len / 2]);
    for (let z = 0; z <= len; z += 4) for (const s of [-1, 1]) deck.push([0.16, 1.0, 0.16, s * (W / 2 - 0.08), Y + 0.5, -z]);
    add(deck, M.plank, true);
    for (const s of [-1, 1]) for (const h of [0.5, 0.95]) rail.push([0.06, 0.06, len, s * (W / 2 - 0.08), Y + h, -len / 2]);
    add(rail, M.rope);
    for (let z = 0; z <= len; z += 8) for (const s of [-1, 1]) extra.push([0.22, 0.28, 0.22, s * (W / 2 - 0.08), Y + 1.18, -z]);
    extra.push([W, 0.08, 0.1, 0, Y + 0.02, 0]);
    add(extra, M.lantern);
    if (style === 'snow') {
      // snow on the rails and drifted against the posts; the planks stay visible down the middle
      for (const s of [-1, 1]) {
        extra2.push([0.22, 0.1, len, s * (W / 2 - 0.08), Y + 1.02, -len / 2]);
        extra2.push([0.5, 0.07, len, s * (W / 2 - 0.36), Y + 0.035, -len / 2]);
        for (let z = 0; z <= len; z += 4) extra2.push([0.42, 0.18, 0.5, s * (W / 2 - 0.26), Y + 0.06, -z]); // little drift at each post
      }
      for (let z = 1.3; z < len; z += 3.1) extra2.push([0.5 + (z * 7 % 5) * 0.12, 0.03, 0.35, ((z * 13) % 7 - 3) * 0.12, Y + 0.025, -z]); // patches
      add(extra2, M.snow);
    }
  } else if (style === 'girder') {
    // a steel truss: deck on I-beams, X-bracing down the sides, hazard-striped edges
    deck.push([W, 0.2, len, 0, Y - 0.1, -len / 2]);
    for (const s of [-1, 1]) {
      deck.push([0.2, 0.6, len, s * (W / 2 - 0.1), Y - 0.4, -len / 2], [0.12, 0.12, len, s * (W / 2 - 0.1), Y + 0.9, -len / 2]);
      for (let z = 0; z <= len; z += 3) deck.push([0.12, 0.9, 0.12, s * (W / 2 - 0.1), Y + 0.45, -z]);
    }
    add(deck, M.girder, true);
    // a truss under each side: a bottom chord with hangers every 3 m
    for (const s of [-1, 1]) {
      // (kept shallow: a deck at 10.8 m must clear the signal gantries' top beam at 9.85 m)
      rail.push([0.14, 0.14, len, s * (W / 2 - 0.1), Y - 0.8, -len / 2]);
      for (let z = 0; z <= len; z += 3) rail.push([0.1, 0.7, 0.1, s * (W / 2 - 0.1), Y - 0.45, -z]);
    }
    add(rail, M.cable);
    for (let z = 0; z < len; z += 1.2) for (const s of [-1, 1]) edge.push([0.06, 0.06, 0.6, s * (W / 2 - 0.22), Y + 0.02, -z - 0.3]);
    edge.push([W, 0.1, 0.18, 0, Y + 0.02, 0]);
    add(edge, M.hazard);
  } else if (style === 'gold') {
    deck.push([W, 0.24, len, 0, Y - 0.12, -len / 2]);
    for (const s of [-1, 1]) deck.push([0.14, 0.5, len, s * (W / 2 - 0.07), Y - 0.45, -len / 2]);
    add(deck, M.goldDeck, true);
    add(rail, M.cable);
    edge.push([0.12, 0.12, len, -W / 2, Y + 0.02, -len / 2], [0.12, 0.12, len, W / 2, Y + 0.02, -len / 2], [W, 0.16, 0.16, 0, Y + 0.02, 0]);
    for (let z = 2; z < len; z += 4) for (const s of [-1, 1]) edge.push([0.2, 0.2, 0.2, s * (W / 2 - 0.12), Y + 0.25, -z]);
    for (let i = 0; i < 4; i++) edge.push([0.9, 0.04, 0.16, 0, Y + 0.01, -0.9 - i * 0.7]);
    add(edge, M.gold);
    for (let z = 1; z < len; z += 3) under.push([W - 0.5, 0.05, 0.5, 0, Y - 0.3, -z]);
    add(under, M.gold);
  } else {
    // steel (the original look)
    add([[W, 0.26, len, 0, Y - 0.13, -len / 2], [0.16, 0.55, len, -W / 2 + 0.1, Y - 0.5, -len / 2], [0.16, 0.55, len, W / 2 - 0.1, Y - 0.5, -len / 2]], M.deck, true);
    for (let z = 0; z <= len; z += 4) for (const s of [-1, 1]) rail.push([0.06, 0.55, 0.06, s * (W / 2 - 0.03), Y + 0.27, -z]);
    for (const s of [-1, 1]) rail.push([0.05, 0.05, len, s * (W / 2 - 0.03), Y + 0.55, -len / 2]);
    add(rail, M.cable);
    edge.push([0.14, 0.14, len, -W / 2, Y + 0.02, -len / 2], [0.14, 0.14, len, W / 2, Y + 0.02, -len / 2], [W, 0.16, 0.16, 0, Y + 0.02, 0]);
    for (let i = 0; i < 4; i++) edge.push([0.9, 0.04, 0.16, 0, Y + 0.01, -0.9 - i * 0.7]);
    add(edge, M.edge);
    for (let z = 1; z < len; z += 3) under.push([W - 0.5, 0.05, 0.5, 0, Y - 0.3, -z]);
    add(under, M.under);
  }
  // what holds it up: portal frames standing beside the track (decks at the first level), or cables
  // that fade out as they rise (higher decks, which sit too high for a frame from the street)
  if (opt.portal) addPortals(g, style, len, W, Y, opt.ox || 0, M);
  else if (CABLES) {
    const cab = [];
    const step = style === 'gold' ? 8 : 10;
    for (let z = 2; z < len; z += step) for (const s of [-1, 1]) cab.push([0.05, 16, 0.05, s * (W / 2 - 0.07), Y + 9.1, -z]);
    add(cab, style === 'wood' || style === 'snow' ? M.ropeFade : M.cableFade);
  }
  return g;
}

// Portal frames for a first-level deck, every 20 m: two columns standing just outside the track (where
// the signal gantries stand), a beam across high overhead and hangers down to the deck's handrails.
// The beam sits at 14 m: clear of a jump from the deck (about 10.6 m to the top of the head) and of the
// jetpack's flight level (11 m).
// ox = the deck's x in the world, so the columns land beside the track whatever lane the deck is in.
const PORTAL_X = 5.5;
export const PORTAL_TOP = 14.2;
function addPortals(g, style, len, W, Y, ox, M) {
  const col = [], beam = [], hang = [], acc = [], acc2 = [];
  const wood = style === 'wood' || style === 'snow';
  const cw = wood ? 0.32 : style === 'girder' ? 0.36 : 0.28;
  for (let z = 6; z < len - 2; z += 20) {
    for (const s of [-1, 1]) {
      const x = s * PORTAL_X - ox;
      col.push([cw, PORTAL_TOP, cw, x, PORTAL_TOP / 2, -z]);
      col.push([cw + 0.22, 0.3, cw + 0.22, x, 0.15, -z]); // footing
      if (style === 'girder') for (let y = 1.2; y < PORTAL_TOP - 0.6; y += 1.4) beam.push([0.06, 1.5, 0.06, x, y + 0.7, -z - cw / 2, 0.7 * s]); // lattice bracing
      if (wood) acc.push([0.26, 0.32, 0.26, x, PORTAL_TOP + 0.3, -z]); // lantern on top of each post
      if (style === 'girder') acc.push([cw + 0.04, 0.5, cw + 0.04, x, 2.2, -z]); // hazard band
      if (style === 'glass') acc.push([0.06, PORTAL_TOP - 1.2, 0.04, x - s * (cw / 2 + 0.01), PORTAL_TOP / 2, -z]); // LED line up the inner face
    }
    beam.push([PORTAL_X * 2 + cw, 0.38, cw + 0.04, -ox, PORTAL_TOP - 0.19, -z]);
    // knee braces in the top corners
    for (const s of [-1, 1]) beam.push([0.13, 1.7, 0.13, s * PORTAL_X - ox - s * 0.6, PORTAL_TOP - 1.0, -z, 0, 0, s * 0.785]);
    if (wood) beam.push([PORTAL_X * 2 - 1.2, 0.16, 0.16, -ox, PORTAL_TOP - 0.9, -z]);
    if (style === 'snow') acc2.push([PORTAL_X * 2 + cw + 0.1, 0.14, cw + 0.2, -ox, PORTAL_TOP + 0.07, -z]);
    if (style === 'glass') acc.push([PORTAL_X * 2 - 0.4, 0.04, 0.08, -ox, PORTAL_TOP - 0.4, -z]);
    for (const s of [-1, 1]) hang.push([0.05, PORTAL_TOP - 0.38 - (Y + 1.06), 0.05, s * (W / 2 - 0.07), (PORTAL_TOP - 0.38 + Y + 1.06) / 2, -z]);
  }
  const mat = wood ? M.timber : style === 'glass' ? M.sbSteel : style === 'girder' ? M.girder : M.deck;
  const m = new THREE.Mesh(boxes(col.concat(beam)), mat); m.castShadow = true; g.add(m);
  g.add(new THREE.Mesh(boxes(hang), wood ? M.rope : M.cable));
  if (acc.length) g.add(new THREE.Mesh(boxes(acc), wood ? M.lantern : style === 'girder' ? M.hazard : M.edge));
  if (acc2.length) g.add(new THREE.Mesh(boxes(acc2), M.snow));
}

// Parkour blocks: solid stacks you can run into, land on and jump between. Their look follows the
// district: shipping containers at the Harbor, scaffolding towers Downtown and on the Rooftop Line,
// stacked wooden crates elsewhere (snow-capped on Frost Line). Built from the ground up to `top`.
let blockMats = null;
function getBlockMats() {
  if (blockMats) return blockMats;
  const crate = std({ map: T.crateTexture(), roughness: 0.85 });
  const cont = [0x2f6bff, 0xe3262e, 0x18b86b, 0xffb400, 0x8f4dff].map((c, i) => {
    const t = T.containerTexture(c, ['NRX', 'HBR', 'ZIP', 'VLT', 'PXL'][i]);
    return std({ map: t.map, normalMap: t.normal, roughness: 0.5, metalness: 0.4 });
  });
  blockMats = {
    crate, cont,
    pole: std({ color: 0xc8ccd4, metalness: 0.7, roughness: 0.35 }),
    plank: std({ color: 0x9a6a3e, roughness: 0.8 }),
    net: std({ color: 0x3fa0ff, roughness: 0.6, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }),
    snow: std({ color: 0xf4f8ff, roughness: 0.9 }),
    edge: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd21a).multiplyScalar(1.4), toneMapped: false }),
  };
  return blockMats;
}
export function buildBlock(a, len, top, look, variant = 0) {
  const M = getBlockMats();
  const g = new THREE.Group();
  const W = TRAIN_W;
  const add = (list, mat, shadow = true) => { if (!list.length) return; const m = new THREE.Mesh(boxes(list), mat); m.castShadow = shadow; m.receiveShadow = true; g.add(m); };
  if (look === 'containers') {
    // containers are 2.6 m tall; a half-height top layer is a row of crates
    const rows = Math.floor(top / 2.6 + 0.01);
    for (let r = 0; r < rows; r++) {
      const m = new THREE.Mesh(containerUV(new THREE.BoxGeometry(W, 2.56, len).translate(0, r * 2.6 + 1.28, -len / 2), len), containerMaterial(variant + r));
      m.castShadow = true; m.receiveShadow = true; g.add(m);
    }
    if (top - rows * 2.6 > 0.5) { const c = []; for (let z = 0.65; z < len; z += 1.32) c.push([W * 0.96, 1.26, 1.26, 0, rows * 2.6 + 0.65, -z]); add(c, M.crate); }
  } else if (look === 'scaffold') {
    // a scaffold tower: poles every 2 m, cross bars every 1.3 m, a plank deck on top, safety netting
    const p = [];
    for (let z = 0; z <= len; z += 2) for (const sx of [-1, 1]) p.push([0.1, top, 0.1, sx * (W / 2 - 0.05), top / 2, -z]);
    for (let y = 1.3; y < top; y += 1.3) for (const sx of [-1, 1]) p.push([0.08, 0.08, len, sx * (W / 2 - 0.05), y, -len / 2]);
    for (let y = 1.3; y < top; y += 2.6) for (let z = 0; z <= len; z += 2) p.push([W, 0.08, 0.08, 0, y, -z]);
    add(p, M.pole);
    add([[W + 0.1, 0.16, len, 0, top - 0.08, -len / 2]], M.plank);
    add([[W - 0.1, top - 0.3, len - 0.1, 0, (top - 0.3) / 2, -len / 2]], M.net, false);
    add([[W + 0.12, 0.06, 0.12, 0, top + 0.01, -0.06]], M.edge, false);
    // a hazard board across the front: it's a wall to jump, not a ramp to walk onto
    add([[W + 0.16, 0.34, 0.1, 0, top - 0.2, 0.02], [W + 0.16, 0.22, 0.1, 0, 0.55, 0.02]], a.lowCapMat || M.edge);
  } else {
    // stacked crates, a little uneven so it reads as a pile, the top layer flat to land on
    const c = [];
    const n = Math.round(top / 1.3);
    for (let r = 0; r < n; r++) for (let z = 0.65; z < len; z += 1.32) for (const sx of [-0.65, 0.65]) {
      const j = ((r * 7 + Math.round(z * 3) + (sx > 0 ? 3 : 0)) % 5) * 0.02;
      c.push([1.26 - j, 1.26, 1.26 - j, sx, r * 1.3 + 0.65, -z]);
    }
    add(c, M.crate);
    if (look === 'snowcrates') add([[W, 0.14, len, 0, top + 0.05, -len / 2]], M.snow, false);
  }
  return g;
}

// a sloped skyway section that climbs `rise` metres over its length: the same deck, sheared upward
// (verticals stay vertical, so railings and cables still stand straight)
export function buildSkyRamp(a, len, rise, style, W, opt = {}) {
  const g = buildSkyway(a, len, style, W, { ...opt, cables: false, portal: false });
  const k = rise / len;
  // posts under the slope, standing on whatever is below it (the track, or the deck it climbs from):
  // built before the shear, so after it they run from that floor up to the underside of the slope
  if (opt.base !== undefined) {
    const M = featMats();
    const G = SKY_H + opt.base, posts = [], caps = [];
    for (let z = 3; z < len - 1; z += 6) {
      const sh = z * k; // how far the shear lifts this point
      const top = SKY_H - 0.35, bottom = G - sh;
      if (top - bottom < 0.5) continue;
      const h = top - bottom, t = Math.min(0.75, 0.3 + h * 0.025); // taller posts are stouter
      // at the deck's edges, never down the middle of a lane you can run along underneath
      for (const x of W > 5 ? [-W / 3, W / 3] : [-(W / 2 - t / 2 - 0.02), W / 2 - t / 2 - 0.02]) posts.push([t * (W > 5 ? 1 : 0.7), h, t, x, (top + bottom) / 2, -z]);
      caps.push([W - 0.3, 0.2, t + 0.1, 0, top + 0.02, -z]);
    }
    const mat = style === 'wood' || style === 'snow' ? M.timber : style === 'glass' ? M.sbSteel : style === 'gold' ? M.goldDeck : M.girder;
    if (posts.length) { const pm = new THREE.Mesh(boxes(posts.concat(caps)), mat); pm.castShadow = true; g.add(pm); }
  }
  for (const m of g.children) {
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) - pos.getZ(i) * k);
    pos.needsUpdate = true;
    m.geometry.computeVertexNormals();
    m.geometry.computeBoundingSphere();
  }
  return g;
}

export function buildVent(a) {
  const M = featMats();
  const g = new THREE.Group();
  g.add(new THREE.Mesh(boxes([[2.1, 0.08, 1.5, 0, 0.04, 0], [2.3, 0.05, 0.12, 0, 0.03, 0.8], [2.3, 0.05, 0.12, 0, 0.03, -0.8]]), M.grate));
  g.add(new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2).translate(0, 0.085, 0), M.ventTop)); // painted grate
  // a glowing ring with up-arrows, and a column of steam you can see from far away
  g.add(new THREE.Mesh(new THREE.RingGeometry(1.05, 1.25, 32).rotateX(-Math.PI / 2).translate(0, 0.09, 0), M.ring));
  g.add(new THREE.Mesh(boxes([[0.5, 0.03, 0.12, -0.17, 0.1, 1.35, 0, 0.6], [0.5, 0.03, 0.12, 0.17, 0.1, 1.35, 0, -0.6], [0.5, 0.03, 0.12, -0.17, 0.1, 1.75, 0, 0.6], [0.5, 0.03, 0.12, 0.17, 0.1, 1.75, 0, -0.6]]), M.ring));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.0, 4.2, 20, 1, true).translate(0, 2.15, 0), M.plume));
  return g;
}

export function buildPad(a) {
  const M = featMats();
  const g = new THREE.Group();
  g.add(new THREE.Mesh(boxes([[2.2, 0.05, 3.2, 0, 0.025, 0]]), M.padBase));
  g.add(new THREE.Mesh(new THREE.PlaneGeometry(2.1, 3.1).rotateX(-Math.PI / 2).translate(0, 0.06, 0), M.pad));
  return g;
}

export function buildHatch(a) {
  const M = featMats();
  const g = new THREE.Group();
  g.add(new THREE.Mesh(boxes([[2.0, 0.08, 2.0, 0, 0.04, 0]]), M.hatch));
  g.add(new THREE.Mesh(new THREE.PlaneGeometry(1.96, 1.96).rotateX(-Math.PI / 2).translate(0, 0.085, 0), M.hatchTop)); // painted hatch
  g.add(new THREE.Mesh(boxes([[2.04, 0.03, 0.06, 0, 0.09, 1.0], [2.04, 0.03, 0.06, 0, 0.09, -1.0], [0.06, 0.03, 2.04, 1.0, 0.09, 0], [0.06, 0.03, 2.04, -1.0, 0.09, 0]]), M.seam));
  return g;
}

let starGeo = null;
export function buildStar(a) {
  if (!starGeo) {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.26 : 0.62, an = (i / 10) * Math.PI * 2 + Math.PI / 2;
      if (i) s.lineTo(Math.cos(an) * r, Math.sin(an) * r); else s.moveTo(Math.cos(an) * r, Math.sin(an) * r);
    }
    starGeo = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 1 }).translate(0, 0, -0.08);
  }
  const g = new THREE.Group();
  const m = new THREE.Mesh(starGeo, new THREE.MeshStandardMaterial({ color: 0xe9fbff, emissive: 0x6ff0ff, emissiveIntensity: 1.6, metalness: 0.3, roughness: 0.3 }));
  g.add(m);
  g.userData.spin = m;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: a.glow, color: 0x6ff0ff, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.set(3.2, 3.2, 1);
  g.add(halo);
  return g;
}

// A Spare Cell: a chunky power cell, gunmetal caps with bevelled rims, a glass sleeve over a glowing
// core split into charge bars, a lightning mark front and back, terminal on top
const cellShared = {};
function cellParts() {
  if (cellShared.ok) return cellShared;
  // two caps (bottom, and the same flipped for the top); the middle is the glass sleeve
  const cap = [[0, -0.4], [0.2, -0.4], [0.25, -0.38], [0.27, -0.34], [0.27, -0.22], [0.25, -0.2], [0.22, -0.19], [0, -0.19]];
  const prof = cap.map(([r, y]) => new THREE.Vector2(r, y)), prof2 = cap.slice().reverse().map(([r, y]) => new THREE.Vector2(r, -y));
  const bars = [];
  for (let k = 0; k < 4; k++) bars.push(new THREE.CylinderGeometry(0.19, 0.19, 0.075, 20).translate(0, -0.15 + k * 0.1, 0));
  const bolt = new THREE.Shape([[0.03, 0.13], [-0.07, -0.01], [-0.005, -0.01], [-0.04, -0.13], [0.07, 0.03], [0.005, 0.03]].map(([x, y]) => new THREE.Vector2(x, y)));
  const boltGeo = mergeGeometries([0, Math.PI].map((r) => new THREE.ExtrudeGeometry(bolt, { depth: 0.02, bevelEnabled: false }).translate(0, 0, 0.245).rotateY(r).toNonIndexed()));
  Object.assign(cellShared, {
    ok: true,
    shellGeo: mergeGeometries([new THREE.LatheGeometry(prof, 28).toNonIndexed(), new THREE.LatheGeometry(prof2, 28).toNonIndexed()]),
    ribGeo: mergeGeometries([-0.27, 0.27].map((y) => new THREE.TorusGeometry(0.272, 0.014, 6, 32).rotateX(Math.PI / 2).translate(0, y, 0).toNonIndexed())),
    sleeveGeo: new THREE.CylinderGeometry(0.235, 0.235, 0.4, 28, 1, true),
    coreGeo: new THREE.CylinderGeometry(0.15, 0.15, 0.42, 16),
    barGeo: mergeGeometries(bars.map((b) => b.toNonIndexed())),
    termGeo: mergeGeometries([new THREE.CylinderGeometry(0.09, 0.11, 0.06, 16).translate(0, 0.43, 0), new THREE.CylinderGeometry(0.05, 0.05, 0.06, 12).translate(0, 0.48, 0)].map((g) => g.toNonIndexed())),
    boltGeo,
    shell: std({ color: 0x2a3340, metalness: 0.75, roughness: 0.28 }),
    rib: std({ color: 0x9aa6b8, metalness: 0.9, roughness: 0.2 }),
    sleeve: new THREE.MeshStandardMaterial({ color: 0xbfffe0, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.28, depthWrite: false }),
    core: new THREE.MeshBasicMaterial({ color: new THREE.Color(0x1a5a34), toneMapped: false }),
    bar: new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4dff8a).multiplyScalar(1.6), toneMapped: false }),
    bolt: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xd6ffe6).multiplyScalar(1.4), toneMapped: false }),
  });
  return cellShared;
}
export function buildCell(a) {
  const C = cellParts();
  const g = new THREE.Group();
  const body = new THREE.Group();
  const shell = new THREE.Mesh(C.shellGeo, C.shell); shell.castShadow = true;
  body.add(shell, new THREE.Mesh(C.ribGeo, C.rib), new THREE.Mesh(C.coreGeo, C.core), new THREE.Mesh(C.barGeo, C.bar), new THREE.Mesh(C.sleeveGeo, C.sleeve), new THREE.Mesh(C.termGeo, C.rib), new THREE.Mesh(C.boltGeo, C.bolt));
  g.add(body);
  g.userData.spin = body;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: a.glow, color: 0x4dff8a, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.set(2.6, 2.6, 1);
  g.add(halo);
  return g;
}

// courier label: address lines, a barcode, the Neon Rails mark and an up-arrow
let parcelLabelTex = null;
function parcelLabel() {
  if (parcelLabelTex) return parcelLabelTex;
  const c = document.createElement('canvas'); c.width = 256; c.height = 192;
  const x = c.getContext('2d');
  x.fillStyle = '#f6f2ea'; x.fillRect(0, 0, 256, 192);
  x.fillStyle = '#ff4df0'; x.fillRect(0, 0, 256, 34);
  x.fillStyle = '#fff'; x.font = 'bold 22px sans-serif'; x.textBaseline = 'middle'; x.fillText('NR COURIER', 12, 18);
  x.fillStyle = '#2a2a33';
  for (let i = 0; i < 4; i++) x.fillRect(12, 48 + i * 16, [150, 120, 170, 90][i], 7);
  let bx = 12;
  for (let i = 0; i < 46; i++) { const w = (i * 7) % 3 + 1; if (i % 2 === 0) x.fillRect(bx, 122, w * 2, 52); bx += w * 2; }
  x.lineWidth = 6; x.strokeStyle = '#2a2a33';
  x.beginPath(); x.moveTo(214, 170); x.lineTo(214, 120); x.moveTo(196, 138); x.lineTo(214, 118); x.lineTo(232, 138); x.stroke();
  parcelLabelTex = new THREE.CanvasTexture(c); parcelLabelTex.colorSpace = THREE.SRGBColorSpace; parcelLabelTex.anisotropy = 4;
  return parcelLabelTex;
}
// cardboard: a faint corrugation and a darker edge, so the box doesn't read as plain beige
let cardTex = null;
function cardboard() {
  if (cardTex) return cardTex;
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#c99660'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 128; i += 4) { x.fillStyle = i % 8 ? 'rgba(120,80,40,0.06)' : 'rgba(255,230,190,0.06)'; x.fillRect(i, 0, 2, 128); }
  for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(90,60,30,${Math.random() * 0.08})`; x.fillRect(Math.random() * 128, Math.random() * 128, 2, 1); }
  const gr = x.createRadialGradient(64, 64, 30, 64, 64, 92); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(70,40,15,0.28)');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  cardTex = new THREE.CanvasTexture(c); cardTex.colorSpace = THREE.SRGBColorSpace;
  return cardTex;
}

// A courier parcel: a taped cardboard box with glowing cyan tape (also carried on the runner's back)
export function buildParcel(a, halo = true) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  const card = std({ map: cardboard(), roughness: 0.92, metalness: 0 });
  const tape = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3ff6ff).multiplyScalar(1.6), toneMapped: false });
  const label = std({ map: parcelLabel(), roughness: 0.7 });
  const seam = std({ color: 0x7a5530, roughness: 0.95 });
  body.add(new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.46, 0.5, 2, 0.025), card));
  // the flap seam across the top, then the tape over it and round the middle
  body.add(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.004, 0.01).translate(0, 0.231, 0), seam));
  body.add(new THREE.Mesh(new THREE.BoxGeometry(0.665, 0.008, 0.1).translate(0, 0.232, 0), tape));
  for (const s of [-1, 1]) body.add(new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.14, 0.1).translate(s * 0.332, 0.16, 0), tape));
  body.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.468, 0.512), tape));
  // labels on the top and the front
  const lt = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.165).rotateX(-Math.PI / 2), label); lt.position.set(0.19, 0.237, 0.1); body.add(lt);
  const lf = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.15), label); lf.position.set(-0.18, 0.02, 0.252); body.add(lf);
  body.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.add(body);
  g.userData.spin = body;
  if (halo) {
    const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: a.glow, color: 0x3ff6ff, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
    h.scale.set(2.4, 2.4, 1); g.add(h);
    // a pale column of light so the parcel is spotted from far down the line
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, 18, 10, 1, true).translate(0, 9, 0), new THREE.MeshBasicMaterial({ color: 0x3ff6ff, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
    g.add(beam); g.userData.beam = beam;
  }
  return g;
}

// the locker's screen: DROP HERE over a down-arrow, amber on black
let dropScreenTex = null;
function dropScreen() {
  if (dropScreenTex) return dropScreenTex;
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#0a0d16'; x.fillRect(0, 0, 256, 128);
  x.fillStyle = '#ffc24d'; x.font = 'bold 44px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('DROP', 96, 64);
  x.beginPath(); x.moveTo(190, 40); x.lineTo(226, 40); x.lineTo(226, 62); x.lineTo(240, 62); x.lineTo(208, 98); x.lineTo(176, 62); x.lineTo(190, 62); x.closePath(); x.fill();
  dropScreenTex = new THREE.CanvasTexture(c); dropScreenTex.colorSpace = THREE.SRGBColorSpace;
  return dropScreenTex;
}
// The drop point: a courier locker on the track: a bank of small doors with handles and status lights,
// a lit screen and a parcel slot, a canopy with an amber edge, a beacon on top and a tall amber light column
export function buildDropBox(a) {
  const g = new THREE.Group();
  const metal = std({ color: 0x2b3240, metalness: 0.35, roughness: 0.5 });
  const door = std({ color: 0x3b4558, metalness: 0.55, roughness: 0.35 });
  const steel = std({ color: 0xa8b2c2, metalness: 0.9, roughness: 0.22 });
  const trim = std({ color: 0xffb347, metalness: 0.3, roughness: 0.45 });
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc24d).multiplyScalar(1.8), toneMapped: false });
  const green = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4dff8a).multiplyScalar(1.5), toneMapped: false });
  const add = (geo, mat, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; g.add(m); return m; };
  add(new RoundedBoxGeometry(1.3, 0.1, 0.95, 2, 0.03).translate(0, 0.05, 0), metal); // plinth
  add(new RoundedBoxGeometry(1.15, 1.45, 0.8, 3, 0.05).translate(0, 0.8, 0), metal);
  // two columns of three doors, each with a handle and a little light
  const doors = [], handles = [], leds = [];
  for (const cx of [-0.28, 0.28]) for (let r = 0; r < 3; r++) {
    const y = 0.34 + r * 0.3;
    doors.push(new RoundedBoxGeometry(0.535, 0.28, 0.03, 1, 0.012).translate(cx, y, 0.405).toNonIndexed());
    handles.push(new THREE.BoxGeometry(0.03, 0.12, 0.03).translate(cx + 0.18, y, 0.43).toNonIndexed());
    leds.push(new THREE.CircleGeometry(0.018, 8).translate(cx - 0.19, y + 0.08, 0.422).toNonIndexed());
  }
  add(mergeGeometries(doors), door);
  add(mergeGeometries(handles), steel, false);
  add(mergeGeometries(leds), green, false);
  // the screen and the slot above the doors
  add(new THREE.PlaneGeometry(0.5, 0.25).translate(-0.24, 1.3, 0.402), new THREE.MeshBasicMaterial({ map: dropScreen(), toneMapped: false }), false);
  add(new RoundedBoxGeometry(0.34, 0.12, 0.05, 1, 0.02).translate(0.3, 1.3, 0.41), steel);
  add(new THREE.BoxGeometry(0.26, 0.035, 0.02).translate(0.3, 1.3, 0.432), glow, false);
  // canopy with an amber lip, and a domed beacon
  add(new RoundedBoxGeometry(1.34, 0.12, 1.0, 2, 0.04).translate(0, 1.58, 0.04), metal);
  add(new THREE.BoxGeometry(1.36, 0.04, 0.04).translate(0, 1.56, 0.55), trim, false);
  add(new THREE.CylinderGeometry(0.12, 0.15, 0.06, 16).translate(0, 1.67, 0), steel);
  add(new THREE.SphereGeometry(0.13, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.7, 0), glow, false);
  const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: a.glow, color: 0xffb347, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }));
  h.scale.set(2.2, 2.2, 1); h.position.y = 1.76; g.add(h);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 26, 12, 1, true).translate(0, 14.75, 0), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
  g.add(beam); g.userData.beam = beam;
  return g;
}

// ---------------- the cloud run: what holds the high walkways up, the bridge, the sky road ----------------
// Everything here is built with the deck top at y = 0 (the world lifts it to its height) and running from
// z = 0 to z = -len, like a skyway. `ground` is how far below the deck the street is.
const cloudMats = {};
function cm() {
  if (cloudMats.ok) return cloudMats;
  Object.assign(cloudMats, {
    ok: true,
    crane: std({ color: 0xffb21a, roughness: 0.5, metalness: 0.4 }),
    craneDark: std({ color: 0x2a2f3a, roughness: 0.6, metalness: 0.5 }),
    cable: std({ color: 0x2b2f38, metalness: 0.7, roughness: 0.4 }),
    concrete: std({ color: 0xa9adb5, roughness: 0.85 }),
    pylon: std({ color: 0xe8ecf2, roughness: 0.55, metalness: 0.2 }),
    rail: std({ color: 0xd8dde6, metalness: 0.7, roughness: 0.35 }),
    red: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2a2a).multiplyScalar(1.6), toneMapped: false }),
    amber: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa21a).multiplyScalar(1.8), toneMapped: false }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff0c8).multiplyScalar(1.6), toneMapped: false }),
    cyan: new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3ff6ff).multiplyScalar(1.5), toneMapped: false }),
    dark: new THREE.MeshBasicMaterial({ color: 0x05060c }),
    net: new THREE.MeshStandardMaterial({ color: 0x3a5a6e, emissive: 0x08262e, emissiveIntensity: 0.5, roughness: 0.85, metalness: 0.1 }), // rope netting
  });
  return cloudMats;
}
// a thin cable from a to b (arrays [x, y, z])
function cableGeo(list, r = 0.045) {
  const out = [];
  for (const [a, b] of list) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = new THREE.Vector3().subVectors(B, A), len = d.length();
    const g = new THREE.CylinderGeometry(r, r, len, 5, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
    out.push(g.toNonIndexed());
  }
  return mergeGeometries(out);
}

// a trampoline net one floor under the hanging walkways: fall onto it and it throws you back up
function buildNet(len, W) {
  const M = cm();
  const g = new THREE.Group();
  const Y = SKY_H;
  const frame = [];
  for (const s of [-1, 1]) frame.push([0.22, 0.3, len, s * (W / 2), Y - 0.15, -len / 2]);
  for (let z = 0; z <= len; z += 12) frame.push([W + 0.2, 0.22, 0.22, 0, Y - 0.15, -z]);
  const fm = new THREE.Mesh(boxes(frame), M.craneDark); fm.castShadow = true; g.add(fm);
  const ropes = [];
  for (let x = -W / 2 + 0.5; x < W / 2; x += 0.7) ropes.push([0.035, 0.035, len, x, Y - 0.05, -len / 2]);
  for (let z = 0.4; z < len; z += 0.7) ropes.push([W, 0.035, 0.035, 0, Y - 0.05, -z]);
  g.add(new THREE.Mesh(boxes(ropes), M.net));
  const glow = [];
  for (const s of [-1, 1]) glow.push([0.08, 0.08, len, s * (W / 2 + 0.12), Y + 0.02, -len / 2]);
  g.add(new THREE.Mesh(boxes(glow), M.cyan));
  // guy cables up to the hanging walkways' rigs and down to the street
  const c = [];
  for (let z = 6; z < len; z += 24) for (const s of [-1, 1]) c.push([[s * W / 2, Y, -z], [s * (W / 2 + 4), Y - 12, -z - 6]]);
  g.add(new THREE.Mesh(cableGeo(c, 0.05), M.cable));
  return g;
}

// what holds up one hanging walkway: a tower crane, a helicopter, hot-air balloons, cargo drones or a
// blimp. W = deck width, mx = where beside the track a crane can stand (deck-local x)
export function buildSkyRig(type, len, W, ground, mx = 6) {
  const M = cm();
  const g = new THREE.Group();
  const corners = [[-W / 2 + 0.15, 0.1, -1], [W / 2 - 0.15, 0.1, -1], [-W / 2 + 0.15, 0.1, -len + 1], [W / 2 - 0.15, 0.1, -len + 1]];
  const mid = -len / 2;
  const cables = [], fl = [];
  if (type === 'crane') {
    // a tower crane beside the track: lattice mast, jib right over the walkway, cab and counterweight
    const top = 14, jibY = top, s = Math.sign(mx) || 1;
    const lat = [];
    const half = 0.75;
    for (const dx of [-half, half]) for (const dz of [-half, half]) lat.push([0.16, ground + top + 1.5, 0.16, mx + dx, (top + 1.5 - ground) / 2, mid + dz]);
    for (let y = -ground + 1.5; y < top; y += 1.6) {
      lat.push([half * 2, 0.08, 0.08, mx, y, mid - half], [half * 2, 0.08, 0.08, mx, y, mid + half]);
      lat.push([0.08, 0.08, half * 2, mx - half, y, mid], [0.08, 0.08, half * 2, mx + half, y, mid]);
      lat.push([0.06, 2.2, 0.06, mx - half, y + 0.8, mid, 0, 0, 0.75 * (y % 3.2 < 1.6 ? 1 : -1)]);
    }
    // jib across the track (over the walkway and 6 m past it) and the counter-jib behind the mast
    const jl = Math.abs(mx) + W / 2 + 7, jx = mx - s * jl / 2;
    lat.push([jl, 0.18, 0.18, jx, jibY, mid - 0.5], [jl, 0.18, 0.18, jx, jibY, mid + 0.5], [jl, 0.14, 0.14, jx, jibY + 1.2, mid]);
    for (let k = 0; k < jl; k += 1.5) lat.push([0.06, 1.3, 0.06, mx - s * k, jibY + 0.6, mid, 0, 0, 0.5]);
    lat.push([7, 0.2, 1.0, mx + s * 3.5, jibY, mid]);
    const cm_ = new THREE.Mesh(boxes(lat), M.crane); cm_.castShadow = true; g.add(cm_);
    g.add(new THREE.Mesh(boxes([[2.2, 2.4, 2.4, mx + s * 6.2, jibY - 1.0, mid], [1.6, 1.6, 1.8, mx - s * 1.4, jibY - 1.3, mid + 1.2], [0.5, 3, 0.5, mx, jibY + 2.6, mid]]), M.craneDark));
    g.add(new THREE.Mesh(boxes([[0.3, 0.3, 0.3, mx, jibY + 4.2, mid], [0.25, 0.25, 0.25, mx - s * (jl - 0.3), jibY + 0.3, mid]]), M.red));
    // trolley over the walkway, a spreader bar and cables to the four corners
    g.add(new THREE.Mesh(boxes([[1.2, 0.5, 1.4, 0, jibY - 0.45, mid], [0.2, 0.2, len * 0.7, 0, 11, mid]]), M.crane));
    cables.push([[0, jibY - 0.7, mid], [0, 11.1, mid]]);
    for (const c of corners) cables.push([[0, 11, mid + Math.sign(c[2] - mid) * len * 0.35], c]);
  } else {
    // real models now (flyers.js): the static parts of every flyer are merged per material at the end
    const place = (f, x, y, z, ry = 0) => {
      f.g.position.set(x, y, z); f.g.rotation.y = ry; f.g.updateMatrix();
      g.add(f.g); fl.push(f);
      return f.anchor.clone().applyMatrix4(f.g.matrix);
    };
    if (type === 'heli') {
      // one helicopter for a short walkway, two for a long one; noses down the line
      const n = len > 38 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const z = n === 1 ? mid : -len * (i === 0 ? 0.27 : 0.73), x = i ? 1.2 : -1.2;
        const a = place(buildHelicopter(), x, 12.7, z + 0.3, Math.PI / 2);
        for (const c of corners) if (n === 1 || Math.sign(c[2] - mid) === (i ? -1 : 1)) cables.push([a.toArray(), c]);
      }
    } else if (type === 'balloons') {
      let v = Math.floor(len) % 4;
      for (const [f, x, h] of [[0.18, -1.8, 15], [0.5, 1.6, 16], [0.82, -1.0, 14.5]]) {
        const z = -len * f;
        const a = place(buildBalloon(v++), x, h - 3.1, z, f * 5);
        cables.push([[a.x - 0.4, a.y + 0.05, z], [-W / 2 + 0.15, 0.1, z + 1]], [[a.x + 0.4, a.y + 0.05, z], [W / 2 - 0.15, 0.1, z - 1]]);
      }
    } else if (type === 'drones') {
      const spots = corners.map((c) => [c[0] * 1.6, 8.4, c[2], c]);
      if (len > 34) for (const s of [-1, 1]) spots.push([s * (W / 2) * 1.6, 8.9, mid, [s * (W / 2 - 0.15), 0.1, mid]]);
      let k = 0;
      for (const [x, y, z, c] of spots) cables.push([place(buildCargoDrone(DRONE_ACCENTS[k++ % DRONE_ACCENTS.length]), x, y, z).toArray(), c]);
    } else { // blimp
      place(buildBlimp(), 0, 17.5, mid, Math.PI / 2);
      for (const c of corners) cables.push([[c[0] * 0.3, 14.3, mid + (c[2] - mid) * 0.35], c]);
    }
  }
  if (fl.length) {
    // merge what never moves; rotors, flames and the bobbing are animated by world.js through anim
    const keep = new Set(fl.flatMap((f) => f.moving));
    const baked = bakeStatic(g, keep);
    g.add(new THREE.Mesh(cableGeo(cables), M.cable)); // after the merge: the cables stay put
    const FM = flyerMats(), blinkers = [baked.get(FM.strobe), baked.get(FM.beacon)].filter(Boolean);
    const anims = fl.filter((f) => f.anim);
    // flyers that bob (balloons slow and deep, drones quick and shallow) move their moving parts with them
    const rate = { heli: [0.12, 1.2], balloons: [0.3, 0.45], drones: [0.08, 2.2], blimp: [0.2, 0.3] }[type];
    const bobs = fl.flatMap((f) => f.moving.map((o) => ({ o, y0: o.position.y })));
    g.userData.anim = (o, ahead, t) => {
      for (const f of anims) f.anim(t);
      blinkers.forEach((b, i) => { b.visible = ((t * (i ? 0.9 : 1.3)) % 1) < (i ? 0.2 : 0.08); });
      const dy = Math.sin(t * rate[1] * 6.283) * rate[0];
      for (const b of bobs) b.o.position.y = b.y0 + dy;
      for (const m of baked.values()) m.position.y = dy;
    };
  } else g.add(new THREE.Mesh(cableGeo(cables), M.cable));
  return g;
}

// the really high bridge: two white pylons from the street, main cables sagging between them, hangers
// down to the deck edges, red lights on top
export function buildSuspension(len, W, ground) {
  const M = cm();
  const g = new THREE.Group();
  const px = W / 2 + 1.0, ptop = 24, zs = [-len * 0.2, -len * 0.8];
  const py = [];
  for (const z of zs) {
    for (const s of [-1, 1]) py.push([1.3, ground + ptop, 1.6, s * px, (ptop - ground) / 2, z]);
    py.push([2 * px + 1.3, 1.4, 1.4, 0, 9.5, z], [2 * px + 1.3, 1.6, 1.4, 0, ptop - 2, z], [2 * px + 1.3, 1.0, 1.6, 0, -1.2, z]);
  }
  const pm = new THREE.Mesh(boxes(py), M.pylon); pm.castShadow = true; g.add(pm);
  g.add(new THREE.Mesh(boxes(zs.flatMap((z) => [[0.5, 0.5, 0.5, -px, ptop + 0.3, z], [0.5, 0.5, 0.5, px, ptop + 0.3, z]])), M.red));
  // main cables: deck end -> pylon top -> sag -> pylon top -> deck end
  const cab = [], hang = [];
  const yAt = (z) => {
    if (z > zs[0]) return 1.2 + (ptop - 1.2) * (z / zs[0]);
    if (z < zs[1]) return 1.2 + (ptop - 1.2) * ((z + len) / (zs[1] + len));
    const t = (z - zs[0]) / (zs[1] - zs[0]);
    return 3 + (ptop - 3) * (2 * t - 1) * (2 * t - 1);
  };
  for (const s of [-1, 1]) {
    let prev = null;
    for (let z = 0; z >= -len; z -= len / 48) {
      const p = [s * px, yAt(z), z];
      if (prev) cab.push([prev, p]);
      prev = p;
    }
    for (let z = -3; z > -len + 2; z -= 4) { const y = yAt(z); if (y > 1.6) hang.push([[s * px, y, z], [s * (W / 2 - 0.05), 0.4, z]]); }
  }
  g.add(new THREE.Mesh(cableGeo(cab, 0.16), M.cable));
  g.add(new THREE.Mesh(cableGeo(hang, 0.04), M.cable));
  // lamps along the edges
  const lamps = [];
  for (let z = -6; z > -len; z -= 14) for (const s of [-1, 1]) lamps.push([0.1, 2.6, 0.1, s * (W / 2 + 0.1), 1.3, z], [0.5, 0.12, 0.25, s * (W / 2 - 0.1), 2.6, z]);
  g.add(new THREE.Mesh(boxes(lamps.filter((b, i) => i % 2 === 0)), M.rail));
  g.add(new THREE.Mesh(boxes(lamps.filter((b, i) => i % 2 === 1)), M.lamp));
  return g;
}

// the sky road: a road crossing the bridge at the same height, running out of a garage on one side
// and into another on the other. depth = how wide the road is along the track. Cars are separate.
export const ROAD_X = 15; // the garages' mouths; cars loop through them
export function buildSkyRoad(depth, W, ground) {
  const M = cm();
  const g = new THREE.Group();
  const inner = W / 2 + 0.05, outer = ROAD_X;
  const slab = [], rails = [], pil = [];
  for (const s of [-1, 1]) {
    const cx = s * (inner + outer) / 2, w = outer - inner;
    slab.push([w, 1.2, depth, cx, -0.6, -depth / 2]);
    for (const z of [0, -depth]) rails.push([w, 0.9, 0.12, cx, 0.45, z]);
    for (const px of [inner + 2.2, outer - 2]) pil.push([1.4, ground, 1.4, s * px, -ground / 2 - 1.2, -depth / 2]);
  }
  const sm = new THREE.Mesh(boxes(slab), M.concrete); sm.receiveShadow = true; g.add(sm);
  g.add(new THREE.Mesh(boxes(pil), M.concrete));
  g.add(new THREE.Mesh(boxes(rails), M.rail));
  // road surface and markings: asphalt on the slabs, lane lines running across (right over the bridge too)
  const top = [];
  for (const s of [-1, 1]) top.push([outer - inner, 0.02, depth - 0.3, s * (inner + outer) / 2, 0.01, -depth / 2]);
  g.add(new THREE.Mesh(boxes(top), std({ color: 0x30333a, roughness: 0.9 })));
  const lines = [];
  const lanesN = Math.round(depth / 3.6);
  for (let k = 1; k < lanesN; k++) for (let x = -outer + 1; x < outer - 1; x += 3) lines.push([1.6, 0.025, 0.14, x + 0.8, 0.03, -k * depth / lanesN]);
  for (const z of [-0.5, -depth + 0.5]) lines.push([2 * outer - 2, 0.025, 0.16, 0, 0.03, z]);
  g.add(new THREE.Mesh(boxes(lines), new THREE.MeshBasicMaterial({ color: 0xffe9a0 })));
  // hazard lights where the bridge meets the road (they blink)
  const haz = new THREE.Mesh(boxes([[0.3, 0.3, 0.3, -inner - 0.4, 1.2, 0.6], [0.3, 0.3, 0.3, inner + 0.4, 1.2, 0.6], [0.3, 0.3, 0.3, -inner - 0.4, 1.2, -depth - 0.6], [0.3, 0.3, 0.3, inner + 0.4, 1.2, -depth - 0.6]]), M.amber);
  g.add(haz);
  g.userData.blink = haz;
  g.add(new THREE.Mesh(boxes([[0.12, 1.2, 0.12, -inner - 0.4, 0.6, 0.6], [0.12, 1.2, 0.12, inner + 0.4, 0.6, 0.6], [0.12, 1.2, 0.12, -inner - 0.4, 0.6, -depth - 0.6], [0.12, 1.2, 0.12, inner + 0.4, 0.6, -depth - 0.6]]), M.rail));
  // the garages: a concrete block on legs each side, a dark mouth with a neon frame
  for (const s of [-1, 1]) {
    const gx = s * (outer + 4);
    g.add(new THREE.Mesh(boxes([[8, 9, depth + 4, gx, 3.3, -depth / 2], [8, ground - 1.2, 2, gx, -ground / 2 - 1.2, 1], [8, ground - 1.2, 2, gx, -ground / 2 - 1.2, -depth - 1]]), M.concrete));
    g.add(new THREE.Mesh(boxes([[0.1, 5.5, depth - 0.6, s * (outer - 0.04), 2.75, -depth / 2]]), M.dark));
    g.add(new THREE.Mesh(boxes([[0.2, 0.25, depth, s * (outer - 0.1), 5.6, -depth / 2], [0.2, 5.6, 0.25, s * (outer - 0.1), 2.8, 0], [0.2, 5.6, 0.25, s * (outer - 0.1), 2.8, -depth]]), M.cyan));
  }
  // street lamps
  const lp = [], lh = [];
  for (const s of [-1, 1]) for (const x of [inner + 4, outer - 4]) { lp.push([0.14, 4.5, 0.14, s * x, 2.25, 0.3]); lh.push([0.9, 0.16, 0.4, s * x, 4.5, -0.1]); }
  g.add(new THREE.Mesh(boxes(lp), M.rail));
  g.add(new THREE.Mesh(boxes(lh), M.lamp));
  return g;
}

// traffic on the sky road: built along +x (dir = +1) or -x; centred on its lane, wheels on the road
export const CAR_TYPES = {
  car: { len: 4.2, h: 1.45, w: 1.9 },
  taxi: { len: 4.3, h: 1.55, w: 1.9 },
  van: { len: 5.0, h: 2.55, w: 2.0 },
  truck: { len: 7.4, h: 3.2, w: 2.3 },
};
const CAR_COLS = [0xe3262e, 0x2f6bff, 0xf4f6fa, 0x18b86b, 0x8f4dff, 0x23262e, 0xff8a2a];
export const carColor = (type, i) => (type === 'taxi' ? 0xffc21a : CAR_COLS[i % CAR_COLS.length]);
// one template per type and direction, drawn instanced: the paint is a per-car tint on a white body.
// Bodies are real side profiles (wheel arches cut in) extruded across the car, with a glass cabin,
// pillars, bumpers, grille, mirrors, plates, lights and tyres with rims. Parts are merged per material.
const carMats = {};
// a closed side profile (x along the car, y up) extruded across it, centred on z
function carExtrude(pts, depth, bevel = 0.06) {
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(sh, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, -(depth - bevel * 2) / 2);
}
// the bottom edge of a body from the nose back to the tail, with a half-round arch over each wheel
function sill(xFront, xBack, y, wheels, r) {
  const out = [[xFront, y]];
  for (const wx of wheels) {
    out.push([wx + r, y]);
    for (let k = 0; k <= 10; k++) { const a = (k / 10) * Math.PI; out.push([wx + Math.cos(a) * r, y + Math.sin(a) * r * 0.95]); }
    out.push([wx - r, y]);
  }
  out.push([xBack, y]);
  return out;
}
const rodGeo = (r, a, b) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = new THREE.Vector3().subVectors(B, A);
  const g = new THREE.CylinderGeometry(r, r, d.length(), 6);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
};
export function buildCar(type, dir) {
  const T_ = CAR_TYPES[type];
  const g = new THREE.Group();
  if (!carMats.body) Object.assign(carMats, {
    body: std({ color: 0xffffff, roughness: 0.28, metalness: 0.4 }),
    glass: std({ color: 0x14263a, roughness: 0.06, metalness: 0.7 }),
    dark: std({ color: 0x15161a, roughness: 0.8 }),
    trim: std({ color: 0x24272e, roughness: 0.5, metalness: 0.3 }),
    chrome: std({ color: 0xc9ced8, roughness: 0.22, metalness: 0.9 }),
    box: std({ color: 0xe8ecf2, roughness: 0.6 }),
    sign: new THREE.MeshBasicMaterial({ color: 0xfff2a0 }),
    head: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff6d8).multiplyScalar(2), toneMapped: false }),
    tail: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2a2a).multiplyScalar(1.6), toneMapped: false }),
  });
  const C = carMats;
  const L = T_.len, Wd = T_.w, H = T_.h, hl = L / 2;
  const by = { body: [], glass: [], dark: [], trim: [], chrome: [], box: [], sign: [], head: [], tail: [] };
  const R = type === 'truck' ? 0.48 : type === 'van' ? 0.4 : 0.36; // wheel radius
  const wx = type === 'truck' ? [hl - 1.05, -hl + 1.3, -hl + 2.35] : [hl - 0.85, -hl + 0.85];
  const sides = [-1, 1];
  if (type === 'car' || type === 'taxi') {
    // body: boot, roof line handled by the cabin, a sloping bonnet and a rounded nose
    by.body.push(carExtrude([[-hl, 0.3], [-hl, 0.78], [-hl + 0.22, 0.88], [-hl + 0.95, 0.9], [hl - 1.15, 0.88], [hl - 0.2, 0.76], [hl, 0.6], [hl, 0.3], ...sill(hl, -hl, 0.3, wx.slice().sort((a, b) => b - a), R + 0.06).slice(1, -1)], Wd));
    // the glass cabin and its roof
    const x0 = -L * 0.29, x1 = -L * 0.17, x2 = L * 0.07, x3 = L * 0.23, y0 = 0.87, y1 = H - 0.06;
    by.glass.push(carExtrude([[x0, y0], [x3, y0], [x2, y1], [x1, y1]], Wd * 0.84, 0.05));
    by.body.push(new RoundedBoxGeometry(x2 - x1 + 0.12, 0.08, Wd * 0.84, 2, 0.035).translate((x1 + x2) / 2, y1 + 0.02, 0));
    for (const s of sides) {
      const z = s * Wd * 0.42;
      by.body.push(rodGeo(0.05, [x3, y0, z], [x2, y1, z]), rodGeo(0.05, [x0, y0, z], [x1, y1, z]), rodGeo(0.045, [(x1 + x2) / 2, y0, z], [(x1 + x2) / 2, y1, z]));
      by.body.push(new RoundedBoxGeometry(0.16, 0.1, 0.12, 1, 0.03).translate(x3 - 0.08, y0 + 0.08, s * (Wd / 2 + 0.03))); // mirror
      by.trim.push(new THREE.BoxGeometry(0.22, 0.03, 0.02).translate(-0.1, 0.74, s * (Wd / 2 + 0.005)), new THREE.BoxGeometry(0.22, 0.03, 0.02).translate(-L * 0.25, 0.74, s * (Wd / 2 + 0.005))); // door handles
    }
    if (type === 'taxi') {
      by.sign.push(new RoundedBoxGeometry(0.62, 0.22, 0.34, 2, 0.05).translate((x1 + x2) / 2, y1 + 0.16, 0));
      // a checker band along both flanks
      for (const s of sides) for (let k = 0; k < 9; k++) for (const r of [0, 1]) ((k + r) % 2 ? by.dark : by.box).push(new THREE.BoxGeometry(0.16, 0.07, 0.01).translate(-0.72 + k * 0.16, 0.6 + r * 0.07, s * (Wd / 2 + 0.008)));
    }
  } else if (type === 'van') {
    const top = H;
    by.body.push(carExtrude([[-hl, 0.32], [-hl, top - 0.12], [-hl + 0.15, top], [hl - 1.45, top], [hl - 0.35, 1.42], [hl, 1.18], [hl, 0.32], ...sill(hl, -hl, 0.32, wx.slice().sort((a, b) => b - a), R + 0.07).slice(1, -1)], Wd, 0.08));
    // windscreen and cab side windows: a glass prism just proud of the body
    by.glass.push(carExtrude([[hl - 1.32, top - 0.08], [hl - 0.3, 1.5], [hl - 1.45, 1.5], [hl - 1.48, top - 0.1]], Wd + 0.01, 0.02));
    by.glass.push(new THREE.BoxGeometry(0.06, 0.5, Wd * 0.7).translate(-hl - 0.01, top - 0.55, 0)); // rear doors' windows
    for (const s of sides) {
      by.trim.push(new THREE.BoxGeometry(L - 1.8, 0.04, 0.02).translate(-0.75, 1.25, s * (Wd / 2 + 0.005))); // sliding door rail
      by.trim.push(new THREE.BoxGeometry(0.02, top - 0.6, 0.02).translate(hl - 1.6, (top + 0.55) / 2, s * (Wd / 2 + 0.005)));
      by.body.push(new RoundedBoxGeometry(0.16, 0.14, 0.12, 1, 0.03).translate(hl - 1.25, 1.62, s * (Wd / 2 + 0.04)));
    }
  } else { // truck: a cab and a ribbed box
    by.body.push(carExtrude([[hl - 2.1, 0.45], [hl - 2.1, 2.75], [hl - 1.95, 2.85], [hl - 0.45, 2.85], [hl - 0.12, 2.1], [hl, 1.6], [hl, 0.45], ...sill(hl, hl - 2.1, 0.45, [wx[0]], R + 0.07).slice(1, -1)], Wd, 0.08));
    by.glass.push(carExtrude([[hl - 0.5, 2.72], [hl - 0.16, 2.0], [hl - 1.3, 2.0], [hl - 1.3, 2.72]], Wd + 0.01, 0.02));
    by.box.push(new RoundedBoxGeometry(L - 2.3, 2.75, Wd + 0.1, 2, 0.06).translate(-1.15, 0.5 + 2.75 / 2, 0));
    for (let k = 0; k <= 10; k++) by.box.push(new THREE.BoxGeometry(0.06, 2.7, Wd + 0.16).translate(-hl + 0.08 + k * (L - 2.4) / 10, 0.5 + 2.75 / 2, 0));
    by.dark.push(new THREE.BoxGeometry(L - 2.3, 0.2, Wd - 0.3).translate(-1.15, 0.4, 0)); // chassis
  }
  // bumpers, grille, plates
  const yb = type === 'truck' ? 0.55 : 0.4;
  by.trim.push(new RoundedBoxGeometry(0.2, 0.22, Wd + 0.04, 2, 0.06).translate(hl + 0.02, yb, 0), new RoundedBoxGeometry(0.2, 0.22, Wd + 0.04, 2, 0.06).translate(-hl - 0.02, yb, 0));
  by.dark.push(new THREE.BoxGeometry(0.04, type === 'car' || type === 'taxi' ? 0.16 : 0.4, Wd * 0.5).translate(hl + 0.005, yb + 0.24 + (type === 'truck' ? 0.4 : 0), 0));
  by.box.push(new THREE.BoxGeometry(0.03, 0.12, 0.42).translate(hl + 0.12, yb, 0), new THREE.BoxGeometry(0.03, 0.12, 0.42).translate(-hl - 0.12, yb + 0.02, 0));
  // tyres, rims and hubs
  for (const x of wx) for (const s of sides) {
    const z = s * (Wd / 2 - 0.12);
    by.dark.push(new THREE.CylinderGeometry(R, R, 0.26, 18).rotateX(Math.PI / 2).translate(x, R, z));
    by.chrome.push(new THREE.CylinderGeometry(R * 0.6, R * 0.6, 0.27, 14).rotateX(Math.PI / 2).translate(x, R, z + s * 0.005));
    by.trim.push(new THREE.CylinderGeometry(R * 0.22, R * 0.22, 0.29, 8).rotateX(Math.PI / 2).translate(x, R, z + s * 0.01));
  }
  // lights: headlamps and tail lamps wrap a little round the corners
  const yl = type === 'truck' ? 1.0 : type === 'van' ? 0.9 : 0.64;
  for (const s of sides) {
    const z = s * (Wd / 2 - 0.3);
    by.head.push(new RoundedBoxGeometry(0.08, 0.16, 0.42, 1, 0.03).translate(hl + 0.01, yl, z));
    by.tail.push(new RoundedBoxGeometry(0.08, type === 'van' || type === 'truck' ? 0.36 : 0.14, 0.4, 1, 0.03).translate(-hl - 0.01, yl + (type === 'car' || type === 'taxi' ? 0.06 : 0.2), z));
  }
  for (const [k, list] of Object.entries(by)) {
    if (!list.length) continue;
    const geo = mergeGeometries(list.map((x) => { const n = x.index ? x.toNonIndexed() : x; for (const a of Object.keys(n.attributes)) if (a !== 'position' && a !== 'normal' && a !== 'uv') n.deleteAttribute(a); return n; }));
    const m = new THREE.Mesh(geo, C[k]);
    m.castShadow = k !== 'head' && k !== 'tail';
    if (k === 'body') m.userData.instColor = 0;
    g.add(m);
  }
  if (dir < 0) g.rotation.y = Math.PI;
  return g;
}
