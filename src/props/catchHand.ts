/**
 * The modelled hand (decision 33) in the catch: how it moves, matched to the
 * owner's video (`reference/videos/catch-landing.mp4`, decision 34).
 *
 *   reach  The fish lies alongside. His left hand comes in from the lower
 *          left, open, fingers spread, to just in front of the fish's snout
 *          and on his side of it, turning palm up as it gets there.
 *   grab   The hand slides back so the thumb goes into the mouth, then the
 *          fingers close round under the head one after another, first
 *          finger first. The fish's head comes up to the surface with it.
 *   lift   The hand stays on the fish as it is lifted out (main.ts moves the
 *          fish); the hand is carried with it.
 *
 * The grip itself is worked out once per catch, on the fish's own model: the
 * thumb in the mouth, the palm resting on the throat and each finger closed
 * until it touches the skin (`handFit.ts`). The arm is a sleeve from the
 * wrist back to his shoulder, out of sight below the view.
 */
import * as THREE from 'three';
import { buildModelHand, HAND_POSES, placeLipGrip, type HandPose, type ModelHand } from './hand';
import { bar, fitGrip, measureHead, wrapOn } from './handFit';

export interface CatchMoment {
  fish: THREE.Object3D;
  /** 0 to 1: the hand going out to the fish. */
  reach: number;
  /** 0 to 1: the thumb into the mouth and the fingers closing. */
  grab: number;
  /** The camera he sees through. */
  eye: THREE.Camera;
}

export interface CatchHand {
  /** Add this to the scene. */
  group: THREE.Group;
  /** False until the hand has been shaped (it is made a little at a time after the game starts). */
  ready(): boolean;
  /**
   * Works out the grip on this fish (call once its model is in place; about 50 ms). `size`: how much larger than
   * life to draw the hand and arm, for a fish held further out than a real arm would hold it.
   */
  gripOn(fish: THREE.Object3D, size?: number): void;
  /** Places the hand and arm for this moment of the catch. */
  update(m: CatchMoment): void;
}

const smooth = (a: number, b: number, x: number): number => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

/** The arm: a cloth sleeve one unit long along +z, scaled to reach from the wrist to the shoulder. */
function makeArm(): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(1, 1, 1, 32, 30, true);
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i)), h = p.getY(i) + 0.5; // 0 at the cuff, 1 at the shoulder
    const r = 0.043 + 0.01 * h + 0.003 * Math.sin(a * 3 + h * 30) + 0.002 * Math.sin(a * 7 - h * 70) + (h < 0.03 ? 0.003 : 0);
    p.setXYZ(i, Math.cos(a) * r * 1.06, Math.sin(a) * r * 0.86, h);
  }
  geo.computeVertexNormals();
  const arm = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x5b5f45, roughness: 0.95, side: THREE.DoubleSide }));
  arm.name = 'arm';
  arm.frustumCulled = false;
  return arm;
}

function lerpPose(a: HandPose, b: HandPose, k: number, out: HandPose): HandPose {
  for (let f = 0; f < 4; f++) for (let j = 0; j < 4; j++) out.fingers[f][j] = mix(a.fingers[f][j], b.fingers[f][j], k);
  for (let j = 0; j < 5; j++) out.thumb[j] = mix(a.thumb[j], b.thumb[j], k);
  return out;
}
const copyPose = (p: HandPose): HandPose => ({ fingers: p.fingers.map((f) => [...f] as [number, number, number, number]), thumb: [...p.thumb] as HandPose['thumb'] });

