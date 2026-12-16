import { TEMPO } from './tempo.js';
import { goldMoves, STICKER_TOTAL } from './moves.js';
import { km } from './strings.js';
import { rankOf } from './rank.js';
import { on } from './features.js';
import { totalBars } from './routes.js';
// distances are written for the classic tempo; the tight tempo covers ~60% of the ground in the same time
const tm = (m) => Math.round(m * TEMPO.distK / 50) * 50;
// Trophies: long-term goals with coin rewards, claimed from the Trophies screen.
export const ACHIEVEMENTS = [
  { id: 'run1k', name: 'Getting Warm', get desc() { return `Run ${km(tm(1000))} in one run`; }, stat: 'bestDist', get goal() { return tm(1000); }, reward: 150 },
  { id: 'run3k', name: 'Long Haul', get desc() { return `Run ${km(tm(3000))} in one run`; }, stat: 'bestDist', get goal() { return tm(3000); }, reward: 500 },
  { id: 'run6k', name: 'Marathon', get desc() { return `Run ${km(tm(6000))} in one run`; }, stat: 'bestDist', get goal() { return tm(6000); }, reward: 1500 },
  { id: 'score25k', name: 'High Scorer', desc: 'Score 25,000 in one run', stat: 'best', goal: 25000, reward: 300 },
  { id: 'score100k', name: 'Legend', desc: 'Score 100,000 in one run', stat: 'best', goal: 100000, reward: 1500 },
  { id: 'coins1k', name: 'Pocket Change', desc: 'Collect 1,000 coins in total', stat: 'totalCoins', goal: 1000, reward: 100 },
  { id: 'coins10k', name: 'Coin Hoarder', desc: 'Collect 10,000 coins in total', stat: 'totalCoins', goal: 10000, reward: 750 },
  { id: 'jumps500', name: 'Bunny Hop', desc: 'Jump 500 times', stat: 'jumps', goal: 500, reward: 200 },
  { id: 'tricks100', name: 'Show-off', desc: 'Land 100 air tricks', stat: 'tricks', goal: 100, reward: 300 },
  { id: 'rolls300', name: 'Rolling Thunder', desc: 'Roll 300 times', stat: 'rolls', goal: 300, reward: 200 },
  { id: 'roofs50', name: 'Roof Runner', desc: 'Land on 50 train roofs', stat: 'roofs', goal: 50, reward: 300 },
  { id: 'close100', name: 'Daredevil', desc: 'Pull off 100 close calls', stat: 'closeCalls', goal: 100, reward: 400 },
  { id: 'power50', name: 'Powered Up', desc: 'Grab 50 power-ups', stat: 'powerups', goal: 50, reward: 300 },
  { id: 'smash25', name: 'Wrecking Ball', desc: 'Smash 25 obstacles', stat: 'smashes', goal: 25, reward: 350 },
  { id: 'mystery10', name: 'Curious Cat', desc: 'Open 10 data crates', stat: 'mysteries', goal: 10, reward: 250 },
  { id: 'words3', name: 'Wordsmith', desc: 'Finish 3 daily signals', stat: 'words', goal: 3, reward: 750 },
  { id: 'chars3', name: 'The Crew', desc: 'Unlock 3 runners', stat: 'charsOwned', goal: 3, reward: 500 },
  { id: 'mult10', name: 'Ten Times Better', desc: 'Reach a x10 multiplier', stat: 'level', goal: 10, reward: 1500 },
  { id: 'runs50', name: 'Regular', desc: 'Play 50 runs', stat: 'runs', goal: 50, reward: 400 },
  { id: 'frenzy3', name: 'Gold Rush', desc: 'Ride 3 Coin Frenzies', stat: 'frenzies', goal: 3, reward: 400 },
  { id: 'beach1', name: 'Beach Day', desc: 'Reach the Sunset Boardwalk', stat: 'beach', goal: 1, reward: 500 },
  { id: 'frost1', name: 'Snow Day', desc: 'Reach Frost Line', stat: 'frost', goal: 1, reward: 750 },
  { id: 'slow10', name: 'Bullet Time', desc: 'Use Slow-Mo 10 times', stat: 'slowmos', goal: 10, reward: 350 },
  { id: 'chars8', name: 'Full House', desc: 'Unlock all 8 runners', stat: 'charsOwned', goal: 8, reward: 2500 },
  { id: 'grind1k', name: 'Sparks Fly', desc: 'Grind 1 km on rails', stat: 'grindM', goal: 1000, reward: 750 },
  { id: 'moves500', name: 'Move Master', desc: 'Pull off 500 special moves', stat: 'moves', goal: 500, reward: 1000 },
  { id: 'flow10', name: 'In the Zone', desc: 'Enter FLOW 10 times', stat: 'flows', goal: 10, reward: 500 },
  { id: 'combo20', name: 'Chain Reaction', desc: 'Reach a x20 combo', stat: 'bestCombo', goal: 20, reward: 1250 },
  { id: 'gold7', name: 'Grand Master', desc: 'Earn all three stars on every move', stat: 'goldMoves', goal: 7, reward: 2500 },
  { id: 'stick6', name: 'Sticky Fingers', desc: 'Find 6 stickers', stat: 'stickerCount', goal: 6, reward: 400 },
  { id: 'stick24', name: 'Collector', desc: 'Fill the whole Sticker Album', stat: 'stickerCount', goal: STICKER_TOTAL, reward: 2500 },
  { id: 'roof1', name: 'Above It All', desc: 'Reach the Rooftop Line', stat: 'rooftop', goal: 1, reward: 600 },
  { id: 'ability25', name: 'Signature Style', desc: 'Use signature abilities 25 times', stat: 'abilities', goal: 25, reward: 750 },
  { id: 'pass30', name: 'End of the Line', desc: 'Reach Courier Rank 30', stat: 'passTop', goal: 30, reward: 1500 },
  { id: 'dist50k', name: 'Globetrotter', desc: 'Run 50 km in total', stat: 'totalDist', goal: 50000, reward: 1250 },
].filter((a) => a.stat !== 'words' || on('words')); // (retired systems drop out of the Logbook)

