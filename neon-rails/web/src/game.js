import { km } from './strings.js';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { BloomLitePass } from './bloomlite.js';
import { loadPhotos } from './photo.js';
import { setRunnerDetail, runnerDetail } from './paintrig.js';
import { loadSculpted, sculptedModel, buildSculptedDrone } from './sculpted.js';
import { Assets, buildDrone, buildParcel, TRAIN_H, RAIL_H, SKY_H, VENT_H } from './models.js';
import { buildCharacter, CHARACTERS, BOARDS, withOutfit, boardWith, RIM } from './characters.js';
import { World, laneX, setWorldSeed, plannedSpeed, speedLevels, LOW_H } from './world.js';
import { City, jetAltitude, tunnelCeiling, setDistrictOffset, districtAt, districtIndexAt, DISTRICTS, SEG, TUN_IN, TUN_OUT } from './city.js';
import { weekIndex } from './challenges.js';
import { runXp } from './pass.js';
import { addRankXp, rankOf, rankState, RANK_MAX } from './rank.js';
import { Ghost, loadGhost, saveGhost, loadFriendGhost, GHOST_HZ } from './ghost.js';
import { ABILITIES, CHARGE } from './abilities.js';
import * as playlog from './playlog.js';
import { on } from './features.js';
import { STYLE, styleLevel, levelFloor, BEAT_WINDOW } from './style.js';
import { Tutorial, drillSteps } from './tutorial.js';
import { currentChallenge, weeklyState, WEEKLY_TIERS } from './challenges.js';
import { Particles, SpeedLines } from './effects.js';
import { SkyFeel } from './skyfeel.js';
import { TEMPO, setTempo } from './tempo.js';
import { Anim } from './anim.js';
import { Face } from './face.js';
import { Showcase, heroPose, idlePose, SIGNATURE } from './showcase.js';
import { PhotoMode } from './photomode.js';
import { Boss } from './boss.js';
import { onArt } from './art.js';
import { Ambience } from './ambience.js';
import { PCOLORS } from './textures.js';
import { upgradeDuration, writeSave, todaysWord, recordRun, WORD_REWARD } from './save.js';
import { Missions, Daily } from './missions.js';
import { stage } from './diag.js';
import { viewSize, paintBackdrop } from './layout.js';
import { GlitchWorld } from './glitch.js';
import { routeSpec, routeRec, objText, objEvent, objMax, routeOpen, prettyCode } from './routes.js';
import { TYPES, STATIONS } from './jobs.js';
import { makeContract, contractEvent, contractDone, GOAL_COINS, GOAL_XP, GOLD_MULT } from './contracts.js';
import { installBend, setBend } from './curve.js';
import { WALL_X, WALL_Y, GIM } from './gimmicks.js';
import { Transitions, MenuTrain } from './transitions.js';
import { MOVE, MOVES, FLOW_AT, STICKERS, stickerId, pageDone, stickerFace } from './moves.js';

// Jump tuning: higher and floatier than the first release (~0.72s airtime)
const G = 37; // (3.39: was 40; a touch floatier, so a jump doesn't feel like it's over in a blink)
const JUMP_V = Math.sqrt(2 * G * 2.6);
const SPRING_V = Math.sqrt(2 * G * 6.4);
const SLING_V = Math.sqrt(2 * G * 3.95); // high enough to land on a train roof
const VENT_V = Math.sqrt(2 * G * VENT_H); // a steam vent throws you up past a skyway
const RUSH_T = 2.4; // seconds of speed burst from a rush pad
const FINISH_MARK = { id: 'finish', name: 'FINISH', color: '#ffffff' };
const ROLL_T = 0.66;
const PULSE_LEAD = 0.3; // a Pulse move is made this long before its row
const LANE_TIME = 0.2; // seconds per lane switch, eased (3.39: was 0.17 with a harder start)
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const MEDAL_COINS = 150, MEDAL_MOVES = 6, MEDAL_REWARD = 250, MEDAL_MASTER = 1000;
const MEDAL_NAMES = { clean: 'CLEAN RUN', coins: 'COIN HAUL', style: 'STYLE' };
// lane switches: half ease-out, half smoothstep. Gets going quickly but without the jolt of a pure
// ease-out, and settles softly into the lane
const laneEase = (t) => 0.55 * (1 - Math.pow(1 - t, 3)) + 0.45 * t * t * (3 - 2 * t);
const STAND_H = 1.75;
const ROLL_H = 0.85;
const HOVER_T = 30;
const JET_Y = 11.8; // well clear of the signal gantries (tops at 9.9) and the high skyway decks
const JET_LOW = 4; // through tunnels
const HEADSTART_T = 5;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---- procedural run: planted feet move with the ground, legs solved with 2-bone IK ----
const THIGH = 0.38, SHIN = 0.425; // hip→knee, knee→sole (rig units)
const RIG_SCALE = 1.12;
function legIK(z, y) {
  // z: foot forward of the hip, y: foot height relative to hip (negative = below)
  let d = Math.hypot(z, y);
  d = clamp(d, 0.08, THIGH + SHIN - 0.002);
  const toTarget = Math.atan2(z, -y); // forward angle of the hip→foot line from straight down
  const a = Math.acos(clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1));
  const k = Math.PI - Math.acos(clamp((THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN), -1, 1));
  return [-(toTarget + a), k]; // hip.rotation.x (positive = back), knee.rotation.x (positive = bend)
}
const smooth = (t) => t * t * (3 - 2 * t);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// Graphics ladder, richest first. A crash at one level drops the next launch to the level below.
export const LEVELS = [
  { name: 'Ultra', dpr: 1.75, shadows: 2048, bloom: true, refl: true, aa: true },
  { name: 'High', dpr: 1.5, shadows: 1024, bloom: false, lite: { strength: 0.6, div: 4 }, refl: true, aa: true },
  { name: 'Medium', dpr: 1.5, shadows: 1024, bloom: false, lite: { strength: 0.55, div: 4 }, refl: true, aa: false },
  { name: 'Fast', dpr: 1, shadows: 0, bloom: false, lite: { strength: 0.5, div: 6 }, refl: false, aa: false },
];

const MAX_REVIVES = 3;
const INTRO_RUN = 2.75; // how long the intro scene lasts before the runner turns and sprints off
const CAPTURE_AT = 0.55; // seconds after a crash before the drone has you

