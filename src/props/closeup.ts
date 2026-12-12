/**
 * What is seen through the angler's own eyes when a fish is landed (the owner's
 * second video, 2026-12-09): two gloved hands, the worn wooden side of the boat
 * across the bottom of the view, and a pale shoal with dark rocks under clear
 * water. All in the plain flat-faced style; the fish and the water do the rest.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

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
/**
 * Wood painted in code, for the rail and deck in the catch: grain running along the board, a few knots, and (for
 * the cap rail) varnish worn back to pale grey wood where hands and rods rub it, as on the boat in his video.
 * `planks` > 0 draws that many boards across the picture with dark seams between them (the deck).
 */
function woodTexture(seed: number, base: number, dark: number, worn: number, wear: number, planks = 0): THREE.CanvasTexture {
  const W = 1024, H = 128;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d') as CanvasRenderingContext2D;
  let r = seed * 7919 + 1;
  const rnd = (): number => ((r = (r * 16807) % 2147483647) / 2147483647);
  const img = g.createImageData(W, H);
  const cb = new THREE.Color(base), cd = new THREE.Color(dark), cw = new THREE.Color(worn), c = new THREE.Color();
  // the grain: long wavy streaks along the board, and a few knots that the streaks swirl round
  const knots = Array.from({ length: 3 }, () => [rnd() * W, rnd() * H, 6 + rnd() * 10]);
  const phase = Array.from({ length: 6 }, () => rnd() * 100);
  // where the varnish is worn: soft blotches, more of them along the edges
  const blots = Array.from({ length: Math.round(18 * wear) }, () => [rnd() * W, rnd() < 0.5 ? rnd() * H * 0.3 : H - rnd() * H * 0.3, 20 + rnd() * 90, 4 + rnd() * 18]);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let yy = y;
      for (const [kx, ky, kr] of knots) {
        const dx = (x - kx) / (kr * 3), dy = (y - ky) / kr, d2 = dx * dx + dy * dy;
        yy += (y - ky) * 2.5 * Math.exp(-d2);
      }
      const streak = Math.sin(yy * 0.2 + Math.sin(x * 0.004 + phase[0]) * 5 + Math.sin(x * 0.017 + phase[1]) * 1.2) * 0.5 + 0.5;
      const fine = Math.sin(yy * 0.9 + Math.sin(x * 0.011 + phase[2]) * 3) * 0.5 + 0.5;
      let k = Math.pow(streak, 4) * 0.4 + fine * 0.08 + Math.sin(x * 0.002 + phase[3]) * 0.08;
      for (const [kx, ky, kr] of knots) {
        const d = Math.hypot((x - kx) / 1.6, y - ky);
        if (d < kr) k += (1 - d / kr) * 0.9;
      }
      c.copy(cb).lerp(cd, Math.max(0, Math.min(1, k)));
      let w = 0;
      for (const [bx, by, bw, bh] of blots) {
        const dx = (x - bx) / bw, dy = (y - by) / bh;
        w = Math.max(w, 1 - (dx * dx + dy * dy));
      }
      if (w > 0) c.lerp(cw, Math.min(0.85, w * 1.6) * (0.7 + 0.3 * fine));
      let seam = 1;
      if (planks > 0) {
        const p = (y / H) * planks, f = p - Math.floor(p);
        if (f < 0.06) seam = 0.25;
        c.multiplyScalar(0.9 + 0.2 * (((Math.floor(p) * 37) % 7) / 7));
      }
      const o = (y * W + x) * 4;
      img.data[o] = c.r * 255 * seam; img.data[o + 1] = c.g * 255 * seam; img.data[o + 2] = c.b * 255 * seam; img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** A board with softly rounded edges, its wood running along x, the picture repeated every `every` metres. */
function board(w: number, h: number, d: number, x: number, y: number, z: number, tex: THREE.Texture, rough: number, every = 2.2, radius = 0.012): THREE.Mesh {
  const geo = new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, h / 2.2, d / 2.2));
  const t = tex.clone();
  t.needsUpdate = true;
  t.repeat.set(w / every, 1);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, roughness: rough, metalness: 0 }));
  m.position.set(x, y, z);
  return m;
}

/**
 * The boat's side seen from the angler's place, as in his video: a varnished cap rail, worn back to grey wood in
 * patches, a step down to an inner rail, the planked inside of the hull with its ribs, and a deck of narrow boards
 * with dark seams. Long enough to run out of sight both ways. +z is inboard, toward him.
 */
