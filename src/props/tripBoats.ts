/**
 * Two plain boats for the demo's trips, made here in code: a wooden row boat
 * and a motor yacht. Both lie across the picture with the bow to the left
 * (-X), like the sloop, and the angler fishes over the -Z side. They are made
 * to be seen from straight above, and from the angler's own eyes looking down
 * over the side when a fish is landed.
 */
import * as THREE from 'three';
import type { Boat } from './boat';

const flat = (color: number, rough = 0.85): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, flatShading: true });

/** A boat's outline seen from above: pointed at the bow (-X), square at the stern (+X). `x` runs along it, `y` is across. */
function plan(length: number, beam: number, stern = 0.7, inset = 0): THREE.Shape {
  const h = length / 2 - inset, b = beam / 2 - inset;
  const s = new THREE.Shape();
  s.moveTo(h, -b * stern);
  s.lineTo(h, b * stern);
  s.bezierCurveTo(h * 0.35, b * 1.08, -h * 0.35, b * 1.02, -h, 0);
  s.bezierCurveTo(-h * 0.35, -b * 1.02, h * 0.35, -b * 1.08, h, -b * stern);
  return s;
}
/** A shape lying on the water (its `y` becomes -Z), raised from `y0` by `height`. */
function slab(shape: THREE.Shape, y0: number, height: number, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 14 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, y0, 0);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}
function box(w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** A 3.6 m wooden row boat: open hull, three seats, the oars shipped along the sides. */
export function createRowBoat(): Boat {
  const group = new THREE.Group();
  group.name = 'boat:rowboat';
  const L = 3.6, B = 1.5, side = 0.42, floor = 0.1;
  const wood = flat(0xb9824a), dark = flat(0x7a4f2a), pale = flat(0xd9b27a), paint = flat(0x2f6f7a);
  // the sides: the outline with the inside cut out
  const walls = plan(L, B);
  walls.holes.push(plan(L, B, 0.7, 0.09));
  group.add(slab(walls, -0.12, side + 0.12, paint));
  // a pale rail on top of the sides
  const rail = plan(L + 0.04, B + 0.04);
  rail.holes.push(plan(L, B, 0.7, 0.12));
  group.add(slab(rail, side, 0.035, pale));
  // the floor boards
  group.add(slab(plan(L, B, 0.7, 0.07), floor - 0.04, 0.04, wood));
  for (let i = -3; i <= 3; i++) group.add(box(L * 0.8, 0.012, 0.012, 0.1, floor + 0.006, i * 0.17, dark));
  // seats: bow, middle (behind the angler's feet), stern
  group.add(box(0.26, 0.04, B * 0.62, -L * 0.3, side - 0.1, 0, pale));
  group.add(box(0.3, 0.04, B * 0.94, 0.62, side - 0.1, 0, pale));
  group.add(box(0.34, 0.04, B * 0.78, L * 0.42, side - 0.1, 0, pale));
  // the oars, lying along the far side with their blades toward the bow
  for (const z of [0.36, 0.52]) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 2.3, 6), pale);
    shaft.rotation.z = Math.PI / 2;
    shaft.position.set(-0.1, side - 0.06, z);
    shaft.castShadow = true;
    group.add(shaft, box(0.5, 0.02, 0.13, -1.45, side - 0.06, z, dark));
  }
  // a bait bucket and a coil of rope in the stern
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.24, 9), flat(0xc8322c));
  bucket.position.set(1.15, floor + 0.12, 0.28);
  bucket.castShadow = true;
  const rope = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 5, 12), flat(0xe6d5a8));
  rope.rotation.x = Math.PI / 2;
  rope.position.set(1.2, floor + 0.04, -0.3);
  group.add(bucket, rope);
  return { group, stand: new THREE.Vector3(0, floor, -0.12), update: () => undefined };
}

