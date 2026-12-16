import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Gear the runners put on during a run, built from scratch in code: the jetpack (twin tanks, gimballed
// nozzles, fold-out fins, harness, status lights, live flames), the coils of the Spring Boots and the
// horseshoe magnet. Everything is real geometry; the game animates it (see anim.js).

const std = (color, rough = 0.5, metal = 0.1) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });

// a flame: soft cone, hot white core, flickering noise, fading to nothing at the tip
function flameMaterial(hot, mid) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { time: { value: 0 }, power: { value: 1 }, hot: { value: new THREE.Color(hot) }, mid: { value: new THREE.Color(mid) } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float time; uniform float power; uniform vec3 hot; uniform vec3 mid; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        float along = vUv.y;                             // 0 at the nozzle, 1 at the tip
        float edge = pow(abs(dot(vN, vV)), 1.4);         // soft at the silhouette
        float flick = n(vec2(vUv.x * 6.0, along * 5.0 - time * 14.0)) * 0.6 + n(vec2(vUv.x * 13.0, along * 11.0 - time * 23.0)) * 0.4;
        float body = smoothstep(1.0, 0.15, along + (flick - 0.5) * 0.45);
        vec3 c = mix(hot, mid, smoothstep(0.0, 0.55, along));
        float a = body * edge * power * (0.75 + flick * 0.5);
        gl_FragColor = vec4(c * a * 1.6, a);
      }`,
  });
}

// the jetpack, built to sit on the chest bone (or the torso bone of a code-built runner: yOff)
export function buildJetpack(glow, { mats, geos }, yOff = 0) {
  const G = (g) => { geos.push(g); return g; };
  const M = (m) => { mats.push(m); return m; };
  const root = new THREE.Group();
  root.position.y = yOff;
  const pack = new THREE.Group(); root.add(pack);            // everything that pops in and out
  const metal = M(std(0xdde3ea, 0.25, 0.85));
  const darkMetal = M(std(0x2a2f3a, 0.4, 0.7));
  const plate = M(std(0x343a48, 0.55, 0.4));
  const orange = M(std(0xff8a1a, 0.45, 0.2));
  const webbing = M(std(0x1c2030, 0.85, 0.0));
  const glowMat = M(new THREE.MeshBasicMaterial({ color: glow, toneMapped: false }));
  const hotMat = M(new THREE.MeshBasicMaterial({ color: 0xffb04a, toneMapped: false }));
  const lightMat = M(new THREE.MeshBasicMaterial({ color: glow, toneMapped: false }));
  const add = (geo, mat, p, r) => { const m = new THREE.Mesh(G(geo), mat); if (p) m.position.set(...p); if (r) m.rotation.set(...r); m.castShadow = true; pack.add(m); return m; };

  // backplate with a raised spine and rivets
  add(new RoundedBoxGeometry(0.34, 0.44, 0.06, 3, 0.025), plate, [0, 0.02, -0.215]);
  add(new RoundedBoxGeometry(0.07, 0.4, 0.03, 2, 0.012), darkMetal, [0, 0.02, -0.25]);
  for (const x of [-0.14, 0.14]) for (const y of [-0.17, 0.21]) add(new THREE.SphereGeometry(0.011, 8, 6), metal, [x, y, -0.247]);

  // twin tanks: lathed capsule bodies, dark bands, a glowing stripe, valves and a gauge on top
  const tankProfile = [];
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; tankProfile.push(new THREE.Vector2(Math.sin(a) * 0.095, -0.2 - Math.cos(a) * 0.05)); }
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; tankProfile.push(new THREE.Vector2(Math.cos(a) * 0.095, 0.2 + Math.sin(a) * 0.06)); }
  const tankGeo = G(new THREE.LatheGeometry(tankProfile, 28));
  const nozzles = [], fins = [], flames = [], lights = [];
  for (const s of [-1, 1]) {
    const x = s * 0.13;
    const t = new THREE.Mesh(tankGeo, metal); t.position.set(x, 0.04, -0.3); t.castShadow = true; pack.add(t);
    for (const y of [-0.1, 0.17]) add(new THREE.TorusGeometry(0.096, 0.011, 8, 28), darkMetal, [x, 0.04 + y, -0.3], [Math.PI / 2, 0, 0]);
    add(new THREE.TorusGeometry(0.097, 0.008, 6, 28), glowMat, [x, 0.07, -0.3], [Math.PI / 2, 0, 0]);
    add(new THREE.CylinderGeometry(0.022, 0.026, 0.04, 12), darkMetal, [x, 0.33, -0.3]);
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 14), orange, [x, 0.355, -0.3]);
    // gauge facing outwards
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.014, 16), darkMetal, [x + s * 0.09, 0.16, -0.3], [0, 0, Math.PI / 2]);
    add(new THREE.CircleGeometry(0.024, 16), lightMat, [x + s * 0.098, 0.16, -0.3], [0, s * Math.PI / 2, 0]);
    // the nozzle: a bell on a gimbal, glowing ring inside, a flame hanging off it
    const nz = new THREE.Group(); nz.position.set(x, -0.215, -0.3); pack.add(nz);
    const bell = [];
    for (let i = 0; i <= 10; i++) { const u = i / 10; bell.push(new THREE.Vector2(0.045 + 0.045 * u * u, -u * 0.12)); }
    const b = new THREE.Mesh(G(new THREE.LatheGeometry(bell, 24)), M(new THREE.MeshStandardMaterial({ color: 0x3a3f4a, roughness: 0.35, metalness: 0.8, side: THREE.DoubleSide }))); b.castShadow = true; nz.add(b);
    const ring = new THREE.Mesh(G(new THREE.TorusGeometry(0.07, 0.009, 6, 24)), hotMat); ring.rotation.x = Math.PI / 2; ring.position.y = -0.09; nz.add(ring);
    const glowDisc = new THREE.Mesh(G(new THREE.CircleGeometry(0.07, 20)), hotMat); glowDisc.rotation.x = Math.PI / 2; glowDisc.position.y = -0.06; nz.add(glowDisc);
    const fl = new THREE.Group(); fl.position.y = -0.11; nz.add(fl);
    // cones flipped tip-down, wide end at the nozzle
    const outer = new THREE.Mesh(G(new THREE.ConeGeometry(0.075, 0.75, 18, 6, true).rotateX(Math.PI).translate(0, -0.375, 0)), M(flameMaterial(0xffe2a0, 0xff5a1a)));
    const core = new THREE.Mesh(G(new THREE.ConeGeometry(0.04, 0.34, 14, 4, true).rotateX(Math.PI).translate(0, -0.17, 0)), M(flameMaterial(0xffffff, 0xffc060)));
    fl.add(outer, core);
    flames.push(fl);
    nozzles.push(nz);
    // fins hinge at the outer edge of each tank and swing out when the pack fires
    const hinge = new THREE.Group(); hinge.position.set(x + s * 0.09, 0.12, -0.3); pack.add(hinge);
    const shape = new THREE.Shape();
    shape.moveTo(0, 0); shape.lineTo(0.13, -0.05); shape.lineTo(0.16, -0.22); shape.lineTo(0.03, -0.3); shape.lineTo(0, -0.26); shape.closePath();
    const fg = G(new THREE.ExtrudeGeometry(shape, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 }));
    fg.translate(0, 0, -0.007);
    const fin = new THREE.Mesh(fg, orange); fin.scale.x = s; fin.castShadow = true; hinge.add(fin);
    const tip = new THREE.Mesh(G(new THREE.BoxGeometry(0.035, 0.08, 0.02)), glowMat); tip.position.set(s * 0.14, -0.2, 0); hinge.add(tip);
    fins.push({ hinge, s });
  }
  // a row of status lights down the spine
  for (let i = 0; i < 4; i++) { const l = add(new THREE.SphereGeometry(0.012, 8, 6), lightMat.clone(), [0, -0.12 + i * 0.07, -0.268]); mats.push(l.material); lights.push(l); }

  // harness: straps over both shoulders to a chest buckle, and a belly strap
  const strap = (pts, r = 0.017) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 24, r, 8, false), webbing);
  for (const s of [-1, 1]) {
    strap([[s * 0.1, 0.2, -0.2], [s * 0.115, 0.265, -0.1], [s * 0.12, 0.25, 0.04], [s * 0.115, 0.17, 0.17], [s * 0.1, 0.04, 0.19], [s * 0.1, -0.08, 0.18]]);
    add(new RoundedBoxGeometry(0.035, 0.03, 0.012, 2, 0.005), metal, [s * 0.11, 0.12, 0.19]);
  }
  strap([[-0.1, 0.06, 0.192], [0, 0.07, 0.2], [0.1, 0.06, 0.192]], 0.013);
  add(new RoundedBoxGeometry(0.06, 0.045, 0.02, 2, 0.008), orange, [0, 0.065, 0.205]);
  add(new THREE.CircleGeometry(0.012, 12), lightMat, [0, 0.065, 0.216]);

  root.visible = false;
  return { root, pack, nozzles, fins, flames, lights, rest: { y: yOff } };
}

// Spring Boots: a chunky coil and a rubber pad under each sole (on the ankle bones)
export function buildSprings({ mats, geos }, glow) {
  const coilMat = new THREE.MeshStandardMaterial({ color: 0xd8dee8, roughness: 0.22, metalness: 0.9 });
  const padMat = new THREE.MeshStandardMaterial({ color: 0x23262e, roughness: 0.8 });
  const ringMat = new THREE.MeshBasicMaterial({ color: glow, toneMapped: false });
  mats.push(coilMat, padMat, ringMat);
  const pts = [];
  for (let i = 0; i <= 120; i++) { const t = i / 120, a = t * Math.PI * 2 * 4.5; pts.push(new THREE.Vector3(Math.cos(a) * 0.045, -t * 0.1, Math.sin(a) * 0.045)); }
  const coil = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 240, 0.0085, 8, false); geos.push(coil);
  const pad = new THREE.CylinderGeometry(0.065, 0.07, 0.022, 20); geos.push(pad);
  const ring = new THREE.TorusGeometry(0.058, 0.006, 6, 24).rotateX(Math.PI / 2); geos.push(ring);
  const make = () => {
    const g = new THREE.Group(); g.position.set(0, -0.08, 0.05); // under the middle of the sole
    const c = new THREE.Group(); g.add(c);
    const cm = new THREE.Mesh(coil, coilMat); cm.castShadow = true; c.add(cm);
    const p = new THREE.Mesh(pad, padMat); p.position.y = -0.105; c.add(p);
    const r = new THREE.Mesh(ring, ringMat); r.position.y = -0.1; c.add(r);
    g.visible = false;
    return { g, c, p };
  };
  return [make(), make()];
}

// the horseshoe magnet held in the right hand
export function buildMagnet({ mats, geos }) {
  const red = new THREE.MeshStandardMaterial({ color: 0xff2a3a, roughness: 0.35, metalness: 0.2 });
  const silver = new THREE.MeshStandardMaterial({ color: 0xe8ecf2, roughness: 0.2, metalness: 0.9 });
  const spark = new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  mats.push(red, silver, spark);
  const g = new THREE.Group();
  const arc = new THREE.TorusGeometry(0.055, 0.022, 10, 24, Math.PI); geos.push(arc);
  const m = new THREE.Mesh(arc, red); m.castShadow = true; g.add(m);
  const leg = new THREE.CylinderGeometry(0.022, 0.022, 0.05, 12); geos.push(leg);
  const tip = new THREE.CylinderGeometry(0.023, 0.023, 0.03, 12); geos.push(tip);
  for (const s of [-1, 1]) {
    const l = new THREE.Mesh(leg, red); l.position.set(s * 0.055, -0.025, 0); g.add(l);
    const t = new THREE.Mesh(tip, silver); t.position.set(s * 0.055, -0.065, 0); g.add(t);
  }
  const field = new THREE.TorusGeometry(0.075, 0.004, 4, 32); geos.push(field);
  const rings = [];
  for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(field, spark.clone()); mats.push(r.material); r.rotation.x = Math.PI / 2; r.position.y = -0.09; g.add(r); rings.push(r); }
  // held by the grip, poles pointing ahead along the hand
  g.rotation.set(0, Math.PI / 2, 0);
  g.position.set(0, -0.115, 0.0);
  g.visible = false;
  return { g, rings };
}