export class Game {
  constructor({ canvas, ui, save, audio, native, level = 1, minLevel = 0 }) {
    this.canvas = canvas;
    this.mods = {}; // Weekly Challenge rule changes
    this.ui = ui;
    this.save = save;
    setTempo(save.settings.tempo); // the run's feel: tight (default) or classic
    this.audio = audio;
    this.native = native;
    this.level = level;
    this.minLevel = minLevel;
    this.safe = minLevel >= 3;
    this.arm = () => {}; // set by main: records a risky graphics change so a crash can be undone
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: LEVELS[level].aa, powerPreference: 'high-performance' });
    installBend(this.renderer.getContext()); // world curvature (curve.js)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = LEVELS[level].shadows > 0;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const ext = this.renderer.extensions;
    this.canBloom = this.renderer.capabilities.isWebGL2 && (ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float'));
    this.gpu = gpuName(this.renderer.getContext());
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 900);
  }

  // Heavy setup runs in stages so the loading screen can paint and report progress.
  async init(status) {
    const save = this.save;
    const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    status('Painting trains and signs…'); await nextFrame();
    this.assets = new Assets();
    status('Loading textures…'); await nextFrame();
    try { this.assets.photo = await loadPhotos(this.renderer); } catch (e) { this.assets.photo = null; } // falls back to painted textures
    status('Building the city…'); await nextFrame();
    const kids0 = new Set(this.scene.children);
    this.city = new City(this.scene, this.assets, this.renderer);
    const cityKids = this.scene.children.filter((o) => !kids0.has(o) && !o.isLight); // what the Glitch hides in a layer
    this.city.onDistrict = (d) => {
      this.fpsGrace = this.time + 10; // new district: shaders compile and textures upload, don't judge the frame rate
      if (this.state !== 'running') return;
      this.opener = false;
      // the name comes up as you come out of the tunnel into the new district, not over the portal's own sign
      const edge = Math.round((this.dist + 30) / SEG) * SEG;
      if (Math.abs(this.dist + 30 - edge) < 60 && this.dist < edge + TUN_OUT - 12) { this.bannerAt = edge + TUN_OUT - 12; this.bannerD = d; }
      else this.ui.district(d.name, d.color, d.id);
      this.audio.setTheme(d.id);
      if (!this.visit || this.visit.id !== d.id) { this.closeVisit(true); this.openVisit(d.id); }
      this.parcelDistrict(d);
      this.track('district', 1);
      if (d.id === 'beach') { this.save.stats.beach = (this.save.stats.beach || 0) + 1; this.track('beach', 1); }
      if (d.id === 'frost') { this.save.stats.frost = (this.save.stats.frost || 0) + 1; this.track('frost', 1); }
      if (d.id === 'foundry') { this.save.stats.foundry = (this.save.stats.foundry || 0) + 1; this.track('foundry', 1); }
      if (d.id === 'rooftop') { this.save.stats.rooftop = (this.save.stats.rooftop || 0) + 1; this.track('rooftop', 1); }
    };
    this.city.onThunder = () => { if (this.state === 'running') setTimeout(() => this.audio.play('thunder'), 300 + Math.random() * 900); };
    // the run song dropping in: a thump in the hands and a small FOV kick
    this.audio.onDrop = () => { if (this.state === 'running' || this.state === 'intro') { this.rumble([45, 0.5, 30, 0, 60, 0.25]); this.fovKick = Math.max(this.fovKick || 0, 0.55); } };
    this.city.onRain = (v) => { this.rainVis = v; this.audio.rain(this.state === 'running' || this.state === 'menu' ? v : 0); };
    status('Laying track…'); await nextFrame();
    stage('world'); this.world = new World(this.scene, this.assets, this);
    this.city.laneSignal = (l, d) => this.world.signalAt(l, d);

    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), new THREE.MeshBasicMaterial({ map: this.assets.blob, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.scene.add(this.shadow);
    // a tighter, darker core that stays readable while airborne: it shows exactly where you'll land
    {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 30);
      gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.7, 'rgba(0,0,0,0.7)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      this.shadowCore = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
      this.shadowCore.rotation.x = -Math.PI / 2;
      this.scene.add(this.shadowCore);
    }

    await Promise.race([loadSculpted('drone'), new Promise((r) => setTimeout(r, 4000))]);
    this.drone = sculptedModel('drone') ? buildSculptedDrone(sculptedModel('drone')) : buildDrone();
    this.scene.add(this.drone.root);
    this.particles = new Particles(this.scene, this.assets.glow, 260);
    this.transit = new Transitions(this);
    this.menuTrain = new MenuTrain(this);
    this.anim = new Anim(this); this.faceCtl = new Face(this); this.showcase = new Showcase(this.scene); this.photoMode = null; this.boss = new Boss(this);
    this.speedLines = new SpeedLines(this.scene);
    this.skyFeel = new SkyFeel(this.scene);
    this.tempo = TEMPO; // (tests tweak it)
    this.ghost = new Ghost(this.scene, this.assets.glow);
    this.friendGhost = new Ghost(this.scene, this.assets.glow, 0xff8ae8, 0xff4df0); // a friend's Daily Run, from a ghost code
    const kids1 = new Set(this.scene.children);
    stage('ambience'); this.ambience = new Ambience(this.scene, this.assets);
    stage('glitch'); this.glitch = new GlitchWorld(this, [...cityKids, ...this.scene.children.filter((o) => !kids1.has(o))]);
    this.ambience.onFirework = () => { if (this.state === 'running') setTimeout(() => this.audio.play('firework'), 250 + Math.random() * 300); };
    // crash replay: a red halo on whatever ended the run
    this.killGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.assets.glow, color: 0xff2040, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
    this.killGlow.visible = false;
    this.scene.add(this.killGlow);
    this.trail = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.assets.glow, color: 0xff4df0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.trail.scale.set(2.2, 2.2, 1);
    this.scene.add(this.trail);
    // move cues: Ground Pound target ring and Slingshot glow
    this.poundRing = new THREE.Mesh(new THREE.RingGeometry(2.7, 3, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff7a3f, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    this.poundRing.visible = false;
    this.scene.add(this.poundRing);
    this.slingGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.assets.glow, color: 0x3ff6ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.slingGlow.scale.set(1.8, 1.0, 1);
    this.scene.add(this.slingGlow);
    // shockwave rings for pickups
    const ringGeo = new THREE.RingGeometry(0.9, 1, 48); // thin, crisp rings: they never white-out the lane
    this.rings = [];
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
      m.visible = false;
      this.scene.add(m);
      this.rings.push({ m, t: 1, size: 1 });
    }
    // painted effect sprites (assets/art/fx-*.webp) replace the plain rings once they load
    const artTex = (im) => { const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
    onArt('fx-ring', (im) => {
      const t = artTex(im), geo = new THREE.PlaneGeometry(2.3, 2.3);
      for (const r of this.rings) { r.m.geometry = geo; r.m.material.map = t; r.m.material.needsUpdate = true; }
    });
    onArt('fx-hex', (im) => {
      this.poundRing.geometry = new THREE.PlaneGeometry(6.8, 6.8).rotateX(-Math.PI / 2);
      this.poundRing.material.map = artTex(im); this.poundRing.material.blending = THREE.AdditiveBlending; this.poundRing.material.needsUpdate = true;
    });
    this.ri = 0;
    // the drone's capture beam
    this.beam = new THREE.Mesh(new THREE.ConeGeometry(1.1, 3.2, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xff2a40, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
    this.beam.visible = false;
    this.scene.add(this.beam);

    stage('character');
    await Promise.race([loadSculpted(save.char), new Promise((r) => setTimeout(r, 4000))]);
    this.setCharacter(save.char, save.board);

    this.missions = new Missions(
      save,
      (m, text) => { this.audio.play('mission'); this.ui.toast('MISSION COMPLETE', text + ' · +120 XP', 'mission'); this.vibrate(40); save.missionsDone++; this.addXp(120); },
      () => { this.ui.toast('MISSION SET DONE!', 'Three new missions · +300 XP', 'level'); this.addXp(300); },
    );
    this.daily = new Daily(
      save,
      (t, text) => { this.audio.play('mission'); this.ui.toast(`DAILY CHALLENGE +${t.reward}`, text + ' · +150 XP', 'mission'); this.vibrate(40); this.addXp(150); },
      () => { this.audio.play('mission'); this.ui.toast('ALL DAILIES DONE!', '+500 coins, a Rail Launch and 300 XP', 'level'); this.addXp(300); },
    );
    this.bestGate = this.makeBestGate();
    this.scene.add(this.bestGate);

    this.state = 'menu';
    this.menuView = 'home';
    this.time = 0;
    this.camPos = new THREE.Vector3(1.9, 2.1, 5.2);
    this.camLook = new THREE.Vector3(0, 1.3, 0);
    this.shake = 0;
    this.fovKick = 0;
    this.resetRun();
    stage('graphics-level'); this.applyLevel(this.level);
    window.addEventListener('resize', () => this.resize());

    status('Warming up shaders…'); await nextFrame();
    stage('shaders');
    this.updateCamera(0.016);
    try {
      if (this.renderer.compileAsync && this.level < 3) await Promise.race([this.renderer.compileAsync(this.scene, this.camera), new Promise((r) => setTimeout(r, 4000))]);
    } catch (e) { /* compile lazily instead */ }
    this.last = performance.now();
    this.lastDraw = 0;
    this.dprScale = 1;
    this.fpsAcc = 0; this.fpsN = 0; this.lowFps = 0; this.highFps = 0;
    stage('first-frames');
    requestAnimationFrame((t) => this.frame(t));
  }

  // a short pattern of taps: [on, off, on, ...] in ms
  buzz(pattern) {
    let t = 0;
    pattern.forEach((ms, i) => { if (i % 2 === 0) setTimeout(() => this.vibrate(ms), t); t += ms; });
  }

  // vibration strength: 0 off, 0.5 light, 1 normal, 1.6 strong
  vibrate(ms) {
    const st = this.save.settings;
    const k = st.vibration === false ? 0 : (st.vibeLevel ?? 1);
    if (k > 0) this.native.vibrate(Math.max(1, Math.round(ms * k)));
  }
  vibeK() { const st = this.save.settings; return st.vibration === false ? 0 : (st.vibeLevel ?? 1); }
  // the faintest tick the phone has (coin pickups): its own setting, off with vibration
  coinTick() {
    if (this.save.settings.coinVibe === false || this.vibeK() <= 0 || !this.native.tick) return;
    this.native.tick(0.12);
  }
  // a rumble with a strength per step: [ms, strength 0-1, ms, strength, ...] (0 = pause), scaled by the
  // vibration setting (Strong goes all the way, Light stays gentle)
  rumble(steps) {
    const k = this.vibeK();
    if (k <= 0) return;
    if (!this.native.waveform) { this.vibrate(steps.reduce((a, v, i) => (i % 2 === 0 && steps[i + 1] > 0 ? a + v : a), 0)); return; }
    const out = [];
    for (let i = 0; i < steps.length; i += 2) out.push(Math.round(steps[i]), Math.round(clamp(steps[i + 1] * Math.min(1, 0.55 + k * 0.3), 0, 1) * 255));
    this.native.waveform(out);
  }
  reducedMotion() { return !!this.save.settings.reduceMotion; }

  // ---------------- rendering quality ----------------
  applyLevel(l) {
    this.level = l;
    let Q = LEVELS[l];
    // In the middle of a run, switching shadows or reflections off would recompile every shader and
    // a new runner detail would rebuild the runner: a big freeze exactly when the phone is already
    // struggling. Then the cheap part happens now (small shadow map, lighter bloom, lower resolution)
    // and the rest on the way back to the menu.
    const midRun = ['running', 'countdown', 'paused', 'intro', 'dying'].includes(this.state);
    if (midRun && this._shadowOn !== undefined && (this._shadowOn !== Q.shadows > 0 || this._reflOn !== Q.refl || [2, 1, 1, 0][l] !== runnerDetail())) {
      Q = { ...Q, shadows: this._shadowOn ? 512 : 0, refl: this._reflOn };
      this.levelDeferred = true;
    } else this.levelDeferred = false;
    // runner detail follows the graphics setting (Ultra: two subdivision steps, Fast: none)
    const detail = [2, 1, 1, 0][l];
    if (detail !== runnerDetail() && !this.levelDeferred) {
      setRunnerDetail(detail);
      if (this.rig && this.spec) this.setCharacter(this.spec.id, this.board && this.board.id, this.save.outfit[this.spec.id] || 0);
    }
    this.quality = Q.name;
    // shaders only need recompiling when shadows or reflections are switched on/off;
    // a change of shadow resolution or bloom alone shouldn't freeze the game
    const recompile = this._shadowOn !== Q.shadows > 0 || this._reflOn !== Q.refl;
    this._shadowOn = Q.shadows > 0; this._reflOn = Q.refl;
    this.renderer.shadowMap.enabled = Q.shadows > 0;
    this.city.setShadowQuality(Q.shadows);
    this.city.setReflections(Q.refl);
    if (recompile) {
      this.scene.traverse((o) => {
        if (!o.material) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.needsUpdate = true;
      });
    }
    const bloom = Q.bloom && this.canBloom;
    if (bloom && !this.composer) {
      const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.45, 0.82);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }
    // every other tier gets the light bloom (neon needs its glow), unless Battery saver is on
    const lite = !bloom && Q.lite && this.canBloom && !this.save.settings.batterySaver;
    if (lite && !this.liteComposer) {
      const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
      this.liteComposer = new EffectComposer(this.renderer, rt);
      this.liteComposer.addPass(new RenderPass(this.scene, this.camera));
      this.liteBloom = new BloomLitePass(Q.lite);
      this.liteComposer.addPass(this.liteBloom);
      this.liteComposer.addPass(new OutputPass());
    }
    if (lite) { this.liteBloom.strength = Q.lite.strength; this.liteBloom.div = Q.lite.div; }
    this.glitch.attach(this.composer); this.glitch.attach(this.liteComposer);
    this.useComposer = bloom || lite;
    this.activeComposer = bloom ? this.composer : lite ? this.liteComposer : null;
    this.resize();
  }

  resize() {
    const [w, h] = viewSize();
    // dynamic resolution scales the level's pixel ratio between 75% and 100%
    const dpr = Math.max(0.6, Math.min(window.devicePixelRatio || 1, LEVELS[this.level].dpr) * (this.dprScale || 1));
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
      this.bloom.resolution.set(w * dpr / 2, h * dpr / 2);
    }
    if (this.liteComposer) { this.liteComposer.setPixelRatio(dpr); this.liteComposer.setSize(w, h); }
    this.camera.aspect = w / h;
    this.fitFov();
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  // switch between the tight and the classic tempo (only between runs: the course depends on it)
  applyTempo() {
    setTempo(this.save.settings.tempo);
    this.fitFov();
  }

  // the run camera's field of view for this screen shape and tempo (portrait gets a taller view)
  fitFov() {
    this.baseFov = clamp((2 * Math.atan(TEMPO.fovK / this.camera.aspect) * 180) / Math.PI, 50, TEMPO.fovMax);
  }

  // ---------------- character ----------------
  setCharacter(id, boardId, outfitIdx) {
    const base = CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
    const spec = withOutfit(base, outfitIdx ?? (this.save.outfit[base.id] || 0));
    const board = boardWith(BOARDS.find((b) => b.id === boardId) || BOARDS[0], this.save.deckMods);
    const carry = !!(this.carried && this.carried.parent && this.carried.visible);
    if (this.carried && this.carried.parent) this.carried.parent.remove(this.carried); // (not disposed with the old rig)
    if (this.rig) { if (this.anim) this.anim.dockPack(); this.scene.remove(this.rig.root); this.rig.dispose(); }
    this.board = board;
    this.rig = buildCharacter(spec, board);
    if (carry) this.showCarried(true);
    if (this.faceCtl) this.faceCtl.cur = -1;
    // browsing the locker: the new runner makes an entrance
    this.heroT = this.state === 'menu' && this.menuView === 'chars' ? 0 : null;
    this._faceK = -1;
    // the sculpted model: fetch it and rebuild when it arrives
    if (!this.rig.sculpted) loadSculpted(base.id).then((m) => { if (m && this.spec === spec) this.setCharacter(id, boardId, outfitIdx); });
    this.spec = spec;
    this.scene.add(this.rig.root);
  }

  perk() { return this.spec.perk || {}; }

  // the board editor: the runner steps away and the deck stands up facing the camera, swaying
  // gently, so the paint job and stickers are easy to see
  deckShowcase(R) {
    const on = this.state === 'menu' && this.menuView === 'chars' && this.previewDeck && this.deckEdit;
    if (on) {
      if (this._dsRig !== R) { this._dsRig = R; this._dsHid = R.root.children.filter((c) => c !== R.deck).map((c) => [c, c.visible]); }
      for (const [c] of this._dsHid) c.visible = false;
      R.deck.visible = true;
      R.root.updateMatrixWorld();
      const q = this._dsQ || (this._dsQ = new THREE.Quaternion()), e = this._dsE || (this._dsE = new THREE.Euler(0, 0, 0, 'YXZ'));
      e.set(1.38, Math.sin(this.time * 0.7) * 0.45, 0);
      q.setFromEuler(e);
      const rq = R.root.getWorldQuaternion(this._dsRQ || (this._dsRQ = new THREE.Quaternion()));
      R.deck.quaternion.copy(rq.invert().multiply(q));
      // world centre of the deck: 2.0 m up, over the runner's spot
      const s = R.root.scale.y || 1;
      R.deck.position.set(0, (2.0 - R.root.position.y) / s, 0);
    } else if (this._dsRig) {
      if (this._dsRig === R) { for (const [c, v] of this._dsHid) c.visible = v; R.deck.rotation.set(0, 0, 0); R.deck.position.set(0, 0.04, 0); }
      this._dsRig = null; this._dsHid = null;
    }
  }

  // the board editor's trail: streams off the tail of the hover deck
  deckTrail(dt, pos, still) {
    const kind = this.board.trail, rate = { neon: 0.9, rainbow: 0.9, sparks: 0.8, bubbles: 0.35, pixels: 1.1, fire: 1, comet: 1.2 }[kind] || 0;
    this._trailAcc = (this._trailAcc || 0) + rate * dt * 60;
    // in a run the world flows past at speed; in the locker the deck hovers in place, so the trail
    // drifts back; in the board editor it pours off the tail of the upright deck
    let vz = still ? 2.2 : 9, x0 = pos.x, y0 = pos.y + 0.08, z0 = pos.z + (still ? -0.2 : 0.75), bx = 0, bz = 0;
    if (still && this.deckEdit) {
      const tail = (this._tailV || (this._tailV = new THREE.Vector3())).set(0, 0, 0.8);
      this.rig.deck.localToWorld(tail);
      x0 = tail.x; y0 = tail.y; z0 = tail.z - 0.1; vz = -1.4;
    } else if (still && this.rig) {
      const ry = this.rig.root.rotation.y;
      bx = -Math.sin(ry) * 0.85; bz = -Math.cos(ry) * 0.85;
    }
    while (this._trailAcc >= 1) {
      this._trailAcc -= 1;
      const x = x0 + bx + (Math.random() - 0.5) * 0.4, y = y0 + Math.random() * 0.08, z = z0 + bz;
      switch (kind) {
        case 'neon': this.particles.emit(x, y, z, this.board.glow, 1, 0.3, 0.24, 0.5, { vz, up: 0, upR: 0.2, grav: 0 }); break;
        case 'rainbow': { const c = new THREE.Color().setHSL((this.time * 0.6 + Math.random() * 0.08) % 1, 1, 0.6); this.particles.emit(x, y, z, c.getHex(), 1, 0.3, 0.26, 0.55, { vz, up: 0, upR: 0.2, grav: 0 }); break; }
        case 'sparks': this.particles.emit(x, y, z, Math.random() < 0.6 ? 0xffd27a : 0xffffff, 1, 2.2, 0.11, 0.45, { vz, up: 0.6, grav: 12 }); break;
        case 'bubbles': this.particles.emit(x, y + 0.1, z, Math.random() < 0.5 ? 0x9fe8ff : 0xd8f8ff, 1, 0.5, 0.36, 1.2, { vz: vz * 0.6, up: 1.2, upR: 0.4, grav: -0.6, additive: false }); break;
        case 'pixels': this.particles.emit(x + (Math.random() - 0.5) * 0.3, y + Math.random() * 0.4, z, [0x3dff7a, 0x3ff6ff, 0xffffff][(Math.random() * 3) | 0], 1, 0.1, 0.09, 0.6, { vz, up: 0, upR: 0, grav: 0 }); break;
        case 'fire': this.particles.emit(x, y, z, Math.random() < 0.5 ? 0xff6a1a : 0xffb02a, 1, 0.6, 0.3, 0.42, { vz, up: 1.4, upR: 0.5, grav: -3 }); break;
        case 'comet': this.particles.emit(x0 + bx, y, z, Math.random() < 0.35 ? 0xffffff : 0x7ab8ff, 1, 0.08, 0.42, 0.7, { vz, up: 0, upR: 0, grav: 0 }); break;
      }
    }
  }

  // little spin + hop when a new runner is chosen from the menu
  spinIn(dir) {
    this.rig.root.rotation.y = Math.PI + 0.25 - dir * 2.2;
    this.squash = -0.8;
  }
  multiplier() { return Math.round((this.save.level + (this.boosted ? 5 : 0) + (this.runStars || 0) + (this.goldMult || 0)) * (this.mods.score || 1) * (this.glitch ? this.glitch.scoreMult() : 1) * 10) / 10; }

  resetRun() {
    if (this.thief) { this.scene.remove(this.thief.root); this.thief = null; }
    if (this.anim) this.anim.reset();
    this.parcel = null; this.parcelCool = 0; if (this.carried) this.carried.visible = false; if (this.ui) this.ui.setParcel(null);
    this.tagOffer = null; if (this.ui) this.ui.setTag(null);
    this.highlights = []; this.hlWant = null; this.hlCombo = 0;
    if (this.boss) this.boss.reset();
    this.dist = 0;
    this.speed = 0;
    this.score = 0;
    this.runCoins = 0;
    this.runTime = 0;
    this.pulse = null;
    this.nextPulseAt = (1100 + Math.random() * 600) * TEMPO.distK;
    if (this.ui && this.ui.setPulse) this.ui.setPulse(null);
    this.revives = 0; this.reviveSmash = 0; this.bannerD = null;
    this.boosted = false;
    this.headstart = 0;
    this.p = {
      lane: 1, fromLane: 1, x: 0, y: 0, vy: 0, grounded: true, roll: 0, jumpBuf: 0, rollBuf: 0, graceObj: null, graceT: 0,
      stumble: 0, chase: 0, invuln: 0, onRoof: false, dead: 0, lx0: 0, lt: 1, vx: 0, trick: 'tuck', trickT: 0, air: 0,
      pound: false, airMoves: [], takeoffObj: null, lastSec: null, laneHist: [], grind: null, sideDir: 0, wall: null,
    };
    this.flow = false;
    this.speedLv = 0;
    this.lastMilestone = -1;
    this.runStickers = 0;
    this.runStars = 0; // Neon Stars: +1 multiplier each for the rest of the run
    this.rush = 0;
    if (this.crewRig) this.crewRig.root.visible = false;
    if (this.crewSign) this.crewSign.visible = false;
    this.quietUntil = 0;
    this.abil = { charge: 0, t: 0, kind: null, freeze: 0 };
    this.passStartTier = this.save ? rankOf(rankState(this.save).xp).rank : 0; this.rankGot = null;
    this.runMoves = {};
    this.runMoveCount = 0;
    this.tipAt = 7 + Math.random() * 6;
    if (this.ui.setFlow) this.ui.setFlow(false);
    if (this.audio.grind) this.audio.grind(false);
    this.pw = { magnet: 0, jetpack: 0, spring: 0, x2: 0, shield: 0, turbo: 0, slowmo: 0 };
    this.pwMax = { magnet: 1, jetpack: 1, spring: 1, x2: 1, shield: 1, turbo: 1, slowmo: 1 };
    this.hover = 0;
    this.combo = { count: 0, timer: 0, best: 0 };
    this.frenzy = false;
    this.squash = 0;
    this.speedPenalty = 0;
    this.noStumbleFrom = 0;
    this.lastScoreShown = -1;
    this.world.reset();
    if (this.transit) this.transit.reset();
    if (this.ambience) this.ambience.resetRun();
    this.city.cycleOffset = 0;
    this.city.reset();
    this.world.update(0, 0, 16, false);
    if (this.glitch) this.glitch.reset();
    this.routeRun = null;
    if (this.finishLine) this.finishLine.visible = false;
    if (this.ui.setRouteHud) this.ui.setRouteHud(null);
  }

  // a steady par runner for today's course: starts a little ahead, holds a beatable pace, ends at 600 m
  pacerGhost() {
    const smp = [], n = Math.ceil(46 * GHOST_HZ);
    for (let i = 0; i <= n; i++) {
      const t = i / GHOST_HZ, d = Math.min(600, 22 + t * (11.5 + Math.min(t, 30) * 0.06));
      smp.push(Math.round(d * 10) / 10, 0, 0, 0);
      if (d >= 600) break;
    }
    return { date: this.dailyKey(), score: 0, char: 'zip', outfit: 0, s: smp, pacer: true, name: 'PACER' };
  }

  // ---------------- state transitions ----------------
  dailyKey() { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }

  start(mode = 'normal', { intro = true, drill = null } = {}) {
    if (this.state !== 'menu') return;
    this.audio.unlock();
    if (this.levelDeferred) this.applyLevel(this.level); // RUN AGAIN skips the menu: finish a mid-run graphics step here
    this.applyTempo();
    if (mode === 'normal' && !this.save.tutorialDone) mode = 'tutorial'; // the very first run teaches the basics
    this.mode = mode;
    this.fpsGrace = this.time + 6;
    this.downgradedThisRun = false;
    this.challenge = mode === 'weekly' ? currentChallenge() : null;
    // Daily and Weekly runs start in a rotating district so the far ones get seen too
    const dayNum = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
    // a Route: its own district, seeded course, speed and feature mix
    this.route = mode === 'route' ? routeSpec(this.routeId) : null;
    if (mode === 'route' && !this.route) { mode = 'normal'; this.mode = mode; }
    setDistrictOffset(mode === 'daily' ? dayNum : mode === 'weekly' ? weekIndex() * 5 + 2 : mode === 'route' ? this.route.c : 0);
    this.mods = this.challenge ? this.challenge.mods : {};
    this.city.forceNight = !!this.mods.night;
    if (mode === 'weekly') weeklyState(this.save).plays++;
    if (mode === 'daily') {
      let seed = 7;
      for (const ch of 'daily:' + this.dailyKey()) seed = (seed * 33 + ch.charCodeAt(0)) >>> 0;
      setWorldSeed(seed);
      const dr = this.save.dailyRun;
      if (dr.date !== this.dailyKey()) Object.assign(dr, { date: this.dailyKey(), best: 0, bestDist: 0, plays: 0, rewarded: false });
      dr.plays++;
    } else if (mode === 'route') setWorldSeed(this.route.seed);
    else setWorldSeed(null);
    this.resetRun();
    if (this.ui.clearRunFx) this.ui.clearRunFx();
    this.missions.startRun();
    this.daily.startRun();
    this.bestAtStart = this.save.stats.bestDist;
    this.passedBest = false;
    // Daily Run: record this attempt and race the best one so far
    this.ghostRec = mode === 'daily' ? [] : null;
    this.recT = 0;
    this.ghostBeaten = false;
    this.ghostLead = null; this.friendLead = null;
    let gd = mode === 'daily' && this.save.settings.ghost !== false ? loadGhost(this.dailyKey()) : null;
    // no attempt of yours yet today: race a pacer, so the rival is there from the first Daily Run
    if (!gd && mode === 'daily' && this.save.settings.ghost !== false) gd = this.pacerGhost();
    this.ghost.setup(gd);
    const fg = mode === 'daily' && this.save.settings.ghost !== false ? loadFriendGhost(this.dailyKey()) : null;
    this.friendGhost.setup(fg);
    this.friendName = fg ? (fg.name || 'FRIEND') : '';
    this.friendBeaten = false;
    this.setupGoalGates();
    todaysWord(this.save);
    this.deathReason = null;
    playlog.runStarted(mode, this.spec.id);
    this.state = 'running';
    this.save.stats.runs++;
    this.p.chase = 2.2;
    this.introChase = true;
    this.drone.root.position.set(this.p.x + 1.6, this.p.y + 6.6, 0.5); // already in its chase spot, up and to the right
    this.introRamp = 1;
    // the intro scene plays once per session; after that every run starts straight away
    const playIntro = intro && !this.introSeen && mode !== 'tutorial' && mode !== 'practice' && this.save.tutorialDone && this.save.settings.intro !== false;
    if (playIntro) this.introSeen = true;
    if (!playIntro) this.audio.play('drone'); // with the intro the siren comes as the drone arrives
    this.audio.setTheme(districtAt(0).id);
    this.parcelChain = 0; this.goldenT = 0; document.body.classList.remove('golden');
    this.visit = null; this.visitsRun = 0; this.nextGold = false; this.goldMult = 0; this.openVisit(districtAt(0).id);
    this.nextThief = 1400 + Math.random() * 900; // the first Thief Drone, somewhere in the second district
    // now and then a run opens with its own song (Electric Rain) until the first district change
    this.opener = !!this.audio.trackManifest && (this.mode === 'normal' || this.mode === 'route') && Math.random() < 0.35;
    this.audio.endedSlot = null;
    if (this.opener && this.audio.tracks) this.audio.tracks.rewind('opener');
    this.audio.setMusicLevel(1);
    this.ui.showHUD(true);
    this.ui.setMult(this.multiplier());
    this.ui.setCoins(0);
    this.ui.setHover(this.save.hover, false);
    const boosters = on('booster') ? this.save.booster : 0;
    this.ui.showBoosts(this.save.headstart, boosters);
    this.boostWindow = !!(this.save.headstart || boosters);
    this.ui.setWord(this.save.word);
    this.ui.setModeTag(this.mode === 'daily' ? 'DAILY RUN' : this.challenge ? 'WEEKLY · ' + this.challenge.name : '');
    if (this.challenge) setTimeout(() => { if (this.state === 'running') this.ui.toast(this.challenge.name, this.challenge.desc, 'level'); }, playIntro ? 600 + INTRO_RUN * 1000 : 600);
    this.tut = null;
    if (mode !== 'tutorial' && mode !== 'practice') this.pickCrew(); // built now, not mid-run when the first crewmate shows up
    this.glitch.startRun(mode);
    this.routeRun = null;
    if (this.route) {
      const r = this.route;
      this.world.spOff = r.spOff * TEMPO.distK;
      this.world.applyRoute(r.feat, r.len);
      this.routeRun = { prog: [0, 0, 0], done: [false, false, false], stumbles: 0, newly: [], finished: false, dirty: true };
      if (r.job) this.ui.radio(r.from, r.intro, TYPES[r.type].color);
      this.ui.setModeTag(r.job ? `${TYPES[r.type].name} · ${r.title.toUpperCase()}` : r.story ? `STORY · ${r.title.toUpperCase()}` : r.custom ? `COURSE ${prettyCode(r.code)}` : `ROUTE ${r.c + 1}-${r.i + 1}${r.hard ? ' · HARD' : ''}`);
      if (r.boss) this.boss.nextAt = 140; // the story's final chapter: the Warden comes early
    }
    if (mode === 'glitch') this.ui.setModeTag('GLITCH');
    if (playIntro) this.startIntro();
    if (mode === 'practice' && drill) {
      // the Practice Yard: one move, drilled three times on a hand-built course
      this.world.cursor = 1e9;
      this.world.nextFrenzy = 1e9;
      this.p.chase = 0; this.introChase = false;
      this.ui.showBoosts(0, 0); this.boostWindow = false;
      this.ui.setModeTag('PRACTICE');
      this.tut = new Tutorial(this, drillSteps(drill));
      this.tut.start();
    }
    if (mode === 'tutorial') {
      // a hand-built course: nothing is generated until the lessons are done
      this.world.cursor = 1e9;
      this.world.nextFrenzy = 1e9;
      this.p.chase = 0; this.introChase = false;
      this.ui.showBoosts(0, 0); this.boostWindow = false;
      this.ui.setModeTag('TUTORIAL');
      this.tut = new Tutorial(this);
      this.tut.start();
    }
  }

  // rain bouncing off the train roofs and the sleepers near you
  rainSplashes(dt) {
    const c = this.city;
    const w = (c.wet || 0) * (1 - (c.tunnelFactor || 0));
    if (w < 0.25 || this.state === 'menu' || this.glitch.inVoid) return;
    this._splashT = (this._splashT || 0) + dt * w * 26;
    while (this._splashT > 1) {
      this._splashT -= 1;
      const z = -(2 + Math.random() * 26), d = this.dist - z;
      const x = laneX(Math.floor(Math.random() * 3)) + (Math.random() - 0.5) * 2.2;
      const top = this.world.supportAt(x, d, 20, false);
      this.particles.emit(x, top + 0.04, z, 0xd6e8ff, 2, 1.6, 0.16, 0.22, { additive: false });
    }
  }

  closeBoosts() { this.boostWindow = false; this.ui.showBoosts(0, 0); }

  useHeadstart() {
    if (this.state !== 'running' || this.save.headstart <= 0 || this.headstart > 0 || !this.boostWindow) return;
    this.save.headstart--;
    this.headstart = HEADSTART_T;
    this.p.invuln = HEADSTART_T + 1.5;
    this.p.chase = 0;
    this.audio.play('power');
    this.audio.jet(true);
    this.ui.popup('RAIL LAUNCH!');
    this.ui.flash('#ff9d1a');
    this.world.skyCoins(this.dist + 30, this.dist + 420, (d) => this.jetY(d) + 0.9);
    this.world.keepClear(this.dist + this.speed * HEADSTART_T * 1.15, this.dist);
    this.ui.showBoosts(0, this.boosted || !on('booster') ? 0 : this.save.booster);
  }

  useBooster() {
    if (this.state !== 'running' || this.save.booster <= 0 || this.boosted || !this.boostWindow) return;
    this.save.booster--;
    this.boosted = true;
    this.audio.play('power');
    this.ui.popup('MULTIPLIER +5');
    this.ui.showBoosts(this.headstart > 0 ? 0 : this.save.headstart, 0);
  }

  pause() {
    if (this.state !== 'running' && this.state !== 'countdown') return;
    this.state = 'paused';
    this.audio.jet(false);
    this.audio.grind(false);
    this.audio.setMusicLevel(0);
    writeSave(this.save);
    this.ui.showPause(true);
  }

  resume() {
    if (this.state !== 'paused') return;
    this.ui.showPause(false);
    this.state = 'countdown';
    this.countdown = 3;
    this.ui.countdown(3);
  }

  quitToMenu() {
    // quitting from the pause menu still counts the run (distance, Pass XP, the run list); a few
    // metres of a false start don't
    let quit = null;
    if (['paused', 'running', 'countdown'].includes(this.state) && !this.tut && this.dist > 30) {
      this.relaxQualityCap();
      quit = this.settleRun(this.runSnapshot(), null);
      writeSave(this.save);
    }
    if (this.tut) { this.tut = null; this.ui.tutorialStep(null); }
    this.audio.setHype(false); this.audio.setDrive(false);
    this.ghost.clear();
    this.friendGhost.clear();
    this.ui.setGhost(null);
    this.ui.setFriendGhost(null);
    if (this.goalGates) for (const gg of this.goalGates) { gg.d = 0; gg.g.visible = false; }
    this.bestGate.visible = false;
    setDistrictOffset(0);
    this.mods = {};
    this.challenge = null;
    this.route = null;
    this.city.forceNight = false;
    this.audio.jet(false);
    this.audio.grind(false);
    this.audio.setTheme('menu');
    this.state = 'menu';
    if (this.storyChar) { const c = this.storyChar; this.storyChar = null; this.setCharacter(c, this.save.board); }
    this.ui.showPause(false);
    this.ui.showHUD(false);
    this.resetRun();
    this.camSnap = true;
    this.audio.setMusicLevel(0);
    this.ui.showMenu();
    if (this.levelDeferred) this.applyLevel(this.level); // a graphics step down from mid-run, finished now
    if (quit) this.ui.toast('RUN SAVED', `${km(quit.dist)} · +${quit.pass.xp.toLocaleString()} XP${quit.isBest ? ' · NEW BEST!' : ''}`, 'mission');
    if (this.wantUpgrade) this.upgradeQuality();
  }

  // Courier Rank XP; returns the rank reached so callers can celebrate a rank-up
  addXp(n) {
    const r = addRankXp(this.save, n, this);
    if (r.after > r.before && this.state !== 'running') { this.audio.play('mission'); this.ui.toast(`COURIER RANK ${r.after}!`, r.got.join(' · ') || 'Multiplier up', 'level'); }
    else if (r.after > r.before) this.rankGot = [...(this.rankGot || []), ...r.got]; // shown on the results screen
    return r.after;
  }

  // jetpack / Rail Launch height at d: above the gantries, down through tunnels, and up over any skyway
  // deck or portal frame on the way, so the flight never passes through structure
  jetY(d) {
    const base = jetAltitude(d, JET_Y, JET_LOW);
    return base < JET_Y - 0.5 ? base : this.world.jetClear(d - 3, d + 24, base);
  }

  // ---- signature abilities ----
  abilityDef() { return ABILITIES[this.spec.id] || ABILITIES.zip; }

  chargeAbility(n) {
    const a = this.abil;
    if (!a || a.t > 0 || this.state !== 'running') return;
    const was = a.charge;
    a.charge = Math.min(100, a.charge + n);
    if (was < 100 && a.charge >= 100) { this.audio.play('abilityReady'); this.vibrate(20); this.tipOnce('ability'); }
  }

  tickAbility(dt) {
    const a = this.abil;
    if (a.t > 0) {
      if (!(this.aloft && (a.kind === 'byte' || a.kind === 'kiko'))) a.t -= dt; // banked in the air, like the power it drives
      a.freeze = Math.max(0, a.freeze - dt);
      if (a.t <= 0) { a.t = 0; a.kind = null; a.freeze = 0; this.audio.play('powerEnd'); }
    } else this.chargeAbility(CHARGE.perSecond * dt);
    // while it runs, the ring shows the time left (not the empty charge)
    this.ui.setAbility(a.t > 0 ? a.t / (a.dur || 1) : a.charge / 100, a.t > 0, this.abilityDef(), Math.ceil(a.t));
    if (a.t > 0 && this.state === 'running' && a.dur > 1 && !this.reducedMotion() && Math.random() < dt * 26) {
      const p = this.p, col = parseInt(this.abilityDef().color.slice(1), 16);
      this.particles.emit(p.x + (Math.random() - 0.5) * 0.7, p.y + 0.5 + Math.random() * 1.1, 0.3, col, 1, 0.6, 0.45, 0.42, { vz: this.speed * 0.55 });
    }
    if (this.rig.setGauge) this.rig.setGauge(a.charge / 100, a.t > 0, this.time);
  }

  useAbility() {
    const a = this.abil, p = this.p;
    if (this.state !== 'running' || a.charge < 100 || a.t > 0) return false;
    const id = this.spec.id, def = this.abilityDef();
    a.charge = 0;
    const set = (k, d) => { this.pw[k] = Math.max(this.pw[k], d); this.pwMax[k] = Math.max(this.pw[k], 0.01); };
    switch (id) {
      case 'kiko': this.hover = Math.max(this.hover, 7); this.hoverMax = 7; this.ui.setHover(this.save.hover, true); a.t = 7; break;
      case 'nova': set('spring', 8); a.t = 8; break;
      case 'rex': a.kind = 'glide'; a.t = 8; break;
      case 'juno': {
        for (const o of this.world.obs) {
          if (o.dead || o.kind === 'sky' || o.kind === 'island') continue; // (skyways and platforms stay: you might be standing on one)
          const ahead = o.front - this.dist;
          if (ahead > -1 && ahead < 40) { if (o.kind === 'train' || o.kind === 'ramp' || o.kind === 'rail') { o.dead = true; for (const [, m] of o.parts) m.visible = false; this.particles.emit(o.x, 2, -ahead, 0xf5d24a, 10, 6, 0.6, 0.6); } else this.smash(o, 0xf5d24a); }
        }
        if (p.y > 0.5) { p.grounded = false; } // anything you were standing on is gone
        a.t = 0.6;
        break;
      }
      case 'byte': set('turbo', 5); this.fovKick = 1; a.t = 5; break;
      case 'mika': set('slowmo', 6); a.freeze = 6; a.t = 6; this.audio.play('slowIn'); this.track('slowmo_m', 1); this.save.stats.slowmos = (this.save.stats.slowmos || 0) + 1; break;
      case 'pip': for (let i = 0; i < 4; i++) this.addCombo('fox'); set('x2', 8); a.freeze = 8; a.t = 8; break;
      default: a.kind = 'express'; set('magnet', 8); a.t = 8; break;
    }
    if (!a.kind) a.kind = id;
    a.dur = a.t;
    this.anim.event('ability', { id });
    this.audio.play('ability');
    this.ui.flash(def.color);
    this.ui.popup(def.name.toUpperCase() + '!');
    this.ringFx(parseInt(def.color.slice(1), 16), 2.4, p.x, p.y + 1, 0.2);
    this.rumble([30, 0.55, 25, 0, 90, 0.95]); // a wind-up and the release
    this.save.stats.abilities = (this.save.stats.abilities || 0) + 1;
    this.track('ability', 1);
    return true;
  }

  // tutorial finished (or skipped): carry straight on into a normal run
  endTutorial() {
    this.tut = null;
    this.mode = 'normal';
    const w = this.world, d = this.dist;
    w.cursor = d + 70;
    w.nextFrenzy = d + 2600;
    w.nextPowerup = d + 120; w.nextMystery = d + 500; w.nextLetter = d + 250; w.nextSticker = d + 700;
    this.ui.setModeTag('');
    writeSave(this.save);
  }

  // straight into a new run (Run Again / Restart) without passing through the menu
  restart(mode = this.mode) {
    this.ghost.clear();
    this.friendGhost.clear();
    this.ui.setFriendGhost(null);
    this.audio.jet(false);
    this.audio.grind(false);
    this.ui.showPause(false);
    if (this.goalGates) for (const gg of this.goalGates) { gg.d = 0; gg.g.visible = false; }
    this.state = 'menu';
    this.start(mode, { intro: false }); // Run Again goes straight back in
  }

  crash(reason, killer = null) {
    this.crashCam = null;
    this.p.graceObj = null;
    if (this.visit && !this.tut) this.visit.clean = false;
    if (!this.tut) this.dropParcel();
    if (this.pulse && !this.tut) this.endPulse(true);
    if (this.p.wall) this.endWall(false);
    this.faceEvent(3, 1.0);
    this.anim.event('crash');
    if (this.tut && !this.tut.done) { this.tut.retry('Ouch! Try again'); this.p.invuln = 1; this.shake = 0.3; this.audio.play('stumble'); return; }
    this.boss.abort();
    this.audio.setMusicLevel(0); // muffle the music while you decide to revive
    if (this.combo.count >= 2) this.ui.popup('STYLE LOST');
    this.endCombo(false);
    this.state = 'dying';
    this.p.dead = 0;
    this.deathReason = reason;
    this.killer = killer;
    // say what hit you, in one word, so a crash never feels random
    const what = reason === 'caught' ? 'CAUGHT BY THE DRONE' : reason === 'laser' ? 'LASER' : killer
      ? ({ train: killer.moving && killer.vt > 0 ? 'EXPRESS TRAIN' : 'TRAIN', high: 'OVERHEAD BAR', swing: 'SWINGING LOAD', block: 'STACK', car: 'TRAFFIC', low: 'BARRIER' }[killer.kind] || '') : '';
    if (what && !this.tut) this.ui.crashLabel(what);
    this.ui.showBoosts(0, 0);
    this.audio.play('crash');
    this.audio.jet(false);
    this.audio.grind(false);
    this.p.grind = null;
    this.shake = 0.6;
    this.rumble([90, 1, 40, 0.35, 240, 0.8, 60, 0, 120, 0.3]); // the hit, the tumble, the scrape
    this.ui.flash('#ff2040');
    this.particles.emit(this.p.x, this.p.y + 1, -0.5, 0xffd080, 14, 6, 0.7, 0.6);
    // a burst of hot sparks off the point of impact, read in the 150 ms before the camera swings round
    if (reason !== 'caught') this.particles.emit(this.p.x, this.p.y + 0.9, -0.7, reason === 'laser' ? 0x7af0ff : 0xffa030, 24, 10, 0.45, 0.3);
    if (reason === 'laser') this.ui.flash('#7af0ff');
    this.jolt = 1;
    // the score stops on the frame you hit: the HUD and the revive card show the same number
    this.crashScore = this.score;
    this.syncScoreHud();
  }

  syncScoreHud() {
    const sc = Math.floor(this.score);
    this.ui.setScore(sc); this.lastScoreShown = sc;
  }

  finishDeath() {
    this.state = 'gameover';
    if (this.crashScore != null) this.score = this.crashScore; // (nothing scores while you're going down)
    this.crashScore = null;
    this.syncScoreHud();
    // three revives per run at most: after that a crash really ends it
    if (this.revives >= MAX_REVIVES) { this.endRun(); return; }
    const cost = this.reviveCost();
    this.ui.showRevive(cost, this.save.coins >= cost, this.score, MAX_REVIVES - this.revives, this.killerName());
  }

  // what ended the run, for the revive card
  killerName() {
    if (this.deathReason === 'caught') {
      const f = this.fellLevels; this.fellLevels = 0;
      const twice = this.caughtTwice; this.caughtTwice = false;
      return f >= 3 ? `You fell ${f} floors and the drone caught you.` : twice ? 'You stumbled twice and the drone caught you.' : 'The drone caught you.';
    }
    if (this.deathReason === 'laser') return "The Warden's laser got you.";
    const o = this.killer;
    if (!o) return '';
    const names = { car: o.carType === 'truck' ? 'a truck on the sky road' : o.carType === 'van' ? 'a van on the sky road' : 'a car on the sky road', train: o.moving ? 'an oncoming train' : 'a train', high: 'a high barrier', duck: 'a duck sign', crossing: 'a crossing gate', crates: 'a stack of crates', barrels: 'some barrels', cones: 'the cones', pipe: 'a pipe' };
    if (o.kind === 'block') names.block = o.parts[0] && /containers/.test(o.parts[0][0]) ? 'a stack of containers' : o.parts[0] && /scaffold/.test(o.parts[0][0]) ? 'a scaffold' : 'a stack of crates';
    return `You hit ${names[o.kind] || 'an obstacle'} and the drone caught you.`;
  }

  // a clear doubling curve: 150 → 300 → 600 early on, rising gently with distance
  // (a revive deep into a run is worth more): e.g. 350 → 700 → 1,400 at 2 km
  reviveCost() { return Math.round((150 + this.dist / 10) / 50) * 50 * Math.pow(2, this.revives); }

  revive(useCell = false) {
    this.faceEvent(2, 1.2);
    const cost = this.reviveCost();
    if (this.state !== 'gameover') return false;
    if (useCell) {
      if (!(this.save.cells > 0)) return false;
      this.save.cells--; // a Spare Cell: free
    } else {
      if (this.save.coins < cost) return false;
      this.save.coins -= cost;
    }
    this.revives++;
    this.unparkRun();
    // a long clear runway to find your feet again, and a few seconds of smash-through after it
    this.reviveClear(this.dist - 10, this.dist + 85);
    this.reviveSmash = 3.2;
    const p = this.p;
    p.y = this.world.supportAt(p.x, this.dist, 10);
    p.standH = p.y;
    p.vy = 0; p.roll = 0; p.chase = 0; p.stumble = 0; p.invuln = 2.5; p.dead = 0;
    this.rig.spin.rotation.set(0, 0, 0);
    this.anim.event('revive');
    this.ui.hideGameOver();
    this.state = 'countdown';
    this.countdown = 3;
    this.ui.countdown(3);
    this.audio.play('power');
    return true;
  }

  // the revive runway: everything nearby bursts (so it doesn't just blink out), coins that sat on a
  // train roof come down to the track, and it happens before the countdown, not after it
  reviveClear(d0, d1) {
    const W = this.world, gone = W.obs.filter((o) => !o.dead && o.front < d1 && o.front + o.len > d0);
    W.clearAround(d0, d1);
    for (const o of gone) {
      const ahead = o.front - this.dist;
      if (ahead < 70 && o.kind !== 'sky') {
        const z = -Math.max(-2, Math.min(ahead, 12)) - 0.5, y = o.kind === 'train' ? 2.2 : 1.1;
        this.particles.emit(o.x, y, z, 0x43e88a, o.kind === 'train' ? 26 : 14, 8, 0.8, 0.7);
        this.particles.emit(o.x, y, z, 0xffffff, 8, 5, 0.45, 0.45);
      }
      if (o.kind === 'train' || o.kind === 'block' || o.kind === 'island' || o.kind === 'rail') {
        for (const c of W.coins) if (Math.abs(c.x - o.x) < 1 && c.d > o.front - 1 && c.d < o.front + o.len + 1 && c.y > 1.5) c.y = 0.8;
      }
    }
    this.ringFx(0x43e88a, 6, this.p.x, 0.2, -1, 1);
    this.audio.play('shieldBreak');
    W.update(0, this.dist, this.speed, false); // show it now: the countdown runs on a clear track
  }

  // everything a finished run needs to settle, as plain data: lets a run that ended while the
  // app was being closed (revive card up) be settled on the next launch
  runSnapshot() {
    return {
      score: Math.floor(this.score), dist: Math.floor(this.dist), coins: this.runCoins, char: this.spec.id,
      mode: this.mode, dailyKey: this.dailyKey(), moves: this.runMoveCount || 0, bestCombo: this.combo.best || 0,
      stickers: this.runStickers || 0, passStartTier: this.passStartTier, mult: this.multiplier(),
      layers: this.glitch.layersVisited ? { deepest: this.glitch.deepest, highest: this.glitch.highest } : null,
      route: this.routeRun ? { id: this.route.id, done: [...this.routeRun.done], newly: [...this.routeRun.newly], finished: this.routeRun.finished, cleared: this.routeRun.clearedNow } : null,
    };
  }

  // ---------- Pulse Sections ----------
  // Every so often, 8 bars of the song play out on the track: a row of barriers across all three
  // lanes on every bar line (jump or roll), placed so the move falls on the beat. Moves on the beat
  // score extra; a full section pays out coins.
  pulseCheck(steady) {
    const P = this.pulse;
    if (P) {
      if (!P.announced && this.dist > P.start - P.v * 3.4) {
        P.announced = true;
        this.ui.callout('PULSE', '#3ff6ff', 'Jump, roll and swipe on the beat');
        this.audio.play('abilityReady');
      }
      while (P.passed < P.rows.length && this.dist > P.rows[P.passed].d + 1) P.passed++;
      if (P.announced) this.ui.setPulse(P);
      if (this.dist > P.end) this.endPulse();
      return;
    }
    if (this.dist < this.nextPulseAt || this.tut || !['normal', 'daily', 'weekly'].includes(this.mode) || !steady) return;
    if ((this.boss && this.boss.active) || (this.glitch && this.glitch.inVoid) || this.pw.jetpack > 0 || this.p.chase > 0 || this.p.wall || !this.p.grounded) return;
    const c = this.audio.clock();
    if (!c) { this.nextPulseAt = this.dist + 120; return; }
    const W = this.world, v = this.speed;
    if (!(v > 5)) return;
    // the first row a little beyond what's already built; each move lands on a bar line (a jump or
    // roll is timed ~0.3 s before the barrier)
    const LEAD = PULSE_LEAD;
    let T = c.toBar;
    while (this.dist + v * (T + LEAD - c.beatLen) < W.cursor + 70) T += c.bar;
    // 8 bars with a move on every beat: jump, roll, or a swipe into the one lane a gate leaves open.
    // Later in a run more beats get a second move on the half beat (a quick double), and the first
    // sections ease in. A gate one beat ahead funnels everyone into the middle lane to start from.
    const beat = c.beatLen, nBeats = Math.round((8 * c.bar) / beat);
    const n = this.save.stats.pulses || 0;
    const hard = clamp((this.dist - 800) / 5000, 0, 1) * 0.6 + clamp(n / 6, 0, 1) * 0.4;
    const pDouble = 0.2 + 0.4 * hard;
    const rows = [];
    let lane = 1, prev = null, run = 0;
    const pick = (t, half) => {
      const opts = ['jump', 'roll'];
      if (lane > 0) opts.push('left');
      if (lane < 2) opts.push('right');
      // lane moves are as likely as jumps and rolls together; on a half beat, no jump straight into a roll
      let pool = [...opts, ...opts.filter((k) => k === 'left' || k === 'right')];
      if (half && (prev === 'jump' || prev === 'roll')) pool = pool.filter((k) => k === 'left' || k === 'right');
      if (run >= 1) pool = pool.filter((k) => k !== prev || (k !== 'jump' && k !== 'roll')); // no three jumps (or rolls) running
      let kind = pool[Math.floor(Math.random() * pool.length)] || opts[0];
      if (kind === prev && run >= 2) kind = opts.find((k) => k !== prev);
      run = kind === prev ? run + 1 : 0; prev = kind;
      if (kind === 'left') lane--; else if (kind === 'right') lane++;
      rows.push({ d: this.dist + v * (T + t + LEAD), t: T + t, kind, lane });
    };
    for (let k = 0; k < nBeats; k++) {
      pick(k * beat, false);
      if (k < nBeats - 1 && Math.random() < pDouble) pick(k * beat + beat / 2, true);
    }
    const a = rows[0].d, b = rows[rows.length - 1].d;
    const funnel = { d: this.dist + v * (T - beat + LEAD), kind: 'gate', lane: 1 };
    if ((this.boss && this.boss.nextAt < b + 200) || (this.glitch && this.glitch.nextDoorAt < b + 60 && this.glitch.armed)) { this.nextPulseAt = this.dist + 300 * TEMPO.distK; return; }
    if (!W.pulseFits(funnel.d, b)) { this.nextPulseAt = this.dist + 40; return; }
    this.pulse = { v, rows, passed: 0, hits: 0, perfect: 0, judged: new Set(), hitIdx: new Set(), start: funnel.d, end: b + 12, beatLen: c.beatLen, announced: false };
    W.pulse = { rows: [funnel, ...rows].map((r) => ({ ...r })), i: 0 };
  }

  pulseJudge(action) {
    const P = this.pulse;
    if (!P || !P.announced || this.dist > P.end || !['up', 'down', 'left', 'right'].includes(action)) return;
    const idx = P.rows.findIndex((r) => r.d > this.dist - 0.5);
    if (idx < 0 || P.judged.has(idx) || P.rows[idx].d - this.dist > P.v * 0.85) return;
    const want = { jump: 'up', roll: 'down', left: 'left', right: 'right' }[P.rows[idx].kind];
    P.judged.add(idx);
    if (want !== action) return;
    // timing against the moment this row was set on the song's grid (half beats included)
    const err = Math.abs((P.rows[idx].d - this.dist) / P.v - PULSE_LEAD);
    if (err < 0.07) {
      P.perfect++; P.hits++; P.hitIdx.add(idx);
      this.score += 150 * this.multiplier();
      this.ui.popup('PERFECT BEAT +' + (150 * this.multiplier()).toLocaleString());
      this.ui.edgePulse('rgba(63,246,255,0.75)');
      this.rumble([18, 0.5]);
    } else if (err < 0.13) {
      P.hits++; P.hitIdx.add(idx);
      this.score += 75 * this.multiplier();
      this.ui.popup('ON BEAT +' + (75 * this.multiplier()).toLocaleString());
    } else this.ui.popup('OFF BEAT');
  }

  endPulse(broken = false) {
    const P = this.pulse;
    this.pulse = null;
    this.ui.setPulse(null);
    this.nextPulseAt = this.dist + (1300 + Math.random() * 900) * TEMPO.distK;
    if (!P || !P.announced) return;
    const n = P.rows.length, st = this.save.stats;
    st.pulseBest = Math.max(st.pulseBest || 0, P.hits);
    if (broken) return;
    st.pulses = (st.pulses || 0) + 1;
    const coins = P.hits * 4 + (P.hits === n ? 60 : 0) + (P.perfect === n ? 100 : 0);
    if (coins) { this.runCoins += coins; this.save.coins += coins; st.totalCoins += coins; this.coinsDirty = true; }
    if (P.hits === n) st.pulsesFull = (st.pulsesFull || 0) + 1;
    if (P.hits === n) this.highlight(P.perfect === n ? 'PULSE · ALL PERFECT' : `PULSE ${n}/${n}`, 3);
    this.ui.callout(`PULSE ${P.hits}/${n}`, P.hits === n ? '#ffd21a' : '#3ff6ff', P.perfect === n ? `ALL PERFECT · +${coins} coins` : coins ? `+${coins} coins` : 'Jump, roll and swipe on the beat');
    if (P.hits === n) this.audio.play('mission');
  }

  endRun() {
    this.relaxQualityCap();
    const r = this.settleRun(this.runSnapshot(), this.ghostRec);
    writeSave(this.save);
    this.ui.showResults(r);
  }

  settleRun(snap, ghostRec = null) {
    const s = this.save;
    delete s.pendingRun;
    const score = snap.score, dist = snap.dist;
    playlog.runEnded({ dist, score, cause: this.state === 'gameover' ? (this.deathReason || 'finish') : 'quit', where: this.city && this.city.district ? this.city.district.id : '' });
    // Routes are short courses: they don't count for your best score or the run list
    const isRoute = snap.mode === 'route';
    const prevBest = s.best;
    const isBest = !isRoute && score > s.best;
    if (isBest) s.best = score;
    if (!isRoute) s.stats.bestDist = Math.max(s.stats.bestDist, dist);
    s.stats.totalDist += dist;
    const rank = isRoute ? -1 : recordRun(s, { score, dist, coins: snap.coins, char: snap.char, date: Date.now() });
    let daily = null;
    if (snap.mode === 'daily') {
      const dr = s.dailyRun;
      const today = dr.date === snap.dailyKey; // a run settled the next day doesn't count towards it
      const newBest = today && score > dr.best;
      if (newBest) dr.best = score;
      if (newBest && ghostRec && ghostRec.length > 40) saveGhost({ date: snap.dailyKey, score, char: snap.char, outfit: s.outfit[snap.char] || 0, s: ghostRec });
      if (today) dr.bestDist = Math.max(dr.bestDist || 0, dist);
      let reward = 0;
      if (today && !dr.rewarded) { reward = Math.max(100, Math.min(600, Math.round(dist / 5))); dr.rewarded = true; s.coins += reward; }
      daily = { best: dr.best, newBest, reward, plays: dr.plays };
    }
    // Courier Rank XP for the run (the bar on the results screen fills from where the run began)
    const tierBefore = rankOf(rankState(s).xp).rank;
    const xp = runXp({ dist, moves: snap.moves, bestCombo: snap.bestCombo, stickers: snap.stickers });
    const got = addRankXp(s, xp, this).got;
    const rk = () => { const o = rankOf(rankState(s).xp); return { tier: o.rank, into: o.into, need: o.need }; };
    const pass = { xp, tierBefore: Math.min(tierBefore, snap.passStartTier ?? tierBefore), ...rk(), max: RANK_MAX, got: [...(this.rankGot || []), ...got] };
    this.rankGot = null;
    let weekly = null;
    const challenge = snap.mode === 'weekly' ? (this.challenge || currentChallenge()) : null;
    if (challenge) {
      const w = weeklyState(s);
      const newBest = dist > w.bestDist;
      w.bestDist = Math.max(w.bestDist, dist);
      w.best = Math.max(w.best, score);
      let reward = 0;
      while (w.tiers < WEEKLY_TIERS.length && w.bestDist >= WEEKLY_TIERS[w.tiers].m) { reward += WEEKLY_TIERS[w.tiers].reward; w.tiers++; pass.got.push(...addRankXp(s, 250, this).got); pass.xp += 250; }
      Object.assign(pass, rk());
      s.coins += reward;
      weekly = { name: challenge.name, color: challenge.color, bestDist: w.bestDist, newBest, reward, tiers: w.tiers };
    }
    return { score, best: s.best, prevBest, isBest, mode: snap.mode, coins: snap.coins, dist, mult: snap.mult, rank, daily, weekly, pass, bySystem: !!snap.bySystem, layers: snap.layers || null, route: snap.route || null };
  }

  // the app is going to the background with the revive card up: keep a snapshot so the run
  // still counts if the system kills the app before the player comes back
  // Also covers a run that is merely paused (the app went to the background mid-run, or the GL
  // context was lost): if the system kills the app, that run is settled as ended by the system.
  parkRun() {
    if (!['dying', 'gameover', 'paused', 'running', 'countdown'].includes(this.state) || this.tut) return;
    this.save.pendingRun = { ...this.runSnapshot(), bySystem: this.state !== 'dying' && this.state !== 'gameover' };
  }

  unparkRun() { delete this.save.pendingRun; }

  // called at boot: settle a run that was left on the revive card when the app was killed
  settlePendingRun() {
    const snap = this.save.pendingRun;
    if (!snap || typeof snap.score !== 'number') { delete this.save.pendingRun; return null; }
    const r = this.settleRun(snap);
    writeSave(this.save);
    return r;
  }

  // ---------------- input ----------------
  input(action) {
    if (this.state === 'menu') {
      if (action === 'tap' && this.menuView === 'home') this.start();
      return;
    }
    if (this.state === 'intro') { if (this.introT < INTRO_RUN) this.introT = INTRO_RUN; return; } // any tap or swipe skips it
    if (this.state !== 'running') return;
    action = this.glitch.mapInput(action); // upside-down layers swap left and right
    if (this.pulse) this.pulseJudge(action);
    if (this.boostWindow && action !== 'tap' && this.runTime > 0.6) this.closeBoosts();
    const p = this.p;
    if (!this.pulse && (action === 'left' || action === 'right' || action === 'up' || action === 'down')) this.beatCheck(action);
    switch (action) {
      case 'left': case 'right': {
        const dir = action === 'left' ? -1 : 1;
        if (this.wallInput(dir)) break;
        this.changeLane(dir);
        break;
      }
      case 'up':
        if (this.pw.jetpack > 0 || this.headstart > 0) return;
        if (p.wall) { this.wallKick(1); break; }
        if (p.grounded || p.coyote > 0) this.jump(); // a moment of grace after running off a roof or rail
        else p.jumpBuf = 0.2;
        break;
      case 'down':
        if (this.pw.jetpack > 0 || this.headstart > 0) return;
        if (p.wall) { this.wallKick(0.35); break; }
        if (!p.grounded && !p.pound && p.y - this.world.supportAt(p.x, this.dist, p.y) > 1.3) {
          p.pound = true; // slam down from height
          this.audio.play('poundStart');
        }
        if (p.grounded) this.checkLastSecond('high');
        if (p.roll <= 0) {
          p.roll = ROLL_T;
          this.audio.play('roll');
          this.save.stats.rolls++;
          this.track('rolls', 1);
          if (!p.grounded) p.vy = Math.min(p.vy, -34);
        } else p.rollBuf = 0.15;
        break;
      case 'hover':
        this.useHover();
        break;
      case 'ability':
        this.useAbility();
        break;
    }
  }

  changeLane(dir) {
    const p = this.p;
    const target = p.lane + dir;
    if (target < 0 || target > 2) { this.shake = 0.15; this.vibrate(15); return; }
    this.anim.event('lane', { dir });
    if (this.pw.jetpack <= 0 && this.headstart <= 0 && p.invuln <= 0 && this.pw.turbo <= 0) {
      const win = Math.max(3.5, this.speed * 0.24);
      for (const o of this.world.obs) {
        if (o.dead || o.lane !== p.lane || o.kind === 'rail') continue;
        const s = this.world.solid(o);
        if (!s) continue;
        const ahead = o.front - this.dist;
        if (ahead > 0.4 && ahead < win && p.y < s[1] - s[3] && p.y + (p.roll > 0 ? ROLL_H : STAND_H) > s[0]) { this.closeCall(-dir); break; }
      }
    }
    p.fromLane = p.lane;
    p.lane = target;
    this.vibrate(6);
    // Zig-Zag: three quick switches that change direction each time
    p.laneHist.push({ t: this.runTime, dir, dodge: this.laneThreat(p.fromLane) });
    if (p.laneHist.length > 3) p.laneHist.shift();
    const hst = p.laneHist;
    if (hst.length === 3 && hst[2].t - hst[0].t < 1.15 && hst[0].dir !== hst[1].dir && hst[1].dir !== hst[2].dir && hst.some((h) => h.dodge)) {
      p.laneHist = [];
      this.doMove('zigzag');
    }
    // Side Flip: a lane change in the air turns into a barrel roll (scored when you land it)
    const flyingNow = this.pw.jetpack > 0 || this.headstart > 0;
    if (!p.grounded && !flyingNow && p.air > 0.04 && !p.sideDir) {
      p.sideDir = dir;
      p.trick = 'side';
      p.trickT = 0;
      p.airMoves.push('sideflip');
    }
    p.lx0 = p.x; // ease from wherever we are, so a second swipe mid-move flows on smoothly
    p.lt = 0;
    this.audio.play('lane');
  }

  speedUp() {
    this.ui.popup(`SPEED UP · LV ${this.speedLv + 1}`);
    this.audio.play('speedup');
    this.fovKick = Math.max(this.fovKick || 0, 0.8);
    this.ui.edgePulse('#3ff6ff'); // a quick glow at the screen edges, not a full flash
    this.vibrate(25);
  }

  // is something solid coming up in this lane? (a lane switch away from it counts as a real dodge)
  laneThreat(lane) {
    const reach = Math.max(18, this.speed * 1.2);
    for (const o of this.world.obs) {
      if (o.dead || o.lane !== lane || o.kind === 'ramp' || o.kind === 'rail' || o.kind === 'sky' || o.kind === 'island') continue;
      const ahead = o.front - this.dist;
      if (ahead > -1 && ahead < reach) return true;
    }
    return false;
  }

  // a split-second freeze that makes big moments land
  hitStop(t, scale = 0.2) { if (!this.reducedMotion()) this.hs = { t, scale }; }

  closeCall(dir = 1) {
    this.anim.event('close', { dir });
    this.faceEvent(2, 0.8);
    this.chargeAbility(CHARGE.close);
    this.hitStop(0.09, 0.25);
    this.ui.punchScore();
    this.save.stats.closeCalls++;
    const bonus = 25 * this.multiplier();
    this.score += bonus;
    this.audio.play('close');
    this.buzz([10, 60, 10]); // a crisp double tap in the hand
    this.ui.popup(`CLOSE CALL +${bonus}`);
    this.track('close', 1);
  }

  // sky road traffic that misses you by a hair (or that you hop right over) is a close call
  carCloseCalls() {
    const p = this.p;
    for (const o of this.world.obs) {
      if (o.kind !== 'car' || o.dead || o.closeDone) continue;
      if (this.dist < o.front - 0.4 || this.dist > o.front + o.len + 0.4) continue;
      if (p.y < o.base - 0.5 || p.y > o.base + o.carH + 2) continue;
      const gap = Math.abs(o.x - p.x) - o.carHW;
      if (gap < 1.3) { o.closeDone = true; this.closeCall(Math.sign(o.x - p.x) || 1); }
    }
  }

  jump() {
    const p = this.p;
    const spring = this.pw.spring > 0 || this.boardAbility() === 'jump';
    // Slingshot: spring out of a roll for a launch that reaches train roofs
    const sling = !spring && p.roll > 0 && ROLL_T - p.roll > 0.06;
    this.checkLastSecond('low');
    p.takeoffObj = p.onRoof ? this.world.lastSupport : !p.grounded && p.coyote > 0 ? p.coyoteObj : null;
    p.coyote = 0;
    p.airMoves = [];
    p.sideDir = 0;
    p.pound = false;
    p.vy = (spring ? SPRING_V : sling ? SLING_V : JUMP_V) * (this.mods.jump || 1);
    this.squash = -1;
    p.grounded = false;
    p.roll = 0;
    p.air = 0;
    const tricks = spring ? ['flip', 'spin', 'split'] : ['tuck', 'tuck', 'split', 'spin', 'star'];
    p.trick = sling ? 'flip' : tricks[Math.floor(Math.random() * tricks.length)];
    if (this.hover > 0 && !sling) { p.trick = 'grab'; p.deckTrick = ['kickflip', 'shuvit', 'kickflip', 'none'][Math.floor(Math.random() * 4)]; p.sideDir = Math.random() < 0.5 ? -1 : 1; }
    p.trickT = 0;
    p.airCleared = false;
    if (sling) {
      p.airMoves.push('slingshot'); // scored on landing, if it cleared something or reached a roof
      this.audio.play('sling');
      this.ringFx(0x3ff6ff, 1.2, p.x, p.y + 0.3, 0.1);
      this.fovKick = Math.max(this.fovKick || 0, 0.5);
    }
    this.audio.play('jump');
    this.save.stats.jumps++;
    this.track('jumps', 1);
    this.particles.emit(p.x, p.y + 0.1, 0, 0xc8c0b0, 5, 2, 0.6, 0.4, { additive: false, up: 0.2, grav: 2 });
  }

  useHover() {
    if (this.state !== 'running' || this.hover > 0 || this.save.hover <= 0) return;
    this.save.hover--;
    this.hover = HOVER_T + (this.perk().hover || 0);
    this.hoverMax = this.hover;
    this.save.stats.hovers++;
    this.track('hover', 1);
    this.audio.play('power');
    this.ui.setHover(this.save.hover, true);
    this.ui.popup('HOVER DECK!');
    this.anim.event('hover');
  }

  activatePower(type) {
    this.anim.event('power', { type });
    const dur = upgradeDuration(this.save, type, this.perk());
    this.pw[type] = dur;
    this.pwMax[type] = dur;
    this.audio.play('power');
    this.vibrate(30);
    this.save.stats.powerups++;
    this.track('powerups', 1);
    const names = { magnet: 'COIN MAGNET', jetpack: 'JET PACK', spring: 'SPRING BOOTS', x2: 'SCORE x2', shield: 'SHIELD', turbo: 'TURBO DASH!', slowmo: 'SLOW-MO' };
    this.ui.popup(names[type]);
    this.ui.flash('#ffffff');
    if (type === 'jetpack') {
      this.p.roll = 0;
      this.world.skyCoins(this.dist + 14, this.dist + this.speed * dur - 8, (d) => this.jetY(d) + 0.9);
      this.world.keepClear(this.dist + this.speed * dur, this.dist);
      this.audio.jet(true);
    }
    if (type === 'turbo') { this.fovKick = 1; this.shake = 0.2; }
    if (type === 'x2') this.ui.scorePop('x2!', PCOLORS.x2);
    if (type === 'slowmo') { this.track('slowmo_m', 1); this.audio.play('slowIn'); this.save.stats.slowmos = (this.save.stats.slowmos || 0) + 1; }
  }

  openMystery(fromPass = false) {
    const s = this.save;
    s.stats.mysteries++;
    this.track('mystery', 1);
    const r = Math.random();
    let title = 'DATA CRATE', sub;
    if (r < 0.05) { s.coins += 1500; title = 'JACKPOT!'; sub = '+1,500 coins'; }
    else if (r < 0.55) { const c = [50, 100, 150, 200, 300][Math.floor(Math.random() * 5)]; s.coins += c; sub = `+${c} coins`; }
    else if (r < 0.75) { s.hover++; sub = '+1 Hover Deck'; this.ui.setHover(s.hover, this.hover > 0); }
    else if (r < 0.88) { s.headstart++; sub = '+1 Rail Launch'; }
    else if (on('booster')) { s.booster++; sub = '+1 Score Booster'; } else { s.coins += 250; sub = '+250 coins'; }
    if (this.quietLoot) return; // part of a bigger claim: the loot summary shows it
    this.audio.play('mission');
    this.ui.toast(title, sub, 'level');
    this.ui.flash('#b56bff');
  }

  collectSticker() {
    const s = this.save;
    const did = districtAt(this.dist).id;
    const missing = STICKERS[did] ? [0, 1, 2, 3].filter((i) => !s.stickers.includes(stickerId(did, i))) : []; // (the Foundry has no album page: always a coin bonus)
    this.audio.play('sticker');
    this.hitStop(0.06, 0.3);
    if (!missing.length) {
      s.coins += 150;
      this.ui.toast('DUPLICATE STICKER', '+150 coins · this page is already full', '');
      return;
    }
    const i = missing[Math.floor(Math.random() * missing.length)];
    s.stickers.push(stickerId(did, i));
    this.runStickers = (this.runStickers || 0) + 1;
    s.stats.stickers = s.stickers.length;
    const [emoji, name] = STICKERS[did][i];
    this.ui.stickerGet(stickerFace(did, i, emoji), name, s.stickers.length, pageDone(s, did));
    this.track('sticker', 1);
    writeSave(s, false); // mid-run: don't block on disk
  }

  nextLetter() {
    if (!on('words')) return null;
    const w = todaysWord(this.save);
    if (w.done) return null;
    return w.word[w.got];
  }

  collectLetter(ch) {
    const w = this.save.word;
    if (w.done || w.word[w.got] !== ch) return;
    w.got++;
    this.audio.play('close');
    this.ui.setWord(w);
    if (w.got >= w.word.length) {
      w.done = true;
      this.save.coins += WORD_REWARD;
      this.save.stats.words++;
      this.audio.play('mission');
      this.ui.toast(`SIGNAL: ${w.word}!`, `+${WORD_REWARD.toLocaleString()} coins`, 'level');
    } else this.ui.popup(`LETTER ${ch}`);
  }

  // single place every gameplay event flows through: missions, daily challenges, combo
  track(type, value) {
    if (this.mode === 'practice') return; // practice never counts
    if (this.routeRun && this.state === 'running') this.routeProgress(type, value);
    if (this.visit && this.visit.contract && this.state === 'running' && type !== 'clean') this.contractTick(type, value);
    this.missions.event(type, value);
    this.daily.event(type, value);
    if (['tricks', 'close', 'roofs', 'powerups', 'mystery', 'smash'].includes(type) && this.state === 'running') this.addCombo(type);
  }

  flowAt() { return this.boardAbility() === 'flow' ? 5 : FLOW_AT; }
  styleLevel() { return styleLevel(this.combo.count, this.flowAt()); }

  addCombo(why) {
    const c = this.combo;
    const before = this.styleLevel();
    c.count++;
    const lv = this.styleLevel();
    if (lv > before && lv < 4 && this.state === 'running') {
      // a new style level: its name, in its colour (NEON announces itself as FLOW)
      this.ui.styleUp(STYLE[lv].name, STYLE[lv].color);
      if (this.routeRun) this.routeProgress('style', lv);
      this.audio.play('lane');
      this.rumble([14, 0.35]);
    }
    c.timer = this.comboWindow();
    c.best = Math.max(c.best, c.count);
    if (c.count >= 2) this.ui.setCombo(c.count, 1, lv);
    this.daily.event('combo', c.count);
    this.missions.event('combo_run', c.count);
    if (c.count > (this.save.stats.bestCombo || 0)) this.save.stats.bestCombo = c.count;
    if (c.count >= this.flowAt() && !this.flow && this.state === 'running') this.setFlow(true);
    if (c.count % 5 === 0) this.audio.play('close');
  }

  endCombo(cashIn = true) {
    const c = this.combo;
    if (c.count >= 2 && cashIn) {
      const bonus = Math.round(Math.pow(Math.min(c.count, 30), 1.5) * 20 * this.multiplier());
      this.score += bonus;
      this.ui.popup(`STYLE x${c.count} +${bonus.toLocaleString()}`);
      this.audio.play('power');
    }
    c.count = 0; c.timer = 0;
    this.ui.setCombo(0, 0);
    if (this.flow) this.setFlow(false);
  }

  // FLOW ribbons: two thin bands of light (cyan and magenta) left in the air behind the runner's hips.
  // Each point stays where it was laid down while the world streams past, so they read as afterimages;
  // they fade out before they reach the camera.
  updateRibbons(dt, on) {
    if (!this.ribbons) {
      const N = 26;
      this.ribbons = [[0x3ff6ff, -1], [0xff4df0, 1]].map(([c, side]) => {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
        geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
        const idx = [];
        for (let j = 0; j < N - 1; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
        geo.setIndex(idx);
        const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
        mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 5;
        this.scene.add(mesh);
        return { mesh, geo, side, col: new THREE.Color(c), pts: [], N };
      });
    }
    this.ribbonK = damp(this.ribbonK || 0, on ? 1 : 0, on ? 6 : 3, dt);
    const p = this.p, k = this.ribbonK;
    for (const r of this.ribbons) {
      if (k < 0.01) { r.mesh.visible = false; r.pts.length = 0; continue; }
      r.mesh.visible = true;
      for (const q of r.pts) q.z += this.speed * dt;
      r.pts.unshift({ x: p.x + r.side * 0.34, y: p.y + 0.95 + Math.sin(this.time * 9 + r.side) * 0.07, z: 0.15 });
      if (r.pts.length > r.N) r.pts.length = r.N;
      const P = r.geo.attributes.position.array, C = r.geo.attributes.color.array;
      for (let j = 0; j < r.N; j++) {
        const q = r.pts[Math.min(j, r.pts.length - 1)];
        const t = j / (r.N - 1), w = 0.09 * (1 - t * 0.7);
        const f = k * Math.pow(1 - t, 1.4) * clamp(1 - q.z / 3.4, 0, 1) * (j < r.pts.length ? 1 : 0);
        P.set([q.x - w, q.y, q.z, q.x + w, q.y, q.z], j * 6);
        C.set([r.col.r * f, r.col.g * f, r.col.b * f, r.col.r * f, r.col.g * f, r.col.b * f], j * 6);
      }
      r.geo.attributes.position.needsUpdate = true; r.geo.attributes.color.needsUpdate = true;
    }
  }

  // FLOW: a long combo lights you up and doubles coins until the chain breaks
  setFlow(on) {
    this.flow = on;
    this.ui.setFlow(on);
    this.audio.setHype(on || !!this.frenzy);
    this.audio.setDrive(on || (this.boss && this.boss.active));
    if (on) {
      this.highlight('FLOW!', 2);
      this.save.stats.flows = (this.save.stats.flows || 0) + 1;
      this.track('flow', 1);
      this.audio.play('flow');
      this.ui.flash('#3ff6ff');
      this.ringFx(0x3ff6ff, 3, this.p.x, this.p.y + 1, 0.2);
      this.rumble([25, 0.4, 25, 0, 25, 0.6, 25, 0, 70, 0.9]); // FLOW kicks in: a rising triple pulse
    }
  }

  // time to keep a combo alive: 4s at first, down to 1.8s for a long chain (doubled on the Aurora board)
  comboWindow() {
    const base = Math.max(1.8, 4 - (this.combo ? this.combo.count : 0) * 0.09);
    return this.boardAbility() === 'combo' ? base * 2 : base;
  }

  comboMult() { return 1 + Math.min(this.combo.count, 10) * 0.1; }

  boardAbility() { return this.hover > 0 ? (this.board && this.board.ability) : null; }

  makeBestGate(text = '★ BEST ★', color = '#ffd21a') {
    const g = new THREE.Group();
    const [c, x] = (() => { const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; return [cv, cv.getContext('2d', { willReadFrequently: true })]; })();
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const barMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color), toneMapped: false });
    const lineMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.8, toneMapped: false });
    // redraw the sign for a new label (gates are reused between runs)
    g.userData.draw = (t, col) => {
      x.clearRect(0, 0, 512, 128);
      x.fillStyle = 'rgba(10,8,30,0.85)'; x.fillRect(0, 0, 512, 128);
      x.strokeStyle = col; x.lineWidth = 8; x.strokeRect(6, 6, 500, 116);
      x.font = `900 ${t.length > 12 ? 50 : 72}px "Arial Black", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = col; x.fillText(t, 256, 68);
      tex.needsUpdate = true;
      barMat.color.set(col); lineMat.color.set(col);
    };
    g.userData.draw(text, color);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
    sign.position.y = 8.2;
    g.add(sign);
    for (const sx of [-5.6, 5.6]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.18, 9, 0.18), barMat); p.position.set(sx, 4.5, 0); g.add(p); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.18, 0.18), barMat); beam.position.y = 9; g.add(beam);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 0.35), lineMat);
    line.rotation.x = -Math.PI / 2; line.position.y = 0.1; g.add(line);
    g.visible = false;
    return g;
  }

  // extra pacing gates for the Weekly Challenge goals and today's Daily Run best
  setupGoalGates() {
    if (!this.goalGates) {
      this.goalGates = [0, 1, 2].map(() => { const g = this.makeBestGate('GOAL', '#ffffff'); g.visible = false; this.scene.add(g); return { g, d: 0 }; });
    }
    for (const gg of this.goalGates) { gg.d = 0; gg.passed = false; gg.g.visible = false; }
    const list = [];
    if (this.mode === 'weekly' && this.challenge) {
      const w = weeklyState(this.save);
      WEEKLY_TIERS.forEach((t, i) => { if (i >= w.tiers) list.push({ d: t.m, text: `GOAL ${i + 1} · ${t.m >= 1000 ? t.m / 1000 + 'KM' : t.m + 'M'}`, color: this.challenge.color, toast: [`WEEKLY GOAL ${i + 1}!`, `+${t.reward} coins when the run ends`] }); });
    }
    if (this.mode === 'daily' && this.save.dailyRun.bestDist > 150 && Math.abs(this.save.dailyRun.bestDist - (this.bestAtStart || 0)) > 8) list.push({ d: this.save.dailyRun.bestDist, text: 'DAILY BEST', color: '#ff9d1a', toast: ['BEAT YOUR DAILY BEST!', 'Keep going!'] });
    list.slice(0, 3).forEach((it, i) => { const gg = this.goalGates[i]; Object.assign(gg, it); gg.g.userData.draw(it.text, it.color); });
  }

  updateGoalGates() {
    if (!this.goalGates) return;
    for (const gg of this.goalGates) {
      if (!gg.d) { gg.g.visible = false; continue; }
      const ahead = gg.d - this.dist;
      gg.g.visible = this.state !== 'menu' && ahead > -20 && ahead < 230;
      gg.g.position.z = -ahead;
      if (this.state === 'running' && !gg.passed && this.dist > gg.d) {
        gg.passed = true;
        this.audio.play('mission');
        this.ui.toast(gg.toast[0], gg.toast[1], 'level');
        this.vibrate(40);
      }
    }
  }

  updateBestGate() {
    this.updateGoalGates();
    const best = this.bestAtStart || 0;
    const ahead = best - this.dist;
    this.bestGate.visible = this.state !== 'menu' && best > 150 && ahead > -20 && ahead < 230;
    this.bestGate.position.z = -ahead;
    if (this.state === 'running' && !this.passedBest && best > 150 && this.dist > best) {
      this.passedBest = true;
      this.audio.play('mission');
      this.ui.toast('NEW DISTANCE RECORD!', 'Keep going!', 'level');
      this.rumble([50, 0.7, 50, 0, 50, 0.7, 50, 0, 160, 1]);
      for (let i = 0; i < 4; i++) this.particles.emit(this.p.x + (Math.random() - 0.5) * 6, 4 + Math.random() * 3, -3, [0xffd21a, 0xff4df0, 0x3ff6ff][i % 3], 10, 7, 0.6, 1.0);
    }
  }

  knockOver(o) {
    o.dead = true;
    for (const [, m] of o.parts) m.visible = false;
    const z = -(Math.max(o.front, this.dist) - this.dist) - 0.6;
    const b = o.base || 0;
    this.particles.emit(o.x, b + 0.8, z, 0xffcf8a, 10, 6, 0.55, 0.55);
    this.particles.emit(o.x, b + 0.3, z, 0xb8b0a0, 8, 3, 0.8, 0.6, { additive: false, up: 0.3, grav: 2 });
    this.audio.play('trip');
    this.ui.popup('TRIPPED!');
  }

  ringFx(color, size, x, y, z, flat = 0) {
    const r = this.rings[this.ri++ % this.rings.length];
    r.m.material.color.setHex(color);
    r.m.position.set(x, y, z);
    r.t = 0; r.size = size; r.flat = flat; // flat: lies on the ground (a shockwave), max opacity
    r.m.visible = true;
  }

  updateRings(dt) {
    for (const r of this.rings) {
      if (r.t >= 1) { r.m.visible = false; continue; }
      r.t = Math.min(1, r.t + dt / 0.45);
      const e = 1 - Math.pow(1 - r.t, 3);
      r.m.scale.setScalar(r.size * (0.3 + e * 1.4));
      r.m.material.opacity = (1 - r.t) * (r.flat ? r.flat * 0.75 : 0.5);
      if (r.flat) r.m.rotation.set(-Math.PI / 2, 0, 0); else r.m.lookAt(this.camera.position);
    }
  }

  // Parcel runs: a glowing parcel turns up in one district; carry it to the drop point two districts on.
  // A stumble or crash knocks it out of your hands (it lands further up the line); the tip grows with the
  // distance carried, and a clean delivery pays half again.
  parcelDistrict(d) {
    if (!['normal', 'daily', 'weekly'].includes(this.mode) || this.tut || (this.glitch && this.glitch.inVoid)) return;
    const P = this.parcel;
    if (P && P.state !== 'offered' && d.id === P.to.id && !P.atTarget) {
      P.atTarget = true; P.misses = 0;
      this.world.want = 'drop';
      this.setParcelHud();
      setTimeout(() => { if (this.parcel === P && this.state === 'running') this.ui.callout('DROP POINT AHEAD', P.to.color, 'Run into the locker'); }, 1800);
    } else if (!P && this.dist > 500 && this.time > (this.parcelCool || 0) && Math.random() < 0.55) {
      this.parcel = { state: 'offered', misses: 0 };
      this.world.want = 'parcel';
    }
  }

  takeParcel() {
    const P = this.parcel;
    if (!P) return;
    if (P.state === 'offered') {
      const to = districtAt(this.dist + 2 * SEG);
      Object.assign(P, { to: { id: to.id, name: to.name, color: to.color }, from: this.dist, drops: 0, atTarget: false });
      this.ui.callout('PARCEL!', '#3ff6ff', `Deliver it to ${to.name}`);
      this.save.stats.parcelsTaken = (this.save.stats.parcelsTaken || 0) + 1;
    } else this.ui.popup('GOT IT BACK!');
    P.state = 'carried'; P.misses = 0;
    this.audio.play('power');
    this.vibrate(20);
    this.showCarried(true);
    this.setParcelHud();
  }

  dropParcel() {
    const P = this.parcel;
    if (!P || P.state !== 'carried') return;
    P.state = 'dropped'; P.drops++; P.misses = 0;
    this.showCarried(false);
    this.world.want = 'parcel';
    this.ui.popup('PARCEL DROPPED!');
    this.setParcelHud();
  }

  deliverParcel(it) {
    const P = this.parcel;
    if (!P || P.state !== 'carried' || !P.atTarget) return;
    const carried = Math.max(0, this.dist - P.from);
    const clean = P.drops === 0;
    // the delivery chain: every parcel delivered in a row this run pays more (x1, x1.5, x2 ... x3)
    this.parcelChain = (this.parcelChain || 0) + 1;
    const chainK = Math.min(3, 1 + 0.5 * (this.parcelChain - 1));
    const tip = Math.round((120 + carried * 0.18 / TEMPO.distK) * (clean ? 1.5 : 1) * chainK / 10) * 10;
    this.save.coins += tip; this.runCoins += tip; this.coinsDirty = true;
    this.save.stats.parcels = (this.save.stats.parcels || 0) + 1;
    this.particles.emit(it.x, 1.4, -(it.d - this.dist), 0xffb347, 22, 7, 0.9, 0.7);
    this.ringFx(0xffb347, 2.2, it.x, 1.2, 0.25);
    this.audio.play('mission');
    this.rumble && this.rumble([30, 0.5, 40, 0, 60, 0.3]);
    this.highlight('DELIVERED!', 3);
    this.ui.callout(this.parcelChain > 1 ? `DELIVERY CHAIN x${chainK}` : 'DELIVERED!', '#ffb347', `+${tip.toLocaleString()} coins${clean ? ' · CLEAN HANDOFF' : ''}`);
    this.addXp(40 * this.parcelChain);
    this.track('parcels', 1);
    this.endParcel();
  }

  endParcel(lost = false) {
    if (lost) { this.ui.popup(this.parcelChain > 0 ? 'PARCEL LOST · CHAIN BROKEN' : 'PARCEL LOST'); this.parcelChain = 0; }
    this.parcel = null;
    this.parcelCool = this.time + 20;
    this.showCarried(false);
    this.ui.setParcel(null);
  }

  updateParcel() {
    const P = this.parcel, w = this.world;
    if (this.carried && this.rig) this.carried.visible = P.state === 'carried' && !this.rig.jet.visible;
    if (this.glitch && this.glitch.inVoid) return;
    const kind = P.state === 'carried' ? (P.atTarget ? 'drop' : null) : 'parcel';
    if (!kind || w.want) return;
    if (w.items.some((i) => i.kind === kind && !i.taken && i.d > this.dist - 3)) return;
    // the one we asked for went by: an offered parcel is simply gone, a dropped one or a drop point comes round again
    if (P.state === 'offered') { this.parcel = null; this.parcelCool = this.time + 10; return; }
    if (++P.misses > 2) { this.endParcel(true); return; }
    w.want = kind;
    if (kind === 'drop') this.ui.popup('MISSED THE DROP');
  }

  setParcelHud() {
    const P = this.parcel;
    if (!P || !P.to) { this.ui.setParcel(null); return; }
    const txt = P.state === 'dropped' ? 'PARCEL DROPPED · <b>GRAB IT AHEAD</b>' : P.atTarget ? `PARCEL · <b>DROP POINT AHEAD</b>` : `PARCEL → <b>${P.to.name}</b>`;
    this.ui.setParcel(txt, P.to.color);
  }

  // the parcel strapped to the runner's back (where the jetpack goes, so not while flying)
  showCarried(on) {
    const R = this.rig;
    if (!R || !R.jet) return;
    if (!this.carried) { this.carried = buildParcel(this.assets, false); this.carried.scale.setScalar(0.62); }
    if (this.carried.parent !== R.jet.parent) R.jet.parent.add(this.carried);
    this.carried.position.set(0, R.jet.position.y + 0.02, -0.36);
    this.carried.visible = on;
  }

  // District mastery: three medals per district, each earned within a single visit
  openVisit(id) {
    const ok = ['normal', 'daily', 'weekly'].includes(this.mode) && !this.tut && !(this.glitch && this.glitch.inVoid);
    this.visit = ok ? { id, coins: 0, moves: 0, clean: true } : null;
    // a contract for this district (endless runs): three goals; a gold one raises the multiplier here
    this.goldMult = ok && this.nextGold ? GOLD_MULT : 0;
    this.nextGold = false;
    if (ok) { this.visit.contract = makeContract(this.visitsRun || 0); this.visit.contract.gold = this.goldMult > 0; this.visitsRun = (this.visitsRun || 0) + 1; }
    this.showContract();
  }

  showContract() {
    const v = this.visit, c = v && v.contract;
    if (!c) { if (!this.routeRun) this.ui.setRouteHud(null); return; }
    const d = DISTRICTS.find((x) => x.id === v.id);
    this.ui.setRouteHud(c.goals.map((g) => ({ text: g.text, prog: g.prog, n: g.n, done: g.done, kind: g.ev === 'clean' ? 'clean' : g.ev })), { title: `${c.gold ? 'GOLD ' : ''}CONTRACT · ${d ? d.name.toUpperCase() : ''}${c.gold ? ` · +${GOLD_MULT}x` : ''}`, gold: c.gold });
  }

  contractTick(type, value) {
    const c = this.visit.contract, got = contractEvent(c, type, value);
    if (!got.length) { if (c.goals.some((g) => g.ev === type && !g.done)) this.showContract(); return; }
    for (const g of got) { this.save.coins += GOAL_COINS; this.coinsDirty = true; this.addXp(GOAL_XP); }
    this.audio.play('mission'); this.vibrate(25);
    this.ui.popup(contractDone(c) ? 'CONTRACT DONE! GOLD NEXT' : 'CONTRACT ✓');
    if (contractDone(c)) this.nextGold = true;
    this.showContract();
  }

  closeVisit(left) {
    const v = this.visit;
    this.visit = null;
    if (!v || !left) return;
    if (v.clean) this.award(v.id, 'clean');
    // crossing clean completes a contract's "no stumble" goal on the way out
    if (v.contract && v.clean) { const g = v.contract.goals.find((x) => x.ev === 'clean' && !x.done); if (g) { this.visit = v; this.contractTick('clean', 1); this.visit = null; } }
  }

  award(did, kind) {
    const s = this.save;
    s.medals = s.medals || {};
    const m = s.medals[did] = s.medals[did] || {};
    if (m[kind]) return;
    m[kind] = true;
    const d = DISTRICTS.find((x) => x.id === did);
    s.coins += MEDAL_REWARD;
    this.coinsDirty = true;
    this.audio.play('mission');
    this.ui.toast('DISTRICT MEDAL', `${d ? d.name : did} · ${MEDAL_NAMES[kind]} · +${MEDAL_REWARD}`, 'mission');
    if (m.clean && m.coins && m.style) {
      s.coins += MEDAL_MASTER;
      setTimeout(() => this.ui.toast('DISTRICT MASTERED', `${d ? d.name : did} · +${MEDAL_MASTER.toLocaleString()}`, 'mission'), 1600);
    }
  }

  stumble() {
    const p = this.p;
    if (this.visit) this.visit.clean = false;
    this.dropParcel();
    if (this.routeRun) this.routeRun.stumbles++;
    // Assist: one more stumble before the drone catches you (once per chase)
    if (p.chase > 0 && !this.introChase && this.save.settings.assistStumble && !this.graceUsed) { this.graceUsed = true; this.ui.popup('CLOSE ONE!'); }
    else if (p.chase > 0 && !this.introChase) { this.caughtTwice = true; this.crash('caught'); return; }
    this.introChase = false;
    this.faceEvent(3, 0.9);
    if (!this.tut) { this.ui.edgePulse('rgba(255,60,60,0.85)'); this.ui.popup('STUMBLE!'); this.jolt = Math.max(this.jolt || 0, 0.5); }
    this.anim.event('stumble');
    p.stumble = 0.6;
    p.chase = 8;
    this.speedPenalty = 0.7;
    this.shake = 0.35;
    this.rumble([60, 0.85, 30, 0, 50, 0.4]);
    this.audio.play('stumble');
    this.audio.play('drone');
    this.noStumbleFrom = this.dist;
    p.lastSec = null;
    if (this.tut) { p.chase = 0; this.introChase = false; } // no drone during lessons
    this.missions.resetStumble();
    this.dropStyle();
  }

  // a stumble costs one style level, not the whole chain
  dropStyle() {
    const c = this.combo, lv = this.styleLevel();
    if (lv <= 1) { this.endCombo(false); return; }
    c.count = Math.min(c.count, levelFloor(lv - 1));
    c.timer = this.comboWindow();
    if (this.flow && c.count < this.flowAt()) this.setFlow(false);
    this.ui.setCombo(c.count, 1, this.styleLevel());
    this.ui.popup(`${STYLE[lv].name} → ${STYLE[lv - 1].name}`);
  }

  // a move on the beat of the song: a small flash, and every second one adds to your style
  beatCheck(action) {
    const ph = this.audio.tracks && this.audio.tracks.active ? this.audio.beat() : null;
    if (ph == null) return;
    const off = Math.min(ph, 1 - ph);
    if (off > BEAT_WINDOW) return;
    const now = this.audio.ctx.currentTime; // one credit per beat at most
    if (now - (this._lastBeatT || -9) < 0.28) return;
    this._lastBeatT = now;
    this.beatHits = (this.beatHits || 0) + 1;
    this.ui.beatFlash();
    if (this.beatHits % 2 === 0) this.addCombo('beat');
  }

  onTrainActivate(o) {
    if (Math.abs(o.front - this.dist) < 110) this.audio.play(o.kind === 'train' ? 'train' : 'rattle');
  }

  // the Hover Deck's time left, as a glowing arc on the ground round the board (it shrinks as it runs out)
  deckArc(on, p) {
    if (!this.hoverArc) {
      const geo = new THREE.RingGeometry(0.78, 0.9, 48, 1, Math.PI / 2, Math.PI * 2);
      geo.rotateX(-Math.PI / 2);
      this.hoverArc = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x7af0ff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }));
      this.hoverArc.renderOrder = 2;
      this.scene.add(this.hoverArc);
    }
    const a = this.hoverArc;
    a.visible = on;
    if (!on) return;
    const f = clamp(this.hover / (this.hoverMax || 1), 0, 1);
    a.geometry.setDrawRange(0, Math.max(6, Math.round(48 * f) * 6));
    a.position.set(p.x, p.y + 0.06, 0);
    const low = f < 0.25;
    a.material.color.setHex(low ? 0xff5a7a : 0x7af0ff);
    a.material.opacity = low ? 0.55 + 0.4 * (Math.sin(this.time * 14) > 0 ? 1 : 0) : 0.85;
  }

  // ---------------- track toys (gimmicks.js places them) ----------------
  // an oncoming express thundering past in the next lane: you feel it go by
  trainRumble(prevD) {
    const p = this.p;
    if (this.pw.jetpack > 0 || this.headstart > 0) return;
    for (const o of this.world.obs) {
      if (o.kind !== 'train' || !o.moving || o.vt <= 0 || o.dead || o.rumbled) continue;
      if (o.front > this.dist + 0.5 || o.prevFront < prevD - 0.5) continue;
      const gap = Math.abs(o.x - p.x);
      if (gap < 0.5 || gap > 3.2) continue;
      o.rumbled = true;
      this.rumble([40, 0.25, 60, 0.45, 80, 0.3, 60, 0.15]);
    }
  }

  wallInput(dir) {
    const p = this.p;
    if (p.wall) { if (dir === -p.wall.side) this.wallKick(0.8); return true; }
    if (this.pw.jetpack > 0 || this.headstart > 0 || this.state !== 'running') return false;
    if (p.lane !== (dir < 0 ? 0 : 2) || p.grind) return false;
    const wall = this.world.gim.wallAt(dir, this.dist);
    if (!wall) return false;
    p.wall = { side: dir, g: wall, t: 0 };
    p.roll = 0; p.pound = false; p.vy = 0; p.grounded = true; p.air = 0; p.trick = null;
    this.audio.play('sling');
    this.vibrate(14);
    this.squash = -0.4;
    this.ui.popup('WALL RUN!');
    this.save.stats.wallruns = (this.save.stats.wallruns || 0) + 1;
    this.track('wallrun', 1);
    return true;
  }

  // running along the billboard: feet on the wall, sparks off the heels, a point every few metres
  wallStep(dt) {
    const p = this.p, w = p.wall;
    w.t += dt;
    const fx = w.side * (WALL_X - 0.05);
    p.x = damp(p.x, fx, 16, dt);
    p.y = damp(p.y, WALL_Y, 12, dt);
    p.vy = 0; p.grounded = true; p.air = 0; p.standH = 0;
    p.lx0 = p.x; p.lt = 1;
    if (Math.random() < 0.6) this.particles.emit(p.x - w.side * 0.15, p.y + 0.1, 0.3, Math.random() < 0.5 ? 0x3ff6ff : 0xffd27a, 2, 2.5, 0.22, 0.3, { vz: 4, up: 0.3 });
    w.pts = (w.pts || 0) + dt;
    if (w.pts > 0.5) { w.pts = 0; this.score += 20 * this.multiplier(); }
    if (this.dist > w.g.end - 3) this.wallKick(1.05);
  }

  // off the wall with a kick back into the outer lane (high enough to land on a train roof there)
  wallKick(power) {
    const p = this.p, w = p.wall;
    if (!w) return;
    this.endWall(true);
    p.lane = w.side < 0 ? 0 : 2; p.fromLane = p.lane;
    p.lx0 = p.x; p.lt = 0;
    p.grounded = false; p.vy = JUMP_V * power; p.air = 0; p.trickT = 0;
    p.trick = power > 0.9 ? 'spin' : 'tuck';
    p.airMoves = []; p.airCleared = false; p.takeoffObj = null;
    this.softFall = 0.25;
    p.invuln = Math.max(p.invuln, 0.35);
    this.audio.play('jump');
    const secs = w.t;
    if (secs > 0.6) {
      const bonus = Math.round(secs * 60) * 5 * this.multiplier();
      this.score += bonus;
      this.chargeAbility(CHARGE.move);
      this.ui.popup(`WALL RUN +${bonus.toLocaleString()}`);
    }
  }
  endWall(ok) { this.p.wall = null; if (!ok) this.p.grounded = false; }

  slapSwitch(g) {
    const p = this.p;
    const n = this.world.gim.coinShower(this.dist + 8, this.dist + 46);
    this.audio.play('cache'); this.audio.play('bell');
    this.hitStop(0.04, 0.2);
    this.rumble([18, 0.7, 40, 0, 30, 0.4]);
    this.fovKick = Math.max(this.fovKick, 0.4);
    for (let l = 0; l < 3; l++) this.particles.emit((l - 1) * 2.6, 7.5, -20, 0xffd21a, 14, 2, 0.5, 1.2, { up: -0.6, grav: 9, jz: 30, jx: 2 });
    this.particles.emit(p.x, p.y + 2.6, -0.3, 0xffd21a, 12, 5, 0.5, 0.4);
    const bonus = 100 * this.multiplier();
    this.score += bonus;
    this.ui.popup(`SLAP! COIN SHOWER +${n}`);
    this.save.stats.slaps = (this.save.stats.slaps || 0) + 1;
    this.track('slap', 1);
  }

  // bounce off a delivery drone's pad, aimed so you come down on the next one
  droneBounce(g, o, next) {
    const p = this.p;
    const h = o.padY ?? GIM.DRONE_TOP;
    p.y = h; p.grounded = false; p.pound = false; p.roll = 0; p.air = 0; p.trickT = 0; p.airCleared = true;
    p.airMoves = []; p.takeoffObj = null; p.sideDir = 0;
    const spd = Math.max(this.speed, 6);
    if (next) {
      // the arc that comes down on the next pad: its height, when you get there
      const T = clamp((next.front - this.dist) / spd, 0.45, 1.3);
      const dh = (next.padY ?? GIM.DRONE_TOP) - h;
      p.vy = clamp((dh + (G * T * T) / 2) / T, JUMP_V * 0.5, JUMP_V * 1.5);
      // and over to its lane
      if (next.lane != null && next.lane !== p.lane) this.changeLane(next.lane > p.lane ? 1 : -1);
    } else p.vy = JUMP_V * 1.2;
    p.trick = g.n % 2 ? 'flip' : 'spin';
    this.squash = -0.7;
    this.audio.play('sling');
    this.rumble([16, 0.35 + g.n * 0.12, 20, 0]);
    const z = -(o.front - this.dist);
    this.particles.emit(o.x, h, z, 0x3ff6ff, 10, 4, 0.4, 0.4);
    const bonus = 75 * g.n * this.multiplier();
    this.score += bonus;
    this.chargeAbility(CHARGE.close);
    this.ui.popup(g.n >= g.drones.length ? `DRONE CHAIN! +${bonus.toLocaleString()}` : `BOUNCE ×${g.n} +${bonus.toLocaleString()}`);
    if (g.n >= g.drones.length) { this.ui.flash('#3ff6ff'); this.track('dronechain', 1); }
    this.save.stats.bounces = (this.save.stats.bounces || 0) + 1;
  }

  iceHop(g) {
    const bonus = 60 * g.hops * this.multiplier();
    this.score += bonus;
    this.ui.popup(`ICE HOP ×${g.hops} +${bonus.toLocaleString()}`);
    this.vibrate(8);
  }
  iceChainDone(g) {
    const bonus = 500 * this.multiplier();
    this.score += bonus;
    this.chargeAbility(CHARGE.move);
    this.ui.popup(`ICE DANCER +${bonus.toLocaleString()}`);
    this.audio.play('star');
    this.rumble([20, 0.5, 30, 0, 60, 0.8]);
    this.track('icechain', 1);
  }

  // a holo-glass gate bursting into shards: a short freeze, a jolt and a tap in the hand
  shatterGlass(o) {
    o.dead = true;
    for (const [, m] of o.parts) m.visible = false;
    const z = -Math.max(0, o.front - this.dist);
    this.particles.emit(o.x, o.base + 2.0, z - 0.3, 0x7ff6ff, 26, 8, 0.5, 0.75, { vz: 7 });
    this.particles.emit(o.x, o.base + 1.8, z - 0.3, 0xffffff, 12, 6, 0.32, 0.5, { vz: 6 });
    this.audio.play('shieldBreak');
    this.hitStop(0.045, 0.15);
    this.shake = Math.max(this.shake || 0, 0.18);
    this.vibrate(22);
    const bonus = 150 * this.multiplier();
    this.score += bonus;
    this.chargeAbility(CHARGE.close);
    this.ui.popup(`GLASS SMASH +${bonus.toLocaleString()}`);
    this.save.stats.smashes++;
    this.track('smash', 1);
  }

  smash(o, color = 0x3fc6ff) {
    o.dead = true;
    for (const [, m] of o.parts) m.visible = false;
    const z = -(Math.max(o.front, this.dist) - this.dist);
    this.particles.emit(o.x, 1.5, z - 0.5, color, 18, 9, 0.9, 0.7);
    this.particles.emit(o.x, 1.2, z - 0.5, 0xffffff, 8, 6, 0.5, 0.5);
    this.audio.play('shieldBreak');
    this.hitStop(0.07, 0.15);
    this.shake = 0.3;
    this.rumble([45, 1, 60, 0.3]);
    this.save.stats.smashes++;
    this.track('smash', 1);
  }

  // ---------------- main loop ----------------
  // frame-rate cap: 30 / 60 / 0 (the display's own rate). Battery saver always means 30.
  get fpsCap() { const st = this.save.settings; return st.batterySaver ? 30 : (st.fpsCap ?? 60); }
  // what the frame rate is judged against when tuning quality
  get fpsTarget() { const c = this.effectiveCap; return c ? Math.min(c, 60) : 60; }

  // The cap actually used: the nearest whole divisor of the screen's refresh rate, so every frame
  // lasts the same number of vsyncs (a 60 cap on a 90 Hz screen would alternate 1 and 2 vsyncs and
  // judder; it becomes 45). Until the refresh rate is known, the cap is used as is.
  get effectiveCap() {
    const c = this.fpsCap, hz = this.refreshHz;
    if (!c || !hz) return c;
    return hz / Math.max(1, Math.round(hz / c));
  }

  // measure the display's refresh rate from requestAnimationFrame intervals (the fast end of the
  // distribution, so slow frames don't drag it down), snapped to common panel rates
  measureRefresh(now) {
    const iv = now - (this.lastRaf || now);
    this.lastRaf = now;
    if (iv <= 0 || iv > 50) return;
    const r = this.rafRing || (this.rafRing = []);
    r.push(iv);
    if (r.length < 90) return;
    const sorted = r.slice().sort((a, b) => a - b);
    const hz = 1000 / sorted[Math.floor(sorted.length * 0.15)];
    r.length = 0;
    const rates = [30, 50, 60, 72, 90, 100, 120, 144, 165];
    let best = 60;
    for (const x of rates) if (Math.abs(x - hz) < Math.abs(best - hz)) best = x;
    if (Math.abs(best - hz) / best < 0.1) this.refreshHz = best;
  }

  setDprScale(k) {
    k = Math.round(Math.max(0.75, Math.min(1, k)) * 100) / 100;
    if (k === this.dprScale) return;
    this.dprScale = k;
    this.resize();
  }

  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    this.measureRefresh(now);
    const cap = this.fpsCap;
    if (cap && this.refreshHz) {
      // draw on every n-th vsync: even frame pacing
      const n = Math.max(1, Math.round(this.refreshHz / cap));
      this.vsync = ((this.vsync || 0) + 1) % n;
      if (this.vsync !== 0) return;
    } else if (cap) {
      const iv = 1000 / cap, el = now - this.lastDraw;
      if (el < iv - 2) return; // not time for a new frame yet
      this.lastDraw = el > iv * 2 ? now : this.lastDraw + iv;
    }
    // Nothing to draw: a full-screen menu panel covers the city (the canvas keeps showing the
    // last frame), or the GL context is gone. Keep the music fed and the clock fresh, and stop.
    const covered = this.state === 'menu' && this.ui.panelOpen && this.ui.panelOpen !== 'chars';
    if (covered || this.contextLost) {
      this.audio.schedule();
      if (this.contextLost || this.coveredDrawn) { this.last = now; return; }
      this.coveredDrawn = true; // one last frame so the backdrop is up to date, then stop
    } else this.coveredDrawn = false;
    this.frameStart = performance.now();
    let raw = (now - this.last) / 1000;
    const rawIn = raw; // the real gap, for the play log's hitch count
    // smooth out uneven frame timing (common in WebView) so motion doesn't stutter
    if (raw > 0.25) raw = 1 / 60;
    // median of the last 5 frame times, without allocating
    const ring = this.dtRing || (this.dtRing = new Float32Array(5).fill(1 / 60));
    ring[(this.dtI = ((this.dtI || 0) + 1) % 5)] = raw;
    let below = 0, med = raw;
    for (let i = 0; i < 5; i++) {
      below = 0;
      for (let j = 0; j < 5; j++) if (ring[j] < ring[i] || (ring[j] === ring[i] && j < i)) below++;
      if (below === 2) { med = ring[i]; break; }
    }
    let dt = med * 0.6 + raw * 0.4;
    this.last = now;
    if (dt > 0.1) dt = 0.1;
    if (dt <= 0) return;
    this.time += dt;
    this.trackFps(dt);
    this.audio.schedule(); // keep the music fed from the render loop too
    this.audio.setStyle(this.state === 'running' ? this.styleLevel() : -1);

    if (!this.photo) {
      if (this.state === 'running') {
        const slow = this.pw.slowmo > 0;
        let sdt = slow ? dt * 0.6 : dt;
        if (this.hs && this.hs.t > 0) { this.hs.t -= dt; sdt *= this.hs.scale; }
        if (this.tut) sdt *= this.tut.timeScale();
        this.runFrame(sdt);
        if (this.state === 'running') this.boss.update(sdt);
        if (slow && this.pw.slowmo > 0) this.pw.slowmo = Math.max(0.0001, this.pw.slowmo - (dt - sdt));
      } else if (this.state === 'intro') this.updateIntro(dt);
      else if (this.state === 'dying') this.updateDying(dt);
      else if (this.state === 'countdown') {
        this.countdown -= dt;
        this.ui.countdown(Math.ceil(this.countdown));
        if (this.countdown <= 0) {
          this.state = 'running';
          this.ui.countdown(0);
          this.audio.setMusicLevel(1);
          if (this.pw.jetpack > 0 || this.headstart > 0) this.audio.jet(true);
          if (this.revives > 0 && this.save.hover > 0 && this.hover <= 0) this.ui.nudgeHover(true);
        }
      }
      this.slowFx = damp(this.slowFx || 0, this.state === 'running' && this.pw.slowmo > 0 ? 1 : 0, 6, dt);
      this.ui.setSlowFx(this.slowFx);
      this.audio.setSlow(this.slowFx);
      if (this.state === 'menu') {
        this.world.update(dt, this.dist, 16, false);
        this.city.update(dt, this.dist, 0);
      }
      this.animate(dt);
      this.updateDrone(dt);
      this.updateKillGlow(dt);
      this.transit.update(dt);
      this.menuTrain.update(dt);
      this.updateMusicSlot(dt);
      this.particles.update(dt, this.camera);
      this.updateRings(dt);
      this.showcase.update(dt, this.state === 'menu' && this.menuView === 'chars' && !this.previewDeck, this.rig.root.position, this.spec.glow ?? 0x3ff6ff, this.time);
      // close up in the menus the glowing parts (Zip's visor) bloom into a white bar: dim them there
      if (this.glowRoot !== this.rig.root) {
        this.glowRoot = this.rig.root; this.glowMats = [];
        this.rig.root.traverse((o) => { const m = o.material; if (m && m.userData && m.userData.glowK && !this.glowMats.includes(m)) { m.userData.glowBase ??= m.userData.glowK.value; this.glowMats.push(m); } });
      }
      // in a run the glow tells you the signature ability is charging: brighter as it fills, pulsing when ready
      const ch = this.abil ? this.abil.charge || 0 : 0;
      const gk = this.state === 'menu' ? (this.menuView === 'chars' ? 0.42 : 0.55)
        : this.state === 'running' ? (ch >= 100 && !(this.abil.t > 0) ? 1.35 + 0.3 * Math.sin(this.time * 7) : 0.85 + ch / 100 * 0.35) : 1;
      for (const m of this.glowMats) m.userData.glowK.value = m.userData.glowBase * gk;
      // the rim light takes on the district's colour in a run, and burns brighter in FLOW
      const runLike = this.state === 'running' || this.state === 'intro' || this.state === 'paused';
      const rc = this._rimCool || (this._rimCool = new THREE.Color(0.55, 0.78, 1.0));
      const rt = this._rimT || (this._rimT = new THREE.Color());
      rt.copy(rc);
      if (runLike && this.city.district) rt.lerp((this._rimD || (this._rimD = new THREE.Color())).set(this.city.district.color), 0.55);
      if (this.flow) rt.lerp(this._rimF || (this._rimF = new THREE.Color(0x7ff8ff)), 0.5);
      RIM.col.value.lerp(rt, Math.min(1, dt * 3));
      RIM.k.value += ((runLike ? (this.flow ? 1.0 : 0.62) : 0.5) - RIM.k.value) * Math.min(1, dt * 3);
    }
    this.gradeT = (this.gradeT || 0) - dt;
    if (this.gradeT <= 0) {
      this.gradeT = 0.5;
      const night = this.city.night, elev = this.city.elev ?? 0.7;
      const warm = clamp(1 - Math.abs(elev - 0.15) * 4, 0, 1) * (1 - night) * (1 - this.city.tunnelFactor);
      this.ui.setGrade(warm, night * (1 - this.city.tunnelFactor) * 0.8);
      this.audio.setTunnel(this.state === 'running' ? this.city.tunnelFactor : 0);
    }
    // speed lines whenever it should feel fast: boosts, top speed, a FLOW chain, a signature ability running
    const fast = this.state === 'running' && (this.pw.turbo > 0 || this.headstart > 0 || this.pw.jetpack > 0 || this.flow || this.abil.t > 0 || this.speed > (TEMPO.tight ? 20 : 27)) ? 1 : 0;
    this.speedLines.update(dt, this.speed, fast, this.p.x, this.p.y);
    // up on the skyways: 0 on the track, ~0.2 on a first-level deck, 1 on the cloud run's top walkways
    const inRun = this.state === 'running' || this.state === 'dying';
    const skyFloor = inRun && !this.glitch.inVoid ? (this.camFloor || 0) : 0;
    const alt = clamp((skyFloor - 3) / 17, 0, 1);
    this.skyFeel.update(dt, alt, this.p.x, skyFloor, this.state === 'running' ? this.speed : 0, this.reducedMotion());
    this.audio.setAltitude(this.state === 'running' ? this.skyFeel.alt : 0);
    this.ambience.skyAlt = skyFloor;
    this.glitch.update(dt);
    this.updateCamera(dt);
    this.rainSplashes(dt);
    const c = this.city;
    if (!this.glitch.inVoid) this.ambience.update(dt, {
      speed: this.speed, district: c.district.id, night: c.night, tunnel: c.tunnelFactor, wet: c.wet || 0,
      camera: this.camera, sunDir: c.skyU.sunDir.value, playing: this.state === 'running', playerX: this.p.x,
      coins: this.world.coins, dist: this.dist,
    });
    this.ambience.batch.update(this.camera);
    this.city.spriteBatch.update(this.camera);
    const tDraw = performance.now();
    this.renderFrame(dt);
    if (this.hlWant && this.time >= this.hlWant.at) this.grabHighlight();
    if ((this.frames & 7) === 0) paintBackdrop(this.renderer.domElement); // tablets: blurred side panels
    // timing for the on-screen performance readout (game logic vs drawing), averaged over half a second
    const tEnd = performance.now();
    const pf = this.perf || (this.perf = { logic: 0, draw: 0, n: 0, t: 0, out: null });
    pf.logic += tDraw - this.frameStart; pf.draw += tEnd - tDraw; pf.n++; pf.t += dt;
    if (this.state === 'running') playlog.frameTime(tEnd - this.frameStart, rawIn, this.city.district ? this.city.district.id : '');
    if (pf.t >= 0.5) {
      const info = this.renderer.info.render;
      pf.out = { logic: pf.logic / pf.n, draw: pf.draw / pf.n, calls: info.calls, tris: info.triangles };
      pf.logic = pf.draw = pf.n = pf.t = 0;
    }
  }

  openPhoto() {
    if (!this.photoMode) this.photoMode = new PhotoMode(this);
    this.photoMode.open();
  }

  renderFrame(dt = 1 / 60) {
    if (this.useComposer) this.activeComposer.render(dt);
    else if (this.glitch.pass.enabled) { const [w, h] = viewSize(); this.glitch.composerFor(this.renderer, w, h, this.renderer.getPixelRatio(), this.canBloom).render(dt); }
    else this.renderer.render(this.scene, this.camera);
  }

  upgradeQuality() {
    this.wantUpgrade = false;
    const st = this.save.settings;
    if (st.quality !== 'auto' || st.batterySaver || this.level <= Math.max(this.minLevel, st.autoCap ?? 0)) return;
    st.autoLevel = this.level - 1;
    writeSave(this.save);
    this.arm(this.level - 1); // if the richer level crashes the app, the next launch steps back down
    this.applyLevel(this.level - 1);
  }

  trackFps(dt) {
    // quick reading for the on-screen counter, refreshed twice a second
    this.fdA = (this.fdA || 0) + dt; this.fdN = (this.fdN || 0) + 1;
    if (this.fdA >= 0.5) { this.fpsShow = this.fdN / this.fdA; this.fdA = 0; this.fdN = 0; }
    this.fpsAcc += dt; this.fpsN++;
    this.frames = (this.frames || 0) + 1;
    if (this.fpsAcc < 2.5) return;
    const fps = this.fpsN / this.fpsAcc;
    this.fpsAcc = 0; this.fpsN = 0;
    this.fps = fps;
    const st = this.save.settings;
    if (st.quality !== 'auto' || st.batterySaver || (this.state !== 'running' && this.state !== 'menu')) return;
    // right after a run starts or a district changes, shaders compile and textures upload: a hitch
    // there says nothing about how the phone copes
    if (this.time < (this.fpsGrace || 0)) { this.lowFps = 0; this.highFps = 0; return; }
    const target = this.fpsTarget, running = this.state === 'running';
    if (fps < target * 0.85) {
      this.highFps = 0;
      // first answer: a slightly lower resolution, a step at a time
      if (this.dprScale > 0.75) { this.setDprScale(this.dprScale - 0.1); return; }
      // still struggling at 75% resolution for three windows in a row (during runs only): step the level down
      if (fps < target * 0.67 && running && ++this.lowFps >= 3 && this.level < 3) {
        this.lowFps = 0;
        this.wantUpgrade = false;
        st.autoCap = this.level + 1; // don't climb back above it until a few clean runs (see endRun)
        st.autoLevel = this.level + 1;
        st.cleanRuns = 0;
        this.downgradedThisRun = true;
        this.dprScale = 1;
        this.applyLevel(this.level + 1);
        writeSave(this.save);
      } else if (fps >= target * 0.67) this.lowFps = 0;
    } else if (fps > target * 0.92) {
      this.lowFps = 0;
      if (this.dprScale < 1) { this.setDprScale(this.dprScale + 0.05); return; }
      const best = Math.max(this.minLevel, st.autoCap ?? 0);
      // only step quality *up* between runs: the shader rebuild would cause a hitch mid-run,
      // so during a run we just remember it and apply it on the way back to the menu
      if (++this.highFps >= 4 && this.level > best) {
        this.highFps = 0;
        if (this.state === 'menu') this.upgradeQuality();
        else this.wantUpgrade = true;
      }
    } else { this.lowFps = 0; this.highFps = 0; }
  }

  // the auto-quality cap isn't forever: three smooth runs of 45s+ in a row allow one level better
  relaxQualityCap() {
    const st = this.save.settings;
    if (st.quality !== 'auto' || !(st.autoCap > 0) || this.downgradedThisRun || this.runTime < 45) return;
    st.cleanRuns = (st.cleanRuns || 0) + 1;
    if (st.cleanRuns >= 3) { st.autoCap = Math.max(0, st.autoCap - 1); st.cleanRuns = 0; }
  }

  updateRun(dt) {
    const p = this.p;
    this.runTime += dt;
    this.lastDt = dt;
    // the RAIL LAUNCH / BOOST offer goes after a few seconds, or with your first dodge
    if (this.runTime > 3.2 && this.boostWindow) this.closeBoosts();
    // Assist: a lower top speed (the opening pace stays the same; only the later, fastest part is capped)
    const topK = Math.min(1, Math.max(0.8, this.save.settings.assistSpeed || 1));
    let base = this.tut ? (TEMPO.tight ? 13 : 15) : Math.min(plannedSpeed(this.dist + this.world.spOff), (TEMPO.tight ? 28 : 42) * topK);
    // a Pulse Section holds the pace steady, so its rows keep arriving on the bar lines
    if (this.pulse) base = this.pulse.v / (this.mods.speed || 1);
    // announce each new speed level
    const LV = speedLevels();
    while (this.speedLv < LV.length && this.dist + this.world.spOff >= LV[this.speedLv]) {
      this.speedLv++;
      if (this.dist > 5) this.speedUp();
    }
    this.speedPenalty = Math.max(0, this.speedPenalty - dt);
    let boost = 1;
    if (this.pw.turbo > 0) boost = 1.7;
    if (this.headstart > 0) boost = 3.2;
    // coming out of the intro the runner sprints up to speed over a moment
    if (this.introRamp < 1) this.introRamp = Math.min(1, this.introRamp + dt / 0.8);
    const ramp = this.introRamp < 1 ? 0.25 + 0.75 * this.introRamp * this.introRamp * (3 - 2 * this.introRamp) : 1;
    if (this.rush > 0) this.rush = Math.max(0, this.rush - dt);
    const rushK = this.rush > 0 && boost === 1 ? 1 + 0.3 * Math.min(1, this.rush / 0.4) : 1; // eases off at the end (and doesn't stack on Turbo)
    this.speed = base * (1 - this.speedPenalty * 0.25) * boost * ramp * (this.mods.speed || 1) * rushK;
    if (this.visit && this.glitch && this.glitch.inVoid) this.visit = null; // the void doesn't count toward a district
    if (this.parcel) this.updateParcel();
    if (this.tagOffer && (this.runTime > this.tagOffer.until || this.abil.t > 0)) { this.tagOffer = null; this.ui.setTag(null); }
    this.pulseCheck(boost === 1 && ramp === 1 && rushK === 1 && this.speedPenalty === 0);
    const prevD = this.dist, prevX = p.x;
    this.dist += this.speed * dt;
    const mult = this.multiplier() * (this.pw.x2 > 0 || this.boardAbility() === 'score' ? 2 : 1) * (this.rush > 0 ? 2 : 1);
    this.score += (base / TEMPO.distK) * dt * mult * 0.5 * (boost > 1 ? 1.5 : 1) * this.comboMult(); // per second, not per metre: the tight tempo scores like the classic one
    if (this.combo.timer > 0) {
      if (this.abil.freeze <= 0) this.combo.timer -= dt;
      this.comboDirty = true;
      if (this.combo.timer <= 0) this.endCombo(true);
    }
    this.updateBestGate();
    const fr = this.world.inFrenzy(this.dist);
    if (fr !== !!this.frenzy) {
      this.frenzy = fr;
      this.ui.setFrenzy(fr);
      this.audio.setHype(fr || !!this.flow);
      if (fr) { this.save.stats.frenzies = (this.save.stats.frenzies || 0) + 1; this.ui.popup('COIN FRENZY!'); this.ui.flash('#ffd21a'); this.audio.play('mission'); this.rumble([20, 0.5, 30, 0, 20, 0.5, 30, 0, 20, 0.5, 30, 0, 20, 0.5]); this.track('frenzy', 1); }
      else this.ui.popup('FRENZY OVER');
    }

    // ground powers (Overclock / turbo, the hover board) are banked while a jetpack or Rail Launch carries
    // you over everything: they pick up again where they left off once you touch down
    const aloft = this.pw.jetpack > 0 || this.headstart > 0;
    this.aloft = aloft;
    for (const k in this.pw) {
      if (this.pw[k] > 0) {
        if (aloft && k === 'turbo') continue;
        this.pw[k] -= dt;
        if (this.pw[k] <= 0) {
          this.pw[k] = 0;
          this.audio.play('powerEnd');
          if (k === 'jetpack') { p.invuln = Math.max(p.invuln, 1.6); if (this.headstart <= 0) this.audio.jet(false); p.vy = 0; p.grounded = false; this.softFall = 0.35; }
          if (k === 'turbo') p.invuln = Math.max(p.invuln, 0.8);
        }
      }
    }
    if (this.headstart > 0) {
      this.headstart -= dt;
      if (this.headstart <= 0) { this.headstart = 0; if (this.pw.jetpack <= 0) this.audio.jet(false); p.vy = 0; p.grounded = false; this.softFall = 0.35; this.audio.play('powerEnd'); }
    }
    if (this.hover > 0 && !aloft) {
      this.hover -= dt;
      if (this.hover <= 0) { this.hover = 0; this.ui.setHover(this.save.hover, false); this.audio.play('powerEnd'); }
    }
    this.tickAbility(dt);
    p.invuln = Math.max(0, p.invuln - dt);
    if (this.reviveSmash > 0) { this.reviveSmash -= dt; p.invuln = Math.max(p.invuln, Math.min(this.reviveSmash, 0.1)); }
    p.chase = Math.max(0, p.chase - dt);
    if (p.chase <= 0) { this.introChase = false; this.graceUsed = false; }
    p.stumble = Math.max(0, p.stumble - dt);
    if (this.vaultT > 0) this.vaultT -= dt;
    p.jumpBuf = Math.max(0, p.jumpBuf - dt);
    p.rollBuf = Math.max(0, p.rollBuf - dt);

    const tx = laneX(p.lane);
    if (p.wall) { /* wallStep places you on the wall */ }
    else if (p.lt < 1) {
      // lane switches get snappier as the game speeds up, so it stays controllable
      const laneT = LANE_TIME * clamp(24 / Math.max(this.speed, 1), 0.72, 1);
      p.lt = Math.min(1, p.lt + dt / (laneT * (this.pw.turbo > 0 ? 0.8 : 1) * (this.boardAbility() === 'lane' ? 0.7 : 1)));
      p.x = p.lx0 + (tx - p.lx0) * laneEase(p.lt);
    } else p.x = tx;
    p.vx = (p.x - prevX) / dt;

    const flying = this.pw.jetpack > 0 || this.headstart > 0;
    if (p.roll > 0) {
      p.roll -= dt;
      if (p.roll <= 0 && p.rollBuf > 0) p.roll = ROLL_T;
    }
    if (p.wall) this.wallStep(dt);
    else if (flying) {
      p.y = damp(p.y, this.jetY(this.dist), 4, dt);
      p.vy = 0;
      p.grounded = false;
    } else {
      const support = this.world.supportAt(p.x, this.dist, p.y);
      // stick to a downhill slope (a ramp off a skyway) instead of bouncing down it in tiny falls
      if (p.grounded && p.vy <= 0 && p.y > support && p.y - support < 0.35) p.y = support;
      if (p.y > support + 0.01 || p.vy > 0) {
        if (this.softFall > 0) this.softFall -= dt;
        p.vy -= G * (this.mods.grav || 1) * (this.abil.kind === 'glide' ? 0.55 : 1) * dt * (p.vy < 0 ? 1.12 : 1) * (this.softFall > 0 ? 0.65 : 1);
        p.y += p.vy * dt;
        p.air += dt;
        p.trickT += dt;
        p.grounded = false;
        p.coyote = Math.max(0, (p.coyote || 0) - dt);
        // skyway decks are solid from below: rising into one bumps your head
        if (p.vy > 0 && !p.netLift) {
          const head = p.roll > 0 ? ROLL_H : STAND_H;
          const deck = this.world.ceilingAt(p.x, this.dist, p.y - p.vy * dt + head);
          if (p.y + head > deck) {
            p.y = deck - head; p.vy = -1;
            this.shake = Math.max(this.shake, 0.1); this.audio.play('land'); this.vibrate(15);
          }
        }
        // tunnels have a roof: a big jump (Spring Boots off a train roof) bumps its head instead of passing through
        const ceil = tunnelCeiling(this.dist, p.x);
        if (p.y > ceil) {
          p.y = ceil;
          if (p.vy > 0) { p.vy = -1; this.shake = Math.max(this.shake, 0.12); this.audio.play('land'); }
        }
        if (p.y <= support) this.land(support);
      } else {
        p.y = support;
        p.vy = 0;
        // a trampoline net bounces you whichever way you got onto it
        if (this.world.lastSupport && this.world.lastSupport.net) p.grounded = false;
        if (!p.grounded) this.land(support);
        if (p.vy <= 0) {
          p.grounded = true;
          p.standH = support;
          if (support > SKY_H + 9) this.tipOnce('cloud');
        }
      }
      p.onRoof = p.grounded && p.y > TRAIN_H - 0.2;
      if (p.grounded) { p.coyote = 0.1; p.coyoteObj = p.onRoof ? this.world.lastSupport : null; }
      if (p.grounded && p.jumpBuf > 0) { p.jumpBuf = 0; this.jump(); }
    }
    if (!p.grounded && !flying && !p.airCleared) {
      for (const o of this.world.obs) {
        if (o.dead || o.kind === 'ramp' || o.kind === 'rail' || o.kind === 'sky' || o.kind === 'island' || Math.abs(o.x - p.x) > 1.4) continue;
        if (prevD < o.front && this.dist >= o.front) {
          p.airCleared = true;
          // skimming a barrier: a hand-plant speed vault over it
          if (o.kind === 'low' && p.y < LOW_H + (o.base || 0) + 0.8 && p.trick !== 'flip' && p.trick !== 'side') {
            this.vaultT = 0.4; p.trick = 'vault';
            this.score += 40 * this.multiplier();
            this.particles.emit(o.x, LOW_H + (o.base || 0), 0.2, 0xffffff, 6, 2, 0.3, 0.3, { additive: false, grav: 4 });
          }
          break;
        }
      }
    }
    // steam vents and rush pads in your lane
    for (const f of this.world.feats) {
      if (p.wall) break;
      if (f.kind === 'hatch') { if (!f.used && f.d > this.dist && f.d - this.dist < 45) this.tipOnce('hatch'); continue; }
      // forgiving: in the lane or switching into it, and a vent's steam catches low hops too
      if (f.used || (p.lane !== f.lane && Math.abs(f.x - p.x) > 1.3)) continue;
      if (prevD > f.d + 1.2 || this.dist < f.d - 1.0) continue;
      const fy = f.y || 0; // vents can sit up on a skyway deck
      if (f.kind === 'vent' && p.y < fy + 2.4 && p.y > fy - 0.6 && !flying && p.vy < 12) { f.used = true; this.ventLaunch(f); }
      else if (f.kind === 'pad' && p.y < fy + 0.6 && p.y > fy - 0.6 && !flying) { f.used = true; this.rushPad(); }
    }
    this.updateGrind(dt, flying || !!p.wall);
    this.world.gim.update(this, dt, prevD);
    this.trainRumble(prevD);
    if (this.tut) this.tut.update(dt);
    if (p.lastSec && this.dist > p.lastSec.front + p.lastSec.len + 0.4) {
      if (!p.lastSec.dead && this.world.obs.includes(p.lastSec)) { this.doMove('lastsec'); this.buzz([12, 55, 12]); }
      p.lastSec = null;
    }
    // move tips wait for a calm moment on the ground: never mid-jetpack, launch or jump
    if (this.runTime > this.tipAt && this.p.y < 0.6 && !this.pw.jetpack && !(this.headstart > 0) && !this.boss.active) { this.tipAt = 1e9; this.moveTip(); }
    if (this.bannerD && this.dist >= this.bannerAt) { const d = this.bannerD; this.bannerD = null; this.ui.district(d.name, d.color, d.id); }
    if (!this.tut && this.runTime > 14 && this.save.hover > 0 && this.hover <= 0) this.tipOnce('hover');

    // holo-glass gates burst when you roll through them, or run into them in FLOW or on a Turbo
    if (!flying) for (const o of this.world.obs) {
      if (!o.glass || o.dead) continue;
      const a = o.front - this.dist;
      if (a < 60 && a > 30 && this.runTime > 6) this.tipOnce('glass');
      if (a < 0.9 && a > -1.2 && Math.abs(o.x - p.x) < 1.1 && p.y < o.base + 1.4 && (p.roll > 0 || this.flow || this.pw.turbo > 0)) this.shatterGlass(o);
    }
    // collisions
    const h = p.roll > 0 ? ROLL_H : STAND_H;
    // a late duck: an overhead bar that only just caught you gives you a split second to roll. Roll in
    // time and you scrape under with a stumble; don't, and it's a crash as before.
    if (p.graceObj) {
      p.graceT -= dt;
      if (p.roll > 0 || this.pw.shield > 0 || this.hover > 0 || p.invuln > 0) { p.graceObj = null; this.ui.popup('JUST MADE IT'); this.stumble(); }
      else if (p.graceT <= 0) { const o = p.graceObj; p.graceObj = null; this.crash('hit', o); return; }
    }
    if (!flying && !p.wall) {
      if (this.pw.turbo > 0) {
        let hit, guard = 0;
        while ((hit = this.world.collide(p.x, this.dist, p.y, h, prevD, prevX)) && guard++ < 4) {
          if (hit.o.corrupt) { this.glitch.phase(hit.o); break; }
          this.smash(hit.o, 0xff4df0);
        }
      } else if (p.invuln > 0) {
        const hit = this.world.collide(p.x, this.dist, p.y, h, prevD, prevX);
        if (hit && hit.o.corrupt) this.glitch.phase(hit.o);
        else if (hit && this.reviveSmash > 0 && hit.o.kind !== 'train' && hit.o.kind !== 'block' && hit.o.kind !== 'rail' && hit.o.kind !== 'sky') this.smash(hit.o, 0x43e88a); // fresh off a revive: barriers burst
        else if (hit && (hit.o.kind === 'train' || hit.o.kind === 'block')) {
          if (hit.side) { p.lane = p.fromLane; p.x = prevX; p.lx0 = p.x; p.lt = 0; }
          else { p.y = hit.o.kind === 'block' ? hit.o.top : TRAIN_H; p.vy = 0; p.grounded = true; }
        }
      } else {
        const hit = this.world.collide(p.x, this.dist, p.y, h, prevD, prevX);
        if (hit && hit.o.corrupt) this.glitch.phase(hit.o); // corrupted: you phase through into a deeper layer
        else if (hit && hit.o.kind === 'block' && p.y >= hit.o.top - 1.5 && (p.vy > 0 || hit.side || hit.o.ice)) {
          // parkour: reaching for the top of a stack (jumping up at it, or hopping across onto it)
          // pulls you up onto it, no stumble
          p.y = hit.o.top; p.vy = 0; p.grounded = true;
          this.squash = Math.max(this.squash || 0, 0.4);
          this.audio.play('land');
        }
        else if (hit) {
          if (hit.side) {
            p.lane = p.fromLane;
            p.x = prevX;
            p.lx0 = p.x; p.lt = 0;
            this.stumble();
          } else if (this.flow && hit.o.kind === 'low' && !hit.o.moving) {
            // FLOW makes you unstoppable against the small stuff: low barriers burst instead of tripping you
            this.smash(hit.o, 0x3ff6ff);
            const bonus = 100 * this.multiplier();
            this.score += bonus;
            this.ui.popup(`FLOW SMASH +${bonus.toLocaleString()}`);
          } else if (this.pw.shield > 0 || this.hover > 0) {
            if (this.pw.shield > 0) { this.pw.shield = 0; this.anim.event('shieldPop'); this.particles.emit(p.x, p.y + 1, 0, 0x3fc6ff, 16, 5, 0.5, 0.45); }
            else { this.hover = 0; this.ui.setHover(this.save.hover, false); }
            this.smash(hit.o);
            p.invuln = 1.2;
          } else if (hit.o.kind === 'train' && !hit.o.moving && p.y > TRAIN_H - 1.3 && p.vy <= 0) {
            p.y = TRAIN_H; p.vy = 0;
            this.stumble();
          } else if (hit.o.kind === 'block' && p.y >= hit.o.top - 1.4) {
            // clipped the top edge of a stack: scramble up onto it
            p.y = hit.o.top; p.vy = 0;
            this.stumble();
          } else if (hit.o.kind === 'rail') {
            p.y = RAIL_H; p.vy = 0;
            this.stumble();
          } else if (hit.o.kind === 'low') {
            // running into a low barrier trips you and knocks it flying, but it isn't instant death
            this.knockOver(hit.o);
            this.stumble();
          } else if ((hit.o.kind === 'high' || hit.o.kind === 'swing') && p.roll <= 0 && p.graceObj !== hit.o) {
            if (!p.graceObj) { p.graceObj = hit.o; p.graceT = 0.12; }
          } else if (hit.o === p.graceObj) {
            // still passing under the same bar during the grace moment
          } else {
            this.crash('hit', hit.o);
            return;
          }
        }
      }
      this.carCloseCalls();
    }

    for (const o of this.world.obs) {
      // level crossings ring their bell as the gate starts to come down
      if (o.kind === 'high' && !o.rung && o.parts[0] && o.parts[0][0] === 'crossing' && o.front - this.dist < 40 && o.front > this.dist) { o.rung = true; this.audio.play('bell'); }
      if (o.kind !== 'train' || o.dead || o.whooshed) continue;
      const dxo = o.x - p.x;
      if (Math.abs(dxo) > 1.4 && Math.abs(dxo) < 3.6 && o.front - this.dist < 1.5 && o.front - this.dist > -2 && p.y < 3) {
        o.whooshed = true;
        this.audio.whoosh(Math.sign(dxo), o.moving && o.vt > 0 ? 1.4 : 1);
      }
    }
    this.collect(dt);
    this.world.update(dt, this.dist, this.speed, true, false);

    if (this.ghostRec && this.ghostRec.length < 4 * 6000) {
      this.recT += dt;
      while (this.recT >= 1 / GHOST_HZ) {
        this.recT -= 1 / GHOST_HZ;
        this.ghostRec.push(Math.round(this.dist * 10) / 10, Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, p.roll > 0 ? 1 : 0);
      }
    }

    // run-scoped missions: report once every 5m
    const ms = Math.floor(this.dist / 5);
    if (ms !== this.lastMilestone) {
      this.lastMilestone = ms;
      this.track('dist_run', Math.floor(this.dist));
      this.track('score_run', Math.floor(this.score));
      this.track('nostumble', Math.floor(this.dist - this.noStumbleFrom));
    }
  }

  // One rendered frame of a run: fixed physics sub-steps, then visuals and HUD once.
  runFrame(sdt) {
    const steps = Math.max(1, Math.ceil(sdt * 60 - 1e-6));
    for (let i = 0; i < steps && this.state === 'running'; i++) this.updateRun(sdt / steps);
    this.world.sync(this.dist);
    if (!this.glitch.inVoid) this.city.update(sdt, this.dist, this.p.x, this.speed);
    this.glitch.runUpdate(sdt);
    if (this.state !== 'running') return;
    if (this.ghost.rig) {
      const gi = this.ghost.update(this.runTime, this.dist, this.time, true);
      this.ui.setGhost(gi.done ? -1 : gi.ahead, gi.end, this.ghost.data.pacer ? 'PACER' : 'GHOST');
      if (!gi.done) this.passCheck('ghostLead', gi.ahead, this.ghost.data.pacer ? 'PACER' : (CHARACTERS.find((c) => c.id === this.ghost.data.char) || { name: 'GHOST' }).name);
      if (!this.ghostBeaten && gi.done && this.dist > gi.end) {
        this.ghostBeaten = true;
        this.audio.play('mission');
        if (this.ghost.data.pacer) this.ui.toast('YOU BEAT THE PACER!', 'Now set a ghost of your own to race', 'level');
        else this.ui.toast('YOU PASSED YOUR GHOST!', 'Further than your best attempt today', 'level');
      }
    }
    if (this.friendGhost.rig) {
      const fi = this.friendGhost.update(this.runTime, this.dist, this.time, true);
      this.ui.setFriendGhost(fi.done ? -1 : fi.ahead, fi.end, this.friendName);
      if (!fi.done) this.passCheck('friendLead', fi.ahead, this.friendName || 'FRIEND');
      if (!this.friendBeaten && fi.done && this.dist > fi.end) {
        this.friendBeaten = true;
        this.audio.play('mission');
        this.ui.toast(`YOU BEAT ${this.friendName.toUpperCase()}!`, `Further than their Daily Run today`, 'level');
      }
    }
    if (this.coinsDirty) { this.coinsDirty = false; this.ui.setCoins(this.runCoins, true); }
    if (this.routeRun) this.updateRoute();
    else if (this.thief) this.updateThief();
    else if (this.visit && this.state === 'running' && this.dist > (this.nextThief || 1e9) && this.runCoins >= 20 && !(this.boss && this.boss.active) && !this.pulse && this.pw.jetpack <= 0 && this.headstart <= 0 && !(this.goldenT > 0)) this.startRunEvent();
    if (this.goldenT > 0) { this.goldenT -= this.lastDt || 0; if (this.goldenT <= 0) document.body.classList.remove('golden'); }
    if (this.comboDirty) { this.comboDirty = false; if (this.combo.count) this.ui.setCombo(this.combo.count, Math.max(0, this.combo.timer / this.comboWindow()), this.styleLevel()); }
    const sc = Math.floor(this.score);
    if (sc !== this.lastScoreShown) { this.ui.setScore(sc); this.lastScoreShown = sc; }
    this.ui.setPowers(this.pw, this.pwMax, this.hover, this.hoverMax || HOVER_T);
    if (this.route) this.ui.setNextDistrict(Math.min(1, this.dist / this.route.len), this.route.district, FINISH_MARK);
    else if ((this.tut && !this.tut.done) || this.glitch.inVoid) this.ui.setNextDistrict(0, null, null);
    else {
      // the strip rolls over as you enter the tunnel, not halfway through it: inside the tunnel you are already heading into the next district
      const ahead = Math.max(0, this.dist) + TUN_IN, di = districtIndexAt(ahead);
      this.ui.setNextDistrict((ahead % SEG) / SEG, DISTRICTS[di], DISTRICTS[(di + 1) % DISTRICTS.length]);
    }
    this.ui.setMult(this.multiplier() * (this.pw.x2 > 0 || this.boardAbility() === 'score' ? 2 : 1) * (this.rush > 0 ? 2 : 1), this.pw.x2 > 0 || this.boosted || this.rush > 0);
    this.updateCrew(sdt);
    this.updateFeats(sdt);
    if (this.save.settings.showFps) this.ui.setFps(this.fpsShow, this.perf && this.perf.out);
  }

  updateGrind(dt, flying) {
    const p = this.p;
    const sup = this.world.lastSupport;
    const on = !flying && p.grounded && sup && sup.kind === 'rail' && p.y > 0.5;
    if (on && !p.grind) {
      p.grind = { from: this.dist, t: 0 };
      this.audio.grind(true);
      this.vibrate(12);
    }
    if (p.grind && !on) {
      const len = this.dist - p.grind.from;
      p.grind = null;
      this.audio.grind(false);
      if (len >= 3) {
        this.save.stats.grindM = (this.save.stats.grindM || 0) + Math.round(len);
        this.track('grindm', Math.round(len));
        this.doMove('grind', len);
      }
    }
    if (p.grind) {
      p.grind.t += dt;
      this.score += 10 * dt * this.multiplier() * this.comboMult() * (this.mods.grind || 1);
      if (Math.random() < 0.85 * dt * 60) {
        this.particles.emit(p.x + (Math.random() - 0.5) * 0.2, p.y + 0.02, 0.15, Math.random() < 0.5 ? 0xffc04a : 0xfff2c0, 2, 3.2, 0.3, 0.12, { up: 0.5, vz: this.speed * 0.6, grav: 14 });
      }
    }
  }

  // one gentle hint per run about a move you have never pulled off
  // one-time tips for things the short tutorial no longer covers, shown the first time they matter
  tipOnce(kind) {
    const s = this.save;
    s.tips = s.tips || {};
    if (s.tips[kind] || this.tut) return;
    s.tips[kind] = 1;
    const tapZones = s.settings.controls === 'tap';
    if (kind === 'hover') this.ui.toast('YOU HAVE A HOVER DECK', `${tapZones ? 'Tap the board button' : 'Double-tap the screen (or tap the board button)'} to ride it. It absorbs one crash.`, 'level');
    if (kind === 'ability') { const d = ABILITIES[this.spec.id] || ABILITIES.zip; this.ui.toast(`${d.name.toUpperCase()} IS READY`, `Tap the ⚡ button: ${d.text}.`, 'level'); }
    if (kind === 'cloud') this.ui.toast('CLOUD RUN', 'Fall off up here and the net bounces you back up. On the bridge, watch the sky road: jump the cars, dodge the vans and trucks.', 'level');
    if (kind === 'vent') this.ui.toast('STEAM VENT', 'Vents throw you high: up onto a skyway, a train roof or over the next row.', 'level');
    if (kind === 'glass') this.ui.toast('GLASS GATE', 'Roll straight through the cracked glass to smash it. In FLOW you burst through anything small.', 'level');
    if (kind === 'blast') this.ui.toast('BLAST DOOR', 'The Foundry\'s blast doors slam shut as you arrive: roll under the gap.', 'level');
    if (kind === 'crane') this.ui.toast('CARGO CRANE', 'A crate on a hook sweeps across the lanes: roll under it, or time your lane.', 'level');
    if (kind === 'junction') this.ui.toast('TRACK SWITCH', 'Watch the glowing junction: that express is crossing to the lane the arrow points to.', 'level');
    if (kind === 'ice') this.ui.toast('ICE FLOES', 'The ice cracks under your feet: hop from slab to slab before it gives way.', 'level');
    if (kind === 'slap') this.ui.toast('SLAP SWITCH', 'Jump into the glowing switch overhead: it lets loose a shower of coins.', 'level');
    if (kind === 'wall') this.ui.toast('WALL RUN', 'Swipe toward the neon wall to run along it. Jump or swipe away to kick off.', 'level');
    if (kind === 'drones') this.ui.toast('BOUNCE DRONES', 'Jump onto the first drone\'s pad and bounce from drone to drone.', 'level');
    if (kind === 'hatch') this.ui.toast('STOMP HATCH', 'Jump, then swipe down to slam onto a glowing hatch: it bursts open with coins.', 'level');
  }

  moveTip() {
    const s = this.save;
    const todo = MOVES.filter((m) => !s.moves.counts[m.id]);
    if (!todo.length || (s.moveTips || 0) > 40) return;
    const m = todo[(s.moveTips || 0) % todo.length];
    s.moveTips = (s.moveTips || 0) + 1;
    this.ui.toast(`TRY: ${m.name.toUpperCase()}`, m.how, '');
  }

  land(support) {
    const p = this.p;
    const wasAir = !p.grounded;
    const airtime = p.air;
    p.netLift = false;
    p.y = support;
    p.vy = 0;
    p.grounded = true;
    // a trampoline net (cloud runs) throws you back up to the walkways, no harm done
    const on = this.world.lastSupport;
    if (on && on.net && this.state === 'running') {
      p.vy = Math.sqrt(2 * G * 6.6); p.grounded = false; p.standH = support; p.air = 0; p.netLift = true; // up past the walkways
      this.squash = -0.5;
      this.audio.play('vent');
      this.vibrate(18);
      this.particles.emit(p.x, support + 0.2, 0.2, 0x3ff6ff, 10, 3, 0.6, 0.5, { up: 1.5 });
      if (!this._netTip) { this._netTip = true; this.ui.popup('BOUNCE!'); }
      return;
    }
    if (!wasAir) return;
    // falling down skyway levels: one level is fine, two costs a stumble, three or more and you're caught
    const lvl = (h) => (h < SKY_H - 0.5 ? 0 : 1 + Math.round((h - SKY_H) / 4.6));
    const drop = lvl(p.standH || 0) - lvl(support);
    p.standH = support;
    if (drop >= 2 && !(p.invuln > 0) && this.state === 'running') {
      this.fellLevels = drop;
      if (drop >= 3) { this.ui.popup(`FELL ${drop} FLOORS!`); this.crash('caught'); return; }
      this.ui.popup('HARD LANDING!');
      this.stumble();
    }
    this.squash = Math.min(1, 0.4 + airtime);
    this.vibrate(Math.round(8 + Math.min(1, airtime) * 22));
    this.landCrouch = Math.min(1, 0.35 + airtime * 0.9); // bend the knees into the landing
    this.audio.play('land');
    this.particles.emit(p.x, support + 0.1, 0.2, 0xb8b0a0, 6, 2.2, 0.7, 0.45, { additive: false, up: 0.1, grav: 1, jx: 0.6 });
    if (airtime > 0.45 && p.roll <= 0) {
      this.save.stats.tricks++;
      this.track('tricks', 1);
    }
    if (support > TRAIN_H - 0.2 && !p.onRoof) {
      this.save.stats.roofs++;
      this.track('roofs', 1);
      const on = this.world.lastSupport;
      if (p.takeoffObj && on && on.kind === 'train' && on !== p.takeoffObj) this.doMove('roofhop');
    }
    p.takeoffObj = null;
    this.anim.event('land', { air: airtime, pound: p.pound });
    if (p.pound) this.groundPound(support);
    // Side Flips and Slingshots only count when they cleared an obstacle or landed you on a train
    const useful = p.airCleared || support > TRAIN_H - 0.2;
    for (const m of p.airMoves) if (useful || (m !== 'sideflip' && m !== 'slingshot')) this.doMove(m);
    p.airMoves = [];
    p.airCleared = false;
    p.sideDir = 0;
    p.air = 0;
  }

  groundPound(support) {
    const p = this.p;
    p.pound = false;
    this.hitStop(0.06, 0.2);
    this.shake = Math.max(this.shake || 0, 0.32);
    this.vibrate(32); setTimeout(() => this.vibrate(18), 70); // a thump and its echo
    this.audio.play('pound');
    // shockwave rings along the ground, not facing the camera: a screen-facing ring this size
    // washed out the whole view ahead
    this.ringFx(0xff7a3f, 3.2, p.x, support + 0.15, 0.1, 0.6);
    this.ringFx(0xffffff, 2.0, p.x, support + 0.15, 0.1, 0.35);
    this.particles.emit(p.x, support + 0.1, 0.1, 0xd8c8b0, 16, 7, 0.6, 0.5, { additive: false, up: 0.25, grav: 6, jx: 1.2 });
    // the shockwave reels in coins around you and flattens low barriers just ahead
    let pulled = 0, smashed = 0;
    for (const c of this.world.coins) {
      const a = c.d - this.dist;
      if (!c.taken && !c.mag && a > -1 && a < 12 && Math.abs(c.x - p.x) < 3) { c.mag = true; pulled++; }
    }
    for (const o of this.world.obs) {
      if (o.dead || o.kind !== 'low' || o.moving) continue;
      const a = o.front - this.dist;
      if (a > -0.5 && a < 5 && Math.abs(o.x - p.x) < 3) { this.smash(o, 0xff7a3f); smashed++; }
    }
    // a stomp hatch under you bursts open
    for (const f of this.world.feats) {
      if (f.used || f.kind !== 'hatch') continue;
      const a = f.d - this.dist;
      if (a > -4 && a < 6 && Math.abs(f.x - p.x) < 1.7 && support < 0.5) { this.openHatch(f); smashed++; }
    }
    if (smashed || pulled >= 3) this.doMove('pound'); // a slam on empty track is just a landing
  }

  // ---------------- routes ----------------
  startRoute(id) {
    if (!routeOpen(this.save, id)) return false;
    this.routeId = id;
    // a story chapter is played by its own runner
    const sp = routeSpec(id);
    if (sp && sp.story && sp.runner !== this.spec.id) { this.storyChar = this.storyChar || this.save.char; this.setCharacter(sp.runner, this.save.board); }
    this.start('route');
    return true;
  }

  routeProgress(type, value) {
    const R = this.routeRun, r = this.route;
    r.objs.forEach((o, i) => {
      if (R.done[i] || objEvent(o) !== type) return;
      R.prog[i] = objMax(o) ? Math.max(R.prog[i], value) : R.prog[i] + value;
      R.dirty = true;
      if (R.prog[i] >= o.n) this.completeObjective(i);
    });
  }

  completeObjective(i) {
    const R = this.routeRun, r = this.route, o = r.objs[i];
    R.done[i] = true; R.dirty = true;
    const rec = routeRec(this.save, r.id);
    let reward = 0;
    if (!rec.obj[i]) {
      rec.obj[i] = true;
      reward = r.reward(o);
      this.save.coins += reward;
      this.addXp(r.hard ? 240 : 120);
      R.newly.push(i);
    }
    this.audio.play('mission');
    this.vibrate(30);
    this.ui.toast('OBJECTIVE COMPLETE', objText(o) + (reward ? ` · +${reward} coins` : ''), 'mission');
  }

  updateRoute() {
    const R = this.routeRun, r = this.route;
    // the finish line
    const fl = this.finishLine || (this.finishLine = this.makeFinishLine());
    const ahead = r.len - this.dist;
    fl.visible = ahead < 260 && ahead > -20;
    if (fl.visible) fl.position.set(0, 0, -ahead);
    if (!R.finished && this.dist >= r.len && this.state === 'running') { this.finishRoute(); return; }
    if (this.state === 'running') {
      // a Rush job's clock, counting in whole seconds
      r.objs.forEach((o, i) => { if (o.kind === 'time' && !R.done[i]) { const t = Math.floor(this.runTime || 0); if (t !== R.prog[i]) { R.prog[i] = t; R.dirty = true; if (t > o.n) R.late = true; } } });
      // an Escape job: the drone never lets go, so any stumble is a catch
      if (r.escape) this.p.chase = Math.max(this.p.chase, 1.5);
      if (r.thief) this.updateThief();
    }
    if (R.dirty) { R.dirty = false; this.ui.setRouteHud(r.objs.map((o, i) => ({ text: objText(o), prog: Math.min(R.prog[i], o.n), n: o.n, done: R.done[i], kind: o.kind }))); }
  }

  finishRoute() {
    const R = this.routeRun, r = this.route;
    R.finished = true;
    r.objs.forEach((o, i) => {
      if (R.done[i]) return;
      if (o.kind === 'clean' && R.stumbles === 0 && this.revives === 0) this.completeObjective(i);
      if (o.kind === 'deliver' || (o.kind === 'escape' && this.revives === 0) || (o.kind === 'time' && (this.runTime || 0) <= o.n)) this.completeObjective(i);
    });
    if (this.thief) { this.thief.root.visible = false; }
    const rec = routeRec(this.save, r.id);
    R.clearedNow = !rec.cleared;
    rec.cleared = true;
    if (R.clearedNow) { const bonus = r.hard ? 400 : 150; this.save.coins += bonus; R.clearBonus = bonus; }
    // a Warden beaten: the district's lights come back on and its crew member joins
    if (r.job && r.n === 'w' && R.clearedNow) {
      const who = STATIONS[r.station - 1] && STATIONS[r.station - 1].crew, c = CHARACTERS.find((x) => x.id === who);
      if (c && !this.save.chars.includes(c.id)) { this.save.chars.push(c.id); setTimeout(() => this.ui.toast(`${c.name.toUpperCase()} JOINS THE CREW!`, 'Pick them in CREW. Their district is yours again.', 'level'), 1200); }
      else setTimeout(() => this.ui.toast(`${r.district.name.toUpperCase()}: LIGHTS ON`, 'The district is yours again. The next station is open on the map.', 'level'), 1200);
    }
    this.audio.play('firework');
    this.ui.flash('#ffffff');
    this.ui.popup(r.job ? 'DELIVERED!' : R.clearedNow ? 'ROUTE CLEARED!' : 'FINISH!');
    this.particles.emit(this.p.x, 2, -2, 0xffd21a, 30, 9, 1, 0.8);
    this.state = 'gameover';
    this.audio.jet(false); this.audio.grind(false);
    setTimeout(() => { if (this.state === 'gameover') this.endRun(); }, 900);
  }

  // A Chase job: a HALO drone flies ahead with the parcel, low over the tracks, switching lanes.
  // Run in its lane to close in (it can't shake you there), then jump into it to grab the parcel.
  // the endless run's Thief Drone: it swipes some of this run's coins and makes off with them;
  // catch it within 15s and you get them back twice over
  // something unexpected in the endless run, never during a Warden fight or a Pulse (PLAN.md 11.4)
  startRunEvent() {
    if (this.runCoins >= 20 && Math.random() < 0.55) { this.startThiefEvent(); return; }
    // Golden Hour: for 15 seconds every coin counts twice
    this.goldenT = 15;
    document.body.classList.add('golden');
    this.audio.play('mission');
    this.ui.callout('GOLDEN HOUR', '#ffd21a', 'Every coin counts double for 15s');
    this.nextThief = this.dist + 1900 + Math.random() * 1500;
  }

  startThiefEvent() {
    const n = Math.min(150, Math.max(10, Math.round(this.runCoins * 0.3)));
    this.runCoins -= n; this.save.coins = Math.max(0, this.save.coins - n); this.coinsDirty = true;
    this.updateThief();
    Object.assign(this.thief, { event: true, stolen: n, left: 15, gap: 12, lane: this.p.lane ?? 1 });
    this.audio.play('drone'); this.vibrate(30);
    this.ui.popup(`THIEF DRONE! −${n}`);
    this.ui.radio('OMA FERRO', `A HALO drone just lifted ${n} coins off you. Get in its lane and jump into it, quick!`);
    this.nextThief = this.dist + 1900 + Math.random() * 1500;
  }

  updateThief() {
    const p = this.p, dt = Math.min(0.05, this.lastDt || 1 / 60);
    let T = this.thief;
    if (!T) {
      const d = buildDrone();
      d.root.scale.setScalar(0.6);
      this.scene.add(d.root);
      T = this.thief = { root: d.root, gap: 46, lane: 1, x: 0, laneT: 3, caught: false, t: 0 };
    }
    if (T.caught || T.gone) {
      T.t += dt; T.root.position.y += dt * 9; T.root.position.z -= dt * 20; T.root.visible = T.t < 1.2;
      if (T.event && T.t > 1.2) { this.scene.remove(T.root); this.thief = null; }
      return;
    }
    if (T.event) {
      T.left -= dt;
      if (T.left <= 0 || this.state !== 'running') { T.gone = true; T.t = 0; this.ui.popup('IT GOT AWAY'); return; }
    }
    T.t += dt;
    T.laneT -= dt;
    if (T.laneT <= 0) { // a new lane, never two steps at once
      const opts = [T.lane - 1, T.lane + 1].filter((l) => l >= 0 && l <= 2);
      T.lane = opts[Math.floor(Math.random() * opts.length)];
      T.laneT = T.gap < 12 ? 1.2 + Math.random() * 1.1 : 2.2 + Math.random() * 1.8; // jumpier when you're close
    }
    const lx = (T.lane - 1) * 2.6;
    T.x += (lx - T.x) * Math.min(1, dt * 3);
    const same = Math.abs(p.x - lx) < 1.1;
    // closing in: fast in its lane, slow elsewhere; it pulls away when you stumble
    T.gap += (same ? -2.4 : -0.3) * dt + (this.speedPenalty > 0.05 ? 5 * dt : 0);
    T.gap = Math.max(2.2, Math.min(50, T.gap));
    T.root.position.set(T.x, 2.9 + Math.sin(T.t * 5) * 0.18, -T.gap);
    T.root.rotation.z = (lx - T.x) * -0.15;
    T.root.visible = true;
    if (T.gap < 3.2 && same && p.y > 1.1) {
      T.caught = true; T.t = 0; // (it flies off from here)
      this.audio.play('mission'); this.ui.flash('#ff4df0'); this.vibrate(40);
      if (T.event) { const back = T.stolen * 2; this.runCoins += back; this.save.coins += back; this.coinsDirty = true; T.t = 0; this.ui.popup(`GOT IT! +${back}`); }
      else this.ui.popup('GOT IT BACK!');
      this.addCombo('tricks');
      this.track('thief', 1);
    }
  }

  makeFinishLine() {
    const g = new THREE.Group();
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
    const x = cv.getContext('2d');
    for (let i = 0; i < 32; i++) for (let j = 0; j < 6; j++) { x.fillStyle = (i + j) % 2 ? '#111' : '#fff'; x.fillRect(i * 16, j * 16, 16, 16); }
    x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(120, 18, 272, 60);
    x.font = 'bold 48px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffd21a'; x.fillText('FINISH', 256, 50);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 1.7), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false }));
    banner.position.y = 7.4;
    g.add(banner);
    const post = new THREE.MeshStandardMaterial({ color: 0xffd21a, emissive: 0xffa000, emissiveIntensity: 0.6, metalness: 0.4, roughness: 0.4 });
    for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.35, 8.3, 0.35), post); m.position.set(s * 4.75, 4.15, 0); g.add(m); }
    const line = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 0.8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    line.position.y = 0.09;
    g.add(line);
    g.visible = false;
    this.scene.add(g);
    return g;
  }

  // ---------------- track features ----------------
  ventLaunch(f) {
    const p = this.p;
    // a geyser (cloud runs) throws you two floors higher than a vent
    p.vy = f.boost ? Math.sqrt(2 * G * (VENT_H + f.boost)) : VENT_V; p.grounded = false; p.pound = false; p.roll = 0; p.takeoffObj = null;
    if (this.pw.jetpack <= 0 && this.headstart <= 0) { p.trick = 'vent'; p.trickT = 0; }
    this.squash = -0.6;
    this.audio.play('vent');
    this.vibrate(25);
    const fy = f.y || 0;
    this.particles.emit(f.x, fy + 0.4, 0.2, 0xffffff, 8, 3.5, 0.6, 0.7, { additive: false, up: 2.5, grav: -2, jx: 0.8 }); // (a puff, not a wall of steam over the lane)
    this.particles.emit(f.x, fy + 0.3, 0.2, 0xff9a3c, 8, 4, 0.6, 0.5, { up: 2 });
    this.save.stats.vents = (this.save.stats.vents || 0) + 1;
    this.track('vents', 1);
    this.tipOnce('vent');
  }

  rushPad() {
    this.rush = RUSH_T;
    this.fovKick = Math.max(this.fovKick, 1);
    this.audio.play('rush');
    this.vibrate(20);
    this.ui.popup('RUSH! SCORE x2');
    this.ui.flash('#ffd21a');
    this.save.stats.rushes = (this.save.stats.rushes || 0) + 1;
    this.track('rushes', 1);
  }

  openHatch(f) {
    const w = this.world, p = this.p;
    f.used = true;
    f.mesh.visible = false;
    // a fountain of coins bursts out ahead in that lane
    for (let i = 0; i < 16; i++) w.addCoin(f.lane, this.dist + 3 + i * 1.3, 0.9 + Math.sin((i / 15) * Math.PI) * 2.6);
    if (f.star) w.addItem('star', 'star', f.lane, this.dist + 12, 1.6);
    this.particles.emit(f.x, 0.3, -(f.d - this.dist), 0xffc040, 22, 7, 0.8, 0.6, { up: 3, grav: 8, vz: this.speed });
    this.ringFx(0xffc040, 2.6, f.x, 0.2, -(f.d - this.dist));
    this.audio.play('cache');
    this.ui.popup(f.star ? 'HIDDEN CACHE · A NEON STAR!' : 'HIDDEN CACHE!');
    this.save.stats.hatches = (this.save.stats.hatches || 0) + 1;
    this.track('hatches', 1);
  }

  collectStar() {
    this.runStars = (this.runStars || 0) + 1;
    const s = this.save;
    s.stats.stars = (s.stats.stars || 0) + 1;
    const di = this.glitch && this.glitch.inVoid ? 'layers' : this.city.district.id;
    s.starsBy = s.starsBy || {};
    s.starsBy[di] = (s.starsBy[di] || 0) + 1;
    this.audio.play('star');
    this.vibrate(30);
    this.ui.flash('#6ff0ff');
    this.ui.popup(`NEON STAR · MULTIPLIER +1`);
    this.track('stars', 1);
  }

  collectCell() {
    const s = this.save;
    s.cells = Math.min(9, (s.cells || 0) + 1);
    s.stats.cells = (s.stats.cells || 0) + 1;
    this.audio.play('power');
    this.ui.toast('SPARE CELL', `A free revive, kept for when you need it (you have ${s.cells})`, 'level');
    this.track('cells', 1);
  }

  // a crewmate waits by the track: run past them in their lane for a crew bonus
  pickCrew() {
    const own = (this.save.chars || []).filter((id) => id !== this.spec.id);
    const pool = own.length ? own : CHARACTERS.map((c) => c.id).filter((id) => id !== this.spec.id);
    const id = pool[Math.floor(Math.random() * pool.length)];
    if (this.crewRig && this.crewId === id) return;
    loadSculpted(id).catch(() => {}); // fetched ahead, so tagging this crewmate in is quick
    if (this.crewRig) { this.scene.remove(this.crewRig.root); this.crewRig.dispose(); }
    const base = CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
    this.crewRig = buildCharacter(withOutfit(base, this.save.outfit[base.id] || 0), BOARDS[0]);
    this.crewRig.deck.visible = false; this.crewRig.jet.visible = false; this.crewRig.bubble.visible = false;
    this.crewRig.body.rotation.y = Math.PI; // (with the root turned round too: facing you)
    // a crewmate is beamed in as a warm gold hologram, so it never reads as something to dodge
    if (!this.crewHolo) this.crewHolo = new Ghost(this.scene, this.assets.glow, 0xffd27a, 0xffb347);
    this.crewRig.root.traverse((o) => {
      if (!o.isMesh) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (m && m.side === THREE.BackSide) { o.visible = false; return; }
      o.material = this.crewHolo.mat; o.castShadow = false;
    });
    if (!this.crewHalo) { this.crewHalo = this.crewHolo.halo; this.crewRig.root.add(this.crewHalo); this.crewHalo.position.y = 1.2; }
    else this.crewRig.root.add(this.crewHalo);
    this.crewId = id;
    this.crewName = base.name;
    this.crewRig.root.visible = false; // hidden until a crewmate is actually up ahead (it was standing inside the runner during the intro)
    this.scene.add(this.crewRig.root);
  }

  // vents ahead puff steam, so you can spot them from far away
  updateFeats(dt) {
    this.puffT = (this.puffT || 0) - dt;
    if (this.puffT > 0) return;
    this.puffT = 0.09;
    for (const f of this.world.feats) {
      if (f.kind !== 'vent' || f.used) continue;
      const a = f.d - this.dist;
      if (a < 2 || a > 75) continue;
      if (a < 14) continue; // up close the plume itself is enough: the lane you land in stays clear
      this.particles.emit(f.x + (Math.random() - 0.5) * 0.8, 0.5 + (f.y || 0), -a, 0xffffff, 1, 0.6, 0.8, 1.2, { additive: false, up: 3.2, grav: -1.5, jx: 0.3, vz: this.speed });
    }
  }

  updateCrew(dt) {
    const it = this.world.items.find((i) => i.kind === 'crew' && !i.taken && i.d - this.dist > -2);
    const ahead = it ? it.d - this.dist : null;
    this.ui.setCrew(ahead !== null && ahead < 400 ? Math.max(0, Math.round(ahead)) : null, this.crewName);
    if (!it || ahead > 230) { if (this.crewRig) this.crewRig.root.visible = false; if (this.crewSign) this.crewSign.visible = false; return; }
    if (!this.crewRig) this.pickCrew();
    const R = this.crewRig;
    R.root.visible = true;
    R.root.position.set(it.x, 0, -(it.d - this.dist)); // on the track (the high five only counts down there)
    R.root.rotation.set(0, Math.PI, 0);
    R.root.scale.setScalar(1.12);
    // waving you over, both arms up as you get close
    const t = this.time, near = ahead < 25;
    R.shoulderR.rotation.z = near ? 2.7 : 2.4 + Math.sin(t * 3) * 0.1;
    R.elbowR.rotation.x = -0.5 + Math.sin(t * 14) * 0.5;
    R.shoulderL.rotation.z = near ? -2.7 : -0.3;
    R.elbowL.rotation.x = near ? -0.5 + Math.sin(t * 14 + 1) * 0.5 : -1.2;
    R.root.position.y += near ? Math.abs(Math.sin(t * 9)) * 0.35 : 0;
    if (this.crewHolo) this.crewHolo.holoT.value = t;
    // a gold "HIGH FIVE!" tag floats over the hologram from 55 m, so you run into them, not round them
    if (!this.crewSign) {
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
      const c = cv.getContext('2d');
      c.font = 'italic 900 78px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 14; c.strokeStyle = '#0f172a'; c.lineJoin = 'round'; c.strokeText('HIGH FIVE!', 256, 66);
      c.fillStyle = '#facc15'; c.fillText('HIGH FIVE!', 256, 66);
      const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
      this.crewSign = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
      this.crewSign.scale.set(2.6, 0.65, 1); this.crewSign.renderOrder = 5;
      this.scene.add(this.crewSign);
    }
    const sk = clamp((58 - ahead) / 8, 0, 1) * clamp((ahead - 1) / 3, 0, 1);
    this.crewSign.visible = sk > 0.01;
    this.crewSign.material.opacity = sk;
    this.crewSign.position.set(it.x, 3.15 + Math.sin(t * 4) * 0.08, -(it.d - this.dist));
  }

  meetCrew(it) {
    const bonus = Math.round(500 * this.multiplier());
    this.score += bonus;
    this.save.stats.crew = (this.save.stats.crew || 0) + 1;
    if (this.crewRig) {
      this.particles.emit(it.x, 1.2, -(it.d - this.dist), 0xff4df0, 18, 6, 0.8, 0.6);
      this.crewRig.root.visible = false;
    }
    this.audio.play('crew');
    this.vibrate(30);
    this.ui.callout(`HIGH FIVE, ${(this.crewName || 'CREW').toUpperCase()}!`, '#ffd27a', `+${bonus.toLocaleString()}`);
    this.ui.scorePop('+' + bonus.toLocaleString(), '#ffd27a');
    this.track('crew', 1);
    this.offerTag();
  }

  // Highlight reel: the big moments of a run are kept as small frames (copied from the canvas right
  // after it is drawn), and the best three show on the results and the share card
  highlight(label, prio) {
    if (this.tut || this.mode === 'practice' || this.state !== 'running') return;
    if (this.hlWant && this.hlWant.prio >= prio) return;
    this.hlWant = { label, prio, at: this.time + 0.22 };
  }

  grabHighlight() {
    const w = this.hlWant; this.hlWant = null;
    if (this.state !== 'running') return;
    try {
      const src = this.renderer.domElement, sw = src.width, sh = src.height;
      const ch = Math.min(sh, sw * 0.625), cy = Math.min(sh - ch, Math.max(0, sh * 0.6 - ch / 2));
      const c = document.createElement('canvas'); c.width = 320; c.height = 200;
      c.getContext('2d').drawImage(src, 0, cy, sw, ch, 0, 0, 320, 200);
      const L = this.highlights;
      L.push({ c, label: w.label, prio: w.prio, t: this.runTime });
      if (L.length > 6) { L.sort((a, b) => b.prio - a.prio || b.t - a.t); L.length = 6; }
    } catch (e) { /* no frame to copy */ }
  }

  // the three best, in the order they happened
  bestHighlights() {
    return [...(this.highlights || [])].sort((a, b) => b.prio - a.prio || b.t - a.t).slice(0, 3).sort((a, b) => a.t - b.t);
  }

  // Tag-team: a crewmate you own can take over for the rest of the run (combo, charge and parcel kept)
  offerTag() {
    const id = this.crewId;
    if (!id || id === this.spec.id || !['normal', 'daily', 'weekly'].includes(this.mode) || !(this.save.chars || []).includes(id) || this.abil.t > 0) return;
    this.tagOffer = { id, name: this.crewName, until: this.runTime + 4 };
    this.ui.setTag(this.crewName, 4);
  }

  tagIn() {
    const o = this.tagOffer;
    this.tagOffer = null; this.ui.setTag(null);
    if (!o || this.state !== 'running' || this.abil.t > 0) return;
    this.storyChar = this.storyChar || this.save.char; // your own runner is back on the menu after the run
    const from = this.spec.name;
    this.setCharacter(o.id, this.save.board);
    const p = this.p;
    this.particles.emit(p.x, p.y + 1.1, 0, 0xffd27a, 30, 6, 0.8, 0.6, { additive: true });
    this.ringFx(0xffd27a, 2.4, p.x, p.y + 1, 0.25);
    this.audio.play('crew');
    this.vibrate(25);
    this.highlight(`${o.name.toUpperCase()} TAGS IN`, 2);
    this.ui.callout(`${o.name.toUpperCase()} TAGS IN!`, '#ffd27a', `${from} takes a break`);
    this.save.stats.tags = (this.save.stats.tags || 0) + 1;
    this.track('tags', 1);
  }

  // Last Second: start the dodge with only a split second to spare
  checkLastSecond(kind) {
    const p = this.p;
    // never in the opening moments of a run (the intro, the drone pulling away) or while something else flies you
    if (this.pw.turbo > 0 || p.invuln > 0 || this.runTime < 1.5 || this.headstart > 0 || this.pw.jetpack > 0 || this.state !== 'running') return;
    const win = Math.max(2.4, this.speed * 0.14);
    for (const o of this.world.obs) {
      if (o.dead || o.kind !== kind || o.lane !== p.lane) continue;
      const ahead = o.front - this.dist - (o.moving ? o.vt * 0.15 : 0);
      if (ahead > 0.25 && ahead < win) { p.lastSec = o; return; }
    }
  }

  // every special move goes through here: score, combo, missions, mastery and the move feed
  // overtaking a ghost mid-run: a call-out and a chime (again if it gets back ahead by a few metres)
  passCheck(key, ahead, name) {
    const was = this[key];
    if (was == null) { this[key] = ahead > 0; return; }
    if (was && ahead < -1) {
      this[key] = false;
      this.ui.callout(`PASSED ${String(name).toUpperCase()}!`, '#8ff4ff');
      this.audio.play('ghostPass');
    } else if (!was && ahead > 6) this[key] = true;
  }

  doMove(id, extra = 0) {
    if (this.state !== 'running') return;
    this.faceEvent(2, 1.1);
    const mv = MOVE[id];
    const s = this.save;
    // variety matters: the same move again within 8s pays half, then a quarter... and a
    // repeat doesn't grow the combo, mastery or missions
    const log = this.moveLog || (this.moveLog = []);
    while (log.length && this.runTime - log[0].t > 8) log.shift();
    const repeats = log.filter((m) => m.id === id).length;
    log.push({ id, t: this.runTime });
    const fresh = repeats === 0 || id === 'grind' || id === 'roofhop' || id === 'lastsec';
    const factor = fresh ? 1 : Math.pow(0.5, repeats);
    const first = !s.moves.counts[id];
    if (fresh && this.mode !== 'practice') {
      s.moves.counts[id] = (s.moves.counts[id] || 0) + 1;
      s.stats.moves = (s.stats.moves || 0) + 1;
      this.runMoves[id] = (this.runMoves[id] || 0) + (id === 'grind' ? Math.round(extra) : 1);
      this.runMoveCount++;
      if (this.visit && ++this.visit.moves >= MEDAL_MOVES) this.award(this.visit.id, 'style');
    }
    const pts = Math.round((id === 'grind' ? (40 + extra * 12) * (this.mods.grind || 1) : mv.pts) * this.multiplier() * factor);
    this.score += pts;
    this.ui.punchScore();
    const label = id === 'grind' ? `GRIND ${Math.round(extra)}m` : mv.name.toUpperCase();
    this.ui.moveFeed(label, pts, fresh ? mv.color : '#8a8f9c', !fresh);
    // the chime climbs a step with every link in the chain, topping out when FLOW kicks in
    this.audio.comboLevel = this.combo.count + (fresh ? 1 : 0);
    this.audio.play('move');
    if (this.tut) this.tut.onMove(id);
    if (!fresh || this.mode === 'practice') return; // practice doesn't count
    if (first) this.ui.toast(`NEW MOVE: ${mv.name.toUpperCase()}`, 'See all moves on the MOVES screen', 'level');
    this.track(id, 1);
    this.track('moves_run', this.runMoveCount);
    this.chargeAbility(CHARGE.move);
    this.addCombo(id);
    if (this.combo.count >= 10 && this.combo.count >= this.hlCombo + 10) { this.hlCombo = this.combo.count; this.highlight(`COMBO x${this.combo.count}`, 1 + Math.min(2, this.combo.count / 20)); }
    // a big call-out mid-screen, with how far the chain is from FLOW
    const c = this.combo.count, left = (this.boardAbility() === 'flow' ? 5 : FLOW_AT) - c;
    this.ui.callout(label + '!', mv.color, this.flow ? `FLOW x${c}` : left > 0 && left <= 4 && c >= 2 ? `${left} TO FLOW` : c >= 2 ? `COMBO x${c}` : '');
  }

  collect(dt) {
    const p = this.p;
    const w = this.world;
    const cy = p.y + (p.roll > 0 ? 0.45 : 0.9);
    const magnet = this.pw.magnet > 0 || this.headstart > 0 || this.boardAbility() === 'magnet';
    const reach = this.pw.turbo > 0 ? 1.6 : 0.95;
    const springAir = !p.grounded && (this.pw.spring > 0 || this.boardAbility() === 'jump');
    let got = 0;
    for (const c of w.coins) {
      if (c.taken) continue;
      const ahead = c.d - this.dist;
      if (ahead > 30 || ahead < -2) continue;
      if (magnet && ahead < 15 && !c.mag) c.mag = true;
      if (c.mag) {
        // pulled in relative to the runner (so at speed a coin can't lag behind into the camera's lens)
        // and never past the runner's chest: it is collected as it arrives
        const k = 1 - Math.exp(-14 * dt);
        c.x += (p.x - c.x) * k;
        c.y += (cy - c.y) * k;
        c.d = this.dist + Math.max(0.15, 0.2 + (c.d - this.dist - 0.2) * (1 - k));
        if (c.d - this.dist < 0.9 && Math.abs(c.x - p.x) < 1.4 && Math.abs(c.y - cy) < 2.2) { c.x = p.x; c.y = cy; }
      }
      // boosted jumps sail high over coin lines, so they sweep up every coin they pass over or under
      // ...and so does a jetpack: ground lines in a tunnel or under a deck still count if you fly over their lane
      const vTol = springAir ? 12 : this.pw.jetpack > 0 || this.headstart > 0 ? 14 : 1.35;
      if (Math.abs(c.x - p.x) < reach && Math.abs(c.d - this.dist) < 1.0 + (this.speed > 40 ? 0.6 : 0) && Math.abs(c.y - cy) < vTol) {
        c.taken = true;
        got++;
        if (got < 3) this.particles.emit(c.x, c.y, -(c.d - this.dist), 0xffd84a, 3, 3, 0.45, 0.35);
        if (this.time - (this._coinRing || 0) > 0.12) { this._coinRing = this.time; this.ringFx(0xffc928, 0.45, c.x, c.y, -(c.d - this.dist)); }
      }
    }
    if (got && this.boardAbility() === 'coins') got *= 2;
    if (got && this.frenzy) got *= 2;
    if (got && this.flow) got *= 2;
    if (got && this.mods.coins) got = Math.round(got * this.mods.coins);
    if (got && this.abil.kind === 'express') got *= 2;
    if (got && this.goldenT > 0) got *= 2;
    if (got) this.chargeAbility(got * CHARGE.coin);
    if (got) {
      this.runCoins += got;
      if (this.visit) { this.visit.coins += got; if (this.visit.coins >= MEDAL_COINS) this.award(this.visit.id, 'coins'); }
      this.save.coins += got;
      this.save.stats.totalCoins += got;
      this.audio.play('coin');
      // the faintest tick per coin, at most every 70 ms, so a coin line runs through your fingers
      if (this.time - (this.coinTickAt || 0) > 0.07) { this.coinTickAt = this.time; this.coinTick(); }
      this.coinsDirty = true; // the HUD counter updates once per frame in runFrame
      this.track('coins_total', got);
      this.track('coins_run', this.runCoins);
    }
    for (const it of w.items) {
      if (it.taken || it.kind === 'gate') continue;
      if (Math.abs(it.x - p.x) < 1.15 && Math.abs(it.d - this.dist) < 1.3 && Math.abs(it.y - cy) < 1.9) {
        it.taken = true;
        this.particles.emit(it.x, it.y, -(it.d - this.dist), 0xffffff, 10, 5, 0.7, 0.5);
        const ringCol = it.kind === 'power' ? parseInt((PCOLORS[it.type] || '#ffffff').slice(1), 16) : it.kind === 'mystery' ? 0xb56bff : it.kind === 'sticker' ? 0xff9df5 : 0xffc040;
        this.ringFx(ringCol, 1.6, p.x, p.y + 1, 0.2);
        this.ringFx(0xffffff, 1.0, p.x, p.y + 1, 0.2);
        if (it.kind === 'power') this.activatePower(it.type);
        else if (it.kind === 'mystery') this.openMystery();
        else if (it.kind === 'letter') this.collectLetter(it.type);
        else if (it.kind === 'sticker') this.collectSticker();
        else if (it.kind === 'star') { this.collectStar(); this.anim.event('star'); }
        else if (it.kind === 'cell') this.collectCell();
        else if (it.kind === 'crew') this.meetCrew(it);
        else if (it.kind === 'parcel') this.takeParcel();
        else if (it.kind === 'drop') this.deliverParcel(it);
      }
    }
  }

  // Every crash ends with the drone catching you: after the hit it swoops in, locks on with its
  // beam and lifts you off the track (a stumble while it's already on your tail is caught at once).
  isCaptured() {
    if (this.state !== 'dying' && this.state !== 'gameover') return false;
    if (this.deathReason === 'laser') return false; // zapped: you go down where you stand, no capture beam
    return this.deathReason === 'caught' || this.p.dead > CAPTURE_AT;
  }

  updateDying(dt) {
    const p = this.p;
    const was = this.isCaptured();
    p.dead += dt;
    if (!was && this.isCaptured()) {
      // the moment it grabs you
      this.ui.popup('CAUGHT!');
      this.audio.play('drone');
      this.vibrate(120);
      this.shake = Math.max(this.shake, 0.25);
    }
    if (this.isCaptured()) {
      p.vy = 0;
      p.y = damp(p.y, 1.4, 3, dt);
      this.rig.root.rotation.y += dt * 2.5;
    }
    this.dist -= dt * 2.5 * Math.max(0, 1 - p.dead * 2);
    this.world.update(0, this.dist, this.speed, false);
    if (!this.glitch.inVoid) this.city.update(dt * 0.2, this.dist, p.x);
    const sup = this.world.supportAt(p.x, this.dist, p.y);
    if (p.y > sup && !this.isCaptured()) { p.vy -= G * dt; p.y = Math.max(sup, p.y + p.vy * dt); }
    if (this.deathReason === 'laser' && p.dead < 0.9 && Math.random() < dt * 14) this.particles.emit(p.x + (Math.random() - 0.5) * 0.6, p.y + 0.4 + Math.random() * 1.2, 0, 0x7af0ff, 3, 4, 0.25, 0.25); // crackle
    if (p.dead > (this.deathReason === 'caught' ? 1.1 : this.deathReason === 'laser' ? 1.5 : CAPTURE_AT + 1.3)) this.finishDeath();
  }

  // ---------------- run intro ----------------
  // A short scene before a run: the runner crouches on the tracks to pick up a glowing parcel, the
  // drone drops in with its siren and searchlight, the runner gives it a cheeky wave and sprints off.
  // Any tap skips straight to the sprint. (Off in Settings, and Run Again skips it.)
  startIntro() {
    this.state = 'intro';
    this.introT = 0;
    this.speed = 0;
    this.p.chase = 0;
    if (!this.introParcel) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.28), new THREE.MeshStandardMaterial({ color: 0x1a2a3a, emissive: 0x3ff6ff, emissiveIntensity: 1.4, roughness: 0.4 }));
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.assets.glow, color: 0x3ff6ff, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.scale.set(1.4, 1.4, 1);
      box.add(halo);
      this.introParcel = box;
      this.scene.add(box);
    }
    this.introParcel.visible = true;
    this.introParcel.scale.setScalar(1);
    this.drone.root.position.set(this.p.x + 2, 12, 9);
    this.ui.introMode(true);
  }

  updateIntro(dt) {
    const t0 = this.introT, t = (this.introT += dt), p = this.p;
    this.world.update(dt, this.dist, 0, true);
    if (!this.glitch.inVoid) this.city.update(dt, this.dist, p.x, 0);
    if (t0 < 1.1 && t >= 1.1) this.audio.play('drone'); // siren
    if (t0 < 1.5 && t >= 1.5) this.vibrate(30);
    // the parcel: on the ground, lifted overhead, then tucked into the backpack
    const pc = this.introParcel;
    if (t < 1.15) pc.position.set(p.x + 0.05, 0.19, 0.42);
    else if (t < 1.75) { const k = smooth((t - 1.15) / 0.6); pc.position.set(p.x + 0.05, 0.19 + k * 2.35, 0.42 - k * 0.3); }
    else if (t < 2.05) { const k = smooth((t - 1.75) / 0.3); pc.position.set(p.x, 2.54 - k * 1.2, 0.12 - k * 0.4); pc.scale.setScalar(1 - k); }
    else pc.visible = false;
    pc.rotation.y = t * 1.5;
    if (t >= INTRO_RUN) this.endIntro();
  }

  endIntro() {
    if (this.state !== 'intro') return;
    this.state = 'running';
    this.introParcel.visible = false;
    this.introRamp = 0;   // sprint up to speed
    this.camEase = 1.4;   // and sweep round behind the runner (a swing, never a cut)
    this.p.chase = 2.2; this.introChase = true;
    this.audio.play('jump');
    if (this.audio.tracks) this.audio.tracks.hurry(); // a skipped intro brings the drop forward
    this.ui.introMode(false);
  }

  // the runner's poses during the intro (facing the camera)
  animateIntro(R, set, dt) {
    const t = this.introT;
    R.root.rotation.set(0, Math.PI, 0);
    R.body.rotation.y = Math.PI;
    R.spin.rotation.set(0, 0, 0); R.spin.position.y = 0.85; R.spin.scale.setScalar(1);
    R.hips.rotation.y = 0;
    const crouch = t < 1.15 ? 1 : Math.max(0, 1 - (t - 1.15) / 0.35);
    R.hips.position.y = 0.81 - crouch * 0.33;
    set(R.hipL, 'x', -1.3 * crouch, 12); set(R.hipR, 'x', -0.9 * crouch, 12);
    set(R.kneeL, 'x', 2.1 * crouch, 12); set(R.kneeR, 'x', 1.6 * crouch, 12);
    set(R.hipL, 'z', -0.06, 10); set(R.hipR, 'z', 0.06, 10);
    R.ankleL.rotation.x = -(R.hipL.rotation.x + R.kneeL.rotation.x);
    R.ankleR.rotation.x = -(R.hipR.rotation.x + R.kneeR.rotation.x);
    set(R.torso, 'x', 0.55 * crouch, 10); set(R.torso, 'y', 0, 10); set(R.torso, 'z', 0, 10);
    this.anim.hands = t < 1.8 ? [1, 1] : t < 2.15 ? [0, 0] : [0, 1];
    if (t < 2.15) this.anim.wrist = null; else this.anim.wrist = [0, Math.sin(t * 15) * 0.35];
    if (t < 1.15) {        // reaching for the parcel
      set(R.shoulderL, 'x', -1.0, 10); set(R.shoulderR, 'x', -1.0, 10); set(R.shoulderL, 'z', -0.12, 10); set(R.shoulderR, 'z', 0.12, 10);
      set(R.elbowL, 'x', -0.25, 10); set(R.elbowR, 'x', -0.25, 10); set(R.head, 'x', 0.45, 8); set(R.head, 'y', 0, 8);
    } else if (t < 1.8) {  // up it goes
      set(R.shoulderL, 'x', -2.9, 9); set(R.shoulderR, 'x', -2.9, 9); set(R.shoulderL, 'z', -0.15, 9); set(R.shoulderR, 'z', 0.15, 9);
      set(R.elbowL, 'x', -0.35, 9); set(R.elbowR, 'x', -0.35, 9); set(R.head, 'x', -0.35, 8);
    } else if (t < 2.15) { // ...the siren: look up at the drone
      set(R.shoulderL, 'x', 0.1, 9); set(R.shoulderR, 'x', 0.1, 9); set(R.shoulderL, 'z', -0.25, 9); set(R.shoulderR, 'z', 0.25, 9);
      set(R.elbowL, 'x', -0.3, 9); set(R.elbowR, 'x', -0.3, 9); set(R.head, 'x', -0.65, 8); set(R.head, 'y', -0.15, 8);
    } else {               // a cheeky wave, hand on hip
      set(R.shoulderR, 'z', 2.6, 12); set(R.shoulderR, 'x', 0, 12); set(R.elbowR, 'x', -0.4 + Math.sin(t * 15) * 0.5, 22);
      set(R.shoulderL, 'z', -0.55, 10); set(R.shoulderL, 'x', 0.15, 10); set(R.elbowL, 'x', -1.5, 10);
      set(R.head, 'x', -0.5, 8); set(R.head, 'y', -0.12, 8);
    }
  }

  // the face that goes with each runner's entrance
  heroFace(t) {
    const id = this.spec.id;
    if (id === 'byte' && t < 0.7) this.faceEvent(1, 0.1);
    else if (t > 0.8) this.faceEvent({ zip: 5, nova: 5, kiko: 2, rex: 2, juno: 0, byte: 2, mika: 2, pip: 2 }[id] ?? 2, 0.1);
  }

  // ---------------- locker emotes ----------------
  playEmote() {
    const list = ['wave', 'dance', 'flip', 'flex', 'sig'];
    this.emoteI = ((this.emoteI ?? -1) + 1) % list.length;
    this.emote = { kind: list[this.emoteI], t: 0 };
    this.heroT = null;
    this.audio.play(this.emote.kind === 'flip' ? 'jump' : 'click');
    return ['WAVE', 'DANCE', 'FLIP', 'FLEX', SIGNATURE[this.spec.id] || 'POSE'][this.emoteI];
  }

  // pose overrides for the current emote; returns false once it has finished
  playEmotePose(R, set, dt) {
    const e = this.emote;
    e.t += dt;
    if (e.kind === 'sig') {
      if (heroPose(this.spec.id, R, set, e.t, this.anim)) { this.heroFace(e.t); return true; }
      this.emote = null; R.spin.rotation.set(0, 0, 0); R.spin.position.y = 0.85; return false;
    }
    const dur = { wave: 2.2, dance: 3, flip: 1.1, flex: 2 }[e.kind];
    if (e.t > dur) { this.emote = null; R.spin.rotation.set(0, 0, 0); R.spin.position.y = 0.85; return false; }
    const t = e.t, s = Math.sin;
    this.anim.hands = e.kind === 'wave' || e.kind === 'dance' ? [1, 1] : [2, 2];
    if (e.kind === 'wave') this.anim.wrist = [s(t * 13) * 0.4, s(t * 13 + 1.5) * 0.4];
    if (e.kind === 'wave') {
      set(R.shoulderL, 'z', -2.7, 10); set(R.shoulderR, 'z', 2.7, 10);
      set(R.elbowL, 'x', -0.5 + s(t * 13) * 0.6, 20); set(R.elbowR, 'x', -0.5 + s(t * 13 + 1.5) * 0.6, 20);
      set(R.head, 'z', s(t * 6) * 0.15, 8);
    } else if (e.kind === 'dance') {
      const beat = t * 9;
      R.hips.position.y = 0.78 + Math.abs(s(beat)) * 0.05;
      set(R.hips, 'y', s(beat * 0.5) * 0.35, 12); set(R.torso, 'z', s(beat * 0.5) * 0.15, 12);
      set(R.shoulderL, 'z', -1.2 - s(beat) * 1.0, 18); set(R.shoulderR, 'z', 1.2 - s(beat) * 1.0, 18);
      set(R.elbowL, 'x', -1.4, 12); set(R.elbowR, 'x', -1.4, 12);
      set(R.kneeL, 'x', 0.3 + s(beat) * 0.25, 20); set(R.kneeR, 'x', 0.3 - s(beat) * 0.25, 20);
    } else if (e.kind === 'flip') {
      const k = Math.min(1, t / dur);
      R.spin.position.y = 0.85 + s(k * Math.PI) * 0.55; // up and over
      R.spin.rotation.x = -k * Math.PI * 2;
      set(R.kneeL, 'x', 1.6 * s(k * Math.PI), 20); set(R.kneeR, 'x', 1.6 * s(k * Math.PI), 20);
      set(R.hipL, 'x', -1.2 * s(k * Math.PI), 20); set(R.hipR, 'x', -1.2 * s(k * Math.PI), 20);
      set(R.shoulderL, 'z', -2.4, 12); set(R.shoulderR, 'z', 2.4, 12);
    } else if (e.kind === 'flex') {
      set(R.shoulderL, 'z', -1.55, 10); set(R.shoulderR, 'z', 1.55, 10);
      set(R.elbowL, 'x', -2.0 - s(t * 8) * 0.15, 14); set(R.elbowR, 'x', -2.0 - s(t * 8 + 1) * 0.15, 14);
      set(R.torso, 'x', -0.1, 8); set(R.head, 'x', -0.15, 8);
    }
    return true;
  }

  // ---------------- animation ----------------
  animate(dt) {
    this.updateCues(dt);
    this.animatePose(dt);
    const R = this.rig;
    const set = (obj, ax, v, kk = 18) => { obj.rotation[ax] = damp(obj.rotation[ax], v, kk, dt); };
    this.anim.post(R, set, dt);
    this.anim.secondary(R, dt);
  }

  // visual hints for when a special move is available
  updateCues(dt) {
    const p = this.p;
    const running = this.state === 'running';
    const flying = this.pw.jetpack > 0 || this.headstart > 0;
    let ringOn = false, sup = 0;
    if (running && !p.grounded && !flying) {
      sup = this.world.supportAt(p.x, this.dist, p.y, false);
      ringOn = p.pound || p.y - sup > 1.3;
    }
    const rm = this.poundRing.material;
    rm.opacity = damp(rm.opacity, ringOn ? (p.pound ? 0.5 : 0.14 + Math.sin(this.time * 10) * 0.04) : 0, 14, dt); // (kept low: it sits right in the view ahead)
    this.poundRing.visible = rm.opacity > 0.01;
    if (ringOn) {
      this.poundRing.position.set(p.x, sup + 0.06, 0);
      const k = p.pound ? 0.6 + 0.4 * clamp((p.y - sup) / 4, 0, 1) : 1;
      this.poundRing.scale.setScalar(k);
    }
    const spring = this.pw.spring > 0 || this.boardAbility() === 'jump';
    const slingOk = running && p.grounded && p.roll > 0 && ROLL_T - p.roll > 0.06 && !spring;
    const sm = this.slingGlow.material;
    sm.opacity = damp(sm.opacity, slingOk ? 0.55 + Math.sin(this.time * 18) * 0.2 : 0, 18, dt);
    this.slingGlow.position.set(p.x, p.y + 0.25, 0.1);
  }

  // the face: short expressions on top of a mood, eyes that look at things (face.js)
  faceEvent(k, t) { this.faceCtl.event(k, t); }
  updateFace(dt) { this.faceCtl.update(dt); }

  // Pose targets are collected for the whole frame and applied once at the end, so a later, more specific
  // pose (a gesture, a trick, an emote) replaces the general one instead of fighting it.
  animatePose(dt) {
    const pend = this._pend || (this._pend = new Map());
    pend.clear();
    this._setPose = (obj, ax, v, kk = 18) => { pend.set(obj.id * 4 + (ax === 'x' ? 0 : ax === 'y' ? 1 : 2), [obj, ax, v, kk]); };
    this.animatePoseInner(dt);
    this.anim.overlay(this.rig, this._setPose);
    for (const [obj, ax, v, kk] of pend.values()) obj.rotation[ax] = damp(obj.rotation[ax], v, kk, dt);
  }

  animatePoseInner(dt) {
    this.updateFace(dt);
    const p = this.p, R = this.rig;
    p.wasRunning = !!p.inRun;
    p.inRun = false;
    // (the board is tucked away while a jetpack or Rail Launch carries you: it comes back on touchdown)
    const deckOn = (this.hover > 0 && !(this.state === 'running' && (this.pw.jetpack > 0 || this.headstart > 0))) || (this.state === 'menu' && !!this.previewDeck);
    // on the track bed the feet land on the sleeper tops, not in the gravel between them
    const onBed = !deckOn && p.y < 0.05 && this.state !== 'menu';
    R.root.position.set(p.x, p.y + (deckOn ? 0.3 : 0) + (onBed ? 0.07 : 0), 0);
    // squash & stretch: >0 squashed after landing, <0 stretched on take-off
    this.squash = damp(this.squash, 0, 9, dt);
    const sq = this.squash;
    R.root.scale.set(1.12 * (1 + sq * 0.14), 1.12 * (1 - sq * 0.18), 1.12 * (1 + sq * 0.14));
    R.deck.visible = deckOn;
    if (deckOn && this.board.trail && this.board.trail !== 'none' && (this.state === 'running' || this.state === 'menu')) this.deckTrail(dt, R.root.position, this.state === 'menu');
    this.deckArc(deckOn && this.state === 'running' && this.hover > 0, p);
    if (deckOn) {
      R.deck.rotation.z = damp(R.deck.rotation.z, clamp(-p.vx * 0.03, -0.4, 0.4), 10, dt);
      R.deck.rotation.x = Math.sin(this.time * 4) * 0.04;
      R.deck.position.y = 0.04 + Math.sin(this.time * 3) * 0.03;
    }
    this.deckShowcase(R);
    R.bubble.visible = this.pw.shield > 0;
    if (R.bubble.visible) {
      R.bubbleMat.uniforms.time.value = this.time;
      R.bubbleMat.uniforms.alpha.value = this.pw.shield < 2 && Math.sin(this.time * 30) > 0 ? 0.4 : 1;
    }
    R.root.visible = !(p.invuln > 0 && this.state === 'running' && this.pw.turbo <= 0 && this.headstart <= 0 && Math.floor(this.time * 14) % 2 === 0);

    const tOn = this.state === 'running' && this.pw.turbo > 0;
    const fOn = this.state === 'running' && this.flow && !tOn;
    this.trail.material.color.setHex(tOn ? 0xff4df0 : 0x3ff6ff);
    // FLOW shows as sparkles only; Turbo gets a thin streak at foot level. A big glow sprite behind a
    // forward-running character sits between it and the camera and hides it.
    this.trail.material.opacity = damp(this.trail.material.opacity, tOn ? 0.45 : 0, 8, dt);
    if (fOn && Math.random() < 0.55 * dt * 60) this.particles.emit(p.x + (Math.random() < 0.5 ? -0.55 : 0.55) + (Math.random() - 0.5) * 0.3, p.y + 0.3 + Math.random() * 1.3, 0.2, Math.random() < 0.5 ? 0x3ff6ff : 0xff4df0, 1, 1.2, 0.18, 0.16, { vz: 9 });
    // FLOW lights the track up on the beat (city.js) and pulls two light ribbons behind the runner
    this.city.flowK = damp(this.city.flowK || 0, fOn ? 1 : 0, fOn ? 4 : 1.6, dt);
    this.city.beat = this.audio.beat() ?? (this.time * 2) % 1;
    this.updateRibbons(dt, fOn);
    // the trail streams out behind the runner, low and to the side of the camera's line, so it never hides them
    this.trail.position.set(p.x, p.y + 0.18, 1.6);
    this.trail.scale.set(1.1 + Math.random() * 0.2, 0.55, 1);
    if (tOn && Math.random() < 0.6 * dt * 60) this.particles.emit(p.x + (Math.random() < 0.5 ? -0.5 : 0.5), p.y + 0.3 + Math.random() * 0.9, 0.2, 0xff4df0, 1, 1.5, 0.2, 0.18, { vz: 10 });

    const k = 18;
    const set = this._setPose;
    const dx = laneX(p.lane) - p.x;

    if (this.state === 'intro') { this.animateIntro(R, set, dt); return; }
    if (this.state === 'menu') {
      const b = Math.sin(this.time * 2);
      // in the locker the runner turns slowly on a turntable; on the home screen it faces you
      const locker = this.menuView === 'chars' && !this.previewDeck;
      // (it pauses, facing you, for a runner's entrance and emotes, then carries on)
      const posing = this.heroT != null || !!this.emote;
      if (locker && posing) { const tw = Math.round((this.turn || 0) / (Math.PI * 2)) * Math.PI * 2; this.turn = damp(this.turn || 0, tw, 6, dt); }
      else if (locker) this.turn = (this.turn || 0) + dt * 0.55; else this.turn = 0;
      const faceY = locker ? Math.PI + 0.25 + this.turn : Math.PI + 0.25 + Math.sin(this.time * 0.4) * 0.2;
      R.root.rotation.set(0, locker ? faceY : damp(R.root.rotation.y, faceY, 3, dt), 0);
      R.spin.rotation.set(0, 0, 0);
      R.spin.position.y = 0.85;
      R.spin.scale.setScalar(1);
      R.body.rotation.y = Math.PI;
      R.hips.position.y = 0.81 + b * 0.008;
      R.hips.rotation.y = 0;
      set(R.torso, 'x', 0.02 + b * 0.02); set(R.torso, 'y', 0); set(R.torso, 'z', 0);
      set(R.head, 'y', Math.sin(this.time * 0.7) * 0.35); set(R.head, 'x', -0.05);
      set(R.hipL, 'x', 0); set(R.hipR, 'x', 0); set(R.hipL, 'z', -0.06); set(R.hipR, 'z', 0.06);
      set(R.kneeL, 'x', 0); set(R.kneeR, 'x', 0);
      // the entrance when you browse to a runner (showcase.js)
      if (this.heroT != null && !this.emote) {
        this.heroT += dt;
        set(R.shoulderL, 'x', 0.05); set(R.shoulderL, 'z', -0.15); set(R.elbowL, 'x', -0.2);
        set(R.shoulderR, 'z', 0.15); set(R.shoulderR, 'x', 0.05); set(R.elbowR, 'x', -0.2);
        if (heroPose(this.spec.id, R, set, this.heroT, this.anim)) { this.heroFace(this.heroT); return; }
        this.heroT = null;
      }
      // idle acts: wave, stretch, the runner's own idle, bounce on the spot
      const act = Math.floor(this.time / 5) % 4, at = this.time % 5;
      const on = at > 0.4 && at < 3.2;
      set(R.shoulderL, 'x', 0.05); set(R.shoulderL, 'z', -0.15); set(R.elbowL, 'x', -0.2);
      set(R.shoulderR, 'z', 0.15, 8); set(R.shoulderR, 'x', 0.05); set(R.elbowR, 'x', -0.2);
      R.ankleL.rotation.x = R.ankleR.rotation.x = 0;
      if (on) this.anim.hands = [[0, 1], [1, 1], [0, 0], [2, 2]][act];
      if (on && act === 0) this.anim.wrist = [0, Math.sin(this.time * 14) * 0.35];
      if (on && act === 0) { set(R.shoulderR, 'z', 2.6, 10); set(R.shoulderR, 'x', 0, 10); set(R.elbowR, 'x', -0.4 + Math.sin(this.time * 14) * 0.5, 20); }
      if (on && act === 1) { set(R.shoulderL, 'z', -2.9, 6); set(R.shoulderR, 'z', 2.9, 6); set(R.elbowL, 'x', -0.3, 6); set(R.elbowR, 'x', -0.3, 6); set(R.torso, 'x', -0.12, 4); R.hips.position.y = 0.81 + Math.sin(Math.min(1, (at - 0.4) / 1.2) * Math.PI) * 0.03; }
      if (on && act === 2) idlePose(this.spec.id, R, set, at, this.anim, this.time);
      if (this.emote) { if (this.playEmotePose(R, set, dt)) return; }
      if (on && act === 3) {
        const bnc = Math.abs(Math.sin(this.time * 7));
        R.hips.position.y = 0.76 + bnc * 0.05;
        set(R.kneeL, 'x', 0.35 - bnc * 0.3, 25); set(R.kneeR, 'x', 0.35 - bnc * 0.3, 25); set(R.hipL, 'x', -0.18 + bnc * 0.15, 25); set(R.hipR, 'x', -0.18 + bnc * 0.15, 25);
        set(R.shoulderL, 'x', -0.4 * Math.sin(this.time * 7), 20); set(R.shoulderR, 'x', 0.4 * Math.sin(this.time * 7), 20); set(R.elbowL, 'x', -1.3, 10); set(R.elbowR, 'x', -1.3, 10);
      }
      return;
    }

    R.root.rotation.z = damp(R.root.rotation.z, p.wall ? p.wall.side * 0.75 : clamp(-p.vx * 0.016, -0.35, 0.35), 14, dt); // (feet on a wall-run billboard: leaning back over the track)
    if (!(p.grounded && this.hover <= 0 && p.roll <= 0 && this.pw.jetpack <= 0 && this.headstart <= 0)) {
      R.ankleL.rotation.x = damp(R.ankleL.rotation.x, 0.3, 12, dt); R.ankleR.rotation.x = damp(R.ankleR.rotation.x, 0.3, 12, dt);
    }
    R.body.rotation.y = Math.PI + (this.hover > 0 && p.grounded ? 0.55 : 0);

    if (this.isCaptured()) { this.anim.capturedPose(R, set, dt); return; } // dangling in the drone's beam
    if (this.state === 'dying' || this.state === 'gameover') { this.anim.crashPose(R, set, dt); return; }
    // (just after the intro this is the runner turning round to sprint off, so a little slower)
    R.root.rotation.y = damp(R.root.rotation.y, clamp(p.vx * 0.012, -0.3, 0.3), this.introRamp < 1 ? 7 : 10, dt);
    R.spin.scale.setScalar(1);
    R.spin.position.y = 0.85;
    set(R.shoulderL, 'z', -0.1); set(R.shoulderR, 'z', 0.1); set(R.hipL, 'z', 0); set(R.hipR, 'z', 0);
    set(R.head, 'x', -0.08);
    if (this.state === 'countdown' && p.grounded && this.anim.countdownPose(R, set, dt)) return;
    if (this.pw.jetpack > 0 || this.headstart > 0) { this.anim.jetPose(R, set, dt); return; }

    if (p.roll > 0 && this.pw.jetpack <= 0) {
      if (p.grounded && this.state === 'running' && Math.random() < 0.7) this.particles.emit(p.x + (Math.random() - 0.5) * 0.4, p.y + 0.08, 0.35, Math.random() < 0.6 ? 0xffc46a : 0xffffff, 1, 2.2, 0.16, 0.25, { vz: 5, up: 0.4, grav: 9 });
      this.anim.hands = [2, 2];
      const t = 1 - p.roll / ROLL_T;
      // tuck in over the first tenth of a second and open out over the last, instead of snapping into a
      // ball; the roll itself eases in and out of its turn
      const k = smooth(clamp(Math.min((ROLL_T - p.roll) / 0.1, p.roll / 0.13), 0, 1));
      R.spin.rotation.x = -smooth(t) * Math.PI * 2;
      R.spin.position.y = 0.85 - 0.35 * k;
      R.spin.scale.setScalar(1 - 0.18 * k);
      const r = 26;
      set(R.hipL, 'x', -1.7, r); set(R.hipR, 'x', -1.7, r);
      set(R.kneeL, 'x', 2.3, r); set(R.kneeR, 'x', 2.3, r);
      set(R.shoulderL, 'x', -1.4, r); set(R.shoulderR, 'x', -1.4, r);
      set(R.elbowL, 'x', -1.6, r); set(R.elbowR, 'x', -1.6, r);
      set(R.torso, 'x', 0.6, r);
      return;
    }
    // (falling after a jetpack, a vent launch and Rex's glide pose the spin themselves: anim.airPose)
    const ownSpin = !p.grounded && (this.anim.jetFall >= 0 || p.trick === 'vent' || this.abil.kind === 'glide');
    if (!ownSpin && (p.grounded || (p.trick !== 'flip' && p.trick !== 'spin'))) {
      R.spin.rotation.x = damp(R.spin.rotation.x, 0, 22, dt);
      R.spin.rotation.y = damp(R.spin.rotation.y, 0, 22, dt);
    }
    if (!ownSpin && (p.grounded || p.trick !== 'side')) R.spin.rotation.z = damp(R.spin.rotation.z, 0, 22, dt);

    if (!p.grounded) {
      const up = p.vy > 0;
      const t = p.trickT;
      set(R.torso, 'y', 0);
      R.hips.rotation.y = damp(R.hips.rotation.y, 0, 14, dt);
      if (p.pound) {
        // tuck tight and drive downwards
        set(R.torso, 'x', 0.7, 20); set(R.hipL, 'x', -1.6, 20); set(R.hipR, 'x', -1.6, 20); set(R.kneeL, 'x', 2.2, 20); set(R.kneeR, 'x', 2.2, 20);
        set(R.shoulderL, 'x', -0.3, 20); set(R.shoulderR, 'x', -0.3, 20); set(R.shoulderL, 'z', -0.4, 20); set(R.shoulderR, 'z', 0.4, 20);
        set(R.elbowL, 'x', -2.0, 20); set(R.elbowR, 'x', -2.0, 20);
        this.anim.hands = [2, 2];
        return;
      }
      if (this.anim.airPose(R, set, dt)) return;
      this.anim.hands = { star: [1, 1], split: [1, 1], spin: [0, 0], side: [2, 2], flip: [2, 2] }[p.trick] || [2, 1];
      // the first instant off the ground: still extended from the push-off
      if (p.air < 0.1 && p.vy > 0 && p.trick !== 'flip') {
        set(R.hipL, 'x', -0.35, 22); set(R.hipR, 'x', 0.35, 22); set(R.kneeL, 'x', 0.5, 22); set(R.kneeR, 'x', 0.15, 22);
        set(R.ankleL, 'x', 0.3, 22); set(R.ankleR, 'x', 0.8, 22);
        set(R.shoulderL, 'x', -1.3, 22); set(R.shoulderR, 'x', 0.4, 22); set(R.torso, 'x', 0.2, 16);
        return;
      }
      if (p.trick === 'vault' && this.vaultT > 0) {
        // speed vault: one hand planted on the barrier, legs swung through to the side
        const k = 26;
        R.hips.rotation.y = damp(R.hips.rotation.y, 0.7, 18, dt);
        set(R.shoulderL, 'x', -1.1, k); set(R.shoulderL, 'z', -0.15, k); set(R.elbowL, 'x', -0.05, k);
        set(R.shoulderR, 'z', 1.3, k); set(R.shoulderR, 'x', -0.3, k); set(R.elbowR, 'x', -0.5, k);
        set(R.hipL, 'x', -1.5, k); set(R.hipR, 'x', -1.2, k); set(R.kneeL, 'x', 1.1, k); set(R.kneeR, 'x', 0.7, k);
        set(R.torso, 'x', 0.35, k); set(R.torso, 'y', -0.25, k);
        this.anim.hands = [1, 2];
        return;
      }
      switch (p.trick) {
        case 'side':
          R.spin.rotation.z = -p.sideDir * smooth(Math.min(1, t / 0.5)) * Math.PI * 2;
          set(R.hipL, 'x', -1.3); set(R.hipR, 'x', -1.3); set(R.kneeL, 'x', 1.9); set(R.kneeR, 'x', 1.9);
          set(R.shoulderL, 'z', -0.5); set(R.shoulderR, 'z', 0.5); set(R.shoulderL, 'x', -1.0); set(R.shoulderR, 'x', -1.0);
          set(R.elbowL, 'x', -1.5); set(R.elbowR, 'x', -1.5); set(R.torso, 'x', 0.35);
          break;
        case 'split':
          set(R.hipL, 'x', -1.3, 14); set(R.hipR, 'x', 1.0, 14); set(R.kneeL, 'x', 0.2); set(R.kneeR, 'x', 0.3);
          set(R.shoulderL, 'z', -1.4); set(R.shoulderR, 'z', 1.4); set(R.elbowL, 'x', -0.2); set(R.elbowR, 'x', -0.2);
          set(R.torso, 'x', 0.15);
          break;
        case 'star':
          set(R.hipL, 'z', -0.7); set(R.hipR, 'z', 0.7); set(R.hipL, 'x', 0); set(R.hipR, 'x', 0);
          set(R.kneeL, 'x', 0.1); set(R.kneeR, 'x', 0.1);
          set(R.shoulderL, 'z', -2.4); set(R.shoulderR, 'z', 2.4); set(R.elbowL, 'x', 0); set(R.elbowR, 'x', 0);
          set(R.torso, 'x', -0.1);
          break;
        case 'spin':
          R.spin.rotation.y = Math.min(1, t / 0.6) * Math.PI * 2;
          set(R.hipL, 'x', -0.9); set(R.hipR, 'x', -0.4); set(R.kneeL, 'x', 1.4); set(R.kneeR, 'x', 1.0);
          set(R.shoulderL, 'z', -0.9); set(R.shoulderR, 'z', 0.9); set(R.elbowL, 'x', -1.2); set(R.elbowR, 'x', -1.2);
          break;
        case 'flip':
          R.spin.rotation.x = -Math.min(1, t / 0.85) * Math.PI * 2;
          set(R.hipL, 'x', -1.5); set(R.hipR, 'x', -1.5); set(R.kneeL, 'x', 2.0); set(R.kneeR, 'x', 2.0);
          set(R.shoulderL, 'x', -1.2); set(R.shoulderR, 'x', -1.2); set(R.elbowL, 'x', -1.4); set(R.elbowR, 'x', -1.4);
          break;
        default: // tuck
          set(R.hipL, 'x', up ? -1.2 : -0.5, 14); set(R.hipR, 'x', up ? 0.3 : -0.1, 14);
          set(R.kneeL, 'x', 1.5); set(R.kneeR, 'x', up ? 1.1 : 0.6);
          set(R.shoulderL, 'x', -2.3, 10); set(R.shoulderR, 'x', -1.6, 10);
          set(R.elbowL, 'x', -0.4); set(R.elbowR, 'x', -0.6);
          set(R.torso, 'x', 0.2);
      }
      return;
    }
    if (p.grind) {
      // side-on grind stance: knees bent, arms out, tiny balance wobble
      const wob = Math.sin(this.time * 9) * 0.06 + Math.sin(this.time * 23) * 0.025;
      R.hips.rotation.y = damp(R.hips.rotation.y, 1.2, 14, dt);
      R.hips.position.y = damp(R.hips.position.y, 0.64 + Math.abs(wob) * 0.2, 14, dt);
      set(R.torso, 'y', -0.55, 12); set(R.torso, 'x', 0.25, 12); set(R.torso, 'z', wob * 1.5, 12);
      set(R.head, 'y', -0.65, 10); set(R.head, 'x', -0.1, 10);
      set(R.hipL, 'x', -0.45, 14); set(R.hipR, 'x', 0.15, 14); set(R.kneeL, 'x', 0.85, 14); set(R.kneeR, 'x', 0.75, 14);
      R.ankleL.rotation.x = -(R.hipL.rotation.x + R.kneeL.rotation.x);
      R.ankleR.rotation.x = -(R.hipR.rotation.x + R.kneeR.rotation.x);
      set(R.shoulderL, 'z', -1.2 + wob * 3, 12); set(R.shoulderR, 'z', 1.2 + wob * 3, 12);
      set(R.shoulderL, 'x', -0.2, 12); set(R.shoulderR, 'x', -0.2, 12);
      set(R.elbowL, 'x', -0.35, 12); set(R.elbowR, 'x', -0.35, 12);
      this.anim.hands = [1, 1];
      this.anim.chest.z = -wob * 2; this.anim.wrist = [wob * 4, -wob * 4];
      p.wasRunning = false;
      return;
    }
    if (this.hover > 0) {
      // surfing the deck: crouch deeper with speed, carve into lane changes, arms riding the balance
      const carve = clamp(p.vx / 12, -1, 1), pump = Math.sin(this.time * 3);
      const crouch = clamp((this.speed - 16) / 20, 0, 1) * 0.25;
      set(R.torso, 'x', 0.15 + crouch, 10); set(R.torso, 'y', -0.3 + carve * 0.25, 10); set(R.torso, 'z', carve * 0.3, 10);
      set(R.hipL, 'x', -0.5 - crouch, 10); set(R.hipR, 'x', 0.1, 10); set(R.kneeL, 'x', 0.8 + crouch * 1.6 + pump * 0.06, 10); set(R.kneeR, 'x', 0.7 + crouch * 1.4 - pump * 0.06, 10);
      R.ankleL.rotation.x = -(R.hipL.rotation.x + R.kneeL.rotation.x) * 0.6; R.ankleR.rotation.x = -(R.hipR.rotation.x + R.kneeR.rotation.x) * 0.6;
      set(R.shoulderL, 'z', -0.9 - Math.max(0, carve) * 0.6 + pump * 0.08, 10); set(R.shoulderR, 'z', 0.9 + Math.max(0, -carve) * 0.6 - pump * 0.08, 10);
      set(R.shoulderL, 'x', -0.2 + carve * 0.3, 10); set(R.shoulderR, 'x', 0.2 + carve * 0.3, 10);
      set(R.elbowL, 'x', -0.4, 10); set(R.elbowR, 'x', -0.4, 10);
      set(R.head, 'y', 0.3 - carve * 0.2, 8); set(R.head, 'x', -0.12, 8);
      R.hips.position.y = 0.76 - crouch * 0.18 + pump * 0.02;
      R.root.rotation.z = damp(R.root.rotation.z, -carve * 0.22, 8, dt);
      this.anim.hands = [1, 1];
      this.anim.chest.y = -carve * 0.15;
      return;
    }
    // Run cycle. Each foot is on the ground for about a third of its stride, like a real run. (Matching
    // the planted foot exactly to 20-40 m/s of track left it down for a frame or two, so the runner
    // looked like they were running on air.)
    const cadence = clamp(2.35 + this.speed * 0.055, 2.65, 4.1);  // strides per second (3.39: a touch quicker, less slow-motion)
    const half = 0.3;                                             // half the planted sweep
    const duty = clamp(0.38 - (this.speed - 17) * 0.0025, 0.32, 0.38); // fraction of a stride a foot is planted
    const prevPh = p.gait || 0;
    p.gait = (prevPh + dt * cadence) % 1;
    // ease into the run for a moment after landing, then follow the solved pose exactly
    p.runBlend = p.wasRunning ? Math.min(1, (p.runBlend || 0) + dt / 0.17) : 0;
    p.inRun = true;
    const exact = p.runBlend >= 1;
    const turbo = this.pw.turbo > 0;
    this.landCrouch = Math.max(0, (this.landCrouch || 0) - dt * 4);
    const hipBase = (turbo ? 0.69 : 0.72) - this.landCrouch * 0.14;
    const lift = 0.32 + Math.min(0.2, this.speed * 0.006);
    const legs = [[R.hipL, R.kneeL, R.ankleL, 0], [R.hipR, R.kneeR, R.ankleR, 0.5]];
    // pelvis: dips while a foot is planted, rises through the flight
    const w = (p.gait * 2) % 1, wd = duty * 2; // one step per half stride
    const hipY = w < wd ? hipBase - 0.035 * Math.sin(Math.PI * w / wd) : hipBase + 0.05 * Math.sin(Math.PI * (w - wd) / (1 - wd));
    R.hips.position.y = exact ? hipY : damp(R.hips.position.y, hipY, 22, dt);
    const fwd = [];
    for (const [hip, knee, ankle, off] of legs) {
      const u = (p.gait + off) % 1;
      const pu = (prevPh + off) % 1;
      let z, y, toe;
      if (u < duty) {
        const t = u / duty;
        z = half - 2 * half * t;          // sweeps back exactly as fast as the ground moves
        y = -R.hips.position.y;            // on the ground
        toe = 0;
        if (pu > u && this.state === 'running') this.footContact(off === 0 ? -1 : 1);
      } else {
        const t = (u - duty) / (1 - duty);
        // kick back, swing through, reach forward, then come straight down onto the ground
        z = -half + 2 * half * smooth(clamp((t - 0.1) / 0.7, 0, 1)) - 0.22 * Math.sin(Math.PI * Math.min(1, t * 2));
        const up = t < 0.8 ? Math.sin(Math.PI * 0.5 * Math.min(1, t / 0.4)) : 1 - smooth((t - 0.8) / 0.2);
        y = -R.hips.position.y + lift * up + 0.16 * Math.sin(Math.PI * Math.min(1, t * 1.7));
        toe = 0.5 * Math.sin(Math.PI * t);  // toes point down in the air
      }
      const [hx, kx] = legIK(z, y);
      if (exact) { hip.rotation.x = hx; knee.rotation.x = kx; } else { set(hip, 'x', hx, 28); set(knee, 'x', kx, 28); }
      ankle.rotation.x = -(hip.rotation.x + knee.rotation.x) + toe; // keep the sole level
      fwd.push(z / half);
    }
    // arms swing with the opposite leg, torso counter-twists (harder when sprinting; swept back on a rush pad)
    const pumpA = turbo ? 1.15 : 0.8;
    if (this.rush > 0) {
      set(R.shoulderL, 'x', 0.95 + 0.1 * fwd[1], 20); set(R.shoulderR, 'x', 0.95 + 0.1 * fwd[0], 20);
      set(R.elbowL, 'x', -0.15, 20); set(R.elbowR, 'x', -0.15, 20);
      this.anim.hands = [1, 1]; this.anim.wrist = [0.5, 0.5];
    } else {
      set(R.shoulderL, 'x', -pumpA * fwd[1], 30); set(R.shoulderR, 'x', -pumpA * fwd[0], 30);
      set(R.elbowL, 'x', -1.35 + 0.25 * fwd[1], 30); set(R.elbowR, 'x', -1.35 + 0.25 * fwd[0], 30);
    }
    set(R.torso, 'x', (turbo ? 0.5 : this.rush > 0 ? 0.62 : 0.24) + this.landCrouch * 0.25); set(R.torso, 'y', 0.16 * (fwd[0] - fwd[1]) * 0.5, 30);
    // side-step: lean into the dodge, arms out for balance
    const side = clamp(p.vx / 15, -1, 1);
    set(R.torso, 'z', side * 0.22, 18);
    set(R.shoulderL, 'z', -0.1 - Math.max(0, side) * 0.9 - this.landCrouch * 0.5, 18);
    set(R.shoulderR, 'z', 0.1 + Math.max(0, -side) * 0.9 + this.landCrouch * 0.5, 18);
    R.hips.rotation.y = -0.1 * (fwd[0] - fwd[1]) * 0.5;
    // glance back over the shoulder when the drone starts chasing
    const lookBack = p.chase > 3.9 && !this.introChase;
    set(R.head, 'y', lookBack ? 1.3 : -0.06 * (fwd[0] - fwd[1]), lookBack ? 12 : 20);
    if (lookBack) { set(R.torso, 'y', 0.35, 12); this.anim.chest.y = 0.3; }
    set(R.head, 'x', -0.08 - (R.hips.position.y - hipBase) * 0.6, 20); // eyes stay level through the bob
    if (this.rush > 0) set(R.head, 'x', -0.45, 14);
    if (p.stumble > 0) { set(R.shoulderL, 'z', -1.2 - Math.sin(this.time * 30) * 0.5, 30); set(R.shoulderR, 'z', 1.2 + Math.sin(this.time * 30) * 0.5, 30); }
  }

  footContact(side) {
    const p = this.p;
    if (this.save.settings.footsteps !== false) {
      const surface = p.y > 3 ? 'roof' : this.city.district.snow ? 'snow' : this.city.district.id === 'beach' && Math.abs(p.x) > 4 ? 'wood' : 'gravel';
      this.audio.footstep(surface, side);
    }
    const fx = p.x + side * 0.14;
    if ((this.city.wet || 0) > 0.5 && this.city.tunnelFactor < 0.5) this.particles.emit(fx, p.y + 0.08, 0.15, 0xcfe4ff, 3, 1.6, 0.25, 0.3, { up: 0.6, vz: this.speed * 0.8, grav: 9 });
    else if (p.y < 0.1 && Math.random() < 0.8) this.particles.emit(fx, 0.06, 0.2, 0xa89c8a, 2, 0.9, 0.45, 0.45, { additive: false, up: 0.3, vz: this.speed * 0.85, grav: 0.5 });
  }

  updateDrone(dt) {
    if (this.boss.active && this.state !== 'dying' && this.state !== 'gameover' && this.state !== 'menu') { if (this.state !== 'running') this.boss.drawFx(); return; } // the Warden flies itself (boss.js)
    const d = this.drone;
    const p = this.p;
    if (this.state === 'intro') {
      // drops in from high above the camera, hovers over the runner with its searchlight on
      const t = this.introT, arrive = t > 0.95;
      d.root.position.x = damp(d.root.position.x, p.x - 0.45, 3, dt);
      d.root.position.y = damp(d.root.position.y, arrive ? 3.75 + Math.sin(this.time * 3) * 0.12 : 12, arrive ? 3.2 : 6, dt);
      d.root.position.z = damp(d.root.position.z, arrive ? -0.9 : 9, 3, dt);
      d.root.rotation.z = Math.sin(this.time * 2) * 0.06;
      const lit = t > 1.35;
      this.beam.visible = lit;
      if (lit) {
        this.beam.material.color.setHex(0xcfe8ff);
        this.beam.position.set(d.root.position.x + 0.2, d.root.position.y - 1.7, d.root.position.z + 0.45);
        this.beam.material.opacity = 0.075 + Math.sin(this.time * 9) * 0.015; // a soft wash: the runner's face must still read
      }
      for (const r of d.rotors) r.rotation.y += dt * 40;
      d.siren.material.color.setHex(t > 1.2 && Math.sin(this.time * 12) > 0 ? 0x2060ff : t > 1.2 ? 0xff2040 : 0x333333);
      return;
    }
    const chasing = (p.chase > 0 && this.state === 'running') || this.state === 'dying' || this.state === 'gameover';
    let tz = chasing ? (TEMPO.tight ? -0.6 : 0.5) : 16; // chasing: just behind the runner, well clear of the camera
    const caught = this.isCaptured();
    if (this.state === 'dying' || this.state === 'gameover') tz = caught ? 0.2 : 3;
    if (this.state === 'menu') tz = 40;
    // retreating: wait until it has climbed clear before pulling back past the camera
    const climbing = !chasing && (this.state === 'running' || this.state === 'countdown') && d.root.position.y < p.y + 9;
    d.root.position.z = damp(d.root.position.z, climbing ? Math.min(tz, d.root.position.z) : tz, caught || this.state === 'dying' ? 6 : 2.5, dt);
    // while chasing, hover up and to the right: menacing but never blocking the track ahead
    d.root.position.x = damp(d.root.position.x, p.x + (chasing && this.state === 'running' ? (TEMPO.tight ? 1.4 : 1.6) : 0), caught ? 7 : 4, dt);
    // after a chase it climbs away over the top of the view rather than flying back through the camera
    const away = !chasing && !caught && (this.state === 'running' || this.state === 'countdown');
    d.root.position.y = damp(d.root.position.y, p.y + (caught ? 3.4 : this.state === 'dying' ? 4.6 : chasing ? (TEMPO.tight ? 3.6 : 6.6) : away ? 11 : 2.4) + Math.sin(this.time * 3) * 0.15, away ? 3 : caught ? 7 : 5, dt);
    // never through the lens: while it is still level with or behind the camera (swooping in from
    // behind), it passes over the top of the view, then drops into place
    const cp = this.camera.position, dp = d.root.position;
    if (this.state === 'running' && dp.z > cp.z - 2.6) dp.y = Math.max(dp.y, cp.y + 2.2);
    this.beam.visible = caught;
    if (caught) {
      this.beam.material.color.setHex(0xff2a40);
      this.beam.position.set(d.root.position.x, d.root.position.y - 1.7, d.root.position.z);
      this.beam.material.opacity = 0.22 + Math.sin(this.time * 18) * 0.08;
    }
    d.root.rotation.z = (p.x - d.root.position.x) * -0.2;
    for (const r of d.rotors) r.rotation.y += dt * 40;
    d.siren.material.color.setHex(Math.sin(this.time * 12) > 0 ? 0x2060ff : 0xff2040);
  }

  // where the obstacle that ended the run is now (z), or null
  killZ() {
    if (this.deathReason === 'caught') return this.drone.root.position.z;
    return this.killer ? -(this.killer.front - this.dist) : null;
  }

  updateKillGlow(dt) {
    const show = (this.state === 'dying' || this.state === 'gameover') && (this.killer || this.deathReason === 'caught');
    this.killGlow.visible = !!show;
    if (!show) return;
    const o = this.killer, kz = this.killZ();
    if (this.deathReason === 'caught') this.killGlow.position.copy(this.drone.root.position);
    else this.killGlow.position.set(o.x, o.kind === 'train' ? TRAIN_H * 0.55 : 1.3, kz + 0.4);
    const k = o && o.kind === 'train' ? 5.5 : 3.6;
    this.killGlow.scale.set(k, k, 1);
    this.killGlow.material.opacity = 0.55 + Math.sin(this.time * 9) * 0.25;
  }

  // Recorded soundtrack (if bundled): pick the song for this moment. Menu, Warden and GLITCH switch at
  // once; a district, weather or jetpack change has to hold for a moment so a short flight or a
  // passing shower doesn't flip songs back and forth.
  musicSlot() {
    const st = this.state;
    if (st === 'menu' || st === 'gameover') return 'menu';
    if (st !== 'running' && st !== 'intro') return null; // paused, crashing: keep what plays
    if (this.boss && this.boss.active) return 'warden_boss';
    // the opening song hands over a little before its end, so the next song mixes in instead of starting cold
    if (this.opener && this.audio.endedSlot !== 'opener' && !(this.audio.tracks && this.audio.tracks.remaining('opener') < 9)) return 'opener';
    if (this.mode === 'glitch' || (this.glitch && this.glitch.inVoid)) return 'glitch_mode';
    if (this.mode === 'daily' || this.mode === 'weekly') return 'rush_mode';
    const d = this.city.district ? this.city.district.id : 'downtown';
    if (this.pw.jetpack > 0 || d === 'beach' || (this.skyFeel && this.skyFeel.alt > 0.5)) return 'coastal_sky';
    if (d === 'foundry' || d === 'frost') return 'industrial';
    if ((this.city.night || 0) > 0.6 || (this.rainVis || 0) > 0.35 || d === 'neon' || d === 'harbor') return 'night_neon';
    return 'core_day';
  }

  updateMusicSlot(dt) {
    if (!this.audio.trackManifest) return;
    const want = this.musicSlot();
    if (!want || want === this.audio.slot) { this._slotWant = null; return; }
    const now = want === 'menu' || want === 'warden_boss' || want === 'glitch_mode' || this.audio.slot === 'warden_boss' || this.audio.slot === 'menu' || !this.audio.slot || this.audio.endedSlot === this.audio.slot;
    // held in real seconds (a slow frame rate must not stretch it)
    const t = performance.now() / 1000;
    if (this._slotWant !== want) { this._slotWant = want; this._slotSince = t; }
    if (now || t - this._slotSince > 1.5) {
      // menu -> run: the run song drops as the runner sets off (after the intro, if it plays)
      const opts = {};
      if (this.audio.slot === 'menu' && want !== 'menu') {
        opts.delay = this.state === 'intro' ? Math.max(0.6, INTRO_RUN - this.introT + 0.1) : 0.9;
        opts.fromTop = want === 'opener';
      }
      this.audio.setMusicSlot(want, opts);
      this._slotWant = null;
    }
  }

  updateCamera(dt) {
    if (this.photo) { this.photo.camera(this.camera); return; }
    const p = this.p;
    const pos = this._cp || (this._cp = new THREE.Vector3()), look = this._cl || (this._cl = new THREE.Vector3());
    let k = 7;
    if (this.state === 'menu') {
      if (this.menuView === 'chars' && this.previewDeck && this.deckEdit) { pos.set(0, 0.9, 4.0); look.set(0, 0.9, 0); }
      else if (this.menuView === 'chars' && this.previewDeck) { pos.set(1.8, 2.6, 3.2); look.set(0, 0.7, 0); }
      else if (this.menuView === 'chars') { pos.set(0.9, 1.5, 3.6); look.set(0.1, 1.2, 0); }
      else { pos.set(1.9, 2.1, 5.2); look.set(0.3, 1.5, 0); }
      this.camera.fov = damp(this.camera.fov, Math.min(this.baseFov, 58), 4, dt);
      k = 3.5;
    } else if (this.state === 'intro') {
      // in front of the runner, looking back at them; it tilts up when the drone arrives
      const t = this.introT;
      const push = Math.min(1, t / INTRO_RUN);
      pos.set(p.x + 2.3 - push * 0.6, 1.5 + (t > 1.1 ? 0.3 : 0), 7.2 - push * 1.4);
      look.set(p.x - 0.35, t < 1.1 ? 1.0 : 2.05, 0);
      this.camera.fov = damp(this.camera.fov, 52, 3, dt);
      k = 3;
    } else if ((this.state === 'dying' || this.state === 'gameover') && !this.reducedMotion() && !(this.state === 'dying' && this.deathReason !== 'caught' && p.dead < 0.16)) {
      // crash replay: swing round to the side so you can see what you ran into
      const kz = this.killZ();
      // pick the side once per crash: one with no train or stack beside you (or behind, where the
      // camera swings through); if both are walled in, look down from above the roofs
      if (!this.crashCam) {
        const tall = (o) => o.kind === 'train' || o.kind === 'block' || o.kind === 'car' || o.kind === 'island';
        const clear = (sd) => !this.world.obs.some((o) => !o.dead && tall(o) && Math.sign(o.x - p.x) === sd && Math.abs(o.x - p.x) < 5.6
          && o.front <= this.dist + 1.5 && o.front + o.len >= this.dist - 8 && (o.top ?? TRAIN_H) > p.y + 0.4);
        const pref = p.x > 0.5 ? -1 : 1;
        this.crashCam = clear(pref) ? { side: pref } : clear(-pref) ? { side: -pref } : { side: 0 };
      }
      const side = this.crashCam.side;
      if (side) pos.set(p.x + side * 3.4, p.y + 2.3, 4.6);
      else pos.set(p.x, Math.max(p.y, TRAIN_H) + 3.6, 5.4);
      const cap = this.isCaptured() ? 1 : 0;
      pos.y += cap * 0.8;
      look.set(p.x * 0.5 + (this.killer ? this.killer.x * 0.5 : p.x * 0.5), 1.4 + cap * 1.4, kz === null ? -2 : kz * 0.5 * (1 - cap * 0.6));
      k = 4;
    } else {
      const flying = this.pw.jetpack > 0 || this.headstart > 0;
      if (flying) { pos.set(p.x * 0.78, p.y + 2.6, 9.4); look.set(p.x * 0.88, p.y - 0.6, -10); }
      else {
        const spd = TEMPO.tight ? clamp((this.speed - 12) / 12, 0, 1) : clamp((this.speed - 16) / 16, 0, 1);
        const calm = this.reducedMotion();
        const bob = p.grounded && this.state === 'running' && !calm ? Math.sin((p.gait || 0) * Math.PI * 4) * 0.045 : 0;
        const dip = calm ? 0 : (this.landCrouch || 0) * 0.35;
        // follow the level you're standing on in full (skyway decks and towers), and only part of a jump
        // above it, so hops stay calm but the camera climbs a sky tower with you
        const floor = (p.standH || 0) >= SKY_H - 0.5 ? p.standH : 0;
        this.camFloor = damp(this.camFloor || 0, floor, 2.5, dt);
        const above = p.y - this.camFloor;
        // close enough that the painted runner reads (about a fifth of the screen), high enough to see the track ahead
        const T = TEMPO;
        pos.set(p.x * 0.8, T.camUp + this.camFloor + above * 0.6 + bob - dip + spd * T.camSpdUp, T.camBack + spd * T.camSpdBack);
        look.set(p.x * 0.88, T.lookY + this.camFloor + above * 0.78 - dip * 0.5, T.lookZ);
        // under a higher deck (sky towers), keep the camera below it so it never looks down through the floor above
        let cap = Infinity, lift = -Infinity;
        for (const o of this.world.obs) {
          if (o.kind !== 'sky' || o.dead || Math.abs(o.x - p.x) > o.halfW + 1) continue;
          if (o.front > this.dist + 6 || o.front + o.len < this.dist - 11) continue;
          // a sloped deck: its height where the camera is, not at its front
          const hd = o.rise ? o.h + o.rise * clamp((this.dist - pos.z - o.front) / o.len, 0, 1) : o.h;
          if (hd > p.y + 1.2 && hd <= p.y + 7) cap = Math.min(cap, hd - 0.75);
          else if (o.rise && hd > p.y - 0.5 && hd <= p.y + 1.2) lift = Math.max(lift, hd + 1.1); // about to step onto it: go over, not through
        }
        if (pos.y > cap) { look.y -= (pos.y - cap) * 0.5; pos.y = cap; }
        else if (pos.y < lift) { look.y += (lift - pos.y) * 0.5; pos.y = lift; }
        // up on a walkway: never let the camera sink into the deck behind you (rolling, landing dips,
        // the follow height still catching up after a climb)
        if (p.y > 1 && cap === Infinity) {
          const fl = this.world.supportAt(pos.x, this.dist - pos.z, pos.y + 1.2, false);
          if (fl > 0.5 && pos.y < fl + 1.1) { look.y += (fl + 1.1 - pos.y) * 0.5; pos.y = fl + 1.1; }
        }
        // high up: pull back a little and tip the view down so you see the drop, with a slow wind sway
        const hk = this.skyFeel ? this.skyFeel.alt : 0;
        if (hk > 0.01 && pos.y < cap - 0.5) {
          pos.z += hk * 1.3; pos.y += hk * 0.45; look.y -= hk * 0.5;
          if (!calm) pos.x += Math.sin(this.time * 0.7) * 0.09 * hk;
        }
      }
      const sp = TEMPO.tight ? clamp((this.speed - 12) / 12, 0, 1) : clamp((this.speed - 15) / 17, 0, 1);
      this.fovKick = Math.max(0, this.fovKick - dt * 2);
      const extra = (this.reducedMotion() ? sp * 2 : sp * TEMPO.fovSpeed + (this.pw.turbo > 0 ? 9 : 0) + (this.headstart > 0 ? 10 : 0) + (this.pw.jetpack > 0 ? 3 : 0) + (this.abil.t > 0 && this.abil.dur > 1 ? 4 : 0) + (this.flow ? 4 : 0) + (this.transit && this.transit.inTube ? 6 : 0) + this.fovKick * 6) + (this.skyFeel ? this.skyFeel.alt * 5 : 0);
      this.camera.fov = damp(this.camera.fov, this.baseFov + extra, 3, dt);
    }
    const easing = this.camEase > 0 && this.state === 'running';
    if (easing) { this.camEase -= dt; k = Math.min(k, 2.6); } // sweep from the intro shot
    // straight back to the menu (quit, Run Over → home): cut to the menu shot, no swing across the city
    if (this.camSnap) { this.camSnap = false; this.camPos.copy(pos); this.camLook.copy(look); }
    this.camPos.x = damp(this.camPos.x, pos.x, k, dt);
    // dropping from a flight the camera keeps up, so the runner never leaves the bottom of the frame
    const dropping = p.vy < -5 && p.y > 1.2;
    this.camPos.y = damp(this.camPos.y, pos.y, this.state === 'running' && !easing ? (dropping ? 11 : 5) : k, dt);
    this.camPos.z = damp(this.camPos.z, pos.z, k * 0.7, dt);
    this.camLook.x = damp(this.camLook.x, look.x, k, dt);
    this.camLook.y = damp(this.camLook.y, look.y, k, dt);
    this.camLook.z = damp(this.camLook.z, look.z, k * 0.7, dt);
    this.camera.position.copy(this.camPos);
    // crash jolt: the view lurches into the impact for a split second before it swings round
    if (this.jolt > 0) {
      this.jolt = Math.max(0, this.jolt - dt / 0.18);
      if (this.save.settings.shake !== false && !this.reducedMotion()) {
        const j = Math.sin(this.jolt * Math.PI);
        this.camera.position.z -= j * 0.45; this.camera.position.y -= j * 0.16;
      }
    }
    if (this.save.settings.shake === false || this.reducedMotion()) this.shake = 0;
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      const s = this.shake * 0.6;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
    }
    // the city hides overhead gantries the camera is about to pass through
    this.city.camY = this.camPos.y; this.city.camZ = this.camPos.z;
    this.camera.lookAt(this.camLook);
    // a lean into lane changes, a touch more at speed (none with reduced motion)
    if (this.state === 'running' && !this.reducedMotion()) this.camera.rotateZ(clamp(p.vx * (0.0016 + clamp((this.speed - 14) / 20, 0, 1) * 0.0012), -0.06, 0.06));
    // a Dutch tilt while you run along a wall
    this.wallRoll = damp(this.wallRoll || 0, p.wall && !this.reducedMotion() ? -p.wall.side * 0.1 : 0, 6, dt);
    if (Math.abs(this.wallRoll) > 0.001) this.camera.rotateZ(this.wallRoll);
    this.glitch.cameraRoll(this.camera);
    this.camera.updateProjectionMatrix();
    // the world curves away ahead: slow S-bends left and right and a crest you run over. Only in a
    // run (the menus and photo mode stay straight), faded in and out, and off with reduced motion.
    const bendOn = !window.__noBend && (this.state === 'running' || this.state === 'intro' || this.state === 'paused' || this.state === 'gameover') && !this.photo && !this.reducedMotion() && this.save.settings.curve !== false;
    this.bendK = damp(this.bendK || 0, bendOn ? 1 : 0, 1.5, dt);
    const sway = Math.sin(this.dist / 74) * 0.7 + Math.sin(this.dist / 31 + 1.3) * 0.3;
    const bs = window.__bendScale ?? 1;
    setBend(0.0019 * sway * this.bendK * bs, 0.0006 * this.bendK * bs);

    const sup = this.world.supportAt(p.x, this.dist, p.y);
    this.shadow.position.set(p.x, sup + 0.1, 0.1);
    const hgt = p.y - sup;
    // the soft contact shadow stays even with real shadows on: it's what makes the feet look planted
    this.shadow.visible = true;
    this.shadow.scale.setScalar(clamp(1 - hgt * 0.05, 0.55, 1));
    // in the air it stays dark and readable (it's your landing guide), only softening with real height
    this.shadow.material.opacity = hgt > 0.3 ? clamp(1 - hgt * 0.035, 0.62, 0.95) : this.renderer.shadowMap.enabled ? 0.55 : 1;
    // the crisp landing marker only appears once you're properly off the ground
    const air = this.state === 'running' ? clamp((hgt - 0.35) / 0.8, 0, 1) : 0;
    this.shadowCore.visible = air > 0.01;
    this.shadowCore.position.set(p.x, sup + 0.11, 0.1);
    this.shadowCore.scale.setScalar(clamp(1.1 - hgt * 0.025, 0.75, 1.1));
    this.shadowCore.material.opacity = air * 0.8;
  }
}

function gpuName(gl) {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  } catch (e) { return 'unknown GPU'; }
}