/** A 13 m motor yacht: white hull, teak decks, a cabin forward and an open fishing cockpit at the stern. */
export function createYacht(): Boat {
  const group = new THREE.Group();
  group.name = 'boat:yacht';
  const L = 13, B = 4.1, deck = 1.05;
  const white = flat(0xf3f1ea, 0.55), teak = flat(0xb98a55), seam = flat(0x6d4a2a), glass = flat(0x16303f, 0.25), navy = flat(0x1d3b5c, 0.6), chrome = flat(0xcfd6da, 0.35);
  group.add(slab(plan(L, B, 0.86), -0.5, 0.5 + deck - 0.2, white));
  group.add(slab(plan(L, B * 0.99, 0.86, 0.02), deck - 0.2, 0.06, navy)); // a blue stripe under the rail
  group.add(slab(plan(L, B, 0.86), deck - 0.14, 0.14, white));
  // teak deck, with the seams between its planks
  group.add(slab(plan(L, B, 0.86, 0.22), deck, 0.02, teak));
  for (let i = -7; i <= 7; i++) group.add(box(L * 0.42, 0.006, 0.012, L * 0.28, deck + 0.022, i * 0.24, seam));
  // the cabin, forward of the cockpit, with dark windows and a white roof
  const cabin = new THREE.Shape();
  const cx0 = -L * 0.34, cx1 = L * 0.08, cb = B * 0.33;
  cabin.moveTo(cx1, -cb);
  cabin.lineTo(cx1, cb);
  cabin.bezierCurveTo(cx0 * 0.4, cb * 1.05, cx0 * 0.8, cb * 0.8, cx0, 0);
  cabin.bezierCurveTo(cx0 * 0.8, -cb * 0.8, cx0 * 0.4, -cb * 1.05, cx1, -cb);
  group.add(slab(cabin, deck, 0.95, glass));
  const roof = new THREE.Mesh(new THREE.BoxGeometry((cx1 - cx0) * 0.78, 0.1, cb * 2.1), white);
  roof.position.set((cx0 + cx1) / 2 + 0.6, deck + 1.0, 0);
  roof.castShadow = true;
  group.add(roof);
  // the flying bridge on the roof: a windscreen and a seat
  group.add(box(0.08, 0.3, cb * 1.4, (cx0 + cx1) / 2 + 0.2, deck + 1.2, 0, glass));
  group.add(box(0.5, 0.25, 1.1, (cx0 + cx1) / 2 + 1.3, deck + 1.18, 0, navy));
  // rails round the foredeck
  for (let i = 0; i < 9; i++) {
    const x = -L * 0.46 + i * 0.55, half = (B / 2 - 0.2) * Math.min(1, 0.25 + i * 0.16);
    for (const z of [-half, half]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.55, 5), chrome);
      post.position.set(x, deck + 0.27, z);
      group.add(post);
    }
  }
  // the cockpit: the fighting chair in the middle, a bait table at the back, rod holders along the stern
  const chair = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.45, 8), chrome);
  post.position.y = 0.22;
  chair.add(post, box(0.55, 0.1, 0.55, 0, 0.5, 0, white), box(0.1, 0.5, 0.55, 0, 0.8, 0.26, white), box(0.5, 0.05, 0.3, 0, 0.28, -0.42, teak));
  chair.position.set(L * 0.33, deck, 0.5);
  chair.traverse((o) => { o.castShadow = true; });
  group.add(chair);
  group.add(box(0.5, 0.5, 1.5, L * 0.47, deck + 0.25, 0, white), box(0.52, 0.03, 1.52, L * 0.47, deck + 0.51, 0, teak));
  for (let i = -2; i <= 2; i++) {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 5), flat(0x23272b, 0.4));
    r.position.set(L * 0.49, deck + 1.0, i * 0.36);
    r.rotation.z = -0.35;
    group.add(r);
  }
  // he stands in the cockpit, at the rail on the -Z side
  return { group, stand: new THREE.Vector3(L * 0.33, deck + 0.02, -(B / 2) * 0.86 + 0.75), update: () => undefined };
}
