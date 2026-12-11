/**
 * His arm in the catch close-up: a jacket sleeve from the shoulder, through a
 * bending elbow, to a cuff over the wrist (decision 37).
 *
 * The arm is a real length and never stretches: the shoulder, elbow and wrist
 * are found the way a two-bone limb is in any game (the elbow swings out
 * toward a "pole" point, down and to the outside). If the hand is further off
 * than the arm can reach, the body has to lean (main.ts does that); only as a
 * last resort is the sleeve drawn longer.
 *
 * The sleeve is one smooth tube rebuilt every frame along a curve through the
 * three joints: fuller at the shoulder, tapering to the cuff; cloth creases
 * gathered on the inside of the elbow, more the more it bends; a few soft
 * wrinkles above the cuff; a seam down the outside; a woven canvas look.
 */
import * as THREE from 'three';

export interface Arm {
  mesh: THREE.Mesh;
  /**
   * Lays the sleeve from `shoulder` to `wrist`, bending at the elbow toward `pole`. `handAxis`: the way out of the
   * hand at the wrist, toward the elbow (the hand's own +z), so the cuff lines up with the hand. `length`: shoulder
   * to wrist with the arm straight (life size about 0.58 m); `size`: how much larger than life it is drawn.
   * Returns how far the wrist is beyond the arm's reach (0 when it is within it).
   */
  set(shoulder: THREE.Vector3, wrist: THREE.Vector3, handAxis: THREE.Vector3 | null, pole: THREE.Vector3, length: number, size: number): number;
}

/** Rings along the arm (forearm, upper arm, and a short piece into the body behind the shoulder), and sides round it. */
const FORE = 34, UPPER = 28, INTO = 6;
const RINGS = FORE + UPPER + INTO;
const SIDES = 30;

