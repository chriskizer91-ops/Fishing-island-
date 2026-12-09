/**
 * The method comparison page: the same viewer showing a fish built in code
 * (the arapaima) and a fish made from the owner's picture (the dorado), each
 * beside the picture it was made from. Not part of the game.
 * `node tools/build-compare.mjs` builds it into `dist/compare/`.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { disposeFish, fishModel, fishStats, prepareFish, wiggle } from '../src/fish/kit';
import '../src/fish/species/index';
import doradoBaby from '../models/dorado/baby.glb';
import doradoAdult from '../models/dorado/adult.glb';
import doradoMassive from '../models/dorado/massive.glb';

/** Filled in by the build from models/dorado/manifest.json. */
declare const __DORADO__: { id: string; length_m: number; triangles: number; kb: number }[];

interface Size { id: string; label: string; length: number; facts: string }
interface Method { id: 'code' | 'picture'; folder: string; sizes: Size[] }

const title = (id: string): string => id.charAt(0).toUpperCase() + id.slice(1);
const GLB: Record<string, Uint8Array> = { baby: doradoBaby, adult: doradoAdult, massive: doradoMassive };
const ARAPAIMA: [string, number][] = [['baby', 0.75], ['medium', 1.3], ['large', 2.0], ['massive', 2.6], ['supermassive', 3.2]];
const METHODS: Method[] = [
  { id: 'code', folder: 'arapaima', sizes: ARAPAIMA.map(([id, length]) => ({ id, label: title(id), length, facts: '' })) },
  {
    id: 'picture',
    folder: 'dorado',
    sizes: __DORADO__.map((s) => ({
      id: s.id,
      label: title(s.id),
      length: s.length_m,
      facts: `${s.triangles.toLocaleString('en-US')} triangles. A ${s.kb} KB file, with the skin taken from your picture of this size.`,
    })),
  },
];

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const stage = $('stage');
const canvas = $<HTMLCanvasElement>('view');
const picture = $<HTMLImageElement>('picture');
const status = $('status');
const facts = $('facts');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene();
const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = env;
const key = new THREE.DirectionalLight(0xffffff, 2.2);
const fill = new THREE.DirectionalLight(0xffffff, 0.45);
const hemi = new THREE.HemisphereLight(0xffffff, 0xc8c2b6, 0.9);
key.position.set(-1.5, 4, -3);
fill.position.set(1, -2, -2);
scene.add(key, fill, hemi);
const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 200);
const controls = new OrbitControls(camera, canvas);
controls.enablePan = false;
controls.enableDamping = true;

const LIGHTS = {
  studio: { bg: 0xeef2f3, env: 0.55, key: 2.2, keyColor: 0xffffff, hemi: 0.9, sky: 0xffffff, ground: 0xc8c2b6 },
  water: { bg: 0x0b3a44, env: 0.18, key: 2.4, keyColor: 0xcfeff2, hemi: 0.55, sky: 0x9fd8e0, ground: 0x0a2c38 },
};
function setLight(name: keyof typeof LIGHTS): void {
  const l = LIGHTS[name];
  scene.background = new THREE.Color(l.bg);
  scene.environmentIntensity = l.env;
  key.intensity = l.key;
  key.color.set(l.keyColor);
  key.position.set(name === 'water' ? 0 : -1.5, 4, name === 'water' ? -0.6 : -3);
  hemi.intensity = l.hemi;
  hemi.color.set(l.sky);
  hemi.groundColor.set(l.ground);
  stage.dataset.light = name;
}

