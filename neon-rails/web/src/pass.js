// Rail Pass: a free monthly season track. XP from runs, moves, missions and challenges fills 30 tiers.
// Everything is earned by playing; exclusive outfits and the Signal Deck are kept forever.
import { TEMPO } from './tempo.js';
import { STICKERS, ALBUM_ORDER, stickerId } from './moves.js';

export const PASS_TIERS = 30;
export const SEASON_NAMES = ['Night Shift', 'Signal Fire', 'Last Train', 'Switchback', 'Platform Zero', 'Express Lane'];

// XP needed to finish tier t (0-based): gently rising
export const tierXp = (t) => 450 + 25 * t;
export const totalXpFor = (tiers) => { let s = 0; for (let t = 0; t < tiers; t++) s += tierXp(t); return s; };

// reward per tier (1-based). kind: coins | hover | headstart | booster | mystery | sticker | outfit | board
export const REWARDS = [
  null,
  { kind: 'coins', n: 100 }, { kind: 'hover', n: 1 }, { kind: 'coins', n: 150 }, { kind: 'mystery' }, { kind: 'headstart', n: 1 },
  { kind: 'coins', n: 200 }, { kind: 'sticker' }, { kind: 'booster', n: 1 }, { kind: 'coins', n: 300 }, { kind: 'outfit', set: 'nightshift' },
  { kind: 'hover', n: 2 }, { kind: 'coins', n: 350 }, { kind: 'mystery' }, { kind: 'headstart', n: 1 }, { kind: 'coins', n: 400 },
  { kind: 'sticker' }, { kind: 'booster', n: 2 }, { kind: 'coins', n: 450 }, { kind: 'mystery' }, { kind: 'board', id: 'signal' },
  { kind: 'coins', n: 500 }, { kind: 'hover', n: 2 }, { kind: 'sticker' }, { kind: 'headstart', n: 2 }, { kind: 'coins', n: 650 },
  { kind: 'mystery' }, { kind: 'booster', n: 2 }, { kind: 'coins', n: 850 }, { kind: 'sticker' }, { kind: 'outfit', set: 'goldline' },
];
export const OUTFIT_SETS = { nightshift: 'Night Shift', goldline: 'Gold Line', signalfire: 'Signal Fire', lasttrain: 'Last Train', switchback: 'Switchback', platformzero: 'Platform Zero', expresslane: 'Express Lane' };
// each season's tier-30 prize is its own outfit set, so the pass is worth chasing every month
export const SEASON_SETS = { 'Night Shift': 'goldline', 'Signal Fire': 'signalfire', 'Last Train': 'lasttrain', Switchback: 'switchback', 'Platform Zero': 'platformzero', 'Express Lane': 'expresslane' };

// season = calendar month, local time
export function seasonKey(d = new Date()) { return `${d.getFullYear()}-${d.getMonth() + 1}`; }
export function seasonName(d = new Date()) { return SEASON_NAMES[(d.getFullYear() * 12 + d.getMonth()) % SEASON_NAMES.length]; }
const seasonNameOfKey = (key) => { const [y, m] = String(key).split('-').map(Number); return SEASON_NAMES[((y * 12 + (m - 1)) % SEASON_NAMES.length + SEASON_NAMES.length) % SEASON_NAMES.length] || SEASON_NAMES[0]; };
// the reward track for a season (defaults to the current one)
export function seasonRewards(key = seasonKey()) {
  const r = REWARDS.slice();
  r[PASS_TIERS] = { kind: 'outfit', set: SEASON_SETS[seasonNameOfKey(key)] || 'goldline' };
  return r;
}
export function msToSeasonEnd(d = new Date()) { return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime() - d.getTime(); }

export function passState(save) {
  const k = seasonKey();
  if (!save.pass || save.pass.season !== k) {
    // season rollover: tiers you reached but never claimed are granted, not lost
    if (save.pass && save.pass.season && save.pass.xp > 0) payOutPass(save, seasonNameOfKey(save.pass.season));
    save.pass = { season: k, xp: 0, claimed: [] };
  }
  return save.pass;
}
// grant every tier (and bonus crate) of the stored pass that was reached but never claimed
export function payOutPass(save, label) {
  const old = save.pass, tier = tierOf(old.xp), got = [];
  const track = seasonRewards(old.season);
  for (let t = 1; t <= tier; t++) {
    if ((old.claimed || []).includes(t)) continue;
    const r = track[t];
    if (r.kind === 'mystery') { save.coins += 300; got.push('+300 coins (data crate)'); } // no box animation at boot
    else got.push(grantReward(save, r, null));
  }
  const b = bonusOf(old);
  for (let i = b.claimed; i < b.earned; i++) {
    const r = bonusReward(i);
    if (r.kind === 'mystery') { save.coins += 300; got.push('+300 coins (data crate)'); } else got.push(grantReward(save, r, null));
  }
  if (got.length) save.passRollover = { season: label, items: got };
  old.claimed = Array.from({ length: tier }, (_, i) => i + 1); old.bonus = b.earned;
}
function tierOf(xp) { let t = 0; while (t < PASS_TIERS && xp >= tierXp(t)) { xp -= tierXp(t); t++; } return t; }
export function passTier(save) {
  const p = passState(save);
  let t = 0, xp = p.xp;
  while (t < PASS_TIERS && xp >= tierXp(t)) { xp -= tierXp(t); t++; }
  return { tier: t, into: xp, need: t < PASS_TIERS ? tierXp(t) : 0 };
}
export function passClaimable(save) {
  const { tier } = passTier(save), p = passState(save);
  let n = 0;
  for (let t = 1; t <= tier; t++) if (!p.claimed.includes(t)) n++;
  return n + passBonus(save).ready;
}

