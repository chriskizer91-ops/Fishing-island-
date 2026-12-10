/**
 * What is seen through the angler's own eyes when a fish is landed (the owner's
 * second video, 2026-12-09): two gloved hands, the worn wooden side of the boat
 * across the bottom of the view, and a pale shoal with dark rocks under clear
 * water. All in the plain flat-faced style; the fish and the water do the rest.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const mats = new Map<string, THREE.MeshStandardMaterial>();
function flat(color: number, rough = 0.9, metal = 0): THREE.MeshStandardMaterial {
  const key = `${color}/${rough}/${metal}`;
  let m = mats.get(key);
  if (!m) mats.set(key, (m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, flatShading: true })));
  return m;
}
function box(w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material): THREE.Mesh {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z);
  return b;
}

export interface Hand {
  group: THREE.Group;
  /**
   * Close the hand round something at `at` that runs along `axis`, with the sleeve reaching back to `elbow`.
   * `open` (0..1) spreads the fingers, for a hand reaching. `big` draws the hand larger than life: a hand far from
   * the eye is drawn as large as one at arm's length would look.
   */
  hold(at: THREE.Vector3, axis: THREE.Vector3, elbow: THREE.Vector3, open?: number, big?: number): void;
}

// The hands are the one thing here that is not flat-faced: they are close to the eye and the whole of the picture
// when a fish is landed, so they are round, with fingers that bend at each joint (docs/DECISIONS.md 37).
const rounds = new Map<string, THREE.MeshStandardMaterial>();
function round(color: number, rough = 0.85): THREE.MeshStandardMaterial {
  const key = `${color}/${rough}`;
  let m = rounds.get(key);
  if (!m) rounds.set(key, (m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 })));
  return m;
}
/** A round-ended length (a finger joint) from the origin toward -z. */
function limb(r: number, len: number, m: THREE.Material): THREE.Mesh {
  const geo = new THREE.CapsuleGeometry(r, len, 5, 12);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, -len / 2);
  return new THREE.Mesh(geo, m);
}
const AWAY = new THREE.Vector3(0, 0, -1);
/** A round-ended length from one point to another. */
function span(a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material): THREE.Mesh {
  const mesh = limb(r, a.distanceTo(b), m);
  mesh.position.copy(a);
  mesh.quaternion.setFromUnitVectors(AWAY, b.clone().sub(a).normalize());
  return mesh;
}
function ball(r: number, x: number, y: number, z: number, m: THREE.Material, sx = 1, sy = 1, sz = 1): THREE.Mesh {
  const b = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), m);
  b.position.set(x, y, z);
  b.scale.set(sx, sy, sz);
  return b;
}
/** A band round a finger or a wrist: a short tube along z. */
function band(r: number, len: number, m: THREE.Material): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(r, r, len, 14, 1, true);
  geo.rotateX(Math.PI / 2);
  return new THREE.Mesh(geo, m);
}

const hx = new THREE.Vector3(), hy = new THREE.Vector3(), hz = new THREE.Vector3(), hb = new THREE.Matrix4(), wristAt = new THREE.Vector3();
const UP = new THREE.Vector3(0, 0, 1);

interface Digit { root: THREE.Group; mid: THREE.Group; end: THREE.Group; bend: [number, number, number]; splay: number }

/**
 * A gloved hand and its sleeve: fingerless working gloves, a padded back, a strap at the wrist, bare fingertips.
 *
 * Fist space: the thing held runs along x through the origin, the wrist is toward +z, the back of the hand is up
 * (+y). The palm lies over the top of what is held; the fingers go over the front (-z) and wrap under it, each joint
 * bent as far as the thickness of the thing asks; the thumb comes round the other way, from the wrist side. The
 * sleeve is a separate piece that bends at the wrist. `side`: 1 = a right hand, -1 = a left (which side the thumb is
 * on: with the back of a right hand up and its fingers pointing away, the thumb is to the left, -x).
 */
