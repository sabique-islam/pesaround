import * as THREE from 'three';
import { ENV } from './env.js';

// Time of day as a keyframe table, interpolated by hour. Bengaluru light: hazy warm horizon, soft blue overhead,
// a long golden late afternoon. top/hor: sky; sun: sun tint + intensity; hs/hg/hi: hemisphere sky/ground/intensity;
// fog: haze density; night: 0..1 (lit windows, street lights, stars).
const KEYS = [
  { h: 0, top: '#0a0f24', hor: '#1d2442', sun: '#8496c8', si: 0.28, hs: '#2a3560', hg: '#1a1712', hi: 0.55, fog: 0.00099, night: 1 },
  { h: 5.2, top: '#121a3c', hor: '#3a3654', sun: '#a08aa0', si: 0.2, hs: '#363c66', hg: '#1c1915', hi: 0.55, fog: 0.00110, night: 1 },
  { h: 6.1, top: '#47679c', hor: '#eaa676', sun: '#ffab6a', si: 1.0, hs: '#8798c2', hg: '#5a4a3a', hi: 0.8, fog: 0.00132, night: 0.45 },
  { h: 7.2, top: '#6a95c8', hor: '#f0cfab', sun: '#ffd3a2', si: 1.95, hs: '#a6bddc', hg: '#a0805c', hi: 1.2, fog: 0.00110, night: 0 },
  { h: 10, top: '#5c8fcf', hor: '#dde3e2', sun: '#fff1df', si: 2.45, hs: '#b2c9e4', hg: '#ab8f66', hi: 1.3, fog: 0.00083, night: 0 },
  { h: 13, top: '#5a8dd0', hor: '#e1e4e0', sun: '#fff5e8', si: 2.6, hs: '#b6cce6', hg: '#ad9168', hi: 1.3, fog: 0.00083, night: 0 },
  { h: 16, top: '#6591cb', hor: '#ecdcc2', sun: '#ffe1b8', si: 2.4, hs: '#b0c4de', hg: '#a98a62', hi: 1.24, fog: 0.00088, night: 0 },
  { h: 17.4, top: '#6e8ebf', hor: '#f3c894', sun: '#ffc07a', si: 2.0, hs: '#a8b8d4', hg: '#8f7a5c', hi: 1.06, fog: 0.00105, night: 0 },
  { h: 18.25, top: '#58699b', hor: '#ef9866', sun: '#ff9550', si: 1.05, hs: '#8f96b8', hg: '#5c4836', hi: 0.8, fog: 0.00127, night: 0.3 },
  { h: 19, top: '#2a3463', hor: '#9e6278', sun: '#c86e5c', si: 0.35, hs: '#4f5486', hg: '#2c241e', hi: 0.62, fog: 0.00115, night: 0.8 },
  { h: 20.2, top: '#121838', hor: '#2c2b4c', sun: '#8496c8', si: 0.28, hs: '#2c3662', hg: '#1c1813', hi: 0.55, fog: 0.00099, night: 1 },
  { h: 24, top: '#0a0f24', hor: '#1d2442', sun: '#8496c8', si: 0.28, hs: '#2a3560', hg: '#1a1712', hi: 0.55, fog: 0.00099, night: 1 },
];
const C = k => new THREE.Color(k);
const KC = KEYS.map(k => ({ ...k, top: C(k.top), hor: C(k.hor), sun: C(k.sun), hs: C(k.hs), hg: C(k.hg) }));

export function sample(hour) {
  const h = ((hour % 24) + 24) % 24;
  let i = 0; while (i < KC.length - 2 && KC[i + 1].h <= h) i++;
  const a = KC[i], b = KC[i + 1], t = THREE.MathUtils.smoothstep(h, a.h, b.h);
  const mix = (x, y) => x.clone().lerp(y, t);
  const num = (x, y) => x + (y - x) * t;
  return { top: mix(a.top, b.top), hor: mix(a.hor, b.hor), sun: mix(a.sun, b.sun), si: num(a.si, b.si), hs: mix(a.hs, b.hs), hg: mix(a.hg, b.hg), hi: num(a.hi, b.hi), fog: num(a.fog, b.fog), night: num(a.night, b.night) };
}

