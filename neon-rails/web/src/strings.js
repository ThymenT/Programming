// Translations. Two layers:
//  - STRINGS: keyed text for index.html (every element carries a data-i18n key).
//  - Phrase dictionaries (lang/*.js): English text exactly as the game shows it, mapped to the
//    translation, with `{}` for parts that vary. A DOM translator applies them to every piece of
//    text the UI writes (menus, toasts, missions, results...), so a new language is purely data:
//    add lang/xx.js and list it in LANGS. tr() translates a string directly (canvas text etc).
export const STRINGS = {
  en: {
    coin_frenzy_coins_x2: "COIN FRENZY · COINS x2",
    flow_coins_x2: "FLOW · COINS x2",
    skip_tutorial: "SKIP TUTORIAL",
    tap_to_skip: "TAP TO SKIP",
    boss_hint: "Dodge to overheat it · run through power cells",
    glitch_mode: "▼ GLITCH ▲",
    multi: "MULTI",
    best: "BEST",
    rail_pass: "RAIL PASS",
    daily_run: "◆ DAILY RUN",
    same_course_for_everyone_today: "Same course for everyone today",
    weekly: "★ WEEKLY",
    rule_twist_of_the_week: "Rule twist of the week",
    swipe_to_run_to_switch_runner: "Swipe ↑ to run · ← → to switch runner",
    runners: "RUNNERS",
    boards: "BOARDS",
    selected: "SELECTED",
    swipe_to_browse_to_close: "SWIPE ← → TO BROWSE · ↓ TO CLOSE",
    paused: "PAUSED",
    resume: "RESUME",
    sound: "SOUND",
    music: "MUSIC",
    restart_run: "RESTART RUN",
    photo_mode: "PHOTO MODE", photo: "PHOTO", photo_hint: "DRAG TO TURN · PINCH TO ZOOM", zoom: "ZOOM", tilt: "TILT", face: "FACE", filter: "FILTER",
    quit_run: "QUIT RUN",
    crashed: "CAUGHT!",
    no_thanks: "NO THANKS",
    run_over: "RUN OVER",
    new_best: "NEW BEST!",
    coins: "COINS",
    distance: "DISTANCE",
    rank: "RANK",
    run_again: "RUN AGAIN",
    shop: "SHOP",
    share: "SHARE",
    home: "HOME",
    save: "SAVE",
    close: "CLOSE",
    power_ups: "POWER-UPS",
    items: "ITEMS",
    missions: "MISSIONS",
    moves: "MOVES",
    stickers: "STICKERS",
    trophies: "TROPHIES",
    profile: "PROFILE",
    settings: "SETTINGS",
    loading: "Loading…",
  },
};

import nl from './lang/nl.js';

export const LANGS = { en: 'English', nl: 'Nederlands' };
const DICTS = { nl };
let lang = 'en';
let exact = null, patterns = [];
const cache = new Map();

function compile(dict) {
  exact = new Map(); patterns = [];
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const [en, to] of Object.entries(dict)) {
    if (!en.includes('{}')) { exact.set(en, to); continue; }
    const parts = en.split('{}');
    patterns.push({ re: new RegExp('^' + parts.map(esc).join('(.+?)') + '$'), to, lit: parts.join('').length });
  }
  patterns.sort((a, b) => b.lit - a.lit); // most specific first
}

// translate one string (null when there's no translation)
export function translate(text) {
  if (!exact) return null;
  if (cache.has(text)) return cache.get(text);
  let out = exact.has(text) ? exact.get(text) : null;
  if (out === null) {
    for (const p of patterns) {
      const m = text.match(p.re);
      if (!m) continue;
      let i = 1;
      // the varying parts can themselves be translatable (a district name inside "NEXT · {}")
      out = p.to.replace(/\{\}/g, () => { const part = m[i++]; return (exact.get(part) ?? translate(part)) ?? part; });
      break;
    }
  }
  if (cache.size > 4000) cache.clear();
  cache.set(text, out);
  return out;
}
export const tr = (text) => translate(text) ?? text;

// keep every text node in the page translated as the UI writes it
const mine = new WeakMap();
function translateNode(n) {
  const v = n.nodeValue;
  if (!v || mine.get(n) === v || !/[A-Za-z]{2}/.test(v)) return;
  const t = v.trim();
  const out = translate(t);
  if (out === null || out === t) return;
  const nv = v.replace(t, out);
  mine.set(n, nv);
  n.nodeValue = nv;
}
function walk(node) {
  if (node.nodeType === 3) { translateNode(node); return; }
  if (node.nodeType !== 1 || node.tagName === 'SCRIPT' || node.tagName === 'STYLE' || node.tagName === 'TEXTAREA') return;
  for (let c = node.firstChild; c; c = c.nextSibling) walk(c);
}
function startDomTranslation() {
  walk(document.body);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') translateNode(m.target);
      else for (const n of m.addedNodes) walk(n);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true });
}

// One number style everywhere, following the game's language rather than the phone's region (a
// Dutch phone used to show 65.960 coins next to 0.5 km): every plain n.toLocaleString() in the game
// goes through the language's locale. km(m) writes distances the same way everywhere.
const LOCALES = { en: 'en-US', nl: 'nl-NL' };
const nativeNum = Number.prototype.toLocaleString;
// eslint-disable-next-line no-extend-native
Number.prototype.toLocaleString = function (loc, opt) { return nativeNum.call(this, loc ?? LOCALES[lang] ?? 'en-US', opt); };
export const km = (m) => (m < 1000 ? `${Math.round(m).toLocaleString()}m` : `${(m / 1000).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`);

// 'auto' follows the phone's language
export function setLanguage(code, fallback = 'en') {
  let c = String(code || 'auto').toLowerCase().split('-')[0];
  if (c === 'auto') c = String(fallback || 'en').toLowerCase().split('-')[0];
  lang = LANGS[c] ? c : 'en';
  document.documentElement.lang = lang;
  if (lang === 'en') return lang; // the game is written in English already
  const table = STRINGS[lang];
  if (table) for (const el of document.querySelectorAll('[data-i18n]')) { const v = table[el.dataset.i18n]; if (v) el.textContent = v; }
  compile(DICTS[lang] || {});
  startDomTranslation();
  return lang;
}
export const currentLanguage = () => lang;

// t('key', { n: 3 }) looks the key up in the current language, falling back to English,
// and fills {n}-style placeholders
export function t(key, vars) {
  const raw = (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.en[key] || key;
  return vars ? raw.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : raw;
}
