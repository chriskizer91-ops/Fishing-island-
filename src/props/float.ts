/**
 * The float (bobber) on the water.
 *
 * Where it came from: the shape is the round red-and-white bobber with a
 * little stem of Sandcastle Cays (`src/render/fishingGear.ts`, `buildFloat`).
 * That game also drew its float bigger when far away so a bite stays easy to
 * see (`floatBoost`); the same idea is used here, done in the drawing program.
 *
 * SIZE (chosen so it reads from the game camera at 10 to 58 m): the ball is
 * 14 cm across close up (a real one is about 5 cm), with a tall red stem. Past
 * about 10 m from the camera it stops shrinking on screen: it is drawn bigger
 * the farther away it is, so it always covers about the same number of dots
 * (roughly 1.5% of the picture's height for the ball, twice that with the
 * stem).
 *
 * One mesh, one draw call. Add `group` to the scene itself.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TAU, clamp, grid, lin, mix, tube } from './build';

export interface Float {
  readonly group: THREE.Group;
  /**
   * Put the float at a world position (y = water height there). `dip` 0 = riding the water, 1 = pulled
   * under by a bite. `air` 0..1 is how high it is lifted while it flies during a cast: 0 = on the
   * water, 1 = the top of the arc (`FLOAT_AIR_HEIGHT` metres up). For a simple arc pass
   * sin(pi * progress of the flight).
   */
  set(position: THREE.Vector3, dip: number, air?: number): void;
  setVisible(on: boolean): void;
  update(dt: number): void;
  /** Where the line should end: the middle of the float, lifted if it is in the air (world space). */
  lineEnd(out: THREE.Vector3): THREE.Vector3;
}

/** How high `air = 1` lifts the float (metres). */
export const FLOAT_AIR_HEIGHT = 5;
/** Radius of the ball close up (metres). */
export const FLOAT_RADIUS = 0.07;
/** Past this distance from the camera the float is drawn bigger, to stay the same size on screen (metres). */
export const FLOAT_GROW_FROM = 10;

function buildFloat(): THREE.BufferGeometry {
  const R = FLOAT_RADIUS;
  const red = lin(0xe3262a);
  const white = lin(0xf7f4ec);
  const orange = lin(0xff7a1a);
  const ball = grid({
    us: Array.from({ length: 13 }, (_, i) => i / 12),
    vs: [0, 0.1, 0.22, 0.36, 0.47, 0.5, 0.53, 0.64, 0.78, 0.9, 1],
    wrapU: true,
    flip: true,
    pos: (u, v) => {
      const th = TAU * u;
      const ph = Math.PI * v;
      return [R * Math.sin(ph) * Math.cos(th), R * Math.cos(ph), R * Math.sin(ph) * Math.sin(th)];
    },
    col: (_u, v) => (v < 0.5 ? red : white),
  });
  // a tall stem with a bright tip, so there is still something to see when the ball is half under
  const stem = tube({
    path: (t) => [0, mix(R * 0.85, R * 2.9, t), 0],
    radius: (t) => mix(R * 0.2, R * 0.13, t) * (t > 0.78 ? 1.9 : 1),
    nu: 6,
    ts: [0, 0.4, 0.77, 0.79, 1],
    caps: [0, 2],
    capLen: 0.7,
    ref: [1, 0, 0],
    col: (t) => (t > 0.78 ? orange : t > 0.4 ? white : red),
  });
  const nub = tube({ path: (t) => [0, mix(-R * 0.85, -R * 1.25, t), 0], radius: () => R * 0.1, nu: 5, ts: [0, 1], caps: [0, 1], ref: [1, 0, 0], col: () => white });
  const g = mergeGeometries([ball, stem, nub]);
  if (!g) throw new Error('float: could not join the parts');
  g.deleteAttribute('uv');
  return g;
}

export function createFloat(): Float {
  const group = new THREE.Group();
  group.name = 'float';
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0 });
  mat.name = 'float';
  // Grow with distance from the camera, about the float's own middle (done in the drawing program).
  // How far it has sunk is done there too, so a float drawn bigger also sinks further.
  const sink = { value: 0 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSink = sink;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uSink;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      {
        vec3 floatAt = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        transformed.y -= uSink;
        transformed *= max(1.0, distance(cameraPosition, floatAt) / ${FLOAT_GROW_FROM.toFixed(1)});
      }`,
    );
  };
  mat.customProgramCacheKey = () => 'props-float';
  const mesh = new THREE.Mesh(buildFloat(), mat);
  mesh.name = 'float';
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  // the ball sits inside `tilt`, which leans and bobs; `group` is where the game put it
  const tilt = new THREE.Group();
  tilt.add(mesh);
  group.add(tilt);

  let t = Math.random() * 10;
  let dip = 0;
  let air = 0;
  let spin = 0;
  const R = FLOAT_RADIUS;

  function place(): void {
    const flying = clamp(air * 6, 0, 1);
    // riding: it sits a little low in the water and nods. Bitten: it goes right under, tip and all.
    const bob = (1 - flying) * (Math.sin(t * 2.3) * 0.012 + Math.sin(t * 3.7 + 1) * 0.006);
    tilt.position.y = air * FLOAT_AIR_HEIGHT + bob;
    sink.value = (1 - flying) * (R * 0.15 + dip * R * 3.6);
    // in the air it tumbles end over end; on the water it leans a little, more when something tugs
    const lean = 0.1 + 0.25 * Math.sin(Math.PI * clamp(dip, 0, 1));
    tilt.rotation.z = flying * spin + (1 - flying) * Math.sin(t * 1.7) * lean;
    tilt.rotation.x = (1 - flying) * Math.cos(t * 1.3) * lean * 0.7;
  }

  return {
    group,
    set(position, d, a = 0) {
      group.position.copy(position);
      dip = clamp(d, 0, 1);
      air = clamp(a, 0, 1);
      place();
    },
    setVisible(on) {
      group.visible = on;
    },
    update(dt) {
      t += dt;
      if (air > 0) spin += dt * 9;
      else spin = 0;
      place();
    },
    lineEnd(out) {
      return out.copy(group.position).setY(group.position.y + tilt.position.y * group.scale.y);
    },
  };
}
