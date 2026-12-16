// Neon Rails soundtrack: original songs, synthesized live with WebAudio.
// Each song has chords, a bass groove, drums, an arpeggio and two lead melodies
// (verse "A" and chorus hook "B"), arranged as intro → verse → chorus → breakdown/build → chorus.
const _ = null;

const SONGS = {
  // ---- Menu: "Platform Lights" (mellow, A minor) ----
  menu: {
    bpm: 96, swing: 0.08, lead: 'pluck', bassVoice: 'sine',
    pads: [[57, 60, 65], [55, 59, 62], [55, 59, 64], [57, 60, 64]],
    roots: [41, 43, 40, 45],
    bass: [0, _, _, _, _, _, _, _, 7, _, _, _, _, _, _, _],
    drums: { kick: 'x.......x.......', hat: '..x...x...x...x.' },
    A: [
      _, _, 72, _, _, _, 76, _, _, _, 74, _, 72, _, _, _,
      71, _, _, _, _, _, 67, _, _, _, 71, _, 74, _, _, _,
      76, _, _, _, 74, _, 71, _, _, _, _, _, 67, _, _, _,
      69, _, _, _, _, _, _, _, 72, _, 71, _, 69, _, _, _,
    ],
    calm: true,
  },
  // ---- Downtown: "Neon Rush" (driving, A minor, 126 bpm) ----
  downtown: {
    bpm: 126, swing: 0, lead: 'saw', bassVoice: 'saw',
    pads: [[57, 60, 64], [57, 60, 65], [55, 60, 64], [55, 59, 62]],
    roots: [45, 41, 48, 43],
    bass: [0, _, 12, _, 0, _, 12, _, 0, _, 12, _, 0, _, 12, 7],
    drums: { kick: 'x...x...x...x...', clap: '....x.......x...', hat: '..x...x...x...x.', hat16: 'xxxxxxxxxxxxxxxx' },
    A: [
      76, _, 76, _, 81, _, 79, _, 76, _, 74, _, 72, _, 74, _,
      76, _, _, _, 72, _, 69, _, _, _, 72, _, 74, _, _, _,
      76, _, 76, _, 79, _, 81, _, 79, _, 76, _, 74, _, 72, _,
      74, _, _, _, 71, _, _, _, 74, _, 76, _, _, _, _, _,
    ],
    B: [
      81, _, 81, 79, _, 76, _, _, 79, _, 81, _, 84, _, 81, _,
      _, _, 79, _, 76, _, _, _, 72, _, 74, _, 76, _, _, _,
      79, _, 79, 76, _, 72, _, _, 76, _, 79, _, 81, _, 79, _,
      _, _, 74, _, 71, _, 74, _, 76, _, _, _, _, _, _, _,
    ],
  },
  // ---- Old Town: "Cobblestone Skip" (bouncy, C major, 118 bpm, swung) ----
  oldtown: {
    bpm: 118, swing: 0.16, lead: 'pluck', bassVoice: 'round',
    pads: [[60, 64, 67], [57, 60, 64], [57, 60, 65], [55, 59, 62]],
    roots: [48, 45, 41, 43],
    bass: [0, _, _, _, 7, _, _, _, 0, _, _, _, 7, _, 5, _],
    drums: { kick: 'x.....x...x.....', snare: '....x.......x...', shaker: 'x.xxx.xxx.xxx.xx' },
    A: [
      67, _, 72, _, 76, _, 79, _, 76, _, 72, _, 74, _, 76, _,
      _, _, 69, _, 72, _, 76, _, _, _, 74, _, 72, _, _, _,
      77, _, 76, _, 74, _, 72, _, 69, _, 72, _, 77, _, 76, _,
      74, _, _, _, 67, _, 71, _, 74, _, _, _, 79, _, _, _,
    ],
    B: [
      76, 76, _, 79, _, 76, _, 72, _, _, 74, _, 76, _, _, _,
      72, 72, _, 76, _, 72, _, 69, _, _, 71, _, 72, _, _, _,
      81, _, 79, _, 77, _, 76, _, 77, _, 79, _, 81, _, _, _,
      79, _, 77, _, 74, _, 71, _, 67, _, _, _, _, _, _, _,
    ],
  },
  // ---- Harbor: "Dockside Groove" (funky, D minor, 108 bpm) ----
  harbor: {
    bpm: 108, swing: 0.12, lead: 'brass', bassVoice: 'funk',
    pads: [[57, 62, 65], [58, 62, 65], [57, 60, 65], [55, 60, 64]],
    roots: [38, 46, 41, 36],
    bass: [0, _, _, 0, _, _, 12, _, _, 0, _, _, 10, _, 12, _],
    drums: { kick: 'x.....x.x.......', snare: '....x.......x..x', hat: 'x.x.x.x.x.x.x.x.' },
    A: [
      74, _, _, 77, _, _, 81, _, _, 79, _, 77, _, 76, _, _,
      77, _, _, _, 74, _, _, _, _, _, 77, _, 79, _, _, _,
      81, _, _, 84, _, _, 81, _, _, 79, _, 77, _, 79, _, _,
      76, _, _, _, 72, _, _, _, 76, _, 79, _, _, _, _, _,
    ],
    B: [
      81, _, 81, _, 84, _, 81, _, 79, _, 77, _, _, _, 74, _,
      77, _, 77, _, 79, _, 77, _, 74, _, _, _, _, _, _, _,
      84, _, 84, _, 86, _, 84, _, 81, _, 79, _, _, _, 77, _,
      79, _, _, _, 76, _, _, _, 79, _, _, _, 72, _, _, _,
    ],
  },
  // ---- Neon Market: "Night Market" (bright & fast, E minor, 134 bpm) ----
  neon: {
    bpm: 134, swing: 0, lead: 'square', bassVoice: 'saw',
    pads: [[59, 64, 67], [60, 64, 67], [59, 62, 67], [57, 62, 66]],
    roots: [40, 48, 43, 38],
    bass: [_, _, 12, _, _, _, 12, _, _, _, 12, _, _, _, 12, 19],
    drums: { kick: 'x...x...x...x...', clap: '....x.......x...', ohat: '..o...o...o...o.', hat16: 'xxxxxxxxxxxxxxxx' },
    A: [
      71, _, 76, _, 79, _, 83, _, 81, _, 79, _, 76, _, 79, _,
      _, _, 76, _, _, _, 72, _, _, _, 76, _, 79, _, _, _,
      74, _, 79, _, 83, _, 86, _, 83, _, 81, _, 79, _, 81, _,
      _, _, 78, _, _, _, 74, _, _, _, 81, _, 78, _, _, _,
    ],
    B: [
      88, _, 86, _, 83, _, _, _, 79, _, 83, _, 86, _, 88, _,
      _, _, 88, _, _, _, 84, _, _, _, 79, _, 84, _, _, _,
      86, _, 83, _, 79, _, _, _, 83, _, 86, _, 91, _, 86, _,
      _, _, 81, _, 78, _, 74, _, 78, _, 81, _, _, _, _, _,
    ],
  },
  // ---- Rooftop Line: "Ledge Walk" (bright four-on-the-floor, E minor, 128 bpm) ----
  rooftop: {
    bpm: 128, swing: 0, lead: 'brass', bassVoice: 'saw',
    pads: [[64, 67, 71], [60, 64, 67], [62, 67, 71], [62, 66, 69]],
    roots: [40, 36, 43, 38],
    bass: [0, _, _, 7, _, 0, _, _, 12, _, 7, _, 0, _, 10, _],
    drums: { kick: 'x...x...x...x...', clap: '....x.......x...', hat: '..x...x...x...x.', hat16: 'x.x.x.x.x.x.x.x.' },
    A: [
      71, _, _, 74, _, 76, _, 74, 71, _, 67, _, 69, _, 71, _,
      72, _, _, 71, _, 67, _, 64, _, _, 67, _, 71, _, _, _,
      74, _, _, 76, _, 79, _, 76, 74, _, 71, _, 74, _, 76, _,
      78, _, 76, _, 74, _, _, _, 69, _, 71, _, 74, _, _, _,
    ],
    B: [
      83, _, 81, _, 79, _, _, 76, _, _, 79, _, 81, _, 83, _,
      84, _, 83, _, 79, _, _, 76, _, _, 72, _, 76, _, 79, _,
      86, _, _, 83, _, 79, _, _, 83, _, 86, _, 88, _, 86, _,
      90, _, 88, _, 86, _, 81, _, 78, _, 81, _, 83, _, _, _,
    ],
  },
  // ---- Frost Line: "Frost Line" (crisp & sparkly, D major, 120 bpm) ----
  frost: {
    bpm: 120, swing: 0.05, lead: 'bell', bassVoice: 'round',
    pads: [[62, 66, 69], [59, 62, 66], [59, 62, 67], [61, 64, 69]],
    roots: [38, 47, 43, 45],
    bass: [0, _, _, _, 12, _, _, _, 0, _, 7, _, 12, _, _, _],
    drums: { kick: 'x.......x.x.....', snare: '....x.......x...', hat: '..x...x...x...x.', shaker: 'x.x.x.x.x.x.x.x.' },
    A: [
      74, _, 78, _, 81, _, 78, _, 74, _, _, _, 76, _, 78, _,
      _, _, 74, _, 71, _, _, _, 74, _, 76, _, 78, _, _, _,
      79, _, _, _, 78, _, 76, _, 74, _, 76, _, 79, _, _, _,
      81, _, _, _, 76, _, _, _, 73, _, 76, _, _, _, _, _,
    ],
    B: [
      86, _, 85, _, 83, _, 81, _, _, _, 78, _, 81, _, _, _,
      83, _, 81, _, 78, _, 74, _, _, _, 76, _, 78, _, _, _,
      79, _, 81, _, 83, _, 86, _, 83, _, 81, _, 79, _, _, _,
      81, _, _, _, 85, _, _, _, 88, _, _, _, _, _, _, _,
    ],
  },
  // ---- Sunset Boardwalk: "Boardwalk Breeze" (sunny, G major, 112 bpm, light swing) ----
  beach: {
    bpm: 112, swing: 0.1, lead: 'steel', bassVoice: 'round',
    pads: [[59, 62, 67], [59, 64, 67], [60, 64, 67], [57, 62, 66]],
    roots: [43, 40, 48, 38],
    bass: [0, _, _, 7, _, _, 12, _, 0, _, _, 7, _, _, 12, _],
    drums: { kick: 'x...x...x...x...', snare: '....x.......x...', shaker: 'xxxxxxxxxxxxxxxx' },
    A: [
      74, _, 71, _, 74, _, 79, _, _, _, 78, _, 76, _, 74, _,
      _, _, 71, _, _, _, 76, _, 74, _, 71, _, 67, _, _, _,
      72, _, 76, _, 79, _, 76, _, 72, _, _, _, 74, _, 76, _,
      78, _, _, _, 74, _, _, _, 69, _, 72, _, 74, _, _, _,
    ],
    B: [
      79, _, 79, _, 81, _, 79, _, 78, _, 76, _, 74, _, _, _,
      76, _, 76, _, 79, _, 76, _, 74, _, 71, _, _, _, _, _,
      72, _, 74, _, 76, _, 79, _, 84, _, 83, _, 81, _, 79, _,
      81, _, _, _, 78, _, _, _, 74, _, 76, _, 78, _, _, _,
    ],
  },
  // ---- The Foundry: "Molten Core" (heavy and industrial, E minor, 132 bpm) ----
  foundry: {
    bpm: 132, swing: 0, lead: 'square', bassVoice: 'saw',
    pads: [[52, 55, 59], [48, 52, 55], [50, 54, 57], [47, 50, 54]],
    roots: [40, 36, 38, 35],
    bass: [0, 0, _, 0, _, 12, 0, _, 0, 0, _, 7, _, 10, 12, _],
    drums: { kick: 'x..x..x.x..x..x.', clap: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', hat16: '..x...x...x...xx' },
    A: [
      76, _, _, 74, 76, _, 79, _, 76, _, 74, _, 71, _, _, _,
      72, _, _, 71, 72, _, 76, _, 72, _, 71, _, 67, _, _, _,
      74, _, _, 72, 74, _, 78, _, 74, _, 72, _, 69, _, 71, _,
      71, _, 74, _, 78, _, 76, _, 75, _, _, _, _, _, _, _,
    ],
    B: [
      83, _, 83, _, 81, _, 79, _, 81, _, 79, _, 76, _, _, _,
      79, _, 79, _, 76, _, 72, _, 74, _, 76, _, 79, _, _, _,
      81, _, 81, _, 79, _, 78, _, 79, _, 81, _, 83, _, _, _,
      86, _, _, _, 83, _, _, _, 78, _, 79, _, 81, _, 83, _,
    ],
  },
  // ---- The Glitch, below the city: "Deep Signal" (dark, D minor, 118 bpm) ----
  void_down: {
    bpm: 118, swing: 0, lead: 'square', bassVoice: 'saw',
    pads: [[50, 53, 57], [48, 52, 55], [46, 50, 53], [45, 49, 52]],
    roots: [38, 36, 34, 33],
    bass: [0, _, 0, 12, _, 0, _, 12, 0, _, 0, 12, _, 7, _, 10],
    drums: { kick: 'x..x..x...x..x..', clap: '....x.......x...', hat16: 'xxxxxxxxxxxxxxxx' },
    A: [
      74, _, 77, _, 81, _, 77, _, 74, _, _, _, 69, _, _, _,
      72, _, 76, _, 79, _, 76, _, 72, _, _, _, 67, _, _, _,
      70, _, 74, _, 77, _, 74, _, 70, _, 74, _, 77, _, 81, _,
      73, _, _, _, 76, _, _, _, 81, _, _, _, 79, _, 76, _,
    ],
    B: [
      86, _, 84, _, 81, _, _, _, 84, _, 81, _, 77, _, _, _,
      84, _, 81, _, 79, _, _, _, 76, _, 79, _, 84, _, _, _,
      82, _, 81, _, 77, _, _, _, 74, _, 77, _, 82, _, 81, _,
      81, _, _, _, 79, _, _, _, 76, _, _, _, 73, _, _, _,
    ],
  },
  // ---- The Glitch, above the city: "Cloud Layer" (bright, F major, 124 bpm) ----
  void_up: {
    bpm: 124, swing: 0, lead: 'pluck', bassVoice: 'saw',
    pads: [[53, 57, 60], [55, 59, 62], [57, 60, 64], [52, 55, 59]],
    roots: [41, 43, 45, 40],
    bass: [0, _, _, 12, _, _, 0, _, _, 12, _, _, 7, _, 12, _],
    drums: { kick: 'x.......x.......', clap: '....x.......x...', ohat: '..o...o...o...o.', hat16: 'x.x.x.x.x.x.x.x.' },
    A: [
      77, _, 81, _, 84, _, 88, _, 84, _, 81, _, 77, _, _, _,
      79, _, 83, _, 86, _, 83, _, 79, _, _, _, 74, _, _, _,
      81, _, 84, _, 88, _, 84, _, 81, _, 84, _, 88, _, 91, _,
      88, _, _, _, 86, _, _, _, 83, _, _, _, 79, _, _, _,
    ],
    B: [
      89, _, 88, _, 84, _, _, _, 81, _, 84, _, 89, _, _, _,
      91, _, 86, _, 83, _, _, _, 86, _, 91, _, 86, _, _, _,
      88, _, 84, _, 81, _, _, _, 84, _, 88, _, 93, _, 91, _,
      88, _, _, _, 86, _, _, _, 83, _, _, _, 79, _, _, _,
    ],
  },
};

// "B-sides": every district song gets a second version for alternate visits, in a new key with a
// different lead instrument, tempo and groove, so long runs don't loop the same track.
const LEAD_SWAP = { pluck: 'bell', square: 'steel', bell: 'pluck', brass: 'saw', saw: 'brass', steel: 'square' };
const GROOVES = [
  { kick: 'x..x..x...x..x..', clap: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' },
  { kick: 'x.......x.x.....', snare: '....x.......x...', ohat: '..o...o...o...o.', shaker: 'x.xxx.xxx.xxx.xx' },
];
const up = (n) => (n === null ? null : n + 5);
Object.keys(SONGS).forEach((id, i) => {
  const S = SONGS[id];
  if (S.calm) return; // the menu song stays as it is
  SONGS[id + '_b'] = {
    ...S,
    bpm: S.bpm + 6,
    lead: LEAD_SWAP[S.lead] || S.lead,
    pads: S.pads.map((ch) => ch.map(up)),
    roots: S.roots.map((r) => r + 5), // up a fourth with everything else, so the bass stays audible on phone speakers
    A: S.A.map(up), B: S.B.map(up),
    drums: { ...GROOVES[i % GROOVES.length], hat16: S.drums.hat16 },
  };
});

// arrangement (bars). Intro plays once, then the rest loops.
const SECTIONS = [
  { name: 'intro', bars: 4, drums: 'light', lead: null, arp: false },
  { name: 'verse', bars: 8, drums: 'full', lead: 'A', arp: false },
  { name: 'chorus', bars: 8, drums: 'full', lead: 'B', arp: true, crash: true },
  { name: 'break', bars: 4, drums: 'build', lead: null, arp: true },
  { name: 'chorus2', bars: 8, drums: 'full', lead: 'B', arp: true, crash: true, double: true },
];

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// how far ahead the notes are scheduled (seconds)
const LOOKAHEAD = 1.0;

export class Music {
  constructor(ctx, out, noise) {
    this.ctx = ctx;
    this.noise = noise;
    const c = ctx;
    this.out = c.createGain();
    this.out.gain.value = 1;
    // arrangement dynamics: an intro filter sweep and per-section level
    this.sweep = c.createBiquadFilter();
    this.sweep.type = 'lowpass';
    this.sweep.frequency.value = 20000;
    this.secGain = c.createGain();
    // overall tone control: open while running, muffled when paused
    this.tone = c.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 20000;
    this.out.connect(this.sweep);
    this.sweep.connect(this.secGain);
    this.secGain.connect(this.tone);
    this.tone.connect(out);
    this.dry = c.createGain();
    this.dry.connect(this.out);
    // pads and bass go through a ducking gain that pumps with the kick
    this.duck = c.createGain();
    this.duck.connect(this.dry);
    // echo
    this.delay = c.createDelay(1.5);
    this.fb = c.createGain(); this.fb.gain.value = 0.32;
    const dlp = c.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2800;
    this.delay.connect(dlp); dlp.connect(this.fb); this.fb.connect(this.delay);
    this.delayOut = c.createGain(); this.delayOut.gain.value = 0.32;
    dlp.connect(this.delayOut); this.delayOut.connect(this.out);
    this.delaySend = c.createGain(); this.delaySend.connect(this.delay);
    // reverb from a generated impulse
    this.verb = c.createConvolver();
    this.verb.buffer = this.impulse(1.6); // (a shorter tail: much cheaper to convolve on a phone, same room)
    this.verbOut = c.createGain(); this.verbOut.gain.value = 0.28;
    this.verb.connect(this.verbOut); this.verbOut.connect(this.out);
    this.verbSend = c.createGain(); this.verbSend.connect(this.verb);

    this.song = SONGS.menu;
    this.songId = 'menu';
    this.pending = null;
    this.section = 0;
    this.bar = 0;
    this.step = 0;
    this.nextTime = 0;
    this.calm = false;
  }

  impulse(sec) {
    const c = this.ctx, len = Math.floor(c.sampleRate * sec);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    return buf;
  }

  // switch songs on the next bar line so changes always land on the beat
  play(id) {
    if (!SONGS[id] || id === this.songId) { this.pending = null; return; }
    this.pending = id;
  }

  setCalm(calm) {
    this.calm = calm;
    const t = this.ctx.currentTime;
    this.tone.frequency.cancelScheduledValues(t);
    this.tone.frequency.setTargetAtTime(calm ? 1100 : 20000, t, 0.25);
  }

  stepDur() { return 60 / this.song.bpm / 4; }
  // where we are in the current beat right now (0 on the beat, rising to 1 just before the next)
  beat(now) {
    if (!this.song || !this.nextTime) return 0;
    const sd = this.stepDur(), cur = this.step - (this.nextTime - now) / sd;
    return (((cur / 4) % 1) + 1) % 1;
  }

  tick(enabled) {
    const c = this.ctx, now = c.currentTime;
    if (!this.started) { this.started = true; this.nextTime = now + 0.05; }
    // After a stall longer than the lookahead (or an app switch) don't cram the missed notes in,
    // and don't restart the beat at a random moment either: skip the missed steps silently so the
    // song carries on exactly on its grid, as if it had been playing all along.
    if (this.nextTime < now + 0.02) {
      if (now - this.nextTime > 8) this.nextTime = now + 0.05; // a long pause: just pick up from here
      else {
        const sec0 = this.section, song0 = this.song;
        this.renderUntil(now + 0.02, false);
        // skipped into a new section: set its level and filter now, since its first step never played
        const sec = this.curSection();
        if ((this.section !== sec0 || this.song !== song0) && sec.name !== 'intro') this.sectionStart(now + 0.02, sec, this.stepDur());
      }
    }
    // Schedule a full second ahead: the notes then live on the audio thread, so loading a runner,
    // building a district or compiling a new effect on the game thread can't open a gap in the music.
    this.renderUntil(now + LOOKAHEAD, enabled);
  }

  // schedule every step that starts before time t (also used to render previews offline)
  renderUntil(t, enabled = true) {
    while (this.nextTime < t) {
      if (this.step === 0) this.atBar();
      const sd = this.stepDur();
      const swing = this.step % 2 === 1 ? this.song.swing * sd : 0;
      if (enabled) this.playStep(this.nextTime + swing, sd);
      this.nextTime += sd;
      this.step++;
      if (this.step === 16) {
        this.step = 0;
        this.bar++;
        if (this.bar >= this.curSection().bars) { this.bar = 0; this.section++; if (this.section >= SECTIONS.length) this.section = 1; }
      }
    }
  }

  curSection() { return this.song.calm ? { name: 'calm', bars: 8, drums: 'soft', lead: 'A', arp: true } : SECTIONS[this.section]; }

  atBar() {
    if (this.pending) {
      const wasCalm = this.song.calm;
      this.songId = this.pending;
      this.song = SONGS[this.pending];
      this.pending = null;
      if (wasCalm && !this.song.calm) { this.section = 0; this.bar = 0; } // start a run from the intro
    }
  }

  sectionStart(t, sec, sd) {
    const g = this.secGain.gain, f = this.sweep.frequency;
    g.cancelScheduledValues(t); f.cancelScheduledValues(t);
    const lvl = { intro: 0.72, verse: 0.82, chorus: 1, break: 0.9, chorus2: 1, calm: 1 }[sec.name] ?? 1;
    g.setTargetAtTime(lvl, t, 0.05);
    this.inIntro = sec.name === 'intro';
    if (sec.name === 'intro') {
      // classic opening: start muffled and sweep the filter open over the intro
      f.setValueAtTime(500, t);
      f.exponentialRampToValueAtTime(18000, t + sd * 16 * sec.bars);
    } else f.setTargetAtTime(20000, t, 0.05);
  }

  playStep(t, sd) {
    const S = this.song, sec = this.curSection();
    const s = this.step;
    if (this.bar === 0 && s === 0) this.sectionStart(t, sec, sd);
    const barIdx = this.bar % 4;
    const chordBar = barIdx;
    const root = S.roots[chordBar];
    const lastBar = this.bar === sec.bars - 1;

    // ---- drums ----
    const D = S.drums;
    const hit = (pat) => pat && pat[s] !== '.';
    if (sec.drums !== 'none') {
      const build = sec.drums === 'build';
      if (hit(D.kick) && !(build && this.bar < sec.bars - 1)) this.kick(t);
      if (sec.drums === 'full' || sec.drums === 'soft' || build) {
        if (hit(D.hat)) this.hat(t, sec.drums === 'soft' ? 0.035 : 0.06, 0.035);
        if (hit(D.ohat)) this.hat(t, 0.05, 0.2);
        if (hit(D.hat16) && sec.drums === 'full' && sec.name !== 'verse') this.hat(t, s % 2 ? 0.022 : 0.03, 0.025);
        if (sec.name === 'verse' && D.hat16 && s % 4 === 2) this.hat(t, 0.045, 0.03);
        if (hit(D.shaker) && sec.drums !== 'soft') this.shaker(t);
      }
      if (sec.drums === 'full') {
        if (hit(D.clap)) this.clap(t);
        if (hit(D.snare)) this.snare(t, 0.3);
        // fill at the end of every 4 bars
        if (this.bar % 4 === 3 && s >= 12 && s % 1 === 0 && (s % 2 === 0 || s === 15)) this.snare(t, 0.12 + (s - 12) * 0.04);
      }
      if (sec.drums === 'light' && hit(D.hat) && this.bar >= 2) this.hat(t, 0.04, 0.03);
      if (build) {
        // snare roll speeding up across the last bar + a noise riser
        if (lastBar) this.snare(t, 0.06 + s * 0.017);
        else if (s % 4 === 0) this.snare(t, 0.08);
        if (this.bar === sec.bars - 1 && s === 0) this.riser(t, sd * 16);
      }
    }
    if (sec.crash && this.bar === 0 && s === 0) this.crash(t);

    // ---- bass ----
    const bn = S.bass[s];
    if (bn !== null && bn !== undefined && sec.name !== 'break') {
      let len = 1;
      while (len < 4 && S.bass[(s + len) % 16] === null) len++;
      this.bassNote(t, mtof(root + bn - 12), sd * len * 0.92, S.bassVoice);
    }

    // ---- pads (one chord per bar) ----
    if (s === 0) for (const n of S.pads[chordBar]) this.pad(t, mtof(n), sd * 16, sec.name === 'intro' || S.calm ? 0.016 : 0.02);

    // ---- arpeggio ----
    if (sec.arp && s % 2 === 0) {
      const chord = S.pads[chordBar];
      const order = [0, 1, 2, 1, 2, 0, 1, 2];
      const n = chord[order[(s / 2) % 8]] + 12 + (s >= 8 ? 12 : 0);
      this.arp(t, mtof(n), sd * 1.2, S.calm ? 0.018 : 0.022);
    }

    // ---- hype layer (FLOW / Coin Frenzy): shimmering off-beat arpeggio and busier hats ----
    if (this.hype && !S.calm && sec.name !== 'intro') {
      if (s % 2 === 1) {
        const chord = S.pads[chordBar];
        this.arp(t, mtof(chord[((s - 1) / 2) % 3] + 24), sd * 0.9, 0.045);
      }
      if (!hit(D.hat16) || sec.name === 'verse') this.hat(t, s % 2 ? 0.032 : 0.045, 0.025);
      if (s % 4 === 2) this.shaker(t); // a driving off-beat shaker
    }

    // ---- drive stem (a Warden fight, deep FLOW): driving toms and a doubled kick under everything ----
    if (this.drive && !S.calm && sec.name !== 'intro') {
      if (s === 6 || s === 14) this.kick(t);
      if (s % 4 === 3) this.tom(t, s >= 12 ? 98 : 130, 0.05);
      if (s >= 13 && barIdx % 2 === 1) this.tom(t + sd * 0.5, 82, 0.045); // a fill into every other bar
      if (s % 2 === 0) this.noiseHit(t, 0.03, 0.03, 2200, 'bandpass', this.dry, 2.5); // gritty 8ths
    }

    // ---- lead melody ----
    const mel = sec.lead && S[sec.lead];
    if (mel) {
      const i = barIdx * 16 + s;
      const n = mel[i];
      if (n !== null && n !== undefined) {
        let len = 1;
        while (len < 6 && mel[(i + len) % 64] === null) len++;
        const dur = sd * Math.min(len, 4) * 0.92;
        const vol = S.calm ? 0.05 : 0.065;
        this.lead(t, mtof(n), dur, S.lead, vol);
        if (sec.double) this.lead(t, mtof(n - 12), dur, S.lead, vol * 0.45); // fuller final chorus
      }
    }
  }

  // ---------------- instruments ----------------
  env(g, t, vol, a, d, sus, dur, r) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.setTargetAtTime(vol * sus, t + a, d);
    g.gain.setTargetAtTime(0.0001, t + Math.max(a, dur), r);
  }

  kick(t) {
    const c = this.ctx;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(165, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.85, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    o.connect(g); g.connect(this.dry);
    o.start(t); o.stop(t + 0.4);
    this.noiseHit(t, 0.012, 0.18, 3500, 'highpass', this.dry);
    // sidechain pump
    // sidechain pump: dip and recover without cancelling a ramp that is still running
    const dg = this.duck.gain;
    if (!this._lastKick || t - this._lastKick > 0.21) {
      dg.setValueAtTime(1, t);
      dg.linearRampToValueAtTime(0.35, t + 0.008);
      dg.linearRampToValueAtTime(1, t + 0.2);
      this._lastKick = t;
    }
  }

  tom(t, f, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f * 1.6, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.06);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * 6, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    o.connect(g); g.connect(this.dry);
    o.start(t); o.stop(t + 0.3);
  }

  noiseHit(t, dur, vol, freq, type, dest, q = 0.8, send) {
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest);
    if (send) { const sg = c.createGain(); sg.gain.value = send; g.connect(sg); sg.connect(this.verbSend); }
    s.start(t, Math.random() * 0.8); s.stop(t + dur + 0.02);
  }

  snare(t, vol) {
    this.noiseHit(t, 0.17, vol, 1900, 'bandpass', this.dry, 0.7, 0.3);
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(200, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
    g.gain.setValueAtTime(vol * 0.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g); g.connect(this.dry); o.start(t); o.stop(t + 0.1);
  }

  clap(t) {
    for (const off of [0, 0.011, 0.022]) this.noiseHit(t + off, off === 0.022 ? 0.14 : 0.02, 0.28, 1500, 'bandpass', this.dry, 1.2, off === 0.022 ? 0.35 : 0);
  }

  hat(t, vol, dur) { this.noiseHit(t, dur, vol, 9000, 'highpass', this.dry, 0.7); }
  shaker(t) { this.noiseHit(t, 0.05, 0.035, 6500, 'bandpass', this.dry, 1.5); }
  crash(t) { this.noiseHit(t, 1.6, 0.07, 5500, 'highpass', this.dry, 0.5, 0.4); }

  riser(t, dur) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(7000, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.02);
    s.connect(f); f.connect(g); g.connect(this.dry);
    s.start(t); s.stop(t + dur + 0.05);
  }

  bassNote(t, f, dur, voice) {
    const c = this.ctx;
    const g = c.createGain();
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = voice === 'funk' ? 6 : 2;
    const o = c.createOscillator();
    o.type = voice === 'sine' || voice === 'round' ? 'triangle' : voice === 'funk' ? 'square' : 'sawtooth';
    o.frequency.setValueAtTime(f, t);
    const top = voice === 'funk' ? 1600 : voice === 'round' ? 900 : 1100;
    lp.frequency.setValueAtTime(top, t);
    lp.frequency.setTargetAtTime(280, t + 0.01, voice === 'funk' ? 0.05 : 0.12);
    const sub = c.createOscillator(); sub.type = 'sine'; sub.frequency.setValueAtTime(f, t);
    const sg = c.createGain(); sg.gain.value = 0.7;
    o.connect(lp); lp.connect(g); sub.connect(sg); sg.connect(g);
    this.env(g, t, voice === 'sine' ? 0.1 : voice === 'round' ? 0.11 : 0.15, 0.005, 0.15, 0.6, dur, 0.04);
    g.connect(this.duck);
    o.start(t); sub.start(t); o.stop(t + dur + 0.3); sub.stop(t + dur + 0.3);
  }

  pad(t, f, dur, vol) {
    const c = this.ctx;
    const g = c.createGain();
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500;
    for (const det of [-9, 9]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      o.connect(lp); o.start(t); o.stop(t + dur + 0.8);
    }
    lp.connect(g);
    this.env(g, t, vol, 0.25, 0.6, 0.85, dur - 0.1, 0.25);
    g.connect(this.duck);
    const sg = c.createGain(); sg.gain.value = 0.6; g.connect(sg); sg.connect(this.verbSend);
  }

  arp(t, f, dur, vol) {
    const c = this.ctx;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'square'; o.frequency.value = f;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
    o.connect(lp); lp.connect(g);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.dry);
    const ds = c.createGain(); ds.gain.value = 0.6; g.connect(ds); ds.connect(this.delaySend);
    o.start(t); o.stop(t + dur + 0.02);
  }

  lead(t, f, dur, voice, vol) {
    const c = this.ctx;
    const g = c.createGain();
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 3;
    const oscs = [];
    if (voice === 'steel' || voice === 'bell') {
      // steel-pan / bell: a few partials with a tiny pitch dip on the strike
      const parts = voice === 'bell' ? [[1, 1], [2.76, 0.32], [5.4, 0.12]] : [[1, 1], [2, 0.5], [3.01, 0.22]];
      for (const [mul, amp] of parts) {
        const o = c.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(f * mul * 1.012, t); o.frequency.exponentialRampToValueAtTime(f * mul, t + 0.03);
        const og = c.createGain(); og.gain.value = amp;
        o.connect(og); og.connect(lp); oscs.push(o);
      }
      lp.frequency.value = 6000;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol * 1.5, t + 0.003);
      g.gain.setTargetAtTime(0.0001, t + 0.01, voice === 'bell' ? Math.min(0.5, dur * 0.9) : Math.min(0.35, dur * 0.7));
    } else if (voice === 'pluck') {
      const a = c.createOscillator(); a.type = 'triangle'; a.frequency.value = f;
      const b = c.createOscillator(); b.type = 'sine'; b.frequency.value = f * 2;
      const bg = c.createGain(); bg.gain.value = 0.4; b.connect(bg); bg.connect(lp);
      a.connect(lp); oscs.push(a, b);
      lp.frequency.setValueAtTime(5000, t); lp.frequency.setTargetAtTime(1500, t, 0.1);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol * 1.6, t + 0.004);
      g.gain.setTargetAtTime(0.0001, t + 0.01, Math.min(0.28, dur * 0.6));
    } else {
      const type = voice === 'square' ? 'square' : 'sawtooth';
      for (const det of [-7, 7]) { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(lp); oscs.push(o); }
      if (voice === 'square') { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * 2; const og = c.createGain(); og.gain.value = 0.25; o.connect(og); og.connect(lp); oscs.push(o); }
      // filter "wow" on each note; brass opens slower
      const a = voice === 'brass' ? 0.07 : 0.015;
      lp.frequency.setValueAtTime(700, t);
      lp.frequency.linearRampToValueAtTime(voice === 'brass' ? 2600 : 4200, t + a);
      lp.frequency.setTargetAtTime(1800, t + a, 0.15);
      // gentle vibrato on longer notes
      if (dur > 0.25) {
        const lfo = c.createOscillator(); lfo.frequency.value = 5.5;
        const lg = c.createGain(); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.006, t + 0.25);
        lfo.connect(lg); for (const o of oscs) lg.connect(o.frequency);
        lfo.start(t); lfo.stop(t + dur + 0.3);
      }
      this.env(g, t, vol, a, 0.2, 0.75, dur, 0.06);
    }
    lp.connect(g);
    g.connect(this.dry);
    const ds = c.createGain(); ds.gain.value = 0.45; g.connect(ds); ds.connect(this.delaySend);
    const vs = c.createGain(); vs.gain.value = 0.35; g.connect(vs); vs.connect(this.verbSend);
    for (const o of oscs) { o.start(t); o.stop(t + dur + 0.5); }
  }

  syncDelay() {
    // dotted-eighth echo locked to the tempo; only touched when the tempo actually changes
    // (re-scheduling it every tick piled up automation events and made audio stutter over time)
    const want = Math.min(1.4, this.stepDur() * 3);
    if (this._delaySet === want) return;
    this._delaySet = want;
    const p = this.delay.delayTime, t = this.ctx.currentTime;
    p.cancelScheduledValues(t);
    p.setValueAtTime(p.value, t);
    p.linearRampToValueAtTime(want, t + 0.15);
  }
}
