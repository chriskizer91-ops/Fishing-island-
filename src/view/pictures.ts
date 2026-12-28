/**
 * Little pictures of the rods, the boats and the baits for the shop and the bait box: each is the game's own model,
 * photographed once in the background and kept as an image.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BAITS } from '../game/bait';
import { RODS } from '../game/tackle';
import { createBait, type BaitModelId } from '../props/baits';
import { catchBoat } from '../props/catchBoats';
import { painted } from '../props/closeup';
import { createRod } from '../props/rod';
import { paintStep } from '../fish/kit';
import { disposeFish, fishModel } from './models';
import { LIVE_FISH } from './onHook';

const W = 228, H = 156;
const rest = (ms: number): Promise<void> => new Promise((go) => setTimeout(go, ms));

/**
 * Fills `into` ("rod:cane", "boat:yacht", "bait:crab"): the rods first, which the opening choice shows, then the bait,
 * then the boats, once `boatsReady` has made them. Waits while `busy`; `done` is called as each lot is in.
 */
export async function makePictures(into: Map<string, string>, busy: () => boolean, done: () => void, boatsReady: () => Promise<void>): Promise<void> {
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, W / H, 0.01, 200);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.6);
  sun.position.set(-2, 4, 5);
  scene.add(sun, new THREE.HemisphereLight(0xe8f6ff, 0x8fa8a8, 1));
  /** Photograph an object from this side (radians round, radians up), filling the frame with `box` or all of it. */
  const take = (key: string, o: THREE.Object3D, round: number, up: number, focus?: THREE.Box3): void => {
    const hold = new THREE.Group();
    hold.add(o);
    scene.add(hold);
    hold.updateMatrixWorld(true);
    const box = focus ?? new THREE.Box3().setFromObject(hold), mid = box.getCenter(new THREE.Vector3());
    const dir = new THREE.Vector3(Math.sin(round) * Math.cos(up), Math.sin(up), Math.cos(round) * Math.cos(up));
    camera.position.copy(mid).add(dir);
    camera.up.set(0, 1, 0);
    camera.lookAt(mid);
    camera.updateMatrixWorld();
    // (as near as the corners of its box allow)
    const inv = camera.matrixWorldInverse, tan = Math.tan((camera.fov * Math.PI) / 360), p = new THREE.Vector3();
    let far = -Infinity; // (how much further back than one metre it has to stand)
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv);
      far = Math.max(far, Math.abs(p.y) / tan + p.z, Math.abs(p.x) / (tan * camera.aspect) + p.z);
    }
    const away = (1 + far) * 1.06;
    camera.position.copy(mid).addScaledVector(dir, away);
    camera.far = away * 6;
    camera.near = away * 0.04;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    into.set(key, canvas.toDataURL('image/png'));
    scene.remove(hold);
  };
  const turn = async (act: () => void): Promise<void> => {
    while (busy()) await rest(600);
    try { act(); } catch (e) { console.error('a picture could not be made', e); }
    await rest(40);
  };
  // (the reel end of the rod, the rest running off out of the picture)
  for (const r of RODS) await turn(() => {
    const rod = createRod(r.id).group, a = 0.42;
    rod.rotation.z = a;
    take('rod:' + r.id, rod, 0, 0.08, new THREE.Box3(new THREE.Vector3(-0.04, -0.14, -0.1), new THREE.Vector3(0.95 * Math.cos(a), 0.95 * Math.sin(a), 0.1)));
  });
  done();
  for (const b of BAITS) {
    if (b.kind === 'live') {
      const [kind, cls] = LIVE_FISH[b.id as keyof typeof LIVE_FISH];
      while (!paintStep(kind, cls, 'swim', 5)) await rest(20);
      await turn(() => { const f = fishModel(kind, cls, 'swim'); take('bait:' + b.id, f, Math.PI + 0.35, 0.12); disposeFish(f); });
    } else await turn(() => {
      const o = createBait(b.id as BaitModelId);
      if (b.id === 'minnow') o.rotation.z = 1.15; // (long and thin: laid over, it fills the picture)
      take('bait:' + b.id, o, 0.25, 0.12);
    });
  }
  done();
  await boatsReady();
  await painted();
  for (const kind of ['rowboat', 'sailboat', 'yacht'] as const) {
    await turn(() => {
      const boat = catchBoat(kind).group, home = boat.parent, was = { p: boat.position.clone(), r: boat.rotation.clone(), s: boat.scale.x, v: boat.visible };
      boat.position.set(0, 0, 0);
      boat.rotation.set(0, 0, 0);
      boat.scale.setScalar(1);
      boat.visible = true;
      // (the hull and the cabin: a whole mast would leave the boat a speck)
      const box = new THREE.Box3().setFromObject(boat);
      box.max.y = Math.min(box.max.y, kind === 'sailboat' ? 2.2 : 4.5);
      take('boat:' + kind, boat, Math.PI - 0.7, 0.3, box);
      (home ?? scene).add(boat);
      if (!home) boat.removeFromParent();
      boat.position.copy(was.p);
      boat.rotation.copy(was.r);
      boat.scale.setScalar(was.s);
      boat.visible = was.v;
    });
  }
  scene.environment?.dispose();
  pmrem.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  done();
}
