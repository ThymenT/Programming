// Track toys and district gimmicks (3.46): the world reacts to you instead of only standing in the way.
//   blast doors  (The Foundry)  slam shut as you arrive: roll under the gap, they lift again behind you
//   cargo crane  (Harbor)       a crate on a hook sweeps across the lanes: roll under it or time your lane
//   ice floes    (Frost Line)   slabs that crack under your feet: hop from one to the next before they go
//   track switch (Downtown)     an express crosses to the next lane at a glowing junction
//   wall-runs    (anywhere)     a neon billboard wall beside an outer lane: swipe toward it to run along it
//   slap switch  (anywhere)     jump into the switch hanging over a lane: a shower of coins drops ahead
//   bounce drones(anywhere)     land on the first drone's pad and bounce from drone to drone
import * as THREE from 'three';
import { LANE_W, TRAIN_W, TRAIN_H, boxes, std, buildParcel, containerMaterial, containerUV } from './models.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { flyerMats, rodGeo, mergeAll, propGeo, bakeStatic } from './flyers.js';
import { districtAt, inTunnel, stationAt, TRACK_W } from './city.js';
import { TEMPO } from './tempo.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => t * t * (3 - 2 * t);
const laneX = (l) => (l - 1) * LANE_W;
export const WALL_X = TRACK_W / 2 + 0.2; // face of a wall-run billboard
export const WALL_Y = 1.0; // feet height while wall-running
const ICE_TOP = 1.0;
const DRONE_TOP = 2.3;
const SLAP_Y = 3.05; // a head above this when passing under the switch slaps it

