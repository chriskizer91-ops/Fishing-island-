/**
 * The hands lab: the angler's two hands (src/props/hands.ts) on their own, under light like the game's, so they can
 * be checked by eye. Not part of the game. `tools/hands-look.mjs` builds this page and saves a picture of each view
 * to `lab/output/hands-<view>.jpg`.
 *
 * Views:
 *   game-reel, game-reach, game-hold   as in the landing: from his eyes, winding / reaching down / holding the fish up
 *   rod, reel, jaw                     each grip close up
 *   open-back, open-palm, open-side    the open hand, for its shape
 *   arm, arm-top, wrist                the forearm, cuff, watch and sleeve from the side, from above, the wrist close
 *   hold-near, jaw-under               the fish held by the jaw, from nearer his eyes and from below
 *   jaw-bare                           the jaw grip with the fish hidden: red ball its mouth, blue where the hand holds
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createHand, handTriangles } from '../src/props/hands';
import { createRod } from '../src/props/rod';
import * as kit from '../src/fish/kit';
import '../src/fish/species/index';

declare global {
  interface Window {
    __hands: { ready: boolean; views: string[]; view: (name: string) => Promise<string>; info: () => { triangles: number; drawCalls: number; built: number } };
  }
}

const canvas = document.createElement('canvas');
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xb9d9ea);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.5;
const sun = new THREE.DirectionalLight(0xfff2d6, 3);
sun.position.set(-3, 8, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = sun.shadow.camera.bottom = -2;
sun.shadow.camera.right = sun.shadow.camera.top = 2;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
const hemi = new THREE.HemisphereLight(0xcfe9ff, 0xe8d4a8, 0.5);
scene.add(sun, sun.target, hemi);
// clear shallow water over pale sand, far below the hands
const water = new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8fd3c9, roughness: 0.4 }));
scene.add(water);

const camera = new THREE.PerspectiveCamera(60, 1280 / 800, 0.02, 400);
const t0 = performance.now();
const right = createHand(1, 0.028, 1.2), left = createHand(-1, 0.022, 1.2);
const built = performance.now() - t0;
scene.add(right.group, left.group);
const rod = createRod('boat');
scene.add(rod.group);
let fish: THREE.Group | null = null;
const marks = [0xff2020, 0x2040ff].map((c) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.004, 12, 8), new THREE.MeshBasicMaterial({ color: c, depthTest: false }));
  m.renderOrder = 9;
  m.visible = false;
  scene.add(m);
  return m;
});

// the landing's own numbers (src/main.ts, landingFrame)
const eye = new THREE.Vector3(0, 1.7, 0.5);
const rodX = new THREE.Vector3(), rodY = new THREE.Vector3(), rodZ = new THREE.Vector3(), basis = new THREE.Matrix4();
const handAt = new THREE.Vector3(), handAxis = new THREE.Vector3(), elbow = new THREE.Vector3(), mouth = new THREE.Vector3(), side = new THREE.Vector3(), tmp = new THREE.Vector3();

/** The landing at `reach` (0 = winding, 1 = holding the fish), `up` (0 in the water, 1 lifted), crank angle `spin`. */
function stage(reach: number, up: number, spin = 0, L = 0.45): void {
  const f = fish!;
  const span = Math.max(0.85, L * 1.15);
  const wy = 0;
  const hy = Math.max(eye.y - 0.3 - span * 0.62, wy + 0.3 + 0.14 * L);
  const hz = eye.z - Math.max(span * 0.78, Math.sqrt(Math.max(0, span * span - (eye.y - hy) * (eye.y - hy))));
  const hx = -0.04 * span;
  const wx = 0.15, wz = -0.9;
  f.position.set(wx + (hx - wx) * up, wy - 0.05 + (hy - wy) * up, wz + (hz - wz) * up);
  f.quaternion.setFromEuler(new THREE.Euler(0.4 * (1 - up), -Math.PI * 0.5 - 0.5 + 0.5, 0, 'YXZ'));
  if (up > 0) {
    // (as in the game: its flank to him, turned a little up toward the sun)
    // (the lab's fish faces the other way across its body from the game's, so the turn is mirrored to keep it upright)
    rodZ.set(0, eye.y - hy, eye.z - hz).normalize().addScaledVector(tmp.copy(sun.position).normalize(), 0.45).normalize().negate();
    rodX.set(-1, 0.12, 0).normalize();
    rodY.crossVectors(rodZ, rodX).normalize();
    rodZ.crossVectors(rodX, rodY).normalize();
    basis.makeBasis(rodX, rodY, rodZ);
    f.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(basis), up);
  }
  f.scale.setScalar(L / (f.userData.length as number));
  f.updateMatrixWorld(true);
  mouth.copy(f.userData.mouth as THREE.Vector3);
  f.localToWorld(mouth);
  side.set(0, 0, 1).applyQuaternion(f.quaternion);
  // the rod in his right hand
  rodX.set(-0.1 + 0.7 * reach, 0.42 + 0.35 * reach, -1 + 0.35 * reach).normalize();
  rodY.copy(f.position).sub(eye).normalize().negate();
  rodY.addScaledVector(rodX, -rodY.dot(rodX)).normalize();
  rodZ.crossVectors(rodX, rodY).normalize();
  const roll = 0.6 * (rodZ.x < 0 ? -1 : 1);
  rodY.multiplyScalar(Math.cos(roll)).addScaledVector(rodZ, Math.sin(roll)).normalize();
  rodZ.crossVectors(rodX, rodY).normalize();
  basis.makeBasis(rodX, rodY, rodZ);
  rod.group.quaternion.setFromRotationMatrix(basis);
  handAt.set(eye.x + 0.3 + 0.12 * reach, eye.y - 0.44 + 0.04 * reach, eye.z - 0.34 + 0.08 * reach);
  rod.group.position.copy(handAt).addScaledVector(rodX, -rod.gripX);
  rod.setBend(0.6);
  rod.group.updateMatrixWorld(true);
  right.hold(handAt, rodX, elbow.set(eye.x + 0.58, eye.y - 0.78, eye.z + 0.25));
  handAt.copy(rod.reelHandle!).applyMatrix4(rod.group.matrixWorld);
  handAt.addScaledVector(rodX, Math.cos(spin) * 0.03).addScaledVector(rodY, Math.sin(spin) * 0.03);
  handAxis.copy(rodZ);
  if (reach > 0) {
    tmp.set(0, -1, 0).applyQuaternion(f.quaternion);
    handAt.lerp(tmp.multiplyScalar(0.02 + 0.012 * L).add(mouth), reach);
    handAxis.lerp(side, reach).normalize();
  }
  const big = 1 + (Math.max(1, Math.min(2.6, handAt.distanceTo(eye) / 0.7)) - 1) * reach;
  // (as in the game: reaching out, the arm comes in from the bottom left corner of his view)
  elbow.set(eye.x - 0.5, eye.y - 0.7, eye.z + 0.25);
  if (reach > 0) {
    const cam = new THREE.Object3D();
    cam.position.copy(eye);
    cam.lookAt(f.position);
    cam.rotateY(Math.PI); // (an Object3D looks down +z; a camera down -z)
    tmp.set(-0.34, -0.36, -0.3).applyQuaternion(cam.quaternion).add(eye);
    elbow.lerp(tmp, reach);
  }
  left.hold(handAt, handAxis, elbow, Math.sin(Math.PI * reach) * 0.9, big);
}

