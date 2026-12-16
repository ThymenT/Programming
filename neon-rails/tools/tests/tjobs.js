// Jobs test (dev build on :8790): the map, a delivery to the locker, a Rush clock and a Chase. Run: node tools/tests/tjobs.js <outdir>
const { chromium } = require('playwright');
const OUT = (process.argv[2] || '.') + '/';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, hasTouch: true });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto('http://localhost:8790/index.html');
  await page.waitForFunction(() => document.getElementById('loading').classList.contains('hidden'), null, { timeout: 240000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const g = __game; g.save.tutorialDone = true; g.save.settings.intro = false; g.fpsCap = 0; });
  // play a job to the end with an autopilot; for a chase, follow the thief's lane and jump into it
  const play = (id, secs) => page.evaluate(([id, secs]) => {
    const g = __game; if (g.state !== 'menu') g.quitToMenu();
    g.ui.openMap(); const mapTxt = document.getElementById('mapBody').textContent.slice(0, 200); g.ui.hideAll();
    if (!g.startRoute(id)) return { id, error: 'not open', mapTxt };
    if (g.state === 'countdown' || g.state === 'intro') {}
    const radio = document.getElementById('radio').textContent;
    const raf = window.requestAnimationFrame, rf = g.renderFrame; window.requestAnimationFrame = () => 0; g.renderFrame = () => {};
    const crash = g.crash, stumble = g.stumble; g.crash = () => {}; g.stumble = () => {};
    let t = performance.now() + 500, fin = null, caughtAt = null, minGap = 99;
    try { for (let i = 0; i < secs * 60; i++) { t += 1000 / 60;
        if ((i % 6) === 0 && g.state === 'running') {
          const near = [99, 99, 99];
          for (const o of g.world.obs) { if (o.dead || o.kind === 'rail' || o.lane == null) continue; const a = o.front - g.dist; if (a > -1 && a < 40 && o.lane >= 0 && o.lane <= 2) near[o.lane] = Math.min(near[o.lane], a); }
          const L = g.p.lane; let best = L;
          if (g.thief && !g.thief.caught) { best = g.thief.lane; minGap = Math.min(minGap, g.thief.gap); if (g.thief.gap < 3.1 && g.p.y < 0.3) g.input('up'); }
          else for (let l = 0; l < 3; l++) if (near[l] > near[best] + 4) best = l;
          if (best !== L) g.input(best < L ? 'left' : 'right');
        }
        g.frame(t);
        if (g.thief && g.thief.caught && caughtAt == null) caughtAt = Math.round(g.dist);
        if (g.routeRun && g.routeRun.finished && fin == null) fin = { time: +g.runTime.toFixed(1), dist: Math.round(g.dist) };
        if (g.state === 'gameover' || g.state === 'menu') break;
      } } finally { window.requestAnimationFrame = raf; g.renderFrame = rf; g.crash = crash; g.stumble = stumble; g.last = performance.now(); }
    const rec = g.save.routes[id];
    return { id, state: g.state, fin, caughtAt, minGap: +minGap.toFixed(1), rec, radio: radio.slice(0, 60), hud: document.getElementById('routeHud').textContent.slice(0, 120) };
  }, [id, secs]);
  console.log(JSON.stringify(await play('j-1-1', 80)));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: OUT + 'j1.png', timeout: 180000 });
  console.log(JSON.stringify(await page.evaluate(() => document.getElementById('resDaily').textContent.slice(0, 300))));
  await page.evaluate(() => { const g = __game; for (const k of ['j-1-1', 'j-1-2', 'j-1-3']) g.save.routes[k] = { obj: [true, true, false], cleared: true }; });
  console.log(JSON.stringify(await play('j-1-3', 80)));
  await page.evaluate(() => { const g = __game; for (const k of ['j-2-1', 'j-2-2', 'j-2-3', 'j-3-1', 'j-3-2', 'j-1-w']) g.save.routes[k] = { obj: [true, true, false], cleared: true }; });
  console.log(JSON.stringify(await play('j-3-3', 80)));
  console.log(JSON.stringify(await play('j-1-4', 90)));
  await page.evaluate(() => { const g = __game; g.quitToMenu(); g.ui.mapSel = null; g.ui.openMap(); });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: OUT + 'j2.png', timeout: 180000 });
  console.log('errors:', errs.join(' | ') || 'none');
  await browser.close();
})();
