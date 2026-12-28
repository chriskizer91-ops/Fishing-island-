/**
 * A drowned tree lying on the bottom (photographs: a sunken tree on a reef, and driftwood on beaches): a trunk with
 * furrowed bark, broken-off limbs, its root plate standing up at one end like a wall of roots, all furred with slime
 * and brown algae on top and dark beneath; a smaller log and a few sticks beside it. One limb reaches up and breaks
 * the surface, grey and dry above the water and dark and wet at the waterline.
 */
import * as THREE from 'three';
import { fbm3, laterTexture, dataTexture, normalsInto, wrapNoise, srgbByte } from '../closeup';
import { Stack, ball, blade, clamp01, dice, pick, tube, wander, weedMaterial, type Rnd } from './common';

// ---- bark, painted in code ----

const N = 256;
let barkMat: THREE.MeshStandardMaterial | null = null;
/** Furrowed bark on a square that repeats: deep cracks running along the wood, broken across now and then. */
function woodMaterial(): THREE.MeshStandardMaterial {
  if (barkMat) return barkMat;
  const normalData = new Uint8Array(N * N * 4).fill(128);
  const normal = dataTexture(normalData, N, N, false);
  const map = laterTexture(N, N, true, [150, 140, 125, 255], function* (data) {
    const h = new Float32Array(N * N);
    for (let y = 0; y < N; y++) {
      if ((y & 15) === 15) yield;
      for (let x = 0; x < N; x++) {
        const u = x / N, v = y / N;
        // the plates of bark: ridges round the trunk, long along it, the cracks between them wandering
        const warp = wrapNoise(u * 4, v * 2, 4, 2, 5) * 0.6;
        const ridge = 1 - Math.abs(2 * wrapNoise(u * 9 + warp * 3, v * 1.5, 9, 1.5, 7) - 1);
        const across = wrapNoise(u * 6, v * 7, 6, 7, 9);
        const fine = wrapNoise(u * 40, v * 20, 40, 20, 11);
        const hh = Math.pow(ridge, 0.6) * (0.75 + 0.25 * across) + fine * 0.15 - (across > 0.78 ? (across - 0.78) * 2 : 0);
        h[y * N + x] = hh;
        const t = 0.32 + 0.68 * clamp01(hh * 1.05) * (0.85 + 0.3 * fine);
        const i = (y * N + x) * 4;
        // (the colour is in the wood's corners; this is only its light and shade)
        const k = 0.35 + t * 0.65;
        data[i] = srgbByte(k);
        data[i + 1] = srgbByte(k * 0.97);
        data[i + 2] = srgbByte(k * 0.92);
        data[i + 3] = 255;
      }
    }
    normalsInto(h, N, N, 5, normalData);
    normal.needsUpdate = true;
  });
  barkMat = new THREE.MeshStandardMaterial({ vertexColors: true, map, normalMap: normal, normalScale: new THREE.Vector2(1, 1), roughness: 0.86, metalness: 0 });
  return barkMat;
}

// ---- colours of drowned wood ----

