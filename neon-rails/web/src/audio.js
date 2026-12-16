// Sound effects are synthesized with WebAudio. Music is synthesized too, unless a recorded
// soundtrack is bundled in assets/music (tracks.js): then its songs play and the synth is silent.
import { Music } from './music.js';
import { Tracks, loadMusicManifest } from './tracks.js';

export class Audio {
  constructor() {
    this.ctx = null;
    this.sound = true;
    this.music = true;
    this.lastCoin = 0;
    this.jetNode = null;
    this.intensity = 0; // 0 menu, 1 running
    this.themeId = 'menu';
    this.coinStyle = 'chime';
    this.rainLevel = 0;
    this.slot = null;
    // Until we know whether a recorded soundtrack is bundled, the synthesized music stays silent
    this.manifestState = 'pending';
    loadMusicManifest().then((m) => {
      this.trackManifest = m;
      this.manifestState = m ? 'ok' : 'none';
      if (m && this.ctx) this.initTracks();
      else this.applySynth();
    });
  }

  initTracks() {
    if (this.tracks || !this.trackManifest || !this.ctx) return;
    this.stingBus = this.ctx.createGain(); this.stingBus.gain.value = 0.9; this.stingBus.connect(this.mus);
    this.tracks = new Tracks(this.ctx, this.mus, this.trackManifest, {
      riser: (at, dur, tonic) => this.transRiser(at, dur, tonic),
      impact: (at, tonic) => this.transImpact(at, tonic),
      cancel: () => this.transCancel(),
    });
    this.tracks.onDrop = () => { if (this.onDrop) this.onDrop(); };
    this.tracks.onBad = () => this.applySlot();
    this.watchT = 0;
    this.tracks.onEnded = (slot) => { this.endedSlot = slot; };
    this.applySlot();
  }

  // ---- transition sounds for the recorded songs, in the incoming song's key (tonic: 0 = C)
  note(tonic, oct) { return 440 * Math.pow(2, (tonic - 9) / 12 + (oct - 4)); }
  transNode(src, gain) { (this._trans || (this._trans = [])).push({ src, gain }); src.onended = () => { this._trans = this._trans.filter((x) => x.src !== src); }; }
  transCancel() {
    const t = this.ctx.currentTime;
    for (const { src, gain } of this._trans || []) {
      try { gain.gain.cancelScheduledValues(t); gain.gain.setValueAtTime(gain.gain.value, t); gain.gain.linearRampToValueAtTime(0, t + 0.04); src.stop(t + 0.05); } catch (e) { /* already stopped */ }
    }
    this._trans = [];
  }

  // a build: noise sweeping up plus a detuned power chord rising an octave, cut dead at the drop
  transRiser(at, dur, tonic) {
    const c = this.ctx, end = at + dur;
    const n = c.createBufferSource(); n.buffer = this.pink || this.noise; n.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.3;
    bp.frequency.setValueAtTime(350, at); bp.frequency.exponentialRampToValueAtTime(7500, end);
    const ng = c.createGain(); ng.gain.setValueAtTime(0.0001, at); ng.gain.exponentialRampToValueAtTime(0.26, end - 0.02); ng.gain.linearRampToValueAtTime(0, end);
    n.connect(bp); bp.connect(ng); ng.connect(this.stingBus);
    n.start(at); n.stop(end + 0.05); this.transNode(n, ng);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2;
    lp.frequency.setValueAtTime(260, at); lp.frequency.exponentialRampToValueAtTime(5200, end);
    const tg = c.createGain(); tg.gain.setValueAtTime(0.0001, at); tg.gain.exponentialRampToValueAtTime(0.075, end - 0.02); tg.gain.linearRampToValueAtTime(0, end);
    lp.connect(tg); tg.connect(this.stingBus);
    for (const [semi, det] of [[0, -9], [7, 6], [12, 3]]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.detune.value = det;
      const f = this.note(tonic, 3) * Math.pow(2, semi / 12);
      o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(f * 2, end);
      o.connect(lp); o.start(at); o.stop(end + 0.05); this.transNode(o, tg);
    }
  }

  // the drop: a sub boom on the key note, a kick, a power-chord stab and a crash
  transImpact(at, tonic) {
    const c = this.ctx;
    const env = (g, peak, len) => { g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(peak, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, at + len); };
    const f2 = this.note(tonic, 2);
    // sub on the key note (plus its octave, which phone speakers can actually play)
    for (const [mul, peak, len] of [[1, 0.4, 1.2], [2, 0.2, 0.6]]) {
      const o = c.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(f2 * mul * 2, at); o.frequency.exponentialRampToValueAtTime(f2 * mul, at + 0.07);
      const g = c.createGain(); env(g, peak, len);
      o.connect(g); g.connect(this.stingBus); o.start(at); o.stop(at + len + 0.05); this.transNode(o, g);
    }
    // kick click
    const k = c.createOscillator(); k.type = 'sine';
    k.frequency.setValueAtTime(190, at); k.frequency.exponentialRampToValueAtTime(48, at + 0.06);
    const kg = c.createGain(); env(kg, 0.35, 0.2);
    k.connect(kg); kg.connect(this.stingBus); k.start(at); k.stop(at + 0.25); this.transNode(k, kg);
    // stab: root, fifth and octave through a closing low-pass
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 3;
    lp.frequency.setValueAtTime(3200, at); lp.frequency.exponentialRampToValueAtTime(500, at + 0.45);
    const sg = c.createGain(); env(sg, 0.09, 0.6);
    lp.connect(sg); sg.connect(this.stingBus);
    for (const [semi, det] of [[0, -7], [7, 5], [12, 0]]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.detune.value = det;
      o.frequency.value = this.note(tonic, 3) * Math.pow(2, semi / 12);
      o.connect(lp); o.start(at); o.stop(at + 0.7); this.transNode(o, sg);
    }
    // crash
    const n = c.createBufferSource(); n.buffer = this.pink || this.noise; n.loop = true;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2600;
    const ng = c.createGain(); env(ng, 0.2, 1.4);
    n.connect(hp); hp.connect(ng); ng.connect(this.stingBus); n.start(at); n.stop(at + 1.5); this.transNode(n, ng);
  }

