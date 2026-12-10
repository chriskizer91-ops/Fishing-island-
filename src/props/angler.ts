/**
 * The angler: the player's figure, holding the rod.
 *
 * Where it came from: the body is the castaway of Raft Simulation
 * (`raft-simulation/src/people/`), that game's own third-person body for the
 * player: a young man in a straw hat, about 2,900 triangles, four draw calls.
 * His skeleton comes with a "pose language": you say where each wrist should
 * be, which way the elbows point and how the back leans, and the arms and
 * legs are solved to fit. The files are in `castaway/`, brought over as they
 * are. (Sandcastle Cays has no figure of the player: it is first-person.)
 *
 * New here: the fishing poses (idle, charge, cast, wait, fight), turning to
 * aim, and holding the rod. The rod is placed by this file (so its tip is
 * always known exactly, body or no body) and the hands are then sent to the
 * grip, the butt and the reel handle.
 *
 * The body unpacks its pictures when the page starts, which takes a moment:
 * until then only the rod is shown. `ready` tells you when he is there.
 *
 * Angler space: feet at the origin, facing -Z, +X to his right, metres.
 */
import * as THREE from 'three';
import type { RodId } from '../game/tackle';
import { clamp, mix, smooth } from './build';
import { buildBody, type Body, type Pose as BodyPose } from './castaway/body.js';
import castawayData from './castaway/castaway-man-A.js';
import { createRod, type RodModel } from './rod';

export type Pose = 'idle' | 'charge' | 'cast' | 'wait' | 'fight';

export interface Angler {
  readonly group: THREE.Group; // feet at the group's origin, facing -Z
  setRod(id: RodId): void;
  /** Turn to aim: radians, 0 = straight out along -Z, positive = to the right (+X). */
  setAim(yaw: number): void;
  /** What the body and rod are doing. `amount` is 0..1: cast power while charging, progress of the throw while casting. */
  setPose(pose: Pose, amount?: number): void;
  /** Bend the rod toward a point in world space; strain 0 (slack) to 1 (about to break). */
  setStrain(strain: number, toward: THREE.Vector3): void;
  /** Where the line leaves the rod tip, in world space. */
  tip(out: THREE.Vector3): THREE.Vector3;
  update(dt: number): void;
  /** Done when the body has unpacked its pictures and is on show (the rod works before that). */
  readonly ready: Promise<void>;
  /** Triangles on show: the body and the rod in hand. */
  readonly triangles: number;
}

const DEG = Math.PI / 180;

/** Everything a pose says, as plain numbers, so one pose can glide into the next. */
interface Stance {
  /** Where the upper hand holds the rod (angler space). */
  gx: number;
  gy: number;
  gz: number;
  /** The rod's angle above level (past 90 it leans back over the shoulder), and its swing to the right. */
  el: number;
  az: number;
  /** The back: lean forward (+) or back (-), and twist to the right (+). */
  lean: number;
  twist: number;
  /** Where the other hand is: 1 = on the butt of the rod; 1 = on the reel handle. Both 0 = hanging at his side. */
  butt: number;
  reel: number;
  /** 1 = elbows up and out, for a swing over the shoulder. */
  high: number;
  /** How far he sinks at the knees (metres), and how far the left foot steps forward. */
  sink: number;
  step: number;
  /** Head: nod down (+) / up (-). */
  nod: number;
  /** The rod's own spring during a cast (-1..1, added to the strain). */
  flex: number;
}
const KEYS: (keyof Stance)[] = ['gx', 'gy', 'gz', 'el', 'az', 'lean', 'twist', 'butt', 'reel', 'high', 'sink', 'step', 'nod', 'flex'];

const IDLE: Stance = { gx: 0.25, gy: 1.0, gz: -0.2, el: 70 * DEG, az: 0.1, lean: 0, twist: 0, butt: 0, reel: 0, high: 0, sink: 0, step: 0, nod: 0, flex: 0 };
const WAIT: Stance = { gx: 0.15, gy: 1.03, gz: -0.3, el: 32 * DEG, az: -0.04, lean: 0.04, twist: 0, butt: 0, reel: 1, high: 0, sink: 0.01, step: 0.06, nod: 0.08, flex: 0 };
const CHARGE0: Stance = { gx: 0.22, gy: 1.22, gz: -0.22, el: 82 * DEG, az: 0, lean: 0, twist: 0, butt: 1, reel: 0, high: 0.3, sink: 0.01, step: 0.1, nod: 0, flex: 0 };
const CHARGE1: Stance = { gx: 0.34, gy: 1.6, gz: 0.02, el: 150 * DEG, az: -0.28, lean: -0.2, twist: 0.3, butt: 1, reel: 0, high: 1, sink: 0.04, step: 0.14, nod: -0.1, flex: 0 };
const CAST1: Stance = { gx: 0.16, gy: 1.24, gz: -0.5, el: 36 * DEG, az: 0, lean: 0.32, twist: -0.12, butt: 1, reel: 0, high: 0.1, sink: 0.05, step: 0.2, nod: 0, flex: 0 };
const FIGHT: Stance = { gx: 0.1, gy: 1.1, gz: -0.26, el: 58 * DEG, az: 0, lean: -0.1, twist: 0, butt: 0, reel: 1, high: 0, sink: 0.05, step: 0.16, nod: 0.05, flex: 0 };

