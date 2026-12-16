import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { boardTexture } from './textures.js';
import { buildRunnerModel } from './runners3d.js';
import { buildSculpted, sculptedModel, loadSculpted } from './sculpted.js';
import { buildJetpack, buildSprings, buildMagnet } from './props.js';

// Original cast of Neon Rails. Cartoon toon-shaded models with ink outlines.
export const CHARACTERS = [
  { id: 'zip', name: 'Zip', cost: 0, bio: 'Courier. Never late. Visor always on.', perk: null, perkText: 'All-rounder',
    skin: 0xe0ac7e, hair: 0x15131a, style: 'spiky', hat: 0xf5f7fb, top: 0x16c7c0, top2: 0x1d2340, pants: 0x27304a, shoes: 0x8fd0ff, sole: 0xffffff, glow: 0x3ff6ff, acc: ['backpack'] },
  { id: 'kiko', name: 'Kiko', cost: 4000, bio: 'Skater. Lands everything. Eventually.', perk: { hover: 6 }, perkText: 'Hover Deck lasts 6s longer',
    skin: 0xf1c9a5, hair: 0xb5562a, style: 'beanie', hat: 0xff8a2a, top: 0xff8a2a, top2: 0xffffff, pants: 0xeeeeee, shoes: 0xff8a2a, sole: 0xffffff, glow: 0xff9d3c, acc: [] },
  { id: 'nova', name: 'Nova', cost: 18000, bio: 'Parkour ace with pink hair and zero fear.', perk: { magnet: 3 }, perkText: 'Coin Magnet lasts 3s longer',
    skin: 0x9a6440, hair: 0xff4df0, style: 'ponytail', hat: 0xffffff, top: 0x1a1a22, top2: 0xff4df0, pants: 0x1d1a2e, shoes: 0x22222a, sole: 0xff4df0, glow: 0xff4df0, acc: [] },
  { id: 'rex', name: 'Rex', cost: 25000, bio: 'Loud scarf, louder sneakers.', perk: { spring: 3 }, perkText: 'Spring Boots last 3s longer',
    skin: 0xc68642, hair: 0x1a1a1a, style: 'spiky', hat: 0xffffff, top: 0xe8402c, top2: 0xffc928, pants: 0x22263a, shoes: 0xe8402c, sole: 0xffffff, glow: 0x2bd6c2, acc: ['scarf'] },
  { id: 'juno', name: 'Juno', cost: 18000, bio: 'Map nerd. Knows every shortcut.', perk: { shield: 4 }, perkText: 'Shield Bubble lasts 4s longer',
    skin: 0xf5d0b5, hair: 0x6b3a1e, style: 'cap', hat: 0x1e7f86, top: 0x1e7f86, top2: 0xc8925a, pants: 0x1d4f55, shoes: 0xd9b07a, sole: 0x1e7f86, glow: 0xf5d24a, acc: ['glasses'] },
  { id: 'byte', name: 'Byte', cost: 25000, bio: 'Maintenance bot that went rogue for fun.', perk: { jetpack: 2 }, perkText: 'Jet Pack lasts 2s longer',
    skin: 0xb8c2cf, hair: 0x333a45, style: 'robot', hat: 0xb8c2cf, top: 0x4a5568, top2: 0x3ff6ff, pants: 0x2d3440, shoes: 0x9aa3ae, sole: 0x222222, glow: 0x3ff6ff, acc: [] },
  { id: 'mika', name: 'Mika', cost: 32000, bio: 'Snowboarder who treats rails like halfpipes.', perk: { spring: 2 }, perkText: 'Spring Boots last 2s longer',
    skin: 0xf1c9a5, hair: 0x15131a, style: 'goggles', hat: 0x15131a, top: 0xeaf6ff, top2: 0x3fc6ff, pants: 0x9fd8f0, shoes: 0xffffff, sole: 0x9fd8f0, glow: 0x3ff6ff, acc: [] },
  { id: 'pip', name: 'Pip', cost: 40000, bio: 'Wears the fox hood everywhere. Nobody asks.', perk: { magnet: 2 }, perkText: 'Coin Magnet lasts 2s longer',
    skin: 0xc68642, hair: 0x1a1a1a, style: 'hood', hat: 0xff7a2a, top: 0xff7a2a, top2: 0xfff0dc, pants: 0x1a1a22, shoes: 0xfff0dc, sole: 0xff7a2a, glow: 0xffd27a, acc: [] },
];

