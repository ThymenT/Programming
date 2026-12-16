import * as THREE from 'three';
import { on } from './features.js';
import {
  LANE_W, TRAIN_H, TRAIN_W, CAR_LEN, CAR_GAP, RAMP_LEN,
  buildTrainCar, buildLowBarrier, buildHighBarrier, buildRamp, buildPowerup, buildMystery, buildLetter,
  buildCrates, buildBarrels, buildCones, buildPipe, buildDuckSign, buildFrenzyGate, buildCart,
  buildRail, buildSticker, RAIL_H, RAIL_IN, buildCrossing, buildGlassGate, TrainInstancer,
  buildSkyway, buildSkyRamp, buildBlock, buildVent, buildPad, buildHatch, buildStar, buildCell, buildParcel, buildDropBox, SKY_H, featMats,
  buildSkyRig, buildSuspension, buildSkyRoad, buildCar, CAR_TYPES, ROAD_X, carColor,
  buildIsland, ISL_H, ISL_IN, ISL_HW, PORTAL_TOP,
} from './models.js';
import { districtAt, TemplateInstancer, inTunnel, stationAt } from './city.js';
import { TEMPO } from './tempo.js';
import * as T from './textures.js';
import { DrawBatcher } from './effects.js';
import { Gimmicks, junctionStep, swingX } from './gimmicks.js';
import { launchCalm } from './transitions.js';

// visual variants per district; collision is identical to the base low/high obstacle
const VARIANTS = {
  downtown: { low: ['low', 'cones'], high: ['high', 'crossing'] },
  oldtown: { low: ['low', 'crates'], high: ['high', 'crossing'] },
  harbor: { low: ['crates', 'barrels'], high: ['pipe', 'high'] },
  neon: { low: ['low', 'cones'], high: ['duck', 'high', 'crossing'] },
  rooftop: { low: ['low', 'crates', 'cones'], high: ['crossing', 'crossing', 'high'] },
  beach: { low: ['crates', 'low', 'barrels'], high: ['high'] },
  frost: { low: ['low', 'crates'], high: ['high'] },
  foundry: { low: ['barrels', 'low', 'crates'], high: ['pipe', 'high', 'crossing'] },
};
const BUILDERS = { glass: buildGlassGate, crossing: buildCrossing, low: buildLowBarrier, high: buildHighBarrier, crates: buildCrates, barrels: buildBarrels, cones: buildCones, pipe: buildPipe, duck: buildDuckSign };