  // Recorded soundtrack: which song should play ('menu', 'core_day', 'warden_boss', ...).
  setMusicSlot(slot, opts) {
    if (slot === this.slot) return;
    this.slot = slot;
    this.applySlot(opts);
  }

  applySlot(opts) {
    if (!this.tracks) return;
    this.tracks.setRunning(this.music, !!this.suspended);
    this.tracks.play(this.slot, opts);
    this.applySynth();
  }

  // the synthesized music plays only when there is no recorded soundtrack, or none of it will play
  synthOn() { return this.manifestState === 'none' || (!!this.tracks && this.tracks.dead); }
  applySynth() {
    if (!this.synthBus || !this.ctx) return;
    const on = this.synthOn();
    this.synthBus.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, on ? 0.4 : 0.1);
  }

  // Pick the soundtrack: 'menu' or a district id. Switches land on the next bar line.
  setTheme(id) {
    this.themeId = id;
    // alternate between a district's song and its B-side on each visit
    this.visits = this.visits || {};
    let song = id;
    if (id !== 'menu') { this.visits[id] = (this.visits[id] || 0) + 1; if (this.visits[id] % 2 === 0) song = id + '_b'; }
    if (this.musicEngine) this.musicEngine.play(song);
  }

  // extra music layer while FLOW or a Coin Frenzy is on
  setHype(on) { this.hype = on; if (this.musicEngine) this.musicEngine.hype = on; }
  // style level 0..4 (see style.js); -1 = outside a run, the song as recorded
  setStyle(level) {
    if (!this.styleHi || level === this._style) return;
    this._style = level;
    const hi = level < 0 ? 0 : [-2, -1, 0, 1.2, 2.4][level], lo = level < 0 ? 0 : [0, 0, 0, 0.8, 2.2][level];
    const t = this.ctx.currentTime;
    this.styleHi.gain.setTargetAtTime(hi, t, 0.35);
    this.styleLo.gain.setTargetAtTime(lo, t, 0.35);
  }
  // the percussion stem for a Warden fight and FLOW
  setDrive(on) { this.drive = on; if (this.musicEngine) this.musicEngine.drive = on; }
  // inside a tunnel everything gets a little muffled; on the way out it opens up smoothly
  setTunnel(k) {
    if (!this.tunnelLP || Math.abs(k - (this._tun ?? -1)) < 0.03) return;
    this._tun = k;
    this.tunnelLP.frequency.setTargetAtTime(18000 - 12500 * k, this.ctx.currentTime, 0.35);
  }

  // Layered rain: a low wash, a high hiss and a pre-mixed loop of stereo droplets.
  // Everything is a few looping sources, and gains are only touched a few times a second,
  // so heavy rain never floods the audio thread (that caused crackles on phones).
  rain(level) {
    this.rainLevel = this.sound ? level : 0;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.rainLevel > 0.02 && !this.rainBed) {
      const c = this.ctx;
      const mk = (buf, type, freq, q) => {
        const s = c.createBufferSource(); s.buffer = buf; s.loop = true;
        const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
        const g = c.createGain(); g.gain.value = 0;
        s.connect(f); f.connect(g); g.connect(this.sfx);
        s.start(0, Math.random() * 1.5);
        return { s, f, g };
      };
      if (!this.dropBuf) this.dropBuf = this.makeDrops();
      this.rainBed = {
        wash: mk(this.pink, 'lowpass', 1300, 0.5),
        hiss: mk(this.pink, 'bandpass', 3600, 0.55), // (no longer open to the very top: a softer hiss)
        drops: mk(this.dropBuf, 'highpass', 900, 0.5),
      };
      this.rainSet = -1;
      this.gust = 0;
      this.gustT = 0;
    }
    const R = this.rainBed;
    if (!R) return;
    // only re-target when the level really changed, and clear old automation first
    if (Math.abs(this.rainLevel - this.rainSet) > 0.05 || (this.rainLevel <= 0.02 && this.rainSet > 0)) {
      const up = this.rainLevel > this.rainSet;
      this.rainSet = this.rainLevel;
      const L = this.rainLevel;
      for (const [k, v] of [['wash', 0.22], ['hiss', 0.032], ['drops', 0.3]]) {
        const gp = R[k].g.gain;
        gp.cancelScheduledValues(now);
        gp.setValueAtTime(gp.value, now);
        gp.linearRampToValueAtTime(L * v, now + (up ? 1.4 : 0.6)); // coming out of a tunnel: fade back in
      }
    }
    if (this.rainLevel <= 0.02) {
      const old = this.rainBed; this.rainBed = null;
      for (const k of ['wash', 'hiss', 'drops']) old[k].s.stop(now + 0.8);
    }
  }

  // pre-rendered 4s stereo loop of individual droplets (bandpassed clicks, random pitch, pan and loudness)
  makeDrops() {
    const c = this.ctx, sr = c.sampleRate, len = sr * 4;
    const buf = c.createBuffer(2, len, sr);
    const L = buf.getChannelData(0), Rr = buf.getChannelData(1);
    const count = 1400;
    for (let i = 0; i < count; i++) {
      const at = Math.floor(Math.random() * (len - 2000));
      const dur = Math.floor(sr * (0.004 + Math.random() * 0.02));
      const amp = (0.05 + Math.random() * 0.25) * (Math.random() < 0.06 ? 2.5 : 1);
      const pan = Math.random();
      const f = 2000 + Math.random() * 5000;
      const w = (2 * Math.PI * f) / sr;
      for (let k = 0; k < dur; k++) {
        const env = Math.exp(-k / (dur * 0.25));
        const v = (Math.random() * 2 - 1) * 0.5 * env * amp + Math.sin(w * k) * env * amp * 0.5;
        L[at + k] += v * (1 - pan);
        Rr[at + k] += v * pan;
      }
    }
    return buf;
  }

  // up on the skyways: wind rises with the height (a slow, swelling band of noise), and the music
  // gets a little more air (a touch more reverb). k: 0 on the track .. 1 on the cloud run.
  setAltitude(k) {
    if (!this.ctx || !this.pink) return;
    if (Math.abs(k - (this._altK ?? -1)) < 0.03 && !(k === 0 && this._altK > 0)) return;
    this._altK = k;
    const c = this.ctx, now = c.currentTime;
    if (!this.windBed && k > 0.02) {
      const src = c.createBufferSource(); src.buffer = this.pink; src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 650; f.Q.value = 0.8;
      const g = c.createGain(); g.gain.value = 0;
      // a slow swell, like gusts going past
      const lfo = c.createOscillator(); lfo.frequency.value = 0.11;
      const lg = c.createGain(); lg.gain.value = 260;
      lfo.connect(lg); lg.connect(f.frequency);
      const amp = c.createOscillator(); amp.frequency.value = 0.07;
      const ag = c.createGain(); ag.gain.value = 0.35;
      const swell = c.createGain(); swell.gain.value = 0.65;
      amp.connect(ag); ag.connect(swell.gain);
      src.connect(f); f.connect(swell); swell.connect(g); g.connect(this.sfx);
      src.start(0, Math.random() * 2); lfo.start(); amp.start();
      this.windBed = { src, g, lfo, amp };
    }
    if (this.windBed) {
      const gp = this.windBed.g.gain;
      gp.cancelScheduledValues(now);
      gp.setTargetAtTime(k * k * 0.2 + k * 0.05, now, 0.6);
    }
    if (this.musicEngine) {
      const v = this.musicEngine.verbOut.gain;
      v.cancelScheduledValues(now);
      v.setTargetAtTime(0.28 + k * 0.14, now, 0.8);
    }
  }

  // slow gusts: at most every 0.4s, with old automation cleared
  rainTick() {
    const R = this.rainBed;
    if (!R || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now < this.gustT) return;
    this.gustT = now + 0.4;
    this.gust = Math.max(-1, Math.min(1, this.gust * 0.9 + (Math.random() - 0.5) * 0.6));
    const fp = R.wash.f.frequency;
    fp.cancelScheduledValues(now);
    fp.setValueAtTime(fp.value, now);
    fp.linearRampToValueAtTime(1150 + this.gust * 450, now + 0.4);
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      // 'balanced' gives the audio thread a slightly bigger buffer than the default low-latency
      // mode, so a busy phone doesn't drop samples (crackles); effects still feel instant
      try { this.ctx = new AC({ latencyHint: 'balanced' }); } catch (e) { this.ctx = new AC(); }
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.85;
      // gentle bus compression keeps music + effects punchy and even
      this.comp = this.ctx.createDynamicsCompressor();
      this.comp.threshold.value = -16; this.comp.knee.value = 12; this.comp.ratio.value = 3.5;
      this.comp.attack.value = 0.004; this.comp.release.value = 0.18;
      this.tunnelLP = this.ctx.createBiquadFilter(); this.tunnelLP.type = 'lowpass'; this.tunnelLP.frequency.value = 18000; this.tunnelLP.Q.value = 0.5;
      this.master.connect(this.tunnelLP); this.tunnelLP.connect(this.comp);
      this.comp.connect(this.ctx.destination);
      // Android can suspend or 'interrupt' the context on its own (a notification sound, audio focus,
      // a call ending): while the game is in the foreground, get it running again straight away
      const kick = () => {
        if (this.suspended || !this.ctx || this.ctx.state === 'running' || this.ctx.state === 'closed') return;
        const p = this.ctx.resume(); if (p && p.catch) p.catch(() => {});
        clearTimeout(this._kickT); this._kickT = setTimeout(kick, 400); // keep trying until it takes
      };
      this.ctx.onstatechange = kick;
      this._kick = kick;
      this.sfx = this.ctx.createGain();
      this.sfx.gain.value = this.sound === false ? 0 : 0.9 * (this.sfxVol ?? 1);
      this.sfx.connect(this.master);
      this.mus = this.ctx.createGain();
      this.mus.gain.value = 0.0;
      // STYLE: the music opens up as your style level climbs (a high shelf for air, a low shelf for
      // weight at NEON). Gentle on purpose: the song never sounds broken at the bottom level.
      this.styleHi = this.ctx.createBiquadFilter(); this.styleHi.type = 'highshelf'; this.styleHi.frequency.value = 5200; this.styleHi.gain.value = 0;
      this.styleLo = this.ctx.createBiquadFilter(); this.styleLo.type = 'lowshelf'; this.styleLo.frequency.value = 110; this.styleLo.gain.value = 0;
      this.mus.connect(this.styleHi); this.styleHi.connect(this.styleLo); this.styleLo.connect(this.master);
      // dropout meter: listens to the music bus and logs any stretch of digital silence while a song
      // should be playing (Settings shows it), so a cut-out on a real phone shows up as a number
      try { this.meter = this.ctx.createAnalyser(); this.meter.fftSize = 2048; this.mus.connect(this.meter); this.meterBuf = new Float32Array(2048); } catch (e) { this.meter = null; }
      this.dropouts = { n: 0, longest: 0, last: null };
      // shared noise buffer
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      // stereo pink noise (Paul Kellet filter) for natural-sounding rain
      const plen = this.ctx.sampleRate * 3;
      this.pink = this.ctx.createBuffer(2, plen, this.ctx.sampleRate);
      for (let chn = 0; chn < 2; chn++) {
        const d = this.pink.getChannelData(chn);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < plen; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
          b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
          d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
          b6 = w * 0.115926;
        }
      }
      this.synthBus = this.ctx.createGain();
      this.synthBus.gain.value = this.manifestState === 'none' ? 1 : 0;
      this.synthBus.connect(this.mus);
      this.musicEngine = new Music(this.ctx, this.synthBus, this.noise);
      this.musicEngine.songId = '';
      this.musicEngine.play(this.themeId);
      this.musicEngine.hype = !!this.hype;
      this.musicEngine.drive = !!this.drive;
      this.musicEngine.setCalm(this.intensity === 0);
      this.setMusicLevel(this.intensity, 1.6); // the music bus starts silent; swell in the menu song
      this.startTimer();
      this.initTracks();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  // the scheduler timer only runs while the app is in the foreground
  startTimer() { if (!this.timer) this.timer = setInterval(() => this.schedule(), 25); }
  suspend() {
    this.suspended = true;
    if (this.tracks) this.tracks.setRunning(this.music, true);
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
  }
  resume() {
    this.suspended = false;
    if (!this.ctx) return;
    if (this.tracks) this.tracks.setRunning(this.music, false);
    this.startTimer();
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  // muting cuts running loops (rain, jetpack, grind) straight away instead of at their next change
  setSound(on) {
    this.sound = on;
    if (!on) { this.jet(false); this.grind(false); this.rain(0); }
    if (this.sfx) {
      // also silences one-shots that are still ringing out (thunder, crash tails)
      const t = this.ctx.currentTime, gp = this.sfx.gain;
      gp.cancelScheduledValues(t);
      gp.setValueAtTime(gp.value, t);
      gp.linearRampToValueAtTime(on ? 0.9 * (this.sfxVol ?? 1) : 0, t + 0.05);
    }
  }

  // volume sliders (0..1) for the music and effects buses
  setVolumes(music, sfx) {
    this.musicVol = music; this.sfxVol = sfx;
    if (this.ctx) { this.setSound(this.sound); this.setMusicLevel(this.intensity); }
  }

  setMusicLevel(level, fadeIn = 0) {
    this.intensity = level;
    if (!this.ctx) return;
    const target = this.music ? (level ? 0.62 : 0.5) * (this.musicVol ?? 1) : 0;
    const t = this.ctx.currentTime;
    this.mus.gain.cancelScheduledValues(t);
    if (fadeIn) { this.mus.gain.setValueAtTime(0.0001, t); this.mus.gain.linearRampToValueAtTime(target, t + fadeIn); } // first start: a slow swell, no jump in
    else this.mus.gain.setTargetAtTime(target, t, 0.3);
    if (this.musicEngine) this.musicEngine.setCalm(!level && this.themeId !== 'menu');
    if (this.tracks) this.tracks.setRunning(this.music, !!this.suspended);
  }

  // where we are in the current beat (0 on the beat), from whichever music is playing
  clock() { return this.ctx && this.music && this.tracks && this.tracks.active ? this.tracks.clock() : null; }

  beat() {
    if (!this.ctx) return null;
    if (this.tracks && this.tracks.active) return this.tracks.beat();
    return this.musicEngine && this.musicEngine.beat ? this.musicEngine.beat(this.ctx.currentTime) : null;
  }

  // Voice budget: every one-shot registers how long it rings. When a lot is going on at once (FLOW
  // coins, rain, a boss fight, trains) the small stuff (footsteps, whooshes, extra chimes) is skipped
  // so a phone's audio thread never runs out of time and starts to crackle.
  voice(dur, low = false) {
    const now = this.ctx.currentTime, v = this.vEnds || (this.vEnds = []);
    let n = 0;
    for (let i = 0; i < v.length; i++) if (v[i] > now) v[n++] = v[i];
    v.length = n;
    if (n >= (low ? 14 : 30)) return false;
    v.push(now + dur);
    return true;
  }

  // ---------- primitive voices ----------
  tone(freq, dur, { type = 'sine', vol = 0.3, slide = 0, attack = 0.005, when = 0, dest } = {}) {
    if (!this.ctx || !this.voice(dur + when)) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.sfx);
    o.start(t); o.stop(t + dur + 0.02);
  }

  // soft footsteps that change with the surface underfoot
  footstep(surface, side) {
    if (!this.sound || !this.ctx || !this.voice(0.12, true)) return;
    const c = this.ctx, t = c.currentTime;
    const pan = c.createStereoPanner ? c.createStereoPanner() : null;
    const out = (node) => { if (pan) { pan.pan.value = side * 0.15; node.connect(pan); pan.connect(this.sfx); } else node.connect(this.sfx); };
    const g = c.createGain();
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter();
    const v = 0.85 + Math.random() * 0.3;
    if (surface === 'snow') { f.type = 'bandpass'; f.frequency.value = 2400 * v; f.Q.value = 0.8; g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09); }
    else if (surface === 'wood') { f.type = 'bandpass'; f.frequency.value = 600 * v; f.Q.value = 2; g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07); this.tone(170 * v, 0.06, { type: 'triangle', vol: 0.03 }); }
    else if (surface === 'roof') { f.type = 'bandpass'; f.frequency.value = 1500 * v; f.Q.value = 3; g.gain.setValueAtTime(0.03, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06); this.tone(880 * v, 0.07, { type: 'triangle', vol: 0.012 }); }
    else { f.type = 'lowpass'; f.frequency.value = 1300 * v; g.gain.setValueAtTime(0.045, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06); }
    s.connect(f); f.connect(g); out(g);
    s.start(t, Math.random() * 0.8); s.stop(t + 0.12);
  }

  // a train rushing past on one side
  whoosh(side, power = 1) {
    if (!this.sound || !this.ctx || !this.voice(0.8, true)) return;
    const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.pink || this.noise;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9;
    f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(2200, t + 0.18); f.frequency.exponentialRampToValueAtTime(400, t + 0.7);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22 * power, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
    s.connect(f); f.connect(g);
    if (c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.setValueAtTime(side * 0.4, t); p.pan.linearRampToValueAtTime(side * 0.95, t + 0.6);
      g.connect(p); p.connect(this.sfx);
    } else g.connect(this.sfx);
    s.start(t, Math.random()); s.stop(t + 0.8);
  }

  // soft bell: sine fundamental + a quiet inharmonic partial, fast attack, smooth decay
  chime(f, dur, vol, when = 0, attack = 0.004) {
    if (!this.ctx || !this.voice(dur + when)) return;
    const c = this.ctx, t = c.currentTime + when;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const a = c.createOscillator(); a.type = 'sine'; a.frequency.value = f;
    const b = c.createOscillator(); b.type = 'sine'; b.frequency.value = f * 2.76;
    const bg = c.createGain(); bg.gain.setValueAtTime(0.25, t); bg.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.4);
    a.connect(g); b.connect(bg); bg.connect(g);
    const pan = c.createStereoPanner ? c.createStereoPanner() : null;
    if (pan) { pan.pan.value = (Math.random() - 0.5) * 0.3; g.connect(pan); pan.connect(this.sfx); } else g.connect(this.sfx);
    a.start(t); b.start(t); a.stop(t + dur + 0.02); b.stop(t + dur + 0.02);
  }

  noiseBurst(dur, { vol = 0.3, freq = 1000, q = 1, type = 'bandpass', slide = 0, when = 0, dest } = {}) {
    if (!this.ctx || !this.voice(dur + when)) return;
    const t = this.ctx.currentTime + when;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (slide) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest || this.sfx);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }

  // ---------- game sfx ----------
  play(name) {
    if (!this.sound || !this.ctx) return;
    switch (name) {
      case 'coin': {
        if (this.coinStyle === 'off') break;
        const now = performance.now();
        // dense coin lines: never more than ~14 chimes a second
        if (now - (this.lastCoinSound || 0) < 85) break;
        const streak = now - this.lastCoin < 600;
        this.lastCoin = now; this.lastCoinSound = now;
        if (this.coinStyle === 'soft') {
          this.chime(784 * (streak ? 1.12 : 1), 0.12, 0.032);
          break;
        }
        // a gentle bell that walks up and back down a pentatonic scale instead of climbing forever
        const scale = [0, 2, 4, 7, 9, 12, 9, 7, 4, 2];
        this.coinIdx = streak ? ((this.coinIdx || 0) + 1) % scale.length : 0;
        const f = 1046.5 * Math.pow(2, scale[this.coinIdx] / 12);
        this.chime(f, 0.22, 0.056, 0, 0.012); // a softer attack: no click on every coin
        break;
      }
      case 'trip':
        this.noiseBurst(0.25, { vol: 0.3, freq: 700, type: 'lowpass' });
        this.tone(220, 0.15, { type: 'triangle', vol: 0.15, slide: -90 });
        this.noiseBurst(0.35, { vol: 0.12, freq: 2500, q: 0.8, when: 0.05 });
        break;
      case 'jump':
        this.tone(260, 0.22, { type: 'sine', vol: 0.25, slide: 420 });
        this.noiseBurst(0.18, { vol: 0.08, freq: 1800, slide: 1500 });
        break;
      case 'roll':
        this.noiseBurst(0.3, { vol: 0.2, freq: 2400, slide: -2000, q: 2 });
        break;
      case 'lane':
        this.noiseBurst(0.12, { vol: 0.1, freq: 3000, q: 1.5, slide: -1500 });
        break;
      case 'land':
        this.noiseBurst(0.08, { vol: 0.12, freq: 400, type: 'lowpass' });
        break;
      case 'stumble':
        this.tone(140, 0.25, { type: 'square', vol: 0.18, slide: -80 });
        this.noiseBurst(0.2, { vol: 0.25, freq: 600, type: 'lowpass' });
        break;
      case 'crash':
        this.noiseBurst(0.7, { vol: 0.5, freq: 1800, type: 'lowpass', slide: -1600 });
        this.tone(110, 0.6, { type: 'sawtooth', vol: 0.25, slide: -70 });
        this.tone(55, 0.8, { type: 'sine', vol: 0.4, slide: -20 });
        break;
      case 'power':
        [0, 4, 7, 12, 16].forEach((n, i) => this.tone(523 * Math.pow(2, n / 12), 0.18, { type: 'square', vol: 0.06, when: i * 0.05 }));
        break;
      case 'pwTick': // a power-up's last two seconds: a soft clock tick each half second
        this.tone(1760, 0.05, { type: 'square', vol: 0.035 });
        this.tone(880, 0.07, { type: 'triangle', vol: 0.04, when: 0.01 });
        break;
      case 'powerEnd':
        [12, 7, 3, 0].forEach((n, i) => this.tone(523 * Math.pow(2, n / 12), 0.15, { type: 'triangle', vol: 0.1, when: i * 0.06 }));
        break;
      case 'shieldBreak':
        this.noiseBurst(0.5, { vol: 0.35, freq: 5000, slide: -4000, q: 0.8 });
        this.tone(880, 0.4, { type: 'triangle', vol: 0.15, slide: -600 });
        break;
      case 'close':
        this.tone(1568, 0.12, { type: 'square', vol: 0.06 });
        this.tone(2093, 0.18, { type: 'square', vol: 0.06, when: 0.07 });
        break;
      case 'mission':
        [0, 4, 7].forEach((n) => this.tone(392 * Math.pow(2, n / 12), 0.6, { type: 'triangle', vol: 0.12 }));
        [12, 16, 19].forEach((n) => this.tone(392 * Math.pow(2, n / 12), 0.6, { type: 'square', vol: 0.04, when: 0.15 }));
        break;
      case 'click':
        this.tone(900, 0.05, { type: 'square', vol: 0.05 });
        break;
      case 'buy':
        this.tone(660, 0.1, { type: 'square', vol: 0.06 });
        this.tone(990, 0.2, { type: 'square', vol: 0.06, when: 0.08 });
        break;
      case 'deny':
        this.tone(200, 0.2, { type: 'square', vol: 0.08, slide: -60 });
        break;
      case 'train':
        this.tone(311, 0.5, { type: 'sawtooth', vol: 0.05 });
        this.tone(370, 0.5, { type: 'sawtooth', vol: 0.05 });
        break;
      case 'thunder':
        this.noiseBurst(2.2, { vol: 0.45, freq: 220, type: 'lowpass', slide: -150 });
        this.noiseBurst(0.4, { vol: 0.3, freq: 900, type: 'lowpass', when: 0.05 });
        this.tone(45, 1.8, { type: 'sine', vol: 0.3, slide: -15 });
        break;
      case 'slowIn':
        this.tone(600, 0.8, { type: 'sine', vol: 0.15, slide: -450 });
        this.noiseBurst(0.7, { vol: 0.08, freq: 3000, slide: -2600, q: 1.2 });
        break;
      case 'rattle':
        for (let i = 0; i < 5; i++) this.noiseBurst(0.05, { vol: 0.05, freq: 1200 + i * 150, q: 3, when: i * 0.06 });
        break;
      case 'firework':
        this.noiseBurst(0.6, { vol: 0.08, freq: 500, type: 'lowpass' });
        this.noiseBurst(0.9, { vol: 0.03, freq: 5000, type: 'highpass', when: 0.08 });
        break;
      case 'poundStart':
        this.noiseBurst(0.22, { vol: 0.12, freq: 900, slide: -700, q: 1.2 });
        break;
      case 'pound':
        this.tone(90, 0.45, { type: 'sine', vol: 0.45, slide: -55 });
        this.noiseBurst(0.35, { vol: 0.32, freq: 500, type: 'lowpass', slide: -380 });
        this.noiseBurst(0.5, { vol: 0.07, freq: 3200, q: 0.7, when: 0.02 });
        break;
      case 'sling':
        this.tone(180, 0.28, { type: 'triangle', vol: 0.2, slide: 900 });
        this.tone(360, 0.22, { type: 'sine', vol: 0.08, slide: 1400, when: 0.02 });
        this.noiseBurst(0.25, { vol: 0.08, freq: 2500, slide: 3000, q: 1.5 });
        break;
      case 'move': {
        // a bright two-note sting that steps up with the combo
        // up a pentatonic step per combo link; at FLOW it stays on top and sparkles
        const steps = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
        const lv = Math.max(1, this.comboLevel || 1), k = Math.min(lv - 1, steps.length - 1);
        const base = 523 * Math.pow(2, steps[k] / 12);
        this.chime(base, 0.18, 0.05);
        this.chime(base * 1.5, 0.26, 0.04);
        if (lv >= 8) this.chime(base * 2, 0.3, 0.025, 0.05);
        break;
      }
      case 'flow':
        [0, 4, 7, 11, 14].forEach((n, i) => this.chime(523 * Math.pow(2, n / 12), 0.5, 0.045, i * 0.05));
        this.noiseBurst(0.9, { vol: 0.07, freq: 600, slide: 5000, q: 0.8 });
        break;
      case 'speedup':
        this.noiseBurst(0.6, { vol: 0.1, freq: 400, slide: 4200, q: 1.2 });
        [0, 7, 12].forEach((n, i) => this.chime(880 * Math.pow(2, n / 12), 0.3, 0.035, 0.1 + i * 0.06));
        break;
      case 'abilityReady':
        [0, 7].forEach((n, i) => this.chime(1046 * Math.pow(2, n / 12), 0.25, 0.05, i * 0.07));
        break;
      case 'ability':
        this.noiseBurst(0.5, { vol: 0.12, freq: 300, slide: 3000, q: 1 });
        [0, 4, 7, 12].forEach((n, i) => this.tone(392 * Math.pow(2, n / 12), 0.25, { type: 'square', vol: 0.045, when: i * 0.04 }));
        break;
      case 'bell':
        for (let i = 0; i < 4; i++) { this.tone(1320, 0.18, { type: 'triangle', vol: 0.05, when: i * 0.22 }); this.tone(1980, 0.12, { type: 'sine', vol: 0.02, when: i * 0.22 }); }
        break;
      case 'tick':
        this.tone(1900 + Math.random() * 200, 0.025, { type: 'square', vol: 0.018 });
        break;
      case 'sticker':
        [0, 7, 12, 16, 19, 24].forEach((n, i) => this.chime(784 * Math.pow(2, n / 12), 0.3, 0.04, i * 0.045));
        break;
      case 'vent':
        this.noiseBurst(0.7, { vol: 0.28, freq: 900, slide: 2600, q: 0.7, type: 'bandpass' });
        this.tone(90, 0.25, { type: 'sine', vol: 0.3, slide: -40 });
        break;
      case 'rush':
        this.tone(220, 0.5, { type: 'sawtooth', vol: 0.06, slide: 660 });
        this.tone(330, 0.5, { type: 'square', vol: 0.03, slide: 990, when: 0.05 });
        this.noiseBurst(0.5, { vol: 0.1, freq: 1500, slide: 3000, q: 1 });
        break;
      case 'cache':
        [0, 4, 7, 12, 16].forEach((n, i) => this.chime(988 * Math.pow(2, n / 12), 0.22, 0.045, i * 0.04));
        this.noiseBurst(0.25, { vol: 0.2, freq: 400, type: 'lowpass' });
        break;
      case 'star':
        [0, 7, 12, 19, 24, 28].forEach((n, i) => this.chime(1175 * Math.pow(2, n / 12), 0.4, 0.04, i * 0.05));
        break;
      case 'crew':
        this.chime(660, 0.18, 0.06); this.chime(880, 0.25, 0.06, 0.12);
        this.noiseBurst(0.12, { vol: 0.12, freq: 2500, q: 2, when: 0.02 });
        break;
      case 'glitch': {
        // a crunchy digital stutter
        for (let i = 0; i < 4; i++) this.tone(200 + Math.random() * 1800, 0.03, { type: 'square', vol: 0.045, when: i * 0.035 + Math.random() * 0.01, slide: (Math.random() - 0.5) * 800 });
        this.noiseBurst(0.1, { vol: 0.1, freq: 2500 + Math.random() * 3500, q: 5 });
        break;
      }
      case 'layerDown':
        this.tone(900, 0.9, { type: 'sawtooth', vol: 0.07, slide: -820 });
        this.tone(450, 0.9, { type: 'square', vol: 0.04, slide: -400 });
        this.noiseBurst(0.9, { vol: 0.18, freq: 4000, slide: -3600, q: 0.8 });
        this.tone(55, 1.2, { type: 'sine', vol: 0.32, slide: -20, when: 0.25 });
        break;
      case 'layerUp':
        this.tone(200, 0.8, { type: 'sawtooth', vol: 0.07, slide: 1400 });
        this.tone(400, 0.8, { type: 'square', vol: 0.035, slide: 1200 });
        this.noiseBurst(0.8, { vol: 0.15, freq: 500, slide: 5000, q: 0.8 });
        [0, 4, 7, 12].forEach((n, i) => this.chime(880 * Math.pow(2, n / 12), 0.25, 0.035, 0.3 + i * 0.06));
        break;
      case 'bossAlarm':
        for (let i = 0; i < 3; i++) { this.tone(520, 0.28, { type: 'sawtooth', vol: 0.06, slide: 260, when: i * 0.34 }); this.tone(260, 0.28, { type: 'square', vol: 0.03, slide: 130, when: i * 0.34 }); }
        this.tone(48, 1.1, { type: 'sine', vol: 0.3, slide: -10 });
        break;
      case 'laserCharge':
        this.tone(180, 0.6, { type: 'sawtooth', vol: 0.035, slide: 1300 });
        this.tone(360, 0.6, { type: 'sine', vol: 0.05, slide: 2000 });
        break;
      case 'laserChargeLane':
        // lane lock: a low hum that swells and rises — "something is aiming at your lane"
        this.tone(55, 0.95, { type: 'sawtooth', vol: 0.05, slide: 165, attack: 0.5 });
        this.tone(110, 0.95, { type: 'sine', vol: 0.16, slide: 220, attack: 0.45 });
        this.noiseBurst(0.9, { vol: 0.05, freq: 160, slide: 260, q: 3, type: 'bandpass' });
        break;
      case 'laserChargeSweep':
        // sweep: a thin high whine that climbs — "a beam is coming across the track"
        this.tone(1800, 0.85, { type: 'sine', vol: 0.045, slide: 1800, attack: 0.3 });
        this.tone(2702, 0.85, { type: 'triangle', vol: 0.018, slide: 2400, attack: 0.35 });
        this.noiseBurst(0.85, { vol: 0.04, freq: 5000, slide: 3000, q: 6 });
        break;
      case 'ghostPass':
        [0, 4, 7, 12, 16].forEach((n, i) => this.chime(880 * Math.pow(2, n / 12), 0.28, 0.045, i * 0.035));
        this.noiseBurst(0.4, { vol: 0.06, freq: 2000, slide: 5000, q: 1 });
        break;
      case 'cellDrop':
        [0, 7, 12].forEach((n, i) => this.chime(698 * Math.pow(2, n / 12), 0.3, 0.05, i * 0.06));
        this.tone(220, 0.3, { type: 'triangle', vol: 0.05, slide: 440 });
        break;
      case 'cellZap':
        for (let i = 0; i < 5; i++) this.tone(300 + Math.random() * 2400, 0.05, { type: 'square', vol: 0.04, when: i * 0.04, slide: -200 });
        this.noiseBurst(0.45, { vol: 0.25, freq: 2600, slide: -2200, q: 1.2 });
        this.tone(80, 0.5, { type: 'sine', vol: 0.3, slide: -40 });
        [0, 4, 7].forEach((n, i) => this.chime(880 * Math.pow(2, n / 12), 0.3, 0.04, 0.2 + i * 0.05));
        break;
      case 'laserFire':
        this.tone(1400, 0.35, { type: 'sawtooth', vol: 0.06, slide: -1100 });
        this.noiseBurst(0.35, { vol: 0.2, freq: 3000, slide: -2000, q: 1.5 });
        this.tone(70, 0.4, { type: 'sine', vol: 0.3, slide: -30 });
        break;
      case 'bossDown':
        this.noiseBurst(1.0, { vol: 0.3, freq: 1200, slide: -1000, q: 0.6, type: 'lowpass' });
        this.tone(400, 1.0, { type: 'sawtooth', vol: 0.06, slide: -360 });
        [0, 4, 7, 12, 16, 19].forEach((n, i) => this.chime(659 * Math.pow(2, n / 12), 0.35, 0.05, 0.5 + i * 0.07));
        break;
      case 'drone':
        this.tone(600, 0.3, { type: 'sawtooth', vol: 0.05, slide: 300 });
        this.tone(600, 0.3, { type: 'sawtooth', vol: 0.05, slide: 300, when: 0.3 });
        break;
    }
  }

  jet(on) {
    if (!this.ctx) return;
    if (on && !this.jetNode && this.sound) {
      const s = this.ctx.createBufferSource();
      s.buffer = this.noise; s.loop = true;
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 900;
      const g = this.ctx.createGain(); g.gain.value = 0.12;
      s.connect(f); f.connect(g); g.connect(this.sfx);
      s.start();
      this.jetNode = { s, g };
    } else if (!on && this.jetNode) {
      const { s, g } = this.jetNode;
      g.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.1);
      s.stop(this.ctx.currentTime + 0.5);
      this.jetNode = null;
    }
  }

  // metal-on-metal scrape while grinding a rail: two resonant noise bands with a slow wobble
  grind(on) {
    if (!this.ctx) return;
    if (on && !this.grindNode && this.sound) {
      const c = this.ctx, t = c.currentTime;
      const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
      const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 2900; f1.Q.value = 9;
      const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 5200; f2.Q.value = 14;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.05);
      const lfo = c.createOscillator(); lfo.frequency.value = 7;
      const lg = c.createGain(); lg.gain.value = 260;
      lfo.connect(lg); lg.connect(f1.frequency);
      s.connect(f1); s.connect(f2); f1.connect(g); f2.connect(g); g.connect(this.sfx);
      s.start(t, Math.random()); lfo.start(t);
      this.grindNode = { s, g, lfo };
      this.noiseBurst(0.1, { vol: 0.12, freq: 3000, q: 3 }); // the clack of landing on the rail
    } else if (!on && this.grindNode) {
      const { s, g, lfo } = this.grindNode;
      const t = this.ctx.currentTime;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      s.stop(t + 0.15); lfo.stop(t + 0.15);
      this.grindNode = null;
    }
  }

  // muffle + slightly detune the music during Slow-Mo
  setSlow(k) {
    if (!this.musicEngine || Math.abs(k - (this._slowK || 0)) < 0.02) return;
    this._slowK = k;
    if (this.tracks) this.tracks.setSlow(k);
    const t = this.ctx.currentTime;
    const sw = this.musicEngine.sweep.frequency;
    if (!this.musicEngine.inIntro) { sw.cancelScheduledValues(t); sw.setTargetAtTime(20000 - k * 17500, t, 0.08); }
  }

  // ---------- music ----------
  schedule() {
    if (this.ctx && this.ctx.state !== 'running' && !this.suspended && this._kick && performance.now() - (this._kickAt || 0) > 500) { this._kickAt = performance.now(); this._kick(); }
    if (!this.ctx || this.ctx.state !== 'running' || !this.musicEngine) return;
    // called from both a timer and the render loop; never more than once per 10ms
    const now = performance.now();
    if (now - (this._lastSched || 0) < 10) return;
    this._lastSched = now;
    this.musicEngine.syncDelay();
    // under a recorded song the synth schedules nothing; when it comes back it skips the missed steps
    if (this.synthOn()) this.musicEngine.tick(this.music);
    if (this.tracks) { this.tracks.tick(); if (now - (this.watchT || 0) > 1000) { this.watchT = now; this.tracks.watch(); } }
    if (this.rainLevel > 0.02) this.rainTick();
    if (now - (this._meterT || 0) > 40) { this._meterT = now; this.meterTick(now); }
  }

  // a dropout is ≥80 ms of near-total silence (below -70 dBFS: far quieter than any quiet bar of a
  // song at any music volume) while a song plays at full speed on an audible bus
  meterTick(now) {
    const T = this.tracks, m = this.meter;
    if (!m || !T || !this.music || this.suspended) { this._silentSince = 0; return; }
    const d = T.slot && T.decks.get(T.slot);
    const vol = this.mus.gain.value;
    if (T.slot !== this._meterSlot) { this._meterSlot = T.slot; this._meterGrace = now + 2500; this._meterHeard = false; } // a song that hasn't started yet (still loading) isn't a dropout
    const live = d && !d.bad && !d.el.paused && !T.pending && T.enabled && !T.paused && (d.el.playbackRate ?? 1) > 0.95 && vol > 0.05 && now > (this._meterGrace || 0);
    if (!live) { this._silentSince = 0; return; }
    m.getFloatTimeDomainData(this.meterBuf);
    let sum = 0; const b = this.meterBuf;
    for (let i = 0; i < b.length; i += 2) sum += b[i] * b[i];
    const db = 10 * Math.log10(sum / (b.length / 2) + 1e-12);
    if (db > -70) {
      if (this._silentSince && this._meterHeard && now - this._silentSince >= 80) {
        const len = Math.round(now - this._silentSince), D = this.dropouts;
        D.n++; D.longest = Math.max(D.longest, len);
        D.last = { ms: len, song: (d.m.filename || '').replace(/\.mp3$/, ''), at: Math.round((d.el.currentTime || 0) * 10) / 10 };
        // self-tuning: keep more music decoded and queued from now on (and on the next launch)
        const st = T.store;
        if (st && !st.disabled && st.ahead < 2.5) { st.ahead = Math.min(2.5, st.ahead + 0.5); try { localStorage.setItem('nr.musicAhead', String(st.ahead)); } catch (e) { /* no storage */ } }
      }
      this._silentSince = 0; this._meterHeard = true;
    } else if (!this._silentSince) this._silentSince = now;
  }
}
