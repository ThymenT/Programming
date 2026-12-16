// Tablets and Chromebooks: on a window wider than a phone, the game stays a centred 9:16 column
// (the layout it is designed for) and the sides show a soft, blurred copy of the scene instead of
// stretched menus or black bars.
const ASPECT = 9 / 16;
const WIDE_AT = 0.66; // windows wider than this (width / height) get the column
let backdrop = null, bctx = null, wide = false;

export function setupStage() {
  const stage = document.createElement('div');
  stage.id = 'stage';
  for (const n of [...document.body.childNodes]) if (n.nodeName !== 'SCRIPT') stage.appendChild(n);
  backdrop = document.createElement('canvas');
  backdrop.id = 'backdrop';
  backdrop.width = 36; backdrop.height = 64;
  bctx = backdrop.getContext('2d');
  document.body.prepend(stage);
  document.body.prepend(backdrop);
  const apply = () => {
    wide = window.innerWidth / Math.max(1, window.innerHeight) > WIDE_AT;
    document.body.classList.toggle('wide', wide);
  };
  apply();
  window.addEventListener('resize', apply);
}

// the size of the game's view, and where it starts on screen
export function viewSize() { return wide ? [Math.round(window.innerHeight * ASPECT), window.innerHeight] : [window.innerWidth, window.innerHeight]; }
export function viewLeft() { return wide ? (window.innerWidth - viewSize()[0]) / 2 : 0; }

// copy a tiny version of the frame just drawn into the blurred side panels (call right after rendering)
export function paintBackdrop(src) {
  if (!wide || !bctx) return;
  try { bctx.drawImage(src, 0, 0, backdrop.width, backdrop.height); } catch (e) { /* not ready */ }
}
