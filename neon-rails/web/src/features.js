// Feature switchboard for the 4.0 rebuild (see PLAN.md). Each old system that is being merged or
// retired gets a switch here, so it can be turned off step by step without tearing out code in one go.
// true = the system is still on. Switches are flipped in code, per release; they are not a setting.
export const FEATURES = {
  words: true,        // NEON letters in the HUD (to go: chapter 15)
  railPass: true,     // Rail Pass seasons (into Courier Rank)
  missionsLevel: true, // missions + level multiplier (into Courier Rank)
  ladders: true,      // endless trophy ladders (into the Logbook)
  booster: true,      // Score Booster item
  boardPowers: true,  // board abilities (boards become looks + hover tricks)
  glitchDoorEarly: true, // the glitch door in normal runs before the story's finale
  buyRunners: true,   // runners bought with coins (into the story's crew)
};
export const on = (k) => FEATURES[k] !== false;
