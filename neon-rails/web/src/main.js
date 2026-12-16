import * as THREE from 'three';
import { loadSave, writeSave, claimDaily } from './save.js';
import { Audio } from './audio.js';
import { Game } from './game.js';
import { logSession } from './playlog.js';
import { UI } from './ui.js';
import { bindInput } from './input.js';
import { setStageSink, stage } from './diag.js';
import { passState } from './pass.js';
import { setLanguage } from './strings.js';
import { hydrateIcons } from './icons.js';
import { setupStage, viewLeft, viewSize } from './layout.js';

const BUILD = '3.71.0';
window.NR_BUILD = BUILD;

const params = new URLSearchParams(location.search);
const SAFE = params.get('safe') === '1';
const CRASHED = params.get('crash') === '1';
let gpu = 'unknown GPU';

function showError(msg) {
  let el = document.getElementById('err');
  if (!el) { el = document.createElement('div'); el.id = 'err'; document.body.appendChild(el); }
  if (el.textContent.length > 2000) return;
  el.textContent += msg + '\n';
}
window.addEventListener('error', (e) => {
  // the column and the first stack lines pin it down in the minified bundle (one line holds whole modules)
  const st = e.error && e.error.stack ? String(e.error.stack).split('\n').slice(1, 4).map((l) => l.trim().replace(/\(?[a-z]+:\/\/[^ )]*\//g, '(')).join(' | ') : '';
  showError(`${e.message || e} @${(e.filename || '').split('/').pop()}:${e.lineno || ''}:${e.colno || ''} [${gpu}${SAFE ? ', safe' : ''}]${st ? ' ' + st : ''}`);
});
window.addEventListener('unhandledrejection', (e) => showError('Promise: ' + (e.reason && e.reason.message ? e.reason.message : e.reason)));

// Flags that must survive a hard crash. On Android they go to SharedPreferences with a synchronous
// commit (localStorage writes can be lost if the process dies a second later).
const flags = {
  get(k) {
    try { if (window.NeonNative && window.NeonNative.getFlag) return window.NeonNative.getFlag(k) || ''; return localStorage.getItem('nrflag_' + k) || ''; } catch (e) { return ''; }
  },
  set(k, v) {
    try { if (window.NeonNative && window.NeonNative.setFlag) window.NeonNative.setFlag(k, String(v)); else localStorage.setItem('nrflag_' + k, String(v)); } catch (e) { /* ignore */ }
  },
};
const LEVEL_OF = { ultra: 0, high: 1, medium: 2, low: 3, fast: 3 };

const status = (text) => { const el = document.getElementById('loadStatus'); if (el) el.textContent = text; };

function probeGpu() {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    return gl ? String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : 'no WebGL';
  } catch (e) { return 'unknown'; }
}

function bootFailed(err) {
  const box = document.getElementById('loadStatus');
  const detail = `${err && err.message ? err.message : err}\nCrashed during: ${flags.get('crashStage') || 'n/a'}\nBuild: ${BUILD}\nGPU: ${gpu === 'unknown GPU' ? probeGpu() : gpu}\nMode: ${SAFE ? 'safe' : 'normal'}\nUA: ${navigator.userAgent}`;
  if (box) {
    box.innerHTML = '';
    const t = document.createElement('div');
    t.style.cssText = 'max-width:320px;text-align:center;font-weight:700;line-height:1.4';
    t.textContent = 'Neon Rails could not start its graphics.';
    const pre = document.createElement('pre');
    pre.style.cssText = 'max-width:90vw;white-space:pre-wrap;font-size:11px;color:#f9a;background:rgba(0,0,0,.5);padding:8px;border-radius:8px;user-select:text;-webkit-user-select:text';
    pre.textContent = detail;
    const btn = document.createElement('button');
    btn.className = 'btn';
    btn.style.marginTop = '10px';
    btn.textContent = 'TRY AGAIN';
    btn.onclick = () => location.replace('index.html?safe=1');
    box.append(t, pre, btn);
  }
  console.error(err);
}

async function boot() {
  const save = loadSave();
  logSession();
  const audio = new Audio();
  audio.sound = save.settings.sound;
  audio.music = save.settings.music;
  audio.musicVol = save.settings.musicVol ?? 1;
  audio.sfxVol = save.settings.sfxVol ?? 1;
  audio.coinStyle = save.settings.coinSound || 'chime';

  const native = {
    vibrate(ms) {
      try {
        if (window.NeonNative && window.NeonNative.vibrate) window.NeonNative.vibrate(ms);
        else if (navigator.vibrate) navigator.vibrate(ms);
      } catch (e) { /* ignore */ }
    },
    // the lightest possible tick (coins); browsers can only do a 1 ms pulse
    tick(scale) {
      try {
        if (window.NeonNative && window.NeonNative.tick) window.NeonNative.tick(scale);
        else if (navigator.vibrate) navigator.vibrate(1);
      } catch (e) { /* ignore */ }
    },
    // [ms, strength 0-255, ms, strength, ...]: a rumble that can hit harder than a click
    waveform(steps) {
      try {
        if (window.NeonNative && window.NeonNative.waveform) window.NeonNative.waveform(steps.join(','));
        else if (navigator.vibrate) {
          const on = [];
          for (let i = 0; i < steps.length; i += 2) {
            const loud = steps[i + 1] > 40;
            if (on.length % 2 === (loud ? 1 : 0)) on.push(0);
            on.push(steps[i]);
          }
          navigator.vibrate(on);
        }
      } catch (e) { /* ignore */ }
    },
  };

  // ---- crash-safe graphics level ----
  if (flags.get('build') !== BUILD) {
    // new version: forget crash history from older builds so the fixes get a fair try
    flags.set('minLevel', 0); flags.set('booting', '0'); flags.set('build', BUILD);
    save.settings.autoCap = 0;
  }
  let minLevel = parseInt(flags.get('minLevel') || '0', 10) || 0;
  let crashedAt = -1;
  if (flags.get('booting') === '1') {
    // the last launch (or graphics change) never reported healthy: it crashed at bootLevel
    crashedAt = parseInt(flags.get('bootLevel') || '1', 10);
    flags.set('crashStage', flags.get('stage') || 'unknown');
    minLevel = Math.min(3, Math.max(minLevel, crashedAt + 1));
    flags.set('minLevel', minLevel);
  }
  if (SAFE) minLevel = 3;
  if (crashedAt >= 3) {
    // even the lightest level crashed: don't touch WebGL again, show what we know instead
    flags.set('booting', '0');
    throw Object.assign(new Error('The graphics driver crashed even on the lightest settings.'), { fatal: true });
  }
  const st = save.settings;
  if (typeof st.autoLevel === 'string') st.autoLevel = LEVEL_OF[st.autoLevel] ?? 1;
  if (typeof st.autoCap === 'string') st.autoCap = LEVEL_OF[st.autoCap] ?? 0;
  let level = st.quality === 'auto' ? (st.autoLevel ?? 2) : (LEVEL_OF[st.quality] ?? 1);
  if (st.batterySaver) level = 3; // battery saver: the Fast level, 30 fps (game.fpsCap)
  level = Math.max(level, minLevel);
  flags.set('bootLevel', level);
  flags.set('booting', '1');
  setStageSink((name) => flags.set('stage', name));
  stage('webgl-context');

  setLanguage(save.settings.lang || 'auto', navigator.language); // Settings › Language, or the phone's language
  hydrateIcons(); // the icon set into the static markup (after the strings, which replace text)
  setupStage(); // a centred 9:16 column on tablets and Chromebooks
  const canvas = document.getElementById('c');
  const ui = new UI(save, audio);
  status('Starting graphics…');
  const game = new Game({ canvas, ui, save, audio, native, level, minLevel });
  let healthyTimer = 0;
  const markHealthyLater = () => {
    clearTimeout(healthyTimer);
    healthyTimer = setTimeout(function check() {
      if ((game.frames || 0) < 60) { healthyTimer = setTimeout(check, 1000); return; }
      flags.set('booting', '0');
    }, 6000);
  };
  game.arm = (lvl) => { flags.set('bootLevel', lvl); flags.set('booting', '1'); markHealthyLater(); };
  game.flags = flags;
  game.crashedAt = crashedAt;
  game.requestGfx = (setting) => {
    save.settings.quality = setting;
    save.settings.qualityManual = setting !== 'auto'; // otherwise the old-save migration turns HIGH back into AUTO
    if (setting !== 'auto') { flags.set('minLevel', 0); }
    writeSave(save);
    flags.set('booting', '0'); // an intentional reload is not a crash
    location.replace('index.html');
  };
  game.softReload = () => { writeSave(save, true); flags.set('booting', '0'); location.replace('index.html'); };
  game.retryBestGfx = () => {
    flags.set('minLevel', 0);
    save.settings.autoCap = 0;
    save.settings.autoLevel = 1;
    save.settings.quality = 'auto';
    writeSave(save);
    flags.set('booting', '0');
    location.replace('index.html');
  };
  gpu = game.gpu;
  window.__game = game; window.__THREE = THREE; // handy for debugging
  await game.init(status);
  ui.bind(game);
  markHealthyLater();

  bindInput(window, (a, ctx = {}) => {
    audio.unlock();
    if (a === 'pause') {
      if (game.state === 'paused') game.resume(); else game.pause();
      return;
    }
    const playing = game.state === 'running' || game.state === 'countdown';
    if (!playing) {
      // menus: swipes navigate, taps on empty space start a run from the home screen
      if (ctx.el && ctx.el.closest && ctx.el.closest('textarea, input')) return; // selecting text, not swiping
      if (ui.swipe(a, ctx)) return;
      if (ctx.onButton || ui.overlayOpen()) return;
    } else if (ctx.onButton && (a === 'tap' || a === 'hover')) return;
    // tap-zone controls: tap the left or right half of the screen to switch lanes
    if (a === 'tap' && playing && save.settings.controls === 'tap' && typeof ctx.x === 'number') a = ctx.x < viewLeft() + viewSize()[0] / 2 ? 'left' : 'right';
    game.input(a);
  }, (el) => ui.isButton(el), () => save.settings.swipe || 1,
  () => ({ doubleTap: save.settings.doubleTapHover !== false, tapZones: save.settings.controls === 'tap' }));
  document.body.classList.toggle('lefty', !!save.settings.lefty);
  document.body.classList.toggle('tapzones', save.settings.controls === 'tap');
  // reduced motion follows the phone's own setting until the player chooses otherwise
  if (save.settings.reduceMotion === null) { try { save.settings.reduceMotion = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { save.settings.reduceMotion = false; } }
  ui.applyA11y();

  window.addEventListener('pointerdown', () => audio.unlock(), { capture: true });
  // In the app, sound may start without a touch first (the WebView allows it): the menu song plays
  // straight away on a cold start. In a browser it waits for the first touch.
  if (window.NeonNative) audio.unlock();

  // A graceful pause or close means we did not crash; a GPU crash never reaches these handlers.
  const persist = () => { writeSave(save, true); flags.set('booting', '0'); };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { game.pause(); audio.suspend(); persist(); } else audio.resume();
  });
  window.addEventListener('pagehide', persist);

  // Hooks called by the Android wrapper
  window.onNativeBack = () => ui.back();
  window.onNativePause = () => { game.pause(); game.parkRun(); audio.suspend(); persist(); };
  window.onNativeResume = () => { audio.resume(); game.unparkRun(); };

  // If the GPU drops the context, come back in safe mode instead of looping.
  // Android can drop the GL context while the app is in the background. Pause, wait for it to
  // come back (three.js re-uploads everything itself) and carry on with the same run. Only if it
  // doesn't return within 3s do we reload; only repeated losses count as a graphics crash.
  let ctxTimer = 0;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    game.pause();
    game.contextLost = true;
    persist();
    game.parkRun(); // if this ends in a reload, the run still counts
    persist();
    armCtxTimer();
  });
  // The 3s grace only runs while the game is on screen: Chrome restores a context lost in the
  // background when the page becomes visible again, so a timer firing there would reload for nothing.
  function armCtxTimer() {
    clearTimeout(ctxTimer); ctxTimer = 0;
    if (!game.contextLost || document.visibilityState !== 'visible') return;
    ctxTimer = setTimeout(() => {
      if (!game.contextLost) return;
      const now = Date.now(), last = parseInt(flags.get('ctxLostAt') || '0', 10);
      flags.set('ctxLostAt', now);
      game.parkRun();
      persist();
      location.replace(now - last < 120000 ? 'index.html?safe=1&crash=1' : 'index.html');
    }, 3000);
  }
  document.addEventListener('visibilitychange', armCtxTimer);
  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(ctxTimer);
    game.contextLost = false;
    game.unparkRun();
    game.applyLevel(game.level); // re-applies sizes, shadow maps and composer targets
  });

  // keep the splash up until the home camera has settled and a few frames are drawn, so the
  // city never flashes in mid-move behind it; then fade it out
  ui.holdSplash = true;
  ui.showMenu();
  {
    const cam = game.camera.position, last = cam.clone();
    let still = 0, frames = 0;
    const t0 = performance.now();
    const check = () => {
      frames++;
      still = cam.distanceTo(last) < 0.004 ? still + 1 : 0;
      last.copy(cam);
      if ((frames >= 8 && still >= 5) || performance.now() - t0 > 1800 || game.state !== 'menu') {
        ui.holdSplash = false;
        const el = document.getElementById('loading');
        el.classList.add('fade');
        setTimeout(() => { el.classList.add('hidden'); el.classList.remove('fade'); }, 380);
      } else requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  }
  const settled = game.settlePendingRun();
  passState(save); // a new month: last season's unclaimed tiers are granted here
  if (save.passRollover) {
    const pr = save.passRollover;
    delete save.passRollover;
    writeSave(save);
    setTimeout(() => ui.toast(pr.season === 'Rail Pass' ? 'RAIL PASS → COURIER RANK' : `${pr.season.toUpperCase()} SEASON ENDED`, `Your ${pr.items.length} unclaimed reward${pr.items.length > 1 ? 's were' : ' was'} added: ${pr.items.slice(0, 3).join(', ')}${pr.items.length > 3 ? '…' : ''}`, 'level'), 1300);
  }
  if (save.refund4) { // 4.0: three power-ups and the Score Booster left; what they cost came back
    const n = save.refund4; delete save.refund4; writeSave(save);
    setTimeout(() => ui.toast('POWER-UPS SIMPLIFIED', `Score x2, Turbo and Slow-Mo left the track (Byte and Mika still have them). +${n.toLocaleString()} coins back for upgrades and Boosters.`, 'level'), 1700);
  }
  if (settled) setTimeout(() => ui.toast('LAST RUN SAVED', `${settled.bySystem ? 'The app was closed mid-run. ' : ''}${settled.score.toLocaleString()} points and ${settled.dist.toLocaleString()}m counted${settled.isBest ? ' · NEW BEST!' : ''}`, 'level'), 900);
  if (crashedAt >= 0 || CRASHED) {
    setTimeout(() => ui.toast('GRAPHICS ADJUSTED', `Your phone crashed on ${['Ultra', 'High', 'Medium', 'Fast'][Math.max(0, crashedAt)]} graphics, so we switched to ${game.quality}.`, 'level'), 700);
  }
  const daily = claimDaily(save);
  if (daily) {
    setTimeout(() => {
      ui.toast(`DAY ${daily.day} BONUS`, `+${daily.coins} coins${daily.hover ? ' and a Hover Deck' : ''} — come back tomorrow!`, 'level');
      if (game.state === 'menu' && game.menuView === 'home' && !document.querySelector('.panel:not(.hidden)')) ui.showMenu();
    }, 1400);
  }
}

// Let the loading screen paint before the heavy work starts.
requestAnimationFrame(() => setTimeout(() => {
  boot().catch((err) => {
    if (err && err.fatal) { bootFailed(err); return; }
    if (!SAFE) {
      // one automatic retry with the lightest settings
      try { sessionStorage.setItem('nr_boot_error', String(err && err.message)); } catch (e) { /* ignore */ }
      location.replace('index.html?safe=1&crash=1');
    } else bootFailed(err);
  });
}, 30));
