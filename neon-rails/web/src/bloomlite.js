// A small bloom for the tiers below Ultra: bright parts of the frame are picked out at a quarter of
// the resolution, blurred once each way and added back on top. About a tenth of the work of the
// Ultra bloom, but enough for neon signs, headlights and coins to glow.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export class BloomLitePass extends Pass {
  constructor({ strength = 0.7, threshold = 0.8, div = 4 } = {}) {
    super();
    this.needsSwap = false; // adds the glow straight onto the frame
    this.strength = strength; this.div = div;
    const rt = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.rtA = rt(); this.rtB = rt();
    this.bright = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, texel: { value: new THREE.Vector2() }, threshold: { value: threshold } },
      vertexShader: VERT,
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 texel; uniform float threshold; varying vec2 vUv;
        void main(){
          // four taps: a box filter for the downscale, so small lights don't shimmer
          vec3 c = texture2D(tDiffuse, vUv + texel * vec2(-0.5, -0.5)).rgb + texture2D(tDiffuse, vUv + texel * vec2(0.5, -0.5)).rgb
                 + texture2D(tDiffuse, vUv + texel * vec2(-0.5, 0.5)).rgb + texture2D(tDiffuse, vUv + texel * vec2(0.5, 0.5)).rgb;
          c *= 0.25;
          float l = max(c.r, max(c.g, c.b));
          gl_FragColor = vec4(c * smoothstep(threshold, threshold + 0.5, l), 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.blur = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, dir: { value: new THREE.Vector2() } },
      vertexShader: VERT,
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 dir; varying vec2 vUv;
        void main(){
          vec3 c = texture2D(tDiffuse, vUv).rgb * 0.2270;
          c += (texture2D(tDiffuse, vUv + dir * 1.3846).rgb + texture2D(tDiffuse, vUv - dir * 1.3846).rgb) * 0.3162;
          c += (texture2D(tDiffuse, vUv + dir * 3.2308).rgb + texture2D(tDiffuse, vUv - dir * 3.2308).rgb) * 0.0703;
          gl_FragColor = vec4(c, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.add = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, strength: { value: strength } },
      vertexShader: VERT,
      fragmentShader: 'uniform sampler2D tDiffuse; uniform float strength; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb * strength, 1.0); }',
      blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
    });
    this.quad = new FullScreenQuad(null);
  }

  setSize(w, h) {
    const bw = Math.max(1, Math.round(w / this.div)), bh = Math.max(1, Math.round(h / this.div));
    this.rtA.setSize(bw, bh); this.rtB.setSize(bw, bh);
    this.bright.uniforms.texel.value.set(1 / w, 1 / h);
    this.texel = new THREE.Vector2(1 / bw, 1 / bh);
  }

  render(renderer, writeBuffer, readBuffer) {
    const q = this.quad, auto = renderer.autoClear;
    renderer.autoClear = false;
    this.add.uniforms.strength.value = this.strength;
    // bright pass, downscaled
    this.bright.uniforms.tDiffuse.value = readBuffer.texture;
    q.material = this.bright; renderer.setRenderTarget(this.rtA); renderer.clear(); q.render(renderer);
    // blur across, then down
    this.blur.uniforms.tDiffuse.value = this.rtA.texture; this.blur.uniforms.dir.value.set(this.texel.x, 0);
    q.material = this.blur; renderer.setRenderTarget(this.rtB); renderer.clear(); q.render(renderer);
    this.blur.uniforms.tDiffuse.value = this.rtB.texture; this.blur.uniforms.dir.value.set(0, this.texel.y);
    renderer.setRenderTarget(this.rtA); renderer.clear(); q.render(renderer);
    // add it back onto the frame
    this.add.uniforms.tDiffuse.value = this.rtA.texture;
    q.material = this.add; renderer.setRenderTarget(readBuffer); q.render(renderer);
    renderer.autoClear = auto;
  }

  dispose() { this.rtA.dispose(); this.rtB.dispose(); this.bright.dispose(); this.blur.dispose(); this.add.dispose(); this.quad.dispose(); }
}
