import * as THREE from 'three';
import { onArt } from './art.js';

// ---------------------------------------------------------------------------
// Everything in the game is painted procedurally on canvases at startup.
// Most surfaces get a matching normal map derived from a height canvas.
// ---------------------------------------------------------------------------

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function make(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  // CPU-backed canvas: some phone GPU drivers crash on heavy GPU-accelerated 2D canvas work
  // (gradients, blurs, pixel readback). The finished canvas is uploaded to WebGL as usual.
  return [c, c.getContext('2d', { willReadFrequently: true })];
}

export function toTex(c, { repeat = false, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = aniso;
  return t;
}

export function heightToNormal(hc, strength = 2, repeat = true) {
  const w = hc.width, h = hc.height;
  const src = hc.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const [c, g] = make(w, h);
  const img = g.createImageData(w, h);
  const o = img.data;
  const k = strength / 255;
  for (let y = 0; y < h; y++) {
    // wrap at the edges without a modulo per sample
    const rowU = (y === 0 ? h - 1 : y - 1) * w, row = y * w, rowD = (y === h - 1 ? 0 : y + 1) * w;
    for (let x = 0; x < w; x++) {
      const xl = x === 0 ? w - 1 : x - 1, xr = x === w - 1 ? 0 : x + 1;
      const dx = (src[(row + xr) * 4] - src[(row + xl) * 4]) * k;
      const dy = (src[(rowD + x) * 4] - src[(rowU + x) * 4]) * k;
      const nx = -dx, ny = dy, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      const i = (y * w + x) * 4;
      o[i] = (nx / l * 0.5 + 0.5) * 255;
      o[i + 1] = (ny / l * 0.5 + 0.5) * 255;
      o[i + 2] = (nz / l * 0.5 + 0.5) * 255;
      o[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return toTex(c, { repeat, srgb: false });
}

export function rr(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}

function grain(g, w, h, r, n, alpha = 0.06, size = 2) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = r() < 0.5 ? `rgba(0,0,0,${alpha})` : `rgba(255,255,255,${alpha})`;
    const s = 0.5 + r() * size;
    g.fillRect(r() * w, r() * h, s, s);
  }
}

function grime(g, w, h, r, n = 30, color = '40,30,20') {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = 10 + r() * 60;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(${color},${0.05 + r() * 0.12})`);
    gr.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}

export const hex = (n) => '#' + n.toString(16).padStart(6, '0');
export function shade(n, amt) {
  const c = (v) => Math.max(0, Math.min(255, v + amt));
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

// ------------------------------- track -------------------------------------
const HGREY = Array.from({ length: 256 }, (_, i) => `rgb(${i},${i},${i})`);
export function trackTextures(laneW, trackW) {
  const W = 1024, H = 512;
  const [c, g] = make(W, H);
  const [hc, hg] = make(W, H);
  const r = rng(7);
  g.fillStyle = '#433d37'; g.fillRect(0, 0, W, H);
  hg.fillStyle = '#303030'; hg.fillRect(0, 0, W, H);
  const pxU = W / trackW;
  const pal = ['#6f685f', '#5a554f', '#7d766c', '#4b4743', '#8a8276', '#655d53', '#56514c', '#736452'];
  const stone = (x, y) => {
    const rx = 2.9 + r() * 5, ry = rx * (0.55 + r() * 0.5), a = r() * Math.PI;
    const offs = [0];
    if (y < 8) offs.push(H);
    if (y > H - 8) offs.push(-H);
    for (const oy of offs) {
      const yy = y + oy;
      g.fillStyle = pal[(r() * pal.length) | 0];
      g.beginPath(); g.ellipse(x, yy, rx, ry, a, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.14)';
      g.beginPath(); g.ellipse(x - rx * 0.25, yy - ry * 0.3, rx * 0.5, ry * 0.4, a, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.beginPath(); g.ellipse(x + rx * 0.2, yy + ry * 0.35, rx * 0.6, ry * 0.3, a, 0, Math.PI * 2); g.fill();
      // height: a flat stone plus a raised core reads as a dome once turned into normals,
      // and is far cheaper than a radial gradient per stone
      const v = (100 + r() * 90) | 0;
      hg.fillStyle = HGREY[v]; hg.beginPath(); hg.ellipse(x, yy, rx, ry, a, 0, Math.PI * 2); hg.fill();
      hg.fillStyle = HGREY[Math.min(255, v + 45)]; hg.beginPath(); hg.ellipse(x, yy, rx * 0.55, ry * 0.55, a, 0, Math.PI * 2); hg.fill();
    }
  };
  for (let i = 0; i < 11000; i++) stone(r() * W, r() * H);

  for (let l = -1; l <= 1; l++) {
    const cx = W / 2 + l * laneW * pxU;
    // oil stain down the middle of each track
    const og = g.createLinearGradient(cx - 0.5 * pxU, 0, cx + 0.5 * pxU, 0);
    og.addColorStop(0, 'rgba(20,14,10,0)'); og.addColorStop(0.5, 'rgba(20,14,10,0.35)'); og.addColorStop(1, 'rgba(20,14,10,0)');
    g.fillStyle = og; g.fillRect(cx - 0.5 * pxU, 0, pxU, H);
    // rail shadows
    for (const s of [-0.53, 0.53]) {
      const px = cx + s * pxU;
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(px - 2, 0, 12, H);
    }
  }
  return { map: toTex(c, { repeat: true }), normal: heightToNormal(hc, 4) };
}

// The same ballast dusted with snow (Frost Line) or drifted with sand (the Boardwalk):
// painted over a copy of the stone canvas so it costs a few milliseconds, not a second pass of stones.
export function ballastVariant(base, kind) {
  const W = base.width, H = base.height;
  const [c, g] = make(W, H);
  const r = rng(kind === 'snow' ? 31 : 47);
  g.drawImage(base, 0, 0);
  if (kind === 'sand') {
    g.fillStyle = 'rgba(214,184,132,0.55)'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 1400; i++) {
      const x = r() * W, y = r() * H, rx = 6 + r() * 26, ry = rx * (0.3 + r() * 0.4);
      g.fillStyle = `rgba(${200 + r() * 40 | 0},${170 + r() * 35 | 0},${115 + r() * 30 | 0},${0.25 + r() * 0.4})`;
      for (const oy of [0, H, -H]) { g.beginPath(); g.ellipse(x, y + oy, rx, ry, 0, 0, Math.PI * 2); g.fill(); }
    }
    grain(g, W, H, r, 5000, 0.08, 1.5);
  } else {
    // drifts settle between the rails and thin out where the trains run
    for (let i = 0; i < 2600; i++) {
      const x = r() * W, y = r() * H, rad = 3 + r() * 14;
      g.fillStyle = `rgba(${235 + r() * 20 | 0},${242 + r() * 13 | 0},255,${0.35 + r() * 0.5})`;
      for (const oy of [0, H, -H]) { g.beginPath(); g.ellipse(x, y + oy, rad, rad * 0.7, r() * 3, 0, Math.PI * 2); g.fill(); }
    }
    g.fillStyle = 'rgba(225,236,250,0.28)'; g.fillRect(0, 0, W, H);
    grain(g, W, H, r, 3000, 0.05, 1.5);
  }
  return toTex(c, { repeat: true });
}

// Sleeper tops: concrete with rail pads and clips, or old timber (Old Town, the Boardwalk).
// u runs across the track (2.5m), v along it; rails sit at u = 0.5 ± 0.212.
export function sleeperTextures(photo = null) {
  const W = 256, H = 64;
  const out = {};
  for (const kind of ['concrete', 'wood']) {
    const [c, g] = make(W, H);
    const r = rng(kind === 'wood' ? 5 : 9);
    const img = photo && photo[kind] && photo[kind].map.image;
    if (img) {
      // a real concrete / timber photo as the base; pads and clips are painted on top
      g.drawImage(img, 0, 0, img.width, img.height / 4, 0, 0, W, H);
      if (kind === 'concrete') { g.fillStyle = 'rgba(200,195,185,0.25)'; g.fillRect(0, 0, W, H); }
    } else if (kind === 'wood') {
      g.fillStyle = '#5a3f2a'; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 46; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '30,18,10' : '120,90,60'},${0.12 + r() * 0.2})`; g.fillRect(0, r() * H, W, 1 + r() * 2.5); }
      for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(20,12,6,0.45)'; g.beginPath(); g.ellipse(r() * W, r() * H, 3 + r() * 5, 2 + r() * 2, 0, 0, Math.PI * 2); g.fill(); }
    } else {
      const sg = g.createLinearGradient(0, 0, 0, H);
      sg.addColorStop(0, '#c4beb3'); sg.addColorStop(0.5, '#aca69b'); sg.addColorStop(1, '#8f8a81');
      g.fillStyle = sg; g.fillRect(0, 0, W, H);
      grain(g, W, H, r, 900, 0.1, 2);
      grime(g, W, H, r, 8);
    }
    for (const u of [0.288, 0.712]) {
      const px = u * W;
      g.fillStyle = '#26262b'; g.fillRect(px - 11, 4, 22, H - 8);
      g.fillStyle = kind === 'wood' ? '#3a3a40' : '#4f535c';
      g.fillRect(px - 17, H / 2 - 7, 6, 14); g.fillRect(px + 11, H / 2 - 7, 6, 14);
      g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(px - 17, H / 2 - 7, 6, 2); g.fillRect(px + 11, H / 2 - 7, 6, 2);
    }
    // chipped, darker ends
    const eg = g.createLinearGradient(0, 0, W, 0);
    eg.addColorStop(0, 'rgba(0,0,0,0.35)'); eg.addColorStop(0.06, 'rgba(0,0,0,0)'); eg.addColorStop(0.94, 'rgba(0,0,0,0)'); eg.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = eg; g.fillRect(0, 0, W, H);
    out[kind] = toTex(c, { aniso: 4 });
  }
  return out;
}

// Photo ballast leaves the stains to a separate, lighter layer: white = untouched, darker = the oil
// stain down the middle of each track and the shade along each rail (applied as ambient occlusion).
export function trackOverlay(laneW, trackW) {
  const W = 512, H = 128;
  const [c, g] = make(W, H);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  const pxU = W / trackW;
  for (let l = -1; l <= 1; l++) {
    const cx = W / 2 + l * laneW * pxU;
    const og = g.createLinearGradient(cx - 0.55 * pxU, 0, cx + 0.55 * pxU, 0);
    og.addColorStop(0, 'rgba(30,24,20,0)'); og.addColorStop(0.5, 'rgba(30,24,20,0.45)'); og.addColorStop(1, 'rgba(30,24,20,0)');
    g.fillStyle = og; g.fillRect(cx - 0.55 * pxU, 0, 1.1 * pxU, H);
    for (const s of [-0.53, 0.53]) { g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(cx + s * pxU - 3, 0, 14, H); }
  }
  return toTex(c, { repeat: true, srgb: false });
}

// the tactile safety strip along the platform edge (drawn separately over photo paving)
export function edgeStripTexture(kind) {
  const [c, g] = make(64, 256);
  const col = kind === 'boardwalk' ? '#b98c5c' : kind === 'snow' ? '#d8b850' : '#f2c21b';
  g.fillStyle = col; g.fillRect(0, 0, 64, 256);
  g.fillStyle = 'rgba(0,0,0,0.16)';
  if (kind !== 'boardwalk') for (let y = 8; y < 256; y += 16) for (let x = 8; x < 64; x += 16) { g.beginPath(); g.arc(x, y, 3.2, 0, Math.PI * 2); g.fill(); }
  if (kind === 'snow') { g.fillStyle = 'rgba(255,255,255,0.55)'; for (let i = 0; i < 40; i++) g.fillRect(Math.random() * 64, Math.random() * 256, 8 + Math.random() * 20, 4 + Math.random() * 8); }
  return toTex(c, { repeat: true });
}