const SLIME = new THREE.Color(0x6a6434), BARK = new THREE.Color(0x5c4c38), UNDER = new THREE.Color(0x2a2418), BARE = new THREE.Color(0x887c66);
const BROKEN = new THREE.Color(0x8a7a5c), ROOTS = new THREE.Color(0x2a2218);
const DRY = new THREE.Color(0xe4dccb), WET = new THREE.Color(0x231e16);
function drowned(seed: number) {
  return (out: THREE.Color, _s: number, n: THREE.Vector3, p: THREE.Vector3): void => {
    const blot = fbm3(p.x * 2.2, p.y * 2.2, p.z * 2.2, seed, 3);
    out.copy(BARK);
    // patches where the bark has come away, pale and smooth
    out.lerp(BARE, clamp01((blot - 0.6) * 5));
    // slime and fine brown algae on everything that faces up; dark beneath
    out.lerp(SLIME, clamp01(n.y * 1.3 + (fbm3(p.x * 5, p.y * 5, p.z * 5, seed + 4, 2) - 0.5)) * 0.85);
    out.lerp(UNDER, clamp01(-n.y * 1.2) * 0.8);
    out.multiplyScalar(0.8 + blot * 0.4);
  };
}

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** A branch off `from` heading `dir`: tapering from `r0`, sometimes forking once, ends broken off. */
function limb(st: Stack, rnd: Rnd, from: THREE.Vector3, dir: THREE.Vector3, len: number, r0: number, seed: number, fork: number): void {
  const n = Math.max(3, Math.round(len / 0.18));
  const path = wander(rnd, from, dir, n, len / n, 0.35, -0.02);
  const broken = rnd() < 0.7;
  tube(st, path, { sides: r0 > 0.06 ? 7 : 5, radius: (s) => r0 * (1 - s * (broken ? 0.45 : 0.85)), colour: drowned(seed), capEnd: broken ? BROKEN : null, rough: 0.12, seed });
  if (fork > 0) {
    const at = path[Math.floor(n * (0.4 + rnd() * 0.3))];
    const d = dir.clone().applyAxisAngle(V(0, 1, 0), (rnd() - 0.5) * 2).add(V(0, (rnd() - 0.4) * 0.6, 0)).normalize();
    limb(st, rnd, at, d, len * (0.4 + rnd() * 0.3), r0 * 0.55, seed, fork - 1);
  }
}

/**
 * The tree, `r` across. Its trunk lies along a line through the middle with the root plate at one end;
 * `tall` is how high its highest limb reaches (it is squashed to keep clear of the surface).
 */