// Extra colourways for each runner (index 0 is the classic look).
export const OUTFITS = {
  zip: [{ name: 'Classic' }, { name: 'Midnight', top: 0x2a2f5a, top2: 0xffd21a, pants: 0x111111, shoes: 0xffd21a, glow: 0xffd21a, hat: 0x2a2f5a }, { name: 'Sunrise', top: 0xff8a3d, top2: 0xffffff, pants: 0x3a3f8a, shoes: 0x3ff6ff, glow: 0xffffff, hat: 0xffffff }],
  kiko: [{ name: 'Classic' }, { name: 'Mint', top: 0x6be0b8, top2: 0x1a5a4a, hat: 0x1a5a4a, pants: 0xf0f0f0, shoes: 0x1a5a4a }, { name: 'Lava', top: 0x1a1a1a, top2: 0xff4a1a, hat: 0xff4a1a, pants: 0x3a3a3a, shoes: 0xff4a1a, sole: 0x1a1a1a, glow: 0xff4a1a }],
  nova: [{ name: 'Classic' }, { name: 'Ice', hair: 0x9fe8ff, top: 0xffffff, top2: 0x3fc6ff, pants: 0x2a3a5a, shoes: 0x3fc6ff, glow: 0x3fc6ff }, { name: 'Gold', hair: 0xffd21a, top: 0x1a1a1a, top2: 0xffd21a, shoes: 0xffd21a, glow: 0xffd21a }],
  rex: [{ name: 'Classic' }, { name: 'Forest', hair: 0x7dff4d, top: 0x2f5a2a, top2: 0xffd21a, shoes: 0xffd21a, glow: 0x7dff4d }, { name: 'Royal', hair: 0xff4df0, top: 0x3a1a6a, top2: 0xffffff, shoes: 0xffffff, glow: 0xff4df0 }],
  juno: [{ name: 'Classic' }, { name: 'Autumn', hat: 0xd0602a, top: 0x6a3a1e, top2: 0xffd9a0, shoes: 0x6a3a1e, glow: 0xd0602a }, { name: 'Arctic', hat: 0xffffff, top: 0x9fd8ff, top2: 0x2a5a8a, pants: 0xffffff, glow: 0x9fd8ff }],
  mika: [{ name: 'Classic' }, { name: 'Powder', hat: 0xffffff, top: 0xffffff, top2: 0x7ad8ff, pants: 0x7ad8ff, glow: 0x7ad8ff }, { name: 'Sunset', hat: 0xffb13a, top: 0xff5a3a, top2: 0xffe0a0, pants: 0x3a1a4a, glow: 0xffb13a }],
  pip: [{ name: 'Classic' }, { name: 'Arctic Fox', hat: 0xf4f8ff, top: 0xf4f8ff, top2: 0x9fd8ff, shoes: 0x9fd8ff, glow: 0x9fd8ff }, { name: 'Night Fox', hat: 0x3a2a5a, top: 0x3a2a5a, top2: 0xff9ad0, shoes: 0xff9ad0, glow: 0xff9ad0 }],
  byte: [{ name: 'Classic' }, { name: 'Chrome', skin: 0xe8ecf2, top: 0x9aa3ae, top2: 0x3ff6ff, glow: 0x3ff6ff, shoes: 0x3ff6ff }, { name: 'Retro', skin: 0xf0e0b0, top: 0x8a5a3a, top2: 0xff4a1a, glow: 0x7dff4d, shoes: 0x7dff4d }],
};
// Rail Pass exclusives (tier 10 and tier 30): one per runner, earned, never sold
for (const id of Object.keys(OUTFITS)) {
  const robot = id === 'byte';
  OUTFITS[id].push(
    { name: 'Night Shift', set: 'nightshift', passTier: 10, top: 0x1d2433, top2: 0xffa646, hat: 0x1d2433, pants: 0x111318, shoes: 0xffa646, sole: 0x111318, glow: 0xffa646, ...(robot ? { skin: 0x3a4252 } : {}) },
    { name: 'Gold Line', set: 'goldline', passTier: 30, season: 'Night Shift', top: 0xffc928, top2: 0x1a1a1a, hat: 0xffc928, pants: 0x1a1a1a, shoes: 0xffc928, sole: 0x1a1a1a, glow: 0xffe27a, ...(robot ? { skin: 0xe8c25a } : {}) },
    // one more set per season, the tier-30 prize of that month's Rail Pass
    { name: 'Signal Fire', set: 'signalfire', passTier: 30, season: 'Signal Fire', top: 0xff4a1a, top2: 0xffd21a, hat: 0x1a1a1a, pants: 0x2a1010, shoes: 0xff4a1a, sole: 0x1a1a1a, glow: 0xff8a2a, ...(robot ? { skin: 0xc8502a } : {}) },
    { name: 'Last Train', set: 'lasttrain', passTier: 30, season: 'Last Train', top: 0x3a1a6a, top2: 0xd8dce6, hat: 0xd8dce6, pants: 0x14101f, shoes: 0xd8dce6, sole: 0x14101f, glow: 0xb56bff, ...(robot ? { skin: 0x5a4a8a } : {}) },
    { name: 'Switchback', set: 'switchback', passTier: 30, season: 'Switchback', top: 0x1a1a1a, top2: 0x7dff4d, hat: 0x7dff4d, pants: 0x22301a, shoes: 0x7dff4d, sole: 0x111111, glow: 0x7dff4d, ...(robot ? { skin: 0x3a4a3a } : {}) },
    { name: 'Platform Zero', set: 'platformzero', passTier: 30, season: 'Platform Zero', top: 0xf4f8ff, top2: 0x3ff6ff, hat: 0x3ff6ff, pants: 0xdfe8f2, shoes: 0x3ff6ff, sole: 0xffffff, glow: 0x3ff6ff, ...(robot ? { skin: 0xdfe8f2 } : {}) },
    { name: 'Express Lane', set: 'expresslane', passTier: 30, season: 'Express Lane', top: 0xe8203a, top2: 0xffffff, hat: 0xffffff, pants: 0x1a1a2a, shoes: 0xe8203a, sole: 0xffffff, glow: 0xff4d6a, ...(robot ? { skin: 0xd8d8e0 } : {}) },
  );
}
export const OUTFIT_COST = 4000;
export function withOutfit(spec, idx = 0) {
  const o = (OUTFITS[spec.id] || [])[idx];
  return o ? { ...spec, ...o, name: spec.name, outfitName: o.name } : spec;
}

