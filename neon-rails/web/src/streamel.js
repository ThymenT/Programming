// Gapless song streaming on the audio thread.
//
// An <audio> element piped into WebAudio is at the mercy of the phone's media player: a seek that
// has to load, a buffer underrun or a player Android quietly released all leave a hole in the music,
// and a busy game thread can't do a thing about it. So instead the MP3 is fetched once (a few MB)
// and decoded a slice at a time (~6.7 s, cut on frame lines with a few frames of overlap), and the
// decoded slices are queued on the audio thread well ahead of time, sample-exactly back to back with
// a 4 ms crossfade on each seam. Decoding runs off the main thread too, so a long frame, a district
// being built or a shader compiling can't stop the song.
//
// StreamEl stands in for the <audio> element Tracks used (currentTime, play, pause, playbackRate,
// seeking, readyState, ended, loop, 'error' and 'ended' events), so the DJ logic is unchanged.

const SEG_FRAMES = 256;   // frames per slice (1152 samples each: ~6.7 s at 44.1 kHz)
const PRE = 3, POST = 3;  // frames of overlap decoded before/after a slice (bit reservoir, MDCT overlap)
const X = 0.004;          // half the seam crossfade (s)
const AHEAD = 10;         // seconds of song queued on the audio thread
const DECODE_AHEAD = 22;  // seconds of song kept decoded in front of the play position
const LATENCY = 0.035;    // a (re)start is scheduled this far ahead

const BR = {
  1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],   // MPEG-1 layer III
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],       // MPEG-2/2.5 layer III
};
const SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

// frame offsets of an MP3 (layer III), skipping ID3 and a Xing/Info header frame
function parseMp3(b) {
  let i = 0;
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) i = 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127));
  const off = [];
  let rate = 0, spf = 1152, skip = 0;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) { i++; continue; }
    const ver = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3;
    const bi = b[i + 2] >> 4, si = (b[i + 2] >> 2) & 3, pad = (b[i + 2] >> 1) & 1;
    if (ver === 1 || layer !== 1 || bi === 0 || bi === 15 || si === 3) { i++; continue; }
    const sr = SR[ver][si], br = BR[ver === 3 ? 1 : 2][bi] * 1000;
    const n = ver === 3 ? 1152 : 576;
    const len = Math.floor(((ver === 3 ? 144 : 72) * br) / sr) + pad;
    if (len < 24) { i++; continue; }
    if (!rate) {
      rate = sr; spf = n;
      // a Xing/Info frame carries no audio; its LAME tag says how much encoder delay to skip
      const head = String.fromCharCode(...b.subarray(i + 4, Math.min(b.length, i + 48)));
      if (/Xing|Info/.test(head)) {
        const tag = String.fromCharCode(...b.subarray(i, Math.min(b.length, i + len)));
        const k = tag.indexOf('LAME');
        if (k >= 0 && i + k + 24 <= b.length) skip = ((b[i + k + 21] << 4) | (b[i + k + 22] >> 4)) + 529;
        i += len; continue;
      }
    }
    off.push(i);
    i += len;
  }
  off.push(b.length);
  return { off, frames: off.length - 1, rate, spf, skip };
}

class Song {
  constructor(store, url) {
    this.store = store; this.url = url;
    this.state = 'loading';
    this.segs = new Map(); // k -> { buf, lead, t0, t1 } (decoded) or { pending: true }
    this.load();
  }

  load() {
    this.state = 'loading';
    fetch(this.url).then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.arrayBuffer(); }).then((ab) => {
      this.bytes = new Uint8Array(ab);
      const p = parseMp3(this.bytes);
      if (!p.rate || p.frames < 4) throw new Error('not an mp3');
      Object.assign(this, p);
      this.fdur = p.spf / p.rate;                   // seconds per frame
      this.t0 = p.skip / p.rate;                    // song time 0 sits this far into the decoded audio
      this.duration = p.frames * this.fdur - this.t0;
      this.setMode();
      this.state = 'ready';
      this.store.changed(this);
    }).catch(() => { this.state = 'error'; this.store.failed(this); });
  }

  // slices, or (when this WebView can't decode slices) the whole song as one buffer
  setMode() {
    this.segFrames = this.store.whole ? this.frames : SEG_FRAMES;
    this.nseg = Math.ceil(this.frames / this.segFrames);
    this.segs.clear();
  }
  // slice k covers song time [segStart(k), segStart(k+1))
  segStart(k) { return k * this.segFrames * this.fdur - this.t0; }
  segAt(t) { return Math.max(0, Math.min(this.nseg - 1, Math.floor((t + this.t0) / (this.segFrames * this.fdur)))); }
  ready(k) { const s = this.segs.get(k); return !!(s && s.buf); }

  decode(k) {
    if (this.state !== 'ready' || k < 0 || k >= this.nseg || this.segs.has(k)) return;
    const e = { pending: true, k };
    this.segs.set(k, e);
    this.store.enqueue(this, k, e);
  }

  runDecode(k, e) {
    const F = this.segFrames, a = Math.max(0, k * F - PRE), b = Math.min(this.frames, (k + 1) * F + POST);
    const bytes = this.bytes.slice(this.off[a], this.off[b]).buffer;
    return this.store.decodeBytes(bytes, this.rate).then((buf) => {
      if (this.segs.get(k) !== e) return; // dropped meanwhile
      const lead = (k * F - a) * this.fdur;
      e.pending = false;
      Object.assign(e, { buf, lead, t0: this.segStart(k), t1: k === this.nseg - 1 ? this.duration : this.segStart(k + 1), tail: (b - Math.min(this.frames, (k + 1) * F)) * this.fdur });
      this.store.changed(this);
    }, (err) => {
      if (this.segs.get(k) === e) this.segs.delete(k);
      this.store.decodeFailed(this, err);
    });
  }
}

