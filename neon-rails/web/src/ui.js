import { HEROES } from './runnerart.js';
import { layerName, layerSpec } from './glitch.js';
import { ic } from './icons.js';
import { routeSpec, routeRec, routeOpen, objText, totalBars, MAX_BARS, PER_CHAPTER, nextRoute, bars, encodeCourse, decodeCourse, prettyCode, COURSE_OBJS, COURSE_LENS, COURSE_PACES, COURSE_FEATS } from './routes.js';
import { DISTRICTS } from './city.js';
import { STORIES, storyId } from './story.js';
import { STATIONS, TYPES as JOB_TYPES, WARDEN_STARS, OPEN_ACT, jobSpec, jobsOf, jobStars, jobCleared, jobOpen, stationStars, stationOpen, stationDone, currentJob, totalStars } from './jobs.js';
import { DISTRICTS as CITY_DISTRICTS } from './city.js';
import * as playlog from './playlog.js';
import { on } from './features.js';
import { STYLE, styleLevel } from './style.js';
import { UPGRADES, UPGRADE_COSTS, ITEMS, writeSave, upgradeDuration, todaysWord, WORD_REWARD, exportSave, importSave, freezeSaves } from './save.js';
import { CHARACTERS, BOARDS, OUTFITS, OUTFIT_COST, DECK_COLORS, DECK_PATTERNS, DECK_PATTERN_NAMES, DECK_STICKERS, DECK_TRAILS, DECK_TRAIL_NAMES, MAX_STICKERS } from './characters.js';
import { loadGhost, encodeGhost, decodeGhost, saveFriendGhost } from './ghost.js';
import { ACHIEVEMENTS, achValue, claimable, LADDERS, ladderGoal, ladderReward, ladderXp, ladderLevel, ladderReady, ladderTier, totalLadderLevels } from './achievements.js';
import { iconDataURL, PCOLORS, stickerDataURL } from './textures.js';
// power-ups that have painted icons (assets/art/pu-*.webp); the rest are drawn in code
const ART_PU = ['magnet', 'jetpack', 'spring', 'x2', 'shield', 'turbo', 'slowmo', 'hover', 'mystery'];
import { currentChallenge, weeklyState, WEEKLY_TIERS, msToWeekEnd } from './challenges.js';
import { ABILITIES } from './abilities.js';
import { makeShareCard, preloadShareArt } from './sharecard.js';
import { popIn, countTo, spring } from './spring.js';
import { LANGS, tr, km } from './strings.js';
import { OUTFIT_SETS, grantReward, ownsSet } from './pass.js';
import { rankOf, rankState, rankReward, rankRewardLabel, rankNeed, xpForRank, RANK_MAX, MULT_MAX } from './rank.js';
import { MOVES, MOVE, TIERS, FLOW_AT, moveCount, moveTier, moveClaimable, movesClaimable, STICKERS, ALBUM_ORDER, PAGE_REWARD, STICKER_TOTAL, stickerId, pageDone, albumClaimable, stickerFace, moveIcon } from './moves.js';

const $ = (id) => document.getElementById(id);
// menu tiles that unlock over the first runs: [button, runs needed, name, what it is]
const UNLOCKS = []; // (4.0: Moves, Stickers and Trophies live in the Logbook, open from the start)
// the Logbook: one screen with tabs, made of the panels that used to be separate menu tiles
const rankOfSet = (set) => { for (let r = 5; r <= 50; r += 5) { const w = rankReward(r); if (w && w.set === set) return r; } return '?'; };
const LOG_TABS = [['pass', 'RANK'], ['missions', 'TASKS'], ['moves', 'MOVES'], ['album', 'STICKERS'], ['trophies', 'TROPHIES']];
const SKIP_COST = 1000;
const PANELS = ['shop', 'missions', 'settings', 'trophies', 'profile', 'chars', 'moves', 'album', 'pass', 'routes', 'map'];

export class UI {
  constructor(save, audio) {
    this.save = save;
    this.audio = audio;
    this.icons = {};
    for (const k of ['magnet', 'jetpack', 'spring', 'x2', 'shield', 'turbo', 'slowmo', 'hover', 'headstart', 'booster', 'mystery', 'trophy']) {
      this.icons[k] = ART_PU.includes(k) ? `assets/art/pu-${k}.webp` : iconDataURL(k, 96, true);
    }
    this.plainHover = 'assets/art/pu-hover.webp';
    for (const c of CHARACTERS) preloadShareArt(c.id);
    this.bars = {};
    this.shopTab = 'up';
    this.charTab = 'char';
    this.reviveTimer = null;
    $('hoverBtn').querySelector('img').src = this.plainHover;
  }

