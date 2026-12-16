// Recorded soundtrack (optional). When assets/music/manifest.json exists, its songs replace the
// synthesized music: one per "slot" (menu, day, night, industrial, sky, Warden, GLITCH, rush).
// Each song streams from its own <audio> element (a 3-minute song decoded into memory would take
// ~60 MB, so nothing is decoded up front) through trim -> high-pass -> gain into the music bus.
// A slot whose file is missing or fails to load falls back to the synthesized music.
//
// Songs change the way a DJ would mix them. The manifest carries each song's tempo, first downbeat,
// loud 8-bar phrases ("cues") and key, measured from the files:
//   mix     song to song at the same tempo: the new song comes in under a bass cut, lined up to
//           the old song's bar grid; on the next bar line the basses swap and the old song fades
//           out over one bar. The new song comes in at the start of a loud phrase.
//   launch  menu to run: the menu thins out under a riser, then the run song drops in at full
//           volume on a loud phrase, with an impact in the song's key.
//   slam    into the Warden fight: the same on the old song's next bar line.
//   stop    run to menu: a tape stop, then the menu song swells back in.
//   fade    anything else: an equal-power crossfade.

import { SongStore, StreamEl } from './streamel.js';

const fadeCurve = (out, n = 32) => {
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) { const p = i / (n - 1); a[i] = out ? Math.cos(p * Math.PI / 2) : Math.sin(p * Math.PI / 2); }
  return a;
};
const OUT = fadeCurve(true), IN = fadeCurve(false);
const BASS_CUT = 280; // Hz: the high-pass on a song while the other one carries the bass

export async function loadMusicManifest(base = 'assets/music/') {
  try {
    const r = await fetch(base + 'manifest.json', { cache: 'no-store' });
    if (!r.ok) return null;
    const m = await r.json();
    if (!m || !Array.isArray(m.tracks) || !m.tracks.length) return null;
    return { base, tracks: m.tracks, aliases: m.aliases || {}, level: m.level };
  } catch (e) { return null; }
}

export class Tracks {
  // fx: { riser(at, dur, tonic), impact(at, tonic), cancel() } plays the transition sounds
  constructor(ctx, dest, manifest, fx) {
    this.ctx = ctx;
    this.fx = fx;
    this.base = manifest.base;
    this.meta = new Map(manifest.tracks.map((t) => [t.slot, t]));
    this.aliases = manifest.aliases || {}; // a slot without its own song borrows another's
    this.decks = new Map();
    this.spare = new Map(); // a second player per song, for looping
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 20000; this.lp.Q.value = 0.6;
    this.lp.connect(dest);
    this.slot = null; // the slot that is playing (or coming in)
    this.enabled = true;
    this.paused = false;
    this.level = manifest.level ?? 1; // overall level of the recordings against the effects
    this.timers = [];
    this.pending = null; // a launch waiting for its drop
    // songs decode in slices and play from the audio thread (see streamel.js); <audio> only as a fallback
    try { this.store = typeof OfflineAudioContext !== 'undefined' && typeof fetch === 'function' ? new SongStore(ctx) : null; } catch (e) { this.store = null; }
  }

  has(slot) { const m = this.meta.get(slot); if (!m) return false; const d = this.decks.get(slot); return !(d && d.bad); }
  // a song that keeps failing is replaced by another run song (never by the synthesized music)
  resolve(slot) {
    if (!slot) return null;
    if (!this.meta.has(slot) && this.aliases[slot]) slot = this.aliases[slot];
    if (this.has(slot)) return slot;
    if (slot === 'menu') return null;
    return ['core_day', 'night_neon', 'industrial', 'rush_mode', 'warden_boss'].find((x) => this.has(x)) || null;
  }
  // every song failed: only then may the synthesized music take over
  get dead() { return [...this.meta.keys()].every((x) => !this.has(x)); }

