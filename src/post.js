import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

// Post-processing: the scene renders into a multisampled half-float target (so bright things keep their energy),
// bloom picks up the sun glints, lit windows and street lights, then tone mapping and a light camera grade
// (saturation, contrast, vignette, dither against sky banding). Low quality skips all of it and renders direct.

const Grade = {
  uniforms: {
    tDiffuse: { value: null },
    uSat: { value: 1.08 }, uCon: { value: 1.06 }, uVig: { value: 0.32 },
    uWarm: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uSat, uCon, uVig; uniform vec3 uWarm; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSat);
      c = (c - 0.5) * uCon + 0.5;
      c *= uWarm;
      vec2 q = vUv - 0.5;
      c *= 1.0 - uVig * smoothstep(0.1, 0.55, dot(q, q) * 1.6);
      c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};

export function createPost(renderer, scene, camera) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  // No multisampling: FXAA is one full-screen pass, and SwiftShader's MSAA re-runs the whole scene.
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 0 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.2, 0.55, 0.95);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(Grade);
  composer.addPass(grade);
  const fxaa = new ShaderPass(FXAAShader);
  composer.addPass(fxaa);

  const api = {
    enabled: true,
    rich: true,
    composer, bloom, grade, fxaa,
    setSize(w, h, dpr) {
      composer.setPixelRatio(dpr); composer.setSize(w, h);
      bloom.setSize(Math.round(w * dpr / 2), Math.round(h * dpr / 2));
      fxaa.material.uniforms.resolution.value.set(1 / Math.max(1, Math.round(w * dpr)), 1 / Math.max(1, Math.round(h * dpr)));
    },
    /** night 0..1, golden 0..1 (low sun): bloom and grade follow the light. */
    render(night = 0, golden = 0) {
      if (!api.enabled) { renderer.render(scene, camera); return; }
      // Daytime bloom only lifts pixels above 0.98. Skip the pyramid until dusk, when the glow is actually visible.
      const glow = api.rich && (night > 0.04 || golden > 0.15);
      bloom.enabled = glow;
      if (glow) {
        bloom.threshold = THREE.MathUtils.lerp(0.98, 0.5, night);
        bloom.strength = THREE.MathUtils.lerp(0.16, 0.62, night);
        bloom.radius = THREE.MathUtils.lerp(0.45, 0.7, night);
      }
      const u = grade.uniforms;
      u.uSat.value = THREE.MathUtils.lerp(1.08, 0.92, night) + golden * 0.06;
      u.uWarm.value.set(1 + golden * 0.035, 1 + golden * 0.01, 1 - golden * 0.04 + night * 0.03);
      composer.render();
    },
  };
  return api;
}
