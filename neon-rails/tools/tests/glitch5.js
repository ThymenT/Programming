const { chromium } = require('playwright');
const OUT = process.argv[2] || 'gl';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 1 });
  const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 300)); });
  await page.goto('http://localhost:8765/index.html');
  await page.waitForFunction(() => document.getElementById('loading').classList.contains('hidden'), null, { timeout: 150000 });
  await page.evaluate(() => {
    const g = __game; g.applyLevel(2); g.save.tutorialDone = true; g.save.settings.intro = false; g.fpsCap = 0;
    g.save.glitch = { unlocked: true, deepest: -1, highest: 0, breaches: 1, current: 0 };
    let T = performance.now() + 20000; window.__q = []; window.requestAnimationFrame = (cb) => { window.__q.push(cb); return 1; };
    g._step = (s, god = true) => { for (let t = 0; t < s - 1e-6; t += 1 / 30) { if (god) { g.p.invuln = 1; g.p.chase = 0; g.p.stumble = 0; } T += 1000 / 30; const q = window.__q; window.__q = []; for (const c of q) c(T); } };
  });
  const log = [];
  // 1) GLITCH mode, fall a few layers: the layer is saved
  const a = await page.evaluate(() => { const g = __game; document.getElementById('btnGlitch').click(); g._step(3); g.glitch.enterLayer(-37); g._step(2); return { layer: g.glitch.layer, saved: g.save.glitch.current }; });
  log.push(['saved-layer', a]);
  // 2) a door blasts what's just ahead
  const b = await page.evaluate(() => {
    const g = __game, near = () => g.world.obs.filter(o => !o.dead && o.front + o.len > g.dist && o.front < g.dist + 70).length;
    g._step(2); const before = near();
    g.glitch.take({ kind: 'down', delta: -2 }); g._step(0.1);
    return { before, after: near(), to: g.glitch.trans && g.glitch.trans.to };
  });
  log.push(['blast', b]);
  await page.screenshot({ path: `${OUT}/p1-blast.png`, timeout: 300000 });
  await page.evaluate(() => __game._step(2));
  // 3) die: results, then Run Again starts where you were (mode was 'glitch')
  const c = await page.evaluate(async () => {
    const g = __game; g.p.invuln = 0; g.crash('hit'); g._step(4, false);
    g.state = 'gameover'; g.endRun();
    return { saved: g.save.glitch.current, mode: g.mode, card: document.getElementById('resDaily').innerText.slice(0, 160), btn: !!document.getElementById('resHome') };
  });
  log.push(['results', c]);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/p2-results.png`, timeout: 300000 });
  const d = await page.evaluate(() => { const g = __game; document.getElementById('results').classList.add('hidden'); g.restart(); g._step(1); return { layer: g.glitch.layer, saved: g.save.glitch.current, mode: g.mode }; });
  log.push(['run-again', d]);
  // 4) menu: lost state, can't afford, then buy home
  const e = await page.evaluate(() => {
    const g = __game; g.quitToMenu(); g._step(0.5);
    const txt = () => ({ glitch: document.getElementById('btnGlitch').innerText.replace(/\n/g, ' / '), home: document.getElementById('btnCityHome').classList.contains('hidden') ? null : document.getElementById('btnCityHome').innerText.replace(/\n/g, ' / ') });
    const lost = txt();
    g.save.coins = 50; g.ui.showMenu(); document.getElementById('btnCityHome').click();
    const poor = g.save.glitch.current;
    return { lost, poor, coins: g.save.coins };
  });
  log.push(['menu-lost', e]);
  await page.screenshot({ path: `${OUT}/p3-menu-lost.png`, timeout: 300000 });
  // settings while lost: locked
  const f = await page.evaluate(() => { const g = __game; g.ui.openSettings(); const el = document.querySelector('[data-glitch]'); const locked = el && el.classList.contains('locked'); el && el.click(); const off1 = !!g.save.settings.glitchOff; return { row: !!el, locked, off1 }; });
  log.push(['settings-lost', f]);
  const h = await page.evaluate(() => {
    const g = __game; document.querySelectorAll('.panel:not(.hidden), #settings').forEach((p) => p.classList && p.id === 'settings' && 0);
    g.save.coins = 50000; g.ui.showMenu(); document.getElementById("btnCityHome").click();
    const after = { saved: g.save.glitch.current, coins: g.save.coins, glitchBtn: document.getElementById('btnGlitch').innerText.replace(/\n/g, ' / '), homeHidden: document.getElementById('btnCityHome').classList.contains('hidden') };
    g.ui.openSettings(); const el = document.querySelector('[data-glitch]'); el.click();
    after.offNow = !!g.save.settings.glitchOff;
    g.ui.showMenu(); after.glitchHiddenWhenOff = document.getElementById('btnGlitch').classList.contains('hidden');
    return after;
  });
  log.push(['bought-home', h]);
  const k = await page.evaluate(() => { const g = __game; g.start('normal'); g._step(0.5); return { armed: g.glitch.armed, layer: g.glitch.layer }; });
  log.push(['off-run', k]);
  for (const l of log) console.log(JSON.stringify(l));
  console.log('errors:', errs.join(' | ') || 'none');
  await browser.close();
})();