export function achValue(save, a) {
  if (a.stat === 'best') return save.best;
  if (a.stat === 'level') return save.level;
  if (a.stat === 'charsOwned') return save.chars.length;
  if (a.stat === 'goldMoves') return goldMoves(save);
  if (a.stat === 'stickerCount') return save.stickers.length;
  if (a.stat === 'passTop') return rankOf(save.rank && save.rank.xp).rank;
  if (a.stat === 'routeBars') return totalBars(save);
  if (a.stat === 'deepest') return -((save.glitch && save.glitch.deepest) || 0);
  return save.stats[a.stat] || 0;
}

export function claimable(save) {
  return ACHIEVEMENTS.filter((a) => !save.achievements[a.id] && achValue(save, a) >= a.goal).length
    + LADDERS.filter((l) => ladderReady(save, l) > 0).length;
}

// ---------------------------------------------------------------------------
// Endless trophies: each one levels up forever. Goals grow by `g` per level (rounded to friendly
// numbers) while rewards only grow slowly, so the later levels are about bragging rights.
const fmt = (n) => n.toLocaleString();
export const LADDERS = [
  { id: 'dist', name: 'World Tour', stat: 'totalDist', get base() { return tm(5000); }, g: 1.8, text: (n) => `Run ${km(n)} in total` },
  { id: 'coins', name: 'Midas Touch', stat: 'totalCoins', base: 2500, g: 1.8, text: (n) => `Collect ${fmt(n)} coins in total` },
  { id: 'runs', name: 'Commuter', stat: 'runs', base: 25, g: 1.7, text: (n) => `Play ${fmt(n)} runs` },
  { id: 'far', name: 'Long Distance', stat: 'bestDist', get base() { return tm(1500); }, g: 1.3, text: (n) => `Run ${km(n)} in one run` },
  { id: 'score', name: 'Score Chaser', stat: 'best', base: 20000, g: 1.45, text: (n) => `Score ${fmt(n)} in one run` },
  { id: 'combo', name: 'Chain Gang', stat: 'bestCombo', base: 10, g: 1.25, text: (n) => `Reach a x${fmt(n)} combo` },
  { id: 'moves', name: 'Showtime', stat: 'moves', base: 150, g: 1.7, text: (n) => `Pull off ${fmt(n)} special moves` },
  { id: 'jumps', name: 'Pogo', stat: 'jumps', base: 300, g: 1.7, text: (n) => `Jump ${fmt(n)} times` },
  { id: 'rolls', name: 'Tumbleweed', stat: 'rolls', base: 200, g: 1.7, text: (n) => `Roll ${fmt(n)} times` },
  { id: 'roofs', name: 'Roof Rat', stat: 'roofs', base: 40, g: 1.7, text: (n) => `Land on ${fmt(n)} train roofs` },
  { id: 'close', name: 'Nerves of Steel', stat: 'closeCalls', base: 60, g: 1.7, text: (n) => `Pull off ${fmt(n)} close calls` },
  { id: 'tricks', name: 'Air Time', stat: 'tricks', base: 60, g: 1.7, text: (n) => `Land ${fmt(n)} air tricks` },
  { id: 'grind', name: 'Grindhouse', stat: 'grindM', base: 600, g: 1.7, text: (n) => `Grind ${fmt(n)}m on rails` },
  { id: 'power', name: 'Charged Up', stat: 'powerups', base: 30, g: 1.7, text: (n) => `Grab ${fmt(n)} power-ups` },
  { id: 'smash', name: 'Demolition', stat: 'smashes', base: 20, g: 1.7, text: (n) => `Smash ${fmt(n)} obstacles` },
  { id: 'flow', name: 'Zen Mode', stat: 'flows', base: 8, g: 1.6, text: (n) => `Enter FLOW ${fmt(n)} times` },
  { id: 'ability', name: 'Signature Move', stat: 'abilities', base: 15, g: 1.6, text: (n) => `Use signature abilities ${fmt(n)} times` },
  { id: 'mystery', name: 'Box Opener', stat: 'mysteries', base: 8, g: 1.6, text: (n) => `Open ${fmt(n)} data crates` },
  { id: 'words', name: 'Word Nerd', stat: 'words', base: 3, g: 1.6, text: (n) => `Finish ${fmt(n)} daily signals` },
  { id: 'stars', name: 'Starseeker', stat: 'stars', base: 5, g: 1.6, text: (n) => `Find ${fmt(n)} Neon Stars` },
  { id: 'vents', name: 'Steam Rider', stat: 'vents', base: 15, g: 1.7, text: (n) => `Ride ${fmt(n)} steam vents` },
  { id: 'hatches', name: 'Treasure Hunter', stat: 'hatches', base: 8, g: 1.65, text: (n) => `Burst ${fmt(n)} stomp hatches` },
  { id: 'routes', name: 'Route Master', stat: 'routeBars', base: 6, g: 1.5, text: (n) => `Light ${fmt(n)} route signal bars` },
  { id: 'deep', name: 'Deep Diver', stat: 'deepest', base: 5, g: 2.2, text: (n) => `Reach glitch layer \u2212${fmt(n)}` },
].filter((l) => l.stat !== 'words' || on('words'));

