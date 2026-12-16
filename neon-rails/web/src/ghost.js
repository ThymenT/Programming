// Daily Run ghost: replays your best attempt on today's course as a see-through runner.
// Recordings live in their own storage key (not the save), one per day.
import * as THREE from 'three';
import { buildCharacter, CHARACTERS, withOutfit } from './characters.js';

const KEY = 'neonrails.ghost';
const FRIEND_KEY = 'neonrails.friendghost';
export const GHOST_HZ = 10; // samples per second

export function loadGhost(dateKey) {
  try { const g = JSON.parse(localStorage.getItem(KEY) || 'null'); return g && g.date === dateKey && Array.isArray(g.s) ? g : null; } catch (e) { return null; }
}
export function saveGhost(g) { try { localStorage.setItem(KEY, JSON.stringify(g)); } catch (e) { /* storage full or blocked */ } }
export function loadFriendGhost(dateKey) {
  try { const g = JSON.parse(localStorage.getItem(FRIEND_KEY) || 'null'); return g && g.date === dateKey && Array.isArray(g.s) ? g : null; } catch (e) { return null; }
}
export function saveFriendGhost(g) { try { localStorage.setItem(FRIEND_KEY, JSON.stringify(g)); } catch (e) { /* storage full or blocked */ } }

// ---------------------------------------------------------------------------
// Ghost codes: "NRG1:" + base64 of a small header and the run, packed to 3 bytes a sample
// (distance step in 5cm units, lane position, height, rolling flag) and deflated when the
// WebView supports CompressionStream. Today's Daily course is the same on every phone, so a
// friend can paste your code and race your ghost with no server involved.
const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (str) => { const s = atob(str); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; };
async function pipe(bytes, stream) { const r = new Response(new Blob([bytes]).stream().pipeThrough(stream)); return new Uint8Array(await r.arrayBuffer()); }
const MAX_BODY = 3 * 12000; // 20 minutes of samples: more than any real Daily Run
// inflate, but stop reading the moment the output passes the limit, so a crafted code that
// expands to hundreds of megabytes is refused without ever being held in memory
async function inflateCapped(bytes, max) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) { try { await reader.cancel(); } catch (e) { /* ignore */ } throw new Error('The ghost code is too long'); }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function pack(samples) {
  const n = Math.floor(samples.length / 4);
  const out = new Uint8Array(n * 3);
  let prev = samples[0] || 0;
  for (let i = 0; i < n; i++) {
    const d = samples[i * 4], x = samples[i * 4 + 1], y = samples[i * 4 + 2], roll = samples[i * 4 + 3];
    const step = Math.max(0, Math.min(255, Math.round((d - prev) / 0.05)));
    prev += step * 0.05; // track the quantised distance so errors don't add up
    out[i * 3] = step;
    out[i * 3 + 1] = Math.max(0, Math.min(127, Math.round((x + 3.2) * 20))) | (roll ? 128 : 0);
    out[i * 3 + 2] = Math.max(0, Math.min(255, Math.round(y * 10)));
  }
  return out;
}
function unpack(bytes, start) {
  const n = Math.floor(bytes.length / 3), s = new Array(n * 4);
  let d = start;
  for (let i = 0; i < n; i++) {
    d += bytes[i * 3] * 0.05;
    s[i * 4] = Math.round(d * 100) / 100;
    s[i * 4 + 1] = (bytes[i * 3 + 1] & 127) / 20 - 3.2;
    s[i * 4 + 2] = bytes[i * 3 + 2] / 10;
    s[i * 4 + 3] = bytes[i * 3 + 1] & 128 ? 1 : 0;
  }
  return s;
}

export async function encodeGhost(g, name = '') {
  const head = { d: g.date, sc: g.score, c: g.char, o: g.outfit || 0, s0: g.s[0] || 0, n: String(name).slice(0, 16) };
  let body = pack(g.s), z = 0;
  try { if (typeof CompressionStream !== 'undefined') { body = await pipe(body, new CompressionStream('deflate-raw')); z = 1; } } catch (e) { z = 0; body = pack(g.s); }
  head.z = z;
  return `NRG1:${b64(new TextEncoder().encode(JSON.stringify(head)))}.${b64(body)}`;
}

export async function decodeGhost(code) {
  const c = String(code || '').replace(/\s+/g, '');
  if (!c.startsWith('NRG1:') || !c.includes('.')) throw new Error('That is not a Neon Rails ghost code');
  if (c.length > 64000) throw new Error('The ghost code is too long');
  const [h, b] = c.slice(5).split('.');
  let head, body;
  try { head = JSON.parse(new TextDecoder().decode(unb64(h))); body = unb64(b); } catch (e) { throw new Error('The ghost code is damaged'); }
  if (!head || typeof head.d !== 'string' || typeof head.sc !== 'number') throw new Error('The ghost code is damaged');
  if (head.z) {
    if (typeof DecompressionStream === 'undefined') throw new Error('This phone can\'t read compressed ghost codes');
    try { body = await inflateCapped(body, MAX_BODY); } catch (e) { throw new Error(/too long/.test(e.message) ? e.message : 'The ghost code is damaged'); }
  }
  if (body.length > MAX_BODY) throw new Error('The ghost code is too long');
  const char = CHARACTERS.some((x) => x.id === head.c) ? head.c : 'zip'; // unknown runners fall back to Zip
  return { date: head.d.slice(0, 12), score: Math.max(0, Math.min(1e9, Math.floor(head.sc))), char, outfit: Math.max(0, Math.floor(head.o) || 0), name: String(head.n || '').slice(0, 16), s: unpack(body, +head.s0 || 0) };
}

