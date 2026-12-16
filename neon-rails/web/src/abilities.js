// Signature abilities: one per runner. The meter fills from coins, special moves, close calls and time;
// when it's full the ability button lights up.
export const ABILITIES = {
  zip: { name: 'Express', text: '8s of coin magnet, and every coin counts double', color: '#3ff6ff' },
  kiko: { name: 'Kick Deck', text: 'A free 7s Hover Deck ride that absorbs one crash', color: '#ffd21a' },
  nova: { name: 'Moon Jump', text: '8s of super jumps that sweep up coins', color: '#ff4df0' },
  rex: { name: 'Scarf Glide', text: '8s of floaty low-gravity jumps', color: '#2bd6c2' },
  juno: { name: 'Shortcut', text: 'Clears every obstacle in the next 40m', color: '#f5d24a' },
  byte: { name: 'Overclock', text: 'A 5s turbo dash that smashes through everything', color: '#ff8a2a' },
  mika: { name: 'Fresh Powder', text: '6s of slow-mo, and your combo stops draining', color: '#ff9ad0' },
  pip: { name: 'Fox Frenzy', text: '+4 combo, the combo stops draining and score x2 for 8s', color: '#ffd27a' },
};
export const CHARGE = { coin: 0.25, move: 4, close: 3, perSecond: 0.6 }; // the meter fills to 100 (roughly every 70-90s)
