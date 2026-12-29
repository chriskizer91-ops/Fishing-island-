/**
 * The laptop edition's fisherman. He stands, reaches and holds exactly as in src/props/fisherman.ts (keep the two in
 * step); what differs is his hands: `models/angler/laptop.glb` (`tools/angler_bake/bake.py --laptop`) has black
 * fingerless gloves he always wears, bare finger ends with nails, and long olive sleeves; `dress` below gives them
 * their materials.
 *
 * A whole man (made by `tools/angler_bake/` from MakeHuman's public-domain body), posed here.
 *
 * The one rule: his bones never change length. A hand is told where to go; the arm bends to take it there, the
 * shoulder leans to help, and if the place is out of reach the hand stops short. So whatever he holds has to be
 * brought to where a man's arms can hold it.
 *
 * Every joint's own axes are the world's axes in the rest pose, so a turn is always "how far from rest".
 * Rest: feet at the origin, facing +z, his left hand at +x, arms hanging out in front of him.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export type Side = 'L' | 'R';
/** Fingers: for index, middle, ring and little: [knuckle, middle joint, end joint] in degrees of curl, and how far they spread; the thumb: [across the palm, toward it, middle joint, end joint]. */
export interface Grip { f: [number, number, number][]; spread: number; t: [number, number, number, number] }

const same = (a: number, b: number, c: number): [number, number, number][] => [[a, b, c], [a, b, c], [a, b, c], [a, b, c]];
export const GRIPS: Record<string, Grip> = {
  rest: { f: [[8, 14, 8], [12, 18, 10], [16, 22, 12], [20, 24, 14]], spread: 0, t: [0, 0, 8, 10] },
  open: { f: same(0, 6, 4), spread: 9, t: [-14, 0, 0, 0] },
  /** Round a rod or a butt section. */
  rod: { f: [[56, 72, 38], [62, 76, 40], [66, 78, 42], [70, 78, 44]], spread: 0, t: [62, 28, 28, 32] },
  /** A small knob between the thumb and the first two fingers. */
  knob: { f: [[48, 62, 36], [54, 66, 38], [62, 74, 40], [68, 76, 42]], spread: 0, t: [22, 26, 22, 28] },
  /** A reel's knob (25 mm thick) between the pad of the thumb and the side of the first finger, as in the owner's video; see `Fisherman.pinch`. */
  pinch: { f: [[29, 42, 28], [37, 52, 32], [47, 62, 36], [56, 66, 38]], spread: 0, t: [85, -30, -5, 0] },
  /** A fish's lower jaw: the thumb inside, the fingers curled up under the chin. */
  lip: { f: [[48, 58, 26], [54, 62, 28], [60, 66, 30], [66, 70, 32]], spread: 2, t: [18, 20, 26, 22] },
  /** Under a belly, palm pressed up against it, the fingertips curled up the near side (see `cradle` for one to fit). */
  cradle: { f: [[34, 34, 20], [36, 36, 20], [38, 38, 22], [40, 40, 24]], spread: 2, t: [-12, 4, 10, 10] },
  /** Spread over a big round back, hanging on. */
  over: { f: [[14, 24, 16], [16, 26, 16], [18, 28, 18], [20, 30, 20]], spread: 7, t: [-8, 4, 8, 10] },
  /** Round the narrow part in front of a tail. */
  wrist: { f: [[44, 56, 30], [48, 60, 32], [52, 62, 34], [56, 64, 36]], spread: 1, t: [36, 24, 20, 24] },
};

/** A hand under a fish of this half width (metres): a slim fish is wrapped, a broad one only cupped. */
export function cradle(half: number): Grip {
  const k = Math.max(0, Math.min(1, (half - 0.03) / 0.13));
  const c = (slim: number, broad: number): number => slim + (broad - slim) * k;
  return { f: [0, 1, 2, 3].map((i) => [c(54, 24) + i * 2, c(52, 26) + i * 2, c(30, 14) + i]) as [number, number, number][], spread: c(0, 5), t: [-14, 2, 10, 10] };
}

/** A hand closed over something round of this radius (metres): each finger joint bends by as much as its length covers. */
export function around(r: number): Grip {
  const c = Math.min(76, (0.034 / Math.max(0.02, r + 0.008)) * (180 / Math.PI)), k = Math.min(1, c / 76);
  return { f: [0, 1, 2, 3].map((i) => [c * 0.72 + i * 2, c + i * 2, c * 0.62 + i]) as [number, number, number][], spread: 2 * (1 - k), t: [8 + 34 * k, 12 + 12 * k, 10 + 12 * k, 12 + 12 * k] };
}