export const laneX = (l) => (l - 1) * LANE_W;
export const LOW_H = 1.05;
export const DECK_UNDER = 0.8; // a skyway deck's underside sits this far below its top
const BEHIND = 24;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// Level generation uses its own RNG so a Daily Run can replay the exact same course.
let R = Math.random;
export function setWorldSeed(seed) {
  if (seed == null) { R = Math.random; return; }
  let a = seed >>> 0;
  R = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// planned speed at a distance (generation never depends on how the player actually ran).
// Climbs quickly early on, then keeps creeping up for the whole run (capped at 40 m/s).
// The tight tempo (3.38+) runs at about 60% of that: 13.5 m/s at the start, ~22.5 after a few minutes, 28 at most
// (3.39 made it 8% quicker: 3.38's opening felt like slow motion).
export const plannedSpeed = (d) => {
  d = Math.max(0, d);
  if (TEMPO.tight) return Math.min(28, 1.08 * (12.5 + 7 * (1 - Math.exp(-d / 1100)) + Math.min(6, d / 1600)));
  return Math.min(42, 17 + 18 * (1 - Math.exp(-d / 1600)) + Math.min(8, d / 1800));
};
// speed levels announced during a run (the tight tempo reaches them over shorter distances)
const LEVELS_CLASSIC = [500, 1100, 1900, 2900, 4100, 5500, 7100, 9000, 11200, 14000];
const LEVELS_TIGHT = [300, 650, 1100, 1650, 2300, 3100, 4000, 5100, 6400, 8000];
export const speedLevels = () => (TEMPO.tight ? LEVELS_TIGHT : LEVELS_CLASSIC);
// distances between things that come along "every so often" shrink with the tempo, so they still come
// about as often in time
const dk = () => TEMPO.distK;
const rand = (a, b) => a + R() * (b - a);
const pick = (arr) => arr[Math.floor(R() * arr.length)];
const lerp = (a, b, t) => a + (b - a) * t;
const railTop = (o, d) => RAIL_H * clamp((d - o.front) / RAIL_IN, 0, 1);
// an island platform: sloped at both ends, flat in between
const islandTop = (o, d) => ISL_H * clamp(Math.min(d - o.front, o.front + o.len - d) / ISL_IN, 0, 1);

class Pool {
  constructor(make, parent) { this.make = make; this.parent = parent; this.free = []; }
  get() {
    const o = this.free.pop() || this.make();
    if (!o.parent) this.parent.add(o);
    o.visible = true;
    return o;
  }
  put(o) { o.visible = false; this.free.push(o); }
}

// Obstacles, pickups and the level generator.
export class World {
  constructor(scene, assets, game) {
    this.scene = scene;
    this.assets = assets;
    this.game = game;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.pools = {};
    this.obs = [];
    this.coins = [];
    this.items = [];
    this.time = 0;
    this.jumpArc = 6;
    this.buildCoins();
    this.gim = new Gimmicks(this);
    this.reset();
  }

  rng() { return R(); } // the course RNG (seeded in Daily Runs)

  pool(key, make) {
    if (!this.pools[key]) this.pools[key] = new Pool(make, this.root);
    return this.pools[key];
  }

  // Static obstacles (barriers, crates, cones, ramps, grind rails...) are drawn by one instancer per
  // kind: the pooled object is an empty placeholder carrying the position. Crossings (moving booms)
  // and carts keep their own meshes.
  instPool(key, build) {
    return this.pool(key, () => {
      const insts = this.insts || (this.insts = new Map());
      let inst = insts.get(key);
      if (!inst) { inst = new TemplateInstancer(build(), this.draw || (this.draw = new DrawBatcher(this.root)), null); insts.set(key, inst); }
      const o = new THREE.Object3D();
      o.userData.inst = inst;
      return o;
    });
  }

  buildCoins() {
    const a = this.assets;
    this.coinCap = 800;
    this.coinMesh = new THREE.InstancedMesh(a.coinGeo, a.coinMat, this.coinCap);
    this.coinMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.coinMesh.frustumCulled = false;
    this.coinMesh.count = 0;
    this.root.add(this.coinMesh);
    this.dummy = new THREE.Object3D();
    // glints: a little star flashes across a random coin ahead every so often
    const gm = new THREE.SpriteMaterial({ map: T.sparkleTexture(), color: 0xfff4c8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.glints = [];
    for (let i = 0; i < 6; i++) {
      const spr = new THREE.Sprite(gm.clone());
      spr.visible = false;
      this.root.add(spr);
      this.glints.push({ spr, c: null, t: 0 });
    }
    this.glintClock = 0;
    this.lastCoinTime = 0;
  }

  reset() {
    for (const o of this.obs) this.releaseObstacle(o);
    for (const it of this.items) this.pools[it.key].put(it.mesh);
    this.obs = [];
    this.coins = [];
    for (const g of this.glints || []) { g.c = null; g.spr.visible = false; }
    this.items = [];
    this.cursor = 48;
    this.safe = 1;
    this.laneEnd = [-1e9, -1e9, -1e9];
    this.nextPowerup = rand(150, 230) * dk();
    this.nextMystery = rand(500, 800) * dk();
    this.nextLetter = rand(250, 400) * dk();
    this.rowCount = 0;
    this.spOff = (this.game && this.game.mods && this.game.mods.fast) ? 4500 * dk() : 0; // Fast Forward starts at speed
    this.frenzies = [];
    this.calm = []; // stretches kept clear for a boss fight (coins only)
    this.bossRows = 0;
    this.nextFrenzy = (2600 + rand(0, 600)) * dk(); // rare enough to feel special
    // Glitch doors: lane-sized portals the Glitch asks for through portalHook (want/placed)
    this.portals = [];
    this.nextSticker = rand(700, 1100) * dk();
    this.nextOncoming = rand(115, 150); // the first oncoming train comes early, so a run starts with action
    // track features: skyways (with a vent to reach them), lone vents, rush pads, stomp hatches,
    // Neon Stars, Spare Cells and crewmates
    for (const f of this.feats || []) this.pools[f.key].put(f.mesh);
    this.feats = [];
    this.skyEnds = [];
    this.pulse = null; this.want = null;
    const k = dk();
    this.nextSky = rand(260, 380) * k; this.nextVent = rand(420, 620) * k; this.nextPad = rand(150, 240) * k;
    this.nextHatch = rand(320, 480) * k; this.nextCrew = rand(650, 950) * k; this.nextCell = rand(1000, 1500) * k;
    this.featScale = null;
    this.reserve = null;
    this.lastSupport = null;
    this.nextIsland = rand(560, 820) * k; // island platforms in the middle lane, trains passing both sides
    if (this.gim) this.gim.reset();
  }

  // Jetpack / Rail Launch cruising height over [d0, d1]: the lowest height at or above `base` where a
  // flying runner (feet to head) clears every skyway deck, ramp and portal frame in that stretch.
  jetClear(d0, d1, base) {
    const segs = [];
    for (const o of this.obs) {
      if (o.dead || o.kind !== 'sky' || o.front > d1 || o.front + o.len < d0) continue;
      const lo = Math.min(o.h, o.h + o.rise) - DECK_UNDER, hi = Math.max(o.h, o.h + o.rise) + 1.2;
      segs.push([lo, hi]);
      if (o.portal) segs.push([PORTAL_TOP - 2.2, PORTAL_TOP + 0.8]);
    }
    if (!segs.length) return base;
    // under a deck only with room for the camera too (it rides ~3 m above you): otherwise go over it,
    // rather than have its underside fill the top of the screen
    const BODY = 2.1, CAM = 3.4, ok = (y) => segs.every(([lo, hi]) => y >= hi || y + BODY + CAM <= lo);
    if (ok(base)) return base;
    const tries = segs.map(([, hi]) => hi + 0.3).filter((y) => y > base).sort((a, b) => a - b);
    for (const y of tries) if (y <= base + 7 && ok(y)) return y;
    return base;
  }

  releaseObstacle(o) { for (const [key, m] of o.parts) this.pools[key].put(m); }

  // an arriving obstacle's offset this frame: in flight from ~100 m out, down and settled by 50 m
  arrival(o, m, ahead) {
    const A = o.arrive;
    m.userData.arr = true;
    if (A.done && ahead < 40) { m.rotation.z = 0; m.scale.y = 1; return; }
    if (A.type === 'drop') {
      // falls (accelerating) from high above, a squash and a little hop where it lands
      const t = clamp((100 - ahead) / 45, 0, 1);
      if (t < 1) { m.position.y += 22 * (1 - t * t); m.rotation.z = A.side * 0.18 * (1 - t); m.scale.y = 1; }
      else {
        const b = clamp((55 - ahead) / 6, 0, 1);
        m.position.y += Math.sin(b * Math.PI) * 0.35 * (1 - b);
        m.scale.y = 1 - 0.12 * Math.sin(b * Math.PI);
        m.rotation.z = 0;
        if (!A.done) this.landed(o, ahead);
      }
    } else if (A.type === 'rise') {
      // punched up out of the ballast with an overshoot
      const t = clamp((92 - ahead) / 30, 0, 1);
      const e = t < 1 ? 1 - Math.pow(1 - t, 3) * (1 + 2.2 * t) : 1;
      m.position.y -= 2.6 * (1 - e);
      m.rotation.z = 0;
      if (t >= 1 && !A.done) this.landed(o, ahead);
    } else {
      // swung in from beside the track, tilted, settling with a wobble
      const t = clamp((98 - ahead) / 36, 0, 1);
      const e = 1 - Math.pow(1 - t, 3);
      m.position.x += A.side * 9 * (1 - e);
      m.position.y += 3.5 * Math.sin((1 - e) * Math.PI * 0.5);
      m.rotation.z = -A.side * 0.5 * (1 - e) + (t >= 1 ? 0 : Math.sin(t * 9) * 0.05 * t);
      if (t >= 1 && !A.done) this.landed(o, ahead);
    }
  }

  landed(o, ahead) {
    o.arrive.done = true;
    const g = this.game;
    if (g && g.particles && ahead < 90) g.particles.emit(o.x, 0.25 + (o.base || 0), -ahead, o.arrive.type === 'rise' ? 0x3ff6ff : 0xc8b89a, 16, 5, 0.7, 0.55, { up: 2.5, grav: 6 });
  }

  addObstacle(kind, lane, front, len, opts = {}) {
    const o = { kind, lane, x: laneX(lane), front, prevFront: front, len, moving: !!opts.moving, vt: opts.vt || 0, active: false, parts: [], dead: false, h: opts.h ?? SKY_H, base: opts.base || 0, rise: opts.rise || 0, halfW: TRAIN_W / 2 + 0.05 };
    if (opts.top != null) o.top = opts.top;
    // wide skyway decks span 2 or 3 lanes: centred between them, walkable across the whole width
    if (opts.lanes > 1) { o.x = opts.x; o.halfW = ((opts.lanes - 1) * LANE_W + TRAIN_W) / 2 + 0.05; }
    const a = this.assets;
    if (opts.noMesh) {
      // collision only (a blast door's lanes: the door itself is one scenery piece across the track)
    } else if (opts.make && kind !== 'deco') {
      // a toy with its own animated mesh (ice floes, the crane's crate)
      const m = this.pool(opts.key, opts.make).get();
      m.userData.off = opts.off ?? len / 2;
      o.parts.push([opts.key, m]);
    } else if (kind === 'train') {
      const scheme = opts.scheme || 0;
      const depart = o.vt < 0;
      for (let i = 0; i < opts.cars; i++) {
        // oncoming trains lead with their cab; departing trains show their cab at the far end, facing away
        const lead = depart ? i === opts.cars - 1 : i === 0;
        const express = o.moving && !depart;
        const key = (express ? 'x' : 's' + scheme) + (lead ? (depart ? 'R' : 'L') : 'M');
        const m = this.pool(key, () => {
          const car = buildTrainCar(a, express, scheme, lead, true);
          if (depart && lead) car.rotation.y = Math.PI;
          return car;
        }).get();
        m.userData.off = i * (CAR_LEN + CAR_GAP) + CAR_LEN / 2;
        o.parts.push([key, m]);
      }
    } else if (kind === 'rail') {
      const key = 'rail' + len;
      const m = this.instPool(key, () => buildRail(a, len)).get();
      m.userData.off = 0;
      o.parts.push([key, m]);
    } else if (kind === 'island') {
      o.halfW = ISL_HW;
      const key = 'isl' + len;
      const m = this.instPool(key, () => buildIsland(a, len)).get();
      m.userData.off = 0;
      o.parts.push([key, m]);
    } else if (kind === 'ramp') {
      const m = this.instPool('ramp', () => buildRamp(a)).get();
      m.userData.off = RAMP_LEN / 2;
      o.parts.push(['ramp', m]);
    } else if (kind === 'block') {
      o.top = opts.top;
      const key = 'blk' + opts.look + len + '_' + opts.top + '_' + (opts.variant || 0);
      const m = this.instPool(key, () => buildBlock(a, len, opts.top, opts.look, opts.variant || 0)).get();
      m.userData.off = 0;
      o.parts.push([key, m]);
    } else if (kind === 'sky') {
      const style = opts.style || 'steel';
      const nl = opts.lanes || 1, W = (nl - 1) * LANE_W + TRAIN_W + 0.25;
      const hang = !!opts.hang; // hanging walkways: their cables come from the rig above
      if (opts.net) o.net = true;
      // first-level decks hang from portal frames beside the track; slopes stand on posts down to the
      // floor below them (the track, or the deck they climb from)
      const portal = !!opts.portal && !o.rise && !hang && Math.abs(o.h - SKY_H) < 0.01;
      if (portal) o.portal = true; // its frame's crossbeam spans the whole track up at PORTAL_TOP
      const ox = opts.x != null ? opts.x : laneX(lane);
      const base = o.rise ? (opts.foot ?? 0) - o.h : undefined;
      const key = (o.rise ? 'skyramp' + o.rise + 'b' + base : 'sky') + style + len + 'w' + nl + (hang ? 'h' : '') + (portal ? 'p' + ox : '');
      const m = this.instPool(key, () => o.rise ? buildSkyRamp(a, len, o.rise, style, W, { cables: !hang, base }) : buildSkyway(a, len, style, W, { cables: !hang, portal, ox })).get();
      m.userData.off = 0;
      m.userData.y = o.h - SKY_H; // decks are built at SKY_H and lifted to their level
      o.parts.push([key, m]);
    } else if (kind === 'deco') {
      // scenery that belongs to a course (crane, helicopter, bridge, sky road): no collision, no floor
      if (opts.x != null) o.x = opts.x;
      const m = (opts.instanced ? this.instPool(opts.key, opts.make) : this.pool(opts.key, opts.make)).get();
      m.userData.off = 0; m.userData.y = opts.y || 0;
      o.parts.push([opts.key, m]);
    } else if (kind === 'car') {
      // a car on the sky road: drives across the track (x), loops through the garages at each end
      const T_ = CAR_TYPES[opts.type];
      Object.assign(o, { x: opts.x, vx: opts.vx, base: opts.base, carH: T_.h, carHW: T_.len / 2, carType: opts.type });
      const dir = opts.vx > 0 ? 1 : -1;
      const key = 'car_' + opts.type + dir;
      const m = this.instPool(key, () => buildCar(opts.type, dir)).get();
      m.userData.off = len / 2; m.userData.y = opts.base;
      m.userData.colors = [new THREE.Color(carColor(opts.type, Math.floor(R() * 7)))];
      o.parts.push([key, m]);
    } else if (opts.cart) {
      const m = this.pool('cart', () => buildCart(a)).get();
      m.userData.off = len / 2;
      o.parts.push(['cart', m]);
    } else {
      let opts2 = VARIANTS[districtAt(front).id][kind];
      if (opts.base || opts.plain) opts2 = opts2.filter((v) => v !== 'crossing'); // no road crossings up on a skyway (or in a Pulse row)
      if (!opts2.length) opts2 = [kind];
      let v = opts2[Math.floor(R() * opts2.length)];
      // now and then a high barrier is a sheet of holo glass you can roll (or FLOW) straight through
      if (kind === 'high' && !opts.base && !opts.plain && !this.corruptP && R() < 0.17) { v = 'glass'; o.glass = true; }
      const m = (v === 'crossing' || v === 'glass' ? this.pool(v, () => BUILDERS[v](a)) : this.instPool(v, () => BUILDERS[v](a))).get();
      m.userData.off = 0.15;
      o.parts.push([v, m]);
    }
    // in the Glitch layers some trains and barriers are corrupted: run into one and you phase through
    // (Math.random, not the course RNG: Daily Runs never have it on)
    o.corrupt = !!(this.corruptP && (kind === 'train' || kind === 'low' || kind === 'high') && Math.random() < this.corruptP);
    if (kind === 'sky' || kind === 'block') this.skyBusyUntil = Math.max(this.skyBusyUntil || 0, front + len);
    // obstacles can stand on a skyway deck: lift their meshes (pooled meshes keep userData, so always set it)
    if (kind !== 'sky' && kind !== 'deco') for (const [, m] of o.parts) m.userData.y = o.base;
    // now and then a barrier or a container stack arrives as you run up to it: lowered from the sky,
    // punched up out of the ballast or swung in from the side. All of it is in place long before you
    // could reach it. (A hash of its spot, not the course RNG: the course itself stays the same.)
    if ((kind === 'low' || kind === 'high' || kind === 'block') && !o.base && !opts.plain && !o.glass && !this.corruptP && front > 160 && o.parts.length && o.parts[0][0] !== 'crossing') {
      const hsh = Math.abs(Math.sin(front * 12.9898 + lane * 78.233) * 43758.5453) % 1;
      if (hsh < 0.3) o.arrive = { type: kind === 'block' || hsh < 0.12 ? 'drop' : hsh < 0.21 ? 'rise' : 'slide', side: hsh * 100 % 1 < 0.5 ? -1 : 1, done: false };
    } else o.arrive = null;
    this.obs.push(o);
    // a deck up in the air (and a ramp between decks) leaves the track under it free for the rows below;
    // ramps that rise from the track or stand on posts down to it take up their lane
    // (and so do obstacles standing up on a deck)
    const aloft = (kind === 'sky' && (!o.rise || (opts.foot != null && opts.foot > 0.5))) || (kind !== 'sky' && o.base > 0.5);
    if (!(kind !== 'sky' && o.base > 0.5)) this.laneEnd[lane] = Math.max(this.laneEnd[lane], aloft ? front + 1 : front + len);
    // coins laid before a ramp went in would sit inside its slope: lift them onto it
    if (kind === 'ramp' || this.isRampUp(o)) {
      for (const c of this.coins) {
        if (Math.abs(c.x - o.x) > 0.5 || c.d < front - 0.5 || c.d > front + len + 0.5) continue;
        const top = kind === 'ramp' ? TRAIN_H * clamp((c.d - front) / len, 0, 1) : o.h + o.rise * clamp((c.d - front) / len, 0, 1);
        if (c.y < top + 0.8 && c.y > top - 3) c.y = top + 0.8;
      }
    }
    return o;
  }

  // a skyway ramp between a deck and the track or a train roof, either way (not a deck high in the air)
  isRampUp(o) { return o.kind === 'sky' && o.rise !== 0 && Math.min(o.h, o.h + o.rise) <= TRAIN_H + 0.1 && !o.dead; }

  addTrain(lane, front, cars, moving = false, depart = false) {
    // a train that would drive through a parkour stack in its lane stays parked instead
    if ((moving || depart) && this.obs.some((o) => o.kind === 'block' && !o.dead && o.lane === lane)) { moving = false; depart = false; }
    const len = cars * CAR_LEN + (cars - 1) * CAR_GAP;
    // tight tempo: oncoming trains come at you a little faster than in the classic run (they start
    // rolling 95 m out, so they still cover less than the 75 m kept clear for them); departing ones
    // pull away a little slower, so you can catch them
    const vt = depart ? -rand(7, 11) * (TEMPO.tight ? 0.85 : 1) : moving ? (TEMPO.tight ? rand(10.5, 14.5) : rand(9, 13)) : 0;
    const o = this.addObstacle('train', lane, front, len, { cars, moving, vt, scheme: Math.floor(R() * 5) });
    // a departing train keeps rolling ahead until you pass its tail, so keep its lane clear for as
    // far as it can travel in that time (slow early-game speeds mean a long chase)
    if (depart) {
      const close = Math.max(5, plannedSpeed(front + this.spOff) - 2 + o.vt); // closing speed, with slack for stumbles
      const travel = -o.vt * ((75 + len) / close);
      o.reach = travel + 20;
      this.laneEnd[lane] = Math.max(this.laneEnd[lane], front + len + o.reach);
    }
    return o;
  }

  addCoin(lane, d, y) {
    if (this.coins.length >= this.coinCap - 1) return null;
    const c = { x: laneX(lane), y, d, mag: false };
    this.coins.push(c);
    return c;
  }

  // what a gantry signal over lane l at distance d should show
  signalAt(l, d) {
    let amber = false;
    for (const o of this.obs) {
      if (o.dead || o.lane !== l) continue;
      if (o.kind === 'train' && o.moving && o.vt > 0 && o.front > d - 4 && o.front - d < 170) return 0xff2a3a;
      if ((o.kind === 'train' || o.kind === 'high' || o.kind === 'low' || o.kind === 'block') && o.front + o.len > d && o.front < d + 45) amber = true;
    }
    return amber ? 0xffb020 : 0x3dff7a;
  }

  inFrenzy(d) { return this.frenzies.some((f) => d >= f.from && d <= f.to); }
  inCalm(d) { return this.calm.some((f) => d >= f.from && d <= f.to); }

  addItem(kind, type, lane, d, y) {
    const a = this.assets;
    const BY = { star: () => buildStar(a), cell: () => buildCell(a), crew: () => new THREE.Object3D(), parcel: () => buildParcel(a), drop: () => buildDropBox(a) };
    const key = BY[kind] ? kind : kind === 'power' ? 'pu_' + type : kind === 'letter' ? 'lt_' + type : kind === 'gate' ? 'gate' : kind === 'sticker' ? 'sticker' : 'mystery';
    const make = BY[kind] || (kind === 'power' ? () => buildPowerup(a, type) : kind === 'letter' ? () => buildLetter(a, type) : kind === 'gate' ? () => buildFrenzyGate(a) : kind === 'sticker' ? () => buildSticker(a) : () => buildMystery(a));
    const mesh = this.pool(key, make).get();
    this.items.push({ kind, type, key, x: laneX(lane), y, d, mesh, taken: false });
  }

  // The underside of the lowest flat skyway deck above a head at headY (Infinity if none): decks are
  // solid from below
  ceilingAt(x, d, headY) {
    let c = Infinity;
    for (const o of this.obs) {
      if (o.kind !== 'sky' || o.dead || o.rise || o.net || Math.abs(o.x - x) > o.halfW) continue;
      if (d < o.front || d > o.front + o.len) continue;
      const under = o.h - DECK_UNDER;
      if (under >= headY - 0.05 && under < c) c = under;
    }
    return c;
  }

  // Walkable surface height at (x, d) for a body whose feet are at feetY
  supportAt(x, d, feetY, track = true) {
    let h = 0, by = null;
    for (const o of this.obs) {
      if (o.kind !== 'train' && o.kind !== 'ramp' && o.kind !== 'low' && o.kind !== 'rail' && o.kind !== 'sky' && o.kind !== 'block' && o.kind !== 'island') continue;
      if (o.dead || Math.abs(o.x - x) > (o.kind === 'rail' ? 0.62 : o.halfW)) continue;
      if (d < o.front - 0.3 || d > o.front + o.len + 0.3) continue;
      // low obstacles have a walkable top: clip one with your feet and you land on it
      // (a skyway is one-way: you pass under it, and only land on it from above)
      const top = o.kind === 'island' ? islandTop(o, d) : o.kind === 'train' ? TRAIN_H : o.kind === 'block' ? o.top : o.kind === 'sky' ? o.h + o.rise * clamp((d - o.front) / o.len, 0, 1) : o.kind === 'low' ? LOW_H + o.base : o.kind === 'rail' ? railTop(o, d) : TRAIN_H * clamp((d - o.front) / o.len, 0, 1);
      // a flat skyway deck only holds you once your feet are level with or above it: jumping up from
      // under it (off a train roof, a stack, Spring Boots) bumps your head instead of popping you on top
      // (an island platform is a step up: move across onto it and you're on it)
      const tol = o.kind === 'sky' && !o.rise ? 0.06 : o.kind === 'island' ? ISL_H + 0.15 : 0.75;
      if (top <= feetY + tol && top > h) { h = top; by = o; }
    }
    if (track) this.lastSupport = by;
    return h;
  }

  surfaceAt(lane, d) {
    let h = 0;
    for (const o of this.obs) {
      if (o.lane !== lane || o.moving) continue;
      if (d < o.front || d > o.front + o.len) continue;
      if (o.kind === 'train') h = Math.max(h, TRAIN_H);
      else if (o.kind === 'block') h = Math.max(h, o.top);
      else if (o.kind === 'island') h = Math.max(h, islandTop(o, d));
      else if (o.kind === 'rail') h = Math.max(h, railTop(o, d));
      else if (o.kind === 'ramp') h = Math.max(h, TRAIN_H * (d - o.front) / o.len);
      else if (this.isRampUp(o)) h = Math.max(h, o.h + o.rise * (d - o.front) / o.len);
    }
    return h;
  }

  coinHeight(lane, d) {
    let y = this.surfaceAt(lane, d) + 0.8;
    const arc = this.jumpArc;
    for (const o of this.obs) {
      if (o.lane !== lane) continue;
      if ((o.base || 0) > 0.5) continue; // up on a skyway deck: not in the way of coins on the track
      if (o.kind === 'low' && Math.abs(d - o.front) < arc) {
        const t = (d - o.front) / arc;
        y = Math.max(y, 0.8 + 2.2 * (1 - t * t));
      }
      if (o.kind === 'high' && Math.abs(d - o.front) < 1.8) y = 0.45;
    }
    return y;
  }

  solid(o) {
    switch (o.kind) {
      case 'train': return [0, TRAIN_H, TRAIN_W / 2, 0.75];
      case 'block': return [0, o.top, TRAIN_W / 2, 0.75];
      case 'low': return [0, LOW_H, TRAIN_W / 2, 0.6]; // feet above 0.45 step onto it instead of crashing
      case 'high': return [1.45, o.y1 || 2.65, TRAIN_W / 2 + 0.1, 0];
      case 'rail': return [0, RAIL_H, 0.3, 0.6];
      case 'swing': return [o.y0, o.y1, o.hw, 0];
      case 'car': return [0, o.carH, o.carHW, 0.5];
      default: return null;
    }
  }

  collide(px, d, y, h, prevD, prevX) {
    for (const o of this.obs) {
      if (o.dead) continue;
      const s = this.solid(o);
      if (!s) continue;
      const [y0, y1, hw, topTol] = s;
      if (Math.abs(o.x - px) > hw + 0.32) continue;
      if (d + 0.4 < o.front || d - 0.4 > o.front + o.len) continue;
      if (o.kind === 'rail' && d < o.front + RAIL_IN + 0.3) continue; // the sloped end carries you up
      const b = o.base || 0; // standing on a skyway deck
      if (y >= y1 + b - topTol) continue;
      if (y + h <= y0 + b) continue;
      const side = prevD + 0.4 >= o.prevFront + 0.05 && Math.abs(o.x - prevX) > 0.15;
      return { o, side };
    }
    return null;
  }

  // ---------------- generation ----------------
  generate(upTo) {
    let guard = 0;
    while (this.cursor < upTo && guard++ < 40) {
      const speed = plannedSpeed(this.cursor + this.spOff);
      this.jumpArc = clamp(speed * 0.375, TEMPO.tight ? 4.4 : 5.7, 11.5); // coin arcs match the real jump (~0.75s airtime)
      this.genRow(speed);
    }
  }

  genRow(speed) {
    const M = (this.game && this.game.mods) || {};
    const at = this.cursor + this.spOff;
    const K = dk(), tight = TEMPO.tight;
    const diff = clamp(at / (2800 * K), 0, 1);
    const hard = clamp((at - 1800 * K) / (6000 * K), 0, 1); // later ramp: tighter rows, more trains, combo patterns
    const sp = Math.max(speed, tight ? 12 : 16);
    // classic: rows never get closer than ~0.7s apart, so it stays readable at top speed.
    // tight: a row every ~11 m at the start (0.85s), packing down to ~0.55s late in a run
    const gap = tight
      ? Math.max(sp * (0.58 - 0.06 * hard), 7.5) + rand(0, 4.5 * (1 - diff) + 2 - 1 * hard)
      : Math.max(sp * (0.78 - 0.08 * hard), 15) + rand(0, 10 * (1 - diff) + 5 - 3 * hard);
    const prevD = this.cursor;
    const d = prevD + gap;
    this.cursor = d;
    this.rowCount++;
    // a Pulse Section: rows on the song's bar lines (the game worked out where they fall)
    const P = this.pulse;
    if (P) {
      const last = P.rows[P.rows.length - 1];
      if (P.i < P.rows.length && d > P.rows[0].d - 60) {
        const r = P.rows[P.i];
        if (P.i === 0 && d < r.d - 6) { this.coinRun(this.safe, prevD + 3, d - 2); return; } // a clear run-in
        this.cursor = r.d; P.i++;
        this.pulseRow(prevD, r);
        return;
      }
      if (P.i >= P.rows.length) {
        if (prevD < last.d + 22) { this.cursor = Math.max(d, last.d + 22); this.coinRun(this.safe, prevD + 3, this.cursor - 2); return; }
        this.pulse = null;
      }
    }
    // Coin Frenzy: a stretch with no obstacles and coins in every lane
    if (d > this.nextFrenzy && Object.values(this.laneEnd).every((e) => e < d - 4)) {
      this.frenzies.push({ from: d, to: d + 200 });
      this.addItem('gate', 'frenzy', 1, d, 0);
      this.nextFrenzy = d + 200 + rand(3400, 4700) * K;
    }
    // out of the tunnel onto the Rooftop Line you're launched into the air: keep the landing clear
    if (this.game) {
      const lc = launchCalm(d + 70);
      if (lc && !this.calm.some((c) => c.from === lc.from)) { this.calm.push(lc); this.calm.sort((a, b) => a.from - b.from); }
    }
    if (this.inCalm(d) || this.inCalm(prevD + 2)) {
      const fight = this.calm.find((f) => f.boss && d >= f.from && d <= f.to);
      if (fight) this.bossRow(prevD, d, fight);
      else this.coinRun(this.safe, prevD + 3, d - 2);
      return;
    }
    if (this.inFrenzy(d) || this.inFrenzy(prevD + 2)) {
      for (let l = 0; l < 3; l++) this.coinRun(l, prevD + 2, d, true);
      // a little spice so a frenzy isn't just coasting: now and then a single low hurdle (only ever one
      // lane, never in the first stretch) or a rush pad to chain into
      const f = this.frenzies.find((z) => d >= z.from && d <= z.to);
      if (f && d - f.from > 35 && f.to - d > 15) {
        const k = this.frenzyRow = (this.frenzyRow || 0) + 1, mid = (prevD + d) / 2;
        if (k % 3 === 1) this.addObstacle('low', Math.floor(Math.random() * 3), mid, 0.3);
        else if (k % 4 === 2) this.addFeat('pad', Math.floor(Math.random() * 3), mid);
      }
      return;
    }
    if (d > this.nextIsland && this.game && !M.fast) {
      const len = pick([84, 96, 108, 120]);
      if (this.islandFits(d, len)) { this.placeIsland(d, len, sp); return; }
      this.nextIsland = d + 30;
    }

    // a district's own gimmick (blast doors, a cargo crane, ice floes, a track switch) takes a whole row
    if (this.gim.row(d, R, sp)) return;

    if (this.rowCount % ((hard > 0.5 ? 14 : 10) + (tight ? 3 : 0)) === 0) {
      this.coinRun(this.safe, prevD + 3, d - 2);
      this.maybeItems(this.safe, d - gap / 2);
      return;
    }

    const oldSafe = this.safe;
    if (R() < (tight ? 0.5 : 0.42)) {
      const cand = clamp(this.safe + (R() < 0.5 ? -1 : 1), 0, 2);
      if (cand !== this.safe && cand !== this.reserve && this.laneEnd[cand] < d - sp * 0.55) this.safe = cand; // (not into a lane kept clear for an oncoming train)
    }
    const safe = this.safe;

    const trainP = lerp(0.35, 0.6, diff) + 0.08 * hard + (tight ? 0.05 : 0);
    const nearRift = false;
    // oncoming trains from the very start: the opening stretch gets extra so a run kicks off with action
    const early = at < 450 ? 0.22 : 0;
    const movingP = this.cursor > (M.express ? 90 : 110) && d < this.nextFrenzy - 130 && !nearRift ? Math.min(tight ? 0.6 : 0.5, (lerp(0.08, 0.22, diff) + 0.08 * hard + early + (tight ? 0.09 : 0)) * (M.express || 1)) : 0;
    const railP = M.rails ? 0.2 : 0.12;
    let trains = 0;
    const content = [null, null, null];
    // an island platform is coming up: keep the middle lane clear for its approach
    const islandDue = !!this.game && !M.fast && d > this.nextIsland - 45;
    for (let l = 0; l < 3; l++) {
      if (this.laneEnd[l] > d - 2 || this.underSkyEnd(l, d) || (islandDue && l === 1)) continue;
      const r = R();
      if (l === safe) {
        if (r < 0.18 && this.laneEnd[l] < d - 10) content[l] = 'ramp';
        else if (r < 0.18 + railP && this.cursor > (M.rails ? 60 : 220) && this.laneEnd[l] < d - 10) content[l] = 'rail';
        else if (hard > 0 && r < 0.18 + railP + 0.14 * hard && this.laneEnd[l] < d - 10) content[l] = 'double';
        else if (r < 0.47) content[l] = 'low';
        else if (r < 0.63 && this.cursor > (tight ? 70 : 120)) content[l] = 'high';
        else content[l] = 'free';
      } else if (r < movingP && this.laneEnd[l] < d - (tight ? 45 : 55) && l !== oldSafe) content[l] = 'moving';
      else if (diff > 0.08 && r < movingP + 0.07 && this.laneEnd[l] < d - 45 && l !== oldSafe && d < this.nextFrenzy - 130) content[l] = 'cart';
      else if (r < movingP + 0.14 && this.cursor > 200 && this.laneEnd[l] < d - (tight ? 12 : 20) && l !== oldSafe && d < this.nextFrenzy - 260) content[l] = 'depart';
      else if (r < movingP + trainP && trains < 2) { content[l] = 'train'; trains++; }
      else if (r < movingP + trainP + (tight ? 0.22 : 0.15)) content[l] = 'low';
      else if (r < movingP + trainP + (tight ? 0.36 : 0.25) && this.cursor > (tight ? 70 : 120)) content[l] = 'high';
      else content[l] = this.cursor > (M.rails ? 60 : 300) && R() < (M.rails ? 0.35 : 0.12) ? 'rail' : R() < 0.5 ? 'free' : 'coins';
    }
    if (content[safe] === 'ramp') {
      for (let l = 0; l < 3; l++) if (l !== safe && content[l] && content[l] !== 'moving' && R() < 0.6) content[l] = 'train';
    }
    // the opening: an oncoming train every ~200 m for the first stretch, on top of the random ones.
    // A lane is kept clear for it a little ahead, so it has room to come at you. The tight tempo keeps
    // doing this all run (every ~55-110 m): its rows are too dense to leave a lane free by chance.
    const rl = this.reserve;
    if (rl != null) {
      if (rl === safe || (islandDue && rl === 1)) this.reserve = null;
      else if (d > this.nextOncoming && this.laneEnd[rl] < d - (tight ? 45 : 55) && rl !== oldSafe && !nearRift) {
        content[rl] = 'moving';
        this.reserve = null;
        this.nextOncoming = tight ? d + rand(55, 110) : at < 650 ? d + rand(150, 240) : Infinity;
      } else if (content[rl] !== 'moving') content[rl] = null;
    } else if (d > this.nextOncoming - 70 && !nearRift && d < this.nextFrenzy - 200 && !M.fast) {
      // (not a lane under a skyway deck: the track under it shouldn't sit empty waiting for a train)
      let cands = [0, 1, 2].filter((l) => l !== safe && !this.deckOver(l, d, d + 70) && !(islandDue && l === 1));
      if (!cands.length) cands = [0, 1, 2].filter((l) => l !== safe);
      this.reserve = cands.reduce((a, b) => (this.laneEnd[a] <= this.laneEnd[b] ? a : b));
      if (content[this.reserve] !== 'moving') content[this.reserve] = null;
    }

    const placed = [];
    for (let l = 0; l < 3; l++) {
      switch (content[l]) {
        case 'rail': {
          const len = pick([22, 30, 38]);
          placed.push(this.addObstacle('rail', l, d, len));
          this.laneEnd[l] = Math.max(this.laneEnd[l], d + len + 6); // room to drop off the end
          if (l === safe || R() < 0.6) this.coinRun(l, d + RAIL_IN + 1.5, d + len - 1);
          break;
        }
        case 'ramp':
          this.addObstacle('ramp', l, d, RAMP_LEN);
          this.addTrain(l, d + RAMP_LEN, Math.floor(rand(2, 4.99)));
          break;
        case 'train':
          placed.push(this.addTrain(l, d + (content[safe] === 'ramp' ? RAMP_LEN + rand(-2, 6) : 0), Math.floor(rand(1, diff > 0.3 ? 4.99 : 3.99))));
          break;
        case 'moving':
          this.addTrain(l, d + 20, Math.floor(rand(1, 3.99)), true);
          break;
        case 'low': this.addObstacle('low', l, d, 0.3); break;
        case 'double': {
          // jump the barrier, then roll straight under the sign right after it
          const d2 = d + (tight ? clamp(sp * 0.72, 8.5, 17) : clamp(sp * 0.75, 12, 28)); // tight: swipe down in the air to drop into the roll
          this.addObstacle('low', l, d, 0.3);
          this.addObstacle('high', l, d2, 0.3);
          this.laneEnd[l] = Math.max(this.laneEnd[l], d2 + 4);
          break;
        }
        case 'depart': this.addTrain(l, d, Math.floor(rand(2, 3.99)), true, true); break;
        case 'cart': this.addObstacle('low', l, d + 18, 1.7, { moving: true, vt: rand(6, 9) * (tight ? 0.7 : 1), cart: true }); break;
        case 'high': this.addObstacle('high', l, d, 0.3); break;
        case 'coins': if (R() < 0.5) this.coinRun(l, d - 6, d + 12); break;
      }
    }

    // Glitch doors in lanes that have nothing in them this row
    if (this.portalHook) {
      const want = this.portalHook.want(d);
      if (want) {
        const free = [0, 1, 2].filter((l) => (!content[l] || content[l] === 'free' || content[l] === 'coins') && this.laneEnd[l] < d - 3);
        let n = 0;
        for (const spec of want) {
          if (!free.length) break;
          const l = free.splice(Math.floor(Math.random() * free.length), 1)[0];
          this.portals.push({ ...spec, lane: l, x: laneX(l), d: d + 4, done: false, mesh: null });
          this.laneEnd[l] = Math.max(this.laneEnd[l], d + 10);
          n++;
        }
        this.portalHook.placed(d, n);
      }
    }

    if (this.game) { this.placeFeatures(d, content); this.gim.extras(d, content, R, sp); }

    if (R() < (tight ? 0.85 : 0.65)) {
      if (oldSafe === safe) this.coinRun(safe, prevD + 2, d + (content[safe] === 'ramp' ? RAMP_LEN + 12 : 4));
      else {
        const mid = (prevD + d) / 2;
        this.coinRun(oldSafe, prevD + 2, mid - 3);
        this.coinRun(safe, mid + 3, d + 4);
      }
    }
    if (content[safe] === 'free' || content[safe] === 'low') this.maybeItems(safe, d - gap / 2);
    // stickers hide in awkward spots: above a grind rail or up on a train roof
    if (d > this.nextSticker && this.game && placed.length) {
      const o = placed.find((x) => x.kind === 'rail') || placed.find((x) => x.kind === 'train' && x.len > 12);
      const sd = o ? (o.kind === 'rail' ? o.front + o.len * 0.65 : o.front + 6) : 0;
      // never right behind a crewmate: the hologram must read on its own
      if (o && !this.items.some((i) => i.kind === 'crew' && Math.abs(i.d - sd) < 22)) {
        if (o.kind === 'rail') this.addItem('sticker', 'sticker', o.lane, o.front + o.len * 0.65, RAIL_H + 1.25);
        else this.addItem('sticker', 'sticker', o.lane, o.front + 6, TRAIN_H + 1.2);
        this.nextSticker = d + rand(1100, 1700) * K;
      }
    }
  }

  // ---------------- island platforms ----------------
  // a station platform down the middle lane: run up its sloped end and along it while trains pass on
  // both sides (oncoming, pulling away, or standing at the platform), different every time
  // can a Pulse Section run from a to b? Nothing long may reach into it (trains, rails, decks), and it
  // must not meet a frenzy, a calm stretch, an island platform or a gimmick
  pulseFits(a, b) {
    if (this.pulse) return false;
    if (Object.values(this.laneEnd).some((e) => e > a - 10)) return false;
    if (this.skyEnds.some((x) => x.to > this.cursor - 5) || this.calm.some((c) => c.to > a - 80 && c.from < b + 30)) return false;
    if (this.frenzies.some((f) => f.to > a - 80 && f.from < b + 30) || this.nextFrenzy < b + 60) return false;
    if (this.nextIsland < b + 40 && this.nextIsland > this.cursor - 120) return false;
    return true;
  }

  // a row of a Pulse Section: the whole width, so the move is the same in every lane, on the beat
  pulseRow(prevD, r) {
    // coins lead along the lane you'll be in
    this.coinRun(r.lane ?? this.safe, prevD + 2, r.d - 2.5);
    if (r.kind === 'jump' || r.kind === 'roll') {
      for (let l = 0; l < 3; l++) {
        const o = this.addObstacle(r.kind === 'roll' ? 'high' : 'low', l, r.d, 0.3, { plain: true });
        o.pulse = true;
        this.laneEnd[l] = Math.max(this.laneEnd[l], r.d + 2);
      }
      if (r.kind === 'jump') this.coinRun(r.lane ?? this.safe, r.d - 2, r.d + 2); // a coin over the top of the jump
    } else {
      // a gate: every lane but one is fenced off (a barrier with a bar over it: no jumping or rolling it)
      for (let l = 0; l < 3; l++) {
        if (l === r.lane) continue;
        for (const k of ['low', 'high']) { const o = this.addObstacle(k, l, r.d, 0.3, { plain: true }); o.pulse = true; o.gate = true; }
        this.laneEnd[l] = Math.max(this.laneEnd[l], r.d + 2);
      }
    }
    if (r.lane != null) this.safe = r.lane;
  }

  islandFits(d, len) {
    const a = d - 25, b = d + len + 25;
    if (this.laneEnd[1] > d - 14 || b > this.nextFrenzy - 60 || this.inCalm(a) || this.inCalm(b)) return false;
    if (a < (this.skyBusyUntil || 0) + 25 || this.deckOver(0, a, b) || this.deckOver(1, a, b) || this.deckOver(2, a, b)) return false;
    if (this.portals.some((p) => p.d > a - 10 && p.d < b)) return false;
    for (let z = a; z <= b; z += 8) if (inTunnel(z) || stationAt(z)) return false;
    return true;
  }

  placeIsland(d, len, sp) {
    const tight = TEMPO.tight;
    this.addObstacle('island', 1, d, len);
    const end = d + len;
    this.skyBusyUntil = Math.max(this.skyBusyUntil || 0, end + 10);
    // traffic either side: each track gets its own random mix, and at least one train drives through
    const lead = R() < 0.5 ? 0 : 2;
    for (const l of [0, 2]) {
      let cur = Math.max(this.laneEnd[l], d - 30);
      const vt = tight ? rand(13, 18) : rand(12, 17); // trains run through a station fast
      let guard = 0;
      while (guard++ < 4) {
        const r = l === lead && guard === 1 ? 0 : R();
        const cars = Math.floor(rand(2, 4.99));
        const tlen = cars * CAR_LEN + (cars - 1) * CAR_GAP;
        if (r < 0.6) {
          // oncoming: room in front of it to come at you. It starts rolling ~95 m out and meets you about
          // 50 m short of where it started, so it passes you somewhere along the platform
          const f = Math.max(cur + 55, d + 55) + rand(0, 25);
          if (f > end + 35) break;
          const o = this.addTrain(l, f, cars, true);
          o.vt = vt;
          cur = f + tlen;
        } else if (r < 0.8 && cur < d + 20) {
          // pulling out of the station ahead of you
          const f = Math.max(cur + 8, d + 6) + rand(0, 20);
          if (f > end - 30) break;
          this.addTrain(l, f, cars, true, true);
          cur = this.laneEnd[l];
          break;
        } else {
          // standing at the platform
          const f = Math.max(cur + 10, d + 4) + rand(0, 30);
          if (f + tlen > end + 10) break;
          this.addTrain(l, f, cars);
          cur = f + tlen;
        }
        if (cur > end - 20) break;
      }
      this.laneEnd[l] = Math.max(this.laneEnd[l], cur, end - 10);
    }
    // on the platform: a barrier or a hanging sign or two, a line of coins over and under them
    const hurdles = [];
    let z = d + ISL_IN + rand(10, 18);
    while (z < end - ISL_IN - 12) {
      const kind = R() < 0.55 ? 'low' : 'high';
      this.addObstacle(kind, 1, z, 0.3, { base: ISL_H });
      hurdles.push({ kind, z });
      z += Math.max(sp * 1.4, 24) + rand(0, 20);
    }
    const arc = this.jumpArc, step = tight ? 1.7 : 2.3;
    for (let c = d + 1.5; c < end - 1; c += step) {
      let y = islandTop({ front: d, len }, c) + 0.8;
      for (const h of hurdles) {
        if (h.kind === 'low' && Math.abs(c - h.z) < arc) { const t = (c - h.z) / arc; y = Math.max(y, ISL_H + 0.8 + 2.2 * (1 - t * t)); }
        if (h.kind === 'high' && Math.abs(c - h.z) < 1.8) y = ISL_H + 0.45;
      }
      this.addCoin(1, c, y);
    }
    this.laneEnd[1] = Math.max(this.laneEnd[1], end + 2);
    this.safe = 1;
    this.reserve = null;
    this.nextOncoming = Math.max(this.nextOncoming, end + rand(40, 80));
    this.cursor = end - 6;
    this.nextIsland = end + rand(900, 1400) * dk();
  }

  // a Route asks for more of the features its objectives need (feat: spacing factors, crew: true)
  applyRoute(feat, len) {
    this.featScale = feat || {};
    const f = this.featScale;
    if (f.sky) this.nextSky = rand(110, 170);
    if (f.vent) this.nextVent = rand(100, 150);
    if (f.pad) this.nextPad = rand(80, 120);
    if (f.hatch) this.nextHatch = rand(100, 150);
    if (f.crew) this.nextCrew = len * rand(0.3, 0.5);
  }
  fs(k) { const v = this.featScale && this.featScale[k]; return typeof v === 'number' ? v : 1; }

  // is there a skyway deck over lane l anywhere between a and b?
  deckOver(l, a, b) {
    const x = laneX(l);
    return this.obs.some((o) => o.kind === 'sky' && !o.dead && Math.abs(o.x - x) <= o.halfW && o.front < b && o.front + o.len > a);
  }

  // where a skyway ends you drop back down: keep that stretch of its lane clear
  underSkyEnd(l, d) { return this.skyEnds.some((s) => s.lane === l && d >= s.from && d <= s.to); }

  addFeat(kind, lane, d, extra = {}) {
    const B = { vent: buildVent, pad: buildPad, hatch: buildHatch };
    const mesh = this.instPool(kind, () => B[kind](this.assets)).get();
    this.feats.push({ kind, key: kind, lane, x: laneX(lane), d, mesh, used: false, ...extra });
  }

  // A skyway complex: a steam vent in front throws you up onto it. Its look depends on the district,
  // and its layout is one of four:
  //   long   - one long deck
  //   gaps   - a broken deck: jump the gaps (miss one and you drop back to the track)
  //   hop    - two decks side by side, overlapping: switch lanes up in the air to stay up
  //   tiers  - a vent on the deck throws you up to a second, golden deck with the prize at its end
  // The lanes under the decks stay open, and the track where you drop off is kept clear.
  placeSkyway(d, take, free, force = null, forceEntry = null) {
    // how much track there is before the next tunnel (a skyway can't run into one): only courses that
    // fit are picked, so a long one never wastes the slot
    let room = 0;
    for (let z = d - 10; z < d + 900; z += 10) { if (inTunnel(z)) break; room = z - d; }
    const SPAN = { cloud: 710, tower: 690, street: 370, parkour: 370 };
    const fits = (k) => room >= (SPAN[k] || 270);
    if (!fits('long')) return false;
    const l = take();
    const H1 = SKY_H, H2 = SKY_H + 4.6;
    const dist = districtAt(d + 20).id;
    const style = { downtown: 'glass', neon: 'glass', oldtown: 'wood', beach: 'wood', frost: 'snow', harbor: 'girder', rooftop: 'girder', foundry: 'girder' }[dist] || 'steel';
    const r = R();
    let layout = force || (r < 0.13 ? 'long' : r < 0.24 ? 'gaps' : r < 0.35 ? 'hop' : r < 0.46 ? 'tiers' : r < 0.56 ? 'tower' : r < 0.68 ? 'street' : 'parkour');
    // a cloud run (the big one) whenever there's room for it, now and then, past the opening stretch
    if (!force && d + this.spOff > 1100 * dk() && fits('cloud') && R() < 0.32) layout = 'cloud';
    if (!force && !fits(layout)) layout = pick(['long', 'gaps', 'hop', 'tiers'].concat(fits('street') ? ['street', 'parkour'] : []));
    if (layout === 'parkour') { this.placeParkour(d, l); return; }
    const near = free.filter((x) => Math.abs(x - l) === 1);
    if (layout === 'hop' && !near.length) layout = 'long';
    // the way up: a steam vent, a long ramp straight up from the track, or a train ramp onto a parked
    // train whose roof leads onto a sloped ramp up to the deck
    const e = R();
    const entry = forceEntry || (e < 0.4 ? 'vent' : e < 0.7 ? 'ramp' : 'train');
    // keep clear of tunnels (their roof is lower than a skyway)
    if (!fits(layout)) return;
    let front;
    if (entry === 'vent') {
      this.addFeat('vent', l, d + 2);
      front = d + 9;
    } else if (entry === 'ramp') {
      // a 30 m ramp rising from the track to deck height
      this.addObstacle('sky', l, d + 2, 30, { h: 0, rise: H1, style, foot: 0 });
      for (let z = d + 4; z < d + 31; z += 2.4) this.addCoin(l, z, 0.85 + H1 * (z - d - 2) / 30);
      front = d + 32;
    } else {
      // train ramp -> parked train -> a short slope from its roof up to the deck
      this.addObstacle('ramp', l, d + 2, RAMP_LEN);
      const cars = 2 + Math.floor(R() * 2);
      const tf = d + 2 + RAMP_LEN, tl = cars * CAR_LEN + (cars - 1) * CAR_GAP;
      this.addTrain(l, tf, cars);
      for (let z = tf + 2; z < tf + tl - 1; z += 2.4) this.addCoin(l, z, TRAIN_H + 0.85);
      this.addObstacle('sky', l, tf + tl, 14, { h: TRAIN_H, rise: H1 - TRAIN_H, style, foot: 0 });
      for (let z = tf + tl + 1; z < tf + tl + 14; z += 2.4) this.addCoin(l, z, TRAIN_H + 0.85 + (H1 - TRAIN_H) * (z - tf - tl) / 14);
      front = tf + tl + 14;
    }
    // first-level decks of the simple layouts hang from portal frames (not under a second deck or a
    // geyser's flight path)
    const framed = layout === 'long' || layout === 'gaps' || layout === 'hop';
    const deck = (lane, f0, len, h = H1, st = style) => {
      this.addObstacle('sky', lane, f0, len, { h, style: st, portal: framed && h === H1 });
      this.laneEnd[lane] = Math.max(this.laneEnd[lane], f0 + 1);
      for (let z = f0 + 3; z < f0 + len - 4; z += 2.4) this.addCoin(lane, z, h + 0.85);
      this.skyEnds.push({ lane, from: f0 + len - 8, to: f0 + len + 24 });
      return f0 + len;
    };
    const prize = (lane, z, h) => {
      const q = R();
      if (q < 0.6) this.addItem('star', 'star', lane, z, h + 1.3);
      else if (q < 0.8) this.addItem('cell', 'cell', lane, z, h + 1.25);
    };
    if (layout === 'cloud') {
      this.placeCloud(front, l, style, deck, entry);
    } else if (layout === 'long') {
      const end = deck(l, front, pick([60, 80]));
      prize(l, end - 6, H1);
    } else if (layout === 'gaps') {
      // three pieces with jumpable gaps; coins arc over each gap
      let z = front;
      const parts = [36, 20, 24]; // the first piece is long enough to land on from the vent at any speed
      parts.forEach((len, i) => {
        const end = deck(l, z, len);
        if (i < parts.length - 1) {
          const gap = TEMPO.tight ? pick([4, 4.5, 5.5]) : pick([5, 6, 7]); // a slower runner jumps shorter
          for (let k = 1; k < 4; k++) this.addCoin(l, end + gap * k / 4, H1 + 0.85 + Math.sin(Math.PI * k / 4) * 1.4);
          this.skyEnds.push({ lane: l, from: end - 2, to: end + gap + 2 });
          z = end + gap;
        } else prize(l, end - 5, H1);
      });
    } else if (layout === 'hop') {
      // the first deck ends while the second, one lane over, is already running beside it
      const l2 = near[Math.floor(R() * near.length)];
      free.splice(free.indexOf(l2), 1);
      deck(l, front, 50);
      const end = deck(l2, front + 36, 50);
      prize(l2, end - 6, H1);
    } else if (layout === 'street') {
      // a sky street: a deck 2 or 3 lanes wide and 120-200 m long. Switch lanes up top past rows of
      // jumps and roll-unders (one lane is always open), then ride a ramp back down or drop off the end.
      const wide = R() < 0.55 ? [0, 1, 2] : (l === 0 ? [0, 1] : l === 2 ? [1, 2] : (R() < 0.5 ? [0, 1] : [1, 2]));
      const cx = wide.reduce((a, k) => a + laneX(k), 0) / wide.length;
      const len = 120 + Math.floor(R() * 5) * 20, end = front + len;
      this.addObstacle('sky', l, front, len, { h: H1, style, lanes: wide.length, x: cx, portal: true });
      const blocks = [];
      const start = front + (entry === 'vent' ? 40 : 14);
      for (let z = start; z < end - 14; z += TEMPO.tight ? 13 + R() * 6 : 20 + R() * 8) {
        const open = wide[Math.floor(R() * wide.length)];
        for (const k of wide) {
          if (k === open) { if (R() < 0.2) this.addFeat('pad', k, z, { y: H1 }); continue; }
          const q = R();
          if (q < 0.4) { this.addObstacle('low', k, z, 0.3, { base: H1 }); blocks.push([k, 'low', z]); }
          else if (q < 0.75) { this.addObstacle('high', k, z, 0.3, { base: H1 }); blocks.push([k, 'high', z]); }
        }
      }
      // a coin line that weaves across the street, arcing over jumps and skipping roll-unders
      let cl = l;
      for (let z = front + 3; z < end - 3; z += 2.4) {
        if (R() < 0.05) cl = wide[Math.floor(R() * wide.length)];
        const b = blocks.find(([k, , bz]) => k === cl && Math.abs(bz - z) < 2.6);
        if (b && b[1] === 'high') continue;
        this.addCoin(cl, z, H1 + 0.85 + (b ? 1.5 : 0));
      }
      if (R() < 0.6) {
        // the way down: a ramp from the end of the street back to the track
        const dl = wide[Math.floor(R() * wide.length)];
        this.addObstacle('sky', dl, end, 30, { h: H1, rise: -H1, style, foot: 0 });
        for (let z = end + 2; z < end + 29; z += 2.4) this.addCoin(dl, z, 0.85 + H1 * (1 - (z - end) / 30));
        this.skyEnds.push({ lane: dl, from: end - 4, to: end + 50 });
      }
      for (const k of wide) this.skyEnds.push({ lane: k, from: end - 8, to: end + 24 });
      prize(wide[Math.floor(R() * wide.length)], end - 6, H1);
    } else if (layout === 'tower') {
      // a sky tower: 3 to 5 levels, 4.6 m apart. Each level is a long run with something on it (a jump,
      // a roll, a rush pad), and you climb to the next by a steam vent or a ramp. Every deck runs 25 m
      // past the one above it, so dropping a single level lands you on the deck below; falling two at
      // once costs a stumble, three or more and the drone has you.
      const n = 3 + Math.floor(R() * 3);
      const starts = [front], ups = [], arrive = ['vent'];
      for (let i = 0; i < n - 1; i++) {
        const L = 55 + Math.floor(R() * 4) * 10;
        const kind = R() < 0.5 ? 'vent' : 'ramp';
        const at = starts[i] + L;
        ups.push({ kind, at });
        arrive.push(kind);
        starts.push(kind === 'vent' ? at + 9 : at + 22);
      }
      const ends = new Array(n);
      ends[n - 1] = starts[n - 1] + 55 + Math.floor(R() * 3) * 10;
      for (let i = n - 2; i >= 0; i--) ends[i] = ends[i + 1] + 25;
      for (let i = 0; i < n; i++) {
        const h = H1 + i * 4.6, top = i === n - 1;
        this.addObstacle('sky', l, starts[i], ends[i] - starts[i], { h, style: top ? 'gold' : style });
        this.laneEnd[l] = Math.max(this.laneEnd[l], starts[i] + 1);
        this.skyEnds.push({ lane: l, from: ends[i] - 8, to: ends[i] + 24 });
        // where you can be on this level before the way up (or the end): skip the landing zone
        const from = starts[i] + (arrive[i] === 'vent' ? 40 : 12);
        const to = (top ? ends[i] - 14 : ups[i].at - 8);
        const blocks = [];
        for (let z = from; z < to - 4; z += TEMPO.tight ? 11 + R() * 7 : 16 + R() * 10) {
          const q = R();
          if (q < 0.45) { this.addObstacle('low', l, z, 0.3, { base: h }); blocks.push(['low', z]); }
          else if (q < 0.8) { this.addObstacle('high', l, z, 0.3, { base: h }); blocks.push(['high', z]); }
          else { this.addFeat('pad', l, z, { y: h }); }
        }
        // coins along the deck: arcing over jumps, skipping the roll-unders
        for (let z = starts[i] + 3; z < ends[i] - 4; z += 2.4) {
          const near = blocks.find(([, bz]) => Math.abs(bz - z) < 2.6);
          if (near && near[0] === 'high') continue;
          if (!top && z > ups[i].at - 2 && z < (ups[i].kind === 'vent' ? ups[i].at + 4 : ups[i].at + 22)) continue;
          this.addCoin(l, z, h + 0.85 + (near ? 1.5 : 0));
        }
        if (!top) {
          if (ups[i].kind === 'vent') this.addFeat('vent', l, ups[i].at, { y: h });
          else {
            this.addObstacle('sky', l, ups[i].at, 22, { h, rise: 4.6, style, foot: h });
            for (let z = ups[i].at + 2; z < ups[i].at + 21; z += 2.4) this.addCoin(l, z, h + 0.85 + 4.6 * (z - ups[i].at) / 22);
          }
        }
      }
      this.addItem('star', 'star', l, ends[n - 1] - 6, H1 + (n - 1) * 4.6 + 1.3);
      if (n >= 4) this.addItem('cell', 'cell', l, ends[n - 2] - 6, H1 + (n - 2) * 4.6 + 1.25);
    } else {
      // two levels: a vent half way along the lower deck throws you up to the golden deck
      const end1 = deck(l, front, 125); // runs well past the upper deck, so you drop back onto it
      const vz = front + 42; // past where the first vent can drop you, at any speed
      this.addFeat('vent', l, vz, { y: H1 });
      const end2 = deck(l, vz + 9, 42, H2, 'gold');
      prize(l, end2 - 6, H2);
      // the lower deck keeps going past the upper one, so you land back on it
      prize(l, end1 - 6, H1);
    }
  }

  // A cloud run: the highest course. From the first deck a steam geyser throws you two floors up, a
  // vent one more, and you're 20 m up on walkways that hang from tower cranes, helicopters, hot-air
  // balloons, cargo drones or a blimp: jump the gaps, hop across lanes. A trampoline net one floor
  // down throws you back up if you fall. Then the really high bridge: three lanes wide, with a sky road
  // crossing it at the same height, its cars, vans and trucks driving straight across your path
  // (jump the cars, dodge the tall ones). A long ramp takes you back down to the track.
  placeCloud(front, l, style, deck, entry) {
    const H1 = SKY_H, H3 = SKY_H + 9.2, HT = SKY_H + 13.8, W3 = 2 * LANE_W + TRAIN_W + 0.25;
    const prize = (lane, z, h) => { const q = R(); if (q < 0.65) this.addItem('star', 'star', lane, z, h + 1.3); else this.addItem('cell', 'cell', lane, z, h + 1.25); };
    // 1. the first deck and the geyser (two floors at once)
    const gz = front + (entry === 'vent' ? 40 : 18);
    deck(l, front, gz - front + 30);
    this.addFeat('vent', l, gz, { y: H1, boost: 9.2 });
    // 2. the landing deck two floors up, then a vent to the top
    const s3 = gz + 9, vz = s3 + 58;
    this.addObstacle('sky', l, s3, vz - s3 + 30, { h: H3, style });
    this.laneEnd[l] = Math.max(this.laneEnd[l], s3 + 1);
    for (let z = s3 + 40; z < vz - 3; z += 2.4) this.addCoin(l, z, H3 + 0.85);
    this.addFeat('vent', l, vz, { y: H3 });
    // 3. hanging walkways at the top
    const rigs = ['crane', 'heli', 'balloons', 'drones', 'blimp'];
    const order = [];
    while (order.length < 5) { const t = rigs[Math.floor(R() * rigs.length)]; if (order[order.length - 1] !== t) order.push(t); }
    const n = 4;
    let z = vz + 9, lane = l;
    const hangFrom = z;
    for (let i = 0; i < n; i++) {
      const len = i === 0 ? 48 : 30 + Math.floor(R() * 4) * 5;
      this.addObstacle('sky', lane, z, len, { h: HT, style: style === 'glass' || style === 'wood' || style === 'snow' ? style : 'bridge', hang: true });
      // the rig that holds it up (a crane stands beside the track on the far side from the deck)
      const t = order[i % order.length];
      const mx = t === 'crane' ? (laneX(lane) <= 0 ? 6.4 : -6.4) - laneX(lane) : 0;
      this.addObstacle('deco', lane, z, len, { key: `rig_${t}_${len}_${mx}`, make: () => buildSkyRig(t, len, TRAIN_W + 0.25, HT, mx), y: HT });
      for (let c = z + (i === 0 ? 30 : 2); c < z + len - 2; c += 2.4) this.addCoin(lane, c, HT + 0.85);
      if (i === n - 1) { z += len; break; }
      // the next one: straight on over a gap, or a lane over (overlapping: switch lanes in the air)
      if (R() < 0.5) {
        const gap = TEMPO.tight ? pick([4, 4.5, 5.5]) : pick([5, 6, 7]); // a slower runner jumps shorter
        for (let k = 1; k < 4; k++) this.addCoin(lane, z + len + gap * k / 4, HT + 0.85 + Math.sin(Math.PI * k / 4) * 1.4);
        z += len + gap;
      } else {
        const nl = lane === 1 ? (R() < 0.5 ? 0 : 2) : 1;
        for (let k = 1; k < 4; k++) this.addCoin(k < 2 ? lane : nl, z + len - 8 + k * 2.5, HT + 0.85 + Math.sin(Math.PI * k / 4) * 1.2);
        z += len - 8; lane = nl;
      }
    }
    // the safety net under the hanging walkways, three lanes wide
    // (just under the second deck's level, so running along that deck never touches it)
    const netFrom = s3 - 4, netTo = z + 14;
    this.addObstacle('sky', 1, netFrom, netTo - netFrom, { h: H3 - 0.3, style: 'net', lanes: 3, x: 0, net: true });
    // 4. the high bridge, with one or two sky roads across it
    const bz = z + pick([5, 6]);
    for (let k = 1; k < 4; k++) this.addCoin(lane, z + (bz - z) * k / 4, HT + 0.85 + Math.sin(Math.PI * k / 4) * 1.4);
    const BL = 150 + Math.floor(R() * 3) * 20;
    this.addObstacle('sky', 1, bz, BL, { h: HT, style: 'bridge', lanes: 3, x: 0, hang: true });
    this.addObstacle('deco', 1, bz, BL, { key: 'bridge' + BL, make: () => buildSuspension(BL, W3, HT), y: HT, x: 0, instanced: true });
    for (let k = 0; k < 3; k++) this.laneEnd[k] = Math.max(this.laneEnd[k], bz + 1);
    const roads = BL >= 190 ? [0.3, 0.7] : [0.45];
    const roadAt = roads.map((f) => Math.round(bz + BL * f));
    for (const rz of roadAt) this.placeSkyRoad(rz, HT);
    // jumps and roll-unders between the roads (one lane always open), and a coin line
    const blocks = [];
    for (let q = bz + 22; q < bz + BL - 16; q += 18 + R() * 8) {
      if (roadAt.some((rz) => q > rz - 10 && q < rz + 22)) continue;
      const open = Math.floor(R() * 3);
      for (let k = 0; k < 3; k++) {
        if (k === open) continue;
        const u = R();
        if (u < 0.4) { this.addObstacle('low', k, q, 0.3, { base: HT }); blocks.push([k, 'low', q]); }
        else if (u < 0.72) { this.addObstacle('high', k, q, 0.3, { base: HT }); blocks.push([k, 'high', q]); }
      }
    }
    let cl = lane;
    for (let q = bz + 2; q < bz + BL - 2; q += 2.4) {
      if (R() < 0.04) cl = Math.floor(R() * 3);
      if (roadAt.some((rz) => q > rz - 1 && q < rz + 13)) continue;
      const b = blocks.find(([k, , bq]) => k === cl && Math.abs(bq - q) < 2.6);
      if (b && b[1] === 'high') continue;
      this.addCoin(cl, q, HT + 0.85 + (b ? 1.5 : 0));
    }
    prize(Math.floor(R() * 3), bz + BL - 8, HT);
    // 5. the way down: a long ramp, three lanes wide
    const dz = bz + BL, DL = 100;
    this.addObstacle('sky', 1, dz, DL, { h: HT, rise: -HT, style: 'bridge', lanes: 3, x: 0, foot: 0 });
    for (let q = dz + 2; q < dz + DL - 2; q += 2.4) this.addCoin(1, q, 0.85 + HT * (1 - (q - dz) / DL));
    for (let k = 0; k < 3; k++) {
      this.skyEnds.push({ lane: k, from: dz + DL * 0.45, to: dz + DL + 30 });
      this.laneEnd[k] = Math.max(this.laneEnd[k], dz + DL * 0.5);
    }
    return { hangFrom };
  }

  // a road crossing the high bridge: garages on both sides, three traffic lanes, cars looping across
  placeSkyRoad(rz, HT) {
    const depth = 11.4, W3 = 2 * LANE_W + TRAIN_W + 0.25;
    this.addObstacle('deco', 1, rz, depth, { key: 'skyroad', make: () => buildSkyRoad(depth, W3, HT), y: HT, x: 0, instanced: true });
    // three lanes: right, left, right. Only one tall vehicle (van or truck) per road, so there is
    // always a way through by switching lanes or jumping the cars
    const span = 2 * (ROAD_X + 4);
    let tall = R() < 0.85;
    for (let k = 0; k < 3; k++) {
      const dir = k === 1 ? -1 : 1, speed = 9 + R() * 5;
      const cars = 2 + Math.floor(R() * 2);
      const off = R() * span;
      for (let c = 0; c < cars; c++) {
        let type = pick(['car', 'car', 'car', 'taxi']);
        if (tall && k === 1 && c === 0) { type = R() < 0.5 ? 'van' : 'truck'; tall = false; }
        const x = -ROAD_X - 4 + ((off + c * span / cars) % span);
        this.addObstacle('car', 1, rz + 0.6 + k * 3.8, 2.4, { type, vx: dir * speed, x, base: HT });
      }
    }
  }

  // A parkour run: loose, solid stacks (crates, containers, scaffolding: whatever the district has
  // lying around) at different heights across the lanes. Jump from one to the next, switching lanes
  // and climbing up and dropping down, with coins showing the line. Each step up is at most 1.9 m
  // (a jump reaches 2.6 m) and the course stays under 8 m, so falling off never costs more than a
  // missed coin line. Stacks are solid: running into one from the track is a crash.
  placeParkour(d, l) {
    const dist = districtAt(d + 20).id;
    const look = dist === 'harbor' ? 'containers' : (dist === 'downtown' || dist === 'rooftop' || dist === 'foundry') ? 'scaffold' : dist === 'frost' ? 'snowcrates' : 'crates';
    const step = look === 'containers' ? 1.3 : 1.3;
    for (let z = d - 10; z < d + 360; z += 10) if (inTunnel(z)) return;
    let lane = l, top = 1.3, z = d + 6, peak = 0;
    // stacks are sized to the speed here: at least one jump long, so you land on them, not past them
    const jumpLen = clamp(plannedSpeed(d + this.spOff) * 0.72, 10, 30);
    const n = 9 + Math.floor(R() * 8);
    const path = [];
    // only into a lane that's clear for the whole stack (no train, barrier or other stack in the way)
    const clear = (k, a, b) => !this.obs.some((o) => !o.dead && o.lane === k && o.kind !== 'sky' && o.front < b + 4 && o.front + o.len > a - 4);
    for (let i = 0; i < n; i++) {
      const len = Math.round(jumpLen * (1.15 + R() * 0.7));
      if (!clear(lane, z, z + len)) {
        const alt = [0, 1, 2].filter((k) => clear(k, z, z + len));
        if (!alt.length) { if (!path.length) return; break; }
        lane = alt[Math.floor(R() * alt.length)];
      }
      this.addObstacle('block', lane, z, len, { top, look, variant: Math.floor(R() * 5) });
      this.laneEnd[lane] = Math.max(this.laneEnd[lane], z + len);
      path.push({ lane, z, len, top });
      peak = Math.max(peak, top);
      for (let c = z + 1.2; c < z + len - 0.8; c += 2.4) this.addCoin(lane, c, top + 0.85);
      if (i === n - 1) { z += len; break; }
      // the next stack: up a step, down one or two, or level; often a lane over
      const prevLane = lane, prevTop = top;
      const dh = pick([-2.6, -1.3, 0, 1.3, 1.3, 1.3]);
      top = clamp(Math.round((top + dh) / step) * step, 1.3, 6.5); // standing on 6.5 m your head clears the signal gantries (8.8 m)
      const side = R() < 0.6;
      if (side) lane = lane === 1 ? (R() < 0.5 ? 0 : 2) : 1;

      // a lane over, the next stack starts beside the end of this one (hop across); in the same lane
      // there's a short gap to jump (or a step to climb)
      let next = side ? z + len - 3 - R() * 3 : z + len + (top > prevTop ? 0.5 + R() * 1.5 : 2 + R() * 3);
      // never start inside (or touching) an earlier stack in the lane it moves into
      for (const q of path) if (q.lane === lane) next = Math.max(next, q.z + q.len + 1);
      // and pick another lane now if that one is blocked, so the coin line points the right way
      if (!clear(lane, next, next + jumpLen * 1.2)) {
        const alt = [0, 1, 2].filter((k) => k !== prevLane && clear(k, next, next + jumpLen * 1.2) && !path.some((q) => q.lane === k && q.z + q.len + 1 > next));
        if (!alt.length) { z += len; break; }
        lane = alt[0];
      }
      // coins showing the line across
      for (let k = 1; k <= 3; k++) {
        const f = k / 4;
        this.addCoin(f < 0.5 ? prevLane : lane, z + len - 1 + (next - (z + len) + 3) * f, prevTop + (top - prevTop) * f + 0.85 + Math.sin(Math.PI * f) * 1.2);
      }
      z = next;
    }
    const last = path[path.length - 1];
    const q = R();
    if (q < 0.65) this.addItem('star', 'star', last.lane, last.z + last.len - 2, last.top + 1.3);
    else if (q < 0.85) this.addItem('cell', 'cell', last.lane, last.z + last.len - 2, last.top + 1.25);
    for (let k = 0; k < 3; k++) this.skyEnds.push({ lane: k, from: z - 8, to: z + 20 });
  }

  placeFeatures(d, content) {
    const free = [0, 1, 2].filter((l) => (!content[l] || content[l] === 'free' || content[l] === 'coins') && this.laneEnd[l] < d - 3
      && !this.portals.some((p) => p.lane === l && Math.abs(p.d - d) < 14));
    const take = () => free.splice(Math.floor(R() * free.length), 1)[0];
    if (!free.length) return;
    if (d > this.nextSky && d > (this.skyBusyUntil || 0) + 40 && !(d > this.nextIsland - 260 && d < this.nextIsland + 60)) { // one sky course at a time (and not into an island platform)
      // too close to a tunnel: try again just past it instead of skipping this one
      if (this.placeSkyway(d, take, free) === false) this.nextSky = d + 40;
      else this.nextSky = d + rand(420, 700) * dk() * this.fs('sky');
      if (!free.length) return;
    } else if (d > this.nextVent && free.some((k) => !this.deckOver(k, d - 6, d + 30))) {
      // a lone vent: big air, onto a roof or over the next row (never under a skyway deck)
      const open = free.filter((k) => !this.deckOver(k, d - 6, d + 30));
      const l = open[Math.floor(R() * open.length)];
      free.splice(free.indexOf(l), 1);
      this.addFeat('vent', l, d + 2);
      // the landing stays clear: no parked train or barrier waiting where the arc comes down
      this.laneEnd[l] = Math.max(this.laneEnd[l], d + 46);
      this.nextVent = d + rand(380, 640) * dk() * this.fs('vent');
      if (!free.length) return;
    }
    if (d > this.nextPad) {
      const l = take();
      this.addFeat('pad', l, d + 3);
      this.laneEnd[l] = Math.max(this.laneEnd[l], d + 12);
      this.nextPad = d + rand(260, 460) * dk() * this.fs('pad');
    } else if (d > this.nextHatch) {
      const l = take();
      this.addFeat('hatch', l, d + 2, { star: R() < 0.22 });
      this.laneEnd[l] = Math.max(this.laneEnd[l], d + 8);
      this.nextHatch = d + rand(380, 650) * dk() * this.fs('hatch');
    }
    if (!free.length) return;
    // a parcel or a drop point the game asked for (parcel runs): in the next free lane, with room around it
    if (this.want && free.length && !this.items.some((i) => i.kind === 'crew' && Math.abs(i.d - d) < 30)) {
      const k = this.want; this.want = null;
      const l = take();
      this.addItem(k, k, l, d + 3, k === 'parcel' ? 1.2 : 0);
      this.laneEnd[l] = Math.max(this.laneEnd[l], d + 12);
      if (!free.length) return;
    }
    if (d > this.nextCrew && !this.items.some((i) => (i.kind === 'sticker' || i.kind === 'power' || i.kind === 'mystery') && Math.abs(i.d - d - 4) < 22)) {
      const l = take();
      this.addItem('crew', 'crew', l, d + 4, 0);
      this.laneEnd[l] = Math.max(this.laneEnd[l], d + 10);
      this.nextCrew = d + rand(1500, 2300) * dk();
    } else if (d > this.nextCell && free.length) {
      this.addItem('cell', 'cell', take(), d, 1.2);
      this.nextCell = d + rand(1900, 2900) * dk();
    }
  }

  maybeItems(lane, d) {
    const y = this.surfaceAt(lane, d) + 1.15;
    if (d > this.nextPowerup && !(this.game && this.game.mods && this.game.mods.nopower)) {
      this.addItem('power', pick(on('powers7') ? ['magnet', 'magnet', 'jetpack', 'spring', 'spring', 'x2', 'shield', 'turbo', 'slowmo'] : ['magnet', 'magnet', 'jetpack', 'spring', 'spring', 'shield', 'shield']), lane, d, y);
      // fewer safety nets the deeper you get (up to 1.6x the spacing)
      this.nextPowerup = d + rand(260, 440) * dk() * (1 + 0.6 * clamp((d + this.spOff - 1500 * dk()) / (6000 * dk()), 0, 1));
    } else if (d > this.nextMystery) {
      this.addItem('mystery', 'box', lane, d, y);
      this.nextMystery = d + rand(700, 1100) * dk();
    } else if (d > this.nextLetter && this.game) {
      const ch = this.game.nextLetter();
      if (ch) this.addItem('letter', ch, lane, d, y + 0.1);
      this.nextLetter = d + rand(350, 600) * dk();
    }
  }

  coinRun(lane, d0, d1, frenzy = false) {
    if (frenzy) {
      for (let d = d0; d <= d1; d += TEMPO.tight ? 1.5 : 1.9) this.addCoin(lane, d, this.surfaceAt(lane, d) + 0.8 + Math.max(0, Math.sin(d * 0.11 + lane * 2)) * 1.6);
      return;
    }
    // tight tempo: coins closer together, so a slower run still pays about as much per minute
    const step = TEMPO.tight ? 1.7 : 2.3;
    for (let d = d0; d <= d1; d += step) {
      if (this.obs.some((o) => (o.lane === lane || (o.junction && o.junction.to === lane)) && o.moving && d < o.front + o.len + (o.vt < 0 ? (o.reach || 115) : 1))) continue;
      this.addCoin(lane, d, this.coinHeight(lane, d));
    }
  }

  // during a Warden fight: no heavy traffic (the lasers are the obstacles), but not an empty
  // corridor either: coin lines that weave across the lanes, and now and then a single low hurdle
  // off the safe lane with a coin arc over it. The safe lane itself always stays clear.
  bossRow(prevD, d, fight) {
    const k = this.bossRows = (this.bossRows || 0) + 1, safe = this.safe;
    const step = TEMPO.tight ? 1.7 : 2.3;
    const pat = d < fight.from + 40 ? 0 : k % 3;
    if (pat === 1) {
      // a snake from lane to lane
      const ph = R() * 6;
      for (let x = prevD + 3; x <= d - 2; x += step) { const l = Math.round(1 + Math.sin(x * 0.085 + ph)); this.addCoin(l, x, this.coinHeight(l, x)); }
      return;
    }
    this.coinRun(safe, prevD + 3, d - 2);
    if (pat === 2) {
      const others = [0, 1, 2].filter((l) => l !== safe && this.laneEnd[l] < d - 6);
      if (!others.length) return;
      const l = others[Math.floor(R() * others.length)];
      // (no hurdle under it: during the fight the only hazards are the Warden's own telegraphed shots)
      for (let x = d - 6; x <= d + 6.01; x += 1.5) this.addCoin(l, x, this.coinHeight(l, x) + 1.7 * Math.max(0, 1 - ((x - d) / 6.5) ** 2));
    }
  }

  skyCoins(fromD, toD, y) {
    // sky coins appear when the *player* triggers a jetpack/rail launch, so they must not
    // draw from the course RNG, or Daily Run courses would differ between attempts.
    // Not one straight line: ribbons that weave across the lanes, and stretches where the path
    // splits in two (pick a side), so a flight still asks you to steer.
    const yy = (d) => (typeof y === 'function' ? y(d) : y);
    let d = fromD, n = 0;
    while (d < toD - 4) {
      const len = Math.min(toD - d, 34 + Math.random() * 26);
      const kind = n++ === 0 ? 0 : Math.random() < 0.55 ? 0 : 1;
      if (kind === 0) {
        const ph = Math.random() * 6.28, f = 0.06 + Math.random() * 0.03;
        for (let x = d; x < d + len; x += 2.4) { const l = Math.round(1 + Math.sin((x - d) * f + ph) * 1.02); this.addCoin(clamp(l, 0, 2), x, yy(x)); }
      } else {
        const a = Math.random() < 0.5 ? 0 : 1, b = a === 0 && Math.random() < 0.5 ? 2 : a + 1;
        for (let x = d; x < d + len; x += 2.4) { const w = Math.sin((x - d) * 0.25) * 0.3; this.addCoin(a, x, yy(x) + w); this.addCoin(b, x, yy(x) - w); }
      }
      d += len + 5;
    }
  }


  // A landing strip where a flight ends: coins only from just before to well after the touchdown.
  // If that stretch is already laid out, its barriers go (trains and decks stay: you can land on them).
  keepClear(landD, dist) {
    const from = landD - 25, to = landD + 45;
    this.calm.push({ from, to, land: true });
    this.calm.sort((a, b) => a.from - b.from);
    for (const o of this.obs) {
      if ((o.kind !== 'low' && o.kind !== 'high') || o.moving || o.front > to || o.front + o.len < from) continue;
      if (o.front - dist < 60) continue; // close by it's in view: invulnerability covers it instead
      o.dead = true;
      for (const [, m] of o.parts) m.visible = false;
    }
  }

  clearAround(d0, d1) {
    for (const o of this.obs) {
      if (o.front < d1 && o.front + o.len > d0) {
        o.dead = true;
        for (const [, m] of o.parts) m.visible = false;
      }
    }
  }

  // ---------------- per frame ----------------
  // Game logic: generation, moving trains, culling. Runs every physics sub-step.
  update(dt, dist, speed, running, sync = true) {
    this.time += dt;
    if (running) this.generate(dist + TEMPO.view);

    for (const o of this.obs) {
      o.prevFront = o.front;
      if (o.moving && !o.dead) {
        if (!o.active && o.front - dist < (o.vt < 0 ? 75 : 95)) {
          o.active = true;
          if (running && this.game) this.game.onTrainActivate(o);
        }
        if (o.active && running) o.front -= o.vt * dt;
        if (o.junction && o.active) junctionStep(o, dt);
      }
      if (o.swing) o.x = swingX(o, this.time);
      if (o.kind === 'car' && running) {
        o.x += o.vx * dt;
        if (o.x > ROAD_X + 4) o.x -= 2 * (ROAD_X + 4); else if (o.x < -ROAD_X - 4) o.x += 2 * (ROAD_X + 4);
      }
    }

    let w = 0;
    for (let i = 0; i < this.obs.length; i++) {
      const o = this.obs[i];
      if (o.front + o.len < dist - BEHIND) { this.releaseObstacle(o); continue; }
      this.obs[w++] = o;
    }
    this.obs.length = w;

    w = 0;
    for (const it of this.items) {
      if (it.d < dist - BEHIND || it.taken) { this.pools[it.key].put(it.mesh); continue; }
      this.items[w++] = it;
    }
    this.items.length = w;
    if (this.frenzies.length && this.frenzies[0].to < dist - 50) this.frenzies.shift();
    if (this.calm.length && this.calm[0].to < dist - 50) this.calm.shift();
    if (this.portals.length && this.portals[0].d < dist - 40 && !this.portals[0].mesh) this.portals.shift();
    w = 0;
    for (const f of this.feats) {
      if (f.d < dist - BEHIND) { this.pools[f.key].put(f.mesh); continue; }
      this.feats[w++] = f;
    }
    this.feats.length = w;
    if (this.skyEnds.length && this.skyEnds[0].to < dist - 30) this.skyEnds.shift();
    // vents glow and breathe, rush pad arrows stream forward
    const FM = featMats();
    FM.steam.emissiveIntensity = 1.1 + Math.sin(this.time * 7) * 0.4;
    FM.pad.color.setScalar(1.05 + 0.3 * (0.5 + 0.5 * Math.sin(this.time * 6)));
    FM.plume.map.offset.y = (-this.time * 0.9) % 1;
    FM.plume.opacity = 0.32 + Math.sin(this.time * 9) * 0.06; // see-through: the lane behind the steam stays readable
    FM.seam.color.setScalar(1).multiplyScalar(0.8 + 0.6 * (0.5 + 0.5 * Math.sin(this.time * 5))).multiply(this._seamCol || (this._seamCol = new THREE.Color(0xff9a3c)));
    if (sync) this.sync(dist);
  }

  // colour-blind helper: a yellow warning triangle above each oncoming train
  warnSprites() {
    if (this._warn) return this._warn;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.beginPath(); x.moveTo(64, 8); x.lineTo(122, 112); x.lineTo(6, 112); x.closePath();
    x.fillStyle = '#ffd400'; x.fill(); x.lineWidth = 10; x.strokeStyle = '#111'; x.stroke();
    x.fillStyle = '#111'; x.fillRect(57, 40, 14, 40); x.beginPath(); x.arc(64, 94, 8, 0, 7); x.fill();
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false });
    this._warn = [];
    for (let i = 0; i < 4; i++) { const sp = new THREE.Sprite(mat); sp.scale.set(1.5, 1.5, 1); sp.visible = false; sp.renderOrder = 5; this.root.add(sp); this._warn.push(sp); }
    return this._warn;
  }

  // Oncoming-train warning for everyone: red arrows on the sleepers of that lane, chasing toward
  // the runner, laid out between you and the train so you read the danger before the train itself.
  railWarn() {
    if (this._rw) return this._rw;
    const c = document.createElement('canvas'); c.width = 128; c.height = 96;
    const x = c.getContext('2d');
    x.strokeStyle = '#fff'; x.lineWidth = 18; x.lineJoin = 'round'; x.lineCap = 'round'; x.shadowColor = '#fff'; x.shadowBlur = 10;
    x.beginPath(); x.moveTo(18, 22); x.lineTo(64, 74); x.lineTo(110, 22); x.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.PlaneGeometry(1.4, 1.05).rotateX(-Math.PI / 2);
    this._rw = [];
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t, color: 0xff2a3a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 }));
      m.visible = false; m.renderOrder = 3;
      this.root.add(m); this._rw.push(m);
    }
    return this._rw;
  }

  // headlight beams on oncoming trains: two soft cones reaching toward you and a pool of light on
  // the sleepers in front of the cab (stronger at night and in tunnels, but always there)
  headlights() {
    if (this._hl) return this._hl;
    const c = document.createElement('canvas'); c.width = 8; c.height = 128;
    const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(255,255,255,0.0)'); gr.addColorStop(0.75, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0.9)');
    x.fillStyle = gr; x.fillRect(0, 0, 8, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    // a cone lying along +z (toward the camera), apex at the lamp
    const cone = new THREE.ConeGeometry(1.15, 11, 20, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 5.5);
    // (flip the v so the bright end is at the lamp)
    const uv = cone.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    const pool = new THREE.CircleGeometry(1.6, 24).rotateX(-Math.PI / 2).scale(1, 1, 2.2);
    const pc = document.createElement('canvas'); pc.width = pc.height = 64;
    const px = pc.getContext('2d'), pg = px.createRadialGradient(32, 32, 0, 32, 32, 32);
    pg.addColorStop(0, 'rgba(255,255,255,0.8)'); pg.addColorStop(1, 'rgba(255,255,255,0)');
    px.fillStyle = pg; px.fillRect(0, 0, 64, 64);
    const pt = new THREE.CanvasTexture(pc); pt.colorSpace = THREE.SRGBColorSpace;
    this._hl = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const m = new THREE.MeshBasicMaterial({ map: t, color: 0xfff0c8, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
      for (const sx of [-0.62, 0.62]) { const cm = new THREE.Mesh(cone, m); cm.position.set(sx, 0, 0); cm.rotation.x = -0.06; g.add(cm); }
      const pm = new THREE.MeshBasicMaterial({ map: pt, color: 0xfff0c8, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
      const p = new THREE.Mesh(pool, pm); p.position.set(0, -0.95 + 0.07, 4.2); g.add(p);
      g.userData = { m, pm };
      g.visible = false; g.renderOrder = 2;
      this.root.add(g); this._hl.push(g);
    }
    return this._hl;
  }

  syncHeadlights(dist) {
    const hl = this.headlights();
    const night = this.game && this.game.city ? Math.max(this.game.city.night || 0, this.game.city.tunnelFactor || 0) : 0;
    let n = 0;
    for (const o of this.obs) {
      if (n >= hl.length) break;
      if (!o.moving || o.vt <= 0 || o.dead || o.kind !== 'train') continue;
      const ahead = o.front - dist;
      if (ahead < -2 || ahead > 140) continue;
      const g = hl[n++];
      g.visible = true;
      g.position.set(o.x, 0.95, -ahead + 0.1);
      const k = 0.55 + 0.45 * night;
      g.userData.m.opacity = 0.2 * k; g.userData.pm.opacity = 0.42 * k;
    }
    for (let i = n; i < hl.length; i++) hl[i].visible = false;
  }

  syncRailWarn(dist) {
    this.syncHeadlights(dist);
    const rw = this.railWarn();
    let n = 0;
    for (const o of this.obs) {
      if (!o.moving || o.vt <= 0 || o.dead || o.kind !== 'train') continue;
      const ahead = o.front - dist;
      if (ahead < 6 || ahead > 150) continue;
      // brighter as it closes in; four arrows ahead of the train's nose
      const near = clamp(1 - (ahead - 20) / 130, 0.35, 1);
      for (let i = 0; i < 4 && n < rw.length; i++) {
        const md = ahead - 9 - i * 7;
        if (md < 3) break;
        const m = rw[n++];
        const on = ((this.time * 9 + i) % 4) < 1.6; // chase toward the runner
        m.visible = true;
        m.position.set(o.x, 0.09, -md);
        m.material.opacity = (on ? 0.95 : 0.25) * near;
      }
    }
    for (let i = n; i < rw.length; i++) rw[i].visible = false;
  }

  // Visuals: place meshes and rebuild the coin instances. Once per rendered frame is enough.
  sync(dist) {
    this.syncRailWarn(dist);
    const cb = this.game && this.game.save && this.game.save.settings.colorblind;
    if (cb || this._warn) {
      const ws = this.warnSprites();
      let n = 0;
      if (cb) for (const o of this.obs) {
        if (n >= ws.length) break;
        if (!o.moving || o.vt <= 0 || o.dead || o.kind !== 'train') continue;
        const ahead = o.front - dist;
        if (ahead < -2 || ahead > 140) continue;
        const sp = ws[n++];
        sp.visible = true;
        sp.position.set(o.x, TRAIN_H + 1.3 + Math.sin(this.time * 8) * 0.12, -ahead);
      }
      for (let i = n; i < ws.length; i++) ws[i].visible = false;
    }
    const blink = Math.sin(this.time * 10) > 0;
    const beacon = Math.sin(this.time * 14) > 0 ? 0xffa500 : 0x552200;
    const draw = this.draw || (this.draw = new DrawBatcher(this.root));
    const ti = this.trainInst || (this.trainInst = new TrainInstancer(this.assets, draw));
    draw.begin();
    if (this.insts) for (const inst of this.insts.values()) inst.begin();
    for (const o of this.obs) {
      if (o.dead) continue;
      const far = o.front - dist > 95;
      for (const [, m] of o.parts) {
        m.position.set(o.x, m.userData.y || 0, -(o.front + m.userData.off - dist));
        if (o.arrive) this.arrival(o, m, o.front - dist);
        else if (m.userData.arr) { m.userData.arr = false; m.rotation.z = 0; m.scale.y = 1; }
        const car = m.userData.car;
        if (car && m.visible) { m.updateMatrix(); ti.add(m.matrix, car, far); }
        else if (m.userData.inst && m.visible) { m.updateMatrix(); m.userData.inst.add(m, blink); }
        const lod = m.userData.lod;
        if (lod && m.userData.lodFar !== far) { m.userData.lodFar = far; for (const x of lod) x.visible = !far; }
        if (m.userData.anim) m.userData.anim(o, o.front - dist, this.time);
        if (m.userData.beacon) m.userData.beacon.material.color.setHex(beacon);
        if (m.userData.blink) m.userData.blink.visible = blink;
        if (m.userData.bob) for (const q of m.userData.bob) q.o.position.y = q.y0 + Math.sin(this.time * q.f * 6.283 + q.ph) * q.amp;
        const cr = m.userData.crossing;
        if (cr) {
          // the boom swings down over ~0.6s as you close in, lights flashing alternately
          const ahead = o.front - dist;
          const k = clamp((ahead - 14) / 18, 0, 1);
          cr.pivot.rotation.z = (k * k * (3 - 2 * k)) * Math.PI / 2;
          const flash = ahead < 60 && ahead > -5;
          cr.lamps[0].material = flash && blink ? cr.on : cr.off;
          cr.lamps[1].material = flash && !blink ? cr.on : cr.off;
        }
      }
    }
    for (const f of this.feats) {
      const m = f.mesh;
      if (!m.visible) continue;
      m.position.set(f.x, f.y || 0, -(f.d - dist));
      m.updateMatrix();
      m.userData.inst.add(m, blink);
    }
    draw.end();
    for (const it of this.items) {
      it.mesh.position.set(it.x, it.kind === 'gate' || it.kind === 'drop' ? 0 : it.y + Math.sin(this.time * 3 + it.d) * 0.15, -(it.d - dist));
      const ud = it.mesh.userData;
      if (ud.spin) ud.spin.rotation.y = this.time * 2.2 + it.d;
      if (ud.tilt) { ud.tilt.rotation.x = Math.sin(this.time * 1.7 + it.d) * 0.22; ud.tilt.rotation.z = Math.cos(this.time * 1.3 + it.d) * 0.18; }
      if (ud.beam) { const z = it.d - dist; ud.beam.material.opacity = 0.42 * clamp((z - 5) / 14, 0, 1); ud.beam.visible = z > 5; }
      if (ud.ground) { ud.ground.position.y = -Math.sin(this.time * 3 + it.d) * 0.15; ud.ground.scale.setScalar(1 + Math.sin(this.time * 3 + it.d) * 0.12); }
    }
    this.syncCoins(dist);
  }

  syncCoins(dist) {
    this.syncDt = Math.min(0.1, Math.max(0, this.time - (this.syncT ?? this.time))); this.syncT = this.time;
    const dm = this.dummy;
    let n = 0, w = 0, cand = null, seen = 0;
    const rot = this.time * 3.2;
    for (let i = 0; i < this.coins.length; i++) {
      const c = this.coins[i];
      if (c.taken || c.d < dist - BEHIND) continue;
      this.coins[w++] = c;
      const z = -(c.d - dist);
      if (z < -TEMPO.view - 10) continue;
      if (z > -48 && z < -5 && Math.random() * ++seen < 1) cand = c; // reservoir pick among coins ahead
      if (c.drop > 0) c.drop = Math.max(0, c.drop - (this.syncDt || 0.016) * (6 + (8 - c.drop) * 3)); // a coin shower falling into place
      dm.position.set(c.x, c.y + (c.drop || 0), z);
      dm.rotation.set(0, rot + c.d * 0.2, 0);
      dm.updateMatrix();
      this.coinMesh.setMatrixAt(n++, dm.matrix);
    }
    this.coins.length = w;
    this.coinMesh.count = n;
    this.coinMesh.instanceMatrix.needsUpdate = true;
    this.updateGlints(dist, cand);
  }

  updateGlints(dist, cand) {
    const dt = Math.min(0.1, Math.max(0, this.time - this.lastCoinTime));
    this.lastCoinTime = this.time;
    this.glintClock -= dt;
    if (cand && this.glintClock <= 0) {
      const free = this.glints.find((g) => !g.c);
      if (free) { free.c = cand; free.t = 0; free.spr.visible = true; }
      this.glintClock = 0.09 + Math.random() * 0.12;
    }
    for (const g of this.glints) {
      if (!g.c) continue;
      g.t += dt;
      const k = g.t / 0.42;
      if (k >= 1 || g.c.taken) { g.c = null; g.spr.visible = false; continue; }
      const s = Math.sin(k * Math.PI) * 1.15;
      g.spr.scale.set(s, s, 1);
      g.spr.material.rotation = k * 1.6;
      g.spr.material.opacity = Math.sin(k * Math.PI);
      g.spr.position.set(g.c.x + 0.12, g.c.y + 0.16, -(g.c.d - dist) + 0.08);
    }
  }
}
