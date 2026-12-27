/**
 * The light round a boat, as a picture of every direction (it stands in for the sky's light, which the close-up's scene
 * does not have): the sky above, pale toward the horizon with a few soft clouds; below the horizon the sea, and looking
 * further down the boat itself, white mouldings and teak in the sun. It is what makes steel shine and a glossy hull show
 * the sky; without it anything shiny is black. How much of it a material shows is its envMapIntensity.
 */
import * as THREE from 'three';
import { dataTexture, wrapNoise } from '../closeup';

const mix = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

let made: THREE.DataTexture | null = null;
// (painted at once, not later: a material that gets its light after it was first drawn has to be built twice)
function boatLight(): THREE.DataTexture {
  if (made) return made;
  const W = 256, H = 128, data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const el = ((y + 0.5) / H - 0.5) * Math.PI, up = Math.sin(el);
    for (let x = 0; x < W; x++) {
      const u = x / W;
      let r: number, g: number, b: number;
      if (up > 0) {
        const k = Math.pow(1 - up, 3), cloud = smooth(0.55, 0.8, wrapNoise(u * 12, up * 6, 12, 1000, 41) * 0.7 + wrapNoise(u * 30, up * 14, 30, 1000, 42) * 0.3) * (1 - k * 0.6) * 0.5;
        r = mix(0.2, 0.62, k); g = mix(0.36, 0.72, k); b = mix(0.66, 0.84, k);
        r = mix(r, 0.92, cloud); g = mix(g, 0.93, cloud); b = mix(b, 0.95, cloud);
      } else {
        // the sea near the horizon, then the white boat and its teak further down, in patches
        const boat = smooth(-0.08, -0.4, up), patch = wrapNoise(u * 16, up * 5, 16, 1000, 43), teakish = smooth(0.62, 0.72, patch);
        r = mix(0.1, mix(0.82, 0.55, teakish), boat); g = mix(0.22, mix(0.8, 0.36, teakish), boat); b = mix(0.32, mix(0.74, 0.18, teakish), boat);
        const shade = 0.75 + 0.25 * wrapNoise(u * 40, up * 9, 40, 1000, 44);
        r *= shade; g *= shade; b *= shade;
      }
      const o = (y * W + x) * 4;
      data[o] = clamp(Math.round(r * 255), 0, 255);
      data[o + 1] = clamp(Math.round(g * 255), 0, 255);
      data[o + 2] = clamp(Math.round(b * 255), 0, 255);
      data[o + 3] = 255;
    }
  }
  made = dataTexture(data, W, H, false);
  made.mapping = THREE.EquirectangularReflectionMapping;
  return made;
}
/** Let these materials show the light round the boat. */
export function shine(mats: THREE.MeshStandardMaterial[]): void {
  for (const m of mats) m.envMap = boatLight();
}
