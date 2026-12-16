// STYLE: the combo chain as five named levels (PLAN.md, chapter 6.2). Everything skilful feeds it
// (tricks, close calls, roof landings, smashes, power-ups, moves on the beat); it drains when you do
// nothing, a stumble costs one level and a crash ends it. NEON is FLOW: double coins and the city
// pulsing on the beat. Each level makes the music a little brighter (Audio.setStyle).
import { FLOW_AT } from './moves.js';

export const STYLE = [
  { name: 'ON TIME', at: 0, color: '#9fb4d8' },
  { name: 'QUICK', at: 2, color: '#3ff6ff' },
  { name: 'EXPRESS', at: 4, color: '#7dff4d' },
  { name: 'PRIORITY', at: 6, color: '#ffd21a' },
  { name: 'NEON', at: FLOW_AT, color: '#ff4df0' },
];

export function styleLevel(count, flowAt = FLOW_AT) {
  if (count >= flowAt) return 4;
  let l = 0;
  for (let i = 1; i < 4; i++) if (count >= Math.min(STYLE[i].at, flowAt - 1)) l = i;
  return l;
}

// the chain length that sits at the bottom of a level (what a stumble drops you to)
export const levelFloor = (l) => STYLE[Math.max(0, l)].at;

// a move counts as on the beat within this fraction of a beat either side (about 90 ms at 120 bpm)
export const BEAT_WINDOW = 0.17;
