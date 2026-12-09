/**
 * Bar jack, 35 cm: silvery, a dark stripe along the back and down into the lower tail lobe.
 * From Sandcastle Cays; kept here as a worked example of a species file.
 */
import { TAU, lin, mix, mixC, mulC, ramp, smooth, srgb, type C3 } from '../paintkit';
import { common, finGrad, type Species } from '../kit';

const S1d252d = srgb(0x1d252d);
const S485e70 = srgb(0x485e70);
const S5f7688 = srgb(0x5f7688);
const S6aa8dc = srgb(0x6aa8dc);
const S8e9aa0 = srgb(0x8e9aa0);
const S9fb0ba = srgb(0x9fb0ba);
const Sc8d1d4 = srgb(0xc8d1d4);
const Se2e7e6 = srgb(0xe2e7e6);
const Sf4f5f0 = srgb(0xf4f5f0);

export const JACK: Species = {
  length: 0.35,
  top: [[0, 0.03], [0.06, 0.068], [0.18, 0.128], [0.33, 0.152], [0.45, 0.15], [0.6, 0.12], [0.75, 0.075], [0.88, 0.04], [1, 0.032]],
  bot: [[0, 0.024], [0.06, 0.052], [0.18, 0.1], [0.35, 0.13], [0.5, 0.125], [0.65, 0.095], [0.8, 0.055], [0.92, 0.035], [1, 0.03]],
  wid: [[0, 0.025], [0.1, 0.045], [0.3, 0.06], [0.5, 0.055], [0.8, 0.03], [1, 0.022]],
  nose: 0.045,
  noseRound: 0.65,
  keel: 0.32,
  flat: 0.82,
  mouth: { y: -0.12, len: 0.08, depth: 0.25 },
  eye: { s: 0.11, y: 0.3, r: 0.05, iris: 0xc8c2a0, ring: 0x8a8a7a },
  gill: 0.27,
  dorsal: [
    { s0: 0.32, s1: 0.44, h: [[0, 0.03], [0.2, 0.095], [0.6, 0.08], [1, 0.02]], rake: [0.45, 0.7], spines: { until: 1, n: 7, depth: 0.25 }, rays: 7, col: finGrad(0x56636c, 0x8a969c) },
    { s0: 0.47, s1: 0.89, h: [[0, 0.03], [0.05, 0.115], [0.2, 0.06], [0.5, 0.045], [0.9, 0.035], [1, 0.012]], rake: [0.7, 1.1], rays: 26, col: finGrad(0x3a4650, 0x8c979d) },
  ],
  anal: [{ s0: 0.6, s1: 0.89, h: [[0, 0.03], [0.07, 0.095], [0.25, 0.05], [0.9, 0.035], [1, 0.012]], rake: [0.7, 1.1], rays: 20, col: finGrad(0xc2c8c8, 0xdadedc) }],
  caudal: {
    lobe: 0.46,
    fork: 0.1,
    span: 0.3,
    rays: 17,
    // the dark stripe from the back runs on into the lower lobe
    col: (u, v) => mixC(mixC(lin(0x7f8a90), lin(0xa5adb0), v), mixC(lin(0x1c242c), lin(0x2c343a), v), smooth(0.5, 0.36, u)),
  },
  pectoral: { s: 0.28, y0: -0.3, y1: -0.05, h: [[0, 0.06], [0.5, 0.16], [0.9, 0.29], [1, 0.27]], dir: [-1, -0.22, 0.18], rays: 16, col: finGrad(0x9aa6ac, 0xc0c8cc) },
  pelvic: { s: 0.32, y0: -0.97, y1: -0.85, h: [[0, 0.08], [1, 0.07]], dir: [-1, -0.55, 0.3], rays: 6, col: finGrad(0xe8ece8, 0xf2f2ee) },
  paint: (s, yn, _side, y) => {
    let col = ramp([Sf4f5f0, Se2e7e6, Sc8d1d4, S9fb0ba, S5f7688, S485e70], 0.5 + 0.5 * yn);
    // The dark stripe along the base of the soft dorsal fin, then down across the tail stalk to the lower lobe.
    const k = smooth(0.84, 1.0, s);
    const yc = mix(0.92, -0.6, k);
    const w = 0.09 + 0.22 * k;
    const on = smooth(0.42, 0.5, s);
    const d = Math.abs(yn - yc);
    col = mixC(col, S6aa8dc, on * smooth(0.06, 0.0, Math.abs(yn - (yc - w - 0.05))) * 0.5 * smooth(0.9, 0.78, s));
    col = mixC(col, S1d252d, on * smooth(w + 0.05, w - 0.02, d));
    // the lateral line, arched in front, with a row of small bony scutes near the tail
    const ll = 0.45 + 0.25 * smooth(0.6, 0.3, s) - 0.3 * smooth(0.6, 0.85, s);
    col = mulC(col, 1 - 0.12 * smooth(0.025, 0.0, Math.abs(yn - ll)) * smooth(0.28, 0.32, s));
    const scute = smooth(0.66, 0.7, s) * smooth(0.06, 0.02, Math.abs(yn - ll)) * (0.5 + 0.5 * Math.cos(s * TAU * 60));
    col = mixC(col, S8e9aa0, scute * 0.5);
    return common(col, s, yn, y, JACK, 0.028);
  },
  metal: [0.6, 0.35],
  rough: 0.28,
};
