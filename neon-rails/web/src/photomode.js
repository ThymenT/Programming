import * as THREE from 'three';
import { snapRequest, snapCheck } from './snaps.js';

// Photo mode: the game freezes, the camera orbits the runner (drag to turn, pinch or the slider to
// zoom), you pick a face and a filter, and the shutter makes a picture you can save or share.
// Opens from the pause menu during a run and from the locker.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const $ = (id) => document.getElementById(id);

export const FILTERS = [
  { name: 'NONE', css: 'none' },
  { name: 'WARM', css: 'sepia(0.28) saturate(1.25) brightness(1.04) contrast(1.05)' },
  { name: 'NOIR', css: 'grayscale(1) contrast(1.35) brightness(0.95)' },
  { name: 'NEON', css: 'saturate(1.9) contrast(1.15) hue-rotate(-12deg)' },
  { name: 'DREAM', css: 'saturate(1.2) brightness(1.12) contrast(0.88) blur(0.4px)' },
  { name: 'COLD', css: 'saturate(0.8) hue-rotate(18deg) brightness(1.03) contrast(1.1)' },
];
const FACES = ['NEUTRAL', 'BLINK', 'HAPPY', 'OUCH', 'SCARED', 'FOCUSED'];

export class PhotoMode {
  constructor(game) {
    this.g = game;
    this.active = false;
    this.center = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0.2; this.dist = 3.5; this.roll = 0;
    this.filter = 0; this.face = 0;
    this.ptrs = new Map(); this.pinch0 = 0; this.dist0 = 0;
    this.wire();
  }

  wire() {
    const pad = $('photoPad');
    pad.addEventListener('pointerdown', (e) => { e.stopPropagation(); pad.setPointerCapture(e.pointerId); this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (this.ptrs.size === 2) { this.pinch0 = this.spread(); this.dist0 = this.dist; } });
    pad.addEventListener('pointermove', (e) => {
      e.stopPropagation();
      const p = this.ptrs.get(e.pointerId);
      if (!p) return;
      if (this.ptrs.size === 1) {
        this.yaw -= (e.clientX - p.x) * 0.008;
        this.pitch = clamp(this.pitch + (e.clientY - p.y) * 0.006, -0.35, 1.3);
      }
      p.x = e.clientX; p.y = e.clientY;
      if (this.ptrs.size === 2 && this.pinch0 > 0) { this.dist = clamp(this.dist0 * this.pinch0 / Math.max(10, this.spread()), 1.1, 9); $('photoZoom').value = String(this.dist); }
    });
    const up = (e) => { e.stopPropagation(); this.ptrs.delete(e.pointerId); this.pinch0 = 0; };
    pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
    pad.addEventListener('wheel', (e) => { this.dist = clamp(this.dist * (e.deltaY > 0 ? 1.1 : 0.9), 1.1, 9); $('photoZoom').value = String(this.dist); }, { passive: true });
    $('photoZoom').addEventListener('input', (e) => { this.dist = +e.target.value; });
    $('photoTilt').addEventListener('input', (e) => { this.roll = +e.target.value; });
    $('photoClose').addEventListener('click', () => this.close());
    $('photoFilter').addEventListener('click', () => { this.filter = (this.filter + 1) % FILTERS.length; this.applyFilter(); this.g.audio.play('click'); });
    $('photoFace').addEventListener('click', () => { this.face = (this.face + 1) % FACES.length; this.applyFace(); this.g.audio.play('click'); });
    $('photoShot').addEventListener('click', () => this.shoot());
  }

  spread() { const [a, b] = [...this.ptrs.values()]; return Math.hypot(a.x - b.x, a.y - b.y); }

  open() {
    const g = this.g, R = g.rig;
    if (this.active || !R) return;
    this.active = true;
    g.photo = this;
    R.root.updateMatrixWorld(true);
    R.hips.getWorldPosition(this.center); this.center.y += 0.15;
    // start where the game camera is
    const d = g.camera.position.clone().sub(this.center);
    this.dist = clamp(d.length(), 1.6, 7);
    this.yaw = Math.atan2(d.x, d.z);
    this.pitch = clamp(Math.asin(d.y / Math.max(0.01, d.length())), -0.35, 1.3);
    this.roll = 0; this.fov0 = g.camera.fov;
    $('photoZoom').value = String(this.dist); $('photoTilt').value = '0';
    this.face = g.faceCtl.cur > 0 ? g.faceCtl.cur : 0;
    this.applyFace(); this.applyFilter();
    this.req = snapRequest(); this._rk = null; this.updateReq();
    document.body.classList.add('photomode');
    $('photo').classList.remove('hidden');
    g.audio.play('click');
  }

