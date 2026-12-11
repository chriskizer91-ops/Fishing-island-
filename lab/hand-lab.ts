/**
 * The hand lab: the gloved hands of the catch close-up on their own.
 *   #hands  four views: holding the rod, reaching open, closed on a fish's jaw, the fist from the side
 *   #rod    the rod hand seen from his eyes as in the game, eight ways round the rod (thumb up the rod or down it)
 *   #jaw    the hand holding a fish up by the jaw, seen from his eyes as in the game, eight ways
 *   #one    the one modelled hand (src/props/hand.ts): back, palm, both sides, then relaxed, reaching, lip grip, fist
 *   #grip   that hand holding a Dorado up by the jaw (placeLipGrip), as in the video and close from three sides
 * Photographed by tools/hand-look.mjs; compare with the owner's video, reference/videos/catch-landing.mp4.
 */
import * as THREE from 'three';
import { createHand } from '../src/props/closeup';
import { createModelHand, HAND_POSES, placeLipGrip } from '../src/props/hand';
import { fitGrip, handDepths, measureHead } from '../src/props/handFit';
import { fitRodGrip } from '../src/props/catchHand';
import { createRod } from '../src/props/rod';
import { fishModel, prepareFish } from '../src/fish/kit';
import '../src/fish/species/index';

const W = 1280, H = 800;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(W, H);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2fa6b0);
scene.add(new THREE.HemisphereLight(0xdff4ff, 0x3a6a70, 1.4));
const sun = new THREE.DirectionalLight(0xfff3df, 2.6);
sun.position.set(1.5, 3, 1);
scene.add(sun);
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const UPY = V(0, 1, 0);

function stick(r: number, len: number, color: number, from: THREE.Vector3, dir: THREE.Vector3): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 16), new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
  m.quaternion.setFromUnitVectors(UPY, dir.clone().normalize());
  m.position.copy(from);
  return m;
}

