/**
 * Mahi-mahi (dorado), 90 cm: blunt head, a dorsal fin all down the back, green-gold and blue.
 * From Sandcastle Cays; kept here as a worked example of a species file.
 */
import { fbm, lin, mixC, mulC, ramp, smooth, srgb, type C3 } from '../paintkit';
import { common, finGrad, spots, type Species } from '../kit';

const S22609a = srgb(0x22609a);
const S22788e = srgb(0x22788e);
const S2e4a3a = srgb(0x2e4a3a);
const S3c9a92 = srgb(0x3c9a92);
const S3e9a7c = srgb(0x3e9a7c);
const S3f86d8 = srgb(0x3f86d8);
const S9cba48 = srgb(0x9cba48);
const Sd8c83c = srgb(0xd8c83c);
const Se6cf3c = srgb(0xe6cf3c);
const Seedb62 = srgb(0xeedb62);
const Sf3eba8 = srgb(0xf3eba8);

export const MAHI: Species = {
  length: 0.9,
  top: [[0, 0.075], [0.02, 0.12], [0.06, 0.15], [0.12, 0.165], [0.22, 0.162], [0.4, 0.142], [0.6, 0.108], [0.78, 0.07], [0.92, 0.042], [1, 0.034]],
  bot: [[0, 0.03], [0.04, 0.06], [0.12, 0.098], [0.25, 0.112], [0.42, 0.103], [0.6, 0.08], [0.78, 0.055], [0.92, 0.036], [1, 0.031]],
  wid: [[0, 0.03], [0.06, 0.055], [0.2, 0.065], [0.45, 0.055], [0.75, 0.035], [1, 0.02]],
  nose: 0.05,
  noseRound: 0.5,
  keel: 0.32,
  flat: 0.85,
  mouth: { y: -0.3, len: 0.075, depth: 0.2 },
  eye: { s: 0.085, y: -0.02, r: 0.03, iris: 0x2e2a1e, ring: 0xc9b04a },
  gill: 0.2,
  dorsal: [
    {
      s0: 0.045,
      s1: 0.955,
      h: [[0, 0.055], [0.05, 0.105], [0.15, 0.1], [0.5, 0.078], [0.85, 0.052], [0.97, 0.03], [1, 0.012]],
      rake: [0.35, 0.8],
      rays: 56,
      col: (u, v) => mixC(mixC(lin(0x1c3a8a), lin(0x2d5fb8), v), lin(0x2a7aa6), smooth(0.7, 1, u) * 0.4),
    },
  ],
  anal: [{ s0: 0.52, s1: 0.955, h: [[0, 0.03], [0.08, 0.065], [0.8, 0.048], [1, 0.012]], rake: [0.5, 0.85], rays: 26, col: (_u, v) => mixC(lin(0xd8c64a), lin(0x6a9a7a), smooth(0.5, 1, v)) }],
  caudal: { lobe: 0.33, fork: 0.08, span: 0.27, rays: 17, col: (u, v) => mixC(mixC(lin(0xa8b83e), lin(0xc9c84a), v * 0.6), lin(0x3e8a8e), smooth(0.75, 1, v) * 0.6 + 0.2 * smooth(0.3, 0.0, Math.abs(u - 0.5))) },
  pectoral: { s: 0.2, y0: -0.45, y1: -0.2, h: [[0, 0.06], [0.5, 0.12], [0.85, 0.14], [1, 0.11]], dir: [-1, -0.18, 0.2], rays: 14, col: finGrad(0x6e948e, 0xa8b878) },
  pelvic: { s: 0.22, y0: -0.97, y1: -0.84, h: [[0, 0.12], [1, 0.11]], dir: [-1, -0.55, 0.3], rays: 6, col: finGrad(0xd8d68a, 0xf0e8a8) },
  paint: (s, yn, side, y) => {
    let col = ramp([Sf3eba8, Seedb62, Sd8c83c, S9cba48, S3e9a7c, S22788e, S22609a], 0.5 + 0.5 * yn);
    // brighter gold along the middle of the side, blue-green toward the tail
    col = mixC(col, Se6cf3c, smooth(0.5, 0.0, Math.abs(yn + 0.05)) * 0.35 * smooth(0.95, 0.6, s));
    col = mixC(col, S3c9a92, smooth(0.7, 1.0, s) * smooth(-0.6, 0.2, yn) * 0.5);
    // scattered blue spots on the sides, a few dark ones low down
    const sd = side > 0 ? 31 : 37;
    const blue = spots(s * 34, yn * 8, sd, 0.18, 0.3, 0.8) * smooth(-0.5, -0.2, yn) * smooth(0.85, 0.6, yn) * smooth(0.14, 0.22, s);
    col = mixC(col, S3f86d8, blue * 0.85);
    const dark = spots(s * 26 + 7, yn * 6, sd + 5, 0.15, 0.24, 0.5) * smooth(-0.85, -0.6, yn) * smooth(-0.15, -0.35, yn) * smooth(0.2, 0.28, s);
    col = mixC(col, S2e4a3a, dark * 0.6);
    // a fine shimmer of noise, like the living colours
    col = mulC(col, 0.94 + 0.12 * fbm(s * 20, yn * 6 + side * 3, 41, 2));
    return common(col, s, yn, y, MAHI, 0.02);
  },
  metal: [0.12, 0.3],
  rough: 0.32,
};
