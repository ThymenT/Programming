// JOBS: the campaign of Last Mile (PLAN.md chapter 8). Each district on the map of Lumen has four
// hand-made jobs and a Warden fight. A job is a route (routes.js) with a type, a bit of radio before
// and after, and three stars: the first is always for delivering the parcel to the locker.
// Job ids: `j-<district>-<n>`, district 1-8 in map order, n 1-4, or `w` for the Warden.
// Act 1 (Downtown, Old Town, Harbor) is playable; the other stations show on the map, still dark.
import { DISTRICTS } from './city.js';

// map order (the line through Lumen) → district ids in city.js
export const STATIONS = [
  { id: 'downtown', crew: 'zip', act: 1 }, { id: 'oldtown', crew: 'kiko', act: 1 }, { id: 'harbor', crew: 'juno', act: 1 },
  { id: 'neon', crew: 'rex', act: 2 }, { id: 'rooftop', crew: 'nova', act: 2 }, { id: 'frost', crew: 'mika', act: 2 },
  { id: 'beach', crew: 'pip', act: 2 }, { id: 'foundry', crew: 'byte', act: 3 },
];
export const OPEN_ACT = 1; // stations of later acts are built in later releases
export const WARDEN_STARS = 8; // of the 12 stars a station's four jobs give

// job types (PLAN.md 8.1). Escort, Rhythm and Explore jobs play as deliveries until their own
// mechanics arrive; their text already tells the story.
export const TYPES = {
  delivery: { name: 'DELIVERY', color: '#3ff6ff' },
  rush: { name: 'RUSH', color: '#ffd21a' },
  chase: { name: 'CHASE', color: '#ff4df0' },
  escape: { name: 'ESCAPE', color: '#ff5a3c' },
  style: { name: 'STYLE', color: '#7dff4d' },
  escort: { name: 'ESCORT', color: '#9ff2ff' },
  explore: { name: 'EXPLORE', color: '#b56bff' },
  warden: { name: 'WARDEN', color: '#ff3d5a' },
};

const F = 'OMA FERRO', D = 'DISPATCH';
// [n, title, type, length, extra objectives, intro speaker, intro, outro]
const JOBS = {
  1: [
    [1, 'First Drop', 'delivery', 600, [['coins', 100], ['close', 2]], F,
      'A parcel with no sender, humming like a fridge. Take it to the locker on Platform 9. And Zip? Don\'t open it.',
      'Delivered. The locker scanned it twice, then the street lights on Platform 9 flickered back on. Huh.'],
    [2, 'Switch Yard', 'delivery', 750, [['roofs', 3], ['coins', 130]], D,
      'Good evening, courier. Our switches are optimised for HALO traffic. We cannot guarantee your safety. We are not sorry.',
      'Watch the arrows on the switches, kid. The express always goes where the arrow points. HALO never does.'],
    [3, 'Rush Hour', 'rush', 800, [['time', 0], ['rushes', 2]], F,
      'The parcel has to be in the Central locker before the 8:15 scan. Rush pads, roof lines, whatever it takes. Go.',
      'Two seconds to spare. I wasn\'t worried. My tea went cold, but I wasn\'t worried.'],
    [4, 'Signal Thief', 'chase', 850, [['thief', 1], ['coins', 140]], D,
      'A HALO unit has recovered property that was never yours. Please do not pursue it. Pursuit is discouraged.',
      'You jumped a drone mid-air to get a parcel back. Your grandmother would be proud. I am your grandmother, practically.'],
    ['w', 'Warden: Overhead', 'warden', 1300, [['boss', 1], ['coins', 160]], D,
      'Courier, the Warden will now collect the parcel. Thank you for your cooperation. Your cooperation is mandatory.',
      'The Warden is down and Downtown\'s lights are on. Platform 9 is cheering. Next stop: Old Town. A skater called Kiko is asking for you.'],
  ],
  2: [
    [1, 'Cobble Lines', 'delivery', 700, [['grind', 25], ['coins', 120]], F,
      'Old Town is all rails and cobbles. Kiko says you grind like a shopping trolley. Prove her wrong.',
      'Kiko filmed the whole thing. She says it was "fine". From Kiko, that\'s a medal.'],
    [2, 'Take One', 'style', 800, [['style', 1], ['grind', 50]], F,
      'Kiko\'s crew needs one clean line for the video. Get to QUICK and keep the rail sparking. One take.',
      'Take one: perfect. The camera was even on this time. The drones in the background are a bonus.'],
    [3, 'Market Day', 'delivery', 900, [['close', 3], ['tricks', 4]], D,
      'Old Town market is closed by order of HALO. Any delivery to it is a polite act of rebellion. Please stop.',
      'The stalls got their parcels and the market opened anyway. DISPATCH has filed a complaint. With itself.'],
    [4, 'Park Closing', 'escort', 950, [['clean', 1], ['coins', 150]], F,
      'The drones are fencing off the skatepark tonight. Run with Kiko and keep the way clear. No stumbles, she\'s counting on you.',
      'The park is still open. Kiko says she owes you one. Kiko never says that.'],
    ['w', 'Warden: Curfew Bell', 'warden', 1400, [['boss', 1], ['close', 3]], D,
      'The bell tower will now ring the curfew. The Warden will ensure the bell is heard. By everyone. Forever.',
      'Old Town rewritten. Kiko\'s in the crew. And Juno at the harbor just sent a map with a line on it that shouldn\'t exist.'],
  ],
  3: [
    [1, 'Container Climb', 'delivery', 800, [['roofs', 4], ['coins', 140]], F,
      'The harbor is stacked high. Climb the containers, stay off the quay, and don\'t look down. Or do, it\'s pretty.',
      'Juno watched you climb from the crane cab. She says you take the long way round. Juno knows every short way.'],
    [2, 'Lost Line', 'explore', 900, [['stars', 1], ['vents', 2]], F,
      'Juno\'s old map shows a siding that isn\'t on any HALO chart. Follow the steam and look up. Something is up there.',
      'The siding is real. On the parcel\'s map it glows. Juno went very quiet. Then she said "my grandpa built that".'],
    [3, 'Crane Chase', 'escape', 950, [['escape', 1], ['coins', 150]], D,
      'Courier, a crane is now assisting with your removal. A drone is right behind you. One mistake will do.',
      'You outran a crane. A crane! DISPATCH is reviewing its crane policy.'],
    [4, 'Tide Clock', 'rush', 1000, [['time', 0], ['tricks', 5]], F,
      'Last ferry leaves on the tide. The parcel has to be on it. Run like the sea is coming. It is.',
      'On the ferry with seconds left. The captain asked who you were. I said "Last Mile". He saluted.'],
    ['w', 'Warden: Dead Weight', 'warden', 1500, [['boss', 1], ['clean', 1]], D,
      'Thank you for your interest. Your district will be switched off tonight at 22:00. The Warden will hold the door.',
      'The harbor lights are on. The parcel opened a crack: inside is the First Map, and on it an eighth line, under the city. Act 1 complete.'],
  ],
};