// ------------------------------- ground per district ------------------------
export function pavementTextures(kind) {
  const W = 512, H = 512;
  const [c, g] = make(W, H);
  const [hc, hg] = make(W, H);
  const r = rng(kind.length * 31 + 3);
  hg.fillStyle = '#808080'; hg.fillRect(0, 0, W, H);
  if (kind === 'snow') {
    g.fillStyle = '#e8eef5'; g.fillRect(0, 0, W, H);
    hg.fillStyle = '#909090'; hg.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) {
      const x = r() * W, y = r() * H, rad = 8 + r() * 40;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, r() < 0.5 ? 'rgba(255,255,255,0.7)' : 'rgba(190,210,235,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      const hr = hg.createRadialGradient(x, y, 0, x, y, rad);
      hr.addColorStop(0, 'rgba(255,255,255,0.5)'); hr.addColorStop(1, 'rgba(255,255,255,0)');
      hg.fillStyle = hr; hg.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // footprints
    for (let k = 0; k < 14; k++) {
      let x = 80 + r() * 380, y = r() * H;
      for (let st = 0; st < 6; st++) {
        g.fillStyle = 'rgba(150,170,200,0.35)';
        g.beginPath(); g.ellipse(x + (st % 2 ? 10 : -10), y, 6, 11, 0, 0, Math.PI * 2); g.fill();
        hg.fillStyle = '#505050'; hg.beginPath(); hg.ellipse(x + (st % 2 ? 10 : -10), y, 6, 11, 0, 0, Math.PI * 2); hg.fill();
        y = (y + 34) % H;
      }
    }
    for (let i = 0; i < 4000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.9)' : 'rgba(180,200,230,0.5)'; g.fillRect(r() * W, r() * H, 1.5, 1.5); }
    g.fillStyle = 'rgba(240,195,60,0.55)'; g.fillRect(0, 0, 60, H); // half-buried safety strip
    g.fillStyle = 'rgba(255,255,255,0.6)';
    for (let i = 0; i < 40; i++) g.fillRect(r() * 60, r() * H, 10 + r() * 30, 4 + r() * 10);
  } else if (kind === 'boardwalk') {
    g.fillStyle = '#5a3d26'; g.fillRect(0, 0, W, H);
    const ph = 32;
    for (let y = 0; y < H; y += ph) {
      let x = (y / ph % 2) * -90;
      while (x < W) {
        const pw = 140 + r() * 120;
        const v = r();
        g.fillStyle = `rgb(${168 + v * 40 | 0},${122 + v * 30 | 0},${80 + v * 20 | 0})`;
        g.fillRect(x + 2, y + 2, pw - 4, ph - 4);
        g.fillStyle = 'rgba(90,55,30,0.35)';
        for (let k = 0; k < 4; k++) g.fillRect(x + 6 + r() * (pw - 20), y + 6 + r() * (ph - 14), 30 + r() * 60, 1.5);
        g.fillStyle = '#3a2a1c'; g.fillRect(x + 8, y + ph / 2 - 2, 4, 4); g.fillRect(x + pw - 12, y + ph / 2 - 2, 4, 4);
        hg.fillStyle = '#c8c8c8'; hg.fillRect(x + 2, y + 2, pw - 4, ph - 4);
        x += pw;
      }
    }
    grime(g, W, H, r, 15, '60,40,20');
    g.fillStyle = '#f4efe2'; g.fillRect(0, 0, 26, H);
    hg.fillStyle = '#e0e0e0'; hg.fillRect(0, 0, 26, H);
  } else if (kind === 'tiles') {
    g.fillStyle = '#9b978f'; g.fillRect(0, 0, W, H);
    const n = 4, s = W / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const v = (150 + r() * 30) | 0;
      g.fillStyle = `rgb(${v},${v - 3},${v - 8})`;
      g.fillRect(x * s + 3, y * s + 3, s - 6, s - 6);
      for (let k = 0; k < 400; k++) { g.fillStyle = `rgba(0,0,0,${r() * 0.08})`; g.fillRect(x * s + r() * s, y * s + r() * s, 2, 2); }
      hg.fillStyle = '#b0b0b0'; hg.fillRect(x * s + 3, y * s + 3, s - 6, s - 6);
    }
    grime(g, W, H, r, 25);
    // tactile safety strip on the inner edge (u = 0 side)
    g.fillStyle = '#f2c230'; g.fillRect(0, 0, 70, H);
    for (let y = 8; y < H; y += 16) for (let x = 10; x < 64; x += 16) {
      g.fillStyle = '#d9a91c'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill();
      hg.fillStyle = '#ffffff'; hg.beginPath(); hg.arc(x, y, 5, 0, 7); hg.fill();
    }
    g.fillStyle = '#f5f5f5'; g.fillRect(76, 0, 10, H);
  } else if (kind === 'cobble') {
    g.fillStyle = '#4c4640'; g.fillRect(0, 0, W, H);
    const rows = 12, ch = H / rows;
    for (let y = 0; y < rows; y++) {
      let x = (y % 2) * -20;
      while (x < W) {
        const cw = 34 + r() * 16;
        const v = (95 + r() * 50) | 0;
        g.fillStyle = `rgb(${v + 10},${v},${v - 10})`;
        rr(g, x + 3, y * ch + 3, cw - 6, ch - 6, 10); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.1)';
        rr(g, x + 6, y * ch + 5, cw - 14, ch * 0.35, 8); g.fill();
        const hgr = hg.createRadialGradient(x + cw / 2, y * ch + ch / 2, 2, x + cw / 2, y * ch + ch / 2, cw / 2);
        hgr.addColorStop(0, '#ffffff'); hgr.addColorStop(1, '#707070');
        hg.fillStyle = hgr; rr(hg, x + 3, y * ch + 3, cw - 6, ch - 6, 10); hg.fill();
        x += cw;
      }
    }
    grime(g, W, H, r, 20);
    g.fillStyle = '#8f8a82'; g.fillRect(0, 0, 40, H);
    hg.fillStyle = '#c0c0c0'; hg.fillRect(0, 0, 40, H);
  } else {
    // asphalt
    // aggregate speckle written straight into pixel buffers (20,000 fillRects were slow on phones)
    g.fillStyle = '#3c3d41'; g.fillRect(0, 0, W, H);
    const img = g.getImageData(0, 0, W, H), hi = hg.getImageData(0, 0, W, H);
    const px = img.data, hp = hi.data;
    const dot = (d, x, y, rv, gv, bv) => {
      for (let oy = 0; oy < 2; oy++) for (let ox = 0; ox < 2; ox++) {
        const o = ((((y + oy) % H) * W) + ((x + ox) % W)) * 4;
        d[o] = rv; d[o + 1] = gv; d[o + 2] = bv;
      }
    };
    for (let k = 0; k < 20000; k++) {
      const v = (40 + r() * 50) | 0;
      dot(px, (r() * W) | 0, (r() * H) | 0, v, v, v + 3);
      const hv = r() < 0.5 ? 0x9a : 0x66;
      dot(hp, (r() * W) | 0, (r() * H) | 0, hv, hv, hv);
    }
    g.putImageData(img, 0, 0); hg.putImageData(hi, 0, 0);
    g.strokeStyle = 'rgba(15,15,15,0.7)'; g.lineWidth = 2;
    for (let k = 0; k < 6; k++) {
      g.beginPath(); let x = r() * W, y = r() * H; g.moveTo(x, y);
      for (let s = 0; s < 8; s++) { x += (r() - 0.5) * 50; y += r() * 40; g.lineTo(x, y); }
      g.stroke();
    }
    g.fillStyle = '#e9c13a';
    for (let y = 0; y < H; y += 128) g.fillRect(W * 0.55, y + 10, 14, 80);
    g.fillStyle = '#d6d6d6'; g.fillRect(0, 0, 18, H);
    grime(g, W, H, r, 25, '10,10,10');
  }
  return { map: toTex(c, { repeat: true }), normal: heightToNormal(hc, 2.5) };
}

// ------------------------------- trains ------------------------------------
function drawGraffiti(g, x, y, w, h, r, words) {
  const cols = ['#ff3d7f', '#3ff6ff', '#ffd21a', '#7dff4d', '#a46bff', '#ff8a2a'];
  // soft spray cloud
  for (let i = 0; i < 6; i++) {
    const cx = x + r() * w, cy = y + r() * h, rad = h * (0.3 + r() * 0.5);
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
    const col = cols[(r() * cols.length) | 0];
    gr.addColorStop(0, col + 'aa'); gr.addColorStop(1, col + '00');
    g.fillStyle = gr; g.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }
  const word = words[(r() * words.length) | 0];
  const fs = h * 0.78;
  g.save();
  g.translate(x + w / 2, y + h / 2 + fs * 0.32);
  g.rotate((r() - 0.5) * 0.15);
  g.font = `900 ${fs}px Impact, "Arial Black", sans-serif`;
  g.textAlign = 'center';
  g.lineJoin = 'round';
  g.lineWidth = fs * 0.22; g.strokeStyle = '#111';
  g.strokeText(word, 0, 0);
  const fill = g.createLinearGradient(0, -fs, 0, 0);
  const a = cols[(r() * cols.length) | 0], b = cols[(r() * cols.length) | 0];
  fill.addColorStop(0, a); fill.addColorStop(1, b);
  g.lineWidth = fs * 0.1; g.strokeStyle = '#fff'; g.strokeText(word, 0, 0);
  g.fillStyle = fill; g.fillText(word, 0, 0);
  g.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 5; i++) {
    const sx = (r() - 0.5) * fs * word.length * 0.6, sy = -fs * (0.3 + r() * 0.5);
    g.beginPath(); g.moveTo(sx, sy - 8); g.lineTo(sx + 3, sy - 2); g.lineTo(sx + 9, sy); g.lineTo(sx + 3, sy + 2); g.lineTo(sx, sy + 8);
    g.lineTo(sx - 3, sy + 2); g.lineTo(sx - 9, sy); g.lineTo(sx - 3, sy - 2); g.fill();
  }
  // drips
  g.fillStyle = b;
  for (let i = 0; i < 6; i++) g.fillRect((r() - 0.5) * fs * word.length * 0.55, -2, 3, 6 + r() * 18);
  g.restore();
}

