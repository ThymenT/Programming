import * as THREE from 'three';
import { TEMPO } from './tempo.js';
import { onArt } from './art.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LANE_W, boxes, cyl, std, regroupGeo, STD_MATS, buildTrainCar, CAR_LEN, TRAIN_H , containerMaterial, containerUV, artTexture } from './models.js';
import * as T from './textures.js';
import { stage } from './diag.js';
import { SpriteBatcher, DrawBatcher } from './effects.js';
import { photoSet } from './photo.js';

export const TRACK_W = LANE_W * 3 + 1.8;
const AHEAD = 250;
const BEHIND = 26;
export const SEG = 1000; // district length
const SLEEPER_GAP = 0.75; // metres between sleepers
const DETAIL_FAR = 110, PROP_FAR = 140;
const INSTANCED_PROPS = new Set(['lamps', 'trees', 'pines', 'palms']);
const SKY_GAIN = { day: 1.15, sunset: 0.45, night: 0.9 }; // per-sky brightness trim for image-based lighting
 // level-of-detail distances (see Strip.update)
export const TUN_IN = 45, TUN_OUT = 55; // tunnel extends this far before/after each district boundary
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const lerp = (a, b, t) => a + (b - a) * t;
const damp1 = (a, b, dt) => a + (b - a) * (1 - Math.exp(-dt * 0.9));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export const DISTRICTS = [
  { id: 'downtown', name: 'DOWNTOWN', color: '#3ff6ff', ground: 'tiles', facades: ['glass', 'glass', 'panel'], h: [22, 60], shops: 0.25, signs: 0.35, boards: 0.5, props: 'lamps', wall: false },
  { id: 'oldtown', name: 'OLD TOWN', color: '#ffd21a', ground: 'cobble', facades: ['brick', 'brick', 'panel'], h: [9, 18], shops: 0.9, signs: 0.5, boards: 0.15, props: 'trees', wall: true },
  { id: 'harbor', name: 'HARBOR', color: '#7dff4d', ground: 'asphalt', facades: ['corrugated'], h: [8, 14], shops: 0, signs: 0.1, boards: 0.2, props: 'containers', wall: true },
  { id: 'neon', name: 'NEON MARKET', color: '#ff4df0', ground: 'tiles', facades: ['panel', 'brick', 'glass'], h: [12, 30], shops: 1, signs: 1, boards: 0.8, props: 'lamps', wall: false },
  { id: 'rooftop', name: 'ROOFTOP LINE', color: '#ffb347', ground: 'tiles', facades: ['brick', 'panel', 'glass'], h: [12, 22], shops: 0, signs: 0.3, boards: 0.5, props: 'lamps', wall: true, elevated: true },
  { id: 'frost', name: 'FROST LINE', color: '#9fe8ff', ground: 'snow', facades: ['brick', 'wood', 'panel'], h: [8, 20], shops: 0.7, signs: 0.6, boards: 0.3, props: 'pines', wall: false, snow: true },
  { id: 'beach', name: 'SUNSET BOARDWALK', color: '#ff9d4a', ground: 'boardwalk', facades: ['wood'], h: [5, 9], shops: 0.8, signs: 0.5, boards: 0.2, props: 'palms', wall: false, seaRight: true },
  { id: 'foundry', name: 'THE FOUNDRY', color: '#ff7a2a', ground: 'asphalt', facades: ['corrugated', 'corrugated', 'panel', 'corrugated'], h: [7, 15], shops: 0.1, signs: 0.25, boards: 0.3, props: 'stacks', wall: true, embers: true },
];
// Daily and Weekly runs start in a different district each day/week, so the late districts
// (Frost Line, the Boardwalk) aren't only seen on very long runs. Normal runs start Downtown.
let districtOffset = 0;
export function setDistrictOffset(n) { districtOffset = ((n % DISTRICTS.length) + DISTRICTS.length) % DISTRICTS.length; }
export const districtIndexAt = (d) => (Math.floor(Math.max(0, d) / SEG) + districtOffset) % DISTRICTS.length;
export const districtAt = (d) => DISTRICTS[districtIndexAt(d)];
export function inTunnel(d) {
  if (d < SEG - TUN_IN) return false;
  const k = Math.round(d / SEG);
  return k >= 1 && d > k * SEG - TUN_IN && d < k * SEG + TUN_OUT;
}

// Stations: two per district (none on the boardwalk), each a 72m stretch of canopied platform
export const ROOF_DROP = 12; // how far below the track the Rooftop Line's streets are
const STATION_AT = [260, 680], STATION_LEN = 72, STATION_SEG = 12;
const STATION_NAMES = {
  downtown: ['CENTRAL', 'MAIN STREET'], oldtown: ['MARKET SQUARE', 'CLOCK HILL'], harbor: ['THE DOCKS', 'PIER NINE'],
  neon: ['ARCADE ROW', 'NIGHT MARKET'], rooftop: ['SKYLINE', 'TOWER HILL'], frost: ['SUMMIT', 'PINE VALE'], foundry: ['IRONWORKS', 'FURNACE ROW'],
};
export function stationAt(d) {
  if (d < 0) return null;
  const k = Math.floor(d / SEG), local = d - k * SEG;
  const di = DISTRICTS[(k + districtOffset) % DISTRICTS.length];
  if (!STATION_NAMES[di.id]) return null;
  for (let i = 0; i < STATION_AT.length; i++) {
    if (local >= STATION_AT[i] && local < STATION_AT[i] + STATION_LEN) return { start: k * SEG + STATION_AT[i], name: STATION_NAMES[di.id][i], dist: di };
  }
  return null;
}
const nearStation = (d, pad = 0) => !!(stationAt(d - pad) || stationAt(d) || stationAt(d + pad));

// Inside a tunnel the arched roof is a ceiling: the highest a runner's feet can be at lane offset x
// (the tunnel walls are 5 m, under a half-round arch). Infinity outside tunnels.
const TUN_R = TRACK_W / 2 + 0.9, TUN_WALL = 5.0, RUNNER_H = 1.9;
export function tunnelCeiling(d, x) {
  if (!inTunnel(d) && !inTunnel(d + 1.5)) return Infinity;
  return TUN_WALL + Math.sqrt(Math.max(0, TUN_R * TUN_R - x * x)) - RUNNER_H;
}

// Jetpack cruising height: high above the gantries, dipping down to fly through tunnels
export function jetAltitude(d, high, low) {
  let k = 0;
  for (const off of [0, -30, -20, -10, 10, 20, 30, 40]) if (inTunnel(d + off)) k = Math.max(k, 1 - Math.abs(off) / 45);
  if (inTunnel(d)) k = 1;
  const t = k * k * (3 - 2 * k);
  return high + (low - high) * t;
}

// a district's own colour in the daytime haze, so the distance isn't one flat grey-blue everywhere
const HAZE = { downtown: 0x7fb8f0, oldtown: 0xf0c890, harbor: 0x8fc8cc, neon: 0xc8a0f0, rooftop: 0xa8c0f0, beach: 0xf8a880 };

// Each district has its own time of day (4.0 "evening neon" look): [t at the start, t at the end of
// the district] on the PALETTE cycle below. Over a district the light drifts from the first to the
// second; in the tunnel between two districts it eases across. 0.28 golden hour, 0.38 sunset,
// 0.48 night, 0.9 dawn.
export const MOOD = {
  downtown: [0.43, 0.5],    // blue hour into night: cyan neon on deep blue
  oldtown: [0.25, 0.32],    // golden hour: warm brick, long light
  harbor: [0.35, 0.44],     // sunset into dusk under sodium lamps
  neon: [0.5, 0.66],        // night, the signs at full blaze
  rooftop: [0.29, 0.37],    // a full sunset over the roofs
  frost: [0.8, 0.87],       // the blue hour before dawn over the snow
  beach: [0.3, 0.375],      // pink and violet sunset over the sea
  foundry: [0.42, 0.52],    // smoky red dusk into night
};

// Each district's own colour on top of its time of day: sky top, horizon and fog, and how strongly
// (k). This is what keeps five evening districts from all being the same pink sunset.
const TINT = {
  // paint: the hue the painted sky is recoloured to, and how much (pk)
  downtown: { top: 0x081438, hor: 0x3550c0, fog: 0x26346e, k: 0.55, paint: 0x4a6ad8, pk: 0.5 },
  oldtown: { top: 0x6678c8, hor: 0xffb348, fog: 0xe0a060, k: 0.5, paint: 0xffb050, pk: 0.6 },
  harbor: { top: 0x24345e, hor: 0xff8a34, fog: 0x7a5a52, k: 0.45, paint: 0xff9a50, pk: 0.5 },
  neon: { top: 0x0a0822, hor: 0x5a1a70, fog: 0x2a1442, k: 0.4, paint: 0x9a50e0, pk: 0.35 },
  rooftop: { top: 0x5a4aa0, hor: 0xff8a3a, fog: 0xd0805c, k: 0.5, paint: 0xff8a40, pk: 0.55 },
  frost: { top: 0x24447e, hor: 0x9ab8e8, fog: 0x8aa2cc, k: 0.55, paint: 0x9cc0f0, pk: 0.75 },
  beach: { top: 0x7a5ac8, hor: 0xff8aa0, fog: 0xe0909e, k: 0.5, paint: 0xff98b8, pk: 0.2 },
  foundry: { top: 0x2a0e0c, hor: 0xb83c16, fog: 0x5e2214, k: 0.65, paint: 0xd0421c, pk: 0.8 },
};

// Day–night key frames (t in 0..1 over the cycle)
const PALETTE = [
  { t: 0.0, top: 0x1a62f0, hor: 0x9ccff5, fog: 0xa8cdea, cloud: 0xffffff, sun: 0xfff1d8, sunI: 3.0, hemi: 1.15, env: 1.0, night: 0, elev: 0.75 },
  { t: 0.28, top: 0x3a5cc0, hor: 0xffc08a, fog: 0xefb894, cloud: 0xffd8b8, sun: 0xffb36b, sunI: 2.4, hemi: 0.95, env: 0.85, night: 0.15, elev: 0.25 },
  { t: 0.38, top: 0x1c1f5a, hor: 0xff7a6a, fog: 0x8a5a78, cloud: 0xff9aa0, sun: 0xff7a50, sunI: 1.4, hemi: 0.7, env: 0.55, night: 0.6, elev: 0.08 },
  { t: 0.48, top: 0x060a22, hor: 0x2a2458, fog: 0x1d1b3c, cloud: 0x3a3a6a, sun: 0x9fb0ff, sunI: 0.9, hemi: 0.5, env: 0.35, night: 1, elev: 0.6 },
  { t: 0.78, top: 0x050818, hor: 0x2a2050, fog: 0x1b1936, cloud: 0x34345e, sun: 0x9fb0ff, sunI: 0.9, hemi: 0.5, env: 0.35, night: 1, elev: 0.6 },
  { t: 0.9, top: 0x3b4f9e, hor: 0xffc0a0, fog: 0xd8b2a8, cloud: 0xffd0c0, sun: 0xffc890, sunI: 2.0, hemi: 0.9, env: 0.75, night: 0.25, elev: 0.2 },
  { t: 1.0, top: 0x1a62f0, hor: 0x9ccff5, fog: 0xa8cdea, cloud: 0xffffff, sun: 0xfff1d8, sunI: 3.0, hemi: 1.15, env: 1.0, night: 0, elev: 0.75 },
];
const cA = new THREE.Color(), cB = new THREE.Color();
// horizon landmarks per district: [art name, height in metres at the skyline's distance]
const LANDMARKS = { downtown: [['tower', 202]], oldtown: [['clocktower', 142]], harbor: [['crane', 128], ['lighthouse', 115]], neon: [['pagoda', 162]], rooftop: [['watertower', 97]], frost: [['mountain', 182]], beach: [['ferris', 142]] }; // (the lighthouse is Harbor's alone)
const LANDMARK_ASPECT = { tower: 204 / 512, clocktower: 221 / 512, crane: 495 / 512, lighthouse: 225 / 512, pagoda: 265 / 512, watertower: 512 / 448, mountain: 512 / 267, ferris: 469 / 512 };
const lerpHex = (a, b, t, out) => out.copy(cA.setHex(a)).lerp(cB.setHex(b), t);

const SKY_VS = 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }';
const SKY_FS = `
uniform vec3 top; uniform vec3 hor; uniform vec3 sunColor; uniform vec3 sunDir; uniform vec3 cloudColor;
uniform float night; uniform float time; uniform float clouds;
uniform sampler2D pDay, pSun, pNight; uniform float wDay, wSun, wNight, paint; uniform vec3 paintTint; uniform float paintTintK;
varying vec3 vDir;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x), mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x), f.y); }
float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.03; a*=0.5; } return v; }
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 col = mix(hor, top, pow(clamp(h*1.35,0.0,1.0), 0.55));
  if (d.y < 0.0) col = mix(hor, hor*0.6, clamp(-d.y*4.0,0.0,1.0));
  float s = max(dot(d, normalize(sunDir)), 0.0);
  float disc = night > 0.5 ? 1500.0 : 900.0;
  col += sunColor * (pow(s, disc)*4.0 + pow(s, 10.0)*0.22*(1.0-night*0.6));
  if (d.y > 0.01) {
    vec2 uv = d.xz / (d.y + 0.12) * 1.3 + vec2(time*0.012, time*0.004);
    float c = fbm(uv);
    c = smoothstep(0.5 - clouds*0.1, 0.85, c) * smoothstep(0.01, 0.22, d.y);
    vec3 cc = mix(cloudColor*0.85, cloudColor*1.1 + sunColor*0.3, pow(s, 3.0));
    col = mix(col, cc, c*0.8);
  }
  // painted skies (day / sunset / night), blended by the time of day over the procedural one
  float pk = paint * smoothstep(-0.03, 0.07, d.y);
  if (pk > 0.0) {
    vec2 puv = vec2(0.5 + atan(d.x, -d.z) / 1.25, clamp(d.y * 1.5 + 0.015, 0.0, 0.995));
    vec3 pc = texture2D(pDay, puv).rgb * wDay + texture2D(pSun, puv).rgb * wSun + texture2D(pNight, puv).rgb * wNight;
    // recolour the painting in the district's own hue, keeping its light and clouds
    float pl = dot(pc, vec3(0.3, 0.59, 0.11));
    pc = mix(pc, pl * paintTint, paintTintK);
    col = mix(col, pc, pk);
  }
  if (night > 0.01 && d.y > 0.02) {
    vec2 sp = d.xz/(d.y+0.35)*90.0;
    float st = step(0.996, hash(floor(sp))) * night * smoothstep(0.03,0.35,d.y) * (1.0 - pk * 0.8);
    col += vec3(st) * 1.5 * (0.55 + 0.45 * sin(time * 2.3 + hash(floor(sp) + 3.1) * 40.0));
    col += sunColor * pow(s, 60.0) * 0.35 * night;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class Pool {
  constructor(make) { this.make = make; this.free = []; }
  get() { const o = this.free.pop() || this.make(); o.visible = true; return o; }
  put(o) { o.visible = false; this.free.push(o); }
}

// A row of recycled objects running along the track (one per side)
// Painted street furniture and trees (assets/art/props.webp: 24 cut-outs in an 8 x 3 atlas). Each
// entry: atlas cell, how much of the cell's height the object fills, its height in metres.
const PROP_ART = {
  'tree-oak': [0, 0.822, 6], 'tree-cherry': [1, 0.754, 5], 'tree-palm': [2, 0.801, 7.5], 'tree-pine': [3, 0.846, 7], 'tree-street': [4, 0.971, 5],
  bush: [5, 0.266, 1.3], 'lamp-downtown': [6, 0.984, 6], 'lamp-oldtown': [7, 0.982, 4.5], 'lamp-harbor': [8, 0.984, 7], 'lamp-neon': [9, 0.984, 5], 'lamp-beach': [10, 0.984, 5],
  hydrant: [11, 0.672, 0.9], bin: [12, 0.566, 1.1], 'bus-stop': [13, 0.361, 2.8], 'phone-booth': [14, 0.873, 2.6], newsstand: [15, 0.488, 2.6], 'food-cart': [16, 0.645, 2.6],
  'bike-rack': [17, 0.266, 1.1], bollard: [18, 0.562, 0.9], buoy: [19, 0.85, 3.4], 'beach-umbrella': [20, 0.576, 2.6], 'lifeguard-tower': [21, 0.932, 4.5], snowman: [22, 0.725, 1.8], 'ski-rack': [23, 0.438, 1.8],
};
// what lines the street in each district (repeats make an item more common)
const PROP_SETS = {
  downtown: ['tree-street', 'tree-street', 'lamp-downtown', 'lamp-downtown', 'lamp-downtown', 'bus-stop', 'bin', 'hydrant', 'bike-rack', 'bush'],
  oldtown: ['tree-oak', 'tree-oak', 'tree-oak', 'lamp-oldtown', 'lamp-oldtown', 'phone-booth', 'newsstand', 'bin', 'hydrant', 'bike-rack', 'bush'],
  harbor: ['lamp-harbor', 'lamp-harbor', 'bollard', 'bollard', 'buoy', 'bin'],
  neon: ['tree-cherry', 'tree-cherry', 'lamp-neon', 'lamp-neon', 'lamp-neon', 'food-cart', 'food-cart', 'bike-rack', 'bin'],
  rooftop: ['tree-street', 'bush', 'bush', 'lamp-oldtown', 'lamp-oldtown', 'bin', 'bike-rack'],
  frost: ['tree-pine', 'tree-pine', 'tree-pine', 'tree-pine', 'snowman', 'snowman', 'ski-rack', 'lamp-oldtown'],
  foundry: ['lamp-harbor', 'lamp-harbor', 'bollard', 'bollard', 'bin'],
  beach: ['tree-palm', 'tree-palm', 'tree-palm', 'lamp-beach', 'lamp-beach', 'beach-umbrella', 'beach-umbrella', 'lifeguard-tower', 'bin'],
};
const LAMP_PROP = /^lamp-/;

class PropCutouts {
  constructor(scene, glowTex) {
    const N = this.N = 160;
    const geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    this.cell = new THREE.InstancedBufferAttribute(new Float32Array(N), 1);
    this.cell.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aCell', this.cell);
    const t = new THREE.TextureLoader().load('assets/art/props.webp', () => { this.ready = true; });
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    this.mat = new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute float aCell;\n' + sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        #ifdef USE_MAP
          vMapUv = vec2((mod(aCell, 8.0) + vMapUv.x) / 8.0, (2.0 - floor(aCell / 8.0) + vMapUv.y) / 3.0);
        #endif`);
    };
    this.mesh = new THREE.InstancedMesh(geo, this.mat, N);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    scene.add(this.mesh);
    // lamps glow after dark
    this.glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffd9a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), 48);
    this.glow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.glow.frustumCulled = false; this.glow.count = 0;
    scene.add(this.glow);
    this.dm = new THREE.Object3D();
  }
  update(strips, camX, night) {
    const dm = this.dm;
    let n = 0, ng = 0;
    this.mat.color.setScalar(1 - night * 0.45);
    if (this.ready) for (const st of strips) for (const it of st.items) {
      const c = it.obj && it.obj.userData.cut;
      if (!c || n >= this.N) continue;
      const z = it.obj.position.z;
      if (z < -PROP_FAR) continue;
      const qh = c.h / c.fh, qw = qh * 0.5;
      dm.position.set(c.x, c.y, z);
      dm.rotation.set(0, Math.atan2(camX - c.x, 9 - z), 0);
      dm.scale.set(c.flip ? -qw : qw, qh, 1);
      dm.updateMatrix();
      this.mesh.setMatrixAt(n, dm.matrix);
      this.cell.setX(n, c.cell);
      n++;
      if (c.lamp && night > 0.2 && ng < 48) {
        dm.position.set(c.x, c.y + c.h * 0.92, z + 0.2);
        dm.scale.setScalar(2.4 * night);
        dm.updateMatrix();
        this.glow.setMatrixAt(ng++, dm.matrix);
      }
    }
    this.mesh.count = n; this.glow.count = ng;
    this.mesh.instanceMatrix.needsUpdate = true; this.cell.needsUpdate = true;
    this.glow.instanceMatrix.needsUpdate = true;
  }
}

