import * as THREE from 'three';

// Being up high: the higher the deck you run on, the more the air shows it. Soft cloud wisps drift past
// beside the walkway (and, on the cloud run, below it, so you look down onto them), thin wind streaks
// whip by, and game.js widens the camera a little and lets wind into the sound.
// `alt` is 0 on the track, about 0.15 on a first-level skyway and 1 on the cloud run's top walkways.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rand = (a, b) => a + Math.random() * (b - a);

// a soft cumulus puff: overlapping round blobs, lit from the top
function puffTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const x = c.getContext('2d');
  const blobs = [[128, 78, 52], [82, 84, 38], [176, 86, 40], [108, 60, 40], [152, 58, 36], [50, 94, 24], [208, 96, 24]];
  for (const [bx, by, r] of blobs) {
    const g = x.createRadialGradient(bx, by - r * 0.25, r * 0.1, bx, by, r);
    g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.6, 'rgba(240,246,255,0.7)'); g.addColorStop(1, 'rgba(225,235,250,0)');
    x.fillStyle = g; x.beginPath(); x.arc(bx, by, r, 0, 7); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class SkyFeel {
  constructor(scene) {
    this.alt = 0;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    const tex = puffTexture();
    this.wisps = [];
    for (let i = 0; i < 14; i++) {
      const m = new THREE.SpriteMaterial({ map: tex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: true });
      const s = new THREE.Sprite(m);
      this.group.add(s);
      this.wisps.push({ s, below: i >= 8 });
      this.place(this.wisps[i], true);
    }
    this.streakMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const sg = new THREE.BoxGeometry(0.018, 0.018, 5);
    this.streaks = [];
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(sg, this.streakMat);
      this.group.add(m);
      this.streaks.push(m);
      this.placeStreak(m, true);
    }
  }

  // wisps beside the walkway, or (the `below` ones) under it when you're high enough to look down on them
  place(w, anywhere) {
    const side = Math.random() < 0.5 ? -1 : 1;
    w.side = side;
    w.x = side * rand(6, 22);
    w.dy = w.below ? -rand(5, 11) : rand(-2.5, 3.5);
    if (w.below) w.x = rand(-14, 14);
    w.z = anywhere ? -rand(5, 140) : -rand(120, 160);
    w.size = w.below ? rand(14, 26) : rand(7, 15);
    w.a = rand(0.35, 0.8);
    w.drift = rand(-0.6, 0.6);
  }
  placeStreak(m, anywhere) {
    const side = Math.random() < 0.5 ? -1 : 1;
    m.userData.dy = rand(-1.5, 4);
    m.userData.x = side * rand(1.8, 6);
    m.position.z = anywhere ? -rand(0, 60) : -rand(55, 70);
  }

  // alt: 0..1 (see above); y: the floor you run on; speed: the run speed; dt: frame time
  update(dt, alt, px, y, speed, reduced) {
    this.alt += (alt - this.alt) * Math.min(1, dt * 1.5);
    const a = this.alt;
    this.group.visible = a > 0.03;
    if (!this.group.visible) return;
    for (const w of this.wisps) {
      w.z += (speed * 0.9 + 1) * dt;
      w.x += w.drift * dt;
      if (w.z > 14) this.place(w, false);
      // the ones below only show once you're well up; the side ones fade in near and far
      const vis = w.below ? clamp((a - 0.45) * 2.5, 0, 1) : clamp(a * 1.6, 0, 1);
      const near = clamp((-w.z - 4) / 18, 0, 1) * clamp((160 + w.z) / 40, 0, 1);
      w.s.material.opacity = w.a * vis * near * 0.85;
      w.s.position.set(px * 0.5 + w.x, y + w.dy, w.z);
      w.s.scale.set(w.size, w.size * 0.5, 1);
    }
    this.streakMat.opacity = reduced ? 0 : clamp(a * 1.4, 0, 1) * 0.22;
    for (const m of this.streaks) {
      m.position.z += (speed * 1.8 + 14) * dt;
      if (m.position.z > 10) this.placeStreak(m, false);
      m.position.x = px + m.userData.x;
      m.position.y = y + m.userData.dy;
    }
  }
}
