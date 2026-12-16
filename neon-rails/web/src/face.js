import * as THREE from 'three';
import { laneX } from './world.js';

// The runner's face: which expression it wears and where its eyes look.
// Expressions: 0 neutral, 1 blink, 2 happy, 3 ouch, 4 scared, 5 determined.
// Short events (a grin after a close call, "ouch" on a stumble) sit on top of a mood that follows
// the run: determined at speed or in a boss chase, scared right before a hit or in the drone's grip.
// The eyes pick a target (the next obstacle in your lane, a coin, the drone, the camera in the menu),
// jump to it in quick saccades with a little jitter, and blink now and then (and on big eye jumps).

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export class Face {
  constructor(game) {
    this.g = game;
    this.ev = { k: 0, t: 0 };
    this.blinkT = 2; this.cur = -1;
    this.yaw = 0; this.pitch = 0; this.ty = 0; this.tp = 0;
    this.pickT = 0; this.jitT = 0; this.jy = 0; this.jp = 0;
    this.glance = null;           // { yaw, pitch, t }: a look away in the menu
    this.target = new THREE.Vector3(); this._v = new THREE.Vector3();
  }

  event(k, t) {
    // a stronger feeling isn't overwritten by a weaker one that arrives just after it
    const rank = [0, 0, 1, 2, 3, 1];
    if (this.ev.t > 0.15 && rank[this.ev.k] > rank[k]) return;
    this.ev = { k, t };
  }

  mood() {
    const g = this.g, p = g.p, st = g.state;
    if (st === 'dying' || st === 'gameover') return g.isCaptured() ? 4 : 3;
    if (st === 'countdown') return 5;
    if (st !== 'running') return g.emote && g.emote.kind === 'cheer' ? 2 : 0;
    if (this.danger()) return 4;
    if (g.boss && g.boss.active) return 5;
    if (g.pw.turbo > 0 || g.rush > 0 || g.headstart > 0 || g.pw.jetpack > 0 || g.speed > 30) return 5;
    if (p.chase > 0.5) return 4;
    return 0;
  }

  // an obstacle in your lane about to hit, with nothing to save you
  danger() {
    const g = this.g, p = g.p;
    if (p.invuln > 0 || g.pw.shield > 0 || g.pw.jetpack > 0 || g.headstart > 0 || g.hover > 0) return false;
    const win = Math.max(2, g.speed * 0.32);
    for (const o of g.world.obs) {
      if (o.dead || o.lane !== p.lane || o.kind === 'rail') continue;
      const s = g.world.solid(o);
      if (!s) continue;
      const ahead = o.front - g.dist;
      if (ahead > 0.3 && ahead < win && p.y < s[1] - s[3] && p.y + (p.roll > 0 ? 0.9 : 1.7) > s[0]) return true;
    }
    return false;
  }

  // where to look, in world space
  pickTarget() {
    const g = this.g, p = g.p, st = g.state, T = this.target;
    if (st === 'dying' || st === 'gameover') { T.copy(g.drone.root.position); return; }
    if (st === 'running' || st === 'countdown') {
      if (g.boss && g.boss.active && g.boss.lookT > 0) { T.copy(g.boss.root.position); return; }
      if (g.pw.jetpack > 0 || g.headstart > 0) { T.set(p.x, 0.4, -12); return; }
      let best = null, bd = 1e9;
      for (const o of g.world.obs) {
        if (o.dead || o.kind === 'rail' || Math.abs(o.lane - p.lane) > 0) continue;
        const a = o.front - g.dist;
        if (a > 2.5 && a < 32 && a < bd) { bd = a; best = o; }
      }
      if (best) { T.set(laneX(best.lane), 1.0, -bd); return; }
      let cb = null, cd = 1e9;
      for (const c of g.world.coins) {
        const a = c.d - g.dist;
        if (a > 3 && a < 18 && Math.abs(c.x - p.x) < 1.6 && a < cd) { cd = a; cb = c; }
      }
      if (cb) { T.set(cb.x, cb.y, -cd); return; }
      T.set(laneX(p.lane), 1.3, -16);
      return;
    }
    // menu, intro, the locker: look at the viewer
    T.copy(g.camera.position);
  }

  update(dt) {
    const g = this.g, R = g.rig;
    if (!R || !R.setFace) return;
    // ---- expression
    this.ev.t -= dt;
    let k = this.ev.t > 0 ? this.ev.k : this.mood();
    this.blinkT -= dt;
    if ((k === 0 || k === 5) && this.blinkT < 0.13) k = 1;
    if (this.blinkT < 0) this.blinkT = 2.2 + Math.random() * 3;
    if (k !== this.cur) { this.cur = k; R.setFace(k); }
    // ---- eyes
    if (!R.setLook || !R.hasEyes || !R.head) return;
    this.pickT -= dt; this.jitT -= dt;
    if (this.pickT <= 0) {
      this.pickT = g.state === 'running' ? 0.12 : 0.25;
      this.pickTarget();
      const v = this._v.copy(this.target);
      R.head.worldToLocal(v);
      let yaw = Math.atan2(v.x, Math.max(0.05, v.z)), pitch = Math.atan2(v.y - 0.27, Math.hypot(v.x, v.z));
      if (v.z < 0) yaw = Math.sign(v.x || 1) * 0.4;
      // in the menu: now and then a glance away, then back to you
      if (g.state === 'menu') {
        if (this.glance) { this.glance.t -= this.pickT; if (this.glance.t <= 0) this.glance = null; }
        else if (Math.random() < 0.035) this.glance = { yaw: (Math.random() - 0.5) * 0.8, pitch: (Math.random() - 0.4) * 0.35, t: 0.6 + Math.random() * 0.9 };
        if (this.glance) { yaw = this.glance.yaw; pitch = this.glance.pitch; }
      }
      yaw = clamp(yaw, -0.4, 0.4); pitch = clamp(pitch, -0.28, 0.2);
      // a big jump of the eyes comes with a blink, like people do
      if (Math.abs(yaw - this.ty) > 0.3 && this.blinkT > 0.4 && this.cur !== 1) this.blinkT = 0.12;
      this.ty = yaw; this.tp = pitch;
    }
    if (this.jitT <= 0) {
      this.jitT = 0.35 + Math.random() * 0.9;
      this.jy = (Math.random() - 0.5) * 0.06; this.jp = (Math.random() - 0.5) * 0.04;
    }
    // saccades: fast, then still
    this.yaw = damp(this.yaw, this.ty + this.jy, 32, dt);
    this.pitch = damp(this.pitch, this.tp + this.jp, 32, dt);
    R.setLook(this.yaw, this.pitch);
  }
}
