// Thief Drone and Golden Hour events, and the delivery chain (dev build on :8790). Run: node tools/tests/tthief.js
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
    const raf = window.requestAnimationFrame, rf = g.renderFrame; window.requestAnimationFrame = () => 0; g.renderFrame = () => {};
    const crash = g.crash, stumble = g.stumble; g.crash = () => {}; g.stumble = () => {};
    let t = performance.now() + 500; const out = {};
    const sre = g.startRunEvent; g.startRunEvent = () => g.startThiefEvent(); // the thief first, then Golden Hour
    // chase: follow the thief's lane and jump into it
    const run = (follow, secs) => { for (let i = 0; i < secs * 60; i++) { t += 1000 / 60;
      if (follow && g.thief && !g.thief.caught && (i % 6) === 0 && g.state === 'running') { const L = g.p.lane; if (g.thief.lane !== L) g.input(g.thief.lane < L ? 'left' : 'right'); if (g.thief.gap < 3.1 && g.p.y < 0.3) g.input('up'); }
      g.frame(t); if (g.thief && g.thief.caught) window.__caught = true; if (follow === 'until' && !g.thief && i > 60) break; } };
    try {
      for (const follow of [true, false]) {
        if (g.state !== 'menu') g.quitToMenu();
        g.start('normal', { intro: false });
        run(false, 2);
        g.runCoins = 100; g.nextThief = g.dist + 5;
        const before = g.save.coins; window.__caught = false;
        run(false, 0.5);
        const ev = { started: !!(g.thief && g.thief.event), stolen: g.thief && g.thief.stolen, radio: document.getElementById('radio').textContent.slice(0, 40) };
        run(follow, 18);
        ev.caught = !!window.__caught; ev.net = g.save.coins - before; ev.cleared = !g.thief; ev.next = Math.round(g.nextThief - g.dist);
        out[follow ? 'follow' : 'ignore'] = ev;
      }
      // delivery chain: three deliveries in a row pay more each time
      const tips = [];
      for (let k = 0; k < 3; k++) {
        g.parcel = { state: 'carried', atTarget: true, from: g.dist - 200, drops: 0, misses: 0, to: { id: 'oldtown', name: 'Old Town', color: '#fff' } };
        const c0 = g.save.coins; g.deliverParcel({ x: 0, d: g.dist + 2 }); tips.push(g.save.coins - c0);
      }
      out.chainTips = tips; out.chain = g.parcelChain;
      g.parcel = { state: 'carried', atTarget: false, from: g.dist, drops: 0, misses: 0, to: { id: 'oldtown', name: 'Old Town', color: '#fff' } };
      g.endParcel(true); out.afterLost = g.parcelChain;
      // Golden Hour: coins count double for 15s, then it ends by itself
      g.startRunEvent = sre; const mr = Math.random; Math.random = () => 0.9; g.startRunEvent(); Math.random = mr;
      out.golden = { on: g.goldenT > 0 && document.body.classList.contains('golden') };
      run(false, 16); out.golden.off = !(g.goldenT > 0) && !document.body.classList.contains('golden');
    } finally { g.startRunEvent = sre; window.requestAnimationFrame = raf; g.renderFrame = rf; g.crash = crash; g.stumble = stumble; }
    return out;
  });
  console.log(JSON.stringify(r), 'errors:', errs.join(' | ') || 'none');
  await browser.close();
})();