let trainSideNormal = null;
export function trainSideTextures(s, seed) {
  const W = 1024, H = 280;
  const [c, g] = make(W, H);
  const [ec, eg] = make(W, H);
  const [hc, hg] = make(W, H);
  const r = rng(seed);
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, shade(s.body, 30)); grd.addColorStop(0.08, hex(s.body));
  grd.addColorStop(0.7, shade(s.body, -12)); grd.addColorStop(1, shade(s.body, -45));
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
  eg.fillStyle = '#000'; eg.fillRect(0, 0, W, H);
  hg.fillStyle = '#808080'; hg.fillRect(0, 0, W, H);
  // stripes
  g.fillStyle = hex(s.stripe); g.fillRect(0, 178, W, 22);
  g.fillStyle = hex(s.accent); g.fillRect(0, 204, W, 8);
  g.fillStyle = hex(s.stripe); g.fillRect(0, 14, W, 6);
  // panel seams + rivets
  for (let x = 0; x < W; x += 128) {
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, 0, 2, H - 30);
    hg.fillStyle = '#404040'; hg.fillRect(x, 0, 3, H - 30);
    for (let y = 30; y < H - 40; y += 24) {
      g.fillStyle = 'rgba(255,255,255,0.25)'; g.beginPath(); g.arc(x + 8, y, 2, 0, 7); g.fill();
      hg.fillStyle = '#ffffff'; hg.beginPath(); hg.arc(x + 8, y, 2.5, 0, 7); hg.fill();
    }
  }
  // windows + doors
  const bays = [[30, 'w'], [150, 'w'], [262, 'd'], [370, 'w'], [490, 'w'], [610, 'w'], [722, 'd'], [830, 'w']];
  for (const [x, type] of bays) {
    if (type === 'd') {
      g.fillStyle = shade(s.body, -30); rr(g, x - 6, 30, 96, 218, 8); g.fill();
      g.fillStyle = '#ffd21a'; g.fillRect(x - 6, 30, 5, 218); g.fillRect(x + 85, 30, 5, 218);
      g.fillStyle = '#1a2230'; g.fillRect(x + 42, 34, 2, 212);
      for (const dx of [6, 48]) {
        const wg = g.createLinearGradient(x + dx, 44, x + dx + 30, 140);
        wg.addColorStop(0, '#8fc6f0'); wg.addColorStop(0.3, '#2b4a6e'); wg.addColorStop(1, '#101a28');
        g.fillStyle = wg; rr(g, x + dx, 44, 32, 104, 8); g.fill();
        eg.fillStyle = '#7a6a48'; rr(eg, x + dx, 44, 32, 104, 8); eg.fill();
      }
      hg.fillStyle = '#5a5a5a'; rr(hg, x - 6, 30, 96, 218, 8); hg.fill();
      continue;
    }
    const ww = 100, wh = 100, wy = 40;
    g.fillStyle = '#1c2028'; rr(g, x - 5, wy - 5, ww + 10, wh + 10, 14); g.fill();
    const wg = g.createLinearGradient(x, wy, x + ww * 0.6, wy + wh);
    wg.addColorStop(0, '#a5d8ff'); wg.addColorStop(0.35, '#35577f'); wg.addColorStop(1, '#111c2b');
    g.fillStyle = wg; rr(g, x, wy, ww, wh, 10); g.fill();
    eg.fillStyle = '#ffe6b0'; rr(eg, x, wy, ww, wh, 10); eg.fill();
    // interior: seat backs + the odd passenger silhouette
    g.fillStyle = 'rgba(10,16,26,0.75)';
    for (let k = 0; k < 2; k++) { rr(g, x + 8 + k * 48, wy + 58, 38, 42, 6); g.fill(); }
    eg.fillStyle = 'rgba(0,0,0,0.6)';
    for (let k = 0; k < 2; k++) { rr(eg, x + 8 + k * 48, wy + 58, 38, 42, 6); eg.fill(); }
    if (r() < 0.6) {
      const px = x + 20 + r() * 60;
      g.fillStyle = 'rgba(8,12,20,0.85)';
      g.beginPath(); g.arc(px, wy + 50, 11, 0, 7); g.fill();
      rr(g, px - 18, wy + 60, 36, 40, 12); g.fill();
      eg.fillStyle = '#000';
      eg.beginPath(); eg.arc(px, wy + 50, 11, 0, 7); eg.fill();
      rr(eg, px - 18, wy + 60, 36, 40, 12); eg.fill();
    }
    g.fillStyle = 'rgba(255,255,255,0.28)';
    g.beginPath(); g.moveTo(x + 10, wy); g.lineTo(x + 40, wy); g.lineTo(x + 8, wy + 60); g.lineTo(x, wy + 60); g.lineTo(x, wy + 12); g.fill();
    hg.fillStyle = '#606060'; rr(hg, x - 5, wy - 5, ww + 10, wh + 10, 14); hg.fill();
  }
  // neon trim (the concept-art look): a light line along the roof edge, round the doors and
  // over the stripe, painted in the colour map and glowing through the emissive map after dark
  if (s.trim !== undefined) {
    const t = hex(s.trim);
    for (const cx of [g, eg]) {
      cx.fillStyle = t; cx.strokeStyle = t; cx.lineWidth = 4;
      cx.fillRect(0, 22, W, 4);
      cx.fillRect(0, 174, W, 3);
      for (const [x, type] of bays) if (type === 'd') { rr(cx, x - 8, 28, 100, 222, 9); cx.stroke(); }
    }
  }
  // logo badge (symmetric so it reads on both sides)
  for (const x of [215, 675]) {
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, 190, 16, 0, 7); g.fill();
    g.fillStyle = hex(s.stripe); g.beginPath(); g.moveTo(x, 177); g.lineTo(x + 9, 192); g.lineTo(x, 203); g.lineTo(x - 9, 192); g.fill();
  }
  if (s.graffiti) {
    const words = ['ZAP', 'RUSH', 'NEO', 'GO!', 'WOW', 'BOOM', 'DASH', 'YO!'];
    drawGraffiti(g, 330 + r() * 200, 150, 280, 110, r, words);
  }
  if (s.warn) {
    g.fillStyle = '#111';
    for (let x = -40; x < W; x += 50) { g.beginPath(); g.moveTo(x, 252); g.lineTo(x + 25, 252); g.lineTo(x + 50, 280); g.lineTo(x + 25, 280); g.fill(); }
  }
  // grime from the bottom + skirt
  const gg = g.createLinearGradient(0, H * 0.6, 0, H);
  gg.addColorStop(0, 'rgba(50,35,20,0)'); gg.addColorStop(1, 'rgba(50,35,20,0.45)');
  g.fillStyle = gg; g.fillRect(0, 0, W, H);
  grime(g, W, H, r, 25);
  grain(g, W, H, r, 3000, 0.05);
  g.fillStyle = '#25272d'; g.fillRect(0, H - 22, W, 22);
  if (!trainSideNormal) trainSideNormal = heightToNormal(hc, 3, false); // same panel relief for every livery
  return { map: toTex(c), emissive: toTex(ec), normal: trainSideNormal };
}

export function trainFrontTextures(s, label, express) {
  const W = 256, H = 320;
  const [c, g] = make(W, H);
  const [ec, eg] = make(W, H);
  g.fillStyle = hex(s.body); g.fillRect(0, 0, W, H);
  eg.fillStyle = '#000'; eg.fillRect(0, 0, W, H);
  if (express) {
    g.fillStyle = '#111';
    for (let x = -60; x < W + 60; x += 52) { g.beginPath(); g.moveTo(x, 300); g.lineTo(x + 26, 300); g.lineTo(x + 70, 250); g.lineTo(x + 44, 250); g.fill(); }
    g.fillStyle = '#ffd21a';
    for (let x = -34; x < W + 60; x += 52) { g.beginPath(); g.moveTo(x, 300); g.lineTo(x + 26, 300); g.lineTo(x + 70, 250); g.lineTo(x + 44, 250); g.fill(); }
  } else {
    g.fillStyle = shade(s.body, -30); g.fillRect(0, 240, W, 80);
  }
  // destination display
  g.fillStyle = '#0c0c0e'; rr(g, 40, 10, 176, 30, 6); g.fill();
  g.font = '900 20px "Courier New", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#ffae2a'; g.fillText(express ? 'EXPRESS' : label, 128, 26);
  eg.fillStyle = '#ffae2a'; eg.font = g.font; eg.textAlign = 'center'; eg.textBaseline = 'middle'; eg.fillText(express ? 'EXPRESS' : label, 128, 26);
  // windshield
  g.fillStyle = '#16191f'; rr(g, 14, 48, 228, 128, 18); g.fill();
  const wg = g.createLinearGradient(0, 52, 0, 172);
  wg.addColorStop(0, '#c8ecff'); wg.addColorStop(0.3, '#3b6894'); wg.addColorStop(1, '#0d1724');
  g.fillStyle = wg; rr(g, 20, 54, 216, 116, 14); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.3)';
  g.beginPath(); g.moveTo(30, 54); g.lineTo(90, 54); g.lineTo(40, 170); g.lineTo(20, 170); g.fill();
  g.strokeStyle = '#111'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(70, 166); g.lineTo(120, 110); g.moveTo(186, 166); g.lineTo(236, 110); g.stroke();
  g.fillStyle = hex(s.stripe); g.fillRect(0, 186, W, 18);
  // headlights
  for (const x of [42, 214]) {
    g.fillStyle = '#1b1b1f'; g.beginPath(); g.arc(x, 222, 20, 0, 7); g.fill();
    g.fillStyle = '#fffbe8'; g.beginPath(); g.arc(x, 222, 14, 0, 7); g.fill();
    eg.fillStyle = express ? '#ffffff' : '#c8c0a0'; eg.beginPath(); eg.arc(x, 222, 14, 0, 7); eg.fill();
  }
  g.fillStyle = '#111'; rr(g, 96, 212, 64, 22, 4); g.fill();
  g.fillStyle = '#ffd34d'; g.font = '900 15px sans-serif'; g.fillText(label, 128, 224);
  g.fillStyle = '#25272d'; g.fillRect(0, H - 22, W, 22);
  return { map: toTex(c), emissive: toTex(ec) };
}

export function trainEndTexture(s) {
  const [c, g] = make(256, 320);
  g.fillStyle = shade(s.body, -15); g.fillRect(0, 0, 256, 320);
  g.fillStyle = '#2a2d33'; rr(g, 70, 40, 116, 260, 10); g.fill();
  g.fillStyle = '#3c6a96'; rr(g, 90, 60, 76, 90, 8); g.fill();
  g.fillStyle = '#1b1d22';
  for (let y = 170; y < 290; y += 14) g.fillRect(74, y, 108, 6);
  return toTex(c);
}

export function roofTextures() {
  const [c, g] = make(128, 512);
  const [hc, hg] = make(128, 512);
  const r = rng(3);
  g.fillStyle = '#8c9199'; g.fillRect(0, 0, 128, 512);
  hg.fillStyle = '#808080'; hg.fillRect(0, 0, 128, 512);
  for (let x = 8; x < 128; x += 16) {
    g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(x, 0, 3, 512);
    g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(x + 3, 0, 3, 512);
    hg.fillStyle = '#d0d0d0'; hg.fillRect(x, 0, 5, 512);
  }
  grime(g, 128, 512, r, 20, '30,30,30');
  grain(g, 128, 512, r, 2000, 0.06);
  return { map: toTex(c), normal: heightToNormal(hc, 3, false) };
}