export class SongStore {
  constructor(ctx) {
    // how far ahead the music is kept ready, raised on a phone that had a dropout (and remembered)
    let b = 1; try { b = +localStorage.getItem('nr.musicAhead') || 1; } catch (e) { /* no storage */ }
    this.ahead = Math.min(2.5, Math.max(1, b));
    this.ctx = ctx;
    this.songs = new Map();
    this.els = new Set();
    this.queue = [];
    this.busy = 0;
    this.whole = false;    // slices won't decode here: decode each song whole instead (still gapless)
    this.disabled = false; // not even that: Tracks goes back to <audio> elements
    this.decodeFails = 0;
    this.decodeOk = 0;
    this.decoders = new Map();
  }

  song(url) {
    let s = this.songs.get(url);
    if (!s || s.state === 'error') { s = new Song(this, url); this.songs.set(url, s); }
    return s;
  }

  // decode at the file's own rate (no resampling, so overlapping slices match sample for sample);
  // the buffer source resamples to the output on the audio thread
  decodeBytes(bytes, rate) {
    let dc = this.decoders.get(rate);
    if (dc === undefined) {
      try { dc = new OfflineAudioContext(2, 1, rate); } catch (e) { dc = null; }
      this.decoders.set(rate, dc);
    }
    const c = dc || this.ctx;
    return new Promise((res, rej) => {
      let p;
      try { p = c.decodeAudioData(bytes, res, rej); } catch (e) { rej(e); return; }
      if (p && p.then) p.then(res, rej);
    });
  }

  enqueue(song, k, e) { this.queue.push({ song, k, e }); this.next(); }
  next() {
    while (this.busy < 2 && this.queue.length) {
      // the slice needed soonest goes first
      let bi = 0, bw = Infinity;
      for (let i = 0; i < this.queue.length; i++) { const w = this.urgency(this.queue[i]); if (w < bw) { bw = w; bi = i; } }
      const j = this.queue.splice(bi, 1)[0];
      if (j.song.segs.get(j.k) !== j.e) continue;
      this.busy++;
      j.song.runDecode(j.k, j.e).then(() => { this.busy--; this.decodeOk++; this.next(); }, () => { this.busy--; this.next(); });
    }
  }
  urgency(j) {
    let w = Infinity;
    for (const el of this.els) {
      if (el.song !== j.song) continue;
      const dt = j.song.segStart(j.k) - el.currentTime;
      w = Math.min(w, el.paused ? 1000 + Math.abs(dt) : dt < -10 ? 500 : Math.max(0, dt));
    }
    return w;
  }

  changed(song) { for (const el of this.els) if (el.song === song) el.pump(); }
  failed(song) { for (const el of [...this.els]) if (el.song === song) el.emit('error'); }
  decodeFailed(song) {
    this.decodeFails++;
    if (this.decodeOk || this.decodeFails < 3) return;
    if (!this.whole) {
      // never decoded a slice: try whole songs (more memory, but just as gapless)
      this.whole = true; this.decodeFails = 0;
      for (const s of this.songs.values()) if (s.state === 'ready') s.setMode();
      for (const el of this.els) { if (!el.paused) { el.pos = el.currentTime; el.stopAll(); el.waiting = true; } }
      for (const s of this.songs.values()) this.changed(s);
      return;
    }
    // not even that: this WebView can't decode MP3 at all, use the media player instead
    this.disabled = true; this.failed(song);
  }

