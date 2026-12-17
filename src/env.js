import * as THREE from 'three';

// Shared sky state for every shader that reflects or scatters the sky (sky dome, water, window glass).
// The sky fills these once per frame in sky.update(); materials hold the same uniform objects, so nothing is copied.
export const ENV = {
  uSkyTop: { value: new THREE.Color('#5c8fcf') },
  uSkyHor: { value: new THREE.Color('#dde3e2') },
  uSunCol: { value: new THREE.Color('#fff1df') },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunI: { value: 2.6 },
  uNight: { value: 0 },
  uTime: { value: 0 },
};

/** GLSL: the sky seen along a world direction (no clouds). Ground below the horizon is a dim earth tone. */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uSkyTop, uSkyHor, uSunCol, uSunDir; uniform float uSunI, uNight, uTime;
vec3 envSky(vec3 d) {
  float e = d.y;
  vec3 col = mix(uSkyHor, uSkyTop, pow(clamp(e, 0.0, 1.0), 0.42));
  // Haze band: the horizon whitens and warms toward the sun's azimuth (forward scattering in dusty air).
  float s = max(dot(d, uSunDir), 0.0);
  float az = max(dot(normalize(vec3(d.x, 0.0, d.z) + vec3(0.0001)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z) + vec3(0.0001))), 0.0);
  col = mix(col, uSkyHor * 1.06 + uSunCol * 0.10 * pow(az, 3.0), (1.0 - smoothstep(0.0, 0.22, abs(e))) * 0.55 * (1.0 - uNight));
  col += uSunCol * (pow(s, 4.0) * 0.10 + pow(s, 24.0) * 0.16 + pow(s, 160.0) * 0.35) * (1.0 - uNight);
  // Ground bounce: warm laterite/grass tones, brighter toward the sun side.
  vec3 earth = uSkyHor * vec3(0.46, 0.40, 0.30) + uSunCol * 0.05 * az * (1.0 - uNight);
  return mix(col, earth, smoothstep(0.0, -0.12, e));
}
// Sun specular for a mirror-like surface along reflected direction r.
vec3 envGlint(vec3 r, float sharp) {
  float s = max(dot(r, uSunDir), 0.0);
  return uSunCol * (pow(s, sharp) * 6.0 + pow(s, sharp * 0.08) * 0.25) * uSunI * 0.4 * (1.0 - uNight) * step(0.0, uSunDir.y);
}`;
