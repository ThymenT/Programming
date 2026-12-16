import * as THREE from 'three';
import { laneX } from './world.js';
import { TEMPO } from './tempo.js';
import { districtAt } from './city.js';

// The Warden: now and then the chaser drone powers up, swings out in front of you and fights.
// The track is kept clear (coins only) while it fires a run of laser attacks, each shown first
// as a red warning, then fired:
//   lane  - a beam down one lane: change lane (or jump over it)
//   two   - two lanes at once: get to the third
//   low   - a beam across the track at ankle height: jump
//   high  - a beam across at head height: roll under
// Every attack you dodge overheats it a little (its bar at the top of the screen), and now and then
// it drops a power cell on the track: run through one and it shorts the Warden out for a big chunk.
// Drain the bar and it limps off, dropping a big bonus. Light barriers and weaving coin lines keep
// the track busy while it fights.
// In some districts it also has a local trick (3.54):
//   harbor  - crate:  it drops a shipping container into your lane (too tall to jump: change lane)
//   frost   - freeze: two lanes freeze over and stay deadly for longer (stay in the clear lane)
//   neon    - hijack: it hijacks the lane signal, which jumps to your lane at the last moment
//   foundry - furnace: an ankle-height sweep, then at once one at head height (jump, then roll)

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const rand = (a, b) => a + Math.random() * (b - a);

const HP = 10;          // a dodge takes 1, a power cell 2
const MAX_ATTACKS = 15; // it gives up after this many either way
const FIRE_T = 0.38, REST_T = 0.55;
const SWEEP_Z = -6;
const CRATE_Z = -17;   // where the container comes down: up ahead in your lane, then it slides at you
const LOCAL = {
  harbor: { kind: 'crate', hint: 'CONTAINER DROP! CHANGE LANE', col: 0xff8a2a },
  frost: { kind: 'freeze', hint: 'FREEZE! STAY IN THE CLEAR LANE', col: 0x7fdcff },
  neon: { kind: 'hijack', hint: 'SIGNAL HIJACKED! WATCH FOR THE SWITCH', col: 0xff4df0 },
  foundry: { kind: 'furnace', hint: 'FURNACE COMBO! JUMP, THEN ROLL', col: 0xff7a2a },
};     // where a sweeping beam starts (and is shown while it charges)

// a little sprite with a word and an arrow, so you can read "jump" or "roll" at a glance
function cueSprite(word, up) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = 'rgba(20,0,6,0.78)'; x.strokeStyle = '#ff3352'; x.lineWidth = 8;
  x.beginPath(); x.roundRect(6, 6, 244, 116, 26); x.fill(); x.stroke();
  x.fillStyle = '#ffffff';
  x.beginPath();
  if (up) { x.moveTo(52, 30); x.lineTo(84, 72); x.lineTo(20, 72); } else { x.moveTo(52, 98); x.lineTo(84, 56); x.lineTo(20, 56); }
  x.closePath(); x.fill();
  x.font = '900 italic 56px sans-serif'; x.textBaseline = 'middle';
  x.fillText(word, 100, 66);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, transparent: true, toneMapped: false }));
  sp.scale.set(1.7, 0.85, 1); sp.renderOrder = 10;
  return sp;
}