export const BOARDS = [
  { id: 'basic', name: 'Street Deck', cost: 0, base: 0x20222a, accent: 0x3ff6ff, glow: 0x3ff6ff, pattern: 'line', ability: null, abilityText: 'No special power, just style' },
  { id: 'flame', name: 'Flamethrower', cost: 12000, base: 0x1a1a1a, accent: 0xff6a1a, glow: 0xff8a2a, pattern: 'flames', ability: 'jump', abilityText: 'While riding: super jumps' },
  { id: 'star', name: 'Starlight', cost: 20000, base: 0x2a1060, accent: 0xffd21a, glow: 0xff4df0, pattern: 'stars', ability: 'magnet', abilityText: 'While riding: coin magnet' },
  { id: 'circuit', name: 'Circuit', cost: 12000, base: 0x0b2a1a, accent: 0x4dff88, glow: 0x4dff88, pattern: 'circuit', ability: 'coins', abilityText: 'While riding: every coin counts double' },
  { id: 'candy', name: 'Candy Stripe', cost: 16000, base: 0xffffff, accent: 0xff3d7f, glow: 0xff7cf5, pattern: 'stripes', ability: 'score', abilityText: 'While riding: score x2' },
  { id: 'aurora', name: 'Aurora', cost: 20000, base: 0x0a1030, accent: 0x7affc8, glow: 0x7affc8, pattern: 'aurora', ability: 'combo', abilityText: 'While riding: combos last twice as long' },
  { id: 'signal', name: 'Signal Deck', cost: 0, pass: 20, base: 0x14161a, accent: 0xffa646, glow: 0x3dff7a, pattern: 'signal', ability: 'flow', abilityText: 'While riding: FLOW starts at a x5 combo' },
  { id: 'carbon', name: 'Carbon', cost: 25000, base: 0x16181c, accent: 0xff3d3d, glow: 0xff3d3d, pattern: 'carbon', ability: 'lane', abilityText: 'While riding: faster lane switches' },
];

