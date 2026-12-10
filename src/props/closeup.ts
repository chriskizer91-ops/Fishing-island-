/**
 * What is seen through the angler's own eyes when a fish is landed (the owner's
 * second video, 2026-12-09): two gloved hands, the worn wooden side of the boat
 * across the bottom of the view, and a pale shoal with dark rocks under clear
 * water. All in the plain flat-faced style; the fish and the water do the rest.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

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
   * `open` (0..1) opens the fingers and spreads them, for a hand reaching. `big` draws the hand larger than life: a
   * hand far from the eye is drawn as large as one at arm's length would look. `roll` turns the hand round what it
   * holds (radians), from where the elbow alone would put it; the sleeve still bends back to the elbow.
   */
  hold(at: THREE.Vector3, axis: THREE.Vector3, elbow: THREE.Vector3, open?: number, big?: number, roll?: number): void;
}

// The hands are drawn smooth, not faceted: the owner asked for them to look like the hands in his video (2026-12-10).
const softMats = new Map<string, THREE.MeshStandardMaterial>();
function soft(color: number, rough = 0.9): THREE.MeshStandardMaterial {
  const key = `${color}/${rough}`;
  let m = softMats.get(key);
  if (!m) softMats.set(key, (m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 })));
  return m;
}
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** A box with rounded edges and corners (radius r), its top domed by `dome`, narrowed by `taper` toward +z. */
function roundedBox(w: number, h: number, d: number, r: number, dome = 0, taper = 0): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(w, h, d, 8, 3, 8);
  box.deleteAttribute('normal');
  box.deleteAttribute('uv');
  const g = mergeVertices(box);
  box.dispose();
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3(), inner = new THREE.Vector3();
  const ix = w / 2 - r, iy = h / 2 - r, iz = d / 2 - r;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    inner.set(clamp(v.x, -ix, ix), clamp(v.y, -iy, iy), clamp(v.z, -iz, iz));
    v.sub(inner).setLength(r).add(inner);
    const back = v.z / d + 0.5;
    v.x *= 1 - taper * back;
    v.y += dome * (1 - Math.min(1, (2 * v.x) / w) ** 2) * (v.y > 0 ? 1 : 0.25);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** A rounded rod of radius `r` from the origin to `len` along -z (its ends rounded past both points). */
function bone(r: number, len: number, m: THREE.Material, squash = 0.88): THREE.Mesh {
  const geo = new THREE.CapsuleGeometry(r, len, 4, 12);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -len / 2);
  geo.scale(1, squash, 1); // fingers are a little flatter than they are wide
  const b = new THREE.Mesh(geo, m);
  return b;
}

/**
 * Where each joint of a finger must bend for the finger to wrap round a bar of radius `bar` through the origin:
 * the finger starts at (y, z) going toward -z, and each bone ends on the bar's surface further round it.
 * The angles are turns about x, each relative to the bone before it (negative curls the finger under).
 */
function wrapAngles(y: number, z: number, lens: number[], bar: number): number[] {
  const out: number[] = [];
  let py = y, pz = z, prev = 0;
  for (const l of lens) {
    const d = Math.hypot(py, pz);
    let ey: number, ez: number;
    if (d > bar + l || d < Math.abs(bar - l)) {
      // cannot reach the surface: point at the bar's centre
      ey = py - (py / d) * l;
      ez = pz - (pz / d) * l;
    } else {
      const a = (bar * bar - l * l + d * d) / (2 * d), h = Math.sqrt(Math.max(0, bar * bar - a * a));
      const by = (py / d) * a, bz = (pz / d) * a, qy = -pz / d, qz = py / d;
      const round = (yy: number, zz: number): number => {
        const k = Math.atan2(-zz, yy); // 0 on top, growing round the front (-z) and under
        return k < -Math.PI / 2 ? k + Math.PI * 2 : k;
      };
      const y1 = by + qy * h, z1 = bz + qz * h, y2 = by - qy * h, z2 = bz - qz * h;
      [ey, ez] = round(y1, z1) > round(y2, z2) ? [y1, z1] : [y2, z2];
    }
    const abs = Math.atan2(ey - py, -(ez - pz));
    out.push(clamp(abs - prev, -1.9, 0.25));
    prev = abs;
    py = ey;
    pz = ez;
  }
  return out;
}

const hx = new THREE.Vector3(), hy = new THREE.Vector3(), hz = new THREE.Vector3(), hb = new THREE.Matrix4(), wristAt = new THREE.Vector3();
const UP = new THREE.Vector3(0, 0, 1);

interface Digit {
  joints: THREE.Group[];
  shut: number[];
  loose: number[];
  splay: number;
}

