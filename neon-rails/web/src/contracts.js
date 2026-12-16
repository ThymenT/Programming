// CONTRACTS (PLAN.md 11.2): in the endless run every district hands you a contract of three short
// goals for that district. Each goal pays straight away; all three make it a gold contract, and the
// next district runs at a higher multiplier. Goals count the events the game already reports.
export const GOAL_COINS = 30, GOAL_XP = 50, GOLD_MULT = 2;

// [event, target for the k-th district of the run, text]
const POOL = [
  ['tricks', (k) => 3 + Math.min(4, k), (n) => `Land ${n} air tricks`],
  ['close', (k) => 2 + Math.min(2, Math.floor(k / 2)), (n) => `${n} close calls`],
  ['roofs', (k) => 2 + Math.min(3, Math.floor(k / 2)), (n) => `Land on ${n} train roofs`],
  ['grindm', (k) => 20 + 10 * Math.min(4, k), (n) => `Grind ${n}m of rail`],
  ['powerups', (k) => 1 + Math.min(1, Math.floor(k / 3)), (n) => `Grab ${n} power-up${n > 1 ? 's' : ''}`],
  ['jumps', (k) => 8 + 2 * Math.min(4, k), (n) => `Jump ${n} times`],
  ['rolls', (k) => 5 + Math.min(4, k), (n) => `Roll ${n} times`],
  ['sideflip', () => 2, (n) => `Land ${n} Side Flips`],
  ['zigzag', () => 1, () => 'Pull off a Zig-Zag'],
  ['lastsec', () => 1, () => 'Make a Last Second dodge'],
];

// k: how many districts this run has crossed (the goals grow a little with it)
export function makeContract(k, rand = Math.random) {
  const pool = POOL.slice(), goals = [];
  const n = k % 2 ? 2 : 3; // every other district, one goal is to cross it clean
  while (goals.length < n) {
    const [ev, t, text] = pool.splice(Math.floor(rand() * pool.length), 1)[0];
    const target = t(k);
    goals.push({ ev, n: target, prog: 0, done: false, text: text(target) });
  }
  if (n === 2) goals.push({ ev: 'clean', n: 1, prog: 0, done: false, text: 'Cross it without stumbling' });
  return { goals, gold: false };
}

// an event reported by the game; returns the goals it just completed
export function contractEvent(c, type, value) {
  const got = [];
  if (!c) return got;
  for (const g of c.goals) {
    if (g.done || g.ev !== type) continue;
    g.prog = Math.min(g.n, g.prog + value);
    if (g.prog >= g.n) { g.done = true; got.push(g); }
  }
  return got;
}
export const contractDone = (c) => !!c && c.goals.every((g) => g.done);