// ---- the board editor: repaint any board you own ----
export const DECK_COLORS = [0x20222a, 0xf4f1ea, 0x0a1030, 0x2a1060, 0x0b2a1a, 0x3a0d16, 0x1a1a1a, 0x5a3a20,
  0x3ff6ff, 0xff4df0, 0xffd21a, 0xff6a1a, 0x4dff88, 0xff3d3d, 0x7a5cff, 0xff9ec8];
export const DECK_PATTERNS = ['art', 'line', 'stripes', 'flames', 'stars', 'circuit', 'aurora', 'carbon', 'signal', 'checker', 'split', 'waves'];
export const DECK_PATTERN_NAMES = { art: 'Original', line: 'Racing line', stripes: 'Stripes', flames: 'Flames', stars: 'Stars', circuit: 'Circuit', aurora: 'Aurora', carbon: 'Carbon', signal: 'Signals', checker: 'Checker', split: 'Split', waves: 'Waves' };
export const DECK_STICKERS = ['star', 'bolt', 'heart', 'smile', 'crown', 'flame', 'eye', 'note', 'paw', 'skull', 'planet', 'r'];
export const DECK_TRAILS = ['none', 'neon', 'rainbow', 'sparks', 'bubbles', 'pixels', 'fire', 'comet'];
export const DECK_TRAIL_NAMES = { none: 'None', neon: 'Neon', rainbow: 'Rainbow', sparks: 'Sparks', bubbles: 'Bubbles', pixels: 'Pixels', fire: 'Fire', comet: 'Comet' };
export const MAX_STICKERS = 3;

// a board with your edits on top (null-safe; leaves the ability alone)
export function boardWith(board, mods) {
  const m = mods && mods[board.id];
  if (!m) return board;
  const b = { ...board };
  for (const k of ['base', 'accent', 'glow']) if (typeof m[k] === 'number') b[k] = m[k];
  if (m.pattern && DECK_PATTERNS.includes(m.pattern)) b.pattern = m.pattern === 'art' ? board.pattern : m.pattern;
  // repainting the deck drops the painted artwork unless you keep the original pattern
  b.art = (!m.pattern || m.pattern === 'art') && typeof m.base !== 'number' && typeof m.accent !== 'number';
  b.stickers = Array.isArray(m.stickers) ? m.stickers.filter((x) => DECK_STICKERS.includes(x)).slice(0, MAX_STICKERS) : [];
  b.trail = DECK_TRAILS.includes(m.trail) ? m.trail : 'none';
  b.edited = true;
  return b;
}

let _gradient = null;
function gradientMap() {
  if (_gradient) return _gradient;
  const data = new Uint8Array([70, 70, 70, 255, 150, 150, 150, 255, 215, 215, 215, 255, 255, 255, 255, 255]);
  _gradient = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  _gradient.minFilter = THREE.NearestFilter;
  _gradient.magFilter = THREE.NearestFilter;
  _gradient.generateMipmaps = false;
  _gradient.needsUpdate = true;
  return _gradient;
}

// rim light so the runner pops against busy backgrounds: cool blue in the menus, tinted by the district
// in a run and brighter in FLOW (the game drives RIM each frame)
export const RIM = { col: { value: new THREE.Color(0.55, 0.78, 1.0) }, k: { value: 0.5 } };
function rimLight(sh) {
  sh.uniforms.uRimCol = RIM.col; sh.uniforms.uRimK = RIM.k;
  sh.fragmentShader = 'uniform vec3 uRimCol;\nuniform float uRimK;\n' + sh.fragmentShader.replace('#include <opaque_fragment>',
    'float rimF = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);\n' +
    'outgoingLight += uRimCol * pow(rimF, 3.0) * uRimK;\n#include <opaque_fragment>');
}

let _outline = null;
function outlineMat() {
  if (_outline) return _outline;
  _outline = new THREE.MeshBasicMaterial({ color: 0x15121e, side: THREE.BackSide });
  _outline.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal * 0.012;');
  };
  return _outline;
}

