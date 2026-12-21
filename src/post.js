import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

// Post-processing: the scene renders into a multisampled half-float target (so bright things keep their energy),
// bloom picks up the sun glints, lit windows and street lights, then tone mapping and a light camera grade
// (saturation, contrast, vignette, dither against sky banding). Low quality skips all of it and renders direct.

const Grade = {
  uniforms: {
    tDiffuse: { value: null },
    uSat: { value: 1.0 }, uCon: { value: 1.04 }, uVig: { value: 0.26 },
    uWarm: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
    uTime: { value: 0 }, uTexel: { value: new THREE.Vector2(1 / 1600, 1 / 900) },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uSat, uCon, uVig, uTime; uniform vec3 uWarm; uniform vec2 uTexel; varying vec2 vUv;
    float ghash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // Mild unsharp mask to give back what FXAA softens (facade joints, window frames, foliage).
      vec3 blur = (texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.0)).rgb
        + texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, uTexel.y)).rgb) * 0.25;
      c += (c - blur) * 0.35;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSat);
      c = (c - 0.5) * uCon + 0.5;
      c *= uWarm;
      // Split tone, the Lumen-morning grade: cool sky in the shade, warm laterite bounce in the mids,
      // clean highlights. Plus a whisper of black lift so shade keeps detail instead of crushing.
      float shW = 1.0 - smoothstep(0.0, 0.45, l);
      float hiW = smoothstep(0.55, 1.0, l);
      c += vec3(-0.004, 0.002, 0.012) * shW + vec3(0.010, 0.004, -0.006) * (1.0 - shW) * (1.0 - hiW);
      c = c * 0.985 + 0.012;
      vec2 q = vUv - 0.5;
      c *= 1.0 - uVig * smoothstep(0.1, 0.55, dot(q, q) * 1.6);
      // Animated film grain, strongest in the shadows, plus the static dither against sky banding.
      float grain = ghash(gl_FragCoord.xy + fract(uTime) * 371.0) - 0.5;
      c += grain * 0.014 * (1.0 - clamp(l, 0.0, 1.0) * 0.65);
      c += (ghash(gl_FragCoord.xy) - 0.5) / 255.0;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};

export function createPost(renderer, scene, camera) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  // No multisampling: FXAA is one full-screen pass, and SwiftShader's MSAA re-runs the whole scene.
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 0 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  // Ground-truth ambient occlusion (High preset only): contact shading where walls meet ground,
  // under canopies, benches and vehicles — the cheapest Lumen cue there is. It re-renders a
  // depth/normal G-buffer, so Auto and tablets never pay for it. Built lazily on first High:
  // constructing it up front allocated three full-res targets (~70 MB at dpr 1.5) on every
  // preset, including the Low/Auto tablets that never enable it.
  let gtao = null;
  const ensureGtao = (w, h) => {
    if (gtao) return gtao;
    gtao = new GTAOPass(scene, camera, w, h);
    gtao.output = GTAOPass.OUTPUT.Default;
    gtao.blendIntensity = 0.85;
    gtao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.6, thickness: 1.4, distanceFallOff: 0.6, scale: 1.1, samples: 12 });
    gtao.updatePdMaterial({ lumaPhi: 8, depthPhi: 2.5, normalPhi: 3.5, radius: 6, radiusExponent: 1.8, rings: 2, samples: 12 });
    composer.passes.splice(1, 0, gtao); // after RenderPass, before bloom
    api.gtao = gtao;
    return gtao;
  };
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
    ao: false,
    composer, bloom, grade, fxaa, gtao: null,
    setSize(w, h, dpr) {
      const key = `${w}|${h}|${dpr}`;
      if (key === api._sizeKey) return; // same-size resize: targets would only be reallocated
      api._sizeKey = key;
      composer.setPixelRatio(dpr); composer.setSize(w, h);
      if (gtao) gtao.setSize(Math.round(w * dpr), Math.round(h * dpr));
      bloom.setSize(Math.round(w * dpr / 2), Math.round(h * dpr / 2));
      grade.uniforms.uTexel.value.set(1 / Math.max(1, Math.round(w * dpr)), 1 / Math.max(1, Math.round(h * dpr)));
      fxaa.material.uniforms.resolution.value.set(1 / Math.max(1, Math.round(w * dpr)), 1 / Math.max(1, Math.round(h * dpr)));
    },
    /** night 0..1, golden 0..1 (low sun): bloom and grade follow the light. */
    render(night = 0, golden = 0, time = 0) {
      if (!api.enabled) { renderer.render(scene, camera); return; }
      if (api.ao) ensureGtao(renderer.domElement.width, renderer.domElement.height);
      if (gtao) gtao.enabled = !!api.ao;
      // Daytime bloom only lifts pixels above 0.98. Skip the pyramid until dusk, when the glow is actually visible.
      const glow = api.rich && (night > 0.04 || golden > 0.15);
      bloom.enabled = glow;
      if (glow) {
        bloom.threshold = THREE.MathUtils.lerp(0.98, 0.5, night);
        bloom.strength = THREE.MathUtils.lerp(0.16, 0.62, night);
        bloom.radius = THREE.MathUtils.lerp(0.45, 0.7, night);
      }
      const u = grade.uniforms;
      u.uTime.value = time;
      u.uSat.value = THREE.MathUtils.lerp(1.05, 0.94, night) + golden * 0.06;
      u.uWarm.value.set(1 + golden * 0.035, 1 + golden * 0.01, 1 - golden * 0.04 + night * 0.03);
      composer.render();
    },
  };
  return api;
}
