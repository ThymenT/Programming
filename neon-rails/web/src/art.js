// Painted art (assets/art/*.webp): a small cache of <img> elements so canvas code that runs
// synchronously (share card, textures) can draw them once loaded, and fall back until then.
const cache = new Map();

export function artImg(name) {
  let im = cache.get(name);
  if (!im) {
    im = new Image();
    im.decoding = 'async';
    im.src = `assets/art/${name}.webp`;
    cache.set(name, im);
  }
  return im;
}

export const artReady = (im) => !!(im && im.complete && im.naturalWidth > 0);

// call fn once the image has loaded (right away if it already has)
export function onArt(name, fn) {
  const im = artImg(name);
  if (artReady(im)) fn(im);
  else im.addEventListener('load', () => fn(im), { once: true });
  return im;
}
