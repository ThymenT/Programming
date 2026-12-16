import { TEMPO } from './tempo.js';
// THE GLITCH. Somewhere along a normal run a glitch door flickers in one lane, and the city
// around it starts to break up. Run into it (or don't) and you drop out of the city into the
// layers underneath: a digital void with floating tracks, falling code and hologram trains.
// In the layers, doors keep coming: up a few, down a few, scrambled, the Abyss, or the rare gold
// door home. Corrupted trains and barriers are doors too: hit one and you phase through the floor.
// Every layer is generated from its number (name, colours, scenery, twists), so there are as
// many as you can fall through. Layer 0 is the city.
import * as THREE from 'three';
import { onArt } from './art.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { LANE_W } from './models.js';
import { TRACK_W } from './city.js';
import { tr } from './strings.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const MINUS = '−';
export const layerName = (n) => (n > 0 ? '+' + n.toLocaleString('en-US') : n < 0 ? MINUS + (-n).toLocaleString('en-US') : '0');

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------- layers ----------------
// a twist changes how a layer plays; mods use the same switches as the Weekly Challenges
export const TWISTS = {
  flip: { name: 'UPSIDE DOWN', desc: 'You run on the ceiling. Left and right swap.', flip: true },
  moon: { name: 'LOW GRAVITY', desc: 'Big floaty jumps.', mods: { grav: 0.62, jump: 0.86 } },
  rush: { name: 'DATA RUSH', desc: 'Oncoming data everywhere. Score x1.5.', mods: { express: 2.2, score: 1.5 } },
  over: { name: 'OVERCLOCK', desc: 'Everything runs faster. Score x1.5.', mods: { speed: 1.2, score: 1.5 } },
  dark: { name: 'BLACKOUT', desc: 'Only outlines in the dark.', dark: true },
  lores: { name: 'LO-RES', desc: 'The world drops to low resolution.', pixel: 0.3 },
  wobble: { name: 'WOBBLE', desc: 'The whole layer sways.', wobble: true },
  bits: { name: 'BIT STORM', desc: 'Bits count double.', mods: { coins: 2 } },
};
const TWIST_IDS = Object.keys(TWISTS);
const STYLES_DOWN = ['city', 'pillars', 'cubes', 'shards', 'tunnel', 'spiral'];
const STYLES_UP = ['arches', 'cubes', 'shards', 'pillars', 'tunnel', 'spiral'];
const ADJ = ['VELVET', 'HOLLOW', 'SILENT', 'BROKEN', 'PALE', 'BURIED', 'ELECTRIC', 'FROZEN', 'MIRRORED', 'LOST', 'HUMMING', 'SUNKEN', 'PAPER', 'GLASS', 'RUSTED', 'QUIET', 'ENDLESS', 'FERAL', 'LUCID', 'VACANT', 'DRIFTING', 'GHOST', 'SPIRAL', 'CHROME', 'ASHEN', 'CORAL', 'MIDNIGHT', 'AMBER', 'VIOLET', 'SECRET', 'FADING', 'PRIMAL', 'SHATTERED', 'INVERTED', 'LIQUID', 'NAMELESS', 'SLEEPING', 'BURNING', 'WEIGHTLESS', 'FORGOTTEN'];
const NOUN = ['STATIC', 'ARRAY', 'GARDEN', 'SIGNAL', 'ARCHIVE', 'CATHEDRAL', 'LOOP', 'HARBOR', 'DESERT', 'LATTICE', 'ORCHARD', 'CORRIDOR', 'SEA', 'ENGINE', 'PALACE', 'FOREST', 'MAZE', 'ECHO', 'VAULT', 'NEBULA', 'STATION', 'MEADOW', 'FURNACE', 'MEMORY', 'KERNEL', 'BUFFER', 'CANYON', 'LAGOON', 'ATRIUM', 'SPINE', 'HIVE', 'CIRCUIT', 'REEF', 'DUNE', 'LIBRARY', 'MONOLITH', 'CHAPEL', 'TIDE', 'WIRE', 'DREAM'];

// score bonus: +0.25 a layer for the first 8, then it keeps growing, but slowly
export const layerMult = (depth) => Math.round((1 + 0.25 * Math.min(depth, 8) + 0.5 * Math.log2(1 + Math.max(0, depth - 8))) * 20) / 20;

export function layerSpec(n) {
  if (!n) return null;
  const R = rng(n * 7919 + 104729);
  const down = n < 0, depth = Math.abs(n);
  const hsl = (h, s, l) => new THREE.Color().setHSL(((h % 1) + 1) % 1, s, l);
  const hue = (down ? 0.38 + (depth - 1) * 0.137 : 0.58 + (depth - 1) * 0.161) + (depth > 1 ? (R() - 0.5) * 0.06 : 0);
  const N = rng(n * 131 + 17);
  const s = {
    n, down, depth,
    name: n === -1 ? 'THE FIRST LAYER' : n === 1 ? 'THE OVERPASS' : ADJ[Math.floor(N() * ADJ.length)] + ' ' + NOUN[Math.floor(N() * NOUN.length)],
    col: hsl(hue, 1, down ? 0.5 : 0.56),
    col2: hsl(hue + 0.07, 1, down ? 0.74 : 0.84),
    // the Deep gets darker the further down you go; the layers above are dusky and glowing
    top: down ? hsl(hue, 0.7, Math.max(0.01, 0.055 - depth * 0.004)) : hsl(hue + 0.42, 0.55, Math.min(0.4, 0.24 + depth * 0.012)),
    bot: down ? hsl(hue, 0.9, Math.max(0.004, 0.018 - depth * 0.0015)) : hsl(hue, 0.6, Math.min(0.2, 0.1 + depth * 0.008)),
    style: (down ? STYLES_DOWN : STYLES_UP)[depth === 1 ? 0 : Math.floor(R() * 6)],
    twists: [],
    mult: layerMult(depth),
    // how broken the layer is: 0 near the city, 1 a thousand layers out
    warp: clamp(Math.log2(depth) / 10, 0, 1),
  };
  if (n === -1) { s.col.setHex(0x19ff7a); s.col2.setHex(0xbaffd6); s.top.setHex(0x031a0c); s.bot.setHex(0x000402); }
  if (n === 1) { s.col.setHex(0x3aa8ff); s.col2.setHex(0xeaf6ff); s.top.setHex(0x5a3a8a); s.bot.setHex(0x101838); }
  if (depth >= 2) {
    // a twist of its own, never the same as the layer next to it on the way in
    const first = (k) => { const r = rng(k * 7919 + 104729); r(); r(); return Math.floor(r() * TWIST_IDS.length); }; // (draws: hue, style, twist)
    let ai = Math.floor(R() * TWIST_IDS.length);
    if (depth >= 3 && ai === first(n - Math.sign(n))) ai = (ai + 1) % TWIST_IDS.length;
    const a = TWIST_IDS[ai];
    s.twists.push(a);
    const clash = (x, y) => x === y || (x === 'flip' && y === 'wobble') || (x === 'wobble' && y === 'flip') || (x === 'lores' && y === 'dark') || (x === 'dark' && y === 'lores');
    for (const [from, p] of [[6, 0.6], [40, 0.45]]) {
      if (depth < from || R() >= p) continue;
      const b = TWIST_IDS[Math.floor(R() * TWIST_IDS.length)];
      if (!s.twists.some((x) => clash(x, b))) s.twists.push(b);
    }
  }
  return s;
}

