import * as THREE from 'three';

// The runner's acting: everything the body does on top of the run cycle and the trick poses in
// game.js. Jetpack take-off, flight, burn-out and fall; a gesture for every pick-up and signature
// ability; vent launches, glides, board grabs and kickflips; the crash, the drone's grip and the
// get-up after a revive; and all the small stuff (chest, wrists, hand poses, bags and hair that
// swing, breathing). Props (jetpack, spring coils, magnet) are driven from here too.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => t * t * (3 - 2 * t);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const lerp = (a, b, t) => a + (b - a) * t;
const backOut = (t) => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
// a gesture's weight over its life: quick in, hold, ease out
const env = (t, dur, inT = 0.12, outT = 0.22) => clamp(Math.min(t / inT, (dur - t) / outT), 0, 1);

const GESTURE_T = { x2: 0.8, magnet: 0.6, shield: 0.65, spring: 0.6, turbo: 0.55, slowmo: 0.9, lane: 0.28, close: 0.45, shieldPop: 0.45, stumble: 0.65, slam: 0.34, bigLand: 0.4, hover: 0.5, star: 0.7,
  ab_zip: 0.7, ab_kiko: 0.5, ab_nova: 0.6, ab_rex: 0.6, ab_juno: 0.55, ab_byte: 0.6, ab_mika: 0.8, ab_pip: 0.6 };

export class Anim {
  constructor(game) {
    this.g = game;
    this.gest = null;          // the current upper-body gesture { kind, t, dur, dir }
    this.jetOn = false; this.jetT = 0; this.jetFall = -1; this.loose = null;
    this.hands = [0, 0];
    this.chest = { x: 0, y: 0, z: 0 };
    this.reviving = false;
    this._v = new THREE.Vector3(); this._q = new THREE.Quaternion();
    this.vx = 0; this.ax = 0; this.ay = 0; this.vy = 0; this.py = 0;
  }

  reset() {
    this.gest = null; this.jetFall = -1; this.reviving = false;
    this.dockPack();
    this.jetOn = false; this.jetT = 0;
  }

  // ------------------------------------------------------------------ events from the game
  event(kind, data = {}) {
    const g = this.g;
    switch (kind) {
      case 'power':
        if (data.type === 'jetpack') return;          // the jetpack has its own take-off
        this.play(data.type === 'x2' ? 'x2' : data.type);
        if (data.type === 'x2' || data.type === 'turbo') g.faceEvent(2, 0.8);
        return;
      case 'ability': this.play('ab_' + data.id); g.faceEvent(2, 1.0); return;
      case 'hover': this.play('hover'); return;
      case 'star': this.play('star'); g.faceEvent(2, 1.0); return;
      case 'lane': if (!this.gest || this.gest.kind === 'lane') this.play('lane', { dir: data.dir }); return;
      case 'close': if (!this.gest || this.gest.kind === 'lane') this.play('close', { dir: data.dir }); return;
      case 'shieldPop': this.play('shieldPop'); return;
      case 'stumble': this.play('stumble'); return;
      case 'land':
        if (data.pound) this.play('slam');
        else if (data.air > 0.9 || this.jetFall >= 0) this.play('bigLand');
        this.jetFall = -1;
        return;
      case 'revive': this.reviving = true; this.jetFall = -1; this.gest = null; return;
      case 'crash': this.gest = null; return;
    }
  }
  play(kind, extra = {}) { this.gest = { kind, t: 0, dur: GESTURE_T[kind] ?? 0.6, ...extra }; }

  // ------------------------------------------------------------------ jetpack
  jetActive() { const g = this.g; return g.pw.jetpack > 0 || g.headstart > 0; }

  // pose while flying: lift-off, then a forward-leaning cruise; Rail Launch flies like a superhero
  jetPose(R, set, dt) {
    const g = this.g, p = g.p, t = this.jetT, T = g.time;
    const head = g.headstart > 0 && g.pw.jetpack <= 0;
    const launch = t < 0.42;
    const vy = this.vy;
    const bank = clamp(-p.vx * 0.035, -0.55, 0.55);
    R.spin.position.y = 0.85;
    R.hips.position.y = damp(R.hips.position.y, 0.81, 10, dt);
    set(R.hips, 'y', 0, 10);
    if (launch) {
      // straight up like a rocket: legs together, toes pointed, fists down by the hips, chin up
      R.spin.rotation.x = damp(R.spin.rotation.x, 0, 12, dt);
      set(R.torso, 'x', -0.05, 14); set(R.torso, 'y', 0, 14); set(R.torso, 'z', 0, 14);
      set(R.hipL, 'x', 0.05, 16); set(R.hipR, 'x', 0.05, 16); set(R.hipL, 'z', 0.04, 16); set(R.hipR, 'z', -0.04, 16);
      set(R.kneeL, 'x', 0.08, 16); set(R.kneeR, 'x', 0.08, 16);
      set(R.ankleL, 'x', 0.7, 14); set(R.ankleR, 'x', 0.7, 14);
      set(R.shoulderL, 'x', 0.25, 14); set(R.shoulderR, 'x', 0.25, 14); set(R.shoulderL, 'z', -0.12, 14); set(R.shoulderR, 'z', 0.12, 14);
      set(R.elbowL, 'x', -0.15, 14); set(R.elbowR, 'x', -0.15, 14);
      set(R.head, 'x', -0.45, 10); set(R.head, 'y', 0, 10);
      this.chest.x = -0.15;
      this.hands = [2, 2];
    } else if (head) {
      // Rail Launch: flat out, one fist punching ahead, the other arm swept back, legs together
      R.spin.rotation.x = damp(R.spin.rotation.x, -1.2 + clamp(vy * 0.05, -0.3, 0.35), 5, dt);
      set(R.torso, 'x', 0.05, 8); set(R.torso, 'y', 0, 8); set(R.torso, 'z', bank * 0.4, 8);
      set(R.shoulderR, 'x', -2.85, 8); set(R.shoulderR, 'z', 0.12 + Math.sin(T * 9) * 0.03, 8); set(R.elbowR, 'x', -0.08, 8);
      set(R.shoulderL, 'x', 0.45, 8); set(R.shoulderL, 'z', -0.18 - Math.max(0, -bank) * 1.2, 8); set(R.elbowL, 'x', -0.25, 8);
      set(R.hipL, 'x', 0.18 + Math.sin(T * 5) * 0.04, 8); set(R.hipR, 'x', 0.12 - Math.sin(T * 5) * 0.04, 8);
      set(R.hipL, 'z', 0.03, 8); set(R.hipR, 'z', -0.03, 8);
      set(R.kneeL, 'x', 0.15, 8); set(R.kneeR, 'x', 0.3, 8);
      set(R.ankleL, 'x', 0.75, 8); set(R.ankleR, 'x', 0.7, 8);
      set(R.head, 'x', -0.95, 8); set(R.head, 'y', 0, 8);
      this.chest.x = -0.2; this.chest.z = bank * 0.3;
      this.hands = [1, 2];
    } else {
      // cruise: body pitched forward, gripping the harness, legs trailing with a lazy flutter kick;
      // banks into lane changes with the outside arm thrown out, glances down at the city now and then
      R.spin.rotation.x = damp(R.spin.rotation.x, -0.72 + clamp(vy * 0.06, -0.35, 0.5), 4, dt);
      const kick = Math.sin(T * 4.2);
      set(R.torso, 'x', 0.12, 6); set(R.torso, 'y', 0, 6); set(R.torso, 'z', bank * 0.35, 8);
      set(R.hipL, 'x', 0.22 + kick * 0.16, 7); set(R.hipR, 'x', 0.22 - kick * 0.16, 7);
      set(R.hipL, 'z', 0.06, 6); set(R.hipR, 'z', -0.06, 6);
      set(R.kneeL, 'x', 0.45 - kick * 0.25, 7); set(R.kneeR, 'x', 0.45 + kick * 0.25, 7);
      set(R.ankleL, 'x', 0.55, 6); set(R.ankleR, 'x', 0.55, 6);
      const outL = Math.max(0, bank) * 1.3, outR = Math.max(0, -bank) * 1.3;
      set(R.shoulderL, 'x', -0.55 + outL * 0.4, 8); set(R.shoulderL, 'z', 0.12 - outL, 8); set(R.elbowL, 'x', -2.05 + outL * 1.6, 8);
      set(R.shoulderR, 'x', -0.55 + outR * 0.4, 8); set(R.shoulderR, 'z', -0.12 + outR, 8); set(R.elbowR, 'x', -2.05 + outR * 1.6, 8);
      const look = (Math.floor(T / 3.3) % 3 === 1) && (T % 3.3) < 1.1;
      set(R.head, 'x', look ? 0.15 : -0.62, 4); set(R.head, 'y', look ? 0.55 * Math.sign(Math.sin(Math.floor(T / 3.3) * 2.1) || 1) : 0, 4);
      this.chest.x = -0.22; this.chest.z = bank * 0.25;
      this.hands = [outL > 0.3 ? 1 : 2, outR > 0.3 ? 1 : 2];
    }
    R.spin.rotation.z = damp(R.spin.rotation.z, bank, 6, dt);
    R.spin.rotation.y = damp(R.spin.rotation.y, 0, 10, dt);
  }