  deck(slot) {
    let d = this.decks.get(slot);
    if (d) return d;
    d = this.makeDeck(slot);
    this.decks.set(slot, d);
    return d;
  }

  makeDeck(slot) {
    let d;
    const m = this.meta.get(slot);
    const c = this.ctx;
    d = { slot, el: null, m, gain: c.createGain(), hp: c.createBiquadFilter(), bad: false, fails: 0, bpm: m.bpm || 174, offset: m.beat_offset_secs || 0, timer: 0, lastT: -1, still: 0 };
    d.bar = m.bar || (60 / d.bpm) * 4;
    d.down = m.downbeat || 0;
    d.gain.gain.value = 0;
    d.hp.type = 'highpass'; d.hp.frequency.value = 20; d.hp.Q.value = 0.7;
    // per-song trim so every song sits at the same loudness (measured, in the manifest)
    d.trim = c.createGain(); d.trim.gain.value = (m.gain ?? 1) * this.level;
    d.trim.connect(d.hp); d.hp.connect(d.gain); d.gain.connect(this.lp);
    this.attach(d, 0);
    return d;
  }

  // Songs loop over their loud middle (loop_start..loop_end, on phrase lines): a bar before the end
  // of the loop a second player of the same song comes in at loop_start and they mix with a bass swap,
  // so a song's fade-out, the silence after it and its quiet intro never play during a run.
  tick() {
    if (this.store) this.store.pump();
    const d = this.slot && this.decks.get(this.slot);
    if (!d || d.bad || this.pending || !this.enabled || this.paused || d.el.paused || d.m.loop === false) return;
    const end = d.m.loop_end, start = d.m.loop_start;
    if (!(end > start)) return;
    const t = d.el.currentTime;
    if (t < end - 25) return;
    let twin = this.spare.get(this.slot);
    if (!twin || twin.bad) { twin = this.makeDeck(this.slot); this.spare.set(this.slot, twin); }
    // 25 s ahead: park the second player just before the loop point, so it has loaded by then
    if (t < end - d.bar - 1.0) {
      if (twin.parked !== d && twin.el.paused) { twin.parked = d; this.seek(twin, start - 2 * d.bar); }
      return;
    }
    twin.parked = null;
    clearTimeout(twin.timer);
    this.spare.set(this.slot, d);
    this.decks.set(this.slot, twin);
    twin.el.playbackRate = 1;
    this.mix(d, twin, { cue: start });
  }

  // (re)build a deck's <audio> element. Android can release a media player (after the app was in the
  // background, or when too many are open); the deck then gets a fresh element at the same spot.
  attach(d, at) {
    const old = d.el;
    if (old) { try { old.pause(); old.removeAttribute('src'); old.load(); } catch (e) { /* gone already */ } }
    if (d.src) { try { d.src.disconnect(); } catch (e) { /* not connected */ } d.src = null; }
    const stream = !!this.store && !this.store.disabled;
    const el = stream ? new StreamEl(this.store, this.base + d.m.filename) : document.createElement('audio');
    if (!stream) { el.preload = 'auto'; el.src = this.base + d.m.filename; }
    el.loop = d.m.loop !== false; // a one-shot song (loop: false) reports when it ends
    if (at > 0) this.seek({ el }, at);
    el.addEventListener('error', () => { if (d.el === el) this.failed(d); });
    el.addEventListener('ended', () => { if (d.el === el && this.onEnded) this.onEnded(d.slot); });
    d.el = el; d.lastT = -1; d.still = 0;
    if (stream) { el.connect(d.trim); d.src = el; return; }
    try { d.src = this.ctx.createMediaElementSource(el); d.src.connect(d.trim); } catch (e) { this.failed(d); }
  }

