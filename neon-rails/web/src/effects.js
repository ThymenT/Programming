import * as THREE from 'three';

// Sparks, dust and glints. All particles live in two instanced meshes (additive and normal blending),
// camera-facing quads drawn in one call each, instead of one sprite (and one draw call) per particle.
export class Particles {
  constructor(scene, tex, count = 140) {
    this.items = [];
    this.cap = count;
    const geo = new THREE.PlaneGeometry(1, 1);
    const make = (additive) => {
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: true });
      // per-particle fade: an instanced alpha multiplies the texture's alpha
      mat.onBeforeCompile = (sh) => {
        sh.vertexShader = 'attribute float aAlpha;\nvarying float vAlpha;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vAlpha = aAlpha;');
        sh.fragmentShader = 'varying float vAlpha;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.a *= vAlpha;');
      };
      const m = new THREE.InstancedMesh(geo, mat, count);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      m.instanceColor.setUsage(THREE.DynamicDrawUsage);
      const alpha = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
      alpha.setUsage(THREE.DynamicDrawUsage);
      m.geometry = geo.clone();
      m.geometry.setAttribute('aAlpha', alpha);
      m.count = 0;
      m.frustumCulled = false;
      m.renderOrder = 2;
      scene.add(m);
      return { m, alpha };
    };
    this.add = make(true);
    this.norm = make(false);
    for (let i = 0; i < count; i++) this.items.push({ x: 0, y: 0, z: 0, color: new THREE.Color(), life: 0, max: 1, vx: 0, vy: 0, vz: 0, size: 1, grav: 6, additive: true });
    this.i = 0;
    this._m = new THREE.Matrix4();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._q = new THREE.Quaternion();
  }

  emit(x, y, z, color, n = 6, spread = 3, size = 0.5, life = 0.5, opts = {}) {
    for (let k = 0; k < n; k++) {
      const p = this.items[this.i++ % this.items.length];
      p.x = x + (opts.jx || 0) * (Math.random() - 0.5); p.y = y; p.z = z + (opts.jz || 0) * (Math.random() - 0.5);
      p.color.setHex(color);
      p.additive = opts.additive !== false;
      p.vx = (Math.random() - 0.5) * spread;
      p.vy = (opts.up ?? 0.5) * spread + Math.random() * spread * (opts.upR ?? 1);
      p.vz = (Math.random() - 0.5) * spread + (opts.vz || 0);
      p.grav = opts.grav ?? 6;
      p.life = p.max = life * (0.6 + Math.random() * 0.6);
      p.size = size * (0.6 + Math.random() * 0.8);
    }
  }

  update(dt, camera) {
    if (camera) this._q.copy(camera.quaternion);
    let na = 0, nn = 0;
    const A = this.add, N = this.norm, M = this._m, P = this._p, S = this._s;
    for (const p of this.items) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) continue;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vy -= p.grav * dt;
      const t = p.life / p.max;
      const sc = p.size * (0.4 + (1 - t) * 0.9);
      M.compose(P.set(p.x, p.y, p.z), this._q, S.set(sc, sc, sc));
      const tgt = p.additive ? A : N, idx = p.additive ? na++ : nn++;
      tgt.m.setMatrixAt(idx, M);
      tgt.m.setColorAt(idx, p.color);
      tgt.alpha.array[idx] = Math.min(1, t * 1.5);
    }
    for (const [tgt, n] of [[A, na], [N, nn]]) {
      tgt.m.count = n;
      if (!n) continue;
      tgt.m.instanceMatrix.needsUpdate = true;
      tgt.m.instanceColor.needsUpdate = true;
      tgt.alpha.needsUpdate = true;
    }
  }
}

// Streaks rushing past the camera at high speed
export class SpeedLines {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const geo = new THREE.BoxGeometry(0.025, 0.025, 3.5);
    this.lines = [];
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(geo, this.mat);
      this.reset(m, true);
      this.group.add(m);
      this.lines.push(m);
    }
    this.level = 0;
  }
  reset(m, anywhere) {
    const side = Math.random() < 0.5 ? -1 : 1;
    m.position.set(side * (3 + Math.random() * 3.5), 0.3 + Math.random() * 5, anywhere ? -Math.random() * 50 : -50);
  }
  update(dt, speed, target, px, py) {
    this.level += (target - this.level) * Math.min(1, dt * 4);
    this.mat.opacity = this.level * 0.28;
    this.group.visible = this.level > 0.02;
    this.group.position.set(px * 0.8, py * 0.6, 0);
    if (!this.group.visible) return;
    for (const m of this.lines) {
      m.position.z += speed * 2.2 * dt;
      if (m.position.z > 12) this.reset(m, false);
    }
  }
}