/**
 * A hand closed right round a rod or a handle of radius `r` (metres), the thumb laid across the near side of it, as he
 * holds the rod in the owner's video. Use it with `Fisherman.grasp`, which also sets the hand at the depth it needs.
 */
export function wrapped(r: number): Grip {
  // each part of a finger lies along the rod's side: worked out joint by joint from where the rod is in the hand
  // (each finger: how far its knuckle is from the middle one's, along the hand and out of the palm, and its three bones)
  const parts = [[0.0005, -0.0007, 0.0272, 0.0244, 0.0248], [0, 0, 0.0344, 0.027, 0.0253], [-0.0069, -0.0021, 0.0304, 0.0256, 0.0272], [-0.0164, -0.0006, 0.0232, 0.0153, 0.0203]], R = 180 / Math.PI;
  const f = parts.map(([x0, y0, a, b, c], i) => {
    const clear = r + 0.0085 - (i === 3 ? 0.0012 : 0);
    let x = x0, y = y0, way = 0;
    return [a, b, c].map((len) => {
      const dx = -DEEP.back - x, dy = DEEP.out + r - y, far = Math.hypot(dx, dy);
      let to = Math.atan2(dy, dx) - Math.asin(Math.min(1, clear / far));
      if (to < way - 0.5) to += Math.PI * 2;
      const turn = Math.max(0.08, Math.min(1.75, to - way));
      way += turn;
      x += len * Math.cos(way);
      y += len * Math.sin(way);
      return turn * R;
    }) as [number, number, number];
  });
  return { f, spread: 0, t: thumbFor(r) };
}
/** Where a rod lies in a closed hand: this far back from the knuckles, and the palm's thickness there (metres). */
const DEEP = { back: 0.009, out: 0.013 };
/** The thumb: laid across the near side of a rod it can reach round, along the side of a thicker one. */
function thumbFor(r: number): [number, number, number, number] {
  if (r > 0.019) return [-20, -20, 10, 12];
  const k = THREE.MathUtils.clamp((r - 0.0155) / 0.003, 0, 1);
  return [80 + 8 * k, -34 - 11 * k, 2 - 4 * k, 12 - 5 * k];
}

const v = () => new THREE.Vector3();
const q = () => new THREE.Quaternion();
const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
const a = v(), b = v(), c = v(), d = v(), e = v();
/** The turn that takes direction `f0` with side `s0` to `f1` with side `s1`. */
function turn(f0: THREE.Vector3, s0: THREE.Vector3, f1: THREE.Vector3, s1: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  const frame = (f: THREE.Vector3, s: THREE.Vector3, m: THREE.Matrix4): THREE.Matrix4 => {
    a.copy(f).normalize();
    b.copy(s).addScaledVector(a, -s.dot(a)).normalize();
    return m.makeBasis(a, b, c.crossVectors(a, b));
  };
  frame(f0, s0, m1);
  frame(f1, s1, m2);
  return out.setFromRotationMatrix(m2.multiply(m1.transpose()));
}

interface Arm {
  /** Rest places of the shoulder, elbow, wrist and middle knuckle (metres). */
  S: THREE.Vector3; E: THREE.Vector3; W: THREE.Vector3; K: THREE.Vector3;
  upper: number; fore: number;
  bend: THREE.Vector3;
  /** Rest: the way the fingers point, and the way the palm faces. */
  fingers: THREE.Vector3; palm: THREE.Vector3;
}

/**
 * What his hands and sleeves are made of. Skin lets light in: it comes out again a little way off, reddened, so the
 * edge of a shadow on a finger is soft and red, not grey. (Done by letting red light reach further round than blue.)
 */
