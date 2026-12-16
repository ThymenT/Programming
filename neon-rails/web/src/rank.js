// Courier Rank: one bar (rank 1-50) that fills from everything you do. It replaces the mission
// level (the rank is your score multiplier, up to x30), the monthly Rail Pass (its outfit sets and
// the Signal Deck are now rank rewards) and the XP that ladders and challenges paid into the pass.
// Every rank pays something on the spot, every fifth rank something big. Nothing to claim by hand.
import { grantReward, rewardLabel } from './pass.js';

export const RANK_MAX = 50;
export const MULT_MAX = 30;
// XP to go from rank r to r + 1: gently rising, ~3 runs early on, ~6 near the top
export const rankNeed = (r) => 420 + 30 * (r - 1);
export function xpForRank(r) { let s = 0; for (let i = 1; i < r; i++) s += rankNeed(i); return s; }

export function rankOf(xp) {
  let r = 1, left = Math.max(0, xp || 0);
  while (r < RANK_MAX && left >= rankNeed(r)) { left -= rankNeed(r); r++; }
  return { rank: r, into: r >= RANK_MAX ? 0 : left, need: r >= RANK_MAX ? 0 : rankNeed(r), max: r >= RANK_MAX };
}
export const rankMult = (rank) => Math.min(MULT_MAX, Math.max(1, rank));

// the big ones, every fifth rank: the old season sets and the Signal Deck, in order
const BIG = [
  { kind: 'outfit', set: 'nightshift' }, { kind: 'board', id: 'signal' }, { kind: 'outfit', set: 'goldline' },
  { kind: 'outfit', set: 'signalfire' }, { kind: 'outfit', set: 'lasttrain' }, { kind: 'outfit', set: 'switchback' },
  { kind: 'outfit', set: 'platformzero' }, { kind: 'outfit', set: 'expresslane' }, { kind: 'coins', n: 3000 }, { kind: 'coins', n: 5000 },
];
const SMALL = [{ kind: 'coins' }, { kind: 'hover', n: 1 }, { kind: 'coins' }, { kind: 'headstart', n: 1 }];
// the reward for reaching rank r (2..50)
export function rankReward(r) {
  if (r < 2 || r > RANK_MAX) return null;
  if (r % 5 === 0) return BIG[r / 5 - 1];
  const s = SMALL[(r - 2) % SMALL.length];
  return s.kind === 'coins' ? { kind: 'coins', n: 100 + Math.round((r * 12) / 10) * 10 } : s;
}
export const rankRewardLabel = (r, save) => { const w = rankReward(r); return w ? rewardLabel(w, save) : ''; };

export function rankState(save) {
  if (!save.rank || typeof save.rank !== 'object') save.rank = { xp: 0, paid: 1 };
  return save.rank;
}

// add XP; grants every rank reached on the way and keeps save.level (the multiplier) in step.
// Returns { before, after, got: [labels] }.
export function addRankXp(save, n, game = null) {
  const st = rankState(save), before = rankOf(st.xp).rank;
  st.xp += Math.max(0, Math.round(n || 0));
  const after = rankOf(st.xp).rank, got = [];
  for (let r = Math.max(st.paid || 1, 1) + 1; r <= after; r++) { const w = rankReward(r); if (w) got.push(grantReward(save, w, game)); }
  st.paid = Math.max(st.paid || 1, after);
  save.level = rankMult(after);
  return { before, after, got };
}
