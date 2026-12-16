// Share card: a 1080x1350 picture of a finished run, drawn over a frame of the game.
import { MOVES } from './moves.js';
import { tr } from './strings.js';
import { artImg, artReady } from './art.js';

// warm the cache so the images are ready by the time a run ends
export function preloadShareArt(runnerId) { artImg('logo'); if (runnerId) artImg('portrait-' + runnerId); }

export function makeShareCard(game, r) {
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  // the 3D scene as the backdrop: render a frame and copy it in the same tick
  try {
    game.renderer.render(game.scene, game.camera);
    const src = game.renderer.domElement;
    const s = Math.max(W / src.width, H / src.height);
    g.drawImage(src, (W - src.width * s) / 2, (H - src.height * s) / 2, src.width * s, src.height * s);
  } catch (e) { /* no frame: plain background below */ }
  const shade = g.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, 'rgba(5,6,18,0.82)'); shade.addColorStop(0.45, 'rgba(5,6,18,0.45)'); shade.addColorStop(1, 'rgba(5,6,18,0.92)');
  g.fillStyle = shade; g.fillRect(0, 0, W, H);
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const font = (wt, px, italic = false) => `${italic ? 'italic ' : ''}${wt} ${px}px "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;
  // logo: the painted wordmark when it has loaded, drawn text otherwise
  const logo = artImg('logo');
  if (artReady(logo)) {
    const lw = 860, lh = lw * logo.naturalHeight / logo.naturalWidth;
    g.save(); g.translate(W / 2, 175); g.rotate(-0.05); g.drawImage(logo, -lw / 2, -lh / 2, lw, lh); g.restore();
  } else {
    g.save(); g.translate(W / 2, 170); g.rotate(-0.06);
    g.font = font(900, 120, true);
    g.shadowColor = '#3ff6ff'; g.shadowBlur = 30; g.fillStyle = '#fff'; g.fillText('NEON', 0, 0);
    g.shadowColor = '#ff4df0'; g.fillStyle = '#3ff6ff'; g.fillText('RAILS', 0, 108);
    g.restore(); g.shadowBlur = 0;
  }
  // mode line
  g.font = font(800, 34);
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.fillText(tr(r.modeLabel), W / 2, 400);
  // score
  g.font = font(900, 190);
  g.shadowColor = '#3ff6ff'; g.shadowBlur = 40; g.fillStyle = '#fff';
  g.fillText(r.score.toLocaleString(), W / 2, 600);
  g.shadowBlur = 0;
  if (r.isBest) {
    g.fillStyle = '#ffd21a';
    roundRect(g, W / 2 - 170, 640, 340, 70, 18); g.fill();
    g.fillStyle = '#2a1a00'; g.font = font(900, 40); g.fillText(tr('NEW BEST!'), W / 2, 690);
  }
  // stats
  const stats = [[tr('DISTANCE'), `${r.dist.toLocaleString()}m`], [tr('COINS'), r.coins.toLocaleString()], [tr('BEST COMBO'), `x${r.combo}`]];
  stats.forEach(([k, v], i) => {
    const x = 90 + i * 310;
    g.fillStyle = 'rgba(255,255,255,0.08)'; roundRect(g, x, 770, 280, 150, 24); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = font(800, 28); g.fillText(k, x + 140, 825);
    g.fillStyle = '#fff'; g.font = font(900, 58); g.fillText(v, x + 140, 892);
  });
  // the run's highlights (up to three frames) take the place of the top moves
  const hl = (game.bestHighlights ? game.bestHighlights() : []);
  if (hl.length) {
    const tw = 290, th = 181, gap = 24, x0 = (W - (hl.length * tw + (hl.length - 1) * gap)) / 2, y0 = 960;
    hl.forEach((h, i) => {
      const x = x0 + i * (tw + gap);
      g.save(); roundRect(g, x, y0, tw, th, 18); g.clip(); g.drawImage(h.c, x, y0, tw, th);
      const sh = g.createLinearGradient(0, y0 + th * 0.55, 0, y0 + th); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.75)');
      g.fillStyle = sh; g.fillRect(x, y0, tw, th); g.restore();
      g.strokeStyle = '#3ff6ff'; g.lineWidth = 4; roundRect(g, x, y0, tw, th, 18); g.stroke();
      g.fillStyle = '#fff'; g.font = font(900, 26, true); g.fillText(tr(h.label), x + tw / 2, y0 + th - 16);
    });
  }
  // top moves
  const moves = hl.length ? [] : MOVES.filter((m) => r.moves[m.id]).sort((a, b) => r.moves[b.id] - r.moves[a.id]).slice(0, 3);
  if (moves.length) {
    g.font = font(800, 28); g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillText(tr('BEST MOVES'), W / 2, 990);
    const labels = moves.map((m) => `${m.name} ${m.id === 'grind' ? r.moves[m.id] + 'm' : '×' + r.moves[m.id]}`);
    g.font = font(900, 34);
    const widths = labels.map((l) => g.measureText(l).width + 56);
    let x = (W - widths.reduce((a, b) => a + b + 20, -20)) / 2;
    moves.forEach((m, i) => {
      g.strokeStyle = m.color; g.lineWidth = 4; roundRect(g, x, 1015, widths[i], 66, 20); g.stroke();
      g.fillStyle = m.color; g.fillText(labels[i], x + widths[i] / 2, 1060);
      x += widths[i] + 20;
    });
  }
  // footer: the runner's portrait next to who ran and where they got to
  const line1 = tr(`${r.runner} · reached ${r.district}`);
  const line2 = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  const pic = r.runnerId ? artImg('portrait-' + r.runnerId) : null;
  if (artReady(pic)) {
    const P = 130, gap = 28;
    g.font = font(800, 34); const tw = Math.max(g.measureText(line1).width, (g.font = font(700, 28), g.measureText(line2).width));
    const x0 = (W - (P + gap + tw)) / 2, py = 1150;
    g.save(); roundRect(g, x0, py, P, P, 30); g.clip();
    g.drawImage(pic, pic.naturalWidth * 0.12, 0, pic.naturalWidth * 0.76, pic.naturalWidth * 0.76, x0, py, P, P); g.restore();
    g.strokeStyle = '#3ff6ff'; g.lineWidth = 4; roundRect(g, x0, py, P, P, 30); g.stroke();
    g.textAlign = 'left';
    g.font = font(800, 34); g.fillStyle = '#fff'; g.fillText(line1, x0 + P + gap, py + 58);
    g.font = font(700, 28); g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillText(line2, x0 + P + gap, py + 102);
    g.textAlign = 'center';
  } else {
    g.font = font(800, 34); g.fillStyle = '#fff';
    g.fillText(line1, W / 2, 1210);
    g.font = font(700, 28); g.fillStyle = 'rgba(255,255,255,0.55)';
    g.fillText(line2, W / 2, 1260);
  }
  return c;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
