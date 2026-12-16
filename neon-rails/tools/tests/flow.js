const { chromium } = require('playwright');
const OUT = process.argv[2];
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, hasTouch: true });
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto('http://localhost:8766/index.html');
  await page.waitForFunction(() => document.getElementById('loading').classList.contains('hidden'), null, { timeout: 150000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => { __game.save.tutorialDone = true; __game.save.settings.intro = false; __game.save.coins = 5000; });
  // swipe-start via touch: tap
  await page.touchscreen.tap(200, 450);
  await page.waitForTimeout(800);
  const s1 = await page.evaluate(() => __game.state);
  // swipe left using pointer events from mouse
  await page.mouse.move(200, 500); await page.mouse.down(); await page.mouse.move(80, 505, { steps: 5 }); await page.mouse.up();
  await page.waitForTimeout(300);
  const lane = await page.evaluate(() => __game.p.lane);
  // force a crash and walk the menus
  await page.evaluate(() => { const g = __game; g.crash('hit'); for (let i = 0; i < 600 && g.state === 'dying'; i++) { g.time += 1 / 60; g.updateDying(1 / 60); g.animate(1 / 60); } });
  await page.waitForFunction(() => !document.getElementById('revive').classList.contains('hidden'), null, { timeout: 120000 });
  await page.waitForTimeout(800);
  await page.click('#btnSkip');
  await page.waitForTimeout(500);
  await page.screenshot({ path: OUT + '/f-results.png', timeout: 180000 });
  await page.click('#btnResShop');
  await page.waitForTimeout(400);
  await page.screenshot({ path: OUT + '/g-shop.png', timeout: 180000 });
  await page.click('#shopClose');
  await page.click('#btnMissions');
  await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + '/h-missions.png', timeout: 180000 });
  await page.click('#missClose');
  const back = await page.evaluate(() => window.onNativeBack());
  console.log(JSON.stringify({ s1, lane, back, saved: await page.evaluate(() => !!localStorage.getItem('neonrails.save.v1')) }));
  console.log(errs.join('\n') || 'no errors');
  await browser.close();
})();
