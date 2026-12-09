/**
 * The props lab: a page that shows the angler, the rods, the line, the float
 * and the boats the same way every time, so they can be checked by eye. Not
 * part of the game. `tools/props-look.mjs` builds this page, opens it in a
 * headless browser and saves a picture of each view to `lab/output/props-*.png`.
 *
 * The water here is a plain flat blue sheet at y = 0 and the shore a flat
 * sand-coloured sheet: the real sea and islands are made elsewhere.
 *
 * Views:
 *   rods, rods-bent        the five rods side by side, straight and at full strain
 *   poses-<rod>            the angler in the five poses (idle, charge, cast, wait, fight), seen from behind
 *   poses-front            the same five from in front (light rod)
 *   close-<pose>           one angler close up from his right, to check the hands on the rod
 *   game-<pose>            from the game camera, on the shore: idle, charge, cast (float in the air), wait, fight
 *   game-far, game-near    the float at 58 m and at 10 m (near: with a bite pulling it under)
 *   raft-game, raft-close, sloop-game, sloop-close, sloop-whole    each boat with the angler aboard
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RODS as TACKLE, type RodId } from '../src/game/tackle';
import { createAngler, createBoat, createFloat, createLine, createRod, FLOAT_AIR_HEIGHT, type Angler, type Boat, type Pose } from '../src/props/index';

declare global {
  interface Window {
    __props: {
      ready: boolean;
      views: string[];
      /** Width and height in dots a view wants. */
      shape: (name: string) => [number, number];
      view: (name: string) => Promise<string>;
      /** What the last picture cost to draw. */
      info: () => { triangles: number; drawCalls: number };
    };
  }
}

const canvas = document.createElement('canvas');
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfe1f2);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;
const sun = new THREE.DirectionalLight(0xfff2dc, 2.6);
sun.position.set(-6, 12, 7);
const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x6a7f86, 1.0);
scene.add(sun, hemi);

const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 600);

// the flat sea and the flat shore
const sea = new THREE.Mesh(new THREE.PlaneGeometry(800, 800).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2b86ad, roughness: 0.75, metalness: 0, envMapIntensity: 0.25 }));
const sand = new THREE.Mesh(new THREE.PlaneGeometry(60, 14).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe2cf9c, roughness: 0.95 }));
sand.position.set(0, 0.005, 4.5);
const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(60, 30), new THREE.MeshBasicMaterial({ color: 0xe9edf0 }));
scene.add(sea, sand, backdrop);

const line = createLine();
const float = createFloat();
scene.add(line.object, float.group);

const ROD_IDS = TACKLE.map((r) => r.id);
const POSES: [Pose, number][] = [
  ['idle', 0],
  ['charge', 1],
  ['cast', 0.5],
  ['wait', 0],
  ['fight', 0],
];

// One angler for the game views, and a row of five for the pose sheets (made when first needed).
const hero = createAngler();
scene.add(hero.group);
let row: Angler[] | null = null;
const rowGroup = new THREE.Group();
scene.add(rowGroup);
const boats = new Map<string, Boat>();
const rodRack = new THREE.Group();
scene.add(rodRack);
const racked = ROD_IDS.map((id) => createRod(id));
racked.forEach((r, i) => {
  r.group.position.set(0, 1.6 - i * 0.36, 0);
  rodRack.add(r.group);
});

function fit(): void {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}

/** Lets a pose settle, as it would after a second of play. */
function settle(a: Angler, boat?: Boat): void {
  for (let i = 0; i < 12; i++) a.update(0.1);
  boat?.update(0.37);
  float.update(0.21);
}

const tip = new THREE.Vector3();
const at = new THREE.Vector3();
const end = new THREE.Vector3();

