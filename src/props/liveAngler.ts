/**
 * The fisherman while he fishes: the same man as in the landing (`fisherman.ts`), seen from behind, holding the rod.
 *
 * It answers to the same calls as the old angler (`Angler`), so the game tells it only what is going on (aiming, drawing
 * the rod back, throwing, waiting, fighting) and it works out his back, his arms and the rod. The rod is placed first
 * and his hands are then sent to it, so its tip is always known exactly, even before he has unpacked.
 *
 * Angler space: feet at the origin, facing -Z, +X to his right, metres. (The man himself faces +Z: x and z change sign.)
 */
import * as THREE from 'three';
import type { RodId } from '../game/tackle';
import type { Angler, Pose } from './angler';
import { clamp, mix, smooth } from './build';
import { GRIPS, around, type Fisherman, type Grip } from './fisherman';
import { createRod, type RodModel } from './rod';

export interface LiveAngler extends Angler {
  /** The man has unpacked: he is shared with the landing, which borrows him with `lend`. */
  setMan(man: Fisherman): void;
  /** Hand the man over to the landing (true) or take him back (false). */
  lend(away: boolean): void;
  /** Put the rod down (to throw the net) or take it up again. */
  holdRod(on: boolean): void;
  /** How fast the reel is being wound (0..1). */
  setReel(speed: number): void;
  /** Leaning back in the harness, all his weight on the rod. */
  setBrace(on: boolean): void;
  /** Where he is looking, in world space. */
  setLook(at: THREE.Vector3): void;
}

const DEG = Math.PI / 180;
/** Everything a pose says, as plain numbers, so one pose can glide into the next. */
interface Stance {
  /** Where his right hand holds the rod. */
  gx: number; gy: number; gz: number;
  /** The rod's angle above level (past 90 it leans back over the shoulder), and its swing to the right. */
  el: number; az: number;
  /** His back: leaning forward (+) or back (-), and turned to the right (+). */
  lean: number; twist: number;
  /** His left hand: 0 = at the reel, 1 = low on the butt of the rod, for a two-handed throw. */
  butt: number;
  /** 1 = elbows up and out, for a swing over the shoulder. */
  high: number;
  /** How far he sinks at the knees, and how far his hips go forward (metres). */
  sink: number; hips: number;
  /** The rod's own spring in a throw (-1..1). */
  flex: number;
}
const KEYS: (keyof Stance)[] = ['gx', 'gy', 'gz', 'el', 'az', 'lean', 'twist', 'butt', 'high', 'sink', 'hips', 'flex'];
const IDLE: Stance = { gx: 0.14, gy: 1.06, gz: -0.4, el: 46 * DEG, az: 0.04, lean: 0.06, twist: 0.04, butt: 0, high: 0, sink: 0.02, hips: 0, flex: 0 };
const WAIT: Stance = { gx: 0.12, gy: 1.04, gz: -0.42, el: 33 * DEG, az: 0, lean: 0.1, twist: 0.02, butt: 0, high: 0, sink: 0.03, hips: 0, flex: 0 };
const CHARGE0: Stance = { gx: 0.18, gy: 1.2, gz: -0.36, el: 74 * DEG, az: 0, lean: 0, twist: 0.08, butt: 1, high: 0.3, sink: 0.02, hips: 0, flex: 0 };
const CHARGE1: Stance = { gx: 0.27, gy: 1.56, gz: -0.12, el: 143 * DEG, az: -0.22, lean: -0.16, twist: 0.42, butt: 1, high: 1, sink: 0.06, hips: -0.04, flex: 0 };
const CAST1: Stance = { gx: 0.1, gy: 1.26, gz: -0.52, el: 28 * DEG, az: 0, lean: 0.3, twist: -0.14, butt: 1, high: 0.1, sink: 0.06, hips: 0.06, flex: 0 };
const FIGHT: Stance = { gx: 0.09, gy: 1.1, gz: -0.38, el: 60 * DEG, az: 0, lean: -0.06, twist: 0, butt: 0, high: 0, sink: 0.06, hips: 0.02, flex: 0 };