export function buildCharacter(spec, boardSpec = BOARDS[0]) {
  // every runner is modelled from scratch in code (runners3d.js); the paintings were only the reference
  const mats = [], geos = [];
  const G = (g) => { geos.push(g); return g; };
  // the sculpted model once it has loaded (assets/art/model-<id>.bin); the code-built one until then
  const data = sculptedModel(spec.id);
  if (!data) loadSculpted(spec.id); // crewmates and ghosts get it next time
  const model = data ? buildSculpted(spec, data, { rim: rimLight, mats, geos }) : buildRunnerModel(spec, { rim: rimLight, outline: outlineMat(), mats, geos });
  const { root, spin, body, hips, torso, head, wobble } = model;
  const L = model.L, R = model.R, LL = model.LL, RL = model.RL;
  const ponytail = null;

  // ---- hover deck ----
  const deck = new THREE.Group();
  const boardMat = new THREE.MeshStandardMaterial({ map: boardTexture(boardSpec), roughness: 0.4, metalness: 0.2 });
  mats.push(boardMat);
  const board = new THREE.Mesh(G(new RoundedBoxGeometry(0.72, 0.08, 1.75, 2, 0.035)), boardMat);
  board.castShadow = true;
  deck.add(board);
  const deckGlowMat = new THREE.MeshBasicMaterial({ color: boardSpec.glow });
  mats.push(deckGlowMat);
  const under = new THREE.Mesh(G(new THREE.BoxGeometry(0.5, 0.03, 1.4)), deckGlowMat);
  under.position.y = -0.055;
  deck.add(under);
  for (const z of [-0.55, 0.55]) {
    const jet = new THREE.Mesh(G(new THREE.CylinderGeometry(0.08, 0.1, 0.08, 12)), deckGlowMat);
    jet.position.set(0, -0.09, z);
    deck.add(jet);
  }
  deck.position.y = 0.04;
  deck.visible = false;
  root.add(deck);

  // ---- gear: jetpack, spring coils, magnet (props.js) ----
  const chest = model.chest || null;
  const jp = buildJetpack(spec.glow ?? 0x3ff6ff, { mats, geos }, chest ? 0 : 0.26);
  (chest || torso).add(jp.root);
  const jet = jp.root, flames = jp.flames;
  const springs = buildSprings({ mats, geos }, spec.glow ?? 0x3ff6ff);
  LL.ankle.add(springs[0].g); RL.ankle.add(springs[1].g);
  const magnet = buildMagnet({ mats, geos });
  (R.wrist || R.elbow).add(magnet.g);
  if (!R.wrist) magnet.g.position.y -= 0.2;

  // ---- shield bubble: a clear shell with a bright rim (the runner stays crisp inside it) ----
  const bubbleMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { color: { value: new THREE.Color(0x3fc6ff) }, time: { value: 0 }, alpha: { value: 1 } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform vec3 color; uniform float time; uniform float alpha; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0-abs(dot(vN,vV)),3.2); float hex = 0.5+0.5*sin(vN.y*40.0+time*4.0); float edge = smoothstep(0.55, 0.95, f); gl_FragColor = vec4(color*(f*1.25+edge*0.9+hex*0.06*f), alpha); }',
  });
  mats.push(bubbleMat);
  const bubble = new THREE.Mesh(G(new THREE.SphereGeometry(1.15, 28, 20)), bubbleMat);
  bubble.position.y = 0.95;
  bubble.visible = false;
  root.add(bubble);

  return {
    root, spin, body, hips, torso, head, ponytail, wobble, painted: false, paintKey: null, meshed: !!data, sculpted: !!data,
    setFace(k) { model.setFace(k); },
    hasEyes: !!model.hasEyes,
    setLook(y, p) { if (model.setLook) model.setLook(y, p); },
    setHands(kl, kr) { if (model.setHands) model.setHands(kl, kr); },
    setGauge: model.setGauge || null,
    chest: model.chest || null, wristL: L.wrist || null, wristR: R.wrist || null,
    setLight() {},
    shoulderL: L.shoulder, shoulderR: R.shoulder, elbowL: L.elbow, elbowR: R.elbow,
    hipL: LL.hip, hipR: RL.hip, kneeL: LL.knee, kneeR: RL.knee, ankleL: LL.ankle, ankleR: RL.ankle,
    deck, jet, flames, jp, springs, magnet, bubble, bubbleMat, spec,
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) { if (m.map && !m.userData.keepMap) m.map.dispose(); m.dispose(); }
    },
  };
}