  close() {
    if (!this.active) return;
    const g = this.g;
    this.active = false; g.photo = null;
    g.renderer.domElement.style.filter = '';
    g.camera.up.set(0, 1, 0);
    g.faceCtl.cur = -1;
    document.body.classList.remove('photomode');
    $('photo').classList.add('hidden');
    g.audio.play('click');
  }

  applyFilter() { const f = FILTERS[this.filter]; this.g.renderer.domElement.style.filter = f.css === 'none' ? '' : f.css; $('photoFilterName').textContent = f.name; this.updateReq(); }
  applyFace() { if (this.g.rig.setFace) this.g.rig.setFace(this.face); $('photoFaceName').textContent = FACES[this.face]; this.updateReq(); }

  // today's snap request, ticked off live as you line the shot up
  updateReq() {
    const el = $('photoReq');
    if (!el || !this.req) return;
    const g = this.g, done = g.save.snap && g.save.snap.day === this.req.day && g.save.snap.done;
    const res = snapCheck(g, this, this.req);
    const key = (done ? 'D' : '') + g.state + res.map((r) => (r.ok ? 1 : 0)).join('');
    if (key === this._rk) return;
    this._rk = key;
    el.className = done ? 'done' : res.every((r) => r.ok) ? 'ready' : '';
    el.innerHTML = `<small>TODAY'S SNAP${done ? ' · DONE ✓' : ''}</small><div>${res.map((r) => `<span class="${r.ok ? 'ok' : ''}">${r.ok ? '✓' : '○'} ${r.text}</span>`).join('')}</div>${g.state === 'menu' && !done ? '<em>Take it during a run: pause › PHOTO</em>' : ''}`;
  }

  // the camera, every frame while the photo mode is open
  camera(cam) {
    const c = this.center, cp = Math.cos(this.pitch);
    cam.position.set(c.x + Math.sin(this.yaw) * cp * this.dist, c.y + Math.sin(this.pitch) * this.dist, c.z + Math.cos(this.yaw) * cp * this.dist);
    cam.position.y = Math.max(0.15, cam.position.y);
    cam.up.set(Math.sin(this.roll) * Math.cos(this.yaw), Math.cos(this.roll), -Math.sin(this.roll) * Math.sin(this.yaw));
    cam.lookAt(c);
    cam.updateMatrixWorld();
    this.updateReq();
  }

  // draw a fresh frame and copy it, with the filter and a small mark, into a picture
  shoot() {
    const g = this.g, src = g.renderer.domElement;
    g.renderFrame();
    const w = src.width, h = src.height;
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const x = out.getContext('2d');
    const f = FILTERS[this.filter].css;
    if (f !== 'none') x.filter = f;
    x.drawImage(src, 0, 0);
    x.filter = 'none';
    const fs = Math.round(h * 0.022);
    x.font = `italic 800 ${fs}px sans-serif`; x.textAlign = 'right'; x.textBaseline = 'bottom';
    x.shadowColor = 'rgba(0,0,0,0.6)'; x.shadowBlur = fs * 0.4;
    x.fillStyle = 'rgba(255,255,255,0.85)';
    x.fillText('NEON RAILS', w - fs, h - fs);
    // flash
    const fl = $('photoFlash'); fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
    g.audio.play('coin');
    g.save.stats.photos = (g.save.stats.photos || 0) + 1;
    // today's snap request
    const req = this.req, sv = g.save;
    if (req && g.state !== 'menu' && !(sv.snap && sv.snap.day === req.day && sv.snap.done) && snapCheck(g, this, req).every((r) => r.ok)) {
      sv.snap = { day: req.day, done: true };
      sv.coins += 200;
      sv.stats.snaps = (sv.stats.snaps || 0) + 1;
      g.collectSticker();
      setTimeout(() => g.ui.toast('SNAP REQUEST DONE!', '+200 coins and a sticker', 'level'), 400);
      this._rk = null; this.updateReq();
    }
    g.ui.showPicture(out.toDataURL('image/jpeg', 0.92), `${g.spec.name} in Neon Rails`);
  }
}
