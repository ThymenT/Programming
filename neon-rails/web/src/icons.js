// Neon Rails icon set: one family of line icons on a 24px grid (2px strokes, round joins), drawn
// for the game. ic(name) returns inline SVG that takes the text colour, so any icon can be tinted
// with CSS. Used by the menus, the HUD and every screen instead of emoji and text symbols.
const P = {
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  camera: '<path d="M4 8.5h3.2l1.6-2.5h6.4l1.6 2.5H20v10H4z"/><circle cx="12" cy="13.3" r="3.4"/>',
  brush: '<path d="M19.5 4.5l-8.2 8.2M9.8 13.2c-2.2-.4-4 1.1-4 3.3 0 1.5-.8 2.6-2.3 3 3.2 1.3 7.6.4 8.2-2.9.3-1.6-.6-3-1.9-3.4z"/><path d="M13 10l1.5 1.5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  cross: '<path d="M7 7l10 10M17 7L7 17"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 017 0v2.5"/>',
  left: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  right: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  profile: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.9-3.8 3.6-5.8 7-5.8s6.1 2 7 5.8"/>',
  settings: '<path d="M18.74 9.46 L21.37 9.90 L21.37 14.10 L18.74 14.54 L18.56 14.97 L20.11 17.14 L17.14 20.11 L14.97 18.56 L14.54 18.74 L14.10 21.37 L9.90 21.37 L9.46 18.74 L9.03 18.56 L6.86 20.11 L3.89 17.14 L5.44 14.97 L5.26 14.54 L2.63 14.10 L2.63 9.90 L5.26 9.46 L5.44 9.03 L3.89 6.86 L6.86 3.89 L9.03 5.44 L9.46 5.26 L9.90 2.63 L14.10 2.63 L14.54 5.26 L14.97 5.44 L17.14 3.89 L20.11 6.86 L18.56 9.03Z"/><circle cx="12" cy="12" r="3"/>',
  missions: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/>',
  runners: '<circle cx="13" cy="5" r="2.2"/><path d="M10.5 21l2.2-5.2-2.7-2.6 1.4-4.7 3 2.5 3.1.6M12 8.5l-3.6 1.3-1.9 3"/><path d="M12.7 15.8l3.3 1.1 1.2 4.1"/>',
  shop: '<path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 8V6.5a3 3 0 016 0V8"/>',
  moves: '<path d="M3.5 17l5-5 4 4 7.5-7.5"/><path d="M15 8.5h5v5"/>',
  stickers: '<path d="M5 4h14v10l-6 6H5z"/><path d="M13 20v-6h6"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 01-8 0z"/><path d="M8 6H5.5a2.5 2.5 0 002.5 4M16 6h2.5a2.5 2.5 0 01-2.5 4"/><path d="M12 13v4M8.5 20h7"/>',
  daily: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/><path d="M9.5 15l2 2 3.5-3.5"/>',
  weekly: '<path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8L3.6 9.6l5.8-.8z"/>',
  routes: '<path d="M6 20V4.5"/><path d="M6 5h10.5l-2.2 3.5 2.2 3.5H6"/><circle cx="17.5" cy="19" r="1.6" fill="currentColor"/><path d="M6 19.5h4.5c2 0 2-3 4-3h1"/>',
  glitch: '<path d="M4 6h9M15 6h5M4 10h4M10 10h10M4 14h11M17 14h3M4 18h6M12 18h8"/>',
  home: '<path d="M4 11.5L12 5l8 6.5"/><path d="M6.5 10v9.5h11V10"/><path d="M10 19.5V15h4v4.5"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8L3.6 9.6l5.8-.8z" fill="currentColor"/>',
  bolt: '<path d="M13.5 3L5.5 13.5H11L9.5 21l8-10.5H12z" fill="currentColor" stroke-linejoin="round"/>',
  cell: '<rect x="7" y="5" width="10" height="16" rx="2.2"/><path d="M10 3h4"/><path d="M12.6 8.5L10 13h3.6L11 17.5"/>',
  crew: '<circle cx="9" cy="8" r="3"/><circle cx="16.5" cy="9" r="2.4"/><path d="M3.5 19.5c.6-3.3 2.8-5.2 5.5-5.2s4.9 1.9 5.5 5.2"/><path d="M15 14.5c2.6-.6 4.9 1 5.5 4.5"/>',
  coin: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5v9M9.5 9.5h4a1.8 1.8 0 010 3.6h-3a1.8 1.8 0 000 3.6h4"/>',
  distance: '<path d="M4 18l4-12M20 18l-4-12M12 6v2.5M12 11v2.5M12 16v2"/>',
  rank: '<path d="M5 20v-6h4v6M10 20V9h4v11M15 20v-8h4v8"/>',
  best: '<path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8L3.6 9.6l5.8-.8z"/>',
  share: '<circle cx="6.5" cy="12" r="2.5"/><circle cx="17.5" cy="6" r="2.5"/><circle cx="17.5" cy="18" r="2.5"/><path d="M8.7 10.8l6.6-3.6M8.7 13.2l6.6 3.6"/>',
  replay: '<path d="M5 12a7 7 0 107-7H8"/><path d="M10.5 2.5L8 5l2.5 2.5"/>',
  sound: '<path d="M4.5 9.5h3.5L13 5.5v13l-5-4H4.5z"/><path d="M16 9a4 4 0 010 6M18.5 6.5a7.5 7.5 0 010 11"/>',
  music: '<path d="M9 18V6l10-2v12"/><circle cx="6.8" cy="18" r="2.3"/><circle cx="16.8" cy="16" r="2.3"/>',
  emote: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.5c1 1.4 2.2 2 3.5 2s2.5-.6 3.5-2"/><circle cx="9" cy="10" r="1" fill="currentColor"/><circle cx="15" cy="10" r="1" fill="currentColor"/>',
  layers: '<path d="M12 4l8.5 4.5L12 13 3.5 8.5z"/><path d="M3.5 12.5L12 17l8.5-4.5M3.5 16L12 20.5l8.5-4.5"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M3.5 9h17M12 9v11"/><path d="M12 9c-1.5-3.5-5.5-4-5.5-1.5S10 9 12 9zM12 9c1.5-3.5 5.5-4 5.5-1.5S14 9 12 9z"/>',
  flag: '<path d="M6 21V4"/><path d="M6 4.5h11l-2.5 4 2.5 4H6"/>',
  xp: '<path d="M12 3l2.4 6.1 6.1 2.4-6.1 2.4L12 20l-2.4-6.1-6.1-2.4 6.1-2.4z"/>',
};

export function ic(name, size = 22, extra = '') {
  const body = P[name] || P.star;
  return `<svg class="icn ${extra}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

// put icons into static markup: <i data-ic="lock"></i> → the svg
export function hydrateIcons(root = document) {
  root.querySelectorAll('[data-ic]').forEach((el) => {
    if (el.dataset.icDone) return;
    el.innerHTML = ic(el.dataset.ic, +(el.dataset.size || 22)) + el.innerHTML;
    el.dataset.icDone = '1';
  });
}