// ------------------------------- facades -----------------------------------
// Each facade tile covers 10 x 12 world units (4 windows x 4 floors).
export function facadeTextures(kind, seed = 1) {
  const W = 512, H = 512;
  const [c, g] = make(W, H);
  const [ec, eg] = make(W, H);
  const [hc, hg] = make(W, H);
  const r = rng(seed * 17 + kind.length);
  eg.fillStyle = '#000'; eg.fillRect(0, 0, W, H);
  hg.fillStyle = '#808080'; hg.fillRect(0, 0, W, H);
  const lit = ['#ffd48a', '#ffe7b8', '#bfeaff', '#ffc1e8', '#fff3cc', '#ffb070'];
  const cols = 4, rows = 4, cw = W / cols, ch = H / rows;
  if (kind === 'glass') {
    g.fillStyle = '#2a3442'; g.fillRect(0, 0, W, H);
    for (let y = 0; y < rows * 2; y++) for (let x = 0; x < cols * 2; x++) {
      const px = x * cw / 2, py = y * ch / 2;
      const gl = g.createLinearGradient(px, py, px + cw / 2, py + ch / 2);
      const tint = r() < 0.5 ? ['#8fc0e8', '#2e4f72'] : ['#9fd8e0', '#24505a'];
      gl.addColorStop(0, tint[0]); gl.addColorStop(1, tint[1]);
      g.fillStyle = gl; g.fillRect(px + 2, py + 2, cw / 2 - 4, ch / 2 - 4);
      if (r() < 0.35) { eg.fillStyle = lit[(r() * lit.length) | 0]; eg.fillRect(px + 2, py + 2, cw / 2 - 4, ch / 2 - 4); }
    }
    g.fillStyle = '#9aa6b4';
    for (let y = 0; y <= rows * 2; y++) g.fillRect(0, y * ch / 2 - 2, W, 4);
    for (let x = 0; x <= cols * 2; x++) g.fillRect(x * cw / 2 - 2, 0, 4, H);
    hg.fillStyle = '#b0b0b0';
    for (let y = 0; y <= rows * 2; y++) hg.fillRect(0, y * ch / 2 - 2, W, 4);
    for (let x = 0; x <= cols * 2; x++) hg.fillRect(x * cw / 2 - 2, 0, 4, H);
  } else if (kind === 'brick') {
    g.fillStyle = '#6a3a2c'; g.fillRect(0, 0, W, H);
    const bh = 12, bw = 32;
    for (let y = 0; y < H; y += bh) {
      for (let x = ((y / bh) % 2) * -bw / 2; x < W; x += bw) {
        const v = r();
        g.fillStyle = `rgb(${150 + v * 50 | 0},${70 + v * 30 | 0},${50 + v * 20 | 0})`;
        g.fillRect(x + 1, y + 1, bw - 2, bh - 2);
        hg.fillStyle = '#c8c8c8'; hg.fillRect(x + 1, y + 1, bw - 2, bh - 2);
      }
    }
    grime(g, W, H, r, 25, '30,20,15');
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const px = x * cw + 26, py = y * ch + 22, pw = cw - 52, ph = ch - 46;
      g.fillStyle = '#e8e2d6'; g.fillRect(px - 6, py - 6, pw + 12, ph + 12);
      g.fillStyle = '#d9d2c4'; g.fillRect(px - 10, py + ph + 4, pw + 20, 8);
      const gl = g.createLinearGradient(px, py, px + pw, py + ph);
      gl.addColorStop(0, '#7fa3c0'); gl.addColorStop(1, '#22303f');
      g.fillStyle = gl; g.fillRect(px, py, pw, ph);
      g.fillStyle = '#e8e2d6'; g.fillRect(px + pw / 2 - 3, py, 6, ph); g.fillRect(px, py + ph / 2 - 3, pw, 6);
      hg.fillStyle = '#ffffff'; hg.fillRect(px - 10, py + ph + 4, pw + 20, 8);
      hg.fillStyle = '#303030'; hg.fillRect(px, py, pw, ph);
      if (r() < 0.5) {
        eg.fillStyle = lit[(r() * lit.length) | 0]; eg.fillRect(px, py, pw, ph);
        eg.fillStyle = '#000'; eg.fillRect(px + pw / 2 - 3, py, 6, ph); eg.fillRect(px, py + ph / 2 - 3, pw, 6);
        if (r() < 0.5) { eg.fillStyle = 'rgba(0,0,0,0.6)'; eg.fillRect(px, py, pw * 0.3, ph); }
      }
    }
  } else if (kind === 'panel') {
    g.fillStyle = '#d8d3c8'; g.fillRect(0, 0, W, H);
    grime(g, W, H, r, 30, '60,55,45');
    for (let y = 0; y < rows; y++) {
      g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(0, y * ch + ch - 14, W, 3);
      hg.fillStyle = '#505050'; hg.fillRect(0, y * ch + ch - 14, W, 3);
      for (let x = 0; x < cols; x++) {
        const px = x * cw + 16, py = y * ch + 18, pw = cw - 32, ph = ch - 50;
        g.fillStyle = '#3b4652'; g.fillRect(px, py, pw, ph);
        const gl = g.createLinearGradient(px, py, px, py + ph);
        gl.addColorStop(0, '#9fc3dd'); gl.addColorStop(1, '#2a3c4e');
        g.fillStyle = gl; g.fillRect(px + 4, py + 4, pw - 8, ph - 8);
        // balcony rail
        g.fillStyle = '#5c646e'; g.fillRect(px - 6, py + ph - 10, pw + 12, 4);
        for (let k = px - 4; k < px + pw + 6; k += 9) g.fillRect(k, py + ph - 10, 2, 22);
        g.fillStyle = '#b8b2a6'; g.fillRect(px - 8, py + ph + 10, pw + 16, 8);
        hg.fillStyle = '#e0e0e0'; hg.fillRect(px - 8, py + ph + 10, pw + 16, 8);
        if (r() < 0.45) { eg.fillStyle = lit[(r() * lit.length) | 0]; eg.fillRect(px + 4, py + 4, pw - 8, ph - 8); }
      }
    }
  } else if (kind === 'wood') {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 16) {
      g.fillStyle = 'rgba(0,0,0,0.13)'; g.fillRect(0, y + 13, W, 3);
      g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(0, y, W, 2);
      hg.fillStyle = '#404040'; hg.fillRect(0, y + 13, W, 3);
    }
    grime(g, W, H, r, 15, '90,80,60');
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const px = x * cw + 30, py = y * ch + 26, pw = cw - 60, ph = ch - 56;
      g.fillStyle = '#f8f4ea'; g.fillRect(px - 8, py - 8, pw + 16, ph + 16);
      const gl = g.createLinearGradient(px, py, px + pw, py + ph);
      gl.addColorStop(0, '#9fd0e8'); gl.addColorStop(1, '#2a4a60');
      g.fillStyle = gl; g.fillRect(px, py, pw, ph);
      g.fillStyle = '#f8f4ea'; g.fillRect(px + pw / 2 - 2, py, 4, ph);
      // shutters
      g.fillStyle = ['#2fa8c8', '#e8664a', '#3cb371', '#f0b030'][(x + y) % 4];
      g.fillRect(px - 24, py - 4, 14, ph + 8); g.fillRect(px + pw + 10, py - 4, 14, ph + 8);
      hg.fillStyle = '#ffffff'; hg.fillRect(px - 8, py - 8, pw + 16, 6);
      if (r() < 0.5) { eg.fillStyle = lit[(r() * lit.length) | 0]; eg.fillRect(px, py, pw, ph); }
    }
  } else if (kind === 'corrugated') {
    g.fillStyle = '#9aa0a6'; g.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += 16) {
      const gr = g.createLinearGradient(x, 0, x + 16, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0.25)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0.25)');
      g.fillStyle = gr; g.fillRect(x, 0, 16, H);
      const hgr = hg.createLinearGradient(x, 0, x + 16, 0);
      hgr.addColorStop(0, '#ffffff'); hgr.addColorStop(0.5, '#404040'); hgr.addColorStop(1, '#ffffff');
      hg.fillStyle = hgr; hg.fillRect(x, 0, 16, H);
    }
    grime(g, W, H, r, 35, '90,50,20');
    // high strip windows
    for (let x = 0; x < cols; x++) {
      g.fillStyle = '#2b3846'; g.fillRect(x * cw + 20, 30, cw - 40, 40);
      if (r() < 0.5) { eg.fillStyle = '#d0e8ff'; eg.fillRect(x * cw + 20, 30, cw - 40, 40); }
    }
  }
  grain(g, W, H, r, 4000, 0.05);
  return { map: toTex(c, { repeat: true }), emissive: toTex(ec, { repeat: true }), normal: heightToNormal(hc, 2) };
}

const SHOPS = [
  ['NOODLE HUT', '#ff5a3d'], ['PIXEL CAFE', '#3ff6ff'], ['SKATE LAB', '#7dff4d'], ['BAKERY', '#ffd21a'],
  ['ARCADE', '#ff4df0'], ['COMICS', '#ff8a2a'], ['PIZZA 24', '#ff3d5a'], ['VINYL', '#a46bff'],
  ['RAMEN', '#ffe14d'], ['BUBBLE TEA', '#4dffb8'], ['DONUTS', '#ff7cf5'], ['GAMES', '#3fc6ff'],
];

export function shopfrontTextures(seed) {
  const W = 1024, H = 256;
  const [c, g] = make(W, H);
  const [ec, eg] = make(W, H);
  const r = rng(seed * 101);
  g.fillStyle = '#2b2a2e'; g.fillRect(0, 0, W, H);
  eg.fillStyle = '#000'; eg.fillRect(0, 0, W, H);
  for (let i = 0; i < 3; i++) {
    const x = i * (W / 3) + 10, w = W / 3 - 20;
    const [name, col] = SHOPS[(seed * 3 + i) % SHOPS.length];
    // sign board
    g.fillStyle = '#141418'; rr(g, x, 8, w, 58, 8); g.fill();
    g.font = '900 40px "Arial Black", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = col; g.shadowBlur = 18; g.fillStyle = col; g.fillText(name, x + w / 2, 38); g.shadowBlur = 0;
    eg.font = g.font; eg.textAlign = 'center'; eg.textBaseline = 'middle';
    eg.shadowColor = col; eg.shadowBlur = 14; eg.fillStyle = col; eg.fillText(name, x + w / 2, 38); eg.shadowBlur = 0;
    // awning stripes
    for (let k = 0; k < 10; k++) {
      g.fillStyle = k % 2 ? '#f4f1ea' : col;
      g.beginPath(); g.moveTo(x + k * w / 10, 70); g.lineTo(x + (k + 1) * w / 10, 70); g.lineTo(x + (k + 1) * w / 10, 100);
      g.quadraticCurveTo(x + (k + 0.5) * w / 10, 112, x + k * w / 10, 100); g.fill();
    }
    // display window
    const wg = g.createLinearGradient(x, 110, x, 250);
    wg.addColorStop(0, '#fff2d0'); wg.addColorStop(1, '#c88a4a');
    g.fillStyle = '#1a1a1e'; g.fillRect(x, 108, w, 148);
    g.fillStyle = wg; g.fillRect(x + 8, 116, w * 0.62, 132);
    eg.fillStyle = '#ffd9a0'; eg.fillRect(x + 8, 116, w * 0.62, 132);
    // shelves & goods
    for (let s = 0; s < 3; s++) {
      g.fillStyle = 'rgba(80,40,20,0.8)'; g.fillRect(x + 8, 150 + s * 34, w * 0.62, 4);
      for (let k = 0; k < 8; k++) {
        g.fillStyle = ['#e2574c', '#3fa7d6', '#f5b700', '#59cd90', '#ee6c4d'][(r() * 5) | 0];
        g.fillRect(x + 14 + k * (w * 0.6 / 8), 132 + s * 34, 12, 18);
      }
    }
    // door
    g.fillStyle = '#3a2a20'; g.fillRect(x + w * 0.7, 120, w * 0.26, 136);
    g.fillStyle = '#6d8aa6'; g.fillRect(x + w * 0.73, 130, w * 0.2, 70);
    eg.fillStyle = '#806040'; eg.fillRect(x + w * 0.73, 130, w * 0.2, 70);
  }
  return { map: toTex(c, { repeat: true }), emissive: toTex(ec, { repeat: true }) };
}

export function muralTexture(seed) {
  const W = 1024, H = 256;
  const [c, g] = make(W, H);
  const r = rng(seed * 7 + 1);
  g.fillStyle = '#6b6a68'; g.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 32) for (let x = (y / 32) % 2 * -32; x < W; x += 64) {
    const v = 95 + r() * 25 | 0;
    g.fillStyle = `rgb(${v},${v},${v - 4})`; g.fillRect(x + 2, y + 2, 60, 28);
  }
  const words = ['ZAP!', 'RUSH', 'NEO', 'FLOW', 'GO GO', 'WILD', 'HYPE', 'JUMP', 'BOOM', 'RIDE'];
  drawGraffiti(g, 20, 30, 460, 200, r, words);
  drawGraffiti(g, 540, 40, 460, 190, r, words);
  // a character-less doodle: arrows and stars
  g.strokeStyle = '#111'; g.lineWidth = 8;
  g.fillStyle = '#3ff6ff';
  for (let i = 0; i < 3; i++) {
    const x = r() * W, y = 30 + r() * 60;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + 50, y); g.lineTo(x + 50, y - 14); g.lineTo(x + 80, y + 10); g.lineTo(x + 50, y + 34); g.lineTo(x + 50, y + 20); g.lineTo(x, y + 20); g.closePath();
    g.stroke(); g.fill();
  }
  grime(g, W, H, r, 20);
  return toTex(c, { repeat: true });
}