export function buildTree(rnd: Rnd, r: number): { meshes: THREE.Mesh[]; tall: number; breaker: { mesh: THREE.Mesh; fit(depth: number): void } } {
  const st = new Stack(), slime = new Stack();
  const seed = Math.floor(rnd() * 999);
  const heading = rnd() * Math.PI * 2;
  const ax = V(Math.cos(heading), 0, Math.sin(heading)), side = V(-ax.z, 0, ax.x);
  const L = r * (1.45 + rnd() * 0.3), R0 = Math.min(0.32, 0.14 + r * 0.035);
  // the trunk: from the root end, a little raised on its roots, down to the broken crown end half bedded in the sand
  const trunk: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const s = i / 16;
    const p = ax.clone().multiplyScalar((s - 0.42) * L).addScaledVector(side, Math.sin(s * 2.4 + seed) * L * 0.04);
    p.y = R0 * (1.05 - s * 0.55);
    trunk.push(p);
  }
  const rOf = (s: number): number => R0 * (1 - s * 0.6) * (s < 0.06 ? 1 + (0.06 - s) * 6 : 1);
  tube(st, trunk, { sides: 12, radius: rOf, colour: drowned(seed), capEnd: BROKEN, rough: 0.1, seed });
  // the root plate: a wall of earth and roots standing up at the root end, roots splaying out of it
  const base = trunk[0].clone().addScaledVector(ax, -R0 * 0.3);
  const plate = ball(5);
  const pp = plate.getAttribute('position') as THREE.BufferAttribute;
  const pr = R0 * (3 + rnd()), tmp = V(0, 0, 0), nrm = V(0, 0, 0), pc = new Float32Array(pp.count * 3), cc = new THREE.Color();
  for (let i = 0; i < pp.count; i++) {
    tmp.fromBufferAttribute(pp, i);
    const lump = 0.75 + fbm3(tmp.x * 2, tmp.y * 2, tmp.z * 2, seed + 9, 3) * 0.5;
    // flat along the trunk, wide across it
    const a = tmp.x * pr * 0.28 * lump, b = tmp.y * pr * lump, c = tmp.z * pr * lump;
    const w = V(0, 0, 0).addScaledVector(ax, -Math.abs(a) - R0 * 0.2).addScaledVector(side, c);
    w.y = b * 0.85;
    w.add(base);
    w.y = Math.max(w.y, -0.15);
    pp.setXYZ(i, w.x, w.y, w.z);
    cc.copy(ROOTS).multiplyScalar(0.7 + fbm3(tmp.x * 4, tmp.y * 4, tmp.z * 4, seed, 2) * 0.6);
    if (tmp.y > 0.3) cc.lerp(SLIME, 0.35);
    pc.set([cc.r, cc.g, cc.b], i * 3);
  }
  plate.setAttribute('color', new THREE.BufferAttribute(pc, 3));
  plate.computeVertexNormals();
  st.take(plate);
  plate.dispose();
  for (let i = 0, n = 12 + Math.floor(rnd() * 5); i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.4;
    const d = V(0, 0, 0).addScaledVector(side, Math.cos(a)).add(V(0, Math.sin(a) * 0.9, 0)).addScaledVector(ax, -0.25 - rnd() * 0.5).normalize();
    const from = base.clone().addScaledVector(d, pr * 0.5);
    from.y = Math.max(from.y, 0.02);
    const len = pr * (0.6 + rnd() * 0.9);
    const n2 = 5, path = wander(rnd, from, d, n2, len / n2, 0.6, -0.03);
    for (const q of path) q.y = Math.max(q.y, -0.05);
    tube(st, path, { sides: 5, radius: (s) => R0 * (0.32 - s * 0.26), colour: (o) => o.copy(ROOTS).multiplyScalar(0.9 + rnd() * 0.3), capEnd: BROKEN, seed });
  }
  // limbs along the trunk; those that went down into the sand are only stubs
  for (let i = 0, n = 5 + Math.floor(rnd() * 3); i < n; i++) {
    const s = 0.3 + (i / n) * 0.62 + rnd() * 0.05;
    const at = trunk[Math.round(s * 16)];
    const round = rnd() * Math.PI * 2;
    const d = ax.clone().multiplyScalar(0.7 + rnd() * 0.5).addScaledVector(side, Math.cos(round)).add(V(0, Math.sin(round) * 0.9, 0)).normalize();
    const down = d.y < -0.2;
    const len = down ? R0 * 1.5 : L * (0.22 + rnd() * 0.22);
    limb(st, rnd, at.clone().addScaledVector(d, rOf(s) * 0.5), d, len, rOf(s) * (0.4 + rnd() * 0.15), seed + i, down ? 0 : 1 + (rnd() < 0.4 ? 1 : 0));
  }
  // a smaller log beside it, and a few sticks
  {
    const h2 = heading + 0.6 + rnd() * 1.4, a2 = V(Math.cos(h2), 0, Math.sin(h2)), off = side.clone().multiplyScalar((rnd() < 0.5 ? -1 : 1) * r * 0.45);
    const l2 = L * (0.4 + rnd() * 0.2), r2 = R0 * 0.55;
    const path = [0, 1, 2, 3, 4, 5, 6].map((k) => off.clone().addScaledVector(a2, (k / 6 - 0.5) * l2).setY(r2 * 0.6));
    tube(st, path, { sides: 8, radius: (s) => r2 * (1 - s * 0.3), colour: drowned(seed + 50), capEnd: BROKEN, rough: 0.12, seed: seed + 50 });
    for (let i = 0; i < 4; i++) {
      const sa = rnd() * Math.PI * 2, sd = r * (0.3 + rnd() * 0.6);
      const from = V(Math.cos(sa) * sd, 0.03, Math.sin(sa) * sd);
      const h3 = rnd() * Math.PI * 2;
      const p3 = wander(rnd, from, V(Math.cos(h3), 0, Math.sin(h3)), 4, 0.15 + rnd() * 0.15, 0.4, 0);
      for (const q of p3) q.y = 0.03;
      tube(st, p3, { sides: 5, radius: () => 0.025 + rnd() * 0.01, colour: drowned(seed + i), capEnd: BROKEN, seed });
    }
  }
  // slime and brown algae streaming off the top of the wood
  const pos = st.pos, nrmA = st.nrm, root = new THREE.Color(), tip = new THREE.Color();
  for (let i = 0; i < 260; i++) {
    const v = Math.floor(rnd() * (pos.length / 3));
    if (nrmA[v * 3 + 1] < 0.5) continue;
    root.setHex(pick(rnd, [0x2c2814, 0x34301a]));
    tip.setHex(pick(rnd, [0x6a5e2a, 0x5a5a26, 0x7a6428]));
    for (let b = 0; b < 3; b++) {
      blade(slime, {
        x: pos[v * 3] + (rnd() - 0.5) * 0.05, y: pos[v * 3 + 1] - 0.01, z: pos[v * 3 + 2] + (rnd() - 0.5) * 0.05,
        heading: rnd() * Math.PI * 2, lean: 0.4 + rnd() * 0.5, curl: 0.8 + rnd(), length: 0.08 + rnd() * 0.18, width: 0.02 + rnd() * 0.015, segs: 3,
        root, tip, phase: rnd() * 6.28, twist: rnd() - 0.5,
      });
    }
  }
  const g = st.build();
  // (its bark is painted in spare moments; until then it is plain)
  const wood = new THREE.Mesh(g, woodMaterial());
  wood.name = 'structure:tree';
  const algae = new THREE.Mesh(slime.build({ sway: true }), weedMaterial(0.3, 0.1));
  algae.name = 'structure:slime';

  // the limb that breaks the surface, made once the depth is known
  const reach = new THREE.Mesh(new THREE.BufferGeometry(), woodMaterial());
  reach.name = 'structure:snag';
  const sR = 0.4 + rnd() * 0.25, sAt = trunk[Math.round(sR * 16)], sDir = side.clone().multiplyScalar(rnd() < 0.5 ? -0.5 : 0.5).addScaledVector(ax, 0.45), sRad = rOf(sR) * 0.55;
  const sSeed = Math.floor(rnd() * 999), sRnd = rnd();
  return {
    meshes: [wood, algae],
    tall: g.boundingBox!.max.y,
    breaker: {
      mesh: reach,
      fit(depth) {
        const s2 = new Stack(), r2 = dice(sSeed);
        // it leans out at about sixty degrees and comes out of the water a forearm's length, forked near its end
        const top = depth + 0.45 + sRnd * 0.3;
        const d = sDir.clone().normalize().multiplyScalar(0.55).add(V(0, 1, 0)).normalize();
        const n = Math.max(6, Math.round(top / d.y / 0.25));
        const path = [sAt.clone()];
        for (let i = 1; i <= n; i++) {
          const k = i / n;
          path.push(sAt.clone().addScaledVector(d, (top / d.y) * k).add(V(Math.sin(k * 7 + sSeed) * 0.12 + Math.sin(k * 19 + sSeed) * 0.04, 0, Math.cos(k * 6 + sSeed) * 0.12 + Math.cos(k * 23) * 0.04)));
        }
        const colour = (o: THREE.Color, _s: number, nn: THREE.Vector3, p: THREE.Vector3): void => {
          const y = p.y - depth;
          drowned(sSeed)(o, 0, nn, p);
          o.lerp(WET, clamp01(1 - Math.abs(y - 0.03) / 0.12));
          // bleached grey above the water
          o.lerp(DRY, clamp01((y - 0.1) / 0.1));
        };
        tube(s2, path, { sides: 8, radius: (s) => sRad * (1 - s * 0.7) * (1 + 0.15 * Math.max(0, Math.sin(s * 23 + sSeed))), colour, capEnd: BROKEN, rough: 0.18, seed: sSeed });
        // a snapped-off twig lower down
        const knot = path[Math.floor(n * 0.45)];
        tube(s2, wander(r2, knot, sDir.clone().normalize().add(V(0, 0.6, 0)).normalize().applyAxisAngle(V(0, 1, 0), 2.4), 2, 0.12, 0.3, 0), { sides: 5, radius: (s) => sRad * 0.35 * (1 - s * 0.4), colour, capEnd: BROKEN, seed: sSeed });
        const fork = path[Math.floor(n * 0.8)];
        const fd = d.clone().applyAxisAngle(V(0, 1, 0), 1.6).add(V(0, -0.3, 0)).normalize();
        tube(s2, wander(r2, fork, fd, 3, 0.15, 0.3, 0.05), { sides: 5, radius: (s) => sRad * 0.4 * (1 - s * 0.5), colour, capEnd: BROKEN, seed: sSeed });
        reach.geometry.dispose();
        reach.geometry = s2.build();
      },
    },
  };
}
