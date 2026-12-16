// District hand-offs (3.46): not always the same dark tunnel.
//   hyper-tube   every other tunnel: neon rings chase past you, the view stretches, light streaks
//   glass atrium coming out into the Boardwalk or the Neon Market you burst through a glass wall
//   launch       out onto the Rooftop Line the track ends in a kicker: you fly out over the city
// plus transit drones crossing the sky above the track (ambient life), and on the home screen a
// train now and then thunders past on the next track so the menu is a living diorama.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { districtAt, SEG, TUN_IN, TUN_OUT, TRACK_W } from './city.js';
import { boxes, buildTrainCar, CAR_LEN, LANE_W } from './models.js';

const R = TRACK_W / 2 + 0.9, WALL = 5.0;
const RING_GAP = 6, RINGS = 26;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export const tunnelKind = (k) => {
  const into = districtAt(k * SEG + 1).id;
  if (into === 'rooftop') return 'launch';
  if (into === 'beach' || into === 'neon') return 'glass';
  return k % 2 === 1 ? 'tube' : 'plain';
};

export class Transitions {
  constructor(game) {
    this.g = game;
    const scene = game.scene;
    // tube rings: one instanced arch (round the roof and down both walls)
    const arc = new THREE.TorusGeometry(R - 0.25, 0.05, 6, 40, Math.PI).translate(0, WALL, 0);
    const legs = boxes([[0.08, WALL - 1.2, 0.08, -(R - 0.25), (WALL + 1.2) / 2, 0], [0.08, WALL - 1.2, 0.08, R - 0.25, (WALL + 1.2) / 2, 0]]);
    const geo = mergeGeometries([arc.toNonIndexed(), legs.index ? legs.toNonIndexed() : legs]);
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.rings = new THREE.InstancedMesh(geo, this.ringMat, RINGS);
    this.rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rings.frustumCulled = false;
    this.rings.count = 0;
    for (let i = 0; i < RINGS; i++) this.rings.setColorAt(i, new THREE.Color(0x3ff6ff));
    scene.add(this.rings);
    this.m = new THREE.Object3D();
    // the glass wall at a tunnel mouth
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const x = c.getContext('2d');
    const gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, 'rgba(140,240,255,0.35)'); gr.addColorStop(1, 'rgba(255,120,220,0.28)');
    x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
    x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 2;
    for (let i = 0; i < 7; i++) { x.beginPath(); let px = 128, py = 150; x.moveTo(px, py); const a = (i / 7) * 6.28; for (let k = 0; k < 6; k++) { px += Math.cos(a + (Math.random() - 0.5)) * 24; py += Math.sin(a + (Math.random() - 0.5)) * 24; x.lineTo(px, py); } x.stroke(); }
    x.strokeStyle = 'rgba(255,255,255,0.5)'; x.lineWidth = 6; x.strokeRect(3, 3, 250, 250);
    for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, 256); x.stroke(); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const pane = new THREE.Shape();
    pane.moveTo(-R, 0); pane.lineTo(-R, WALL); pane.absarc(0, WALL, R, Math.PI, 0, true); pane.lineTo(R, 0); pane.lineTo(-R, 0);
    const pg = new THREE.ShapeGeometry(pane, 24);
    const uv = pg.attributes.uv, pos = pg.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + R) / (2 * R) * 2, pos.getY(i) / (WALL + R) * 2);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    this.glass = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.glass.renderOrder = 4;
    this.glass.visible = false;
    scene.add(this.glass);
    this.done = new Set();
    // transit drones high over the track
    const dg = mergeGeometries([boxes([[0.9, 0.28, 1.6, 0, 0, 0], [2.4, 0.08, 0.2, 0, 0.12, 0.5], [2.4, 0.08, 0.2, 0, 0.12, -0.5]])]);
    this.droneMat = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.5, metalness: 0.6 });
    this.drones = new THREE.InstancedMesh(dg, this.droneMat, 6);
    this.drones.frustumCulled = false;
    this.lights = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), 12);
    this.lights.frustumCulled = false;
    for (let i = 0; i < 12; i++) this.lights.setColorAt(i, new THREE.Color(i % 2 ? 0xff3355 : 0x3ff6ff));
    scene.add(this.drones, this.lights);
    this.fleet = [];
    for (let i = 0; i < 6; i++) this.fleet.push(this.newDrone(true));
  }

  newDrone(first) {
    const dir = Math.random() < 0.5 ? -1 : 1;
    return { x: (first ? (Math.random() - 0.5) * 120 : -dir * 70), z: -(25 + Math.random() * 80), y: 13 + Math.random() * 12, vx: dir * (5 + Math.random() * 7), vz: (Math.random() - 0.5) * 2, ph: Math.random() * 6 };
  }

  reset() { this.done.clear(); this.glass.visible = false; this.rings.count = 0; this.inTube = 0; }

  // the tunnel (k) nearest ahead of / around d
  near(d) {
    const k = Math.max(1, Math.round(d / SEG));
    return { k, start: k * SEG - TUN_IN, end: k * SEG + TUN_OUT, kind: tunnelKind(k) };
  }

  update(dt) {
    const g = this.g, dist = g.dist, running = g.state === 'running';
    const T = this.near(dist + 60);
    const night = g.glitch && g.glitch.inVoid;
    // ---- hyper-tube rings
    let n = 0, tube = 0;
    if (T.kind === 'tube' && !night) {
      const into = districtAt(T.k * SEG + 1);
      const col = new THREE.Color(into.color);
      const beat = g.city && g.city.beat != null ? g.city.beat : (g.time * 2) % 1;
      for (let d = T.start + 3; d < T.end - 2 && n < RINGS; d += RING_GAP) {
        const z = -(d - dist);
        if (z > 8 || z < -120) continue;
        this.m.position.set(0, 0, z); this.m.updateMatrix();
        this.rings.setMatrixAt(n, this.m.matrix);
        // a pulse running toward you along the rings, on the beat
        const wave = 0.5 + 0.5 * Math.sin(d * 0.35 + g.time * 14);
        const c = col.clone().multiplyScalar(0.25 + 0.85 * wave * (0.6 + 0.4 * Math.exp(-beat * 4)));
        this.rings.setColorAt(n, c);
        n++;
      }
      if (dist > T.start && dist < T.end) tube = 1;
    }
    this.rings.count = n;
    if (n) { this.rings.instanceMatrix.needsUpdate = true; if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true; }
    this.inTube = tube;
    if (tube && running && !g.reducedMotion()) {
      // light streaks along the walls
      for (let i = 0; i < 2; i++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        g.particles.emit(side * (R - 0.6) * Math.random(), 0.6 + Math.random() * (WALL + 2), -30 - Math.random() * 20, Math.random() < 0.5 ? 0x3ff6ff : 0xff4df0, 1, 0.1, 0.18, 0.45, { vz: 60, grav: 0, up: 0 });
      }
    }
    // ---- glass wall at the exit
    const exitD = T.end - 1;
    const ahead = exitD - dist;
    const glassOn = T.kind === 'glass' && !this.done.has(T.k) && ahead > -2 && ahead < 140 && !night;
    this.glass.visible = glassOn;
    if (glassOn) {
      this.glass.position.set(0, 0, -ahead);
      if (running && ahead < 1.8) this.burst(T);
    }
    // ---- launch out onto the Rooftop Line
    if (T.kind === 'launch' && running && !this.done.has(T.k) && ahead < 0.6 && ahead > -3) this.launch(T);
    // ---- drones in the sky
    const show = running || g.state === 'menu' || g.state === 'intro';
    this.drones.visible = this.lights.visible = show && !night;
    if (show && !night) {
      let i = 0;
      for (let k = 0; k < this.fleet.length; k++) {
        const f = this.fleet[k];
        f.x += f.vx * dt; f.z += (f.vz + (running ? g.speed : 0)) * dt;
        if (Math.abs(f.x) > 90 || f.z > 20) this.fleet[k] = this.newDrone(false);
        this.m.position.set(f.x, f.y + Math.sin(g.time * 1.3 + f.ph) * 0.4, f.z);
        this.m.rotation.set(0, Math.atan2(f.vx, -(f.vz)) , Math.sin(g.time + f.ph) * 0.05);
        this.m.updateMatrix();
        this.drones.setMatrixAt(k, this.m.matrix);
        const blink = Math.sin(g.time * 6 + f.ph) > 0.4;
        for (const s of [-1, 1]) {
          this.m.position.set(f.x + s * 1.2 * Math.cos(this.m.rotation.y), f.y + 0.12, f.z - s * 1.2 * Math.sin(this.m.rotation.y));
          this.m.scale.setScalar(blink ? 1 : 0.4);
          this.m.updateMatrix();
          this.lights.setMatrixAt(i++, this.m.matrix);
          this.m.scale.setScalar(1);
        }
      }
      this.drones.instanceMatrix.needsUpdate = true; this.lights.instanceMatrix.needsUpdate = true;
    }
  }

  burst(T) {
    const g = this.g;
    this.done.add(T.k);
    this.glass.visible = false;
    for (let i = 0; i < 5; i++) g.particles.emit((i - 2) * 2.2, 1 + Math.random() * 6, -2, i % 2 ? 0x9ff6ff : 0xffb3ee, 14, 9, 0.6, 0.9, { vz: 9, jx: 2 });
    g.particles.emit(0, 3, -2, 0xffffff, 20, 10, 0.35, 0.6, { vz: 10, jx: 8 });
    g.audio.play('shieldBreak');
    g.hitStop(0.06, 0.15);
    g.shake = Math.max(g.shake, 0.25);
    g.fovKick = Math.max(g.fovKick, 1);
    g.ui.flash('#bff6ff');
    g.rumble([40, 1, 30, 0.5, 90, 0.7]);
    const bonus = 250 * g.multiplier();
    g.score += bonus;
    g.ui.popup(`BREAKTHROUGH! +${bonus.toLocaleString()}`);
  }

  launch(T) {
    const g = this.g, p = g.p;
    this.done.add(T.k);
    if (g.pw.jetpack > 0 || g.headstart > 0 || p.wall) return;
    p.vy = Math.max(p.vy, 19); p.grounded = false; p.roll = 0; p.pound = false; p.air = 0; p.trickT = 0;
    p.trick = 'flip'; p.airMoves = []; p.takeoffObj = null; p.airCleared = true;
    g.softFall = 0.6;
    g.fovKick = Math.max(g.fovKick, 1.2);
    g.audio.play('sling'); g.audio.play('vent');
    g.rumble([30, 0.8, 50, 0.4]);
    g.ui.popup('SKYLINE LAUNCH!');
    g.score += 200 * g.multiplier();
    g.particles.emit(p.x, 0.3, 0.5, 0xffb347, 18, 6, 0.6, 0.6, { up: 0.4 });
  }
}

