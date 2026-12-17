import * as THREE from 'three';
import { ENV, SKY_GLSL } from '../env.js';

// Open water: the lake and wetland ponds from OSM, and the campus pools. One shader: small wind ripples built from
// a few travelling waves plus a noise layer, a Fresnel mix between the water body's own colour and the reflected
// sky, and a sharp sun glint. Lit by the shared sky state, fogged like everything else. With algae: 1 (the
// lakes) it adds drifting algae/weed mats that kill the reflection where they cover, darker deep patches,
// pale foam flecks along the mat edges, and a greener reflection tint. The default algae: 0 keeps the campus
// pool blue and clean; only the fine sparkle glint applies everywhere.

/** @param {{ deep: string, shallow: string, rough?: number, scale?: number, amp?: number, opacity?: number, refl?: number, algae?: number }} o */
export function waterMaterial(noiseTex, o) {
  const uniforms = {
    ...ENV,
    uNoise: { value: noiseTex },
    uDeep: { value: new THREE.Color(o.deep) },
    uShallow: { value: new THREE.Color(o.shallow) },
    uRough: { value: o.rough ?? 1 },
    uScale: { value: o.scale ?? 1 },
    uAmp: { value: o.amp ?? 1 },
    uRefl: { value: o.refl ?? 1 },
    uOpacity: { value: o.opacity ?? 1 },
    uAlgae: { value: o.algae ?? 0 },
    ...THREE.UniformsLib.fog,
  };
  return new THREE.ShaderMaterial({
    uniforms, fog: true, transparent: (o.opacity ?? 1) < 1,
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vW;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      #include <logdepthbuf_pars_fragment>
      ${SKY_GLSL}
      uniform sampler2D uNoise; uniform vec3 uDeep, uShallow; uniform float uRough, uScale, uOpacity, uAmp, uRefl, uAlgae;
      varying vec3 vW;
      // Height gradient of a sum of directional sine waves: d/dx, d/dz.
      vec2 waves(vec2 p, float t, float foot) {
        vec2 g = vec2(0.0);
        const int N = 5;
        vec2 dirs[N] = vec2[N](vec2(0.94, 0.34), vec2(0.62, -0.78), vec2(-0.3, 0.95), vec2(0.82, 0.57), vec2(-0.71, -0.7));
        float freq[N] = float[N](0.9, 1.7, 2.6, 4.1, 6.3);
        for (int i = 0; i < N; i++) {
          float k = freq[i] * uScale, a = 0.05 * uAmp / freq[i];
          a *= 1.0 - smoothstep(0.25, 0.9, k * foot); // waves smaller than a pixel would only alias into stripes
          float ph = dot(dirs[i], p) * k - t * sqrt(9.8 * k) * 0.55;
          g += dirs[i] * k * a * cos(ph);
        }
        return g;
      }
      void main() {
        #include <logdepthbuf_fragment>
        float t = uTime;
        vec2 p = vW.xz;
        float foot = length(fwidth(vW.xz));
        vec2 g = waves(p, t, foot);
        // Fine cat's-paw ripples from the noise texture, two layers drifting against each other.
        vec2 n1 = texture2D(uNoise, p * 0.11 + vec2(t * 0.012, t * 0.007)).rg - 0.5;
        vec2 n2 = texture2D(uNoise, p * 0.037 - vec2(t * 0.006, t * 0.011)).gb - 0.5;
        g += (n1 * 0.22 + n2 * 0.16) * uRough * (1.0 - smoothstep(0.4, 3.0, foot));
        vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 V = normalize(cameraPosition - vW);
        float dist = length(cameraPosition - vW);
        // Far water flattens (the ripples average out), which keeps distant lakes from shimmering.
        N = normalize(mix(N, vec3(0.0, 1.0, 0.0), smoothstep(60.0, 600.0, dist)));
        vec3 R = reflect(-V, N);
        R.y = abs(R.y);
        float cosT = max(dot(N, V), 0.0);
        // Algae/weed mats: broad patches broken up by a finer layer, both drifting slowly with the wind.
        float patchN = texture2D(uNoise, p * 0.008 + vec2(t * 0.0016, t * 0.0011)).b;
        float matN = texture2D(uNoise, p * 0.045 + vec2(-t * 0.0035, t * 0.0022)).g;
        float algaeN = patchN * 0.65 + matN * 0.45;
        float algae = uAlgae * smoothstep(0.58, 0.78, algaeN);
        float algaeEdge = uAlgae * smoothstep(0.46, 0.58, algaeN) * (1.0 - smoothstep(0.58, 0.74, algaeN));
        float fres = (0.02 + 0.98 * pow(1.0 - cosT, 5.0)) * uRefl * (1.0 - 0.78 * algae - 0.3 * algaeEdge);
        vec3 sky = envSky(R) * mix(vec3(1.0), vec3(0.90, 1.03, 0.92), uAlgae * (0.3 + 0.45 * patchN));
        // Body colour: what scatters back out of the water, lit by sun and sky. Lakes get darker deep
        // patches and paler shallows from the same broad noise that places the mats.
        float light = mix(0.12, 1.0, 1.0 - uNight) * (0.55 + 0.45 * clamp(uSunDir.y * 2.0, 0.0, 1.0));
        vec3 body = mix(uDeep, uShallow, 0.35 + 0.35 * cosT) * light;
        body *= mix(1.0, 0.5 + 0.85 * patchN, uAlgae * 0.85);
        vec3 algaeCol = mix(vec3(0.125, 0.175, 0.04), vec3(0.30, 0.32, 0.08), smoothstep(0.68, 0.92, matN));
        body = mix(body, algaeCol * (0.7 + 0.65 * matN) * light, algae * 0.88);
        vec3 col = mix(body, sky, fres);
        col += envGlint(R, 900.0) * uRefl * (1.0 - 0.85 * algae) * (1.0 - smoothstep(200.0, 900.0, dist) * 0.7);
        // Fine sparkle: a second, sharper glint lobe on a noise-perturbed reflection, close range only.
        vec2 sp = texture2D(uNoise, p * 0.9 + vec2(t * 0.05, t * 0.037)).rg - 0.5;
        vec3 R2 = normalize(R + vec3(sp.x, 0.0, sp.y) * 0.4 * (1.0 - smoothstep(25.0, 140.0, dist)));
        col += envGlint(R2, 1600.0) * uRefl * (1.0 - 0.85 * algae) * (1.0 - smoothstep(120.0, 500.0, dist));
        // Foam flecks and pale scum along the mat edges (no shore-distance data, so the noise edge stands in).
        float foamN = texture2D(uNoise, p * 0.55 + vec2(t * 0.01, -t * 0.008)).r;
        float foam = algaeEdge * smoothstep(0.6, 0.85, foamN)
          + uAlgae * smoothstep(0.78, 0.95, matN) * smoothstep(0.72, 0.92, foamN) * 0.5;
        foam *= 1.0 - smoothstep(80.0, 300.0, dist);
        col = mix(col, vec3(0.55, 0.58, 0.48) * light, clamp(foam, 0.0, 1.0) * 0.7);
        gl_FragColor = vec4(col, uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

/** Flat water surfaces over the OSM water areas. Each sits just above the lowest terrain along its shore. */
export function buildWater(world, heightAt, noiseTex) {
  const g = new THREE.Group(); g.name = 'water';
  // Open ponds in the reed-choked wetlands: dark, murky water that only reflects at low angles.
  const mat = waterMaterial(noiseTex, { deep: '#1c2622', shallow: '#3a4a3a', rough: 0.6, amp: 0.4, refl: 0.5, algae: 1 });
  for (const a of world.areas ?? []) {
    if (a.kind !== 'water' || a.pts.length < 3) continue;
    // Water level: high along the shore, so the coarse terrain under the lake never pokes through the surface.
    const hs = a.pts.map(([x, z]) => heightAt(x, z)).sort((x, y) => x - y);
    const level = hs[Math.floor(hs.length * 0.75)] + 0.1;
    const shape = new THREE.Shape(a.pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, level, 0);
    const m = new THREE.Mesh(geo, mat); m.name = 'lake'; m.renderOrder = 1;
    g.add(m);
  }
  return g;
}