// seconds for a Rush job: the time a steady run takes plus a little slack (the tight tempo covers
// less ground per second, so the clock follows the route length and the tempo's pace)
export const rushTime = (len) => Math.round(len / 16 + 4);

export const jobId = (s, n) => `j-${s}-${n}`;

export function jobSpec(id) {
  const m = /^j-(\d)-(\d|w)$/.exec(id || '');
  if (!m) return null;
  const s = +m[1], n = m[2] === 'w' ? 'w' : +m[2];
  const list = JOBS[s];
  const row = list && list.find((r) => r[0] === n);
  if (!row) return null;
  const [, title, type, len, extra, from, intro, outro] = row;
  const st = STATIONS[s - 1], c = Math.max(0, DISTRICTS.findIndex((d) => d.id === st.id));
  const objs = [{ kind: 'deliver', n: 1 }, ...extra.map(([k, v]) => ({ kind: k, n: k === 'time' ? rushTime(len) : v }))];
  if (type === 'warden') objs.splice(0, 1); // the fight itself is the delivery
  for (const k of ['coins', 'close', 'tricks']) if (objs.length < 3 && !objs.some((o) => o.kind === k)) objs.push({ kind: k, n: k === 'coins' ? Math.round(len * 0.18 / 10) * 10 : k === 'close' ? 3 : 5 });
  const FEAT = { vents: { vent: 0.35 }, rushes: { pad: 0.4 }, hatches: { hatch: 0.4 }, stars: { sky: 0.45 } };
  const feat = {};
  for (const o of objs) Object.assign(feat, FEAT[o.kind] || {});
  const idx = n === 'w' ? 4 : n - 1;
  return {
    id, c, i: idx, hard: false, job: true, station: s, n, type, title, from, intro, outro, boss: type === 'warden',
    escape: type === 'escape', thief: type === 'chase',
    district: DISTRICTS[c], len, spOff: (s - 1) * 500 + idx * 160, feat, objs: objs.slice(0, 3),
    seed: 770000 + s * 1009 + idx * 97,
    name: title.toUpperCase(),
    reward: () => 100 + s * 30 + idx * 20,
  };
}

export const jobsOf = (s) => (JOBS[s] || []).map((r) => jobId(s, r[0]));
const rec = (save, id) => (save.routes && save.routes[id]) || null;
export const jobStars = (save, id) => { const r = rec(save, id); return r ? r.obj.filter(Boolean).length : 0; };
export const jobCleared = (save, id) => { const r = rec(save, id); return !!(r && r.cleared); };
export const stationStars = (save, s) => jobsOf(s).filter((id) => !id.endsWith('-w')).reduce((a, id) => a + jobStars(save, id), 0);
export const stationDone = (save, s) => jobCleared(save, jobId(s, 'w'));
export const stationOpen = (save, s) => s === 1 || (STATIONS[s - 1] && STATIONS[s - 1].act <= OPEN_ACT && stationDone(save, s - 1));

export function jobOpen(save, id) {
  const sp = jobSpec(id);
  if (!sp || !stationOpen(save, sp.station)) return false;
  if (sp.n === 'w') return stationStars(save, sp.station) >= WARDEN_STARS;
  return sp.n === 1 || jobCleared(save, jobId(sp.station, sp.n - 1));
}

export function jobNext(id) {
  const sp = jobSpec(id);
  if (!sp) return null;
  if (sp.n === 'w') return jobSpec(jobId(sp.station + 1, 1)) ? jobId(sp.station + 1, 1) : null;
  return sp.n < 4 ? jobId(sp.station, sp.n + 1) : jobId(sp.station, 'w');
}

// where the story stands: the first job that isn't done yet
export function currentJob(save) {
  for (let s = 1; s <= STATIONS.length; s++) {
    if (!stationOpen(save, s)) break;
    for (const id of jobsOf(s)) if (!jobCleared(save, id) && jobOpen(save, id)) return id;
  }
  return null;
}
export const totalStars = (save) => STATIONS.reduce((a, _, i) => a + stationStars(save, i + 1), 0);