// Rolling billboards: four ads stacked in one 512x1024 texture; the city scrolls between them.
export const BOARD_FRAMES = 4;
export function billboardAtlas(i) {
  // portrait boards: four 256x512 frames stacked, each one whole painted poster (assets/art/posters-hd.webp)
  const W = 256, H = 512;
  const [c, g] = make(W, H * BOARD_FRAMES);
  const t = toTex(c);
  t.wrapT = THREE.RepeatWrapping;
  // each frame is shown with a small margin top and bottom (city.js matches it), so the next ad
  // never bleeds in along the edge
  t.repeat.set(1, BOARD_INSET / BOARD_FRAMES);
  const order = [0, 3, 5, 6].map((o) => (i * 2 + o) % POSTER_ADS.length);
  order.forEach((pi, k) => drawPoster(g, pi, 0, k * H, W, H, null));
  onArt('posters-hd', (im) => { order.forEach((pi, k) => drawPoster(g, pi, 0, k * H, W, H, im)); t.needsUpdate = true; });
  return t;
}

// a landscape ad (blimp panels): four posters side by side
export function billboardTexture(i) {
  const W = 512, H = 256;
  const [c, g] = make(W, H);
  const t = toTex(c);
  const draw = (im) => { g.fillStyle = '#0a0c1a'; g.fillRect(0, 0, W, H); for (let k = 0; k < 4; k++) drawPoster(g, (i + k) % POSTER_ADS.length, 4 + k * 127, 4, 123, H - 8, im); };
  draw(null);
  onArt('posters-hd', (im) => { draw(im); t.needsUpdate = true; });
  return t;
}

// one poster from the 4x2 sheet (each cell 256x512); a plain tinted card until the art loads
function drawPoster(g, pi, x, y, w, h, im) {
  const ad = POSTER_ADS[pi];
  if (im) {
    const cw = im.width / 4, ch = im.height / 2;
    g.drawImage(im, (pi % 4) * cw, (pi >> 2) * ch, cw, ch, x, y, w, h);
    return;
  }
  const bg = g.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, ad.b); bg.addColorStop(1, '#05060f');
  g.fillStyle = bg; g.fillRect(x, y, w, h);
  g.strokeStyle = ad.a; g.lineWidth = 6; g.strokeRect(x + 4, y + 4, w - 8, h - 8);
}

export const BOARD_INSET = 0.94;
// the eight painted posters, in the order they sit in posters-hd.webp (4 x 2); colours for the placeholder card
const POSTER_ADS = [
  { t: 'VOLT FIZZ', s: 'charge your run', a: '#3ff6ff', b: '#1a2a6a' },
  { t: 'HYPER KICK', s: 'kicks that fly', a: '#ff4df0', b: '#4a1a5a' },
  { t: 'NEON NOODLE', s: 'slurp at speed', a: '#ff9d3c', b: '#3a1a4a' },
  { t: 'RAIL GLIDE', s: 'board the night', a: '#3ff6ff', b: '#102a4a' },
  { t: 'SYNTH BEAT', s: 'feel the drop', a: '#ff4df0', b: '#2a1050' },
  { t: 'ASTRO BREW', s: 'cosmic coffee', a: '#ffd21a', b: '#4a2a10' },
  { t: 'ZIP EXPRESS', s: 'there yesterday', a: '#4dff8a', b: '#0a2a3a' },
  { t: 'PIXEL WEAR', s: 'wear the glow', a: '#c6ff3a', b: '#3a1050' },
];


let containerNormal = null;
export function containerTexture(color, label) {
  const W = 512, H = 256;
  const [c, g] = make(W, H);
  const [hc, hg] = make(W, H);
  const r = rng(color);
  g.fillStyle = hex(color); g.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 20) {
    const gr = g.createLinearGradient(x, 0, x + 20, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0.18)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.2)'); gr.addColorStop(1, 'rgba(255,255,255,0.18)');
    g.fillStyle = gr; g.fillRect(x, 0, 20, H);
    const hgr = hg.createLinearGradient(x, 0, x + 20, 0);
    hgr.addColorStop(0, '#fff'); hgr.addColorStop(0.5, '#333'); hgr.addColorStop(1, '#fff');
    hg.fillStyle = hgr; hg.fillRect(x, 0, 20, H);
  }
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, 0, W, 10); g.fillRect(0, H - 10, W, 10);
  g.font = '900 46px "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillText(label, W / 2, H / 2);
  grime(g, W, H, r, 30, '90,50,20');
  if (!containerNormal) containerNormal = heightToNormal(hc, 2.5, false); // corrugation is the same on every box
  return { map: toTex(c), normal: containerNormal };
}

// ------------------------------- props & fx --------------------------------
export function stripesTexture(a, b, n = 6) {
  // hazard stripes that mirror at the centre, so the barrier says "stop" rather than "go left/right"
  const [c, g] = make(256, 64);
  g.fillStyle = a; g.fillRect(0, 0, 256, 64);
  g.fillStyle = b;
  const w = 256 / n;
  g.save(); g.beginPath(); g.rect(0, 0, 128, 64); g.clip();
  for (let i = -2; i < n / 2 + 1; i++) { g.beginPath(); g.moveTo(i * w, 64); g.lineTo(i * w + w / 2, 64); g.lineTo(i * w + w, 0); g.lineTo(i * w + w / 2, 0); g.fill(); }
  g.restore();
  g.save(); g.translate(256, 0); g.scale(-1, 1); g.beginPath(); g.rect(0, 0, 128, 64); g.clip();
  for (let i = -2; i < n / 2 + 1; i++) { g.beginPath(); g.moveTo(i * w, 64); g.lineTo(i * w + w / 2, 64); g.lineTo(i * w + w, 0); g.lineTo(i * w + w / 2, 0); g.fill(); }
  g.restore();
  g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(0, 4, 256, 6);
  g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 4; g.strokeRect(2, 2, 252, 60);
  return toTex(c);
}

// overhead barrier: downward chevrons either side of DUCK, so it reads as "roll under"
export function chevronSignTextures() {
  const [c, g] = make(256, 96);
  const [ec, eg] = make(256, 96);
  g.fillStyle = '#16161c'; g.fillRect(0, 0, 256, 96);
  eg.fillStyle = '#000'; eg.fillRect(0, 0, 256, 96);
  for (const ctx of [g, eg]) {
    ctx.strokeStyle = '#ffcc1a'; ctx.lineWidth = 9; ctx.lineJoin = 'miter';
    for (const x of [34, 222]) for (const y of [26, 50]) { ctx.beginPath(); ctx.moveTo(x - 18, y); ctx.lineTo(x, y + 16); ctx.lineTo(x + 18, y); ctx.stroke(); }
    ctx.font = '900 44px "Arial Black", Impact, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffcc1a'; ctx.fillText('DUCK', 128, 51);
    ctx.strokeStyle = '#ff3355'; ctx.lineWidth = 6; ctx.strokeRect(4, 4, 248, 88);
  }
  return { map: toTex(c), emissive: toTex(ec) };
}