/** Puts the hero into a pose with the float and line to match. Returns after the pose has settled. */
function stage(pose: Pose, o: { rod?: RodId; aim?: number; dist?: number; strain?: number; dip?: number; boat?: Boat } = {}): void {
  const rod = o.rod ?? 'light';
  const aim = o.aim ?? 0;
  const dist = o.dist ?? 24;
  hero.setRod(rod);
  hero.setAim(aim);
  const target = new THREE.Vector3(Math.sin(aim) * dist, 0, -Math.cos(aim) * dist);
  line.setVisible(pose !== 'idle' && pose !== 'charge');
  float.setVisible(pose !== 'idle' && pose !== 'charge');
  if (pose === 'cast') {
    hero.setPose('charge', 1);
    settle(hero, o.boat);
    hero.setPose('cast', 0.62);
    settle(hero, o.boat);
    // the float partway through its flight
    hero.tip(tip);
    const p = 0.4;
    at.lerpVectors(tip, target, p);
    float.set(at, 0, Math.sin(Math.PI * p) * (dist / 40) * (5 / FLOAT_AIR_HEIGHT));
    float.update(0.3);
    line.set(tip, float.lineEnd(end), 0.2);
    return;
  }
  hero.setPose(pose, pose === 'charge' ? 1 : 0);
  const strain = o.strain ?? (pose === 'fight' ? 0.85 : 0);
  if (pose === 'fight') hero.setStrain(strain, target);
  else hero.setStrain(0, target);
  settle(hero, o.boat);
  float.set(target, o.dip ?? (pose === 'fight' ? 0.7 : 0));
  float.update(0.2);
  line.set(hero.tip(tip), float.lineEnd(end), strain);
}

function show(o: { hero?: boolean; row?: boolean; rack?: boolean; sand?: boolean; boat?: string; backdrop?: boolean }): Boat | undefined {
  hero.group.visible = !!o.hero;
  rowGroup.visible = !!o.row;
  rodRack.visible = !!o.rack;
  sand.visible = !!o.sand;
  backdrop.visible = !!o.backdrop;
  sea.visible = !o.backdrop;
  for (const b of boats.values()) b.group.visible = false;
  if (!o.hero) {
    line.setVisible(false);
    float.setVisible(false);
  }
  hero.group.position.set(0, 0, 0);
  if (!o.boat) return undefined;
  let b = boats.get(o.boat);
  if (!b) {
    b = createBoat(o.boat as 'raft' | 'sloop');
    // the angler stays at the middle of the world; the boat is slid sideways so its standing place is under his feet
    b.group.position.set(-b.stand.x, 0, -b.stand.z);
    scene.add(b.group);
    boats.set(o.boat, b);
  }
  b.group.visible = true;
  hero.group.position.y = b.stand.y; // his feet on the deck
  return b;
}

function look(from: [number, number, number], to: [number, number, number], fov = 50): void {
  camera.fov = fov;
  camera.position.set(...from);
  camera.lookAt(...to);
  camera.updateProjectionMatrix();
}
const gameCamera = (): void => look([0, 6, 7], [0, 0, -14], 50);

async function makeRow(): Promise<Angler[]> {
  if (!row) {
    row = POSES.map((_, i) => {
      const a = createAngler();
      a.group.position.set((i - 2) * 2.1, 0, 0);
      rowGroup.add(a.group);
      return a;
    });
    await Promise.all(row.map((a) => a.ready));
  }
  return row;
}
async function poseRow(rod: RodId): Promise<void> {
  const r = await makeRow();
  r.forEach((a, i) => {
    const [pose, amount] = POSES[i];
    a.setRod(rod);
    if (pose === 'cast') {
      a.setPose('charge', 1);
      settle(a);
    }
    a.setPose(pose, amount);
    if (pose === 'fight') a.setStrain(0.85, at.set(a.group.position.x + 2, 0, -18));
    settle(a);
  });
}