export function createCatchRail(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'catch:rail';
  const L = 9;
  const varnish = woodTexture(3, 0xc39a68, 0x93693f, 0xc9c4b6, 2.0);
  const inner = woodTexture(5, 0xae8152, 0x76532f, 0xb8ae9a, 0.9);
  const hull = woodTexture(8, 0x96704a, 0x5e4228, 0xa89c86, 0.6);
  const deck = woodTexture(13, 0xb48a5a, 0x7a5634, 0xc8b496, 0.3, 6);
  // the cap rail, and the inner rail a step lower and further in
  group.add(board(L, 0.045, 0.15, 0, -0.022, 0.075, varnish, 0.62));
  group.add(board(L, 0.05, 0.1, 0, -0.06, 0.19, inner, 0.55));
  // an outer rubbing strake, and the hull falling away outside
  group.add(board(L, 0.07, 0.035, 0, -0.085, -0.012, hull, 0.7));
  group.add(board(L, 1.2, 0.05, 0, -0.68, 0.025, hull, 0.8, 2.2, 0.01));
  // inside: upright planking with ribs, down to the deck
  group.add(board(L, 0.4, 0.04, 0, -0.25, 0.25, inner, 0.7, 2.2, 0.008));
  for (let i = -8; i <= 8; i++) group.add(board(0.05, 0.36, 0.045, i * 0.52 + 0.2, -0.25, 0.285, inner, 0.6, 0.5));
  // the deck: one long run of narrow boards
  const deckBoards = board(L, 0.03, 3.2, 0, -0.44, 1.9, deck, 0.75, 2.2, 0.004);
  ((deckBoards.material as THREE.MeshStandardMaterial).map as THREE.Texture).repeat.set(L / 2.2, 3.2 / 0.7);
  group.add(deckBoards);
  group.traverse((o) => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).castShadow = true; (o as THREE.Mesh).receiveShadow = true; } });
  return group;
}

/**
 * A sandy shoal under the water where the fish is brought in: three and a half metres or so down, level for a good way
 * out and then falling away all round, mottled with darker patches. The clear water over it shows turquoise, with
 * the sunlight dancing on the bottom.
 */
export function createShoal(depth = 3.6, reach = 60): THREE.Mesh {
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
  const sand = new THREE.Color(0xbcc6c2), patch = new THREE.Color(0x40524a), c = new THREE.Color();
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const put = (x: number, z: number, rad: number): void => {
    const n = noise(x * 0.3 + 9, z * 0.3 + 4) * 0.6 + noise(x * 1.1, z * 1.1) * 0.4;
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

/**
 * A rounded boulder for the sea floor in the catch: smooth and lumpy rather than cut flat, darker underneath, with a
 * paler crust of weed on top, as the rocks under the clear water in his video. `size` is its width in metres.
 */
export function createBoulder(seed: number, size = 1.4): THREE.Mesh {
  const raw = new THREE.IcosahedronGeometry(0.5, 4);
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const geo = mergeVertices(raw);
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  const lump = (x: number, y: number, z: number): number =>
    Math.sin(x * 3.1 + seed) * Math.sin(y * 2.7 + seed * 1.7) * Math.sin(z * 3.3 + seed * 0.6) * 0.5 +
    Math.sin(x * 7.3 - seed * 0.4) * Math.sin(y * 6.1 + seed) * Math.sin(z * 6.9 - seed * 1.3) * 0.18;
  const col: number[] = [];
  const low = new THREE.Color(0x1f2a2a), high = new THREE.Color(0x58664e), c = new THREE.Color();
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const r = 0.5 * (1 + 0.3 * lump(v.x * 2, v.y * 2, v.z * 2));
    // squat: wide and flat-bottomed, as rocks settle
    const y = v.y < -0.2 ? -0.2 + (v.y + 0.2) * 0.25 : v.y;
    p.setXYZ(i, v.x * r * (1 + 0.25 * Math.sin(seed)), y * r * 0.62, v.z * r);
    c.copy(low).lerp(high, Math.max(0, Math.min(1, v.y * 0.9 + 0.35 + 0.25 * lump(v.z * 5, v.x * 5, v.y * 5))));
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
  mesh.scale.setScalar(size);
  mesh.rotation.y = seed;
  mesh.name = 'catch:boulder';
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * The bottom under the catch: many rocks, most small, a few big, each a dark clump furred with weed and paler
 * where the light falls on top, as the bottom of the clear water in his video. Six shapes, each drawn in one go
 * however many times it is used. `place` sets them down: `bottom(x, z)` gives the floor's height there.
 */
export interface RockField {
  group: THREE.Group;
  place(centreX: number, centreZ: number, scale: number, bottom: (x: number, z: number) => number): void;
}
export function createRockField(count = 56): RockField {
  const group = new THREE.Group();
  group.name = 'catch:rocks';
  let seed = 913;
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const shapes = [11, 23, 37, 53, 71, 89].map((k) => rockShape(k));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, metalness: 0 });
  // where each goes, round the middle (x across, z out from him), how big, how turned
  const spots: { x: number; z: number; size: number; turn: number; shape: number }[] = [];
  for (let i = 0; i < count; i++) {
    const big = rnd() < 0.18;
    spots.push({
      x: (rnd() - 0.5) * 16,
      z: 3 - rnd() * 14,
      size: big ? 0.9 + rnd() * 0.9 : 0.25 + Math.pow(rnd(), 1.6) * 0.6,
      turn: rnd() * Math.PI * 2,
      shape: Math.floor(rnd() * shapes.length),
    });
  }
  const meshes = shapes.map((geo, k) => {
    const n = spots.filter((p) => p.shape === k).length;
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
    m.count = n;
    m.receiveShadow = true;
    m.frustumCulled = false;
    group.add(m);
    return m;
  });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), at = new THREE.Vector3(), sc = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  return {
    group,
    place(cx, cz, scale, bottom) {
      const used = shapes.map(() => 0);
      for (const p of spots) {
        const x = cx + p.x, z = cz + p.z, s = p.size * scale;
        // (settled into the sand a little)
        at.set(x, bottom(x, z) - 0.08 * s, z);
        q.setFromAxisAngle(Y, p.turn);
        sc.set(s, s, s);
        meshes[p.shape].setMatrixAt(used[p.shape]++, m4.compose(at, q, sc));
      }
      for (const m of meshes) m.instanceMatrix.needsUpdate = true;
    },
  };
}