// rough-cut stone blocks for tunnel portals (tiles in world units: 1 repeat = 4m)
export function stoneTextures(base = '#8c8478') {
  const R = rng(77);
  const [c, g] = make(256, 256);
  const [hc, hg] = make(256, 256);
  g.fillStyle = '#4a4640'; g.fillRect(0, 0, 256, 256);
  hg.fillStyle = '#000'; hg.fillRect(0, 0, 256, 256);
  const rows = 6;
  for (let r = 0; r < rows; r++) {
    const y = (r * 256) / rows, h = 256 / rows;
    let x = r % 2 ? -30 : 0;
    while (x < 256) {
      const w = 50 + R() * 40;
      const col = new THREE.Color(base); const k = (0.82 + R() * 0.3) * 255;
      const blockCol = `rgb(${Math.min(255, col.r * k) | 0},${Math.min(255, col.g * k) | 0},${Math.min(255, col.b * k) | 0})`;
      g.fillStyle = blockCol;
      rr(g, x + 3, y + 3, w - 6, h - 6, 6); g.fill();
      for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(0,0,0,${R() * 0.12})`; g.fillRect(x + R() * w, y + R() * h, 3 + R() * 6, 2 + R() * 4); }
      const grd = hg.createRadialGradient(x + w / 2, y + h / 2, 2, x + w / 2, y + h / 2, w / 1.6);
      grd.addColorStop(0, '#fff'); grd.addColorStop(1, '#777');
      hg.fillStyle = grd; rr(hg, x + 3, y + 3, w - 6, h - 6, 6); hg.fill();
      if (x + w > 256) { // wrap the overhanging block so the texture tiles
        g.fillStyle = blockCol; rr(g, x + 3 - 256, y + 3, w - 6, h - 6, 6); g.fill();
        hg.fillStyle = '#ccc'; rr(hg, x + 3 - 256, y + 3, w - 6, h - 6, 6); hg.fill();
      }
      x += w;
    }
  }
  const map = toTex(c, { repeat: true });
  return { map, normal: heightToNormal(hc, 3) };
}

// station back wall: glossy white tiles with a coloured band
export function stationTileTexture(band) {
  const [c, g] = make(256, 256);
  g.fillStyle = '#e9ecef'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = band; g.fillRect(0, 150, 256, 36);
  g.fillStyle = '#20232a'; g.fillRect(0, 186, 256, 6);
  g.strokeStyle = 'rgba(70,80,90,0.35)'; g.lineWidth = 2;
  for (let y = 0; y <= 256; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  for (let y = 0; y < 256; y += 16) for (let x = ((y / 16) % 2) * 16; x <= 256; x += 32) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 16); g.stroke(); }
  g.fillStyle = '#5a5f68'; g.fillRect(0, 232, 256, 24);
  return toTex(c, { repeat: true });
}

export function rampTextures() {
  const [c, g] = make(256, 512);
  const [hc, hg] = make(256, 512);
  g.fillStyle = '#8d939b'; g.fillRect(0, 0, 256, 512);
  hg.fillStyle = '#808080'; hg.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 512; y += 22) for (let x = (y / 22 % 2) * 11; x < 256; x += 22) {
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.save(); g.translate(x, y); g.rotate(0.7); g.fillRect(-7, -2, 14, 4); g.restore();
    hg.fillStyle = '#ffffff'; hg.save(); hg.translate(x, y); hg.rotate(0.7); hg.fillRect(-7, -2, 14, 4); hg.restore();
  }
  for (const x of [0, 228]) {
    for (let y = 0; y < 512; y += 40) {
      g.fillStyle = '#ffcc1a'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 28, y + 20); g.lineTo(x + 28, y + 40); g.lineTo(x, y + 20); g.fill();
      g.fillStyle = '#1a1a1a'; g.beginPath(); g.moveTo(x, y + 20); g.lineTo(x + 28, y + 40); g.lineTo(x + 28, y + 60); g.lineTo(x, y + 40); g.fill();
    }
  }
  return { map: toTex(c), normal: heightToNormal(hc, 3, false) };
}

export function glowTexture(color = '#ffffff') {
  const [c, g] = make(128, 128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, color);
  grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return toTex(c);
}

// a four-point star for the glints that run across coins
export function sparkleTexture() {
  const [c, g] = make(128, 128);
  const core = g.createRadialGradient(64, 64, 0, 64, 64, 30);
  core.addColorStop(0, 'rgba(255,255,255,1)'); core.addColorStop(0.3, 'rgba(255,240,190,0.6)'); core.addColorStop(1, 'rgba(255,220,120,0)');
  g.fillStyle = core; g.fillRect(0, 0, 128, 128);
  for (const [w, h] of [[62, 3.2], [3.2, 62], [26, 1.6], [1.6, 26]]) {
    const rot = w === 26 || h === 26 ? Math.PI / 4 : 0;
    g.save(); g.translate(64, 64); g.rotate(rot);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, Math.max(w, h));
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,230,160,0)');
    g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, w, h, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  return toTex(c);
}

export function blobShadowTexture() {
  const [c, g] = make(64, 64);
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(0,0,0,0.6)'); grd.addColorStop(0.6, 'rgba(0,0,0,0.25)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return toTex(c);
}

export function streakTexture() {
  const [c, g] = make(16, 128);
  const grd = g.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.9)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(6, 0, 4, 128);
  return toTex(c);
}

export function skylineTexture(kind) {
  const W = 2048, H = 256;
  // silhouettes are drawn light so the tint can make them hazy by day and dark at night;
  // windows go on a separate layer that only glows after dark
  const [c, g] = make(W, H);
  const [lc, lg] = make(W, H);
  lg.fillStyle = '#000'; lg.fillRect(0, 0, W, H);
  const r = rng(kind.length * 13 + 5);
  const done = () => {
    const base = toTex(c, { repeat: true }), lights = toTex(lc, { repeat: true });
    // painted skyline (assets/art/skyline-<district>.webp + -lights) replaces the drawn one once loaded;
    // mirrored so the strip tiles without a seam
    if (kind === 'foundry') return { base, lights }; // drawn only: no painted skyline for the Foundry
    onArt('skyline-' + kind, (im) => { g.clearRect(0, 0, W, H); g.drawImage(im, 0, 0, W, H); base.wrapS = THREE.MirroredRepeatWrapping; base.needsUpdate = true; });
    onArt(`skyline-${kind}-lights`, (im) => { lg.fillStyle = '#000'; lg.fillRect(0, 0, W, H); lg.drawImage(im, 0, 0, W, H); lights.wrapS = THREE.MirroredRepeatWrapping; lights.needsUpdate = true; });
    return { base, lights };
  };
  if (kind === 'frost') {
    // snowy mountains with a little town of lit windows at their feet
    for (const [col, base, amp, snow] of [['#b8c6de', 120, 75, true], ['#93a4c4', 175, 45, false]]) {
      const pts = [];
      for (let x = 0; x <= W; x += 24) pts.push([x, base - Math.abs(Math.sin(x * 0.0045 + base)) * amp - Math.sin(x * 0.017) * amp * 0.25]);
      g.fillStyle = col; g.beginPath(); g.moveTo(0, H); for (const [x, y] of pts) g.lineTo(x, y); g.lineTo(W, H); g.fill();
      if (snow) {
        g.fillStyle = '#f4f8ff';
        g.beginPath(); g.moveTo(0, H);
        for (const [x, y] of pts) g.lineTo(x, y);
        for (let i = pts.length - 1; i >= 0; i--) g.lineTo(pts[i][0], pts[i][1] + 16 + Math.sin(pts[i][0] * 0.05) * 8);
        g.fill();
      }
    }
    for (let i = 0; i < 30; i++) {
      const x = r() * W, w = 20 + r() * 30, h = 18 + r() * 30;
      g.fillStyle = '#9aa6c0'; g.fillRect(x, H - h, w, h);
      g.fillStyle = '#f4f8ff'; g.fillRect(x - 2, H - h - 4, w + 4, 5);
      if (r() < 0.7) { lg.fillStyle = 'rgba(255,214,140,0.9)'; lg.fillRect(x + w / 3, H - h + 8, 5, 6); }
    }
    return done();
  }
  if (kind === 'foundry') {
    // mills and sheds with sawtooth roofs, chimneys, gas holders and glowing furnace mouths
    for (let layer = 0; layer < 2; layer++) {
      let x = 0;
      while (x < W) {
        const w = 70 + r() * 150, h = (layer ? 50 : 80) + r() * (layer ? 50 : 70);
        g.fillStyle = layer ? '#b4aca6' : '#d0c6bf';
        g.fillRect(x, H - h, w, h);
        // sawtooth roof
        g.beginPath(); g.moveTo(x, H - h);
        for (let sx = x; sx < x + w; sx += 22) { g.lineTo(sx + 16, H - h - 14); g.lineTo(sx + 16, H - h); g.lineTo(sx + 22, H - h); }
        g.lineTo(x + w, H - h); g.fill();
        if (r() < 0.55) { const cx = x + r() * w, ch = 70 + r() * 90; g.fillRect(cx, H - h - ch, 9, ch); g.fillRect(cx - 2, H - h - ch, 13, 5); lg.fillStyle = 'rgba(255,140,50,0.9)'; lg.fillRect(cx, H - h - ch - 2, 9, 3); }
        if (r() < 0.2) { g.beginPath(); g.ellipse(x + w / 2, H - h - 10, 34, 46, 0, Math.PI, 0); g.fill(); }
        for (let wy = H - h + 10; wy < H - 8; wy += 14) for (let wx = x + 6; wx < x + w - 6; wx += 12) if (r() < 0.16) { lg.fillStyle = r() < 0.6 ? 'rgba(255,150,60,0.9)' : 'rgba(255,214,140,0.85)'; lg.fillRect(wx, wy, 6, 5); }
        if (r() < 0.3) { lg.fillStyle = 'rgba(255,110,30,0.95)'; lg.fillRect(x + w * 0.3, H - 22, 18, 22); }
        x += w + r() * 14;
      }
    }
    return done();
  }
  if (kind === 'beach') {
    // rolling headlands with a few resort towers and a lighthouse
    for (const [col, base, amp] of [['#a8b4cc', 150, 60], ['#8f9cb8', 185, 40]]) {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, H);
      for (let x = 0; x <= W; x += 16) g.lineTo(x, base - Math.sin(x * 0.004 + base) * amp - Math.sin(x * 0.013) * amp * 0.3);
      g.lineTo(W, H); g.fill();
    }
    for (let i = 0; i < 9; i++) {
      const x = r() * W, w = 30 + r() * 40, h = 60 + r() * 70;
      g.fillStyle = '#a4afc6'; g.fillRect(x, H - 60 - h, w, h + 60);
      for (let wy = H - 55 - h; wy < H - 10; wy += 9) for (let wx = x + 4; wx < x + w - 4; wx += 8) if (r() < 0.25) { lg.fillStyle = 'rgba(255,214,140,0.85)'; lg.fillRect(wx, wy, 4, 4); }
    }
    const lx = W * 0.72;
    g.fillStyle = '#e8e2d8'; g.fillRect(lx, 60, 14, 80); g.fillStyle = '#d04a3a'; g.fillRect(lx, 80, 14, 12); g.fillRect(lx, 110, 14, 12);
    g.fillStyle = '#ffe9a0'; g.fillRect(lx - 2, 50, 18, 10); lg.fillStyle = '#ffe9a0'; lg.fillRect(lx - 2, 50, 18, 10);
    return done();
  }
  for (let layer = 0; layer < 2; layer++) {
    let x = 0;
    while (x < W) {
      const w = kind === 'harbor' ? 60 + r() * 140 : 30 + r() * 90;
      const tall = kind === 'downtown' ? 1.4 : kind === 'harbor' ? 0.6 : 1;
      const h = ((layer ? 60 : 110) + r() * (layer ? 90 : 120)) * tall;
      g.fillStyle = layer ? '#b4bccb' : '#d3d9e3';
      g.fillRect(x, H - h, w, h);
      if (kind === 'harbor' && r() < 0.25) {
        // crane silhouette
        g.fillRect(x + w / 2, H - h - 90, 6, 90); g.fillRect(x + w / 2 - 50, H - h - 90, 120, 6);
      }
      if (r() < 0.3) g.fillRect(x + w / 2 - 2, H - h - 25, 4, 25);
      for (let wy = H - h + 8; wy < H - 6; wy += 10) for (let wx = x + 5; wx < x + w - 5; wx += 9) {
        if (r() < 0.2) { lg.fillStyle = r() < 0.7 ? 'rgba(255,214,140,0.85)' : 'rgba(140,230,255,0.85)'; lg.fillRect(wx, wy, 4, 5); }
      }
      x += w + r() * 10;
    }
  }
  return done();
}

export function letterTexture(ch) {
  const [c, g] = make(128, 128);
  const grd = g.createRadialGradient(64, 54, 10, 64, 64, 62);
  grd.addColorStop(0, '#fff6c0'); grd.addColorStop(0.5, '#ffb41a'); grd.addColorStop(1, '#9a4a00');
  g.fillStyle = grd; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fill();
  g.lineWidth = 6; g.strokeStyle = '#fff'; g.stroke();
  g.font = '900 78px "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 10; g.strokeStyle = '#3a1a00'; g.strokeText(ch, 64, 70);
  g.fillStyle = '#fff'; g.fillText(ch, 64, 70);
  return toTex(c);
}

export function mysteryTextures() {
  const [c, g] = make(128, 128);
  const grd = g.createLinearGradient(0, 0, 128, 128);
  grd.addColorStop(0, '#b56bff'); grd.addColorStop(1, '#5a1fb0');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#ffd21a'; g.lineWidth = 10; g.strokeRect(5, 5, 118, 118);
  g.font = '900 84px "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 10; g.strokeStyle = '#2a0a50'; g.strokeText('?', 64, 70);
  g.fillStyle = '#ffd21a'; g.fillText('?', 64, 70);
  const t = toTex(c);
  onArt('mystery-box', (im) => { g.drawImage(im, 0, 0, 128, 128); t.needsUpdate = true; }); // painted face
  return t;
}

export const PCOLORS = { slowmo: '#7d9bff', magnet: '#ff3d5a', jetpack: '#ff9d1a', spring: '#38e86b', x2: '#ffd21a', shield: '#3fc6ff', turbo: '#ff4df0', hover: '#3ff6ff', headstart: '#ff9d1a', booster: '#ffd21a', mystery: '#b56bff' };

export function iconTexture(type) {
  const S = 128;
  const [c, g] = make(S, S);
  const col = PCOLORS[type] || '#fff';
  const grd = g.createRadialGradient(54, 50, 6, 64, 64, 62);
  grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.4, col); grd.addColorStop(1, shade(parseInt(col.slice(1), 16), -110));
  const disc = () => { g.clearRect(0, 0, S, S); g.fillStyle = grd; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill(); };
  disc();
  drawIcon(g, type, 64, 64, 1);
  const t = toTex(c);
  // the painted power-up icon (assets/art/pu-<type>.webp) on a darker disc, once it loads
  onArt('pu-' + type, (im) => {
    disc();
    g.fillStyle = 'rgba(8,10,24,0.45)'; g.beginPath(); g.arc(64, 64, 50, 0, 7); g.fill();
    g.drawImage(im, 16, 16, 96, 96);
    t.needsUpdate = true;
  });
  return t;
}

export function drawIcon(g, type, cx, cy, s) {
  g.save();
  g.translate(cx, cy); g.scale(s, s);
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = '#1a1a24'; g.fillStyle = '#fff';
  switch (type) {
    case 'magnet':
      g.lineWidth = 16; g.strokeStyle = '#1a1a24';
      g.beginPath(); g.arc(0, -2, 22, Math.PI, 0); g.lineTo(22, 24); g.moveTo(-22, -2); g.lineTo(-22, 24); g.stroke();
      g.lineWidth = 10; g.strokeStyle = '#ffffff';
      g.beginPath(); g.arc(0, -2, 22, Math.PI, 0); g.lineTo(22, 14); g.moveTo(-22, -2); g.lineTo(-22, 14); g.stroke();
      g.strokeStyle = '#c8ced8';
      g.beginPath(); g.moveTo(-22, 17); g.lineTo(-22, 24); g.moveTo(22, 17); g.lineTo(22, 24); g.stroke();
      break;
    case 'jetpack': case 'headstart':
      g.fillStyle = '#1a1a24';
      rr(g, -26, -30, 22, 48, 9); g.fill(); rr(g, 4, -30, 22, 48, 9); g.fill();
      g.fillStyle = '#fff';
      rr(g, -22, -26, 14, 40, 6); g.fill(); rr(g, 8, -26, 14, 40, 6); g.fill();
      g.fillStyle = '#ffe14d';
      g.beginPath(); g.moveTo(-23, 20); g.lineTo(-15, 40); g.lineTo(-7, 20); g.fill();
      g.beginPath(); g.moveTo(7, 20); g.lineTo(15, 40); g.lineTo(23, 20); g.fill();
      break;
    case 'spring':
      g.lineWidth = 7; g.strokeStyle = '#1a1a24';
      g.beginPath();
      for (let i = 0; i <= 6; i++) { const y = 26 - i * 8; g.lineTo(i % 2 ? 14 : -14, y); }
      g.stroke();
      g.fillStyle = '#1a1a24'; rr(g, -26, -36, 52, 18, 7); g.fill();
      g.fillStyle = '#fff'; rr(g, -22, -33, 44, 12, 5); g.fill();
      break;
    case 'x2': case 'booster':
      g.font = '900 52px "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 8; g.strokeStyle = '#1a1a24';
      g.strokeText(type === 'x2' ? 'x2' : '+5', 0, 4); g.fillStyle = '#fff'; g.fillText(type === 'x2' ? 'x2' : '+5', 0, 4);
      break;
    case 'shield':
      g.lineWidth = 8; g.strokeStyle = '#1a1a24'; g.fillStyle = '#fff';
      g.beginPath(); g.moveTo(0, -32); g.lineTo(26, -20); g.lineTo(22, 10); g.lineTo(0, 32); g.lineTo(-22, 10); g.lineTo(-26, -20); g.closePath();
      g.stroke(); g.fill();
      g.fillStyle = '#3fc6ff';
      g.beginPath(); g.moveTo(0, -20); g.lineTo(14, -13); g.lineTo(12, 6); g.lineTo(0, 20); g.closePath(); g.fill();
      break;
    case 'turbo':
      g.lineWidth = 8; g.strokeStyle = '#1a1a24'; g.fillStyle = '#fff';
      g.beginPath(); g.moveTo(6, -36); g.lineTo(-20, 4); g.lineTo(-2, 4); g.lineTo(-8, 36); g.lineTo(20, -6); g.lineTo(2, -6); g.closePath();
      g.stroke(); g.fill();
      break;
    case 'hover':
      g.fillStyle = '#1a1a24'; rr(g, -38, -11, 76, 22, 11); g.fill();
      g.fillStyle = '#fff'; rr(g, -34, -7, 68, 14, 7); g.fill();
      g.fillStyle = '#3ff6ff'; g.fillRect(-22, 12, 12, 7); g.fillRect(10, 12, 12, 7);
      break;
    case 'mystery':
      g.font = '900 64px "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 9; g.strokeStyle = '#1a1a24'; g.strokeText('?', 0, 4); g.fillStyle = '#fff'; g.fillText('?', 0, 4);
      break;
    case 'slowmo':
      g.lineWidth = 8; g.strokeStyle = '#1a1a24'; g.fillStyle = '#fff';
      g.beginPath(); g.arc(0, 2, 30, 0, Math.PI * 2); g.fill(); g.stroke();
      g.lineWidth = 6;
      g.beginPath(); g.moveTo(0, 2); g.lineTo(0, -18); g.moveTo(0, 2); g.lineTo(14, 12); g.stroke();
      g.fillStyle = '#1a1a24'; g.fillRect(-8, -40, 16, 8);
      break;
    case 'trophy':
      g.fillStyle = '#1a1a24'; rr(g, -26, -32, 52, 40, 12); g.fill(); g.fillRect(-6, 6, 12, 18); rr(g, -20, 22, 40, 12, 4); g.fill();
      g.fillStyle = '#fff'; rr(g, -21, -27, 42, 31, 9); g.fill(); g.fillRect(-2, 6, 4, 16); rr(g, -16, 25, 32, 6, 3); g.fill();
      break;
  }
  g.restore();
}

export function iconDataURL(type, size = 64, withBg = false) {
  const [c, g] = make(size, size);
  if (withBg) {
    const col = PCOLORS[type] || '#888';
    const grd = g.createRadialGradient(size * 0.42, size * 0.4, 2, size / 2, size / 2, size / 2);
    grd.addColorStop(0, '#fff'); grd.addColorStop(0.45, col); grd.addColorStop(1, shade(parseInt(col.slice(1), 16), -100));
    g.fillStyle = grd; g.beginPath(); g.arc(size / 2, size / 2, size / 2 - 1, 0, 7); g.fill();
  }
  drawIcon(g, type, size / 2, size / 2, size / (withBg ? 128 : 100));
  return c.toDataURL();
}

export function boardTexture(design) {
  const [c, g] = make(128, 512);
  g.fillStyle = hex(design.base); g.fillRect(0, 0, 128, 512);
  g.fillStyle = hex(design.accent);
  switch (design.pattern) {
    case 'stripes': for (let y = 0; y < 512; y += 64) g.fillRect(0, y, 128, 24); break;
    case 'signal': {
      // a row of railway signal lamps down the deck, with a hazard edge
      g.fillStyle = '#2a2d33'; g.fillRect(14, 0, 100, 512);
      ['#ff2a3a', '#ffa646', '#3dff7a', '#ffa646', '#ff2a3a', '#3dff7a'].forEach((col, i) => {
        const y = 52 + i * 82;
        g.fillStyle = '#0b0c0e'; g.beginPath(); g.arc(64, y, 28, 0, 7); g.fill();
        g.fillStyle = col; g.beginPath(); g.arc(64, y, 20, 0, 7); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.arc(57, y - 7, 6, 0, 7); g.fill();
      });
      g.fillStyle = '#ffa646';
      for (let y = 0; y < 512; y += 32) { g.fillRect(0, y, 10, 16); g.fillRect(118, y + 16, 10, 16); }
      break;
    }
    case 'flames':
      for (let x = 0; x < 128; x += 32) { g.beginPath(); g.moveTo(x, 512); g.quadraticCurveTo(x + 4, 300, x + 16, 260 + (x % 64)); g.quadraticCurveTo(x + 28, 300, x + 32, 512); g.fill(); }
      break;
    case 'stars':
      for (let i = 0; i < 14; i++) { const x = 20 + (i * 37) % 90, y = 20 + i * 34; g.beginPath(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5, rad = k % 2 ? 6 : 14; g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); } g.fill(); }
      break;
    case 'circuit':
      g.strokeStyle = hex(design.accent); g.lineWidth = 5;
      for (let i = 0; i < 10; i++) { g.beginPath(); let x = 20 + i * 10, y = 0; g.moveTo(x, y); while (y < 512) { y += 30; if (i % 2) x += (y % 60 ? 15 : -15); g.lineTo(x, y); } g.stroke(); }
      break;
    case 'aurora':
      for (let y = 0; y < 512; y += 4) {
        g.fillStyle = `hsla(${(160 + Math.sin(y * 0.02) * 60 + y * 0.2) % 360},90%,60%,0.85)`;
        g.fillRect(20 + Math.sin(y * 0.03) * 20, y, 88, 4);
      }
      break;
    case 'carbon':
      for (let y = 0; y < 512; y += 12) for (let x = 0; x < 128; x += 12) { g.fillStyle = ((x + y) / 12) % 2 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.2)'; g.fillRect(x, y, 12, 12); }
      g.fillStyle = hex(design.accent); g.fillRect(0, 230, 128, 14); g.fillRect(0, 268, 128, 6);
      break;
    case 'checker':
      for (let y = 0; y < 512; y += 32) for (let x = (y / 32) % 2 ? 32 : 0; x < 128; x += 64) g.fillRect(x, y, 32, 32);
      break;
    case 'split':
      g.beginPath(); g.moveTo(0, 0); g.lineTo(128, 0); g.lineTo(0, 512); g.fill();
      g.fillStyle = hex(design.glow); g.fillRect(0, 252, 128, 8);
      break;
    case 'waves':
      g.strokeStyle = hex(design.accent); g.lineWidth = 9;
      for (let y = 30; y < 512; y += 46) { g.beginPath(); for (let x = 0; x <= 128; x += 4) g.lineTo(x, y + Math.sin(x * 0.07) * 10); g.stroke(); }
      break;
    default: g.fillRect(54, 0, 20, 512);
  }
  g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 6; g.strokeRect(3, 3, 122, 506);
  drawDeckStickers(g, design.stickers);
  const t = toTex(c);
  // the painted deck graphic (assets/art/deck-<id>.webp) replaces the drawn pattern once it loads,
  // unless the board editor repainted it
  if (design.id && design.art !== false) onArt('deck-' + design.id, (im) => {
    g.fillStyle = '#0b1225'; g.fillRect(0, 0, 128, 512);
    g.drawImage(im, 0, 0, 128, 512);
    drawDeckStickers(g, design.stickers);
    t.needsUpdate = true;
  });
  return t;
}

// die-cut stickers from the board editor, down the middle of the deck
const STICKER_Y = [[256], [170, 342], [110, 256, 402]];
export function drawSticker(g, id, x, y, r) {
  const pal = { star: '#ffd21a', bolt: '#3ff6ff', heart: '#ff3d7f', smile: '#ffd21a', crown: '#ffc23a', flame: '#ff6a1a', eye: '#7a5cff', note: '#ff4df0', paw: '#ff9e5a', skull: '#f4f1ea', planet: '#4dff88', r: '#ff4df0' };
  const shape = (k) => {
    g.beginPath();
    switch (id) {
      case 'star': for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.45 * k : r * k; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); break;
      case 'bolt': [[0.15, -1], [-0.55, 0.12], [-0.02, 0.12], [-0.2, 1], [0.6, -0.2], [0.05, -0.2], [0.3, -1]].forEach(([a, b], i) => (i ? g.lineTo : g.moveTo).call(g, x + a * r * k, y + b * r * k)); g.closePath(); break;
      case 'heart': g.moveTo(x, y + r * 0.85 * k); g.bezierCurveTo(x - r * 1.3 * k, y - r * 0.1 * k, x - r * 0.6 * k, y - r * 1.05 * k, x, y - r * 0.4 * k); g.bezierCurveTo(x + r * 0.6 * k, y - r * 1.05 * k, x + r * 1.3 * k, y - r * 0.1 * k, x, y + r * 0.85 * k); break;
      case 'crown': [[-1, 0.7], [-1, -0.5], [-0.5, 0.05], [0, -0.85], [0.5, 0.05], [1, -0.5], [1, 0.7]].forEach(([a, b], i) => (i ? g.lineTo : g.moveTo).call(g, x + a * r * 0.9 * k, y + b * r * k)); g.closePath(); break;
      case 'flame': g.moveTo(x, y - r * k); g.quadraticCurveTo(x + r * 0.95 * k, y, x + r * 0.55 * k, y + r * 0.75 * k); g.quadraticCurveTo(x, y + r * 1.05 * k, x - r * 0.55 * k, y + r * 0.75 * k); g.quadraticCurveTo(x - r * 0.95 * k, y, x, y - r * k); break;
      case 'eye': g.ellipse(x, y, r * k, r * 0.62 * k, 0, 0, 7); break;
      case 'paw': g.arc(x, y + r * 0.3 * k, r * 0.55 * k, 0, 7); for (const [a, b] of [[-0.62, -0.42], [-0.22, -0.78], [0.22, -0.78], [0.62, -0.42]]) { g.moveTo(x + a * r * k + r * 0.24 * k, y + b * r * k); g.arc(x + a * r * k, y + b * r * k, r * 0.24 * k, 0, 7); } break;
      case 'planet': g.arc(x, y, r * 0.62 * k, 0, 7); g.moveTo(x + r * k, y); g.ellipse(x, y, r * k, r * 0.3 * k, -0.4, 0, 7); break;
      case 'note': g.arc(x - r * 0.35 * k, y + r * 0.55 * k, r * 0.38 * k, 0, 7); g.rect(x - r * 0.1 * k, y - r * 0.95 * k, r * 0.2 * k, r * 1.5 * k); g.rect(x - r * 0.1 * k, y - r * 0.95 * k, r * 0.75 * k, r * 0.28 * k); break;
      default: g.arc(x, y, r * k, 0, 7);
    }
  };
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 6; g.shadowOffsetY = 2;
  g.fillStyle = '#fff'; shape(1.22); g.fill(); // the white die-cut edge
  g.shadowColor = 'transparent';
  g.fillStyle = pal[id] || '#fff'; shape(1); g.fill();
  g.fillStyle = '#15121e'; g.strokeStyle = '#15121e'; g.lineWidth = r * 0.12; g.lineCap = 'round';
  if (id === 'smile') { g.beginPath(); g.arc(x - r * 0.32, y - r * 0.22, r * 0.12, 0, 7); g.arc(x + r * 0.32, y - r * 0.22, r * 0.12, 0, 7); g.fill(); g.beginPath(); g.arc(x, y + r * 0.05, r * 0.5, 0.35, Math.PI - 0.35); g.stroke(); }
  if (id === 'eye') { g.beginPath(); g.arc(x, y, r * 0.36, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x - r * 0.12, y - r * 0.12, r * 0.1, 0, 7); g.fill(); }
  if (id === 'skull') { g.beginPath(); g.arc(x - r * 0.34, y, r * 0.22, 0, 7); g.arc(x + r * 0.34, y, r * 0.22, 0, 7); g.fill(); g.beginPath(); g.moveTo(x, y + r * 0.25); g.lineTo(x - r * 0.1, y + r * 0.45); g.lineTo(x + r * 0.1, y + r * 0.45); g.fill(); g.fillRect(x - r * 0.45, y + r * 0.62, r * 0.9, r * 0.12); }
  if (id === 'planet') { g.globalAlpha = 0.35; g.beginPath(); g.arc(x - r * 0.2, y - r * 0.2, r * 0.18, 0, 7); g.fill(); }
  if (id === 'r') { g.font = `900 ${r * 1.4}px "Arial Black", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText('R', x, y + r * 0.08); }
  g.restore();
}
function drawDeckStickers(g, list) {
  if (!list || !list.length) return;
  const ys = STICKER_Y[Math.min(list.length, 3) - 1];
  list.slice(0, 3).forEach((id, i) => drawSticker(g, id, 64, ys[i], 30));
}

// sticker chip images for the board editor
const _stk = {};
export function stickerDataURL(id) {
  if (_stk[id]) return _stk[id];
  const [c, g] = make(64, 64);
  drawSticker(g, id, 32, 32, 22);
  return (_stk[id] = c.toDataURL());
}

export function crateTexture() {
  const [c, g] = make(256, 256);
  const r = rng(77);
  g.fillStyle = '#b07a42'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    const v = (150 + r() * 40) | 0;
    g.fillStyle = `rgb(${v + 30},${v - 10},${v - 60})`; g.fillRect(0, y + 2, 256, 28);
    g.fillStyle = 'rgba(60,30,10,0.35)';
    for (let k = 0; k < 6; k++) g.fillRect(r() * 256, y + 4 + r() * 22, 30 + r() * 60, 1.5);
  }
  g.strokeStyle = '#6a4220'; g.lineWidth = 18; g.strokeRect(9, 9, 238, 238);
  g.beginPath(); g.moveTo(18, 18); g.lineTo(238, 238); g.stroke();
  g.fillStyle = 'rgba(20,10,0,0.55)'; g.font = '900 34px sans-serif'; g.textAlign = 'center'; g.fillText('FRAGILE', 128, 140);
  const t = toTex(c);
  onArt('crate', (im) => { g.drawImage(im, 0, 0, 256, 256); t.needsUpdate = true; });
  return t;
}