/** Runs the landing's left hand from winding to holding, the way the game does, ending at `reach`. */
function play(to: number, up: number): void {
  left.group.visible = false;
  left.group.visible = true;
  for (let r = 0; r <= to + 1e-6; r += 0.05) stage(Math.min(r, to), Math.min(up, r >= 1 ? up : 0));
  stage(to, up);
}

const views = ['game-reel', 'game-reach', 'game-hold', 'rod', 'reel', 'jaw', 'open-back', 'open-palm', 'open-side', 'arm', 'arm-top', 'wrist', 'jaw-under', 'hold-near', 'jaw-bare'];
function look(from: THREE.Vector3, at: THREE.Vector3, fov = 60): void {
  camera.fov = fov;
  camera.position.copy(from);
  camera.lookAt(at);
  camera.updateProjectionMatrix();
}
async function view(name: string): Promise<string> {
  if (!fish) {
    await kit.prepareFish('bass', undefined, 'hero', 50);
    fish = kit.fishModel('bass', undefined, 'hero');
    scene.add(fish);
  }
  fish.visible = rod.group.visible = right.group.visible = left.group.visible = true;
  const target = new THREE.Vector3();
  if (name === 'game-reel') {
    play(0, 0);
    look(eye, target.copy(fish.position));
  } else if (name === 'game-reach') {
    play(0.55, 0);
    look(eye, target.copy(fish.position));
  } else if (name === 'game-hold') {
    play(1, 1);
    look(eye, target.copy(fish.position));
  } else if (name === 'rod') {
    play(0, 0);
    left.group.visible = false;
    const p = rod.group.position.clone().addScaledVector(rodX, rod.gripX);
    look(p.clone().add(new THREE.Vector3(0.12, 0.22, 0.3)), p, 40);
  } else if (name === 'reel') {
    play(0, 0);
    right.group.visible = false;
    const p = handAt.clone();
    look(p.clone().add(new THREE.Vector3(-0.05, 0.2, 0.3)), p, 40);
  } else if (name === 'jaw') {
    play(1, 1);
    right.group.visible = rod.group.visible = false;
    look(mouth.clone().add(new THREE.Vector3(0.05, 0.1, 0.5)), mouth, 40);
  } else if (name === 'jaw-bare') {
    // the jaw grip with the fish hidden: a red ball at its mouth, a blue one where the hand is told to hold
    play(1, 1);
    right.group.visible = rod.group.visible = fish.visible = false;
    marks[0].position.copy(mouth);
    marks[1].position.copy(handAt);
    marks.forEach((m) => (m.visible = true));
    look(mouth.clone().add(new THREE.Vector3(0.05, 0.1, 0.5)), mouth, 30);
    renderer.render(scene, camera);
    marks.forEach((m) => (m.visible = false));
    return 'ok';
  } else if (name === 'jaw-under') {
    play(1, 1);
    right.group.visible = rod.group.visible = false;
    look(mouth.clone().add(new THREE.Vector3(0.12, -0.25, 0.3)), mouth, 40);
  } else if (name === 'hold-near') {
    play(1, 1);
    look(eye.clone().lerp(mouth, 0.45), mouth, 50);
  } else if (name.startsWith('open') || name.startsWith('arm') || name === 'wrist') {
    fish.visible = rod.group.visible = left.group.visible = false;
    const at = new THREE.Vector3(0, 1.2, 0);
    // flat, palm down, fingers away from us
    right.hold(at, new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0.05, 1.15, 0.5), name.startsWith('open') ? 0.9 : 0, 1, 'rod');
    if (name === 'open-back') look(new THREE.Vector3(0.05, 1.6, 0.2), at, 40);
    else if (name === 'open-palm') look(new THREE.Vector3(0.05, 0.8, 0.15), at, 40);
    else if (name === 'open-side') look(new THREE.Vector3(-0.45, 1.25, 0.1), at, 40);
    else if (name === 'arm-top') look(new THREE.Vector3(0.0, 1.75, 0.2), new THREE.Vector3(0, 1.18, 0.15), 40);
    else if (name === 'wrist') look(new THREE.Vector3(0.25, 1.3, 0.12), new THREE.Vector3(0, 1.2, 0.08), 40);
    else look(new THREE.Vector3(0.5, 1.35, 0.25), new THREE.Vector3(0, 1.18, 0.15), 40);
  }
  renderer.render(scene, camera);
  return 'ok';
}
function fitCanvas(): void {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
fitCanvas();
window.__hands = {
  ready: true,
  views,
  view: async (n) => {
    fitCanvas();
    return view(n);
  },
  info: () => ({ triangles: handTriangles(right) + handTriangles(left), drawCalls: renderer.info.render.calls, built }),
};