  // keep every element fed, and drop decoded slices nobody needs any more
  pump() {
    for (const el of this.els) el.pump();
    if ((this.gcN = (this.gcN || 0) + 1) % 40) return;
    for (const s of this.songs.values()) {
      if (s.state !== 'ready') continue;
      const keep = new Set();
      for (const el of this.els) if (el.song === s) for (const k of el.wanted()) keep.add(k);
      for (const k of [...s.segs.keys()]) if (!keep.has(k)) s.segs.delete(k);
    }
  }
}

export class StreamEl {
  constructor(store, url) {
    this.store = store; this.ctx = store.ctx;
    this.song = store.song(url);
    this.out = this.ctx.createGain();
    this.paused = true; this.ended = false; this.loop = true;
    this.pos = 0;          // song time while paused / waiting
    this.items = [];       // queued slices: { k, src, g, cs (ctx time of the slice's own start), t0, t1 }
    this.waiting = false;  // playing, but the slice it needs isn't decoded yet
    this.rate = 1;
    this.touched = false;
    this.ls = {};
    store.els.add(this);
    if (this.song.state === 'error') setTimeout(() => this.emit('error'), 0);
  }

  addEventListener(type, fn) { (this.ls[type] || (this.ls[type] = [])).push(fn); }
  emit(type) { for (const fn of this.ls[type] || []) try { fn(); } catch (e) { /* listener */ } }
  connect(node) { this.out.connect(node); }
  disconnect() { try { this.out.disconnect(); } catch (e) { /* not connected */ } }
  removeAttribute() { this.dispose(); }
  load() { /* (an <audio> reset) */ }
  dispose() { this.stopAll(); this.paused = true; this.store.els.delete(this); this.disconnect(); }

  get duration() { return this.song.state === 'ready' ? this.song.duration : NaN; }
  get readyState() {
    const s = this.song;
    if (s.state !== 'ready') return 0;
    return s.ready(s.segAt(this.currentTime)) ? 4 : 1;
  }
  get seeking() { return this.song.state !== 'ready' || this.waiting || (!this.paused && !this.items.length); }

  get currentTime() {
    if (this.paused || this.waiting || !this.items.length) return this.pos;
    const now = this.ctx.currentTime;
    if (this.rate !== 1 && this.rateAt) return this.rateAt.pos + Math.max(0, now - this.rateAt.t) * this.rate;
    const first = this.items[0];
    if (now < first.cs + (first.from - first.t0)) return first.from; // not started yet
    for (const it of this.items) if (now < it.cs + (it.t1 - it.t0)) return it.t0 + (now - it.cs);
    const last = this.items[this.items.length - 1];
    return last.t1;
  }
  set currentTime(t) {
    if (!isFinite(t)) return;
    this.touched = true;
    const d = this.song.state === 'ready' ? this.song.duration : Infinity;
    t = Math.max(0, Math.min(t, d - 0.01));
    this.ended = false;
    if (this.paused) { this.pos = t; this.want(t); return; }
    // the old position keeps sounding until the new one starts (a jump, never a hole)
    this.stopAll(this.ctx.currentTime + LATENCY);
    this.pos = t; this.waiting = true;
    this.pump();
  }

  get playbackRate() { return this.rate; }
  set playbackRate(r) {
    r = Math.max(0.0625, Math.min(4, +r || 1));
    if (r === this.rate) return;
    if (this.paused || this.waiting || !this.items.length) { this.rate = r; return; }
    const now = this.ctx.currentTime, pos = this.currentTime;
    if (r === 1) { this.rate = 1; this.rateAt = null; this.currentTime = pos; return; } // back to normal: pick up from here
    // tape stop: slow the slice that is sounding, drop the ones queued after it
    if (!this.rateAt) this.rateAt = { t: now, pos };
    else this.rateAt = { t: now, pos };
    this.rate = r;
    for (const it of this.items.slice()) {
      if (it.cs - X > now) { this.kill(it); this.items.splice(this.items.indexOf(it), 1); } else it.src.playbackRate.setValueAtTime(r, now);
    }
  }

  play() {
    this.touched = true;
    if (!this.paused) return Promise.resolve();
    if (this.ended || (this.song.state === 'ready' && this.pos >= this.song.duration - 0.02)) { this.pos = 0; this.ended = false; }
    this.paused = false; this.waiting = true;
    this.pump();
    return Promise.resolve();
  }
  pause() {
    if (this.paused) return;
    this.pos = this.currentTime;
    this.paused = true; this.waiting = false;
    this.rateAt = null;
    this.stopAll();
  }

