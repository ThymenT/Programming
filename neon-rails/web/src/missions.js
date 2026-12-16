// Mission sets: three at a time; each one, and each full set, feeds the Courier Rank.
import { TEMPO } from './tempo.js';
import { km } from './strings.js';
const TYPES = {
  coins_run: { run: true, text: (n) => `Collect ${n} coins in one run`, target: (l) => 80 + 50 * l },
  coins_total: { run: false, text: (n) => `Collect ${n} coins in total`, target: (l) => 250 + 150 * l },
  jumps: { run: false, text: (n) => `Jump ${n} times`, target: (l) => 15 + 10 * l },
  rolls: { run: false, text: (n) => `Roll ${n} times`, target: (l) => 10 + 8 * l },
  score_run: { run: true, text: (n) => `Score ${n.toLocaleString()} in one run`, target: (l) => 2500 + 3000 * l },
  dist_run: { run: true, text: (n) => `Run ${km(n)} in one run`, target: (l) => Math.round((350 + 200 * l) * TEMPO.distK / 10) * 10 }, // the tight tempo covers less ground
  powerups: { run: false, text: (n) => `Grab ${n} power-ups`, target: (l) => 2 + l },
  close: { run: false, text: (n) => `Pull off ${n} close calls`, target: (l) => 3 + 2 * l },
  roofs: { run: false, text: (n) => `Land on ${n} train roofs`, target: (l) => 3 + 2 * l },
  hover: { run: false, text: (n) => `Use the Hover Deck ${n} times`, target: (l) => 1 + Math.floor(l / 4) },
  tricks: { run: false, text: (n) => `Land ${n} air tricks`, target: (l) => 8 + 5 * l },
  mystery: { run: false, text: (n) => `Open ${n} data crate${n > 1 ? 's' : ''}`, target: (l) => 1 + Math.floor(l / 3) },
  slowmo_m: { run: false, text: (n) => `Use Slow-Mo ${n} time${n > 1 ? 's' : ''}`, target: (l) => 1 + Math.floor(l / 3) },
  frenzy: { run: false, text: (n) => `Ride ${n} Coin Frenz${n > 1 ? 'ies' : 'y'}`, target: () => 1 },
  district: { run: false, text: (n) => `Enter ${n} new districts`, target: (l) => 2 + Math.floor(l / 2) },
  nostumble: { run: true, text: (n) => `Run ${km(n)} without stumbling`, target: (l) => Math.round((300 + 120 * l) * TEMPO.distK / 10) * 10 },
  // special moves
  slingshot: { run: false, text: (n) => `Pull off ${n} Slingshot${n > 1 ? 's' : ''}`, target: (l) => 2 + Math.floor(l / 2) },
  pound: { run: false, text: (n) => `Land ${n} Ground Pound${n > 1 ? 's' : ''}`, target: (l) => 3 + Math.floor(l / 2) },
  sideflip: { run: false, text: (n) => `Land ${n} Side Flips`, target: (l) => 4 + l },
  roofhop: { run: false, text: (n) => `Do ${n} Roof Hop${n > 1 ? 's' : ''}`, target: (l) => 1 + Math.floor(l / 3) },
  lastsec: { run: false, text: (n) => `Make ${n} Last Second dodge${n > 1 ? 's' : ''}`, target: (l) => 2 + Math.floor(l / 3) },
  zigzag: { run: false, text: (n) => `Pull off ${n} Zig-Zag${n > 1 ? 's' : ''}`, target: (l) => 2 + Math.floor(l / 3) },
  grindm: { run: false, text: (n) => `Grind ${n}m on rails`, target: (l) => 40 + 20 * l },
  combo_run: { run: true, text: (n) => `Reach a x${n} combo`, target: (l) => Math.min(16, 4 + Math.floor(l / 2)) },
  flow: { run: false, text: (n) => `Enter FLOW ${n} time${n > 1 ? 's' : ''}`, target: (l) => 1 + Math.floor(l / 5) },
  moves_run: { run: true, text: (n) => `Pull off ${n} special moves in one run`, target: (l) => 5 + l },
  ability: { run: false, text: (n) => `Use your runner's signature ability ${n} time${n > 1 ? 's' : ''}`, target: (l) => 1 + Math.floor(l / 3) },
  // track features
  vents: { run: false, text: (n) => `Ride ${n} steam vent${n > 1 ? 's' : ''}`, target: (l) => 2 + Math.floor(l / 2) },
  rushes: { run: false, text: (n) => `Hit ${n} rush pad${n > 1 ? 's' : ''}`, target: (l) => 2 + Math.floor(l / 2) },
  hatches: { run: false, text: (n) => `Burst ${n} stomp hatch${n > 1 ? 'es' : ''}`, target: (l) => 1 + Math.floor(l / 4) },
  stars: { run: false, text: (n) => `Find ${n} Neon Star${n > 1 ? 's' : ''}`, target: (l) => 1 + Math.floor(l / 5) },
  crew: { run: false, text: (n) => `High-five ${n} crewmate${n > 1 ? 's' : ''}`, target: (l) => 1 + Math.floor(l / 6) },
};

// mission types for systems that left in 4.0: a set that still holds one gets a fresh mission in its place
const RETIRED = ['slowmo_m'];

export class Missions {
  constructor(save, onComplete, onLevelUp) {
    this.save = save;
    this.onComplete = onComplete;
    this.onLevelUp = onLevelUp;
    if (!Array.isArray(save.missions) || save.missions.length !== 3 || save.missions.some((m) => !TYPES[m.type])) {
      save.missions = this.makeSet(save.level);
    }
    for (let i = 0; i < 3; i++) {
      if (!RETIRED.includes(save.missions[i].type) || save.missions[i].done) continue;
      const fresh = this.makeSet(save.level).find((m) => !save.missions.some((x) => x.type === m.type));
      if (fresh) save.missions[i] = fresh;
    }
  }