function blend(out: Stance, a: Stance, b: Stance, t: number): Stance {
  for (const k of KEYS) out[k] = mix(a[k], b[k], t);
  return out;
}

/** The stances for the hat figure: the rod is held lower, so it reaches out past the brim when seen from above. */
const HAT_IDLE: Stance = { ...IDLE, el: 30 * DEG, gy: 1.15, gz: -0.3 };
const HAT_WAIT: Stance = { ...WAIT, el: 22 * DEG, gy: 1.12 };
const HAT_CHARGE0: Stance = { ...CHARGE0, el: 55 * DEG };
const HAT_CAST1: Stance = { ...CAST1, el: 24 * DEG };
const HAT_FIGHT: Stance = { ...FIGHT, el: 38 * DEG, gy: 1.15 };

/**
 * A wide straw sun hat with flat faces, made to be looked at from straight above: brim, crown and a band.
 * The crown's middle is at the origin, at the height the head would be.
 */
function sunHat(): THREE.Group {
  const hat = new THREE.Group();
  hat.name = 'sun-hat';
  const straw = new THREE.MeshStandardMaterial({ color: 0xe0c078, roughness: 0.92, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: 0xc9a55c, roughness: 0.92, flatShading: true });
  const band = new THREE.MeshStandardMaterial({ color: 0x8c3a2b, roughness: 0.85, flatShading: true });
  // the brim: a shallow cone of eleven uneven faces, drooping a little toward its edge
  const brim = new THREE.CylinderGeometry(0.2, 0.58, 0.11, 11, 2, true);
  const pos = brim.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.25) continue;
    const a = Math.atan2(z, x);
    const k = 1 + 0.07 * Math.sin(a * 3 + 0.6) + 0.04 * Math.sin(a * 5 + 2);
    pos.setX(i, x * k);
    pos.setZ(i, z * k);
    if (r > 0.5) pos.setY(i, pos.getY(i) + 0.025 * Math.sin(a * 2 + 1));
  }
  brim.computeVertexNormals();
  const brimMesh = new THREE.Mesh(brim, straw);
  brimMesh.position.y = -0.03;
  const under = new THREE.Mesh(brim, new THREE.MeshStandardMaterial({ color: 0x9a7d45, roughness: 1, flatShading: true, side: THREE.BackSide }));
  under.position.y = -0.03;
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 0.15, 9, 1, false), dark);
  crown.position.y = 0.1;
  crown.rotation.y = 0.2;
  const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.212, 0.045, 9, 1, true), band);
  ribbon.position.y = 0.045;
  ribbon.rotation.y = 0.2;
  for (const m of [brimMesh, under, crown, ribbon]) {
    m.castShadow = true;
    hat.add(m);
  }
  return hat;
}

/**
 * `figure` 'man' is the castaway, for a camera that stands behind him. 'hat' is the angler for the game's
 * top-down view: only his sun hat, with the rod reaching out from under it. Both hold and swing the rod the same way.
 */
