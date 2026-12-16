// Save migration test: a well-used save from 3.63 (no version field, every system touched) must load
// with every value intact (apart from what the 4.0 step turns into Courier Rank, which may only grow),
// and survive an export → import round trip. Run: node tools/tests/tsave.mjs
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
globalThis.window = {};
globalThis.btoa = (s) => Buffer.from(s, 'binary').toString('base64');
globalThis.atob = (s) => Buffer.from(s, 'base64').toString('binary');

const S = await import('../../web/src/save.js');
const R = await import('../../web/src/rank.js');

const old = {
  best: 184220, coins: 48210, hover: 7, headstart: 3, booster: 2,
  upgrades: { magnet: 5, jetpack: 3, spring: 4, x2: 6, shield: 2, turbo: 1, slowmo: 3 },
  chars: ['zip', 'kiko', 'nova', 'byte'], char: 'nova', boards: ['basic', 'flame'], board: 'flame',
  deckMods: { flame: { base: 1, accent: 2, glow: 3, pattern: 'stripe', stickers: [1, 2], trail: 'fire' } },
  outfit: { zip: 2, nova: 1 }, outfitsOwned: ['zip:2', 'nova:1'],
  level: 14, missions: [{ type: 'coins', target: 300, progress: 120 }], missionsDone: 41,
  stats: { runs: 312, totalCoins: 90000, jumps: 5000, rolls: 3000, closeCalls: 800, bestDist: 6400, totalDist: 480000, flows: 77, beach: 9, customStat: 5 },
  moves: { counts: { slingshot: 60, grind: 230 }, claimed: { slingshot: 2, grind: 3 } },
  stickers: ['downtown:0', 'harbor:3'], albumClaimed: { downtown: true },
  weekly: { week: 2950, bestDist: 3000, best: 50000, tiers: 2, plays: 8 },
  pass: { season: '2026-12', xp: 9100, claimed: [0, 1, 2, 3] }, passItems: ['set:nightshift'],
  settings: { sound: false, music: true, musicVol: 0.6, lefty: true, tempo: 'classic', assistSpeed: 0.9, lang: 'nl' },
  tutorialDone: true, daily: { last: 'Tue Dec 15 2026', streak: 12 },
  achievements: { runs100: true, coins10k: true }, medals: { downtown: 2 }, courses: ['NRC-AA84-F77B'],
  ladders: { dist: 7, coins: 3 }, top: [{ score: 184220, dist: 6400, coins: 900, char: 'nova', date: 1 }],
  routes: { 'r-0-0': { cleared: true, obj: [true, true, false] } },
  glitch: { deepest: -7, highest: 3 }, savedAt: 1765800000000,
};
store.set('neonrails.save.v1', JSON.stringify(old));

let fails = 0;
const check = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } };
function same(a, b, path) {
  if (a && typeof a === 'object') { for (const k of Object.keys(a)) same(a[k], b ? b[k] : undefined, path + '.' + k); return; }
  check(a === b, `${path}: ${JSON.stringify(a)} became ${JSON.stringify(b)}`);
}

const loaded = S.loadSave();
// 1 → 2: the level and the season's pass XP become the rank; unclaimed pass tiers are paid out
const { savedAt, coins, hover, headstart, booster, level, pass, upgrades, ...rest } = old;
same(rest, loaded, 'save');
// 2 → 3: Score x2, Turbo, Slow-Mo and the Booster leave; their coins come back
const { x2, turbo, slowmo, ...keptUp } = old.upgrades;
same(keptUp, loaded.upgrades, 'save.upgrades');
const cost = (n) => S.UPGRADE_COSTS.slice(0, n).reduce((a, b) => a + b, 0);
const refund = cost(x2) + cost(turbo) + cost(slowmo) + old.booster * S.ITEMS.booster.cost;
check(loaded.coins >= old.coins + refund, `coins ${loaded.coins}, expected at least ${old.coins + refund}`);
check(loaded.upgrades.x2 === 0 && loaded.booster === 0 && loaded.refund4 >= refund, `retired upgrades and boosters cleared: ${loaded.upgrades.x2} ${loaded.booster} ${loaded.refund4} vs ${refund}`);
for (const k of ['coins', 'hover', 'headstart']) check(loaded[k] >= old[k], `${k} may only grow: ${old[k]} became ${loaded[k]}`);
const rk = R.rankOf(loaded.rank.xp).rank;
check(loaded.rank.xp === R.xpForRank(old.level) + old.pass.xp, `rank xp ${loaded.rank.xp}`);
check(rk >= old.level && loaded.level === R.rankMult(rk) && loaded.rank.paid === rk, `rank ${rk}, level ${loaded.level}, paid ${loaded.rank.paid}`);
check(loaded.pass.claimed.length >= 4, 'pass tiers paid out');
S.writeSave(loaded); const again = S.loadSave();
check(again.coins === loaded.coins && again.rank.xp === loaded.rank.xp, 'a second load changes nothing');
check(loaded.ver === S.SAVE_VER, `version is ${loaded.ver}, expected ${S.SAVE_VER}`);

const back = S.importSave(S.exportSave(loaded));
check(back.rank.xp === loaded.rank.xp && back.rank.paid === loaded.rank.paid, 'round trip rank');
for (const k of ['best', 'coins', 'level', 'char', 'board']) check(back[k] === loaded[k], `round trip ${k}`);
check(JSON.stringify(back.chars) === JSON.stringify(loaded.chars), 'round trip chars');
check(back.ver === S.SAVE_VER, 'round trip version');

// a brand-new save
store.clear();
const fresh = S.loadSave();
check(fresh.ver === S.SAVE_VER && fresh.coins === 0 && fresh.chars[0] === 'zip', 'fresh save');

console.log(fails ? `${fails} failures` : 'save test ok');
process.exit(fails ? 1 : 0);
