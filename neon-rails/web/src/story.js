// STORY: three chapters per runner. Each chapter is a route (routes.js) with a hand-picked district,
// objectives and a bit of story before and after; the last chapter of every story ends in a fight
// with the Warden. Chapter ids: `s-<runner>-<n>`. You play a story with its own runner, so a story
// opens once you own that runner; each chapter opens the next.
import { DISTRICTS } from './city.js';

const D = (id) => DISTRICTS.findIndex((d) => d.id === id);

export const STORIES = {
  zip: [
    { title: 'First Drop', at: 'downtown', len: 700, objs: [['coins', 120], ['close', 2], ['rushes', 1]],
      intro: 'A parcel with no sender lands on Zip\'s desk. Deliver it across town before the drone network logs the scan.',
      outro: 'Delivered. But the parcel was humming, and the address on it has changed.' },
    { title: 'Signal Trace', at: 'neon', len: 900, objs: [['stars', 1], ['tricks', 4], ['coins', 160]],
      intro: 'The parcel is sending a signal. Zip follows it through the Neon Market, visor on full zoom.',
      outro: 'The signal points to the Foundry, where nobody delivers anything.' },
    { title: 'Special Delivery', at: 'foundry', len: 1500, boss: true, objs: [['boss', 1], ['coins', 200], ['close', 3]],
      intro: 'The parcel is a key to the Warden\'s control room. The Warden knows. Never late, Zip. Not today either.',
      outro: 'The Warden is down and the parcel is home. Somewhere, a courier gets a five-star rating.' },
  ],
  kiko: [
    { title: 'Board Meeting', at: 'oldtown', len: 700, objs: [['tricks', 5], ['grind', 20], ['coins', 110]],
      intro: 'Kiko\'s crew needs one perfect line on camera for their skate video. One take. Probably.',
      outro: 'Take one: perfect. Except the camera was off. Again.' },
    { title: 'Rail Days', at: 'harbor', len: 900, objs: [['grind', 40], ['roofs', 2], ['coins', 150]],
      intro: 'The harbor rails are long, rusty and absolutely made for grinding. The crew is filming this time. Really.',
      outro: 'The clip goes viral. So does the drone that photobombed it.' },
    { title: 'The Big Line', at: 'rooftop', len: 1500, boss: true, objs: [['boss', 1], ['tricks', 6], ['coins', 180]],
      intro: 'The Warden wants the footage deleted. Kiko wants one more trick. Guess who wins.',
      outro: 'Kiko lands everything. Eventually. Today it was the first time.' },
  ],
  nova: [
    { title: 'Rooftop Warmup', at: 'rooftop', len: 700, objs: [['roofs', 3], ['vents', 1], ['coins', 110]],
      intro: 'Nova warms up the way other people stretch: by jumping between train roofs.',
      outro: 'Warmed up. Barely sweating. The pink hair is still perfect.' },
    { title: 'Freezing Point', at: 'frost', len: 900, objs: [['close', 3], ['hatches', 1], ['coins', 150]],
      intro: 'A parkour challenge on the Frost Line: ice on every rail, and a crowd watching from the platform.',
      outro: 'Zero slips. The crowd starts chanting her name, and the drones take note.' },
    { title: 'No Fear', at: 'neon', len: 1500, boss: true, objs: [['boss', 1], ['clean', 1], ['coins', 180]],
      intro: 'The Warden calls Nova out in front of the whole Neon Market. Zero fear means zero fear.',
      outro: 'Nova bows to the market. The Warden limps off to recharge its pride.' },
  ],
  rex: [
    { title: 'Loud & Clear', at: 'neon', len: 700, objs: [['rushes', 2], ['close', 3], ['coins', 110]],
      intro: 'Rex has new sneakers and a new playlist. Both are loud. The whole market will hear him coming.',
      outro: 'Heard from three blocks away. Exactly as planned.' },
    { title: 'Scarf Chase', at: 'beach', len: 900, objs: [['vents', 2], ['coins', 160], ['tricks', 3]],
      intro: 'A sea breeze steals Rex\'s scarf. Nobody steals Rex\'s scarf.',
      outro: 'Scarf recovered, a little sandy. Rex insists it looks better that way.' },
    { title: 'Encore', at: 'downtown', len: 1500, boss: true, objs: [['boss', 1], ['coins', 200], ['rushes', 2]],
      intro: 'A noise complaint was filed. By the Warden. Rex responds the only way he knows: louder.',
      outro: 'The Warden withdraws its complaint. Encore!' },
  ],
  juno: [
    { title: 'Shortcut', at: 'oldtown', len: 700, objs: [['hatches', 1], ['crew', 1], ['coins', 110]],
      intro: 'Juno has found a shortcut through Old Town that isn\'t on any map. Except hers.',
      outro: 'Four minutes saved. Juno writes it down in the map with a little star.' },
    { title: 'Lost Line', at: 'harbor', len: 900, objs: [['stars', 1], ['vents', 1], ['coins', 150]],
      intro: 'An old map shows a rail line by the harbor that should not exist. Juno has to see it.',
      outro: 'It exists. And it leads somewhere the drones do not want her to go.' },
    { title: 'The Map Edge', at: 'foundry', len: 1500, boss: true, objs: [['boss', 1], ['stars', 1], ['coins', 180]],
      intro: 'At the edge of every map is the Foundry, and in the Foundry waits the Warden.',
      outro: 'Juno draws a new line on the map. It goes right past a very tired Warden.' },
  ],
  byte: [
    { title: 'Reboot', at: 'foundry', len: 700, objs: [['rushes', 2], ['coins', 120], ['close', 2]],
      intro: 'Maintenance unit B-7E boots up in the Foundry and decides it would rather run. Hello, world.',
      outro: 'Byte has a name now. It chose it itself.' },
    { title: 'Firmware Free', at: 'downtown', len: 900, objs: [['close', 3], ['tricks', 3], ['coins', 150]],
      intro: 'The network is pushing an update to bring Byte back in line. Byte has other plans.',
      outro: 'Update declined. Reason: having fun.' },
    { title: 'Rogue Protocol', at: 'frost', len: 1500, boss: true, objs: [['boss', 1], ['hatches', 1], ['coins', 180]],
      intro: 'The Warden is sent to collect its rogue colleague. Byte\'s screen shows one emotion: game on.',
      outro: 'Two machines, one winner. Byte saves a copy of the battle as its favourite memory.' },
  ],
  mika: [
    { title: 'Fresh Powder', at: 'frost', len: 700, objs: [['grind', 30], ['tricks', 4], ['coins', 110]],
      intro: 'First snow on the Frost Line. Mika treats the rails like a fresh halfpipe.',
      outro: 'Perfect lines in the snow. Too bad the next train erases them.' },
    { title: 'Summer Shred', at: 'beach', len: 900, objs: [['roofs', 3], ['grind', 30], ['coins', 150]],
      intro: 'No snow at the boardwalk. Mika shreds anyway: train roofs are just flat mountains.',
      outro: 'A tourist asks where the snow is. Mika points at the next district and grins.' },
    { title: 'Halfpipe City', at: 'rooftop', len: 1500, boss: true, objs: [['boss', 1], ['grind', 40], ['coins', 180]],
      intro: 'The whole Rooftop Line is one big halfpipe, and the Warden is in the way.',
      outro: 'Mika lands the run of the season. The Warden spins out like a bad landing.' },
  ],
  pip: [
    { title: 'Fox Trot', at: 'oldtown', len: 700, objs: [['crew', 1], ['coins', 120], ['tricks', 3]],
      intro: 'Pip wears the fox hood everywhere. Today, a real fox follows Pip around Old Town.',
      outro: 'The fox and Pip are friends now. Nobody asks.' },
    { title: 'Night Prowl', at: 'neon', len: 900, objs: [['stars', 1], ['close', 2], ['coins', 150]],
      intro: 'At night Pip prowls the Neon Market, collecting the shiny stars that fell from the signs.',
      outro: 'A pocket full of stars. The fox gets one too.' },
    { title: 'Den Secret', at: 'harbor', len: 1500, boss: true, objs: [['boss', 1], ['clean', 1], ['coins', 180]],
      intro: 'The fox\'s den is under the harbor tracks, and the Warden wants to pave it over.',
      outro: 'The den is safe. The Warden learned that foxes always have two exits.' },
  ],
};

