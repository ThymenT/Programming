const { chromium } = require('playwright');
const THR = +(process.env.THROTTLE || 1);
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 300, height: 600 } });
  await page.addInitScript(() => { window.NeonNative = new Proxy({}, { get: (t, k) => (k === 'toJSON' ? undefined : () => '') }); });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto('http://localhost:8790/index.html');
  await page.waitForFunction(() => document.getElementById('loading').classList.contains('hidden'), null, { timeout: 900000 });
  if (THR > 1) { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: THR }); }
  await page.evaluate(async () => { const g = __game; g.save.tutorialDone = true; g.save.settings.intro = false; g.renderer.render = () => {}; g.audio.unlock(); });
  const D = () => page.evaluate(() => JSON.stringify(__game.audio.dropouts));
  const block = (ms) => page.evaluate((ms) => { const t = performance.now(); while (performance.now() - t < ms) {} }, ms);
  await page.waitForTimeout(6000);
  console.log('menu', await D());
  await page.evaluate(() => { __game.start(); setInterval(() => { __game.p.invuln = 5; if (__game.boss) __game.boss.nextAt = 1e9; }, 20); });
  await page.waitForTimeout(8000);
  for (const ms of [300, 800, 1500, 2500]) { await block(ms); await page.waitForTimeout(2500); }
  console.log('stalls', await D());
  for (const s of ['coastal_sky', 'industrial', 'night_neon', 'core_day', 'industrial', 'coastal_sky']) {
    await page.evaluate((s) => __game.audio.setMusicSlot(s), s); await page.waitForTimeout(400); await block(900); await page.waitForTimeout(5000);
  }
  console.log('slots', await D());
  // a phone interruption: the context gets suspended behind the game's back
  const st = await page.evaluate(async () => { const c = __game.audio.ctx; await c.suspend(); const s0 = c.state; await new Promise((r) => setTimeout(r, 1500)); return [s0, c.state]; });
  console.log('interrupt', st);
  await page.waitForTimeout(3000);
  await page.evaluate(() => { const t = __game.audio.tracks, d = t.decks.get(t.slot); d.el.currentTime = d.m.loop_end - 6; });
  await page.waitForTimeout(12000);
  console.log('loop+interrupt', await D());
  console.log(await page.evaluate(() => { const a = __game.audio, T = a.tracks, d = T.slot && T.decks.get(T.slot);
    return JSON.stringify({ state: __game.state, slot: T.slot, d: !!d, bad: d && d.bad, paused: d && d.el.paused, pending: !!T.pending, en: T.enabled, tp: T.paused, rate: d && d.el.playbackRate, vol: a.mus.gain.value, music: a.music, susp: a.suspended, grace: a._meterGrace - performance.now(), ctx: a.ctx.state }); }));
  await page.waitForFunction(() => __game.audio._meterGrace < performance.now() - 200, null, { timeout: 60000 });
  // a forced dropout must be caught
  await page.evaluate(async () => { const a = __game.audio; a.mus.disconnect(a.meter); const z = a.ctx.createGain(); z.gain.value = 0; a.mus.connect(z); z.connect(a.meter); await new Promise((r) => setTimeout(r, 400)); z.disconnect(); a.mus.connect(a.meter); });
  await page.waitForTimeout(1500);
  console.log('forced', await D());
  await page.evaluate(() => __game.audio.setMusicSlot('industrial')); await page.waitForTimeout(20000);
  console.log('after boost', await D(), await page.evaluate(() => [__game.audio.tracks.store.ahead, localStorage.getItem('nr.musicAhead'), (() => { const t = __game.audio.tracks, d = t.decks.get(t.slot); return d.el.items.length + ' items, queued to +' + (d.el.items[d.el.items.length - 1].cs + d.el.items[d.el.items.length - 1].t1 - d.el.items[d.el.items.length - 1].t0 - __game.audio.ctx.currentTime).toFixed(1) + 's'; })()]));
  await page.evaluate(() => { __game.ui.renderSettings(); });
  console.log(await page.evaluate(() => document.getElementById('musicCheck')?.textContent), errs);
  await browser.close();
})();
