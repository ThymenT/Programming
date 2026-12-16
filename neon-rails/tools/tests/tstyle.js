// Phase 2 checks: STYLE levels and the chip, a stumble costs one level, the late-duck grace under an
// overhead bar, the crash label, and the "so close" line on the results. Dev build on port 8790.
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, hasTouch: true });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('http://localhost:8790/index.html');
  await page.waitForFunction(() => document.getElementById('loading').classList.contains('hidden'), null, { timeout: 240000 });
  const out = await page.evaluate(() => {
    const g = __game, r = {};
    g.save.tutorialDone = true; g.save.settings.intro = false; g.save.best = 10000; g.fpsCap = 0;
    let T = performance.now() + 1000; window.__q = []; window.requestAnimationFrame = (cb) => { window.__q.push(cb); return 1; };
    const step = (s) => { for (let t = 0; t < s; t += 1 / 30) { T += 1000 / 30; const q = window.__q.length ? window.__q : [(t) => g.frame(t)]; window.__q = []; for (const c of q) c(T); } };
    g.start('normal', { intro: false }); step(0.5);
    const chip = () => ({ text: document.querySelector('#combo b').textContent, lv: document.getElementById('combo').dataset.lv, hidden: document.getElementById('combo').classList.contains('hidden') });
    for (let i = 0; i < 4; i++) g.addCombo('tricks');
    r.express = { ...chip(), level: g.styleLevel(), audio: g.audio._style };
    step(0.1); r.audioAfterFrame = g.audio._style;
    for (let i = 0; i < 4; i++) g.addCombo('tricks');
    r.neon = { ...chip(), level: g.styleLevel(), flow: g.flow };
    g.p.chase = 0; g.stumble(); step(0.05);
    r.afterStumble = { ...chip(), level: g.styleLevel(), flow: g.flow, count: g.combo.count, state: g.state };
    // late duck: rolling during the grace moment saves you
    const bar = g.world.obs.find((o) => o.kind === 'high') || { kind: 'high', lane: g.p.lane, front: g.dist + 1, x: 0, dead: false };
    g.p.chase = 0; g.p.graceObj = bar; g.p.graceT = 0.12; g.p.roll = 0.6; step(0.04);
    r.duck = { state: g.state, grace: !!g.p.graceObj };
    // no roll: it's a crash
    g.p.chase = 0; g.p.roll = 0; g.p.graceObj = bar; g.p.graceT = 0.12; g.p.invuln = 0; g.pw.shield = 0; g.hover = 0; step(0.3);
    r.noDuck = { state: g.state, reason: g.deathReason, label: (document.querySelector('.crashLabel') || {}).textContent || null };
    return r;
  });
  console.log(JSON.stringify(out));
  // results: a run that ended near the best shows the "so close" line
  const res = await page.evaluate(() => {
    const g = __game;
    g.ui.showResults({ score: 9000, best: 10000, prevBest: 10000, isBest: false, mode: 'normal', coins: 10, dist: 500, mult: 1, rank: 2, daily: null, weekly: null, pass: { xp: 10, tier: 0, tiers: [] }, route: null });
    const el = document.querySelector('.soclose');
    return el ? el.textContent : null;
  }).catch((e) => 'results error: ' + e.message);
  console.log(JSON.stringify({ soclose: res }));
  const ok = out.express.text.startsWith('EXPRESS') && out.neon.flow && out.neon.text.startsWith('NEON')
    && !out.afterStumble.flow && out.afterStumble.level === 3 && out.afterStumble.text.startsWith('PRIORITY') && out.duck.state === 'running' && out.noDuck.state !== 'running'
    && /OVERHEAD|SWING/.test(out.noDuck.label || '');
  console.log(ok ? 'style test ok' : 'style test FAILED');
  console.log('errors:', errs.join(' | ') || 'none');
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
