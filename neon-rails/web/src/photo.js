// Photo textures and sky lighting. All CC0, from Poly Haven and ambientCG (see web/assets/CREDITS.md),
// shipped inside the APK under assets/. Loaded once at startup; if anything fails to load the game
// simply keeps its procedural (painted) textures and sky.
import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

export const PHOTO_SETS = ['ballast', 'tiles', 'cobble', 'asphalt', 'snow', 'boardwalk', 'sand', 'concrete', 'wood'];
export const SKIES = ['day', 'sunset', 'night'];

export async function loadPhotos(renderer) {
  const tl = new THREE.TextureLoader();
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const load = (url, srgb) => new Promise((resolve) => {
    tl.load(url, (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = aniso;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      resolve(t);
    }, undefined, () => resolve(null));
  });
  const photo = {};
  await Promise.all(PHOTO_SETS.map(async (k) => {
    const [map, normal, rough] = await Promise.all([load(`assets/tex/${k}_color.webp`, true), load(`assets/tex/${k}_normal.webp`, false), load(`assets/tex/${k}_rough.webp`, false)]);
    if (map && normal && rough) photo[k] = { map, normal, rough };
  }));
  // painted building fronts and shop fronts (assets/art), each with a night map of lit windows
  photo.facades = {};
  photo.shops = {};
  const DIST = ['downtown', 'oldtown', 'harbor', 'neon', 'rooftop', 'frost', 'beach'];
  await Promise.all(DIST.flatMap((d) => [
    ...['a', 'b', 'c'].map(async (v) => {
      const [map, night] = await Promise.all([load(`assets/art/facade-${d}-${v}.webp`, true), load(`assets/art/facade-${d}-${v}-night.webp`, true)]);
      if (map && night) photo.facades[`${d}-${v}`] = { map, night };
    }),
    (async () => {
      const [map, night] = await Promise.all([load(`assets/art/shopfront-${d}.webp`, true), load(`assets/art/shopfront-${d}-night.webp`, true)]);
      if (map && night) photo.shops[d] = { map, night };
    })(),
  ]));
  const rl = new RGBELoader();
  const skies = {};
  await Promise.all(SKIES.map((k) => new Promise((resolve) => {
    rl.load(`assets/sky/${k}.hdr`, (t) => { t.mapping = THREE.EquirectangularReflectionMapping; skies[k] = t; resolve(); }, undefined, () => resolve());
  })));
  photo.skies = skies;
  return photo;
}

// a copy of a set with its own repeat/offset (the image itself is shared)
export function photoSet(set, repeatX, repeatY) {
  const c = (t) => { const x = t.clone(); x.repeat.set(repeatX, repeatY); x.needsUpdate = true; return x; };
  return { map: c(set.map), normal: c(set.normal), rough: c(set.rough) };
}