// two significant figures, so goals read 5,000 / 9,000 / 16,000 / 29,000 rather than 16,200
function friendly(v) {
  if (v < 20) return Math.round(v);
  const p = Math.pow(10, Math.floor(Math.log10(v)) - 1);
  return Math.round(v / p) * p;
}
// goal for level n (1-based); always strictly above the previous level's goal
export function ladderGoal(l, n) {
  let prev = 0;
  for (let i = 1; i <= n; i++) prev = Math.max(prev + 1, friendly(l.base * Math.pow(l.g, i - 1)));
  return prev;
}
export const ladderReward = (n) => Math.round((150 + 60 * (n - 1)) / 50) * 50;
export const ladderXp = 100; // Rail Pass XP per level claimed
export const ladderLevel = (save, l) => (save.ladders && save.ladders[l.id]) || 0; // levels claimed
export function ladderReady(save, l) {
  const v = achValue(save, l);
  let n = ladderLevel(save, l), k = 0;
  while (k < 50 && v >= ladderGoal(l, n + 1)) { n++; k++; }
  return k; // levels reached but not yet claimed
}
// bronze / silver / gold / neon by level
export function ladderTier(n) {
  if (n >= 10) return { name: 'NEON', color: '#ff4df0', img: 'neon' };
  if (n >= 7) return { name: 'GOLD', color: '#ffd21a', img: 'gold' };
  if (n >= 4) return { name: 'SILVER', color: '#c9d6e8', img: 'silver' };
  if (n >= 1) return { name: 'BRONZE', color: '#d98a4e', img: 'bronze' };
  return { name: '', color: 'rgba(255,255,255,0.35)' };
}
export const totalLadderLevels = (save) => LADDERS.reduce((s, l) => s + ladderLevel(save, l), 0);
