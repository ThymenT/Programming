// Special moves: skill-based actions that feed the combo chain, missions and mastery rewards.
export const MOVES = [
  { id: 'slingshot', name: 'Slingshot', icon: '➚', color: '#3ff6ff', pts: 150, how: 'While rolling, swipe ↑ to launch onto a train roof or over an obstacle. Counts when you land it.' },
  { id: 'pound', name: 'Ground Pound', icon: '⬇', color: '#ff7a3f', pts: 120, how: 'High in the air, swipe ↓ onto low barriers or a line of coins: the slam smashes them or reels the coins in.' },
  { id: 'sideflip', name: 'Side Flip', icon: '↻', color: '#b56bff', pts: 100, how: 'Swipe ← or → in mid-air while jumping over something (or onto a train), then land it.' },
  { id: 'roofhop', name: 'Roof Hop', icon: '⇉', color: '#7dff4d', pts: 200, how: 'Jump off one train roof and land on a different train.' },
  { id: 'lastsec', name: 'Last Second', icon: '⚡', color: '#ffd21a', pts: 150, how: 'Jump a low barrier or roll under a high one at the very last moment.' },
  { id: 'zigzag', name: 'Zig-Zag', icon: '≷', color: '#ff4df0', pts: 180, how: 'Dodge out of the way of something, then switch back and forth: three switches within about a second.' },
  { id: 'grind', name: 'Rail Grind', icon: '═', color: '#ffb347', pts: 0, how: 'Run up the sloped end of a grind rail, or land on top of one. Longer grinds score more.' },
];
export const MOVE = Object.fromEntries(MOVES.map((m) => [m.id, m]));
// mastery: three stars per move
export const TIERS = [
  { n: 10, reward: 150 },
  { n: 50, reward: 400 },
  { n: 200, reward: 1000 },
];
export const FLOW_AT = 8; // combo needed to enter FLOW

export function moveCount(save, id) { return (save.moves.counts[id] || 0); }
export function moveTier(save, id) { const n = moveCount(save, id); return TIERS.filter((t) => n >= t.n).length; }
export function moveClaimable(save, id) { return moveTier(save, id) - (save.moves.claimed[id] || 0); }
export function movesClaimable(save) { return MOVES.reduce((s, m) => s + Math.max(0, moveClaimable(save, m.id)), 0); }
export function goldMoves(save) { return MOVES.filter((m) => moveTier(save, m.id) >= 3).length; }

// ---------------------------------------------------------------------------
// Sticker Album: four stickers per district, found in hard-to-reach spots.
export const STICKERS = {
  downtown: [['🚕', 'Night Cab'], ['☕', 'Double Shot'], ['🏙️', 'Skyline'], ['🛹', 'Kickflip']],
  oldtown: [['🕰️', 'Old Clock'], ['🥐', 'Fresh Bake'], ['🎻', 'Busker'], ['🐈', 'Alley Cat']],
  harbor: [['⚓', 'Anchor'], ['🐙', 'Dockside Octo'], ['🚢', 'Night Ferry'], ['🦀', 'Crabby']],
  neon: [['🎮', 'High Score'], ['🎧', 'Bass Drop'], ['🍜', 'Midnight Noodles'], ['🤖', 'Robo Pal']],
  rooftop: [['📡', 'Dish Signal'], ['🕊️', 'Roof Pigeon'], ['🪁', 'High Kite'], ['🌇', 'Golden Hour']],
  frost: [['❄️', 'First Flake'], ['⛄', 'Snow Buddy'], ['🧣', 'Cozy Scarf'], ['🐧', 'Waddle']],
  beach: [['🌴', 'Palm Shade'], ['🍦', 'Soft Serve'], ['🏄', 'Big Wave'], ['🐚', 'Seashell']],
};
export const ALBUM_ORDER = [['downtown', 'DOWNTOWN', '#3ff6ff'], ['oldtown', 'OLD TOWN', '#ffd21a'], ['harbor', 'HARBOR', '#7dff4d'], ['neon', 'NEON MARKET', '#ff4df0'], ['rooftop', 'ROOFTOP LINE', '#ffb347'], ['frost', 'FROST LINE', '#9fe8ff'], ['beach', 'SUNSET BOARDWALK', '#ff9d4a']];
export const PAGE_REWARD = 500;
export const STICKER_TOTAL = Object.values(STICKERS).reduce((n, l) => n + l.length, 0); // (28: the Foundry has no page yet)
// every sticker has painted art (assets/art/sticker-<district>-<i>.webp)
export const stickerFace = (district, i) => `<img class="stk" src="assets/art/sticker-${district}-${i}.webp" alt="">`;
// painted trick icons (assets/art/trick-*.webp), white so CSS can tint them per move
export const moveIcon = (m, size = 24) => `<img class="mvimg" src="assets/art/trick-${m.id}.webp" alt="" style="width:${size}px;height:${size}px">`;
export const stickerId = (district, i) => `${district}:${i}`;
export function pageDone(save, district) { return [0, 1, 2, 3].every((i) => save.stickers.includes(stickerId(district, i))); }
export function albumClaimable(save) { return ALBUM_ORDER.filter(([id]) => pageDone(save, id) && !save.albumClaimed[id]).length; }
