/**
 * Picture fish: a fish's model made straight from the owner's picture of it
 * (the quick picture method, `tools/fish_bake/quick.py`). The game uses these
 * for every species that has no model built in code yet (the owner's choice,
 * 2026-12-09), so all twenty fish can be caught.
 *
 * The build packs each picture and its small "shape" picture into the page as
 * `__PICTURE_FISH`. Here the picture is put on both sides of a grid that the
 * shape picture puffs out into a body with thin fins. Head toward +X, back up
 * +Y, like the code-built fish, and it swims with the same bend, so the kit's
 * `wiggle` and `disposeFish` work on it as they do on a code fish.
 */
import * as THREE from 'three';
import { addFishFx, fishFx } from './kit';

export interface PictureSize { id: string; w: number; h: number; grid: [number, number]; thick: number; fills: number; flat: boolean; tex: string; shape: string }
const DATA: Record<string, PictureSize[]> = (globalThis as { __PICTURE_FISH?: Record<string, PictureSize[]> }).__PICTURE_FISH ?? {};

/** The species that have picture models packed in the page. */
export function pictureKinds(): string[] {
  return Object.keys(DATA);
}

interface Built { geo: THREE.BufferGeometry; map: THREE.Texture; flat: boolean }
const built = new Map<string, Promise<Built>>();

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('picture fish: a picture did not load'));
    im.src = src;
  });
}

async function build(q: PictureSize, length: number): Promise<Built> {
  const [tex, shape] = await Promise.all([loadImage(q.tex), loadImage(q.shape)]);
  const [gw, gh] = q.grid;
  const c = document.createElement('canvas');
  c.width = gw;
  c.height = gh;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(shape, 0, 0);
  const px = ctx.getImageData(0, 0, gw, gh).data;
  const wide = length / q.fills, high = (wide * q.h) / q.w;
  const raw = new Float32Array(gw * gh), near = new Uint8Array(gw * gh);
  for (let i = 0; i < gw * gh; i++) {
    raw[i] = (px[i * 4] / 255) * q.thick * wide;
    near[i] = px[i * 4 + 1] > 127 ? 1 : 0;
  }
  // the shape picture has only 256 steps of thickness: one soft pass takes the steps out
  const z = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) {
    for (let i = 0; i < gw; i++) {
      let sum = 0, n = 0;
      for (let b = -1; b <= 1; b++) {
        for (let a = -1; a <= 1; a++) {
          const x = i + a, y = j + b;
          if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
          const wgt = a === 0 && b === 0 ? 4 : a === 0 || b === 0 ? 2 : 1;
          sum += raw[y * gw + x] * wgt;
          n += wgt;
        }
      }
      z[j * gw + i] = raw[j * gw + i] > 0 ? sum / n : 0;
    }
  }
  const count = gw * gh;
  const pos = new Float32Array(count * 6), uv = new Float32Array(count * 4);
  for (let j = 0; j < gh; j++) {
    for (let i = 0; i < gw; i++) {
      const k = j * gw + i, u = (i + 0.5) / gw, v = (j + 0.5) / gh;
      for (const side of [0, 1]) {
        const o = (k + side * count) * 3;
        pos[o] = (0.5 - u) * wide;
        pos[o + 1] = (0.5 - v) * high;
        pos[o + 2] = side === 0 ? -z[k] : z[k];
        uv[(k + side * count) * 2] = u;
        uv[(k + side * count) * 2 + 1] = 1 - v;
      }
    }
  }
  const index: number[] = [];
  for (let j = 0; j < gh - 1; j++) {
    for (let i = 0; i < gw - 1; i++) {
      const a = j * gw + i, b = a + 1, d = a + gw, e = d + 1;
      if (!(near[a] && near[b] && near[d] && near[e])) continue;
      index.push(a, d, e, a, e, b, a + count, e + count, d + count, a + count, b + count, e + count);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const map = new THREE.Texture(tex);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return { geo, map, flat: q.flat };
}

function find(kind: string, cls?: string): PictureSize {
  const sizes = DATA[kind];
  if (!sizes) throw new Error(`picture fish: no pictures of "${kind}"`);
  return sizes.find((s) => s.id === cls) ?? sizes[0];
}
/** Gets a picture fish ready ahead of time, so it is there the moment it is wanted. */
export function preparePicture(kind: string, cls: string | undefined, length: number): Promise<void> {
  const q = find(kind, cls), key = `${kind}:${q.id}`;
  let p = built.get(key);
  if (!p) built.set(key, (p = build(q, length)));
  return p.then(() => undefined);
}

// the same swimming bend as the code-built fish (src/fish/kit.ts)
const BEND = `
float fishXn = clamp((uWiggle.z - position.x) / uWiggle.w, 0.0, 1.0);
float fishPh = uWiggle.x - 5.2 * fishXn;
float fishA = uWiggle.y * uWiggle.w * (0.02 - 0.06 * fishXn + 0.2 * fishXn * fishXn);
float fishDA = uWiggle.y * uWiggle.w * (-0.06 + 0.4 * fishXn);
float fishSlope = -(fishDA * sin(fishPh) - 5.2 * fishA * cos(fishPh)) / uWiggle.w;
`;

/**
 * A picture fish `length` metres long. It comes back at once and its skin appears a moment later, when its
 * pictures have been read (at once if `preparePicture` was called first).
 */
export function pictureModel(kind: string, cls: string | undefined, length: number): THREE.Group {
  const q = find(kind, cls);
  const g = new THREE.Group();
  g.name = `fish:${kind}:${q.id}`;
  const u = { value: new THREE.Vector4(0, 0, length / 2, length) };
  const fx = fishFx();
  g.userData = { kind, cls: q.id, detail: 'picture', picture: true, flat: q.flat, length, mouth: new THREE.Vector3(length * 0.47, 0, 0), wiggle: u.value, fx: fx.uFishFx.value, sky: fx.uFishSky, phase: 0, lastTime: NaN, shadows: true, dead: false };
  let p = built.get(`${kind}:${q.id}`);
  if (!p) built.set(`${kind}:${q.id}`, (p = build(q, length)));
  void p.then((b) => {
    if (g.userData.dead) return;
    const mat = new THREE.MeshStandardMaterial({ map: b.map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, metalness: 0 });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWiggle = u;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uWiggle;')
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${BEND}\nobjectNormal.x -= fishSlope * objectNormal.z;\nobjectNormal = normalize(objectNormal);`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += fishA * sin(fishPh);');
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= 1.0 - 0.35 * uFishFx.y;');
      addFishFx(shader, fx);
    };
    mat.customProgramCacheKey = () => 'picture-fish-bend-2';
    const mesh = new THREE.Mesh(b.geo, mat);
    mesh.name = 'fish:skin';
    mesh.castShadow = g.userData.shadows as boolean;
    // a flat fish (the ray) was painted from above: it is laid down with its painted side up
    if (b.flat) mesh.rotation.x = -Math.PI / 2;
    g.add(mesh);
  });
  return g;
}