// The swimming bend, for a model that did not come from the fish kit: the same formula as src/fish/kit.ts.
const WIGGLE_VERT = `
float fishXn = clamp((uWiggle.z - position.x) / uWiggle.w, 0.0, 1.0);
float fishPh = uWiggle.x - 5.2 * fishXn;
float fishA = uWiggle.y * uWiggle.w * (0.02 - 0.06 * fishXn + 0.2 * fishXn * fishXn);
float fishDA = uWiggle.y * uWiggle.w * (-0.06 + 0.4 * fishXn);
float fishSlope = -(fishDA * sin(fishPh) - 5.2 * fishA * cos(fishPh)) / uWiggle.w;
`;
function bendable(root: THREE.Object3D): THREE.Vector4 {
  const box = new THREE.Box3().setFromObject(root);
  const u = { value: new THREE.Vector4(0, 0, box.max.x, box.max.x - box.min.x) };
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const m = mesh.material as THREE.MeshStandardMaterial;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uWiggle = u;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uWiggle;')
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${WIGGLE_VERT}\nobjectNormal.x -= fishSlope * objectNormal.z;\nobjectNormal = normalize(objectNormal);`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += fishA * sin(fishPh);');
    };
    m.customProgramCacheKey = () => 'picture-fish-bend';
    m.needsUpdate = true;
  });
  return u.value;
}

let method = METHODS[1];
let size = method.sizes[method.sizes.length - 1];
let model: THREE.Object3D | null = null;
let bend: THREE.Vector4 | null = null;
let phase = 0;
let swim = 0;
let view = 'side';
let ticket = 0;
const glbCache = new Map<string, THREE.Object3D>();

function frameFish(): void {
  const L = size.length;
  const aspect = Math.max(0.4, canvas.clientWidth / Math.max(1, canvas.clientHeight));
  const d = Math.max((L * 1.16) / (0.536 * aspect), (L * 0.52) / 0.536);
  const at: Record<string, [number, number, number]> = {
    side: [0, 0, -d], far: [0, 0, d], above: [0, d, -d * 0.001], below: [0, -d, -d * 0.001], front: [d * 0.62, 0, -d * 0.001], quarter: [d * 0.62, d * 0.3, -d * 0.62],
  };
  camera.position.set(...(at[view] ?? at.side));
  camera.near = L * 0.02;
  camera.far = L * 30;
  camera.updateProjectionMatrix();
  controls.target.set(0, 0, 0);
  controls.minDistance = L * 0.35;
  controls.maxDistance = d * 3;
  controls.update();
}

async function show(): Promise<void> {
  const mine = ++ticket;
  picture.src = `pictures/${method.folder}-${size.id}.webp`;
  picture.alt = `Your picture of the ${size.label} ${method.folder}`;
  status.textContent = method.id === 'code' ? 'Painting the skin…' : 'Loading…';
  status.hidden = false;
  let next: THREE.Object3D;
  let nextBend: THREE.Vector4 | null = null;
  if (method.id === 'code') {
    await prepareFish('arapaima', size.id, 'hero', 10);
    if (mine !== ticket) return;
    next = fishModel('arapaima', size.id, 'hero');
    const st = fishStats('arapaima', size.id, 'hero');
    const light = fishStats('arapaima', size.id, 'swim');
    facts.textContent = `${st.triangles.toLocaleString('en-US')} triangles, with a ${light.triangles.toLocaleString('en-US')}-triangle version for fish swimming in the water. No picture file: the skin is painted by the code (${st.texture[0]} by ${st.texture[1]}).`;
  } else {
    let root = glbCache.get(size.id);
    if (!root) {
      const bytes = GLB[size.id];
      const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, '');
      root = gltf.scene;
      glbCache.set(size.id, root);
    }
    if (mine !== ticket) return;
    next = root;
    nextBend = (root.userData.bend as THREE.Vector4 | undefined) ?? bendable(root);
    root.userData.bend = nextBend;
    facts.textContent = size.facts;
  }
  if (model) {
    scene.remove(model);
    if (model.userData.kind) disposeFish(model);
  }
  model = next;
  bend = nextBend;
  scene.add(model);
  status.hidden = true;
  frameFish();
}

function fitCanvas(): void {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(() => { fitCanvas(); }).observe(canvas);

/** A row of buttons where exactly one is pressed. */
function choices(holder: HTMLElement, items: { id: string; label: string }[], current: string, pick: (id: string) => void): void {
  holder.querySelectorAll('button').forEach((b) => b.remove());
  for (const item of items) {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = `${holder.id}-${item.id}`;
    b.textContent = item.label;
    b.setAttribute('aria-pressed', String(item.id === current));
    b.addEventListener('click', () => {
      holder.querySelectorAll('button').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
      pick(item.id);
    });
    holder.appendChild(b);
  }
}
function sizeButtons(): void {
  choices($('sizes'), method.sizes, size.id, (id) => {
    size = method.sizes.find((s) => s.id === id) ?? size;
    void show();
  });
}
choices($('methods'), [{ id: 'picture', label: 'Made from your picture: Gilded River Dorado' }, { id: 'code', label: 'Built in code: Crimsonscale Arapaima' }], method.id, (id) => {
  method = METHODS.find((m) => m.id === id) ?? method;
  size = method.sizes[method.sizes.length - 1];
  sizeButtons();
  void show();
});
sizeButtons();
choices($('views'), [{ id: 'side', label: 'Side' }, { id: 'far', label: 'Other side' }, { id: 'above', label: 'Above' }, { id: 'below', label: 'Below' }, { id: 'front', label: 'Head-on' }, { id: 'quarter', label: 'Three-quarter' }], view, (id) => {
  view = id;
  frameFish();
});
choices($('moves'), [{ id: '0', label: 'Still' }, { id: '0.3', label: 'Swimming' }, { id: '1', label: 'Fighting' }], '0', (id) => { swim = Number(id); });
choices($('lights'), [{ id: 'studio', label: 'Plain light' }, { id: 'water', label: 'Under water' }], 'studio', (id) => setLight(id as keyof typeof LIGHTS));

setLight('studio');
fitCanvas();
void show();
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (model) {
    if (model.userData.kind) wiggle(model, now / 1000, swim);
    else if (bend) {
      phase = (phase + dt * (5 + 11 * Math.min(1, swim))) % (Math.PI * 2000);
      bend.x = phase;
      bend.y = swim;
    }
  }
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
(window as unknown as { __compare: unknown }).__compare = { ready: () => !!model && status.hidden };
