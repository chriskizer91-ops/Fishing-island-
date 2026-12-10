/**
 * What is seen through the angler's own eyes when a fish is landed (the owner's
 * second video, 2026-12-09): two gloved hands, the worn wooden side of the boat
 * across the bottom of the view, and a pale shoal with dark rocks under clear
 * water. All in the plain flat-faced style; the fish and the water do the rest.
 */
import * as THREE from 'three';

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
   * Close the fist round something at `at` that runs along `axis`, with the sleeve reaching back to `elbow`.
   * `open` (0..1) spreads the fingers, for a hand reaching. `big` draws the hand larger than life: a hand far from
   * the eye is drawn as large as one at arm's length would look.
   */
  hold(at: THREE.Vector3, axis: THREE.Vector3, elbow: THREE.Vector3, open?: number, big?: number): void;
}

const hx = new THREE.Vector3(), hy = new THREE.Vector3(), hz = new THREE.Vector3(), hb = new THREE.Matrix4(), wristAt = new THREE.Vector3();
const UP = new THREE.Vector3(0, 0, 1);

/**
 * A gloved hand and its sleeve. Fist space: the thing held runs along x through the origin, the wrist is toward +z,
 * the back of the hand is up (+y), the fingers go over the front (-z) and curl under. The sleeve is a separate
 * piece that bends at the wrist. `side` puts the thumb on the proper side (-1 = left hand).
 */
export function createHand(side: 1 | -1, grip = 0.026, size = 1): Hand {
  const group = new THREE.Group();
  group.name = side > 0 ? 'hand:right' : 'hand:left';
  const fist = new THREE.Group();
  const glove = flat(0x3b3f44, 0.85), panel = flat(0x565b61, 0.8), seam = flat(0x232528), skin = flat(0xd3a183, 0.7), sleeve = flat(0x5a5f41), cuff = flat(0x25272a);
  const g = grip;
  // the back of the hand, over the top of what is held, with a row of knuckles
  fist.add(box(0.09, 0.028, 0.07, 0, g + 0.016, 0.02, glove));
  fist.add(box(0.05, 0.008, 0.036, 0, g + 0.033, 0.026, panel));
  for (let i = 0; i < 4; i++) fist.add(box(0.019, 0.014, 0.02, (i - 1.5) * 0.023, g + 0.03, -0.018, glove));
  // four fingers, a gap between each: over the front, then curled under (the last joint bare: fingerless gloves)
  const fingers = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.023, long = i === 0 || i === 3 ? 0.88 : 1;
    const first = box(0.0195, 0.02, 0.036 * long, x, g + 0.012, -0.04, glove);
    first.rotation.x = 0.35;
    const second = box(0.0195, g * 2 + 0.008, 0.02, x, 0, -0.054 - 0.004 * long, glove);
    fingers.add(first, second);
    fingers.add(box(0.02, 0.006, 0.021, x, -g + 0.002, -0.054 - 0.004 * long, seam));
    fingers.add(box(0.0185, 0.019, 0.044 * long, x, -g - 0.009, -0.034, skin));
  }
  fist.add(fingers);
  // the thumb: round the near side
  const thumb = new THREE.Group();
  thumb.add(box(0.027, 0.024, 0.05, 0, 0, 0, glove));
  thumb.add(box(0.022, 0.02, 0.034, 0, -0.004, -0.04, skin));
  thumb.position.set(side * 0.05, g - 0.004, 0.012);
  thumb.rotation.set(0.5, side * 0.35, 0);
  fist.add(thumb);
  // the wrist of the glove
  const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.05, 7), cuff);
  wrist.rotation.x = Math.PI / 2;
  wrist.position.set(0, g + 0.008, 0.075);
  fist.add(wrist);
  // the sleeve: from the wrist back to the elbow (rebuilt when its taper changes)
  const arm = new THREE.Mesh(new THREE.BufferGeometry(), sleeve);
  let taper = -1;
  const setTaper = (k: number): void => {
    if (Math.abs(k - taper) < 0.02) return;
    taper = k;
    arm.geometry.dispose();
    const geo = new THREE.CylinderGeometry(0.043, 0.062 * k, 1, 7);
    geo.rotateX(-Math.PI / 2); // the narrow end at the wrist (z = 0), the wide end toward the elbow (+z)
    geo.translate(0, 0, 0.5);
    arm.geometry = geo;
  };
  setTaper(1);
  group.add(fist, arm);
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
      fingers.rotation.x = -open * 0.9;
      fingers.position.set(0, open * 0.02, -open * 0.01);
      thumb.rotation.x = 0.5 - open * 0.6;
      // the sleeve, bending at the wrist to come from the elbow; a hand drawn large keeps its sleeve life-size at the elbow
      wristAt.copy(at).addScaledVector(hz, 0.09 * scale).addScaledVector(hy, (g + 0.006) * scale);
      hz.copy(elbow).sub(wristAt);
      const far = hz.length();
      arm.position.copy(wristAt);
      arm.quaternion.setFromUnitVectors(UP, hz.normalize());
      setTaper(1 / big);
      arm.scale.set(scale, scale, Math.max(0.05, far));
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
