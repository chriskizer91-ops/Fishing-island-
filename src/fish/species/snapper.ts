/**
 * Yellowtail snapper, 35 cm: the yellow stripe along the side into a forked yellow tail.
 * From Sandcastle Cays; kept here as a worked example of a species file.
 */
import { fract, lin, mixC, smooth, srgb, type C3 } from '../paintkit';
import { common, finGrad, spots, type Species } from '../kit';

const S5c6890 = srgb(0x5c6890);
const Sa59fb6 = srgb(0xa59fb6);
const Se6c240 = srgb(0xe6c240);
const Seae4ea = srgb(0xeae4ea);
const Seec08a = srgb(0xeec08a);
const Sf2bc1a = srgb(0xf2bc1a);
const Sf6f1ec = srgb(0xf6f1ec);
const Sf7d23c = srgb(0xf7d23c);

export const SNAPPER: Species = {
  length: 0.35,
  top: [[0, 0.028], [0.06, 0.06], [0.16, 0.105], [0.3, 0.14], [0.45, 0.15], [0.6, 0.135], [0.75, 0.095], [0.88, 0.062], [1, 0.047]],
  bot: [[0, 0.022], [0.06, 0.045], [0.16, 0.085], [0.32, 0.115], [0.48, 0.12], [0.62, 0.105], [0.76, 0.072], [0.9, 0.05], [1, 0.043]],
  wid: [[0, 0.025], [0.1, 0.045], [0.3, 0.065], [0.5, 0.062], [0.75, 0.04], [1, 0.02]],
  nose: 0.045,
  noseRound: 0.6,
  keel: 0.3,
  flat: 0.85,
  mouth: { y: -0.1, len: 0.085, depth: 0.25 },
  eye: { s: 0.105, y: 0.32, r: 0.045, iris: 0xa82a22, ring: 0xe0a040 },
  gill: 0.26,
  dorsal: [
    {
      s0: 0.3,
      s1: 0.8,
      h: [[0, 0.025], [0.08, 0.095], [0.3, 0.085], [0.52, 0.06], [0.6, 0.075], [0.85, 0.06], [1, 0.01]],
      rake: [0.5, 0.9],
      spines: { until: 0.55, n: 10, depth: 0.22 },
      rays: 22,
      col: finGrad(0xc9b05a, 0xeed266),
    },
  ],
  anal: [{ s0: 0.66, s1: 0.8, h: [[0, 0.02], [0.2, 0.085], [0.7, 0.07], [1, 0.012]], rake: [0.6, 1.0], rays: 9, col: finGrad(0xf0e2b8, 0xf4dc7a) }],
  caudal: { lobe: 0.45, fork: 0.14, span: 0.27, rays: 17, col: (_u, v) => mixC(lin(0xf0c022), lin(0xf6d23a), v) },
  pectoral: { s: 0.28, y0: -0.38, y1: -0.12, h: [[0, 0.07], [0.5, 0.16], [0.85, 0.18], [1, 0.14]], dir: [-1, -0.15, 0.2], rays: 14, col: finGrad(0xc8a8a8, 0xdcc4bc) },
  pelvic: { s: 0.32, y0: -0.97, y1: -0.84, h: [[0, 0.1], [1, 0.085]], dir: [-1, -0.55, 0.3], rays: 6, col: finGrad(0xf2ead8, 0xf4e6c0) },
  paint: (s, yn, side, y) => {
    const mid = -0.12 + 0.14 * s;
    const hw = 0.05 + 0.3 * Math.pow(s, 2.4);
    const stripe = smooth(hw + 0.05, hw - 0.01, Math.abs(yn - mid));
    let col: C3;
    if (yn > mid) {
      col = mixC(Sa59fb6, S5c6890, smooth(mid + 0.1, 0.95, yn));
      // yellow spots and blotches on the back
      const sp = spots(s * 30, yn * 7, side > 0 ? 11 : 17, 0.22, 0.34, 0.85) * smooth(mid + 0.15, mid + 0.3, yn) * smooth(0.18, 0.3, s);
      col = mixC(col, Se6c240, sp * 0.85);
    } else {
      col = mixC(Seae4ea, Sf6f1ec, smooth(mid - 0.1, -0.9, yn));
      // thin pinkish-yellow lines along the lower side
      const f = fract((yn - mid) * 7);
      col = mixC(col, Seec08a, smooth(0.14, 0.0, Math.abs(f - 0.5)) * smooth(mid - 0.1, mid - 0.25, yn) * smooth(-0.9, -0.6, yn) * 0.5);
    }
    col = mixC(col, mixC(Sf2bc1a, Sf7d23c, stripe), stripe);
    return common(col, s, yn, y, SNAPPER, 0.03);
  },
  metal: [0.18, 0.06],
  rough: 0.34,
};
