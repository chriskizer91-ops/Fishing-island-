/**
 * A bed of eelgrass or river weed: hundreds of long narrow blades growing in clumps, thick in the middle of the bed
 * and thinning out in tongues at its edge, all leaning and waving the same way with the swell (or the current).
 * Dark at the root where they shade each other, olive to yellow-green where the light gets to them, a few tips
 * gone brown. A few stones lie among them.
 */
import * as THREE from 'three';
import { fbm3 } from '../closeup';
import { Stack, blade, pick, type Rnd } from './common';

const ROOTS = [0x1c2a12, 0x22301a, 0x1a2514];
const MIDS = [0x32481a, 0x3c521e, 0x2e4418, 0x445624];
const TIPS = [0x5a662a, 0x6a6e2e, 0x4e6028, 0x74662c, 0x5a4c22];

/** The blades of a bed `r` across, leaning toward `heading` (radians); `river` makes them longer and laid over. */
export function weedBed(rnd: Rnd, r: number, heading: number, river: boolean): THREE.BufferGeometry {
  const st = new Stack(), s0 = Math.floor(rnd() * 999);
  const root = new THREE.Color(), tip = new THREE.Color(), mid = new THREE.Color();
  const blades = Math.round(Math.min(2200, 300 + 230 * r * r));
  const clumps = Math.round(blades / 22);
  let made = 0;
  for (let c = 0; c < clumps * 8 && made < blades; c++) {
    const a = rnd() * Math.PI * 2, d = r * Math.sqrt(rnd());
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    // the bed is thick in the middle and breaks up into tongues and patches toward its edge
    const dense = fbm3(x * 0.6 / Math.max(1, r * 0.4), 0, z * 0.6 / Math.max(1, r * 0.4), s0, 3) + 0.45 - (d / r) ** 2 * 0.6;
    if (dense < 0.5) continue;
    const n = Math.round(12 + rnd() * 22 * Math.min(1, (dense - 0.5) * 3));
    const spread = 0.1 + rnd() * 0.16;
    const tall = (river ? 1.0 : 0.7) * (0.75 + rnd() * 0.5) * (1.1 - (d / r) * 0.5);
    root.setHex(pick(rnd, ROOTS));
    mid.setHex(pick(rnd, MIDS));
    for (let b = 0; b < n && made < blades; b++, made++) {
      tip.copy(mid).lerp(new THREE.Color(pick(rnd, TIPS)), 0.4 + rnd() * 0.6);
      const ba = rnd() * Math.PI * 2, bd = spread * Math.sqrt(rnd());
      blade(st, {
        x: x + Math.cos(ba) * bd, y: -0.05, z: z + Math.sin(ba) * bd,
        heading: heading + (rnd() - 0.5) * (river ? 0.7 : 1.6),
        lean: (river ? 0.35 : 0.12) + rnd() * 0.25,
        curl: (river ? 0.9 : 0.5) + rnd() * 0.6,
        length: tall * (0.6 + rnd() * 0.7), width: 0.035 + rnd() * 0.025, segs: 5,
        root, tip, phase: rnd() * 0.8 + x * 0.05, twist: (rnd() - 0.5) * 3,
      });
    }
  }
  return st.build({ sway: true });
}