export class Ghost {
  constructor(scene, glowTex, tint = 0x8ff4ff, haloTint = 0x6fe8ff) {
    this.scene = scene;
    this.mat = new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    // a hologram: bright fresnel rim, scrolling scanlines and a faint flicker, instead of a flat
    // see-through tint
    this.holoT = { value: 0 };
    this.mat.onBeforeCompile = (sh) => {
      sh.uniforms.uHoloT = this.holoT;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHoloN;\nvarying vec3 vHoloV;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvHoloN = normalize(normalMatrix * normal);\nvHoloV = -mvPosition.xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHoloN;\nvarying vec3 vHoloV;\nuniform float uHoloT;')
        .replace('#include <opaque_fragment>', `
          float holoRim = pow(1.0 - abs(dot(normalize(vHoloN), normalize(vHoloV))), 1.7);
          float holoScan = 0.55 + 0.45 * step(0.45, fract(gl_FragCoord.y * 0.22 - uHoloT * 2.5));
          float holoBand = smoothstep(0.0, 0.08, abs(fract(gl_FragCoord.y * 0.004 - uHoloT * 0.35) - 0.5));
          outgoingLight = diffuseColor.rgb * (0.22 + 1.9 * holoRim) * holoScan * (0.75 + 0.25 * holoBand);
          diffuseColor.a *= (0.35 + 0.65 * holoRim) * (0.9 + 0.1 * sin(uHoloT * 41.0));
          #include <opaque_fragment>`);
    };
    this.mat.customProgramCacheKey = () => 'holo';
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: haloTint, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.halo.scale.set(2.4, 3.2, 1);
    this.rig = null;
    this.data = null;
  }

  // build a translucent copy of the runner used for the recorded attempt
  setup(data) {
    this.clear();
    this.data = data;
    if (!data) return;
    const base = CHARACTERS.find((c) => c.id === data.char) || CHARACTERS[0];
    const rig = buildCharacter(withOutfit(base, data.outfit || 0));
    rig.root.traverse((o) => {
      if (!o.isMesh) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (m && m.side === THREE.BackSide) { o.visible = false; return; } // ink outlines
      o.material = this.mat;
      o.castShadow = false;
    });
    rig.deck.visible = false; rig.jet.visible = false; rig.bubble.visible = false;
    rig.body.rotation.y = Math.PI;
    rig.root.add(this.halo);
    this.halo.position.set(0, 1, 0);
    this.scene.add(rig.root);
    this.rig = rig;
    this.end = data.s.length ? data.s[data.s.length - 4] : 0;
  }

  clear() {
    if (this.rig) { this.scene.remove(this.rig.root); this.rig.root.remove(this.halo); this.rig.dispose(); }
    this.rig = null; this.data = null;
  }

  // where the ghost was at this point in the run: [dist, x, y, rolling]
  sample(t) {
    const s = this.data.s, n = s.length / 4;
    const f = t * GHOST_HZ, i = Math.floor(f);
    if (i >= n - 1) return [s[(n - 1) * 4], s[(n - 1) * 4 + 1], s[(n - 1) * 4 + 2], s[(n - 1) * 4 + 3], true];
    const k = f - i, a = i * 4, b = a + 4;
    return [s[a] + (s[b] - s[a]) * k, s[a + 1] + (s[b + 1] - s[a + 1]) * k, s[a + 2] + (s[b + 2] - s[a + 2]) * k, s[a + 3], false];
  }

  update(t, dist, time, visible) {
    if (!this.rig) return null;
    const [gd, gx, gy, roll, done] = this.sample(t);
    const ahead = gd - dist;
    const R = this.rig;
    this.holoT.value = time;
    R.root.visible = visible && !done && ahead > -14 && ahead < 170;
    if (R.root.visible) {
      R.root.position.set(gx, gy, -ahead);
      // a simple looping run cycle is enough for a ghost
      const ph = time * 11;
      R.hipL.rotation.x = Math.sin(ph) * 0.8; R.hipR.rotation.x = -Math.sin(ph) * 0.8;
      R.kneeL.rotation.x = 0.6 + Math.max(0, Math.cos(ph)) * 0.9; R.kneeR.rotation.x = 0.6 + Math.max(0, -Math.cos(ph)) * 0.9;
      R.shoulderL.rotation.x = -Math.sin(ph) * 0.7; R.shoulderR.rotation.x = Math.sin(ph) * 0.7;
      R.spin.scale.y = roll ? 0.55 : 1;
      this.mat.opacity = 0.75 * Math.min(1, Math.max(0, (ahead + 14) / 8));
    }
    return { ahead, done, end: this.data.s[this.data.s.length - 4] };
  }
}