  // a load or decode error: try again with a fresh element a few times before giving the song up
  failed(d) {
    d.fails++;
    if (d.fails <= 3) {
      const at = d.el && isFinite(d.el.currentTime) ? d.el.currentTime : 0;
      setTimeout(() => { this.attach(d, at); if (this.decks.get(this.slot) === d) { this.run(d); if (d.gain.gain.value < 0.05) this.curve(d, IN, this.ctx.currentTime, 0.6); } }, 400 * d.fails);
      return;
    }
    d.bad = true;
    if (this.onBad) this.onBad(d.slot);
  }

  // Once a second: the song that should be playing really is. A paused or stuck element is
  // nudged, then rebuilt.
  watch() {
    const d = this.slot && this.decks.get(this.slot);
    if (!d || d.bad || !this.enabled || this.paused || this.pending) return;
    if (d.m.loop === false && d.el.ended) return;
    const t = d.el.currentTime;
    if (d.el.paused) { d.still++; this.run(d); }
    else if (Math.abs(t - d.lastT) < 0.05) d.still++;
    else { d.still = 0; d.fails = 0; }
    d.lastT = t;
    if (d.still >= 4) { d.still = 0; this.attach(d, t); this.run(d); if (d.gain.gain.value < 0.05) this.curve(d, IN, this.ctx.currentTime, 0.6); }
  }

  later(fn, secs) { const id = setTimeout(fn, Math.max(0, secs) * 1000); this.timers.push(id); return id; }
  clearTimers() { for (const id of this.timers) clearTimeout(id); this.timers.length = 0; }

  run(d) { if (this.enabled && !this.paused && d.el.paused) { const p = d.el.play(); if (p && p.catch) p.catch(() => {}); } }
  seek(d, t) { try { if (t >= 0 && isFinite(t)) d.el.currentTime = t; } catch (e) { /* not seekable yet */ } }

  // a gain curve from wherever the gain is now
  curve(d, kind, at, secs) {
    const g = d.gain.gain, now = this.ctx.currentTime;
    const from = g.value;
    g.cancelScheduledValues(now);
    g.setValueAtTime(from, now);
    const c = kind === IN ? IN.map((v) => from + (1 - from) * v) : OUT.map((v) => v * from);
    try { g.setValueCurveAtTime(c, Math.max(now + 0.005, at), Math.max(0.03, secs)); } catch (e) { g.linearRampToValueAtTime(kind === IN ? 1 : 0, at + secs); }
  }
  hpTo(d, hz, at, tc = 0.05) { const f = d.hp.frequency; f.cancelScheduledValues(at); f.setTargetAtTime(hz, at, tc); }

  // let an outgoing deck go silent, then pause it (it resumes from there next time)
  retire(d, after) {
    clearTimeout(d.timer);
    d.timer = setTimeout(() => {
      if (this.decks.get(this.slot) === d) return;
      d.el.pause(); d.gain.gain.cancelScheduledValues(0); d.gain.gain.value = 0;
      d.hp.frequency.cancelScheduledValues(0); d.hp.frequency.value = 20;
      d.el.playbackRate = 1;
      // park it where it will come back in next time, so that part has loaded by then
      if (d.m.loop !== false && this.spare.get(d.slot) !== d) this.prime(d, this.cueFor(d));
    }, (after + 0.3) * 1000);
  }

  // where a bar line falls next on this deck (seconds from now; at least `min`)
  toBar(d, min = 0.3) {
    const p = (((d.el.currentTime - d.down) % d.bar) + d.bar) % d.bar;
    let w = d.bar - p;
    while (w < min) w += d.bar;
    return w;
  }

  // the loud phrase to come in on: the next one after where the song last stopped
  cueFor(d, pick = 'next') {
    const cues = d.m.cues || [];
    if (!cues.length) return Math.max(0, d.el.currentTime || 0);
    if (pick === 'drop') {
      const drops = d.m.drops && d.m.drops.length ? d.m.drops : cues;
      return drops[Math.floor(Math.random() * drops.length)];
    }
    const t = d.el.currentTime || 0, end = d.m.loop_end || Infinity;
    return cues.find((c) => c > t + 1 && c < end - 8 * d.bar) ?? cues[0];
  }