/** Sun direction for Bengaluru in early December: rises ESE, crosses ~55 deg to the south at noon, sets WSW.
 *  At night a high, soft moon takes over so the campus still reads. The two directions are blended by
 *  the keyframes' night factor: switching branches at 06:12/18:12 snapped the light ~140 degrees in one
 *  frame while the sun intensity was still ~1.05, so every shadow on campus flipped direction at once. */
const _day = new THREE.Vector3(), _moon = new THREE.Vector3();
export function sunDirection(hour, out = new THREE.Vector3()) {
  const t = THREE.MathUtils.clamp((hour - 6.2) / 12.0, 0, 1);
  const th = Math.PI * t;
  _day.set(Math.cos(th), Math.sin(th) * 0.82, 0.3 + Math.sin(th) * 0.45).normalize();
  const tn = ((hour - 18.2 + 24) % 24) / 12;
  const tm = Math.PI * Math.min(1, Math.max(0, tn));
  _moon.set(Math.cos(tm) * 0.6, 0.55 + Math.sin(tm) * 0.4, -0.4).normalize();
  const w = THREE.MathUtils.smoothstep(sample(hour).night, 0.1, 0.9);
  return out.copy(_day).lerp(_moon, w).normalize();
}

export function createSky(scene, renderer = null) {
  const uniforms = {
    uTop: ENV.uSkyTop, uHor: ENV.uSkyHor, uSun: ENV.uSunCol, uSunDir: ENV.uSunDir, uNight: ENV.uNight, uTime: ENV.uTime,
    uDay: { value: 1 }, uCloud: { value: 0.5 }, uCamY: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `
      varying vec3 vDir; uniform vec3 uTop, uHor, uSun, uSunDir; uniform float uNight, uDay, uTime, uCloud;
      float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0.5, s = 0.0; mat2 r = mat2(1.6, 1.2, -1.2, 1.6); for (int i = 0; i < 5; i++){ s += a * vnoise(p); p = r * p; a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(vDir);
        float e = d.y;
        vec3 col = mix(uHor, uTop, pow(clamp(e, 0.0, 1.0), 0.42));
        // Rayleigh-ish: the zenith deepens and the horizon whitens; warm haze band toward the sun.
        float s = max(dot(d, uSunDir), 0.0);
        col += uSun * (pow(s, 6.0) * 0.18 + pow(s, 64.0) * 0.25) * uDay * (1.0 - clamp(e, 0.0, 1.0) * 0.5);
        col += uSun * pow(s, 2.0) * 0.06 * uDay * (1.0 - clamp(e * 2.0, 0.0, 1.0));
        float disk = smoothstep(0.99955, 0.99975, s);
        col += uSun * disk * 6.0 * uDay;
        // Clouds: a drifting fair-weather layer, flattened toward the horizon. Density is sampled again toward
        // the sun so cloud tops catch the light and bases shade themselves; a finer octave breaks the edges.
        if (e > 0.0) {
          vec2 p = d.xz / (e + 0.08) * 1.15 + vec2(uTime * 0.0045, uTime * 0.0018);
          float n = fbm(p * 1.3) * 0.82 + fbm(p * 4.6 + 7.3) * 0.18;
          float dens = smoothstep(1.0 - uCloud, 1.0 - uCloud + 0.26, n) * smoothstep(0.0, 0.18, e);
          float nSun = fbm((p + uSunDir.xz * 0.14) * 1.3) * 0.82 + fbm((p + uSunDir.xz * 0.14) * 4.6 + 7.3) * 0.18;
          float shade = clamp(0.62 + (n - nSun) * 2.6, 0.18, 1.25);
          float lit = clamp(0.55 + 0.45 * dot(normalize(vec3(d.x, 0.35, d.z)), uSunDir), 0.0, 1.0);
          vec3 day = mix(uHor * 0.72 + uTop * 0.08, vec3(1.02) * (0.72 + 0.38 * lit) + uSun * 0.2 * lit, shade * (1.0 - dens * 0.35));
          vec3 cloud = mix(day, uHor * 0.35 + vec3(0.02, 0.025, 0.04), uNight * 0.9);
          cloud += uSun * pow(s, 8.0) * (1.0 - dens) * 0.8 * uDay; // silver lining toward the sun
          col = mix(col, cloud, dens * 0.92);
        }
        col = mix(col, uHor * 0.92, smoothstep(0.0, -0.08, e));
        // Stars.
        if (uNight > 0.01 && e > 0.0) {
          vec3 q = floor(d * 280.0);
          float st = step(0.9965, hash(q)) * smoothstep(0.0, 0.25, e);
          col += vec3(st) * smoothstep(0.55, 1.0, uNight) * 0.8;
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 16), mat);
  dome.frustumCulled = false; dome.renderOrder = -1; dome.name = 'sky';
  scene.add(dome);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.castShadow = true;
  // Tight biases: contact shadows hug walls, kerbs and feet instead of floating 0.6 m off the caster.
  sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.12;
  scene.add(hemi, sun, sun.target);
  scene.fog = new THREE.FogExp2(0xffffff, 0.0015);

  const dir = new THREE.Vector3();
  let state = sample(16.5);
  // Image-based lighting: the procedural sky (sun disk, haze, clouds) baked through PMREM into
  // scene.environment, so Standard materials (vehicle paint/glass, helmets, metal) reflect the actual
  // sky at the actual hour. Re-baked only when the hour crosses a half-hour bucket; Low quality skips it.
  let pmrem = null, envRT = null, envBucket = -1, envOn = !!renderer;
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), mat));
  function bakeEnv(hour) {
    if (!renderer || !envOn) return;
    const bucket = Math.floor(hour * 2);
    if (bucket === envBucket && envRT) return;
    envBucket = bucket;
    pmrem ??= new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromScene(envScene, 0.04, 1, 100);
    scene.environment = rt.texture;
    scene.environmentIntensity = 0.85;
    envRT?.dispose();
    envRT = rt;
  }
  function setEnvEnabled(on) {
    envOn = !!on && !!renderer;
    if (!envOn) { scene.environment = null; envBucket = -1; }
  }
  function update(hour, focus) {
    state = sample(hour);
    sunDirection(hour, dir);
    uniforms.uTop.value.copy(state.top); uniforms.uHor.value.copy(state.hor); uniforms.uSun.value.copy(state.sun);
    uniforms.uSunDir.value.copy(dir); uniforms.uNight.value = state.night; uniforms.uDay.value = 1 - state.night;
    // Fair-weather cumulus builds through the Bengaluru afternoon and thins at night.
    uniforms.uCloud.value = 0.34 + 0.24 * Math.max(0, Math.sin(((hour - 7) / 12) * Math.PI)) * (1 - state.night) + 0.08 * (1 - state.night);
    ENV.uSunI.value = state.si;
    hemi.color.copy(state.hs); hemi.groundColor.copy(state.hg); hemi.intensity = state.hi;
    sun.color.copy(state.sun); sun.intensity = state.si;
    // The shadow frustum follows the focus point (player or camera target).
    sun.position.copy(focus).addScaledVector(dir, 400); sun.target.position.copy(focus);
    scene.fog.color.copy(state.hor).multiplyScalar(0.97); scene.fog.density = state.fog;
    dome.position.copy(focus);
    bakeEnv(hour);
    return state;
  }
  return { update, sun, hemi, dome, setEnvEnabled, get state() { return state; } };
}