// ---------------- post effect ----------------
const FS_VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const GLITCH_FS = /* glsl */`
uniform sampler2D tDiffuse; uniform float amount, time, pixel, scan, tintAmt; uniform vec2 res; uniform vec3 tint;
varying vec2 vUv;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 uv = vUv;
  float t = floor(time * 16.0); // the glitch jumps in steps, not smoothly
  // horizontal tear bands
  float band = floor(uv.y * 26.0);
  float tear = step(1.0 - amount * 0.55, h21(vec2(band, t))) * (h21(vec2(band, t + 7.0)) - 0.5) * 0.14 * amount;
  uv.x += tear;
  // displaced blocks
  vec2 blk = floor(uv * vec2(10.0, 18.0));
  float bk = h21(blk + t * 1.37);
  if (bk > 1.0 - amount * 0.16) uv += (vec2(h21(blk + t + 3.0), h21(blk + t + 5.0)) - 0.5) * 0.09 * amount;
  // low resolution, everywhere (LO-RES) or in a few blocks while glitching
  float px = max(pixel, step(1.0 - amount * 0.06, bk) * 0.7);
  if (px > 0.0) { vec2 cells = res / mix(1.0, 16.0, px); uv = (floor(uv * cells) + 0.5) / cells; }
  // colour split
  float sh = amount * 0.011 + abs(tear) * 0.35;
  vec3 c = vec3(texture2D(tDiffuse, uv + vec2(sh, 0.0)).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - vec2(sh, sh * 0.3)).b);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(c, tint * l * 1.5, tintAmt);
  c *= 1.0 - scan * 0.2 * (0.5 + 0.5 * sin(gl_FragCoord.y * 2.2));
  if (bk > 1.0 - amount * 0.035) c = vec3(l * 2.2) - c; // a few inverted blocks at full strength
  gl_FragColor = vec4(c, 1.0);
}`;

export class GlitchPass extends Pass {
  constructor() {
    super();
    this.uniforms = {
      tDiffuse: { value: null }, amount: { value: 0 }, time: { value: 0 }, pixel: { value: 0 }, scan: { value: 0 },
      tintAmt: { value: 0 }, tint: { value: new THREE.Color(0x19ff7a) }, res: { value: new THREE.Vector2(1, 1) },
    };
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: FS_VS, fragmentShader: GLITCH_FS, depthTest: false, depthWrite: false });
    this.fsQuad = new FullScreenQuad(this.material);
    this.enabled = false;
  }
  setSize(w, h) { this.uniforms.res.value.set(w, h); }
  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    if (this.renderToScreen) renderer.setRenderTarget(null);
    else { renderer.setRenderTarget(writeBuffer); if (this.clear) renderer.clear(); }
    this.fsQuad.render(renderer);
  }
}