/**
 * A hand in a fingerless glove, as in the owner's video: dark cloth over the palm and the first bone of each finger
 * and thumb, grey panels on the back, bare fingertips, a strap at the wrist, and an olive jacket sleeve.
 * Fist space: the thing held runs along x through the origin, the wrist is toward +z, the back of the hand is up (+y),
 * the fingers go over the front (-z) and curl under. `side` is 1 for the right hand (its thumb toward -x), -1 for the
 * left. `grip` is the radius of what the hand closes round.
 */
export function createHand(side: 1 | -1, grip = 0.026, size = 1): Hand {
  const group = new THREE.Group();
  group.name = side > 0 ? 'hand:right' : 'hand:left';
  const fist = new THREE.Group();
  const glove = soft(0x2a2c30, 0.95), panel = soft(0x5c6167, 0.9), hem = soft(0x1b1c1f, 0.95), strap = soft(0x41454b, 0.85);
  const skin = soft(0xd6a283, 0.62), nail = soft(0xe8c3ae, 0.4), sleeve = soft(0x575b41, 1), sleeveDark = soft(0x464a34, 1);
  const g = grip;
  const thumbSide = -side;
  // the palm and back of the hand: domed on top, narrower at the wrist
  const palm = new THREE.Mesh(roundedBox(0.086, 0.03, 0.096, 0.013, 0.006, 0.12), glove);
  palm.position.set(0, g + 0.017, 0.004);
  fist.add(palm);
  // grey panels on the back, and padding over the knuckles
  const back = new THREE.Mesh(roundedBox(0.056, 0.008, 0.05, 0.004, 0.004, 0.1), panel);
  back.position.set(-thumbSide * 0.006, g + 0.034, 0.012);
  fist.add(back);
  const pad = new THREE.Mesh(roundedBox(0.078, 0.012, 0.018, 0.0055, 0.003), glove);
  pad.position.set(0, g + 0.031, -0.03);
  fist.add(pad);
  // four fingers: the first bone in the glove with a dark hem, the rest bare
  const digits: Digit[] = [];
  const LENS = [[0.04, 0.025, 0.021], [0.044, 0.028, 0.022], [0.042, 0.026, 0.021], [0.033, 0.02, 0.018]];
  const RAD = [0.0096, 0.0099, 0.0093, 0.0083];
  const BACKSET = [0.004, 0, 0.003, 0.009];
  for (let i = 0; i < 4; i++) {
    const x = thumbSide * (1.5 - i) * 0.0205, y = g + 0.013, z = -0.04 + BACKSET[i];
    const lens = LENS[i], r = RAD[i];
    const joints: THREE.Group[] = [];
    let parent: THREE.Object3D = fist;
    for (let j = 0; j < 3; j++) {
      const jt = new THREE.Group();
      if (j === 0) jt.position.set(x, y, z);
      else jt.position.set(0, 0, -lens[j - 1]);
      parent.add(jt);
      joints.push(jt);
      parent = jt;
      const rr = r * (1 - j * 0.08);
      jt.add(bone(rr * (j === 0 ? 1.08 : 1), lens[j], j === 0 ? glove : skin));
      if (j === 0) {
        const h = new THREE.Mesh(new THREE.CylinderGeometry(rr * 1.16, rr * 1.16, 0.005, 12), hem);
        h.rotation.x = Math.PI / 2;
        h.scale.set(1, 1, 0.9);
        h.position.z = -lens[0] + 0.002;
        jt.add(h);
      }
      if (j === 2) {
        const n = new THREE.Mesh(new THREE.SphereGeometry(rr * 0.62, 10, 6), nail);
        n.scale.set(1, 0.35, 1.2);
        n.position.set(0, rr * 0.72, -lens[2] * 0.62);
        jt.add(n);
      }
    }
    const shut = wrapAngles(y, z, lens, g + r * 0.9);
    digits.push({ joints, shut, loose: [-0.22, -0.38, -0.22], splay: thumbSide * (1.5 - i) * 0.09 });
  }
  // the thumb: from the heel of the hand, out to the side and down round the near side of what is held
  const thumbJ: THREE.Group[] = [];
  {
    const lens = [0.038, 0.03, 0.026], r = 0.0115;
    let parent: THREE.Object3D = fist;
    for (let j = 0; j < 3; j++) {
      const jt = new THREE.Group();
      jt.rotation.order = 'YXZ';
      if (j === 0) jt.position.set(thumbSide * 0.03, g + 0.008, 0.028);
      else jt.position.set(0, 0, -lens[j - 1]);
      parent.add(jt);
      thumbJ.push(jt);
      parent = jt;
      jt.add(bone(r * (1 - j * 0.1), lens[j], j < 2 ? glove : skin, 0.92));
      if (j === 1) {
        const h = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.05, r * 1.05, 0.005, 12), hem);
        h.rotation.x = Math.PI / 2;
        h.position.z = -lens[1] + 0.002;
        jt.add(h);
      }
      if (j === 2) {
        const n = new THREE.Mesh(new THREE.SphereGeometry(r * 0.6, 10, 6), nail);
        n.scale.set(1, 0.35, 1.15);
        n.position.set(0, r * 0.7, -lens[2] * 0.6);
        jt.add(n);
      }
    }
  }
  // the wrist of the glove, with its strap
  const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.036, 0.042, 16), glove);
  wrist.rotation.x = Math.PI / 2;
  wrist.scale.set(1.15, 1, 0.78);
  wrist.position.set(0, g + 0.014, 0.068);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0375, 0.0375, 0.016, 16), strap);
  band.rotation.x = Math.PI / 2;
  band.scale.set(1.15, 1, 0.8);
  band.position.set(0, g + 0.014, 0.072);
  fist.add(wrist, band);
  // the sleeve: the jacket's cuff at the wrist, then the sleeve back to the elbow (rebuilt when its taper changes)
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.052, 0.05, 18, 1, true), sleeveDark);
  cuff.material.side = THREE.DoubleSide;
  const arm = new THREE.Mesh(new THREE.BufferGeometry(), sleeve);
  let taper = -1;
  const setTaper = (k: number): void => {
    if (Math.abs(k - taper) < 0.02) return;
    taper = k;
    arm.geometry.dispose();
    const geo = new THREE.CylinderGeometry(0.046, 0.062 * k, 1, 24, 12);
    const p = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      // soft folds in the cloth
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
      const fold = 1 + 0.025 * Math.sin(a * 2 + y * 6) + 0.012 * Math.sin(a * 5 - y * 11);
      p.setXYZ(i, x * fold, y, z * fold);
    }
    geo.computeVertexNormals();
    geo.rotateX(-Math.PI / 2); // the narrow end at the wrist (z = 0), the wide end toward the elbow (+z)
    geo.translate(0, 0, 0.5);
    arm.geometry = geo;
  };
  setTaper(1);
  group.add(fist, arm, cuff);
  group.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
  const pose = (open: number): void => {
    for (const d of digits) {
      for (let j = 0; j < 3; j++) d.joints[j].rotation.x = d.shut[j] + (d.loose[j] - d.shut[j]) * open;
      d.joints[0].rotation.y = d.splay * open;
    }
    // the thumb: closed down round the near side and in toward the fingers; open, out wide
    thumbJ[0].rotation.set(-0.55 + 0.5 * open, thumbSide * (0.62 + 0.45 * open), thumbSide * 0.5);
    thumbJ[1].rotation.set(-0.15, -thumbSide * (0.55 - 0.4 * open), 0);
    thumbJ[2].rotation.set(-0.1, -thumbSide * (0.45 - 0.35 * open), 0);
  };
  pose(0);
  return {
    group,
    hold(at, axis, elbow, open = 0, big = 1, roll = 0) {
      const scale = size * big;
      hx.copy(axis).normalize();
      hz.copy(elbow).sub(at);
      hz.addScaledVector(hx, -hz.dot(hx)).normalize();
      if (roll) hz.applyAxisAngle(hx, roll);
      hy.crossVectors(hz, hx).normalize();
      hb.makeBasis(hx, hy, hz);
      fist.quaternion.setFromRotationMatrix(hb);
      fist.position.copy(at);
      fist.scale.setScalar(scale);
      pose(open);
      // the sleeve, bending at the wrist to come from the elbow; a hand drawn large keeps its sleeve life-size at the elbow
      wristAt.copy(at).addScaledVector(hz, 0.085 * scale).addScaledVector(hy, (g + 0.014) * scale);
      hz.copy(elbow).sub(wristAt);
      const far = hz.length();
      hz.normalize();
      arm.position.copy(wristAt).addScaledVector(hz, 0.02 * scale);
      arm.quaternion.setFromUnitVectors(UP, hz);
      // (the sleeve of a hand drawn large grows less than the hand, so it does not hide it)
      const thick = size * (1 + (big - 1) * 0.65);
      setTaper(size / thick);
      arm.scale.set(thick, thick, Math.max(0.05, far - 0.02 * scale));
      cuff.position.copy(wristAt).addScaledVector(hz, 0.02 * scale);
      cuff.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, hz);
      cuff.scale.set(thick, scale, thick);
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