  // switch to a slot (null: no recorded song, the synthesized music plays instead)
  play(slot, opts = {}) {
    slot = this.resolve(slot);
    if (slot === this.slot) return;
    const prev = this.slot ? this.decks.get(this.slot) : null;
    this.slot = slot;
    this.mixId = (this.mixId || 0) + 1;
    // a launch still waiting for its drop is called off
    if (this.pending) { this.clearTimers(); if (this.fx) this.fx.cancel(); this.pending = null; }
    if (!slot) { if (prev) { this.curve(prev, OUT, this.ctx.currentTime, 0.8); this.retire(prev, 0.8); } return; }
    const d = this.deck(slot);
    clearTimeout(d.timer);
    d.el.playbackRate = 1;
    let style = opts.style;
    if (!style) {
      if (!prev || prev.el.paused) style = 'fade';
      else if (slot === 'menu') style = 'stop';
      else if (prev.slot === 'menu') style = 'launch';
      else if (slot === 'warden_boss') style = 'slam';
      else if (Math.abs(prev.bpm - d.bpm) < 2) style = 'mix';
      else style = 'fade';
    }
    if (!this.enabled || this.paused) style = 'fade';
    this[style](prev, d, opts);
    // on the menu, the run's songs load in the background (after the menu song has started)
    if (slot === 'menu') setTimeout(() => { if (this.slot === 'menu') this.primeRun(); }, 2500);
  }

  fade(prev, d) {
    const now = this.ctx.currentTime;
    if (prev) { this.curve(prev, OUT, now, 0.9); this.retire(prev, 0.9); }
    this.hpTo(d, 20, now, 0.01);
    this.run(d);
    this.curve(d, IN, now, prev ? 0.9 : 1.6);
  }

  // DJ mix on the bar grid with a bass swap. The old song only lets go once the new one is really
  // playing: on a phone a seek can take a moment to load, and a swap into a song that hasn't started
  // yet would leave a hole. Until then the old song keeps going and the swap waits for a later bar.
  mix(prev, d, opts = {}) {
    const c = this.ctx, now = c.currentTime;
    const w = this.toBar(prev, 0.9);        // run-up: the new song comes in under a bass cut
    const T = now + w;                     // the bar line where the basses swap
    let cue = opts.cue ?? this.takePrimed(d) ?? this.cueFor(d);
    // a retry with the new song already playing: carry on from where it is (the next bar line of
    // its own), so the line-up is a short jump forward into what it has loaded, not a fresh seek
    if (opts.live && this.healthy(d)) {
      const at = d.el.currentTime + w + 0.05;
      cue = d.down + Math.ceil((at - d.down) / d.bar) * d.bar;
    }
    const id = ++this.mixId;
    clearTimeout(prev.timer);
    d.hp.frequency.cancelScheduledValues(now); d.hp.frequency.setValueAtTime(BASS_CUT, now);
    d.gain.gain.cancelScheduledValues(now); d.gain.gain.setValueAtTime(0, now);
    if (!(opts.live && this.healthy(d))) this.seek(d, cue - w);
    this.run(d);
    // once it's really playing, line it up again (seek and start-up lag), while it's still quiet.
    // Not while a seek is still loading: a second seek would only start the load over.
    const fix = () => {
      if (this.mixId !== id) return;
      if (!this.healthy(d)) { if (T - c.currentTime > 0.3) this.later(fix, 0.08); return; }
      const want = cue - (T - c.currentTime);
      if (Math.abs(d.el.currentTime - want) > 0.015) this.seek(d, want);
    };
    this.later(fix, opts.live ? 0.02 : 0.18);
    this.curve(d, IN, now + 0.05, Math.max(0.2, w - 0.1));
    this.hpTo(d, 20, T, 0.03);
    this.hpTo(prev, BASS_CUT * 1.5, T, 0.03);
    this.curve(prev, OUT, T, prev.bar);
    this.retire(prev, w + prev.bar);
    // just before the swap: is the new song playing, where it should be?
    this.later(() => {
      if (this.mixId !== id || this.decks.get(this.slot) !== d) return;
      const want = cue - Math.max(0, T - c.currentTime);
      if (this.healthy(d) && Math.abs(d.el.currentTime - want) < 0.3) return;
      this.hold(prev, d, cue, id, (opts.tries || 0) + 1);
    }, Math.max(0.05, w - 0.15));
  }

