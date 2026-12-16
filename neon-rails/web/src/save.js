// Persistent save data (localStorage, wrapped so blocked storage never breaks the game)
import { payOutPass } from './pass.js';
import { xpForRank, rankOf, rankMult, RANK_MAX } from './rank.js';
const KEY = 'neonrails.save.v1';

export const UPGRADES = {
  magnet: { name: 'Coin Magnet', desc: 'Pulls nearby coins to you', base: 10, per: 2.5 },
  jetpack: { name: 'Jet Pack', desc: 'Fly over the city', base: 6, per: 1.3 },
  spring: { name: 'Spring Boots', desc: 'Huge jumps onto trains', base: 10, per: 2.5 },
  x2: { name: 'Score x2', desc: 'Doubles your score', base: 12, per: 3 },
  shield: { name: 'Shield Bubble', desc: 'Survive one crash', base: 12, per: 3 },
  turbo: { name: 'Turbo Dash', desc: 'Blast through everything', base: 4, per: 1 },
  slowmo: { name: 'Slow-Mo', desc: 'Time slows down around you', base: 5, per: 1 },
};
export const UPGRADE_COSTS = [600, 1500, 3500, 7500, 14000, 24000]; // six levels; the last ones are long-term goals

export const ITEMS = {
  hover: { name: 'Hover Deck', desc: '30s ride that absorbs one crash. Double-tap to ride.', cost: 600 },
  headstart: { name: 'Rail Launch', desc: 'Rocket 400m ahead at the start of a run.', cost: 2500 },
  booster: { name: 'Score Booster', desc: '+5 score multiplier for one run.', cost: 2000 },
};

export const WORDS = ['RAILS', 'SPARK', 'DASH', 'NEON', 'TURBO', 'METRO', 'BLAZE', 'DRIFT', 'ROCKET', 'SKATE', 'JUMP', 'COMET', 'PIXEL', 'FLASH', 'ORBIT', 'GLOW', 'STREET', 'RUSH', 'TRACK', 'VOLT'];
export const WORD_REWARD = 600;

// Save format version. Each step in MIGRATIONS turns a save of version n into version n + 1;
// loadSave runs them in order, so a save from any older build arrives in the current shape.
export const SAVE_VER = 3;
const MIGRATIONS = [
  // 0 → 1: saves from before 3.64 carry no version; nothing changes in their shape
  (d) => d,
  // 1 → 2 (4.0): the mission level and the Rail Pass become one Courier Rank. Your level is your
  // starting rank, this season's pass XP counts on top, and pass tiers you reached but never
  // claimed are paid out now. Today's half-spelled NEON word is paid in coins (words are gone).
  (d) => {
    const lvl = Math.max(1, Math.min(30, Math.floor(+d.level) || 1));
    let px = 0;
    if (d.pass && d.pass.xp > 0) { px = Math.floor(d.pass.xp); payOutPass(d, 'Rail Pass'); if (d.passRollover) d.passRollover.season = 'Rail Pass'; }
    const xp = xpForRank(lvl) + px, r = rankOf(xp).rank;
    d.rank = { xp, paid: r };
    d.level = rankMult(r);
    if (d.word && !d.word.done && d.word.got > 0) { d.coins = (d.coins || 0) + 100 * d.word.got; d.word.done = true; }
    return d;
  },
  // 2 → 3 (4.0): Score x2, Turbo and Slow-Mo leave the track (the style meter, Byte and Mika do that
  // now) and the Score Booster leaves the shop. Every coin spent on them comes back.
  (d) => {
    let back = 0;
    for (const k of ['x2', 'turbo', 'slowmo']) {
      const lv = Math.max(0, Math.min(UPGRADE_COSTS.length, Math.floor(+(d.upgrades && d.upgrades[k]) || 0)));
      for (let i = 0; i < lv; i++) back += UPGRADE_COSTS[i];
      if (d.upgrades) d.upgrades[k] = 0;
    }
    back += Math.max(0, Math.floor(+d.booster || 0)) * ITEMS.booster.cost;
    d.booster = 0;
    d.coins = (d.coins || 0) + back;
    if (back) d.refund4 = back; // told once, at boot
    return d;
  },
];
export function migrate(d) {
  let v = Math.max(0, Math.floor(+d.ver || 0));
  while (v < SAVE_VER) { d = MIGRATIONS[v](d) || d; v++; }
  d.ver = SAVE_VER;
  return d;
}

