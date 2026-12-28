// The parts every street stall is built from. A new stall takes them from here instead of copying another stall.
import * as THREE from 'three';

/** Builders that add to `group`, for a stall's own model. */
export function stallKit(group) {
  const mat = c => new THREE.MeshLambertMaterial({ color: c });
  const mesh = (parent, geometry, colour, y) => {
    const m = new THREE.Mesh(geometry, mat(colour));
    m.position.y = y; parent.add(m); return m;
  };
  const place = (g, x, z, face) => { g.position.set(x, 0, z); g.rotation.y = face; group.add(g); return g; };

  const box = (w, h, d, c, x, y, z) => {
    const m = mesh(group, new THREE.BoxGeometry(w, h, d), c, y);
    m.position.set(x, y, z); m.castShadow = true; return m;
  };

  /** A maker of people in shirt and trousers: (x, z, shirt colour, facing, seated). `legs` is the shirt's colour unless given,
   * `hem` the shirt's radius at the waist, `sit` where the parts go when seated (on a stool, legs hidden, unless given). */
  const people = ({ hem = 0.24, legs, skin = '#6b4630', hair, cap, capTall = 0.07, sit = { torso: 0.95, head: 1.5 } } = {}) =>
    (x, z, colour, face, seated = false) => {
      const g = new THREE.Group(), pose = seated ? sit : { torso: 1.02, legs: 0.34, head: 1.58 };
      mesh(g, new THREE.CylinderGeometry(0.17, hem, 0.72, 8), colour, pose.torso).castShadow = true;
      if (pose.legs) mesh(g, new THREE.CylinderGeometry(0.15, hem - 0.05, 0.68, 8), legs ?? colour, pose.legs)
        .scale.set(pose.wide ?? 1, pose.tall ?? 1, pose.wide ?? 1);
      mesh(g, new THREE.SphereGeometry(0.15, 10, 8), skin, pose.head);
      if (hair) mesh(g, new THREE.SphereGeometry(0.155, 10, 6, 0, Math.PI * 2, 0, 1.5), hair, pose.head + 0.03);
      if (cap) mesh(g, new THREE.CylinderGeometry(0.16, 0.17, capTall, 10), cap, pose.head + 0.12);
      return place(g, x, z, face);
    };

  /** Someone low down in a long wrap, with long hair: (x, z, cloth colour, facing, skin colour). */
  const wrapped = (x, z, colour, face, skin) => {
    const g = new THREE.Group();
    mesh(g, new THREE.CylinderGeometry(0.17, 0.26, 0.66, 8), colour, 0.78).castShadow = true;
    mesh(g, new THREE.CylinderGeometry(0.26, 0.38, 0.42, 10), colour, 0.24);
    mesh(g, new THREE.SphereGeometry(0.15, 10, 8), skin, 1.3);
    const hair = mesh(g, new THREE.SphereGeometry(0.16, 10, 8), '#241a14', 1.34);
    hair.scale.set(1, 1.15, 1); hair.position.z = -0.04;
    return place(g, x, z, face);
  };

  return { mat, box, people, wrapped };
}