// past tier 30 the XP keeps paying: a bonus crate for every BONUS_XP, cycling through useful rewards
export const BONUS_XP = 1000, BONUS_MAX = 60;
const BONUS_CYCLE = [{ kind: 'coins', n: 400 }, { kind: 'mystery' }, { kind: 'hover', n: 1 }, { kind: 'coins', n: 600 }, { kind: 'headstart', n: 1 }, { kind: 'booster', n: 1 }];
export const bonusReward = (i) => BONUS_CYCLE[i % BONUS_CYCLE.length];
function bonusOf(p) {
  const over = Math.max(0, p.xp - totalXpFor(PASS_TIERS));
  const earned = tierOf(p.xp) >= PASS_TIERS ? Math.min(BONUS_MAX, Math.floor(over / BONUS_XP)) : 0;
  const claimed = Math.min(p.bonus || 0, earned);
  return { earned, claimed, ready: earned - claimed, into: earned >= BONUS_MAX ? BONUS_XP : over % BONUS_XP, need: BONUS_XP, maxed: earned >= BONUS_MAX };
}
export function passBonus(save) { return bonusOf(passState(save)); }
// claim the next bonus crate; returns the toast text or null
export function claimBonus(save, game) {
  const p = passState(save), b = bonusOf(p);
  if (b.ready <= 0) return null;
  const r = bonusReward(b.claimed);
  p.bonus = b.claimed + 1;
  return grantReward(save, r, game);
}

// run XP: distance, moves, combo and stickers found
export function runXp({ dist, moves, bestCombo, stickers }) {
  return Math.round(dist / (8 * TEMPO.distK) + moves * 6 + bestCombo * 3 + stickers * 50);
}

export function rewardLabel(r, save) {
  switch (r.kind) {
    case 'coins': return `${r.n.toLocaleString()} coins`;
    case 'hover': return `${r.n} Hover Deck${r.n > 1 ? 's' : ''}`;
    case 'headstart': return `${r.n} Rail Launch${r.n > 1 ? 'es' : ''}`;
    case 'booster': return `${r.n} Score Booster${r.n > 1 ? 's' : ''}`;
    case 'mystery': return 'Data Crate';
    case 'sticker': return 'A missing sticker';
    case 'outfit': return `${OUTFIT_SETS[r.set]} outfits${save && ownsSet(save, r.set) ? ' (owned: 2,000 coins)' : ' · every runner'}`;
    case 'board': return save && save.boards.includes(r.id) ? 'Signal Deck (owned: 2,000 coins)' : 'Signal Deck hover board';
    default: return '';
  }
}

export function ownsSet(save, set) { return save.passItems && save.passItems.includes('set:' + set); }

// Grant one tier's reward. Returns a short description for the toast.
export function grantReward(save, r, game) {
  switch (r.kind) {
    case 'coins': save.coins += r.n; return `+${r.n.toLocaleString()} coins`;
    case 'hover': save.hover += r.n; return `+${r.n} Hover Deck`;
    case 'headstart': save.headstart += r.n; return `+${r.n} Rail Launch`;
    case 'booster': save.booster += r.n; return `+${r.n} Score Booster`;
    case 'mystery': if (game) game.openMystery(true); return 'Data Crate opened';
    case 'sticker': {
      const missing = [];
      for (const [d] of ALBUM_ORDER) STICKERS[d].forEach((_, i) => { if (!save.stickers.includes(stickerId(d, i))) missing.push(stickerId(d, i)); });
      if (!missing.length) { save.coins += 300; return '+300 coins (album full)'; }
      const id = missing[Math.floor(Math.random() * missing.length)];
      save.stickers.push(id);
      save.stats.stickers = save.stickers.length;
      const [d, i] = id.split(':');
      return `Sticker: ${STICKERS[d][+i][1]}`;
    }
    case 'outfit': {
      save.passItems = save.passItems || [];
      if (ownsSet(save, r.set)) { save.coins += 2000; return '+2,000 coins (already owned)'; }
      save.passItems.push('set:' + r.set);
      return `${OUTFIT_SETS[r.set]} outfits unlocked for every runner`;
    }
    case 'board': {
      if (save.boards.includes(r.id)) { save.coins += 2000; return '+2,000 coins (already owned)'; }
      save.boards.push(r.id);
      return 'Signal Deck unlocked';
    }
    default: return '';
  }
}
