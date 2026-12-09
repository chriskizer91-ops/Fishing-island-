/**
 * The fishing line, from the rod tip to the float.
 *
 * Where it came from: the idea of drawing the line as a thin ribbon that
 * turns to face the camera and keeps about the same width on screen near and
 * far is from Sandcastle Cays (`src/render/fishingGear.ts`, `FishingLine`);
 * the sag between the tip and the float is the raft game's
 * (`raft-simulation/src/rod.js`). New here: the slack line droops onto the
 * water and lies on it, and the colour warns as the strain rises
 * (pale, then amber, then red when it is about to part).
 *
 * The line is about two and a half dots wide on a phone screen at any
 * distance, so it can be seen out to the longest cast (58 m). One draw call.
 *
 * Add `object` to the scene itself (not to something that moves): the points
 * given to `set` are in world space.
 */
import * as THREE from 'three';
import { clamp, mix, smooth } from './build';

export interface Line {
  readonly object: THREE.Object3D;
  /** Draw the line from the rod tip to a point; it sags when slack and goes straight and changes colour as strain nears 1. */
  set(from: THREE.Vector3, to: THREE.Vector3, strain: number): void;
  setVisible(on: boolean): void;
  /**
   * Optional: the height of the water at (x, z) right now, so a slack line lies on the waves.
   * Left alone, the water is taken to be flat at y = 0.
   */
  waterAt: ((x: number, z: number) => number) | null;
  /** Width of the line as a share of its distance from the camera (0.003 = 3 mm wide at 1 m, 3 cm at 10 m). */
  width: number;
}

const SEGS = 36;

const VERT = /* glsl */ `
attribute vec3 along;
attribute float side;
uniform float uWidth;
void main() {
  vec3 p = position;
  vec3 toCam = cameraPosition - p;
  float dist = length(toCam);
  vec3 across = cross(along, toCam);
  float l = length(across);
  across = l > 1e-5 ? across / l : vec3(1.0, 0.0, 0.0);
  p += across * side * max(uWidth * dist, 0.0015) * 0.5;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FRAG = /* glsl */ `
uniform vec3 uColor;
void main() {
  gl_FragColor = vec4(uColor, 1.0);
  #include <colorspace_fragment>
}`;

// the line's colours: slack, working hard, about to break
const SLACK = new THREE.Color(0xf6f3e6);
const HARD = new THREE.Color(0xffc93a);
const BREAK = new THREE.Color(0xff2a1e);

export function createLine(): Line {
  const n = (SEGS + 1) * 2;
  const pos = new Float32Array(n * 3);
  const along = new Float32Array(n * 3);
  const side = new Float32Array(n);
  const idx: number[] = [];
  for (let i = 0; i <= SEGS; i++) {
    side[i * 2] = -1;
    side[i * 2 + 1] = 1;
    if (i < SEGS) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('along', new THREE.BufferAttribute(along, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('side', new THREE.BufferAttribute(side, 1));
  g.setIndex(idx);
  const uniforms = { uWidth: { value: 0.003 }, uColor: { value: SLACK.clone() } };
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, side: THREE.DoubleSide });
  mat.name = 'fishing-line';
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'fishing-line';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  const pts = new Float32Array((SEGS + 1) * 3);

  const line: Line = {
    object: mesh,
    waterAt: null,
    get width() {
      return uniforms.uWidth.value;
    },
    set width(w: number) {
      uniforms.uWidth.value = w;
    },
    set(from, to, strain) {
      const s = clamp(strain, 0, 1);
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const dist = Math.hypot(dx, to.y - from.y, dz);
      // how far the middle of the line hangs below the straight line: a lot when slack, nothing when tight.
      // Never much more than the tip's height, so a long slack line comes down to the water in an easy
      // curve and then lies on it, instead of dropping straight off the tip.
      const slack = 1 - smooth(0, 0.55, s);
      const drop = Math.max(0, from.y - to.y);
      const sag = slack * slack * Math.min(0.1 * dist + 0.2, drop * 1.1 + 0.4);
      for (let i = 0; i <= SEGS; i++) {
        const u = i / SEGS;
        const x = from.x + dx * u;
        const z = from.z + dz * u;
        let y = mix(from.y, to.y, u) - sag * Math.sin(Math.PI * u);
        if (sag > 0.001 && i > 0 && i < SEGS) {
          const water = (line.waterAt ? line.waterAt(x, z) : 0) + 0.025;
          if (y < water && mix(from.y, to.y, u) >= water - 0.05) y = water;
        }
        pts[i * 3] = x;
        pts[i * 3 + 1] = y;
        pts[i * 3 + 2] = z;
      }
      for (let i = 0; i <= SEGS; i++) {
        const a = Math.max(0, i - 1) * 3;
        const b = Math.min(SEGS, i + 1) * 3;
        const tx = pts[b] - pts[a];
        const ty = pts[b + 1] - pts[a + 1];
        const tz = pts[b + 2] - pts[a + 2];
        for (let k = 0; k < 2; k++) {
          const o = (i * 2 + k) * 3;
          pos[o] = pts[i * 3];
          pos[o + 1] = pts[i * 3 + 1];
          pos[o + 2] = pts[i * 3 + 2];
          along[o] = tx;
          along[o + 1] = ty;
          along[o + 2] = tz;
        }
      }
      g.getAttribute('position').needsUpdate = true;
      g.getAttribute('along').needsUpdate = true;
      const c = uniforms.uColor.value;
      if (s < 0.6) c.copy(SLACK);
      else if (s < 0.85) c.copy(SLACK).lerp(HARD, (s - 0.6) / 0.25);
      else c.copy(HARD).lerp(BREAK, (s - 0.85) / 0.15);
    },
    setVisible(on) {
      mesh.visible = on;
    },
  };
  return line;
}