// Stand-ins for THREE.Sprite that are drawn in batches: each (texture, blending) pair becomes one
// instanced mesh of camera-facing quads. A proxy has the parts of a Sprite the effects code uses
// (position, scale, visible, material.map/color/opacity/rotation/blending), so it's a drop-in swap,
// and dozens of motes, sparks and puffs cost one draw call per kind instead of one each.
export class SpriteBatcher {
  constructor(scene, cap = 160) {
    this.scene = scene; this.cap = cap;
    this.proxies = [];
    this.meshes = new Map();
    this.geo = new THREE.PlaneGeometry(1, 1);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._qz = new THREE.Quaternion(); this._s = new THREE.Vector3();
    this._z = new THREE.Vector3(0, 0, 1);
  }

  sprite({ map, color = 0xffffff, opacity = 1, blending = THREE.NormalBlending, fog = true } = {}) {
    const p = { position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1), visible: true, material: { map, color: new THREE.Color(color), opacity, rotation: 0, blending, fog, needsUpdate: false } };
    this.proxies.push(p);
    return p;
  }

  batch(map, blending, fog) {
    const key = `${map.uuid}|${blending}|${fog}`;
    let b = this.meshes.get(key);
    if (b) return b;
    const mat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending, fog });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute float aAlpha;\nvarying float vAlpha;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vAlpha = aAlpha;');
      sh.fragmentShader = 'varying float vAlpha;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.a *= vAlpha;');
    };
    const geo = this.geo.clone();
    const alpha = new THREE.InstancedBufferAttribute(new Float32Array(this.cap), 1);
    alpha.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aAlpha', alpha);
    const m = new THREE.InstancedMesh(geo, mat, this.cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, new THREE.Color());
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.count = 0;
    this.scene.add(m);
    b = { m, alpha, n: 0 };
    this.meshes.set(key, b);
    return b;
  }

  update(camera) {
    for (const b of this.meshes.values()) b.n = 0;
    const M = this._m;
    for (const p of this.proxies) {
      const mt = p.material;
      if (!p.visible || mt.opacity <= 0.002 || !mt.map) continue;
      const b = this.batch(mt.map, mt.blending, mt.fog);
      if (b.n >= this.cap) continue;
      const q = mt.rotation ? this._q.copy(camera.quaternion).multiply(this._qz.setFromAxisAngle(this._z, mt.rotation)) : camera.quaternion;
      M.compose(p.position, q, this._s.set(p.scale.x, p.scale.y, 1));
      b.m.setMatrixAt(b.n, M);
      b.m.setColorAt(b.n, mt.color);
      b.alpha.array[b.n] = Math.min(1, mt.opacity);
      b.n++;
    }
    for (const b of this.meshes.values()) {
      b.m.count = b.n;
      if (!b.n) continue;
      b.m.instanceMatrix.needsUpdate = true;
      b.m.instanceColor.needsUpdate = true;
      b.alpha.needsUpdate = true;
    }
  }
}

// One instanced mesh per (geometry, material) pair, filled every frame by whoever has copies to
// draw (template props, building shells, pooled detail meshes, train parts). Two sources drawing the
// same geometry with the same material share a single draw call.
export class DrawBatcher {
  constructor(parent, cap = 160) { this.parent = parent; this.cap = cap; this.groups = new Map(); }

  begin() { for (const g of this.groups.values()) g.n = 0; }

  push(geo, mat, matrix, color = null, cast = false, receive = false) {
    const key = geo.id * 100000 + mat.id + (color ? 0.5 : 0);
    let g = this.groups.get(key);
    if (!g) {
      const m = new THREE.InstancedMesh(geo, mat, this.cap);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (color) { m.setColorAt(0, color); m.instanceColor.setUsage(THREE.DynamicDrawUsage); }
      m.frustumCulled = false; m.count = 0; m.visible = false;
      m.castShadow = cast; m.receiveShadow = receive;
      this.parent.add(m);
      g = { m, n: 0 };
      this.groups.set(key, g);
    }
    if (g.n >= this.cap) return;
    g.m.setMatrixAt(g.n, matrix);
    if (color) g.m.setColorAt(g.n, color);
    g.n++;
  }

  end() {
    for (const g of this.groups.values()) {
      g.m.count = g.n;
      g.m.visible = g.n > 0;
      if (g.n) { g.m.instanceMatrix.needsUpdate = true; if (g.m.instanceColor) g.m.instanceColor.needsUpdate = true; }
    }
  }
}