export function createCatchHand(): CatchHand {
  const group = new THREE.Group();
  group.name = 'catch hand';
  const arm = makeArm();
  group.add(arm);
  let hand: ModelHand | null = null;
  void buildModelHand(6, 0.0016, false).then((h) => {
    hand = h;
    h.mesh.frustumCulled = false;
    group.add(h.group);
  });
  // the grip, in the fish's own frame (unscaled): where the hand is and how it is turned, and the fitted pose
  const relAt = new THREE.Vector3(), relTurn = new THREE.Quaternion();
  let grip: HandPose = copyPose(HAND_POSES.lipGrip);
  let drawn = 1;
  const shown = copyPose(HAND_POSES.relaxed), open = copyPose(HAND_POSES.relaxed);
  const v = new THREE.Vector3(), w = new THREE.Vector3(), ahead = new THREE.Vector3(), toward = new THREE.Vector3(), fishUp = new THREE.Vector3();
  const gripAt = new THREE.Vector3(), gripTurn = new THREE.Quaternion(), pre = new THREE.Vector3(), from = new THREE.Vector3(), bend = new THREE.Vector3();
  const startTurn = new THREE.Quaternion(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  const camRight = new THREE.Vector3(), camUp = new THREE.Vector3(), camBack = new THREE.Vector3(), eyeAt = new THREE.Vector3();
  const wrist = new THREE.Vector3(), shoulder = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
  return {
    group,
    ready: () => hand !== null,
    gripOn(fish, size = 1) {
      if (!hand) return;
      hand.group.scale.setScalar(size);
      drawn = size;
      // the fish at the origin, unturned (its size kept), with its head along +x, back up and its near side (-z) to him
      const keepAt = fish.position.clone(), keepTurn = fish.quaternion.clone();
      fish.position.set(0, 0, 0);
      fish.quaternion.identity();
      fish.updateMatrixWorld(true);
      const mouth = (fish.userData.mouth as THREE.Vector3 | undefined)?.clone() ?? new THREE.Vector3();
      mouth.applyMatrix4(fish.matrixWorld);
      placeLipGrip(hand, mouth, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), 0.022 * size);
      grip = fitGrip(hand, measureHead(fish), HAND_POSES.lipGrip, 0.016 * size, 0.0012 * size);
      relAt.copy(hand.group.position);
      relTurn.copy(hand.group.quaternion);
      fish.position.copy(keepAt);
      fish.quaternion.copy(keepTurn);
      fish.updateMatrixWorld(true);
    },
    update({ fish, reach, grab, eye }) {
      group.visible = !!hand && reach > 0;
      if (!hand || reach <= 0) return;
      eye.updateMatrixWorld();
      eye.matrixWorld.extractBasis(camRight, camUp, camBack);
      eyeAt.setFromMatrixPosition(eye.matrixWorld);
      // the grip, carried with the fish
      gripAt.copy(relAt).applyQuaternion(fish.quaternion).add(fish.position);
      gripTurn.copy(fish.quaternion).multiply(relTurn);
      ahead.set(1, 0, 0).applyQuaternion(fish.quaternion);
      toward.set(0, 0, -1).applyQuaternion(fish.quaternion);
      fishUp.set(0, 1, 0).applyQuaternion(fish.quaternion);
      // just before the grab: in front of the snout and on his side of it, a little lower, so the thumb slides back into the mouth
      pre.copy(gripAt).addScaledVector(ahead, 0.07 * drawn).addScaledVector(toward, 0.05 * drawn).addScaledVector(fishUp, -0.015 * drawn);
      // where it comes from: low on his left, below what he can see
      from.copy(eyeAt).addScaledVector(camRight, -0.3).addScaledVector(camUp, -0.42).addScaledVector(camBack, -0.32);
      // the way there: an easy curve that rises a little on the way
      const e = smooth(0, 1, reach);
      bend.copy(from).lerp(pre, 0.5).addScaledVector(camUp, 0.07);
      v.copy(from).lerp(bend, e);
      w.copy(bend).lerp(pre, e);
      v.lerp(w, e);
      v.lerp(gripAt, smooth(0, 0.7, grab));
      // turned: palm down, fingers toward the fish as it sets off; palm up under the head by the time it gets there
      m4.lookAt(from, pre, camUp);
      startTurn.setFromRotationMatrix(m4);
      startTurn.multiply(q.setFromAxisAngle(Z, 0.5)); // (rolled a little, thumb up toward the fish, as it comes in)
      hand.group.quaternion.copy(startTurn).slerp(gripTurn, smooth(0.35, 1, reach));
      hand.group.position.copy(v);
      // the fingers: relaxed, opening wide on the way, then the thumb goes in and the fingers close one after another
      lerpPose(HAND_POSES.relaxed, HAND_POSES.reaching, smooth(0.1, 0.7, reach), open);
      for (let f = 0; f < 4; f++) {
        const k = smooth(0.35 + 0.1 * f, 0.8 + 0.06 * f, grab);
        for (let j = 0; j < 4; j++) shown.fingers[f][j] = mix(open.fingers[f][j], grip.fingers[f][j], k);
      }
      const kt = smooth(0, 0.6, grab);
      for (let j = 0; j < 5; j++) shown.thumb[j] = mix(open.thumb[j], grip.thumb[j], kt);
      hand.pose(shown);
      hand.group.updateMatrixWorld(true);
      // the arm: from the wrist back to his shoulder, off the bottom left of the view
      wrist.set(0, 0, 0.026).applyMatrix4(hand.group.matrixWorld);
      shoulder.copy(eyeAt).addScaledVector(camRight, -0.24).addScaledVector(camUp, -0.38).addScaledVector(camBack, 0.08);
      w.copy(shoulder).sub(wrist);
      const len = w.length();
      arm.position.copy(wrist);
      arm.quaternion.setFromUnitVectors(Z, w.divideScalar(len));
      arm.scale.set(drawn, drawn, len);
    },
  };
}

/**
 * His right hand on the rod in the catch: the modelled hand, mirrored to a right hand and bare (as in his video),
 * closed round the foregrip just in front of the reel, the thumb over the top, with his sleeve back to the shoulder.
 * It is a child of the rod, so it goes wherever the rod goes.
 */
