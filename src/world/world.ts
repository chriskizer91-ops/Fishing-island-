/**
 * The world the fishing happens in: the water, the sky, the daylight and the
 * land of each place. Made from the owner's earlier games (the note at the
 * top of each file in this folder says what came from where):
 * the sea, sky, day cycle, sand, palms and the way a frame is drawn come from
 * the sailboat game (Sandcastle Cays), with a few touches from the raft
 * game's water.
 *
 * The game adds its own things (fish, boat, angler, line) to `world.scene`
 * and calls `world.update(dt)` then `world.render(camera)` every frame.
 *
 * How a frame is drawn (from the sailboat game's `pipeline.ts`, without the
 * glow pass, which costs too much on a phone):
 *  1. everything except the water and the sky is drawn into a smaller hidden
 *     picture, which the water uses to show what is beneath it (fish!);
 *  2. the whole scene is drawn to the screen.
 * So the price of see-through water is drawing the scene a second time at
 * about a third of the pixels. There is no other after-effect.
 *
 * Things the game should know:
 *  - The angler stands at (0, 0, 0) facing -z; y is up; the mean water level
 *    is y = 0; sizes are metres.
 *  - `createWorld` sets the renderer's tone mapping (the "film look" the sea
 *    was designed with) and turns its shadows on. Give the camera a far
 *    distance of 1500 or more so the sea reaches the horizon.
 *  - Things under the surface are seen through the water only if they are
 *    solid (not see-through materials) or at least write depth.
 */
import * as THREE from 'three';
import type { PlaceId } from '../game/places';
import { applyDaylight } from './daylight';
import { buildHome, buildLake, buildOpenWater, buildRiver, type Land, type LandShared } from './land';
import { Ocean, type WaterLook } from './ocean';
import { createSky, createSkyState } from './sky';

export interface World {
  readonly scene: THREE.Scene;
  setPlace(place: PlaceId): void;
  setTimeOfDay(hours: number): void;
  /** Where the player is looking (x, z): the sun's shadows are worked out for the ground round there. */
  setFocus(x: number, z: number): void;
  /** Advance waves, sky and anything alive. */
  update(dt: number): void;
  /** Height of the water surface at (x, z) right now, so floats and boats can ride it. */
  waterHeight(x: number, z: number): number;
  /** Height of the land at (x, z), or null where there is water. */
  groundHeight(x: number, z: number): number | null;
  /** Height of the bottom under the water at (x, z), or null where it is too deep to matter. */
  bottomHeight(x: number, z: number): number | null;
  /** Draw the scene (with whatever passes you use). I own the camera and the renderer. */
  render(camera: THREE.Camera): void;
  resize(width: number, height: number, pixelRatio: number): void;
  dispose(): void;
}

/** Optional settings, for slower machines. Leave them out for the usual look. */
export interface WorldOptions {
  /** Size of the under-the-water picture next to the screen (default 0.6; a phone can use 0.5). */
  underwaterScale?: number;
  /** Sharpness of the sun's shadows (default 2048; a phone can use 1024; 0 turns shadows off). */
  shadowSize?: number;
  /** Size of the squares the water surface is made of near the viewer, in metres (default 1; a phone can use 1.4). */
  waterStep?: number;
}

// --- The water of each place -------------------------------------------------

/** The sailboat game's blue-green sea. */
const SEA: WaterLook = { deep: 0x0b5f86, shallow: 0x1aa39a, absorb: [0.42, 0.085, 0.07], swell: 1, openSwell: 0, ripple: 1, glare: 0.45, wind: 6.5 };
/**
 * The river: calmer than the sea, and clear jade green (the owner asked for clear, beautiful water everywhere,
 * 2026-12-09; it was the colour of tea before: deep 0x383d1c, shallow 0x6c6c32, absorb [0.16, 0.19, 0.42]).
 */
const RIVER: WaterLook = { deep: 0x0f5a4c, shallow: 0x35a488, absorb: [0.36, 0.1, 0.16], swell: 0.3, openSwell: 0, ripple: 0.55, glare: 0.5, wind: 3 };
/** The lake: still and dark. */
const LAKE: WaterLook = { deep: 0x0f241a, shallow: 0x2c4a2c, absorb: [0.15, 0.13, 0.22], swell: 0.07, openSwell: 0, ripple: 0.22, glare: 0.4, wind: 1 };

const JUNGLE_MIRROR = 0x1f3d1c;
const LAKE_RADIUS = 118;