/** One rock, a metre across: a squat lumpy clump, its surface broken into knobs of weed, dark below and pale on top. */
function rockShape(seed: number): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(0.5, 4);
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const geo = mergeVertices(raw);
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  const wave = (x: number, y: number, z: number, f: number, o: number): number => Math.sin(x * f + o) * Math.sin(y * f * 0.9 + o * 1.7) * Math.sin(z * f * 1.1 - o * 0.6);
  const col: number[] = [];
  const dark = new THREE.Color(0x26363c), weed = new THREE.Color(0x3a4e4c), crust = new THREE.Color(0x66766e), silt = new THREE.Color(0x9eaaa6), c = new THREE.Color();
  const v = new THREE.Vector3();
  const stretch = 0.8 + 0.5 * ((seed * 0.37) % 1);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    // big lumps, then knobs, then a fine fur of weed
    const lump = wave(v.x, v.y, v.z, 3.1, seed) * 0.5 + wave(v.x, v.y, v.z, 7.3, seed * 0.4) * 0.2;
    const knob = wave(v.x, v.y, v.z, 17, seed * 1.3) * 0.07 + wave(v.x, v.y, v.z, 31, seed * 2.1) * 0.035;
    const r = 0.5 * (1 + 0.32 * lump + knob);
    const y = v.y < -0.15 ? -0.15 + (v.y + 0.15) * 0.2 : v.y;
    p.setXYZ(i, v.x * r * stretch, y * r, v.z * r);
    // dark in its hollows and underneath, weed green on its sides, a pale crust where the light falls on top
    const top = Math.max(0, Math.min(1, v.y * 1.1 + 0.25 + 0.3 * lump));
    c.copy(dark).lerp(weed, Math.max(0, Math.min(1, 0.4 + knob * 6 + 0.3 * lump)));
    c.lerp(crust, top * top * 0.85);
    // (its foot dusted with sand, so it rises softly out of the bottom rather than sitting on it like a cut-out)
    c.lerp(silt, Math.max(0, Math.min(1, (0.05 - v.y) * 2.5)) * 0.75);
    // (and a speckle, so it never reads as one flat colour)
    const speck = 0.85 + 0.3 * Math.abs(wave(v.x, v.y, v.z, 53, seed * 3.3));
    col.push(c.r * speck, c.g * speck, c.b * speck);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}
