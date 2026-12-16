// World curvature: the city bends gently left and right and falls away over a crest ahead of you,
// the way the horizon of a big runner sweeps around. It is purely a look: the track, the lanes and
// every collision stay straight; only what you see is bent, by how far ahead of the camera it is.
//
// It is done once, for every shader the game ever compiles (built-in materials, patched ones and
// our own ShaderMaterials alike), by rewriting vertex shaders as WebGL compiles them: the shader's
// main() runs as before, then its clip-space position is pushed sideways and down by
// distance² × bend. Full-screen passes and orthographic shadow maps (w = 1) are left alone, so
// shadows are cast and looked up in the straight world and stay glued to what casts them.

export const BEND = { x: 0, y: 0 };
const MAX_D = '160.0'; // beyond this the bend stops growing: far scenery shifts, the sky barely moves
let version = 1;
let current = null, setNow = null;

const TAIL = `
uniform vec3 uBend;
void main() {
  nrMain();
  if (gl_Position.w > 1.5) {
    float bd = min(gl_Position.w, ${MAX_D});
    gl_Position.x += projectionMatrix[0][0] * bd * bd * uBend.x;
    gl_Position.y -= projectionMatrix[1][1] * bd * bd * uBend.y;
  }
}
`;

export function installBend(gl) {
  if (!gl || gl.__nrBend) return;
  gl.__nrBend = true;
  const types = new WeakMap();
  const createShader = gl.createShader.bind(gl);
  gl.createShader = (type) => { const s = createShader(type); if (s) types.set(s, type); return s; };
  const shaderSource = gl.shaderSource.bind(gl);
  gl.shaderSource = (s, src) => {
    if (types.get(s) === gl.VERTEX_SHADER && /projectionMatrix/.test(src) && !/nrMain/.test(src)) {
      const re = /void\s+main\s*\(\s*(void)?\s*\)/g;
      let last = null, m;
      while ((m = re.exec(src))) last = m;
      if (last) src = src.slice(0, last.index) + 'void nrMain()' + src.slice(last.index + last[0].length) + TAIL;
    }
    shaderSource(s, src);
  };
  // upload the bend to each program the first time it is used after the bend changed
  const locs = new WeakMap(), seen = new WeakMap();
  const useProgram = gl.useProgram.bind(gl);
  const upload = (p) => {
    let l = locs.get(p);
    if (l === undefined) { l = gl.getUniformLocation(p, 'uBend'); locs.set(p, l); }
    if (l && seen.get(p) !== version) { gl.uniform3f(l, BEND.x, BEND.y, 0); seen.set(p, version); }
  };
  gl.useProgram = (p) => { useProgram(p); current = p; if (p) upload(p); };
  setNow = () => { if (current) upload(current); }; // the program left bound from last frame
}

// set the bend for this frame (x: sideways, y: drop), in 1/m
export function setBend(x, y) {
  if (Math.abs(x - BEND.x) < 1e-7 && Math.abs(y - BEND.y) < 1e-7) return;
  BEND.x = x; BEND.y = y; version++;
  if (setNow) setNow();
}