// Painted train skins (assets/art/train-*.webp). The regular train is painted slate with cyan
// trim; each colour scheme recolours the trim and tints the body. The emissive map keeps the trim
// (it glows after dark) and, on the cab, the headlights and destination display.
export function paintTrainArt(name, mapTex, emTex, trimHex, recolor, front) {
  onArt(name, (im) => {
    const mc = mapTex.image, ec = emTex && emTex.image;
    const W = mc.width, H = mc.height;
    const g = mc.getContext('2d', { willReadFrequently: true });
    g.drawImage(im, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H), p = d.data;
    const eg = ec && ec.getContext('2d');
    const e = eg ? eg.createImageData(W, H) : null;
    const tr = (trimHex >> 16) & 255, tg = (trimHex >> 8) & 255, tb = trimHex & 255;
    for (let i = 0; i < p.length; i += 4) {
      const r = p[i], gg = p[i + 1], b = p[i + 2];
      const neon = b > r + 60 && gg > r + 40; // the painted cyan trim
      const lum = Math.max(r, gg, b) / 255;
      if (neon && recolor) { p[i] = tr * lum; p[i + 1] = tg * lum; p[i + 2] = tb * lum; }
      else if (recolor) { p[i] = r * 0.85 + tr * lum * 0.15; p[i + 1] = gg * 0.85 + tg * lum * 0.15; p[i + 2] = b * 0.85 + tb * lum * 0.15; }
      if (e) {
        const lit = neon || (front && r > 225 && gg > 225 && b > 225);
        e.data[i] = lit ? p[i] : 0; e.data[i + 1] = lit ? p[i + 1] : 0; e.data[i + 2] = lit ? p[i + 2] : 0; e.data[i + 3] = 255;
      }
    }
    g.putImageData(d, 0, 0);
    mapTex.needsUpdate = true;
    if (e) { eg.putImageData(e, 0, 0); emTex.needsUpdate = true; }
  });
}

