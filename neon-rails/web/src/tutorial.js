// Guided first run: a short scripted course (dodge, jump, roll) that teaches one thing at a time and
// waits until you've done it. Mistakes don't end the run; that lesson just resets. Time slows as each
// obstacle gets close. Everything else (Slingshot, grinding, the Hover Deck, abilities) is taught in
// context during normal runs: see Game.contextTips and Game.moveTip.
import { TRAIN_H, RAMP_LEN, CAR_LEN, CAR_GAP } from './models.js';

const STEPS = [
  { icon: '⇆', text: 'Swipe LEFT or RIGHT to dodge the train', kind: 'dodge' },
  { icon: '⇧', text: 'Swipe UP to jump the barrier', kind: 'jump' },
  { icon: '⇩', text: 'Swipe DOWN to roll under the sign', kind: 'roll' },
];
export const TUTORIAL_REWARD = 300;

// The Practice Yard: drill one special move three times on a hand-built course, in gentle slow motion.
// Nothing counts towards mastery, missions or the Pass; it's just practice.
export const DRILLS = {
  slingshot: { icon: '➚', text: 'Swipe DOWN to roll, then UP while rolling: launch onto the train roof', setup: 'sling', hint: 'Roll first, then jump!' },
  grind: { icon: '═', text: 'Run up the sloped end of the rail and ride it', setup: 'grind', hint: 'Stay in the rail\'s lane' },
  roofhop: { icon: '⇉', text: 'Run up the ramp onto the train, then jump across onto the other train', setup: 'hop', hint: 'Jump from the roof towards the other train' },
  pound: { icon: '⬇', text: 'Jump off the end of the train roof, then swipe DOWN onto the barriers', setup: 'pound', hint: 'Swipe down while you are high in the air' },
  sideflip: { icon: '↻', text: 'Jump the barrier, then swipe LEFT or RIGHT in mid-air', setup: 'flip', hint: 'Swipe sideways while you are in the air' },
  lastsec: { icon: '⚡', text: 'Jump the barrier at the very last moment', setup: 'late', hint: 'Wait... later than feels safe' },
  zigzag: { icon: '≷', text: 'Dodge the train, then switch lanes back and forth: three switches within a second', setup: 'zig', hint: 'Three quick switches after the dodge' },
};
export const drillSteps = (id) => [0, 1, 2].map(() => ({ ...DRILLS[id], kind: 'drill', move: id }));

export class Tutorial {
  constructor(game, steps = null) {
    this.g = game;
    this.steps = steps || STEPS;
    this.practice = !!steps;
    this.i = 0;
    this.target = null;
    this.wait = 0.8;
    this.done = false;
    this.flags = {};
  }

  get step() { return this.steps[this.i]; }

  // put this lesson's obstacle in front of the runner
  setup() {
    const g = this.g, w = g.world, p = g.p;
    for (const o of w.obs) w.releaseObstacle(o);
    w.obs.length = 0;
    w.coins.length = 0;
    this.flags = {};
    const d = g.dist + 46, lane = p.lane;
    const kind = this.step.kind;
    if (kind === 'dodge') this.target = w.addTrain(lane, d, 2);
    else if (kind === 'jump') this.target = w.addObstacle('low', lane, d, 0.3);
    else if (kind === 'roll') this.target = w.addObstacle('high', lane, d, 0.3);
    else if (kind === 'sling') { this.target = w.addTrain(lane, d + 6, 3); w.coinRun(lane, d + 8, d + 36); }
    else if (kind === 'grind') { this.target = w.addObstacle('rail', lane, d, 30); w.coinRun(lane, d + 5, d + 29); }
    else if (kind === 'hover') { this.target = null; g.save.hover = Math.max(g.save.hover, 1); g.ui.setHover(g.save.hover, false); }
    else if (kind === 'ability') { this.target = null; g.abil.charge = 100; }
    else if (kind === 'drill') this.drill(d, lane);
    g.ui.tutorialStep(this.step, this.i, this.steps.length, this.practice);
  }

  // a drill's course; this.endD is where it counts as missed
  drill(d, lane) {
    const w = this.g.world, train = (n) => n * (CAR_LEN + CAR_GAP);
    const side = lane === 2 ? 1 : lane + 1;
    switch (this.step.setup) {
      case 'sling': this.target = w.addTrain(lane, d + 6, 3); w.coinRun(lane, d + 8, d + 36); this.endD = d + 14; break;
      case 'grind': this.target = w.addObstacle('rail', lane, d, 30); w.coinRun(lane, d + 5, d + 29); this.endD = d + 32; break;
      case 'hop':
        w.addObstacle('ramp', lane, d, RAMP_LEN);
        this.target = w.addTrain(lane, d + RAMP_LEN, 2);
        w.addTrain(side, d + RAMP_LEN + 12, 3);
        this.endD = d + RAMP_LEN + 12 + train(3);
        break;
      case 'pound': {
        w.addObstacle('ramp', lane, d, RAMP_LEN);
        this.target = w.addTrain(lane, d + RAMP_LEN, 2);
        const end = d + RAMP_LEN + train(2);
        for (let k = 0; k < 3; k++) w.addObstacle('low', lane, end + 12 + k * 3, 0.3);
        w.coinRun(lane, end + 10, end + 22);
        this.endD = end + 24;
        break;
      }
      case 'flip': case 'late': this.target = w.addObstacle('low', lane, d, 0.3); this.endD = d + 4; break;
      case 'zig': this.target = w.addTrain(lane, d, 2); this.endD = d + train(2) + 14; break;
    }
  }