// ---------------- hologram look for obstacles, trains and coins ----------------
// Every material under the world gets a small patch: at HOLO.amt 0 it's untouched, at 1 the
// surface turns into a glowing wireframe hologram in the layer's colours.
export const HOLO = { amt: { value: 0 }, col: { value: new THREE.Color(0x19ff7a) }, col2: { value: new THREE.Color(0xbaffd6) }, time: { value: 0 } };
const HOLO_FS = /* glsl */`
if (uHoloAmt > 0.001) {
  vec3 hc = gl_FragColor.rgb;
  float hl = dot(hc, vec3(0.299, 0.587, 0.114));
  vec3 hn = normalize(cross(dFdx(vHoloW), dFdy(vHoloW)));
  float hf = 1.0 - abs(dot(normalize(cameraPosition - vHoloW), hn));
  vec3 hq = vHoloW * 2.0;
  vec3 hd = (0.5 - abs(fract(hq) - 0.5)) / max(fwidth(hq), vec3(1e-4)) + abs(hn) * 1e4;
  float hline = 1.0 - min(min(hd.x, hd.y), min(hd.z, 1.0));
  float hs = 0.82 + 0.18 * sin(vHoloW.y * 30.0 - uHoloTime * 8.0);
  // gameplay roles get their own hue (coral hazards, cyan ramps, gold coins); scenery keeps the layer colour
  vec3 hc1 = mix(uHoloCol, uRoleCol, uRoleAmt), hc2 = mix(uHoloCol2, uRoleCol * 0.55 + 0.45, uRoleAmt);
  vec3 holo = (hc1 * (0.05 + hl * 0.22 + hf * hf * 1.3 + uRoleAmt * 0.18) + hc2 * hline * 1.2) * hs;
  gl_FragColor.rgb = mix(hc, holo, uHoloAmt);
}
`;
export function holoize(m) {
  if (!m || m.userData.holo || m.isShaderMaterial || m.isSpriteMaterial || m.isPointsMaterial || m.isLineBasicMaterial || m.isMeshDepthMaterial) return;
  m.userData.holo = true;
  m.userData.roleCol = { value: new THREE.Color(0xffffff) }; m.userData.roleAmt = { value: 0 };
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey(); // taken before the hook changes, so differently patched materials never share a program
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r);
    sh.uniforms.uHoloAmt = HOLO.amt; sh.uniforms.uHoloCol = HOLO.col; sh.uniforms.uHoloCol2 = HOLO.col2; sh.uniforms.uHoloTime = HOLO.time;
    sh.uniforms.uRoleCol = m.userData.roleCol; sh.uniforms.uRoleAmt = m.userData.roleAmt;
    sh.vertexShader = 'varying vec3 vHoloW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 holoP = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        holoP = instanceMatrix * holoP;
      #endif
      vHoloW = (modelMatrix * holoP).xyz;`);
    sh.fragmentShader = 'uniform float uHoloAmt; uniform vec3 uHoloCol; uniform vec3 uHoloCol2; uniform float uHoloTime; uniform vec3 uRoleCol; uniform float uRoleAmt; varying vec3 vHoloW;\n'
      + sh.fragmentShader.replace('#include <tonemapping_fragment>', HOLO_FS + '#include <tonemapping_fragment>');
  };
  m.customProgramCacheKey = () => key + '|holo';
  m.needsUpdate = true;
}
export function holoizeTree(root, world = null) {
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) holoize(m);
  });
  if (world) tagRoles(world);
}
// what each obstacle is for, in colour: hazards you jump or roll are coral, things you climb are cyan,
// coins are gold; the world grid, towers and trains stay in the layer's own hue
const ROLE = { low: 0xff3b6b, high: 0xff3b6b, block: 0xff3b6b, car: 0xff3b6b, ramp: 0x38bdf8 };
function tagRoles(world) {
  const set = (m, hex) => { if (!m || !m.userData.roleCol || m.userData.roleTag) return; m.userData.roleTag = hex; m.userData.roleCol.value.setHex(hex); m.userData.roleAmt.value = 0.85; };
  for (const o of world.obs) {
    const hex = o.kind === 'sky' && o.rise > 0 ? 0x38bdf8 : ROLE[o.kind];
    if (!hex || !o.parts) continue;
    for (const p of o.parts) if (p && p.traverse) p.traverse((x) => { if (x.isMesh) for (const m of Array.isArray(x.material) ? x.material : [x.material]) set(m, hex); });
  }
  if (world.coinMesh) set(world.coinMesh.material, 0xfacc15);
}

// ---------------- scenery shaders ----------------
const VS = /* glsl */`
varying vec2 vUv; varying vec3 vW; varying float vDepth; varying vec3 vCol;
void main() {
  vUv = uv;
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vCol = instanceColor;
  #else
    vCol = vec3(1.0);
  #endif
  vec4 w = modelMatrix * p;
  vW = w.xyz;
  vec4 mv = viewMatrix * w;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const HEAD = 'varying vec2 vUv; varying vec3 vW; varying float vDepth; varying vec3 vCol;\nfloat h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\n';

// falling code on tall walls either side of the track
const RAIN_FS = HEAD + /* glsl */`
uniform sampler2D atlas; uniform float time, scroll, fade; uniform vec3 col, col2; uniform vec2 grid;
void main() {
  vec2 g = vec2(vUv.x + scroll, vUv.y) * grid;
  vec2 cell = floor(g), f = fract(g);
  float cs = h21(vec2(cell.x, 3.7));
  if (cs < 0.42) discard;
  float head = fract(time * (0.06 + cs * 0.2) + h21(vec2(cell.x, 9.1)));
  float yTop = 1.0 - (cell.y + 0.5) / grid.y;
  float dd = fract(head - yTop);
  float len = 0.2 + cs * 0.45;
  float tl = 1.0 - dd / len;
  if (tl <= 0.0) discard;
  float gi = floor(h21(cell + floor(time * (1.5 + cs * 5.0))) * 64.0);
  vec2 auv = (vec2(mod(gi, 8.0), 7.0 - floor(gi / 8.0)) + f * 0.9 + 0.05) / 8.0;
  float a = texture2D(atlas, auv).r;
  float hk = smoothstep(2.0 / grid.y, 0.0, dd);
  float fog = 1.0 - smoothstep(fade * 0.3, fade, vDepth);
  gl_FragColor = vec4(mix(col, col2 * 1.8, hk) * a * (tl * tl * 0.85 + hk) * fog, 1.0);
}`;

// wireframe boxes: bright edges, a faint fill and a quarter grid on each face
const WIRE_FS = HEAD + /* glsl */`
uniform vec3 col; uniform float fade, time, fill;
void main() {
  vec2 e = min(vUv, 1.0 - vUv);
  float ed = min(e.x, e.y), w = fwidth(ed);
  float line = 1.0 - smoothstep(w * 0.8, w * 2.4, ed);
  vec2 q = abs(fract(vUv * 4.0) - 0.5), qw = fwidth(vUv * 4.0);
  float sub = max(1.0 - smoothstep(qw.x * 0.6, qw.x * 1.6, 0.5 - q.x), 1.0 - smoothstep(qw.y * 0.6, qw.y * 1.6, 0.5 - q.y)) * 0.22;
  float scanl = 0.75 + 0.25 * sin(vW.y * 2.0 - time * 3.0);
  float fog = 1.0 - smoothstep(fade * 0.3, fade, vDepth);
  gl_FragColor = vec4(col * vCol * (line * 1.4 + sub + fill * scanl) * fog, 1.0);
}`;

// the grid far below (and above) the tracks
const FLOOR_FS = HEAD + /* glsl */`
uniform vec3 col; uniform float dist, time, fade;
void main() {
  vec2 p = vec2(vW.x, vW.z - dist) / 6.0;
  vec2 gw = max(fwidth(p), vec2(1e-4));
  vec2 gg = abs(fract(p - 0.5) - 0.5) / gw;
  float line = 1.0 - min(min(gg.x, gg.y), 1.0);
  float pulse = smoothstep(0.9, 1.0, sin((vW.z - dist) * 0.06 + time * 2.5)) * 0.8;
  float fog = 1.0 - smoothstep(fade * 0.2, fade, vDepth);
  gl_FragColor = vec4(col * line * (0.55 + pulse) * fog, 1.0);
}`;

// the floating track: dark glass with glowing lane edges, ties and data packets streaming along it
const TRACK_FS = HEAD + /* glsl */`
uniform vec3 col, col2, bg; uniform float dist, time, fade;
void main() {
  float x = vW.x, s = vW.z - dist;
  float ax = abs(x);
  float sw = fwidth(x);
  float sep = min(abs(ax - ${(LANE_W / 2).toFixed(3)}), abs(ax - ${(LANE_W * 1.5).toFixed(3)}));
  float lane = 1.0 - smoothstep(sw, sw * 3.0 + 0.03, sep);
  float edge = smoothstep(${(TRACK_W / 2 - 0.25).toFixed(3)}, ${(TRACK_W / 2).toFixed(3)}, ax);
  float ts = s / 0.75, tw = fwidth(ts);
  float tie = 1.0 - smoothstep(tw * 0.8, tw * 2.0 + 0.04, 0.5 - abs(fract(ts) - 0.5));
  float lid = floor(x / ${LANE_W.toFixed(3)} + 1.5);
  float lc = abs(fract(x / ${LANE_W.toFixed(3)} + 0.5) - 0.5);
  float pk = smoothstep(0.965, 1.0, fract(s * 0.035 + time * 0.9 + h21(vec2(lid, 2.0)) * 7.0)) * (1.0 - smoothstep(0.04, 0.12, lc));
  vec3 c = col * 0.05 + col * tie * 0.16 + col2 * lane * 1.1 + col * edge * 0.9 + col2 * pk * 1.6;
  float fog = smoothstep(fade * 0.3, fade, vDepth);
  gl_FragColor = vec4(mix(c, bg, fog), 1.0);
}`;

const SKY_FS = HEAD + /* glsl */`
uniform vec3 top, bot, col; uniform float time;
void main() {
  float y = normalize(vW - cameraPosition).y;
  vec3 c = mix(bot, top, smoothstep(-0.25, 0.7, y));
  c += col * exp(-abs(y - 0.02) * 22.0) * 0.35;
  gl_FragColor = vec4(c, 1.0);
}`;

// a glitch door: a lane-sized portal. mode 0 up/down (chevrons), 1 scrambled, 2 the Abyss,
// 3 home, 4 a breach in the city (jagged, full of falling code)
const DOOR_FS = HEAD + /* glsl */`
uniform vec3 col; uniform float time, mode, dir, seed, alpha; uniform sampler2D atlas;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  p.x *= 0.72;
  float r = length(p), ang = atan(p.y, p.x);
  float st = floor(time * 14.0 + seed * 9.0);
  float jag = mode > 3.5 ? 0.8 + 0.1 * sin(ang * 7.0 + time * 3.0) + 0.08 * h21(vec2(floor(ang * 9.0), st)) : 0.86 + 0.03 * sin(ang * 6.0 + time * 2.0 + seed * 6.0);
  float inside = 1.0 - smoothstep(jag - 0.02, jag, r);
  float rim = 1.0 - smoothstep(0.0, 0.07, abs(r - jag));
  float swirl = 0.5 + 0.5 * sin(r * 16.0 - time * 7.0 * (dir == 0.0 ? 1.0 : dir) + ang * 3.0);
  vec2 g = vUv * vec2(7.0, 10.0);
  float gi = floor(h21(floor(g) + floor(time * 6.0)) * 64.0);
  vec2 auv = (vec2(mod(gi, 8.0), 7.0 - floor(gi / 8.0)) + fract(g)) / 8.0;
  float code = texture2D(atlas, auv).r * step(0.45, h21(vec2(floor(g.x), seed))) * (0.5 + 0.5 * sin(g.y * 0.8 + time * 7.0 + floor(g.x)));
  vec3 inner = col * (0.22 + swirl * 0.5 + code * 0.9);
  if (mode > 0.5 && mode < 1.5) { float n = h21(floor(vUv * vec2(26.0, 36.0)) + st); inner = vec3(n) * (0.55 + 0.45 * vec3(sin(st + vUv.y * 9.0), sin(st + 2.0), sin(st + 4.0 + vUv.x * 7.0))); }
  if (mode > 1.5 && mode < 2.5) inner = col * pow(swirl, 6.0) * 0.7 * r + vec3(0.0);
  if (mode > 2.5 && mode < 3.5) inner = col * (0.55 + 0.9 * pow(1.0 - r, 2.0)) + vec3(1.0) * pow(swirl, 8.0) * 0.4;
  float v = fract(vUv.y * 3.0 - time * 1.6 * dir);
  float chev = (1.0 - smoothstep(0.05, 0.11, abs(v - 0.5 - (0.2 - abs(vUv.x - 0.5) * 0.4) * dir))) * step(mode, 0.5) * step(0.5, abs(dir));
  vec3 c = inner * inside + chev * inside * vec3(1.0) * 0.9 + rim * mix(col, vec3(1.0), 0.45) * 2.6;
  float a = max(inside * 0.9, rim) * alpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(c, a);
}`;

// a corrupted obstacle: a box of flickering colour static around it
const STATIC_FS = HEAD + /* glsl */`
uniform float time;
void main() {
  float st = floor(time * 18.0);
  float n = h21(vec2(floor(vW.x * 5.0) + floor(vW.z * 5.0) * 7.13, floor(vW.y * 7.0)) + st);
  float band = step(0.8, h21(vec2(floor(vW.y * 2.5), st)));
  vec2 e = min(vUv, 1.0 - vUv);
  float edge = 1.0 - smoothstep(0.0, 0.035, min(e.x, e.y));
  vec3 c = mix(vec3(1.0, 0.12, 0.45), vec3(0.15, 1.0, 1.0), step(0.5, h21(vec2(n, st)))) * (n * 0.45 + band * 0.7) + vec3(1.0) * edge * (0.6 + 0.4 * step(0.5, h21(vec2(st, 3.0))));
  gl_FragColor = vec4(c * 0.6, 1.0);
}`;

function glyphAtlas() {
  const N = 8, S = 32;
  const cv = document.createElement('canvas'); cv.width = cv.height = N * S;
  const x = cv.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, N * S, N * S);
  x.fillStyle = '#fff'; x.font = `bold ${S * 0.78}px monospace`; x.textAlign = 'center'; x.textBaseline = 'middle';
  const G = '0123456789ABCDEF<>/\\|=+-*#%&$@?!{}[]~^:;';
  const R = rng(99);
  for (let i = 0; i < N * N; i++) {
    const gx = (i % N) * S, gy = Math.floor(i / N) * S;
    if (i < G.length) x.fillText(G[i], gx + S / 2, gy + S / 2 + 1);
    else for (let k = 0; k < 4; k++) if (R() < 0.7) x.fillRect(gx + 6 + Math.floor(R() * 3) * 7, gy + 5 + k * 6, 6 + Math.floor(R() * 2) * 6, 4); // block glyphs
  }
  const t = new THREE.CanvasTexture(cv);
  t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  // the painted glyph sheet (assets/art/glyphs.webp, same 8x8 grid) replaces the drawn one once loaded
  onArt('glyphs', (im) => { x.fillStyle = '#000'; x.fillRect(0, 0, N * S, N * S); x.drawImage(im, 0, 0, N * S, N * S); t.needsUpdate = true; });
  return t;
}

