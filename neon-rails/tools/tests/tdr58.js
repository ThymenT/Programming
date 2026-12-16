const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 412, height: 860 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1]));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto('http://localhost:8790/index.html');
  await page.waitForFunction(() => document.getElementById('loading').classList.contains('hidden'), null, { timeout: 300000 });
  await page.evaluate(async () => {
    const g = __game; g.save.tutorialDone = true; g.save.settings.intro = false; g.frame = () => {};
    g.save.tips = { vent: 1, hatch: 1, hover: 1, ability: 1, sling: 1 };
    for (let i = 0; i < 400 && !g.rig.sculpted; i++) await new Promise((r) => setTimeout(r, 100));
    window.tick = (dt) => { g.time += dt; if (g.state === 'running') { g.runFrame(dt); } g.animate(dt); g.updateDrone(dt); g.updateCamera(dt); if (g.rainSplashes) g.rainSplashes(dt); };
    window.step = (n) => { for (let i = 0; i < n; i++) { __game.p.invuln = 1; __game.p.chase = 0; tick(1 / 60); } __game.p.invuln = 0; __game.renderFrame(); };
    g.start(); step(40);
  });
  await page.evaluate(() => {
    const g = __game, w = g.world;
    window.clearAhead = (a, b) => { for (const o of w.obs) if (o.front + o.len > g.dist + a && o.front < g.dist + b) { o.dead = true; for (const [, m] of o.parts) m.visible = false; } w.feats.length = 0; w.items.forEach((i) => { i.taken = true; }); w.laneEnd = [-1e9, -1e9, -1e9]; w.skyEnds = []; };
    w.gim.clearTrack = () => true;
    window.runTo = (cond, max = 600, fn) => { let n = 0; while (!cond() && n < max) { if (fn) fn(); g.p.chase = 0; tick(1 / 60); n++; } return n; };
  });
  const shot = async (name) => { await page.evaluate(() => __game.renderFrame()); await page.screenshot({ path: 's58/' + name + '.png' }); };
  const res = {};
  for (let run = 0; run < 4; run++) {
    res['chain' + run] = await page.evaluate(() => {
      const g = __game, w = g.world; clearAhead(-5, 200);
      const d = g.dist + 40; w.gim.nextSlap = 1e9; w.gim.nextDrone = 0; w.gim.nextWall = 1e9;
      w.gim.extras(d, [null, null, null], Math.random, g.speed);
      const ch = w.gim.list.filter((x) => x.kind === 'drones').pop();
      window.CH = ch;
      return { pads: ch.drones.map((o) => [o.lane, o.padY.toFixed(1), (o.front - g.dist).toFixed(0)].join('/')) };
    });
    if (run === 0) { await page.evaluate(() => runTo(() => CH.drones[0].front - __game.dist < 75)); await shot('fly75'); await page.evaluate(() => runTo(() => CH.drones[0].front - __game.dist < 52)); await shot('fly52'); }
    Object.assign(res['chain' + run], await page.evaluate(() => {
      const g = __game; const ch = CH; g.p.lane = ch.drones[0].lane; g.p.x = g.p.lane - 1; let jumped = false, minY = 9, lanes = [];
      const n = runTo(() => g.dist > ch.drones[ch.drones.length - 1].front + 6, 900, () => {
        if (!jumped && ch.drones[0].front - g.dist < g.speed * 0.5) { jumped = true; g.input('up'); }
        if (jumped && ch.n > 0 && ch.n < ch.drones.length && g.p.y < 1) minY = Math.min(minY, g.p.y);
        if (lanes[lanes.length - 1] !== g.p.lane) lanes.push(g.p.lane);
      });
      return { n: ch.n, of: ch.drones.length, lanes: lanes.join(''), fellOff: minY < 9, state: g.state };
    }));
    if (run === 1) await shot('after');
  }
  // mid chain shot
  await page.evaluate(() => {
    const g = __game, w = g.world; clearAhead(-5, 200);
    const d = g.dist + 40; w.gim.nextDrone = 0; w.gim.extras(d, [null, null, null], Math.random, g.speed);
    const ch = w.gim.list.filter((x) => x.kind === 'drones').pop(); g.p.lane = ch.drones[0].lane; let j = false;
    runTo(() => ch.n >= 2 && g.p.vy < 2, 900, () => { if (!j && ch.drones[0].front - g.dist < g.speed * 0.5) { j = true; g.input('up'); } });
  });
  await shot('mid');
  // arrivals: find obstacles with arrive and snapshot one of each type mid flight
  res.arr = await page.evaluate(() => {
    const g = __game, w = g.world; const seen = {}; let n = 0;
    for (let i = 0; i < 6000 && n < 3; i++) { tick(1 / 60); g.p.invuln = 1; g.p.chase = 0;
      for (const o of w.obs) if (o.arrive && !seen[o.arrive.type] && o.front - g.dist < 80 && o.front - g.dist > 70) { seen[o.arrive.type] = o.kind + '@' + Math.round(g.dist); n++; window['A_' + o.arrive.type] = 1; } }
    const c = w.obs.filter((o) => o.arrive).length;
    return { seen, count: c, total: w.obs.length, dist: Math.round(g.dist) };
  });
  console.log(JSON.stringify(res, null, 1));
  console.log('ERR', errs.slice(0, 5));
  await browser.close();
})();