const WIDE: [number, number] = [1800, 720];
const GAME: [number, number] = [1280, 720];
const VIEWS: Record<string, { shape: [number, number]; run: () => Promise<void> | void }> = {
  rods: {
    shape: [1800, 760],
    run: () => {
      show({ rack: true, backdrop: true });
      racked.forEach((r) => r.setBend(0));
      backdrop.position.set(1.4, 0.8, -0.4);
      look([1.42, 0.86, 4.6], [1.42, 0.86, 0], 26);
    },
  },
  'rods-bent': {
    shape: [1800, 1000],
    run: () => {
      show({ rack: true, backdrop: true });
      racked.forEach((r) => r.setBend(1));
      backdrop.position.set(1.4, 0.4, -0.4);
      look([1.3, 0.45, 5.4], [1.3, 0.45, 0], 28);
    },
  },
  'rods-reels': {
    shape: [1800, 900],
    run: () => {
      show({ rack: true, backdrop: true });
      racked.forEach((r) => r.setBend(0));
      backdrop.position.set(0.4, 0.8, 0.6);
      backdrop.rotation.y = Math.PI;
      look([0.35, 0.95, -1.9], [0.42, 0.82, 0], 40);
    },
  },
  'poses-front': {
    shape: WIDE,
    run: async () => {
      show({ row: true, sand: true });
      await poseRow('light');
      look([-1.0, 1.9, -6.4], [0, 1.3, 0], 38);
    },
  },
  'game-far': {
    shape: GAME,
    run: () => {
      show({ hero: true, sand: true });
      stage('wait', { dist: 58, aim: 0.22 });
      gameCamera();
    },
  },
  'game-near': {
    shape: GAME,
    run: () => {
      show({ hero: true, sand: true });
      stage('wait', { dist: 10, aim: -0.3, dip: 0.55 });
      gameCamera();
    },
  },
};
for (const rod of ROD_IDS) {
  VIEWS[`poses-${rod}`] = {
    shape: WIDE,
    run: async () => {
      show({ row: true, sand: true });
      await poseRow(rod);
      look([0.9, 2.6, 6.8], [0.1, 1.45, -0.4], 40);
    },
  };
}
for (const [pose] of POSES) {
  VIEWS[`close-${pose}`] = {
    shape: [1100, 900],
    run: () => {
      show({ hero: true, sand: true });
      stage(pose, { dist: 20 });
      look([2.3, 1.75, -1.5], [0.1, 1.2, -0.25], 40);
    },
  };
  VIEWS[`game-${pose}`] = {
    shape: GAME,
    run: () => {
      show({ hero: true, sand: true });
      stage(pose, pose === 'fight' ? { dist: 20, aim: 0.15 } : { dist: 30 });
      gameCamera();
    },
  };
}
VIEWS['close-cane'] = {
  shape: [1100, 900],
  run: () => {
    show({ hero: true, sand: true });
    stage('wait', { rod: 'cane', dist: 12 });
    look([2.3, 1.75, -1.5], [0.1, 1.2, -0.25], 40);
  },
};
for (const id of ['raft', 'sloop'] as const) {
  VIEWS[`${id}-game`] = {
    shape: GAME,
    run: () => {
      const b = show({ hero: true, boat: id });
      stage('wait', { rod: id === 'raft' ? 'cane' : 'boat', dist: 22, aim: 0.1, boat: b });
      gameCamera();
    },
  };
  VIEWS[`${id}-fight`] = {
    shape: GAME,
    run: () => {
      const b = show({ hero: true, boat: id });
      stage('fight', { rod: id === 'raft' ? 'light' : 'biggame', dist: 20, aim: -0.2, boat: b });
      gameCamera();
    },
  };
  VIEWS[`${id}-close`] = {
    shape: [1400, 900],
    run: () => {
      const b = show({ hero: true, boat: id });
      stage('wait', { rod: id === 'raft' ? 'cane' : 'boat', dist: 22, aim: 0.1, boat: b });
      if (id === 'raft') look([4.6, 2.9, -6.6], [-0.3, 1.3, 0], 42);
      else look([-4.5, 3.2, -6.5], [1.0, 1.9, 0.3], 42);
    },
  };
}
VIEWS['sloop-whole'] = {
  shape: [1400, 1300],
  run: () => {
    const b = show({ hero: true, boat: 'sloop' });
    stage('wait', { rod: 'boat', dist: 22, aim: 0.1, boat: b });
    look([-4, 5.6, -21], [-4, 5.4, 0], 40);
  },
};
VIEWS['raft-whole'] = {
  shape: [1400, 1000],
  run: () => {
    const b = show({ hero: true, boat: 'raft' });
    stage('idle', { rod: 'cane', boat: b });
    look([-5.5, 4.2, 8.5], [0, 1.6, 1], 40);
  },
};

window.__props = {
  ready: false,
  views: Object.keys(VIEWS),
  shape: (name) => VIEWS[name]?.shape ?? GAME,
  async view(name) {
    const v = VIEWS[name];
    if (!v) return `no view called ${name}`;
    await hero.ready;
    backdrop.rotation.y = 0;
    await v.run();
    fit();
    renderer.render(scene, camera);
    return 'ok';
  },
  info: () => ({ triangles: renderer.info.render.triangles, drawCalls: renderer.info.render.calls }),
};
hero.ready.then(() => {
  window.__props.ready = true;
});
