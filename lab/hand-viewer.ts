/**
 * The hand viewer: the one modelled hand of the catch (src/props/hand.ts) on its own, to turn round with a finger or
 * the mouse, with buttons for its poses and a switch to see it holding a fish up by the jaw as in the owner's video.
 * Built into one page by tools/build-hand-viewer.mjs (dist/hand-viewer.html).
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createModelHand, HAND_POSES, placeLipGrip, type HandPose } from '../src/props/hand';
import { fishModel, prepareFish } from '../src/fish/kit';
import { fitGrip, measureHead } from '../src/props/handFit';
import '../src/fish/species/index';

const stage = document.getElementById('stage') as HTMLDivElement;
const note = document.getElementById('note') as HTMLParagraphElement;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
stage.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xe4f6ff, 0x1f5960, 1.35));
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
sun.position.set(0.6, 1.4, 0.8);
scene.add(sun);
const fill = new THREE.DirectionalLight(0xbfe4ff, 0.6);
fill.position.set(-1, -0.6, 0.6);
scene.add(fill);
const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 10);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 0.12;
controls.maxDistance = 1.4;

function fit(): void {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
const sizer = new ResizeObserver(fit);
sizer.observe(stage);

// the hand (a moment to shape: it is cut out of a solid at start)
const hand = createModelHand();
scene.add(hand.group);
const shown: HandPose = JSON.parse(JSON.stringify(HAND_POSES.relaxed));
let target: HandPose = HAND_POSES.relaxed;
hand.pose(shown);
note.textContent = `${hand.triangles.toLocaleString()} triangles · 16 bones`;

// the fish he holds (a Dorado from the game), shown with the lip grip
let fish: THREE.Group | null = null;
let holding = false;
const fishReady = prepareFish('dorado', 'adult', 'hero').then(() => {
  fish = fishModel('dorado', 'adult', 'hero');
  fish.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1)));
  fish.visible = false;
  fish.updateMatrixWorld(true);
  scene.add(fish);
  // work out the grip once: put the thumb in the mouth, then settle the palm and fingers on the fish's skin
  const mouth = (fish.userData.mouth as THREE.Vector3).clone().applyMatrix4(fish.matrixWorld);
  placeLipGrip(hand, mouth, new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1));
  gripPose = fitGrip(hand, measureHead(fish), HAND_POSES.lipGrip);
  gripAt.copy(hand.group.position);
  gripTurn.copy(hand.group.quaternion);
  hand.pose(shown);
  if (!holding) standAlone();
});
let gripPose: HandPose = HAND_POSES.lipGrip;
const gripAt = new THREE.Vector3(), gripTurn = new THREE.Quaternion();

/** The hand alone stands upright, fingers up, palm toward the camera, as he would look at his own hand. */
function standAlone(): void {
  hand.group.position.set(0, -0.06, 0);
  hand.group.quaternion.setFromEuler(new THREE.Euler(Math.PI / 2 - 0.25, 0, 0));
}
function frame(at: THREE.Vector3, from: THREE.Vector3): void {
  // (a tall phone screen stands further back so the whole hand fits across it)
  const back = camera.aspect < 0.8 ? 1.7 : 1;
  controls.target.copy(at);
  camera.position.copy(at).addScaledVector(from, back);
  controls.update();
}
standAlone();
fit();
frame(new THREE.Vector3(0, 0.03, 0), new THREE.Vector3(0.26, 0.1, 0.36));

const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-pose]')];
const holdBtn = document.getElementById('hold') as HTMLButtonElement;
function choose(name: string): void {
  target = HAND_POSES[name];
  for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.pose === name));
}
for (const b of buttons) {
  b.addEventListener('click', () => {
    if (holding) setHolding(false);
    choose(b.dataset.pose as string);
  });
}
function setHolding(on: boolean): void {
  holding = on;
  holdBtn.setAttribute('aria-pressed', String(on));
  if (fish) fish.visible = on;
  if (on) {
    target = gripPose;
    for (const b of buttons) b.setAttribute('aria-pressed', 'false');
  } else standAlone();
}
holdBtn.addEventListener('click', () => {
  void fishReady.then(() => {
    setHolding(!holding);
    if (holding && fish) {
      const mouth = (fish.userData.mouth as THREE.Vector3).clone().applyMatrix4(fish.matrixWorld);
      frame(mouth.clone().add(new THREE.Vector3(0.08, -0.04, 0)), new THREE.Vector3(0.05, 0.22, 0.42));
    } else frame(new THREE.Vector3(0, 0.03, 0), new THREE.Vector3(0.26, 0.1, 0.36));
  });
});
choose('relaxed');

// ease each joint toward the chosen pose
const clock = new THREE.Clock();
function ease(dt: number): void {
  const k = 1 - Math.exp(-dt * 7);
  for (let f = 0; f < 4; f++) for (let j = 0; j < 4; j++) shown.fingers[f][j] += (target.fingers[f][j] - shown.fingers[f][j]) * k;
  for (let j = 0; j < 5; j++) shown.thumb[j] += (target.thumb[j] - shown.thumb[j]) * k;
  hand.pose(shown);
  if (holding && fish) {
    hand.group.position.copy(gripAt);
    hand.group.quaternion.copy(gripTurn);
  }
}
renderer.setAnimationLoop(() => {
  ease(Math.min(0.05, clock.getDelta()));
  controls.update();
  renderer.render(scene, camera);
});
document.body.classList.add('ready');