function label(text, color) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const draw = (txt, c) => {
    const x = cv.getContext('2d');
    x.clearRect(0, 0, 512, 96);
    x.font = 'bold 52px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 10; x.strokeStyle = 'rgba(0,0,0,0.75)'; x.strokeText(txt, 256, 50);
    x.fillStyle = c; x.fillText(txt, 256, 50);
    t.needsUpdate = true;
  };
  draw(text, color);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
  s.scale.set(8, 1.5, 1);
  s.userData.draw = draw;
  return s;
}

const SPAN = 340; // scenery recycles over this distance
const N_STRUCT = 150;

export class GlitchWorld {
  // hide: objects that make up the city (skipped while in a layer)
  constructor(game, hide) {
    this.g = game;
    this.scene = game.scene;
    this.hide = hide;
    this.pass = new GlitchPass();
    this.atlas = glyphAtlas();
    this.time = 0;
    this.layer = 0;
    this.spec = null;
    this.inVoid = false;
    this.spike = 0; this.pulse = 0; this.base = 0;
    this.flipK = 0; this.wobK = 0;
    this.buildVoid();
    this.buildDoors();
    this.bitGeo = new THREE.OctahedronGeometry(0.34);
    this.coinGeo = game.world.coinMesh.geometry;
    holoizeTree(game.world.root, game.world);
    this.patchT = 0;
    this.reset();
  }