const DEFAULT = () => ({
  ver: 0,
  best: 0,
  coins: 0,
  hover: 2,
  headstart: 1,
  booster: 0, // (the Score Booster left in 4.0)
  upgrades: { magnet: 0, jetpack: 0, spring: 0, x2: 0, shield: 0, turbo: 0, slowmo: 0 },
  chars: ['zip'],
  char: 'zip',
  boards: ['basic'],
  deckMods: {}, // the board editor: per board { base, accent, glow, pattern, stickers: [], trail }
  outfit: {},
  outfitsOwned: [],
  board: 'basic',
  level: 1, // mission level == base score multiplier
  missions: null,
  missionsDone: 0,
  stats: { runs: 0, totalCoins: 0, jumps: 0, rolls: 0, closeCalls: 0, powerups: 0, roofs: 0, hovers: 0, bestDist: 0, totalDist: 0, mysteries: 0, words: 0, smashes: 0, tricks: 0, grindM: 0, moves: 0, flows: 0, bestCombo: 0, stickers: 0, beach: 0, frost: 0, rooftop: 0, abilities: 0, slowmos: 0, frenzies: 0 },
  moves: { counts: {}, claimed: {} },
  stickers: [],
  albumClaimed: {},
  moveTips: 0,
  weekly: { week: -1, bestDist: 0, best: 0, tiers: 0, plays: 0 },
  pass: { season: '', xp: 0, claimed: [] },
  rank: { xp: 0, paid: 1 }, // Courier Rank (4.0): lifetime XP, and the highest rank already paid out
  passItems: [],
  settings: { sound: true, music: true, vibration: true, quality: 'auto', swipe: 1, lefty: false, shake: true, coinSound: 'chime', footsteps: true, showFps: false, ghost: true, vibeLevel: 1, coinVibe: true, colorblind: false, reduceMotion: null, bigHud: false, autoLevel: 2, autoCap: 0, qualityManual: false, musicVol: 1, sfxVol: 1, fpsCap: 60, batterySaver: false, doubleTapHover: true, intro: true, controls: 'swipe', cleanRuns: 0, assistSpeed: 1, assistStumble: false, assistRevive: false },
  dailyTasks: null,
  dailyRun: { date: '', best: 0, bestDist: 0, plays: 0, rewarded: false },
  tutorialDone: false,
  daily: { last: '', streak: 0 },
  word: { date: '', word: '', got: 0, done: false },
  achievements: {},
  medals: {},
  courses: [],
  ladders: {}, // endless trophies: levels claimed per ladder
  top: [],
});

// Fill in defaults for anything missing, but never drop keys the save already has
// (counters added by later versions, learned graphics level, ...).
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);
function merge(base, obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return base;
  for (const k of Object.keys(obj)) {
    if (UNSAFE.has(k)) continue;
    const bv = base[k], ov = obj[k];
    if (bv && typeof bv === 'object' && !Array.isArray(bv) && ov && typeof ov === 'object' && !Array.isArray(ov)) base[k] = merge(bv, ov);
    else if (ov !== undefined && ov !== null) base[k] = ov;
  }
  return base;
}

// The Android app keeps a synchronous copy of the save in its own storage, so progress survives
// the process being killed before WebView storage is flushed.
const native = () => (typeof window !== 'undefined' && window.NeonNative && window.NeonNative.setFlag ? window.NeonNative : null);
function readRaw() {
  let a = null, b = null;
  try { const r = localStorage.getItem(KEY); if (r) a = JSON.parse(r); } catch (e) { /* ignore */ }
  try { const n = native(); const r = n && n.getFlag('save'); if (r) b = JSON.parse(r); } catch (e) { /* ignore */ }
  if (a && b) return (b.savedAt || 0) > (a.savedAt || 0) ? b : a;
  return a || b;
}

export function loadSave() {
  let data = DEFAULT();
  try {
    const old = readRaw();
    if (old) {
      data = merge(data, old);
      if (old.achievements) data.achievements = old.achievements;
      // migrate the first release's colour skins
      if (Array.isArray(old.skins) && old.skins.includes('nova') && !data.chars.includes('nova')) data.chars.push('nova');
      if (data.settings.quality === 'high' && !old.settings?.qualityManual) data.settings.quality = 'auto';
      data.ver = old.ver || 0;
    }
  } catch (e) { /* storage unavailable */ }
  return migrate(data);
}

// After a reset or an imported save we reload the page; nothing may write the old
// in-memory progress back on the way out.
let frozen = false;
export function freezeSaves() { frozen = true; }

// sync = false for saves made mid-run: the Android copy is written in the background
// instead of blocking on disk (pause/exit saves stay synchronous)
// Saves go to the native mirror in the background; only the save made as the app is paused
// (writeSave(data, true)) waits for the disk, since the process may be killed right after.
export function writeSave(data, sync = false) {
  if (frozen) return;
  data.savedAt = Date.now();
  const json = JSON.stringify(data);
  try { localStorage.setItem(KEY, json); } catch (e) { /* ignore */ }
  try {
    const n = native();
    if (n) { if (!sync && n.setFlagAsync) n.setFlagAsync('save', json); else n.setFlag('save', json); }
  } catch (e) { /* ignore */ }
}

