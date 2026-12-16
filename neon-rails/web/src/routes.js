// ROUTES: short courses with a finish line, a chapter per district, three objectives each.
// Every route is generated from its id (seeded course, its own speed and feature mix), so the
// same route plays the same way every time. Objectives count the moment you complete them, even
// if you crash; reaching the finish clears the route and opens the next one.
// Clearing a whole chapter opens its Hard versions: faster, tougher goals, bigger rewards.
import { DISTRICTS } from './city.js';
import { storySpec, storyOpen, storyNext } from './story.js';
import { jobSpec, jobOpen, jobNext } from './jobs.js';

export const PER_CHAPTER = 5;

// objective kinds: the event the game already reports (track()), how it counts, and the text
const OBJ = {
  coins: { ev: 'coins_run', max: true, text: (n) => `Collect ${n} coins` },
  vents: { ev: 'vents', text: (n) => `Ride ${n} steam vent${n > 1 ? 's' : ''}`, feat: { vent: 0.35 } },
  rushes: { ev: 'rushes', text: (n) => `Hit ${n} rush pad${n > 1 ? 's' : ''}`, feat: { pad: 0.4 } },
  hatches: { ev: 'hatches', text: (n) => `Burst ${n} stomp hatch${n > 1 ? 'es' : ''}`, feat: { hatch: 0.4 } },
  stars: { ev: 'stars', text: (n) => `Find ${n} Neon Star${n > 1 ? 's' : ''}`, feat: { sky: 0.45 } },
  tricks: { ev: 'tricks', text: (n) => `Land ${n} air tricks` },
  roofs: { ev: 'roofs', text: (n) => `Land on ${n} train roofs` },
  grind: { ev: 'grindm', text: (n) => `Grind ${n}m of rail` },
  close: { ev: 'close', text: (n) => `${n} close calls` },
  crew: { ev: 'crew', text: () => 'High-five a crewmate', feat: { crew: true } },
  clean: { ev: null, text: () => 'Reach the finish without stumbling' },
  boss: { ev: 'boss', text: () => 'Defeat the Warden' },
  // jobs (jobs.js): checked at the locker, or reported by the game as they happen
  deliver: { ev: null, text: () => 'Deliver the parcel to the locker' },
  time: { ev: null, text: (n) => `Reach the locker within ${n}s` },
  style: { ev: 'style', max: true, text: (n) => `Reach ${['ON TIME', 'QUICK', 'EXPRESS', 'PRIORITY', 'NEON'][n] || 'NEON'} style` },
  thief: { ev: 'thief', text: () => 'Catch the thief drone: jump into it' },
  escape: { ev: null, text: () => 'Stay ahead of the drone: one stumble and it has you' },
};

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// route id: `${chapter}-${index}` or `${chapter}-${index}h` for Hard
export function routeSpec(id) {
  if (id && id.startsWith('s-')) return storySpec(id);
  if (id && id.startsWith('j-')) return jobSpec(id);
  if (id && id.startsWith('c-')) return courseSpec(id);
  const m = /^(\d+)-(\d+)(h?)$/.exec(id);
  if (!m) return null;
  const c = +m[1], i = +m[2], hard = !!m[3];
  if (c >= DISTRICTS.length || i >= PER_CHAPTER) return null;
  const R = rng(c * 1009 + i * 97 + (hard ? 50021 : 13));
  const d = DISTRICTS[c];
  const len = 500 + i * 150 + (hard ? 200 : 0);
  const spOff = c * 500 + i * 220 + (hard ? 1600 : 0); // later routes start faster and denser
  // objective 1 is always coins; the others come from the feature pool, then a skill goal
  const scale = (hard ? 1.5 : 1) * (0.8 + i * 0.12);
  const featKinds = ['vents', 'rushes', 'hatches', 'stars', 'crew'];
  const skillKinds = ['tricks', 'roofs', 'grind', 'close'];
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  const a = pick(featKinds);
  let b = pick(skillKinds);
  if (hard && R() < 0.5) b = 'clean';
  const target = (k) => {
    const base = { coins: len * 0.32, vents: 2, rushes: 2, hatches: 1, stars: 1, tricks: 5, roofs: 3, grind: 25, close: 3 }[k] || 1;
    if (k === 'crew' || k === 'clean') return 1;
    const n = base * scale;
    return k === 'coins' ? Math.round(n / 10) * 10 : k === 'grind' ? Math.round(n / 5) * 5 : Math.max(1, Math.round(n));
  };
  const objs = ['coins', a, b].map((k) => ({ kind: k, n: target(k) }));
  const feat = {};
  for (const o of objs) Object.assign(feat, OBJ[o.kind].feat || {});
  return {
    id, c, i, hard, district: d, len, spOff, feat, objs,
    seed: c * 7001 + i * 131 + (hard ? 99991 : 7),
    name: `${d.name} ${c + 1}-${i + 1}${hard ? ' HARD' : ''}`,
    reward: (o) => Math.round((80 + i * 30 + c * 25) * (hard ? 2 : 1) / 10) * 10,
  };
}

