import { randomFrom } from './util.js';
import * as THREE from 'three';
import { ENV, SKY_GLSL } from './env.js';

// Procedural surface detail shared by the whole campus: world-space grain (triplanar by dominant axis, so it
// works on merged geometry with no UVs), a screen-space bump from the same grain, and sky reflection / sun
// glint from the shared sky state. On MeshStandardMaterial it also drives roughness/metalness from the diffuse
// colour, so one vertex-coloured vehicle geometry gets glossy paint and glass, matte tyres and satin chrome
// without splitting into materials. Everything is generated; no textures are downloaded.

let noiseTex = null;
function surfaceNoise() {
  if (noiseTex) return noiseTex;
  const n = 256, data = new Uint8Array(n * n * 4);
  const rnd = randomFrom(7);
  // Three channels of wrapped value noise at different cell sizes: fine grain, mid blotches, broad patches.
  const grids = [64, 24, 8].map(cells => {
    const g = new Float32Array(cells * cells);
    for (let i = 0; i < g.length; i++) g[i] = rnd();
    return { cells, g };
  });
  const sample = ({ cells, g }, u, v) => {
    const x = u * cells, y = v * cells, xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const at = (a, b) => g[((b % cells + cells) % cells) * cells + ((a % cells + cells) % cells)];
    return (at(xi, yi) * (1 - fx) + at(xi + 1, yi) * fx) * (1 - fy) + (at(xi, yi + 1) * (1 - fx) + at(xi + 1, yi + 1) * fx) * fy;
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4, u = x / n, v = y / n;
    data[i] = 255 * (0.65 * sample(grids[0], u, v) + 0.35 * sample(grids[1], u, v));
    data[i + 1] = 255 * (0.6 * sample(grids[1], u, v) + 0.4 * sample(grids[2], u, v));
    data[i + 2] = 255 * sample(grids[2], u, v);
    data[i + 3] = 255;
  }
  noiseTex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.magFilter = THREE.LinearFilter; noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.anisotropy = 8; noiseTex.generateMipmaps = true; noiseTex.needsUpdate = true;
  return noiseTex;
}

const MASK = {
  // Vehicle paint/glass/tyre/chrome told apart by the diffuse colour they already carry.
  paint: `
    float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    float sat = max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b) - min(min(diffuseColor.r, diffuseColor.g), diffuseColor.b);
    float glassM = smoothstep(0.008, 0.045, diffuseColor.b - diffuseColor.r) * (1.0 - smoothstep(0.16, 0.34, lum));
    float tyreM = 1.0 - smoothstep(0.012, 0.045, lum);
    surfMask = clamp(mix(max(0.3 + 0.7 * smoothstep(0.04, 0.45, lum), sat * 1.5), 1.0, glassM) * (1.0 - tyreM * 0.94), 0.0, 1.0);
    surfRough = mix(mix(0.38, 0.07, glassM), 0.94, tyreM);
    surfMetal = 0.12 * surfMask * (1.0 - glassM);`,
  cloth: `surfMask = 0.1; surfRough = 0.92; surfMetal = 0.0;`,
  concrete: `surfMask = 0.16; surfRough = 0.86; surfMetal = 0.0;`,
  metal: `surfMask = 0.85; surfRough = 0.34; surfMetal = 0.75;`,
  generic: `surfMask = 0.3; surfRough = 0.7; surfMetal = 0.0;`,
};

/**
 * Add procedural grain, bump and sky reflection to a Lambert or Standard material, in place.
 * opts: key (unique program-cache suffix), mode (paint|cloth|concrete|metal|generic), grain (albedo breakup
 * 0..1), scale (metres per grain tile), bump, env (sky-reflection strength; defaults suit Lambert vs Standard),
 * sky (false to skip the sky shader, e.g. where the material already declares the ENV uniforms).
 * Note: Material.clone() does not copy onBeforeCompile, so apply this after cloning.
 */