  // a deck that is really producing sound
  healthy(d) { const e = d.el; return !d.bad && !e.paused && !e.seeking && e.readyState >= 3; }

  // Park a paused deck a little before the phrase it will come in on: the phone loads that part
  // in the background, and the transition later only jumps within what is already loaded.
  prime(d, cue) {
    if (!d || d.bad || !d.el.paused || !(cue >= 0)) return;
    d.primed = cue;
    this.seek(d, Math.max(0, cue - 2.2 * d.bar));
  }
  takePrimed(d) { const c = d.primed; d.primed = null; return c ?? null; }
  // on the menu: get the songs a run starts with (and the Warden) ready
  primeRun() {
    for (const slot of ['core_day', 'night_neon', 'industrial', 'rush_mode', 'warden_boss']) {
      if (!this.has(slot) || this.slot === slot) continue;
      const d = this.deck(slot);
      if (d.primed == null && d.el.paused) this.prime(d, this.cueFor(d, 'drop'));
    }
    if (this.has('opener')) this.deck('opener');
  }

  // the swap is off: the old song comes back to full, the new one waits silently until it plays,
  // then the mix is tried again (a few times, then a plain crossfade)
  hold(prev, d, cue, id, tries) {
    const c = this.ctx, now = c.currentTime;
    clearTimeout(prev.timer);
    for (const x of [prev, d]) { x.hp.frequency.cancelScheduledValues(now); x.gain.gain.cancelScheduledValues(now); }
    prev.hp.frequency.setValueAtTime(prev.hp.frequency.value, now); prev.hp.frequency.setTargetAtTime(20, now, 0.03);
    prev.gain.gain.setValueAtTime(prev.gain.gain.value, now); prev.gain.gain.setTargetAtTime(1, now, 0.03);
    d.gain.gain.setValueAtTime(d.gain.gain.value, now); d.gain.gain.setTargetAtTime(0, now, 0.03);
    this.run(prev);
    let waited = 0;
    const poll = () => {
      if (this.mixId !== id || this.decks.get(this.slot) !== d) return;
      waited += 0.1;
      if (this.healthy(d)) {
        // give up on the beat match after a few tries: a plain crossfade (the new song is playing)
        if (tries > 3 || !this.healthy(prev)) { this.run(d); this.fade(prev, d); }
        else this.mix(prev, d, { cue, tries, live: true });
        return;
      }
      // never let go of the old song before the new one really plays
      this.run(d);
      this.later(poll, waited > 6 ? 0.25 : 0.1);
    };
    this.later(poll, 0.1);
  }

  // a riser, then the new song drops in at full volume on a loud phrase (with an impact)
  launch(prev, d, opts) {
    const c = this.ctx, now = c.currentTime;
    const dur = Math.max(0.5, opts.delay ?? 0.9);
    this.drop(prev, d, dur, opts.fromTop ? Math.max(d.el.currentTime || 0, d.m.start || 0) : (this.takePrimed(d) ?? this.cueFor(d, 'drop'))); // (from the first note: no silent lead-in after the impact)
  }

  slam(prev, d) {
    const w = this.toBar(prev, 0.7);
    this.drop(prev, d, w, this.takePrimed(d) ?? this.cueFor(d, 'drop'));
  }