export const objText = (o) => OBJ[o.kind].text(o.n);
export const objEvent = (o) => OBJ[o.kind].ev;
export const objMax = (o) => !!OBJ[o.kind].max;

export function routeState(save) {
  return save.routes || (save.routes = {});
}
export function routeRec(save, id) {
  const s = routeState(save);
  return s[id] || (s[id] = { obj: [false, false, false], cleared: false });
}
export const bars = (save, id) => { const r = routeState(save)[id]; return r ? r.obj.filter(Boolean).length : 0; };

// what's open: chapter 1 from the start; route i+1 when route i is cleared; the next chapter when
// three routes of this one are cleared; Hard when the whole chapter is cleared
export function routeOpen(save, id) {
  if (id && id.startsWith('s-')) return storyOpen(save, id);
  if (id && id.startsWith('j-')) return jobOpen(save, id);
  if (id && id.startsWith('c-')) return !!courseSpec(id);
  const sp = routeSpec(id);
  if (!sp) return false;
  const st = routeState(save);
  const cleared = (x) => !!(st[x] && st[x].cleared);
  if (sp.hard) {
    for (let k = 0; k < PER_CHAPTER; k++) if (!cleared(`${sp.c}-${k}`)) return false;
    return sp.i === 0 || cleared(`${sp.c}-${sp.i - 1}h`);
  }
  if (sp.c > 0) {
    let n = 0;
    for (let k = 0; k < PER_CHAPTER; k++) if (cleared(`${sp.c - 1}-${k}`)) n++;
    if (n < 3) return false;
  }
  return sp.i === 0 || cleared(`${sp.c}-${sp.i - 1}`);
}

export function totalBars(save) {
  let n = 0;
  for (const [id, r] of Object.entries(routeState(save))) if (!id.startsWith('s-') && !id.startsWith('c-') && !id.startsWith('j-')) n += r.obj.filter(Boolean).length;
  return n;
}
export const MAX_BARS = DISTRICTS.length * PER_CHAPTER * 2 * 3;

export function nextRoute(id) {
  if (id && id.startsWith('s-')) return storyNext(id);
  if (id && id.startsWith('j-')) return jobNext(id);
  if (id && id.startsWith('c-')) return null;
  const sp = routeSpec(id);
  if (!sp) return null;
  if (sp.i + 1 < PER_CHAPTER) return `${sp.c}-${sp.i + 1}${sp.hard ? 'h' : ''}`;
  return sp.hard ? null : (sp.c + 1 < DISTRICTS.length ? `${sp.c + 1}-0` : null);
}