export function detailMaterial(mat, opts = {}) {
  if (mat.userData.__detail) return mat;
  mat.userData.__detail = true;
  const mode = MASK[opts.mode] ? opts.mode : 'generic';
  const grain = opts.grain ?? 0.16, scale = opts.scale ?? 1.6, bump = opts.bump ?? 0.6;
  const env = opts.env ?? (mat.isMeshStandardMaterial ? 0.1 : 0.55);
  const sky = opts.sky !== false && env > 0;
  const prevCompile = mat.onBeforeCompile.bind(mat);
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${prevKey()}|surf:${opts.key ?? mode}:${mode}:${grain}:${scale}:${bump}:${env}:${sky}`;
  mat.onBeforeCompile = (sh, renderer) => {
    prevCompile(sh, renderer);
    sh.uniforms.uSurfNoise = { value: surfaceNoise() };
    if (sky) Object.assign(sh.uniforms, ENV);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSurfW; varying vec3 vSurfN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 surfWp = vec4(transformed, 1.0);
        vec3 surfN = objectNormal;
        #ifdef USE_INSTANCING
          surfWp = instanceMatrix * surfWp;
          surfN = mat3(instanceMatrix) * surfN;
        #endif
        surfWp = modelMatrix * surfWp;
        vSurfW = surfWp.xyz;
        vSurfN = normalize(mat3(modelMatrix) * surfN);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vSurfW; varying vec3 vSurfN; uniform sampler2D uSurfNoise;
        ${sky ? SKY_GLSL : ''}
        vec3 surfPerturb(vec3 N, vec3 pos, float h, float k) {
          vec3 sx = dFdx(pos), sy = dFdy(pos);
          vec3 r1 = cross(sy, N), r2 = cross(N, sx);
          float det = dot(sx, r1);
          vec3 grad = sign(det) * (dFdx(h) * k * r1 + dFdy(h) * k * r2);
          return normalize(abs(det) * N - grad);
        }`)
      .replace('#include <color_fragment>', `float surfMask = 0.0, surfRough = 0.8, surfMetal = 0.0, surfHeight = 0.5, surfFade = 1.0;
        #include <color_fragment>
        {
          vec3 an = abs(normalize(vSurfN));
          vec2 suv = an.y > 0.65 ? vSurfW.xz : (an.x > an.z ? vSurfW.zy : vSurfW.xy);
          float dist = length(cameraPosition - vSurfW);
          surfFade = 1.0 - smoothstep(35.0, 140.0, dist);
          // Fine/mid grain is fully faded past 140 m (surfFade) and sub-pixel long before that at
          // grazing angles: skip the fetch there and use the average, keeping near detail identical.
          vec3 gtex = vec3(0.5);
          if (surfFade > 0.001) gtex = texture2D(uSurfNoise, suv / ${scale.toFixed(3)}).rgb;
          float g1 = mix(0.5, gtex.r, surfFade), g2 = gtex.g;
          float g3 = texture2D(uSurfNoise, vSurfW.xz * 0.021 + vSurfW.y * 0.013).b;
          ${MASK[mode]}
          surfHeight = g2;
          diffuseColor.rgb *= 1.0 + (g1 - 0.5) * ${grain.toFixed(3)}
            + (g2 - 0.5) * ${(grain * 0.8).toFixed(3)} * surfFade
            + (g3 - 0.5) * ${(grain * 0.9).toFixed(3)};
          surfRough = clamp(surfRough * (0.85 + 0.35 * g1), 0.05, 1.0);
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = surfPerturb(normal, -vViewPosition, surfHeight, ${(bump * 0.02).toFixed(4)} * surfFade);`);
    if (mat.isMeshStandardMaterial) {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = surfRough;')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = surfMetal;');
    }
    if (sky) {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 Vv = normalize(cameraPosition - vSurfW);
          vec3 Nv = normalize(vSurfN) * (gl_FrontFacing ? 1.0 : -1.0);
          vec3 Rw = reflect(-Vv, Nv);
          float fres = 0.04 + 0.96 * pow(1.0 - max(dot(Nv, Vv), 0.0), 5.0);
          totalEmissiveRadiance += envSky(Rw) * fres * ${env.toFixed(3)} * surfMask * (1.0 - 0.75 * uNight);
          totalEmissiveRadiance += envGlint(Rw, mix(50.0, 900.0, surfMask)) * surfMask * ${(env * 0.7).toFixed(3)};
        }`);
    }
  };
  return mat;
}

let blobTex = null;
/** Soft radial contact-shadow sprite: grounds people and vehicles when the shadow map is off or snapped. */
export function contactShadowMaterial(opacity = 0.34) {
  if (typeof document === 'undefined' || !document.createElement) // node probes build garages too (run 301)
    return new THREE.MeshBasicMaterial({ color: 0x0c0906, transparent: true, opacity: opacity * 0.6, depthWrite: false });
  if (!blobTex) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext?.('2d');
    const gr = x?.createRadialGradient?.(64, 64, 4, 64, 64, 62);
    if (!gr?.addColorStop) // canvas stub without a real 2d context (node probes, run 301)
      return new THREE.MeshBasicMaterial({ color: 0x0c0906, transparent: true, opacity: opacity * 0.6, depthWrite: false });
    gr.addColorStop(0, 'rgba(12,9,6,0.85)'); gr.addColorStop(0.55, 'rgba(12,9,6,0.45)'); gr.addColorStop(1, 'rgba(12,9,6,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    blobTex = new THREE.CanvasTexture(c);
  }
  return new THREE.MeshBasicMaterial({
    map: blobTex, transparent: true, opacity, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
}