const smooth = (a: number, b: number, x: number): number => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** A woven canvas: light threads over and under, nearly white so it only shades the sleeve's colour. */
function weave(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const n = 128, c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d');
  if (!g) return null;
  const img = g.createImageData(n, n);
  const T = 8; // threads per tile, each way
  let seed = 7;
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const warp = Array.from({ length: T }, () => 0.9 + 0.1 * rnd()), weft = Array.from({ length: T }, () => 0.9 + 0.1 * rnd());
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const tx = (x / n) * T, ty = (y / n) * T;
      const ix = Math.floor(tx), iy = Math.floor(ty);
      const fx = tx - ix, fy = ty - iy;
      // a 2/1 twill: which thread is on top steps along one each row
      const overWarp = (ix + iy) % 3 !== 0;
      const across = overWarp ? Math.sin(fx * Math.PI) : Math.sin(fy * Math.PI);
      const shade = (overWarp ? warp[ix] : weft[iy]) * (0.86 + 0.14 * Math.pow(across, 0.6)) + (rnd() - 0.5) * 0.04;
      const v = Math.max(0, Math.min(255, Math.round(255 * shade)));
      const i = (y * n + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
let sharedWeave: THREE.CanvasTexture | null | undefined;

/** `side`: -1 for his left arm, +1 for his right (it only turns which way the seam runs). */
export function createArm(side: 1 | -1 = -1): Arm {
  const cols = SIDES + 1;
  const count = (RINGS + 1) * cols;
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), uv = new Float32Array(count * 2);
  const index: number[] = [];
  for (let i = 0; i < RINGS; i++)
    for (let j = 0; j < SIDES; j++) {
      const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  const geo = new THREE.BufferGeometry();
  geo.setIndex(index);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage));
  if (sharedWeave === undefined) sharedWeave = weave();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x5f6448,
    roughness: 0.93,
    vertexColors: true,
    side: THREE.DoubleSide,
    map: sharedWeave ?? null,
    bumpMap: sharedWeave ?? null,
    bumpScale: 0.2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'arm';
  mesh.frustumCulled = false;

  // working space
  const elbow = new THREE.Vector3(), dir = new THREE.Vector3(), p = new THREE.Vector3(), tE = new THREE.Vector3();
  const foreDir = new THREE.Vector3(), upperDir = new THREE.Vector3(), out = new THREE.Vector3(), mid = new THREE.Vector3();
  const c0 = new THREE.Vector3(), c1 = new THREE.Vector3(), c2 = new THREE.Vector3(), c3 = new THREE.Vector3();
  const centre = Array.from({ length: RINGS + 1 }, () => new THREE.Vector3());
  const tang = Array.from({ length: RINGS + 1 }, () => new THREE.Vector3());
  const along = new Float32Array(RINGS + 1);
  const N = new THREE.Vector3(), B = new THREE.Vector3(), q = new THREE.Quaternion(), prevT = new THREE.Vector3();
  const cubic = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, t: number, o: THREE.Vector3): THREE.Vector3 => {
    const u = 1 - t;
    return o
      .copy(a).multiplyScalar(u * u * u)
      .addScaledVector(b, 3 * u * u * t)
      .addScaledVector(c, 3 * u * t * t)
      .addScaledVector(d, t * t * t);
  };

  return {
    mesh,
    set(shoulder, wrist, handAxis, pole, length, size) {
      const upper = 0.53 * length, fore = 0.47 * length;
      dir.copy(wrist).sub(shoulder);
      const d0 = dir.length();
      dir.divideScalar(Math.max(1e-6, d0));
      const over = Math.max(0, d0 - (upper + fore));
      // (stretched only if it must be: the two bones share it)
      const stretch = over > 0 ? d0 / (upper + fore) : 1;
      const a = upper * stretch, b = fore * stretch;
      const d = Math.max(Math.abs(a - b) + 1e-4, Math.min(a + b - 1e-5, d0));
      const cosA = (a * a + d * d - b * b) / (2 * a * d);
      const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
      out.copy(pole).sub(shoulder);
      out.addScaledVector(dir, -out.dot(dir));
      if (out.lengthSq() < 1e-8) out.set(0, -1, 0).addScaledVector(dir, -dir.y);
      out.normalize();
      elbow.copy(shoulder).addScaledVector(dir, a * cosA).addScaledVector(out, a * sinA);
      // how much the elbow bends: 0 straight, 1 at a right angle
      foreDir.copy(elbow).sub(wrist).normalize(); // wrist to elbow
      upperDir.copy(shoulder).sub(elbow).normalize(); // elbow to shoulder
      const bend = Math.min(1.4, Math.acos(Math.max(-1, Math.min(1, foreDir.dot(upperDir)))) / (Math.PI / 2));
      tE.copy(foreDir).add(upperDir).normalize();
      // the centre line: wrist to elbow, elbow to shoulder, then a little on into his body
      const k = 0.055 * size; // (how round the elbow is)
      c0.copy(wrist);
      if (handAxis) c1.copy(handAxis).normalize().multiplyScalar(0.55).addScaledVector(foreDir, 0.45).normalize();
      else c1.copy(foreDir);
      // (the cuff starts a little over the wrist, so no gap shows between glove and sleeve)
      c0.addScaledVector(c1, -0.012 * size);
      c1.multiplyScalar(0.35 * b).add(wrist);
      c2.copy(elbow).addScaledVector(tE, -k);
      c3.copy(elbow);
      for (let i = 0; i <= FORE; i++) cubic(c0, c1, c2, c3, i / FORE, centre[i]);
      c0.copy(elbow);
      c1.copy(elbow).addScaledVector(tE, k);
      c2.copy(shoulder).addScaledVector(upperDir, -0.3 * a);
      c3.copy(shoulder);
      for (let i = 1; i <= UPPER; i++) cubic(c0, c1, c2, c3, i / UPPER, centre[FORE + i]);
      for (let i = 1; i <= INTO; i++) centre[FORE + UPPER + i].copy(shoulder).addScaledVector(upperDir, (0.035 * size * i) / INTO);
      // distances along it, and its direction at each ring
      along[0] = 0;
      for (let i = 1; i <= RINGS; i++) along[i] = along[i - 1] + centre[i].distanceTo(centre[i - 1]);
      for (let i = 0; i <= RINGS; i++) {
        const lo = centre[Math.max(0, i - 1)], hi = centre[Math.min(RINGS, i + 1)];
        tang[i].copy(hi).sub(lo).normalize();
      }
      const elbowAt = along[FORE], total = along[RINGS];
      // the frame round it, carried along without twisting; it starts with N pointing to the outside of the elbow
      N.copy(out).addScaledVector(tang[0], -out.dot(tang[0])).normalize();
      prevT.copy(tang[0]);
      // (the inside of the elbow, toward the line from shoulder to wrist, is where the cloth gathers)
      mid.copy(shoulder).add(wrist).multiplyScalar(0.5).sub(elbow);
      const P = pos, C = col, U = uv;
      for (let i = 0; i <= RINGS; i++) {
        q.setFromUnitVectors(prevT, tang[i]);
        N.applyQuaternion(q);
        N.addScaledVector(tang[i], -N.dot(tang[i])).normalize();
        prevT.copy(tang[i]);
        B.crossVectors(tang[i], N);
        const s = along[i] / size; // metres along at life size, from the cuff
        const fromElbow = (along[i] - elbowAt) / size;
        // the inside of the elbow, as an angle round this ring
        const inAng = Math.atan2(mid.dot(B), mid.dot(N));
        // how full the sleeve is here (life size, metres)
        let r: number;
        const foreLen = elbowAt / size, upperLen = (total - elbowAt) / size;
        if (s < foreLen) r = 0.043 + 0.011 * smooth(0.02, foreLen * 0.8, s);
        else r = 0.054 + 0.006 * smooth(0, upperLen * 0.6, fromElbow) + 0.008 * smooth(upperLen * 0.55, upperLen, fromElbow);
        // the cuff: a band, then a step in to the sleeve above it
        const cuff = s < 0.034 ? 0.0035 * smooth(0, 0.006, s) : 0.0035 * (1 - smooth(0.034, 0.04, s));
        // the flattening of an arm: a little wider across than through
        const wide = s < foreLen ? 1.08 : 1.04;
        // gathers at the elbow: ridges running round the inside of it, more the more it bends
        const near = Math.exp(-(fromElbow * fromElbow) / (2 * 0.05 * 0.05));
        // above the cuff, the sleeve rucks up in soft rings
        const ruck = smooth(0.04, 0.06, s) * (1 - smooth(0.12, 0.2, s));
        const ui = (i / RINGS) * ((total / size) / 0.014);
        for (let j = 0; j <= SIDES; j++) {
          const ang = (j / SIDES) * Math.PI * 2;
          let dAng = ang - inAng;
          dAng = Math.atan2(Math.sin(dAng), Math.cos(dAng));
          const inside = Math.max(0, Math.cos(dAng));
          const fold = near * Math.min(1, bend) * inside * inside;
          const ridge = Math.sin(fromElbow * 2 * Math.PI / 0.024 + dAng * 0.8);
          const crease = Math.sin(s * 2 * Math.PI / 0.028 + ang * 0.9 * side) * ruck;
          const lump = 0.0012 * Math.sin(ang * 3 + s * 31) + 0.0008 * Math.sin(ang * 5 - s * 57);
          const dr = fold * (0.0055 * ridge - 0.006) + 0.0022 * crease + lump;
          const rr = (r + cuff + dr) * size;
          const cx = Math.cos(ang) * rr * wide, cy = Math.sin(ang) * rr / wide;
          p.copy(centre[i]).addScaledVector(N, cx).addScaledVector(B, cy);
          const vi = i * cols + j;
          P[vi * 3] = p.x;
          P[vi * 3 + 1] = p.y;
          P[vi * 3 + 2] = p.z;
          // shading: darker in the folds' hollows and under the cuff's step, a stitched seam down the outside
          let shade = 1 - 0.32 * fold * Math.max(0, -ridge) - 0.18 * Math.max(0, -crease) * ruck;
          if (s > 0.034 && s < 0.044) shade *= 0.78;
          if (s < 0.004) shade *= 0.6;
          const seam = Math.abs(Math.atan2(Math.sin(dAng - Math.PI), Math.cos(dAng - Math.PI)));
          if (seam < 0.05) shade *= 0.8;
          else if (seam < 0.09) shade *= 1.05;
          // (a slow fade of the dye: the forearm a touch lighter, worn by the sun)
          shade *= 0.96 + 0.06 * (1 - smooth(0, 0.3, s));
          C[vi * 3] = C[vi * 3 + 1] = C[vi * 3 + 2] = shade;
          U[vi * 2] = (j / SIDES) * 22;
          U[vi * 2 + 1] = ui;
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
      geo.attributes.uv.needsUpdate = true;
      geo.computeVertexNormals();
      // (the two copies of the seam column share a normal, so no line shows down it)
      const nrm = geo.attributes.normal as THREE.BufferAttribute;
      for (let i = 0; i <= RINGS; i++) {
        const a0 = i * cols, a1 = a0 + SIDES;
        const x = nrm.getX(a0) + nrm.getX(a1), y = nrm.getY(a0) + nrm.getY(a1), z = nrm.getZ(a0) + nrm.getZ(a1);
        const l = Math.hypot(x, y, z) || 1;
        nrm.setXYZ(a0, x / l, y / l, z / l);
        nrm.setXYZ(a1, x / l, y / l, z / l);
      }
      nrm.needsUpdate = true;
      return over;
    },
  };
}
