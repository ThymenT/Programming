import * as THREE from 'three';
import { make, toTex, billboardTexture } from './textures.js';
import { inTunnel, districtAt, TRACK_W } from './city.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SpriteBatcher } from './effects.js';

const rand = (a, b) => a + Math.random() * (b - a);
// painted cut-outs (assets/art/*.webp)
function artTex(name, flip = false) {
  const t = new THREE.TextureLoader().load(`assets/art/${name}.webp`);
  t.colorSpace = THREE.SRGBColorSpace;
  if (flip) { t.wrapS = THREE.RepeatWrapping; t.repeat.x = -1; t.offset.x = 1; }
  return t;
}

function birdTextures() {
  const frames = [];
  for (const up of [true, false]) {
    const [c, g] = make(64, 32);
    g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath();
    if (up) { g.moveTo(4, 8); g.quadraticCurveTo(18, 4, 32, 18); g.quadraticCurveTo(46, 4, 60, 8); }
    else { g.moveTo(4, 24); g.quadraticCurveTo(18, 22, 32, 16); g.quadraticCurveTo(46, 22, 60, 24); }
    g.stroke();
    frames.push(toTex(c));
  }
  return frames;
}

function leafTexture() {
  const [c, g] = make(32, 32);
  g.fillStyle = '#ffffff';
  g.beginPath(); g.ellipse(16, 16, 12, 6, 0.6, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(7, 22); g.lineTo(25, 10); g.stroke();
  return toTex(c);
}

function ringTexture() {
  const [c, g] = make(64, 64);
  g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 3;
  g.beginPath(); g.arc(32, 32, 26, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2;
  g.beginPath(); g.arc(32, 32, 17, 0, Math.PI * 2); g.stroke();
  return toTex(c);
}

function starTexture() {
  const [c, g] = make(64, 64);
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.2, 'rgba(255,240,190,0.6)'); grd.addColorStop(1, 'rgba(255,240,190,0)');
  g.fillStyle = grd;
  g.beginPath(); g.moveTo(32, 0); g.lineTo(36, 28); g.lineTo(64, 32); g.lineTo(36, 36); g.lineTo(32, 64); g.lineTo(28, 36); g.lineTo(0, 32); g.lineTo(28, 28); g.closePath(); g.fill();
  return toTex(c);
}

// ---------------- platform crowds: instanced low-poly commuters ----------------
const SHIRTS = [0xe3262e, 0x2f6bff, 0x18b86b, 0xffb400, 0x8f4dff, 0xff6a3d, 0xf4f4f4, 0x3a3f4a, 0x2fc6c0, 0xff4df0];
const PANTS = [0x27304a, 0x3a3a3a, 0x5a4a3a, 0x2a4a6a, 0x1a1a1a];
const SKINS = [0xf1c9a5, 0xe0ac7e, 0xc68642, 0x8d5a3b, 0x6b4f3a, 0xf5d0b5];

// Painted commuters (assets/art/people.webp: 12 people in a 6 x 2 atlas) as camera-facing cut-outs,
// all drawn in one instanced call. They stand around, turn to watch, and hop and cheer as you pass.
// the people atlas (assets/art/people.webp) is 8 x 2 cells: twelve commuters, then a cat, a dog,
// a scooter rider and a balloon seller
const PEOPLE = 16, CAT = 12, DOG = 13, SCOOTER = 14, BALLOONS = 15;
class Crowd {
  constructor(scene) {
    const N = this.N = 44;
    const geo = new THREE.PlaneGeometry(0.95, 1.9).translate(0, 0.95, 0);
    this.cell = new THREE.InstancedBufferAttribute(new Float32Array(N), 1);
    this.cell.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aCell', this.cell);
    this.mat = new THREE.MeshBasicMaterial({ map: artTex('people'), alphaTest: 0.5, side: THREE.DoubleSide });
    this.mat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute float aCell;\n' + sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        #ifdef USE_MAP
          vMapUv = vec2((mod(aCell, 8.0) + vMapUv.x) / 8.0, (1.0 - floor(aCell / 8.0) + vMapUv.y) / 2.0);
        #endif`);
    };
    this.mesh = new THREE.InstancedMesh(geo, this.mat, N);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.people = [];
    this.cursor = 30;
    this.dm = new THREE.Object3D();
    this.order = [];
  }
  reset() { this.people = []; this.cursor = 30; }
  spawn(dist) {
    while (this.cursor < dist + 170 && this.people.length < this.N - 5) {
      const d = this.cursor;
      this.cursor += 22 + Math.random() * 45;
      if (inTunnel(d) || inTunnel(d + 8)) continue;
      const di = districtAt(d);
      let side = Math.random() < 0.5 ? -1 : 1;
      if (di.seaRight) side = -1;
      const n = 1 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) {
        // shuffle through all twelve before repeating anyone
        if (!this.order.length) { this.order = [...Array(PEOPLE).keys()]; for (let k = PEOPLE - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [this.order[k], this.order[j]] = [this.order[j], this.order[k]]; } }
        const cell = this.order.pop(), animal = cell === CAT || cell === DOG;
        this.people.push({
          d: d + i * (0.9 + Math.random() * 0.8), x: side * (TRACK_W / 2 + 1.6 + Math.random() * 3.2), side,
          cell, ph: Math.random() * 6, scale: (cell === BALLOONS ? 1.4 : 1) * (0.92 + Math.random() * 0.14), cheer: 0,
          lift: !animal && cell !== SCOOTER && Math.random() < 0.5, still: animal || cell === SCOOTER,
          v: cell === SCOOTER ? 4 + Math.random() * 2.5 : 0, // scooter riders roll along the pavement
        });
      }
    }
  }
  update(dt, dist, time, playing, night) {
    if (playing) this.spawn(dist);
    let w = 0;
    for (const p of this.people) if (p.d > dist - 25) this.people[w++] = p;
    this.people.length = w;
    this.mat.color.setScalar(1 - (night || 0) * 0.4);
    const dm = this.dm;
    let n = 0;
    for (const p of this.people) {
      if (p.v) p.d += p.v * dt;
      const z = -(p.d - dist);
      if (z < -175) continue;
      const ahead = p.d - dist;
      const near = playing && ahead < 22 && ahead > -8;
      p.cheer += ((near ? 1 : 0) - p.cheer) * Math.min(1, dt * 5);
      // idle life while they wait: breathing, a slow weight shift, and now and then a little bounce
      // (checking the board, stamping cold feet); cheering takes over as you run past
      const fidget = p.still ? 0 : Math.max(0, Math.sin(time * 0.45 + p.ph * 3) - 0.9) * 10;
      const hop = p.still ? 0 : Math.abs(Math.sin(time * 9 + p.ph)) * 0.16 * p.cheer * (p.lift ? 1 : 0.4) + Math.abs(Math.sin(time * 7 + p.ph)) * 0.05 * fidget * (1 - p.cheer);
      const breathe = p.still ? 1 : 1 + Math.sin(time * 2.1 + p.ph) * 0.016;
      // face the camera (it sits a few metres behind the runner, near the middle of the track)
      dm.position.set(p.x, 0.55 + hop, z);
      if (p.cell === SCOOTER) {
        // side-on along the pavement, riding away up the line (the painting faces right)
        dm.rotation.set(0, Math.PI / 2, 0);
        dm.scale.set(p.side > 0 ? -p.scale : p.scale, p.scale, 1);
      } else {
        const sway = p.still ? 0 : Math.sin(time * 0.9 + p.ph) * 0.04 + Math.sin(time * 2.3 + p.ph * 2) * 0.012 + p.cheer * Math.sin(time * 8 + p.ph) * 0.04;
        dm.rotation.set(0, Math.atan2(-p.x, 9 - z), sway);
        // the painted people face right: mirror the ones on the right-hand platform so they face the track
        dm.scale.set(p.side > 0 ? -p.scale : p.scale, p.scale * breathe, 1);
      }
      dm.updateMatrix();
      this.mesh.setMatrixAt(n, dm.matrix);
      this.cell.setX(n, p.cell);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.cell.needsUpdate = true;
  }
}

