/**
 * Blue-striped grunt, 25 cm: yellow with blue stripes, dusky tail.
 * From Sandcastle Cays; kept here as a worked example of a species file.
 */
import { fract, lin, mixC, ramp, smooth, srgb, type C3 } from '../paintkit';
import { common, finGrad, type Species } from '../kit';

const S2f5592 = srgb(0x2f5592);
const S3d8ade = srgb(0x3d8ade);
const S6ab2ee = srgb(0x6ab2ee);
const Sb8382a = srgb(0xb8382a);
const Sc8952a = srgb(0xc8952a);
const Se8a81e = srgb(0xe8a81e);
const Sf6b81c = srgb(0xf6b81c);
const Sf8e290 = srgb(0xf8e290);
const Sfac832 = srgb(0xfac832);

export const GRUNT: Species = {
  length: 0.25,
  top: [[0, 0.035], [0.06, 0.08], [0.15, 0.14], [0.28, 0.2], [0.42, 0.215], [0.55, 0.2], [0.7, 0.14], [0.84, 0.085], [0.94, 0.064], [1, 0.06]],
  bot: [[0, 0.026], [0.06, 0.052], [0.15, 0.1], [0.3, 0.15], [0.45, 0.165], [0.6, 0.15], [0.72, 0.105], [0.84, 0.068], [0.94, 0.055], [1, 0.053]],
  wid: [[0, 0.03], [0.08, 0.05], [0.25, 0.075], [0.45, 0.075], [0.65, 0.055], [0.85, 0.032], [1, 0.022]],
  nose: 0.05,
  noseRound: 0.55,
  keel: 0.35,
  flat: 0.8,
  mouth: { y: -0.08, len: 0.085, depth: 0.25 },
  eye: { s: 0.105, y: 0.38, r: 0.042, iris: 0x2b2620, ring: 0xd9b23a },
  gill: 0.27,
  dorsal: [
    {
      s0: 0.3,
      s1: 0.87,
      h: [[0, 0.03], [0.08, 0.14], [0.25, 0.12], [0.5, 0.07], [0.56, 0.062], [0.63, 0.1], [0.82, 0.086], [0.95, 0.05], [1, 0.012]],
      rake: [0.45, 0.85],
      spines: { until: 0.55, n: 12, depth: 0.28 },
      rays: 24,
      col: (u, v) => mixC(mixC(lin(0xd8b032), lin(0x8f8250), v * 0.7), mixC(lin(0xa89038), lin(0x2c2b28), smooth(0.2, 0.9, v)), smooth(0.5, 0.62, u)),
    },
  ],
  anal: [{ s0: 0.68, s1: 0.86, h: [[0, 0.03], [0.15, 0.11], [0.5, 0.095], [0.9, 0.05], [1, 0.012]], rake: [0.6, 0.95], spines: { until: 0.25, n: 3, depth: 0.2 }, rays: 10, col: finGrad(0xe8b62e, 0xf0cf62) }],
  caudal: { lobe: 0.3, fork: 0.17, span: 0.21, rays: 17, col: (u, v) => mixC(lin(0x9c8a3c), lin(0x2a2a27), smooth(0.05, 0.7, v) * (0.85 + 0.15 * Math.abs(2 * u - 1))) },
  pectoral: { s: 0.29, y0: -0.4, y1: -0.12, h: [[0, 0.07], [0.5, 0.17], [0.85, 0.19], [1, 0.15]], dir: [-1, -0.2, 0.2], rays: 14, col: finGrad(0xd8b03c, 0xe2c870) },
  pelvic: { s: 0.33, y0: -0.97, y1: -0.84, h: [[0, 0.12], [1, 0.1]], dir: [-1, -0.55, 0.3], rays: 6, col: finGrad(0xeab734, 0xf1cd5a) },
  paint: (s, yn, side, y) => {
    let col = ramp([Sf8e290, Sfac832, Sf6b81c, Se8a81e, Sc8952a], 0.5 + 0.5 * yn);
    // Blue stripes following the body; more of them, and wavier, on the head.
    const head = smooth(0.3, 0.1, s);
    const q = yn * (3.7 + 2.0 * head) + 0.3 * Math.sin(s * 11 + yn * 2 + side) * head + 0.15 * s + 0.12;
    const f = fract(q);
    const on = smooth(-0.94, -0.78, yn) * smooth(0.98, 0.88, yn) * smooth(1.0, 0.92, s);
    col = mixC(col, S2f5592, smooth(0.22, 0.28, f) * smooth(0.6, 0.54, f) * on * 0.45);
    col = mixC(col, mixC(S3d8ade, S6ab2ee, 0.5 + 0.4 * yn), smooth(0.27, 0.32, f) * smooth(0.55, 0.5, f) * on);
    col = common(col, s, yn, y, GRUNT, 0.03);
    // red at the corner of the mouth
    return mixC(col, Sb8382a, smooth(0.08, 0.03, Math.abs(yn - GRUNT.mouth.y)) * smooth(0.06, 0.075, s) * smooth(0.095, 0.08, s) * 0.8);
  },
  metal: [0.06, 0.04],
  rough: 0.36,
};