// the stretch past a Rooftop launch is kept clear so the landing is safe
export function launchCalm(d) {
  const k = Math.max(1, Math.round(d / SEG));
  if (tunnelKind(k) !== 'launch') return null;
  const exit = k * SEG + TUN_OUT;
  return { from: exit - 8, to: exit + 42 };
}

// Home-screen diorama: every 6-11 s a short train streaks past on the left track, behind the runner.
// It skips a pass when a parked train or anything else stands on that track near the start.
export class MenuTrain {
  constructor(game) {
    this.g = game;
    this.cars = [];
    this.group = new THREE.Group();
    this.group.visible = false;
    game.scene.add(this.group);
    this.wait = 3.5;
    this.z = 0;
    this.v = 0;
    this.passed = false;
    this.built = -1;
  }

  build(express, scheme) {
    const key = express ? 99 : scheme;
    if (key === this.built) return;
    this.built = key;
    for (const c of this.cars) { this.group.remove(c); }
    this.cars.length = 0;
    const a = this.g.assets;
    for (let i = 0; i < 3; i++) {
      const car = buildTrainCar(a, express && i === 0, (scheme + i) % 5, i === 0);
      car.position.z = -i * (CAR_LEN + 0.6);
      this.group.add(car);
      this.cars.push(car);
    }
  }

