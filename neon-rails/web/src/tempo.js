// How a run feels. 'tight' (the default since 3.38): a slower runner in a shorter space, with a close
// camera that looks down onto the tracks, a short hazy sightline and obstacles packed close together.
// 'classic': the long-sightline sprint from before 3.38. One mutable object, read everywhere.
const MODES = {
  tight: {
    // camera: behind, above, looking down onto the lanes
    camBack: 5.3, camUp: 5.0, lookY: 0.15, lookZ: -9, camSpdUp: 0.15, camSpdBack: 0.3,
    fovK: 0.36, fovMax: 78, fovSpeed: 2,
    // sightline
    fogNear: 24, fogFar: 108, view: 115,
    // a run covers ~60% of the distance in the same time: distance-based spacing and goals scale by this
    distK: 0.6,
  },
  classic: {
    camBack: 7.4, camUp: 4.5, lookY: 1.45, lookZ: -10, camSpdUp: 0.3, camSpdBack: 0.9,
    fovK: 0.4, fovMax: 84, fovSpeed: 5,
    fogNear: 70, fogFar: 245, view: 215,
    distK: 1,
  },
};

export const TEMPO = { mode: 'tight', tight: true };

export function setTempo(mode) {
  TEMPO.mode = mode === 'classic' ? 'classic' : 'tight';
  TEMPO.tight = TEMPO.mode === 'tight';
  Object.assign(TEMPO, MODES[TEMPO.mode]);
}
setTempo('tight');
