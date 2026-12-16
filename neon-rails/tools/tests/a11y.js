const { chromium } = require('playwright');
const OUT = process.argv[2];
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 412, height: 860 } });
  await ctx.addInitScript(() => { window.vibes = []; const st = {}; window.NeonNative = { getFlag: (k) => st[k] || '', setFlag: (k, v) => { st[k] = v; }, setFlagAsync: (k, v) => { st[k] = v; }, vibrate: (ms) => window.vibes.push(ms) }; });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto('http://localhost:8765/index.html');
  await page.waitForFunction(() => document.getElementById('loading').classList.contains('hidden'), null, { timeout: 90000 });
  const r = await page.evaluate(() => {
    const g = __game; g.save.tutorialDone = true; __game.save.settings.intro = false;
    document.getElementById('btnSettings').click();
    const out = {};
    for (const v of ['0', '0.5', '1.6']) { window.vibes = []; document.querySelector(`[data-vib="${v}"]`).click(); out['vib' + v] = window.vibes.slice(); }
    document.querySelector('[data-k="reduceMotion"]').click();
    document.querySelector('[data-k="bigHud"]').click();
    document.querySelector('[data-k="colorblind"]').click();
    out.bodyClass = document.body.className;
    g.hitStop(0.1); out.hitStopBlocked = !(g.hs && g.hs.t > 0);
    g.ui.flash('#fff'); out.flashOpacity = document.getElementById('flash').style.opacity || '0';
    document.getElementById('setClose').click();
    g.start(); g.frame = () => {};
    g.world.reset(); g.world.nextFrenzy = 1e9; g.world.cursor = g.dist + 400;
    g.world.addTrain(1, g.dist + 70, 2, true);
    g.world.addTrain(0, g.dist + 40, 2);
    for (let i = 0; i < 30; i++) { g.p.invuln = 9; g.p.chase = 0; g.runFrame(1 / 60); g.animate(1 / 60); g.updateCamera(1 / 60); }
    out.warnVisible = g.world._warn.filter((s) => s.visible).length;
    g.p.invuln = 0; g.animate(1 / 60); g.renderer.render(g.scene, g.camera);
    document.getElementById('toasts').innerHTML = '';
    return out;
  });
  console.log(JSON.stringify(r));
  await page.screenshot({ path: OUT + '/x3-a11y.png' });
  console.log('errors:', errs.join(' | ') || 'none');
  await browser.close();
})();
