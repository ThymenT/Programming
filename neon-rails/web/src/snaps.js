// Snap requests: one photo-mode challenge a day ("in mid-air in the Harbor, from the front").
// The game checks the frozen scene when the shutter fires (where you are, what the runner is
// doing, the camera, face and filter) and pays a sticker and coins, once a day.
import { DISTRICTS, districtAt } from './city.js';

const ACTIONS = [
  { id: 'air', text: 'in mid-air', test: (g) => !g.p.grounded && !(g.pw.jetpack > 0) },
  { id: 'roof', text: 'on a train roof', test: (g) => !!g.p.onRoof },
  { id: 'roll', text: 'rolling', test: (g) => g.p.roll > 0 },
  { id: 'grind', text: 'grinding a rail', test: (g) => !!g.p.grind },
  { id: 'jet', text: 'on a jetpack', test: (g) => g.pw.jetpack > 0 },
  { id: 'train', text: 'with a train right beside you', test: (g) => g.world.obs.some((o) => o.kind === 'train' && !o.dead && Math.abs(o.x - g.p.x) > 1 && Math.abs(o.x - g.p.x) < 3.6 && o.front < g.dist + 8 && o.front + o.len > g.dist - 4) },
  { id: 'board', text: 'on a hover board', test: (g) => g.hover > 0 },
  { id: 'warden', text: 'with the Warden', test: (g) => g.boss.phase === 'fight' || g.boss.phase === 'enter' },
];
const CAMS = [
  { id: 'front', text: 'from the front', test: (g, ph) => Math.cos(ph.yaw) < -0.4 },
  { id: 'happy', text: 'grinning, close up', test: (g, ph) => ph.face === 2 && ph.dist < 2.4 },
  { id: 'noir', text: 'in NOIR', test: (g, ph) => ph.filter === 2 },
  { id: 'low', text: 'from down low', test: (g, ph) => ph.pitch < -0.05 },
  { id: 'side', text: 'from the side', test: (g, ph) => Math.abs(Math.sin(ph.yaw)) > 0.8 },
];
// the districts a normal run reaches without a very long run
const NEAR = ['downtown', 'oldtown', 'harbor', 'neon', 'rooftop'];
const R = (n) => { let t = (n * 2654435761) >>> 0; t ^= t >>> 13; t = Math.imul(t, 0x5bd1e995) >>> 0; return (t ^ (t >>> 15)) >>> 0; };

export const snapDay = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);

export function snapRequest(day = snapDay()) {
  const a = ACTIONS[R(day * 3 + 1) % (ACTIONS.length - 1) + (R(day) % 9 === 0 ? 1 : 0)]; // the Warden only now and then
  const c = CAMS[R(day * 5 + 2) % CAMS.length];
  const where = R(day * 7 + 3) % 3 === 0 ? null : NEAR[R(day * 11 + 4) % NEAR.length];
  const d = where && DISTRICTS.find((x) => x.id === where);
  const parts = [{ key: 'act', text: a.text, test: a.test }, { key: 'cam', text: c.text, test: c.test }];
  if (d) parts.unshift({ key: 'where', text: `in ${d.name}`, test: (g) => districtAt(g.dist).id === where && !(g.glitch && g.glitch.inVoid) });
  return { day, parts, text: `Your runner ${a.text}${d ? `, in ${d.name}` : ''}, ${c.text}` };
}

// which parts of today's request the current frame meets
export function snapCheck(g, ph, req) {
  const inRun = g.state !== 'menu';
  return req.parts.map((p) => ({ text: p.text, ok: inRun && !!safe(() => p.test(g, ph)) }));
}
const safe = (f) => { try { return f(); } catch (e) { return false; } };