export interface RodHand {
  /** Add this to the scene: the arm (the hand itself rides on the rod). */
  group: THREE.Group;
  ready(): boolean;
  /** Puts the hand on this rod at `gripX` along it (the rod's own `gripX`), round a grip `radius` thick. */
  holdRod(rod: THREE.Group, gripX: number, radius: number): void;
  /** Per frame: the arm from the wrist back to his right shoulder. */
  update(eye: THREE.Camera, size?: number): void;
  /** Takes the hand off the rod (when the catch ends). */
  release(): void;
}

export function createRodHand(): RodHand {
  const group = new THREE.Group();
  group.name = 'rod hand';
  const arm = makeArm();
  group.add(arm);
  let hand: ModelHand | null = null;
  void buildModelHand(6, 0.0016, false, false).then((h) => {
    hand = h;
    h.mesh.frustumCulled = false;
    h.group.scale.x = -1; // (a right hand: the left one in a mirror)
  });
  const camRight = new THREE.Vector3(), camUp = new THREE.Vector3(), camBack = new THREE.Vector3(), eyeAt = new THREE.Vector3();
  const wrist = new THREE.Vector3(), shoulder = new THREE.Vector3(), w = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
  let fitted: { rod: THREE.Group; x: number; at: THREE.Vector3; turn: THREE.Quaternion; pose: HandPose } | null = null;
  return {
    group,
    ready: () => hand !== null,
    holdRod(rod, gripX, radius) {
      if (!hand) return;
      if (hand.group.parent !== rod) rod.add(hand.group);
      if (fitted && fitted.rod === rod && fitted.x === gripX) {
        hand.group.position.copy(fitted.at);
        hand.group.quaternion.copy(fitted.turn);
        hand.pose(fitted.pose);
        return;
      }
      const fit = fitRodGrip(hand, rod, gripX, radius);
      fitted = { rod, x: gripX, at: fit.at, turn: fit.turn, pose: fit.pose };
    },
    update(eye, size = 1) {
      group.visible = !!hand && !!hand.group.parent;
      if (!hand || !hand.group.parent) return;
      eye.updateMatrixWorld();
      eye.matrixWorld.extractBasis(camRight, camUp, camBack);
      eyeAt.setFromMatrixPosition(eye.matrixWorld);
      hand.group.updateMatrixWorld(true);
      wrist.set(0, 0, 0.026).applyMatrix4(hand.group.matrixWorld);
      shoulder.copy(eyeAt).addScaledVector(camRight, 0.26).addScaledVector(camUp, -0.4).addScaledVector(camBack, 0.1);
      w.copy(shoulder).sub(wrist);
      const len = w.length();
      arm.position.copy(wrist);
      arm.quaternion.setFromUnitVectors(Z, w.divideScalar(len));
      arm.scale.set(size, size, len);
    },
    release() {
      if (hand && hand.group.parent) hand.group.parent.remove(hand.group);
      group.visible = false;
    },
  };
}

/**
 * Closes a (mirrored, right) hand round a rod's grip, `gripX` along it, `radius` thick. The hand must already be a
 * child of the rod's group. Works in the rod's own space and leaves the hand placed; returns the placing and pose.
 */
export function fitRodGrip(hand: ModelHand, rod: THREE.Group, gripX: number, radius: number): { at: THREE.Vector3; turn: THREE.Quaternion; pose: HandPose } {
  // worked out in the rod's own space (the rod along +x, the reel below, its handle on the left, -z): the palm
  // against the rod's right side, the fingers down round under it to the left, the wrist up and back toward him
  const tilt = 0.6;
  const hx = new THREE.Vector3(-Math.cos(tilt), -Math.sin(tilt), 0);
  const hy = new THREE.Vector3(0, 0, 1);
  const hz = new THREE.Vector3().crossVectors(hx, hy);
  // (the group is mirrored in x, so the hand's thumb side, its +x, comes out as -hx: toward the rod's tip)
  hand.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(hx, hy, hz));
  // the grip runs across the palm at the base of the fingers, a little into it, so the palm is pushed out onto it
  hand.group.position.set(0, 0, 0);
  hand.group.updateMatrixWorld(true);
  const into = new THREE.Vector3(0.012, -0.03, -0.066).applyMatrix4(hand.group.matrix);
  hand.group.position.set(gripX, 0, 0).sub(into);
  // fitted with the rod still, at the origin and unturned
  const keepAt = rod.position.clone(), keepTurn = rod.quaternion.clone();
  rod.position.set(0, 0, 0);
  rod.quaternion.identity();
  rod.updateMatrixWorld(true);
  // (the thumb along the top of the grip, pointing up the rod)
  const pose = wrapOn(hand, bar(new THREE.Vector3(gripX, 0, 0), new THREE.Vector3(1, 0, 0), radius), HAND_POSES.fist, 0.001, new THREE.Vector3(gripX + 0.045, radius + 0.009, 0.004));
  rod.position.copy(keepAt);
  rod.quaternion.copy(keepTurn);
  rod.updateMatrixWorld(true);
  return { at: hand.group.position.clone(), turn: hand.group.quaternion.clone(), pose };
}