function dress(mesh: THREE.SkinnedMesh): void {
  const kind = ['fingers', 'gloves', 'sleeves'].find((k) => mesh.name.includes(k));
  if (!kind) return;
  const was = mesh.material as THREE.MeshStandardMaterial;
  const m = new THREE.MeshPhysicalMaterial({
    map: was.map, normalMap: was.normalMap, normalScale: was.normalScale, roughnessMap: was.roughnessMap, aoMap: was.aoMap, metalness: 0, roughness: 1,
  });
  for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 8;
  if (kind === 'fingers') {
    // (a thin film of water over them)
    Object.assign(m, { clearcoat: 0.32, clearcoatRoughness: 0.3, ior: 1.42 });
    m.onBeforeCompile = (shader) => {
      const chunk = THREE.ShaderChunk.lights_physical_pars_fragment;
      const at = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution ) * ( 1.0 - F );';
      if (!chunk.includes(at)) return; // (another version of three.js: plain skin)
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>', chunk.replace(at, `
        vec3 wrapBy = vec3( 0.34, 0.12, 0.06 );
        vec3 wrapped = clamp( ( vec3( dot( geometryNormal, directLight.direction ) ) + wrapBy ) / ( 1.0 + wrapBy ), 0.0, 1.0 ) * directLight.color;
        reflectedLight.directDiffuse += wrapped * BRDF_Lambert( material.diffuseContribution ) * ( 1.0 - F );`));
    };
    m.customProgramCacheKey = () => 'skin lets light in';
  } else if (kind === 'gloves') Object.assign(m, { sheen: 1, sheenColor: new THREE.Color(0.055, 0.05, 0.048), sheenRoughness: 0.55 });
  else Object.assign(m, { sheen: 1, sheenColor: new THREE.Color(0.06, 0.065, 0.045), sheenRoughness: 0.6 });
  if (kind === 'sleeves') m.side = THREE.DoubleSide; // (deep in a bent elbow the inside of a fold can show)
  m.vertexColors = !!mesh.geometry.getAttribute('color'); // (the hollows between the folds)
  mesh.material = m;
  was.dispose();
}

export class Fisherman {
  readonly group = new THREE.Group();
  readonly bones: Record<string, THREE.Bone> = {};
  private readonly rest: Record<string, THREE.Vector3> = {};
  private readonly turned: Record<string, THREE.Quaternion> = {};
  private readonly arms: Record<Side, Arm>;
  readonly skins: THREE.SkinnedMesh[] = [];

  constructor(scene: THREE.Object3D) {
    this.group.add(scene);
    scene.updateWorldMatrix(true, true);
    scene.traverse((o) => {
      if ((o as THREE.Bone).isBone) {
        // (the loader drops the dot from a joint's name)
        const n = o.name.replace(/([LR])$/, '.$1').replace('..', '.');
        this.bones[n] = o as THREE.Bone;
        this.rest[n] = o.getWorldPosition(v());
        this.turned[n] = q();
      }
      const s = o as THREE.SkinnedMesh;
      if (s.isSkinnedMesh) {
        s.castShadow = s.receiveShadow = true;
        s.frustumCulled = false;
        dress(s);
        this.skins.push(s);
      }
    });
    const arm = (s: Side): Arm => {
      const at = (n: string): THREE.Vector3 => this.rest[`${n}.${s}`];
      const S = at('upperarm01'), E = at('lowerarm01'), W = at('wrist'), K = at('finger3-1');
      const fingers = K.clone().sub(W).normalize();
      // (from the index side to the little finger's, across the hand: on the left hand that turns out of its back)
      const palm = v().crossVectors(at('finger2-1').clone().sub(W), at('finger5-1').clone().sub(W)).normalize().multiplyScalar(s === 'L' ? -1 : 1);
      return { S, E, W, K, upper: S.distanceTo(E), fore: E.distanceTo(W), bend: v().crossVectors(E.clone().sub(S), W.clone().sub(E)).normalize(), fingers, palm };
    };
    this.arms = { L: arm('L'), R: arm('R') };
  }

  /** In the laptop edition he wears his gloves always: asking for bare hands changes nothing. */
  set gloves(_on: boolean) {
    for (const s of this.skins) if (s.name.includes('gloves')) s.visible = true;
  }

  /** How far his hand's middle can be from his shoulder (metres). */
  get reach(): number {
    const l = this.arms.L;
    return l.upper + l.fore + l.W.distanceTo(l.K);
  }

  /** Turn a joint to `w` (its whole turn from rest, seen from his own space). Parents first. */
  private set(n: string, w: THREE.Quaternion): void {
    const o = this.bones[n];
    this.turned[n].copy(w);
    const p = this.nameOf(o.parent);
    if (p) o.quaternion.copy(this.turned[p]).invert().multiply(w);
    else o.quaternion.copy(w);
  }
  private nameOf(o: THREE.Object3D | null): string | null {
    return o && (o as THREE.Bone).isBone ? o.name.replace(/([LR])$/, '.$1') : null;
  }
  /** Where a joint is now, in his own space. */
  at(n: string, out = v()): THREE.Vector3 {
    this.bones[n].updateWorldMatrix(true, false);
    return this.group.worldToLocal(out.setFromMatrixPosition(this.bones[n].matrixWorld));
  }

  /**
   * How he stands. `bow` leans his back forward, `side` to his left, `twist` turns his shoulders to his left (radians);
   * `sink` bends his knees (metres); `forward` pushes his hips out over his toes (metres), to lean over something; `look` is where his face points (his own space).
   */
  stand(o: { bow?: number; side?: number; twist?: number; sink?: number; forward?: number; look?: THREE.Vector3 } = {}): void {
    const { bow = 0, side = 0, twist = 0, sink = 0, forward = 0, look } = o;
    for (const n in this.turned) this.turned[n].identity();
    const root = this.bones['root'];
    root.position.copy(this.rest['root']);
    root.position.y -= sink;
    root.position.z -= 0.16 * Math.sin(Math.max(0, bow)) + sink * 0.25;
    root.position.z += forward;
    const w = q(), eu = new THREE.Euler();
    this.set('root', w.setFromEuler(eu.set(bow * 0.35, twist * 0.2, -side * 0.25)));
    const back = ['spine05', 'spine04', 'spine03', 'spine02', 'spine01'];
    back.forEach((n, i) => {
      const k = (i + 1) / back.length;
      this.set(n, w.setFromEuler(eu.set(bow * (0.35 + 0.65 * k), twist * (0.2 + 0.8 * k), -side * (0.25 + 0.75 * k), 'YXZ')));
    });
    // the head: most of the way toward what he looks at
    const chest = this.turned['spine01'];
    const hd = q();
    if (look) {
      d.copy(look).sub(this.at('head', e));
      const yaw = THREE.MathUtils.clamp(Math.atan2(d.x, d.z), -1.1, 1.1), pitch = THREE.MathUtils.clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.6, 0.75);
      hd.setFromEuler(eu.set(pitch, yaw, -side * 0.3, 'YXZ'));
    } else hd.copy(chest);
    this.set('neck01', w.copy(chest).slerp(hd, 0.35));
    this.set('neck02', w.copy(chest).slerp(hd, 0.65));
    this.set('head', hd);
    // the legs: feet stay where they are, knees go forward
    for (const s of ['L', 'R'] as const) {
      this.set(`pelvis.${s}`, this.turned['root']);
      const hip = this.at(`upperleg01.${s}`, v()), foot = this.rest[`foot.${s}`], H0 = this.rest[`upperleg01.${s}`], K0 = this.rest[`lowerleg01.${s}`];
      const l1 = H0.distanceTo(K0), l2 = K0.distanceTo(foot);
      const { mid } = bend2(hip, foot, l1, l2, d.set(s === 'L' ? 0.12 : -0.12, 0, 1));
      const x = v().set(1, 0, 0);
      const up = turn(v().copy(K0).sub(H0), x, v().copy(mid).sub(hip), x, q());
      const lo = turn(v().copy(foot).sub(K0), x, v().copy(foot).sub(mid), x, q());
      this.set(`upperleg01.${s}`, up);
      this.set(`upperleg02.${s}`, up);
      this.set(`lowerleg01.${s}`, lo);
      this.set(`lowerleg02.${s}`, lo);
      this.set(`foot.${s}`, w.identity());
    }
  }

  /** Where the wrist must be for the middle of the palm to be at `at`. */
  private wristFor(m: Arm, turnH: THREE.Quaternion, at: THREE.Vector3): THREE.Vector3 {
    // (the palm's middle is most of the way to the knuckles, and a little out from the bones)
    const palmAt = v().copy(m.K).sub(m.W).multiplyScalar(0.72).addScaledVector(m.palm, 0.026);
    return v().copy(at).sub(palmAt.applyQuaternion(turnH));
  }
  /** How far out of his reach a hold is as he stands now (0 or less = he can). Quick: nothing is moved. */
  beyond(s: Side, at: THREE.Vector3, fingers: THREE.Vector3, palm: THREE.Vector3): number {
    const m = this.arms[s];
    const wrist = this.wristFor(m, turn(m.fingers, m.palm, fingers, palm, q()), at);
    // (the shoulder joint as it would be with the collarbone at rest, plus what a stretch of the shoulder gives)
    const chest = this.turned['spine01'];
    const S = v().copy(this.rest[`upperarm01.${s}`]).sub(this.rest['spine01']).applyQuaternion(chest).add(this.at('spine01', d));
    return wrist.distanceTo(S) - (m.upper + m.fore) * 0.985 - 0.04;
  }

  /**
   * Send a hand to hold something. `at` is where the middle of the palm goes (his own space), `fingers` the way the
   * hand points from wrist to knuckles, `palm` the way the palm faces, `elbow` the way the elbow should stick out.
   * Returns how far short the hand stopped (0 = it got there).
   */
  hand(s: Side, at: THREE.Vector3, fingers: THREE.Vector3, palm: THREE.Vector3, elbow: THREE.Vector3, grip: Grip): number {
    const m = this.arms[s];
    const turnH = turn(m.fingers, m.palm, fingers, palm, q());
    const wrist = this.wristFor(m, turnH, at);
    // the shoulder goes a little way with a long reach
    const chest = this.turned['spine01'];
    this.set(`clavicle.${s}`, chest);
    this.set(`shoulder01.${s}`, chest);
    let S = this.at(`upperarm01.${s}`, v());
    const full = m.upper + m.fore;
    const far = wrist.distanceTo(S);
    const hitch = THREE.MathUtils.clamp((far - full * 0.86) / (full * 0.3), 0, 1);
    if (hitch > 0) {
      const root = this.at(`clavicle.${s}`, v());
      const from = v().copy(S).sub(root), to = v().copy(wrist).sub(root).normalize().multiplyScalar(from.length());
      const w = q().setFromUnitVectors(v().copy(from).normalize(), v().copy(from).lerp(to, 0.42 * hitch).normalize()).multiply(chest);
      this.set(`clavicle.${s}`, w);
      this.set(`shoulder01.${s}`, w);
      S = this.at(`upperarm01.${s}`, v());
    }
    const { mid, end, short } = bend2(S, wrist, m.upper, m.fore, elbow);
    const n = v().crossVectors(v().copy(mid).sub(S), v().copy(end).sub(mid));
    if (n.lengthSq() < 1e-8) n.crossVectors(v().copy(end).sub(S), elbow).negate();
    n.normalize();
    const up = turn(v().copy(m.E).sub(m.S), m.bend, v().copy(mid).sub(S), n, q());
    const lo = turn(v().copy(m.W).sub(m.E), m.bend, v().copy(end).sub(mid), n, q());
    this.set(`upperarm01.${s}`, up);
    this.set(`upperarm02.${s}`, q().copy(up).slerp(lo, 0.12));
    this.set(`lowerarm01.${s}`, lo);
    // the forearm's two bones roll with the hand
    const axis = v().copy(end).sub(mid).normalize();
    const rel = q().copy(turnH).multiply(q().copy(lo).invert());
    const p = rel.x * axis.x + rel.y * axis.y + rel.z * axis.z;
    const twist = 2 * Math.atan2(p, rel.w);
    const tw = Math.atan2(Math.sin(twist), Math.cos(twist));
    this.set(`lowerarm02.${s}`, q().setFromAxisAngle(axis, tw * 0.62).multiply(lo));
    this.set(`wrist.${s}`, turnH);
    this.fingers(s, grip);
    return short;
  }

  /**
   * Close a hand round a rod: `centre` is a point on the rod's middle line, `rod` the way it goes past his thumb, `palm`
   * the way the palm faces, `r` the rod's radius (metres).
   */
  grasp(s: Side, centre: THREE.Vector3, rod: THREE.Vector3, palm: THREE.Vector3, elbow: THREE.Vector3, r: number, grip: Grip = wrapped(r)): number {
    const m = this.arms[s];
    const d = v().copy(rod).normalize(), p = v().copy(palm).addScaledVector(d, -palm.dot(d)).normalize();
    const f = s === 'R' ? v().crossVectors(p, d) : v().crossVectors(d, p);
    // (`hand` wants the middle of the palm: see wristFor)
    const at = v().copy(centre).addScaledVector(f, -(m.K.distanceTo(m.W) * 0.28 - DEEP.back)).addScaledVector(p, 0.026 - DEEP.out - r);
    return this.hand(s, at, f, p, elbow, grip);
  }

  /** Take a knob between thumb and first finger: `knob` is its middle, `fingers` and `palm` as for `hand`. */
  pinch(s: Side, knob: THREE.Vector3, fingers: THREE.Vector3, palm: THREE.Vector3, elbow: THREE.Vector3, grip: Grip = GRIPS.pinch): number {
    const f = v().copy(fingers).normalize(), p = v().copy(palm).addScaledVector(f, -palm.dot(f)).normalize();
    const thumb = s === 'L' ? v().crossVectors(p, f) : v().crossVectors(f, p);
    const at = v().copy(knob).addScaledVector(f, -0.039).addScaledVector(p, -0.0225).addScaledVector(thumb, -0.0324);
    return this.hand(s, at, f, p, elbow, grip);
  }

  private fingers(s: Side, g: Grip): void {
    const m = this.arms[s];
    const R = Math.PI / 180;
    const sign = s === 'L' ? 1 : -1;
    const across = v().crossVectors(m.fingers, m.palm).normalize();
    const w = q(), k = q();
    for (let i = 0; i < 4; i++) {
      const mc = `metacarpal${i + 1}.${s}`;
      this.bones[mc].quaternion.identity();
      this.turned[mc].copy(this.turned[`wrist.${s}`]);
      // each finger bends about the line across its own length
      const f = i + 2;
      const along = v().copy(this.rest[`finger${f}-2.${s}`]).sub(this.rest[`finger${f}-1.${s}`]).normalize();
      const hinge = v().crossVectors(along, m.palm).normalize();
      const fan = (1.5 - i) * g.spread * R * sign;
      for (let j = 0; j < 3; j++) {
        w.setFromAxisAngle(hinge, g.f[i][j] * R);
        if (j === 0) w.premultiply(k.setFromAxisAngle(m.palm, fan));
        this.bones[`finger${f}-${j + 1}.${s}`].quaternion.copy(w);
      }
    }
    // the thumb: swings across in front of the palm, turns in toward it, and bends
    const along = v().copy(this.rest[`finger1-2.${s}`]).sub(this.rest[`finger1-1.${s}`]).normalize();
    const hinge = v().crossVectors(along, v().copy(m.palm).addScaledVector(across, 0)).normalize();
    w.setFromAxisAngle(m.fingers, sign * g.t[0] * R).multiply(k.setFromAxisAngle(hinge, g.t[1] * R));
    this.bones[`finger1-1.${s}`].quaternion.copy(w);
    this.bones[`finger1-2.${s}`].quaternion.setFromAxisAngle(hinge, g.t[2] * R);
    this.bones[`finger1-3.${s}`].quaternion.setFromAxisAngle(hinge, g.t[3] * R);
  }
}

/** Two bones from `from` toward `to`: where the middle joint goes, bending the way `out` points; `end` is where the far end really gets to. */
function bend2(from: THREE.Vector3, to: THREE.Vector3, l1: number, l2: number, out: THREE.Vector3): { mid: THREE.Vector3; end: THREE.Vector3; short: number } {
  const dir = v().copy(to).sub(from);
  const far = dir.length();
  dir.multiplyScalar(1 / Math.max(1e-6, far));
  const D = THREE.MathUtils.clamp(far, Math.abs(l1 - l2) * 1.05 + 0.02, (l1 + l2) * 0.985);
  const side = v().copy(out).addScaledVector(dir, -out.dot(dir)).normalize();
  const x = (l1 * l1 - l2 * l2 + D * D) / (2 * D);
  const mid = v().copy(from).addScaledVector(dir, x).addScaledVector(side, Math.sqrt(Math.max(0, l1 * l1 - x * x)));
  return { mid, end: v().copy(from).addScaledVector(dir, D), short: Math.max(0, far - D) };
}

/** Unpack him from the file's bytes. */
export async function loadFisherman(bytes: ArrayBuffer): Promise<Fisherman> {
  // (his pictures are loaded as plain pictures: the page he is shown on may not allow any other way)
  const loader = new GLTFLoader().register((parser) => {
    parser.textureLoader = new THREE.TextureLoader(parser.options.manager) as never;
    return { name: 'plain pictures' };
  });
  const g = await loader.parseAsync(bytes, '');
  return new Fisherman(g.scene);
}
