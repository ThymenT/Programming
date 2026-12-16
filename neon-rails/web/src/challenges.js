// Weekly Challenge: one rule-twist run per week, with three distance goals that pay coins.
import { TEMPO } from './tempo.js';
export const CHALLENGES = [
  { id: 'moon', name: 'MOON RUN', desc: 'Low gravity: big floaty jumps.', mods: { grav: 0.62, jump: 0.86 }, color: '#b9c6ff' },
  { id: 'express', name: 'EXPRESS RUSH', desc: 'Oncoming trains everywhere. Score x1.5.', mods: { express: 2.2, score: 1.5 }, color: '#ff5a4a' },
  { id: 'blackout', name: 'BLACKOUT', desc: 'Always midnight. Coins x1.5.', mods: { night: true, coins: 1.5 }, color: '#8a6bff' },
  { id: 'bare', name: 'BARE BONES', desc: 'No power-ups, but coins count double.', mods: { nopower: true, coins: 2 }, color: '#e0e0e0' },
  { id: 'fast', name: 'FAST FORWARD', desc: 'Start at high speed. Score x2.', mods: { fast: true, score: 2 }, color: '#ffd21a' },
  { id: 'rails', name: 'RAIL DAY', desc: 'Grind rails everywhere. Grinds score double.', mods: { rails: true, grind: 2 }, color: '#ffb347' },
];
const tierM = (m) => Math.round(m * TEMPO.distK / 50) * 50; // the tight tempo covers less ground
export const WEEKLY_TIERS = [{ get m() { return tierM(800); }, reward: 250 }, { get m() { return tierM(2000); }, reward: 600 }, { get m() { return tierM(4000); }, reward: 1200 }];

// weeks start on Monday, local time
export function weekIndex(d = new Date()) {
  const day = Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
  return Math.floor((day + 3) / 7);
}
export function currentChallenge() { return CHALLENGES[weekIndex() % CHALLENGES.length]; }
export function msToWeekEnd(d = new Date()) {
  const local = d.getTime() - d.getTimezoneOffset() * 60000;
  const end = (weekIndex(d) + 1) * 7 * 86400000 - 3 * 86400000;
  return end - local;
}
// the save's weekly record, reset when a new week starts
export function weeklyState(save) {
  const w = weekIndex();
  if (!save.weekly || save.weekly.week !== w) save.weekly = { week: w, bestDist: 0, best: 0, tiers: 0, plays: 0 };
  return save.weekly;
}