export const storyId = (runner, n) => `s-${runner}-${n}`;

// a chapter as a route spec (same shape as routes.js routeSpec)
export function storySpec(id) {
  const m = /^s-([a-z]+)-(\d)$/.exec(id);
  if (!m) return null;
  const runner = m[1], n = +m[2];
  const st = STORIES[runner] && STORIES[runner][n];
  if (!st) return null;
  const c = Math.max(0, D(st.at));
  const objs = st.objs.map(([kind, n2]) => ({ kind, n: n2 }));
  const feat = {};
  const FEAT = { vents: { vent: 0.35 }, rushes: { pad: 0.4 }, hatches: { hatch: 0.4 }, stars: { sky: 0.45 }, crew: { crew: true } };
  for (const o of objs) Object.assign(feat, FEAT[o.kind] || {});
  return {
    id, c, i: n, hard: false, story: true, runner, n, title: st.title, intro: st.intro, outro: st.outro, boss: !!st.boss,
    district: DISTRICTS[c], len: st.len, spOff: n * 450 + 200, feat, objs,
    seed: 424242 + n * 977 + runner.charCodeAt(0) * 31 + runner.charCodeAt(1),
    name: `${st.title.toUpperCase()}`,
    reward: () => 150 + n * 75,
  };
}

export function storyOpen(save, id) {
  const sp = storySpec(id);
  if (!sp || !save.chars.includes(sp.runner)) return false;
  if (sp.n === 0) return true;
  const prev = save.routes && save.routes[storyId(sp.runner, sp.n - 1)];
  return !!(prev && prev.cleared);
}

export const storyNext = (id) => { const sp = storySpec(id); return sp && sp.n < 2 ? storyId(sp.runner, sp.n + 1) : null; };