  // the pack itself: pops on, fins out, flames, lights, exhaust; after the burn-out it flies off on its own
  updatePack(R, dt) {
    const g = this.g, jp = R.jp;
    if (!jp) return;
    const flying = this.jetActive() && (g.state === 'running' || g.state === 'countdown' || g.state === 'paused');
    if (flying && !this.jetOn) {
      this.jetOn = true; this.jetT = 0; this.jetFall = -1;
      this.dockPack();
      g.squash = -0.8;
    } else if (!flying && this.jetOn) {
      this.jetOn = false;
      if (g.state === 'running' && R.jet.visible) { this.releasePack(R); this.jetFall = 0; g.faceEvent(3, 0.6); }
      else this.dockPack();
    }
    if (this.jetOn) this.jetT += dt;
    if (this.jetFall >= 0) {
      this.jetFall += dt;
      if (g.p.grounded || g.state !== 'running') this.jetFall = -1;
    }
    const T = g.time;
    if (this.loose) { this.flyLoose(R, dt); return; }
    R.jet.visible = this.jetOn;
    if (!this.jetOn) return;
    const t = this.jetT;
    const head = g.headstart > 0 && g.pw.jetpack <= 0;
    jp.pack.scale.setScalar(backOut(clamp(t / 0.32, 0, 1)) * 0.98 + 0.02);
    const open = smooth(clamp((t - 0.12) / 0.35, 0, 1));
    for (const f of jp.fins) f.hinge.rotation.y = f.s * (Math.PI / 2) * (1 - open * 0.82);
    // thrust: a sputter as it lights, a big burst for the take-off, then a steady burn that swells on climbs
    let power;
    if (t < 0.1) power = Math.random() * 0.7;
    else if (t < 0.55) power = 1.7 - (t - 0.1) * 0.9;
    else power = (head ? 1.5 : 1.0) + clamp(this.vy * 0.05, -0.3, 0.5) + Math.sin(T * 31) * 0.06;
    const left = Math.max(g.pw.jetpack, g.headstart);
    if (left < 0.6) power *= 0.4 + 0.6 * (Math.sin(T * 47) > -0.2 ? 1 : 0.2); // sputters before it runs dry
    for (let i = 0; i < 2; i++) {
      const fl = jp.flames[i], nz = jp.nozzles[i];
      fl.scale.set(0.85 + power * 0.2, Math.max(0.05, power * (0.85 + Math.random() * 0.3)), 0.85 + power * 0.2);
      for (const m of fl.children) { m.material.uniforms.time.value = T + i * 1.7; m.material.uniforms.power.value = clamp(power, 0, 1.4); }
      // the nozzles steer: into the lane change, and against the body's pitch so the jets point down
      nz.rotation.z = damp(nz.rotation.z, clamp(g.p.vx * 0.025, -0.5, 0.5), 10, dt);
      nz.rotation.x = damp(nz.rotation.x, clamp(-R.spin.rotation.x * 0.55, -0.2, 0.75), 8, dt);
    }
    jp.lights.forEach((l, i) => { l.visible = ((Math.floor(T * 7) + i) % 4) !== 0 || left < 1.2 && Math.sin(T * 30) > 0; });
    // exhaust: smoke puffs and a few sparks, streaming back with the track
    if (g.state === 'running' && !g.reducedMotion()) {
      for (const nz of jp.nozzles) {
        if (Math.random() < dt * 22 * Math.min(1.3, power)) {
          nz.getWorldPosition(this._v);
          g.particles.emit(this._v.x, this._v.y - 0.25, this._v.z + 0.1, 0x9a9aa8, 1, 0.5, 0.55, 0.7, { additive: false, up: -0.6, grav: -0.8, vz: g.speed * 0.9 });
          if (Math.random() < 0.35) g.particles.emit(this._v.x, this._v.y - 0.2, this._v.z, 0xffa040, 1, 1.2, 0.14, 0.3, { up: -1.2, grav: 3, vz: g.speed * 0.9 });
        }
      }
    }
  }

