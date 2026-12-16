const { chromium } = require('playwright');
const OUT = 'rt';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 1 });
  const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 300)); });
  await page.goto('http://localhost:8765/index.html');
  await page.waitForFunction(() => document.getElementById('loading').classList.contains('hidden'), null, { timeout: 150000 });
  await page.evaluate(() => {
    const g = __game; g.applyLevel(2); g.save.tutorialDone = true; g.save.settings.intro = false; g.fpsCap = 0; g.save.stats.runs = 9;
    let T = performance.now() + 20000; window.__q = []; window.requestAnimationFrame = (cb) => { window.__q.push(cb); return 1; };
    g._step = (s, god = true) => { for (let t = 0; t < s - 1e-6; t += 1 / 30) { if (god) { g.p.invuln = 1; g.p.chase = 0; g.p.stumble = 0; } T += 1000 / 30; const q = window.__q; window.__q = []; for (const c of q) c(T); } };
    g.ui.showMenu();
  });
  const log = [];
  log.push(['menu', await page.evaluate(() => document.getElementById('btnRoutes').innerText.replace(/\n/g, ' / '))]);
  await page.evaluate(() => { document.getElementById('btnRoutes').click(); __game._step(0.3); document.getElementById('mapMore').click(); __game._step(0.3); });
  await page.screenshot({ path: `${OUT}/r1-map.png`, timeout: 300000 });
  log.push(['map', await page.evaluate(() => ({ chapters: document.querySelectorAll('.chapter').length, open: [...document.querySelectorAll('.rchip:not(.locked)')].map((e) => e.dataset.route), info: document.querySelector('.rinfo') && document.querySelector('.rinfo').innerText.replace(/\n/g, ' / ') }))]);
  // run 1-1
  const run = await page.evaluate(() => { const g = __game; document.getElementById('routeGo').click(); g._step(1.5); return { mode: g.mode, route: g.route && g.route.id, len: g.route && g.route.len, tag: document.getElementById('modeTag').innerText, hud: document.getElementById('routeHud').innerText.replace(/\n/g, ' / '), next: document.getElementById('nextDist').innerText }; });
  log.push(['run', run]);
  await page.evaluate(() => __game._step(3));
  await page.screenshot({ path: `${OUT}/r2-hud.png`, timeout: 300000 });
  // complete the coin objective, then the finish
  const fin = await page.evaluate(() => {
    const g = __game, c0 = g.save.coins;
    g.track('coins_run', 9999); g._step(0.2);
    g.dist = g.route.len - 30; g._step(3);
    return { state: g.state, coinsGained: g.save.coins - c0, rec: g.save.routes['0-0'], hud: document.getElementById('routeHud').innerText.replace(/\n/g, ' / ') };
  });
  log.push(['finish', fin]);
  await page.evaluate(() => __game._step(2, false));
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/r3-results.png`, timeout: 300000 });
  log.push(['results', await page.evaluate(() => ({ card: document.getElementById('resDaily').innerText.slice(0, 260).replace(/\n/g, ' / '), next: !!document.getElementById('resNextRoute'), best: __game.save.best }))]);
  const nx = await page.evaluate(() => { const g = __game; document.getElementById('resNextRoute').click(); g._step(1); return { mode: g.mode, route: g.route && g.route.id, state: g.state }; });
  log.push(['next', nx]);
  // results HOME button works again
  const home = await page.evaluate(() => { const g = __game; g.p.invuln = 0; g.crash('hit'); g._step(4, false); g.state = 'gameover'; g.endRun(); document.getElementById('btnHome').click(); g._step(0.3); return { state: g.state, menu: !document.getElementById('menu').classList.contains('hidden') }; });
  log.push(['home-button', home]);
  for (const l of log) console.log(JSON.stringify(l));
  console.log('errors:', errs.join(' | ') || 'none');
  await browser.close();
})();
