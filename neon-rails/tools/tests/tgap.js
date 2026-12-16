const { chromium } = require('playwright');
const OLD = process.argv[2] === 'old', WHOLE = process.argv[2] === 'whole', THR = +(process.env.THROTTLE || 1);
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 300, height: 600 } });
  await page.addInitScript(() => { window.NeonNative = new Proxy({}, { get: (t, k) => (k === 'toJSON' ? undefined : () => '') }); });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto('http://localhost:8790/index.html');
  await page.waitForFunction(() => document.getElementById('loading').classList.contains('hidden'), null, { timeout: 900000 });
  if (THR > 1) { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: THR }); }
  await page.evaluate(async ([OLD, WHOLE]) => {
    const g = __game; g.save.tutorialDone = true; g.save.settings.intro = false;
    g.renderer.render = () => {};
    g.audio.unlock();
    await new Promise((r) => setTimeout(r, 300));
    const a = g.audio, c = a.ctx;
    if (WHOLE) { const st = a.tracks.store; st.whole = true; for (const s of st.songs.values()) if (s.state === 'ready') s.setMode(); for (const d of a.tracks.decks.values()) a.tracks.attach(d, 0); }
    if (OLD && a.tracks.store) { a.tracks.store.disabled = true; for (const d of a.tracks.decks.values()) a.tracks.attach(d, 0); }
    const code = `registerProcessor('rms', class extends AudioWorkletProcessor { constructor(){super();this.s=0;this.n=0;this.buf=[];}
      process(ins){ const ch=ins[0]&&ins[0][0]; if(ch){ for(let i=0;i<ch.length;i++){this.s+=ch[i]*ch[i];} this.n+=ch.length;
        if(this.n>=480){ this.buf.push([currentTime, Math.sqrt(this.s/this.n)]); this.s=0;this.n=0; if(this.buf.length>=20){this.port.postMessage(this.buf);this.buf=[];} } } return true; } });`;
    await c.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'application/javascript' })));
    const node = new AudioWorkletNode(c, 'rms');
    a.mus.connect(node);
    const sink = c.createGain(); sink.gain.value = 0; node.connect(sink); sink.connect(c.destination);
    window.__rms = []; node.port.onmessage = (e) => { for (const x of e.data) __rms.push(x); };
    window.__marks = [];
    window.__pos = []; setInterval(() => { const T = __game.audio.tracks, d = T.slot && T.decks.get(T.slot); if (d) __pos.push([__game.audio.ctx.currentTime, T.slot, d.el.currentTime, d.gain.gain.value]); }, 100);
    const T = a.tracks, ev = (m) => __marks.push([c.currentTime, m]);
    for (const k of ['play', 'mix', 'drop', 'hold', 'rescue', 'fade', 'stop', 'attach', 'launch', 'slam', 'hurry']) {
      const f = T[k]; if (!f) continue;
      T[k] = function (...args) { const d = args[1] || args[0]; ev(k + ' ' + (typeof args[0] === 'string' ? args[0] : (args[0] && args[0].slot) || '') + (args[1] && args[1].slot ? '>' + args[1].slot : '')); return f.apply(this, args); };
    }
    const anyEl = [...T.decks.values()][0].el, P = Object.getPrototypeOf(anyEl);
    if (P.queue) { const q = P.queue; P.queue = function (seg, cs, from, fadeIn) { if (fadeIn) ev('el start ' + this.song.url.split('/').pop().slice(0, 12) + ' @' + from.toFixed(2) + ' lag ' + (cs + from - seg.t0 - c.currentTime).toFixed(3)); return q.apply(this, arguments); }; }
    if (P.stopAll) { const q = P.stopAll; P.stopAll = function (at) { if (this.items.length) ev('el stop ' + this.song.url.split('/').pop().slice(0, 12)); return q.apply(this, arguments); }; }
  }, [OLD, WHOLE]);
  const mark = (m) => page.evaluate((m) => __marks.push([__game.audio.ctx.currentTime, m]), m);
  const block = (ms) => page.evaluate((ms) => { const t = performance.now(); while (performance.now() - t < ms) {} }, ms);
  await page.waitForTimeout(5000); await mark('menu');
  await page.evaluate(() => { __game.start(); setInterval(() => { __game.p.invuln = 5; if (__game.boss) __game.boss.nextAt = 1e9; }, 20); }); await mark('start');
  await page.waitForTimeout(8000); await mark('run');
  // stalls of the game thread
  for (const ms of [300, 800, 1500, 2500]) { await block(ms); await page.waitForTimeout(2500); }
  await mark('stalls done');
  // quick slot changes (as jetpack / districts do), each followed by a stall right after the switch
  for (const s of ['coastal_sky', 'industrial', 'night_neon', 'core_day', 'industrial', 'coastal_sky']) {
    await page.evaluate((s) => __game.audio.setMusicSlot(s), s); await mark('slot ' + s);
    await page.waitForTimeout(400); await block(900); await page.waitForTimeout(5000);
  }
  // loop point: jump the playing song to just before its loop end
  await page.evaluate(() => { const t = __game.audio.tracks, d = t.decks.get(t.slot); d.el.currentTime = d.m.loop_end - 28; }); await mark('to loop');
  await page.waitForTimeout(32000); await mark('loop done');
  const r = await page.evaluate(() => ({ rms: __rms, marks: __marks, pos: __pos, slot: __game.audio.slot, store: !!(__game.audio.tracks.store && !__game.audio.tracks.store.disabled) }));
  // find dropouts: runs of blocks (10 ms) under -45 dBFS after the run started
  const t0 = r.marks.find((m) => m[1] === 'run')[0];
  const gaps = []; let st = null;
  for (const [t, v] of r.rms) {
    if (t < t0) continue;
    if (v < 0.0056) { if (st == null) st = t; } else if (st != null) { if (t - st >= 0.03) gaps.push([+st.toFixed(2), +(t - st).toFixed(2)]); st = null; }
  }
  const near0 = (t) => { let best = null; for (const m of r.marks) if (m[0] <= t && (!best || m[0] > best[0])) best = m; return best ? best[1] + ' +' + (t - best[0]).toFixed(1) : ''; };
  console.log((OLD ? 'OLD <audio>' : WHOLE ? 'WHOLE songs' : 'NEW stream') + ' x' + THR, 'store:', r.store, 'blocks:', r.rms.length, 'span', (r.rms[r.rms.length - 1][0] - t0).toFixed(1), 's');
  const near = (t) => r.marks.filter((m) => m[0] > t - 3 && m[0] < t + 1).map((m) => (m[0] - t).toFixed(2) + ' ' + m[1]).join(' ; ');
  for (const g of gaps) { const p = r.pos.filter((x) => Math.abs(x[0] - g[0]) < 0.35).map((x) => `${(x[0]-g[0]).toFixed(2)} ${x[1]} t=${x[2].toFixed(2)} g=${x[3].toFixed(2)}`); console.log('pos near', g[0], p.join(' | ')); }
  console.log('gaps (start, len):', gaps.length ? gaps.map((g) => `${g[0]} ${g[1]}s [${near(g[0])}]`).join('\n  ') : 'none');
  const lo = r.rms.filter(([t]) => t > t0).map(([, v]) => v).sort((a, b) => a - b);
  console.log('rms p1/p50:', lo[Math.floor(lo.length * 0.01)].toFixed(4), lo[Math.floor(lo.length / 2)].toFixed(4));
  console.log('errors', errs.slice(0, 5));
  await browser.close();
})();