interface PlaceLook {
  water: WaterLook;
  land: (shared: LandShared) => Land;
  /** Places that share the same land share this name. */
  landKey: string;
  /** How hazy the air is (1 = the open sea). */
  haze: number;
  /** Half-width of the area the sun's shadows cover, and where its middle is (z). */
  shadowSpan: number;
  shadowZ: number;
}

function river(halfWidth: number): PlaceLook {
  return {
    water: { ...RIVER, bank: { kind: 'sides', distance: halfWidth, height: 27, color: JUNGLE_MIRROR } },
    land: () => buildRiver(halfWidth),
    landKey: `river${halfWidth}`,
    haze: 1.15,
    shadowSpan: 12,
    shadowZ: 0,
  };
}
const open = (water: WaterLook): PlaceLook => ({ water, land: buildOpenWater, landKey: 'open', haze: 1, shadowSpan: 12, shadowZ: 0 });

const LOOKS: Record<PlaceId, PlaceLook> = {
  home: { water: SEA, land: buildHome, landKey: 'home', haze: 1, shadowSpan: 42, shadowZ: 10 },
  channel: river(150),
  bends: river(125),
  forest: river(90),
  backwater: river(85),
  lake: {
    water: { ...LAKE, bank: { kind: 'ring', distance: LAKE_RADIUS, height: 27, color: JUNGLE_MIRROR } },
    land: () => buildLake(LAKE_RADIUS),
    landKey: 'lake',
    haze: 1.3,
    shadowSpan: 12,
    shadowZ: 0,
  },
  // Home's water without the island, sheltered behind the bar.
  mangroves: open({ ...SEA, swell: 0.5 }),
  reef: open({ ...SEA, deep: 0x0a5a8c, swell: 0.8, openSwell: 0.15, wind: 7.5 }),
  // Far offshore: deeper blue, a long swell and a few whitecaps.
  bluewater: open({ ...SEA, deep: 0x07478a, shallow: 0x1a86b4, absorb: [0.45, 0.11, 0.055], openSwell: 0.4, wind: 9.5 }),
};