  bind(game) {
    this.game = game;
    const click = (id, fn) => $(id).addEventListener('click', (e) => { e.stopPropagation(); this.audio.unlock(); this.audio.play('click'); fn(); });
    click('pauseBtn', () => game.pause());
    click('hoverBtn', () => game.useHover());
    click('abilityBtn', () => game.useAbility());
    click('tagBtn', () => game.tagIn());
    click('emoteBtn', () => { const name = game.playEmote(); $('emoteName').textContent = name; });
    // tap-zone controls: jump and roll buttons react on touch-down, like a swipe would
    for (const [id, a] of [['tzJump', 'up'], ['tzRoll', 'down']]) {
      $(id).addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); this.audio.unlock(); game.input(a); });
    }
    click('btnResume', () => game.resume());
    click('btnQuit', () => game.quitToMenu());
    click('pSound', () => this.toggleSetting('sound'));
    click('pMusic', () => this.toggleSetting('music'));
    click('btnRevive', () => {
      if (performance.now() < (this.reviveLock || 0)) return; // ignore frantic taps from just before the crash
      if (!game.revive()) this.audio.play('deny'); else this.stopReviveTimer();
    });
    click('btnSkip', () => this.declineRevive());
    click('btnCell', () => {
      if (performance.now() < (this.reviveLock || 0)) return;
      if (!game.revive(true)) this.audio.play('deny'); else this.stopReviveTimer();
    });
    click('btnAgain', () => { const m = game.mode; this.hideAll(); this.stopReviveTimer(); game.restart(m); });
    click('btnRestart', () => { const m = game.mode; this.hideAll(); game.restart(m); });
    click('btnHome', () => { this.hideAll(); game.quitToMenu(); });
    click('btnResShop', () => { this.hideAll(); game.quitToMenu(); this.openShop(); });
    click('btnResShare', () => this.openShare());
    click('shareClose', () => $('shareView').classList.add('hidden'));
    click('btnPhoto', () => game.openPhoto());
    click('lockerPhoto', () => game.openPhoto());
    click('shareSend', () => this.sendShare());
    click('shareSave', () => this.saveShare());
    click('btnShop', () => this.openShop());
    click('btnMissions', () => this.openMissions());
    click('btnSettings', () => this.openSettings());
    // locked menu tiles (new players) explain themselves instead of opening
    for (const [id, n] of UNLOCKS) {
      $(id).addEventListener('click', (e) => {
        if (!$(id).classList.contains('locked')) return;
        e.stopImmediatePropagation();
        this.audio.play('deny');
        this.toast('NOT YET', `Unlocks after ${n} runs · ${Math.max(0, n - this.save.stats.runs)} to go`, '');
      });
    }
    click('btnLog', () => this.openPass());
    click('btnPass', () => this.openPass());
    // the Logbook's tab strip sits on top of each of its five screens
    const openers = { pass: () => this.openPass(), missions: () => this.openMissions(), moves: () => this.openMoves(), album: () => this.openAlbum(), trophies: () => this.openTrophies() };
    for (const [id] of LOG_TABS) {
      const panel = $(id), h2 = panel.querySelector('.phead h2');
      if (h2) { h2.textContent = 'LOGBOOK'; h2.removeAttribute('data-i18n'); }
      panel.querySelector('.phead').insertAdjacentHTML('afterend', `<div class="tabs logtabs">${LOG_TABS.map(([t, n]) => `<button data-log="${t}" class="${t === id ? 'on' : ''}">${n}<span class="dot hidden" data-logdot="${t}"></span></button>`).join('')}</div>`);
      panel.querySelectorAll('.logtabs button').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); if (b.dataset.log === id) return; this.audio.play('click'); openers[b.dataset.log](); }));
    }
    click('passClose', () => this.closePanel('pass'));
    click('movesClose', () => this.closePanel('moves'));
    click('albumClose', () => this.closePanel('album'));
    click('btnProfile', () => this.openProfile());
    click('btnChars', () => this.openChars());
    click('btnDaily', () => game.start('daily'));
    click('btnWeekly', () => game.start('weekly'));
    // lost in the layers: this continues where you are; otherwise it dives into Layer -1
    click('btnRoutes', () => this.openMap());
    click('mapClose', () => this.closePanel('map'));
    click('routesClose', () => this.closePanel('routes'));
    click('btnGlitch', () => game.start(this.save.glitch && this.save.glitch.current ? 'normal' : 'glitch'));
    click('btnCityHome', () => this.buyHome());
    click('shopClose', () => this.closePanel('shop'));
    click('missClose', () => this.closePanel('missions'));
    click('setClose', () => this.closePanel('settings'));
    click('trophClose', () => this.closePanel('trophies'));
    click('profClose', () => this.closePanel('profile'));
    click('charsClose', () => this.closePanel('chars'));
    click('charPrev', () => this.browse(-1));
    click('homePrev', () => this.cycleRunner(-1));
    click('homeNext', () => this.cycleRunner(1));
    click('charNext', () => this.browse(1));
    click('charAction', () => this.charAction());
    click('deckEditBtn', () => { this.deckEditing = true; this.renderChars(); });
    document.querySelectorAll('#shop .tabs button').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); this.audio.play('click');
      this.shopTab = b.dataset.tab;
      document.querySelectorAll('#shop .tabs button').forEach((x) => x.classList.toggle('on', x === b));
      this.renderShop();
    }));
    document.querySelectorAll('#chars .tabs button').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); this.audio.play('click');
      this.charTab = b.dataset.ctab; this.deckEditing = false;
      document.querySelectorAll('#chars .tabs button').forEach((x) => x.classList.toggle('on', x === b));
      const list = this.charTab === 'char' ? CHARACTERS : BOARDS;
      const cur = this.charTab === 'char' ? this.save.char : this.save.board;
      this.charIdx = Math.max(0, list.findIndex((c) => c.id === cur));
      this.renderChars();
    }));
    this.refreshPauseToggles();
  }

  isUi(el) { return !!(el && el.closest && el.closest('[data-ui]')); }
  isButton(el) { return !!(el && el.closest && el.closest('button, .toggle, .sw, .boost, .item .buy')); }
  visible(id) { return !$(id).classList.contains('hidden'); }
  overlayOpen() { return [...PANELS, 'pause', 'revive', 'results'].some((id) => this.visible(id)); }

  // Swipe navigation for every menu screen. Returns true when the gesture was used.
  swipe(dir, ctx) {
    if (dir === 'tap' || dir === 'hover') return false;
    const g = this.game;
    const clearlySideways = !ctx || ctx.key || !ctx.ratio || ctx.ratio > 1.6;
    if (this.visible('revive') || this.visible('pause') || this.visible('shareView')) return true;
    if (this.visible('results')) {
      if (dir === 'up') $('btnAgain').click();
      else if (dir === 'down') $('btnHome').click();
      return true;
    }
    if (this.visible('chars')) {
      if (dir === 'left') this.browse(1, true);
      else if (dir === 'right') this.browse(-1, true);
      else if (dir === 'down') { this.audio.play('click'); this.closePanel('chars'); }
      return true;
    }
    if (this.visible('shop')) {
      const tabs = ['up', 'items'];
      const i = tabs.indexOf(this.shopTab);
      const ni = dir === 'left' ? Math.min(tabs.length - 1, i + 1) : dir === 'right' ? i - 1 : i;
      if ((dir === 'left' || dir === 'right') && !clearlySideways) return true;
      if (dir === 'right' && i === 0) { this.audio.play('click'); this.closePanel('shop'); return true; }
      if (ni !== i) document.querySelector(`#shop .tabs button[data-tab="${tabs[ni]}"]`).click();
      return true;
    }
    for (const id of ['missions', 'trophies', 'profile', 'settings', 'moves', 'album', 'pass', 'map']) {
      if (this.visible(id)) {
        if (dir === 'right' && clearlySideways) { this.audio.play('click'); this.closePanel(id); }
        return true;
      }
    }
    if (g.state === 'menu' && this.visible('menu')) {
      if (dir === 'up') { g.start(); return true; }
      if (dir === 'left' || dir === 'right') { this.cycleRunner(dir === 'left' ? 1 : -1); return true; }
      if (dir === 'down') { this.openMissions(); return true; }
      return true;
    }
    return false;
  }

  cycleRunner(step) {
    const owned = CHARACTERS.filter((c) => this.save.chars.includes(c.id));
    if (owned.length < 2) { this.toast('ONLY ONE RUNNER', 'Unlock more in RUNNERS', ''); return; }
    const i = owned.findIndex((c) => c.id === this.save.char);
    const next = owned[(i + step + owned.length) % owned.length];
    this.save.char = next.id;
    writeSave(this.save);
    this.game.setCharacter(next.id, this.save.board);
    this.game.spinIn(step);
    this.audio.play('lane');
    this.popupMenu(next.name);
  }

  popupMenu(text) {
    const el = document.createElement('div');
    el.className = 'popup';
    el.textContent = text;
    el.style.cssText = 'position:fixed;left:0;right:0;top:30%;text-align:center;z-index:60;color:#fff;text-shadow:0 0 16px #3ff6ff,0 3px 0 #000';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 950);
  }

  hideAll() {
    for (const id of ['pause', 'revive', 'results', 'shareView', ...PANELS]) $(id).classList.add('hidden');
    this.panelOpen = null;
    document.body.classList.remove('inpanel');
  }

  // ---------- menu ----------
  showMenu() {
    this.radio && $('radio') && this.radio(null);
    if (!this.holdSplash) $('loading').classList.add('hidden');
    if (this.game && this.game.state !== 'menu') return; // never draw the menu over a run
    $('menu').classList.remove('hidden');
    this.game.menuView = 'home';
    $('mBest').textContent = this.save.best.toLocaleString();
    $('mCoins').textContent = this.save.coins.toLocaleString();
    $('mMult').textContent = 'x' + this.save.level;
    const open = this.game.daily.list.filter((t) => !t.done).length;
    // the Today card: daily tasks, streak, today's course and the week's twist, in one place
    const streak = (this.save.daily && this.save.daily.streak) || 0;
    $('todayInfo').textContent = (open ? `${3 - open}/3 tasks` : 'Tasks done') + (streak > 1 ? ` · day ${streak}` : '');
    $('missionDot').textContent = '✔';
    $('missionDot').classList.toggle('hidden', open > 0);
    $('missionDot').classList.toggle('ok', open === 0);
    const dr = this.save.dailyRun;
    const today = this.game.dailyKey();
    $('dailyBest').textContent = dr.date === today && dr.plays ? `Best ${dr.best.toLocaleString()}` : 'New course';
    const ch = currentChallenge(), w = weeklyState(this.save);
    $('weeklyName').textContent = ch.name;
    $('weeklyInfo').textContent = w.tiers >= WEEKLY_TIERS.length ? 'All goals done' : `Goal ${w.tiers + 1}/3`;
    $('btnWeekly').style.setProperty('--wc', ch.color);
    this.renderGlitchButtons();
    const cj = currentJob(this.save), cs = cj && jobSpec(cj);
    $('routesInfo').textContent = cs ? cs.title : `${totalStars(this.save)}★`;
    // full-screen panels sit on the painted menu backdrop that matches the time of day in the city
    document.body.style.setProperty('--panelArt', `url(assets/art/banner-menu-${(this.game.city && this.game.city.night > 0.5) ? 'night' : 'day'}.webp)`);
    const rk = rankOf(rankState(this.save).xp);
    $('passTier').textContent = `RANK ${rk.rank}`;
    $('passName').textContent = rk.max ? 'COURIER RANK · MAX' : `NEXT: ${rankRewardLabel(rk.rank + 1, this.save).toUpperCase()}`;
    $('passFill').style.width = rk.max ? '100%' : `${(rk.into / rk.need) * 100}%`;
    $('btnPass').classList.toggle('max', rk.max);
    this.updatePassDot();
    const logN = claimable(this.save) + movesClaimable(this.save) + albumClaimable(this.save);
    $('logDot').textContent = logN;
    $('logDot').classList.toggle('hidden', !logN);
    this.applyUnlocks();
    this.layoutHome();
  }

  // a mode card alone on its row goes full width; on a short screen the stack tightens up so the
  // bottom row of buttons never runs off the edge
  layoutHome() {
    const modes = [...document.querySelectorAll('.modegrid > .mode')].filter((m) => !m.classList.contains('hidden') && !m.classList.contains('home'));
    modes.forEach((m) => m.classList.remove('wide'));
    if (modes.length % 2) modes[modes.length - 1].classList.add('wide');
    document.body.classList.toggle('solo-runner', (this.save.chars || []).length < 2);
    const m = $('menu');
    m.classList.remove('tight');
    requestAnimationFrame(() => { if (m.scrollHeight > m.clientHeight + 1) m.classList.add('tight'); });
  }

  // Moves, Stickers and Trophies open up over the first few runs, each with a little reveal,
  // so a brand-new player isn't faced with nine buttons before they've even run
  applyUnlocks() {
    const s = this.save, runs = s.stats.runs || 0;
    if (!s.revealed) { s.revealed = {}; if (runs >= 4) for (const [id] of UNLOCKS) s.revealed[id] = 1; }
    let revealed = 0;
    const fresh = [];
    for (const [id, n, name, desc] of UNLOCKS) {
      const el = $(id), open = runs >= n || !!s.revealed[id];
      el.classList.toggle('locked', !open);
      el.dataset.lock = `AFTER ${n} RUNS`;
      if (open && !s.revealed[id]) {
        s.revealed[id] = 1;
        el.classList.add('reveal');
        setTimeout(() => el.classList.remove('reveal'), 2600);
        fresh.push([name, desc]); revealed++;
      }
    }
    // one notice for everything that opened up (never a stack over the logo), and only on the menu
    if (fresh.length) setTimeout(() => {
      if (document.body.classList.contains('playing')) return;
      this.audio.play('mission');
      this.toast(`NEW: ${fresh.map((f) => f[0]).join(' · ')}`, fresh.length > 1 ? 'Find them on the home screen' : fresh[0][1], 'level');
    }, 500);
    if (revealed) writeSave(s);
  }

  // Glitches on/off: appears after your first glitch, and can only be switched in the normal world
  glitchSetting() {
    const gs = this.save.glitch;
    if (!gs || !gs.unlocked) return '';
    const cur = gs.current || 0, on = !this.save.settings.glitchOff;
    return `<div class="toggle${cur ? ' locked' : ''}" data-glitch>Glitches (doors to the layers)<div class="sw ${on ? 'on' : ''}"></div></div>`
      + (cur ? `<div class="hint note">You're lost in layer ${layerName(cur)}. Get back to the city to switch glitches off.</div>` : '');
  }

  // which Glitch layer you're on: its number, score bonus and twists
  setLayer(info) {
    const el = $('layerTag');
    if (!info) { el.classList.add('hidden'); this._layer = null; return; }
    const key = info.name + (info.title || '') + info.twists.join();
    if (key === this._layer) return;
    this._layer = key;
    el.classList.remove('hidden');
    const n = info.name;
    el.style.setProperty('--lc', n.startsWith('+') ? '#9ff2ff' : n === '0' ? '#ffd21a' : '#19ff7a');
    const sub = [info.title, ...info.twists].filter(Boolean).join(' · ');
    el.innerHTML = `LAYER ${n}${info.mult > 1 ? ` · x${info.mult}` : ''}` + (sub ? `<small>${sub}</small>` : '');
  }

  // a long fall through the layers: the counter races past in the middle of the screen
  layerJump(text, down = true) {
    const el = $('layerJump');
    if (!text) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.classList.toggle('up', !down);
    el.textContent = text;
  }

  // ---------- ROUTES ----------
  openRoutes() { this.openPanel('routes'); this.selRoute = this.selRoute || this.firstOpenRoute(); this.renderRoutes(); }

  firstOpenRoute() {
    for (let c = 0; c < DISTRICTS.length; c++) for (let i = 0; i < PER_CHAPTER; i++) { const id = `${c}-${i}`; if (routeOpen(this.save, id) && !routeRec(this.save, id).cleared) return id; }
    return '0-0';
  }

  renderRoutes() {
    $('rtBars').textContent = `${totalBars(this.save)}/${MAX_BARS}`;
    const tabs = `<div class="tabs rtabs"><button data-rtab="routes" class="${this.routeTab !== 'story' && this.routeTab !== 'maker' ? 'on' : ''}">ROUTES</button><button data-rtab="story" class="${this.routeTab === 'story' ? 'on' : ''}">STORY</button><button data-rtab="maker" class="${this.routeTab === 'maker' ? 'on' : ''}">MAKER</button></div>`;
    const wireTabs = () => $('routesBody').querySelectorAll('[data-rtab]').forEach((el) => el.addEventListener('click', (e) => {
      e.stopPropagation(); this.audio.play('click'); this.routeTab = el.dataset.rtab;
      if (this.routeTab === 'story' && !(this.selStory && routeOpen(this.save, this.selStory))) this.selStory = this.firstOpenStory();
      this.renderRoutes();
    }));
    if (this.routeTab === 'story') { this.renderStory(tabs); wireTabs(); return; }
    if (this.routeTab === 'maker') { this.renderMaker(tabs); wireTabs(); return; }
    const chip = (id) => {
      const sp = routeSpec(id), open = routeOpen(this.save, id), rec = this.save.routes && this.save.routes[id];
      const b = bars(this.save, id);
      return `<button class="rchip ${this.selRoute === id ? 'sel' : ''} ${rec && rec.cleared ? 'cleared' : ''} ${open ? '' : 'locked'} ${sp.hard ? 'hard' : ''}" data-route="${id}" style="--cc:${sp.district.color}">${open ? `${sp.c + 1}-${sp.i + 1}` : ic('lock', 15)}<i class="bars">${[0, 1, 2].map((k) => `<u class="${k < b ? 'on' : ''}"></u>`).join('')}</i></button>`;
    };
    let html = '';
    for (let c = 0; c < DISTRICTS.length; c++) {
      const d = DISTRICTS[c];
      const ids = [...Array(PER_CHAPTER).keys()].map((i) => `${c}-${i}`);
      const open = routeOpen(this.save, ids[0]);
      const hardOpen = routeOpen(this.save, `${c}-0h`);
      const got = ids.reduce((n, id) => n + bars(this.save, id) + bars(this.save, id + 'h'), 0);
      html += `<div class="chapter" style="--cc:${d.color}"><h3>${c + 1} · ${d.name}<small>${open ? `${got}/${PER_CHAPTER * 6}` : ic('lock', 14)}</small></h3>`;
      if (!open) html += `<div class="hint left">Clear 3 routes in ${DISTRICTS[c - 1].name} to open</div>`;
      html += `<div class="rrow">${ids.map(chip).join('')}</div>`;
      if (hardOpen) html += `<div class="rrow">${ids.map((id) => chip(id + 'h')).join('')}</div>`;
      else if (open) html += `<div class="hint left">Clear all five to open the HARD routes.</div>`;
      if (this.selRoute && routeSpec(this.selRoute).c === c) html += this.routeInfo(this.selRoute);
      html += '</div>';
    }
    $('routesBody').innerHTML = tabs + html;
    wireTabs();
    $('routesBody').querySelectorAll('[data-route]').forEach((el) => el.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = el.dataset.route;
      if (!routeOpen(this.save, id)) { this.audio.play('deny'); return; }
      this.audio.play('click');
      this.selRoute = id;
      this.renderRoutes();
    }));
    const go = $('routeGo');
    if (go) go.addEventListener('click', (e) => { e.stopPropagation(); this.hideAll(); this.game.startRoute(this.selRoute); });
  }

  // ---------- COURSE MAKER ----------
  // build a course (district, length, pace, features, three goals), run it, share it as a code
  renderMaker(tabs) {
    const m = this.maker || (this.maker = { d: 0, len: 1, pace: 0, feat: 0, o0: 0, o1: 5, o2: 6, seed: Math.floor(Math.random() * 4096) });
    const code = encodeCourse(m), id = 'c-' + code, sp = routeSpec(id), rec = routeRec(this.save, id);
    const d = DISTRICTS[m.d];
    const seg = (attr, cur, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-${attr}="${v}" class="${cur === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    const recent = (this.save.courses || []).filter((c) => c !== code).slice(0, 5);
    let html = tabs + `<div class="chapter maker" style="--cc:${d.color}">
      <div class="sectitle">DISTRICT</div>
      <div class="rrow dchips">${DISTRICTS.map((x, i) => `<button class="rchip ${i === m.d ? 'sel' : ''}" data-md="${i}" style="--cc:${x.color}">${x.name}</button>`).join('')}</div>
      <div class="toggle">Length${seg('mlen', String(m.len), COURSE_LENS.map((v, i) => [String(i), km(v)]))}</div>
      <div class="toggle">Pace${seg('mpace', String(m.pace), COURSE_PACES.map((v, i) => [String(i), v]))}</div>
      <div class="sectitle">MORE OF</div>
      <div class="rrow fchips">${COURSE_FEATS.map(([k, l], i) => `<button class="rchip ${m.feat & (1 << i) ? 'sel' : ''}" data-mf="${i}">${l}</button>`).join('')}</div>
      <div class="sectitle">GOALS</div>
      ${[0, 1, 2].map((k) => `<div class="mgoal"><button class="mbtn" data-mo="${k}" data-dir="-1" aria-label="Previous goal">‹</button><span>${objText(sp.objs[k])}</span><button class="mbtn" data-mo="${k}" data-dir="1" aria-label="Next goal">›</button></div>`).join('')}
      <div class="mcode"><small>COURSE CODE</small><b>${prettyCode(code)}</b><button class="mbtn" id="mSeed" aria-label="New layout">🎲</button></div>
      <div class="hint left">${rec.cleared ? '<span class="ok">CLEARED</span> · ' : ''}The same code always builds the same course. 🎲 lays out a new one.</div>
      <div class="tgrow"><button class="btn pink" id="mGo">RUN IT ▶</button><button class="btn ghost" id="mCopy">COPY CODE</button></div>
      <div class="sectitle">PLAY A CODE</div>
      <div class="tgrow"><input id="mIn" class="code" maxlength="20" placeholder="NRC-XXXX-XXXX" spellcheck="false" autocomplete="off"><button class="btn" id="mLoad">LOAD</button></div>
      <div class="hint left" id="mMsg"></div>
      ${recent.length ? `<div class="sectitle">RECENT</div><div class="rrow fchips">${recent.map((c) => `<button class="rchip" data-mrec="${c}">${prettyCode(c)}</button>`).join('')}</div>` : ''}
    </div>`;
    $('routesBody').innerHTML = html;
    const B = $('routesBody'), re = () => { this.audio.play('click'); this.renderRoutes(); };
    const on = (sel, fn) => B.querySelectorAll(sel).forEach((el) => el.addEventListener('click', (e) => { e.stopPropagation(); fn(el); }));
    on('[data-md]', (el) => { m.d = +el.dataset.md; re(); });
    on('[data-mlen]', (el) => { m.len = +el.dataset.mlen; re(); });
    on('[data-mpace]', (el) => { m.pace = +el.dataset.mpace; re(); });
    on('[data-mf]', (el) => { m.feat ^= 1 << +el.dataset.mf; re(); });
    on('[data-mo]', (el) => {
      const k = 'o' + el.dataset.mo, dir = +el.dataset.dir, used = new Set([m.o0, m.o1, m.o2]);
      let v = m[k];
      do { v = (v + dir + COURSE_OBJS.length) % COURSE_OBJS.length; } while (used.has(v) && v !== m[k]);
      m[k] = v; re();
    });
    on('#mSeed', () => { m.seed = Math.floor(Math.random() * 4096); re(); });
    on('#mGo', () => {
      this.save.courses = [code, ...(this.save.courses || []).filter((c) => c !== code)].slice(0, 6);
      this.hideAll(); this.game.startRoute(id);
    });
    on('#mCopy', async () => {
      const txt = prettyCode(code);
      let copied = false;
      try { if (window.NeonNative && window.NeonNative.copyText) copied = !!window.NeonNative.copyText(txt); } catch (err) { /* ignore */ }
      if (!copied) { try { await navigator.clipboard.writeText(txt); copied = true; } catch (err) { /* ignore */ } }
      this.toast(copied ? 'COURSE CODE COPIED' : 'COULD NOT COPY', copied ? `${txt} · send it to a friend: they paste it in ROUTES › MAKER` : txt, copied ? 'mission' : '');
    });
    const load = (txt) => {
      const c = decodeCourse(txt);
      if (!c) { $('mMsg').textContent = 'That is not a course code'; this.audio.play('deny'); return; }
      const { code: _c, ...mm } = c;
      this.maker = mm; this.audio.play('mission'); this.renderRoutes();
    };
    on('#mLoad', () => load($('mIn').value));
    on('[data-mrec]', (el) => load(el.dataset.mrec));
  }

  // ---------- STORY ----------
  firstOpenStory() {
    for (const c of CHARACTERS) for (let n = 0; n < 3; n++) { const id = storyId(c.id, n); if (routeOpen(this.save, id) && !routeRec(this.save, id).cleared) return id; }
    return storyId(this.save.char, 0);
  }

  renderStory(tabs) {
    let html = tabs;
    for (const c of CHARACTERS) {
      const owned = this.save.chars.includes(c.id);
      const col = '#' + (c.glow ?? 0x3ff6ff).toString(16).padStart(6, '0');
      const ids = [0, 1, 2].map((n) => storyId(c.id, n));
      const done = ids.filter((id) => this.save.routes && this.save.routes[id] && this.save.routes[id].cleared).length;
      html += `<div class="chapter story" style="--cc:${col}"><div class="shead"><img src="assets/art/portrait-${c.id}.webp" alt=""><div><h3>${c.name}'s story<small>${owned ? `${done}/3` : ic('lock', 14)}</small></h3><div class="hint left">${owned ? c.bio : `Unlock ${c.name} in RUNNERS to play this story`}</div></div></div>`;
      if (owned) {
        html += `<div class="rrow three">${ids.map((id, n) => {
          const open = routeOpen(this.save, id), rec = this.save.routes && this.save.routes[id], b = bars(this.save, id);
          return `<button class="rchip ${this.selStory === id ? 'sel' : ''} ${rec && rec.cleared ? 'cleared' : ''} ${open ? '' : 'locked'}" data-story="${id}" style="--cc:${col}">${open ? STORIES[c.id][n].title : ic('lock', 15)}<i class="bars">${[0, 1, 2].map((k) => `<u class="${k < b ? 'on' : ''}"></u>`).join('')}</i></button>`;
        }).join('')}</div>`;
        if (this.selStory && ids.includes(this.selStory)) html += this.storyInfo(this.selStory);
      }
      html += '</div>';
    }
    $('routesBody').innerHTML = html;
    $('routesBody').querySelectorAll('[data-story]').forEach((el) => el.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = el.dataset.story;
      if (!routeOpen(this.save, id)) { this.audio.play('deny'); return; }
      this.audio.play('click');
      this.selStory = id;
      this.renderRoutes();
    }));
    const go = $('storyGo');
    if (go) go.addEventListener('click', (e) => { e.stopPropagation(); this.hideAll(); this.game.startRoute(this.selStory); });
  }

  storyInfo(id) {
    const sp = routeSpec(id), rec = routeRec(this.save, id), open = routeOpen(this.save, id);
    const objs = sp.objs.map((o, i) => `<div class="obj ${rec.obj[i] ? 'done' : ''}"><span>${rec.obj[i] ? `<i class="om done">${ic('check', 11)}</i>` : '<i class="om"></i>'}${objText(o)}</span><span>${rec.obj[i] ? '' : `+${sp.reward(o)}<span class="coin xs"></span>`}</span></div>`).join('');
    return `<div class="rinfo"><b>CHAPTER ${sp.n + 1} · ${sp.title.toUpperCase()}</b> · ${sp.district.name} · ${km(sp.len)}${rec.cleared ? ' · <span class="ok">CLEARED</span>' : ''}
      <p class="sintro">${sp.intro}</p>${rec.cleared ? `<p class="sintro out">${sp.outro}</p>` : ''}${objs}
      ${open ? `<button class="btn pink" id="storyGo">${rec.cleared ? 'PLAY AGAIN ▶' : 'PLAY CHAPTER ▶'}</button>` : ''}</div>`;
  }

  routeInfo(id) {
    const sp = routeSpec(id), rec = routeRec(this.save, id), open = routeOpen(this.save, id);
    const objs = sp.objs.map((o, i) => `<div class="obj ${rec.obj[i] ? 'done' : ''}"><span>${rec.obj[i] ? `<i class="om done">${ic('check', 11)}</i>` : '<i class="om"></i>'}${objText(o)}</span><span>${rec.obj[i] ? '' : `+${sp.reward(o)}<span class="coin xs"></span>`}</span></div>`).join('');
    return `<div class="rinfo"><b>${sp.name}</b> · ${km(sp.len)}${rec.cleared ? ' · <span class="ok">CLEARED</span>' : ''}${objs}
      ${open ? `<button class="btn pink" id="routeGo">RUN THIS ROUTE ▶</button>` : ''}</div>`;
  }

  // the objectives of the route you're running, under the score
  setRouteHud(list, opts = null) {
    const el = $('routeHud');
    if (!list) { el.classList.add('hidden'); el.classList.remove('contract', 'gold'); return; }
    el.classList.remove('hidden');
    el.classList.toggle('contract', !!opts);
    el.classList.toggle('gold', !!(opts && opts.gold));
    const count = (o) => o.kind === 'time' ? `<span class="${o.prog > o.n ? 'warn' : ''}">${Math.max(0, o.n - Math.floor(o.prog))}s</span>` : ['clean', 'deliver', 'escape', 'thief', 'style'].includes(o.kind) ? '' : `${Math.floor(o.prog)}/${o.n}`;
    el.innerHTML = (opts && opts.title ? `<em class="rhtitle">${opts.title}</em>` : '') + list.map((o) => `<div class="${o.done ? 'done' : ''}"><span>${o.done ? `<i class="om done">${ic('check', 11)}</i>` : '<i class="om"></i>'}${o.text}</span><b>${count(o)}</b></div>`).join('');
  }

  // a radio line from the Depot (Oma Ferro) or from HALO (DISPATCH): bottom of the screen, a few seconds
  radio(from, text, color) {
    const el = $('radio');
    clearTimeout(this._radioT); clearTimeout(this._radioT2);
    if (!text) { el.classList.add('hidden'); return; }
    el.style.setProperty('--rc', from === 'DISPATCH' ? '#ff5a7a' : color || '#3ff6ff');
    el.querySelector('b').textContent = from;
    el.querySelector('p').textContent = text;
    el.classList.remove('hidden', 'out');
    const ms = Math.min(9000, 2600 + text.length * 45);
    this._radioT = setTimeout(() => el.classList.add('out'), ms);
    this._radioT2 = setTimeout(() => el.classList.add('hidden'), ms + 450);
  }

  // ---------- the map of Lumen: eight stations on one line, four jobs and a Warden each ----------
  openMap() { this.renderMap(); this.openPanel('map'); }

  renderMap() { this.keepScroll('mapBody', () => this._renderMap()); }

  _renderMap() {
    const s = this.save, cur = currentJob(s), curSt = cur ? jobSpec(cur).station : 0;
    if (this.mapSel == null) this.mapSel = curSt || 1;
    $('mapStars').textContent = totalStars(s);
    const stars = (n) => '★'.repeat(n) + `<i>${'★'.repeat(3 - n)}</i>`;
    let html = '<div class="hint note">Deliver the parcel, earn stars. Eight stars in a district call out its Warden; beat it and the district\'s lights come back on.</div><div class="mapline">';
    STATIONS.forEach((st, k) => {
      const n = k + 1, d = CITY_DISTRICTS.find((x) => x.id === st.id) || { name: st.id, color: '#3ff6ff' };
      const open = stationOpen(s, n), done = stationDone(s, n), later = st.act > OPEN_ACT;
      const crew = CHARACTERS.find((c) => c.id === st.crew);
      const sub = later ? `Act ${st.act} · coming soon` : !open ? 'Beat the Warden before it to get here' : done ? `Lights on · ${crew ? crew.name : ''} is in the crew` : n === curSt ? 'You are here' : `${crew ? crew.name : ''}'s district`;
      html += `<button class="stn ${open ? 'open' : 'dark'} ${done ? 'done' : ''} ${n === curSt ? 'here' : ''} ${this.mapSel === n ? 'sel' : ''}" data-stn="${n}" style="--sc:${d.color}"><span class="sd">${n}</span><span class="si"><b>${d.name.toUpperCase()}</b><small>${sub}</small></span>${open ? `<span class="ss">${stationStars(s, n)}/12 ★</span>` : ''}</button>`;
      if (this.mapSel === n && open) {
        html += '<div class="jobs">' + jobsOf(n).map((id) => {
          const sp = jobSpec(id), t = JOB_TYPES[sp.type], ok = jobOpen(s, id), st2 = jobStars(s, id);
          const lock = sp.n === 'w' ? `${stationStars(s, n)}/${WARDEN_STARS} ★ to call it out` : 'Finish the job before it';
          const btn = ok ? `<button class="buy mini" data-job="${id}">${jobCleared(s, id) ? 'REPLAY' : 'PLAY'}</button>` : `<small class="lockt">${ic('lock', 12)}</small>`;
          return `<div class="job ${ok ? '' : 'locked'} ${id === cur ? 'next' : ''}" style="--tc:${t.color}"><div class="ji"><em>${n}-${sp.n === 'w' ? 'W' : sp.n} · ${t.name}</em><b>${sp.title}</b><small>${ok ? sp.objs.filter((o) => o.kind !== 'deliver').map((o) => objText(o)).join(' · ') : lock}</small></div>${sp.n === 'w' && !jobCleared(s, id) ? '' : `<span class="jst">${stars(st2)}</span>`}${btn}</div>`;
        }).join('') + '</div>';
      }
    });
    html += '</div><button class="btn ghost mapmore" data-ui id="mapMore">MORE: FREE ROUTES · CREW STORIES · COURSE MAKER</button>';
    $('mapBody').innerHTML = html;
    $('mapBody').querySelectorAll('[data-stn]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); this.audio.play('click');
      const n = +b.dataset.stn;
      if (!stationOpen(s, n)) { this.audio.play('deny'); return; }
      this.mapSel = this.mapSel === n ? 0 : n; this.renderMap();
    }));
    $('mapBody').querySelectorAll('[data-job]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); this.audio.play('click');
      this.hideAll();
      this.game.startRoute(b.dataset.job);
    }));
    $('mapMore').addEventListener('click', (e) => { e.stopPropagation(); this.audio.play('click'); this.openRoutes(); });
  }

  jobCard(r, sp) {
    const rec = routeRec(this.save, sp.id), t = JOB_TYPES[sp.type];
    const lines = sp.objs.map((o, i) => { const ok = r.route.done[i] || rec.obj[i]; return `<div class="obj ${ok ? 'done' : ''}"><span>${ok ? `<i class="om done">${ic('check', 11)}</i>` : `<i class="om miss">${ic('cross', 10)}</i>`}${objText(o)}</span><span>${r.route.newly.includes(i) ? '<span class="goldtxt">★ NEW</span>' : ''}</span></div>`; }).join('');
    const nx = nextRoute(sp.id), canNext = r.route.finished && nx && routeOpen(this.save, nx);
    const head = r.route.finished ? (r.route.cleared ? '<span class="goldtxt">JOB DONE!</span>' : '<span class="ok">DELIVERED</span>') : '<span class="warn">Reach the locker to finish the job</span>';
    const out = r.route.finished && sp.outro ? `<div class="radioout" style="--rc:${sp.n === 'w' ? '#ffd21a' : '#3ff6ff'}"><b>OMA FERRO</b>${sp.outro}</div>` : '';
    return `<div class="rinfo rcard" style="--fc:${t.color}"><b>${sp.station}-${sp.n === 'w' ? 'W' : sp.n} · ${sp.title.toUpperCase()}</b> · ${head}${out}${lines}
      <div class="rbtns">${canNext ? '<button class="btn pink sm" data-ui id="resNextRoute">NEXT JOB ▶</button>' : ''}<button class="btn ghost sm" data-ui id="resToMap">MAP</button></div></div>`;
  }

  routeCard(r) {
    const sp = routeSpec(r.route.id);
    if (!sp) return '';
    if (sp.job) return this.jobCard(r, sp);
    const rec = routeRec(this.save, sp.id);
    const lines = sp.objs.map((o, i) => `<div class="obj ${r.route.done[i] || rec.obj[i] ? 'done' : ''}"><span>${r.route.done[i] || rec.obj[i] ? `<i class="om done">${ic('check', 11)}</i>` : `<i class="om miss">${ic('cross', 10)}</i>`}${objText(o)}</span><span>${r.route.newly.includes(i) ? `+${sp.reward(o)}<span class="coin xs"></span>` : ''}</span></div>`).join('');
    const nx = nextRoute(sp.id);
    const canNext = r.route.finished && nx && routeOpen(this.save, nx);
    if (sp.story) return `<div class="rinfo rcard" style="--fc:${sp.district.color}"><b>CHAPTER ${sp.n + 1} · ${sp.title.toUpperCase()}</b> · ${r.route.finished ? (r.route.cleared ? '<span class="goldtxt">CHAPTER CLEARED!</span>' : '<span class="ok">FINISHED</span>') : '<span class="warn">Reach the finish to clear it</span>'}
      ${r.route.finished ? `<p class="sintro out">${sp.outro}</p>` : ''}${lines}
      <div class="rbtns">${canNext ? `<button class="btn pink sm" data-ui id="resNextRoute">NEXT CHAPTER ▶</button>` : ''}<button class="btn ghost sm" data-ui id="resRoutes">STORY</button></div></div>`;
    return `<div class="rinfo rcard" style="--fc:${sp.district.color}"><b>${sp.name}</b> · ${r.route.finished ? (r.route.cleared ? '<span class="goldtxt">ROUTE CLEARED!</span>' : '<span class="ok">FINISHED</span>') : '<span class="warn">Reach the finish to clear it</span>'}${lines}
      <div class="rbtns">${canNext ? `<button class="btn pink sm" data-ui id="resNextRoute">NEXT ROUTE ▶</button>` : ''}<button class="btn ghost sm" data-ui id="resRoutes">ROUTES</button></div></div>`;
  }

  // a crewmate waiting up ahead: how far
  setCrew(m, name) {
    const el = $('crewTag');
    const key = m === null ? '' : `${Math.ceil(m / 10) * 10}|${name}`;
    if (key === this._crew) return;
    this._crew = key;
    el.classList.toggle('hidden', m === null);
    if (m !== null) el.innerHTML = `${ic('crew', 13)} HIGH FIVE · ${(name || 'CREW').toUpperCase()} ${Math.ceil(m / 10) * 10}m`; // an action, so nobody dodges their friend
  }

  // the scene before a run: no HUD, just a hint that a tap skips it
  introMode(on) {
    document.body.classList.toggle('intro', on);
    $('introSkip').classList.toggle('hidden', !on);
  }

  showHUD(on) {
    $('hud').classList.toggle('hidden', !on);
    document.body.classList.toggle('playing', on); // (toasts move out of the way of the HUD)
    $('fpsTag').classList.toggle('hidden', !(on && this.save.settings.showFps));
    $('menu').classList.toggle('hidden', on);
    if (!on) { $('frenzyTag').classList.add('hidden'); $('flowTag').classList.add('hidden'); if ($('pulseTag')) $('pulseTag').classList.add('hidden'); $('ghostTag').classList.add('hidden'); $('friendTag').classList.add('hidden'); this._fg = null; $('feed').innerHTML = ''; $('powerbars').innerHTML = ''; this.bars = {}; $('nextDist').classList.add('hidden'); this._nd = null; $('tutorial').classList.add('hidden'); $('boosts').innerHTML = ''; }
  }

  // cinematic time-of-day tint: warm at sunset, cool at night
  setGrade(warm, cool) {
    const el = $('grade');
    const key = `${warm.toFixed(2)}|${cool.toFixed(2)}`;
    if (key === this._grade) return;
    this._grade = key;
    if (warm > cool) el.style.background = `linear-gradient(180deg, rgba(255,120,50,${(0.2 * warm).toFixed(3)}) 0%, rgba(255,90,140,${(0.08 * warm).toFixed(3)}) 45%, rgba(0,0,0,0) 70%)`;
    else el.style.background = `linear-gradient(180deg, rgba(30,50,170,${(0.18 * cool).toFixed(3)}) 0%, rgba(20,20,80,${(0.1 * cool).toFixed(3)}) 60%, rgba(0,0,0,0) 85%)`;
    el.style.opacity = Math.max(warm, cool) > 0.05 ? 1 : 0;
  }

  setSlowFx(k) {
    if (Math.abs(k - (this._slow || 0)) < 0.01) return;
    this._slow = k;
    $('slowfx').style.opacity = k;
  }

  setFrenzy(on) {
    $('frenzyTag').classList.toggle('hidden', !on);
  }

  setModeTag(t) {
    $('modeTag').textContent = t;
    $('modeTag').classList.toggle('hidden', !t);
  }

  // (a text node of its own, so a score pop sitting inside #score survives the updates)
  setScore(n) {
    if (!this._sn) { const el = $('score'); el.textContent = ''; this._sn = document.createTextNode(''); el.appendChild(this._sn); }
    this._sn.data = n.toLocaleString();
  }
  setCoins(n, bump = false) {
    $('coinCount').textContent = n;
    if (bump) this.bump($('coinCount').parentElement);
  }

  // pop a HUD number: Web Animations (no forced layout), at most ~5 times a second per element
  bump(el) {
    const now = performance.now();
    if (now - (el._bumpAt || 0) < 200) return;
    el._bumpAt = now;
    if (el.animate) el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 220, easing: 'cubic-bezier(.2,1.6,.4,1)' });
    else { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
  }

  punchScore() { this.bump($('score')); }
  setMult(m, boost = false) {
    if (this._mult === m && this._boost === boost) return;
    this._mult = m; this._boost = boost;
    $('mult').textContent = 'x' + m;
    $('mult').classList.toggle('boost', boost);
  }
  // Daily ghost gap: ahead > 0 means the ghost is in front of you; -1 means its run is over
  setGhost(ahead, end, who = 'GHOST') {
    const el = $('ghostTag');
    if (ahead === null || ahead === undefined) { el.classList.add('hidden'); this._gh = null; return; }
    el.classList.remove('hidden');
    const txt = ahead === -1 ? (end ? `${who} STOPPED AT ${Math.round(end).toLocaleString()}m` : who) : ahead > 0 ? `${who} +${Math.round(ahead)}m AHEAD` : `YOU LEAD BY ${Math.round(-ahead)}m`;
    if (txt !== this._gh) { this._gh = txt; el.textContent = txt; el.classList.toggle('lead', ahead !== -1 && ahead <= 0); }
  }

  // a friend's ghost (from a ghost code) in today's Daily Run
  setFriendGhost(ahead, end, name = 'FRIEND') {
    const el = $('friendTag');
    if (ahead === null || ahead === undefined) { el.classList.add('hidden'); this._fg = null; return; }
    el.classList.remove('hidden');
    const who = String(name || 'FRIEND').toUpperCase();
    const txt = ahead === -1 ? (end ? `${who} STOPPED AT ${Math.round(end).toLocaleString()}m` : who) : ahead > 0 ? `${who} +${Math.round(ahead)}m AHEAD` : `YOU LEAD ${who} BY ${Math.round(-ahead)}m`;
    if (txt !== this._fg) { this._fg = txt; el.textContent = txt; el.classList.toggle('lead', ahead !== -1 && ahead <= 0); }
  }

  // a Pulse Section's counter under the score: a dot per bar, lit when you hit it on the beat
  setPulse(P) {
    const el = $('pulseTag');
    if (!el) return;
    if (!P) { el.classList.add('hidden'); this._pk = null; return; }
    const key = P.passed + ':' + P.hits;
    if (this._pk === key) return;
    this._pk = key;
    el.classList.remove('hidden');
    el.classList.toggle('many', P.rows.length > 16);
    el.innerHTML = `PULSE <span>${P.rows.map((r, i) => `<i class="${i < P.passed ? (P.hitIdx.has(i) ? 'done' : 'miss') : i === P.passed ? 'now' : ''}"></i>`).join('')}</span> ${P.hits}/${P.rows.length}`;
  }

  // tag-team: after a high five, a few seconds to swap to that crewmate
  setTag(name, secs = 4) {
    const b = $('tagBtn');
    if (!b) return;
    if (!name) { b.classList.add('hidden'); return; }
    b.querySelector('small').textContent = name.toUpperCase();
    const i = b.querySelector('i'); i.style.setProperty('--tt', secs + 's'); i.style.animation = 'none'; void i.offsetWidth; i.style.animation = '';
    b.classList.remove('hidden');
  }

  // parcel runs: what you're carrying and where it goes
  setParcel(text, color) {
    const el = $('parcelTag');
    if (!el) return;
    if (!text) { el.classList.add('hidden'); this._pck = null; return; }
    if (this._pck === text) return;
    this._pck = text;
    el.classList.remove('hidden');
    el.style.setProperty('--pc', color || '#3ff6ff');
    el.innerHTML = text;
  }

  setFlow(on) {
    $('flowTag').classList.toggle('hidden', !on);
    $('hud').classList.toggle('flowing', !!on);
    $('combo').style.background = on ? 'linear-gradient(90deg, rgba(63,246,255,0.9), rgba(181,107,255,0.9))' : '';
  }

  // a big trick call-out in the middle of the screen
  // a new run starts clean: nothing from the last run (callouts, popups, the move feed, queued notices) leaks in
  clearRunFx() {
    for (const id of ['popups', 'feed', 'banner']) { const el = $(id); if (el) el.innerHTML = ''; }
    const c = $('callout'); if (c) { c.classList.remove('go'); c.innerHTML = ''; }
    document.querySelectorAll('.scorepop').forEach((e) => e.remove());
    if (this.toastQ) this.toastQ.length = 0;
  }

  callout(text, color, sub = '') {
    const el = $('callout');
    if (!el) return;
    el.innerHTML = `<b>${text}</b>${sub ? `<small>${sub}</small>` : ''}`;
    el.style.setProperty('--cc', color || '#fff');
    el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
  }

  // the move feed under the score: newest at the bottom, a few at a time
  moveFeed(text, pts, color, repeat = false) {
    const box = $('feed');
    while (box.children.length > 3) box.firstChild.remove();
    const el = document.createElement('div');
    el.className = 'feed';
    el.style.borderColor = color;
    el.style.color = color;
    el.innerHTML = `${text}<small>+${pts.toLocaleString()}${repeat ? ' · REPEAT' : ''}</small>`;
    box.appendChild(el);
    setTimeout(() => el.remove(), 1900);
  }

  stickerGet(emoji, name, count, pageFull) {
    const box = $('stickerPop');
    box.innerHTML = `<div><span class="em">${emoji}</span><b>NEW STICKER: ${name.toUpperCase()}</b><small>${count}/${STICKER_TOTAL} IN YOUR ALBUM${pageFull ? ' · PAGE COMPLETE!' : ''}</small></div>`;
    clearTimeout(this._stT);
    this._stT = setTimeout(() => { box.innerHTML = ''; }, 2400);
  }

  // the STYLE chip: level name and chain length, coloured by level, with the time left to keep it going
  setCombo(count, frac, level = styleLevel(count)) {
    const el = $('combo');
    if (count < 2) { el.classList.add('hidden'); this._combo = 0; return; }
    el.classList.remove('hidden');
    if (this._combo !== count || this._styleLv !== level) {
      el.firstChild.textContent = `${STYLE[level].name} · x${count}`;
      if (this._styleLv !== level) { el.dataset.lv = level; this._styleLv = level; }
      this._combo = count;
    }
    el.querySelector('u').style.transform = `scaleX(${frac})`;
  }

  styleUp(name, color) {
    const el = document.createElement('div');
    el.className = 'popup styleUp';
    el.textContent = name + '!';
    el.style.color = color;
    const box = $('popups');
    while (box.children.length) box.firstChild.remove();
    box.appendChild(el);
    setTimeout(() => el.remove(), 950);
  }

  // a move on the beat: the score box gives a small kick
  beatFlash() {
    const el = $('combo').classList.contains('hidden') ? $('score') : $('combo');
    el.classList.remove('onbeat'); void el.offsetWidth; el.classList.add('onbeat');
  }

  setHover(count, active) {
    $('hoverCount').textContent = count;
    $('hoverBtn').classList.toggle('active', active);
    $('hoverBtn').classList.toggle('empty', count <= 0 && !active);
    if (active || count <= 0) this.nudgeHover(false);
  }

  // point at the hover deck button for a few seconds ("BOARD UP?") when one would help
  nudgeHover(on = true, label = 'BOARD UP?') {
    const b = $('hoverBtn');
    clearTimeout(this._nudgeT);
    if (!on) { b.classList.remove('nudge'); return; }
    b.dataset.nudge = tr(label);
    b.classList.add('nudge');
    this._nudgeT = setTimeout(() => b.classList.remove('nudge'), 3500);
  }

  setWord(w) {
    $('word').innerHTML = w.done || !on('words') ? '' : [...w.word].map((ch, i) => `<i class="${i < w.got ? 'on' : ''}">${ch}</i>`).join('');
  }

  // the Warden's bar (null hides it): 10 segments, and which phase of the fight it's in
  setBoss(frac, phase = 1) {
    const el = $('bossBar');
    if (!el) return;
    if (frac == null) { if (!el.classList.contains('hidden')) { el.classList.add('hidden'); $('hud').classList.remove('bossfight'); } this._boss = null; return; }
    $('hud').classList.add('bossfight');
    const segs = Math.ceil(frac * 10 - 1e-6), key = segs * 10 + phase;
    if (key === this._boss) return;
    const hit = this._boss != null && segs < Math.floor(this._boss / 10);
    this._boss = key;
    el.classList.remove('hidden');
    const bar = el.querySelector('i');
    if (bar.children.length !== 10) bar.innerHTML = '<u></u>'.repeat(10);
    [...bar.children].forEach((u, i) => u.classList.toggle('off', i >= segs));
    el.querySelector('span').textContent = segs <= 0 ? 'DOWN!' : 'PHASE ' + phase;
    if (hit) { el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); }
  }

  // signature-ability meter: a ring that fills, then the button lights up
  setAbility(frac, active, def, secs = 0) {
    // (one key per whole percent, and a separate one for full: rounding to 2% steps made 99.x% and
    // 100% share a key, so the button could sit on "99%" and never light up)
    const k = (frac >= 1 ? 101 : Math.floor(frac * 100)) + (active ? 1000 + secs * 10000 : 0);
    if (k === this._ab && def === this._abDef) return;
    this._ab = k; this._abDef = def;
    const b = $('abilityBtn');
    b.style.setProperty('--ac', def.color);
    b.querySelector('circle.r').style.strokeDashoffset = 207 * (1 - frac);
    b.classList.toggle('ready', frac >= 1 && !active);
    b.classList.toggle('on', active);
    // while it runs: the seconds left, big, like every other timer
    b.querySelector('b').textContent = active ? (secs > 1 ? `${secs}s` : def.name.toUpperCase()) : frac >= 1 ? 'READY' : `${Math.floor(frac * 100)}%`;
  }

  showBoosts(head, boost) {
    const box = $('boosts');
    if (!head && !boost) { box.innerHTML = ''; return; }
    box.innerHTML = (head ? `<button class="boost" data-ui id="useHead"><img src="${this.icons.headstart}"><div>RAIL LAUNCH<small>x${head}</small></div></button>` : '') +
      (boost ? `<button class="boost" data-ui id="useBoost"><img src="${this.icons.booster}"><div>BOOST +5<small>x${boost}</small></div></button>` : '');
    const h = $('useHead'), b = $('useBoost');
    if (h) h.addEventListener('click', (e) => { e.stopPropagation(); this.game.useHeadstart(); });
    if (b) b.addEventListener('click', (e) => { e.stopPropagation(); this.game.useBooster(); });
  }

  setPowers(pw, max, hover, hoverMax) {
    const all = { ...pw, hover };
    const maxes = { ...max, hover: hoverMax };
    for (const k of Object.keys(all)) {
      const v = all[k];
      let b = this.bars[k];
      if (v > 0) {
        if (!b) {
          const el = document.createElement('div');
          el.className = 'pring';
          el.style.setProperty('--pc', PCOLORS[k]);
          el.innerHTML = `<svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="23" fill="rgba(10,14,28,0.92)" stroke="rgba(255,255,255,0.22)" stroke-width="4"/><circle class="r" cx="26" cy="26" r="23" fill="none" stroke="${PCOLORS[k]}" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="144.5" transform="rotate(-90 26 26)"/></svg><img src="${this.icons[k]}" alt=""><b></b>`;
          $('powerbars').appendChild(el);
          b = this.bars[k] = { el, ring: el.querySelector('.r'), num: el.querySelector('b'), s: -1, low: false };
        }
        b.ring.style.strokeDashoffset = (144.5 * (1 - Math.max(0, Math.min(1, v / maxes[k])))).toFixed(1);
        const sec = Math.ceil(v);
        if (sec !== b.s) { b.s = sec; b.num.textContent = sec; }
        // running out: the ring flashes and a clock ticks every half second (the last one ending it)
        const half = Math.ceil(v * 2);
        if (v < 2 && half !== b.h && k !== 'hover') { b.h = half; this.game.audio.play('pwTick'); }
        const low = v < 2;
        if (low !== b.low) { b.low = low; b.el.classList.toggle('low', low); }
      } else if (b) {
        b.el.remove();
        delete this.bars[k];
      }
    }
  }

  // how far through the current district you are, and which one is next
  setNextDistrict(frac, cur, next) {
    const el = $('nextDist');
    if (!next) { el.classList.add('hidden'); this._nd = null; return; }
    el.classList.remove('hidden');
    if (this._nd !== next.id) {
      this._nd = next.id;
      el.style.setProperty('--nc', next.color);
      el.style.setProperty('--cc', cur.color);
      el.querySelector('span').innerHTML = `NEXT · <em>${next.name}</em>`;
    }
    const q = Math.round(frac * 200);
    if (q !== this._ndq) { this._ndq = q; el.querySelector('u').style.transform = `scaleX(${(q / 200).toFixed(3)})`; el.classList.toggle('soon', frac > 0.92); }
  }

  // Notices queue up and show one at a time (never a stack over the track or the logo); during a
  // run they sit in a slim strip at the bottom, clear of the road ahead.
  toast(title, sub, cls = '') {
    const q = this.toastQ || (this.toastQ = []);
    if (q.some((t) => t.title === title && t.sub === sub) || (this.toastOn && this.toastCur === title)) return;
    q.push({ title, sub, cls });
    if (q.length > 4) q.shift();
    this.pumpToast();
  }

  // the Warden arrives: tips make way for its bar and hint
  clearToasts() {
    if (this.toastQ) this.toastQ = this.toastQ.filter((t) => !/^TRY:/.test(t.title));
    const box = $('toasts'); if (box) box.innerHTML = '';
  }

  pumpToast() {
    if (this.toastOn || !this.toastQ || !this.toastQ.length) return;
    const G = this.game;
    if (G && G.quietUntil && G.state === 'running' && G.runTime < G.quietUntil) { clearTimeout(this._qT); this._qT = setTimeout(() => this.pumpToast(), 400); return; } // a victory banner is up
    const t = this.toastQ.shift();
    this.toastCur = t.title;
    const playing = document.body.classList.contains('playing');
    const life = playing ? 2600 : 2300;
    const el = document.createElement('div');
    el.className = 'toast ' + t.cls;
    el.style.animationDuration = life / 1000 + 's';
    el.innerHTML = `<b>${t.title}</b><small>${t.sub}</small>`;
    const box = $('toasts');
    box.innerHTML = '';
    box.appendChild(el);
    popIn(el, { scale: 0.75, y: -14 });
    this.toastOn = true;
    setTimeout(() => { el.remove(); this.toastOn = false; setTimeout(() => this.pumpToast(), 160); }, life);
  }

  // Coins fly from a claimed reward to the coin counter, which then ticks up to the new total.
  coinBurst(from, counterEl, before, after) {
    if (!counterEl || after <= before) return;
    if (!from || document.body.classList.contains('reduce-motion')) { counterEl.textContent = after.toLocaleString(); return; }
    counterEl.textContent = before.toLocaleString();
    const a = from.getBoundingClientRect ? from.getBoundingClientRect() : from, b = counterEl.getBoundingClientRect();
    const n = Math.min(8, 3 + Math.floor(Math.log10(Math.max(10, after - before))));
    for (let i = 0; i < n; i++) {
      const c = document.createElement('span');
      c.className = 'coin flycoin';
      document.body.appendChild(c);
      const x0 = a.left + a.width / 2 + (Math.random() - 0.5) * 30, y0 = a.top + a.height / 2 + (Math.random() - 0.5) * 16;
      const x1 = b.left + 8, y1 = b.top + b.height / 2;
      const lift = 60 + Math.random() * 70;
      setTimeout(() => spring([0], [1], ([t]) => {
        const k = Math.min(1, Math.max(0, t));
        c.style.transform = `translate(${x0 + (x1 - x0) * k}px, ${y0 + (y1 - y0) * k - Math.sin(k * Math.PI) * lift}px) scale(${1.25 - k * 0.45})`;
      }, { k: 70 + i * 6, c: 15, end: () => { c.remove(); if (i === n - 1) { this.bump(counterEl.parentElement || counterEl); this.audio.play('coin'); } } }), i * 55);
    }
    setTimeout(() => countTo(counterEl, before, after), 380);
  }

  // a big centre banner for a win (the Warden going down)
  victory(title, sub, color = '#ffd21a') {
    const b = $('banner');
    b.innerHTML = `<div class="victory" style="color:${color};text-shadow:0 0 22px ${color},0 4px 0 #000"><em>${title}</em><small>${sub}</small></div>`;
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => { b.innerHTML = ''; }, 2700);
  }

  district(name, color, id) {
    const b = $('banner');
    // the district's painted banner (assets/art/banner-district-<id>.webp) behind the name
    const art = id ? `<span class="dart" style="background-image:url(assets/art/banner-district-${id}.webp);border-color:${color};box-shadow:0 0 22px ${color}"></span>` : '';
    b.innerHTML = `<div class="${id ? 'witharts' : ''}" style="color:${color};text-shadow:0 0 18px ${color},0 4px 0 #000">${art}<span class="dtx"><em style="font-size:${name.length > 14 ? 12.5 : name.length > 12 ? 14 : 17}px">${name}</em><small>NOW ENTERING</small></span></div>`;
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => { b.innerHTML = ''; }, id ? 2300 : 2700);
  }

  // centre pop-ups: ones that arrive together stack downwards instead of drawing over each other
  // a burst right next to the score (picking up SCORE x2)
  scorePop(text, color = '#ffd21a') {
    const host = $('score');
    const el = document.createElement('span');
    el.className = 'scorepop'; el.textContent = text; el.style.setProperty('--pc', color);
    host.appendChild(el);
    setTimeout(() => el.remove(), 1200);
    const m = $('mult'); m.classList.remove('pop'); void m.offsetWidth; m.classList.add('pop');
  }

  popup(text) {
    const box = $('popups');
    // one notice at a time, in one row under the top of the screen: a new one replaces the last
    while (box.children.length) box.firstChild.remove();
    const used = new Set([...box.children].map((c) => +c.dataset.slot));
    let slot = 0;
    while (used.has(slot)) slot++;
    const el = document.createElement('div');
    el.className = 'popup';
    el.dataset.slot = slot;
    el.style.top = `${slot * 38}px`;
    el.textContent = text;
    box.appendChild(el);
    setTimeout(() => el.remove(), 950);
  }

  // after a crash: one word for what hit you, under the middle of the screen
  crashLabel(text) {
    const el = document.createElement('div');
    el.className = 'crashLabel';
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }

  // a brief glow around the screen edges (gentler than a full-screen flash)
  edgePulse(color) {
    if (this.save.settings.reduceMotion) return;
    const v = $('edgePulse');
    v.style.transition = 'none';
    v.style.boxShadow = `inset 0 0 90px 10px ${color}`;
    v.style.opacity = 0.75;
    requestAnimationFrame(() => { v.style.transition = 'opacity 0.6s ease-out'; v.style.opacity = 0; });
  }

  flash(color) {
    if (this.save.settings.reduceMotion) return; // no full-screen flashes
    const f = $('flash');
    f.style.transition = 'none';
    f.style.background = color;
    f.style.opacity = 0.4;
    requestAnimationFrame(() => { f.style.transition = 'opacity 0.4s'; f.style.opacity = 0; });
  }

  countdown(n) {
    const el = $('countdown');
    if (n <= 0) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    if (el.textContent !== String(n)) { el.textContent = n; this.audio.play('click'); }
  }

  // guided tutorial prompt: what to do now, progress, and a skip button
  tutorialStep(step, i, total, practice = false) {
    const box = $('tutorial');
    if (!step) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    box.firstElementChild.innerHTML = `<span class="arrow">${step.icon}</span>${step.text}<small class="tstep">${practice ? 'PRACTICE' : 'LESSON'} ${i + 1} OF ${total}</small>`;
    const sk = $('tutSkip'); if (sk) sk.textContent = practice ? 'STOP PRACTICE' : 'SKIP TUTORIAL';
    if (!this._skipBound) {
      this._skipBound = true;
      $('tutSkip').addEventListener('click', (e) => { e.stopPropagation(); if (this.game.tut) this.game.tut.finish(true); });
    }
  }

  startTutorial(done) {
    const steps = [
      ['⇆', 'Swipe LEFT / RIGHT to switch tracks'],
      ['⇧', 'Swipe UP to jump barriers'],
      ['⇩', 'Swipe DOWN to roll under signs'],
      ['◎', 'Double-tap to ride the Hover Deck'],
    ];
    const box = $('tutorial');
    clearTimeout(this.tutT);
    const token = (this.tutToken = (this.tutToken || 0) + 1);
    let i = 0;
    const next = () => {
      if (token !== this.tutToken) return; // a newer run started its own tutorial
      const st = this.game && this.game.state;
      if (!st || st === 'menu') { box.classList.add('hidden'); return; }
      if (st !== 'running') { box.classList.add('hidden'); this.tutT = setTimeout(next, 400); return; } // wait out pauses and crashes
      if (i >= steps.length) { box.classList.add('hidden'); done(); return; }
      box.classList.remove('hidden');
      box.firstElementChild.innerHTML = `<span class="arrow">${steps[i][0]}</span>${steps[i][1]}`;
      i++;
      this.tutT = setTimeout(next, 3200);
    };
    this.tutT = setTimeout(next, 600);
  }

  // ---------- pause ----------
  showPause(on) {
    $('pause').classList.toggle('hidden', !on);
    if (on) {
      this.refreshPauseToggles();
      $('pauseMissions').innerHTML = this.missionRows(true);
      const g = this.game;
      $('pauseStats').innerHTML = `<div class="stat"><em>SCORE</em><b>${Math.floor(g.score).toLocaleString()}</b></div><div class="stat"><em>DISTANCE</em><b>${Math.floor(g.dist).toLocaleString()}m</b></div><div class="stat"><em>COINS</em><b><span class="coin sm"></span>${g.runCoins}</b></div>`;
    }
    this.setCombo(0, 0);
  }

  refreshPauseToggles() {
    $('pSound').textContent = 'SOUND ' + (this.save.settings.sound ? 'ON' : 'OFF');
    $('pMusic').textContent = 'MUSIC ' + (this.save.settings.music ? 'ON' : 'OFF');
  }

  applyA11y() {
    const s = this.save.settings;
    document.body.classList.toggle('reduce-motion', !!s.reduceMotion);
    document.body.classList.toggle('big-hud', !!s.bigHud);
  }

  toggleSetting(k) {
    const s = this.save.settings;
    s[k] = !s[k];
    if (k === 'sound') this.audio.setSound(s.sound);
    if (k === 'music') { this.audio.music = s.music; this.audio.setMusicLevel(this.audio.intensity); }
    if (k === 'lefty') document.body.classList.toggle('lefty', !!s.lefty);
    if (k === 'reduceMotion' || k === 'bigHud') this.applyA11y();
    if (k === 'sound' && s.sound && !(s.sfxVol > 0)) { s.sfxVol = 1; this.audio.setVolumes(s.musicVol ?? 1, 1); }
    if (k === 'music' && s.music && !(s.musicVol > 0)) { s.musicVol = 1; this.audio.setVolumes(1, s.sfxVol ?? 1); }
    if (k === 'coinVibe' && s.coinVibe) this.game.coinTick();
    if (k === 'batterySaver') { writeSave(this.save); this.game.requestGfx(s.quality); return; } // reload into the new graphics level
    writeSave(this.save);
    this.refreshPauseToggles();
  }

  // ---------- revive / results ----------
  showRevive(cost, affordable, score, left = 3, cause = '') {
    // nothing to revive with (no coins for it, no Spare Cells): straight to the results, no dead time
    if (!affordable && !(this.save.cells > 0)) { this.hideGameOver(); this.game.endRun(); return; }
    $('rCause').textContent = cause ? cause.trim() + ' ' : ''; // (a space before "Keep this run alive?")
    $('rScore').textContent = Math.floor(score).toLocaleString();
    $('rCost').textContent = cost.toLocaleString();
    $('btnRevive').disabled = !affordable;
    const cells = this.save.cells || 0;
    $('btnCell').classList.toggle('hidden', !cells);
    $('btnRevive').classList.toggle('dim', cells > 0);
    $('cellCount').textContent = cells;
    // a laser hit is its own kind of ending: zapped, not caught
    $('rTitle').textContent = this.game.deathReason === 'laser' ? 'ZAPPED!' : 'CAUGHT!';
    $('rHint').textContent = (affordable ? `You have ${this.save.coins.toLocaleString()} coins` : `You need ${cost.toLocaleString()} coins to keep running`) + ` · ${left} revive${left > 1 ? 's' : ''} left this run`;
    $('revive').classList.remove('hidden');
    this.reviveLock = performance.now() + 350;
    let t = this.save.settings.assistRevive ? 10 : 5; // Assist: a longer window to decide
    const total = t;
    this.stopReviveTimer();
    const tick = () => {
      if (document.hidden) return; // switching apps doesn't eat your revive window
      t -= 0.05;
      $('rTime').textContent = Math.max(0, Math.ceil(t));
      $('rRing').style.strokeDashoffset = 301.6 * (1 - Math.max(0, t) / total);
      if (t <= 0) this.declineRevive();
    };
    tick();
    this.reviveTimer = setInterval(tick, 50);
  }

  stopReviveTimer() { if (this.reviveTimer) clearInterval(this.reviveTimer); this.reviveTimer = null; }
  hideGameOver() { this.stopReviveTimer(); $('revive').classList.add('hidden'); }

  declineRevive() {
    if ($('revive').classList.contains('hidden')) return;
    this.hideGameOver();
    this.game.endRun();
  }

  // ---------- ghost codes ----------
  // copy today's best Daily Run as a code a friend can paste in to race it
  async shareGhostCode() {
    const g = loadGhost(this.game.dailyKey());
    if (!g) { this.toast('NO GHOST YET', 'Finish a Daily Run first', ''); return; }
    let code;
    try { code = await encodeGhost(g, CHARACTERS.find((c) => c.id === g.char)?.name || ''); } catch (e) { this.toast('COULD NOT MAKE A CODE', String(e.message || e), ''); return; }
    let copied = false;
    try { if (window.NeonNative && window.NeonNative.copyText) copied = !!window.NeonNative.copyText(code); } catch (e) { /* ignore */ }
    if (!copied) { try { await navigator.clipboard.writeText(code); copied = true; } catch (e) { /* ignore */ } }
    if (!copied && navigator.share) { try { await navigator.share({ text: code }); return; } catch (e) { /* cancelled */ } }
    this.toast(copied ? 'GHOST CODE COPIED' : 'COULD NOT COPY', copied ? `Send it to a friend: they paste it in Settings › Race a friend (today only, ${g.score.toLocaleString()} pts)` : 'Your phone blocked the clipboard', copied ? 'mission' : '');
  }

  async importGhostCode(text) {
    const g = await decodeGhost(text);
    const today = this.game.dailyKey();
    if (g.date !== today) throw new Error(`That ghost ran the ${g.date} course. Ask for today's code!`);
    saveFriendGhost(g);
    return g;
  }

  // ---------- share card ----------
  openShare() {
    const r = this.lastResult;
    if (!r) return;
    const g = this.game;
    const modeLabel = g.mode === 'daily' ? `DAILY RUN · ${new Date().toLocaleDateString()}` : g.challenge ? `WEEKLY · ${g.challenge.name}` : 'ENDLESS RUN';
    const card = makeShareCard(g, { score: r.score, dist: r.dist, coins: r.coins, combo: g.combo.best || 0, isBest: r.isBest, moves: g.runMoves || {}, runner: g.spec.name, runnerId: g.spec.id, district: g.city.district.name, modeLabel });
    this.shareUrl = card.toDataURL('image/jpeg', 0.9);
    this.shareText = tr(`I scored ${r.score.toLocaleString()} and ran ${r.dist.toLocaleString()}m in Neon Rails!`);
    $('shareImg').src = this.shareUrl;
    const canShare = !!(window.NeonNative && window.NeonNative.shareImage) || !!navigator.share;
    $('shareSend').classList.toggle('hidden', !canShare);
    $('shareSave').classList.toggle('hidden', !(window.NeonNative && window.NeonNative.canSaveImage && window.NeonNative.canSaveImage()));
    $('shareHint').textContent = canShare ? 'Share it straight to a chat or your stories.' : 'Press and hold the picture to save it.';
    $('shareView').classList.remove('hidden');
  }

  // a picture from the photo mode, in the same save / share card
  showPicture(url, text) {
    this.shareUrl = url; this.shareText = text;
    $('shareImg').src = url;
    const canShare = !!(window.NeonNative && window.NeonNative.shareImage) || !!navigator.share;
    $('shareSend').classList.toggle('hidden', !canShare);
    $('shareSave').classList.toggle('hidden', !(window.NeonNative && window.NeonNative.canSaveImage && window.NeonNative.canSaveImage()));
    $('shareHint').textContent = canShare ? 'Save it, or share it straight to a chat.' : 'Press and hold the picture to save it.';
    $('shareView').classList.remove('hidden');
  }

  // an explicit copy into the phone's gallery (sharing itself never writes there)
  saveShare() {
    const ok = window.NeonNative && window.NeonNative.saveImage && window.NeonNative.saveImage(this.shareUrl.split(',')[1]);
    this.toast(ok ? 'SAVED' : 'COULD NOT SAVE', ok ? 'In your gallery under Pictures/Neon Rails' : 'Press and hold the picture to save it instead', ok ? 'mission' : '');
  }

  async sendShare() {
    const b64 = this.shareUrl.split(',')[1];
    try {
      if (window.NeonNative && window.NeonNative.shareImage) {
        if (!window.NeonNative.shareImage(b64, this.shareText)) this.toast('COULD NOT SHARE', 'Press and hold the picture to save it instead', '');
        return;
      }
      const blob = await (await fetch(this.shareUrl)).blob();
      const file = new File([blob], 'neon-rails-run.jpg', { type: 'image/jpeg' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], text: this.shareText });
      else await navigator.share({ text: this.shareText });
    } catch (e) { /* cancelled */ }
  }

  // the menu's Glitch buttons: dive in, or (when you're lost) carry on, and the way home
  renderGlitchButtons() {
    const gs = this.save.glitch, cur = (gs && gs.current) || 0;
    const on = !!(gs && gs.unlocked) && (cur !== 0 || !this.save.settings.glitchOff);
    $('btnGlitch').classList.toggle('hidden', !on);
    $('btnCityHome').classList.toggle('hidden', !on || cur === 0);
    if (!on) return;
    if (cur !== 0) {
      $('glitchTitle').textContent = `LAYER ${layerName(cur)}`;
      $('glitchInfo').textContent = `${layerSpec(cur).name} · you're lost here`;
      const cost = this.game.glitch.homeCost(cur);
      $('homeInfo').textContent = `${cost.toLocaleString()} coins · you have ${this.save.coins.toLocaleString()}`;
      $('btnCityHome').classList.toggle('poor', this.save.coins < cost);
    } else {
      $('glitchTitle').textContent = 'GLITCH';
      $('glitchInfo').textContent = gs.deepest < -1 || gs.highest > 0 ? `Deepest layer ${layerName(gs.deepest)} · highest ${layerName(gs.highest)}` : 'Start your run in Layer \u22121';
    }
  }

  buyHome() {
    const g = this.game, cur = (this.save.glitch && this.save.glitch.current) || 0;
    if (!cur) return;
    if (!g.glitch.buyHome()) { this.audio.play('deny'); this.toast('NOT ENOUGH COINS', `Getting back to the city costs ${g.glitch.homeCost(cur).toLocaleString()} coins`, 'mission'); return; }
    writeSave(this.save);
    this.audio.play('buy');
    this.toast('BACK IN THE CITY', 'Your next run starts in the normal world', 'level');
    if (g.state === 'menu') this.showMenu();
    else { const b = $('resHome'); if (b) b.remove(); }
    $('mCoins').textContent = this.save.coins.toLocaleString();
  }

  showResults(r) {
    this.radio(null);
    this.lastResult = r;
    $('hud').classList.add('hidden');
    $('resScore').textContent = '0';
    $('resBest').classList.add('hidden'); // the gold title already says NEW BEST
    $('resCoins').textContent = r.coins;
    $('resDist').textContent = r.dist.toLocaleString() + 'm';
    // a new best: the BEST tile holds the old record until the count-up passes it
    $('resBestVal').textContent = (r.isBest ? r.prevBest || 0 : r.best).toLocaleString();
    $('resBestVal').classList.remove('beat');
    $('resRank').textContent = r.rank >= 0 ? '#' + (r.rank + 1) : '—';
    $('resWord').innerHTML = this.wordCard();
    const rm = this.game.runMoves || {};
    const chips = MOVES.filter((m) => rm[m.id]).map((m) => `<span style="border-color:${m.color};color:${m.color};--mc:${m.color}">${moveIcon(m, 14)} ${m.name}${m.id === 'grind' ? ` ${Math.round(rm[m.id])}m` : ` ×${rm[m.id]}`}</span>`);
    // masteries within reach: the two moves closest to their next star, so there is a reason for one more run
    const near = MOVES.map((m) => {
      const tier = moveTier(this.save, m.id);
      if (tier >= TIERS.length) return null;
      const n = moveCount(this.save, m.id), need = TIERS[tier].n;
      return { m, tier, n, need, f: n / need };
    }).filter((x) => x && x.f >= 0.6 && x.n < x.need).sort((a, b) => b.f - a.f).slice(0, 2);
    const nearHtml = near.map(({ m, tier, n, need }) => `<div class="nearmv" style="--mc:${m.color}">${moveIcon(m, 18)}<div><b>${m.name}</b><small>${(need - n).toLocaleString()} more for star ${tier + 1}</small><i><u style="width:${Math.min(100, (n / need) * 100).toFixed(1)}%"></u></i></div><em>${'★'.repeat(tier + 1)}</em></div>`).join('');
    const hl = this.game.bestHighlights ? this.game.bestHighlights() : [];
    this.lastHighlights = hl;
    // "you were close": a near miss on your record pulls you back for one more run
    const gap = !r.isBest && r.best > 0 && r.mode !== 'route' ? r.best - r.score : -1;
    const close = gap > 0 && r.score >= r.best * 0.75 ? `<div class="soclose">Only <b>${gap.toLocaleString()}</b> points short of your best. One more?</div>` : '';
    $('resHl').innerHTML = hl.length ? `<div class="hlstrip">${hl.map((h) => `<figure><img src="${h.c.toDataURL('image/jpeg', 0.8)}" alt=""><figcaption>${h.label}</figcaption></figure>`).join('')}</div>` : '';
    $('resGoal').innerHTML = close || this.nextGoal(r);
    $('resMore').open = false;
    $('resMoves').innerHTML = (chips.length ? `<div class="sectitle center">MOVES THIS RUN · BEST STYLE x${this.game.combo.best || 0}</div><div class="runmoves">${chips.join('')}</div>` : '')
      + (nearHtml ? `<div class="sectitle center">ALMOST MASTERED</div><div class="nearmvs">${nearHtml}</div>` : '');
    $('resDaily').innerHTML = r.daily ? `<div class="wordcard fc-daily"><div><b class="fct">DAILY RUN${r.daily.newBest ? ' · NEW BEST!' : ''}</b>
      <div class="hint left">Today's best ${r.daily.best.toLocaleString()} · attempt ${r.daily.plays}${r.daily.reward ? ` · +${r.daily.reward} coins` : ''}</div></div>
      ${loadGhost(this.game.dailyKey()) ? '<button class="btn ghost sm" data-ui id="ghostShare">SHARE GHOST</button>' : ''}</div>` : '';
    const gs = $('ghostShare');
    if (gs) gs.addEventListener('click', (e) => { e.stopPropagation(); this.shareGhostCode(); });
    if (r.weekly) $('resDaily').innerHTML = this.weeklyCard(r.weekly.newBest ? 'NEW WEEKLY BEST!' : '', r.weekly.reward);
    if (r.pass) {
      const p = r.pass, up = p.tier > p.tierBefore;
      const pct = p.tier >= p.max ? 100 : (p.into / p.need) * 100;
      $('resRankbar').innerHTML = (`<div class="passbar inline rankbar"><span class="pt"><b>+${p.xp.toLocaleString()} XP</b><small>${up ? `RANK ${p.tierBefore} → ${p.tier}!` : `COURIER RANK ${p.tier}`}</small></span><span class="px"><i style="width:${pct}%"></i></span></div>`
        + (p.got && p.got.length ? `<div class="hint rankgot">${p.got.slice(0, 4).join(' · ')}</div>` : ''));
    } else $('resRankbar').innerHTML = '';
    if (r.layers) {
      const L = r.layers;
      const span = L.deepest < 0 && L.highest > 0 ? `Deepest layer ${layerName(L.deepest)} · highest ${layerName(L.highest)}` : L.deepest < 0 ? `Down to layer ${layerName(L.deepest)}` : `Up to layer ${layerName(L.highest)}`;
      const cur = (this.save.glitch && this.save.glitch.current) || 0;
      const home = cur ? `<button class="btn gold sm" data-ui id="resHome">${ic('home', 16)} ${this.game.glitch.homeCost(cur).toLocaleString()}</button>` : '';
      $('resDaily').insertAdjacentHTML('afterbegin', `<div class="wordcard fc-glitch"><div><b class="fct">THE GLITCH</b><div class="hint left">${span}${cur ? `<br>You're lost in layer ${layerName(cur)}: your next run starts there. Buy your way back to the city?` : ''}</div></div>${home}</div>`);
      const rh = $('resHome');
      if (rh) rh.addEventListener('click', (e) => { e.stopPropagation(); this.buyHome(); });
    }
    if (r.route) {
      $('resDaily').insertAdjacentHTML('afterbegin', this.routeCard(r));
      const nb = $('resNextRoute'), rb = $('resRoutes');
      if (nb) nb.addEventListener('click', (e) => { e.stopPropagation(); this.hideAll(); this.stopReviveTimer(); this.game.routeId = nextRoute(r.route.id); this.game.restart('route'); });
      const tm = $('resToMap');
      if (tm) tm.addEventListener('click', (e) => { e.stopPropagation(); this.hideAll(); this.game.quitToMenu(); this.mapSel = null; this.openMap(); });
      if (rb) rb.addEventListener('click', (e) => { e.stopPropagation(); this.hideAll(); this.game.quitToMenu(); const nx = nextRoute(r.route.id) && routeOpen(this.save, nextRoute(r.route.id)) ? nextRoute(r.route.id) : r.route.id; if (nx.startsWith('s-')) { this.routeTab = 'story'; this.selStory = nx; } else if (nx.startsWith('c-')) { this.routeTab = 'maker'; } else { this.routeTab = 'routes'; this.selRoute = nx; } this.openRoutes(); });
    }
    $('resMissions').innerHTML = this.missionRows(true);
    // a new best gets the light rays and a gold title
    $('resRays').classList.toggle('hidden', !r.isBest);
    $('resTitle').textContent = r.isBest ? 'NEW BEST!' : 'RUN OVER';
    $('resTitle').style.color = r.isBest ? 'var(--gold)' : '';
    // the Rail Pass bar fills from where you were before this run
    const pb = $('resRankbar').querySelector('.passbar .px i');
    if (pb && r.pass) {
      const p = r.pass, up = p.tier > p.tierBefore;
      const end = p.tier >= p.max ? 100 : (p.into / p.need) * 100;
      const start = up ? 0 : Math.max(0, ((p.into - p.xp) / p.need) * 100);
      pb.style.transition = 'none'; pb.style.width = `${start}%`;
      requestAnimationFrame(() => requestAnimationFrame(() => { pb.style.transition = ''; pb.style.width = `${end}%`; }));
      if (up) pb.closest('.passbar').querySelector('small').insertAdjacentHTML('beforeend', '<span class="tierup">RANK UP</span>');
    }
    // count the score and coins up, with soft ticks
    const t0 = performance.now() + 250, dur = r.score > 0 ? Math.min(1500, 700 + Math.log10(r.score + 1) * 150) : 300;
    let lastTick = 0;
    $('resScore').textContent = '0'; $('resCoins').textContent = '0';
    $('results').classList.remove('hidden'); // shown only once everything on it is filled in
    const step = (now) => {
      const k = Math.max(0, Math.min(1, (now - t0) / dur));
      const e = 1 - Math.pow(1 - k, 3);
      $('resScore').textContent = Math.floor(r.score * e).toLocaleString();
      $('resCoins').textContent = Math.floor(r.coins * e).toLocaleString();
      if (r.isBest && r.score * e > (r.prevBest || 0)) { const bv = $('resBestVal'); bv.textContent = Math.floor(r.score * e).toLocaleString(); if (!bv.classList.contains('beat')) bv.classList.add('beat'); }
      if (k > 0 && k < 1 && now - lastTick > 70) { lastTick = now; this.audio.play('tick'); }
      if (k < 1) requestAnimationFrame(step);
      else if (r.isBest) this.audio.play('mission');
    };
    requestAnimationFrame(step);
  }

  // one line under the rank bar that says what to go for next
  nextGoal(r) {
    const s = this.save, rk = rankOf(rankState(s).xp);
    if (r.mode === 'route' || r.layers) return '';
    const open = (this.game.missions.list || []).filter((m) => !m.done);
    if (!rk.max && r.pass && r.pass.xp > 0) {
      const runs = Math.max(1, Math.ceil((rk.need - rk.into) / r.pass.xp));
      if (runs <= 2) return `<div class="nextgoal">${runs === 1 ? 'One more run' : 'Two more runs'} to <b>RANK ${rk.rank + 1}</b>: ${rankRewardLabel(rk.rank + 1, s)}</div>`;
    }
    if (open.length) { const m = open.sort((a, b) => b.progress / b.target - a.progress / a.target)[0]; return `<div class="nextgoal"><b>NEXT</b> ${this.game.missions.text(m)} · ${Math.floor(m.progress).toLocaleString()}/${m.target.toLocaleString()}</div>`; }
    return rk.max ? '' : `<div class="nextgoal"><b>RANK ${rk.rank + 1}</b> ${rankRewardLabel(rk.rank + 1, s)}</div>`;
  }

  dailyRows() {
    const d = this.game.daily;
    const ms = d.msToReset();
    const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
    const bonus = this.save.dailyTasks.bonus;
    return `<div class="sectitle">DAILY CHALLENGES · NEW IN ${h}h ${m}m</div>` + d.list.map((t) => {
      const pct = Math.min(100, (t.progress / t.target) * 100);
      return `<div class="mission ${t.done ? 'done claimed' : ''}"><div class="info"><b>${t.done ? ic('check', 14, 'ok') + ' ' : ''}${d.text(t)}</b><div class="prog"><i style="width:${pct}%"></i></div><small class="mcount">${Math.floor(Math.min(t.progress, t.target)).toLocaleString()}/${t.target.toLocaleString()} · <em>+150 XP</em></small></div>
        <div class="buy ${t.done ? 'got' : 'no'}">${t.done ? '✔ ' : ''}+${t.reward}<span class="coin sm"></span></div></div>`;
    }).join('') + `<div class="hint">${bonus ? 'Bonus chest claimed. See you tomorrow!' : 'Finish all three for a bonus: 500 coins + a Rail Launch'}</div>`;
  }

  weeklyCard(note = '', reward = 0) {
    const ch = currentChallenge(), w = weeklyState(this.save);
    const ms = msToWeekEnd();
    const d = Math.floor(ms / 86400000), h = Math.floor((ms % 86400000) / 3600000);
    const tiers = WEEKLY_TIERS.map((t, i) => `<span class="${i < w.tiers ? 'on' : ''}">${i < w.tiers ? '✔ ' : ''}${km(t.m)} · +${t.reward.toLocaleString()} <span class="coin xs"></span></span>`).join('');
    return `<div class="wordcard col" style="--fc:${ch.color}">
      <div class="fch"><b class="fct">WEEKLY · ${ch.name}</b><small>${d}d ${h}h left</small></div>
      <div class="hint left">${ch.desc} Best this week: ${km(w.bestDist)}${note ? ' · ' + note : ''}${reward ? ` · +${reward} coins!` : ''}</div>
      <div class="wtiers">${tiers}</div></div>`;
  }

  wordCard() {
    if (!on('words')) return '';
    const w = todaysWord(this.save);
    if (w.done) return `<div class="wordcard slim"><b class="fct">DAILY SIGNAL</b><span class="ok">${ic('check', 14, 'ok')} DONE · NEW WORD TOMORROW</span></div>`;
    const tiles = [...w.word].map((ch, i) => `<i class="${w.done || i < w.got ? 'on' : ''}">${ch}</i>`).join('');
    return `<div class="wordcard"><div><b class="fct">DAILY SIGNAL</b><div class="hint left">${w.done ? 'Done! Come back tomorrow' : `Find the letters in runs · ${WORD_REWARD.toLocaleString()} coins`}</div></div><div class="tiles">${tiles}</div></div>`;
  }

  missionRows(compact) {
    // on the results screen each card shows what it pays, and the header what finishing all three does
    const head = compact ? '<div class="sectitle">MISSIONS · ALL 3 FOR +300 XP</div>' : '';
    return head + this.game.missions.list.map((m, i) => {
      const pct = Math.min(100, (m.progress / m.target) * 100);
      // skipping costs real coins: a quiet secondary button that asks for a second tap, never reward-gold
      const skip = compact ? '' : !m.done ? `<button class="skipbtn ${this.save.coins >= SKIP_COST ? '' : 'no'}" data-skip="${i}">SKIP ${SKIP_COST.toLocaleString()}<span class="coin sm"></span></button>` : '<span class="donebadge">DONE ✓</span>';
      const count = `<small class="mcount">${Math.floor(Math.min(m.progress, m.target)).toLocaleString()}/${m.target.toLocaleString()} · <em>+120 XP</em></small>`;
      return `<div class="mission ${m.done ? 'done' : ''}"><div class="info"><b>${m.done ? ic('check', 14, 'ok') + ' ' : ''}${this.game.missions.text(m)}</b>
        <div class="prog"><i style="width:${pct}%"></i></div>${compact ? '' : count}</div>${compact ? `<div class="mreward"><small>${Math.floor(Math.min(m.progress, m.target)).toLocaleString()}/${m.target.toLocaleString()}</small><em>${m.done ? '✔ ' : ''}+120 XP</em></div>` : skip}</div>`;
    }).join('');
  }

  // ---------- panels ----------
  keepScroll(bodyId, fn) {
    const el = $(bodyId);
    const y = el ? el.scrollTop : 0;
    fn();
    if (el) el.scrollTop = y;
  }

  openPanel(id) {
    this.hideAll();
    $('menu').classList.add('hidden');
    $(id).classList.remove('hidden');
    this.panelOpen = id; // the game stops drawing the city behind full-screen panels
    document.body.classList.add('inpanel'); // (notices drop to the bottom so they don't cover the list)
    const body = $(id).querySelector('.pbody');
    if (body) {
      body.scrollTop = 0; // a freshly opened screen starts at the top
      body.classList.add('stagger'); // rows slide in once, on open
      clearTimeout(this._stagT);
      this._stagT = setTimeout(() => body.classList.remove('stagger'), 650);
    }
  }

  closePanel(id) {
    $(id).classList.add('hidden');
    if (this.panelOpen === id) this.panelOpen = null;
    if (!this.panelOpen) document.body.classList.remove('inpanel');
    if (id === 'chars') {
      // drop back to the selected runner if we were only previewing
      this.game.setCharacter(this.save.char, this.save.board);
      this.game.previewDeck = false;
      this.outfitFor = null;
    }
    if (this.game.state === 'menu') this.showMenu();
  }

  openMissions() { this.renderMissions(); this.openPanel('missions'); } // (filled before it shows: no blank frames)

  renderMissions() { this.keepScroll('missBody', () => this._renderMissions()); }

  _renderMissions() {
    $('msCoins').textContent = this.save.coins.toLocaleString();
    const body = $('missBody');
    body.innerHTML = `<div class="multcard"><small class="lbl">SCORE MULTIPLIER · RANK ${rankOf(rankState(this.save).xp).rank}</small><b>x${this.save.level}</b>
      <small class="sub">Missions and daily tasks feed your Courier Rank. All 3 missions: +300 XP bonus</small></div>` + this.missionRows(false) + this.dailyRows() + this.weeklyCard() + this.wordCard();
    body.querySelectorAll('[data-skip]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.save.coins < SKIP_COST) { this.audio.play('deny'); return; }
      if (!b.classList.contains('confirm')) { // first tap only arms it
        b.classList.add('confirm'); b.innerHTML = 'TAP AGAIN TO SKIP';
        this.audio.play('tick');
        setTimeout(() => { if (b.isConnected) this.renderMissions(); }, 2600);
        return;
      }
      this.save.coins -= SKIP_COST;
      const m = this.game.missions.list[+b.dataset.skip];
      this.audio.play('buy');
      const runScoped = m.type.endsWith('_run') || m.type === 'nostumble';
      this.game.missions.event(m.type, runScoped ? m.target : m.target - m.progress);
      writeSave(this.save);
      this.renderMissions();
    }));
  }

  openTrophies() { this.renderTrophies(); this.openPanel('trophies'); } // (filled before it shows: no blank frames)

  renderTrophies() { this.keepScroll('trophBody', () => this._renderTrophies()); }

  medalRows(s) {
    const M = [['clean', '✦', 'CLEAN', 'No stumble or crash'], ['coins', '●', 'HAUL', '150 coins'], ['style', '★', 'STYLE', '6 moves']];
    return DISTRICTS.map((d) => {
      const m = (s.medals && s.medals[d.id]) || {};
      const all = M.every(([k]) => m[k]);
      return `<div class="item medalrow ${all ? 'done' : ''}"><div class="ico" style="color:${d.color}">${all ? '♛' : '◆'}</div>
        <div class="info"><b>${d.name}${all ? ' · MASTERED' : ''}</b><div class="medals">${M.map(([k, ic, name, desc]) => `<span class="medal ${m[k] ? 'got' : ''}" style="--mc:${d.color}"><i>${ic}</i><em>${name}</em><small>${desc}</small></span>`).join('')}</div></div></div>`;
    }).join('');
  }

  _renderTrophies() {
    const s = this.save;
    $('tCoins').textContent = s.coins.toLocaleString();
    // every trophy gets its own icon from the set, by what it counts
    const STAT_IC = { totalDist: 'distance', bestDist: 'distance', totalCoins: 'coin', runs: 'replay', best: 'best', bestCombo: 'moves', moves: 'moves', jumps: 'up', rolls: 'down', roofs: 'home',
      closeCalls: 'bolt', tricks: 'xp', grindM: 'routes', powerups: 'bolt', smashes: 'cross', flows: 'layers', abilities: 'bolt', mysteries: 'gift', words: 'stickers', stars: 'star', vents: 'up',
      hatches: 'down', routeBars: 'flag', deepest: 'layers', level: 'trophy', charsOwned: 'runners', goldMoves: 'best', stickerCount: 'stickers', passTop: 'trophy', frenzies: 'coin', slowmos: 'replay',
      beach: 'flag', frost: 'flag', rooftop: 'flag' };
    const tic = (stat, size = 28) => ic(STAT_IC[stat] || 'trophy', size);
    // endless trophies: every one levels up forever
    const ladders = LADDERS.map((l) => {
      const lvl = ladderLevel(s, l), ready = ladderReady(s, l);
      const v = achValue(s, l);
      const shown = lvl + ready; // the level you've reached
      const goal = ladderGoal(l, shown + 1), from = shown ? ladderGoal(l, shown) : 0;
      const pct = Math.max(0, Math.min(100, ((v - from) / (goal - from)) * 100));
      const tier = ladderTier(shown);
      let reward = 0;
      for (let n = lvl + 1; n <= lvl + ready; n++) reward += ladderReward(n);
      const btn = ready ? `<button class="buy" data-ladder="${l.id}">+${reward.toLocaleString()}<span class="coin sm"></span></button>`
        : `<div class="buy no">+${ladderReward(lvl + 1).toLocaleString()}<span class="coin sm"></span></div>`;
      return { ready, html: `<div class="item ladder ${ready ? 'ready' : ''}" style="--tc:${tier.color}"><div class="ico lvl">${tic(l.stat)}<span>${shown || '–'}</span></div>
        <div class="info"><b>${l.name}${tier.name ? ` <em>${tier.img ? `<img class="tbadge" src="assets/art/tier-${tier.img}.webp" alt="">` : ''}${tier.name}</em>` : ''}</b><small>${ready ? `Level ${shown}: ${l.text(ladderGoal(l, shown))} · <span class="rdy">${ready > 1 ? `${ready} levels` : 'ready'} to claim!</span>` : `Level ${shown + 1}: ${l.text(goal)} · ${Math.floor(v).toLocaleString()}/${goal.toLocaleString()}`}</small>
        <div class="prog"><i style="width:${ready ? 100 : pct}%"></i></div></div>${btn}</div>` };
    });
    ladders.sort((a, b) => b.ready - a.ready);
    const list = ACHIEVEMENTS.map((a) => {
      const v = Math.min(achValue(s, a), a.goal);
      const claimed = !!s.achievements[a.id];
      const ready = !claimed && v >= a.goal;
      const btn = claimed ? '<div class="buy got">✔</div>' : ready ? `<button class="buy" data-claim="${a.id}">+${a.reward}<span class="coin sm"></span></button>` : `<div class="buy no">+${a.reward.toLocaleString()}<span class="coin sm"></span></div>`;
      return { ready, claimed, html: `<div class="item ${claimed ? 'done claimed' : ''}"><div class="ico ach ${claimed || ready ? 'lit' : ''}">${tic(a.stat, 26)}</div>
        <div class="info"><b>${a.name}</b><small>${a.desc}${claimed ? '' : ` · ${Math.floor(v).toLocaleString()}/${a.goal.toLocaleString()}`}</small><div class="prog"><i style="width:${(v / a.goal) * 100}%"></i></div></div>${btn}</div>` };
    });
    list.sort((a, b) => (b.ready - a.ready) || (a.claimed - b.claimed));
    const got = ACHIEVEMENTS.filter((a) => s.achievements[a.id]).length;
    const levels = totalLadderLevels(s);
    $('trophBody').innerHTML = `<div class="multcard"><small class="lbl">TROPHY LEVEL</small><b>${(levels + got).toLocaleString()}</b>
      <small class="sub">${levels} endless levels · ${got}/${ACHIEVEMENTS.length} milestones</small></div>
      <div class="sectitle">ENDLESS TROPHIES</div>` + ladders.map((x) => x.html).join('')
      + '<div class="sectitle">DISTRICT MEDALS</div><div class="medalnote">Earn each in a single visit · +250 each, +1,000 for all three</div>' + this.medalRows(s)
      + '<div class="sectitle">MILESTONES</div>' + list.map((x) => x.html).join('');
    $('trophBody').querySelectorAll('[data-claim]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const a = ACHIEVEMENTS.find((x) => x.id === b.dataset.claim);
      const r = b.getBoundingClientRect(), before = s.coins;
      s.achievements[a.id] = true;
      s.coins += a.reward;
      this.audio.play('mission');
      writeSave(s);
      this.renderTrophies();
      this.coinBurst(r, $('tCoins'), before, s.coins);
    }));
    $('trophBody').querySelectorAll('[data-ladder]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const l = LADDERS.find((x) => x.id === b.dataset.ladder);
      const ready = ladderReady(s, l);
      if (!ready) return;
      const lvl = ladderLevel(s, l);
      let reward = 0;
      for (let n = lvl + 1; n <= lvl + ready; n++) reward += ladderReward(n);
      s.ladders[l.id] = lvl + ready;
      const r = b.getBoundingClientRect(), before = s.coins;
      s.coins += reward;
      this.game.addXp(ladderXp * ready);
      this.audio.play('mission');
      this.toast(`${l.name.toUpperCase()} · LEVEL ${lvl + ready}`, `+${reward.toLocaleString()} coins · +${ladderXp * ready} Rail Pass XP`, 'level');
      writeSave(s);
      this.renderTrophies();
      this.coinBurst(r, $('tCoins'), before, s.coins);
    }));
  }

  openPass() { this.renderPass(); this.openPanel('pass'); } // (filled before it shows: no blank frames)

  renderPass() { this.keepScroll('passBody', () => this._renderPass()); }

  // the menu's "N TO CLAIM" and the panel's CLAIM button always come from the same count
  // rank rewards are paid on the spot; what's left to claim lives on the Logbook tabs
  updatePassDot() {
    $('passDot').classList.add('hidden');
    const n = { trophies: claimable(this.save), moves: movesClaimable(this.save), album: albumClaimable(this.save) };
    document.querySelectorAll('[data-logdot]').forEach((d) => { const k = n[d.dataset.logdot] || 0; d.textContent = k; d.classList.toggle('hidden', !k); });
    return 0;
  }

  // a before/after snapshot of everything a reward can give, for the loot summary
  lootSnap() {
    const s = this.save;
    return { coins: s.coins, hover: s.hover, headstart: s.headstart, booster: s.booster, stickers: s.stickers.length, items: (s.passItems || []).slice(), boards: s.boards.slice() };
  }

  // one clear summary of a big claim, instead of a silent jump in the numbers
  showLoot(title, a, extra = []) {
    const b = this.lootSnap(), rows = [];
    const row = (icon, n, label, cls = '') => rows.push(`<div class="lootrow ${cls}" style="animation-delay:${rows.length * 0.07}s">${icon}<div><b>${n}</b><small>${label}</small></div></div>`);
    if (b.coins > a.coins) row('<span class="coin"></span>', '+' + (b.coins - a.coins).toLocaleString(), 'Coins');
    if (b.hover > a.hover) row(`<img src="${this.icons.hover || 'assets/art/pu-hover.webp'}" alt="">`, '+' + (b.hover - a.hover), b.hover - a.hover > 1 ? 'Hover Decks' : 'Hover Deck');
    if (b.headstart > a.headstart) row(`<img src="${this.icons.headstart}" alt="">`, '+' + (b.headstart - a.headstart), b.headstart - a.headstart > 1 ? 'Rail Launches' : 'Rail Launch');
    if (b.booster > a.booster) row(`<img src="${this.icons.booster}" alt="">`, '+' + (b.booster - a.booster), b.booster - a.booster > 1 ? 'Score Boosters' : 'Score Booster');
    if (b.stickers > a.stickers) row(ic('stickers', 28), '+' + (b.stickers - a.stickers), b.stickers - a.stickers > 1 ? 'Stickers' : 'Sticker');
    for (const it of b.items) if (!a.items.includes(it) && it.startsWith('set:')) row(ic('runners', 28), OUTFIT_SETS[it.slice(4)] || it.slice(4), 'Outfits for every runner', 'wide');
    for (const id of b.boards) if (!a.boards.includes(id)) row(ic('star', 28), id === 'signal' ? 'Signal Deck' : id, 'Hover board', 'wide');
    for (const e of extra) row(ic('gift', 28), e, '', 'wide');
    if (!rows.length) return;
    $('lootTitle').textContent = title;
    $('lootRows').innerHTML = rows.join('');
    $('loot').classList.remove('hidden');
    popIn($('loot').querySelector('.card'), { scale: 0.85, y: 10 });
    const ok = $('lootOk');
    ok.onclick = (e) => { e.stopPropagation(); this.audio.play('click'); $('loot').classList.add('hidden'); };
  }

  // the RANK tab: where you are, what every rank pays, and how XP is earned
  _renderPass() {
    const s = this.save, rk = rankOf(rankState(s).xp);
    $('paCoins').textContent = s.coins.toLocaleString();
    this.updatePassDot();
    let html = `<div class="multcard rankcard"><small class="lbl">COURIER RANK</small><b>${rk.rank}<em>/ ${RANK_MAX}</em></b>
      <small class="sub">${rk.max ? 'Top rank. Every run still counts.' : `${rk.into.toLocaleString()} / ${rk.need.toLocaleString()} XP to rank ${rk.rank + 1}`} · score multiplier x${s.level}</small>
      <div class="prog" style="margin-top:10px"><i style="width:${rk.max ? 100 : (rk.into / rk.need) * 100}%"></i></div></div>
      <div class="hint note">Everything you do fills the bar: distance, special moves, style, stickers, missions (+120, a full set +300), daily tasks (+150), Weekly goals (+250), trophies and story chapters. Each rank raises your multiplier (up to x${MULT_MAX}) and pays its reward right away; every fifth rank is a big one.</div>`;
    const from = Math.max(2, rk.rank - 2), to = Math.min(RANK_MAX, Math.max(rk.rank + 8, from + 10));
    for (let r = from; r <= to; r++) {
      const w = rankReward(r), got = r <= rk.rank, big = r % 5 === 0;
      const tail = got ? '<div class="buy got mini">✔</div>' : `<small style="font-weight:800;color:rgba(255,255,255,0.45);white-space:nowrap">${(xpForRank(r) - rankState(s).xp).toLocaleString()} XP</small>`;
      html += `<div class="tier ${got ? 'got' : ''} ${big ? 'big' : ''}"><div class="num">${r}</div><div class="info">${rankRewardLabel(r, s)}${r <= MULT_MAX ? `<small>Multiplier x${r}</small>` : ''}</div>${tail}</div>`;
      void w;
    }
    if (to < RANK_MAX) {
      const bigs = []; for (let r = Math.ceil((to + 1) / 5) * 5; r <= RANK_MAX; r += 5) bigs.push(`<div class="tier big"><div class="num">${r}</div><div class="info">${rankRewardLabel(r, s)}</div><small style="font-weight:800;color:rgba(255,255,255,0.45)">LATER</small></div>`);
      html += `<div class="sectitle">FURTHER UP</div>` + bigs.join('');
    }
    $('passBody').innerHTML = html;
  }

  openMoves() { this.renderMoves(); this.openPanel('moves'); } // (filled before it shows: no blank frames)

  renderMoves() { this.keepScroll('movesBody', () => this._renderMoves()); }

  _renderMoves() {
    const s = this.save;
    $('mvCoins').textContent = s.coins.toLocaleString();
    const rows = MOVES.map((m) => {
      const n = moveCount(s, m.id), tier = moveTier(s, m.id), claimable = moveClaimable(s, m.id);
      const next = TIERS[Math.min(tier, TIERS.length - 1)];
      const claimedTiers = s.moves.claimed[m.id] || 0;
      const stars = TIERS.map((t, i) => `<i class="${i < tier ? 'on' : ''}">★</i>`).join('');
      const pct = tier >= 3 ? 100 : (n / next.n) * 100;
      const nextTier = TIERS[Math.min(claimedTiers, TIERS.length - 1)];
      // the payout belongs to the next star, and says so
      const btn = claimable > 0 ? `<button class="buy" data-mclaim="${m.id}">★${claimedTiers + 1} · +${nextTier.reward}<span class="coin sm"></span></button>`
        : tier >= 3 ? '<div class="buy got">✔</div>' : `<div class="buy no">★${tier + 1} · +${nextTier.reward.toLocaleString()}<span class="coin sm"></span></div>`;
      return `<div class="item ${tier >= 3 ? 'done' : ''}"><div class="mvico" style="background:${m.color}22;--mc:${m.color}">${moveIcon(m, 30)}</div>
        <div class="info"><b>${m.name}</b><small>${m.how}</small><div class="stars">${stars}<em>${n.toLocaleString()}${tier < 3 ? ' / ' + next.n : ''}</em></div><div class="prog"><i style="width:${Math.min(100, pct)}%"></i></div><button class="practice" data-drill="${m.id}">${ic('replay', 13)} PRACTICE${(s.drills && s.drills[m.id]) ? ' · ✔' : ''}</button></div>${btn}</div>`;
    }).join('');
    $('movesBody').innerHTML = `<div class="multcard"><small class="lbl">SPECIAL MOVES</small>
      <div class="mvpills"><span style="--pc:#3ff6ff">${ic('bolt', 16)}<b>Moves</b> build your combo</span><span style="--pc:#ff4df0">${ic('layers', 16)}<b>x${FLOW_AT}</b> combo = FLOW, double coins</span><span style="--pc:#ffd21a">${ic('star', 16)}<b>10 · 50 · 200</b> uses = mastery stars</span></div>
      <small class="sub">A move only counts when it gets you past something; the same move again within 8 seconds pays less.</small></div>` + rows;
    $('movesBody').querySelectorAll('[data-drill]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      this.audio.play('click');
      this.closePanel('moves');
      this.game.start('practice', { drill: b.dataset.drill, intro: false });
    }));
    $('movesBody').querySelectorAll('[data-mclaim]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = b.dataset.mclaim;
      const c = s.moves.claimed[id] || 0;
      if (c >= TIERS.length || moveClaimable(s, id) <= 0) return;
      const r = b.getBoundingClientRect(), before = s.coins;
      s.coins += TIERS[c].reward;
      s.moves.claimed[id] = c + 1;
      this.audio.play('mission');
      writeSave(s);
      this.renderMoves();
      this.coinBurst(r, $('mvCoins'), before, s.coins);
    }));
  }

  openAlbum() { this.renderAlbum(); this.openPanel('album'); } // (filled before it shows: no blank frames)

  renderAlbum() { this.keepScroll('albumBody', () => this._renderAlbum()); }

  _renderAlbum() {
    const s = this.save;
    $('alCoins').textContent = s.coins.toLocaleString();
    const pages = ALBUM_ORDER.map(([id, name, col]) => {
      const done = pageDone(s, id), claimed = !!s.albumClaimed[id];
      const slots = STICKERS[id].map(([em, nm], i) => {
        const got = s.stickers.includes(stickerId(id, i));
        return `<div><div class="slot ${got ? 'got' : ''}" style="--pc:${col}">${got ? stickerFace(id, i, em) : '?'}</div><div class="slotname">${got ? nm : '???'}</div></div>`;
      }).join('');
      const have = [0, 1, 2, 3].filter((i) => s.stickers.includes(stickerId(id, i))).length;
      const btn = claimed ? '<div class="buy got mini">✔</div>' : done ? `<button class="buy mini" data-aclaim="${id}">+${PAGE_REWARD}<span class="coin sm"></span></button>` : `<small style="font-weight:800;color:rgba(255,255,255,0.6)">${have}/4</small>`;
      return `<div class="page" style="border-color:${done ? col : 'var(--line)'}"><h4 style="color:${col}"><img class="pbadge" src="assets/art/badge-${id}.webp" alt=""><span>${name}</span>${btn}</h4><div class="slots">${slots}</div></div>`;
    }).join('');
    $('albumBody').innerHTML = `<div class="multcard"><small class="lbl">STICKER ALBUM</small><b>${s.stickers.length}/${STICKER_TOTAL}</b>
      <small class="sub">Rare stickers hide above grind rails and up on train roofs. Each district has its own page, and a full page pays ${PAGE_REWARD.toLocaleString()} coins.</small></div>` + pages;
    $('albumBody').querySelectorAll('[data-aclaim]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const r = b.getBoundingClientRect(), before = s.coins;
      s.albumClaimed[b.dataset.aclaim] = true;
      s.coins += PAGE_REWARD;
      this.audio.play('mission');
      writeSave(s);
      this.renderAlbum();
      this.coinBurst(r, $('alCoins'), before, s.coins);
    }));
  }

  openProfile() { this.renderProfile(); this.openPanel('profile'); } // (filled before it shows: no blank frames)

  renderProfile() {
    const s = this.save, st = s.stats;
    const cell = (label, v) => `<div class="stat"><em>${label}</em><b>${typeof v === 'number' ? v.toLocaleString() : v}</b></div>`;
    const runs = s.top.length ? s.top.map((r, i) => {
      const ch = CHARACTERS.find((c) => c.id === r.char);
      const d = new Date(r.date);
      return `<div class="run"><div class="rk">${i + 1}</div><div class="sc">${r.score.toLocaleString()}<br><small>${km(r.dist)} · ${r.coins.toLocaleString()} coins · ${ch ? ch.name : ''}</small></div><small>${d.toLocaleDateString()}</small></div>`;
    }).join('') : '<div class="hint">No runs yet. Go set a record!</div>';
    $('profBody').innerHTML = `
      <div class="sectitle">YOUR STATS</div>
      <div class="rows">
        ${cell('BEST SCORE', s.best)}${cell('BEST DISTANCE', km(st.bestDist || 0))}
        ${cell('RUNS', st.runs)}${cell('TOTAL DISTANCE', km(st.totalDist || 0))}
        ${cell('COINS COLLECTED', st.totalCoins)}${cell('MULTIPLIER', 'x' + s.level)}
        ${cell('JUMPS', st.jumps)}${cell('ROLLS', st.rolls)}
        ${cell('AIR TRICKS', st.tricks)}${cell('CLOSE CALLS', st.closeCalls)}
        ${cell('ROOF LANDINGS', st.roofs)}${cell('POWER-UPS', st.powerups)}
        ${cell('SMASHES', st.smashes)}${cell('DATA CRATES', st.mysteries)}
        ${cell('MISSIONS DONE', s.missionsDone)}${cell('SIGNALS', st.words)}
        ${cell('SPECIAL MOVES', st.moves || 0)}${cell('BEST COMBO', 'x' + (st.bestCombo || 0))}
        ${cell('RAIL GRINDED', km(st.grindM || 0))}${cell('FLOW STREAKS', st.flows || 0)}
        ${cell('STICKERS', s.stickers.length + '/' + STICKER_TOTAL)}${cell('GOLD MOVES', MOVES.filter((m) => moveTier(s, m.id) >= 3).length + '/' + MOVES.length)}
        ${cell('NEON STARS', st.stars || 0)}${cell('STEAM VENTS', st.vents || 0)}
        ${cell('HATCHES BURST', st.hatches || 0)}${cell('CREW HIGH FIVES', st.crew || 0)}
        ${cell('ROUTE SIGNAL BARS', totalBars(s) + '/' + MAX_BARS)}${cell('DEEPEST LAYER', s.glitch && s.glitch.deepest ? layerName(s.glitch.deepest) : '—')}
      </div>
      ${st.stars ? `<div class="sectitle">NEON STARS BY DISTRICT</div><div class="rows">${[...DISTRICTS.map((d) => [d.name, (s.starsBy || {})[d.id] || 0]), ['THE LAYERS', (s.starsBy || {}).layers || 0]].map(([n, v]) => cell(n, v)).join('')}</div>` : ''}
      <div class="sectitle">TOP RUNS</div>
      <div class="runs">${runs}</div>`;
  }

  // what a frame cap becomes on this screen (60 on a 90 Hz panel runs at 45)
  capLabel(c) { const hz = this.game.refreshHz; return hz ? Math.round(hz / Math.max(1, Math.round(hz / c))) : c; }

  // phones (and tablets) without a vibration motor don't get a setting that does nothing
  hasVibrator() {
    try { const n = window.NeonNative; return !(n && n.hasVibrator) || !!n.hasVibrator(); } catch (e) { return true; }
  }

  openSettings() { this.renderSettings(); this.openPanel('settings'); } // (filled before it shows: no blank frames)

  // the dropout meter's tally for this session (see Audio.meterTick)
  musicCheck() {
    const A = this.game.audio, D = A && A.dropouts;
    const st = A && A.tracks && A.tracks.store;
    const txt = !D ? 'Music check: starts when the music plays'
      : D.n ? `Music check: ${D.n} cut-out${D.n > 1 ? 's' : ''} this session (longest ${D.longest} ms${D.last ? `, last in ${D.last.song} at ${D.last.at} s` : ''})`
      : 'Music check: no cut-outs this session';
    return `<div class="hint note" id="musicCheck">${txt}${st && st.ahead > 1 ? ` · buffer ×${st.ahead}` : ''} · version ${window.NR_BUILD || '?'}</div>`;
  }

  renderSettings() { this.keepScroll('setBody', () => this._renderSettings()); }

  _renderSettings() {
    const s = this.save.settings;
    const body = $('setBody');
    const row = (k, label) => `<div class="toggle" data-k="${k}">${label}<div class="sw ${s[k] ? 'on' : ''}"></div></div>`;
    const cur = s.quality === 'low' ? 'fast' : s.quality;
    const q = (v, l) => `<button data-q="${v}" class="${cur === v ? 'on' : ''}">${l}</button>`;
    const sens = (v, l) => `<button data-sens="${v}" class="${(s.swipe || 1) === v ? 'on' : ''}">${l}</button>`;
    const vib = s.vibration === false ? 0 : (s.vibeLevel ?? 1);
    const vb = (v, l) => `<button data-vib="${v}" class="${vib === v ? 'on' : ''}">${l}</button>`;
    const seg = (attr, cur, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-${attr}="${v}" class="${cur === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    const slider = (k, label) => `<div class="toggle slider">${label}<input type="range" min="0" max="100" step="5" data-vol="${k}" value="${Math.round((s[k] ?? 1) * 100)}" aria-label="${label}"><b>${Math.round((s[k] ?? 1) * 100)}</b></div>`;
    const cap = s.fpsCap ?? 60;
    body.innerHTML = '<div class="sectitle">SOUND</div>' + slider('musicVol', 'Music') + slider('sfxVol', 'Effects') +
      `<div class="toggle">Coin sound<div class="seg">${['chime', 'soft', 'off'].map((v) => `<button data-coin="${v}" class="${(s.coinSound || 'chime') === v ? 'on' : ''}">${v.toUpperCase()}</button>`).join('')}</div></div>` +
      row('footsteps', 'Footstep sounds') + this.musicCheck() +
      '<div class="sectitle">CONTROLS</div>' +
      `<div class="toggle">Controls${seg('ctl', s.controls || 'swipe', [['swipe', 'SWIPE'], ['tap', 'TAP ZONES']])}</div>` +
      `<div class="hint note">${(s.controls || 'swipe') === 'tap' ? 'Tap the left or right half of the screen to switch lanes, and use the on-screen buttons to jump and roll. Swipes still work too.' : 'Swipe to switch lanes, jump and roll.'}</div>` +
      `<div class="toggle">Swipe sensitivity<div class="seg">${sens(0.75, 'LOW')}${sens(1, 'MED')}${sens(1.4, 'HIGH')}</div></div>` +
      row('doubleTapHover', 'Double-tap for the Hover Deck') + row('lefty', 'Left-handed layout') + row('intro', 'Intro scene before runs') + this.glitchSetting() +
      (this.hasVibrator() ? `<div class="toggle">Vibration<div class="seg">${vb(0, 'OFF')}${vb(0.5, 'LIGHT')}${vb(1, 'NORMAL')}${vb(1.6, 'STRONG')}</div></div>` + (vib > 0 ? row('coinVibe', 'Coin ticks (vibration)') : '') : '') +
      '<div class="sectitle">GRAPHICS AND BATTERY</div>' +
      row('batterySaver', 'Battery saver (30 fps, Fast graphics, no glow)') +
      (s.batterySaver ? '' : `<div class="toggle">Graphics<div class="seg">${q('auto', 'AUTO')}${q('fast', 'FAST')}${q('medium', 'MED')}${q('high', 'HIGH')}${q('ultra', 'ULTRA')}</div></div>
      <div class="toggle">Frame rate${seg('fps', s.batterySaver ? 30 : cap, [[30, String(this.capLabel(30))], [60, String(this.capLabel(60))], [0, 'MAX']])}</div>
      ${this.game.refreshHz ? `<div class="hint note">Your screen runs at ${this.game.refreshHz} Hz. Frame caps snap to a whole fraction of that (${this.capLabel(30)} / ${this.capLabel(60)} fps here), so every frame lasts equally long.</div>` : ''}
      <div class="hint note">Every level has a soft glow; High adds sky reflections and Ultra a richer glow. Auto picks the best level your phone runs smoothly and lowers the resolution a little before it lowers the level. MAX follows your screen (90/120 Hz) and uses the most battery.${this.game.fps ? ` Now: ${this.game.quality}, ${Math.round(this.game.fps)} fps.` : ''}</div>`) +
      `${this.game.minLevel > 0 ? `<button class="btn gold" id="normalMode">LIMITED TO ${['ULTRA', 'HIGH', 'MEDIUM', 'FAST'][this.game.minLevel]} AFTER A CRASH · TRY BETTER GRAPHICS</button>` : ''}` +
      row('shake', 'Screen shake') + row('showFps', 'Show FPS counter') +
      `<div class="hint note">GPU: ${this.game.gpu}</div>` +
      '<div class="sectitle">GAMEPLAY</div>' +
      `<div class="toggle">Language${seg('lang', s.lang || 'auto', [['auto', 'AUTO'], ...Object.entries(LANGS).map(([k, v]) => [k, v.slice(0, 2).toUpperCase() === k.toUpperCase() ? k.toUpperCase() : v])])}</div>` +
      `<div class="toggle">Tempo${seg('tempo', s.tempo === 'classic' ? 'classic' : 'tight', [['tight', 'TIGHT'], ['classic', 'CLASSIC']])}</div>` +
      `<div class="hint note">${s.tempo === 'classic' ? 'Classic: fast, with a long view down the line and plenty of room between obstacles.' : 'Tight: a slower run in a shorter space. A close camera, a short view and obstacles packed close together, so every move counts.'}${this.game.state === 'menu' ? '' : ' <span>Changes from your next run.</span>'}</div>` +
      row('ghost', 'Daily Run ghosts') +
      `<div class="hint note">Race a friend: they tap SHARE GHOST after today's Daily Run and send you the code. Paste it here and their ghost runs beside you (pink) in today's Daily Run.</div>
      <div class="tgrow"><button class="btn ghost" id="ghostImport">RACE A FRIEND</button>${loadGhost(this.game.dailyKey()) ? '<button class="btn ghost" id="ghostMine">SHARE MY GHOST</button>' : ''}</div>
      <div id="ghostBox" class="hidden stack">
        <textarea id="ghostCode" rows="3" spellcheck="false" placeholder="Paste a ghost code (NRG1:...)" class="code"></textarea>
        <button class="btn" id="ghostApply">LOAD GHOST</button>
        <div class="hint" id="ghostMsg"></div>
      </div>` +
      `<div class="toggle" data-tut>Show tutorial again<div class="sw ${this.save.tutorialDone ? '' : 'on'}"></div></div>` +
      '<div class="sectitle">ACCESSIBILITY</div>' + row('colorblind', 'Colour-blind helpers (warning signs on oncoming trains)') + row('reduceMotion', 'Reduce motion (no shake, flashes or camera bob)') + row('bigHud', 'Bigger HUD and text') +
      '<div class="sectitle">ASSIST</div>' +
      `<div class="toggle">Top speed${seg('aspeed', String(s.assistSpeed || 1), [['1', '100%'], ['0.9', '90%'], ['0.8', '80%']])}</div>` +
      row('assistStumble', 'One extra stumble before the drone catches you') + row('assistRevive', 'Longer revive window (10 s)') +
      '<div class="hint note">Assist makes runs more forgiving. The start of a run is as fast as always; only the top speed later on is capped.</div>' +
      `<div class="sectitle">PLAY LOG</div>
      <div class="hint note">The game keeps a small log on this phone of how your runs end and where it stutters (${playlog.summary()}). Nothing is sent anywhere. Copy it to share it when you report a problem.</div>
      <div class="tgrow"><button class="btn ghost" id="logCopy">COPY PLAY LOG</button></div>
      <div class="hint" id="logMsg"></div>` +
      `<div class="sectitle">SAVE TRANSFER</div>
      <div class="hint note">Copy your save code before reinstalling or switching phones, then paste it here to get everything back.</div>
      <div class="tgrow"><button class="btn ghost" id="saveExport">COPY SAVE CODE</button><button class="btn ghost" id="saveImport">LOAD A CODE</button></div>
      <div id="saveBox" class="hidden stack">
        <textarea id="saveCode" rows="4" spellcheck="false" class="code"></textarea>
        <button class="btn hidden" id="saveApply">LOAD THIS SAVE</button>
        <div class="hint" id="saveMsg"></div>
      </div>
      <button class="btn ghost" id="resetBtn" style="margin-top:10px">RESET PROGRESS</button>
      <div class="credits">Neon Rails — an original endless runner.<br>No ads. No tracking. No energy timers. Plays fully offline.<br>
      Controls: swipe (or arrow keys / WASD), or tap zones. Double-tap or H for the Hover Deck.</div>`;
    body.querySelectorAll('[data-vol]').forEach((el) => {
      const k = el.dataset.vol;
      const apply = (final) => {
        const v = Math.max(0, Math.min(1, el.value / 100));
        s[k] = v;
        el.nextElementSibling.textContent = Math.round(v * 100);
        // a slider at 0 is the same as switching that sound off (the pause menu toggles follow it)
        if (k === 'musicVol') { s.music = v > 0; this.audio.music = s.music; }
        else { s.sound = v > 0; this.audio.sound = s.sound; }
        this.audio.setVolumes(s.musicVol ?? 1, s.sfxVol ?? 1);
        if (final) { writeSave(this.save); this.refreshPauseToggles(); if (k === 'sfxVol' && v > 0) this.audio.play('coin'); }
      };
      el.addEventListener('input', () => apply(false));
      el.addEventListener('change', () => apply(true));
      for (const ev of ['pointerdown', 'click']) el.addEventListener(ev, (e) => e.stopPropagation());
    });
    body.querySelectorAll('[data-ctl]').forEach((el) => el.addEventListener('click', (e) => {
      e.stopPropagation();
      s.controls = el.dataset.ctl;
      document.body.classList.toggle('tapzones', s.controls === 'tap');
      writeSave(this.save);
      this.audio.play('click');
      this.renderSettings();
    }));
    body.querySelectorAll('[data-lang]').forEach((el) => el.addEventListener('click', (e) => {
      e.stopPropagation();
      if ((s.lang || 'auto') === el.dataset.lang) return;
      s.lang = el.dataset.lang;
      this.audio.play('click');
      this.game.softReload(); // the page restarts in the new language
    }));
    body.querySelectorAll('[data-tempo]').forEach((el) => el.addEventListener('click', (e) => {
      e.stopPropagation();
      s.tempo = el.dataset.tempo;
      if (this.game.state === 'menu') this.game.applyTempo();
      writeSave(this.save);
      this.audio.play('click');
      this.renderSettings();
    }));
    body.querySelectorAll('[data-aspeed]').forEach((el) => el.addEventListener('click', (e) => {
      e.stopPropagation();
      s.assistSpeed = parseFloat(el.dataset.aspeed) || 1;
      writeSave(this.save);
      this.audio.play('click');
      this.renderSettings();
    }));
    body.querySelectorAll('[data-fps]').forEach((el) => el.addEventListener('click', (e) => {
      e.stopPropagation();
      s.fpsCap = parseInt(el.dataset.fps, 10);
      writeSave(this.save);
      this.audio.play('click');
      this.renderSettings();
    }));
    const gt = body.querySelector('[data-glitch]');
    if (gt) gt.addEventListener('click', (e) => {
      e.stopPropagation();
      if ((this.save.glitch.current || 0) !== 0) { this.audio.play('deny'); return; } // only from the normal world
      s.glitchOff = !s.glitchOff;
      writeSave(this.save);
      this.audio.play('click');
      this.renderSettings();
    });
    body.querySelectorAll('[data-k]').forEach((el) => el.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleSetting(el.dataset.k);
      this.audio.play('click');
      this.renderSettings();
    }));
    body.querySelectorAll('[data-vib]').forEach((el) => el.addEventListener('click', (e) => {
      e.stopPropagation();
      const v = parseFloat(el.dataset.vib);
      s.vibration = v > 0;
      if (v > 0) s.vibeLevel = v;
      writeSave(this.save);
      this.game.vibrate(30); // feel the new strength
      this.audio.play('click');
      this.renderSettings();
    }));
    body.querySelectorAll('[data-coin]').forEach((el) => el.addEventListener('click', (e) => {
      e.stopPropagation();
      s.coinSound = el.dataset.coin;
      this.audio.coinStyle = s.coinSound;
      writeSave(this.save);
      this.audio.play('coin'); // preview
      this.renderSettings();
    }));
    body.querySelectorAll('[data-sens]').forEach((el) => el.addEventListener('click', (e) => {
      e.stopPropagation();
      s.swipe = parseFloat(el.dataset.sens);
      writeSave(this.save);
      this.audio.play('click');
      this.renderSettings();
    }));
    body.querySelectorAll('[data-q]').forEach((el) => el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (el.dataset.q === cur) return;
      this.audio.play('click');
      this.game.requestGfx(el.dataset.q); // reloads with the new level, guarded against crashes
    }));
    body.querySelector('[data-tut]').addEventListener('click', (e) => {
      e.stopPropagation();
      this.save.tutorialDone = !this.save.tutorialDone;
      writeSave(this.save);
      this.renderSettings();
    });
    $('ghostImport').addEventListener('click', (e) => { e.stopPropagation(); $('ghostBox').classList.remove('hidden'); $('ghostCode').focus(); });
    const gm = $('ghostMine');
    if (gm) gm.addEventListener('click', (e) => { e.stopPropagation(); this.shareGhostCode(); });
    $('ghostApply').addEventListener('click', async (e) => {
      e.stopPropagation();
      try {
        const g = await this.importGhostCode($('ghostCode').value);
        $('ghostMsg').textContent = `Loaded: ${(g.name || 'a friend')} scored ${g.score.toLocaleString()}. Start today's Daily Run to race them!`;
        this.audio.play('mission');
      } catch (err) { $('ghostMsg').textContent = String(err.message || err); this.audio.play('deny'); }
    });
    const nm = $('normalMode');
    if (nm) nm.addEventListener('click', (e) => { e.stopPropagation(); this.game.retryBestGfx(); });
    let confirmReset = false;
    $('resetBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      if (!confirmReset) { confirmReset = true; $('resetBtn').textContent = 'TAP AGAIN TO ERASE EVERYTHING'; return; }
      freezeSaves();
      try { localStorage.clear(); } catch (err) { /* ignore */ }
      try { if (window.NeonNative) window.NeonNative.setFlag('save', ''); } catch (err) { /* ignore */ }
      location.reload();
    });
    const box = $('saveBox'), code = $('saveCode'), msg = $('saveMsg'), apply = $('saveApply');
    $('logCopy').addEventListener('click', (e) => {
      e.stopPropagation();
      const D = this.game.audio && this.game.audio.dropouts;
      const mus = D ? ` · music cut-outs ${D.n}${D.n ? ` (longest ${D.longest} ms${D.last ? `, last ${D.last.song} ${D.last.at}s` : ''})` : ''}` : '';
      const text = playlog.asText(window.NR_BUILD || '?', `GPU ${this.game.gpu} · ${this.game.quality} · ${Math.round(this.game.fps || 0)} fps${mus}`);
      let copied = false;
      try { if (window.NeonNative && window.NeonNative.copyText) copied = !!window.NeonNative.copyText(text); } catch (err) { /* ignore */ }
      if (!copied && navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(() => { $('logMsg').textContent = 'Copied. Paste it in the chat.'; }).catch(() => {}); }
      $('logMsg').textContent = copied ? 'Copied. Paste it in the chat.' : 'Copying...';
      this.audio.play('click');
    });
    $('saveExport').addEventListener('click', (e) => {
      e.stopPropagation();
      writeSave(this.save);
      code.value = exportSave(this.save);
      code.readOnly = true;
      box.classList.remove('hidden'); apply.classList.add('hidden');
      code.focus(); code.select();
      let copied = false;
      try { if (window.NeonNative && window.NeonNative.copyText) copied = !!window.NeonNative.copyText(code.value); } catch (err) { /* ignore */ }
      try { if (!copied) copied = document.execCommand('copy'); } catch (err) { /* ignore */ }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code.value).then(() => { msg.textContent = 'Copied! Keep it somewhere safe.'; }).catch(() => {});
      msg.textContent = copied ? 'Copied! Keep it somewhere safe.' : 'Select the code above and copy it.';
      this.audio.play('click');
    });
    $('saveImport').addEventListener('click', (e) => {
      e.stopPropagation();
      code.value = ''; code.readOnly = false;
      box.classList.remove('hidden'); apply.classList.remove('hidden');
      msg.textContent = 'Paste a save code, then tap LOAD. This replaces your current progress.';
      code.focus();
      this.audio.play('click');
    });
    apply.addEventListener('click', (e) => {
      e.stopPropagation();
      try {
        const data = importSave(code.value);
        writeSave(data);
        freezeSaves();
        msg.textContent = 'Loaded! Restarting…';
        this.audio.play('mission');
        setTimeout(() => location.reload(), 600);
      } catch (err) {
        msg.textContent = err.message || 'That code does not work.';
        this.audio.play('deny');
      }
    });
  }

  // performance readout: frame rate, quality level, and where each frame's time goes
  setFps(fps, perf) {
    const el = $('fpsTag');
    if (!fps) return;
    const txt = `${Math.round(fps)} FPS · ${this.game.quality}` + (perf ? ` · logic ${perf.logic.toFixed(1)}ms · draw ${perf.draw.toFixed(1)}ms · ${perf.calls} calls · ${(perf.tris / 1000).toFixed(0)}k tris` : '');
    if (txt !== this._fpsTxt) { this._fpsTxt = txt; el.textContent = txt; }
  }

  // ---------- runners & boards (live 3D preview) ----------
  openChars() {
    this.openPanel('chars');
    this.game.menuView = 'chars';
    this.charTab = 'char'; this.deckEditing = false;
    document.querySelectorAll('#chars .tabs button').forEach((x) => x.classList.toggle('on', x.dataset.ctab === 'char'));
    this.charIdx = Math.max(0, CHARACTERS.findIndex((c) => c.id === this.save.char));
    this.renderChars();
  }

  browse(dir, swiped = false) {
    if (this.deckEditing) return;
    const list = this.charTab === 'char' ? CHARACTERS : BOARDS;
    this.charIdx = (this.charIdx + dir + list.length) % list.length;
    if (swiped) this.audio.play('lane');
    this.renderChars();
    this.game.spinIn(dir);
    const sheet = document.querySelector('#chars .sheet');
    sheet.classList.remove('slide-l', 'slide-r');
    void sheet.offsetWidth;
    sheet.classList.add(dir > 0 ? 'slide-l' : 'slide-r');
  }

  renderChars() {
    const s = this.save;
    $('cCoins').textContent = s.coins.toLocaleString();
    const isChar = this.charTab === 'char';
    const list = isChar ? CHARACTERS : BOARDS;
    const it = list[this.charIdx];
    if (isChar && this.outfitFor !== it.id) { this.outfitFor = it.id; this.outfitIdx = s.outfit[it.id] || 0; }
    const outfits = isChar ? OUTFITS[it.id] || [] : [];
    $('outfitRow').classList.toggle('hidden', !isChar || !s.chars.includes(it.id));
    if (isChar) {
      const hx = (n) => '#' + (n ?? 0).toString(16).padStart(6, '0');
      $('outfitRow').innerHTML = '<span>OUTFIT</span>' + outfits.map((o, i) => {
        const full = { ...it, ...o };
        const owned = i === 0 || s.outfitsOwned.includes(`${it.id}:${i}`) || (o.set && ownsSet(s, o.set));
        return `<button class="swatch2 ${i === this.outfitIdx ? 'on' : ''}" data-outfit="${i}" style="background:conic-gradient(${hx(full.top)} 0 50%, ${hx(full.top2)} 0 75%, ${hx(full.shoes)} 0)">${owned ? '' : `<span class="lk">${ic('lock', 13)}</span>`}</button>`;
      }).join('') + `<small>${outfits[this.outfitIdx] ? outfits[this.outfitIdx].name : ''}</small>`;
      $('outfitRow').querySelectorAll('[data-outfit]').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.outfitIdx = +b.dataset.outfit;
        this.audio.play('click');
        this.renderChars();
      }));
    }
    if (isChar) { this.game.setCharacter(it.id, s.board, this.outfitIdx); this.game.previewDeck = false; }
    else { this.game.setCharacter(s.char, it.id); this.game.previewDeck = true; }
    const owned = isChar ? s.chars.includes(it.id) : s.boards.includes(it.id);
    const curOutfit = isChar ? (OUTFITS[it.id] || [])[this.outfitIdx] : null;
    const outfitOwned = !isChar || this.outfitIdx === 0 || s.outfitsOwned.includes(`${it.id}:${this.outfitIdx}`) || !!(curOutfit && curOutfit.set && ownsSet(s, curOutfit.set));
    const selected = isChar ? s.char === it.id && (s.outfit[it.id] || 0) === this.outfitIdx : s.board === it.id;
    // roster strip: a painted portrait (runners) or deck (boards) per entry; tap to jump to it
    const have = isChar ? s.chars : s.boards;
    $('charDots').className = 'roster' + (isChar ? '' : ' decks');
    $('charDots').innerHTML = list.map((x, i) => `<button class="${i === this.charIdx ? 'on' : ''} ${have.includes(x.id) ? '' : 'lock'}" data-ci="${i}" aria-label="${x.name}"><img src="assets/art/${isChar ? 'portrait' : 'deck'}-${x.id}.webp" alt="" loading="lazy"></button>`).join('');
    $('charDots').querySelectorAll('[data-ci]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (+b.dataset.ci === this.charIdx) return;
      this.charIdx = +b.dataset.ci;
      this.audio.play('click');
      this.renderChars();
    }));
    $('charName').textContent = it.name;
    $('charBio').textContent = isChar ? it.bio : 'Your Hover Deck. Double-tap during a run to ride it for 30s; it also absorbs one crash.';
    $('charPerk').textContent = '★ ' + (isChar ? it.perkText : it.abilityText);
    const ab = isChar ? ABILITIES[it.id] : null;
    $('charAbility').classList.toggle('hidden', !ab);
    if (ab) $('charAbility').innerHTML = `<b style="display:block;color:${ab.color};letter-spacing:0.5px">${ic('bolt', 13)} SIGNATURE · ${ab.name.toUpperCase()}</b>${ab.text}<small style="display:block;opacity:0.75;margin-top:2px">Charges as you run · tap ⚡ when full</small>`;
    const btn = $('charAction');
    btn.className = 'btn' + (selected ? ' ghost' : owned ? '' : ' gold');
    btn.disabled = false;
    if (selected) btn.textContent = 'SELECTED ✔';
    else if (owned && !outfitOwned && curOutfit && curOutfit.set) { btn.className = 'btn ghost'; btn.textContent = `COURIER RANK ${rankOfSet(curOutfit.set)} REWARD`; btn.disabled = true; }
    else if (!owned && !isChar && it.pass) { btn.className = 'btn ghost'; btn.textContent = `RAIL PASS REWARD · TIER ${it.pass}`; btn.disabled = true; }
    else if (owned && !outfitOwned) { btn.className = 'btn gold'; btn.innerHTML = `UNLOCK OUTFIT · ${OUTFIT_COST.toLocaleString()} <span class="coin sm"></span>`; if (s.coins < OUTFIT_COST) btn.disabled = true; }
    else if (owned) btn.textContent = 'SELECT';
    else { btn.innerHTML = `UNLOCK · ${it.cost.toLocaleString()} <span class="coin sm"></span>`; if (s.coins < it.cost) btn.disabled = true; }
    // the board editor: any board you own can be repainted
    const canEdit = !isChar && owned;
    if (!canEdit) this.deckEditing = false;
    $('deckEditBtn').classList.toggle('hidden', !canEdit);
    $('chars').classList.toggle('editing', !!this.deckEditing);
    this.game.deckEdit = !!this.deckEditing;
    $('deckEdit').classList.toggle('hidden', !this.deckEditing);
    if (this.deckEditing) this.renderDeckEdit(it);
  }

  // ---------- board editor ----------
  renderDeckEdit(board) {
    const s = this.save;
    s.deckMods = s.deckMods || {};
    const m = s.deckMods[board.id] || {};
    const tab = this.deckTab || 'color';
    const hx = (n) => '#' + n.toString(16).padStart(6, '0');
    const target = this.deckTarget || 'base';
    const cur = typeof m[target] === 'number' ? m[target] : board[target];
    let body = '';
    if (tab === 'color') {
      body = `<div class="seg">${['base', 'accent', 'glow'].map((k) => `<button data-dtarget="${k}" class="${k === target ? 'on' : ''}"><i style="background:${hx(typeof m[k] === 'number' ? m[k] : board[k])}"></i>${{ base: 'DECK', accent: 'ACCENT', glow: 'GLOW' }[k]}</button>`).join('')}</div>
        <div class="dgrid cols8">${DECK_COLORS.map((c) => `<button class="dsw ${c === cur ? 'on' : ''}" data-dcol="${c}" style="background:${hx(c)}" aria-label="${hx(c)}"></button>`).join('')}</div>
        ${target !== 'glow' && (!m.pattern || m.pattern === 'art') ? '<div class="hint">Changing the deck or accent colour paints over the original artwork.</div>' : ''}`;
    } else if (tab === 'pattern') {
      const curP = m.pattern || 'art';
      body = `<div class="dgrid cols4">${DECK_PATTERNS.map((p) => `<button class="dchip ${p === curP ? 'on' : ''}" data-dpat="${p}">${DECK_PATTERN_NAMES[p]}</button>`).join('')}</div>`;
    } else if (tab === 'sticker') {
      const st = m.stickers || [];
      body = `<div class="dgrid cols6">${DECK_STICKERS.map((k) => { const i = st.indexOf(k); return `<button class="dstk ${i >= 0 ? 'on' : ''}" data-dstk="${k}" aria-label="${k}"><img src="${stickerDataURL(k)}" alt="">${i >= 0 ? `<b>${i + 1}</b>` : ''}</button>`; }).join('')}</div>
        <div class="hint">Pick up to ${MAX_STICKERS}. Tap again to peel one off.</div>`;
    } else {
      const curT = m.trail || 'none';
      body = `<div class="dgrid cols4">${DECK_TRAILS.map((t) => `<button class="dchip ${t === curT ? 'on' : ''}" data-dtrail="${t}">${DECK_TRAIL_NAMES[t]}</button>`).join('')}</div>`;
    }
    $('deckEdit').innerHTML = `<div class="tabs dtabs">${[['color', 'COLOURS'], ['pattern', 'PATTERN'], ['sticker', 'STICKERS'], ['trail', 'TRAIL']].map(([k, n]) => `<button data-dtab="${k}" class="${k === tab ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="dbody">${body}</div>
      <div class="dfoot"><button class="btn ghost" id="deckReset">RESET</button><button class="btn" id="deckDone">DONE ✔</button></div>`;
    const E = $('deckEdit');
    const on = (sel, fn) => E.querySelectorAll(sel).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); this.audio.play('click'); fn(b); }));
    const change = (fn) => {
      const mm = { ...(s.deckMods[board.id] || {}) };
      fn(mm);
      s.deckMods[board.id] = mm;
      writeSave(s);
      this.game.setCharacter(s.char, board.id);
      this.renderDeckEdit(board);
    };
    on('[data-dtab]', (b) => { this.deckTab = b.dataset.dtab; this.renderDeckEdit(board); });
    on('[data-dtarget]', (b) => { this.deckTarget = b.dataset.dtarget; this.renderDeckEdit(board); });
    on('[data-dcol]', (b) => change((mm) => { mm[target] = +b.dataset.dcol; }));
    on('[data-dpat]', (b) => change((mm) => { mm.pattern = b.dataset.dpat; }));
    on('[data-dtrail]', (b) => change((mm) => { mm.trail = b.dataset.dtrail; }));
    on('[data-dstk]', (b) => change((mm) => {
      const st = [...(mm.stickers || [])], k = b.dataset.dstk, i = st.indexOf(k);
      if (i >= 0) st.splice(i, 1); else { if (st.length >= MAX_STICKERS) st.shift(); st.push(k); }
      mm.stickers = st;
    }));
    on('#deckReset', () => { delete s.deckMods[board.id]; writeSave(s); this.game.setCharacter(s.char, board.id); this.renderDeckEdit(board); });
    on('#deckDone', () => { this.deckEditing = false; this.save.stats.decksEdited = Object.keys(s.deckMods).length; writeSave(s); this.renderChars(); });
  }

  // a new runner bursts in: their painted hero pose over a light burst (tap or wait to close)
  heroSplash(it) {
    let el = $('heroSplash');
    if (!el) { el = document.createElement('div'); el.id = 'heroSplash'; document.body.appendChild(el); el.addEventListener('click', () => el.classList.add('hidden')); }
    el.innerHTML = `<div class="burst"></div><img src="assets/art/hero-${it.id}.webp" alt=""><b>${it.name.toUpperCase()}</b><small>UNLOCKED!</small>`;
    el.classList.remove('hidden');
    void el.offsetWidth;
    clearTimeout(this._heroT);
    this._heroT = setTimeout(() => el.classList.add('hidden'), 3200);
  }

  charAction() {
    const s = this.save;
    const isChar = this.charTab === 'char';
    const it = (isChar ? CHARACTERS : BOARDS)[this.charIdx];
    const owned = isChar ? s.chars.includes(it.id) : s.boards.includes(it.id);
    if (!owned && !isChar && it.pass) { this.audio.play('deny'); return; } // earned on the Rail Pass, not sold
    const po = isChar ? (OUTFITS[it.id] || [])[this.outfitIdx] : null;
    if (owned && po && po.set && !ownsSet(s, po.set)) { this.audio.play('deny'); return; }
    if (!owned) {
      if (isChar) this.outfitIdx = 0;
      if (s.coins < it.cost) { this.audio.play('deny'); return; }
      s.coins -= it.cost;
      (isChar ? s.chars : s.boards).push(it.id);
      this.audio.play('buy');
      if (isChar && HEROES.includes(it.id)) this.heroSplash(it);
      else this.toast('UNLOCKED!', it.name);
    }
    if (isChar && this.outfitIdx > 0 && !s.outfitsOwned.includes(`${it.id}:${this.outfitIdx}`) && !(po && po.set)) {
      if (s.coins < OUTFIT_COST) { this.audio.play('deny'); return; }
      s.coins -= OUTFIT_COST;
      s.outfitsOwned.push(`${it.id}:${this.outfitIdx}`);
      this.audio.play('buy');
      this.toast('NEW OUTFIT!', `${it.name}: ${OUTFITS[it.id][this.outfitIdx].name}`);
    }
    if (isChar) { s.char = it.id; s.outfit[it.id] = this.outfitIdx; } else s.board = it.id;
    writeSave(s);
    this.renderChars();
  }

  // ---------- shop ----------
  openShop() { this.renderShop(); this.openPanel('shop'); } // (filled before it shows: no blank frames)

  renderShop() { this.keepScroll('shopBody', () => this._renderShop()); }

  _renderShop() {
    const s = this.save;
    $('sCoins').textContent = s.coins.toLocaleString();
    const body = $('shopBody');
    let html = '';
    if (this.shopTab === 'up') {
      for (const [k, u] of Object.entries(UPGRADES)) {
        if (!on('powers7') && (k === 'x2' || k === 'turbo' || k === 'slowmo')) continue; // (gone in 4.0)
        const lvl = s.upgrades[k] || 0;
        const cost = UPGRADE_COSTS[lvl];
        const pips = UPGRADE_COSTS.map((_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('');
        const btn = cost === undefined ? '<div class="buy sel">MAX</div>'
          : `<button class="buy ${s.coins >= cost ? '' : 'no'}" data-up="${k}">${cost.toLocaleString()}<span class="coin sm"></span></button>`;
        html += `<div class="item"><div class="ico"><img src="${this.icons[k]}"></div>
          <div class="info"><b>${u.name}</b><small>${u.desc} · ${upgradeDuration(s, k).toFixed(1)}s${cost !== undefined ? ` <span class="upnext">→ ${(upgradeDuration(s, k) + u.per).toFixed(1)}s</span>` : ''}</small><div class="pips">${pips}</div></div>${btn}</div>`;
      }
    } else {
      for (const [k, it] of Object.entries(ITEMS)) {
        if (k === 'booster' && !on('booster')) continue;
        html += `<div class="item"><div class="ico"><img src="${this.icons[k]}"></div>
          <div class="info"><b>${it.name}</b><small>${it.desc} You own ${s[k]}.</small></div>
          <button class="buy ${s.coins >= it.cost ? '' : 'no'}" data-item="${k}">${it.cost.toLocaleString()}<span class="coin sm"></span></button></div>`;
      }
      html += `<div class="item"><div class="ico"><img src="${this.icons.hover}"></div>
        <div class="info"><b>Hover Deck ×5</b><small>Bundle deal: save 500 coins.</small></div>
        <button class="buy ${s.coins >= 2500 ? '' : 'no'}" data-item="hover5">2,500<span class="coin sm"></span></button></div>
        <div class="credits">Every coin is earned in-game. There is nothing to buy with real money.</div>`;
    }
    body.innerHTML = html;
    const buy = (cost, fn) => {
      if (s.coins < cost) { this.audio.play('deny'); return; }
      s.coins -= cost;
      fn();
      this.audio.play('buy');
      writeSave(s);
      this.renderShop();
    };
    body.querySelectorAll('[data-up]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const k = b.dataset.up;
      const cost = UPGRADE_COSTS[s.upgrades[k] || 0];
      if (cost !== undefined) buy(cost, () => { s.upgrades[k] = (s.upgrades[k] || 0) + 1; });
    }));
    body.querySelectorAll('[data-item]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const k = b.dataset.item;
      if (k === 'hover5') buy(2500, () => (s.hover += 5));
      else buy(ITEMS[k].cost, () => s[k]++);
    }));
  }

  // Android back button. Returns 'exit' when the app should close.
  back() {
    const g = this.game;
    if (this.visible('shareView')) { $('shareView').classList.add('hidden'); return 'handled'; }
    if (g.photo) { g.photo.close(); return 'handled'; }
    for (const id of PANELS) {
      if (!$(id).classList.contains('hidden')) { this.closePanel(id); return 'handled'; }
    }
    if (!$('revive').classList.contains('hidden')) { this.declineRevive(); return 'handled'; }
    if (!$('results').classList.contains('hidden')) { this.hideAll(); g.quitToMenu(); return 'handled'; }
    if (g.state === 'running' || g.state === 'countdown') { g.pause(); return 'handled'; }
    if (g.state === 'paused') { g.resume(); return 'handled'; }
    return 'exit';
  }
}
