/** The fisherman lab: him on his own, in a few poses, for `tools/angler-look.mjs`. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GRIPS, loadFisherman, type Fisherman } from '../src/props/fisherman';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
document.body.appendChild(renderer.domElement);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fc4d6);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;
const sun = new THREE.DirectionalLight(0xfff2d6, 3);
sun.position.set(2.5, 5, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 0.5, far: 12 });
sun.shadow.normalBias = 0.01;
scene.add(sun, sun.target);
sun.target.position.set(0, 1, 0);
const cam = new THREE.PerspectiveCamera(35, 1, 0.02, 50);
const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 1, 20), new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: 0.5 }));
scene.add(stick);
let man: Fisherman;
const poses: Record<string, () => void> = {
  rest: () => { man.stand(); },
  rod: () => {
    man.stand({ bow: 0.1, look: V(0, 1.2, 2) });
    const at = V(-0.16, 1.12, 0.42), dir = V(0.05, 0.75, 0.66).normalize();
    stick.visible = true;
    stick.position.copy(at).addScaledVector(dir, 0.25);
    stick.quaternion.setFromUnitVectors(V(0, 1, 0), dir);
    man.hand('R', at.clone().add(V(-0.03, 0, 0)), V(0.55, 0.1, 0.8), V(1, 0, -0.3), V(-0.7, -0.7, -0.1), GRIPS.rod);
    man.hand('L', V(0.02, 1.02, 0.4), V(-0.7, 0.05, 0.7), V(-0.6, 0, -0.8), V(0.7, -0.7, -0.1), GRIPS.knob);
  },
  open: () => { man.stand({ look: V(0, 1.4, 2) }); for (const s of ['L', 'R'] as const) man.hand(s, V(s === 'L' ? 0.2 : -0.2, 1.35, 0.42), V(0, 1, 0.1), V(0, 0, s === 'L' ? 1 : -1), V(s === 'L' ? 1 : -1, -0.6, 0), GRIPS.open); },
  fist: () => { man.stand({ look: V(0, 1.4, 2) }); for (const s of ['L', 'R'] as const) man.hand(s, V(s === 'L' ? 0.2 : -0.2, 1.35, 0.42), V(0, 1, 0.1), V(0, 0, s === 'L' ? 1 : -1), V(s === 'L' ? 1 : -1, -0.6, 0), GRIPS.rod); },
  far: () => { man.stand({ bow: 0.35, sink: 0.12, look: V(0, 0.6, 1.2) }); man.hand('L', V(0.3, 1.0, 3), V(0, 0, 1), V(0, -1, 0), V(1, -0.5, 0), GRIPS.open); man.hand('R', V(-0.2, 0.9, 0.4), V(0.3, 0, 1), V(0, 1, 0), V(-1, -0.5, 0), GRIPS.cradle); },
};
const cams: Record<string, [THREE.Vector3, THREE.Vector3, number]> = {
  front: [V(0.5, 1.35, 3.6), V(0, 0.95, 0), 32],
  side: [V(3.4, 1.2, 0.9), V(0, 0.95, 0.1), 32],
  hands: [V(0, 1.42, 1.25), V(0, 1.36, 0.4), 32],
  hat: [V(0.35, 2.5, 0.9), V(0, 1.75, 0), 24],
  face: [V(0.25, 1.62, 1.1), V(0, 1.62, 0), 30],
  hand: [V(0.45, 1.45, 0.95), V(0.2, 1.36, 0.42), 24],
  eyes: [V(0, 1.72, 0.12), V(0, 1.02, 0.55), 62],
};
const file = (window as unknown as { __ANGLER: string }).__ANGLER;
const bin = Uint8Array.from(atob(file), (ch) => ch.charCodeAt(0));
void loadFisherman(bin.buffer).then((f) => {
  man = f;
  scene.add(f.group);
  Object.assign(window, {
    // how long the arm work takes (ms for one frame's worth, a heavy one)
    __cost: () => { const t = performance.now(); for (let i = 0; i < 100; i++) poses.rod(); return (performance.now() - t) / 100; },
    __lab: (pose: string, view: string, w: number, h: number) => {
      renderer.setSize(w, h);
      stick.visible = false;
      man.bones['head'].scale.setScalar(view === 'eyes' ? 0.001 : 1);
      poses[pose]();
      const [p, t, fov] = cams[view];
      cam.position.copy(p);
      cam.fov = fov;
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      cam.lookAt(t);
      renderer.render(scene, cam);
      return `reach ${man.reach.toFixed(2)} m, triangles ${renderer.info.render.triangles}`;
    },
  });
});
