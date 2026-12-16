const { chromium } = require('playwright');
const OUT = 'st';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 1 });
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack||'').slice(0,300))); page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 300)); });
  await page.goto('http://localhost:8790/index.html');
  await page.waitForFunction(() => document.getElementById('loading').classList.contains('hidden'), null, { timeout: 200000 });
  await page.evaluate(() => {
    const g = __game; g.applyLevel(2); g.save.tutorialDone = true; g.save.settings.intro = false; g.fpsCap = 0; g.save.stats.runs = 9;
    if (!g.save.chars.includes('kiko')) g.save.chars.push('kiko');
    let T = performance.now() + 20000; window.__q = []; window.requestAnimationFrame = (cb) => { window.__q.push(cb); return 1; };
    g._step = (s, god = true) => { for (let t = 0; t < s - 1e-6; t += 1 / 30) { if (god) { g.p.invuln = 1; g.p.chase = 0; g.p.stumble = 0; } T += 1000 / 30; const q = window.__q; window.__q = []; for (const c of q) c(T); } };
    g.ui.showMenu();
  });
  const log = [];
  log.push(['char0', await page.evaluate(() => __game.save.char)]);
  await page.evaluate(() => { document.getElementById('btnRoutes').click(); __game._step(0.3); document.getElementById('mapMore').click(); __game._step(0.3); document.querySelector('[data-rtab="story"]').click(); __game._step(0.3); });
  await page.screenshot({ path: `${OUT}/s1-tab.png`, timeout: 300000 });
  log.push(['tab', await page.evaluate(() => ({ chips: document.querySelectorAll('[data-story]').length, open: [...document.querySelectorAll('[data-story]:not(.locked)')].map(e => e.dataset.story), sel: __game.ui.selStory, info: (document.querySelector('.rinfo')||{innerText:''}).innerText.replace(/\n/g, ' / ').slice(0, 300) }))]);
  // select kiko chapter 0 and go
  const run = await page.evaluate(() => { const g = __game; const c = document.querySelector('[data-story="s-kiko-0"]'); if (!c) return { missing: document.getElementById('routesBody').innerText.slice(0,500), chars: g.save.chars }; c.click(); g._step(0.2); document.getElementById("storyGo").click(); g._step(1.5); return { char: g.spec.id, saveChar: g.save.char, mode: g.mode, route: g.route && g.route.id, tag: document.getElementById('modeTag').innerText, hud: document.getElementById('routeHud').innerText.replace(/\n/g, ' / '), intro: (document.querySelector('.sintro')||{innerText:''}).innerText.slice(0,200) }; });
  log.push(['run', run]);
  await page.screenshot({ path: `${OUT}/s2-run.png`, timeout: 300000 });
  const fin = await page.evaluate(() => { const g = __game; g.track('coins_run', 9999); g.track('tricks', 20); g.track('grind', 200); g._step(0.3); g.dist = g.route.len - 30; g._step(3); return { state: g.state, rec: g.save.routes['s-kiko-0'], hud: document.getElementById('routeHud').innerText.replace(/\n/g, ' / ') }; });
  log.push(['finish', fin]);
  await page.evaluate(() => __game._step(2, false)); await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/s3-results.png`, timeout: 300000 });
  log.push(['results', await page.evaluate(() => ({ card: document.getElementById('resDaily').innerText.slice(0, 400).replace(/\n/g, ' / '), next: document.getElementById('resNextRoute') && document.getElementById('resNextRoute').innerText }))]);
  // home: char restored?
  log.push(['home', await page.evaluate(() => { const g = __game; document.getElementById('btnHome').click(); g._step(0.5); return { state: g.state, char: g.spec.id, saveChar: g.save.char }; })]);
  // boss chapter: unlock prior chapters and run s-kiko-2
  const boss = await page.evaluate(() => { const g = __game; g.save.routes['s-kiko-1'] = { cleared: true, bars: 3 }; g.startRoute('s-kiko-2'); g._step(1); const r = { char: g.spec.id, boss: g.route.boss, nextAt: g.boss.nextAt, tag: document.getElementById('modeTag').innerText }; g.dist = 120; g._step(8); r.phase = g.boss.phase; r.dist = Math.round(g.dist); return r; });
  log.push(['boss', boss]);
  await page.screenshot({ path: `${OUT}/s4-boss.png`, timeout: 300000 });
  const bdef = await page.evaluate(() => { const g = __game; for (let i = 0; i < 60 && g.boss.phase !== 'off' && g.boss.phase !== 'finish'; i++) g._step(1); return { phase: g.boss.phase, bosses: g.save.stats.bosses, hud: document.getElementById('routeHud').innerText.replace(/\n/g, ' / ') }; });
  log.push(['bossdone', bdef]);
  log.push(['quit', await page.evaluate(() => { const g = __game; g.quitToMenu(); g._step(0.5); return { char: g.spec.id }; })]);
  for (const l of log) console.log(JSON.stringify(l));
  console.log('errors:', errs.join(' | ') || 'none');
  await browser.close();
})();
