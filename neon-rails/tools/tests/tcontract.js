// Contracts test (dev build on :8790): a district hands out three goals in the endless run; goals pay, all three make it gold. Run: node tools/tests/tcontract.js
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, hasTouch: true });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto('http://localhost:8790/index.html');
  await page.waitForFunction(() => document.getElementById('loading').classList.contains('hidden'), null, { timeout: 240000 });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const g = __game; g.save.tutorialDone = true; g.save.settings.intro = false; g.fpsCap = 0;
    g.start('normal', { intro: false });
    const raf = window.requestAnimationFrame, rf = g.renderFrame; window.requestAnimationFrame = () => 0; g.renderFrame = () => {};
    const crash = g.crash; g.crash = () => {};
    let t = performance.now() + 500; const out = {};
    const step = (n) => { for (let i = 0; i < n; i++) { t += 1000 / 60; g.frame(t); } };
    try {
      step(120);
      const c = g.visit && g.visit.contract;
      out.first = c && c.goals.map((x) => x.ev + ':' + x.n);
      out.hud = document.getElementById('routeHud').textContent;
      const coins0 = g.save.coins, mult0 = g.multiplier();
      for (const x of c.goals) if (x.ev !== 'clean') g.track(x.ev, x.n);
      out.done = c.goals.map((x) => x.done);
      out.coinsGot = g.save.coins - coins0;
      out.nextGold = g.nextGold;
      // walk into the next district
      const d0 = g.visit.id; let k = 0;
      while (g.visit && g.visit.id === d0 && k++ < 60 * 120) step(1);
      out.newDistrict = g.visit && g.visit.id; out.gold = g.visit && g.visit.contract.gold; out.multUp = +(g.multiplier() - mult0).toFixed(1);
      out.hud2 = document.getElementById('routeHud').textContent.slice(0, 60);
      out.nextDistShown = getComputedStyle(document.getElementById('nextDist')).display;
    } finally { window.requestAnimationFrame = raf; g.renderFrame = rf; g.crash = crash; }
    return out;
  });
  console.log(JSON.stringify(r), 'errors:', errs.join(' | ') || 'none');
  await browser.close();
})();