export function createAngler(figure: 'man' | 'hat' = 'man'): Angler {
  const hatOnly = figure === 'hat';
  const S_IDLE = hatOnly ? HAT_IDLE : IDLE;
  const S_WAIT = hatOnly ? HAT_WAIT : WAIT;
  const S_CHARGE0 = hatOnly ? HAT_CHARGE0 : CHARGE0;
  const S_CAST1 = hatOnly ? HAT_CAST1 : CAST1;
  const S_FIGHT = hatOnly ? HAT_FIGHT : FIGHT;
  const group = new THREE.Group();
  group.name = 'angler';
  // `turn` swings left and right to aim; the body and the rod are inside it
  const turn = new THREE.Group();
  turn.name = 'angler-turn';
  group.add(turn);
  // the castaway faces +Z as he comes; turned about to face -Z
  const person = new THREE.Group();
  person.rotation.y = Math.PI;
  turn.add(person);

  const rods = new Map<RodId, RodModel>();
  let rod: RodModel = createRod('cane');
  rods.set('cane', rod);
  turn.add(rod.group);

  let pose: Pose = 'idle';
  let amount = 0;
  let aim = 0;
  let aimNow = 0;
  let strain = 0;
  let strainNow = 0;
  let hasToward = false;
  const toward = new THREE.Vector3();
  const want: Stance = { ...S_IDLE };
  const now: Stance = { ...S_IDLE };
  let t = 0;
  let body: Body | null = null;

  // working vectors (angler space unless said otherwise)
  const G = new THREE.Vector3();
  const X = new THREE.Vector3();
  const Y = new THREE.Vector3();
  const Z = new THREE.Vector3();
  const P = new THREE.Vector3();
  const v = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const rightWrist = new THREE.Vector3();
  const leftOnRod = new THREE.Vector3();

  /** Works out the pose asked for, as numbers. */
  function target(): void {
    const a = clamp(amount, 0, 1);
    if (pose === 'idle') Object.assign(want, S_IDLE);
    else if (pose === 'wait') Object.assign(want, S_WAIT);
    else if (pose === 'charge') blend(want, S_CHARGE0, CHARGE1, smooth(0, 1, a));
    else if (pose === 'cast') {
      // the throw: quick at first, easing out as the rod comes down
      const e = 1 - Math.pow(1 - a, 2.2);
      blend(want, CHARGE1, S_CAST1, e);
      want.high = mix(1, 0.1, smooth(0.2, 0.8, a));
      // the tip lags behind the swing, then springs forward
      want.flex = -0.75 * Math.sin(Math.PI * Math.min(1, a * 1.25)) + 0.35 * Math.sin(Math.PI * clamp((a - 0.75) / 0.25, 0, 1));
    } else {
      Object.assign(want, S_FIGHT);
      // the harder the fish pulls, the higher the rod and the further he leans back
      want.el += 12 * DEG * strain;
      want.lean -= 0.2 * strain;
      want.sink += 0.05 * strain;
      want.gz += 0.05 * strain;
    }
    if (!rod.reelHandle) {
      // the cane pole has no reel: two hands on the pole instead
      want.butt = Math.max(want.butt, want.reel);
      want.reel = 0;
    }
  }

  /** Puts the rod where the pose says, bent toward the fish. */
  function placeRod(): void {
    const s = now;
    let az = s.az;
    G.set(s.gx, s.gy, s.gz);
    // where the fish is, seen from the angler
    let pull = 0;
    if (hasToward && strainNow > 0.001) {
      turn.updateWorldMatrix(true, false);
      P.copy(toward);
      turn.worldToLocal(P);
      pull = smooth(0, 0.12, strainNow);
      if (pose === 'fight') az += clamp(Math.atan2(P.x - G.x, -(P.z - G.z)), -0.9, 0.9) * pull * 0.85;
    }
    const ce = Math.cos(s.el);
    const se = Math.sin(s.el);
    X.set(Math.sin(az) * ce, se, -Math.cos(az) * ce); // along the rod
    Y.set(-Math.sin(az) * se, ce, Math.cos(az) * se); // the rod's top side (the reel hangs opposite)
    if (pull > 0) {
      // roll the rod so its underside (guides and reel) faces the fish, and it bends that way
      v.copy(X).multiplyScalar(rod.spec.length - rod.gripX).add(G); // the tip of the straight rod
      P.sub(v).normalize();
      P.addScaledVector(X, -P.dot(X));
      if (P.lengthSq() > 1e-4) Y.lerp(P.normalize().negate(), pull).normalize();
    }
    Z.crossVectors(X, Y).normalize();
    Y.crossVectors(Z, X);
    basis.makeBasis(X, Y, Z);
    rod.group.quaternion.setFromRotationMatrix(basis);
    rod.group.position.copy(G).addScaledVector(X, -rod.gripX);
    rod.setBend(clamp(strainNow + s.flex, -1, 1.1));
    // where the hands go: the right wrist just behind the grip, the left on the butt or at the reel handle
    rightWrist.copy(G).addScaledVector(X, -0.035).addScaledVector(Y, 0.035).addScaledVector(Z, 0.05);
    v.copy(rod.group.position).addScaledVector(X, rod.buttX).addScaledVector(Y, 0.03).addScaledVector(Z, -0.055);
    leftOnRod.copy(v).multiplyScalar(s.butt);
    if (rod.reelHandle && s.reel > 0) {
      v.copy(rod.reelHandle).applyQuaternion(rod.group.quaternion).add(rod.group.position);
      v.addScaledVector(Z, -0.06).addScaledVector(X, -0.03);
      // winding: the hand goes round with the handle while he fights
      if (pose === 'fight') v.addScaledVector(X, 0.03 * Math.cos(t * 9)).addScaledVector(Y, 0.03 * Math.sin(t * 9));
      leftOnRod.addScaledVector(v, s.reel);
    }
  }

  /** Called by the body each frame with its own breathing stance: the fishing pose is laid over it. */
  function onBase(B: BodyPose): void {
    if (!body) return;
    const s = now;
    const FP = body.rig.FP;
    // angler space to the body's own (it faces the other way): x and z change sign
    B.hR[0] = -rightWrist.x;
    B.hR[1] = rightWrist.y;
    B.hR[2] = -rightWrist.z;
    const hi = s.high;
    B.eR[0] = mix(-0.6, -1, hi);
    B.eR[1] = mix(-0.5, -0.25, hi);
    B.eR[2] = mix(-0.8, -0.5, hi);
    B.twR = 0.15;
    B.wrR[0] = 0;
    B.wrR[1] = 0.25;
    for (let i = 0; i < 6; i++) B.fR[i] = FP.grip[i];
    // the left hand: at his side, or on the rod
    const on = clamp(s.butt + s.reel, 0, 1);
    if (on > 0.001) {
      const k = 1 / (s.butt + s.reel); // the two places, weighed
      B.hL[0] = mix(B.hL[0], -leftOnRod.x * k, on);
      B.hL[1] = mix(B.hL[1], leftOnRod.y * k, on);
      B.hL[2] = mix(B.hL[2], -leftOnRod.z * k, on);
      B.eL[0] = mix(B.eL[0], mix(0.7, 1, hi), on);
      B.eL[1] = mix(B.eL[1], mix(-0.6, -0.3, hi), on);
      B.eL[2] = mix(B.eL[2], -0.6, on);
      B.twL = mix(B.twL, 0.3, on);
      B.wrL[1] = mix(B.wrL[1], 0.2, on);
      for (let i = 0; i < 6; i++) B.fL[i] = mix(B.fL[i], FP.grip[i], on);
    }
    // the back, the head and the knees
    B.sp[0] -= s.twist;
    B.sp[1] += s.lean;
    B.hd[0] += s.twist * 0.6;
    B.hd[1] += s.nod - s.lean * 0.5;
    B.hip[1] -= s.sink;
    B.hip[2] += s.lean * 0.08;
    B.ftL[2] += s.step;
    B.ftR[2] -= s.step * 0.5;
    B.ftR[3] -= s.step * 1.2; // the back foot turns out a little
  }

  if (hatOnly) {
    const hat = sunHat();
    hat.position.set(0, 1.66, 0.04);
    turn.add(hat);
  }
  const ready = hatOnly
    ? Promise.resolve()
    : buildBody(castawayData, { onBase, glow: 0.25 }).then((b) => {
        body = b;
        person.add(b.rig.root);
        pump(0);
      });

  /** Moves the body's bones to the current pose. */
  function pump(dt: number): void {
    placeRod();
    if (!body) return;
    person.updateWorldMatrix(true, false);
    body.rig.animate(0, 0, t, dt, 0);
  }

  target();
  placeRod();

  return {
    group,
    ready,
    get triangles() {
      return (body ? castawayData.triangles : 0) + rod.triangles;
    },
    setRod(id) {
      if (rod.id === id) return;
      turn.remove(rod.group);
      let r = rods.get(id);
      if (!r) {
        r = createRod(id);
        rods.set(id, r);
      }
      rod = r;
      turn.add(rod.group);
      target();
      placeRod();
    },
    setAim(yaw) {
      aim = yaw;
    },
    setPose(p, a = 0) {
      pose = p;
      amount = a;
      target();
    },
    setStrain(s, to) {
      strain = clamp(s, 0, 1);
      toward.copy(to);
      hasToward = true;
      if (pose === 'fight') target();
    },
    tip(out) {
      rod.group.updateWorldMatrix(true, false);
      return rod.tipLocal(out).applyMatrix4(rod.group.matrixWorld);
    },
    update(dt) {
      t += dt;
      // glide toward the pose asked for: briskly, and nearly at once during the throw itself
      const rate = pose === 'cast' ? 45 : pose === 'charge' ? 22 : 9;
      const k = 1 - Math.exp(-rate * dt);
      for (const key of KEYS) now[key] += (want[key] - now[key]) * k;
      strainNow += (strain - strainNow) * (1 - Math.exp(-14 * dt));
      // (the short way round: from a boat he can aim anywhere)
      aimNow += Math.atan2(Math.sin(aim - aimNow), Math.cos(aim - aimNow)) * (1 - Math.exp(-16 * dt));
      turn.rotation.y = -aimNow;
      pump(dt);
    },
  };
}