// ---------------- COURSE MAKER ----------------
// A home-made course packs into an 8-character code (40 bits: what's below plus a 4-bit check), so
// it can be shared as text, like a ghost code: NRC-XXXX-XXXX. Course ids are `c-` + the 8 characters.
export const COURSE_OBJS = ['coins', 'vents', 'rushes', 'hatches', 'stars', 'tricks', 'roofs', 'grind', 'close', 'crew', 'clean', 'boss'];
export const COURSE_LENS = [500, 750, 1000, 1500];
export const COURSE_PACES = ['EASY', 'FAST', 'FURIOUS'];
export const COURSE_FEATS = [['vent', 'VENTS'], ['pad', 'RUSH PADS'], ['hatch', 'HATCHES'], ['sky', 'SKYWAYS'], ['crew', 'CREW']];
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const FIELDS = [['d', 3], ['len', 2], ['pace', 2], ['feat', 5], ['o0', 4], ['o1', 4], ['o2', 4], ['seed', 12]];
// (plain numbers, not BigInt: 40 bits fit easily in a double; shifts are done by multiplying)
const check = (v) => { let c = 0x9; for (let i = 0; i < 9; i++) { c = (c * 7 + (v % 16)) & 15; v = Math.floor(v / 16); } return c; };

export function encodeCourse(m) {
  let v = 0;
  for (const [k, b] of FIELDS) v = v * 2 ** b + ((m[k] >>> 0) & ((1 << b) - 1));
  v = v * 16 + check(v);
  let out = '';
  for (let i = 0; i < 8; i++) { out = B32[v % 32] + out; v = Math.floor(v / 32); }
  return out;
}

// a typed or pasted code back into a course (null if it isn't one)
export function decodeCourse(text) {
  const t = String(text || '').toUpperCase().replace(/^\s*NRC/, '').replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1').replace(/U/g, 'V');
  if (t.length !== 8) return null;
  let v = 0;
  for (const ch of t) { const k = B32.indexOf(ch); if (k < 0) return null; v = v * 32 + k; }
  const c = v % 16; v = Math.floor(v / 16);
  if (check(v) !== c) return null;
  const m = {};
  for (const [k, b] of [...FIELDS].reverse()) { m[k] = v % 2 ** b; v = Math.floor(v / 2 ** b); }
  if (m.d >= DISTRICTS.length || m.pace > 2 || [m.o0, m.o1, m.o2].some((o) => o >= COURSE_OBJS.length)) return null;
  if (new Set([m.o0, m.o1, m.o2]).size < 3) return null;
  return { ...m, code: t };
}
export const prettyCode = (c) => `NRC-${c.slice(0, 4)}-${c.slice(4)}`;

function courseSpec(id) {
  const m = decodeCourse(id.slice(2));
  if (!m) return null;
  const d = DISTRICTS[m.d], len = COURSE_LENS[m.len];
  const scale = (0.8 + m.len * 0.15) * (1 + m.pace * 0.15);
  const feat = {};
  const F = { vent: 0.35, pad: 0.4, hatch: 0.4, sky: 0.45, crew: true };
  COURSE_FEATS.forEach(([k], i) => { if (m.feat & (1 << i)) feat[k] = F[k]; });
  const objs = [m.o0, m.o1, m.o2].map((i) => {
    const k = COURSE_OBJS[i];
    const base = { coins: len * 0.3, vents: 2, rushes: 2, hatches: 1, stars: 1, tricks: 5, roofs: 3, grind: 25, close: 3 }[k] || 1;
    const n = k === 'crew' || k === 'clean' || k === 'boss' ? 1 : k === 'coins' ? Math.round(base * scale / 10) * 10 : k === 'grind' ? Math.round(base * scale / 5) * 5 : Math.max(1, Math.round(base * scale));
    Object.assign(feat, OBJ[k].feat || {});
    return { kind: k, n };
  });
  return {
    id, c: m.d, i: 0, hard: false, custom: true, code: m.code, district: d, len, spOff: [0, 1400, 3000][m.pace], feat, objs,
    boss: objs.some((o) => o.kind === 'boss'),
    seed: 300000 + m.seed * 131 + m.d * 17 + m.len * 7 + m.pace,
    name: `${prettyCode(m.code)} · ${d.name}`,
    reward: () => 20, // small: anyone can make a course, so it's for fun and bragging, not farming
  };
}