export function createHand(side: 1 | -1, grip = 0.026, size = 1): Hand {
  const group = new THREE.Group();
  group.name = side > 0 ? 'hand:right' : 'hand:left';
  const fist = new THREE.Group();
  const glove = round(0x3f4449, 0.9), pad = round(0x666c73, 0.8), seam = round(0x24262a, 0.9), skin = round(0xd7a384, 0.65), nail = round(0xecd0bf, 0.5);
  const sleeve = round(0x62683f, 0.95), cuff = round(0x4e5433, 0.95), strap = round(0x2a2c30, 0.7);
  const g = grip;
  const thumbSide = -side;

  // the four fingers (0 = the first finger, next the thumb): three joints each, wrapped round what is held
  const digits: Digit[] = [];
  const PHI = 0.36; // how far round from the top the knuckles sit
  for (let i = 0; i < 4; i++) {
    const k = [0.93, 1, 0.94, 0.78][i], r = [0.0098, 0.0101, 0.0095, 0.0085][i];
    const x = thumbSide * (1.5 - i) * 0.0218;
    const R = g + r;
    const len = [0.041 * k, 0.026 * k, 0.021 * k];
    const arc = len.map((l) => 2 * Math.asin(Math.min(0.94, l / (2 * R))));
    const phi = PHI + (i === 3 ? 0.14 : i === 0 ? 0.04 : 0);
    const root = new THREE.Group();
    root.position.set(x, R * Math.cos(phi), -R * Math.sin(phi));
    root.add(limb(r, len[0], glove));
    const mid = new THREE.Group();
    mid.position.z = -len[0];
    mid.add(limb(r * 0.96, len[1], glove));
    const end = new THREE.Group();
    end.position.z = -len[1];
    // the last joint is bare: the hem of the glove, the fingertip, a nail
    const hem = band(r * 1.06, 0.006, seam);
    hem.position.z = 0.002;
    end.add(hem, limb(r * 0.9, len[2], skin), ball(r * 0.62, 0, r * 0.62, -len[2] * 0.72, nail, 1, 0.42, 1.25));
    mid.add(end);
    root.add(mid);
    fist.add(root);
    // the knuckle, and the pad over it
    fist.add(ball(r * 1.2, x, root.position.y + 0.003, root.position.z + 0.003, glove));
    fist.add(ball(r * 0.85, x, root.position.y + r * 0.95, root.position.z + 0.006, pad, 1, 0.5, 1.15));
    digits.push({ root, mid, end, bend: [phi + arc[0] / 2, (arc[0] + arc[1]) / 2, (arc[1] + arc[2]) / 2], splay: thumbSide * (1.5 - i) * 0.09 });
  }

  // the palm and the back of the hand: over the top of what is held, from the knuckles back to the wrist
  const palm = new THREE.Mesh(new RoundedBoxGeometry(0.09, 0.034, 0.088, 4, 0.015), glove);
  palm.position.set(0, g + 0.016, 0.034);
  fist.add(palm);
  // (the heel of the hand, on the little-finger side, and the ball of the thumb on the other)
  fist.add(ball(0.02, -thumbSide * 0.026, g + 0.008, 0.052, glove, 1, 0.8, 1.3));
  fist.add(ball(0.021, thumbSide * 0.03, g + 0.007, 0.048, glove, 1, 0.85, 1.35));
  // the padded panel on the back of the glove, and a seam across it
  const panel = new THREE.Mesh(new RoundedBoxGeometry(0.058, 0.008, 0.046, 3, 0.004), pad);
  panel.position.set(0, g + 0.033, 0.034);
  fist.add(panel);
  fist.add(box(0.06, 0.003, 0.004, 0, g + 0.0335, 0.004, seam));

  // the thumb: out from the side of the palm, down the wrist side of what is held and round under it
  const thumb = new THREE.Group();
  const tr = 0.0112, q = g + tr;
  const base = new THREE.Vector3(thumbSide * 0.03, g + 0.008, 0.05);
  const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(thumbSide * x, y, z).sub(base);
  const t0 = new THREE.Vector3(), t1 = at(0.046, q * 0.42, q * 0.92), t2 = at(0.048, -q * 0.55, q * 0.84), t3 = at(0.042, -q * 0.99, q * 0.08);
  thumb.add(span(t0, t1, 0.0145, glove), span(t1, t2, tr, glove));
  const tip = span(t2, t3, tr * 0.93, skin);
  tip.add(ball(tr * 0.6, 0, tr * 0.6, -t2.distanceTo(t3) * 0.7, nail, 1, 0.42, 1.25));
  const thumbHem = band(tr * 1.08, 0.006, seam);
  thumbHem.position.z = 0.002;
  tip.add(thumbHem);
  thumb.add(tip);
  thumb.position.copy(base);
  fist.add(thumb);

  // the wrist of the glove, with its strap
  const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.037, 0.05, 16), glove);
  wrist.rotation.x = Math.PI / 2;
  wrist.scale.set(1.2, 1, 0.82);
  wrist.position.set(0, g + 0.014, 0.092);
  fist.add(wrist);
  const tie = band(0.0365, 0.016, strap);
  tie.scale.set(1.2, 0.82, 1);
  tie.position.set(0, g + 0.014, 0.094);
  fist.add(tie);

  // the sleeve: from the wrist back to the elbow (rebuilt when its taper changes), and its cuff
  const arm = new THREE.Mesh(new THREE.BufferGeometry(), sleeve);
  let taper = -1;
  const setTaper = (k: number): void => {
    if (Math.abs(k - taper) < 0.02) return;
    taper = k;
    arm.geometry.dispose();
    const geo = new THREE.CylinderGeometry(0.041, 0.06 * k, 1, 18);
    geo.rotateX(-Math.PI / 2); // the narrow end at the wrist (z = 0), the wide end toward the elbow (+z)
    geo.translate(0, 0, 0.5);
    arm.geometry = geo;
  };
  setTaper(1);
  const armCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.0445, 0.0455, 0.045, 18), cuff);
  armCuff.geometry.rotateX(Math.PI / 2);
  group.add(fist, arm, armCuff);
  group.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
  return {
    group,
    hold(at, axis, elbow, open = 0, big = 1) {
      const scale = size * big;
      hx.copy(axis).normalize();
      hz.copy(elbow).sub(at);
      hz.addScaledVector(hx, -hz.dot(hx)).normalize();
      hy.crossVectors(hz, hx).normalize();
      hb.makeBasis(hx, hy, hz);
      fist.quaternion.setFromRotationMatrix(hb);
      fist.position.copy(at);
      fist.scale.setScalar(scale);
      // an open hand: each joint straightens (the knuckles most), the fingers spread, the thumb swings out
      for (const d of digits) {
        d.root.rotation.set(-d.bend[0] * (1 - 0.85 * open), d.splay * open, 0);
        d.mid.rotation.x = -d.bend[1] * (1 - 0.6 * open);
        d.end.rotation.x = -d.bend[2] * (1 - 0.55 * open);
      }
      thumb.rotation.set(0.5 * open, 0, thumbSide * -0.45 * open);
      // the sleeve, bending at the wrist to come from the elbow; a hand drawn large keeps its sleeve life-size at the elbow
      wristAt.copy(at).addScaledVector(hz, 0.105 * scale).addScaledVector(hy, (g + 0.014) * scale);
      hz.copy(elbow).sub(wristAt);
      const far = hz.length();
      arm.position.copy(wristAt);
      arm.quaternion.setFromUnitVectors(UP, hz.normalize());
      setTaper(1 / big);
      arm.scale.set(scale, scale, Math.max(0.05, far));
      armCuff.position.copy(wristAt).addScaledVector(hz, 0.02 * scale);
      armCuff.quaternion.copy(arm.quaternion);
      armCuff.scale.setScalar(scale);
    },
  };
}

