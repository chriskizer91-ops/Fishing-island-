/**
 * A test fish for the kit's opt-in features, NOT a game fish (it is not in
 * `src/fish/species/index.ts`, so it never reaches the game). It uses every
 * feature added on 2026-12-09, so their look can be checked in one place:
 *   an open mouth with tooth rows and two long lower fangs   (head.mouth.open)
 *   whiskers: a long pair from the upper jaw, a pair and a single one under the chin   (head.barbels)
 *   see-through fins: a clear pectoral with solid rays, a tail that clears toward its edge   (finPaint see, opacity)
 *   a spiny dorsal with thin separate spines   (spines.sharp, finPaint spines)
 * and paints each scale row a touch differently (`scale.row`).
 *
 *   node tools/fish-look.mjs lab/kitdemo.ts adult plate jaw threeq head swim-1
 */
import { fbm, mix, mixC, mulC, smooth, spline, srgb, type C3, type Pts } from '../src/fish/paintkit';
import type { BodyPoint, Skin, SpeciesDef } from '../src/fish/form';
import { finPaint } from '../src/fish/skin';

export const KITDEMO: SpeciesDef = {
  name: 'Kit demo fish',
  classes: [
    { id: 'baby', name: 'Baby', length: 0.25 },
    { id: 'adult', name: 'Adult', length: 0.6 },
    { id: 'massive', name: 'Massive', length: 1.1 },
  ],
  typical: 'adult',
  form: (g) => {
    const tailBase = 0.82;
    const back: Pts = [[0, 0.004], [0.04, 0.045], [0.1, 0.075], [0.2, 0.098], [0.35, 0.106], [0.5, 0.098], [0.65, 0.07], [0.76, 0.044], [tailBase, 0.04]];
    const belly: Pts = [[0, -0.004], [0.04, -0.04], [0.1, -0.066], [0.2, -0.085], [0.35, -0.092], [0.5, -0.084], [0.65, -0.058], [0.76, -0.036], [tailBase, -0.034]];
    const top = spline(back);
    const bot = spline(belly);
    const upOf = (s: number, y: number): number => (2 * y - top(s) - bot(s)) / (top(s) - bot(s));
    const width: Pts = [[0, 0.3], [0.1, 0.36], [0.3, 0.34], [0.55, 0.28], [tailBase, 0.14]].map(([s, k]) => [s, k * (top(s) - bot(s))] as [number, number]);
    const gill = 0.24;
    const mouthEnd = 0.115;
    const mouthLine: Pts = [[0.006, upOf(0.006, -0.002)], [0.04, upOf(0.04, -0.008)], [0.08, upOf(0.08, -0.014)], [mouthEnd, upOf(mouthEnd, -0.018)]];

    const OLIVE = srgb(0x3c4a3a);
    const SILVER = srgb(0xb8beb4);
    const BELLY = srgb(0xe4e2d8);
    const body = (p: BodyPoint): Skin => {
      const sc = p.scale!;
      const cloud = fbm(p.x * 14, p.y * 14, 3, 3);
      let col: C3 = mixC(BELLY, SILVER, smooth(-0.8, -0.2, p.up));
      col = mixC(col, OLIVE, smooth(0.2, 0.75, p.up + 0.15 * (cloud - 0.5)));
      // every third scale row a little darker: shows `scale.row`
      col = mulC(col, (sc.row % 3 === 0 ? 0.9 : 1) * (0.88 + 0.24 * sc.id));
      col = mulC(col, 1 - 0.45 * smooth(0.85, 1, sc.d) * smooth(-0.3, 0.3, sc.lx) - 0.3 * sc.under);
      return { col, h: sc.h, rough: 0.4, metal: mix(0.35, 0.1, smooth(0, 0.8, p.up)) };
    };
    const head = (p: BodyPoint): Skin => {
      const cloud = fbm(p.x * 40, p.y * 40, 5, 3);
      let col: C3 = mixC(BELLY, SILVER, smooth(-0.8, -0.2, p.up));
      col = mixC(col, OLIVE, smooth(0.25, 0.8, p.up));
      col = mulC(col, 0.92 + 0.16 * cloud);
      return { col, h: 0.0002 * cloud, rough: 0.35, metal: 0.25 };
    };

    const spinyFrom = 0.3;
    const spinyTo = 0.5;
    const spinyH = 0.085;
    return {
      back,
      belly,
      width,
      snout: { len: 0.02, round: 0.6 },
      tailBase,
      head: {
        edge: [[-1, gill - 0.06], [0, gill], [1, gill - 0.05]],
        gill: { lift: 0.002, from: -0.8, to: 0.7 },
        mouth: {
          line: mouthLine,
          lip: 0.0022,
          lipColour: 0x8a6a5a,
          cut: 0.0015,
          open: {
            // the baby keeps its mouth shut, its teeth standing on the outside of the lips so they show
            // (as on the wolffish): `inset` below 0 and `splay` below 0 lean them out over the lip
            gape: g.per(0, 22, 26),
            inside: 0xb0605a,
            throat: 0x2a0e0e,
            teeth: [
              { jaw: 'upper', from: 0.012, to: 0.1, n: g.per(8, 11, 13), len: [0.007, 0.004], width: 0.35, curve: 0.35, splay: g.per(-12, 6, 6), inset: g.per(-0.0012, 0.0009, 0.0009) },
              { jaw: 'lower', from: 0.02, to: 0.1, n: g.per(7, 10, 12), len: [0.006, 0.0035], width: 0.35, curve: 0.3, splay: g.per(-12, 8, 8), inset: g.per(-0.0012, 0.0009, 0.0009) },
            ],
            fangs: [
              { jaw: 'lower', at: 0.016, len: g.per(0.02, 0.026, 0.03), width: 0.28, curve: 0.45, lean: 8, splay: 2 },
              { jaw: 'upper', at: 0.03, len: 0.011, width: 0.3, curve: 0.4 },
            ],
          },
        },
        barbels: [
          // a long pair from the corner of the upper jaw, trailing back and down
          { at: [0.05, upOf(0.05, 0.0)], len: 0.16, r: 0.0024, dir: [0.6, 0.1, 0.7], droop: 0.35, trail: 0.5, colour: 0x3a3a30, tip: 0xb0a890 },
          // a short pair under the chin, and one on the middle line
          { at: [0.05, -0.85], len: 0.06, r: 0.0016, dir: [0.2, -1, 0.35], droop: 0.25, trail: 0.4, colour: 0xd8d0c0 },
          { at: [0.065, -1], centre: true, len: 0.045, r: 0.0017, dir: [0.3, -1, 0], droop: 0.2, trail: 0.5, colour: 0xd8d0c0 },
        ],
        eye: { at: [0.07, upOf(0.07, 0.03)], r: 0.016, pupil: 0.5, iris: 0xb08030, ring: 0xf0d080 },
        nostrils: [{ at: [0.035, upOf(0.035, 0.022)], r: 0.002 }],
      },
      fins: {
        median: [
          {
            name: 'dorsal-spines',
            on: 'back',
            from: spinyFrom,
            to: spinyTo,
            edge: [[spinyFrom, 0], [spinyFrom + 0.02, 0.8 * spinyH], [spinyFrom + 0.06, spinyH], [spinyFrom + 0.13, 0.75 * spinyH], [spinyTo - 0.005, 0.4 * spinyH], [spinyTo + 0.004, 0]],
            rake: 0.3,
            rays: 12,
            thick: 0.005,
            spines: { until: 1, n: 12, depth: 0.45, sharp: 0.8 },
            paint: finPaint({ web: 0x7a8a78, ray: 0x3a4438, base: 0x4a5848, edge: 0xb8c0b0, spines: { until: 1, n: 12, col: 0xd0d4c4 }, see: { web: 0.5, edge: 0.3 } }),
          },
          {
            name: 'dorsal-soft',
            on: 'back',
            from: 0.52,
            to: 0.7,
            edge: [[0.52, 0], [0.54, 0.05], [0.6, 0.055], [0.68, 0.04], [0.72, 0.02], [0.7, 0]],
            rake: 0.4,
            rays: 16,
            thick: 0.005,
            paint: finPaint({ web: 0x7a8a78, ray: 0x3a4438, base: 0x4a5848, edge: 0xb8c0b0 }),
          },
          {
            name: 'anal',
            on: 'belly',
            from: 0.58,
            to: 0.7,
            edge: [[0.58, 0], [0.6, 0.05], [0.66, 0.05], [0.72, 0.02], [0.7, 0]],
            rake: 0.4,
            rays: 12,
            thick: 0.005,
            // a solid fin made see-through by the kit's own `opacity` (any painter)
            opacity: [1, 0.35],
            paint: finPaint({ web: 0xc8a080, ray: 0x8a5a3a, base: 0xb09070, edge: 0xe0c8b0 }),
          },
        ],
        tail: {
          root: 0.78,
          edge: [[0.78, -0.034], [0.86, -0.07], [0.95, -0.11], [0.99, -0.115], [0.95, -0.04], [0.93, 0], [0.95, 0.04], [0.99, 0.115], [0.95, 0.11], [0.86, 0.07], [0.78, 0.04]],
          rays: 18,
          thick: 0.006,
          opacity: [1, 0.45],
          paint: finPaint({ web: 0x8a9a88, ray: 0x4a5448, base: 0x5a6858, edge: 0xc8d0c0, see: { web: 0.75, edge: 0.4 } }),
        },
        paired: [
          {
            name: 'pectoral',
            base: [[gill + 0.008, -0.45], [gill + 0.004, -0.15]],
            dir: [1, -0.1, 0.35],
            edge: [[0, -0.012], [0.06, -0.024], [0.12, -0.02], [0.14, 0], [0.12, 0.018], [0.06, 0.02], [0, 0.012]],
            rays: 12,
            thick: 0.0025,
            // the clear amber paddle: solid rays, the web between them mostly clear
            paint: finPaint({ web: 0xe0b060, ray: 0xa06020, base: 0xc09050, edge: 0xf0d0a0, see: { web: 0.25, ray: 0.95, edge: 0.15 } }),
          },
          {
            name: 'pelvic',
            base: [[0.33, -0.97], [0.36, -0.93]],
            dir: [1, -0.5, 0.25],
            edge: [[0, -0.01], [0.07, -0.014], [0.09, 0], [0.06, 0.02], [0, 0.012]],
            rays: 6,
            thick: 0.0025,
            paint: finPaint({ web: 0xd8c0a0, ray: 0x9a7050, base: 0xc0a080, edge: 0xf0e0c8, see: { web: 0.45 } }),
          },
        ],
      },
      scales: { along: 50, rows: 18, from: gill - 0.03, to: tailBase, relief: 0.03, jitter: 0.1 },
      skin: { head, body },
    };
  },
};