  // ---------- building ----------
  buildVoid() {
    const root = this.root = new THREE.Group();
    root.visible = false;
    this.scene.add(root);
    const U = this.U = {
      col: { value: new THREE.Color() }, col2: { value: new THREE.Color() }, bg: { value: new THREE.Color() },
      top: { value: new THREE.Color() }, bot: { value: new THREE.Color() },
      dist: { value: 0 }, time: { value: 0 }, fade: { value: 260 }, atlas: { value: this.atlas },
    };
    const mat = (fs, extra = {}, opts = {}) => new THREE.ShaderMaterial({ uniforms: { ...U, ...extra }, vertexShader: VS, fragmentShader: fs, fog: false, ...opts });
    // sky dome
    const sky = new THREE.Mesh(new THREE.SphereGeometry(470, 32, 16), mat(SKY_FS, {}, { side: THREE.BackSide, depthWrite: false }));
    sky.renderOrder = -10; sky.frustumCulled = false;
    root.add(sky);
    // grids far below and above
    const gridMat = mat(FLOOR_FS, {}, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), gridMat);
    this.floor.position.set(0, -18, -300); this.floor.frustumCulled = false;
    this.ceil = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(Math.PI / 2), gridMat);
    this.ceil.position.set(0, 46, -300); this.ceil.frustumCulled = false;
    root.add(this.floor, this.ceil);
    // the track
    const LEN = 330;
    const track = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_W, LEN).rotateX(-Math.PI / 2), mat(TRACK_FS));
    track.position.set(0, 0, -LEN / 2 + 30); track.frustumCulled = false;
    root.add(track);
    // neon rails and track edges
    const rails = [];
    for (let l = 0; l < 3; l++) for (const s of [-0.53, 0.53]) rails.push(new THREE.BoxGeometry(0.07, 0.05, LEN).translate((l - 1) * LANE_W + s, 0.05, 0));
    for (const s of [-1, 1]) rails.push(new THREE.BoxGeometry(0.14, 0.14, LEN).translate(s * TRACK_W / 2, -0.04, 0));
    const merged = mergeBoxes(rails);
    this.railMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false });
    const railMesh = new THREE.Mesh(merged, this.railMat);
    railMesh.position.z = -LEN / 2 + 30; railMesh.frustumCulled = false;
    root.add(railMesh);
    // under-glow: a soft light strip hanging beneath the track
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_W + 3, LEN).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    glow.position.set(0, -0.35, -LEN / 2 + 30); glow.frustumCulled = false;
    this.glowMat = glow.material;
    root.add(glow);
    // falling code on both sides, and a big wall of it at the horizon
    this.rainU = [];
    for (const side of [-1, 1]) {
      const scroll = { value: 0 };
      const m = mat(RAIN_FS, { scroll, grid: { value: new THREE.Vector2(LEN / 1.3, 70 / 1.3) } }, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const w = new THREE.Mesh(new THREE.PlaneGeometry(LEN, 70), m);
      w.rotation.y = side * Math.PI / 2;
      w.position.set(side * 34, 14, -LEN / 2 + 30);
      w.frustumCulled = false;
      root.add(w);
      this.rainU.push({ u: scroll, dir: side < 0 ? 1 : -1 });
    }
    const back = new THREE.Mesh(new THREE.PlaneGeometry(900, 260), mat(RAIN_FS, { scroll: { value: 0 }, grid: { value: new THREE.Vector2(900 / 5, 260 / 5) } }, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    back.position.set(0, 40, -430); back.frustumCulled = false;
    root.add(back);
    // floating structures: one instanced mesh of wireframe boxes, laid out per layer style
    this.wireMat = mat(WIRE_FS, { fill: { value: 0.05 } }, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.structs = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.wireMat, N_STRUCT);
    this.structs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.structs.setColorAt(0, new THREE.Color());
    this.structs.frustumCulled = false;
    root.add(this.structs);
    this.items = [];
    for (let i = 0; i < N_STRUCT; i++) this.items.push({ d: 0, x: 0, y: 0, sx: 1, sy: 1, sz: 1, rx: 0, ry: 0, rz: 0, spin: 0 });
    this.dummy = new THREE.Object3D();
    this.col = new THREE.Color();
  }

  buildDoors() {
    this.doorRoot = new THREE.Group();
    this.scene.add(this.doorRoot);
    this.doors = [];
    for (let i = 0; i < 6; i++) {
      const u = { time: this.U.time, atlas: { value: this.atlas }, col: { value: new THREE.Color() }, mode: { value: 0 }, dir: { value: 0 }, seed: { value: i * 0.37 }, alpha: { value: 1 } };
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(LANE_W * 0.92, 3.4), new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: DOOR_FS, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }));
      plane.position.y = 1.75;
      const lbl = label('', '#ffffff');
      lbl.position.y = 4.05; lbl.scale.set(4.4, 0.83, 1);
      // painted symbol for the door kind, glowing in the middle of the rift
      const emblem = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.75), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, side: THREE.DoubleSide }));
      emblem.position.set(0, 1.8, 0.06);
      emblem.visible = false;
      const g = new THREE.Group();
      g.add(plane, emblem, lbl);
      g.visible = false;
      g.userData = { u, lbl, emblem, p: null };
      this.doorRoot.add(g);
      this.doors.push(g);
    }
    // static boxes around corrupted obstacles
    this.staticMat = new THREE.ShaderMaterial({ uniforms: { time: this.U.time }, vertexShader: VS, fragmentShader: STATIC_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.shells = [];
    const box = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(box, this.staticMat); m.visible = false; m.frustumCulled = false; this.doorRoot.add(m); this.shells.push(m); }
  }

  // ---------- run lifecycle ----------
  reset() {
    this.baseMods = null; // the next run sets its own mods
    this.persist = false; // (going back to the menu doesn't move your saved layer)
    if (this.layer !== 0 || this.inVoid) this.applyLayer(0, true);
    this.layer = 0; this.spec = null;
    this.armed = false; this.breached = false; this.trans = null;
    this.nextDoorAt = Infinity;
    this.deepest = 0; this.highest = 0; this.layersVisited = 0; this.doorsTaken = 0;
    this.spike = 0; this.pulse = 0; this.base = 0; this.flipK = 0; this.wobK = 0; this.near = 0;
    for (const g of this.doors) { g.visible = false; g.userData.p = null; }
    for (const m of this.shells) m.visible = false;
    this.warned = 0; this.lostWarned = false;
    const w = this.g.world;
    if (w) { w.portalHook = this; w.corruptP = 0; }
    if (this.g.ui && this.g.ui.setLayer) this.g.ui.setLayer(null);
    if (this.g.ui && this.g.ui.layerJump) this.g.ui.layerJump(null);
  }

  // 'normal': a glitch door turns up in the city now and then; 'glitch': start in Layer -1
  // Your layer is saved: die in layer -347 and your next run starts there, until you find a gold
  // door home or buy your way back to the city.
  startRun(mode) {
    const g = this.g;
    this.baseMods = { ...g.mods };
    const s = g.save.glitch || (g.save.glitch = { unlocked: false, deepest: 0, highest: 0, breaches: 0 });
    const cur = s.current || 0;
    this.persist = mode === 'normal' || mode === 'glitch';
    this.armed = (mode === 'normal' && (cur !== 0 || !g.save.settings.glitchOff)) || mode === 'glitch';
    if (this.persist && cur !== 0) {
      this.breached = true;
      this.applyLayer(cur, true);
      this.nextDoorAt = 160;
    } else if (mode === 'normal') this.nextDoorAt = (s.unlocked ? 2500 + Math.random() * 1500 : 3000 + Math.random() * 1200) * TEMPO.distK; // a rare event, not a fixture
    else if (mode === 'glitch') {
      this.breached = true;
      this.applyLayer(-1, true);
      this.nextDoorAt = 160;
    }
  }

  scoreMult() { return this.spec ? this.spec.mult : 1; }
  hasTwist(id) { return !!(this.spec && this.spec.twists.includes(id)); }
  // with the world upside down, left and right on screen are swapped: keep swipes matching the screen
  mapInput(a) { return this.flipK > 0.5 ? (a === 'left' ? 'right' : a === 'right' ? 'left' : a) : a; }

  // ---------- doors: the generator asks for them row by row ----------
  want(d) {
    if (!this.armed || d < this.nextDoorAt) return null;
    if (!this.inVoid) return [{ kind: 'breach', delta: this.breached && Math.random() < 0.3 ? 1 : -1 }];
    const list = [this.rollDoor()];
    if (Math.random() < 0.45) {
      let b = this.rollDoor();
      if (b.kind === list[0].kind && b.delta === list[0].delta) b = this.rollDoor();
      list.push(b);
    }
    return list;
  }

  placed(d, n) {
    if (n > 0) this.nextDoorAt = d + (this.inVoid ? 130 + Math.random() * 110 : (3300 + Math.random() * 2000) * TEMPO.distK);
  }

  rollDoor() {
    const depth = Math.abs(this.layer), r = Math.random();
    const big = Math.max(1, Math.floor(Math.pow(depth + 1, 0.75))); // the deeper you are, the further the doors go
    const mag = () => 1 + Math.floor(Math.pow(Math.random(), 2.2) * big);
    if (depth > 3 && r < 0.035) return { kind: 'home', delta: 0 };
    if (r < 0.09) return { kind: 'abyss', delta: -(10 + Math.floor(Math.random() * Math.max(40, depth * 1.5))) };
    if (r < 0.21) { const k = 1 + Math.floor(Math.random() * Math.max(10, depth)); return { kind: 'scramble', delta: Math.random() < 0.5 ? -k : k }; }
    if (r < 0.62) return { kind: 'down', delta: -mag() };
    return { kind: 'up', delta: mag() };
  }

  dressDoor(door, p) {
    const u = door.userData.u;
    const C = { down: 0xff4fd8, up: 0x3ff6ff, scramble: 0xffffff, abyss: 0x8a3cff, home: 0xffd21a, breach: p.delta > 0 ? 0x3ff6ff : 0x19ff7a };
    const M = { down: 0, up: 0, scramble: 1, abyss: 2, home: 3, breach: 4 };
    u.col.value.setHex(C[p.kind]);
    u.mode.value = M[p.kind];
    u.dir.value = p.kind === 'up' ? 1 : p.kind === 'down' ? -1 : 0;
    const txt = p.kind === 'home' ? `◆ ${tr('BACK HOME')}` : p.kind === 'abyss' ? tr('ABYSS') : p.kind === 'scramble' ? '? ? ?'
      : p.kind === 'breach' ? (p.delta > 0 ? '▲ +1' : '▼ −1') : (p.delta > 0 ? '▲ ' : '▼ ') + Math.abs(p.delta).toLocaleString('en-US');
    door.userData.lbl.userData.draw(txt, '#' + C[p.kind].toString(16).padStart(6, '0'));
    const em = door.userData.emblem, map = this.doorArt(p.kind);
    em.material.map = map; em.material.opacity = 1; em.material.needsUpdate = true;
    em.visible = !!map;
  }

  // door symbols (assets/art/door-*.webp), loaded on first use
  doorArt(kind) {
    this.doorTex = this.doorTex || {};
    if (!this.doorTex[kind]) {
      const t = new THREE.TextureLoader().load(`assets/art/door-${kind}.webp`);
      t.colorSpace = THREE.SRGBColorSpace;
      this.doorTex[kind] = t;
    }
    return this.doorTex[kind];
  }

  // ---------- per frame while running ----------
  runUpdate(dt) {
    const g = this.g, w = g.world, d = g.dist, pl = g.p;
    if (!this.armed) return;
    let nearest = Infinity;
    for (const p of w.portals) {
      if (!p.mesh && p.d > d - 20 && p.d - d < 230) {
        const free = this.doors.find((x) => !x.userData.p);
        if (free) { p.mesh = free; free.userData.p = p; this.dressDoor(free, p); free.visible = true; }
      }
      if (!p.done && d >= p.d) {
        p.done = true;
        // run into it: anywhere in its lane, on the ground or in a jump (not miles up on a jetpack)
        if (Math.abs(pl.x - p.x) < 1.15 && pl.y < 4.2) this.take(p);
        else if (p.mesh) { p.mesh.userData.u.alpha.value = 0.35; p.mesh.userData.emblem.material.opacity = 0.3; }
      }
      if (p.kind === 'breach' && !p.done) nearest = Math.min(nearest, p.d - d);
      if (p.mesh && p.d < d - 20) { p.mesh.visible = false; p.mesh.userData.p = null; p.mesh.userData.u.alpha.value = 1; p.mesh = null; }
    }
    // a glitch door in the city: the city around it breaks up as you get close
    this.near = !this.inVoid && nearest < 240 ? 1 - nearest / 240 : 0;
    const k = this.near;
    if (k > 0) {
      if (Math.random() < dt * (0.4 + k * 3)) {
        this.spike = Math.max(this.spike, 0.3 + Math.random() * 0.45 * (0.4 + k));
        if (Math.random() < 0.6) g.audio.play('glitch');
      }
      if (k > 0.25 && this.warned < 1) { this.warned = 1; g.ui.popup(tr('SIGNAL ERROR')); }
      if (k > 0.55 && this.warned < 2) { this.warned = 2; g.ui.toast(tr('A GLITCH IN THE CITY'), tr('Run into the glitch door, if you dare'), 'level'); }
    } else if (!this.inVoid) this.warned = 0;
  }

  take(p) {
    const g = this.g;
    this.doorsTaken++;
    if (p.kind === 'breach' && !this.breached) {
      this.breached = true;
      const s = g.save.glitch;
      const first = !s.unlocked;
      s.unlocked = true;
      if (first) setTimeout(() => g.ui.toast(tr('GLITCH MODE UNLOCKED'), tr('Start your runs in the layers from the menu'), 'level'), 2600);
    }
    if (p.kind === 'breach') g.save.glitch.breaches = (g.save.glitch.breaches || 0) + 1;
    const to = p.kind === 'home' ? 0 : this.layer + p.delta;
    this.enterLayer(to === this.layer ? to - 1 : to, p.kind);
    this.clearAhead();
  }

  // coming out of a door there's no time to react, so whatever is just ahead blows apart
  clearAhead() {
    const g = this.g, d = g.dist, T = this.trans;
    const secs = (T ? T.len : 1) + 2.2;
    const range = g.speed * secs + 15;
    const col = this.spec ? this.spec.col.getHex() : 0x19ff7a;
    let n = 0;
    for (const o of g.world.obs) {
      if (o.dead || o.kind === 'sky' || o.kind === 'island') continue;
      const reach = o.moving && o.vt > 0 ? o.vt * secs : 0; // oncoming trains close in while you land
      if (o.front + o.len < d - 1 || o.front - reach > d + range) continue;
      o.dead = true;
      for (const [, m] of o.parts) m.visible = false;
      const z = -(Math.max(o.front, d) - d);
      g.particles.emit(o.x, 1.4, z - 0.5, col, 14, 8, 0.8, 0.6);
      g.particles.emit(o.x, 1.0, z - 0.5, 0xffffff, 6, 5, 0.45, 0.45);
      n++;
    }
    if (n) { g.shake = Math.max(g.shake, 0.25); g.audio.play('shieldBreak'); }
  }

  // what it costs to buy your way back to the city from layer n. Meant to hurt: it grows with how
  // far out you are and with how far you've come in the game (lifetime coins and multiplier level),
  // and it's never less than 15% of every coin you've ever earned.
  homeCost(n) {
    const d = Math.abs(n);
    if (!d) return 0;
    const sv = this.g.save, earned = (sv.stats && sv.stats.totalCoins) || 0;
    const progress = 0.5 * Math.log2(1 + earned / 5000) + 0.1 * Math.max(0, (sv.level || 1) - 1);
    const cost = Math.max((2000 + 600 * Math.sqrt(d)) * (1 + progress), 0.15 * earned);
    return Math.round(cost / 100) * 100;
  }

  buyHome() {
    const g = this.g, s = g.save.glitch, cur = (s && s.current) || 0;
    const cost = this.homeCost(cur);
    if (!cur || g.save.coins < cost) return false;
    g.save.coins -= cost;
    s.current = 0;
    return true;
  }

  // a corrupted obstacle: instead of a crash you phase through the floor into a deeper layer
  phase(o) {
    const g = this.g;
    o.dead = true;
    for (const [, m] of o.parts) m.visible = false;
    g.p.invuln = Math.max(g.p.invuln, 0.8);
    const depth = Math.abs(this.layer);
    this.enterLayer(this.layer - (1 + Math.floor(Math.random() * Math.max(1, Math.sqrt(depth)))), 'phase');
    this.clearAhead();
    g.ui.popup(tr('PHASED THROUGH'));
  }

  enterLayer(n, via = '') {
    const jump = Math.abs(n - this.layer);
    const len = 0.7 + Math.min(1.6, Math.log10(1 + jump) * 0.75);
    this.trans = { t: 0, to: n, from: this.layer, applied: false, len, via };
    this.g.audio.play(n < this.layer ? 'layerDown' : 'layerUp');
    this.g.vibrate(jump > 9 ? 120 : 60);
    this.g.fovKick = Math.min(1.5, 0.6 + Math.log10(1 + jump) * 0.5);
    this.g.ui.flash(n < 0 ? '#19ff7a' : n > 0 ? '#9ff2ff' : '#ffffff');
  }

  applyLayer(n, quiet = false) {
    const g = this.g;
    const prev = this.layer;
    this.layer = n;
    if (this.persist && g.save.glitch) g.save.glitch.current = n;
    const s = this.spec = layerSpec(n);
    if (!s) {
      // back in the city
      if (this.inVoid) {
        this.inVoid = false;
        this.root.visible = false;
        for (const [o, v] of this.saved) o.visible = v;
        this.saved = null;
        this.scene.background = this.savedBg || null;
        g.world.coinMesh.geometry = this.coinGeo;
      }
      HOLO.amt.value = 0;
      this.pass.uniforms.pixel.value = 0;
      if (this.baseMods) g.mods = { ...this.baseMods };
      if (g.world) { g.world.corruptP = 0; for (const o of g.world.obs) o.corrupt = false; } // the city has no corruption
      if (!quiet && g.state === 'running') {
        g.city.update(1 / 60, g.dist, g.p.x, g.speed);
        g.audio.setTheme(g.city.district.id);
        g.ui.toast(`${tr('LAYER')} 0`, tr('Back in the city'), 'level');
        this.nextDoorAt = g.world.cursor + (1500 + Math.random() * 800) * TEMPO.distK; // the city keeps a door open for you
      }
      if (g.ui && g.ui.setLayer) g.ui.setLayer(this.breached ? { name: '0', mult: 1, twists: [] } : null);
      return;
    }
    if (!this.inVoid) {
      this.inVoid = true;
      this.saved = [];
      const all = [...this.hide];
      for (const b of [g.city.spriteBatch, g.ambience && g.ambience.batch]) if (b) for (const v of b.meshes.values()) all.push(v.m);
      for (const o of all) { this.saved.push([o, o.visible]); o.visible = false; }
      this.savedBg = this.scene.background;
      this.root.visible = true;
      g.world.coinMesh.geometry = this.bitGeo;
      holoizeTree(g.world.root, g.world);
    }
    // doors come thick and fast in the layers
    this.nextDoorAt = Math.min(this.nextDoorAt, g.world.cursor + 20);
    g.world.corruptP = 0.08 + 0.1 * s.warp;
    const U = this.U;
    U.col.value.copy(s.col); U.col2.value.copy(s.col2);
    U.top.value.copy(s.top); U.bot.value.copy(s.bot);
    const dark = s.twists.includes('dark');
    if (dark) { U.top.value.multiplyScalar(0.12); U.bot.value.multiplyScalar(0.1); } // BLACKOUT: only the outlines are lit
    U.bg.value.copy(U.bot.value).lerp(U.top.value, 0.35);
    HOLO.col.value.copy(s.col); HOLO.col2.value.copy(s.col2);
    HOLO.amt.value = 1;
    this.railMat.color.copy(s.col2).multiplyScalar(1.6);
    this.glowMat.color.copy(s.col);
    this.pass.uniforms.tint.value.copy(s.col);
    U.fade.value = dark ? 55 : 260;
    const fog = this.scene.fog;
    fog.color.copy(U.bg.value); fog.near = dark ? 4 : 40; fog.far = dark ? 48 : 240;
    this.scene.environment = null;
    this.scene.background = null;
    const c = g.city;
    c.hemi.color.copy(s.col2).lerp(this.col.setHex(0xffffff), 0.6);
    c.hemi.groundColor.copy(s.col).multiplyScalar(0.4);
    c.hemi.intensity = dark ? 0.35 : 1.5;
    c.sun.color.setHex(0xffffff); c.sun.intensity = dark ? 0.25 : 1.1;
    this.ceil.visible = !s.down || s.style === 'pillars';
    this.layout(s);
    // twists
    const mods = { ...(this.baseMods || {}) };
    for (const id of s.twists) Object.assign(mods, TWISTS[id].mods || {});
    if (mods.score && this.baseMods && this.baseMods.score) mods.score *= this.baseMods.score;
    g.mods = mods;
    this.pass.uniforms.pixel.value = s.twists.includes('lores') ? TWISTS.lores.pixel : 0;
    // records
    const st = g.save.glitch || (g.save.glitch = { unlocked: true, deepest: 0, highest: 0, breaches: 0 });
    this.deepest = Math.min(this.deepest, n); this.highest = Math.max(this.highest, n);
    this.layersVisited++;
    if (n < st.deepest) st.deepest = n;
    if (n > st.highest) st.highest = n;
    st.seen = (st.seen || 0) + 1;
    if (g.ui && g.ui.setLayer) g.ui.setLayer({ name: layerName(n), title: s.name, mult: s.mult, twists: s.twists.map((id) => tr(TWISTS[id].name)) });
    if (!quiet || g.state === 'running') {
      g.audio.setTheme(n < 0 ? 'void_down' : 'void_up');
    }
    if (!quiet) {
      const tw = s.twists.map((id) => TWISTS[id]);
      const title = `${tr('LAYER')} ${layerName(n)} · ${prev === 0 && n === -1 && this.layersVisited === 1 ? tr('SYSTEM BREACH') : s.name}`;
      const body = tw.length ? tw.map((t) => `${tr(t.name)}: ${tr(t.desc)}`).join(' · ') : `${tr('Score')} x${s.mult}`;
      g.ui.toast(title, body, 'level');
      if (Math.abs(n) >= 40 && !this.lostWarned) {
        this.lostWarned = true;
        setTimeout(() => { if (this.inVoid) g.ui.toast(tr("YOU'RE LOST"), tr('Only a gold BACK HOME door leads to the city'), 'level'); }, 2400);
      }
    }
  }

  // lay out the floating structures for a layer style
  layout(s) {
    const R = rng(s.n * 31 + 7);
    const d0 = this.g.dist - 30;
    for (let i = 0; i < N_STRUCT; i++) this.place(this.items[i], i, d0 + (i / N_STRUCT) * SPAN, s, R);
    for (let i = 0; i < N_STRUCT; i++) {
      const v = R();
      // background structures sit back (dimmer, less bloom) so the hazards in front read first; the rings
      // and arches the track runs through keep their glow
      const back = s.style === 'city' || s.style === 'pillars' || s.style === 'cubes' || s.style === 'shards' ? 0.58 : 1;
      this.col.copy(v < 0.6 ? s.col : s.col2).multiplyScalar((0.55 + R() * 0.6) * back);
      this.structs.setColorAt(i, this.col);
    }
    this.structs.instanceColor.needsUpdate = true;
  }

  place(it, i, d, s, R = Math.random) {
    const side = R() < 0.5 ? -1 : 1;
    it.d = d; it.rx = it.ry = it.rz = 0; it.spin = 0;
    const st = s.style;
    if (st === 'city') {
      it.sx = 4 + R() * 9; it.sz = 4 + R() * 9; it.sy = 8 + R() * 55;
      it.x = side * (11 + Math.floor(R() * 8) * 9); it.y = -18 + it.sy / 2;
    } else if (st === 'pillars') {
      it.sx = it.sz = 1.2 + R() * 3; it.sy = 30 + R() * 70;
      it.x = side * (8 + R() * 60);
      it.y = R() < 0.5 ? -18 + it.sy / 2 : 46 - it.sy / 2;
    } else if (st === 'arches') {
      const role = i % 3;
      it.d = d - (i % 3) * (SPAN / N_STRUCT); // the three parts of an arch share a distance
      if (role < 2) { it.sx = it.sz = 0.9; it.sy = 22; it.x = (role ? 1 : -1) * 8.5; it.y = -18 + 11 + 7; }
      else { it.sx = 18; it.sy = 0.9; it.sz = 0.9; it.x = 0; it.y = 11.5; }
    } else if (st === 'shards') {
      it.sx = 0.25 + R() * 0.4; it.sy = 6 + R() * 26; it.sz = 2 + R() * 9;
      it.x = side * (9 + R() * 50); it.y = -8 + R() * 30;
      it.rz = (R() - 0.5) * 0.9; it.ry = R() * 3; it.spin = (R() - 0.5) * 0.25;
    } else if (st === 'tunnel') {
      // rings of beams the track runs through
      const role = i % 8, a = (role / 8) * Math.PI * 2 + (Math.floor(i / 8) % 2) * 0.39;
      it.d = d - role * (SPAN / N_STRUCT);
      it.x = Math.cos(a) * 8.5; it.y = 3 + Math.sin(a) * 8.5;
      it.sx = 6.4; it.sy = 0.35; it.sz = 0.5; it.rz = a + Math.PI / 2;
    } else if (st === 'spiral') {
      // a double helix of cubes winding around the track
      const a = d * 0.09 + (i % 2) * Math.PI;
      it.x = Math.cos(a) * 10; it.y = 4 + Math.sin(a) * 10;
      it.sx = it.sy = it.sz = 1.4 + R() * 0.8; it.rx = R() * 3; it.spin = 0.7;
    } else {
      const sz = 1.2 + R() * 6;
      it.sx = it.sy = it.sz = sz;
      it.x = side * (8 + R() * 62); it.y = -12 + R() * 42;
      it.rx = R() * 3; it.ry = R() * 3; it.spin = (R() - 0.5) * 0.8;
    }
  }

  // ---------- every frame ----------
  update(dt) {
    const g = this.g;
    this.time += dt;
    const U = this.U;
    U.time.value = this.time;
    HOLO.time.value = this.time;
    // layer transitions: a burst of glitch, the switch at its peak, then it clears. On a long fall
    // the layer counter races past in the middle of the screen.
    if (this.trans) {
      const T = this.trans;
      T.t += dt;
      const k = T.t / T.len;
      this.pulse = Math.max(this.pulse, Math.sin(Math.min(1, k) * Math.PI));
      if (!T.applied && k > 0.45) { T.applied = true; this.applyLayer(T.to); }
      if (Math.abs(T.to - T.from) >= 4 && g.ui.layerJump) {
        const e = Math.min(1, k / 0.6);
        g.ui.layerJump(k < 1 ? layerName(Math.round(T.from + (T.to - T.from) * e * e * (3 - 2 * e))) : null, T.to < T.from);
      }
      if (k > 1) { this.trans = null; if (g.ui.layerJump) g.ui.layerJump(null); }
    }
    this.spike = Math.max(0, this.spike - dt * 3);
    this.pulse = Math.max(0, this.pulse - dt * 1.6);
    const warp = this.spec ? this.spec.warp : 0;
    this.base = this.inVoid ? 0.01 + warp * 0.12 : this.near * 0.2;
    // far out the layers keep breaking up by themselves
    if (this.inVoid && warp > 0.25 && g.state === 'running' && Math.random() < dt * warp * 0.7) this.spike = Math.max(this.spike, 0.2 + Math.random() * 0.4 * warp);
    if (!this.inVoid) HOLO.amt.value = this.near > 0 && this.spike > 0.45 ? 1 : 0;
    // keep patching new obstacle materials as their pools grow
    this.patchT -= dt;
    if (this.patchT <= 0) { this.patchT = 1.5; holoizeTree(g.world.root, g.world); }
    const P = this.pass.uniforms;
    const amt = Math.min(1, this.base + this.spike + this.pulse);
    P.amount.value = amt;
    P.time.value = this.time;
    P.scan.value = this.inVoid ? 0.6 : amt;
    P.tintAmt.value = this.inVoid ? 0 : this.spike * 0.35;
    this.pass.enabled = amt > 0.004 || P.pixel.value > 0 || this.inVoid;
    // twists that move the camera
    const s = this.spec;
    this.flipK = damp(this.flipK, s && s.twists.includes('flip') && g.state !== 'menu' ? 1 : 0, 3, dt);
    this.wobK = damp(this.wobK, s && s.twists.includes('wobble') && g.state !== 'menu' ? 1 : 0, 2, dt);
    // doors ride along the track; static boxes follow the corrupted obstacles
    const d = g.dist;
    for (const door of this.doors) {
      const p = door.userData.p;
      if (p) door.position.set(p.x, 0, -(p.d - d));
    }
    let si = 0;
    if (this.inVoid) {
      for (const o of g.world.obs) {
        if (!o.corrupt || o.dead || si >= this.shells.length) continue;
        const z = -(o.front + o.len / 2 - d);
        if (z > 20 || z < -230) continue;
        const sol = g.world.solid(o);
        if (!sol) continue;
        const m = this.shells[si++];
        const h = sol[1] - sol[0];
        m.position.set(o.x, sol[0] + h / 2, z);
        m.scale.set(LANE_W * 0.95, h + 0.3, Math.max(0.8, o.len + 0.4));
        m.visible = true;
      }
    }
    for (; si < this.shells.length; si++) this.shells[si].visible = false;
    if (!this.inVoid) return;
    U.dist.value = d;
    for (const w of this.rainU) w.u.value = (d / 330) * w.dir;
    // structures recycle ahead of you
    const sp = this.spec, m = this.dummy;
    for (let i = 0; i < N_STRUCT; i++) {
      const it = this.items[i];
      if (it.d < d - 30) this.place(it, i, it.d + SPAN, sp);
      if (it.spin) { it.ry += it.spin * dt; it.rx += it.spin * dt * 0.6; }
      m.position.set(it.x, it.y, -(it.d - d));
      if (sp.warp > 0.3 && ((i * 7 + Math.floor(this.time * 9)) % 13) === 0) m.position.x += (Math.random() - 0.5) * sp.warp * 3; // broken layers twitch
      m.rotation.set(it.rx, it.ry, it.rz);
      m.scale.set(it.sx, it.sy, it.sz);
      m.updateMatrix();
      this.structs.setMatrixAt(i, m.matrix);
    }
    this.structs.instanceMatrix.needsUpdate = true;
  }

  // after the camera has aimed: roll it for the camera twists
  cameraRoll(cam) {
    if (this.flipK > 0.001) cam.rotateZ(Math.PI * this.flipK);
    if (this.wobK > 0.001) cam.rotateZ(Math.sin(this.time * 0.9) * 0.2 * this.wobK);
  }

  // for graphics levels without a post-processing chain: a small one just for the glitch
  composerFor(renderer, w, h, dpr, half = true) {
    if (!this.fallback) {
      const rt = new THREE.WebGLRenderTarget(1, 1, { type: half ? THREE.HalfFloatType : THREE.UnsignedByteType });
      this.fallback = new EffectComposer(renderer, rt);
      this.fallback.addPass(new RenderPass(this.scene, this.g.camera));
      this.fallback.addPass(this.pass);
      this.fallback.addPass(new OutputPass());
      this._fs = '';
    }
    const key = `${w}x${h}@${dpr}`;
    if (key !== this._fs) { this._fs = key; this.fallback.setPixelRatio(dpr); this.fallback.setSize(w, h); }
    return this.fallback;
  }

  attach(composer) {
    if (composer && !composer.passes.includes(this.pass)) composer.insertPass(this.pass, composer.passes.length - 1);
  }
}

// merge plain box geometries (all non-indexed-compatible: same attributes)
function mergeBoxes(list) {
  let nv = 0, ni = 0;
  for (const g of list) { nv += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni);
  let vo = 0, io = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, vo * 3); nor.set(g.attributes.normal.array, vo * 3); uv.set(g.attributes.uv.array, vo * 2);
    const ix = g.index.array;
    for (let i = 0; i < ix.length; i++) idx[io + i] = ix[i] + vo;
    vo += g.attributes.position.count; io += ix.length;
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  m.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  m.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  m.setIndex(new THREE.BufferAttribute(idx, 1));
  return m;
}
