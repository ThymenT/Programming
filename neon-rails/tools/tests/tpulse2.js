const { chromium } = require('playwright');
const MODE = process.argv[2] || 'perfect'; // perfect | idle
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 412, height: 860 } });
  await page.addInitScript(() => { window.NeonNative = new Proxy({}, { get: (t, k) => (k === 'toJSON' ? undefined : () => '') }); });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto('http://localhost:8790/index.html');
  await page.waitForFunction(() => document.getElementById('loading').classList.contains('hidden'), null, { timeout: 300000 });
  await page.evaluate(() => { const g = __game; g.save.tutorialDone = true; g.save.settings.intro = false; g.save.settings.glitchOff = true; g.save.stats.pulses = 10; g.audio.unlock(); });
  await page.waitForTimeout(4000);
  await page.evaluate(() => { const g = __game; g.renderer.render = () => {}; g.useComposer = false; g.activeComposer = null; g.start(); g.opener = false; window.__inv = setInterval(() => { if (!window.__live) g.p.invuln = 5; }, 20); });
  await page.waitForTimeout(7000);
  await page.evaluate((MODE) => { const g = __game; g.nextPulseAt = g.dist + 1; g.boss.nextAt = 1e9; window.__log = [];
    const tick = () => { const P = g.pulse;
      if (P && P.announced && !window.__live && g.dist > P.start - P.v * 0.8) { window.__live = true; g.p.invuln = 0; window.__log.push('live at ' + Math.round(g.dist) + ' lane ' + g.p.lane); }
      if (P && window.__live && MODE === 'perfect') {
        // the funnel: get to the middle lane before it
        if (!window.__fun) { window.__fun = true; while (g.p.lane < 1) g.input('right'); while (g.p.lane > 1) g.input('left'); }
        for (let i = 0; i < P.rows.length; i++) { const r = P.rows[i]; const at = r.d - P.v * 0.3; if (!r.done && g.dist >= at) { r.done = true; const a = { jump: 'up', roll: 'down', left: 'left', right: 'right' }[r.kind]; g.input(a); window.__log.push(i + ':' + r.kind + '@' + (g.dist - at).toFixed(2)); } } }
      if (g.state === 'dying' || g.state === 'gameover') { window.__log.push('CRASH at ' + Math.round(g.dist) + ' ' + (g.lastHit || '')); return; }
      if (window.__live && !g.pulse) { window.__log.push('section over'); return; }
      requestAnimationFrame(tick); };
    requestAnimationFrame(tick); }, MODE);
  for (let i = 0; i < 60; i++) { await page.waitForTimeout(1000); const done = await page.evaluate(() => __log.some((l) => /CRASH|section over/.test(l))); if (done) break; }
  const r = await page.evaluate(() => ({ log: __log, st: __game.save.stats.pulseBest, callout: document.getElementById('callout').innerText.replace(/\n/g, ' '), state: __game.state }));
  console.log(MODE, JSON.stringify(r));
  console.log('errors:', errs.length ? errs.join('\n') : 'none');
  await browser.close();
})();