class Strip {
  constructor(city, spawn, start = -30) {
    this.city = city; this.spawn = spawn; this.items = []; this.cursor = start; this.start = start;
  }
  reset(start = this.start) {
    for (const it of this.items) it.release();
    this.items = [];
    this.cursor = start;
  }
  update(dist) {
    let w = 0;
    for (const it of this.items) {
      if (it.d + it.len < dist - BEHIND) { it.release(); continue; }
      this.items[w++] = it;
    }
    this.items.length = w;
    let guard = 0;
    while (this.cursor < dist + AHEAD && guard++ < 30) {
      const it = this.spawn(this.cursor);
      if (it.obj) this.items.push(it);
      this.cursor = it.d + it.len + (it.gap || 0);
    }
    for (const it of this.items) {
      const o = it.obj, z = -(it.d - dist);
      o.position.z = z;
      // level of detail: past ~110m (well into the fog) buildings drop their small parts and street
      // props aren't drawn at all, which saves a few hundred draw calls a frame
      const u = o.userData;
      if (u.detail) { const near = z > -DETAIL_FAR; if (u.detail.visible !== near) u.detail.visible = near; }
      else if (u.lodHide) { const near = z > -PROP_FAR; if (o.visible !== near) o.visible = near; }
      else if (u.camHide) {
        // an overhead gantry the camera is up at (a vent launch, a sky tower): drop it as the camera
        // reaches it rather than fly through its beams
        const cy = this.city.camY || 0, cz = this.city.camZ ?? 6;
        const show = !(cy > u.camHide && z > cz - 3.5 && z < cz + 1.5);
        if (o.visible !== show) o.visible = show;
      }
    }
  }
}

// Draws every copy of a template (a Group of meshes and sprites) with one instanced mesh per mesh in
// the template; its sprites go to a SpriteBatcher. The pooled scenery object is then an empty
// Object3D that just carries a position, so ten street lamps cost the same as one.
export class TemplateInstancer {
  constructor(template, draw, batcher) {
    this.template = template; this.draw = draw; this.batcher = batcher;
    this.meshes = []; this.sprites = [];
    template.updateMatrixWorld(true);
    template.traverse((o) => {
      if (o.isMesh) this.meshes.push({ src: o, colorSlot: o.userData.instColor, blink: o === template.userData.blink });
      else if (o.isSprite) this.sprites.push(o);
    });
    this.proxies = []; // sprite stand-ins, created per placed copy as needed
    this.n = 0; this._m = new THREE.Matrix4();
  }

  begin() {
    this.n = 0;
    for (const p of this.proxies) p.visible = false;
    this.template.updateMatrixWorld(true); // template parts may change (e.g. lamp pools stretch in the rain)
  }

  add(obj, blinkOn = true) {
    const i = this.n++, M = this._m;
    for (const e of this.meshes) {
      if (e.blink && !blinkOn) continue; // warning lamps all blink together
      const col = e.colorSlot !== undefined && obj.userData.colors ? obj.userData.colors[e.colorSlot] : null;
      this.draw.push(e.src.geometry, e.src.material, M.multiplyMatrices(obj.matrix, e.src.matrixWorld), col, e.src.castShadow, e.src.receiveShadow);
    }
    if (!this.batcher) return;
    for (let k = 0; k < this.sprites.length; k++) {
      const sp = this.sprites[k], idx = i * this.sprites.length + k;
      let p = this.proxies[idx];
      if (!p) { p = this.proxies[idx] = this.batcher.sprite({ map: sp.material.map }); p.material = sp.material; }
      p.visible = true;
      p.position.setFromMatrixPosition(sp.matrixWorld).applyMatrix4(obj.matrix);
      p.scale.copy(sp.scale);
    }
  }
}