export function createWorld(renderer: THREE.WebGLRenderer, options: WorldOptions = {}): World {
  const underwaterScale = options.underwaterScale ?? 0.6;
  const shadowSize = options.shadowSize ?? 2048;

  // The "film look" the sea and sky were designed with, and the sun's shadows.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = shadowSize > 0;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const skyState = createSkyState();
  const fog = new THREE.FogExp2(skyState.horizon.getHex(), 0.003);
  scene.fog = fog;

  const sun = new THREE.DirectionalLight(0xfff2d6, 3);
  sun.name = 'sun';
  sun.castShadow = shadowSize > 0;
  sun.shadow.mapSize.set(Math.max(1, shadowSize), Math.max(1, shadowSize));
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  const hemi = new THREE.HemisphereLight(0xcfe9ff, 0xe8d4a8, 0.5);
  hemi.name = 'sky light';
  scene.add(sun, sun.target, hemi);

  const sky = createSky(scene, renderer, skyState);
  const ocean = new Ocean(skyState.sunDir, skyState.sunColor, fog.color, options.waterStep ?? 1);
  scene.add(ocean.mesh);

  // The hidden picture of what is under the water (colour, and how far away each point is).
  const depthTex = new THREE.DepthTexture(1, 1);
  depthTex.type = THREE.UnsignedIntType;
  const underRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthTexture: depthTex });
  ocean.setSources(underRT.texture, depthTex, sky.reflection);

  const shared: LandShared = {
    time: { value: 0 },
    sand: { uTime: { value: 0 }, uWaterLevel: { value: 0 }, uSunView: { value: new THREE.Vector3(0, 1, 0) } },
  };
  const lands = new Map<string, Land>();
  let land: Land | null = null;
  let look = LOOKS.home;

  let time = 0;
  let hour = 10.5;
  let focusX = 0, focusZ = 0;
  let skyLitAtHour = -99;
  let skyMirrorAt = -99;

  function relight(): void {
    const light = applyDaylight(hour, look.haze, skyState, sun, hemi, fog);
    ocean.setLight(light.daylight, light.night, light.fogDensity);
    // The sun stands off along its direction and looks back at the play area.
    sun.target.position.set(focusX, 0, focusZ + look.shadowZ);
    sun.position.copy(sun.target.position).addScaledVector(skyState.sunDir, 70);
    const sc = sun.shadow.camera;
    if (sc.right !== look.shadowSpan) {
      sc.left = -look.shadowSpan;
      sc.right = look.shadowSpan;
      sc.top = look.shadowSpan;
      sc.bottom = -look.shadowSpan;
      sc.near = 1;
      sc.far = 160;
      sc.updateProjectionMatrix();
    }
  }

  function setPlace(place: PlaceId): void {
    look = LOOKS[place] ?? LOOKS.home;
    if (land) scene.remove(land.group);
    let next = lands.get(look.landKey);
    if (!next) {
      next = look.land(shared);
      lands.set(look.landKey, next);
    }
    land = next;
    scene.add(land.group);
    ocean.setLook(look.water, land.floor);
    relight();
  }

  const size = new THREE.Vector2();
  const camPos = new THREE.Vector3();
  function sizeUnderwaterPicture(w: number, h: number): void {
    // Never bigger than about a million pixels, however sharp the screen.
    const k = Math.min(underwaterScale, 1150 / Math.max(1, w));
    const rw = Math.max(1, Math.floor(w * k));
    const rh = Math.max(1, Math.floor(h * k));
    if (underRT.width !== rw || underRT.height !== rh) underRT.setSize(rw, rh);
  }

  setPlace('home');

  return {
    scene,
    setPlace,
    setTimeOfDay(hours: number) {
      hour = ((hours % 24) + 24) % 24;
      relight();
    },
    setFocus(x: number, z: number) {
      // (in whole steps, so the shadows do not shimmer as the view glides)
      const fx = Math.round(x / 2) * 2, fz = Math.round(z / 2) * 2;
      if (fx === focusX && fz === focusZ) return;
      focusX = fx;
      focusZ = fz;
      sun.target.position.set(focusX, 0, focusZ + look.shadowZ);
      sun.position.copy(sun.target.position).addScaledVector(skyState.sunDir, 70);
    },
    update(dt: number) {
      time += dt;
      shared.time.value = time;
      shared.sand.uTime.value = time;
    },
    waterHeight(x: number, z: number) {
      return ocean.heightAt(x, z, time);
    },
    groundHeight(x: number, z: number) {
      return land ? land.groundHeight(x, z) : null;
    },
    bottomHeight(x: number, z: number) {
      return land?.bottom ? land.bottom(x, z) : null;
    },
    render(camera: THREE.Camera) {
      camera.updateMatrixWorld();
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      const target = renderer.getRenderTarget();
      if (target) size.set(target.width, target.height);
      else renderer.getDrawingBufferSize(size);
      sizeUnderwaterPicture(size.x, size.y);
      ocean.frame(time, camera, size.x, size.y);
      sky.update(time, camPos.setFromMatrixPosition(camera.matrixWorld));
      shared.sand.uSunView.value.copy(skyState.sunDir).transformDirection(camera.matrixWorldInverse);

      // The sky as the water mirrors it: clouds drift slowly, so every few
      // seconds is plenty. The soft sky light on everything else only changes
      // with the time of day.
      const hourMoved = Math.min(Math.abs(hour - skyLitAtHour), 24 - Math.abs(hour - skyLitAtHour)) > 0.1;
      if (hourMoved || time - skyMirrorAt > 6) {
        sky.captureReflection(time);
        skyMirrorAt = time;
        if (hourMoved) {
          sky.captureLight();
          skyLitAtHour = hour;
        }
      }

      // 1. What is under the water: everything but the water, the sky and the far shore.
      const far = land ? land.far : [];
      ocean.mesh.visible = false;
      sky.mesh.visible = false;
      for (const o of far) o.visible = false;
      renderer.setRenderTarget(underRT);
      renderer.clear();
      renderer.render(scene, camera);
      ocean.mesh.visible = true;
      sky.mesh.visible = true;
      for (const o of far) o.visible = true;

      // 2. The scene itself. The shadows were worked out in step 1; no need to do them twice.
      const shadowsAuto = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.shadowMap.autoUpdate = shadowsAuto;
    },
    resize(width: number, height: number, pixelRatio: number) {
      sizeUnderwaterPicture(Math.floor(width * pixelRatio), Math.floor(height * pixelRatio));
    },
    dispose() {
      if (land) scene.remove(land.group);
      for (const l of lands.values()) l.dispose();
      lands.clear();
      scene.remove(ocean.mesh, sun, sun.target, hemi);
      ocean.dispose();
      sky.dispose();
      underRT.dispose();
      depthTex.dispose();
      sun.shadow.map?.dispose();
    },
  };
}