  clear(x) {
    const g = this.g, w = g.world;
    if (!w) return false;
    return !w.obs.some((o) => !o.dead && Math.abs(o.x - x) < 1.6 && o.front - g.dist < 150 && o.front + (o.len || 0) - g.dist > -40);
  }

  update(dt) {
    const g = this.g;
    if (g.state !== 'menu') { this.group.visible = false; this.wait = 3.5; return; }
    const home = g.menuView === 'home' && !(g.ui && g.ui.panelOpen) && !g.photo;
    if (this.group.visible) {
      this.z += this.v * dt;
      this.group.position.z = this.z;
      if (!this.passed && this.z > 2) {
        this.passed = true;
        if (g.audio && g.audio.whoosh) g.audio.whoosh(-1, 0.55);
      }
      if (this.z - 2 * (CAR_LEN + 0.6) > 24) { this.group.visible = false; this.wait = 6 + Math.random() * 5; }
      return;
    }
    if (!home) { this.wait = Math.max(this.wait, 2.5); return; }
    this.wait -= dt;
    if (this.wait > 0) return;
    const x = -LANE_W;
    if (!this.clear(x)) { this.wait = 4; return; }
    const express = Math.random() < 0.35;
    this.build(express, Math.floor(Math.random() * 5));
    this.group.position.set(x, 0, -170);
    this.z = -170;
    this.v = express ? 58 : 44;
    this.passed = false;
    this.group.visible = true;
  }

  reset() { this.group.visible = false; this.wait = 3.5; }
}