  releasePack(R) {
    const g = this.g, jp = R.jp;
    R.root.updateMatrixWorld(true);
    g.scene.attach(jp.root);
    const side = g.p.x > 0 ? -1 : 1;
    this.loose = { t: 0, v: new THREE.Vector3(side * 2.2, 7.5, -15), w: new THREE.Vector3(3.5, 6, 2.5 * side) };
    g.audio.play('powerEnd');
  }

  // the empty pack zooms off ahead, corkscrewing and spluttering, then pops in a puff of smoke
  flyLoose(R, dt) {
    const g = this.g, jp = R.jp, L = this.loose;
    L.t += dt;
    const o = jp.root;
    o.visible = true;
    L.v.y -= 6 * dt;
    o.position.addScaledVector(L.v, dt);
    o.rotation.x += L.w.x * dt; o.rotation.y += L.w.y * dt; o.rotation.z += L.w.z * dt;
    const pw = Math.random() < 0.6 ? 0.9 + Math.random() * 0.5 : 0.1;
    for (const fl of jp.flames) { fl.scale.set(1, pw, 1); for (const m of fl.children) { m.material.uniforms.time.value = g.time; m.material.uniforms.power.value = pw; } }
    if (!g.reducedMotion() && Math.random() < dt * 30) g.particles.emit(o.position.x, o.position.y, o.position.z, 0x8a8a96, 1, 0.6, 0.6, 0.7, { additive: false, up: 0, grav: -0.5, vz: g.speed * 0.8 });
    if (L.t > 1.15 || g.state !== 'running') {
      if (g.state === 'running') {
        g.particles.emit(o.position.x, o.position.y, o.position.z, 0xb0b0bc, 10, 3, 1.0, 0.7, { additive: false, up: 0.2, grav: -0.5 });
        g.particles.emit(o.position.x, o.position.y, o.position.z, 0xffb040, 8, 5, 0.35, 0.4, { up: 0.3 });
      }
      this.dockPack();
    }
  }

  // put the pack back on the runner's back, hidden
  dockPack() {
    const R = this.g.rig;
    this.loose = null;
    if (!R || !R.jp) return;
    const jp = R.jp, bone = R.chest || R.torso;
    if (jp.root.parent !== bone) bone.add(jp.root);
    jp.root.position.set(0, jp.rest.y, 0); jp.root.rotation.set(0, 0, 0); jp.root.scale.setScalar(1);
    jp.root.visible = false;
  }

