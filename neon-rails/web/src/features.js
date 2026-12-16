// Feature switchboard for the 4.0 rebuild (see PLAN.md). Each old system that is being merged or
// retired gets a switch here, so it can be turned off step by step without tearing out code in one go.
// true = the system is still on. Switches are flipped in code, per release; they are not a setting.
export const FEATURES = {
  words: false,       // NEON letters in the HUD: gone in 4.0 (today's letters were paid in coins)
  railPass: false,    // Rail Pass seasons: now the Courier Rank (rank.js)
  missionsLevel: false, // the mission level: now the Courier Rank (missions still feed it)
  ladders: true,      // endless trophy ladders (into the Logbook)
  booster: false,     // Score Booster item: gone in 4.0 (paid back in coins)
  boardPowers: true,  // board abilities (boards become looks + hover tricks)
  glitchDoorEarly: true, // the glitch door in normal runs before the story's finale
  powers7: false,     // Score x2, Turbo and Slow-Mo pickups: gone in 4.0 (the style meter, Byte and Mika do that now)
  buyRunners: true,   // runners bought with coins (into the story's crew)
};
export const on = (k) => FEATURES[k] !== false;