export class Boss {
  constructor(game) {
    this.g = game;
    this.mats = [];
    const add = (m) => { this.mats.push(m); return m; };
    this.fx = new THREE.Group(); this.fx.visible = false;
    game.scene.add(this.fx);
    // the warning: a red strip on the ground per lane, and a red line across for the walls
    this.warnMat = add(new THREE.MeshBasicMaterial({ color: 0xff2040, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.coreMat = add(new THREE.MeshBasicMaterial({ color: 0xffe0e6, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.glowMat = add(new THREE.MeshBasicMaterial({ color: 0xff2a48, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.strips = [0, 1, 2].map((l) => {
      const g = new THREE.Group();
      const w = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 40).rotateX(-Math.PI / 2), this.warnMat); w.position.set(0, 0.04, -18);
      const core = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 40), this.coreMat); core.position.set(0, 0.45, -18);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 40), this.glowMat); glow.position.set(0, 0.45, -18);
      g.add(w, core, glow);
      g.userData = { w, core, glow };
      g.position.x = laneX(l);
      this.fx.add(g);
      return g;
    });
    // the way out of a two-lane lock: green chevrons running up the free lane, pointing ahead
    {
      const c = document.createElement('canvas'); c.width = 128; c.height = 512;
      const x = c.getContext('2d');
      x.strokeStyle = '#fff'; x.lineWidth = 20; x.lineCap = 'round'; x.lineJoin = 'round'; x.shadowColor = '#fff'; x.shadowBlur = 14;
      for (let i = 0; i < 4; i++) { const y = 70 + i * 120; x.beginPath(); x.moveTo(20, y + 40); x.lineTo(64, y); x.lineTo(108, y + 40); x.stroke(); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapT = THREE.RepeatWrapping;
      this.safeMat = new THREE.MeshBasicMaterial({ map: t, color: 0x43ff8a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
      // floats just above the rail heads so the sleepers never hide it
      t.repeat.y = 2;
      this.safe = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 10).rotateX(-Math.PI / 2), this.safeMat);
      this.safe.position.set(0, 0.34, -7.5);
      this.safe.renderOrder = 3;
      this.safe.visible = false;
      this.fx.add(this.safe);
      // and the danger: red chevrons pulsing down the middle of every lane that's about to be fired on
      this.dangerMat = new THREE.MeshBasicMaterial({ map: t, color: 0xef4444, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
      for (const s of this.strips) {
        const ch = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 10).rotateX(-Math.PI / 2).rotateY(Math.PI), this.dangerMat);
        ch.position.set(0, 0.33, -9); ch.renderOrder = 3;
        s.add(ch); s.userData.chev = ch;
      }
    }
    // a sweeping beam: a real 3D tube between two emitter posts at the track edges, its shadow on the
    // ground and thin drop lines down to it (so its height reads at a glance), and a JUMP or ROLL sign
    this.wall = new THREE.Group();
    const BW = 8.6, tube = (r) => new THREE.CylinderGeometry(r, r, BW, 14, 1, true).rotateZ(Math.PI / 2);
    const wc = new THREE.Mesh(tube(0.07), this.coreMat);
    const wg = new THREE.Mesh(tube(0.26), this.glowMat);
    const ww = new THREE.Mesh(tube(0.085), this.warnMat);
    this.wall.add(wc, wg, ww);
    this.postMat = add(new THREE.MeshStandardMaterial({ color: 0x2a2c33, metalness: 0.7, roughness: 0.35, emissive: 0x330008 }));
    this.nodeMat = add(new THREE.MeshBasicMaterial({ color: 0xff4060, toneMapped: false }));
    this.shadowMat = add(new THREE.MeshBasicMaterial({ color: 0xff1030, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false }));
    this.dropMat = add(new THREE.MeshBasicMaterial({ color: 0xff4060, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    // posts and emitters (children of the scene group, placed each frame: the posts stand on the ground)
    this.posts = [-1, 1].map((sx) => {
      const g = new THREE.Group();
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1, 0.22).translate(0, 0.5, 0), this.postMat);
      const node = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), this.nodeMat);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.05, 8, 20).rotateY(Math.PI / 2), this.postMat);
      g.add(post, node, ring); g.userData = { post, node, ring, sx };
      this.fx.add(g);
      return g;
    });
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(BW, 0.7).rotateX(-Math.PI / 2), this.shadowMat);
    this.fx.add(this.shadow);
    this.drops = [-2.6, 0, 2.6].map((x) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 1).translate(0, 0.5, 0), this.dropMat);
      m.userData.x = x; this.fx.add(m); return m;
    });
    this.cues = { low: cueSprite('JUMP', true), high: cueSprite('ROLL', false) };
    for (const c of Object.values(this.cues)) this.fx.add(c);
    this.wall.userData = { core: wc, glow: wg, w: ww };
    this.fx.add(this.wall);
    // power cells it drops: run through one to short the Warden out
    this.cellMat = add(new THREE.MeshBasicMaterial({ color: 0x3ff6ff, toneMapped: false }));
    this.cellGlow = add(new THREE.MeshBasicMaterial({ color: 0x3ff6ff, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.cellBody = add(new THREE.MeshStandardMaterial({ color: 0x1b2030, metalness: 0.8, roughness: 0.3 }));
    this.cells = [0, 1].map(() => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.75, 16), this.cellMat));
      for (const y of [-0.45, 0.45]) g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.16, 16).translate(0, y, 0), this.cellBody));
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.2, 8).translate(0, 0.62, 0), this.cellBody));
      g.add(new THREE.Mesh(new THREE.SphereGeometry(0.7, 14, 10), this.cellGlow));
      // a pillar of light over it, so you can pick the lane from 50 m out
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 4.5, 16, 1, true).translate(0, 2.0, 0), this.cellPillar || (this.cellPillar = add(new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false })))));
      g.scale.setScalar(1.5);
      g.visible = false; g.userData = { live: false };
      game.scene.add(g);
      return g;
    });
    // the zap from a collected cell up to the Warden
    this.zap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1, 6, 1, true).translate(0, -0.5, 0), this.cellMat);
    this.zap.visible = false; game.scene.add(this.zap);
    // the beam from the drone's eye to where the laser lands
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 1, 10, 1, true).translate(0, -0.5, 0), this.glowMat);
    this.fx.add(this.beam);
    // the Harbor trick: a shipping container it lets go of over your lane
    {
      const c = new THREE.Group();
      const steel = add(new THREE.MeshStandardMaterial({ color: 0xc9532a, metalness: 0.45, roughness: 0.55 }));
      const dark = add(new THREE.MeshStandardMaterial({ color: 0x5a2412, metalness: 0.5, roughness: 0.6 }));
      c.add(new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.4, 5.2).translate(0, 1.2, 0), steel));
      for (let i = -2; i <= 2; i++) c.add(new THREE.Mesh(new THREE.BoxGeometry(2.16, 2.2, 0.12).translate(0, 1.2, i * 1.0), dark));
      for (const sx of [-1, 1]) c.add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.46, 5.26).translate(sx * 1.05, 1.2, 0), dark));
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 30, 6).translate(0, 17.4, 0), dark);
      c.add(cable); c.userData.cable = cable;
      c.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      c.visible = false;
      game.scene.add(c);
      this.crate = c;
    }
    this.reset();
  }

  reset() {
    this.active = false; this.phase = 'off'; this.t = 0;
    this.nextAt = (2500 + rand(0, 1000)) * TEMPO.distK;
    this.fx.visible = false;
    this.lookT = 0;
    this.root = this.g.drone ? this.g.drone.root : null;
    if (this.g.drone) this.g.drone.root.scale.setScalar(1);
    this.hideExtras();
  }

  hideExtras() {
    for (const c of this.cells || []) { c.visible = false; c.userData.live = false; }
    if (this.crate) this.crate.visible = false;
    this.paint(null);
    if (this.zap) this.zap.visible = false;
    if (this.g.ui && this.g.ui.setBoss) this.g.ui.setBoss(null);
  }

  // called when the run ends or the fight is interrupted
  abort() {
    if (!this.active && this.phase !== 'armed') return;
    this.active = false; this.phase = 'off'; this.fx.visible = false; this.lookT = 0;
    this.tint(false);
    this.hideExtras();
    this.g.drone.root.scale.setScalar(1); this.g.drone.root.rotation.y = 0;
    this.g.world.calm.length = 0;
    this.nextAt = this.g.dist + (2650 + rand(0, 1000)) * TEMPO.distK;
    this.g.audio.setHype(!!this.g.frenzy || !!this.g.flow); this.g.audio.setDrive(!!this.g.flow);
  }

  allowed() {
    const g = this.g;
    return g.state === 'running' && !g.tut && (g.mode !== 'route' || (g.route && g.route.boss)) && !(g.glitch && g.glitch.inVoid) && g.pw.jetpack <= 0 && g.headstart <= 0 && !g.introChase;
  }

  update(dt) {
    const g = this.g, p = g.p;
    this.root = g.drone.root;
    if (this.phase === 'off') {
      if (g.dist >= this.nextAt && this.allowed()) this.arm();
      return;
    }
    if (this.phase === 'armed') {
      // the clear stretch reaches you: here it comes
      if (g.dist >= this.from - 6) this.start();
      return;
    }
    this.t += dt;
    const d = g.drone.root;
    // ---- the drone: out in front, facing you, drifting over the lane it aims at
    const ahead = this.phase === 'enter' ? clamp(this.t / 1.6, 0, 1) : this.phase === 'down' ? 1 - clamp(this.t / 2.2, 0, 1) : 1;
    // it drifts over the lane it's aiming at, or between the two it has locked
    const aimX = this.atk && this.atk.lanes.length ? this.atk.lanes.reduce((sum, l) => sum + laneX(l), 0) / this.atk.lanes.length : p.x * 0.5;
    d.position.x = damp(d.position.x, this.phase === 'fight' ? aimX : p.x, 4, dt);
    d.position.z = damp(d.position.z, this.phase === 'down' ? -10 + this.t * 6 : -11 * ahead + 0.5 * (1 - ahead), 3, dt);
    d.position.y = damp(d.position.y, p.y + (this.phase === 'down' ? 3 + this.t * 4 : 3.4) + Math.sin(g.time * 3) * 0.2, 4, dt);
    d.rotation.y = damp(d.rotation.y, this.phase === 'down' ? 0 : Math.PI, 3, dt);
    d.rotation.z = this.phase === 'down' ? Math.sin(g.time * 17) * 0.25 : Math.sin(g.time * 2) * 0.05;
    d.rotation.x = this.atk && this.atk.st === 'fire' ? -0.25 : 0;
    d.scale.setScalar(damp(d.scale.x, this.phase === 'down' ? 1 : 1.7, 3, dt));
    for (const r of g.drone.rotors) r.rotation.y += dt * 55;
    g.drone.siren.material.color.setHex(this.phase === 'down' ? (Math.random() < 0.3 ? 0xffffff : 0x331010) : Math.sin(g.time * 20) > 0 ? 0xff2040 : 0x600010);
    if (this.phase === 'enter' && this.t > 1.7) { this.phase = 'fight'; this.t = 0; this.n = 0; this.hp = HP; this.cellAt = 2; this.next(); }
    else if (this.phase === 'fight') {
      // keep the track clear of the usual rows for as long as the fight goes on
      const calm = g.world.calm[g.world.calm.length - 1];
      if (calm) calm.to = Math.max(calm.to, g.dist + 170);
      this.updateCells(dt);
      if (this.phase === 'fight') this.fight(dt);
    }
    else if (this.phase === 'down') {
      if (Math.random() < dt * 20) g.particles.emit(d.position.x + rand(-0.6, 0.6), d.position.y, d.position.z, Math.random() < 0.5 ? 0xffa040 : 0x888888, 3, 3, 0.4, 0.3);
      if (this.t > 2.4) this.finish();
    }
    this.drawFx(dt);
    this.g.ui.setBoss(this.phase === 'fight' || this.phase === 'enter' ? (this.phase === 'enter' ? 1 : Math.max(0, this.hp) / HP) : null, this.phaseNo()); // (gone the moment it's down: the victory banner takes over)
  }

  // which stage of the fight (by how much is left of its bar): the attack mix gets harder each time
  phaseNo() { return this.phase !== 'fight' ? 1 : this.hp > 7 ? 1 : this.hp > 3 ? 2 : 3; }

  // ---- power cells ----
  dropCell() {
    const g = this.g, c = this.cells.find((q) => !q.userData.live);
    if (!c) return;
    // never in a lane the next shot is aimed at, nor behind a sweep
    const busy = this.atk && (this.atk.kind === 'lane' || this.atk.kind === 'two') ? this.atk.lanes : [];
    const open = [0, 1, 2].filter((l) => !busy.includes(l));
    const lane = open[Math.floor(Math.random() * open.length)] ?? 1;
    c.userData = { live: true, lane, d: g.dist + 40, t: 0 };
    c.visible = true;
    g.ui.popup('POWER CELL! GRAB IT!');
    g.audio.play('cellDrop');
  }

  updateCells(dt) {
    const g = this.g, p = g.p;
    for (const c of this.cells) {
      const u = c.userData;
      if (!u.live) continue;
      u.t += dt;
      const z = -(u.d - g.dist);
      c.position.set(laneX(u.lane), 1.1 + Math.sin(u.t * 5) * 0.12, z);
      c.rotation.y += dt * 3;
      if (Math.abs(p.x - laneX(u.lane)) < 0.95 && Math.abs(u.d - g.dist) < 1.1 && p.y < 2.2) {
        u.live = false; c.visible = false;
        this.hp -= 2;
        this.zapT = 0.35;
        const d = g.drone.root.position;
        g.particles.emit(c.position.x, c.position.y, c.position.z, 0x3ff6ff, 22, 6, 0.6, 0.5);
        g.particles.emit(d.x, d.y, d.z, 0x3ff6ff, 26, 7, 0.7, 0.5);
        g.ui.popup('SHORTED OUT! WARDEN -2');
        this.restExtra = 1.2; // a clean beat for the call-out before the next shot charges
        g.audio.play('cellZap');
        g.rumble([45, 1, 35, 0, 90, 0.9, 40, 0, 180, 0.55]); // the cell shorts it out: crack, crack, buzz
        g.shake = Math.max(g.shake, 0.25);
        g.score += 400 * g.multiplier();
        this.zapFrom = c.position.clone();
      } else if (z > 4) { u.live = false; c.visible = false; }
    }
    // the zap: a blue bolt from where the cell was to the Warden
    this.zapT = Math.max(0, (this.zapT || 0) - dt);
    this.zap.visible = this.zapT > 0;
    if (this.zap.visible) {
      const d = g.drone.root.position, v = new THREE.Vector3().subVectors(this.zapFrom, d);
      this.zap.position.copy(d); this.zap.scale.set(1 + Math.random(), v.length(), 1 + Math.random());
      this.zap.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), v.normalize());
    }
    if (this.hp <= 0 && !this.atk?.hit) this.defeat();
  }

  arm() {
    const g = this.g, w = g.world;
    const len = Math.max(TEMPO.tight ? 16 : 26, g.speed) * 22;
    this.from = Math.max(w.cursor + 2, g.dist + 60);
    w.calm.push({ from: this.from, to: this.from + len, boss: true });
    this.phase = 'armed';
  }

  // the Warden is the patrol drone powered up: gunmetal-crimson plating while it fights, so it never
  // reads as the everyday chaser (and the chaser never as the Warden come back)
  tint(on) {
    const seen = new Set();
    this.g.drone.root.traverse((o) => {
      if (!o.isMesh || !o.material || o === this.g.drone.siren) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m.color || seen.has(m) || m.blending === THREE.AdditiveBlending) continue;
        seen.add(m);
        if (!m.userData.c0) m.userData.c0 = m.color.clone();
        m.color.copy(m.userData.c0);
        if (on) m.color.multiply(new THREE.Color(1.0, 0.3, 0.33));
      }
    });
  }

  start() {
    const g = this.g;
    this.active = true; this.phase = 'enter'; this.t = 0; this.atk = null; this.hinted = false; this.comboNext = false; this.lastLocal = -9;
    this.tint(true);
    g.ui.popup('WARDEN INCOMING!');
    if (g.ui.clearToasts) g.ui.clearToasts();
    g.quietUntil = g.runTime + 3.8; // notices hold off while its bar and hint are up
    g.ui.flash('#ff2040');
    g.audio.play('bossAlarm');
    g.audio.setHype(true); g.audio.setDrive(true);
    if (g.save.hover > 0 && g.hover <= 0) g.ui.nudgeHover(true); // a board soaks up one laser hit
    g.rumble([110, 0.9, 70, 0, 110, 0.9, 70, 0, 260, 0.6]); // the Warden arrives: a siren in your hands
    g.shake = Math.max(g.shake, 0.3);
    g.faceEvent(4, 0.9);
  }

  // pick the next attack: easy ones first, then a mix, warnings getting shorter
  next() {
    const g = this.g, p = g.p, n = this.n;
    const ph = this.phaseNo();
    const kinds = n < 2 ? ['lane'] : ph === 1 ? ['lane', 'two', 'low'] : ph === 2 ? ['two', 'low', 'high', 'lane'] : ['two', 'low', 'high', 'two', 'high'];
    let kind = kinds[Math.floor(Math.random() * kinds.length)];
    if (n === 3) kind = 'high';
    // the district's own trick, about one attack in three once it's warmed up (never twice running)
    const loc = LOCAL[this.forceDistrict || districtAt(g.dist).id]; // (forceDistrict: tests)
    let extra = null;
    if (this.comboNext) { this.comboNext = false; kind = 'high'; extra = { furnace: 2, warn: 0.62 }; }
    else if (loc && n >= 2 && this.lastLocal !== n - 1 && Math.random() < 0.34) {
      this.lastLocal = n;
      if (!this.hinted) { this.hinted = true; g.ui.popup(loc.hint); }
      if (loc.kind === 'crate') { kind = 'crate'; extra = {}; }
      else if (loc.kind === 'freeze') { kind = 'two'; extra = { freeze: true, fireT: 1.05 }; }
      else if (loc.kind === 'hijack') { kind = 'lane'; extra = { hijack: true }; }
      else if (loc.kind === 'furnace') { kind = 'low'; extra = { furnace: 1 }; this.comboNext = true; }
    }
    this.paint(extra ? (loc && (extra.freeze || extra.hijack || extra.furnace || kind === 'crate') ? loc.col : null) : null);
    let lanes = [];
    if (kind === 'lane' || kind === 'crate') lanes = [p.lane];
    if (kind === 'two') { const free = Math.floor(Math.random() * 3); lanes = [0, 1, 2].filter((l) => l !== free); if (!lanes.includes(p.lane)) lanes = [0, 1, 2].filter((l) => l !== (p.lane + 1 + Math.floor(Math.random() * 2)) % 3); }
    this.atk = { kind, lanes, st: 'warn', t: 0, warn: Math.max(0.6, 1.05 - n * 0.06), hit: false, ...(extra || {}) };
    if (extra && extra.warn) this.atk.warn = extra.warn;
    if (kind === 'crate') this.atk.warn += 0.25; // it has to swing over first
    if (this.atk.hijack) {
      // the signal first lights a lane next to yours, then jumps to wherever you are, with 0.6 s to go
      this.atk.real = this.atk.warn + 0.35; this.atk.swapAt = this.atk.real - 0.6; this.atk.warn = this.atk.real;
      this.atk.lanes = [p.lane === 1 ? (Math.random() < 0.5 ? 0 : 2) : 1];
    }
    if (kind === 'crate') { const c = this.crate; c.visible = true; c.position.set(laneX(p.lane), 11, CRATE_Z); c.userData.cable.visible = true; this.atk.fireT = 0.25 + (2.8 - CRATE_Z) / Math.max(g.speed, 8); }
    this.lookT = 0.6;
    // by ear too: a low rising hum locks onto lanes, a sharp high whine means a sweep across
    g.audio.play(kind === 'lane' || kind === 'two' || kind === 'crate' ? 'laserChargeLane' : 'laserChargeSweep');
    // the charge-up builds in your hands too: a faint hum that swells until it fires
    const q = Math.round((this.atk.warn * 1000 - 40) / 4);
    g.rumble([q, 0.12, q, 0.2, q, 0.3, q, 0.42]);
  }

  fight(dt) {
    const g = this.g, a = this.atk;
    a.t += dt; this.lookT -= dt;
    if (a.hijack && a.st === 'warn' && !a.swapped && a.t >= a.swapAt) { a.swapped = true; a.lanes = [g.p.lane]; g.audio.play('laserChargeLane'); this.paint(0xff2040); }
    if (a.kind === 'crate') this.moveCrate(a, dt);
    if (a.st === 'warn' && a.t >= a.warn) { a.st = 'fire'; a.t = 0; g.audio.play('laserFire'); g.shake = Math.max(g.shake, 0.18); g.rumble([70, 1, 30, 0.35, 140, 0.75]); }
    else if (a.st === 'fire') {
      if (!a.hit && this.hits(a)) { a.hit = true; this.hitPlayer(); if (!this.active) return; }
      if (a.t >= (a.fireT || FIRE_T)) {
        a.st = 'rest'; a.t = 0;
        if (a.furnace === 1) this.restExtra = -0.35; // the second half of the combo comes at once
        if (!a.hit) {
          this.hp -= 1; // every dodge overheats it a little
          g.score += 150 * g.multiplier(); g.vibrate(10); g.ui.popup(['DODGED!', 'NICE!', 'CLEAN!', 'TOO SLOW, WARDEN!'][Math.floor(Math.random() * 4)]); g.chargeAbility && g.chargeAbility(4);
        }
      }
    } else if (a.st === 'rest' && a.t >= REST_T + (this.restExtra || 0)) {
      this.restExtra = 0;
      if (a.kind === 'crate') this.crate.visible = false;
      this.n++;
      if (this.hp <= 0 || this.n >= MAX_ATTACKS) this.defeat();
      else {
        this.next();
        if (this.n >= this.cellAt) { this.dropCell(); this.cellAt = this.n + 3 + Math.floor(Math.random() * 2); }
      }
    }
  }

  hits(a) {
    const g = this.g, p = g.p;
    if (p.invuln > 0) return false;
    if (a.kind === 'lane' || a.kind === 'two') return a.lanes.some((l) => Math.abs(p.x - laneX(l)) < 0.85) && p.y < 1.0;
    // the container: only once it's come down, and far too tall to jump
    if (a.kind === 'crate') { const z = this.crate.position.z; return !!a.landed && z + 2.6 > -0.4 && z - 2.6 < 0.4 && a.lanes.some((l) => Math.abs(p.x - laneX(l)) < 1.0) && p.y < 2.6; }
    // a sweep only counts once it has actually reached you (the last stretch of its travel)
    if (a.t < FIRE_T * 0.8) return false;
    if (a.kind === 'low') return p.y < 0.55;
    if (a.kind === 'high') return p.roll <= 0 && p.y < 1.55;
    return false;
  }

  hitPlayer() {
    const g = this.g, p = g.p;
    if (g.pw.shield > 0) {
      g.pw.shield = 0; g.anim.event('shieldPop');
      g.particles.emit(p.x, p.y + 1, 0, 0x3fc6ff, 16, 5, 0.5, 0.45);
      g.audio.play('shieldBreak');
      g.rumble([70, 1, 40, 0, 120, 0.6]); // the laser burns through your shield
      p.invuln = 1.2;
      return;
    }
    if (g.hover > 0) {
      // the hover deck takes the hit instead of you, like it does with a barrier
      g.hover = 0; g.ui.setHover(g.save.hover, false);
      g.particles.emit(p.x, p.y + 0.4, 0, 0x7af0ff, 16, 5, 0.5, 0.45);
      g.audio.play('shieldBreak');
      g.rumble([70, 1, 40, 0, 120, 0.6]);
      p.invuln = 1.2;
      return;
    }
    g.particles.emit(p.x, p.y + 0.8, 0, 0xff2a48, 20, 5, 0.5, 0.4);
    this.abort();
    g.crash('laser');
  }

  defeat() {
    const g = this.g;
    if (this.phase !== 'fight') return;
    this.phase = 'down'; this.t = 0; this.atk = null; this.lookT = 0;
    for (const c of this.cells) { c.visible = false; c.userData.live = false; }
    const bonus = 2500 * g.multiplier();
    g.score += bonus;
    g.runCoins += 150; g.coinsDirty = true;
    if (g.highlight) g.highlight('WARDEN DOWN', 4);
    g.ui.victory('WARDEN DEFEATED!', `+${bonus.toLocaleString()} · +150 COINS`, '#ffd21a');
    g.world.clearAround(g.dist - 2, g.dist + 40); // a breather: nothing underfoot as it goes down
    g.ui.flash('#ffd21a');
    g.audio.play('bossDown');
    g.rumble([140, 1, 60, 0, 140, 1, 60, 0, 120, 0.8, 40, 0, 420, 0.5]); // it goes down: two blasts and a long fading shudder
    g.faceEvent(2, 1.5);
    g.save.stats.bosses = (g.save.stats.bosses || 0) + 1;
    if (g.track) g.track('boss', 1);
    const d = g.drone.root.position;
    g.particles.emit(d.x, d.y, d.z, 0xffd21a, 40, 7, 0.8, 0.5);
    // the killing blow lands: an EMP ring, a hit-stop and a shake, and the chase is off for a while
    g.particles.emit(d.x, d.y, d.z, 0x3ff6ff, 46, 10, 0.9, 0.6, { additive: true });
    if (g.ringFx) g.ringFx(0x3ff6ff, 9, d.x, d.y, d.z);
    g.shake = Math.max(g.shake, 0.45);
    if (g.hitStop) g.hitStop(0.12, 0.2);
    g.p.chase = 0; g.p.stumble = 0; g.noStumbleFrom = g.dist;
    g.quietUntil = g.runTime + 2.6; // mission and unlock notices wait until the victory banner is gone
  }

  finish() {
    this.active = false; this.phase = 'off'; this.fx.visible = false;
    this.tint(false);
    this.hideExtras();
    this.g.drone.root.scale.setScalar(1); this.g.drone.root.rotation.set(0, 0, 0);
    this.nextAt = this.g.dist + (5000 + rand(0, 2000)) * TEMPO.distK;
    this.g.audio.setHype(!!this.g.frenzy || !!this.g.flow); this.g.audio.setDrive(!!this.g.flow);
  }

  // a district trick's colour on the warnings and beams (null: the Warden's own red)
  paint(hex) {
    if (!this.warnMat) return;
    const w = hex ?? 0xff2040, gl = hex ?? 0xff2a48;
    this.warnMat.color.setHex(w); this.glowMat.color.setHex(gl);
  }

  // the container swings in high over the lane, drops as it fires, then lies there as you pass
  moveCrate(a, dt) {
    const c = this.crate, g = this.g;
    if (a.st === 'warn') {
      c.position.x = damp(c.position.x, laneX(a.lanes[0]), 6, dt);
      c.position.y = 9.5 + Math.sin(g.time * 3) * 0.25;
      c.rotation.z = Math.sin(g.time * 2.2) * 0.05;
    } else if (a.st === 'fire') {
      const k = clamp(a.t / (FIRE_T * 0.55), 0, 1);
      c.position.y = 9.5 * (1 - k * k);
      c.userData.cable.visible = false;
      if (a.landed) c.position.z += g.speed * dt; // down on the track: it comes at you with the rest of the world
      if (k >= 1 && !a.landed) { a.landed = true; c.rotation.z = 0; g.shake = Math.max(g.shake, 0.35); g.particles.emit(c.position.x, 0.4, c.position.z, 0x9a8a7a, 16, 4, 0.6, 0.5); g.audio.play('stumble'); }
    } else {
      c.position.z += g.speed * dt; // left behind on the track
      if (c.position.z > 10) c.visible = false;
    }
  }

  drawFx() {
    const g = this.g, a = this.atk, p = g.p;
    this.fx.visible = !!a && this.phase === 'fight';
    if (!this.fx.visible) return;
    const warn = a.st === 'warn', fire = a.st === 'fire';
    const pulse = 0.5 + 0.5 * Math.sin(g.time * (warn ? 10 + a.t * 18 : 30));
    this.warnMat.opacity = warn ? 0.4 + 0.45 * pulse : fire ? 0.6 : 0;
    this.coreMat.opacity = fire ? 1 : 0;
    this.glowMat.opacity = fire ? 0.55 + 0.3 * pulse : warn && (a.kind === 'low' || a.kind === 'high') ? 0.1 + 0.14 * pulse : 0;
    const lanesOn = a.kind === 'lane' || a.kind === 'two' || (a.kind === 'crate' && warn);
    this.strips.forEach((s, l) => {
      const on = lanesOn && a.lanes.includes(l);
      s.visible = on && a.st !== 'rest';
      s.position.z = p.z || 0;
      if (s.userData.chev) s.userData.chev.visible = warn && (a.kind === 'lane' || a.kind === 'crate');
      // a hijacked signal flickers while it's still the fake
      if (on && a.hijack && !a.swapped) s.visible = Math.sin(g.time * 40) > -0.3;
    });
    if (this.dangerMat) { this.dangerMat.opacity = 0.45 + 0.5 * pulse; if (this.dangerMat.map) this.dangerMat.map.offset.y = (g.time * 1.6) % 1; }
    // two lanes locked: point at the free one
    const free = a.kind === 'two' ? [0, 1, 2].find((l) => !a.lanes.includes(l)) : undefined;
    this.safe.visible = free !== undefined && a.st !== 'rest';
    if (this.safe.visible) {
      this.safe.position.x = laneX(free);
      this.safeMat.opacity = warn ? 0.55 + 0.4 * pulse : 0.8;
      if (this.safeMat.map) this.safeMat.map.offset.y = (-g.time * 1.6) % 1;
    }
    const wallOn = (a.kind === 'low' || a.kind === 'high') && a.st !== 'rest';
    this.wall.visible = wallOn;
    for (const q of this.posts) q.visible = wallOn;
    this.shadow.visible = wallOn;
    for (const m of this.drops) m.visible = wallOn;
    this.cues.low.visible = wallOn && a.kind === 'low' && (warn || a.t < 0.2);
    this.cues.high.visible = wallOn && a.kind === 'high' && (warn || a.t < 0.2);
    if (wallOn) {
      // charging: the beam hangs where it will start, at its height, between its posts; firing, it
      // sweeps in from there towards you
      const y = a.kind === 'low' ? 0.32 : 1.3;
      const z = warn ? SWEEP_Z : SWEEP_Z * (1 - a.t / FIRE_T);
      this.wall.position.set(laneX(1), y, z);
      this.wall.userData.w.visible = warn;
      this.wall.userData.glow.visible = true;
      for (const q of this.posts) {
        const u = q.userData;
        q.position.set(laneX(1) + u.sx * 4.45, 0, z);
        u.post.scale.y = y + 0.35;
        u.node.position.y = y; u.ring.position.y = y;
        u.node.scale.setScalar(warn ? 0.8 + 0.4 * pulse : 1.3);
      }
      this.shadow.position.set(laneX(1), 0.035, z);
      this.shadowMat.opacity = warn ? 0.25 + 0.2 * pulse : 0.55;
      for (const m of this.drops) { m.position.set(laneX(1) + m.userData.x, 0, z); m.scale.y = y; }
      this.dropMat.opacity = warn ? 0.3 + 0.4 * pulse : 0.15;
      // the sign: above the beam for a jump, below-and-above (well clear of it) for a roll
      const cue = a.kind === 'low' ? this.cues.low : this.cues.high;
      cue.position.set(laneX(1), a.kind === 'low' ? 1.45 : 2.35, z + 0.2);
      cue.material.opacity = warn ? 0.75 + 0.25 * pulse : 1;
    }
    // the beam from the eye
    const d = g.drone.root.position;
    this.beam.visible = fire && a.kind !== 'crate';
    if (this.beam.visible) {
      // locked on two lanes, the beam swings back and forth across both of them
      const sw = a.lanes.length > 1 ? 0.5 - 0.5 * Math.cos(a.t * 16) : 0;
      const tx = lanesOn ? laneX(a.lanes[0]) + (laneX(a.lanes[a.lanes.length - 1]) - laneX(a.lanes[0])) * sw : laneX(1), ty = lanesOn ? 0.45 : this.wall.position.y, tz = lanesOn ? -3 : this.wall.position.z;
      const v = new THREE.Vector3(tx - d.x, ty - d.y, tz - d.z);
      this.beam.position.copy(d);
      this.beam.scale.set(1, v.length(), 1);
      this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), v.normalize());
    }
  }
}