interface View { label: string; build: () => THREE.Object3D[]; eye: THREE.Vector3; look: THREE.Vector3; fov?: number; up?: THREE.Vector3 }
const views: View[] = [];
const mode = location.hash.slice(1) || 'hands';
const at = V(0, 0, 0);
if (mode === 'hands') {
  views.push(
    { label: 'rod', build: () => { const h = createHand(1, 0.03); const a = V(-0.2, 0.45, -1); h.hold(at, a, V(0.3, -0.35, 0.25)); return [h.group, stick(0.03, 0.6, 0xb08a5a, at, a)]; }, eye: V(-0.12, 0.42, 0.36), look: V(0.02, 0, 0) },
    { label: 'open', build: () => { const h = createHand(-1, 0.022); h.hold(at, V(0, 0, -1), V(-0.3, 0.1, 0.35), 0.9); return [h.group]; }, eye: V(0.05, 0.4, 0.3), look: V(-0.03, 0, -0.03) },
    { label: 'jaw', build: () => { const h = createHand(-1, 0.02); h.hold(at, V(-1, 0, 0), V(-0.15, -0.3, 0.3)); return [h.group, stick(0.02, 0.3, 0x6d6250, at, V(1, 0, 0))]; }, eye: V(0, 0.18, 0.42), look: V(0, -0.02, 0) },
    { label: 'side', build: () => { const h = createHand(1, 0.03); h.hold(at, V(1, 0, 0), V(0, 0, 1)); return [h.group, stick(0.03, 0.12, 0xb08a5a, at, V(1, 0, 0))]; }, eye: V(-0.3, 0.12, -0.14), look: V(0, 0.01, 0) },
  );
}
// his eyes in the game, at the moment the fish is held up (src/main.ts, landingFrame)
const E = V(0, 1.62, 0);
const look = E.clone().add(V(0.07, -0.83, -0.66));
if (mode === 'rod') {
  const rodX = V(-0.1, 0.42, -1).normalize();
  const handAt = E.clone().add(V(0.3, -0.44, -0.34)), elbow = E.clone().add(V(0.58, -0.78, 0.25));
  for (let k = 0; k < 8; k++) {
    const flip = k >= 4, roll = (k % 4) * (Math.PI / 2);
    views.push({
      label: `${flip ? 'thumb up the rod' : 'thumb down'} roll ${k % 4}/4`,
      build: () => {
        const h = createHand(1, 0.028, 1.2);
        h.hold(handAt, flip ? rodX.clone().negate() : rodX, elbow, 0, 1, roll);
        return [h.group, stick(0.014, 1.6, 0x202020, handAt, rodX)];
      },
      eye: E, look: handAt.clone().add(V(-0.05, 0.02, -0.05)), fov: 40,
    });
  }
}
if (mode === 'jaw') {
  // a fish 0.6 m long held up side on, head to the left, its far flank facing away
  const L = 0.6, fish = E.clone().add(V(0.07, -0.83, -0.66).multiplyScalar(0.85 / 1.06));
  const z = E.clone().sub(fish).normalize().negate(), x = V(-1, 0.1, 0).normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  z.crossVectors(x, y).normalize();
  const mouth = fish.clone().addScaledVector(x, L * 0.5);
  const handAt = mouth.clone().addScaledVector(y, -(0.02 + 0.012 * L));
  const elbow = E.clone().add(V(-0.5, -0.7, 0.25));
  const big = 1 + (Math.max(1, Math.min(2.6, handAt.distanceTo(E) / 0.7)) - 1);
  const body = (): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), new THREE.MeshStandardMaterial({ color: 0x8a7a55, roughness: 0.6 }));
    m.scale.set(L / 2, L * 0.13, L * 0.07);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    m.position.copy(fish);
    return m;
  };
  const axes: [string, THREE.Vector3][] = [['across', z], ['up', y]];
  for (const [name, axis] of axes) {
    for (let k = 0; k < 4; k++) {
      views.push({
        label: `${name} roll ${k}/4`,
        build: () => {
          const h = createHand(-1, 0.022, 1.2);
          h.hold(handAt, axis, elbow, 0, big, k * (Math.PI / 2));
          return [h.group, body()];
        },
        eye: E, look: handAt, fov: 40,
      });
    }
  }
}
if (mode === 'one') {
  scene.background = new THREE.Color(0x9fb4bd);
  const fill = new THREE.DirectionalLight(0xcfe6ff, 0.9);
  fill.position.set(-1, -2, 1.5);
  scene.add(fill);
  const t0 = performance.now();
  const hand = createModelHand();
  (window as unknown as { __built: string }).__built = `${hand.triangles} triangles in ${Math.round(performance.now() - t0)} ms`;
  const mid = V(0.01, 0, -0.09);
  const shots: [string, keyof typeof HAND_POSES, THREE.Vector3, THREE.Vector3?][] = [
    ['back', 'flat', V(0, 0.32, -0.08)],
    ['palm', 'flat', V(0, -0.32, -0.1)],
    ['thumb side', 'flat', V(0.3, 0.02, -0.1)],
    ['little-finger side', 'flat', V(-0.3, 0.05, -0.1)],
    ['relaxed', 'relaxed', V(0.2, 0.2, 0.12)],
    ['reaching', 'reaching', V(0.15, 0.25, 0.15)],
    ['lip grip', 'lipGrip', V(0.25, -0.1, -0.05)],
    ['fist', 'fist', V(0.22, 0.12, -0.2)],
  ];
  for (const [label, pose, eye] of shots) {
    views.push({
      label,
      build: () => {
        hand.pose(HAND_POSES[pose]);
        hand.group.updateMatrixWorld(true);
        return [hand.group];
      },
      eye: eye.clone().add(mid), look: mid, fov: 40,
    });
  }
}
const ready: Promise<void>[] = [];
if (mode === 'grip') {
  // the lip grip on a real fish from the game (a code-built Dorado), held up head to the left, as in his video
  scene.background = new THREE.Color(0x2fa6b0);
  const tb = performance.now();
  const hand = createModelHand();
  console.log(`hand built in ${(performance.now() - tb).toFixed(0)} ms`);
  const poseName = (new URLSearchParams(location.search).get('pose') ?? 'lipGrip') as keyof typeof HAND_POSES;
  hand.pose(HAND_POSES[poseName]);
  ready.push(prepareFish('dorado', 'adult', 'hero').then(() => {
    const fish = fishModel('dorado', 'adult', 'hero');
    // head to the left (its +x to world -x), back up, its near flank toward the camera (+z)
    fish.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(-1, 0, 0), V(0, 1, 0), V(0, 0, -1)));
    fish.updateMatrixWorld(true);
    const mouth = (fish.userData.mouth as THREE.Vector3).clone().applyMatrix4(fish.matrixWorld);
    placeLipGrip(hand, mouth, V(-1, 0, 0), V(0, 1, 0), V(0, 0, 1));
    hand.group.updateMatrixWorld(true);
    const t0 = performance.now();
    const head = measureHead(fish);
    const t1 = performance.now();
    const before = handDepths(hand, head);
    const t2 = performance.now();
    if (!new URLSearchParams(location.search).has('nofit')) fitGrip(hand, head, HAND_POSES[poseName]);
    console.log(`measure ${(t1 - t0).toFixed(0)} ms, fit ${(performance.now() - t2).toFixed(0)} ms`);
    const after = handDepths(hand, head);
    const fmt = (o: Record<string, number>): string => Object.entries(o).map(([k, d]) => `${k} ${d}`).join(', ');
    console.log(`mm into the fish, before: ${fmt(before)}\nafter: ${fmt(after)}`);
    // where each fingertip ends up, in mm from the mouth (x toward the tail, y up, z toward the angler)
    const names = ['index', 'middle', 'ring', 'little', 'thumb'], last = [0.019, 0.02, 0.02, 0.017, 0.024];
    (window as unknown as { __built?: string }).__built = names.map((n, i) => {
      const p = hand.mesh.skeleton.bones[3 * i + 3].localToWorld(V(0, 0, -last[i])).sub(mouth).multiplyScalar(1000);
      return `${n} ${p.x.toFixed(0)},${p.y.toFixed(0)},${p.z.toFixed(0)}`;
    }).join('; ') + `\n  sunk in (mm), before fitting: ${fmt(before)}\n  after: ${fmt(after)}`;
    const L = fish.userData.length as number;
    const mid = mouth.clone().add(V(0.06, -0.04, 0));
    const shots: [string, THREE.Vector3, THREE.Vector3][] = [
      ['as in the video', V(0.06, 0.3, 0.36), mouth.clone().add(V(L * 0.22, -0.05, 0))],
      ['close, in front', V(-0.02, 0.06, 0.32), mid],
      ['close, from below', V(-0.05, -0.28, 0.18), mid],
      ['close, from the far side', V(0.02, 0.06, -0.32), mid],
    ];
    for (const [label, eye, look] of shots) views.push({ label, build: () => [hand.group, fish], eye: eye.add(look), look, fov: 38 });
  }));
}
if (mode === 'rodgrip') {
  // the right hand closed round the life-size rod's grip, as in the catch
  scene.background = new THREE.Color(0x2fa6b0);
  const rod = createRod('boat', true);
  const hand = createModelHand(0.0016, false, false);
  hand.group.scale.x = -1;
  rod.group.add(hand.group);
  const fit = fitRodGrip(hand, rod.group, rod.gripX, 0.0129);
  (window as unknown as { __built?: string }).__built = `pose ${JSON.stringify(fit.pose)}`;
  rod.group.updateMatrixWorld(true);
  const mid = V(rod.gripX, -0.01, 0);
  const shots: [string, THREE.Vector3][] = [
    ['from his eyes', V(-0.25, 0.3, 0.2)],
    ['from the right', V(0, 0.02, 0.3)],
    ['from the left', V(0, 0.02, -0.3)],
    ['from below', V(0.02, -0.3, 0.05)],
  ];
  for (const [label, eye] of shots) views.push({ label, build: () => [rod.group], eye: eye.add(mid), look: mid, fov: 40 });
}
function render(): void {
const cols = views.length > 4 ? 4 : 2, rows = Math.ceil(views.length / cols);
const cw = W / cols, ch = H / rows;
const cam = new THREE.PerspectiveCamera(40, 1.6, 0.01, 20);
renderer.setScissorTest(true);
views.forEach((v, i) => {
  const objs = v.build();
  scene.add(...objs);
  cam.fov = v.fov ?? 40;
  cam.aspect = cw / ch;
  cam.updateProjectionMatrix();
  cam.up.copy(v.up ?? UPY);
  cam.position.copy(v.eye);
  cam.lookAt(v.look);
  const x = (i % cols) * cw, y = (rows - 1 - Math.floor(i / cols)) * ch;
  renderer.setViewport(x, y, cw, ch);
  renderer.setScissor(x, y, cw, ch);
  renderer.render(scene, cam);
  scene.remove(...objs);
});
}
void Promise.all(ready).then(() => {
  render();
  (window as unknown as { __hand: unknown }).__hand = { ready: true, views: views.map((v) => v.label), built: (window as unknown as { __built?: string }).__built };
});
