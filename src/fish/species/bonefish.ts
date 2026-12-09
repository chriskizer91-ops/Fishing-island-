/**
 * Bonefish, 45 cm: bright silver, sleek, a pointed snout.
 * From Sandcastle Cays; kept here as a worked example of a species file.
 */
import { fract, lin, mixC, ramp, smooth, srgb, type C3 } from '../paintkit';
import { common, finGrad, type Species } from '../kit';

const S3c4646 = srgb(0x3c4646);
const S55686a = srgb(0x55686a);
const S5d7676 = srgb(0x5d7676);
const S7f9696 = srgb(0x7f9696);
const Sb6c4c4 = srgb(0xb6c4c4);
const Sd6dddd = srgb(0xd6dddd);
const Se6eae8 = srgb(0xe6eae8);
const Sf4f5f0 = srgb(0xf4f5f0);

export const BONEFISH: Species = {
  length: 0.45,
  top: [[0, 0.022], [0.05, 0.048], [0.15, 0.088], [0.3, 0.112], [0.45, 0.12], [0.6, 0.106], [0.75, 0.08], [0.9, 0.052], [1, 0.044]],
  bot: [[0, 0.012], [0.05, 0.032], [0.15, 0.072], [0.3, 0.097], [0.48, 0.102], [0.65, 0.086], [0.8, 0.06], [0.92, 0.043], [1, 0.04]],
  wid: [[0, 0.018], [0.08, 0.045], [0.3, 0.075], [0.5, 0.072], [0.75, 0.05], [1, 0.026]],
  nose: 0.035,
  noseRound: 0.85,
  keel: 0.12,
  flat: 0.95,
  mouth: { y: -0.5, len: 0.075, depth: 0.15 },
  eye: { s: 0.1, y: 0.28, r: 0.046, iris: 0x2a2c2c, ring: 0xc8ccc4 },
  gill: 0.25,
  dorsal: [{ s0: 0.38, s1: 0.56, h: [[0, 0.04], [0.12, 0.135], [0.35, 0.1], [0.75, 0.05], [1, 0.02]], rake: [0.55, 0.9], rays: 16, col: finGrad(0x6a7c80, 0xa2b0b0) }],
  anal: [{ s0: 0.8, s1: 0.885, h: [[0, 0.03], [0.2, 0.065], [1, 0.02]], rake: [0.6, 0.9], rays: 8, col: finGrad(0xd8dcd8, 0xe8eae6) }],
  caudal: { lobe: 0.38, fork: 0.12, span: 0.24, rays: 17, col: (_u, v) => mixC(lin(0x8f9c9e), lin(0x56646a), smooth(0.4, 1.0, v)) },
  pectoral: { s: 0.27, y0: -0.7, y1: -0.45, h: [[0, 0.07], [0.5, 0.14], [0.85, 0.16], [1, 0.13]], dir: [-1, -0.15, 0.2], rays: 14, col: (u, v) => mixC(lin(0x5a6466), lin(0xbcc4c4), smooth(0.0, 0.5, v) * (0.7 + 0.3 * u)) },
  pelvic: { s: 0.52, y0: -0.97, y1: -0.85, h: [[0, 0.1], [1, 0.09]], dir: [-1, -0.5, 0.3], rays: 8, col: finGrad(0xe4e8e4, 0xf0f2ee) },
  paint: (s, yn, _side, y) => {
    let col = ramp([Sf4f5f0, Se6eae8, Sd6dddd, Sb6c4c4, S7f9696, S5d7676], 0.5 + 0.5 * yn);
    // faint dark streaks between the scale rows on the upper sides
    const q = fract(yn * 7.5 + 0.3 + 0.1 * s);
    col = mixC(col, S55686a, smooth(0.13, 0.0, Math.abs(q - 0.5)) * 0.45 * smooth(0.1, 0.35, yn) * smooth(0.96, 0.84, s) * smooth(0.2, 0.28, s));
    // the dusky tip of the snout
    col = mixC(col, S3c4646, smooth(0.07, 0.01, s) * 0.85);
    return common(col, s, yn, y, BONEFISH, 0.026);
  },
  metal: [0.7, 0.45],
  rough: 0.26,
};