/**
 * The side of the boat as he sees it looking down past his hands: a worn wooden rail, the planking inside it, a strip
 * of deck, and a bright fitting. The top of the rail's outer edge is at the origin; the rail runs along x and the deck
 * is toward +z. (It stands in for whichever boat he is on, so the catch looks the same from all of them.)
 */
export function createCatchRail(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'catch:rail';
  const wood = flat(0x9a6a3c, 0.8), worn = flat(0xcbb089, 0.85), dark = flat(0x70482a, 0.9), plankA = flat(0xa87a4a, 0.85), plankB = flat(0x94683c, 0.85), steel = flat(0xc9ced3, 0.35, 0.8), hole = flat(0x1b1c1e);
  const L = 9, W = 0.24;
  // the cap rail, with pale worn patches and darker stains along it
  group.add(box(L, 0.05, W, 0, -0.025, W / 2, wood));
  let seed = 11;
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26; i++) {
    const x = (rnd() - 0.5) * L * 0.95;
    group.add(box(0.12 + rnd() * 0.4, 0.004, 0.03 + rnd() * 0.09, x, 0.001, 0.03 + rnd() * (W - 0.06), rnd() < 0.7 ? worn : dark));
  }
  // an outer strake under the rail, and the hull below it
  group.add(box(L, 0.07, 0.03, 0, -0.1, -0.012, dark));
  group.add(box(L, 1.2, 0.05, 0, -0.65, 0.03, flat(0x7d5230, 0.9)));
  // inside: upright planking with ribs, down to the deck
  group.add(box(L, 0.75, 0.04, 0, -0.42, W - 0.02, flat(0x86592f, 0.9)));
  for (let i = -8; i <= 8; i++) group.add(box(0.05, 0.72, 0.05, i * 0.52 + 0.2, -0.42, W + 0.02, dark));
  // the deck: planks running along the boat
  for (let i = 0; i < 26; i++) group.add(box(L, 0.03, 0.115, 0, -0.42, W + 0.06 + i * 0.12, i % 2 ? plankA : plankB));
  // a rod-holder fitting let into the rail: a bright plate with a dark hole
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.008, 8), steel);
  plate.scale.set(1.25, 1, 0.8);
  plate.position.set(-0.12, 0.005, W * 0.5);
  const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 8), hole);
  bore.position.set(-0.12, 0.007, W * 0.5);
  group.add(plate, bore);
  group.traverse((o) => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).castShadow = true; (o as THREE.Mesh).receiveShadow = true; } });
  return group;
}