// Building shells for every building on screen: walls, roof, ground-floor shop and snow cap are
// instanced unit boxes scaled per building. Textures tile by world size in the shader (facades
// repeat every 10m x 12m, shop fronts every 14m), so windows keep their size on any building.
// About a dozen draw calls cover all buildings, instead of two to five each.
function tiledMaterial(base, mode, nightMats) {
  const m = base.clone();
  if (mode === 'facade') m.color.setHex(0xffffff); // the tint comes from the instance colour
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      {
        vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        ${mode === 'shopArt' ? 'float sw = abs(normal.x) > 0.5 ? sc.z : sc.x; vec2 tuv = vec2(uv.x * sw / 18.4 + fract(sc.x * 0.731 + sc.z * 0.377), uv.y);'
          : mode === 'shop' ? 'vec2 tuv = abs(normal.x) > 0.5 ? vec2(uv.x * sc.z / 14.0, uv.y) : uv;'
          : 'vec2 fs = abs(normal.x) > 0.5 ? sc.zy : (abs(normal.z) > 0.5 ? sc.xy : sc.xz); vec2 tuv = uv * fs / vec2(10.0, 12.0);'}
        #ifdef USE_MAP
          vMapUv = (mapTransform * vec3(tuv, 1.0)).xy;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = (normalMapTransform * vec3(tuv, 1.0)).xy;
        #endif
        #ifdef USE_EMISSIVEMAP
          vEmissiveMapUv = (emissiveMapTransform * vec3(tuv, 1.0)).xy;
        #endif
      }`);
  };
  m.customProgramCacheKey = () => 'tiled-' + mode;
  const night = nightMats.find((x) => x[0] === base);
  if (night) nightMats.push([m, night[1], night[2] || 0]);
  return m;
}

function boxFaces(faceMat) {
  // unit box: x -0.5..0.5, y 0..1, z 0..-1 (the front face at z = 0, like the old buildings)
  const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, -0.5);
  regroupGeo(g, faceMat);
  const parts = {};
  for (const gr of g.groups) {
    const sub = new THREE.BufferGeometry();
    for (const k of Object.keys(g.attributes)) sub.setAttribute(k, g.attributes[k]);
    sub.setIndex(g.index);
    sub.setDrawRange(gr.start, gr.count);
    parts[gr.materialIndex] = sub;
  }
  return parts;
}

class ShellInstancer {
  constructor(city, draw) {
    this.city = city; this.draw = draw;
    const walls = boxFaces([0, 0, 1, 1, 0, 0]);
    const shop = boxFaces([0, 0, 1, 1, 1, 1]);
    this.geo = { walls: walls[0], roof: walls[1], shopFront: shop[0], shopRest: shop[1], box: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, -0.5) };
    this._m = new THREE.Matrix4();
  }

  add(obj) {
    const c = this.city, u = obj.userData, sh = u.shell, M = this._m, p = obj.position, D = this.draw;
    const { w, h, dep } = u;
    const nm = c.assets.nightMats;
    const fm = c._facadeInst || (c._facadeInst = {});
    const facade = fm[sh.fk] || (fm[sh.fk] = tiledMaterial(c.facadeMats[sh.fk][0], 'facade', nm));
    M.makeScale(w, h - sh.base, dep).setPosition(p.x, p.y + sh.base, p.z);
    D.push(this.geo.walls, facade, M, c.facadeTints[sh.fk][sh.ft]);
    D.push(this.geo.roof, c._roofInst || (c._roofInst = tiledMaterial(c.roofMat, 'facade', nm)), M);
    if (sh.shop) {
      const sm = c._shopInst || (c._shopInst = []);
      const sa = c._shopArtInst || (c._shopArtInst = {});
      const shopMat = sh.sa ? (sa[sh.sa] || (sa[sh.sa] = tiledMaterial(c.shopArtMats[sh.sa], 'shopArt', nm)))
        : sm[sh.si] || (sm[sh.si] = tiledMaterial(c.shopMats[sh.si], 'shop', nm));
      M.makeScale(w, sh.base, dep).setPosition(p.x, p.y, p.z);
      D.push(this.geo.shopFront, shopMat, M);
      D.push(this.geo.shopRest, c.concreteMat, M);
    }
    if (sh.snow) {
      M.makeScale(w + 0.4, 0.45, dep + 0.4).setPosition(p.x, p.y + h + 0.625, p.z + 0.2);
      D.push(this.geo.box, c.snowMat, M);
    }
  }
}

// Meshes that share a geometry and a material are drawn together. A registered mesh is moved to
// layer 1 (which the camera doesn't render); each frame the world matrix of every visible one is
// copied into a single instanced mesh per (geometry, material) pair. Visibility, materials and
// transforms on the original meshes keep working as before: only the drawing is pooled.
// a shop awning, local x from the wall (-0.8) out to the street (+0.8), z across the frontage (unit length,
// scaled to the shop): a sloped striped canopy with a scalloped valance and closed ends. part 0 is the
// coloured stripes, part 1 the white ones
const AWN_STRIPES = 18;
function awningGeo(part) {
  const list = [];
  const y0 = 0.32, y1 = -0.12, vy = -0.36, T = 0.035;
  const slope = Math.atan2(y0 - y1, 1.6), run = Math.hypot(1.6, y0 - y1);
  for (let i = 0; i < AWN_STRIPES; i++) {
    if (i % 2 !== part) continue;
    const z0 = -0.5 + i / AWN_STRIPES, dz = 1 / AWN_STRIPES, zc = z0 + dz / 2;
    // the canopy strip
    list.push(new THREE.BoxGeometry(run, T, dz).rotateZ(-slope).translate(0, (y0 + y1) / 2, zc));
    // the valance strip with a rounded scallop at its foot
    const sh = new THREE.Shape();
    sh.moveTo(-dz / 2, 0); sh.lineTo(dz / 2, 0); sh.lineTo(dz / 2, vy - y1 + 0.06);
    sh.absarc(0, vy - y1 + 0.06, dz / 2, 0, -Math.PI, true);
    sh.lineTo(-dz / 2, 0);
    list.push(new THREE.ExtrudeGeometry(sh, { depth: T, bevelEnabled: false, curveSegments: 6 }).rotateY(Math.PI / 2).translate(0.8 - T / 2, y1, zc));
  }
  if (part === 0) {
    // closed triangular ends
    for (const z of [-0.5, 0.5]) {
      // both faces: the second shape is drawn mirrored and turned round so it faces -z
      for (const m of [1, -1]) {
        const tri = new THREE.Shape();
        tri.moveTo(-0.8 * m, y0); tri.lineTo(0.8 * m, y1); tri.lineTo(0.8 * m, vy + 0.08); tri.lineTo(-0.8 * m, y0 - 0.25);
        const sg = new THREE.ShapeGeometry(tri);
        if (m < 0) sg.rotateY(Math.PI);
        list.push(sg.translate(0, 0, z));
      }
    }
  }
  return mergeGeometries(list.map((g) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k); return g; }));
}
// the awning's steel: a rail along the wall, a front bar and arms at the ends
function awningFrame() {
  const l = [];
  l.push(new THREE.BoxGeometry(0.08, 0.08, 1).translate(-0.78, 0.33, 0));
  l.push(new THREE.CylinderGeometry(0.025, 0.025, 1, 8).rotateX(Math.PI / 2).translate(0.79, -0.12, 0));
  for (const z of [-0.49, 0.49]) {
    const a = new THREE.Vector3(-0.78, 0.05, z), b = new THREE.Vector3(0.78, -0.12, z), d = b.clone().sub(a);
    const c = new THREE.CylinderGeometry(0.02, 0.02, d.length(), 6);
    c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    l.push(c.translate((a.x + b.x) / 2, (a.y + b.y) / 2, z));
  }
  return mergeGeometries(l.map((g) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k); return g; }));
}

class MeshInstancer {
  constructor(draw) { this.draw = draw; this.list = []; }

  register(mesh) { mesh.layers.set(1); this.list.push(mesh); return mesh; }

  update(root) {
    for (const m of this.list) {
      let o = m, vis = true;
      while (o && o !== root) { if (!o.visible) { vis = false; break; } o = o.parent; }
      if (!vis || !o) continue;
      m.updateWorldMatrix(true, false);
      this.draw.push(m.geometry, m.material, m.matrixWorld, null, m.castShadow, m.receiveShadow);
    }
  }
}

export class City {
  constructor(scene, assets, renderer) {
    this.scene = scene;
    this.assets = assets;
    this.renderer = renderer;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.spriteBatch = new SpriteBatcher(scene, 256); // lamp glows of instanced props
    this.draw = new DrawBatcher(this.root); // every instanced scenery draw goes through here
    this.instancers = new Map();
    this.meshInst = new MeshInstancer(this.draw);
    this.geos = {};
    this.time = 0;
    this.cycleOffset = 0;
    this.night = 0;
    this.tunnelFactor = 0;
    this.pools = {};
    this.buildMaterials();
    stage('city:sky'); this.buildSky();
    stage('city:lights'); this.buildLights();
    stage('city:track'); this.buildTrack();
    stage('city:streets'); this.buildStrips();
    stage('city:weather'); this.buildRain();
    stage('city:water'); this.buildWater();
    stage('city:snow'); this.buildSnow(); this.buildEmbers();
    stage('city:traffic'); this.buildTraffic();
    stage('city:first-blocks'); this.reset();
  }

  pool(key, make) { if (!this.pools[key]) this.pools[key] = new Pool(make); return this.pools[key]; }

  night_(mat, k, base = 0) { this.assets.nightMats.push([mat, k, base]); return mat; }

  buildMaterials() {
    const fac = {};
    const tints = { glass: [0xd8ecff, 0xbfe8e8, 0xe6e0ff], brick: [0xffffff, 0xe8d0c0, 0xd8c8b8], panel: [0xffffff, 0xf0e4d0, 0xd8e4f0, 0xf6d8d0], corrugated: [0xb7c3cf, 0xd8b89a, 0xa8c8b0], wood: [0xbfe8f0, 0xffd8c8, 0xfff0b8, 0xd0f0d0, 0xf0d0f0] };
    for (const kind of ['glass', 'brick', 'panel', 'corrugated', 'wood']) {
      stage('city:facade-' + kind);
      const t = T.facadeTextures(kind, kind.length);
      fac[kind] = tints[kind].map((c) => this.night_(std({
        color: c, map: t.map, normalMap: t.normal, emissiveMap: t.emissive, emissive: 0xffffff, emissiveIntensity: 0,
        roughness: kind === 'glass' ? 0.12 : kind === 'corrugated' ? 0.5 : kind === 'wood' ? 0.7 : 0.85, metalness: kind === 'glass' ? 0.65 : kind === 'corrugated' ? 0.5 : 0.0,
      }), kind === 'glass' ? 1.2 : 1.5));
    }
    // painted building fronts per district (assets/art/facade-*.webp): one kind per image, tiled
    // every 9 m x 16 m; their night maps light the windows after dark
    this.artFacades = {};
    const PA = this.assets.photo;
    if (PA && PA.facades) for (const d of DISTRICTS) {
      const ks = [];
      for (const v of ['a', 'b', 'c']) {
        const t = PA.facades[`${d.id}-${v}`];
        if (!t) continue;
        const k = `${d.id}-${v}`;
        for (const x of [t.map, t.night]) x.repeat.set(10 / 9, 12 / 16);
        tints[k] = [0xffffff, 0xf0f0f0];
        fac[k] = tints[k].map((c) => this.night_(std({ color: c, map: t.map, emissiveMap: t.night, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.8 }), 1.5));
        ks.push(k);
      }
      if (ks.length) this.artFacades[d.id] = ks;
    }
    this.facadeMats = fac;
    this.facadeTints = Object.fromEntries(Object.entries(tints).map(([k, list]) => [k, list.map((c) => new THREE.Color(c))]));
    // building roofs: painted gravel (assets/art/rooftop-gravel.webp), tiled every 2 m by the shell shader
    this.roofMat = std({ color: 0xffffff, roughness: 0.95, map: artTexture('rooftop-gravel') });
    this.roofMat.map.repeat.set(5, 6);
    this.concreteMat = std({ color: 0x8d8a86, roughness: 0.85 });
    this.metalMat = std({ color: 0x5b616b, roughness: 0.45, metalness: 0.7 });
    stage('city:shops');
    this.shopMats = [];
    for (let i = 0; i < 4; i++) {
      const t = T.shopfrontTextures(i);
      this.shopMats.push(this.night_(std({ map: t.map, emissiveMap: t.emissive, emissive: 0xffffff, emissiveIntensity: 0.4, roughness: 0.5 }), 1.6, 0.35));
    }
    this.awningMats = [0xe3262e, 0x2f6bff, 0x18b86b, 0xffb400, 0x8f4dff].map((c) => std({ color: c, roughness: 0.7 }));
    stage('city:signs');
    // painted shop fronts per district (assets/art/shopfront-*.webp), lit from inside after dark
    this.shopArtMats = {};
    if (PA && PA.shops) for (const d of DISTRICTS) {
      const t = PA.shops[d.id];
      if (t) this.shopArtMats[d.id] = this.night_(std({ map: t.map, emissiveMap: t.night, emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 0.6 }), 1.4, 0.25);
    }
    this.signMats = [];
    const signs = [['HOTEL', '#ffd21a'], ['RAMEN', '#ff5a3d'], ['24/7', '#7dff4d'], ['ARCADE', '#ff4df0'], ['METRO', '#3fc6ff'], ['KARAOKE', '#ff7cf5'], ['TACOS', '#ffb400'],
      ['BUBBLE TEA', '#7affc8'], ['PIZZA', '#ff3d3d'], ['DINER', '#3ff6ff'], ['LAUNDRY', '#9fe8ff'], ['OPEN', '#ff3d5a']];
    for (const [t, c] of signs) this.signMats.push(new THREE.MeshBasicMaterial({ map: this.signTex(t, c), toneMapped: false, color: 0xffffff }));
    stage('city:billboards');
    this.boardMats = [];
    // rolling billboards: each material scrolls through four ads, out of step with the others
    for (let i = 0; i < 4; i++) {
      const bt = T.billboardAtlas(i);
      const m = this.night_(std({ map: bt, emissiveMap: bt, emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 0.5 }), 1.1, 0.3);
      m.userData.roll = { tex: bt, phase: i * 1.37, kick: 0 };
      this.boardMats.push(m);
    }
    stage('city:murals');
    // painted murals (assets/art/mural-1..4.webp, 4:1 strips that tile): about 12.8 m per repeat on a 40 m wall
    this.muralMats = [0, 1, 2, 3].map((i) => {
      const t = T.muralTexture(i % 3); t.repeat.set(2, 1);
      const m = std({ map: t, roughness: 0.9 });
      onArt(`mural-${i + 1}`, (im) => { const g = t.image.getContext('2d'); g.drawImage(im, 0, 0, t.image.width, t.image.height); t.repeat.set(3, 1); t.needsUpdate = true; });
      return m;
    });
    stage('city:ground');
    this.ground = {};
    const P = this.assets.photo;
    const PAVE_TILE = { tiles: 2.4, cobble: 1.6, asphalt: 3.2, boardwalk: 2.4, snow: 2.6 }; // metres per repeat
    this.photoGround = !!(P && P.tiles);
    for (const k of ['tiles', 'cobble', 'asphalt', 'boardwalk', 'snow']) {
      if (P && P[k]) {
        // photo paving (6.2m wide, 40m long platform slices)
        const ps = photoSet(P[k], 6.2 / PAVE_TILE[k], 40 / PAVE_TILE[k]);
        this.ground[k] = std({ map: ps.map, normalMap: ps.normal, roughnessMap: ps.rough, roughness: 1 });
        // the boardwalk is weathered, sun-darkened timber, so the gold coin line stands out on it
        if (k === 'boardwalk') this.ground[k].color.setHex(0x9c7458);
        // station tiles: the painted platform floor (assets/art/platform-floor.webp) over the photo's bumps
        if (k === 'tiles') onArt('platform-floor', (im) => {
          const t = ps.map.clone(); t.image = im; t.repeat.set(ps.map.repeat.x * 2.4 / 2, ps.map.repeat.y * 2.4 / 2); t.needsUpdate = true;
          this.ground[k].map = t; this.ground[k].normalScale.set(0.3, 0.3); this.ground[k].needsUpdate = true;
        });
        continue;
      }
      const t = T.pavementTextures(k);
      t.map.repeat.set(1, 10); t.normal.repeat.set(1, 10);
      this.ground[k] = std({ map: t.map, normalMap: t.normal, roughness: 0.85 });
    }
    stage('city:containers');
    // painted shipping containers (shared with the parkour stacks)
    this.containerMats = [0, 1, 2, 3, 4].map((i) => containerMaterial(i));
    this.snowMat = std({ color: 0xf4f8ff, roughness: 0.9 });
    // painted snack vending machine and ticket machine (assets/art), glowing a little after dark
    this.vendMats = ['station-vending', 'station-ticket-machine', 'station-vending'].map((n) => { const t = artTexture(n, false); return this.night_(std({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 0.35 }), 0.7, 0.25); });
    this.ledTex = T.ledBoardTexture();
    this.ledTex.repeat.set(0.35, 1);
    this.ledMat = new THREE.MeshBasicMaterial({ map: this.ledTex, toneMapped: false });
    this.clockMat = std({ map: T.clockFaceTexture(), roughness: 0.4, emissive: 0xffffff, emissiveMap: T.clockFaceTexture(), emissiveIntensity: 0.2 });
    this.handMat = new THREE.MeshBasicMaterial({ color: 0x15171c });
    this.clocks = [];
    this.aoMat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: T.verticalFadeTexture(), transparent: true, opacity: 0.55, depthWrite: false });
    this.sigGreen = new THREE.MeshBasicMaterial({ color: 0x3dff7a, toneMapped: false });
    this.sigRed = new THREE.MeshBasicMaterial({ color: 0xff2a3a, toneMapped: false });
    this.sigAmber = new THREE.MeshBasicMaterial({ color: 0xffb020, toneMapped: false });
    this.pineMat = std({ color: 0x24543a, roughness: 0.85, flatShading: true });
    this.bulbMats = [0xffd27a, 0xff6a8a, 0x7ad8ff, 0x9aff8a].map((c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false }));
    this.palmTrunkMat = std({ color: 0x8a6a48, roughness: 0.9 });
    this.palmLeafMat = std({ color: 0x3f9a4a, roughness: 0.7, side: THREE.DoubleSide });
    this.umbrellaMats = [['#ff5a5a', '#ffffff'], ['#3fb8e8', '#ffffff'], ['#ffd21a', '#ff6a3d']].map(([a, b]) => std({ map: T.umbrellaTexture(a, b), roughness: 0.6, side: THREE.DoubleSide }));
    this.warnMat = new THREE.SpriteMaterial({ map: this.assets.glow, color: 0xff2030, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
    this.leafMats = [0x3f9a3f, 0x5ab04a, 0x2f7f4f].map((c) => std({ color: c, roughness: 0.8, flatShading: true }));
    this.trunkMat = std({ color: 0x6a4a30, roughness: 0.9 });
    this.lampHeadMat = this.night_(std({ color: 0xfff0c8, emissive: 0xffe0a0, emissiveIntensity: 0.2 }), 3, 0.2);
    this.lampPoolMat = new THREE.MeshBasicMaterial({ map: this.assets.glow, color: 0xffc070, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 });
    this.lampGlow = new THREE.SpriteMaterial({ map: this.assets.glow, color: 0xffd9a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
    this.tunnelWallMat = std({ map: artTexture('tunnel-wall'), roughness: 0.85, side: THREE.DoubleSide });
    this.tunnelLightMat = new THREE.MeshBasicMaterial({ color: 0xd8c8a8 });
  }

  signTex(text, color) {
    const [c, g] = T.make(512, 128);
    g.fillStyle = '#0b0b14'; T.rr(g, 0, 0, 512, 128, 20); g.fill();
    g.strokeStyle = color; g.lineWidth = 7; T.rr(g, 8, 8, 496, 112, 16); g.stroke();
    let fs = 74; g.font = `900 ${fs}px "Arial Black", Impact, sans-serif`;
    while (g.measureText(text).width > 450 && fs > 24) { fs -= 2; g.font = `900 ${fs}px "Arial Black", Impact, sans-serif`; }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = color; g.shadowBlur = 24; g.fillStyle = color; g.fillText(text, 256, 68);
    g.shadowBlur = 0; g.globalAlpha = 0.7; g.fillStyle = '#fff'; g.fillText(text, 256, 68);
    const t = T.toTex(c);
    // painted neon signs (assets/art/sign-*.webp) for the words we have art for
    const art = { HOTEL: 'hotel', RAMEN: 'ramen', '24/7': '247', ARCADE: 'arcade', METRO: 'metro', KARAOKE: 'karaoke', TACOS: 'tacos', 'BUBBLE TEA': 'bubbletea', PIZZA: 'pizza', DINER: 'diner', LAUNDRY: 'laundry', OPEN: 'open' }[text];
    if (art) onArt('sign-' + art, (im) => { g.globalAlpha = 1; g.fillStyle = '#0b0b14'; g.fillRect(0, 0, 512, 128); g.drawImage(im, 0, 0, 512, 128); t.needsUpdate = true; });
    return t;
  }

  // station name sign: the painted blank sign (assets/art/station-sign-blank.webp) with the name on it
  stationSignTex(text, color) {
    const t = this.signTex(text, color);
    onArt('station-sign-blank', (im) => {
      const g = t.image.getContext('2d');
      g.clearRect(0, 0, 512, 128); g.drawImage(im, 0, 0, 512, 128);
      let fs = 58; g.font = `900 ${fs}px "Arial Black", Impact, sans-serif`;
      while (g.measureText(text).width > 420 && fs > 28) { fs -= 2; g.font = `900 ${fs}px "Arial Black", Impact, sans-serif`; }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = color; g.shadowBlur = 16; g.fillStyle = '#ffffff'; g.fillText(text, 256, 66); g.shadowBlur = 0;
      t.needsUpdate = true;
    });
    return t;
  }

  // ---------------- sky + lights ----------------
  buildSky() {
    this.skyU = {
      top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunColor: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3(-0.3, 0.6, -1) }, cloudColor: { value: new THREE.Color(1, 1, 1) },
      night: { value: 0 }, time: { value: 0 }, clouds: { value: 1 },
      pDay: { value: null }, pSun: { value: null }, pNight: { value: null }, wDay: { value: 1 }, wSun: { value: 0 }, wNight: { value: 0 }, paint: { value: 0 }, paintTint: { value: new THREE.Color(1, 1, 1) }, paintTintK: { value: 0 },
    };
    // painted skies (assets/art/sky-*.webp); faded in once all three have loaded
    const tl = new THREE.TextureLoader();
    let nSky = 0;
    for (const [k, u] of [['day', 'pDay'], ['sunset', 'pSun'], ['night', 'pNight']]) {
      tl.load(`assets/art/sky-${k}.webp`, (t) => {
        t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.MirroredRepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
        this.skyU[u].value = t;
        if (++nSky === 3) this.skyPainted = true;
      });
    }
    const mat = new THREE.ShaderMaterial({ uniforms: this.skyU, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(480, 32, 16), mat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
    this.skylineMats = {};
    this.skylineLightMats = {};
    for (const d of DISTRICTS) {
      const t = T.skylineTexture(d.id);
      t.base.repeat.set(2, 1); t.lights.repeat.set(2, 1);
      this.skylineMats[d.id] = new THREE.MeshBasicMaterial({ map: t.base, transparent: true, fog: false, depthWrite: false });
      this.skylineLightMats[d.id] = new THREE.MeshBasicMaterial({ map: t.lights, transparent: true, fog: false, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
    }
    const skyGeo = new THREE.PlaneGeometry(1500, 180);
    this.skyline = new THREE.Mesh(skyGeo, this.skylineMats.downtown);
    this.skyline.position.set(0, 55, -440);
    this.skyline.renderOrder = -9;
    this.scene.add(this.skyline);
    this.skylineLights = new THREE.Mesh(skyGeo, this.skylineLightMats.downtown);
    this.skylineLights.position.set(0, 55, -439.5);
    this.skylineLights.renderOrder = -8;
    this.scene.add(this.skylineLights);
    // painted landmarks on the horizon (assets/art/landmark-*.webp), one or two per district,
    // standing just in front of the skyline and hazed the same way
    this.landmarkMats = {};
    const lmGeo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    this.landmarks = [-62, 88].map((x) => {
      const m = new THREE.Mesh(lmGeo, null);
      m.position.set(x, -8, -432);
      m.userData.x0 = x;
      m.renderOrder = -7;
      m.visible = false;
      this.scene.add(m);
      return m;
    });
  }

  setLandmarks(dist) {
    const list = LANDMARKS[dist.id] || [];
    this.landmarks.forEach((m, i) => {
      const e = list[i];
      m.visible = !!e;
      if (!e) return;
      const [name, h] = e;
      m.material = this.landmarkMats[name] || (this.landmarkMats[name] = new THREE.MeshBasicMaterial({ map: artTexture('landmark-' + name, false), transparent: true, alphaTest: 0.02, fog: false, depthWrite: false }));
      m.scale.set(h * LANDMARK_ASPECT[name], h, 1);
    });
  }

  buildLights() {
    this.hemi = new THREE.HemisphereLight(0xdfefff, 0x5a5048, 1.1);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff2dc, 3);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 90;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.scene.fog = new THREE.Fog(0xb5d6f0, TEMPO.fogNear, TEMPO.fogFar);
  }

  // Sky reflections need float render targets (PMREM). They're optional so fragile GPUs can skip them.
  setReflections(on) {
    if (this._refl === on) return; // unchanged: don't force a shader rebuild
    this._refl = on;
    if (on && !this.envTex) this.makeEnvironment();
    this.scene.environment = on ? this.envTex : null;
    for (const m of STD_MATS) {
      if (m.userData.metal === undefined) m.userData.metal = m.metalness;
      m.metalness = on ? m.userData.metal : Math.min(m.userData.metal, 0.15);
      m.needsUpdate = true;
    }
  }

  makeEnvironment() {
    stage('reflections');
    const skies = this.assets.photo && this.assets.photo.skies;
    if (skies && skies.day) {
      // image-based lighting from real skies (day, sunset, night), picked by the time of day
      try {
        const pm = new THREE.PMREMGenerator(this.renderer);
        this.envs = {};
        for (const k of ['day', 'sunset', 'night']) if (skies[k]) this.envs[k] = pm.fromEquirectangular(skies[k]).texture;
        pm.dispose();
        this.envTex = this.envs.day;
        return;
      } catch (e) { this.envs = null; }
    }
    // a reflection map rendered from the sky, so chrome, glass and coins have something to reflect
    const pm = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const u = THREE.UniformsUtils.clone(this.skyU);
    u.paint.value = 0;
    u.top.value.setHex(0x3a7fd8); u.hor.value.setHex(0xd8e8f8); u.sunColor.value.setHex(0xfff0d0);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }', fragmentShader: SKY_FS, side: THREE.BackSide }));
    envScene.add(sky);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(10, 24), new THREE.MeshBasicMaterial({ color: 0x3a3a40 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -1;
    envScene.add(ground);
    this.envTex = pm.fromScene(envScene, 0.02).texture;
    pm.dispose();
  }

  setShadowQuality(size) {
    this.sun.castShadow = size > 0;
    size = size || 1024;
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    this.sun.shadow.mapSize.set(size, size);
  }

  // ---------------- track bed ----------------
  buildTrack() {
    const LEN = 300;
    this.envLen = LEN;
    const usePhoto = !!(this.assets.photo && this.assets.photo.ballast);
    const t = usePhoto ? null : T.trackTextures(LANE_W, TRACK_W); // painted stones only when there's no photo
    if (t) { t.map.repeat.set(1, LEN / 4); t.normal.repeat.set(1, LEN / 4); }
    this.trackTex = t;
    const geo = new THREE.PlaneGeometry(TRACK_W, LEN);
    geo.rotateX(-Math.PI / 2);
    const P = this.assets.photo;
    if (P && P.ballast) {
      // photo ballast (and snow / sand for the Frost Line and the Boardwalk), repeating every few
      // metres; the oil stains and rail shade come from a separate ambient-occlusion layer
      // tint: the photo gravel is lighter than real track bed, which made the sleepers disappear into it
      const set = (k, tile, tint, bump) => (P[k] ? { ...photoSet(P[k], TRACK_W / tile, LEN / tile), tile, tint, bump } : null);
      this.ballastSets = { stone: set('ballast', 2.1, 0x8f8578, 1.6), snow: set('snow', 2.4, 0xf2f6fb, 1), sand: set('sand', 2.4, 0xd8c8b0, 1.2) };
      this.trackAO = T.trackOverlay(LANE_W, TRACK_W);
      this.trackAO.repeat.set(1, LEN / 4);
      const b = this.ballastSets.stone;
      this.track = new THREE.Mesh(geo, std({ map: b.map, normalMap: b.normal, roughnessMap: b.rough, roughness: 1, aoMap: this.trackAO, aoMapIntensity: 1, color: b.tint, normalScale: new THREE.Vector2(b.bump, b.bump) }));
      this.ballastSet = b;
    } else this.track = new THREE.Mesh(geo, std({ map: t.map, normalMap: t.normal, roughness: 0.95 }));
    this.track.position.set(0, 0, -LEN / 2 + 30);
    this.track.receiveShadow = true;
    this.root.add(this.track);
    // ballast variants for the snowy and sandy districts, painted over the same stones
    if (t) {
      this.ballast = { stone: t.map, snow: T.ballastVariant(t.map.image, 'snow'), sand: T.ballastVariant(t.map.image, 'sand') };
      for (const k of ['snow', 'sand']) this.ballast[k].repeat.copy(t.map.repeat);
    }
    // sleepers: real geometry (one instanced mesh) so they catch light and parallax like the rails do
    const st = T.sleeperTextures(P);
    this.sleeperTex = st;
    this.sleeperMat = std({ map: st.concrete, roughness: 0.85 });
    // (a monoblock sleeper: its top is narrower than its base, so the sides catch the light)
    const slBody = new THREE.BoxGeometry(2.5, 0.075, 0.28);
    { const pa = slBody.attributes.position; for (let i = 0; i < pa.count; i++) if (pa.getY(i) > 0) { pa.setX(i, pa.getX(i) * 0.975); pa.setZ(i, pa.getZ(i) * 0.78); } slBody.translate(0, 0.0375, 0); slBody.computeVertexNormals(); }
    const slGeo = mergeGeometries([
      slBody.toNonIndexed(),
      boxes([[2.58, 0.03, 0.36, 0, 0.012, 0]]), // packed ballast lip around the base
    ]);
    const SL_N = Math.ceil(LEN / SLEEPER_GAP);
    const sleepers = new THREE.InstancedMesh(slGeo, this.sleeperMat, SL_N * 3);
    const m4 = new THREE.Matrix4();
    for (let l = 0; l < 3; l++) for (let k = 0; k < SL_N; k++) sleepers.setMatrixAt(l * SL_N + k, m4.makeTranslation((l - 1) * LANE_W, 0, 30 - k * SLEEPER_GAP));
    sleepers.receiveShadow = true;
    sleepers.frustumCulled = false;
    this.sleepers = sleepers;
    this.root.add(sleepers);
    // rail fastenings on the near sleepers (the close camera sees them; further out they'd be lost in
    // the fog anyway): a rubber pad under each rail and a steel clip either side of its foot
    const fx = [];
    for (const s of [-0.53, 0.53]) {
      fx.push([0.22, 0.012, 0.2, s, 0.081, 0]);
      for (const c of [-0.105, 0.105]) fx.push([0.055, 0.04, 0.09, s + c, 0.095, 0], [0.03, 0.02, 0.05, s + c * 1.25, 0.12, 0]);
    }
    const FX_N = Math.ceil((30 + 75) / SLEEPER_GAP);
    const fast = new THREE.InstancedMesh(boxes(fx), std({ color: 0x3b3e46, metalness: 0.6, roughness: 0.5 }), FX_N * 3);
    for (let l = 0; l < 3; l++) for (let k = 0; k < FX_N; k++) fast.setMatrixAt(l * FX_N + k, m4.makeTranslation((l - 1) * LANE_W, 0, 30 - k * SLEEPER_GAP));
    fast.frustumCulled = false;
    sleepers.add(fast); // scrolls with the sleepers
    // rails: a steel web and a polished head. At night the heads pick up the district's neon.
    // (3.39: weathered brown flanks under a bright running strip, the way real rail looks up close)
    const railWeb = [], railHead = [];
    for (let l = 0; l < 3; l++) for (const s of [-0.53, 0.53]) {
      railWeb.push(boxes([[0.07, 0.12, LEN, (l - 1) * LANE_W + s, 0.06, 0], [0.16, 0.025, LEN, (l - 1) * LANE_W + s, 0.0125, 0], [0.12, 0.045, LEN, (l - 1) * LANE_W + s, 0.1425, 0]]));
      railHead.push(boxes([[0.075, 0.01, LEN, (l - 1) * LANE_W + s, 0.166, 0]]));
    }
    const railMesh = new THREE.Mesh(mergeGeometries(railWeb), this.railWebMat = std({ color: 0x75604f, metalness: 0.55, roughness: 0.62 }));
    this.railHeadMat = std({ color: 0xd6dae2, metalness: 0.95, roughness: 0.22, emissive: 0x000000 });
    const headMesh = new THREE.Mesh(mergeGeometries(railHead), this.railHeadMat);
    for (const m of [railMesh, headMesh]) { m.position.z = -LEN / 2 + 30; m.receiveShadow = true; this.root.add(m); }
    // far ground under the city
    const fg = new THREE.Mesh(new THREE.PlaneGeometry(400, LEN + 100), std({ color: 0x34363c, roughness: 1 }));
    this.farGround = fg;
    fg.rotation.x = -Math.PI / 2;
    fg.position.set(0, -0.02, -LEN / 2 + 30);
    this.root.add(fg);
  }

  // ---------------- recycled scenery ----------------
  buildStrips() {
    const innerX = TRACK_W / 2;
    this.strips = [];
    for (const side of [-1, 1]) {
      // platforms (40m segments so the paving changes with the district)
      this.strips.push(new Strip(this, (d) => {
        const dist = districtAt(d + 20);
        const key = 'plat_' + dist.ground + side;
        const pool = this.pool(key, () => this.instancedObj(key, () => this.makePlatform(side, dist.ground)));
        const obj = pool.get();
        if (!obj.parent) this.root.add(obj);
        return { d, len: 40, obj, release: () => pool.put(obj) };
      }));
      // buildings
      this.strips.push(new Strip(this, (d) => {
        if (inTunnel(d) || inTunnel(d + 12)) return { d, len: 4 };
        const dist = districtAt(d);
        if (dist.seaRight && side > 0) return { d, len: 12 }; // open sea view
        // the Rooftop Line runs at roof level: the row beside the track is low blocks whose roofs (parapets,
        // tanks, AC units) sit around the rails, with now and then a tall tower standing further back
        const tall = dist.elevated && Math.random() < 0.22;
        const key = 'bld_' + dist.id + (dist.elevated ? (tall ? '_tall' : '_low') : '');
        const pool = this.pool(key, () => this.makeBuilding(dist.elevated ? { ...dist, h: tall ? [28, 42] : [9.5, 14.5], roofKit: !tall } : dist));
        const obj = pool.get();
        if (!obj.parent) this.root.add(obj);
        const w = obj.userData.w, dep = obj.userData.dep;
        const set = dist.id === 'harbor' ? rand(2, 8) : tall ? rand(9, 16) : rand(0.5, 2.5);
        obj.position.x = side * (innerX + 6 + set + w / 2);
        obj.position.y = dist.elevated ? -ROOF_DROP : 0;
        this.dressBuilding(obj, dist, side);
        return { d, len: dep, gap: dist.id === 'harbor' ? rand(2, 10) : dist.id === 'foundry' ? rand(3, 9) : rand(0.3, 3), obj, release: () => pool.put(obj) };
      }, -40));
      // street props
      this.strips.push(new Strip(this, (d) => {
        if (inTunnel(d)) return { d, len: 6 };
        if (nearStation(d, 6)) return { d, len: 6 };
        const dist = districtAt(d);
        let kind = dist.props;
        if (Math.random() < dist.boards * 0.35) kind = 'billboard';
        else if ((kind !== 'containers' && kind !== 'stacks') || Math.random() < 0.5) {
          // a painted cut-out from this district's set (drawn by PropCutouts)
          const set = PROP_SETS[dist.id] || PROP_SETS.downtown;
          const name = set[Math.floor(Math.random() * set.length)], a = PROP_ART[name];
          const obj = new THREE.Object3D();
          obj.userData.cut = { cell: a[0], fh: a[1], h: a[2] * rand(0.92, 1.08), x: side * (TRACK_W / 2 + 4.6 + rand(-0.4, 0.6)), y: 0.55, flip: side > 0, lamp: LAMP_PROP.test(name) };
          const big = a[2] > 4;
          return { d, len: 1, gap: big ? rand(9, 15) : rand(6, 11), obj, release: () => {} };
        }
        if (kind === 'billboard') {
          const bi = Math.floor(Math.random() * this.boardMats.length);
          const key = 'bbprop' + side + '_' + bi;
          const pool = this.pool(key, () => this.instancedObj(key, () => { const t = this.makeProp('billboard', side); t.userData.board.material = this.boardMats[bi]; return t; }));
          const obj = pool.get();
          if (!obj.parent) this.root.add(obj);
          return { d, len: 1, gap: rand(14, 20), obj, release: () => pool.put(obj) };
        }
        if (INSTANCED_PROPS.has(kind)) {
          // drawn through a shared instancer; three variants of each keep some variety
          const key = 'iprop_' + kind + side + '_' + Math.floor(Math.random() * 3);
          const pool = this.pool(key, () => this.instancedObj(key, () => this.makeProp(kind, side)));
          const obj = pool.get();
          if (!obj.parent) this.root.add(obj);
          return { d, len: 1, gap: kind === 'trees' ? rand(9, 14) : rand(14, 20), obj, release: () => pool.put(obj) };
        }
        const key = 'prop_' + kind + side;
        const pool = this.pool(key, () => this.makeProp(kind, side));
        const obj = pool.get();
        if (!obj.parent) this.root.add(obj);
        if (kind === 'billboard') obj.userData.board.material = pick(this.boardMats);
        if (kind === 'containers') this.dressContainers(obj);
        return { d, len: 1, gap: kind === 'containers' ? rand(8, 16) : kind === 'stacks' ? rand(18, 30) : kind === 'trees' ? rand(9, 14) : rand(14, 20), obj, release: () => pool.put(obj) };
      }, -20 + side * 6));
      // back walls with murals
      this.strips.push(new Strip(this, (d) => {
        const dist = districtAt(d + 20);
        if (!dist.wall || inTunnel(d) || inTunnel(d + 40) || nearStation(d) || nearStation(d + 40)) return { d, len: 40 };
        if (dist.elevated) {
          const pool = this.pool('parapet' + side, () => this.makeParapet(side));
          const obj = pool.get();
          if (!obj.parent) this.root.add(obj);
          return { d, len: 40, obj, release: () => pool.put(obj) };
        }
        const key = 'wall' + side;
        const pool = this.pool(key, () => this.makeWall(side));
        const obj = pool.get();
        if (!obj.parent) this.root.add(obj);
        obj.userData.mural.material = pick(this.muralMats);
        return { d, len: 40, obj, release: () => pool.put(obj) };
      }));
    }
    // overhead catenary gantries
    this.strips.push(this.gantryStrip = new Strip(this, (d) => {
      if (inTunnel(d)) return { d, len: 6 };
      const pool = this.pool('gantry', () => this.instancedObj('gantry', () => this.makeGantry()));
      const obj = pool.get();
      obj.userData.camHide = 7.4; // camera heights above this pass through its beams (at 9.1-9.9)
      if (!obj.parent) this.root.add(obj);
      this.setSignals(obj);
      return { d, len: 1, gap: 29, obj, release: () => pool.put(obj) };
    }, 10));
    // elevated rail viaducts crossing over the line, with trains rumbling across
    this.viaducts = new Strip(this, (d) => {
      const di = districtAt(d);
      if (inTunnel(d) || inTunnel(d + 10) || di.id === 'beach' || di.id === 'frost') return { d, len: 60 };
      const pool = this.pool('viaduct', () => this.makeViaduct());
      const obj = pool.get();
      if (!obj.parent) this.root.add(obj);
      const u = obj.userData;
      u.t = rand(0, 4); u.dir = Math.random() < 0.5 ? 1 : -1; u.speed = rand(18, 26);
      return { d, len: 5, gap: rand(320, 560), obj, release: () => pool.put(obj) };
    }, 180);
    this.strips.push(this.viaducts);

    // stations
    this.strips.push(new Strip(this, (d) => {
      const st = stationAt(d + 0.01);
      if (!st) {
        // jump to the next station start
        let next = Math.ceil((d + 0.02) / 4) * 4;
        while (!stationAt(next + 0.01) && next < d + 3 * SEG) next += 4;
        return { d: next, len: 0 };
      }
      const idx = Math.round((d - st.start) / STATION_SEG);
      const pool = this.pool('station', () => this.makeStationSeg());
      const obj = pool.get();
      if (!obj.parent) this.root.add(obj);
      this.dressStation(obj, st, idx);
      return { d, len: STATION_SEG, obj, release: () => pool.put(obj) };
    }, 0));

    // tunnels
    this.strips.push(new Strip(this, (d) => {
      if (!inTunnel(d + 0.01)) {
        // jump the cursor to the next tunnel start
        const k = Math.max(1, Math.ceil((d + TUN_IN) / SEG));
        let next = k * SEG - TUN_IN;
        if (next <= d) next = (k + 1) * SEG - TUN_IN;
        return { d: next, len: 0 };
      }
      const k = Math.round(d / SEG);
      const isStart = Math.abs(d - (k * SEG - TUN_IN)) < 0.01;
      const pool = this.pool('tunnel', () => this.makeTunnelSeg());
      const obj = pool.get();
      if (!obj.parent) this.root.add(obj);
      const portal = obj.userData.portal;
      portal.visible = isStart;
      if (isStart) {
        portal.userData.sign.material = this.portalSign(districtAt(k * SEG + 1));
        portal.userData.hill.material = this.hillMat(districtAt(k * SEG - 1));
        const into = districtAt(k * SEG + 1);
        portal.userData.neon.material = this.portalNeon(into);
        for (const [i, r] of portal.userData.ridges.entries()) r.material = this.ridgeMat(districtAt(k * SEG - 1), i);
      }
      const end = k * SEG + TUN_OUT;
      return { d, len: Math.min(20, end - d), obj, release: () => pool.put(obj) };
    }, 0));
  }

  // neon tube round the arch in the colour of the district on the other side
  portalNeon(dist) {
    if (!this._portalNeon) this._portalNeon = {};
    return this._portalNeon[dist.id] || (this._portalNeon[dist.id] = new THREE.MeshBasicMaterial({ color: new THREE.Color(dist.color).multiplyScalar(1.6), toneMapped: false }));
  }

  // far hill silhouettes behind the portal, each layer paler (further into the haze)
  ridgeMat(dist, layer) {
    if (!this._ridgeMats) this._ridgeMats = {};
    const key = dist.id + layer;
    if (!this._ridgeMats[key]) {
      // (out past the fog distance, so they're tinted towards the sky's haze by hand each frame)
      const m = new THREE.MeshBasicMaterial({ fog: false });
      m.userData.base = new THREE.Color(this.hillMat(dist).color).multiplyScalar(0.5);
      m.userData.k = 0.35 + layer * 0.2;
      m.color.copy(m.userData.base).lerp(this.scene.fog.color, m.userData.k);
      this._ridgeMats[key] = m;
    }
    return this._ridgeMats[key];
  }

  portalSign(dist) {
    if (!this._portalSigns) this._portalSigns = {};
    if (!this._portalSigns[dist.id]) this._portalSigns[dist.id] = new THREE.MeshBasicMaterial({ map: this.signTex(dist.name, dist.color), toneMapped: false });
    return this._portalSigns[dist.id];
  }

  makePlatform(side, ground) {
    const g = new THREE.Group();
    const W = 6.2, H = 0.55;
    const top = new THREE.PlaneGeometry(W, 40);
    top.rotateX(-Math.PI / 2);
    // u = 0 at the inner (track) edge on both sides
    const uv = top.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const x = top.attributes.position.getX(i);
      uv.setX(i, side > 0 ? (x + W / 2) / W : (W / 2 - x) / W);
    }
    top.translate(0, H, -20);
    const m = new THREE.Mesh(top, this.ground[ground]);
    m.receiveShadow = true;
    g.add(m);
    const edge = new THREE.Mesh(boxes([[0.3, H, 40, 0, H / 2, -20]]), this.concreteMat);
    edge.position.x = -side * (W / 2 - 0.15);
    g.add(edge);
    if (this.photoGround) {
      // photo paving has no painted safety line, so the tactile strip is its own strip
      const em = (this.edgeMats || (this.edgeMats = {}))[ground] || (this.edgeMats[ground] = std({ map: T.edgeStripTexture(ground), roughness: 0.6 }));
      em.map.repeat.set(1, 40 / 1.2);
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 40).rotateX(-Math.PI / 2).translate(0, H + 0.006, -20), em);
      strip.position.x = -side * (W / 2 - 0.6);
      strip.receiveShadow = true;
      g.add(strip);
    }
    g.position.x = side * (TRACK_W / 2 + W / 2);
    return g;
  }

  makeBuilding(dist) {
    const g = new THREE.Group();
    const harbor = dist.id === 'harbor';
    const w = harbor ? rand(10, 18) : rand(7, 12);
    const h = rand(dist.h[0], dist.h[1]);
    const dep = harbor ? rand(14, 24) : rand(9, 16);
    const shop = Math.random() < dist.shops;
    const base = shop ? 4.6 : 0;
    // the walls, roof, shop floor and snow cap are drawn by ShellInstancer from this description
    g.userData = { w, h, dep, kind: pick(dist.facades), shell: { base, shop, snow: !!dist.snow, fk: 'panel', ft: 0, si: 0 } };
    // roof clutter: shared unit shapes, placed and scaled per building, so every building's parapets,
    // tanks and AC units are drawn together (one draw call each) instead of one merged mesh per roof
    const detail = new THREE.Group(); // small parts, hidden in the distance
    g.add(detail);
    if (!this.tankMat) { this.tankMat = std({ map: artTexture('water-tank'), roughness: 0.8 }); this.acMat = std({ map: artTexture('ac-unit', false), roughness: 0.6 }); }
    const unit = this.sharedGeo('unitBox', () => new THREE.BoxGeometry(1, 1, 1));
    const part = (geo, mat, sx, sy, sz, x, y, z, rx = 0) => {
      const m = this.shared(new THREE.Mesh(geo, mat));
      m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.rotation.x = rx;
      detail.add(m);
      return m;
    };
    for (const [sx, sy, sz, x, y, z] of [[w, 0.8, 0.3, 0, h + 0.4, -0.15], [w, 0.8, 0.3, 0, h + 0.4, -dep + 0.15], [0.3, 0.8, dep, -w / 2 + 0.15, h + 0.4, -dep / 2], [0.3, 0.8, dep, w / 2 - 0.15, h + 0.4, -dep / 2]]) part(unit, this.metalMat, sx, sy, sz, x, y, z);
    if (harbor) {
      // sawtooth warehouse roof
      for (let z = 0; z < dep - 3; z += 4) part(unit, this.metalMat, w, 0.2, 4.4, 0, h + 1.2, -z - 2, -0.5);
    } else {
      if (Math.random() < 0.6) {
        const tx = rand(-w / 4, w / 4), tz = -dep * 0.6;
        const tankGeo = this.sharedGeo('roofTank', () => { const t = cyl(1.2, 1.2, 2.2, 0, 0, 0, 0, 14); const uv = t.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 2); return t; }); // staves around the tank
        part(tankGeo, this.tankMat, 1, 1, 1, tx, h + 2.9, tz);
        part(this.sharedGeo('roofTankCap', () => cyl(0.1, 1.3, 0.9, 0, 0, 0, 0, 14)), this.metalMat, 1, 1, 1, tx, h + 4.45, tz);
        for (const [ox, oz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) part(unit, this.metalMat, 0.15, 1.8, 0.15, tx + ox, h + 0.9, tz + oz);
      }
      part(unit, this.acMat, 1.4, 1.2, 1.2, rand(-w / 3, w / 3), h + 0.6, -dep * 0.3);
      part(unit, this.acMat, 1.2, 1.0, 1.0, rand(-w / 3, w / 3), h + 0.5, -dep * 0.75);
      if (Math.random() < 0.4) part(unit, this.metalMat, 0.12, 6, 0.12, w / 3, h + 3, -dep / 2);
      if (dist.roofKit) {
        // a roof you look across from the train: a row of AC units, a stair hut, vent stacks and a skylight
        for (let i = 0; i < 3; i++) part(unit, this.acMat, 1.3, 1.1, 1.1, -w / 2 + 1.4 + i * 1.6, h + 0.55, -1.6);
        const hx = rand(-w / 4, w / 4);
        part(unit, this.metalMat, 2.6, 2.4, 2.4, hx, h + 1.2, -dep * 0.5);
        part(unit, this.metalMat, 2.9, 0.18, 2.7, hx, h + 2.45, -dep * 0.5);
        for (const vz of [0.35, 0.8]) part(this.sharedGeo('ventStack', () => cyl(0.22, 0.22, 1.6, 0, 0, 0, 0, 10)), this.metalMat, 1, 1, 1, w / 2 - 1.2, h + 0.8, -dep * vz);
        if (!this.skylightMat) this.skylightMat = std({ color: 0x86aacb, roughness: 0.12, metalness: 0.6 });
        part(unit, this.skylightMat, 2.4, 0.35, 1.8, -w / 4, h + 0.2, -dep * 0.78);
      }
    }
    if (dist.snow && shop) {
      const cap = this.shared(new THREE.Mesh(this.sharedGeo('awningSnow', () => new THREE.BoxGeometry(1.8, 0.18, 1)), this.snowMat)); // snow on the awning
      cap.scale.z = dep - 0.8;
      cap.position.set(0, base - 0.05, -dep / 2);
      detail.add(cap);
      g.userData.snowCap = cap;
    }
    // ground floor shops + awning
    if (shop) {
      const aw = this.shared(new THREE.Mesh(this.sharedGeo('awning', () => awningGeo(0)), pick(this.awningMats)));
      if (!this.awningWhite) this.awningWhite = std({ color: 0xf3efe6, roughness: 0.75 });
      aw.add(this.shared(new THREE.Mesh(this.sharedGeo('awningW', () => awningGeo(1)), this.awningWhite)));
      aw.add(this.shared(new THREE.Mesh(this.sharedGeo('awningF', () => awningFrame()), this.metalMat)));
      aw.scale.z = dep - 1;
      aw.position.set(0, base - 0.2, -dep / 2);
      detail.add(aw);
      g.userData.awning = aw;
    }
    // facade sign facing the track + optional rooftop billboard facing the runner
    const sign = this.shared(new THREE.Mesh(this.sharedGeo('sign', () => new THREE.PlaneGeometry(6, 1.5)), this.signMats[0]));
    sign.position.set(0, Math.min(h - 2, rand(6, 14)), -dep * rand(0.3, 0.7));
    detail.add(sign);
    g.userData.sign = sign;
    const ao = this.shared(new THREE.Mesh(this.sharedGeo('ao', () => new THREE.PlaneGeometry(1, 3.2)), this.aoMat));
    ao.scale.x = dep;
    ao.position.set(0, 1.6, -dep / 2);
    detail.add(ao);
    g.userData.ao = ao;
    const board = new THREE.Group();
    const panel = this.shared(new THREE.Mesh(this.sharedGeo('roofBoard', () => new THREE.PlaneGeometry(3.6, 7.2)), this.boardMats[0]));
    panel.position.y = 4.9;
    board.add(panel);
    board.add(this.shared(new THREE.Mesh(this.sharedGeo('roofBoardFrame', () => boxes([[0.2, 8.6, 0.2, -1.3, 4.3, -0.2], [0.2, 8.6, 0.2, 1.3, 4.3, -0.2], [3.8, 0.2, 0.3, 0, 1.2, -0.2], [3.8, 0.2, 0.3, 0, 8.6, -0.2]])), this.metalMat)));
    board.position.set(0, h, -1.5);
    g.add(board);
    g.userData.board = board;
    if (h > 26) {
      const warn = new THREE.Sprite(this.warnMat);
      warn.scale.set(2.2, 2.2, 1);
      warn.position.set(0, h + 1.1, -dep / 2);
      detail.add(warn);
    }
    g.userData.boardPanel = panel;
    g.userData.detail = detail;
    return g;
  }

  dressBuilding(g, dist, side) {
    const u = g.userData;
    const sh = u.shell;
    sh.fk = pick(this.artFacades[dist.id] || dist.facades);
    sh.sa = this.shopArtMats[dist.id] ? dist.id : null;
    sh.ft = Math.floor(Math.random() * this.facadeMats[sh.fk].length);
    sh.si = Math.floor(Math.random() * this.shopMats.length);
    if (u.awning) u.awning.material = pick(this.awningMats);
    u.sign.visible = Math.random() < dist.signs;
    u.sign.material = pick(this.signMats);
    u.board.visible = Math.random() < dist.boards * 0.5;
    u.boardPanel.material = pick(this.boardMats);
    // facade-facing details turn toward the track
    u.sign.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    u.sign.position.x = side < 0 ? u.w / 2 + 0.08 : -u.w / 2 - 0.08;
    if (u.awning) { u.awning.position.x = side < 0 ? u.w / 2 + 0.8 : -u.w / 2 - 0.8; u.awning.rotation.y = side < 0 ? 0 : Math.PI; }
    u.ao.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    u.ao.position.x = side < 0 ? u.w / 2 + 0.03 : -u.w / 2 - 0.03;
    u.board.rotation.y = side < 0 ? 0.35 : -0.35;
  }

  makeProp(kind, side) {
    const g = new THREE.Group();
    const px = side * (TRACK_W / 2 + 4.6);
    if (kind === 'lamps') {
      const G = (k, make) => this.sharedGeo(k + side, make); // shared, so every lamp merges into one draw per part
      g.add(new THREE.Mesh(G('lampPole', () => mergeGeometries([cyl(0.08, 0.12, 5, px, 3.05, 0, 0, 8), boxes([[1.1, 0.12, 0.12, px - side * 0.5, 5.5, 0]])])), this.metalMat));
      const head = new THREE.Mesh(G('lampHead', () => boxes([[0.7, 0.14, 0.35, px - side * 0.95, 5.42, 0]])), this.lampHeadMat);
      g.add(head);
      const glow = new THREE.Sprite(this.lampGlow);
      glow.scale.set(5, 5, 1);
      glow.position.set(px - side * 0.95, 5.2, 0);
      g.add(glow);
      // warm pool of light on the pavement under the lamp (fades in at night)
      const pool = new THREE.Mesh(this.poolGeo || (this.poolGeo = new THREE.PlaneGeometry(5, 5).rotateX(-Math.PI / 2)), this.lampPoolMat);
      pool.position.set(px - side * 0.95, 0.57, 0);
      g.add(pool);
      (this.lampPools || (this.lampPools = [])).push(pool);
      g.add(new THREE.Mesh(G('lampBench', () => boxes([[1.6, 0.1, 0.5, px + side * 1.2, 1.0, 2], [0.1, 0.45, 0.4, px + side * 0.6, 0.78, 2], [0.1, 0.45, 0.4, px + side * 1.8, 0.78, 2]])), this.metalMat));
    } else if (kind === 'stacks') {
      // the Foundry: a tall banded chimney with a glowing rim, a squat furnace shed and a pipe run
      const G = (k, make) => this.sharedGeo(k + side, make);
      const sx = px + side * 3.2;
      const fm = this.foundryMats || (this.foundryMats = {
        brick: std({ color: 0x7a3a2a, roughness: 0.9 }),
        band: std({ color: 0xe8e0d8, roughness: 0.7 }),
        rim: new THREE.MeshBasicMaterial({ color: 0xff8a30, toneMapped: false }),
        shed: std({ color: 0x4a4e58, roughness: 0.6, metalness: 0.5 }),
        door: new THREE.MeshBasicMaterial({ color: 0xff6a1a, toneMapped: false }),
      });
      g.add(new THREE.Mesh(G('stackBody', () => cyl(0.8, 1.2, 22, sx, 11.5, 0, 0, 14)), fm.brick));
      g.add(new THREE.Mesh(G('stackBands', () => mergeGeometries([cyl(0.88, 0.88, 0.9, sx, 19.6, 0, 0, 14), cyl(0.92, 0.92, 0.9, sx, 17.2, 0, 0, 14)])), fm.band));
      g.add(new THREE.Mesh(G('stackRim', () => new THREE.TorusGeometry(0.78, 0.11, 6, 18).rotateX(Math.PI / 2).translate(sx, 22.5, 0)), fm.rim));
      g.add(new THREE.Mesh(G('stackShed', () => boxes([[3.4, 2.6, 4.2, sx - side * 0.4, 1.9, 3.2], [3.8, 0.3, 4.6, sx - side * 0.4, 3.3, 3.2]])), fm.shed));
      g.add(new THREE.Mesh(G('stackDoor', () => boxes([[0.06, 1.5, 1.6, sx - side * 2.13, 1.35, 3.2]])), fm.door));
      g.add(new THREE.Mesh(G('stackPipe', () => mergeGeometries([cyl(0.22, 0.22, 7.5, sx - side * 1.5, 4.4, -3.5, 0, 10).rotateX(Math.PI / 2), cyl(0.22, 0.22, 3.4, sx - side * 1.5, 2.6, -7.2, 0, 10)])), fm.shed));
      const glow = new THREE.Sprite(this.lampGlow); glow.scale.set(5, 4, 1); glow.position.set(sx, 22.8, 0); g.add(glow);
      const doorGlow = new THREE.Sprite(this.lampGlow); doorGlow.scale.set(3.5, 3, 1); doorGlow.position.set(sx - side * 2.4, 1.4, 3.2); g.add(doorGlow);
      g.children.forEach((m) => { if (m.isMesh) m.castShadow = true; });
    } else if (kind === 'trees') {
      g.add(new THREE.Mesh(this.sharedGeo('treeTrunk' + side, () => cyl(0.16, 0.24, 3, px, 2.05, 0, 0, 8)), this.trunkMat));
      const leaves = [];
      for (let i = 0; i < 3; i++) leaves.push(new THREE.IcosahedronGeometry(rand(1.1, 1.6), 0).translate(px + rand(-0.6, 0.6), 3.8 + i * 0.8, rand(-0.6, 0.6)));
      const tree = new THREE.Mesh(mergeGeometries(leaves), pick(this.leafMats));
      tree.castShadow = true;
      g.add(tree);
      g.add(new THREE.Mesh(this.sharedGeo('treeBase' + side, () => cyl(0.8, 0.8, 0.3, px, 0.7, 0, 0, 12)), this.concreteMat));
    } else if (kind === 'pines') {
      const parts = [cyl(0.14, 0.2, 1.2, px, 1.15, 0, 0, 8)];
      const snow = [];
      for (let i = 0; i < 3; i++) {
        const r0 = 1.5 - i * 0.38, y0 = 1.6 + i * 1.05;
        parts.push(new THREE.ConeGeometry(r0, 1.7, 9).translate(px, y0 + 0.85, 0).toNonIndexed());
        snow.push(new THREE.ConeGeometry(r0 * 0.55, 0.5, 9).translate(px, y0 + 1.45, 0).toNonIndexed());
      }
      const tree = new THREE.Mesh(this.sharedGeo('pine' + side, () => mergeGeometries(parts)), this.pineMat);
      tree.castShadow = true;
      g.add(tree);
      g.add(new THREE.Mesh(this.sharedGeo('pineSnow' + side, () => mergeGeometries(snow)), this.snowMat));
      const bulbs = [];
      for (let i = 0; i < 22; i++) {
        const t = i / 22, a = t * Math.PI * 7, rr = 1.45 - t * 1.15;
        bulbs.push(new THREE.SphereGeometry(0.07, 6, 4).translate(px + Math.cos(a) * rr, 1.8 + t * 3.3, Math.sin(a) * rr));
      }
      g.add(new THREE.Mesh(this.sharedGeo('pineBulbs' + side, () => mergeGeometries(bulbs)), pick(this.bulbMats)));
      g.add(new THREE.Mesh(this.sharedGeo('pineStar' + side, () => new THREE.OctahedronGeometry(0.22).translate(px, 5.25, 0)), this.bulbMats[0]));
    } else if (kind === 'palms') {
      if (Math.random() < 0.7) {
        // curved palm trunk made of tapered segments, fronds drooping from the crown
        const segs = [];
        let x = px, y = 0.55;
        const lean = side * (0.08 + Math.random() * 0.1);
        for (let i = 0; i < 7; i++) {
          const h = 0.9;
          segs.push(cyl(0.2 - i * 0.015, 0.22 - i * 0.015, h, x, y + h / 2, 0, -lean * 0.6, 8));
          x += lean * h * (0.6 + i * 0.15); y += h * 0.98;
        }
        g.add(new THREE.Mesh(mergeGeometries(segs), this.palmTrunkMat));
        const fronds = [];
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const fr = new THREE.BoxGeometry(2.6, 0.05, 0.5);
          fr.translate(1.3, 0, 0); fr.rotateZ(-0.45 - Math.random() * 0.2); fr.rotateY(a);
          fr.translate(x, y, 0);
          fronds.push(fr.toNonIndexed());
        }
        for (let i = 0; i < 3; i++) fronds.push(new THREE.SphereGeometry(0.16, 8, 6).translate(x + Math.cos(i * 2) * 0.25, y - 0.2, Math.sin(i * 2) * 0.25).toNonIndexed());
        const crown = new THREE.Mesh(mergeGeometries(fronds), this.palmLeafMat);
        crown.castShadow = true;
        g.add(crown);
      } else {
        const mat = pick(this.umbrellaMats);
        const um = new THREE.Mesh(new THREE.ConeGeometry(1.4, 0.55, 16, 1, true), mat);
        um.position.set(px, 2.75, 0); um.castShadow = true;
        g.add(um);
        g.add(new THREE.Mesh(mergeGeometries([cyl(0.04, 0.04, 2.3, px, 1.65, 0, 0, 6), boxes([[0.7, 0.08, 1.6, px + side * 0.9, 0.85, 0.5, -0.25], [0.7, 0.08, 1.6, px - side * 0.9, 0.85, -0.4, 0.25]])]), this.palmTrunkMat));
      }
    } else if (kind === 'containers') {
      const meshes = [];
      for (let i = 0; i < 6; i++) {
        // shared geometry, five shared materials: every container on screen is at most five draw calls
        const m = this.shared(new THREE.Mesh(this.containerGeo || (this.containerGeo = containerUV(new THREE.BoxGeometry(2.5, 2.6, 6.1).translate(0, 1.3, 0), 6.1)), this.containerMats[0]));
        g.add(m);
        meshes.push(m);
      }
      g.userData.containers = meshes;
      g.userData.side = side;
    } else if (kind === 'billboard') {
      // a proper roadside billboard: framed panel on two legs, catwalk and floodlights
      const bb = new THREE.Group();
      bb.position.set(side * (TRACK_W / 2 + 5.4), 0.55, 0);
      bb.rotation.y = side < 0 ? 0.32 : -0.32;
      const W = 3.6, H = 7.2, Y = 7.7; // portrait, the shape of the painted posters
      const panel = new THREE.Mesh(this.bbPanelGeo || (this.bbPanelGeo = new THREE.PlaneGeometry(W, H)), this.boardMats[0]);
      panel.position.set(0, Y, 0.02);
      bb.add(panel);
      g.userData.board = panel;
      const frame = this.bbFrameGeo || (this.bbFrameGeo = mergeGeometries([
        boxes([[W + 0.36, 0.18, 0.3, 0, Y + H / 2 + 0.09, -0.05], [W + 0.36, 0.18, 0.3, 0, Y - H / 2 - 0.09, -0.05], [0.18, H, 0.3, -W / 2 - 0.09, Y, -0.05], [0.18, H, 0.3, W / 2 + 0.09, Y, -0.05], [W, H, 0.12, 0, Y, -0.16]]),
        boxes([[0.34, Y - H / 2, 0.34, -W / 2 + 0.7, (Y - H / 2) / 2, -0.25], [0.34, Y - H / 2, 0.34, W / 2 - 0.7, (Y - H / 2) / 2, -0.25]]),
        boxes([[W - 1.4, 0.12, 0.12, 0, 2.0, -0.25, 0, 0, 0.5], [W - 1.4, 0.12, 0.12, 0, 2.0, -0.25, 0, 0, -0.5]]),
        boxes([[W, 0.08, 0.9, 0, Y - H / 2 - 0.55, 0.35], [W, 0.06, 0.05, 0, Y - H / 2 - 0.05, 0.78]]),
        boxes([[0.3, 0.2, 0.3, -1.1, Y - H / 2 - 0.4, 0.75, -0.6], [0.3, 0.2, 0.3, 1.1, Y - H / 2 - 0.4, 0.75, -0.6]]),
      ]));
      const fm = new THREE.Mesh(frame, this.metalMat);
      fm.castShadow = true;
      bb.add(fm);
      for (const lx of [-1.1, 1.1]) {
        const gl = new THREE.Sprite(this.lampGlow);
        gl.scale.set(2.2, 2.2, 1);
        gl.position.set(lx, Y - H / 2 - 0.3, 0.85);
        bb.add(gl);
      }
      g.add(bb);
    }
    // small street furniture isn't drawn far away (billboards and containers are big enough to keep)
    if (kind === 'lamps' || kind === 'trees' || kind === 'pines' || kind === 'palms') g.userData.lodHide = true;
    return g;
  }

  dressContainers(g) {
    const side = g.userData.side;
    const n = Math.floor(rand(2, 6.99));
    g.userData.containers.forEach((m, i) => {
      m.visible = i < n;
      const col = i % 3, row = Math.floor(i / 3);
      m.material = pick(this.containerMats);
      m.position.set(side * (TRACK_W / 2 + 5.4 + col * 2.7), row * 2.62 + 0.55, -3 - (col === 1 ? 0.6 : 0));
      if (row > 0 && Math.random() < 0.5) m.visible = false;
    });
  }

  makeWall(side) {
    const g = new THREE.Group();
    const geo = this.sharedGeo('wall' + side, () => {
      const p = new THREE.PlaneGeometry(40, 3.2);
      p.translate(side < 0 ? 20 : -20, 1.6, 0);
      p.rotateY(side < 0 ? Math.PI / 2 : -Math.PI / 2);
      return p;
    });
    const mural = this.shared(new THREE.Mesh(geo, this.muralMats[0]));
    mural.position.set(side * (TRACK_W / 2 + 6.1), 0.55, 0);
    g.add(mural);
    g.userData.mural = mural;
    return g;
  }

  // Rooftop Line: a railing along the edge of the viaduct and the deck's concrete face below it
  makeParapet(side) {
    // the same for every 40 m stretch on a side: shared geometry, drawn together through the MeshInstancer
    const g = new THREE.Group();
    const geo = this.sharedGeo('parapet' + side, () => {
      const x = side * (TRACK_W / 2 + 6.15), PH = 0.55, L = 40;
      const parts = [boxes([[0.12, 0.1, L, x, PH + 1.1, -L / 2], [0.08, 0.08, L, x, PH + 0.6, -L / 2]])];
      for (let z = 0; z < L; z += 2.5) parts.push(boxes([[0.08, 1.1, 0.08, x, PH + 0.55, -z]]));
      const face = new THREE.PlaneGeometry(L, 3.2);
      face.rotateY(side < 0 ? -Math.PI / 2 : Math.PI / 2);
      face.translate(x + side * 0.05, PH - 1.6, -L / 2);
      // occasional hanging lantern strings between posts give it life at night
      const bulbs = [];
      for (let z = 1; z < L; z += 1.6) bulbs.push(new THREE.SphereGeometry(0.06, 6, 4).translate(x, PH + 1.35 + Math.sin(z * 0.9) * 0.08, -z));
      return { rail: mergeGeometries(parts), face, bulbs: mergeGeometries(bulbs) };
    });
    g.add(this.shared(new THREE.Mesh(geo.rail, this.metalMat)));
    g.add(this.shared(new THREE.Mesh(geo.face, this.concreteMat)));
    g.add(this.shared(new THREE.Mesh(geo.bulbs, this.bulbMats[0])));
    return g;
  }

  makeGantry() {
    const x = TRACK_W / 2 + 0.7;
    // frame, hangers and signal heads in one mesh; each lane's lamp is its own (instanced) mesh
    // whose colour comes from the placed gantry, so all gantries together are four draw calls
    const heads = [];
    for (let l = -1; l <= 1; l++) heads.push(boxes([[0.34, 0.62, 0.2, l * LANE_W + 0.6, 9.15, 0.12]]));
    const geo = mergeGeometries([
      boxes([[0.3, 9.9, 0.3, -x, 4.95, 0], [0.3, 9.9, 0.3, x, 4.95, 0], [x * 2 + 0.6, 0.3, 0.3, 0, 9.7, 0], [x * 2, 0.12, 0.12, 0, 9.1, 0]]),
      boxes([[0.06, 0.8, 0.06, -LANE_W, 9.3, 0], [0.06, 0.8, 0.06, 0, 9.3, 0], [0.06, 0.8, 0.06, LANE_W, 9.3, 0]]),
      ...heads,
    ]);
    const m = new THREE.Mesh(geo, this.metalMat);
    m.castShadow = true;
    const lampMat = this.sigLampMat || (this.sigLampMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    for (let l = -1; l <= 1; l++) {
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.1, 12).translate(l * LANE_W + 0.6, 9.28, 0.225), lampMat);
      lamp.userData.instColor = l + 1;
      m.add(lamp);
    }
    return m;
  }

  // shared geometry for meshes drawn through the MeshInstancer
  sharedGeo(key, make) { return this.geos[key] || (this.geos[key] = make()); }
  shared(mesh) { return this.meshInst.register(mesh); }

  // a scenery object drawn by a shared TemplateInstancer (built once per key from make())
  instancedObj(key, make) {
    let inst = this.instancers.get(key);
    if (!inst) { inst = new TemplateInstancer(make(), this.draw, this.spriteBatch); this.instancers.set(key, inst); }
    const o = new THREE.Object3D();
    o.userData.inst = inst;
    if (key.startsWith('iprop_')) o.userData.lodHide = true;
    return o;
  }

  // each gantry shows a random mix of green, red and amber signals
  setSignals(gantry) {
    const c = gantry.userData.colors || (gantry.userData.colors = [new THREE.Color(), new THREE.Color(), new THREE.Color()]);
    for (let l = 0; l < 3; l++) c[l].setHex(0x3dff7a);
  }

  // the signals mean something: each lane's lamp shows what's coming on that track past the gantry
  // (red: an oncoming train, amber: something in the way, green: clear). laneSignal comes from the game.
  updateSignals() {
    if (!this.laneSignal || !this.gantryStrip) return;
    for (const it of this.gantryStrip.items) {
      const c = it.obj && it.obj.userData.colors;
      if (!c) continue;
      for (let l = 0; l < 3; l++) c[l].setHex(this.laneSignal(l, it.d));
    }
  }

  makeViaduct() {
    const g = new THREE.Group();
    const Y = 23; // well clear of a jetpack flight (11 m) and the camera riding above it, so no slab fills the sky
    const deck = boxes([[180, 1.1, 4.6, 0, Y - 0.55, 0], [180, 0.9, 0.3, 0, Y + 0.45, -2.15], [180, 0.9, 0.3, 0, Y + 0.45, 2.15]]);
    const piers = [];
    for (const x of [-(TRACK_W / 2 + 2.6), TRACK_W / 2 + 2.6, -34, 34, -64, 64]) piers.push(boxes([[1.6, Y - 1.1, 2.4, x, (Y - 1.1) / 2, 0], [2.6, 0.6, 3.6, x, Y - 1.3, 0]]));
    const struct = new THREE.Mesh(mergeGeometries([deck, ...piers]), this.concreteMat);
    struct.castShadow = true;
    g.add(struct);
    g.add(new THREE.Mesh(boxes([[180, 0.12, 0.1, 0, Y + 0.06, -0.55], [180, 0.12, 0.1, 0, Y + 0.06, 0.55]]), this.metalMat));
    // a short train that runs across, cars laid along x
    const train = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const car = buildTrainCar(this.assets, false, (i + 2) % 5, i === 0);
      car.scale.setScalar(0.85);
      car.rotation.y = Math.PI / 2;
      car.position.x = -i * (CAR_LEN + 0.7) * 0.85;
      train.add(car);
    }
    train.position.y = Y;
    g.add(train);
    g.userData.train = train;
    return g;
  }

  updateViaducts(dt) {
    for (const it of this.viaducts.items) {
      const u = it.obj.userData;
      u.t += dt;
      // cross, then wait off-screen for a while before the next one
      const span = 260, cycle = span / u.speed + 5;
      const ph = u.t % cycle;
      const x = -130 + ph * u.speed;
      u.train.visible = x < 140;
      u.train.position.x = u.dir * x;
      u.train.rotation.y = u.dir > 0 ? 0 : Math.PI;
    }
  }

  // one 12m slice of a station: canopy, columns, tiled back wall and furniture on both platforms
  makeStationSeg() {
    const g = new THREE.Group();
    const x0 = TRACK_W / 2, PH = 0.55, RY = 4.5, L = STATION_SEG;
    if (!this.stationMats) {
      this.stationMats = {
        roof: std({ color: 0xd9dde3, roughness: 0.55, metalness: 0.2 }),
        under: this.night_(std({ map: artTexture('station-canopy-under'), emissiveMap: artTexture('station-canopy-under'), emissive: 0xffffff, emissiveIntensity: 0.15, roughness: 0.6 }), 0.9, 0.15),
        col: std({ color: 0x5a6270, roughness: 0.4, metalness: 0.6 }),
        bench: std({ map: artTexture('station-bench', false), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7 }),
        strip: new THREE.MeshBasicMaterial({ color: 0xfff4dc, toneMapped: false }),
        board: std({ color: 0x1b1d24, roughness: 0.5, metalness: 0.3 }),
      };
      this.stationWallMats = {};
      this.stationFasciaMats = {};
    }
    const M = this.stationMats;
    const roof = [], cols = [], strips = [], benches = [], under = [];
    for (const s of [-1, 1]) {
      const xa = x0 + 0.5, xb = x0 + 6.3, xm = (xa + xb) / 2;
      roof.push(boxes([[xb - xa, 0.22, L, s * xm, RY + 0.11, -L / 2]]));
      under.push(boxes([[xb - xa - 0.1, 0.02, L, s * xm, RY - 0.01, -L / 2]]));
      cols.push(cyl(0.16, 0.2, RY - PH, s * (x0 + 3.4), PH + (RY - PH) / 2, -L / 2, 0, 10));
      cols.push(boxes([[0.12, 0.12, 2.6, s * (x0 + 3.4), RY - 0.5, -L / 2, 0.5], [0.12, 0.12, 2.6, s * (x0 + 3.4), RY - 0.5, -L / 2, -0.5]]));
      strips.push(boxes([[0.14, 0.05, L - 0.4, s * (x0 + 1.6), RY - 0.04, -L / 2], [0.14, 0.05, L - 0.4, s * (x0 + 4.9), RY - 0.04, -L / 2]]));
      benches.push(new THREE.PlaneGeometry(2.3, 1.28).rotateY(s < 0 ? Math.PI / 2 : -Math.PI / 2).translate(s * (x0 + 5.35), PH + 0.64, -3));
    }
    // every segment is built the same way, so the geometry is shared and the meshes are drawn
    // through the MeshInstancer (one draw per part for the whole station)
    const SG = (k, make) => this.sharedGeo('st_' + k, make), SH = (m) => this.shared(m);
    const roofM = SH(new THREE.Mesh(SG('roof', () => mergeGeometries(roof)), M.roof)); roofM.castShadow = true; g.add(roofM);
    g.add(SH(new THREE.Mesh(SG('under', () => mergeGeometries(under)), M.under)));
    const colM = SH(new THREE.Mesh(SG('cols', () => mergeGeometries(cols)), M.col)); colM.castShadow = true; g.add(colM);
    g.add(SH(new THREE.Mesh(SG('strips', () => mergeGeometries(strips)), M.strip)));
    const benchM = SH(new THREE.Mesh(SG('bench', () => mergeGeometries(benches)), M.bench)); benchM.castShadow = true; g.add(benchM);
    g.userData.bench = benchM;
    // fascia along the track edge of each canopy, in the district colour
    const fascia = SH(new THREE.Mesh(SG('fascia', () => mergeGeometries([-1, 1].map((s) => boxes([[0.12, 0.5, L, s * (x0 + 0.45), RY, -L / 2]])))), M.strip));
    g.add(fascia);
    g.userData.fascia = fascia;
    // tiled back walls (plane, facing the track)
    const wallGeo = SG('wall', () => mergeGeometries([-1, 1].map((s) => {
      const p = new THREE.PlaneGeometry(L, RY - PH);
      p.rotateY(s < 0 ? Math.PI / 2 : -Math.PI / 2);
      p.translate(s * (x0 + 6.25), PH + (RY - PH) / 2, -L / 2);
      const uv = p.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * L / 4);
      return p;
    })));
    const wall = SH(new THREE.Mesh(wallGeo, M.roof));
    wall.receiveShadow = true;
    g.add(wall);
    g.userData.wall = wall;
    // hanging name signs (facing the runner) on both platforms
    const signs = [];
    for (const s of [-1, 1]) {
      const sg = new THREE.Group();
      sg.add(SH(new THREE.Mesh(SG('signFrame', () => boxes([[0.04, 0.6, 0.04, -1.2, RY - 0.3, 0], [0.04, 0.6, 0.04, 1.2, RY - 0.3, 0], [3.3, 0.85, 0.08, 0, RY - 1.0, -0.05]])), M.board)));
      const face = SH(new THREE.Mesh(this.stSignGeo || (this.stSignGeo = new THREE.PlaneGeometry(3.1, 0.75)), this.signMats[0]));
      face.position.set(0, RY - 1.0, 0.0);
      sg.add(face);
      sg.position.set(s * (x0 + 2.2), 0, -2);
      g.add(sg);
      signs.push(face);
    }
    g.userData.signs = signs;
    // departure board hanging under the canopy
    const led = new THREE.Group();
    led.add(SH(new THREE.Mesh(SG('ledFrame2', () => boxes([[0.04, 0.4, 0.04, -0.75, RY - 0.2, 0], [0.04, 0.4, 0.04, 0.75, RY - 0.2, 0], [1.86, 1.06, 0.16, 0, RY - 0.95, -0.08]])), M.board)));
    const ledFace = SH(new THREE.Mesh(this.ledGeo || (this.ledGeo = new THREE.PlaneGeometry(1.78, 1.0)), this.ledArtMat || (this.ledArtMat = new THREE.MeshBasicMaterial({ map: artTexture('station-timetable', false), toneMapped: false }))));
    ledFace.position.set(0, RY - 0.95, 0.01);
    led.add(ledFace);
    g.add(led);
    g.userData.led = led;
    // hanging clock
    const clock = new THREE.Group();
    clock.add(SH(new THREE.Mesh(SG('clockRod', () => cyl(0.03, 0.03, 0.7, 0, RY - 0.35, 0, 0, 6)), M.col)));
    const faceMesh = new THREE.Mesh(this.clockGeo || (this.clockGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.12, 24).rotateX(Math.PI / 2)), [this.metalMat, this.clockMat, this.clockMat]);
    faceMesh.position.y = RY - 1.1;
    clock.add(faceMesh);
    const hour = SH(new THREE.Mesh(this.handGeoH || (this.handGeoH = new THREE.BoxGeometry(0.05, 0.22, 0.02).translate(0, 0.1, 0)), this.handMat));
    const min = SH(new THREE.Mesh(this.handGeoM || (this.handGeoM = new THREE.BoxGeometry(0.035, 0.33, 0.02).translate(0, 0.15, 0)), this.handMat));
    for (const hnd of [hour, min]) { hnd.position.set(0, RY - 1.1, 0.075); clock.add(hnd); }
    g.add(clock);
    g.userData.clock = clock;
    this.clocks.push({ hour, min });
    // vending machine against the back wall
    const body = new THREE.Mesh(this.vendGeo || (this.vendGeo = regroupGeo(new THREE.BoxGeometry(0.85, 1.9, 0.7).translate(0, 0.95, 0), [1, 1, 1, 1, 0, 1])), [pick(this.vendMats), this.metalMat]);
    body.castShadow = true;
    g.add(body);
    g.userData.vend = body;
    return g;
  }

  dressStation(g, st, idx) {
    const u = g.userData, id = st.dist.id, col = st.dist.color;
    if (!this.stationWallMats[id]) {
      const t = T.stationTileTexture(col);
      t.wrapS = THREE.RepeatWrapping;
      const wm = this.stationWallMats[id] = std({ map: t, roughness: 0.25, metalness: 0.05 });
      // painted subway tiles (assets/art/station-wall.webp) with the cyan stripe recoloured to the district
      onArt('station-wall', (im) => {
        const [c, g] = T.make(1024, 576); g.drawImage(im, 0, 0, 1024, 576);
        const d = g.getImageData(0, 0, 1024, 576), px = d.data, tc = new THREE.Color(col);
        for (let i = 0; i < px.length; i += 4) {
          const r = px[i], gg = px[i + 1], b = px[i + 2];
          if (b > r + 60 && gg > r + 40) { const l = Math.max(gg, b) / 255; px[i] = tc.r * 255 * l; px[i + 1] = tc.g * 255 * l; px[i + 2] = tc.b * 255 * l; }
        }
        g.putImageData(d, 0, 0);
        const nt = T.toTex(c); nt.wrapS = THREE.RepeatWrapping; wm.map = nt; wm.needsUpdate = true;
      });
      this.stationFasciaMats[id] = new THREE.MeshBasicMaterial({ color: new THREE.Color(col), toneMapped: false });
    }
    u.wall.material = this.stationWallMats[id];
    u.fascia.material = this.stationFasciaMats[id];
    const key = st.name;
    if (!this._stSigns) this._stSigns = {};
    if (!this._stSigns[key]) this._stSigns[key] = new THREE.MeshBasicMaterial({ map: this.stationSignTex(st.name, col), toneMapped: false });
    for (const f of u.signs) { f.material = this._stSigns[key]; f.parent.visible = idx % 2 === 0; }
    const side = idx % 4 < 2 ? -1 : 1;
    u.led.visible = idx % 2 === 1;
    u.led.position.set(side * (TRACK_W / 2 + 2.6), 0, -6);
    u.clock.visible = idx % 3 === 1;
    u.clock.position.set(-side * (TRACK_W / 2 + 2.4), 0, -8);
    u.bench.visible = idx % 2 === 0;
    u.vend.visible = idx % 3 !== 2;
    u.vend.material = [pick(this.vendMats), this.metalMat];
    u.vend.position.set(-side * (TRACK_W / 2 + 5.75), 0.55, -7.5);
    u.vend.rotation.y = -side > 0 ? -Math.PI / 2 : Math.PI / 2;
  }

  hillMat(dist) {
    if (!this._hillMats) this._hillMats = {};
    const cols = { downtown: 0x5f8f45, oldtown: 0x6b9a44, harbor: 0x7d7f6c, neon: 0x4f7c4a, rooftop: 0x6f7468, frost: 0xeef3f8, beach: 0xd9b77e, foundry: 0x5e5048 };
    if (!this._hillMats[dist.id]) this._hillMats[dist.id] = std({ color: cols[dist.id] || 0x5f8f45, vertexColors: true, flatShading: true, roughness: 0.95 });
    return this._hillMats[dist.id];
  }

  // a low-poly hill the tunnel bores through: a heightfield with a cutting for the track in front of the
  // portal, flanks sloping down beside it, and nothing ever crossing the tunnel bore
  makeHill() {
    const X0 = -50, X1 = 50, Z0 = 16, Z1 = -107, NX = 40, NZ = 41, PEAK = 25;
    const R = T.rng(5);
    const sm = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
    const pos = [], colr = [], idx = [];
    const H = [];
    for (let i = 0; i <= NZ; i++) {
      const z = Z0 + (Z1 - Z0) * (i / NZ);
      for (let j = 0; j <= NX; j++) {
        const x = X0 + (X1 - X0) * (j / NX);
        const ax = Math.abs(x);
        let h = PEAK * Math.pow(Math.max(0, 1 - (x / 49) * (x / 49)), 0.6);
        h *= 0.85 + R() * 0.3;
        h *= 1 - sm(-94, -106, z);                       // settles down at the far end
        if (z > -1) h *= sm(Z0, 0, z) * sm(12, 18, ax);    // in front: flanks only, track cutting clear
        else {
          // right behind the portal the ground starts at the portal's top edge and climbs away from you,
          // so the slope faces the camera instead of showing its underside
          if (ax < 15) h = lerp(10.8, h, sm(-2, -20, z) * (1 - Math.max(0, ax - 13) / 2) + Math.max(0, ax - 13) / 2);
          if (ax < 9 && z > -99) h = Math.max(h, 9.5 + R() * 1.5); // always well above the bore
        }
        if (j === 0 || j === NX) h = 0;
        H.push(h);
        pos.push(x, h - 0.25, z);
        const shade = 0.68 + Math.min(1, h / PEAK) * 0.3 + (R() - 0.5) * 0.1;
        colr.push(shade, shade, shade);
      }
    }
    const W = NX + 1;
    for (let i = 0; i < NZ; i++) for (let j = 0; j < NX; j++) {
      const a = i * W + j, b = a + W;
      // leave a hole where the portal stands so no slope ever cuts across the arch
      const zc = Z0 + (Z1 - Z0) * ((i + 0.5) / NZ), xc = X0 + (X1 - X0) * ((j + 0.5) / NX);
      if (Math.abs(xc) < 13 && zc > -2) continue;
      // and one over the far mouth: seen from inside, the slope settling down there filled the exit with
      // a flat wall of hillside until the segment was recycled
      if (Math.abs(xc) < 11 && zc < -95) continue;
      idx.push(a, a + 1, b, a + 1, b + 1, b); // counter-clockwise from above, so the top faces render
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const hill = new THREE.Mesh(geo, this.hillMat(DISTRICTS[0]));
    hill.receiveShadow = true;
    // pines scattered over the slopes
    const trees = [];
    for (let k = 0; k < 26; k++) {
      const x = (R() - 0.5) * 80, z = -6 - R() * 84;
      if (Math.abs(x) < 7 && z > -14) continue;
      const j = Math.round(((x - X0) / (X1 - X0)) * NX), i = Math.round(((z - Z0) / (Z1 - Z0)) * NZ);
      const y = H[i * W + j];
      if (y < 2) continue;
      const h = 3 + R() * 3.5;
      trees.push(new THREE.ConeGeometry(h * 0.3, h, 7).translate(x, y + h / 2 - 0.6, z).toNonIndexed());
    }
    if (trees.length) { const tm = new THREE.Mesh(mergeGeometries(trees), this.pineMat); tm.castShadow = true; hill.add(tm); }
    return hill;
  }

  makeTunnelSeg() {
    const g = new THREE.Group();
    const R = TRACK_W / 2 + 0.9, WALL = 5.0;
    const arch = new THREE.CylinderGeometry(R, R, 20, 24, 1, true, -Math.PI / 2, Math.PI);
    arch.rotateX(-Math.PI / 2);
    arch.translate(0, WALL, -10);
    // painted tunnel wall: the image runs along the tunnel, about 7 m per repeat and 4 m tall
    { const uv = arch.attributes.uv; for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); uv.setXY(i, v * 20 / 7, u * Math.PI * R / 4); } }
    const walls = boxes([[0.4, WALL, 20, -R - 0.2, WALL / 2, -10], [0.4, WALL, 20, R + 0.2, WALL / 2, -10]]);
    { const uv = walls.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 20 / 7, uv.getY(i) * WALL / 4); }
    const shell = new THREE.Mesh(mergeGeometries([arch.toNonIndexed(), walls]), this.tunnelWallMat);
    shell.receiveShadow = true;
    g.add(shell);
    const lights = [];
    for (let z = -2; z > -20; z -= 6) for (const s of [-1, 1]) lights.push(boxes([[0.1, 0.25, 2.5, s * (R - 0.05), 3.6, z]]));
    for (let z = -3; z > -20; z -= 7) lights.push(boxes([[0.6, 0.08, 1.2, 0, WALL + R - 0.08, z]]));
    g.add(new THREE.Mesh(mergeGeometries(lights), this.tunnelLightMat));
    // portal: a stone face with a gentle pediment, set into a hill, with the district name above
    if (!this.stoneMat) {
      const st = T.stoneTextures('#9a9080');
      st.map.repeat.set(0.25, 0.25); st.normal.repeat.set(0.25, 0.25);
      this.stoneMat = std({ map: st.map, normalMap: st.normal, roughness: 0.92 });
      this.trimMat = std({ color: 0xb9b2a4, roughness: 0.75 });
      // painted stone portal (assets/art/tunnel-portal.webp): its arch lines up with the bore when the
      // picture spans 30 m x 16.7 m, centred (the extruded face has world-space UVs)
      onArt('tunnel-portal', (im) => {
        const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
        t.repeat.set(1 / 30, 1 / 16.7); t.offset.set(0.5, 0);
        this.stoneMat.map = t; this.stoneMat.normalMap = null; this.stoneMat.needsUpdate = true;
        this.portalPainted = true;
        for (const tm of this.portalTrims || []) tm.visible = false;
      });
    }
    const HW = 12, HT = WALL + R + 4.2;
    const shape = new THREE.Shape();
    shape.moveTo(-HW, 0); shape.lineTo(HW, 0); shape.lineTo(HW, HT - 2.2); shape.lineTo(HW - 3, HT); shape.lineTo(-HW + 3, HT); shape.lineTo(-HW, HT - 2.2); shape.lineTo(-HW, 0);
    const hole = new THREE.Path();
    hole.moveTo(-R, 0); hole.lineTo(-R, WALL); hole.absarc(0, WALL, R, Math.PI, 0, true); hole.lineTo(R, 0); hole.lineTo(-R, 0);
    shape.holes.push(hole);
    const pg = new THREE.ExtrudeGeometry(shape, { depth: 2.2, bevelEnabled: false, curveSegments: 20 });
    const portal = new THREE.Mesh(pg, this.stoneMat);
    portal.position.z = -1.2;
    portal.castShadow = true;
    // raised arch ring, keystone, pilasters and a cornice in a lighter stone
    const trims = [
      new THREE.TorusGeometry(R + 0.35, 0.38, 8, 28, Math.PI).translate(0, WALL, 2.35).toNonIndexed(),
      boxes([[0.9, WALL, 0.5, -(R + 0.35), WALL / 2, 2.35], [0.9, WALL, 0.5, R + 0.35, WALL / 2, 2.35]]),
      boxes([[0.9, 1.1, 0.7, 0, WALL + R + 0.35, 2.4]]),
      boxes([[2 * HW - 5.6, 0.45, 0.6, 0, HT - 0.1, 2.35], [1.2, HT - 2.4, 0.7, -HW + 0.6, (HT - 2.4) / 2, 2.3], [1.2, HT - 2.4, 0.7, HW - 0.6, (HT - 2.4) / 2, 2.3]]),
    ];
    const trim = new THREE.Mesh(mergeGeometries(trims), this.trimMat);
    trim.castShadow = true;
    // the painted portal has its own arch and keystone
    (this.portalTrims || (this.portalTrims = [])).push(trim);
    trim.visible = !this.portalPainted;
    portal.add(trim);
    // wall lamps either side of the arch
    for (const sx of [-1, 1]) {
      const lamp = new THREE.Mesh(boxes([[0.35, 0.5, 0.35, sx * (R + 1.9), WALL - 0.6, 2.55]]), this.lampHeadMat);
      portal.add(lamp);
      const gl = new THREE.Sprite(this.lampGlow);
      gl.scale.set(3, 3, 1);
      gl.position.set(sx * (R + 1.9), WALL - 0.6, 2.9);
      portal.add(gl);
    }
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.25), this.signMats[0]);
    sign.position.set(0, WALL + R + 2.3, 2.45);
    portal.add(sign);
    portal.userData.sign = sign;
    const hill = this.makeHill();
    hill.position.z = 1.0;
    portal.add(hill);
    portal.userData.hill = hill;
    // a neon tube following the arch, in the next district's colour
    const neon = new THREE.Mesh(mergeGeometries([
      new THREE.TorusGeometry(R + 0.85, 0.09, 8, 40, Math.PI).translate(0, WALL, 2.5),
      ...[-1, 1].map((sx) => new THREE.CylinderGeometry(0.09, 0.09, WALL, 8, 1, true).translate(sx * (R + 0.85), WALL / 2, 2.5)),
    ]), this.portalNeon(DISTRICTS[0]));
    portal.add(neon);
    portal.userData.neon = neon;
    // layered hill silhouettes far behind, fading into the haze
    if (!this.ridgeGeos) {
      const Rr = T.rng(11);
      this.ridgeGeos = [0, 1, 2].map((layer) => {
        const sh = new THREE.Shape(), W = 150 + layer * 60, top = 30 + layer * 14;
        sh.moveTo(-W, 0);
        for (let x = -W; x <= W; x += 10 + layer * 4) sh.lineTo(x, top * (0.45 + 0.55 * Math.abs(Math.sin(x * 0.021 + layer * 1.7))) * (0.8 + Rr() * 0.3));
        sh.lineTo(W, 0); sh.lineTo(-W, 0);
        return new THREE.ShapeGeometry(sh, 2);
      });
    }
    portal.userData.ridges = this.ridgeGeos.map((geo, layer) => {
      const m = new THREE.Mesh(geo, this.ridgeMat(DISTRICTS[0], layer));
      m.position.set(0, -1, -125 - layer * 45);
      portal.add(m);
      return m;
    });
    (this.portalList || (this.portalList = [])).push(portal);
    // low mist hanging in the cutting at the tunnel mouth
    if (!this.mistMat) this.mistMat = new THREE.SpriteMaterial({ map: this.assets.glow, color: 0xdfe8f0, transparent: true, depthWrite: false, opacity: 0.22, fog: true });
    for (const [x, z, w] of [[-7, 4, 16], [7, 5, 16], [0, 9, 22], [-11, 12, 14], [11, 11, 14]]) {
      const m = new THREE.Sprite(this.mistMat);
      m.scale.set(w, w * 0.3, 1); m.position.set(x, 1.2, z);
      portal.add(m);
    }
    g.add(portal);
    g.userData.portal = portal;
    return g;
  }

  // ---------------- distant highway traffic (headlights + tail-lights) ----------------
  buildTraffic() {
    const N = 360;
    this.carPts = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    this.carVel = new Float32Array(N);
    const rows = [[14, -405, 1], [21, -412, -1], [33, -418, 1]];
    for (let i = 0; i < N; i++) {
      const [y, z, dir] = rows[i % 3];
      this.carPts[i * 3] = rand(-500, 500); this.carPts[i * 3 + 1] = y + rand(-0.6, 0.6); this.carPts[i * 3 + 2] = z;
      const head = Math.random() < 0.5;
      this.carVel[i] = dir * (head ? 1 : -1) * rand(18, 32);
      const c = head ? [1, 0.95, 0.8] : [1, 0.2, 0.15];
      col.set(c, i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.carPts, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.traffic = new THREE.Points(geo, new THREE.PointsMaterial({ map: this.assets.glow, size: 2.6, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
    this.traffic.frustumCulled = false;
    this.traffic.renderOrder = -8;
    this.scene.add(this.traffic);
  }

  updateTraffic(dt) {
    const k = this.night * (1 - this.tunnelFactor);
    this.traffic.visible = k > 0.05;
    if (!this.traffic.visible) return;
    this.traffic.material.opacity = k * 0.9;
    const p = this.carPts;
    for (let i = 0; i < this.carVel.length; i++) {
      p[i * 3] += this.carVel[i] * dt;
      if (p[i * 3] > 520) p[i * 3] = -520; else if (p[i * 3] < -520) p[i * 3] = 520;
    }
    this.traffic.geometry.attributes.position.needsUpdate = true;
  }

  // ---------------- snowfall (one draw call of points) ----------------
  buildSnow() {
    const N = 900;
    this.flakes = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { this.flakes[i * 3] = rand(-16, 16); this.flakes[i * 3 + 1] = rand(0, 16); this.flakes[i * 3 + 2] = rand(-55, 12); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.flakes, 3).setUsage(THREE.DynamicDrawUsage));
    this.snowPts = new THREE.Points(geo, new THREE.PointsMaterial({ map: this.assets.glow, color: 0xffffff, size: 0.22, transparent: true, opacity: 0, depthWrite: false }));
    this.snowPts.frustumCulled = false;
    this.snowPts.visible = false;
    this.scene.add(this.snowPts);
    this.snowK = 0;
  }

  // the Foundry's embers: sparks drifting up and away on the hot air
  buildEmbers() {
    const N = 420;
    this.embers = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { this.embers[i * 3] = rand(-16, 16); this.embers[i * 3 + 1] = rand(0, 12); this.embers[i * 3 + 2] = rand(-55, 12); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.embers, 3).setUsage(THREE.DynamicDrawUsage));
    this.emberPts = new THREE.Points(geo, new THREE.PointsMaterial({ map: this.assets.glow, color: 0xff8a30, size: 0.3, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.emberPts.frustumCulled = false;
    this.emberPts.visible = false;
    this.scene.add(this.emberPts);
    this.emberK = 0;
  }

  updateEmbers(dt, speed, playerX) {
    if (!this.emberPts) return;
    const want = this.district.embers && this.tunnelFactor < 0.5 ? 1 : 0;
    this.emberK += (want - this.emberK) * Math.min(1, dt * 1.5);
    this.emberPts.visible = this.emberK > 0.02;
    if (!this.emberPts.visible) return;
    this.emberPts.material.opacity = this.emberK * (0.75 + 0.25 * Math.sin(this.time * 9));
    const f = this.embers, t = this.time;
    for (let i = 0; i < f.length; i += 3) {
      f[i] += Math.sin(t * 2.1 + i * 0.7) * 0.9 * dt;
      f[i + 1] += (0.8 + (i % 5) * 0.25) * dt;
      f[i + 2] += speed * dt * 0.95;
      if (f[i + 1] > 13 || f[i + 2] > 12) { f[i] = (Math.random() < 0.5 ? -1 : 1) * rand(3, 13) + playerX * 0.5; f[i + 1] = rand(0, 3); f[i + 2] = rand(-55, 0); }
    }
    this.emberPts.geometry.attributes.position.needsUpdate = true;
  }

  updateSnow(dt, speed, playerX) {
    const want = this.district.snow && this.tunnelFactor < 0.5 ? 1 : 0;
    this.snowK += (want - this.snowK) * Math.min(1, dt * 1.5);
    this.snowPts.visible = this.snowK > 0.02;
    if (!this.snowPts.visible) return;
    this.snowPts.material.opacity = this.snowK * 0.9;
    const f = this.flakes, t = this.time;
    for (let i = 0; i < f.length; i += 3) {
      f[i] += Math.sin(t * 0.8 + i) * 0.4 * dt;
      f[i + 1] -= (1.2 + (i % 7) * 0.12) * dt;
      f[i + 2] += speed * dt * 0.95;
      if (f[i + 1] < 0 || f[i + 2] > 12) { f[i] = rand(-16, 16) + playerX * 0.5; f[i + 1] = rand(8, 16); f[i + 2] = rand(-55, 0); }
    }
    this.snowPts.geometry.attributes.position.needsUpdate = true;
  }

  // ---------------- sea ----------------
  buildWater() {
    const U = this.skyU;
    this.waterU = {
      time: { value: 0 }, offset: { value: 0 }, shoreX: { value: 14 },
      top: U.top, hor: U.hor, sunDir: U.sunDir, sunColor: U.sunColor, night: U.night,
      fogColor: { value: this.scene.fog.color }, fogNear: { value: 70 }, fogFar: { value: 245 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.waterU, fog: false,
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `
        uniform float time; uniform float offset; uniform float shoreX; uniform float night;
        uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunColor; uniform vec3 fogColor;
        uniform float fogNear; uniform float fogFar;
        varying vec3 vW;
        void main(){
          vec2 p = vec2(vW.x, vW.z - offset);
          // sum of travelling waves; analytic slope gives the surface normal
          float dx = 0.0, dz = 0.0;
          vec4 kx = vec4(0.21, -0.13, 0.37, 0.71), kz = vec4(0.09, 0.27, -0.18, 0.43), sp = vec4(1.1, 0.8, 1.6, 2.3), am = vec4(0.5, 0.35, 0.22, 0.1);
          for (int i = 0; i < 4; i++) {
            float ph = p.x * kx[i] + p.y * kz[i] + time * sp[i];
            float c = cos(ph) * am[i];
            dx += c * kx[i]; dz += c * kz[i];
          }
          vec3 n = normalize(vec3(-dx * 1.6, 1.0, -dz * 1.6));
          vec3 v = normalize(cameraPosition - vW);
          vec3 r = reflect(-v, n);
          vec3 sky = mix(hor, top, clamp(r.y * 1.6, 0.0, 1.0));
          float fres = 0.06 + 0.94 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
          vec3 deep = mix(vec3(0.02, 0.16, 0.22), vec3(0.01, 0.03, 0.08), night);
          vec3 col = mix(deep, sky, fres);
          float spec = pow(max(dot(r, normalize(sunDir)), 0.0), 140.0);
          col += sunColor * spec * (2.2 - night * 1.4);
          // foam along the shore and on wave crests
          float shore = 1.0 - smoothstep(0.0, 3.5, vW.x - shoreX);
          float crest = smoothstep(0.55, 0.9, sin(p.x * 0.6 - time * 1.5 + sin(p.y * 0.15) * 2.0) * 0.5 + 0.5);
          col = mix(col, vec3(0.92, 0.96, 1.0) * (1.0 - night * 0.6), clamp(shore * (0.55 + crest * 0.45), 0.0, 1.0) * 0.8);
          float d = length(cameraPosition - vW);
          col = mix(col, fogColor, smoothstep(fogNear, fogFar, d));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const geo = new THREE.PlaneGeometry(500, 800).rotateX(-Math.PI / 2).translate(250, 0, -330);
    this.water = new THREE.Mesh(geo, mat);
    this.water.position.y = 0.03; // just above the far ground plane
    this.water.visible = false;
    this.water.frustumCulled = false;
    this.root.add(this.water);
  }

  setSea(district) {
    const sea = district.id === 'beach' ? 13.5 : district.id === 'harbor' ? 44 : 0;
    this.water.visible = sea > 0;
    if (sea) { this.water.position.x = sea; this.waterU.shoreX.value = sea; }
    this.farGround.material.color.setHex(district.id === 'beach' ? 0xd9c69a : district.snow ? 0xe4ecf4 : 0x34363c);
    // Rooftop Line runs on a viaduct: the streets drop away far below
    this.farGround.position.y = district.elevated ? -ROOF_DROP : -0.02;
    if (this.ballastSets) {
      const b = this.ballastSets[district.snow ? 'snow' : district.id === 'beach' ? 'sand' : 'stone'] || this.ballastSets.stone;
      this.ballastSet = b;
      const m = this.track.material;
      m.map = b.map; m.normalMap = b.normal; m.roughnessMap = b.rough;
      m.color.setHex(b.tint); m.normalScale.set(b.bump, b.bump);
    } else {
      this.track.material.emissive.setHex(district.snow ? 0x2a3038 : 0x000000);
      this.track.material.map = this.ballast[district.snow ? 'snow' : district.id === 'beach' ? 'sand' : 'stone'];
    }
    const wood = district.id === 'beach' || district.id === 'oldtown';
    this.sleeperMat.map = this.sleeperTex[wood ? 'wood' : 'concrete'];
    this.sleeperMat.color.setHex(district.snow ? 0xe8f0ff : 0xffffff);
    this.railHeadMat.emissive.set(district.color);
  }

  // ---------------- weather ----------------
  buildRain() {
    const N = 520;
    // soft streaks: a thin three-sided tube whose ends fade out (vertex alpha), each drop its own length,
    // brightness and slant, so the rain doesn't read as a grid of identical lines
    this.rainMat = new THREE.MeshBasicMaterial({ color: 0xb8d4ff, transparent: true, opacity: 0, depthWrite: false, vertexColors: true });
    const rg = new THREE.CylinderGeometry(0.011, 0.011, 1, 3, 2, true);
    const rp = rg.attributes.position, rc = new Float32Array(rp.count * 4);
    for (let i = 0; i < rp.count; i++) { const y = rp.getY(i); rc.set([1, 1, 1, y > 0.25 ? 0 : y < -0.25 ? 0.25 : 1], i * 4); }
    rg.setAttribute('color', new THREE.BufferAttribute(rc, 4));
    this.rain = new THREE.InstancedMesh(rg, this.rainMat, N);
    this.rain.frustumCulled = false;
    this.rain.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.drops = [];
    for (let i = 0; i < N; i++) this.drops.push({ x: rand(-14, 14), y: rand(0, 18), z: rand(-45, 12), v: rand(18, 27), len: rand(0.55, 1.25), tilt: rand(-0.06, 0.06) });
    const col = new THREE.Color();
    for (let i = 0; i < N; i++) this.rain.setColorAt(i, col.setScalar(rand(0.45, 1)));
    this.rain.visible = false;
    this.scene.add(this.rain);
    this.wet = 0;
    this.raining = false;
    this.flash = 0;
    this.dummy = new THREE.Object3D();
    this.wetMats = [this.track.material, ...Object.values(this.ground)];
    for (const m of this.wetMats) m.userData.dry = m.roughness;
  }

  setWeather(rain) { this.raining = rain; }

  updateRain(dt, speed, playerX) {
    const target = this.raining ? 1 : 0;
    this.wet += (target - this.wet) * Math.min(1, dt * 0.6);
    const vis = this.wet * (1 - this.tunnelFactor);
    this.rain.visible = vis > 0.02;
    this.rainMat.opacity = vis * 0.5;
    for (const m of this.wetMats) m.roughness = lerp(m.userData.dry, 0.32, this.wet);
    // wet rails: the running heads go mirror-bright and the weathered webs darken and shine
    if (this.railHeadMat) {
      const rh = this.railHeadMat;
      if (rh.userData.dry === undefined) { rh.userData.dry = rh.roughness; rh.userData.env = rh.envMapIntensity ?? 1; }
      rh.roughness = lerp(rh.userData.dry, 0.06, this.wet);
      rh.envMapIntensity = lerp(rh.userData.env, rh.userData.env * 1.8, this.wet);
    }
    if (this.railWebMat) {
      const rw = this.railWebMat;
      if (rw.userData.dry === undefined) { rw.userData.dry = rw.roughness; rw.userData.col = rw.color.clone(); }
      rw.roughness = lerp(rw.userData.dry, 0.25, this.wet);
      rw.color.copy(rw.userData.col).multiplyScalar(1 - 0.35 * this.wet);
    }
    if (this.onRain) this.onRain(vis);
    if (!this.rain.visible) return;
    const d = this.dummy;
    for (let i = 0; i < this.drops.length; i++) {
      const p = this.drops[i];
      p.y -= p.v * dt;
      p.z += speed * dt * 0.9;
      if (p.y < 0 || p.z > 14) { p.y = rand(10, 18); p.z = rand(-45, 8); p.x = rand(-14, 14); }
      d.position.set(p.x + playerX * 0.5, p.y, p.z);
      d.rotation.x = -Math.min(0.5, speed * 0.012);
      d.rotation.z = p.tilt;
      d.scale.set(1, p.len, 1);
      d.updateMatrix();
      this.rain.setMatrixAt(i, d.matrix);
    }
    this.rain.instanceMatrix.needsUpdate = true;
    // lightning
    if (this.wet > 0.8 && this.tunnelFactor < 0.2 && Math.random() < dt * 0.07) {
      this.flash = 1;
      if (this.onThunder) this.onThunder();
    }
  }

  // ---------------- per run ----------------
  reset() {
    for (const s of this.strips) s.reset();
    this.district = districtAt(0);
    this.skyline.material = this.skylineMats[this.district.id];
    this.skylineLights.material = this.skylineLightMats[this.district.id];
    this.setLandmarks(this.district);
    if (this.water) this.setSea(this.district);
    if (this.rain) { this.raining = false; this.wet = 0; }
    this.update(0, 0);
  }

  update(dt, dist, playerX = 0, speed = 0) {
    // the far hill silhouettes belong to the view from outside: once the camera is in the bore they
    // would fill the exit with a flat wall, so they go
    if (this.portalList) for (const pt of this.portalList) {
      if (!pt.visible || !pt.parent) continue;
      pt.getWorldPosition(this._pv || (this._pv = new THREE.Vector3()));
      const out = this._pv.z < (this.camZ ?? 6) - 16; // (from 16 m out the hill fills the view anyway)
      for (const r of pt.userData.ridges) r.visible = out;
    }
    this.time += dt;
    const off = (dist / 4) % 1;
    if (this.trackTex) { this.trackTex.map.offset.y = off; this.trackTex.normal.offset.y = off; }
    if (this.ballastSet) {
      const b = this.ballastSet, o = (dist / b.tile) % 1;
      b.map.offset.y = o; b.normal.offset.y = o; b.rough.offset.y = o;
      this.trackAO.offset.y = off;
    } else this.track.material.map.offset.y = off;
    this.sleepers.position.z = dist % SLEEPER_GAP;
    for (const s of this.strips) s.update(dist);
    if (((this._sigN = (this._sigN || 0) + 1) & 3) === 0) this.updateSignals();
    if (!this.cutouts) this.cutouts = new PropCutouts(this.scene, this.assets.glow);
    this.cutouts.update(this.strips, playerX * 0.78, this.night || 0);
    // instanced scenery: gather every placed copy into its template's instanced meshes
    const shells = this.shells || (this.shells = new ShellInstancer(this, this.draw));
    this.draw.begin();
    for (const inst of this.instancers.values()) inst.begin();
    for (const s of this.strips) for (const it of s.items) {
      const o = it.obj, inst = o.userData.inst;
      if (inst && o.visible) { o.updateMatrix(); inst.add(o); }
      else if (o.userData.shell && o.visible) shells.add(o);
    }
    this.meshInst.update(this.root);
    this.draw.end();

    // horizon landmarks pass by once per district (rising out of the haze, drifting aside, fading)
    // instead of standing in the same spot for the whole stretch
    {
      const f = (((dist + 30) % SEG) + SEG) % SEG / SEG;
      const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
      // a shorter pass, and only on every other visit to a district, so a hero landmark stays a moment
      const visit = Math.floor(Math.floor(Math.max(0, dist + 30) / SEG) / DISTRICTS.length);
      const vis = visit % 2 ? 0 : ss(0.06, 0.16, f) * (1 - ss(0.36, 0.46, f));
      for (const m of this.landmarks) {
        if (!m.material) continue;
        m.material.opacity = vis;
        m.position.x = m.userData.x0 + (m.userData.x0 < 0 ? -1 : 1) * f * 110;
        // sinks as the camera climbs (jetpack, skyways), so its foot never shows above the haze
        m.position.y = -8 - (1 - ss(0.06, 0.2, f)) * 12 - Math.max(0, (this.camY || 0) - 4.5) * 1.15;
        if (m.visible !== (vis > 0.01) && LANDMARKS[this.district.id] && LANDMARKS[this.district.id][this.landmarks.indexOf(m)]) m.visible = vis > 0.01;
      }
    }
    const di = districtAt(dist + 30);
    if (di !== this.district) {
      this.district = di;
      this.skyline.material = this.skylineMats[di.id];
      this.skylineLights.material = this.skylineLightMats[di.id];
      this.setLandmarks(di);
      this.setSea(di);
      if (dist > 10) {
        const chance = { downtown: 0.25, oldtown: 0.45, harbor: 0.5, neon: 0.4, rooftop: 0.35, beach: 0.08, frost: 0, foundry: 0.3 }[di.id] ?? 0.2;
        this.setWeather(Math.random() < chance);
      }
      if (this.onDistrict && dist > 10) this.onDistrict(di);
    }
    // tunnels are darker inside
    const tTarget = inTunnel(dist) ? 1 : 0;
    this.tunnelFactor += (tTarget - this.tunnelFactor) * Math.min(1, dt * 3);

    // shadow camera follows the runner
    this.sun.target.position.set(playerX * 0.5, 0, -12);
    if (!this.sunOffset) this.sunOffset = new THREE.Vector3(-8, 22, 10);
    this.sun.position.copy(this.sun.target.position).add(this.sunOffset);
    this.applyDayCycle(dist, dt);
    this.rollBillboards(dt);
    this.updateRain(dt, speed, playerX);
    this.updateSnow(dt, speed, playerX);
    this.updateEmbers(dt, speed, playerX);
    this.updateViaducts(dt);
    this.ledTex.offset.x = (this.ledTex.offset.x + dt * 0.06) % 1;
    // platform clocks follow the real time; hands only need updating once a second
    this.clockT = (this.clockT || 0) - dt;
    if (this.clocks.length && this.clockT <= 0) {
      this.clockT = 1;
      const now = new Date();
      const m = (now.getMinutes() + now.getSeconds() / 60) / 60, h = ((now.getHours() % 12) + m) / 12;
      for (const c of this.clocks) {
        const seg = c.min.parent && c.min.parent.parent; // the pooled station slice is hidden when recycled
        if (!seg || !seg.visible || !c.min.parent.visible) continue;
        c.min.rotation.z = -m * Math.PI * 2; c.hour.rotation.z = -h * Math.PI * 2;
      }
    }
    this.updateTraffic(dt);
    if (this._ridgeMats) for (const m of Object.values(this._ridgeMats)) m.color.copy(m.userData.base).lerp(this.scene.fog.color, m.userData.k);
    if (this.water.visible) {
      this.waterU.time.value = this.time;
      this.waterU.offset.value = dist;
      this.waterU.fogNear.value = this.scene.fog.near;
      this.waterU.fogFar.value = this.scene.fog.far;
    }
    this.warnMat.opacity = Math.max(0.15, this.night) * (Math.sin(this.time * 3.2) > 0.4 ? 1 : 0.08);
  }

  // hold each ad for a few seconds, then roll to the next one; the panel glows a little brighter as it lands
  rollBillboards(dt) {
    const HOLD = 3.4, ROLL = 0.5, N = T.BOARD_FRAMES;
    for (const m of this.boardMats) {
      const r = m.userData.roll;
      if (!r) continue;
      const t = this.time + r.phase;
      const idx = Math.floor(t / (HOLD + ROLL)), local = t - idx * (HOLD + ROLL);
      let k = clamp((local - HOLD) / ROLL, 0, 1);
      k = k * k * (3 - 2 * k);
      const f = (idx + k) % N;
      r.tex.offset.y = ((((N - 1 - f) / N) % 1 + 1) % 1) + (1 - T.BOARD_INSET) / (2 * N); // centred inside the frame's margin
      if (k > 0 && k < 1) r.kick = 1;
      else r.kick = Math.max(0, r.kick - dt * 2.5);
      m.emissiveIntensity += r.kick * 0.35;
    }
  }

  applyDayCycle(dist, dt = 1 / 60) {
    let t;
    const mood = MOOD[this.district.id];
    if (this.forceNight) t = 0.62;
    else if (!mood) t = (((dist + this.cycleOffset) / 3200) % 1 + 1) % 1;
    else {
      const f = clamp((((dist % SEG) + SEG) % SEG) / SEG, 0, 1);
      const target = lerp(mood[0], mood[1], f);
      // ease toward it along the shorter way round the cycle; a jump in distance (a new run) snaps
      this._todSnap = this._tod == null || Math.abs(dist - (this._todDist ?? dist)) > 60;
      if (this._todSnap) this._tod = target;
      else { let d = target - this._tod; d -= Math.round(d); this._tod += d * (1 - Math.exp(-dt * 0.9)); }
      t = ((this._tod % 1) + 1) % 1;
    }
    this._todDist = dist;
    let k = 0;
    while (k < PALETTE.length - 2 && PALETTE[k + 1].t < t) k++;
    const A = PALETTE[k], B = PALETTE[k + 1];
    const f = clamp((t - A.t) / (B.t - A.t), 0, 1);
    const s = f * f * (3 - 2 * f);
    const U = this.skyU;
    lerpHex(A.top, B.top, s, U.top.value);
    lerpHex(A.hor, B.hor, s, U.hor.value);
    lerpHex(A.sun, B.sun, s, U.sunColor.value);
    lerpHex(A.cloud, B.cloud, s, U.cloudColor.value);
    lerpHex(A.fog, B.fog, s, this.scene.fog.color);
    const night = lerp(A.night, B.night, s);
    const elev = lerp(A.elev, B.elev, s);
    // the district's own colour (TINT); without a mood (the old cycle) the Foundry and Boardwalk keep their tweaks
    const tint = mood && !this.forceNight ? TINT[this.district.id] : null;
    if (tint) {
      U.hor.value.lerp(cA.setHex(tint.hor), tint.k); U.top.value.lerp(cA.setHex(tint.top), tint.k);
      // the painted sky's hue: scaled so its brightness matches the painting's own (luminance 1)
      cA.setHex(tint.paint); const lum = 0.3 * cA.r + 0.59 * cA.g + 0.11 * cA.b;
      cA.multiplyScalar(1 / Math.max(0.05, lum));
      if (this._todSnap) U.paintTint.value.copy(cA); else U.paintTint.value.lerp(cA, 1 - Math.exp(-dt * 0.9));
      U.paintTintK.value = this._todSnap ? tint.pk : damp1(U.paintTintK.value, tint.pk, dt);
    } else {
      U.paintTintK.value = 0;
      if (this.district.embers) { U.hor.value.lerp(cA.setHex(night > 0.5 ? 0x5a2a18 : 0xe09060), 0.55); U.top.value.lerp(cA.setHex(night > 0.5 ? 0x1a1018 : 0x8a7a80), 0.35); }
      if (this.district.id === 'beach') { U.hor.value.lerp(cA.setHex(night > 0.5 ? 0x5a2a48 : 0xfdba74), 0.55); U.top.value.lerp(cA.setHex(night > 0.5 ? 0x1c1236 : 0xf48a8a), 0.4); }
    }
    U.night.value = night;
    U.time.value = this.time;
    U.sunDir.value.set(-0.45, elev, -1).normalize();
    if (!this.sunOffset) this.sunOffset = new THREE.Vector3();
    this.sunOffset.set(-6, 8 + elev * 20, 12);
    const tf = 1 - this.tunnelFactor * 0.55;
    this.sun.color.copy(U.sunColor.value);
    this.sun.intensity = lerp(A.sunI, B.sunI, s) * (1 - this.tunnelFactor * 0.8);
    this.hemi.intensity = lerp(A.hemi, B.hemi, s) * tf;
    this.hemi.color.copy(U.top.value).lerp(cA.setHex(0xffffff), 0.6);
    this.hemi.groundColor.setHex(night > 0.5 ? 0x2a2440 : 0x5a5048);
    this.scene.environmentIntensity = lerp(A.env, B.env, s) * tf * (this.skyGain ?? 1);
    if (!this.scene.environment) this.hemi.intensity *= 1.25;
    const hz = HAZE[this.district.id];
    if (tint) this.scene.fog.color.lerp(cA.setHex(tint.fog), tint.k * (1 - (this.wet || 0) * 0.4));
    else {
      if (hz !== undefined) this.scene.fog.color.lerp(cA.setHex(hz), (this.district.id === 'beach' ? 0.55 : 0.32) * (1 - night) * (1 - (this.wet || 0) * 0.6));
      if (this.district.snow) this.scene.fog.color.lerp(cA.setHex(night > 0.5 ? 0x3a4466 : 0xdfe8f2), 0.45);
      if (this.district.embers) this.scene.fog.color.lerp(cA.setHex(night > 0.5 ? 0x4a2418 : 0xc8885a), 0.55);
    }
    if (this.district.embers) this.hemi.groundColor.lerp(cA.setHex(0xa04a20), 0.5);
    // rain: thicker clouds, dimmer sun, closer fog; lightning flash on top
    const w = this.wet || 0;
    U.clouds.value = (this.district.snow ? 2.2 : 1) + w * 2.5; // Frost Line keeps its winter overcast
    // painted sky weights: night, then sunset while the sun is low, day otherwise; rain and snow thin it out
    const sunsetW = (1 - night) * (this.district.id === 'beach' ? Math.max(0.8, clamp((0.45 - elev) / 0.2, 0, 1)) : clamp((0.45 - elev) / 0.2, 0, 1));
    U.wNight.value = night; U.wSun.value = sunsetW; U.wDay.value = Math.max(0, 1 - night - sunsetW);
    U.paint.value = this.skyPainted ? 0.92 * (1 - w * 0.8) * (this.district.snow ? 0.75 : this.district.embers ? 0.55 : 1) : 0;
    U.cloudColor.value.multiplyScalar(1 - w * 0.45);
    this.sun.intensity *= 1 - w * 0.55;
    this.scene.fog.near = TEMPO.fogNear * (1 - w * 0.43);
    this.scene.fog.far = TEMPO.fogFar * (1 - w * 0.33);
    this.scene.fog.color.multiplyScalar(1 - w * 0.3);
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - 3.6 * dt);
      const f = this.flash > 0.6 || (this.flash > 0.2 && this.flash < 0.35) ? this.flash : 0;
      this.hemi.intensity += f * 3;
      U.hor.value.lerp(cA.setHex(0xe8eeff), f * 0.7);
    }
    this.night = night;
    if (this._refl && this.envs) {
      const k = night > 0.55 ? 'night' : elev < 0.32 ? 'sunset' : 'day';
      const pick = this.envs[k] || this.envs.day;
      if (this.scene.environment !== pick) this.scene.environment = pick;
      this.skyGain = SKY_GAIN[k]; // the skies differ in brightness; even them out
    } else this.skyGain = 1;
    // "neon rails": the polished rail heads glow faintly in the district's colour after dark
    this.railHeadMat.emissiveIntensity = night * 0.15 * (1 - this.tunnelFactor * 0.7);
    // FLOW: the track comes alive on the beat. The rail heads and sleepers flash in the district's colour
    // on every beat of the music and settle in between; losing FLOW cools them back down.
    const fk = this.flowK || 0;
    if (fk > 0.003) {
      const hit = Math.exp(-(this.beat || 0) * 5); // 1 on the beat, falling away before the next
      this.railHeadMat.emissiveIntensity += fk * (0.35 + 1.1 * hit);
      if (this.sleeperMat) { this.sleeperMat.emissive.copy(this.railHeadMat.emissive); this.sleeperMat.emissiveIntensity = fk * (0.08 + 0.32 * hit); }
    } else if (this.sleeperMat && this.sleeperMat.emissiveIntensity) this.sleeperMat.emissiveIntensity = 0;
    for (const [m, kk, base = 0] of this.assets.nightMats) m.emissiveIntensity = base + night * kk;
    this.lampGlow.opacity = night * 0.85;
    const sg = 0.55 + night * 0.6;
    // neon signs: mostly steady, now and then one buzzes and flickers
    this.flickT = (this.flickT || 0) - dt;
    if (this.flickT <= 0 && Math.random() < 1 - Math.pow(0.98, dt * 60)) { this.flickIdx = Math.floor(Math.random() * this.signMats.length); this.flickT = (20 + Math.random() * 30) / 60; }
    this.signMats.forEach((m, i) => {
      const off = i === this.flickIdx && this.flickT > 0 && Math.random() < 0.45;
      m.color.setScalar(off ? sg * 0.15 : sg);
    });
    const wetK = this.wet || 0;
    this.lampPoolMat.opacity = night * (0.55 + wetK * 0.35);
    if (this.lampPools && Math.abs(wetK - (this._poolWet ?? -1)) > 0.02) {
      this._poolWet = wetK;
      // on wet streets the light smears into long reflections toward the viewer
      for (const pl of this.lampPools) { pl.scale.set(1 - wetK * 0.3, 1, 1 + wetK * 2.4); pl.position.z = wetK * 2.6; }
    }
    this.elev = elev;
    // hazy, slightly darker than the horizon by day; deep blue silhouettes with lit windows at night
    this.skylineMats[this.district.id].color.copy(this.scene.fog.color).multiplyScalar(0.86).lerp(cA.setHex(0x2a3350), night);
    this.skylineLightMats[this.district.id].opacity = night * 0.95;
    // landmarks: a little haze by day, deep blue at night (the lit parts of the painting still show)
    cB.setHex(0xffffff).lerp(this.scene.fog.color, 0.28).lerp(cA.setHex(0x5a66a0), night * 0.75);
    for (const m of this.landmarks) if (m.visible) m.material.color.copy(cB);
  }
}
