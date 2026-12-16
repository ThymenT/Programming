const { chromium } = require('playwright');
const MODE = process.argv[2] || 'normal', SECS = +(process.argv[3] || 600), CHAR = process.argv[4] || '';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 300, height: 600 } });
  await page.addInitScript((i) => { window.__INTRO = i; }, !!process.env.INTRO);
  await page.addInitScript(() => { window.NeonNative = new Proxy({}, { get: (t, k) => (k === 'toJSON' ? undefined : () => '') }); });
  const errs = []; page.on('pageerror', e => errs.push(e.stack ? e.stack.split('\n').slice(0, 5).join(' | ') : e.message));
  await page.goto('http://localhost:8790/index.html');
  await page.waitForFunction(() => document.getElementById('loading').classList.contains('hidden'), null, { timeout: 300000 });
  const out = await page.evaluate(async ([MODE, SECS, CHAR]) => {
    const g = __game; g.save.tutorialDone = true; g.save.settings.intro = !!window.__INTRO;
    if (CHAR) { g.save.chars = [...new Set([...(g.save.chars || []), CHAR, 'zip', 'kiko', 'nova', 'rex'])]; g.setCharacter(CHAR, g.save.board); g.save.char = CHAR; }
    g.renderer.render = () => {}; g.useComposer = false; g.activeComposer = null;
    g.start(MODE === 'normal' ? undefined : MODE); g.opener = false;
    const errs = []; const ev = [];
    let t = 0, n = 0;
    const step = 1 / 30;
    while (t < SECS) {
      if (g.state === 'intro') g.updateIntro(step);
      g.p.invuln = 5; if (g.boss) g.boss.nextAt = g.boss.nextAt;
      if (g.state === 'dying' || g.state === 'gameover') { ev.push('died@' + Math.round(g.dist)); break; }
      if (n % 900 === 450 && g.state === 'running') { g.pw.jetpack = 6; }
      if (n % 37 === 0 && g.state === 'running') { const a = ['left', 'right', 'up', 'down'][Math.floor(Math.random() * 4)]; try { g.input(a); } catch (e) { errs.push('act ' + e.stack.split('\n').slice(0, 4).join(' | ')); } }
      try {
        g.time += step;
        if (g.state === 'running') { g.runFrame(step); if (g.state === 'running') g.boss.update(step); }
        g.animate(step); g.updateDrone(step); g.transit.update(step); g.updateMusicSlot(step); g.particles.update(step, g.camera);
      } catch (e) { errs.push(Math.round(g.dist) + ' ' + e.stack.split('\n').slice(0, 5).join(' | ')); if (errs.length > 5) break; }
      t += step; n++;
      if (n % 300 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    return { dist: Math.round(g.dist), state: g.state, errs, ev, district: g.city.district.id };
  }, [MODE, SECS, CHAR]);
  console.log(JSON.stringify(out, null, 1)); console.log('pageerrors', errs.slice(0, 5));
  await browser.close();
})();
