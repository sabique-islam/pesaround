import * as THREE from 'three';

// Time of day as a keyframe table, interpolated by hour. Bengaluru light: hazy warm horizon, soft blue overhead,
// a long golden late afternoon. top/hor: sky; sun: sun tint + intensity; hs/hg/hi: hemisphere sky/ground/intensity;
// fog: haze density; night: 0..1 (lit windows, street lights, stars).
const KEYS = [
  { h: 0, top: '#0a0f24', hor: '#1d2442', sun: '#8496c8', si: 0.28, hs: '#2a3560', hg: '#1a1712', hi: 0.55, fog: 0.00099, night: 1 },
  { h: 5.2, top: '#121a3c', hor: '#3a3654', sun: '#a08aa0', si: 0.2, hs: '#363c66', hg: '#1c1915', hi: 0.55, fog: 0.00110, night: 1 },
  { h: 6.1, top: '#47679c', hor: '#eaa676', sun: '#ffab6a', si: 1.0, hs: '#8798c2', hg: '#5a4a3a', hi: 0.8, fog: 0.00132, night: 0.45 },
  { h: 7.2, top: '#6a95c8', hor: '#f0cfab', sun: '#ffd3a2', si: 2.0, hs: '#a6bddc', hg: '#7e6c52', hi: 0.95, fog: 0.00110, night: 0 },
  { h: 10, top: '#5c8fcf', hor: '#dde3e2', sun: '#fff1df', si: 2.6, hs: '#b2c9e4', hg: '#8c7b5e', hi: 1.05, fog: 0.00083, night: 0 },
  { h: 13, top: '#5a8dd0', hor: '#e1e4e0', sun: '#fff5e8', si: 2.75, hs: '#b6cce6', hg: '#8e7d60', hi: 1.05, fog: 0.00083, night: 0 },
  { h: 16, top: '#6591cb', hor: '#ecdcc2', sun: '#ffe1b8', si: 2.5, hs: '#b0c4de', hg: '#8a785a', hi: 1.0, fog: 0.00088, night: 0 },
  { h: 17.4, top: '#6e8ebf', hor: '#f3c894', sun: '#ffc07a', si: 2.05, hs: '#a8b8d4', hg: '#857055', hi: 0.92, fog: 0.00105, night: 0 },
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

/** Sun direction for Bengaluru in early December: rises ESE, crosses ~55 deg to the south at noon, sets WSW. */
export function sunDirection(hour, out = new THREE.Vector3()) {
  const t = (hour - 6.2) / 12.0;
  if (t > 0 && t < 1) {
    const th = Math.PI * t;
    return out.set(Math.cos(th), Math.sin(th) * 0.82, 0.3 + Math.sin(th) * 0.45).normalize();
  }
  // Night: a high, soft moon so the campus still reads.
  const tn = ((hour - 18.2 + 24) % 24) / 12;
  const th = Math.PI * Math.min(1, Math.max(0, tn));
  return out.set(Math.cos(th) * 0.6, 0.55 + Math.sin(th) * 0.4, -0.4).normalize();
}

export function createSky(scene) {
  const uniforms = {
    uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSun: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uNight: { value: 0 }, uDay: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `
      varying vec3 vDir; uniform vec3 uTop, uHor, uSun, uSunDir; uniform float uNight, uDay;
      float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main(){
        vec3 d = normalize(vDir);
        float e = d.y;
        vec3 col = mix(uHor, uTop, pow(clamp(e, 0.0, 1.0), 0.42));
        // Warm haze band toward the sun, below-horizon fades to the haze colour.
        float s = max(dot(d, uSunDir), 0.0);
        col += uSun * (pow(s, 6.0) * 0.18 + pow(s, 64.0) * 0.25) * uDay * (1.0 - clamp(e, 0.0, 1.0) * 0.5);
        col += uSun * smoothstep(0.9993, 0.9997, s) * 2.0 * uDay;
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
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
  scene.add(hemi, sun, sun.target);
  scene.fog = new THREE.FogExp2(0xffffff, 0.0015);

  const dir = new THREE.Vector3();
  let state = sample(16.5);
  function update(hour, focus) {
    state = sample(hour);
    sunDirection(hour, dir);
    uniforms.uTop.value.copy(state.top); uniforms.uHor.value.copy(state.hor); uniforms.uSun.value.copy(state.sun);
    uniforms.uSunDir.value.copy(dir); uniforms.uNight.value = state.night; uniforms.uDay.value = 1 - state.night;
    hemi.color.copy(state.hs); hemi.groundColor.copy(state.hg); hemi.intensity = state.hi;
    sun.color.copy(state.sun); sun.intensity = state.si;
    // The shadow frustum follows the focus point (player or camera target).
    sun.position.copy(focus).addScaledVector(dir, 400); sun.target.position.copy(focus);
    scene.fog.color.copy(state.hor).multiplyScalar(0.97); scene.fog.density = state.fog;
    dome.position.copy(focus);
    return state;
  }
  return { update, sun, hemi, dome, get state() { return state; } };
}