  start() { this.i = 0; this.wait = 1.2; this.g.ui.tutorialStep(this.step, 0, this.steps.length, this.practice); }

  // a mistake: let the runner recover, then set the same lesson up again
  retry(msg = 'Try again!') {
    if (this.done) return;
    const w = this.g.world;
    for (const o of w.obs) w.releaseObstacle(o); // clear the way so the runner can recover
    w.obs.length = 0;
    this.g.ui.popup(msg);
    this.wait = 1.0;
    this.target = null;
  }

  onMove(id) { if (id === 'slingshot') this.flags.sling = true; if (id === 'grind') this.flags.grind = true; this.flags[id] = true; }

  // how much to slow time: a gentle slow-mo as the lesson's obstacle gets close
  timeScale() {
    if (!this.target || this.done) return 1;
    if (this.step.kind === 'drill') return this.flags[this.step.move] ? 1 : 0.65; // practice: a gentler pace throughout
    const ahead = this.target.front - this.g.dist;
    if (ahead < 3 || ahead > 22) return 1;
    return this.passedAction() ? 1 : 0.45;
  }

  passedAction() {
    const p = this.g.p, k = this.step.kind;
    if (k === 'dodge') return p.lane !== this.target.lane;
    if (k === 'jump') return !p.grounded;
    if (k === 'roll') return p.roll > 0;
    if (k === 'sling') return !p.grounded && p.vy > 0;
    return false;
  }

  update(dt) {
    const g = this.g, p = g.p;
    if (this.done) return;
    if (this.wait > 0) {
      this.wait -= dt;
      if (this.wait <= 0 && p.grounded) this.setup();
      else if (this.wait <= 0) this.wait = 0.1;
      return;
    }
    const k = this.step.kind, t = this.target;
    let ok = false, failed = false;
    if (k === 'dodge' || k === 'jump' || k === 'roll') {
      if (t && g.dist > t.front + t.len + 1) { if (p.stumble > 0) failed = true; else ok = true; }
    } else if (k === 'sling') {
      if (p.onRoof && p.y > TRAIN_H - 0.3) ok = true;
      else if (t && g.dist > t.front + 8 && !p.onRoof) failed = true;
    } else if (k === 'grind') {
      if (this.flags.grind) ok = true;
      else if (t && g.dist > t.front + t.len + 2) failed = true;
    } else if (k === 'hover') {
      if (g.hover > 0) ok = true;
    } else if (k === 'ability') {
      if (g.abil.t > 0) ok = true;
    } else if (k === 'drill') {
      if (this.flags[this.step.move]) ok = true;
      else if (g.dist > this.endD) failed = true;
    }
    if (failed) { this.retry(k === 'drill' ? this.step.hint : k === 'sling' ? 'Roll first, then jump!' : 'Try again!'); return; }
    if (ok) this.next();
  }

  next() {
    const g = this.g;
    g.audio.play('mission');
    g.ui.popup('NICE!');
    if (this.step.kind === 'hover') g.save.hover++; // the lesson's deck is on the house
    this.i++;
    this.target = null;
    this.flags = {};
    if (this.i >= this.steps.length) { this.finish(); return; }
    this.wait = 1.6;
    g.ui.tutorialStep(this.step, this.i, this.steps.length, this.practice);
  }

  finish(skipped = false) {
    const g = this.g;
    this.done = true;
    g.ui.tutorialStep(null);
    if (this.practice) {
      // back to the Moves screen
      const id = this.steps[0].move;
      if (!skipped) { g.save.drills = g.save.drills || {}; g.save.drills[id] = (g.save.drills[id] || 0) + 1; }
      setTimeout(() => { g.quitToMenu(); g.ui.openMoves(); if (!skipped) g.ui.toast('DRILL COMPLETE', 'Now try it in a real run', 'level'); }, skipped ? 0 : 900);
      return;
    }
    if (!g.save.tutorialDone && !skipped) { g.save.coins += TUTORIAL_REWARD; g.ui.toast("YOU'RE READY!", `+${TUTORIAL_REWARD} coins · the real run starts now`, 'level'); }
    g.save.tutorialDone = true;
    g.endTutorial();
  }
}