export function hazardTexture(a = '#ffcc1a', b = '#1a1a1a') {
  const [c, g] = make(256, 64);
  g.fillStyle = a; g.fillRect(0, 0, 256, 64);
  g.fillStyle = b;
  for (let x = -64; x < 320; x += 48) { g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 24, 64); g.lineTo(x + 56, 0); g.lineTo(x + 32, 0); g.fill(); }
  return toTex(c, { repeat: true });
}

export function duckSignTextures() {
  const [c, g] = make(256, 96);
  const [ec, eg] = make(256, 96);
  for (const [ctx, bg] of [[g, '#120a22'], [eg, '#000']]) {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 256, 96);
    ctx.font = '900 58px "Arial Black", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = '#ff4df0'; ctx.shadowBlur = 16; ctx.fillStyle = '#ff4df0'; ctx.fillText('DUCK!', 128, 50);
    ctx.shadowBlur = 0; ctx.strokeStyle = '#3ff6ff'; ctx.lineWidth = 6; ctx.strokeRect(5, 5, 246, 86);
  }
  return { map: toTex(c), emissive: toTex(ec) };
}

export function gateSignTexture(text, a = '#ffd21a', b = '#ff9d1a') {
  const [c, g] = make(512, 128);
  const bg = g.createLinearGradient(0, 0, 512, 0);
  bg.addColorStop(0, '#2a1800'); bg.addColorStop(0.5, '#4a2a00'); bg.addColorStop(1, '#2a1800');
  g.fillStyle = bg; rr(g, 0, 0, 512, 128, 24); g.fill();
  g.strokeStyle = a; g.lineWidth = 8; rr(g, 6, 6, 500, 116, 20); g.stroke();
  g.font = '900 64px "Arial Black", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const fill = g.createLinearGradient(0, 30, 0, 100); fill.addColorStop(0, '#fff6c0'); fill.addColorStop(1, b);
  g.lineWidth = 10; g.strokeStyle = '#3a1a00'; g.strokeText(text, 256, 68);
  g.shadowColor = a; g.shadowBlur = 18; g.fillStyle = fill; g.fillText(text, 256, 68);
  return toTex(c);
}

export function umbrellaTexture(a, b) {
  const [c, g] = make(256, 64);
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? a : b; g.fillRect(i * 32, 0, 32, 64); }
  return toTex(c);
}

// vending machine front: glowing drink rows under an invented brand
export function vendingTextures(seed) {
  const [c, g] = make(128, 256);
  const [ec, eg] = make(128, 256);
  const r = rng(seed * 31 + 7);
  const brand = [['SKY COLA', '#ff3d5a'], ['ZOOM ZAP', '#3ff6ff'], ['FIZZ 9', '#7dff4d']][seed % 3];
  g.fillStyle = brand[1]; g.fillRect(0, 0, 128, 256);
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 200, 128, 56);
  g.fillStyle = '#10131a'; g.fillRect(10, 30, 80, 150);
  eg.fillStyle = '#000'; eg.fillRect(0, 0, 128, 256);
  eg.fillStyle = '#d8e8ff'; eg.fillRect(10, 30, 80, 150);
  for (let row = 0; row < 5; row++) for (let col = 0; col < 4; col++) {
    const x = 14 + col * 19, y = 36 + row * 29;
    const cc = ['#ff3d5a', '#3ff6ff', '#ffd21a', '#7dff4d', '#ff7cf5'][(r() * 5) | 0];
    g.fillStyle = cc; rr(g, x, y, 13, 22, 4); g.fill();
    eg.fillStyle = cc; rr(eg, x, y, 13, 22, 4); eg.fill();
  }
  g.font = '900 16px "Arial Black", sans-serif'; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText(brand[0], 64, 22);
  eg.font = g.font; eg.textAlign = 'center'; eg.fillStyle = '#ffffff'; eg.fillText(brand[0], 64, 22);
  g.fillStyle = '#20242c'; g.fillRect(96, 60, 24, 40); g.fillRect(20, 205, 70, 24);
  eg.fillStyle = '#ff4040'; eg.fillRect(100, 66, 6, 4); eg.fillStyle = '#40ff60'; eg.fillRect(110, 66, 6, 4);
  return { map: toTex(c), emissive: toTex(ec) };
}

// amber LED departure board text that scrolls (repeat-wrapped)
export function ledBoardTexture() {
  const W = 1024, H = 64;
  const [c, g] = make(W, H);
  g.fillStyle = '#0a0806'; g.fillRect(0, 0, W, H);
  g.font = '700 30px "Courier New", monospace'; g.textBaseline = 'middle';
  g.fillStyle = '#ffae2a'; g.shadowColor = '#ff9a1a'; g.shadowBlur = 8;
  g.fillText('NR LINE 1  OLD TOWN 2 MIN  ·  LINE 4  HARBOR 6 MIN  ·  MIND THE GAP  ·  ', 8, 34);
  g.shadowBlur = 0;
  g.fillStyle = 'rgba(0,0,0,0.35)';
  for (let x = 0; x < W; x += 3) g.fillRect(x, 0, 1, H);
  for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
  return toTex(c, { repeat: true });
}

export function clockFaceTexture() {
  const [c, g] = make(128, 128);
  g.fillStyle = '#f8f6f0'; g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.fill();
  g.lineWidth = 6; g.strokeStyle = '#20242c'; g.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.lineWidth = i % 3 ? 3 : 6;
    g.beginPath(); g.moveTo(64 + Math.sin(a) * 44, 64 - Math.cos(a) * 44); g.lineTo(64 + Math.sin(a) * 54, 64 - Math.cos(a) * 54); g.stroke();
  }
  return toTex(c);
}

export function verticalFadeTexture() {
  const [c, g] = make(8, 128);
  const gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = gr; g.fillRect(0, 0, 8, 128);
  return toTex(c);
}