/**
 * A pale sandy shoal under the water where the fish is brought in: well under two metres down, level for a good way
 * out and then falling away all round, mottled with darker patches. The clear water over it shows turquoise, with
 * the sunlight dancing on the bottom.
 */
export function createShoal(depth = 1.7, reach = 60): THREE.Mesh {
  const rings = 40, seg = 72;
  const hash = (x: number, z: number): number => {
    const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const noise = (x: number, z: number): number => {
    const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi;
    const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
    return (hash(xi, zi) * (1 - u) + hash(xi + 1, zi) * u) * (1 - v) + (hash(xi, zi + 1) * (1 - u) + hash(xi + 1, zi + 1) * u) * v;
  };
  const sand = new THREE.Color(0xe2e6d8), patch = new THREE.Color(0x98a08a), c = new THREE.Color();
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const put = (x: number, z: number, rad: number): void => {
    const n = noise(x * 0.55 + 9, z * 0.55 + 4) * 0.65 + noise(x * 1.7, z * 1.7) * 0.35;
    pos.push(x, -depth - Math.pow(Math.max(0, rad - 9) / 12, 2) * 1.9 + (n - 0.5) * 0.22, z);
    c.copy(sand).lerp(patch, Math.max(0, Math.min(1, (n - 0.5) * 3.2)));
    col.push(c.r, c.g, c.b);
  };
  put(0, 0, 0);
  for (let r = 1; r <= rings; r++) {
    const k = r / rings, rad = reach * Math.pow(k, 1.7);
    for (let s = 0; s < seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      put(Math.cos(a) * rad, Math.sin(a) * rad, rad);
    }
  }
  for (let s = 0; s < seg; s++) idx.push(0, 1 + ((s + 1) % seg), 1 + s);
  for (let r = 1; r < rings; r++) {
    const a = 1 + (r - 1) * seg, b = 1 + r * seg;
    for (let s = 0; s < seg; s++) {
      const n = (s + 1) % seg;
      idx.push(a + s, a + n, b + s, a + n, b + n, b + s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
  mesh.name = 'catch:shoal';
  mesh.receiveShadow = true;
  return mesh;
}