const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
const mixGrip = (a: Grip, b: Grip, k: number): Grip => ({
  f: a.f.map((x, i) => x.map((v, j) => mix(v, b.f[i][j], k)) as [number, number, number]),
  spread: mix(a.spread, b.spread, k), t: a.t.map((v, j) => mix(v, b.t[j], k)) as Grip['t'],
});

export function createLiveAngler(home: THREE.Object3D): LiveAngler {
  const group = new THREE.Group();
  group.name = 'angler';
  // `turn` swings left and right to aim; he and the rod are inside it
  const turn = new THREE.Group();
  group.add(turn);
  const rods = new Map<RodId, RodModel>();
  let rod: RodModel = createRod('cane');
  rods.set('cane', rod);
  turn.add(rod.group);

  let man: Fisherman | null = null;
  let away = false;
  let pose: Pose = 'idle';
  let amount = 0, aim = 0, aimNow = 0, strain = 0, strainNow = 0, reel = 0, wind = 0, t = 0, brace = 0, braceNow = 0;
  let hasToward = false, hasLook = false;
  const toward = V(), look = V(), lookNow = V(0, 0.6, 6);
  const want: Stance = { ...IDLE }, now: Stance = { ...IDLE };
  const G = V(), X = V(), Y = V(), Z = V(), P = V(), v = V(), basis = new THREE.Matrix4();
  let ready: () => void = () => undefined;
  const whenReady = new Promise<void>((done) => { ready = done; });

  const blend = (a: Stance, b: Stance, k: number): void => { for (const n of KEYS) want[n] = mix(a[n], b[n], k); };
  /** Works out the pose asked for, as numbers. */
  function target(): void {
    const a = clamp(amount, 0, 1);
    if (pose === 'idle') Object.assign(want, IDLE);
    else if (pose === 'wait') Object.assign(want, WAIT);
    else if (pose === 'charge') blend(CHARGE0, CHARGE1, smooth(0, 1, a));
    else if (pose === 'cast') {
      // the throw: quick at first, easing out as the rod comes down; the tip lags behind, then springs forward
      blend(CHARGE1, CAST1, 1 - Math.pow(1 - a, 2.2));
      want.high = mix(1, 0.1, smooth(0.2, 0.8, a));
      want.flex = -0.75 * Math.sin(Math.PI * Math.min(1, a * 1.25)) + 0.35 * Math.sin(Math.PI * clamp((a - 0.75) / 0.25, 0, 1));
    } else {
      Object.assign(want, FIGHT);
      // the harder the fish pulls, the lower it drags the rod and the further he leans back against it, knees bent
      const pump = 0.5 + 0.5 * Math.sin(t * 2.1);
      want.el += (6 * pump * (1 - strain) - 16 * strain) * DEG;
      want.lean -= 0.26 * strain + 0.05 * pump * (1 - strain);
      want.sink += 0.1 * strain;
      want.hips += 0.09 * strain;
      want.gz -= 0.06 * strain;
      want.gy += 0.03 * pump;
      want.lean -= 0.24 * braceNow;
      want.sink += 0.1 * braceNow;
      want.hips += 0.12 * braceNow;
      want.el += 12 * DEG * braceNow;
    }
  }

  /** Puts the rod where the pose says, bent toward the fish. */
  function placeRod(): void {
    const s = now;
    let az = s.az;
    G.set(s.gx, s.gy, s.gz);
    if (pose === 'fight') {
      // his arms shake under a heavy strain
      const k = 0.006 * strainNow * strainNow;
      G.x += k * Math.sin(t * 41);
      G.y += k * Math.sin(t * 53 + 1);
    }
    let pull = 0;
    if (hasToward && strainNow > 0.001) {
      turn.updateWorldMatrix(true, false);
      turn.worldToLocal(P.copy(toward));
      pull = smooth(0, 0.12, strainNow);
      if (pose === 'fight') az += clamp(Math.atan2(P.x - G.x, -(P.z - G.z)), -0.9, 0.9) * pull * 0.6;
    }
    const ce = Math.cos(s.el), se = Math.sin(s.el);
    X.set(Math.sin(az) * ce, se, -Math.cos(az) * ce); // along the rod
    Y.set(-Math.sin(az) * se, ce, Math.cos(az) * se); // its top side (a spinning reel hangs opposite; a big-game reel sits on it)
    if (pull > 0) {
      // roll the rod so its underside faces the fish: it bends that way. A spinning rod's guides and reel are on that
      // side; a big-game rod's are on top, away from the fish, so the line runs over the outside of the bend.
      v.copy(X).multiplyScalar(rod.spec.length - rod.gripX).add(G);
      P.sub(v).normalize();
      P.addScaledVector(X, -P.dot(X));
      if (P.lengthSq() > 1e-4) Y.lerp(P.normalize().negate(), pull * 0.7).normalize();
    }
    Z.crossVectors(X, Y).normalize();
    Y.crossVectors(Z, X);
    basis.makeBasis(X, Y, Z);
    rod.group.quaternion.setFromRotationMatrix(basis);
    rod.group.position.copy(G).addScaledVector(X, -rod.gripX);
    rod.setBend(clamp(strainNow + s.flex, -1, 1.1));
  }

  /** Bends his back and sends his hands to the rod. */
  function placeMan(dt: number): void {
    if (!man || away) return;
    man.group.visible = true;
    const s = now, m = man;
    const mine = (a: THREE.Vector3): THREE.Vector3 => V(-a.x, a.y, -a.z); // (angler space to his own)
    if (hasLook) {
      m.group.updateWorldMatrix(true, false);
      const l = m.group.worldToLocal(look.clone());
      l.z = Math.max(l.z, 1.2);
      lookNow.lerp(l, 1 - Math.exp(-5 * dt));
    }
    const breath = 0.01 * Math.sin(t * 1.7);
    m.stand({ bow: s.lean + breath, twist: -s.twist, side: 0.02 * Math.sin(t * 0.6), sink: s.sink, forward: s.hips, look: lookNow });
    const dir = mine(X), grip = mine(G), thick = 0.0122 * rod.spec.thick;
    /** A fist round the rod, the thumb toward its tip, turned the way that forearm comes in. */
    const fist = (side: 'L' | 'R', at: THREE.Vector3, r: number): { at: THREE.Vector3; f: THREE.Vector3; palm: THREE.Vector3; elbow: THREE.Vector3 } => {
      const out = side === 'L' ? 1 : -1;
      const elbow = V(mix(0.75, 1, s.high) * out, mix(-0.65, -0.12, s.high), mix(-0.15, 0.1, s.high));
      const joint = m.at(`upperarm01.${side}`).addScaledVector(v.copy(elbow).normalize(), 0.3);
      // (a rod lying nearly along his forearm leaves the hand free to turn either way: it is held from above)
      const f = at.clone().sub(joint).normalize().add(V(0, -0.3, 0.1));
      f.addScaledVector(dir, -f.dot(dir)).normalize();
      const palm = side === 'R' ? V().crossVectors(dir, f) : V().crossVectors(f, dir);
      return { at: at.clone().addScaledVector(palm, -r - 0.002), f, palm, elbow };
    };
    const R = fist('R', grip, thick);
    m.hand('R', R.at, R.f, R.palm, R.elbow, { ...around(thick), t: [-20, -20, 10, 10] });
    // the left hand: winding at the reel, or low on the butt for the throw
    const low = fist('L', mine(v.copy(rod.group.position).addScaledVector(X, rod.buttX)), thick * 0.9);
    if (!rod.reelHandle) {
      m.hand('L', low.at, low.f, low.palm, low.elbow, around(thick * 0.9));
      return;
    }
    // (the hand goes round as if winding; the crank itself stands still, so on a big-game reel, whose knob he grips
    // whole, it only rocks on it)
    const turning = (pose === 'fight' || pose === 'wait' ? 1 : 0) * (rod.reelOnTop ? 0.012 : 0.035);
    const knob = v.copy(rod.reelHandle).add(P.set(Math.cos(wind) * turning, Math.sin(wind) * turning, 0));
    const at = mine(knob.applyQuaternion(rod.group.quaternion).add(rod.group.position));
    const k = s.butt;
    if (rod.reelOnTop) {
      // a big-game reel's knob is a fat barrel sticking out to the left: his hand closes round it from above,
      // the fingers pointing up the rod
      const f = mine(X), palm = mine(Y).negate(), r = 0.0118;
      at.addScaledVector(palm, -r - 0.004);
      m.hand('L', at.lerp(low.at, k), f.lerp(low.f, k).normalize(), palm.lerp(low.palm, k).normalize(), V(0.8, -0.5, -0.2).lerp(low.elbow, k), mixGrip(around(r), around(thick * 0.9), k));
      return;
    }
    // a spinning reel's knob is small: he holds it between his thumb and first fingers
    const f = V(-0.5, -0.12, 0.85).normalize(), palm = V(-0.3, -1, -0.05).normalize();
    at.addScaledVector(f, -0.062).addScaledVector(palm, -0.034);
    m.hand('L', at.lerp(low.at, k), f.lerp(low.f, k).normalize(), palm.lerp(low.palm, k).normalize(), V(0.8, -0.6, -0.2).lerp(low.elbow, k), mixGrip(GRIPS.knob, around(thick * 0.9), k));
  }

  target();
  placeRod();
  return {
    group,
    ready: whenReady,
    get triangles() { return rod.triangles; },
    setMan(m) {
      man = m;
      this.lend(false);
      ready();
    },
    lend(gone) {
      away = gone;
      if (!man) return;
      (gone ? home : turn).add(man.group);
      man.group.position.set(0, 0, 0);
      man.group.rotation.set(0, Math.PI, 0);
      man.group.visible = !gone;
      if (!gone) { man.bones['head'].scale.setScalar(1); man.gloves = false; }
    },
    holdRod(on) { rod.group.visible = on; },
    setRod(id) {
      if (rod.id === id) return;
      turn.remove(rod.group);
      let r = rods.get(id);
      if (!r) rods.set(id, (r = createRod(id)));
      rod = r;
      turn.add(rod.group);
      target();
      placeRod();
    },
    setAim(yaw) { aim = yaw; },
    setPose(p, a = 0) { pose = p; amount = a; target(); },
    setStrain(s, to) {
      strain = clamp(s, 0, 1);
      toward.copy(to);
      hasToward = true;
      if (pose === 'fight') target();
    },
    setReel(speed) { reel = speed; },
    setBrace(on) { brace = on ? 1 : 0; },
    setLook(at) { look.copy(at); hasLook = true; },
    tip(out) {
      rod.group.updateWorldMatrix(true, false);
      return rod.tipLocal(out).applyMatrix4(rod.group.matrixWorld);
    },
    update(dt) {
      t += dt;
      wind += dt * (pose === 'fight' ? 13 * reel : 0);
      // glide toward the pose asked for: briskly, and nearly at once during the throw itself
      const k = 1 - Math.exp(-(pose === 'cast' ? 45 : pose === 'charge' ? 16 : 7) * dt);
      for (const n of KEYS) now[n] += (want[n] - now[n]) * k;
      braceNow += (brace - braceNow) * (1 - Math.exp(-6 * dt));
      strainNow += (strain - strainNow) * (1 - Math.exp(-14 * dt));
      aimNow += (aim - aimNow) * (1 - Math.exp(-10 * dt));
      turn.rotation.y = -aimNow;
      placeRod();
      placeMan(dt);
    },
  };
}
