import * as THREE from 'three';

/**
 * Terrain height in local metres. The mesh below is built from the same grid and the same diagonal split, so what
 * the CPU uses for the player and placement is exactly the surface the GPU draws: nothing floats or sinks.
 */
export function makeHeight(t) {
  const { x0, z0, step, nx, nz, h } = t;
  return function heightAt(x, z) {
    let gx = (x - x0) / step, gz = (z - z0) / step;
    gx = Math.max(0, Math.min(nx - 1.001, gx)); gz = Math.max(0, Math.min(nz - 1.001, gz));
    const i = gx | 0, j = gz | 0, u = gx - i, v = gz - j;
    const a = h[j * nx + i], b = h[j * nx + i + 1], c = h[(j + 1) * nx + i], d = h[(j + 1) * nx + i + 1];
    return u >= v ? a + (b - a) * u + (d - b) * v : a + (d - c) * u + (c - a) * v;
  };
}

/** Terrain mesh over the baked grid, UVs mapped to the painted ground texture's bounds. */
export function terrainGeometry(t, bounds) {
  const { x0, z0, step, nx, nz, h } = t;
  const [bx0, bz0, bx1, bz1] = bounds;
  const pos = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = x0 + i * step, z = z0 + j * step;
    pos[k * 3] = x; pos[k * 3 + 1] = h[k]; pos[k * 3 + 2] = z;
    uv[k * 2] = (x - bx0) / (bx1 - bx0); uv[k * 2 + 1] = 1 - (z - bz0) / (bz1 - bz0);
  }
  const idx = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    // Split along a-d, counter-clockwise from above.
    idx.push(a, c, d, a, d, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A wide ring of land beyond the baked area so the world fades into haze instead of ending. */
export function outerGround(bounds, y) {
  const [bx0, bz0, bx1, bz1] = bounds;
  const cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2;
  const g = new THREE.PlaneGeometry(9000, 9000, 1, 1).rotateX(-Math.PI / 2).translate(cx, y - 0.6, cz);
  return g;
}
