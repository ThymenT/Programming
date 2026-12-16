const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 412, height: 860 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1]));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto('http://localhost:8791/index.html');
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
  const shot = async (name) => { await page.evaluate(() => __game.renderFrame()); await page.screenshot({ path: 's46/' + name + '.png' }); };
  const res = {};
  // 1 blast door: roll at the right moment -> no stumble
  res.blast = await page.evaluate(() => {
    const g = __game, w = g.world; clearAhead(-5, 120);
    const d = g.dist + 70; const r = w.gim.blastDoor(d); if (!r) return { placed: r, tunnel: w.gim.clearTrack(d - 60, d + 20) };
    runTo(() => d - g.dist < 18);
    return { ok: true };
  });
  await shot('blast');
  res.blast2 = await page.evaluate(() => {
    const g = __game; const d = g.world.gim.list.find((x) => x.kind === 'blast').d; const st0 = g.p.stumble, s0 = g.state;
    let rolled = false, hit = false;
    runTo(() => g.dist > d + 3, 300, () => { if (!rolled && d - g.dist < 5) { rolled = true; g.input('down'); } if (g.p.stumble > 0.3 || g.state !== 'running') hit = true; });
    return { hit, state: g.state, doorY: g.world.gim.list.find((x) => x.kind === 'blast')?.o.doorY };
  });
  // 2 crane
  res.crane = await page.evaluate(() => {
    const g = __game, w = g.world; clearAhead(-5, 120);
    const d = g.dist + 60; w.gim.crane(d);
    runTo(() => d - g.dist < 16);
    return { x: w.gim.list.find((x) => x.kind === 'crane').o.x };
  });
  await shot('crane');
  res.crane2 = await page.evaluate(() => {
    const g = __game; const c = g.world.gim.list.find((x) => x.kind === 'crane'); let hit = false, rolled = false;
    runTo(() => g.dist > c.d + 4, 300, () => { if (!rolled && c.d - g.dist < 4) { rolled = true; g.input('down'); } if (g.p.stumble > 0.3 || g.state !== 'running') hit = true; });
    return { hit, state: g.state };
  });
  // 3 slap switch
  res.slap = await page.evaluate(() => {
    const g = __game, w = g.world; clearAhead(-5, 120);
    const d = g.dist + 50; const content = [null, null, null];
    w.gim.nextSlap = 0; w.gim.nextDrone = 1e9; w.gim.nextWall = 1e9;
    w.gim.extras(d, content, () => 0.5 / 3 + 0.4, 18); // lane 1
    const s = w.gim.list.find((x) => x.kind === 'slap'); g.p.lane = s.lane;
    runTo(() => s.d - g.dist < 13);
    return { lane: s.lane, d: s.d };
  });
  await shot('slap');
  res.slap2 = await page.evaluate(() => {
    const g = __game, w = g.world; const s = w.gim.list.find((x) => x.kind === 'slap'); const c0 = w.coins.length; let jumped = false;
    runTo(() => g.dist > s.d + 3, 300, () => { if (!jumped && s.d - g.dist < g.speed * 0.42) { jumped = true; g.input('up'); } });
    return { used: s.used, coinsAdded: w.coins.length - c0 };
  });
  for (let i = 0; i < 2; i++) await page.evaluate(() => { for (let k = 0; k < 20; k++) tick(1 / 60); });
  await shot('slap_after');
  // 4 drones
  res.drones = await page.evaluate(() => {
    const g = __game, w = g.world; clearAhead(-5, 160);
    const d = g.dist + 40; w.gim.nextSlap = 1e9; w.gim.nextDrone = 0; w.gim.nextWall = 1e9;
    w.gim.extras(d, [null, null, null], () => 0.5, g.speed);
    const ch = w.gim.list.find((x) => x.kind === 'drones'); g.p.lane = ch.lane;
    runTo(() => ch.drones[0].front - g.dist < 14);
    return { lane: ch.lane, first: ch.drones[0].front - g.dist, spacing: ch.drones[1].front - ch.drones[0].front };
  });
  await shot('drones');
  res.drones2 = await page.evaluate(() => {
    const g = __game, w = g.world; const ch = w.gim.list.find((x) => x.kind === 'drones'); let jumped = false; const ys = [];
    // jump so the apex lands about at the first drone
    runTo(() => g.dist > ch.drones[3].front + 15 || (g.p.grounded && jumped && g.dist > ch.drones[0].front + 2), 500, () => { const a = ch.drones[0].front - g.dist; if (!jumped && a < g.speed * 0.55) { jumped = true; g.input('up'); } if (Math.round(g.dist) % 3 === 0) ys.push(+g.p.y.toFixed(1)); });
    return { n: ch.n, maxY: Math.max(...ys) };
  });
  // 5 wall run
  res.wall = await page.evaluate(() => {
    const g = __game, w = g.world; clearAhead(-5, 160);
    const d = g.dist + 30; w.gim.nextSlap = 1e9; w.gim.nextDrone = 1e9; w.gim.nextWall = 0;
    w.gim.extras(d, [null, null, null], () => 0.2, g.speed);
    const wl = w.gim.list.filter((x) => x.kind === 'wall').pop();
    if (!wl) return { none: true };
    g.p.lane = wl.lane; g.p.lt = 1;
    runTo(() => g.dist > wl.front + 4);
    const dbg = { lane: g.p.lane, x: g.p.x, at: !!w.gim.wallAt(wl.side, g.dist), rel: g.dist - wl.front, grind: !!g.p.grind, jet: g.pw.jetpack, hs: g.headstart, st: g.state };
    g.input(wl.side < 0 ? 'left' : 'right');
    const on = !!g.p.wall; dbg.on = on; const c0 = g.runCoins;
    runTo(() => g.dist > wl.front + 16);
    return { dbg, on, x: +g.p.x.toFixed(2), y: +g.p.y.toFixed(2), side: wl.side, coins: g.runCoins - c0 };
  });
  await shot('wall');
  res.wall2 = await page.evaluate(() => {
    const g = __game; const wl = g.world.gim.list.filter((x) => x.kind === 'wall').pop();
    runTo(() => !g.p.wall, 400);
    const off = { x: +g.p.x.toFixed(2), vy: +g.p.vy.toFixed(1), dist: +(g.dist - wl.end).toFixed(1) };
    runTo(() => g.p.grounded, 200);
    return { off, landed: g.p.grounded, lane: g.p.lane, state: g.state };
  });
  // 6 ice floes
  res.ice = await page.evaluate(() => {
    const g = __game, w = g.world; clearAhead(-5, 200);
    const d = g.dist + 40; w.gim.iceFloes(d, () => 0.5, g.speed);
    const ch = w.gim.list.find((x) => x.kind === 'ice'); g.p.lane = ch.lane;
    runTo(() => ch.floes[0].front - g.dist < 12);
    return { lane: ch.lane, n: ch.floes.length, len: ch.floes[0].len };
  });
  await shot('ice');
  res.ice2 = await page.evaluate(() => {
    const g = __game; const ch = g.world.gim.list.find((x) => x.kind === 'ice'); let st = 0, broke = 0;
    runTo(() => g.dist > ch.floes[ch.floes.length - 1].front + ch.floes[ch.floes.length - 1].len + 2, 900, () => { if (g.p.stumble > 0.3) st++; });
    broke = ch.floes.filter((o) => o.dead).length;
    return { broke, stumbleFrames: st, hops: ch.hops, state: g.state };
  });
  // 7 junction
  res.junction = await page.evaluate(() => {
    const g = __game, w = g.world; clearAhead(-5, 200); w.reserve = null; w.laneEnd = [-1e9, -1e9, -1e9]; w.safe = 1;
    const d = g.dist + 80; let ok = false, tries = 0; while (!ok && tries++ < 20) ok = w.gim.junction(d, Math.random);
    const j = w.gim.list.find((x) => x.kind === 'junction');
    if (!j) return { none: true };
    g.p.lane = j.o.junction.from === 1 ? 0 : (j.o.junction.from === 0 ? 2 : 0);
    const xs = []; runTo(() => j.o.front < g.dist + 30, 600, () => xs.push(j.o.x));
    return { from: j.o.junction.from, to: j.o.junction.to, x0: xs[0], x1: +j.o.x.toFixed(2), k: j.o.junction.k };
  });
  await shot('junction');
  console.log(JSON.stringify(res, null, 0));
  console.log('errors:', errs.length ? errs.join('\n') : 'none');
  await browser.close();
})();