// Imported codes are untrusted: keep only sane values, short plain strings and bounded lists.
function clean(v, depth = 0) {
  if (depth > 6) return undefined;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.max(-1e12, Math.min(1e12, v)) : 0;
  if (typeof v === 'string') return v.replace(/[<>&"'`]/g, '').slice(0, 80);
  if (typeof v === 'boolean' || v === null) return v;
  if (Array.isArray(v)) return v.slice(0, 300).map((x) => clean(x, depth + 1)).filter((x) => x !== undefined);
  if (typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v)) { if (!UNSAFE.has(k) && k.length < 40) { const c = clean(v[k], depth + 1); if (c !== undefined) o[k] = c; } }
    return o;
  }
  return undefined;
}

// Save code for moving progress to another phone or a reinstall: base64 of the JSON
export function exportSave(data) {
  const json = JSON.stringify(data);
  return 'NR1:' + btoa(unescape(encodeURIComponent(json)));
}
export function importSave(code) {
  const c = String(code || '').trim();
  if (!c.startsWith('NR1:')) throw new Error('Not a Neon Rails save code');
  let obj;
  try { obj = clean(JSON.parse(decodeURIComponent(escape(atob(c.slice(4)))))); } catch (e) { throw new Error('Save code is damaged'); }
  if (!obj || typeof obj !== 'object' || typeof obj.coins !== 'number' || !Array.isArray(obj.chars)) throw new Error('Save code is damaged');
  const data = merge(DEFAULT(), obj);
  if (obj.achievements && typeof obj.achievements === 'object') data.achievements = obj.achievements;
  for (const k of Object.keys(data.ladders || {})) data.ladders[k] = Math.max(0, Math.min(200, Math.floor(+data.ladders[k]) || 0));
  // field-level checks for anything the UI indexes or shows
  data.coins = Math.max(0, Math.floor(data.coins));
  data.level = Math.max(1, Math.min(30, Math.floor(data.level) || 1));
  data.chars = data.chars.filter((x) => typeof x === 'string' && /^[a-z]+$/.test(x));
  if (!data.chars.includes('zip')) data.chars.unshift('zip');
  data.boards = (Array.isArray(data.boards) ? data.boards : []).filter((x) => typeof x === 'string' && /^[a-z]+$/.test(x));
  if (!data.boards.includes('basic')) data.boards.unshift('basic');
  data.stickers = (Array.isArray(data.stickers) ? data.stickers : []).filter((x) => typeof x === 'string' && /^[a-z]+:[0-3]$/.test(x));
  for (const id of Object.keys(data.moves.claimed)) data.moves.claimed[id] = Math.max(0, Math.min(3, Math.floor(+data.moves.claimed[id]) || 0));
  if (!data.word || !WORDS.includes(data.word.word)) data.word = { date: '', word: '', got: 0, done: false };
  data.top = (Array.isArray(data.top) ? data.top : []).filter((r) => r && typeof r.score === 'number').slice(0, 10);
  data.rank = { xp: Math.max(0, Math.min(xpForRank(RANK_MAX) + 1e6, Math.floor(+(data.rank && data.rank.xp)) || 0)), paid: Math.max(1, Math.min(RANK_MAX, Math.floor(+(data.rank && data.rank.paid)) || 1)) };
  data.ver = Math.max(0, Math.min(SAVE_VER, Math.floor(+obj.ver || 0)));
  return migrate(data);
}

export function upgradeDuration(save, key, perk) {
  const u = UPGRADES[key];
  return u.base + u.per * (save.upgrades[key] || 0) + ((perk && perk[key]) || 0);
}

// Daily login streak: returns the reward granted today, or null
export function claimDaily(save) {
  const today = new Date();
  const key = today.toDateString();
  if (save.daily.last === key) return null;
  // calendar arithmetic, not "now minus 24h": that lands on the wrong day around daylight-saving changes
  const y = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1).toDateString();
  save.daily.streak = save.daily.last === y ? save.daily.streak + 1 : 1;
  save.daily.last = key;
  const day = ((save.daily.streak - 1) % 7) + 1;
  const coins = day * 30;
  save.coins += coins;
  const hover = day === 7 ? 1 : 0;
  save.hover += hover;
  writeSave(save);
  return { day, coins, hover };
}

// Daily signal: one word per calendar day
export function todaysWord(save) {
  const now = new Date();
  const key = now.toDateString();
  if (save.word.date !== key) {
    const dayNum = Math.floor(new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 86400000);
    save.word = { date: key, word: WORDS[dayNum % WORDS.length], got: 0, done: false };
  }
  return save.word;
}

export function recordRun(save, run) {
  save.top.push(run);
  save.top.sort((a, b) => b.score - a.score);
  save.top = save.top.slice(0, 10);
  return save.top.indexOf(run);
}