  get list() { return this.save.missions; }

  makeSet(level) {
    const keys = Object.keys(TYPES).filter((k) => (level > 1 || k !== 'hover') && !RETIRED.includes(k));
    const out = [];
    while (out.length < 3) {
      const k = keys[Math.floor(Math.random() * keys.length)];
      if (out.some((m) => m.type === k)) continue;
      out.push({ type: k, target: TYPES[k].target(level), progress: 0, done: false });
    }
    return out;
  }

  text(m) { return TYPES[m.type].text(m.target); }

  startRun() {
    for (const m of this.list) if (TYPES[m.type].run && !m.done) m.progress = 0;
  }

  // run-scoped values are absolute ("best this run"), others are increments
  event(type, value) {
    let changed = false;
    for (const m of this.list) {
      if (m.done || m.type !== type) continue;
      if (TYPES[type].run) m.progress = Math.max(m.progress, value);
      else m.progress += value;
      changed = true;
      if (m.progress >= m.target) {
        m.progress = m.target;
        m.done = true;
        this.onComplete(m, this.text(m));
      }
    }
    if (changed && this.list.every((m) => m.done)) {
      // a full set pays Courier Rank XP (the rank is the multiplier now); the next set scales with it
      this.save.missions = this.makeSet(this.save.level);
      this.onLevelUp(this.save.level);
    }
  }

  resetStumble() {
    for (const m of this.list) if (m.type === 'nostumble' && !m.done) m.progress = 0;
  }
}

// ---------------------------------------------------------------------------
// Daily challenges: three fresh tasks every calendar day, same for the whole day.
const DAILY = {
  coins_run: { run: true, text: (n) => `Collect ${n} coins in one run`, target: 250, reward: 125 },
  dist_run: { run: true, text: (n) => `Run ${km(n)} in one run`, get target() { return Math.round(1500 * TEMPO.distK / 50) * 50; }, reward: 175 },
  tricks: { run: false, text: (n) => `Land ${n} air tricks`, target: 15, reward: 125 },
  close: { run: false, text: (n) => `Pull off ${n} close calls`, target: 8, reward: 150 },
  roofs: { run: false, text: (n) => `Land on ${n} train roofs`, target: 6, reward: 125 },
  powerups: { run: false, text: (n) => `Grab ${n} power-ups`, target: 5, reward: 125 },
  smash: { run: false, text: (n) => `Smash ${n} obstacles`, target: 4, reward: 175 },
  combo: { run: true, text: (n) => `Reach a x${n} combo`, target: 8, reward: 200 },
  mystery: { run: false, text: (n) => `Open ${n} data crates`, target: 2, reward: 175 },
  score_run: { run: true, text: (n) => `Score ${n.toLocaleString()} in one run`, target: 15000, reward: 200 },
  slingshot: { run: false, text: (n) => `Pull off ${n} Slingshots`, target: 5, reward: 150 },
  pound: { run: false, text: (n) => `Land ${n} Ground Pounds`, target: 6, reward: 125 },
  sideflip: { run: false, text: (n) => `Land ${n} Side Flips`, target: 10, reward: 125 },
  zigzag: { run: false, text: (n) => `Pull off ${n} Zig-Zags`, target: 4, reward: 150 },
  grindm: { run: false, text: (n) => `Grind ${n}m on rails`, target: 120, reward: 175 },
  moves_run: { run: true, text: (n) => `Pull off ${n} special moves in one run`, target: 12, reward: 200 },
};
export const DAILY_BONUS = 500;

function dayKey(d = new Date()) { return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }

export class Daily {
  constructor(save, onComplete, onAll) {
    this.save = save;
    this.onComplete = onComplete;
    this.onAll = onAll;
    this.refresh();
  }

  refresh() {
    const key = dayKey();
    const cur = this.save.dailyTasks;
    if (cur && cur.date === key && Array.isArray(cur.list) && cur.list.every((t) => DAILY[t.type])) return;
    // deterministic pick from the date
    let seed = 0;
    for (const ch of key) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const keys = Object.keys(DAILY);
    const list = [];
    while (list.length < 3) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      const k = keys[(seed >>> 16) % keys.length]; // the high bits of an LCG are far more random than the low ones
      if (!list.some((t) => t.type === k)) list.push({ type: k, target: DAILY[k].target, reward: DAILY[k].reward, progress: 0, done: false });
    }
    this.save.dailyTasks = { date: key, list, bonus: false };
  }

  get list() { this.refresh(); return this.save.dailyTasks.list; }
  text(t) { return DAILY[t.type].text(t.target); }

  startRun() { for (const t of this.list) if (DAILY[t.type].run && !t.done) t.progress = 0; }

  event(type, value) {
    for (const t of this.list) {
      if (t.done || t.type !== type) continue;
      if (DAILY[type].run) t.progress = Math.max(t.progress, value); else t.progress += value;
      if (t.progress >= t.target) {
        t.progress = t.target;
        t.done = true;
        this.save.coins += t.reward;
        this.onComplete(t, this.text(t));
      }
    }
    const d = this.save.dailyTasks;
    if (!d.bonus && d.list.every((t) => t.done)) {
      d.bonus = true;
      this.save.coins += DAILY_BONUS;
      this.save.headstart += 1;
      this.onAll();
    }
  }

  msToReset() {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1).getTime() - n.getTime();
  }
}