  // ------------------------------------------------------------------ airborne extras
  // returns true when it posed the runner (falling after a burn-out, a vent launch, Rex's glide, a board grab)
  airPose(R, set, dt) {
    const g = this.g, p = g.p, T = g.time;
    const sup = g.world.supportAt(p.x, g.dist, p.y, false);
    const h = p.y - sup;
    if (this.jetFall >= 0) {
      // the pack's gone: windmilling arms, bicycling legs, then brace for the landing
      const t = this.jetFall, brace = h < 3.2;
      R.spin.rotation.x = damp(R.spin.rotation.x, brace ? 0.05 : -0.15, 6, dt);
      R.spin.rotation.z = damp(R.spin.rotation.z, 0, 6, dt);
      set(R.torso, 'x', brace ? 0.3 : 0.05, 8); set(R.torso, 'z', Math.sin(t * 5) * 0.12, 8);
      if (brace) {
        set(R.hipL, 'x', -0.55, 10); set(R.hipR, 'x', -0.35, 10); set(R.kneeL, 'x', 0.85, 10); set(R.kneeR, 'x', 0.7, 10);
        set(R.shoulderL, 'x', -0.5, 10); set(R.shoulderR, 'x', -0.5, 10); set(R.shoulderL, 'z', -1.15, 10); set(R.shoulderR, 'z', 1.15, 10);
        set(R.elbowL, 'x', -0.3, 10); set(R.elbowR, 'x', -0.3, 10);
        set(R.head, 'x', 0.35, 8); set(R.head, 'y', 0, 8);
      } else {
        const w = t * 13;
        set(R.shoulderL, 'x', -1.4 + Math.sin(w) * 1.3, 22); set(R.shoulderR, 'x', -1.4 + Math.sin(w + Math.PI) * 1.3, 22);
        set(R.shoulderL, 'z', -0.9, 12); set(R.shoulderR, 'z', 0.9, 12);
        set(R.elbowL, 'x', -0.4, 12); set(R.elbowR, 'x', -0.4, 12);
        const b = t * 11;
        set(R.hipL, 'x', -0.7 + Math.sin(b) * 0.6, 22); set(R.hipR, 'x', -0.7 + Math.sin(b + Math.PI) * 0.6, 22);
        set(R.kneeL, 'x', 1.0 + Math.cos(b) * 0.55, 22); set(R.kneeR, 'x', 1.0 + Math.cos(b + Math.PI) * 0.55, 22);
        set(R.head, 'x', t < 0.6 ? -0.55 : 0.2, 8); set(R.head, 'y', t < 0.6 ? 0.25 : 0, 8);
        this.chest.x = -0.15;
      }
      this.hands = [1, 1];
      return true;
    }
    if (p.trick === 'vent') {
      // shot up by the steam: arms overhead, legs together, a corkscrew; spread out at the top; brace to land
      const t = p.trickT;
      if (p.vy > 6) {
        R.spin.rotation.y = smooth(Math.min(1, t / 0.9)) * Math.PI * 2;
        set(R.shoulderL, 'z', -2.95, 14); set(R.shoulderR, 'z', 2.95, 14); set(R.shoulderL, 'x', -0.1, 14); set(R.shoulderR, 'x', -0.1, 14);
        set(R.elbowL, 'x', -0.1, 14); set(R.elbowR, 'x', -0.1, 14);
        set(R.hipL, 'x', 0.05, 14); set(R.hipR, 'x', 0.05, 14); set(R.hipL, 'z', 0.03, 14); set(R.hipR, 'z', -0.03, 14);
        set(R.kneeL, 'x', 0.05, 14); set(R.kneeR, 'x', 0.05, 14); set(R.ankleL, 'x', 0.7, 14); set(R.ankleR, 'x', 0.7, 14);
        set(R.torso, 'x', -0.05, 10); set(R.head, 'x', -0.4, 10);
        this.hands = [1, 1]; this.chest.x = -0.12;
      } else if (h > 2.4) {
        R.spin.rotation.y = damp(R.spin.rotation.y, Math.round(R.spin.rotation.y / (Math.PI * 2)) * Math.PI * 2, 8, dt);
        set(R.shoulderL, 'z', -1.35, 9); set(R.shoulderR, 'z', 1.35, 9); set(R.shoulderL, 'x', -0.25, 9); set(R.shoulderR, 'x', -0.25, 9);
        set(R.elbowL, 'x', -0.35, 9); set(R.elbowR, 'x', -0.35, 9);
        set(R.hipL, 'x', -0.25, 9); set(R.hipR, 'x', -0.25, 9); set(R.hipL, 'z', -0.32, 9); set(R.hipR, 'z', 0.32, 9);
        set(R.kneeL, 'x', 0.6, 9); set(R.kneeR, 'x', 0.6, 9);
        set(R.torso, 'x', 0.1, 9); set(R.head, 'x', 0.1, 9);
        this.hands = [1, 1];
      } else {
        R.spin.rotation.y = damp(R.spin.rotation.y, Math.round(R.spin.rotation.y / (Math.PI * 2)) * Math.PI * 2, 12, dt);
        set(R.hipL, 'z', 0, 10); set(R.hipR, 'z', 0, 10);
        set(R.hipL, 'x', -0.6, 10); set(R.hipR, 'x', -0.4, 10); set(R.kneeL, 'x', 0.9, 10); set(R.kneeR, 'x', 0.75, 10);
        set(R.shoulderL, 'z', -1.0, 10); set(R.shoulderR, 'z', 1.0, 10); set(R.shoulderL, 'x', -0.4, 10); set(R.shoulderR, 'x', -0.4, 10);
        set(R.torso, 'x', 0.3, 10); set(R.head, 'x', 0.2, 10);
        this.hands = [1, 1];
      }
      return true;
    }
    if (g.abil.kind === 'glide' && p.vy < 2) {
      // Rex's glide: arms out like wings, legs trailing, a gentle banking sway
      const sway = Math.sin(T * 2.2) * 0.12 - p.vx * 0.02;
      R.spin.rotation.x = damp(R.spin.rotation.x, -0.42, 5, dt);
      R.spin.rotation.z = damp(R.spin.rotation.z, sway, 5, dt);
      set(R.torso, 'x', 0.15, 8); set(R.torso, 'y', 0, 8);
      set(R.shoulderL, 'z', -1.5 + Math.sin(T * 3) * 0.08, 8); set(R.shoulderR, 'z', 1.5 + Math.sin(T * 3) * 0.08, 8);
      set(R.shoulderL, 'x', 0.15, 8); set(R.shoulderR, 'x', 0.15, 8); set(R.elbowL, 'x', -0.12, 8); set(R.elbowR, 'x', -0.12, 8);
      set(R.hipL, 'x', 0.2, 8); set(R.hipR, 'x', 0.28, 8); set(R.kneeL, 'x', 0.3, 8); set(R.kneeR, 'x', 0.5, 8);
      set(R.ankleL, 'x', 0.5, 8); set(R.ankleR, 'x', 0.5, 8);
      set(R.head, 'x', -0.45, 8);
      this.chest.x = -0.2;
      this.hands = [1, 1];
      return true;
    }
    if (p.trick === 'grab' && g.hover > 0) {
      // on the board: tuck and grab the rail of the deck, the other arm out; the deck does its own trick
      const t = p.trickT;
      set(R.torso, 'x', 0.55, 12); set(R.torso, 'y', -0.2, 12);
      set(R.hipL, 'x', -1.15, 12); set(R.hipR, 'x', -0.9, 12); set(R.kneeL, 'x', 1.7, 12); set(R.kneeR, 'x', 1.55, 12);
      set(R.ankleL, 'x', -0.2, 12); set(R.ankleR, 'x', -0.2, 12);
      set(R.shoulderR, 'x', -0.55, 14); set(R.shoulderR, 'z', 0.25, 14); set(R.elbowR, 'x', -0.35, 14);
      set(R.shoulderL, 'z', -1.35 + Math.sin(t * 6) * 0.1, 10); set(R.shoulderL, 'x', -0.2, 10); set(R.elbowL, 'x', -0.3, 10);
      set(R.head, 'x', 0.25, 10);
      this.hands = [1, 2];
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ crash, the drone's grip, revive
  crashPose(R, set, dt) {
    const g = this.g, t = g.p.dead;
    this.hands = [1, 1];
    if (t < 0.14) {
      // the hit: thrown back, head whipping, arms flung up
      R.spin.rotation.x = damp(R.spin.rotation.x, 0.55, 18, dt);
      set(R.torso, 'x', -0.35, 25); set(R.head, 'x', -0.75, 25);
      set(R.shoulderL, 'x', -2.2, 25); set(R.shoulderR, 'x', -2.0, 25); set(R.shoulderL, 'z', -0.7, 25); set(R.shoulderR, 'z', 0.8, 25);
      set(R.elbowL, 'x', -0.3, 25); set(R.elbowR, 'x', -0.5, 25);
      set(R.hipL, 'x', -0.6, 20); set(R.hipR, 'x', 0.1, 20); set(R.kneeL, 'x', 0.7, 20); set(R.kneeR, 'x', 0.3, 20);
      this.chest.x = -0.35;
    } else {
      // ...and down on the back, limbs splayed, a dazed head roll
      R.spin.rotation.x = damp(R.spin.rotation.x, 1.38, 7, dt);
      R.spin.position.y = damp(R.spin.position.y, 0.36, 7, dt);
      set(R.torso, 'x', 0.1, 10); set(R.head, 'x', -0.1 + Math.sin(t * 7) * 0.15, 8); set(R.head, 'z', Math.sin(t * 5) * 0.25, 8);
      set(R.shoulderL, 'z', -1.7, 9); set(R.shoulderR, 'z', 1.55, 9); set(R.shoulderL, 'x', -0.3, 9); set(R.shoulderR, 'x', -0.5, 9);
      set(R.elbowL, 'x', -0.5, 9); set(R.elbowR, 'x', -0.9, 9);
      set(R.hipL, 'x', -1.0, 9); set(R.hipR, 'x', -0.45, 9); set(R.hipL, 'z', -0.2, 9); set(R.hipR, 'z', 0.25, 9);
      set(R.kneeL, 'x', 0.5, 9); set(R.kneeR, 'x', 1.1, 9);
      this.chest.x = 0.05;
    }
  }

  capturedPose(R, set, dt) {
    const g = this.g, T = g.time, p = g.p;
    const since = g.deathReason === 'caught' ? p.dead : p.dead - 0.55;
    R.spin.rotation.x = damp(R.spin.rotation.x, 0, 6, dt); R.spin.rotation.z = damp(R.spin.rotation.z, 0, 6, dt);
    R.spin.position.y = damp(R.spin.position.y, 0.85, 6, dt);
    // bursts of struggling between tired dangles, looking up at the drone
    const burst = since < 0.8 || (T % 2.6) < 1.1;
    const f = burst ? 1 : 0.25, sp = burst ? 16 : 5;
    set(R.shoulderL, 'z', -2.3 + Math.sin(T * sp) * 0.45 * f, 18); set(R.shoulderR, 'z', 2.3 + Math.sin(T * sp + 1) * 0.45 * f, 18);
    set(R.shoulderL, 'x', -0.3, 10); set(R.shoulderR, 'x', -0.3, 10);
    set(R.elbowL, 'x', -0.5 - Math.sin(T * sp * 0.5) * 0.4 * f, 16); set(R.elbowR, 'x', -0.5 - Math.sin(T * sp * 0.5 + 2) * 0.4 * f, 16);
    set(R.hipL, 'x', Math.sin(T * 12) * 0.6 * f, 20); set(R.hipR, 'x', -Math.sin(T * 12) * 0.6 * f, 20);
    set(R.kneeL, 'x', 0.5 + Math.max(0, Math.sin(T * 12)) * 0.6 * f, 14); set(R.kneeR, 'x', 0.5 + Math.max(0, -Math.sin(T * 12)) * 0.6 * f, 14);
    set(R.ankleL, 'x', 0.5, 8); set(R.ankleR, 'x', 0.5, 8);
    set(R.head, 'x', -0.55, 6); set(R.head, 'z', Math.sin(T * 3) * 0.12, 6);
    set(R.torso, 'x', -0.05, 8); set(R.torso, 'z', Math.sin(T * 2.4) * 0.08, 8);
    this.hands = [1, 1];
    this.chest.x = -0.12;
  }

  // the three seconds after a revive: dropped by the drone, shake it off, stretch, then a sprinter's crouch
  countdownPose(R, set, dt) {
    const g = this.g, T = g.time;
    if (!this.reviving) return false;
    const t = 3 - g.countdown;
    R.root.rotation.y = damp(R.root.rotation.y, 0, 8, dt);
    R.spin.rotation.set(0, 0, 0); R.spin.position.y = 0.85;
    const legs = (hl, hr, kl, kr) => {
      set(R.hipL, 'x', hl, 10); set(R.hipR, 'x', hr, 10); set(R.kneeL, 'x', kl, 10); set(R.kneeR, 'x', kr, 10);
      R.ankleL.rotation.x = -(R.hipL.rotation.x + R.kneeL.rotation.x); R.ankleR.rotation.x = -(R.hipR.rotation.x + R.kneeR.rotation.x);
    };
    set(R.hipL, 'z', -0.05, 8); set(R.hipR, 'z', 0.05, 8);
    if (t < 0.55) {
      R.hips.position.y = damp(R.hips.position.y, 0.5, 12, dt);
      legs(-1.2, -0.9, 2.0, 1.6);
      set(R.torso, 'x', 0.55, 10); set(R.head, 'x', 0.25, 10);
      set(R.shoulderL, 'x', -0.9, 10); set(R.shoulderR, 'x', -0.9, 10); set(R.shoulderL, 'z', -0.35, 10); set(R.shoulderR, 'z', 0.35, 10);
      set(R.elbowL, 'x', -0.3, 10); set(R.elbowR, 'x', -0.3, 10);
      this.hands = [1, 1];
    } else if (t < 1.4) {
      R.hips.position.y = damp(R.hips.position.y, 0.8, 6, dt);
      legs(0, 0, 0.05, 0.05);
      const k = (t - 0.55) / 0.85;
      set(R.torso, 'x', 0.05, 8);
      set(R.head, 'y', Math.sin(t * 22) * 0.45 * (1 - k), 25); set(R.head, 'x', 0, 8);
      // brushing dust off the left shoulder
      set(R.shoulderR, 'x', -1.25, 10); set(R.shoulderR, 'z', -0.45, 10); set(R.elbowR, 'x', -1.9 + Math.sin(t * 20) * 0.25, 22);
      set(R.shoulderL, 'x', 0, 8); set(R.shoulderL, 'z', -0.15, 8); set(R.elbowL, 'x', -0.2, 8);
      this.hands = [0, 1];
    } else if (t < 2.15) {
      R.hips.position.y = damp(R.hips.position.y, 0.82, 6, dt);
      legs(0, 0, 0, 0);
      set(R.shoulderL, 'z', -2.85, 8); set(R.shoulderR, 'z', 2.85, 8); set(R.shoulderL, 'x', 0, 8); set(R.shoulderR, 'x', 0, 8);
      set(R.elbowL, 'x', -0.4, 8); set(R.elbowR, 'x', -0.4, 8);
      set(R.torso, 'x', -0.15, 6); set(R.head, 'x', -0.35, 6); set(R.head, 'y', 0, 8);
      this.chest.x = -0.15;
      this.hands = [1, 1];
    } else {
      // set... ready... bouncing on the toes
      const b = Math.abs(Math.sin(T * 9)) * 0.025;
      R.hips.position.y = damp(R.hips.position.y, 0.66 + b, 14, dt);
      legs(-0.75, 0.35, 1.05, 0.55);
      set(R.torso, 'x', 0.55, 8); set(R.head, 'x', -0.35, 8); set(R.head, 'y', 0, 8);
      set(R.shoulderL, 'x', 0.55, 10); set(R.shoulderR, 'x', -0.75, 10); set(R.shoulderL, 'z', -0.15, 10); set(R.shoulderR, 'z', 0.15, 10);
      set(R.elbowL, 'x', -1.3, 10); set(R.elbowR, 'x', -1.45, 10);
      this.hands = [2, 2];
    }
    if (g.countdown <= 0.05) this.reviving = false;
    return true;
  }

  // pose targets layered over the base pose before it is applied (the frame's last word on those bones)
  overlay(R, set) {
    const g = this.g, p = g.p, T = g.time;
    const running = g.state === 'running';
    const magOn = running && (g.pw.magnet > 0 || g.abil.kind === 'express') && !this.jetActive() && !p.grind && p.roll <= 0 && g.hover <= 0 && !(this.gest && this.gest.kind === 'magnet');
    if (magOn && R.magnet) {
      // the magnet held out ahead
      set(R.shoulderR, 'x', -1.35 + Math.sin(T * 7) * 0.06, 14); set(R.shoulderR, 'z', 0.18, 14); set(R.elbowR, 'x', -0.4, 14);
      this.hands[1] = 2;
    }
  }

  // ------------------------------------------------------------------ after the base pose: gestures, spine, wrists, hands, props
  post(R, set, dt) {
    const g = this.g, p = g.p, T = g.time;
    // body accelerations, for the props that swing
    const vy = (p.y - this.py) / Math.max(dt, 1e-3); this.py = p.y;
    this.ay = clamp((vy - this.vy) / Math.max(dt, 1e-3), -300, 300); this.vy = vy;
    this.ax = clamp((p.vx - this.vx) / Math.max(dt, 1e-3), -300, 300); this.vx = p.vx;
    const running = g.state === 'running';
    const flying = this.jetActive() && running;

    // the gesture on top
    const G = this.gest;
    if (G) {
      G.t += dt;
      if (G.t >= G.dur || !(running || g.state === 'countdown')) this.gest = null;
      else this.gesture(R, set, dt, G, flying);
    }

    // a held magnet: arm out ahead, the field pulsing
    const magOn = running && (g.pw.magnet > 0 || g.abil.kind === 'express') && !flying && !p.grind && !(G && G.kind === 'magnet');
    if (R.magnet) {
      R.magnet.g.visible = !!(magOn || (G && G.kind === 'magnet' && G.t > 0.08));
      if (R.magnet.g.visible) {
        R.magnet.rings.forEach((r, i) => { const k = (T * 1.4 + i / 3) % 1; r.scale.setScalar(0.6 + k * 1.6); r.position.y = -0.09 - k * 0.12; r.material.opacity = 0.42 * (1 - k) * (1 - k); });
      }
    }

    // Spring Boots: coils under the shoes; squashed under a planted foot, stretched on the way up
    const springOn = (g.pw.spring > 0 || g.boardAbility() === 'jump') && g.hover <= 0 && (running || g.state === 'countdown');
    if (R.springs) {
      const duty = 0.36;
      R.springs.forEach((s, i) => {
        s.g.visible = springOn;
        if (!springOn) return;
        let k;
        if (p.grounded) { const u = ((p.gait || 0) + (i ? 0.5 : 0)) % 1; k = u < duty ? 0.55 + 0.25 * Math.abs(Math.sin(Math.PI * u / duty - Math.PI / 2)) : 1.0; }
        else k = p.vy > 4 ? 1.35 : 1.05;
        s.c.scale.y = damp(s.c.scale.y, k, 25, dt);
      });
      if (springOn && p.grounded) R.root.position.y += 0.1;
    }

    this.updatePack(R, dt);

    // the hover deck: kickflips and shove-its in the air, follows the tucked feet up
    if (R.deck.visible && g.hover > 0 && running) {
      if (!p.grounded) {
        const t = p.trickT;
        const k = smooth(clamp(t / 0.55, 0, 1));
        if (p.deckTrick === 'kickflip') R.deck.rotation.z = k * Math.PI * 2 * (p.sideDir || 1);
        else if (p.deckTrick === 'shuvit') R.deck.rotation.y = k * Math.PI;
        R.deck.position.y = damp(R.deck.position.y, 0.04 + clamp(R.kneeL.rotation.x - 0.6, 0, 1.2) * 0.32, 14, dt);
      } else {
        R.deck.rotation.y = damp(R.deck.rotation.y, 0, 20, dt);
        R.deck.position.y = damp(R.deck.position.y, 0.04 + Math.sin(T * 3) * 0.03, 20, dt);
      }
    } else if (R.deck) R.deck.rotation.y = 0;

    // upper spine: follows the torso a little, plus whatever the pose asked for; breathes
    if (R.chest) {
      const exert = running ? clamp(g.speed / 30, 0.3, 1) : 0.25;
      const breath = Math.sin(T * (2 + exert * 4)) * 0.012 * (1 + exert);
      const tx = this.chest.x + R.torso.rotation.x * 0.18 + breath;
      const ty = this.chest.y + R.torso.rotation.y * 0.6;
      const tz = this.chest.z + R.torso.rotation.z * 0.3;
      R.chest.rotation.x = damp(R.chest.rotation.x, tx, 10, dt);
      R.chest.rotation.y = damp(R.chest.rotation.y, ty, 10, dt);
      R.chest.rotation.z = damp(R.chest.rotation.z, tz, 10, dt);
    }
    this.chest.x = 0; this.chest.y = 0; this.chest.z = 0;

    // wrists: a loose flick with the arm swing, set by gestures otherwise
    if (R.wristL) {
      const wl = this.wrist ? this.wrist[0] : -0.12 + R.shoulderL.rotation.x * 0.12;
      const wr = this.wrist ? this.wrist[1] : -0.12 + R.shoulderR.rotation.x * 0.12;
      R.wristL.rotation.x = damp(R.wristL.rotation.x, wl, 14, dt);
      R.wristR.rotation.x = damp(R.wristR.rotation.x, wr, 14, dt);
      this.wrist = null;
    }

    // hand poses
    if (R.setHands) R.setHands(this.hands[0], this.hands[1]);
    this.hands = [0, 0];
    if (running && p.grounded && !p.grind && g.hover <= 0 && (g.pw.turbo > 0 || g.rush > 0 || g.speed > 31)) this.hands = [2, 2]; // next frame's default
  }

  // upper-body gestures (the legs keep running)
  gesture(R, set, dt, G, flying) {
    const g = this.g, t = G.t, w = env(t, G.dur), T = g.time;
    const L = (obj, ax, v) => { obj.rotation[ax] = lerp(obj.rotation[ax], v, w); };
    if (flying && G.kind !== 'lane') return;
    switch (G.kind) {
      case 'x2': // fist pump, twice
        L(R.shoulderR, 'z', 2.45); L(R.shoulderR, 'x', -0.35); L(R.elbowR, 'x', -1.0 - Math.max(0, Math.sin(t * 22)) * 0.6);
        L(R.head, 'x', -0.3); this.hands[1] = 2; this.chest.x = -0.1 * w;
        break;
      case 'magnet': // the magnet appears in the raised hand
        L(R.shoulderR, 'z', 2.4); L(R.shoulderR, 'x', -0.3); L(R.elbowR, 'x', -0.35); L(R.head, 'x', -0.35); L(R.head, 'y', -0.2);
        this.hands[1] = 2;
        break;
      case 'shield': { // arms crossed over the chest, then thrown open as the bubble forms
        const open = t > 0.28;
        L(R.shoulderL, 'x', open ? -0.3 : -1.35); L(R.shoulderR, 'x', open ? -0.3 : -1.35);
        L(R.shoulderL, 'z', open ? -1.45 : 0.55); L(R.shoulderR, 'z', open ? 1.45 : -0.55);
        L(R.elbowL, 'x', open ? -0.25 : -1.7); L(R.elbowR, 'x', open ? -0.25 : -1.7);
        this.hands = open ? [1, 1] : [2, 2];
        break;
      }
      case 'spring': // a look at the new boots, fists pumped down
        L(R.head, 'x', 0.55); L(R.shoulderL, 'x', 0.35); L(R.shoulderR, 'x', 0.35); L(R.elbowL, 'x', -1.2); L(R.elbowR, 'x', -1.2);
        L(R.shoulderL, 'z', -0.3); L(R.shoulderR, 'z', 0.3);
        this.hands = [2, 2];
        break;
      case 'turbo': // head down, lunge
        L(R.torso, 'x', 0.75); L(R.head, 'x', -0.2); L(R.shoulderL, 'x', 0.7); L(R.shoulderR, 'x', 0.7); L(R.elbowL, 'x', -0.5); L(R.elbowR, 'x', -0.5);
        this.hands = [2, 2];
        break;
      case 'slowmo': // the world slows: an open hand drifts out, the head turns to watch it
        L(R.shoulderR, 'x', -1.4); L(R.shoulderR, 'z', 0.35); L(R.elbowR, 'x', -0.25); L(R.head, 'y', -0.45); L(R.head, 'x', 0.05);
        this.hands[1] = 1; this.wrist = [0, -0.3 + Math.sin(t * 4) * 0.2];
        break;
      case 'star': // a Neon Star: both arms up in a V
        L(R.shoulderL, 'z', -2.5); L(R.shoulderR, 'z', 2.5); L(R.elbowL, 'x', -0.15); L(R.elbowR, 'x', -0.15); L(R.head, 'x', -0.35);
        this.hands = [2, 2];
        break;
      case 'lane': { // a glance and a flick of the outside arm toward the dodge
        const d = G.dir || 1;
        L(R.head, 'y', -d * 0.28);
        if (d > 0) L(R.shoulderL, 'z', -0.75); else L(R.shoulderR, 'z', 0.75);
        break;
      }
      case 'close': { // whoa: shoulders up, a look at what just went past
        const d = G.dir || 1;
        L(R.head, 'y', d * 0.65); L(R.head, 'x', 0.1);
        L(R.shoulderL, 'x', -0.9); L(R.shoulderR, 'x', -0.9); L(R.elbowL, 'x', -1.8); L(R.elbowR, 'x', -1.8);
        L(R.shoulderL, 'z', 0.25); L(R.shoulderR, 'z', -0.25);
        this.hands = [1, 1]; this.chest.x = 0.15 * w;
        break;
      }
      case 'shieldPop': // flinch behind the forearms as the bubble bursts
        L(R.shoulderL, 'x', -1.6); L(R.shoulderR, 'x', -1.6); L(R.elbowL, 'x', -2.1); L(R.elbowR, 'x', -2.1);
        L(R.shoulderL, 'z', 0.3); L(R.shoulderR, 'z', -0.3); L(R.head, 'x', 0.35); L(R.head, 'y', 0.4);
        this.hands = [2, 2]; this.chest.x = 0.2 * w;
        break;
      case 'stumble': { // trip: pitch forward, windmill, catch it, shake the head
        const k = t / G.dur;
        L(R.torso, 'x', k < 0.4 ? 0.85 : 0.0); this.chest.x = (k < 0.4 ? 0.2 : -0.15) * w;
        L(R.shoulderL, 'x', -1.4 + Math.sin(t * 26) * 1.2); L(R.shoulderR, 'x', -1.4 + Math.sin(t * 26 + Math.PI) * 1.2);
        L(R.shoulderL, 'z', -0.8); L(R.shoulderR, 'z', 0.8);
        L(R.head, 'y', k > 0.55 ? Math.sin(t * 30) * 0.35 : 0); L(R.head, 'x', k < 0.4 ? -0.4 : 0);
        this.hands = [1, 1];
        break;
      }
      case 'slam': { // hatch stomp: drop into a deep crouch, fist to the ground, spring back up
        const k = Math.sin(Math.PI * clamp(t / G.dur, 0, 1));
        R.hips.position.y = lerp(R.hips.position.y, 0.42, k);
        for (const [h, kn, an, a, b] of [[R.hipL, R.kneeL, R.ankleL, -1.45, 2.3], [R.hipR, R.kneeR, R.ankleR, -0.6, 1.9]]) {
          h.rotation.x = lerp(h.rotation.x, a, k); kn.rotation.x = lerp(kn.rotation.x, b, k); an.rotation.x = -(h.rotation.x + kn.rotation.x);
        }
        R.torso.rotation.x = lerp(R.torso.rotation.x, 0.8, k);
        R.shoulderR.rotation.x = lerp(R.shoulderR.rotation.x, -0.55, k); R.shoulderR.rotation.z = lerp(R.shoulderR.rotation.z, 0.2, k); R.elbowR.rotation.x = lerp(R.elbowR.rotation.x, -0.1, k);
        R.shoulderL.rotation.z = lerp(R.shoulderL.rotation.z, -1.3, k); R.shoulderL.rotation.x = lerp(R.shoulderL.rotation.x, 0.3, k);
        R.head.rotation.x = lerp(R.head.rotation.x, -0.4, k);
        this.hands = [1, 2];
        break;
      }
      case 'bigLand': { // a heavy landing: arms swing forward for balance
        const k = Math.sin(Math.PI * clamp(t / G.dur, 0, 1));
        R.shoulderL.rotation.x = lerp(R.shoulderL.rotation.x, -1.1, k); R.shoulderR.rotation.x = lerp(R.shoulderR.rotation.x, -1.1, k);
        R.shoulderL.rotation.z = lerp(R.shoulderL.rotation.z, -0.45, k); R.shoulderR.rotation.z = lerp(R.shoulderR.rotation.z, 0.45, k);
        R.elbowL.rotation.x = lerp(R.elbowL.rotation.x, -0.4, k); R.elbowR.rotation.x = lerp(R.elbowR.rotation.x, -0.4, k);
        R.torso.rotation.x = lerp(R.torso.rotation.x, 0.6, k);
        this.hands = [1, 1];
        break;
      }
      case 'hover': // stamp down onto the deck, arms out
        L(R.shoulderL, 'z', -1.3); L(R.shoulderR, 'z', 1.3); L(R.head, 'x', 0.45); this.hands = [1, 1];
        break;
      // ---- signature abilities
      case 'ab_zip': // Express: points the way, the magnet's in the other hand
        L(R.shoulderL, 'x', -1.55); L(R.shoulderL, 'z', -0.15); L(R.elbowL, 'x', -0.05); L(R.head, 'y', 0.1);
        this.hands[0] = 1;
        break;
      case 'ab_kiko': // drops onto the deck with a little hop
        L(R.shoulderL, 'z', -1.5); L(R.shoulderR, 'z', 1.5); L(R.head, 'x', 0.5); this.hands = [1, 1];
        break;
      case 'ab_nova': // knees up, fists pumping down
        L(R.shoulderL, 'x', 0.45); L(R.shoulderR, 'x', 0.45); L(R.elbowL, 'x', -1.4 - Math.sin(t * 24) * 0.3); L(R.elbowR, 'x', -1.4 - Math.sin(t * 24 + 1) * 0.3);
        L(R.head, 'x', -0.25); this.hands = [2, 2];
        break;
      case 'ab_rex': // throws the arms wide: ready to glide
        L(R.shoulderL, 'z', -1.6); L(R.shoulderR, 'z', 1.6); L(R.shoulderL, 'x', 0.2); L(R.shoulderR, 'x', 0.2); L(R.head, 'x', -0.4);
        this.hands = [1, 1]; this.chest.x = -0.25 * w;
        break;
      case 'ab_juno': { // a two-fisted shove straight ahead
        const k = clamp(t / 0.16, 0, 1);
        L(R.shoulderL, 'x', lerp(0.4, -1.55, k)); L(R.shoulderR, 'x', lerp(0.4, -1.55, k)); L(R.shoulderL, 'z', 0.12); L(R.shoulderR, 'z', -0.12);
        L(R.elbowL, 'x', lerp(-2.0, -0.05, k)); L(R.elbowR, 'x', lerp(-2.0, -0.05, k)); L(R.torso, 'x', 0.55);
        this.hands = [2, 2];
        break;
      }
      case 'ab_byte': { // arms cross into an X, then fling back: thrusters on
        const open = t > 0.25;
        L(R.shoulderL, 'x', open ? 0.9 : -1.3); L(R.shoulderR, 'x', open ? 0.9 : -1.3);
        L(R.shoulderL, 'z', open ? -0.3 : 0.6); L(R.shoulderR, 'z', open ? 0.3 : -0.6);
        L(R.elbowL, 'x', open ? -0.1 : -1.6); L(R.elbowR, 'x', open ? -0.1 : -1.6);
        L(R.head, 'x', open ? 0.25 : -0.2);
        this.hands = open ? [1, 1] : [2, 2];
        break;
      }
      case 'ab_mika': // pulls the goggles down, then a cool two-finger point
        if (t < 0.45) { L(R.shoulderR, 'x', -2.45); L(R.shoulderR, 'z', 0.25); L(R.elbowR, 'x', -2.15 + Math.min(1, t / 0.45) * 0.4); L(R.head, 'x', 0.15); this.hands[1] = 2; }
        else { L(R.shoulderR, 'x', -1.5); L(R.shoulderR, 'z', 0.35); L(R.elbowR, 'x', -0.15); this.hands[1] = 1; }
        break;
      case 'ab_pip': { // a full spin, arms out, grinning
        R.spin.rotation.y = smooth(clamp(t / G.dur, 0, 1)) * Math.PI * 2;
        L(R.shoulderL, 'z', -1.35); L(R.shoulderR, 'z', 1.35); this.hands = [1, 1];
        if (t + dt >= G.dur) R.spin.rotation.y = 0;
        break;
      }
    }
  }

  // springy follow-through for scarves, tails, bags, hair and ears
  secondary(R, dt) {
    const g = this.g, p = g.p;
    if (!R.wobble || !R.wobble.length) return;
    const running = g.state === 'running' ? Math.min(1, g.speed / 25) : 0;
    const stride = Math.sin((p.gait || 0) * Math.PI * 4) * running * (p.grounded ? 1 : 0);
    const bounce = Math.cos((p.gait || 0) * Math.PI * 4) * running * (p.grounded ? 1 : 0);
    const vy = this.vy, ay = this.ay, ax = this.ax;
    const step = Math.min(dt, 1 / 30);
    for (const w of R.wobble) {
      w.v = w.v || 0; w.a = w.a ?? w.base;
      let target, drive = 0;
      if (w.kind === 'swing') {
        // a bag on a strap: trails back a touch at speed, slaps with each step, swings out on lane changes
        target = w.base + (w.axis === 'x' ? running * 0.18 + clamp(-vy * 0.01, -0.3, 0.3) : clamp(-p.vx * 0.012, -0.35, 0.35));
        drive = w.axis === 'x' ? ay * 0.0025 + bounce * 6 : ax * 0.006 + stride * 3;
      } else if (w.kind === 'jiggle') {
        // hair and ears: stiff, small, quick
        target = w.base + (w.axis === 'x' ? running * 0.12 + clamp(-vy * 0.012, -0.35, 0.35) : clamp(-p.vx * 0.008, -0.2, 0.2));
        drive = w.axis === 'x' ? ay * 0.003 + bounce * 9 : ax * 0.005 + stride * 4;
      } else {
        // scarves and tails: rise when falling, drop on take-off, stream back with speed, bounce with each stride
        target = w.base + clamp(-vy * 0.03 + running * 0.4 + stride * 0.12, -0.8, 1.2) * w.amp * 0.6;
        drive = ay * 0.004;
      }
      for (let s = dt; s > 1e-6; s -= step) {
        const h = Math.min(step, s);
        const acc = -w.k * (w.a - target) - w.c * w.v + drive * w.amp;
        w.v += acc * h;
        w.a += w.v * h;
      }
      w.a = clamp(w.a, w.base - 1.2, w.base + 1.6);
      w.obj.rotation[w.axis] = w.a;
    }
  }
}