// Life in the sky and air: bird flocks, slow advertising blimps, district particles and sun glare.
export class Ambience {
  constructor(scene, assets) {
    this.scene = scene;
    this.assets = assets;
    this.time = 0;

    // birds
    this.birdTex = birdTextures();
    // painted birds: two wing frames, each also mirrored for flocks flying the other way
    this.birdArt = { r: [artTex('bird-wings-up'), artTex('bird-wings-down')], l: [artTex('bird-wings-up', true), artTex('bird-wings-down', true)] };
    this.pigeonArt = { stand: artTex('pigeon-stand'), fly: artTex('pigeon-fly'), standL: artTex('pigeon-stand', true), flyL: artTex('pigeon-fly', true) };
    this.flock = [];
    const birdMat = () => new THREE.SpriteMaterial({ map: this.birdArt.r[0], transparent: true, alphaTest: 0.3, depthWrite: false });
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Sprite(birdMat());
      s.scale.set(1.3, 1.3, 1);
      scene.add(s);
      this.flock.push({ s, ox: rand(-6, 6), oy: rand(-2, 2), oz: rand(-5, 5), ph: rand(0, 6) });
    }
    this.flockT = 0;
    this.respawnFlock();

    // blimps
    this.blimps = [];
    for (let i = 0; i < 3; i++) this.blimps.push(this.makeBlimp(i));
    // more things in the sky: a hot-air balloon, a news helicopter, kites and a delivery drone
    this.flyers = [['balloon', 7, 9.4, 0.5, 34, -150, false], ['helicopter', 8, 4.9, 5.5, 30, -120, true], ['kite-flock', 9, 5.5, 0.9, 24, -95, true], ['drone-delivery', 2.6, 1.5, 3.2, 17, -60, true]].map(([name, w, h, speed, y, z, faces]) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: artTex(name), transparent: true, alphaTest: 0.3, depthWrite: false }));
      sp.userData = { name, w, h, speed, y, z, faces, flip: artTex(name, true) };
      sp.userData.map = sp.material.map;
      sp.scale.set(w, h, 1);
      sp.position.set(rand(-120, 120), y, z);
      sp.userData.dir = Math.random() < 0.5 ? 1 : -1;
      scene.add(sp);
      return sp;
    });

    // ambient particles (leaves, motes, sparkles)
    this.leafTex = leafTexture();
    this.batch = new SpriteBatcher(scene); // motes, fireworks and steam are drawn in batches
    this.motes = [];
    for (let i = 0; i < 60; i++) {
      const s = this.batch.sprite({ map: assets.glow, blending: THREE.AdditiveBlending, opacity: 0 });
      const p = { s, x: rand(-11, 11), y: rand(0.5, 9), z: rand(-45, 8), vx: 0, vy: 0, rot: rand(0, 6), kind: '' };
      this.motes.push(p);
    }
    this.moteKind = '';

    // sun glare: soft discs along the line from the sun to the screen centre
    this.glare = [];
    const glareCols = [0xfff2c0, 0xffb070, 0x9fd8ff, 0xff9ae0, 0xfff2c0];
    const glareSizes = [3.2, 0.5, 0.8, 0.35, 1.1];
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: assets.glow, color: glareCols[i], transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: 0 }));
      s.renderOrder = 999;
      s.userData.size = glareSizes[i];
      scene.add(s);
      this.glare.push(s);
    }
    this.v = new THREE.Vector3();
    this.v2 = new THREE.Vector3();

    // rain ripples on the ground
    const ringMat = new THREE.MeshBasicMaterial({ map: ringTexture(), color: 0xcfe4ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 });
    this.ringMat = ringMat;
    const ringGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.ripples = [];
    for (let i = 0; i < 26; i++) {
      const m = new THREE.Mesh(ringGeo, ringMat.clone());
      m.visible = false;
      scene.add(m);
      this.ripples.push({ m, t: Math.random(), x: 0, z: 0 });
    }

    // fireworks over the Neon Market at night
    this.sparks = [];
    for (let i = 0; i < 140; i++) {
      const sp = this.batch.sprite({ map: assets.glow, blending: THREE.AdditiveBlending, fog: false });
      sp.visible = false;
      this.sparks.push({ s: sp, life: 0, vx: 0, vy: 0, vz: 0, max: 1 });
    }
    this.si = 0;
    this.rockets = [];
    this.fwTimer = 2;
    this.onFirework = null;

    // steam vents on the platforms
    this.vents = [{ x: -6.4, z: -30 }, { x: 6.8, z: -62 }];
    this.puffs = [];
    for (let i = 0; i < 36; i++) {
      const sp = this.batch.sprite({ map: assets.glow, color: 0xeef2f6, opacity: 0 });
      sp.visible = false;
      this.puffs.push({ s: sp, life: 0, x: 0, y: 0, z: 0 });
    }
    this.pi = 0;

    // glints that skip across coins ahead
    const starTex = starTexture();
    this.glints = [];
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.visible = false;
      scene.add(sp);
      this.glints.push({ s: sp, t: 1, coin: null });
    }
    this.glintTimer = 0;

    this.crowd = new Crowd(scene);

    // pigeons on the platform edge that scatter as you pass
    this.pigeons = [];
    for (let i = 0; i < 14; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.pigeonArt.stand, transparent: true, alphaTest: 0.3, depthWrite: false }));
      sp.scale.set(0.55, 0.55, 1);
      sp.visible = false;
      scene.add(sp);
      this.pigeons.push({ s: sp, d: 0, x: 0, y: 0, vy: 0, vx: 0, fly: false, alive: false });
    }
    this.pigeonCursor = 60;
  }

  resetRun() {
    this.crowd.reset();
    this.pigeonCursor = 60;
    for (const p of this.pigeons) { p.alive = false; p.s.visible = false; }
  }

  updatePigeons(dt, dist, playing, tunnel, wet) {
    if (playing && this.pigeonCursor < dist + 120) {
      const d = this.pigeonCursor;
      this.pigeonCursor += 70 + Math.random() * 90;
      const free = this.pigeons.filter((p) => !p.alive);
      if (!inTunnel(d) && free.length >= 3 && wet < 0.4) {
        const side = districtAt(d).seaRight ? -1 : Math.random() < 0.5 ? -1 : 1;
        for (let i = 0; i < 3 + Math.floor(Math.random() * 2) && free[i]; i++) {
          const p = free[i];
          Object.assign(p, { alive: true, fly: false, d: d + Math.random() * 2.5, x: side * (TRACK_W / 2 + 0.6 + Math.random() * 1.6), y: 0.68, vy: 0, vx: 0, side });
        }
      }
    }
    for (const p of this.pigeons) {
      if (!p.alive) continue;
      const ahead = p.d - dist;
      if (ahead < -15 || p.y > 30) { p.alive = false; p.s.visible = false; continue; }
      if (!p.fly && ahead < 13 && playing) { p.fly = true; p.vy = 4 + Math.random() * 3; p.vx = p.side * (2 + Math.random() * 3); p.vz = -2 - Math.random() * 4; }
      if (p.fly) {
        p.y += p.vy * dt; p.vy += 1.5 * dt; p.x += p.vx * dt; p.d -= p.vz * dt;
        p.s.material.map = p.vx < 0 ? this.pigeonArt.flyL : this.pigeonArt.fly;
        const flap = 1 + Math.sin(this.time * 30 + p.x) * 0.12;
        p.s.scale.set(0.75, 0.75 * flap, 1);
      } else {
        p.s.material.map = p.side > 0 ? this.pigeonArt.standL : this.pigeonArt.stand;
        p.s.scale.set(0.55, 0.55, 1);
        p.y = 0.68 + Math.max(0, Math.sin(this.time * 5 + p.x * 3)) * 0.05; // little pecks and hops
      }
      p.s.visible = tunnelOk(tunnel);
      p.s.position.set(p.x, p.y, -(p.d - dist));
    }
  }

  burst(x, y, z) {
    const cols = [0xff4df0, 0x3ff6ff, 0xffd21a, 0x7dff4d, 0xff6a3d, 0xffffff];
    const col = cols[Math.floor(Math.random() * cols.length)];
    const col2 = Math.random() < 0.4 ? cols[Math.floor(Math.random() * cols.length)] : col;
    const n = 44;
    for (let i = 0; i < n; i++) {
      const p = this.sparks[this.si++ % this.sparks.length];
      const a = (i / n) * Math.PI * 2, e = (Math.random() - 0.5) * Math.PI;
      const sp = 12 + Math.random() * 5;
      p.vx = Math.cos(a) * Math.cos(e) * sp; p.vy = Math.sin(e) * sp + 2; p.vz = Math.sin(a) * Math.cos(e) * sp;
      p.s.position.set(x, y, z);
      p.s.material.color.setHex(i % 2 ? col : col2);
      p.life = p.max = 1.4 + Math.random() * 0.6;
      p.s.visible = true;
    }
    if (this.onFirework) this.onFirework(z);
  }

  updateExtras(dt, { speed, district, night, tunnel, wet, playing, coins, dist }) {
    const move = (playing ? speed : 0) * dt;
    // ripples
    const rainOn = wet > 0.3 && tunnel < 0.5;
    for (const r of this.ripples) {
      r.t += dt * 1.7;
      if (r.t >= 1) {
        r.t = 0;
        r.x = (Math.random() - 0.5) * 18; r.z = -2 - Math.random() * 34;
        r.m.visible = rainOn;
      }
      r.z += move;
      if (!r.m.visible) continue;
      const k = r.t;
      r.m.scale.setScalar(0.2 + k * 1.3);
      r.m.material.opacity = (1 - k) * 0.5 * wet;
      r.m.position.set(r.x, Math.abs(r.x) > 4.8 ? 0.58 : 0.04, r.z);
    }

    // fireworks: Neon Market, night, clear skies
    const fwOn = district === 'neon' && night > 0.55 && tunnel < 0.3 && wet < 0.3;
    this.fwTimer -= dt;
    if (fwOn && this.fwTimer <= 0) {
      this.fwTimer = 0.8 + Math.random() * 2.2;
      const side = Math.random() < 0.5 ? -1 : 1;
      this.rockets.push({ x: side * (12 + Math.random() * 25), y: 8, z: -70 - Math.random() * 80, vy: 26 + Math.random() * 8, fuse: 0.9 + Math.random() * 0.5, s: this.sparks[this.si++ % this.sparks.length].s });
    }
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.fuse -= dt; r.y += r.vy * dt; r.vy -= 6 * dt; r.z += move * 0.2;
      r.s.visible = true; r.s.material.color.setHex(0xffe0a0); r.s.material.opacity = 1;
      r.s.position.set(r.x, r.y, r.z); r.s.scale.setScalar(0.8);
      if (r.fuse <= 0) { r.s.visible = false; this.burst(r.x, r.y, r.z); this.rockets.splice(i, 1); }
    }
    for (const p of this.sparks) {
      if (p.life <= 0) continue;
      if (this.rockets.some((r) => r.s === p.s)) continue;
      p.life -= dt;
      if (p.life <= 0) { p.s.visible = false; continue; }
      const drag = Math.pow(0.985, dt * 60);
      p.vx *= drag; p.vz *= drag; p.vy = p.vy * drag - 5 * dt;
      p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt + move * 0.2;
      const t = p.life / p.max;
      p.s.material.opacity = Math.min(1, t * 1.6) * (Math.random() < 0.1 && t < 0.4 ? 0.2 : 1);
      p.s.scale.setScalar(1.3 + t * 2.2);
    }

    // steam vents (downtown + old town, not in tunnels or rain)
    const steamOn = (district === 'downtown' || district === 'oldtown') && tunnel < 0.5;
    for (const v of this.vents) {
      v.z += move;
      if (v.z > 12) { v.z = -60 - Math.random() * 40; v.x = (Math.random() < 0.5 ? -1 : 1) * (6.2 + Math.random() * 1.6); }
      if (steamOn && v.z > -55 && Math.random() < dt * 9) {
        const p = this.puffs[this.pi++ % this.puffs.length];
        p.x = v.x + (Math.random() - 0.5) * 0.3; p.y = 0.7; p.z = v.z; p.life = 1;
        p.s.visible = true;
      }
    }
    for (const p of this.puffs) {
      if (p.life <= 0) continue;
      p.life -= dt * 0.45;
      if (p.life <= 0) { p.s.visible = false; continue; }
      p.y += dt * 1.6; p.z += move; p.x += Math.sin(p.life * 6) * dt * 0.3;
      p.s.position.set(p.x, p.y, p.z);
      p.s.material.opacity = Math.sin(p.life * Math.PI) * 0.22 * (1 - night * 0.4);
      p.s.scale.setScalar(0.8 + (1 - p.life) * 2.6);
    }

    // coin glints
    this.glintTimer -= dt;
    if (this.glintTimer <= 0 && coins && coins.length && tunnel < 0.5) {
      this.glintTimer = 0.12;
      const g = this.glints.find((x) => x.t >= 1);
      if (g) {
        for (let tries = 0; tries < 6; tries++) {
          const c = coins[Math.floor(Math.random() * coins.length)];
          const ahead = c.d - dist;
          if (!c.taken && ahead > 6 && ahead < 45) { g.coin = c; g.t = 0; break; }
        }
      }
    }
    for (const g of this.glints) {
      if (g.t >= 1 || !g.coin) { g.s.visible = false; continue; }
      g.t += dt / 0.35;
      const c = g.coin;
      if (c.taken) { g.t = 1; continue; }
      g.s.visible = true;
      g.s.position.set(c.x + 0.15, c.y + 0.2, -(c.d - dist) + 0.1);
      const k = Math.sin(Math.min(1, g.t) * Math.PI);
      g.s.scale.setScalar(0.1 + k * 0.9);
      g.s.material.rotation = g.t * 2;
    }
  }

  // painted blimps (assets/art/blimp-*.webp) seen from the side, each with a poster ad in its panel.
  // The images face left; a blimp drifting right is mirrored (but not its ad).
  makeBlimp(i) {
    const g = new THREE.Group();
    // beyond the last row of buildings (the city is built 250m ahead), so a tower can hide a blimp but never
    // cut through it; too far for the scene fog, so it is hazed by hand
    const body = new THREE.Mesh(new THREE.PlaneGeometry(17, 7.2), new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.4, depthWrite: false, fog: false }));
    g.add(body);
    const ad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: billboardTexture(i * 3 + 1), toneMapped: false, color: 0xcccccc, fog: false }));
    ad.position.z = 0.05;
    g.add(ad);
    g.userData = { body, ad, variant: -1, speed: [1.2, -1.6, 0.9][i] };
    g.position.set([-110, 125, 20][i], [64, 80, 94][i], [-290, -325, -360][i]);
    g.scale.setScalar(1.8);
    this.scene.add(g);
    return g;
  }

  setBlimpVariant(g, v) {
    if (g.userData.variant === v) return;
    g.userData.variant = v;
    // ad panel inside each painting, as fractions of the image: [left, top, right, bottom]
    const P = { 'blimp-1': [0.30, 0.275, 0.69, 0.655], 'blimp-2': [0.413, 0.298, 0.666, 0.588], 'blimp-3': [0.404, 0.29, 0.666, 0.632], 'blimp-night': [0.341, 0.268, 0.773, 0.662] }[v];
    if (!this.blimpTex) this.blimpTex = {};
    const t = this.blimpTex[v] || (this.blimpTex[v] = artTex(v));
    const u = g.userData;
    u.body.material.map = t; u.body.material.needsUpdate = true;
    const W = 17, H = 7.2, facesRight = v === 'blimp-night';
    u.panel = { cx: ((P[0] + P[2]) / 2 - 0.5) * W, cy: (0.5 - (P[1] + P[3]) / 2) * H, w: (P[2] - P[0]) * W * 0.96, h: (P[3] - P[1]) * H * 0.92, facesRight };
    u.ad.scale.set(u.panel.w, u.panel.h, 1);
  }

  respawnFlock() {
    this.flockDir = Math.random() < 0.5 ? 1 : -1;
    // up on the skyways, the birds fly at your height and closer by
    const hi = (this.skyAlt || 0) > 8;
    this.flockPos = hi
      ? new THREE.Vector3(-this.flockDir * 60, this.skyAlt + rand(-1, 4), rand(-60, -30))
      : new THREE.Vector3(-this.flockDir * 70, rand(16, 30), rand(-110, -60));
    this.flockT = 0;
  }

  update(dt, params) {
    const { speed, district, night, tunnel, wet, camera, sunDir, playing, playerX } = params;
    this.time += dt;
    this.updateExtras(dt, params);
    this.crowd.update(dt, params.dist, this.time, playing, night);
    this.updatePigeons(dt, params.dist, playing, tunnel, wet);
    const day = 1 - night;
    // ---- birds ----
    // climbing onto the high walkways (or coming down): send a flock past at the new height
    const hiNow = (this.skyAlt || 0) > 8;
    if (hiNow !== !!this._hiPrev) { this._hiPrev = hiNow; this.respawnFlock(); }
    this.flockPos.x += this.flockDir * 9 * dt;
    if (Math.abs(this.flockPos.x) > 80) { this.flockT += dt; if (this.flockT > 4) this.respawnFlock(); }
    const gulls = district === 'harbor' || district === 'beach';
    const showBirds = day > 0.4 && tunnel < 0.5 && wet < 0.6;
    for (const b of this.flock) {
      b.s.visible = showBirds;
      if (!showBirds) continue;
      const flap = Math.sin(this.time * 9 + b.ph) > 0;
      b.s.material.map = (this.flockDir < 0 ? this.birdArt.l : this.birdArt.r)[flap ? 0 : 1];
      b.s.material.color.setHex(gulls ? 0xe8ecf2 : 0xffffff);
      b.s.position.set(this.flockPos.x + b.ox, this.flockPos.y + b.oy + Math.sin(this.time * 1.3 + b.ph) * 0.6, this.flockPos.z + b.oz);
    }

    // ---- blimps drift slowly across the far sky; at night the white one becomes the glowing night blimp ----
    this.blimps.forEach((g, i) => {
      const u = g.userData;
      this.setBlimpVariant(g, i === 0 && night > 0.5 ? 'blimp-night' : ['blimp-1', 'blimp-2', 'blimp-3'][i]);
      g.position.x += u.speed * 1.8 * dt;
      if (Math.abs(g.position.x) > 270) g.position.x = -Math.sign(u.speed) * 270;
      g.position.y += Math.sin(this.time * 0.4 + g.position.z) * 0.6 * dt;
      g.visible = tunnel < 0.5;
      // nose first: mirror the painting when it drifts the other way; the ad stays readable
      const mirror = (u.speed > 0) !== u.panel.facesRight;
      u.body.scale.x = mirror ? -1 : 1;
      u.ad.position.set(mirror ? -u.panel.cx : u.panel.cx, u.panel.cy, 0.05);
      const fogC = this.scene.fog && this.scene.fog.color;
      u.body.material.color.setScalar(1 - night * 0.45);
      u.ad.material.color.setScalar(0.75 + night * 0.6);
      if (fogC) { u.body.material.color.lerp(fogC, 0.3); u.ad.material.color.lerp(fogC, 0.22); }
    });
    for (const f of this.flyers) {
      const u = f.userData;
      f.position.x += u.speed * u.dir * dt;
      if (Math.abs(f.position.x) > 140) { u.dir = -u.dir; f.position.z = u.z + rand(-20, 20); }
      f.position.y = u.y + Math.sin(this.time * (u.name === 'helicopter' ? 2 : 0.6) + u.z) * (u.name === 'kite-flock' ? 1.6 : 0.5);
      f.material.map = (u.dir > 0) === u.faces ? u.map : u.flip;
      f.material.color.setScalar(1 - night * 0.45);
      f.visible = tunnel < 0.5 && wet < 0.6 && (u.name === 'helicopter' || night < 0.6);
    }

    // ---- district particles ----
    const kind = tunnel > 0.5 || wet > 0.5 ? '' : district === 'oldtown' ? 'leaf' : district === 'neon' ? 'spark' : district === 'downtown' && day > 0.5 ? 'mote' : district === 'harbor' ? 'mote' : '';
    if (kind !== this.moteKind) {
      this.moteKind = kind;
      for (const p of this.motes) {
        const mat = p.s.material;
        if (kind === 'leaf') {
          mat.map = this.leafTex; mat.blending = THREE.NormalBlending;
          mat.color.setHex([0xe08a2a, 0xc8a030, 0x7aa83a, 0xd0602a][Math.floor(Math.random() * 4)]);
        } else {
          mat.map = this.assets.glow; mat.blending = THREE.AdditiveBlending;
          mat.color.setHex(kind === 'spark' ? (Math.random() < 0.5 ? 0xff4df0 : 0x3ff6ff) : 0xfff4d8);
        }
        mat.needsUpdate = true;
      }
    }
    for (const p of this.motes) {
      const mat = p.s.material;
      const target = kind ? (kind === 'leaf' ? 0.95 : kind === 'spark' ? 0.9 : 0.35) : 0;
      mat.opacity += (target - mat.opacity) * Math.min(1, dt * 2);
      p.s.visible = mat.opacity > 0.02;
      if (!p.s.visible) continue;
      if (kind === 'leaf') { p.vx = Math.sin(this.time * 0.8 + p.rot) * 1.2; p.vy = -0.9; mat.rotation += dt * 2; }
      else if (kind === 'spark') { p.vx = Math.sin(this.time + p.rot) * 0.3; p.vy = 0.6; }
      else { p.vx = Math.sin(this.time * 0.3 + p.rot) * 0.2; p.vy = Math.cos(this.time * 0.4 + p.rot) * 0.15; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.z += (playing ? speed : 2) * dt;
      if (p.z > 9 || p.y < 0.2 || p.y > 10) { p.z = rand(-45, -10); p.y = kind === 'spark' ? rand(0.3, 3) : rand(3, 9); p.x = rand(-11, 11); }
      p.s.position.set(p.x + playerX * 0.5, p.y, p.z);
      const sz = kind === 'leaf' ? 0.35 : kind === 'spark' ? 0.3 + Math.sin(this.time * 6 + p.rot) * 0.1 : 0.18;
      p.s.scale.set(sz, sz, 1);
    }

    // ---- sun glare ----
    const sunVis = day * (1 - tunnel) * (1 - wet);
    this.v.copy(sunDir).multiplyScalar(400).add(camera.position).project(camera);
    const on = sunVis > 0.2 && this.v.z < 1 && Math.abs(this.v.x) < 1.1 && Math.abs(this.v.y) < 1.1;
    const fracs = [0, 0.35, 0.6, 0.85, 1.3];
    for (let i = 0; i < this.glare.length; i++) {
      const s = this.glare[i];
      const mat = s.material;
      const edge = on ? 1 - Math.max(Math.abs(this.v.x), Math.abs(this.v.y)) * 0.7 : 0;
      mat.opacity += ((on ? sunVis * edge * (i === 0 ? 0.55 : 0.22) : 0) - mat.opacity) * Math.min(1, dt * 5);
      s.visible = mat.opacity > 0.01;
      if (!s.visible) continue;
      const nx = this.v.x * (1 - fracs[i]), ny = this.v.y * (1 - fracs[i]);
      this.v2.set(nx, ny, 0.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(6).add(camera.position);
      s.position.copy(this.v2);
      s.scale.setScalar(s.userData.size);
    }
  }
}

const tunnelOk = (t) => t < 0.5;