  drop(prev, d, dur, cue) {
    const c = this.ctx, now = c.currentTime, T = now + dur;
    const tonic = d.m.tonic ?? 2;
    if (prev) {
      // the old song thins out (bass and body sweep away) and dips just before the drop
      const f = prev.hp.frequency; f.cancelScheduledValues(now); f.setValueAtTime(Math.max(20, f.value), now);
      f.exponentialRampToValueAtTime(1800, T);
      const g = prev.gain.gain; g.cancelScheduledValues(now); g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(g.value * 0.75, T - 0.12); g.linearRampToValueAtTime(0, T);
      this.retire(prev, dur);
    }
    if (this.fx) this.fx.riser(now, dur, tonic);
    d.gain.gain.cancelScheduledValues(now); d.gain.gain.setValueAtTime(0, now);
    d.hp.frequency.cancelScheduledValues(now); d.hp.frequency.setValueAtTime(20, now);
    const pos = d.el.currentTime || 0;
    if (!(pos <= cue && cue - pos < 3 * d.bar)) this.seek(d, Math.max(0, cue - 1.5)); // not parked there yet
    const start = () => {
      if (!d.el.seeking && d.el.readyState >= 2) this.seek(d, cue - Math.max(0, T - c.currentTime));
      this.run(d);
      const id = this.mixId;
      // still loading: line it up as soon as it plays (if that's before the drop)
      const fix = () => {
        if (this.mixId !== id || T - c.currentTime < 0.08) return;
        if (!this.healthy(d)) { this.later(fix, 0.05); return; }
        const want = cue - (T - c.currentTime);
        if (Math.abs(d.el.currentTime - want) > 0.015) this.seek(d, want);
      };
      if (!this.healthy(d)) this.later(fix, 0.05);
    };
    this.pending = { T, d, cue, tonic };
    const id = this.mixId;
    // start the stream just ahead of the drop (start-up lag) while it is still silent
    this.later(start, dur - 0.25);
    // just before the drop: if the new song isn't really playing yet, the old one must not go quiet.
    // It comes back to full, and the drop is tried again as soon as the new song plays.
    if (prev) this.later(() => {
      if (this.mixId !== id || this.healthy(d)) return;
      this.rescue(prev, d, cue, id);
    }, Math.max(0.05, dur - 0.06));
    d.gain.gain.setValueAtTime(0, T - 0.005); d.gain.gain.linearRampToValueAtTime(1, T + 0.01);
    if (this.fx) this.fx.impact(T, tonic);
    this.later(() => { this.pending = null; if (this.onDrop) this.onDrop(); }, dur);
  }

  rescue(prev, d, cue, id) {
    const now = this.ctx.currentTime;
    this.clearTimers(); if (this.fx) this.fx.cancel();
    this.pending = null;
    clearTimeout(prev.timer);
    for (const x of [prev, d]) { x.hp.frequency.cancelScheduledValues(now); x.gain.gain.cancelScheduledValues(now); }
    prev.hp.frequency.setValueAtTime(Math.max(20, prev.hp.frequency.value), now); prev.hp.frequency.setTargetAtTime(20, now, 0.05);
    prev.gain.gain.setValueAtTime(prev.gain.gain.value, now); prev.gain.gain.setTargetAtTime(1, now, 0.03);
    d.gain.gain.setValueAtTime(d.gain.gain.value, now); d.gain.gain.setTargetAtTime(0, now, 0.02);
    prev.el.playbackRate = 1;
    this.run(prev);
    let waited = 0;
    const poll = () => {
      if (this.mixId !== id || this.decks.get(this.slot) !== d) return;
      waited += 0.1;
      this.run(d);
      if (this.healthy(d)) { this.drop(prev, d, 0.5, d.el.currentTime + 0.5); return; }
      // the old song keeps playing for as long as it takes (watch() rebuilds a stuck player)
      this.later(poll, waited > 8 ? 0.25 : 0.1);
    };
    this.later(poll, 0.1);
  }