  kill(it) {
    try { it.src.onended = null; it.src.stop(); } catch (e) { /* not started */ }
    const g = it.g;
    setTimeout(() => { try { it.src.disconnect(); g.disconnect(); } catch (e) { /* gone */ } }, 100);
  }
  stopAll(at) {
    const now = Math.max(this.ctx.currentTime, at || 0);
    for (const it of this.items) {
      // a 4 ms fade rather than a hard cut
      try { it.g.gain.cancelScheduledValues(now); it.g.gain.setValueAtTime(1, now); it.g.gain.linearRampToValueAtTime(0, now + 0.004); it.src.stop(now + 0.006); } catch (e) { /* already stopped */ }
      const it2 = it; setTimeout(() => { try { it2.src.disconnect(); it2.g.disconnect(); } catch (e) { /* gone */ } }, 200);
    }
    this.items = [];
  }

  // the slices this element needs decoded
  wanted() {
    const s = this.song, out = [];
    if (s.state !== 'ready' || !this.touched) return out;
    const t = this.currentTime, k = s.segAt(t);
    if (this.store.whole && this.paused) return out; // whole songs: only the playing ones stay decoded
    const n = this.paused ? 1 : Math.ceil((DECODE_AHEAD * this.store.ahead) / (s.segFrames * s.fdur));
    for (let i = 0; i <= n; i++) {
      let j = k + i;
      if (j >= s.nseg) { if (!this.loop) break; j -= s.nseg; }
      out.push(j);
    }
    for (const it of this.items) out.push(it.k);
    return out;
  }
  want(t) {
    const s = this.song;
    if (s.state !== 'ready') return;
    const k = s.segAt(t);
    s.decode(k);
    if (k + 1 < s.nseg) s.decode(k + 1); else if (this.loop) s.decode(0);
  }

  // queue one slice; from = song time to start at (its own start for a continuation)
  queue(seg, cs, from, fadeIn) {
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
    src.buffer = seg.buf;
    src.connect(g); g.connect(this.out);
    const s = this.song, last = seg.k === s.nseg - 1 && !this.loop;
    const startAt = cs + (from - seg.t0);
    const pre = from > seg.t0 + 1e-6 ? 0 : Math.min(X, seg.lead);
    const when = startAt - pre, off = seg.lead + (from - seg.t0) - pre;
    const end = cs + (seg.t1 - seg.t0);
    const post = last ? 0 : Math.min(X, seg.tail || 0);
    const gp = g.gain;
    if (fadeIn) { gp.setValueAtTime(0, when); gp.linearRampToValueAtTime(1, when + 0.004); }
    else if (pre > 0) { gp.setValueAtTime(0, when); gp.linearRampToValueAtTime(1, startAt + pre); }
    else gp.setValueAtTime(1, when);
    if (post > 0) { gp.setValueAtTime(1, end - post); gp.linearRampToValueAtTime(0, end + post); }
    src.start(Math.max(when, c.currentTime), Math.max(0, off), Math.max(0.01, end + post - when));
    const it = { k: seg.k, src, g, cs, t0: seg.t0, t1: seg.t1, from };
    this.items.push(it);
    return it;
  }

  pump() {
    const s = this.song;
    if (s.state !== 'ready' || this.paused) { if (s.state === 'ready' && this.touched) this.want(this.pos); return; }
    if (this.rate !== 1) return; // tape stop in progress: nothing new
    const now = this.ctx.currentTime;
    // retire slices that have finished
    while (this.items.length > 1 && this.items[0].cs + (this.items[0].t1 - this.items[0].t0) + X < now) this.items.shift();
    for (const k of this.wanted()) s.decode(k);
    if (this.waiting) {
      // (re)start: line up so the song is at `pos` right now (the start-up latency is skipped)
      const t = Math.min(this.pos + LATENCY, s.duration - 0.005), k = s.segAt(t);
      if (!s.ready(k)) return;
      this.waiting = false;
      const seg = s.segs.get(k);
      const at = now + LATENCY;
      this.queue(seg, at - (t - seg.t0), t, true);
    }
    // keep AHEAD seconds queued
    for (let guard = 0; guard < 16; guard++) {
      const last = this.items[this.items.length - 1];
      if (!last) break;
      const end = last.cs + (last.t1 - last.t0);
      if (end > now + AHEAD * this.store.ahead) break;
      let k = last.k + 1;
      if (k >= s.nseg) {
        if (!this.loop) {
          if (now >= end) { this.items = []; this.pos = s.duration; this.paused = true; this.ended = true; this.emit('ended'); }
          break;
        }
        k = 0;
      }
      if (!s.ready(k)) {
        // not decoded in time (only after a very long stall): carry on from there once it is
        if (now > end - 0.05) { this.pos = k === 0 ? 0 : s.segStart(k); this.items = []; this.waiting = true; }
        break;
      }
      this.queue(s.segs.get(k), end, s.segStart(k), k === 0 && last.k !== -1 && last.k === s.nseg - 1);
    }
  }
}
