/**
 * The hand lab: the gloved hands of the catch close-up on their own.
 *   #hands  four views: holding the rod, reaching open, closed on a fish's jaw, the fist from the side
 *   #rod    the rod hand seen from his eyes as in the game, eight ways round the rod (thumb up the rod or down it)
 *   #jaw    the hand holding a fish up by the jaw, seen from his eyes as in the game, eight ways
 * Photographed by tools/hand-look.mjs; compare with the owner's video, reference/videos/catch-landing.mp4.
 */
import * as THREE from 'three';
import { createHand } from '../src/props/closeup';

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

interface View { label: string; build: () => THREE.Object3D[]; eye: THREE.Vector3; look: THREE.Vector3; fov?: number }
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
  cam.position.copy(v.eye);
  cam.lookAt(v.look);
  const x = (i % cols) * cw, y = (rows - 1 - Math.floor(i / cols)) * ch;
  renderer.setViewport(x, y, cw, ch);
  renderer.setScissor(x, y, cw, ch);
  renderer.render(scene, cam);
  scene.remove(...objs);
});
(window as unknown as { __hand: unknown }).__hand = { ready: true, views: views.map((v) => v.label) };
