import * as THREE from 'three';

// The locker showcase: a lit turntable the runner stands on, and each runner's own acting.
// heroPose: the entrance when you browse to a runner (and their signature emote).
// idlePose: their own idle, mixed in with the shared ones.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const s = Math.sin;

export const HERO_T = { zip: 1.9, kiko: 1.7, nova: 1.9, rex: 2.0, juno: 2.0, byte: 2.2, mika: 1.8, pip: 1.9 };
export const SIGNATURE = { zip: 'VISOR', kiko: 'OLLIE', nova: 'HERO LAND', rex: 'SCARF', juno: 'SPECS', byte: 'BOOT UP', mika: 'SPIN', pip: 'POUNCE' };

export class Showcase {
  constructor(scene) {
    const g = this.root = new THREE.Group();
    g.visible = false;
    this.mats = [];
    const M = (m) => { this.mats.push(m); return m; };
    // the plate: dark brushed metal, a bevelled rim, a glowing groove ring and tick marks that turn
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.82, 0.06, 64), M(new THREE.MeshStandardMaterial({ color: 0x1a1d26, metalness: 0.85, roughness: 0.32 })));
    plate.position.y = -0.02; plate.receiveShadow = true;
    g.add(plate);
    const rimMat = M(new THREE.MeshBasicMaterial({ color: 0x3ff6ff, toneMapped: false }));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.012, 8, 96), rimMat);
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.012; g.add(rim);
    const groove = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.007, 6, 96), rimMat);
    groove.rotation.x = Math.PI / 2; groove.position.y = 0.012; g.add(groove);
    this.ticks = new THREE.Group(); g.add(this.ticks);
    const tick = new THREE.BoxGeometry(0.05, 0.006, 0.012);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(tick, rimMat);
      const a = (i / 24) * Math.PI * 2;
      m.position.set(Math.cos(a) * 0.68, 0.012, Math.sin(a) * 0.68); m.rotation.y = -a;
      this.ticks.add(m);
    }
    // a soft beam of light from above and a glow pool on the floor
    const beamMat = M(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { color: { value: new THREE.Color(0x3ff6ff) }, time: { value: 0 }, alpha: { value: 0 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'uniform vec3 color; uniform float time; uniform float alpha; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float edge = pow(abs(dot(vN, vV)), 1.5); float fall = pow(1.0 - vUv.y, 1.6); float stripe = 0.85 + 0.15*sin(vUv.x*60.0 + time*1.5); gl_FragColor = vec4(color * edge * fall * stripe * 0.22 * alpha, 1.0); }',
    }));
    this.beamMat = beamMat;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.8, 3.4, 48, 1, true), beamMat);
    beam.position.y = 1.7; g.add(beam);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(1.5, 48).rotateX(-Math.PI / 2), M(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { color: beamMat.uniforms.color, alpha: beamMat.uniforms.alpha },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 color; uniform float alpha; varying vec2 vUv; void main(){ float d = length(vUv - 0.5) * 2.0; float a = smoothstep(1.0, 0.5, d) * smoothstep(0.5, 0.56, d); gl_FragColor = vec4(color * a * 0.5 * alpha, 1.0); }',
    })));
    pool.position.y = -0.045; g.add(pool);
    // motes drifting up through the beam
    const n = 40, P = new Float32Array(n * 3);
    this.motes = [];
    for (let i = 0; i < n; i++) this.motes.push({ a: Math.random() * 6.28, r: 0.15 + Math.random() * 0.55, y: Math.random() * 3, v: 0.15 + Math.random() * 0.3 });
    const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(P, 3));
    this.moteMat = M(new THREE.PointsMaterial({ color: 0x3ff6ff, size: 0.035, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.points = new THREE.Points(mg, this.moteMat); this.points.frustumCulled = false; g.add(this.points);
    this.rimMat = rimMat;
    this.on = 0;
    scene.add(g);
  }

  update(dt, want, pos, color, time) {
    this.on = clamp(this.on + (want ? dt * 3 : -dt * 4), 0, 1);
    const g = this.root;
    g.visible = this.on > 0.001;
    if (!g.visible) return;
    g.position.set(pos.x, pos.y, pos.z);
    const k = smooth(this.on);
    g.scale.set(0.3 + 0.7 * k, 1, 0.3 + 0.7 * k);
    this.rimMat.color.set(color).multiplyScalar(0.6 + 0.4 * k + 0.25 * s(time * 3));
    this.beamMat.uniforms.color.value.set(color);
    this.beamMat.uniforms.alpha.value = k;
    this.beamMat.uniforms.time.value = time;
    this.moteMat.color.set(color); this.moteMat.opacity = 0.8 * k;
    this.ticks.rotation.y += dt * 0.4;
    const P = this.points.geometry.attributes.position;
    this.motes.forEach((m, i) => {
      m.y += m.v * dt; if (m.y > 3) m.y = 0;
      m.a += dt * 0.3;
      P.setXYZ(i, Math.cos(m.a) * m.r, m.y, Math.sin(m.a) * m.r);
    });
    P.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- the entrance / signature emote
// Returns false once it's over. `anim` takes hand poses (0 relaxed, 1 open, 2 fist) and wrist angles.
export function heroPose(id, R, set, t, anim) {
  const dur = HERO_T[id] || 1.8;
  if (t > dur) return false;
  const u = t / dur;
  const handR = (k) => { anim.hands = [anim.hands[0], k]; };
  switch (id) {
    case 'zip': { // taps the visor, then points down the line: let's go
      anim.hands = [0, t < 0.9 ? 1 : 2];
      if (t < 0.9) {
        set(R.shoulderR, 'z', 1.3, 12); set(R.shoulderR, 'x', -0.9, 12); set(R.elbowR, 'x', -2.3, 12);
        set(R.head, 'x', 0.1 + s(t * 20) * 0.03, 10); set(R.head, 'y', -0.15, 8);
      } else {
        set(R.shoulderR, 'x', -1.5, 14); set(R.shoulderR, 'z', 0.35, 14); set(R.elbowR, 'x', -0.1, 14);
        anim.hands = [0, 1];
        set(R.head, 'x', -0.08, 8); set(R.head, 'y', 0.1, 8); set(R.torso, 'x', 0.12, 8);
      }
      set(R.shoulderL, 'z', -0.55, 10); set(R.shoulderL, 'x', 0.15, 10); set(R.elbowL, 'x', -1.5, 10);
      return true;
    }
    case 'kiko': { // a little ollie on the spot, then a peace sign
      const hop = t > 0.25 && t < 0.85 ? s(((t - 0.25) / 0.6) * Math.PI) : 0;
      R.hips.position.y = 0.81 + hop * 0.38 - (t < 0.25 ? s((t / 0.25) * Math.PI) * 0.12 : 0);
      set(R.hipL, 'x', -1.1 * hop, 25); set(R.hipR, 'x', -0.7 * hop, 25); set(R.kneeL, 'x', 1.8 * hop, 25); set(R.kneeR, 'x', 1.4 * hop, 25);
      set(R.shoulderL, 'z', -1.1 * hop - 0.2, 18); set(R.shoulderR, 'z', 1.1 * hop + 0.2, 18);
      if (t > 0.95) { set(R.shoulderR, 'z', 2.3, 12); set(R.shoulderR, 'x', -0.4, 12); set(R.elbowR, 'x', -1.2, 12); handR(1); set(R.head, 'z', -0.18, 8); }
      return true;
    }
    case 'nova': { // drops in from a front flip into a hero landing, then rises
      if (t < 0.6) {
        const k = t / 0.6;
        R.spin.position.y = 0.85 + s(k * Math.PI) * 0.7; R.spin.rotation.x = -k * Math.PI * 2;
        set(R.kneeL, 'x', 1.9, 25); set(R.kneeR, 'x', 1.9, 25); set(R.hipL, 'x', -1.5, 25); set(R.hipR, 'x', -1.5, 25);
        anim.hands = [2, 2];
      } else {
        R.spin.rotation.x = 0; R.spin.position.y = 0.85;
        const rise = smooth((t - 1.2) / 0.6);
        R.hips.position.y = 0.81 - 0.38 * (1 - rise);
        set(R.hipL, 'x', -1.4 * (1 - rise), 16); set(R.kneeL, 'x', 2.3 * (1 - rise), 16);
        set(R.hipR, 'x', 0.3 * (1 - rise), 16); set(R.kneeR, 'x', 1.9 * (1 - rise), 16);
        set(R.torso, 'x', 0.6 * (1 - rise), 12);
        set(R.shoulderR, 'x', 0.35 * (1 - rise), 14); set(R.shoulderR, 'z', 0.35, 14); set(R.elbowR, 'x', -0.1, 14); // knuckles to the floor
        set(R.shoulderL, 'z', -1.3 * (1 - rise) - 0.2, 12); set(R.elbowL, 'x', -0.2, 12);
        set(R.head, 'x', -0.3 * (1 - rise), 10);
        anim.hands = [1, 2];
      }
      return true;
    }
    case 'rex': { // flicks the scarf over a shoulder, then a big shout with fists up
      if (t < 0.9) {
        set(R.shoulderR, 'z', 1.0, 14); set(R.shoulderR, 'x', -1.1, 14); set(R.elbowR, 'x', -1.8 + s(t * 7) * 0.5, 18);
        set(R.head, 'y', 0.3, 8); set(R.head, 'x', -0.15, 8);
        anim.hands = [0, 2];
      } else {
        const k = smooth((t - 0.9) / 0.25);
        set(R.shoulderL, 'z', -2.5 * k, 14); set(R.shoulderR, 'z', 2.5 * k, 14); set(R.elbowL, 'x', -1.2 * k, 14); set(R.elbowR, 'x', -1.2 * k, 14);
        set(R.head, 'x', -0.4 * k, 10); set(R.torso, 'x', -0.15 * k, 10);
        anim.hands = [2, 2];
        R.hips.position.y = 0.81 + s(Math.min(1, (t - 0.9) * 3) * Math.PI) * 0.06;
      }
      return true;
    }
    case 'juno': { // pushes the glasses up, then reads a map held in both hands
      if (t < 0.8) {
        set(R.shoulderR, 'z', 0.7, 12); set(R.shoulderR, 'x', -1.3, 12); set(R.elbowR, 'x', -2.4, 12);
        anim.hands = [0, 1]; set(R.head, 'x', 0.05 - (t > 0.45 ? 0.08 : 0), 10);
      } else {
        set(R.shoulderL, 'x', -0.9, 10); set(R.shoulderR, 'x', -0.9, 10); set(R.shoulderL, 'z', 0.25, 10); set(R.shoulderR, 'z', -0.25, 10);
        set(R.elbowL, 'x', -1.2, 10); set(R.elbowR, 'x', -1.2, 10);
        set(R.head, 'x', 0.35, 8); set(R.head, 'y', s(t * 2.4) * 0.25, 6);
        anim.hands = [1, 1];
      }
      return true;
    }
    case 'byte': { // boot-up: slumped and off, a jolt, then a head scan in little robotic steps
      if (t < 0.7) {
        set(R.torso, 'x', 0.55, 10); set(R.head, 'x', 0.5, 10);
        set(R.shoulderL, 'z', -0.05, 10); set(R.shoulderR, 'z', 0.05, 10); set(R.elbowL, 'x', 0, 10); set(R.elbowR, 'x', 0, 10);
        R.hips.position.y = 0.76; set(R.kneeL, 'x', 0.3, 10); set(R.kneeR, 'x', 0.3, 10);
      } else {
        const step = Math.floor((t - 0.9) * 5);
        set(R.torso, 'x', 0, 30); set(R.head, 'x', 0, 30); R.hips.position.y = 0.81;
        set(R.kneeL, 'x', 0, 30); set(R.kneeR, 'x', 0, 30);
        set(R.head, 'y', t < 0.9 ? 0 : [0.4, 0.4, 0, -0.4, -0.4, 0, 0][clamp(step, 0, 6)], 40);
        set(R.shoulderL, 'z', -0.3, 30); set(R.shoulderR, 'z', 0.3, 30); set(R.elbowL, 'x', -1.57, 30); set(R.elbowR, 'x', -1.57, 30);
        anim.hands = [2, 2];
      }
      return true;
    }
    case 'mika': { // a full spin on the spot, arms out, finishing with a bow
      if (t < 1.1) {
        const k = smooth(t / 1.1);
        R.hips.rotation.y = k * Math.PI * 2;
        set(R.shoulderL, 'z', -1.5, 12); set(R.shoulderR, 'z', 1.5, 12); set(R.elbowL, 'x', -0.1, 12); set(R.elbowR, 'x', -0.1, 12);
        set(R.hipR, 'x', -0.4, 12); set(R.kneeR, 'x', 0.9, 12);
        anim.hands = [1, 1];
      } else {
        R.hips.rotation.y = 0;
        set(R.torso, 'x', 0.45, 8); set(R.head, 'x', 0.2, 8);
        set(R.shoulderR, 'x', -1.0, 10); set(R.shoulderR, 'z', -0.2, 10); set(R.elbowR, 'x', -1.6, 10);
        set(R.shoulderL, 'z', -1.0, 10); set(R.shoulderL, 'x', 0.5, 10);
      }
      return true;
    }
    case 'pip': { // crouches like a fox, wiggles, pounces
      if (t < 0.9) {
        R.hips.position.y = 0.52 + s(t * 18) * 0.01;
        set(R.hipL, 'x', -1.3, 14); set(R.hipR, 'x', -1.3, 14); set(R.kneeL, 'x', 2.2, 14); set(R.kneeR, 'x', 2.2, 14);
        set(R.torso, 'x', 0.7, 10); set(R.head, 'x', -0.6, 10); R.hips.rotation.y = s(t * 18) * 0.12;
        set(R.shoulderL, 'x', -0.7, 12); set(R.shoulderR, 'x', -0.7, 12); set(R.elbowL, 'x', -1.6, 12); set(R.elbowR, 'x', -1.6, 12);
        anim.hands = [2, 2];
      } else {
        R.hips.rotation.y = 0;
        const k = clamp((t - 0.9) / 0.55, 0, 1), arc = s(k * Math.PI);
        R.hips.position.y = 0.81 + arc * 0.5;
        set(R.hipL, 'x', -0.5 * arc, 22); set(R.hipR, 'x', 0.4 * arc, 22); set(R.kneeL, 'x', 0.9 * arc, 22); set(R.kneeR, 'x', 0.6 * arc, 22);
        set(R.torso, 'x', 0.2 * arc, 12); set(R.head, 'x', -0.1, 10);
        set(R.shoulderL, 'x', -2.2 * arc, 18); set(R.shoulderR, 'x', -2.2 * arc, 18); set(R.elbowL, 'x', -0.6, 18); set(R.elbowR, 'x', -0.6, 18);
        anim.hands = [1, 1];
      }
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------- each runner's own idle
// `at` is the time into the act (it plays from 0.4 to 3.2 s).
export function idlePose(id, R, set, at, anim, time) {
  switch (id) {
    case 'zip': // checks the delivery time on his watch
      set(R.shoulderL, 'x', -1.3, 8); set(R.shoulderL, 'z', 0.5, 8); set(R.elbowL, 'x', -1.6, 8); set(R.head, 'x', 0.35, 6); set(R.head, 'y', 0.25, 6);
      anim.hands = [1, 0]; return;
    case 'kiko': // a heel bounce, hands in the hoodie pocket
      R.hips.position.y = 0.81 + Math.abs(s(time * 5)) * 0.025;
      set(R.shoulderL, 'x', -0.3, 8); set(R.shoulderR, 'x', -0.3, 8); set(R.shoulderL, 'z', 0.2, 8); set(R.shoulderR, 'z', -0.2, 8); set(R.elbowL, 'x', -1.4, 8); set(R.elbowR, 'x', -1.4, 8);
      set(R.head, 'z', s(time * 2.5) * 0.1, 6); return;
    case 'nova': // a quad stretch, holding one foot behind
      set(R.hipL, 'x', 0.35, 8); set(R.kneeL, 'x', 2.4, 8); set(R.shoulderL, 'x', 0.7, 8); set(R.elbowL, 'x', -0.3, 8);
      set(R.shoulderR, 'z', 1.2, 8); set(R.elbowR, 'x', -0.2, 8); anim.hands = [2, 1]; return;
    case 'rex': // straightens the scarf with both hands
      set(R.shoulderL, 'x', -0.9, 8); set(R.shoulderR, 'x', -0.9, 8); set(R.shoulderL, 'z', 0.5, 8); set(R.shoulderR, 'z', -0.5, 8);
      set(R.elbowL, 'x', -2.2 + s(time * 6) * 0.15, 12); set(R.elbowR, 'x', -2.2 - s(time * 6) * 0.15, 12); set(R.head, 'x', -0.15, 6);
      anim.hands = [2, 2]; return;
    case 'juno': // shades the eyes and scans the skyline
      set(R.shoulderR, 'z', 1.0, 8); set(R.shoulderR, 'x', -1.2, 8); set(R.elbowR, 'x', -2.0, 8);
      set(R.head, 'y', s(time * 0.9) * 0.45, 4); set(R.head, 'x', -0.1, 6); anim.hands = [0, 1]; return;
    case 'byte': // head ticks round in steps, a little arm-wave routine
      set(R.head, 'y', Math.round(s(time * 1.2) * 3) * 0.15, 40);
      set(R.shoulderL, 'z', -0.9 - Math.round(s(time * 4) * 2) * 0.3, 30); set(R.elbowL, 'x', -1.2, 30); anim.hands = [1, 0]; return;
    case 'mika': // arm windmills to warm up
      set(R.shoulderL, 'x', -(time * 6 % 6.283), 30); set(R.shoulderR, 'x', -((time * 6 + 3.14) % 6.283), 30); set(R.elbowL, 'x', -0.1, 10); set(R.elbowR, 'x', -0.1, 10); return;
    case 'pip': // scratches behind an ear, head tilted
      set(R.shoulderR, 'z', 2.2, 8); set(R.shoulderR, 'x', -0.4, 8); set(R.elbowR, 'x', -1.7 + s(time * 16) * 0.2, 20);
      set(R.head, 'z', -0.25, 6); set(R.head, 'y', -0.1, 6); anim.hands = [0, 2]; return;
  }
}