  // the intro was skipped: bring a waiting drop forward
  hurry() {
    const p = this.pending, c = this.ctx;
    if (!p || p.T - c.currentTime < 0.45) return;
    const prev = [...this.decks.values()].find((x) => x !== p.d && !x.el.paused);
    this.clearTimers(); if (this.fx) this.fx.cancel();
    this.pending = null;
    this.drop(prev && prev.gain.gain.value > 0.01 ? prev : null, p.d, 0.4, p.cue);
  }

  // tape stop on the run song, then the menu song swells in
  stop(prev, d) {
    const c = this.ctx, now = c.currentTime;
    const el = prev.el;
    try { el.preservesPitch = false; el.mozPreservesPitch = false; el.webkitPreservesPitch = false; } catch (e) { /* older WebView */ }
    const steps = 10, len = 0.7;
    for (let i = 1; i <= steps; i++) this.later(() => { try { el.playbackRate = Math.max(0.1, 1 - 0.9 * Math.pow(i / steps, 1.6)); } catch (e) { /* range */ } }, (i / steps) * len);
    const g = prev.gain.gain; g.cancelScheduledValues(now); g.setValueAtTime(g.value, now);
    g.setValueAtTime(g.value, now + len * 0.55); g.linearRampToValueAtTime(0, now + len);
    this.retire(prev, len);
    this.hpTo(d, 20, now, 0.01);
    d.gain.gain.cancelScheduledValues(now); d.gain.gain.setValueAtTime(0, now);
    this.later(() => { if (this.slot !== d.slot) return; this.run(d); this.curve(d, IN, c.currentTime, 2.2); }, len + 0.35);
  }

  // start a song from the top next time it plays (a run's opening song)
  rewind(slot) {
    const d = this.decks.get(slot);
    if (!d || this.slot === slot) return;
    d.el.pause();
    try { d.el.currentTime = 0; } catch (e) { /* not loaded yet: it starts at 0 anyway */ }
  }

  // seconds left in a one-shot song (Infinity when unknown or not playing)
  remaining(slot) {
    const d = this.decks.get(slot);
    if (!d || !isFinite(d.el.duration) || d.el.paused) return Infinity;
    // a one-shot song counts down to the end of its last loud phrase, not to its fade-out
    return Math.min(d.el.duration, d.m.loop_end || Infinity) - d.el.currentTime;
  }

  get active() { return !!this.slot && this.has(this.slot); }

  // where we are in the current beat (0 on the beat), from the song's BPM and play position.
  // Drum and bass (~174) counts in half time, so the lights pulse on the kick and snare, not 3x a second.
  beat() {
    const d = this.slot && this.decks.get(this.slot);
    if (!d) return 0;
    const bpm = d.bpm > 140 ? d.bpm / 2 : d.bpm;
    const b = (d.el.currentTime - d.offset) * bpm / 60;
    return ((b % 1) + 1) % 1;
  }

  // the bar grid of the song that is playing, for gameplay on the beat (null while nothing plays cleanly)
  clock() {
    const d = this.slot && this.decks.get(this.slot);
    if (!d || !this.healthy(d) || this.pending || d.gain.gain.value < 0.5) return null;
    return { toBar: this.toBar(d, 0), bar: d.bar, beatLen: d.bar / (d.bpm > 140 ? 2 : 4) };
  }

  // Slow-Mo muffles the music
  setSlow(k) { this.lp.frequency.setTargetAtTime(20000 - k * 18900, this.ctx.currentTime, k > 0 ? 0.05 : 0.14); }

  // music switched off, or the app went to the background: stop streaming
  setRunning(enabled, paused) {
    this.enabled = enabled; this.paused = paused;
    const d = this.slot && this.decks.get(this.slot);
    if (!d) return;
    if (enabled && !paused) {
      if (d.el.paused && !this.pending) { this.run(d); if (d.gain.gain.value < 0.01) this.curve(d, IN, this.ctx.currentTime, 0.6); }
    } else d.el.pause();
  }
}