// ---------------------------------------------------------------- shared look
let M = null;
function mats() {
  if (M) return M;
  const canvas = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  };
  // hazard stripes with a scuffed steel plate behind
  const hazard = canvas(256, 256, (x, w, h) => {
    x.fillStyle = '#6b7380'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`; x.fillRect(Math.random() * w, Math.random() * h, 40, 2); }
    x.strokeStyle = 'rgba(0,0,0,0.5)'; x.lineWidth = 3;
    for (let y = 0; y < h; y += 64) { x.beginPath(); x.moveTo(0, y); x.lineTo(w, y); x.stroke(); }
    for (let k = 0; k < 16; k++) for (let y = 0; y < 3; y++) { x.fillStyle = '#9aa1ab'; x.beginPath(); x.arc(8 + k * 16, 32 + y * 64 + (k % 2) * 4, 2.4, 0, 7); x.fill(); }
    x.save(); x.beginPath(); x.rect(0, h - 56, w, 56); x.clip();
    for (let i = -4; i < 12; i++) { x.fillStyle = i % 2 ? '#141414' : '#f2b705'; x.beginPath(); x.moveTo(i * 32, h); x.lineTo(i * 32 + 32, h); x.lineTo(i * 32 + 88, h - 56); x.lineTo(i * 32 + 56, h - 56); x.fill(); }
    x.restore();
  });
  // a billboard wall's face: dark panel with chevrons pointing the way (scrolled along it)
  const chev = canvas(256, 128, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#120a2a'); g.addColorStop(1, '#1d0d33');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.lineWidth = 14; x.lineJoin = 'miter';
    for (let i = 0; i < 4; i++) {
      x.strokeStyle = i % 2 ? '#ff4df0' : '#3ff6ff';
      x.shadowColor = x.strokeStyle; x.shadowBlur = 12;
      x.beginPath(); x.moveTo(20 + i * 64, 24); x.lineTo(52 + i * 64, 64); x.lineTo(20 + i * 64, 104); x.stroke();
    }
  });
  chev.wrapS = THREE.RepeatWrapping;
  // ice: pale blue with white veins; cracks are a second layer faded in as it breaks
  const ice = canvas(256, 256, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#7cc8ee'); g.addColorStop(0.5, '#a9e2fb'); g.addColorStop(1, '#4f9fd0');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.strokeStyle = 'rgba(255,255,255,0.55)'; x.lineWidth = 1.5;
    for (let i = 0; i < 26; i++) { x.beginPath(); let px = Math.random() * w, py = Math.random() * h; x.moveTo(px, py); for (let k = 0; k < 4; k++) { px += (Math.random() - 0.5) * 60; py += (Math.random() - 0.5) * 60; x.lineTo(px, py); } x.stroke(); }
  });
  const cracks = canvas(256, 256, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    x.strokeStyle = '#ffffff'; x.lineWidth = 3; x.shadowColor = '#bff4ff'; x.shadowBlur = 6;
    for (let s = 0; s < 3; s++) {
      const cx = 60 + Math.random() * 140, cy = 60 + Math.random() * 140;
      for (let i = 0; i < 9; i++) {
        let px = cx, py = cy; const a = (i / 9) * Math.PI * 2 + Math.random() * 0.5;
        x.beginPath(); x.moveTo(px, py);
        for (let k = 0; k < 5; k++) { px += Math.cos(a + (Math.random() - 0.5) * 0.8) * 22; py += Math.sin(a + (Math.random() - 0.5) * 0.8) * 22; x.lineTo(px, py); }
        x.stroke();
      }
    }
  });
  const crate = canvas(256, 128, (x, w, h) => {
    x.fillStyle = '#d4492e'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 12) { x.fillStyle = i % 24 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.08)'; x.fillRect(i, 0, 5, h); }
    x.fillStyle = 'rgba(255,255,255,0.85)'; x.font = 'bold 30px sans-serif'; x.fillText('NRX 4410', 18, 46);
    x.font = 'bold 16px sans-serif'; x.fillText('MAX GROSS 24000KG', 18, 72);
    x.fillStyle = '#1b1b1b'; x.fillRect(0, h - 10, w, 10);
  });
  M = {
    hazard: std({ map: hazard, roughness: 0.5, metalness: 0.35, emissive: 0x3a2208, emissiveIntensity: 0.5 }),
    steel: std({ color: 0x4a515c, roughness: 0.45, metalness: 0.6 }),
    yellow: std({ color: 0xf2b705, roughness: 0.5, metalness: 0.3 }),
    lip: new THREE.MeshBasicMaterial({ color: 0xff6a1a, toneMapped: false }),
    lampOn: new THREE.MeshBasicMaterial({ color: 0xff8a1a, toneMapped: false }),
    wall: new THREE.MeshBasicMaterial({ map: chev, toneMapped: false }),
    tubeC: new THREE.MeshBasicMaterial({ color: 0x3ff6ff, toneMapped: false }),
    tubeM: new THREE.MeshBasicMaterial({ color: 0xff4df0, toneMapped: false }),
    ice: std({ map: ice, color: 0xb8e6ff, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.86, emissive: 0x1b5c80, emissiveIntensity: 0.3 }),
    cracks,
    crate: std({ map: crate, roughness: 0.6, metalness: 0.35 }),
    cable: new THREE.MeshBasicMaterial({ color: 0x15171b }),
    glowG: new THREE.MeshBasicMaterial({ color: 0x7dff4d, toneMapped: false, transparent: true, opacity: 0.9 }),
    glowY: new THREE.MeshBasicMaterial({ color: 0xffd21a, toneMapped: false }),
    padOn: new THREE.MeshBasicMaterial({ color: 0x3ff6ff, toneMapped: false }),
    prop: new THREE.MeshBasicMaterial({ color: 0xd8f6ff, transparent: true, opacity: 0.35, depthWrite: false }),
    drone: std({ color: 0xf0f2f5, roughness: 0.35, metalness: 0.25 }),
    droneDark: std({ color: 0x22252b, roughness: 0.5, metalness: 0.5 }),
    switchBox: std({ color: 0x3a2f5a, roughness: 0.4, metalness: 0.4, emissive: 0xff4df0, emissiveIntensity: 0.35 }),
    switchFace: new THREE.MeshBasicMaterial({ color: 0xffd21a, toneMapped: false }),
    junction: new THREE.MeshBasicMaterial({ color: 0x3ff6ff, toneMapped: false, transparent: true, opacity: 0.85, depthWrite: false }),
  };
  return M;
}
export function gimmickTick(t) {
  if (!M) return;
  M.wall.map.offset.x = (-t * 1.6) % 1;
  M.lampOn.color.setHex(Math.sin(t * 12) > 0 ? 0xff8a1a : 0x401808);
  M.junction.opacity = 0.55 + 0.4 * (0.5 + 0.5 * Math.sin(t * 10));
  M.padOn.color.setScalar(1).multiplyScalar(0.7 + 0.5 * (0.5 + 0.5 * Math.sin(t * 8))).multiply(new THREE.Color(0x3ff6ff));
}

// ---------------------------------------------------------------- models
// little helpers for the builders below
const rbox = (w, h, d, x, y, z, r = 0.06) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)).translate(x, y, z);
const cyl = (r, h, x, y, z, seg = 10, axis = 'y') => {
  const c = new THREE.CylinderGeometry(r, r, h, seg);
  if (axis === 'x') c.rotateZ(Math.PI / 2); else if (axis === 'z') c.rotateX(Math.PI / 2);
  return c.translate(x, y, z);
};
const solid = (list, mat, shadow = true) => { const m = new THREE.Mesh(mergeAll(list), mat); m.castShadow = shadow; return m; };

function buildBlastDoor() {
  const S = mats();
  const g = new THREE.Group();
  const X = TRACK_W / 2 + 0.5, TOP = 7.4;
  // two armoured pillars with a guide channel on the inside face, bolted plates and a hazard plinth,
  // carrying the housing the door hides in
  const steel = [], dark = [], yellow = [], bolts = [];
  for (const sx of [-1, 1]) {
    steel.push(rbox(0.9, TOP, 1.4, sx * X, TOP / 2, 0, 0.08));
    dark.push(new THREE.BoxGeometry(0.16, TOP - 0.6, 0.9).translate(sx * (X - 0.5), TOP / 2 + 0.3, 0)); // the slot the slab runs in
    steel.push(rbox(1.15, 0.5, 1.7, sx * X, 0.25, 0, 0.05));
    for (const y of [1.2, 3.0, 4.8]) yellow.push(rbox(0.96, 0.35, 1.46, sx * X, y, 0, 0.04));
    // plates on the front and back with bolt rows
    for (const z of [-0.71, 0.71]) for (let y = 0.8; y < TOP - 0.3; y += 0.6) for (const bx of [-0.3, 0.3]) bolts.push(cyl(0.035, 0.04, sx * X + bx, y, z, 6, 'z'));
    // hydraulic rams on the outside face
    steel.push(cyl(0.12, 3.2, sx * (X + 0.55), 2.4, 0.35, 12));
    steel.push(cyl(0.07, 2.4, sx * (X + 0.55), 4.9, 0.35, 10));
    dark.push(cyl(0.16, 0.18, sx * (X + 0.55), 0.85, 0.35, 12));
    dark.push(new THREE.BoxGeometry(0.22, 0.12, 0.3).translate(sx * (X + 0.5), 6.1, 0.35));
  }
  // the housing with a lip of armour along its bottom edge and a sign plate
  steel.push(rbox(X * 2 + 0.9, 1.6, 1.6, 0, TOP + 0.4, 0, 0.1));
  dark.push(new THREE.BoxGeometry(X * 2 - 0.6, 0.2, 0.9).translate(0, TOP - 0.42, 0));
  for (const z of [-0.81, 0.81]) for (let x = -X; x <= X + 0.01; x += (X * 2) / 9) bolts.push(cyl(0.04, 0.04, x, TOP + 0.95, z, 6, 'z'));
  yellow.push(new THREE.BoxGeometry(X * 2 + 0.95, 0.16, 1.65).translate(0, TOP - 0.3, 0));
  g.add(solid(steel, S.steel), solid(dark, S.droneDark), solid(yellow, S.yellow), solid(bolts, S.steel, false));
  // the slab: hazard plate with stiffening ribs, edge stiles, and a glowing lip under it
  const door = new THREE.Group();
  const W = X * 2 - 0.6, H = 5.0;
  const slab = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.7).translate(0, H / 2, 0), S.hazard);
  slab.castShadow = true;
  door.add(slab);
  const ribs = [];
  for (const z of [-0.38, 0.38]) {
    for (const y of [1.6, 2.9, 4.2]) ribs.push(rbox(W - 0.4, 0.16, 0.08, 0, y, z, 0.03));
    for (const x of [-W / 2 + 0.12, W / 2 - 0.12]) ribs.push(rbox(0.22, H - 0.1, 0.1, x, H / 2, z, 0.03));
    for (const x of [-W / 4, 0, W / 4]) ribs.push(rbox(0.12, 3.2, 0.06, x, 2.9, z, 0.02));
  }
  door.add(solid(ribs, S.steel, false));
  door.add(new THREE.Mesh(boxes([[W, 0.1, 0.74, 0, 0.05, 0]]), S.lip));
  g.add(door);
  // caged warning lamps on top of the housing
  const lamps = new THREE.Mesh(mergeAll([-X, X].map((x) => new THREE.SphereGeometry(0.18, 12, 10).translate(x, TOP + 1.42, 0.4))), S.lampOn);
  g.add(lamps);
  const cage = [];
  for (const x of [-X, X]) {
    cage.push(cyl(0.22, 0.06, x, TOP + 1.24, 0.4, 14));
    for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + 0.4; cage.push(rodGeo(0.018, [x + Math.cos(a) * 0.21, TOP + 1.24, 0.4 + Math.sin(a) * 0.21], [x + Math.cos(a) * 0.04, TOP + 1.66, 0.4 + Math.sin(a) * 0.04], 4)); }
  }
  g.add(solid(cage, S.droneDark, false));
  g.userData.anim = (o, ahead) => {
    // up at 55 m, slammed down to roll height by 11 m, lifting again just after you pass
    let bottom;
    if (ahead > 11) bottom = 1.45 + 5.2 * smooth(clamp((ahead - 11) / 44, 0, 1));
    else if (ahead > -0.6) bottom = 1.45;
    else bottom = 1.45 + Math.min(5.2, (-ahead - 0.6) * 2.4);
    door.position.y = bottom;
    o.doorY = bottom;
  };
  return g;
}

// a square lattice leg: four chords with ladder bracing on every face
function latticeLeg(list, x, z, h, w = 0.5) {
  const c = w / 2 - 0.04;
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) list.push(new THREE.BoxGeometry(0.09, h, 0.09).translate(x + a * c, h / 2, z + b * c));
  for (let y = 0.6; y < h - 0.3; y += 0.9) {
    for (const s of [-1, 1]) {
      list.push(rodGeo(0.025, [x - c, y, z + s * c], [x + c, y + 0.9, z + s * c], 4));
      list.push(rodGeo(0.025, [x + s * c, y, z - c], [x + s * c, y + 0.9, z + c], 4));
    }
  }
}
// a lattice girder along x: top and bottom chords with a zig-zag web, both sides
function girder(list, L, y, z, h = 0.7, w = 0.5) {
  for (const zz of [z - w / 2, z + w / 2]) {
    list.push(new THREE.BoxGeometry(L, 0.12, 0.12).translate(0, y + h / 2, zz));
    list.push(new THREE.BoxGeometry(L, 0.12, 0.12).translate(0, y - h / 2, zz));
    const n = Math.round(L / 0.8);
    for (let k = 0; k < n; k++) {
      const x0 = -L / 2 + (k / n) * L, x1 = -L / 2 + ((k + 1) / n) * L;
      list.push(rodGeo(0.035, [x0, k % 2 ? y + h / 2 : y - h / 2, zz], [x1, k % 2 ? y - h / 2 : y + h / 2, zz], 4));
    }
  }
  list.push(new THREE.BoxGeometry(L, 0.04, w).translate(0, y + h / 2 + 0.06, z));
}

function buildCraneGantry() {
  const S = mats(), F = flyerMats();
  const g = new THREE.Group();
  const X = TRACK_W / 2 + 1.4, Y = 10.4;
  const yel = [], dark = [], steel = [];
  for (const sx of [-1, 1]) {
    for (const z of [-1.2, 1.2]) latticeLeg(yel, sx * X, z, Y - 0.3);
    // a sill beam joining each pair of legs at the foot and the head, with a diagonal brace
    yel.push(rbox(0.5, 0.4, 3.0, sx * X, 0.95, 0, 0.05));
    yel.push(rbox(0.5, 0.4, 3.0, sx * X, Y - 0.5, 0, 0.05));
    for (const zs of [-1, 1]) yel.push(rodGeo(0.06, [sx * X, 1.2, zs * 1.15], [sx * X, Y - 0.7, -zs * 1.15], 6));
    // the bogie the leg rides on: a beam with two wheels each end on a ground rail
    dark.push(rbox(0.7, 0.55, 3.4, sx * X, 0.45, 0, 0.06));
    for (const z of [-1.3, -0.7, 0.7, 1.3]) dark.push(cyl(0.26, 0.2, sx * X + sx * 0.0, 0.26, z, 14, 'x'));
    steel.push(new THREE.BoxGeometry(0.18, 0.08, 6.0).translate(sx * X, 0.04, 0));
    // a ladder up the outside of the front leg
    for (const lx of [-0.22, 0.22]) steel.push(new THREE.BoxGeometry(0.04, Y - 1.6, 0.04).translate(sx * (X + 0.38) + lx * 0, 0.8 + (Y - 1.6) / 2, 1.2 + lx));
    for (let y = 1.0; y < Y - 0.8; y += 0.32) steel.push(new THREE.BoxGeometry(0.03, 0.03, 0.44).translate(sx * (X + 0.38), y, 1.2));
  }
  // the two girders the trolley runs between, and a walkway rail on top
  const L = X * 2 + 1.2;
  for (const z of [-1.2, 1.2]) girder(yel, L, Y, z);
  for (const z of [-1.5, 1.5]) steel.push(new THREE.BoxGeometry(L, 0.04, 0.04).translate(0, Y + 0.9, z));
  for (let x = -L / 2; x <= L / 2 + 0.01; x += 1.2) for (const z of [-1.5, 1.5]) steel.push(new THREE.BoxGeometry(0.04, 0.5, 0.04).translate(x, Y + 0.65, z));
  // the operator's cab hanging under the girder on the left
  const cab = [];
  cab.push(rbox(1.3, 1.1, 1.3, -X + 0.95, Y - 1.25, 0, 0.12));
  g.add(solid(yel, S.yellow), solid(dark, S.droneDark), solid(steel, S.steel), solid(cab, S.steel));
  g.add(new THREE.Mesh(mergeAll([new THREE.BoxGeometry(1.0, 0.55, 0.02).translate(-X + 0.95, Y - 1.15, 0.66), new THREE.BoxGeometry(0.02, 0.55, 1.0).translate(-X + 1.61, Y - 1.15, 0)]), F.glass));
  // a winch house on top of the girders
  g.add(solid([rbox(1.0, 0.8, 1.2, -X, Y + 0.8, 0, 0.08)], S.steel));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8).translate(-X, Y + 1.3, 0), S.lampOn));
  return g;
}

function buildHookCrate() {
  const S = mats();
  const g = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.position.y = 10.2;
  g.add(pivot);
  // the trolley rides the gantry: a frame on four wheels with the hoist drum on it
  const trolley = new THREE.Group();
  trolley.add(solid([rbox(1.4, 0.5, 2.2, 0, 0.1, 0, 0.06), cyl(0.28, 1.1, 0, 0.5, 0, 16, 'x')], S.steel));
  trolley.add(solid([-0.85, 0.85].flatMap((z) => [-0.55, 0.55].map((x) => cyl(0.16, 0.12, x, -0.12, z * 1.25, 12, 'x'))), S.droneDark));
  trolley.position.y = 10.2;
  g.add(trolley);
  const L = 10.2 - 4.25;
  // two hoist ropes down to a yellow spreader frame locked onto the container's corner castings
  const ropes = [];
  for (const x of [-0.5, 0.5]) for (const z of [-0.2, 0.2]) ropes.push(cyl(0.025, L - 0.55, x, -(L - 0.55) / 2, z, 6));
  pivot.add(solid(ropes, S.cable, false));
  const crate = new THREE.Group();
  crate.position.y = -L;
  const spreader = [rbox(2.2, 0.22, 0.3, 0, 0.28, 0, 0.04), rbox(0.3, 0.22, 2.9, -0.95, 0.28, 0, 0.04), rbox(0.3, 0.22, 2.9, 0.95, 0.28, 0, 0.04), rbox(1.3, 0.3, 0.6, 0, 0.52, 0, 0.06)];
  for (const x of [-0.5, 0.5]) spreader.push(cyl(0.09, 0.16, x, 0.72, 0, 10, 'z')); // sheaves
  crate.add(solid(spreader, S.yellow));
  // a 3 m container: the harbour's own container livery, ribbed doors, corner castings and rails
  const geo = new THREE.BoxGeometry(2.4, 2.5, 3.0).translate(0, -1.25, 0);
  containerUV(geo, 3.0);
  const body = new THREE.Mesh(geo, containerMaterial(1));
  body.castShadow = true;
  crate.add(body);
  const frame = [];
  for (const x of [-1.15, 1.15]) for (const z of [-1.45, 1.45]) {
    frame.push(new THREE.BoxGeometry(0.12, 2.5, 0.12).translate(x, -1.25, z));
    for (const y of [-0.07, -2.43]) frame.push(new THREE.BoxGeometry(0.17, 0.15, 0.17).translate(x, y, z));
  }
  for (const y of [-0.05, -2.45]) for (const x of [-1.17, 1.17]) frame.push(new THREE.BoxGeometry(0.1, 0.14, 3.0).translate(x, y, 0));
  for (const y of [-0.05, -2.45]) for (const z of [-1.47, 1.47]) frame.push(new THREE.BoxGeometry(2.4, 0.14, 0.1).translate(0, y, z));
  // door bars on the end that faces you
  for (const x of [-0.75, -0.3, 0.3, 0.75]) frame.push(cyl(0.025, 2.2, x, -1.25, 1.52, 6));
  crate.add(solid(frame, S.steel));
  crate.add(new THREE.Mesh(boxes([[2.46, 0.06, 3.04, 0, -2.52, 0]]), S.glowG)); // a green edge glow under it: the height you roll under
  pivot.add(crate);
  g.userData.anim = (o, ahead, t) => {
    const x = Math.sin(o.phase + t * o.w) * o.amp;
    const ang = Math.asin(clamp(x / (L + 1.2), -0.6, 0.6));
    // the group sits at the crate's x (what the collision uses): hang the pivot back over the centre
    g.position.x = 0;
    pivot.rotation.z = ang;
  };
  return g;
}

// powdery snow drifts on an ice floe's top, transparent between the patches
let snowTex = null;
function snowCap() {
  if (snowTex) return snowTex;
  const c = document.createElement('canvas'); c.width = 128; c.height = 512;
  const x = c.getContext('2d');
  x.clearRect(0, 0, 128, 512);
  // drifts along both edges and a few blobs inside
  for (let i = 0; i < 260; i++) {
    const edge = Math.random() < 0.7, side = Math.random() < 0.5;
    const px = edge ? (side ? Math.random() * 22 : 128 - Math.random() * 22) : 20 + Math.random() * 88;
    const py = Math.random() * 512, r = 4 + Math.random() * (edge ? 12 : 8);
    const gr = x.createRadialGradient(px, py, 0, px, py, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(240,250,255,0)');
    x.fillStyle = gr; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill();
  }
  snowTex = new THREE.CanvasTexture(c); snowTex.colorSpace = THREE.SRGBColorSpace; snowTex.wrapT = THREE.RepeatWrapping;
  return snowTex;
}
let snowMat = null;
function buildIceFloe(len) {
  const S = mats();
  const g = new THREE.Group();
  const W = TRAIN_W + 0.1;
  const body = new THREE.Group();
  // a bevelled slab of ice
  const sg = new RoundedBoxGeometry(W, ICE_TOP, len, 3, 0.16).translate(0, ICE_TOP / 2, -len / 2);
  const slab = new THREE.Mesh(sg, S.ice);
  slab.castShadow = true; slab.receiveShadow = true;
  const uv = sg.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * Math.max(1, len / W));
  body.add(slab);
  // snow drifts on top
  snowMat = snowMat || std({ map: snowCap(), transparent: true, roughness: 0.9, depthWrite: false, emissive: 0x6688aa, emissiveIntensity: 0.25 });
  const sn = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.12, len - 0.12).rotateX(-Math.PI / 2).translate(0, ICE_TOP + 0.006, -len / 2), snowMat.clone());
  sn.material.map = snowMat.map.clone(); sn.material.map.repeat.set(1, Math.max(1, len / 8)); sn.material.map.needsUpdate = true;
  body.add(sn);
  // jagged shards frozen to the sides and a few icicles under the lip
  const shards = [];
  for (let z = 0.6; z < len - 0.4; z += 1.1 + ((z * 7.3) % 0.9)) for (const sx of [-1, 1]) {
    const h = 0.3 + ((z * 3.1) % 0.4);
    shards.push(new THREE.ConeGeometry(0.11, h, 5).rotateZ(sx * 0.35 + Math.PI).translate(sx * (W / 2 + 0.02), ICE_TOP * 0.5 - h * 0.25, -z));
    shards.push(new THREE.OctahedronGeometry(0.12 + ((z * 5.7) % 0.1)).scale(0.8, 1.4, 0.8).translate(sx * (W / 2 - 0.02), 0.25, -z - 0.5));
  }
  if (shards.length) body.add(solid(shards, S.ice, false));
  const cm = new THREE.MeshBasicMaterial({ map: S.cracks, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const ck = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.05, len - 0.05).rotateX(-Math.PI / 2).translate(0, ICE_TOP + 0.012, -len / 2), cm);
  body.add(ck);
  g.add(body);
  g.userData.anim = (o) => {
    const k = clamp(o.crack / ICE_LIFE, 0, 1);
    cm.opacity = k > 0 ? 0.25 + 0.75 * k : 0;
    body.position.x = k > 0.4 ? (Math.random() - 0.5) * 0.06 * k : 0;
  };
  return g;
}
const ICE_LIFE = 0.55;

function buildJunction(from, to) {
  const S = mats();
  const g = new THREE.Group();
  // a glowing diverging rail on the ground from one lane to the next, with chevrons pointing the way,
  // and a signal box with an arrow on a truss gantry over the track
  const dx = laneX(to) - laneX(from), L = 10;
  const ang = Math.atan2(dx, L);
  const len = Math.hypot(dx, L);
  const rails = [];
  for (const off of [-0.72, 0.72]) {
    const r = new THREE.BoxGeometry(0.12, 0.06, len).rotateY(ang).translate(laneX(from) + dx / 2 + off, 0.2, len / 2 - 1);
    rails.push(r);
  }
  for (let k = 1; k < 5; k++) {
    const f = k / 5, cx = laneX(from) + dx * (1 - f), cz = -1 + L * f;
    const ch = new THREE.Shape();
    ch.moveTo(-0.45, -0.1); ch.lineTo(0, 0.25); ch.lineTo(0.45, -0.1); ch.lineTo(0.45, -0.3); ch.lineTo(0, 0.05); ch.lineTo(-0.45, -0.3);
    rails.push(new THREE.ShapeGeometry(ch).rotateX(-Math.PI / 2).rotateY(Math.PI + ang).translate(cx, 0.205, cz));
  }
  g.add(new THREE.Mesh(mergeAll(rails), S.junction));
  const X = TRACK_W / 2 + 0.7, Y = 7.2;
  g.add(gantry(X, Y, S, [rodGeo(0.035, [laneX(from) - 0.6, Y - 0.2, 0.1], [laneX(from) - 0.6, Y - 0.55, 0.1], 6), rodGeo(0.035, [laneX(from) + 0.6, Y - 0.2, 0.1], [laneX(from) + 0.6, Y - 0.55, 0.1], 6)]));
  const sign = new THREE.Group();
  sign.add(solid([rbox(2.3, 1.4, 0.22, 0, 0, -0.04, 0.08)], S.switchBox));
  sign.add(new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.1).translate(0, 0, 0.075), S.droneDark));
  // a hood over the screen and two signal lamps
  sign.add(solid([new THREE.BoxGeometry(2.3, 0.06, 0.34).translate(0, 0.72, 0.1)], S.steel, false));
  sign.add(new THREE.Mesh(mergeAll([-0.95, 0.95].map((x) => new THREE.CircleGeometry(0.07, 12).translate(x, 0.44, 0.08))), S.lampOn));
  const ar = new THREE.Shape();
  ar.moveTo(-0.7, 0.18); ar.lineTo(0.2, 0.18); ar.lineTo(0.2, 0.42); ar.lineTo(0.75, 0); ar.lineTo(0.2, -0.42); ar.lineTo(0.2, -0.18); ar.lineTo(-0.7, -0.18);
  const arrow = new THREE.Mesh(new THREE.ShapeGeometry(ar), S.junction);
  arrow.position.z = 0.08;
  arrow.rotation.z = dx > 0 ? 0 : Math.PI;
  sign.add(arrow);
  sign.position.set(laneX(from), Y - 1.1, 0.1);
  g.add(sign);
  // the junction sits a little behind its d: the sign at the switch point, rails running toward you
  return g;
}

// the slap switch's face: a hand print on hazard yellow
let palmTex = null;
function palm() {
  if (palmTex) return palmTex;
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#ffd21a'; x.fillRect(0, 0, 128, 128);
  x.fillStyle = '#1b1b24';
  x.beginPath(); x.ellipse(64, 80, 26, 28, 0, 0, Math.PI * 2); x.fill();
  for (const [cx, cy, a, l] of [[34, 70, -0.9, 20], [44, 40, -0.25, 26], [62, 34, 0, 30], [80, 38, 0.2, 27], [94, 52, 0.45, 21]]) {
    x.save(); x.translate(cx, cy); x.rotate(a); x.beginPath(); x.ellipse(0, 0, 8, l / 2 + 4, 0, 0, Math.PI * 2); x.fill(); x.restore();
  }
  palmTex = new THREE.CanvasTexture(c); palmTex.colorSpace = THREE.SRGBColorSpace;
  return palmTex;
}
// a light gantry over the track: round posts on base plates with hazard collars, a box-truss beam
function gantry(X, Y, S, extra = []) {
  const steel = [], collar = [];
  for (const sx of [-1, 1]) {
    steel.push(new THREE.CylinderGeometry(0.14, 0.16, Y, 12).translate(sx * X, Y / 2, 0));
    steel.push(new THREE.BoxGeometry(0.6, 0.08, 0.6).translate(sx * X, 0.04, 0));
    collar.push(new THREE.CylinderGeometry(0.17, 0.17, 0.5, 12).translate(sx * X, 0.6, 0));
  }
  // the beam: two chords with zig-zag web on front and back
  const L = X * 2 + 0.3;
  for (const z of [-0.16, 0.16]) for (const y of [Y - 0.18, Y + 0.18]) steel.push(rodGeo(0.045, [-L / 2, y, z], [L / 2, y, z], 6));
  for (const z of [-0.16, 0.16]) for (let k = 0; k < 14; k++) {
    const x0 = -L / 2 + (k / 14) * L, x1 = -L / 2 + ((k + 1) / 14) * L;
    steel.push(rodGeo(0.025, [x0, k % 2 ? Y + 0.18 : Y - 0.18, z], [x1, k % 2 ? Y - 0.18 : Y + 0.18, z], 5));
  }
  const g = new THREE.Group();
  const a = new THREE.Mesh(mergeAll([...steel, ...extra]), S.steel); a.castShadow = true; g.add(a);
  g.add(new THREE.Mesh(mergeAll(collar), S.hazard));
  return g;
}
function buildSlapSwitch(lane) {
  const S = mats();
  const X = TRACK_W / 2 + 0.7, Y = 6.4, lx = laneX(lane);
  const g = gantry(X, Y, S, [rodGeo(0.03, [lx, Y - 0.2, 0], [lx, 4.4, 0], 6)]);
  const box = new THREE.Group();
  box.position.set(lx, 4.15, 0);
  // the housing: a rounded purple box, a yellow frame round its face and two warning lamps
  const hb = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.46, 0.4, 2, 0.08), S.switchBox); hb.castShadow = true; box.add(hb);
  box.add(new THREE.Mesh(mergeAll([new THREE.BoxGeometry(0.74, 0.05, 0.05).translate(0, 0.21, 0.19), new THREE.BoxGeometry(0.05, 0.42, 0.05).translate(-0.35, 0, 0.19), new THREE.BoxGeometry(0.05, 0.42, 0.05).translate(0.35, 0, 0.19)]), S.yellow));
  const lamps = new THREE.Mesh(mergeAll([-0.42, 0.42].map((x) => new THREE.SphereGeometry(0.07, 10, 8).translate(x, 0.1, 0))), S.lampOn);
  box.add(lamps);
  const paddle = new THREE.Group();
  paddle.position.y = -0.21;
  const pf = new THREE.Mesh(new RoundedBoxGeometry(0.54, 0.54, 0.1, 2, 0.04).translate(0, -0.27, 0), S.switchFace); paddle.add(pf);
  const icon = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42).translate(0, -0.27, 0.052), new THREE.MeshBasicMaterial({ map: palm(), toneMapped: false }));
  paddle.add(icon);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42).rotateY(Math.PI).translate(0, -0.27, -0.052), icon.material); paddle.add(back);
  paddle.add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 8).rotateZ(Math.PI / 2), S.steel)); // hinge
  box.add(paddle);
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.6, 28), S.glowY);
  halo.position.set(0, -0.48, 0.08);
  box.add(halo);
  g.add(box);
  g.userData.anim = (o, ahead, t) => {
    const k = o.slapT != null ? Math.min(1, (t - o.slapT) / 0.25) : 0;
    paddle.rotation.x = o.slapT != null ? -1.9 * smooth(k) : Math.sin(t * 4) * 0.12;
    box.rotation.z = o.slapT != null ? Math.sin((t - o.slapT) * 18) * 0.3 * Math.max(0, 1 - (t - o.slapT) * 1.5) : 0;
    halo.visible = o.slapT == null;
    halo.scale.setScalar(1 + 0.12 * Math.sin(t * 8));
  };
  return g;
}

// a bounce drone: a chunky delivery quad with a glowing trampoline pad on top (what you land on), ducted
// rotors, a face that looks down the track at you and a parcel slung underneath
function buildDrone() {
  const S = mats(), F = flyerMats();
  const g = new THREE.Group();
  const body = new THREE.Group();
  const add = (geo, mat, sh = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = sh; body.add(m); return m; };
  // the pad: glowing disc, a white rim and dark target rings
  add(new THREE.CylinderGeometry(0.62, 0.66, 0.1, 32).translate(0, -0.03, 0), S.padOn, false);
  add(new THREE.TorusGeometry(0.68, 0.06, 8, 36).rotateX(Math.PI / 2).translate(0, 0.0, 0), S.drone);
  add(mergeAll([new THREE.RingGeometry(0.42, 0.47, 32), new THREE.RingGeometry(0.2, 0.25, 32)].map((r) => r.rotateX(-Math.PI / 2).translate(0, 0.024, 0))), S.droneDark, false);
  // hull, accent band, belly pack
  add(new RoundedBoxGeometry(1.36, 0.34, 1.36, 3, 0.12).translate(0, -0.26, 0), S.drone);
  add(new THREE.BoxGeometry(1.38, 0.05, 1.38).translate(0, -0.3, 0), F.cyan, false);
  add(new RoundedBoxGeometry(0.8, 0.16, 0.8, 2, 0.05).translate(0, -0.49, 0), S.droneDark);
  // face toward the runner (+z): a dark visor with two glowing eyes
  add(new RoundedBoxGeometry(0.76, 0.18, 0.05, 2, 0.04).translate(0, -0.25, 0.69), F.glass, false);
  for (const x of [-0.17, 0.17]) add(new THREE.CircleGeometry(0.055, 14).translate(x, -0.24, 0.72), F.cyan, false);
  // arms, motor pods, ducts and rotors
  const props = [], arms = [], pods = [], ducts = [];
  for (const [px, pz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const x = px * 1.02, z = pz * 1.02;
    arms.push(rodGeo(0.05, [px * 0.5, -0.24, pz * 0.5], [x, -0.14, z]));
    pods.push(new THREE.CylinderGeometry(0.1, 0.12, 0.2, 14).translate(x, -0.13, z));
    ducts.push(new THREE.TorusGeometry(0.46, 0.04, 8, 30).rotateX(Math.PI / 2).translate(x, -0.06, z));
    const pr = propGeo(0.82, 0.08, F.blade); pr.position.set(x, -0.03, z); body.add(pr); props.push(pr);
  }
  add(mergeAll(arms), F.grey);
  add(mergeAll(pods), S.droneDark);
  add(mergeAll(ducts), S.drone);
  // nav lights on the front ducts
  add(new THREE.SphereGeometry(0.05, 8, 6).translate(-1.02, -0.06, 1.5), F.red, false);
  add(new THREE.SphereGeometry(0.05, 8, 6).translate(1.02, -0.06, 1.5), F.green, false);
  // the parcel on four straps
  const parcel = buildParcel(null, false); parcel.position.y = -0.88; parcel.scale.setScalar(0.9); body.add(parcel);
  add(mergeAll([[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => rodGeo(0.012, [a * 0.22, -0.57, b * 0.16], [a * 0.27, -0.68, b * 0.2], 4))), S.cable, false);
  bakeStatic(body, new Set(props));
  g.add(body);
  g.userData.anim = (o, ahead, t) => {
    o.dip = Math.max(0, (o.dip || 0) - 0.05);
    const h = o.padY ?? DRONE_TOP;
    // flying in: from a V formation high up the line, each peels off to its own spot (all in place
    // well before you get there)
    const F = o.fly, u = F ? 1 - smooth(clamp((F.at - ahead) / F.len, 0, 1)) : 0;
    const hov = Math.sin(t * 3 + o.front) * 0.06 * (1 - u);
    body.position.set(F ? F.dx * u : 0, h + hov - (o.dip || 0) * 0.45 + (F ? F.dy * u : 0), F ? F.dz * u : 0);
    // banking into the turn while it flies, nose down for speed
    body.rotation.z = Math.sin(t * 2 + o.front) * 0.04 + (F ? clamp(F.dx, -1, 1) * 0.35 * Math.sin(u * Math.PI) : 0);
    body.rotation.x = F ? 0.3 * Math.sin(u * Math.PI) : 0;
    for (const pr of props) pr.rotation.y = t * (40 + 30 * u);
  };
  return g;
}

function buildWallStrip(len, side) {
  const S = mats();
  const g = new THREE.Group();
  const x = side * (WALL_X + 0.1);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(len, 3.2), S.wall);
  face.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2; // facing the track
  face.position.set(side * WALL_X, 2.55, -len / 2);
  const ua = face.geometry.attributes.uv.array;
  for (let i = 0; i < ua.length; i += 2) ua[i] = ua[i] * (len / 6.4) * (side > 0 ? -1 : 1);
  face.geometry.attributes.uv.needsUpdate = true;
  g.add(face);
  // a steel cabinet behind the face, with a rounded coping and kick plate framing it, end caps and
  // posts on base plates holding it up
  const st = [rbox(0.22, 3.5, len, x + side * 0.12, 2.55, -len / 2, 0.05)];
  st.push(rbox(0.36, 0.16, len + 0.2, side * (WALL_X + 0.1), 4.24, -len / 2, 0.06));
  st.push(rbox(0.36, 0.22, len + 0.2, side * (WALL_X + 0.1), 0.86, -len / 2, 0.06));
  for (const z of [0, -len]) st.push(rbox(0.4, 3.6, 0.2, side * (WALL_X + 0.12), 2.55, z, 0.06));
  for (let z = 0; z <= len; z += 8) {
    st.push(rbox(0.25, 4.6, 0.25, x + side * 0.35, 2.3, -z, 0.05));
    st.push(new THREE.BoxGeometry(0.6, 0.06, 0.6).translate(x + side * 0.35, 0.03, -z));
    st.push(rodGeo(0.05, [x + side * 0.35, 3.6, -z], [x + side * 0.12, 4.1, -z], 6));
  }
  g.add(solid(st, S.steel));
  g.add(new THREE.Mesh(boxes([[0.1, 0.1, len, side * (WALL_X - 0.02), 4.12, -len / 2]]), S.tubeM));
  g.add(new THREE.Mesh(boxes([[0.1, 0.1, len, side * (WALL_X - 0.02), 0.99, -len / 2]]), S.tubeC));
  return g;
}

// ---------------------------------------------------------------- placement + play
export class Gimmicks {
  constructor(world) { this.w = world; this.reset(); }

  reset() {
    const k = TEMPO.distK;
    const r = (a, b) => (a + this.w.rng() * (b - a)) * k;
    this.list = [];
    this.nextGim = r(420, 640);
    this.nextWall = r(380, 600);
    this.nextSlap = r(300, 520);
    this.nextDrone = r(520, 800);
    this.iceChain = null;
  }

  // a clear stretch of track (no tunnel, station or skyway) between a and b
  clearTrack(a, b) {
    for (let z = a; z <= b; z += 6) if (inTunnel(z) || stationAt(z)) return false;
    return true;
  }

  allLanesFree(d, back = 4) { return [0, 1, 2].every((l) => this.w.laneEnd[l] < d - back && !this.w.deckOver(l, d - 8, d + 8)); }

  // a district gimmick takes the whole row; returns true when one was placed
  row(d, R, sp) {
    const w = this.w;
    if (!w.game || d < this.nextGim || w.portals.some((p) => Math.abs(p.d - d) < 40)) return false;
    if ((w.skyBusyUntil || 0) > d - 30 || (d > w.nextIsland - 200 && d < w.nextIsland + 40) || d > w.nextFrenzy - 120) return false;
    const dist = districtAt(d).id;
    if (districtAt(d + 60).id !== dist) return false;
    const k = TEMPO.distK;
    let ok = false;
    if (dist === 'foundry') ok = this.blastDoor(d);
    else if (dist === 'harbor') ok = this.crane(d);
    else if (dist === 'frost') ok = this.iceFloes(d, R, sp);
    else if (dist === 'downtown') ok = this.junction(d, R);
    else { this.nextGim = d + 200; return false; }
    if (ok) this.nextGim = d + (260 + this.w.rng() * 260) * k;
    else this.nextGim = d + 30;
    return ok;
  }

  blastDoor(d) {
    const w = this.w;
    if (!this.allLanesFree(d, 6) || !this.clearTrack(d - 60, d + 20)) return false;
    for (let l = 0; l < 3; l++) {
      const o = w.addObstacle('high', l, d, 0.3, { noMesh: true });
      o.y1 = 9; o.blast = true;
      w.laneEnd[l] = Math.max(w.laneEnd[l], d + 7);
    }
    const o = w.addObstacle('deco', 1, d, 0.5, { key: 'blastDoor', make: buildBlastDoor, x: 0 });
    o.gim = 'blast';
    for (let l = 0; l < 3; l++) for (let z = d - 4; z <= d + 4; z += 2) w.addCoin(l, z, 0.45);
    this.list.push({ kind: 'blast', d, o });
    return true;
  }

  crane(d) {
    const w = this.w;
    if (!this.allLanesFree(d, 6) || !this.clearTrack(d - 40, d + 20)) return false;
    w.addObstacle('deco', 1, d, 3, { key: 'craneGantry', make: buildCraneGantry, x: 0 });
    const o = w.addObstacle('swing', 1, d, 3, { key: 'hookCrate', make: buildHookCrate });
    Object.assign(o, { phase: this.w.rng() * 6.28, w: (Math.PI * 2) / (2.6 + this.w.rng() * 0.8), amp: LANE_W * 1.12, swing: true, y0: 1.45, y1: 4.1, hw: 1.2 });
    for (let l = 0; l < 3; l++) { w.laneEnd[l] = Math.max(w.laneEnd[l], d + 9); for (let z = d - 2; z <= d + 4; z += 2) w.addCoin(l, z, 0.45); }
    this.list.push({ kind: 'crane', d, o });
    return true;
  }

  iceFloes(d, R, sp) {
    const w = this.w;
    const speed = Math.max(12, sp || 16);
    const lanes = [0, 1, 2].filter((l) => w.laneEnd[l] < d - 4 && !w.deckOver(l, d, d + 120));
    if (!lanes.length || !this.clearTrack(d - 10, d + 130)) return false;
    const l = lanes[Math.floor(R() * lanes.length)];
    const n = 4 + Math.floor(R() * 3);
    const L = Math.round(clamp(speed * 0.9, 11, 22)), gap = Math.round(clamp(speed * 0.32, 4, 8));
    const chain = { kind: 'ice', d, lane: l, floes: [], hops: 0, broke: false };
    let z = d;
    for (let i = 0; i < n; i++) {
      const o = w.addObstacle('block', l, z, L, { key: 'ice' + L, make: () => buildIceFloe(L), top: ICE_TOP, off: 0 });
      o.ice = chain; o.crack = 0; o.idx = i;
      chain.floes.push(o);
      for (let c = z + 1.5; c < z + L - 1; c += 2.3) w.addCoin(l, c, ICE_TOP + 0.85);
      z += L + gap;
    }
    w.laneEnd[l] = Math.max(w.laneEnd[l], z + 6);
    this.list.push(chain);
    return true;
  }

  junction(d, R) {
    const w = this.w;
    const from = Math.floor(R() * 3);
    const to = from === 1 ? (R() < 0.5 ? 0 : 2) : 1;
    if (w.laneEnd[from] > d - 55 || w.laneEnd[to] > d - 55 || w.safe === from || w.reserve != null) return false;
    if (w.deckOver(from, d - 60, d + 60) || w.deckOver(to, d - 60, d + 60) || !this.clearTrack(d - 80, d + 50)) return false;
    const J = d + 12;
    w.coinRun(from, d - 6, d + 8); // the lane it leaves becomes the way through
    const tr = w.addTrain(from, d + 22, 2 + Math.floor(R() * 2), true);
    tr.junction = { d: J, from, to, k: 0 };
    w.laneEnd[to] = Math.max(w.laneEnd[to], d + 22 + tr.len);
    w.addObstacle('deco', from, J, 0.5, { key: 'junction' + from + to, make: () => buildJunction(from, to), x: 0 });
    if (w.safe === to) w.safe = from;
    this.list.push({ kind: 'junction', d, o: tr });
    return true;
  }

  // toys that share a row with the normal content
  extras(d, content, R, sp) {
    const w = this.w;
    if (!w.game) return;
    const k = TEMPO.distK;
    const freeLane = (l) => (!content[l] || content[l] === 'free' || content[l] === 'coins' || content[l] === 'low') && w.laneEnd[l] < d - 2 && !w.deckOver(l, d - 10, d + 10);
    if (d > this.nextSlap) {
      const c = [0, 1, 2].filter(freeLane);
      if (c.length && this.clearTrack(d - 8, d + 50)) {
        const l = c[Math.floor(R() * c.length)];
        const o = w.addObstacle('deco', l, d + 3, 0.4, { key: 'slap' + l, make: () => buildSlapSwitch(l), x: 0 });
        o.slapT = null;
        this.list.push({ kind: 'slap', d: d + 3, lane: l, o, used: false });
        // a coin arc up to it, so you jump into it
        for (let i = -3; i <= 1; i++) w.addCoin(l, d + 3 + i * 1.6, 1.0 + 2.2 * (1 - (i / 3) * (i / 3)));
        this.nextSlap = d + (380 + this.w.rng() * 380) * k;
      } else this.nextSlap = d + 25;
    }
    if (d > this.nextDrone) {
      // a chain of five drones that bounces you lane to lane and up and down: each bounce throws you
      // in an arc onto the next pad (the game works the arc out), coins trace the arcs
      const speed = Math.max(12, sp || 16);
      const free = [0, 1, 2].filter((l) => (!content[l] || content[l] === 'free' || content[l] === 'coins') && w.laneEnd[l] < d - 2);
      const N = 5;
      const hops = [];
      let lane = free.length ? free[Math.floor(R() * free.length)] : 1, h = DRONE_TOP, z = d + 10;
      for (let i = 0; i < N; i++) {
        hops.push({ lane, h, z });
        // next: mostly a lane over, up or down a level (never lower than a jump from the track reaches)
        const T = 0.68 + R() * 0.22;
        z += clamp(speed * T, 8, 24);
        const opts = [lane - 1, lane + 1].filter((l) => l >= 0 && l <= 2);
        if (R() < 0.75) lane = opts[Math.floor(R() * opts.length)];
        let dh = [-1.4, -0.9, 0.9, 1.4, 1.9][Math.floor(R() * 5)];
        if (h + dh > 5.6 || h + dh < DRONE_TOP + 0.2) dh = -dh; // bounce off the ceiling / floor
        h = clamp(h + dh, DRONE_TOP + 0.2, 5.6);
        if (i === 0 && h < DRONE_TOP + 0.6) h = DRONE_TOP + 1.2;
      }
      const lanes = [...new Set(hops.map((x) => x.lane))];
      const span = hops[N - 1].z - d + 10;
      if (lanes.every((l) => free.includes(l) && !w.deckOver(l, d - 5, d + span)) && this.clearTrack(d - 5, d + span)) {
        const chain = { kind: 'drones', lane: hops[0].lane, drones: [], n: 0 };
        hops.forEach((hp, i) => {
          const o = w.addObstacle('deco', hp.lane, hp.z, 0.5, { key: 'drone', make: buildDrone });
          o.drone = chain; o.idx = i; o.padY = hp.h; o.lane = hp.lane;
          // where it flies in from: a V high over the middle of the track, further up the line
          const vx = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 2.2;
          o.fly = { dx: vx - laneX(hp.lane), dy: 9 + i * 0.6, dz: -(30 + i * 3), at: 95 - i * 4, len: 40 };
          chain.drones.push(o);
          w.addCoin(hp.lane, hp.z, hp.h + 1.2);
          const nx = hops[i + 1];
          if (nx) {
            // coins along the arc to the next pad
            for (const f of [0.33, 0.66]) {
              const y = hp.h + (nx.h - hp.h) * f + 4 * 1.6 * f * (1 - f) + 1.0;
              w.addCoin(f < 0.5 ? hp.lane : nx.lane, hp.z + (nx.z - hp.z) * f, y);
            }
          }
        });
        const h0 = hops[0];
        for (let i = 1; i <= 3; i++) w.addCoin(h0.lane, h0.z - i * 2.2, 1.0 + (3 - i) * 0.55);
        for (const l of lanes) w.laneEnd[l] = Math.max(w.laneEnd[l], d + span);
        this.list.push(chain);
        this.nextDrone = d + (520 + this.w.rng() * 420) * k;
      } else this.nextDrone = d + 25;
    }
    if (d > this.nextWall) {
      const side = R() < 0.5 ? -1 : 1, L = side < 0 ? 0 : 2;
      const len = 44 + Math.floor(R() * 3) * 8;
      const dist = districtAt(d).id;
      if (this.clearTrack(d - 10, d + len + 14) && districtAt(d + len).id === dist && !(dist === 'beach' && side > 0) && !w.deckOver(L, d - 4, d + len + 4)) {
        const o = w.addObstacle('deco', L, d + 4, len, { key: 'wall' + len + side, make: () => buildWallStrip(len, side), x: 0 });
        const wall = { kind: 'wall', side, lane: L, front: d + 4, end: d + 4 + len, o };
        this.list.push(wall);
        for (let z = d + 10; z < d + len - 2; z += 2.2) { const c = w.addCoin(L, z, WALL_Y + 1.05); if (c) c.x = side * (WALL_X - 0.45); }
        this.nextWall = d + (420 + this.w.rng() * 380) * k;
      } else this.nextWall = d + 30;
    }
  }

  // ---------------------------------------------------------------- per frame (running)
  update(game, dt, prevD) {
    const w = this.w, p = game.p, dist = game.dist;
    gimmickTick(w.time);
    let keep = 0;
    for (const g of this.list) {
      const far = g.kind === 'ice' ? g.floes[g.floes.length - 1].front + g.floes[g.floes.length - 1].len : g.kind === 'drones' ? g.drones[g.drones.length - 1].front : g.kind === 'wall' ? g.end : g.d;
      if (far < dist - 30) continue;
      this.list[keep++] = g;
      const ahead = (g.d ?? g.front ?? 0) - dist;
      if (g.kind === 'blast') {
        if (ahead < 60 && ahead > 20) game.tipOnce('blast');
        if (!g.slam && g.o.doorY != null && g.o.doorY < 1.6 && ahead < 14) { g.slam = true; game.audio.play('pound'); game.shake = Math.max(game.shake, 0.12); }
      } else if (g.kind === 'crane') {
        if (ahead < 60 && ahead > 20) game.tipOnce('crane');
      } else if (g.kind === 'junction') {
        if (g.o.front - dist < 110 && g.o.front - dist > 40) game.tipOnce('junction');
      } else if (g.kind === 'ice') this.iceStep(game, g, dt);
      else if (g.kind === 'slap') this.slapStep(game, g, prevD);
      else if (g.kind === 'drones') this.droneStep(game, g, prevD);
      else if (g.kind === 'wall') {
        if (g.front - dist < 50 && g.front - dist > 10) game.tipOnce('wall');
      }
    }
    this.list.length = keep;
  }

  iceStep(game, g, dt) {
    const p = game.p, w = this.w;
    if (g.floes[0].front - game.dist < 55 && g.floes[0].front - game.dist > 15) game.tipOnce('ice');
    for (const o of g.floes) {
      if (o.dead) continue;
      const on = p.grounded && w.lastSupport === o && Math.abs(p.y - ICE_TOP) < 0.05;
      if (on) {
        if (!o.stood) { o.stood = true; if (o.idx > 0 && g.lastLeft === o.idx - 1) { g.hops++; game.iceHop(g); } }
        o.crack += dt;
        if (o.crack > 0.12 && !o.creaked) { o.creaked = true; game.audio.play('rattle'); }
        if (o.crack >= ICE_LIFE) { this.breakFloe(game, o); g.broke = true; }
      } else if (o.stood && !o.left && !o.dead) {
        o.left = true; g.lastLeft = o.idx;
        if (o.idx === g.floes.length - 1 && !g.broke && !g.done) { g.done = true; game.iceChainDone(g); }
      }
    }
  }

  breakFloe(game, o) {
    o.dead = true;
    for (const [, m] of o.parts) m.visible = false;
    const z = -(Math.max(o.front, game.dist) - game.dist) - 2;
    game.particles.emit(o.x, ICE_TOP, z, 0xcff6ff, 22, 6, 0.55, 0.7, { jz: 4, additive: false, grav: 14, up: 0.6 });
    game.particles.emit(o.x, ICE_TOP, z, 0xffffff, 10, 4, 0.3, 0.5, { jz: 4 });
    game.audio.play('shieldBreak');
    game.vibrate(18);
    game.p.grounded = false; game.p.vy = Math.min(game.p.vy, 0);
  }

  slapStep(game, g, prevD) {
    const p = game.p;
    if (g.used) return;
    const a = g.d - game.dist;
    if (a < 50 && a > 18) game.tipOnce('slap');
    if (prevD < g.d + 0.8 && game.dist >= g.d - 0.8 && Math.abs(laneX(g.lane) - p.x) < 1.3 && p.y + 1.75 > SLAP_Y) {
      g.used = true;
      g.o.slapT = this.w.time;
      game.slapSwitch(g);
    }
  }

  // a shower of coins over the next stretch, in every lane with nothing moving down it
  coinShower(d0, d1) {
    const w = this.w;
    let n = 0;
    for (let l = 0; l < 3; l++) {
      if (w.obs.some((o) => o.lane === l && o.moving && !o.dead && o.front < d1 + 60)) continue;
      for (let z = d0 + l * 0.6; z <= d1; z += 1.8) {
        if (w.obs.some((o) => !o.dead && o.lane === l && (o.kind === 'high' || o.kind === 'swing') && Math.abs(o.front - z) < 2)) continue;
        const c = w.addCoin(l, z, w.coinHeight(l, z));
        if (c) { c.drop = 5 + Math.random() * 3; n++; }
      }
    }
    return n;
  }

  droneStep(game, g, prevD) {
    const p = game.p;
    const a0 = g.drones[0].front - game.dist;
    if (a0 < 55 && a0 > 20) game.tipOnce('drones');
    if (game.pw.jetpack > 0 || game.headstart > 0) return;
    for (const o of g.drones) {
      if (o.used) continue;
      if (Math.abs(o.x - p.x) > 1.25) continue;
      if (game.dist < o.front - 1.8 || prevD > o.front + 1.8) continue;
      if (p.vy > 0.5 || p.y < o.padY - 0.65 || p.y > o.padY + 0.45) continue;
      o.used = true; o.dip = 1;
      g.n++;
      const next = g.drones.find((q) => !q.used && q.front > o.front);
      game.droneBounce(g, o, next);
      break;
    }
  }

  // ---------------------------------------------------------------- wall-runs
  wallAt(side, dist) {
    return this.list.find((g) => g.kind === 'wall' && g.side === side && dist >= g.front + 0.5 && dist <= g.end - 7);
  }
}

// an express crossing to the next lane once its nose passes the junction
export function junctionStep(o, dt) {
  const j = o.junction;
  if (o.front > j.d || j.k >= 1) return;
  j.k = Math.min(1, j.k + dt / 0.55);
  o.x = laneX(j.from) + (laneX(j.to) - laneX(j.from)) * smooth(j.k);
  if (j.k > 0.5) o.lane = j.to;
}
export function swingX(o, t) {
  const x = Math.sin(o.phase + t * o.w) * o.amp;
  const L = 10.2 - 4.25;
  return Math.sin(Math.asin(clamp(x / (L + 1.2), -0.6, 0.6))) * (L + 1.25);
}

export const GIM = { DRONE_TOP, ICE_TOP, SLAP_Y };

// exported for the dev model gallery
export { buildBlastDoor, buildCraneGantry, buildHookCrate, buildIceFloe, buildJunction, buildSlapSwitch, buildDrone as buildBounceDrone, buildWallStrip };
