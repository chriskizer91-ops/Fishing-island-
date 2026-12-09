"""The Gilded River Dorado (real fish: golden dorado, Salminus brasiliensis) in three sizes, from his three
pictures in reference/dorado/ (left side, head to the left, transparent background).

How each picture was read (numbers are picture pixels: column from the left, row from the top):
  Outline     the back line and belly line, column by column. Where the dorsal and adipose fins stand on the
              back, and where the pectoral, pelvic and anal fins hang under the belly, the body's line is carried
              smoothly across the fin's base. Past the narrowest part of the tail stalk both lines carry on
              straight to the body's end, a little into the tail fin; the tail fin carries on from there.
  Depth       the body's depth at each column is exactly what the picture shows.
  Width       the picture can't show it, so it comes from the real fish (a thick, muscular fish): the head
              about 0.8 as wide as it is deep, mid-body half as wide as deep, the tail stalk about 0.38, thinning
              into the tail fin. The section is a rounded oval, slightly fuller above the middle.
  Head        the gill cover's back edge (the bold curved line behind the cheek) is a raised plate with a groove
              behind it; the curved line in front of it (the preopercle) is a low ridge; the long jaw bone above
              the mouth is a raised lobe with a groove round it; the line along the lower jaw is cut in; the eye is
              domed with a slight rim; the open mouth is a shallow recess painted with his own mouth (teeth,
              pink inside). Each line was placed by hand near the painted line, then moved onto the darkest pixels.
  Fins        dorsal, adipose, anal and tail: what lies beyond the body line, as thin sheets on the middle line,
              reaching a little into the body so they stay attached. Pectoral and pelvic: their orange inside a
              box drawn round each, plus what hangs below the belly. On the adult and the baby the pectoral's
              upper corner is too pale to tell from the body by colour, so its outline over the body was traced
              by hand (seven points). Behind the near pelvic fin the picture shows
              a sliver of the far one; it is left out (the mirrored copy stands in for it).
  Hidden skin under the paired fins is filled from the skin a fin's width further along, at the same height.
Sizes (proposals): snout to tail tips 0.40 m (baby), 0.80 m (adult), 1.05 m (massive).

Run:  python3 dorado.py [massive|adult|baby ...]   (all three if none named)
"""
import json, os, sys, time
import numpy as np
from PIL import Image
from scipy import ndimage as nd
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import fishkit as K
import lib17 as L
from scipy.spatial import cKDTree

REPO = os.path.dirname(os.path.dirname(HERE))
ART = os.path.join(REPO, "reference", "dorado")
OUT = os.path.join(REPO, "models", "dorado")
WORK = os.path.join(K.WORK, "work")
TITLE = "Gilded River Dorado"

# Width-to-depth of the real fish along the body (0 = snout, 1 = the body's end in the tail's root)
RATIO = [(0.0, 0.62), (0.04, 0.72), (0.12, 0.80), (0.26, 0.74), (0.40, 0.56), (0.55, 0.50), (0.72, 0.47),
         (0.86, 0.42), (0.93, 0.38), (1.0, 0.30)]

# ---- his pictures, read by hand (see the notes at the top)
READ = {
    "massive": dict(
        length_m=1.05,
        body_end=1095, extrap=(985, 1022),
        top_gaps=[(552, 772), (900, 995)],
        bot_gaps=[(318, 508), (558, 715), (755, 988)],
        dorsal=dict(cols=(552, 775)), adipose=dict(cols=(900, 995)), anal=dict(cols=(755, 990)),
        tail_from=1040,
        pectoral=dict(roi=[(322, 300), (512, 322), (512, 352), (494, 442), (430, 442), (322, 352)],
                      hinge=[(327, 311), (337, 334)]),
        pelvic=dict(roi=[(574, 348), (672, 348), (714, 380), (714, 446), (560, 446)],
                    cut=[[(540, 362), (583, 362), (653, 446), (540, 446)]],
                    hinge=[(588, 357), (655, 358)]),
        skin_shift=[((318, 520), 190)],
        eye=((137.0, 206.0), 17.5), nostril=((82.0, 198.0), 6.5),
        opercle=[(290, 140), (312, 175), (327, 213), (333, 242), (330, 273), (318, 305), (296, 333), (262, 354),
                 (228, 370)],
        preopercle=[(232, 158), (255, 192), (264, 222), (267, 270), (256, 305), (236, 322), (212, 330)],
        maxilla=[(44, 222), (80, 230), (118, 252), (150, 272), (168, 284), (174, 296), (166, 304), (146, 300),
                 (120, 287), (95, 275), (60, 262), (40, 256)],
        jaw=[(22, 276), (60, 292), (100, 307), (150, 320), (200, 328), (250, 337)],
        mouth=[(16, 259), (30, 247), (60, 246), (100, 254), (133, 272), (152, 286), (133, 285), (100, 275),
               (60, 266), (30, 263)],
    ),
    "adult": dict(
        length_m=0.80,
        body_end=712, extrap=(632, 664),
        top_gaps=[(368, 512), (605, 662)],
        bot_gaps=[(205, 322), (372, 464), (492, 656)],
        dorsal=dict(cols=(368, 515)), adipose=dict(cols=(605, 662)), anal=dict(cols=(492, 658)),
        tail_from=678,
        pectoral=dict(roi=[(209, 199), (322, 214), (322, 240), (318, 292), (268, 292), (209, 236)],
                      hinge=[(214, 208), (221, 226)],
                      outline=[(207, 212), (212, 209.5), (316, 226), (318, 229.5), (303, 252), (230, 253), (207, 236)]),
        pelvic=dict(roi=[(372, 228), (464, 228), (464, 302), (372, 302)], hinge=[(381, 239), (430, 241)]),
        skin_shift=[((200, 330), 125)],
        eye=((86.0, 145.0), 14.5), nostril=((50.0, 141.0), 4.5),
        opercle=[(176, 88), (199, 110), (213, 140), (218, 166), (214, 195), (200, 220), (178, 236), (150, 247),
                 (128, 252)],
        preopercle=[(150, 95), (164, 125), (167, 160), (163, 190), (152, 212), (136, 224)],
        maxilla=[(30, 155), (60, 165), (90, 180), (110, 195), (117, 205), (110, 212), (95, 207), (70, 195),
                 (45, 184), (28, 176)],
        jaw=[(22, 200), (50, 211), (80, 221), (120, 231), (165, 236)],
        mouth=[(15, 179), (22, 169), (50, 170), (75, 179), (90, 191), (75, 192), (50, 185), (25, 182)],
    ),
    "baby": dict(
        length_m=0.40,
        body_end=446, extrap=(388, 412),
        top_gaps=[(224, 320), (363, 404)],
        bot_gaps=[(126, 206), (222, 290), (316, 396)],
        dorsal=dict(cols=(224, 322)), adipose=dict(cols=(363, 404)), anal=dict(cols=(316, 398)),
        tail_from=418,
        pectoral=dict(roi=[(129, 134), (206, 142), (206, 160), (204, 180), (175, 180), (129, 158)],
                      hinge=[(133, 139), (139, 150)],
                      outline=[(129, 140), (133, 137), (197, 143), (198, 146.5), (192, 160), (140, 161), (129, 153)]),
        pelvic=dict(roi=[(222, 144), (290, 144), (290, 190), (222, 190)], hinge=[(233, 152), (263, 153)]),
        skin_shift=[((120, 212), 82)],
        eye=((58.0, 100.0), 10.5), nostril=((33.0, 98.0), 3.5),
        opercle=[(99, 74), (113, 85), (123, 98), (133, 113), (133, 128), (124, 143), (110, 152), (95, 157)],
        preopercle=[(80, 82), (95, 98), (100, 118), (95, 135), (82, 143)],
        maxilla=[(22, 106), (40, 112), (55, 120), (66, 128), (71, 136), (66, 140), (55, 136), (40, 128),
                 (25, 120), (18, 116)],
        jaw=[(18, 127), (50, 137), (83, 146), (112, 150)],
        mouth=[(14, 116), (18, 112), (30, 113), (42, 117), (49, 122), (40, 121), (28, 120), (16, 119)],
    ),
}


def read(size, P, R, log=print):
    """Read one picture: body lines, fins, the skin under the paired fins, the head's lines."""
    k = P.k
    c0 = int(np.nonzero(P.M.any(0))[0][0])
    cols, top, bot = K.body_lines(P, c0, R["body_end"], R["top_gaps"], R["bot_gaps"], R["extrap"],
                                  smooth=max(3, int(5 * k)))
    lines = K.Lines(cols, top, bot)
    c, r = P.cols, P.rows
    fins, bases = {}, {}
    emb = max(3.0, 7 * k)
    fins["fin_dorsal"], bases["fin_dorsal"] = K.median_fin(P, lines, R["dorsal"]["cols"], "top", emb)
    fins["fin_adipose"], bases["fin_adipose"] = K.median_fin(P, lines, R["adipose"]["cols"], "top", emb)
    fins["fin_anal"], bases["fin_anal"] = K.median_fin(P, lines, R["anal"]["cols"], "bottom", emb)
    tail = P.M & (c >= R["tail_from"]) & ~fins["fin_anal"] & ~fins["fin_adipose"]
    fins["fin_tail"] = K.clean(tail, open_=1, close=1)
    bases["fin_tail"] = fins["fin_tail"] & (c < R["body_end"] - 10 * k)
    pe = R["pectoral"]; pv = R["pelvic"]
    fins["fin_pectoral_l"] = K.paired_fin(P, lines, pe["roi"], cut=pe.get("cut"), grow=1, outline=pe.get("outline"))
    fins["fin_pelvic_l"] = K.paired_fin(P, lines, pv["roi"], cut=pv.get("cut"), grow=1)
    # the far pelvic fin's sliver: neither body nor near fin
    far = np.zeros_like(P.M)
    for cp in pv.get("cut", []):
        far |= K.poly(P.M.shape, cp) & P.M & (r > lines.bot(c))
    body_reg = lines.region(P) & P.M
    # skin hidden by the paired fins, and the orange roots of the median fins inside the body line
    # skin hidden by the paired fins: in each column, from the fin's top down to the belly line (the fin's
    # painted shadow and outline go too), grown by a few px
    paired = fins["fin_pectoral_l"] | fins["fin_pelvic_l"]
    holes = np.maximum.accumulate(paired, axis=0) & body_reg
    holes = nd.binary_dilation(holes, iterations=max(2, int(round(4 * k)))) & body_reg
    # the median fins' roots: a band along the body line under each fin's base
    for nm, side in (("fin_dorsal", "top"), ("fin_adipose", "top"), ("fin_anal", "bottom")):
        bc = np.unique(c[bases[nm]])
        a, b = bc.min() - 4 * k, bc.max() + 4 * k
        line = lines.top(c) if side == "top" else lines.bot(c)
        holes |= (np.abs(r - line) < 9 * k) & (c >= a) & (c <= b) & body_reg
    holes = nd.binary_closing(holes, iterations=2) & body_reg
    skin, skin_log = K.fill_skin(P, lines, holes, shifts=R.get("skin_shift"), feather=max(2.0, 3 * k))
    log(f"  skin filled under the fins: {holes.sum()} px, copied from {skin_log} (column, shift)")
    # head lines, snapped onto the painted lines
    op = K.snap_curve(P.lum, R["opercle"], search=5 * k)
    pre = K.snap_curve(P.lum, R["preopercle"], search=4 * k)
    jaw = K.snap_curve(P.lum, R["jaw"], search=4 * k)
    return dict(lines=lines, fins=fins, bases=bases, far=far, body_reg=body_reg, holes=holes, skin=skin,
                opercle=op, preopercle=pre, jaw=jaw)


class Part(L.Part):
    pass


def placer(body, hinge, angle_deg, t_base, U):
    """Where a paired fin goes: hinged on the line `hinge` (two picture points) on his side of the body, its
    sheet turned out from the body by `angle_deg` about that line. The picture sees the fin square-on, so the
    fin is sheared straight out (each point keeps its place in the picture and moves out by its distance from
    the hinge times tan(angle)); it can never sink into the body, and its root stays buried a little."""
    h0 = np.array([hinge[0][0], -hinge[0][1]], float); h1 = np.array([hinge[1][0], -hinge[1][1]], float)
    ax = (h1 - h0) / np.linalg.norm(h1 - h0); nrm = np.array([-ax[1], ax[0]])
    mid = (h0 + h1) / 2
    z_root = float(body.side_z(np.array([mid[0]]), np.array([mid[1]]))[0]) - 0.6 * t_base
    ta = np.tan(np.radians(angle_deg))

    def place(V, sign_side):
        d = (V[:, :2] - mid) @ nrm
        d = d * sign_side
        zc = z_root + np.maximum(d, 0) * ta - np.maximum(-d, 0) * 0.5
        hug = body.side_z(V[:, 0], V[:, 1]) + 1.4 * t_base + 0.8 * U
        w = np.clip((d - 2 * t_base) / (4 * t_base), 0, 1)
        zc = np.where(w > 0, np.maximum(zc, hug * w + zc * (1 - w)), zc)
        out = V.copy(); out[:, 2] = zc + V[:, 2]
        return out
    return place, mid, ax, z_root


def build(size, log=print, even=False):
    t0 = time.time()
    R = READ[size]
    P = K.FishPic(os.path.join(ART, size + ".png"))
    D = read(size, P, R, log=log)
    lines, fins, bases = D["lines"], D["fins"], D["bases"]
    k = P.k
    depth = float((lines.bot_a - lines.top_a).max())
    U = depth / 285.0                        # all hand-set heights are for the massive picture; scaled by this
    t_base, t_edge = 0.011 * depth, 0.0016 * depth
    log(f"  {size}: picture {P.W}x{P.H}, body columns {lines.c0}..{lines.c1}, deepest {depth:.0f} px")

    # ---- the body
    body = K.Body(lines, RATIO, p=2.3, asym=0.08, end_half=0.8 * t_base, end_len=45 * k)
    mo = nd.gaussian_filter(K.poly(P.M.shape, R["mouth"]).astype(np.float32), 1.5 * k)
    body.carve = lambda col, row: 0.22 * L.bilinear(mo, np.asarray(col, float).ravel(),
                                                    np.asarray(row, float).ravel()).reshape(np.shape(col))
    (ex, ey), eR = R["eye"]
    op = D["opercle"]
    op_poly = np.r_[op, [[op[-1][0] - 300 * k, op[-1][1] + 60 * k], [op[0][0] - 400 * k, op[0][1] - 80 * k]]]
    feats = [
        dict(kind="plate", poly=op_poly, height=3.6 * U, soft=4.0 * U, groove=1.6 * U, groove_w=2.2 * U),
        dict(kind="ridge", line=D["preopercle"], height=1.2 * U, width=1.6 * U),
        dict(kind="plate", poly=R["maxilla"], height=1.8 * U, soft=3.0 * U, groove=1.2 * U, groove_w=1.4 * U),
        dict(kind="groove", line=D["jaw"], height=1.1 * U, width=1.4 * U),
        dict(kind="dome", center=(ex, ey), R=eR, height=0.30 * eR, rim=0.9 * U),
    ]
    Hmap = K.head_form(P.M.shape, feats)
    body.relief = Hmap

    # the open mouth: a shallow recess painted with his own mouth. Where the picture shows the gap between the
    # jaws (see-through), it is filled with his mouth's pink inside (the middle tones of the painted mouth,
    # leaving out the pale teeth and the darkest shadow), blended into his teeth and lips at the edge.
    mpoly = K.poly(P.M.shape, R["mouth"])
    inside = mpoly & P.M
    lum_in = P.lum[inside]
    mid = (lum_in >= np.percentile(lum_in, 30)) & (lum_in <= np.percentile(lum_in, 70))
    pink = np.median(P.rgb[inside][mid], axis=0)
    gap = mpoly & ~P.M
    skin_src = D["skin"].copy()
    # his picture's half-see-through pixels round the gap are dark; those (not the pale teeth) go pink too
    rim = nd.binary_dilation(gap, iterations=max(1, int(round(2 * k)))) & mpoly & ~gap & (P.lum < P.lum[inside].mean())
    fillm = gap | rim
    a_gap = np.clip((nd.distance_transform_edt(fillm) + 0.5) / 1.5, 0, 1)[..., None]
    skin_src = np.where(fillm[..., None], skin_src * (1 - a_gap) + pink * a_gap, skin_src).astype(np.uint8)
    reg = D["body_reg"] | gap
    skin_pic = K.bleed(skin_src, reg, 1)
    # a copy without the eye and nostril, for the points of the back and belly that take their colour by folding (on a small
    # picture the fold would otherwise reach the eye and paint it again on top of the head)
    (nx, ny), nR = R["nostril"]
    eye_disc = (np.hypot(P.cols - ex, P.rows - ey) < 1.5 * eR + 3) | (np.hypot(P.cols - nx, P.rows - ny) < 1.6 * nR + 2)
    skin_fold = K.fill_smooth(skin_pic, eye_disc)
    log(f"  mouth: gap {gap.sum()} px painted {pink.astype(int).tolist()}")
    # plain colours for where the head faces forward, up or down, and for the belly's middle line: there the
    # folded side picture would show as a mirror, so they take a plain, softly varied colour read from his
    # picture nearby, column by column (the olive just inside his back line, the pale gold just inside his
    # belly line), blended into his picture as the surface turns toward the side.
    head_end = float(np.max(op[:, 0]))
    def plain_rows(pic):
        cols = np.arange(lines.c0, lines.c1 + 1)
        tc = np.zeros((len(cols), 3)); bc = np.zeros((len(cols), 3))
        f = pic.astype(np.float32)
        for i, c in enumerate(cols):
            t, b = lines.top(c), lines.bot(c); band = max(3.0, 0.08 * (b - t))
            r1 = np.arange(int(t + mt), int(t + mt + band) + 1); r2 = np.arange(int(b - mb - band), int(b - mb) + 1)
            tc[i] = np.median(f[np.clip(r1, 0, P.H - 1), int(c)], 0); bc[i] = np.median(f[np.clip(r2, 0, P.H - 1), int(c)], 0)
        sg = 18.0 * k
        return cols, nd.gaussian_filter1d(tc, sg, axis=0, mode="nearest"), nd.gaussian_filter1d(bc, sg, axis=0, mode="nearest")
    det_body = K.detail_map(D["skin"], D["body_reg"])
    S_y = lambda xs_, phi_: body.section(xs_, phi_)[..., 1]
    kmin, mt, mb = 0.62, max(2.0, 7.0 * k), max(2.0, 5.0 * k)

    def body_mesh(xs, n_around, fine):
        V, F, phi = K.build_body(body, xs, n_around)
        n, m = len(xs), n_around
        half = phi[: m // 2 + 1]
        Rr = K.fold_rows(body, xs, half, mt, mb, kmin)                    # (n, m/2+1)
        jj = np.arange(m); jj = np.where(jj <= m // 2, jj, m - jj)
        rows = np.r_[Rr[:, jj].ravel(), [-body.frame(xs[:1])[0][0], -body.frame(xs[-1:])[0][0]]]
        colsv = np.r_[np.repeat(xs, m), [xs[0], xs[-1]]]
        src = np.c_[colsv, rows]
        proj = np.r_[(-S_y(xs, phi)).ravel(), rows[-2:]]
        direct = np.abs(rows - proj) < 0.75
        # head form, along the surface direction, only where the surface faces sideways
        mi = K.mirror_ring_index(n, m)
        sym = lambda A: 0.5 * (A + A[mi] * [1, 1, -1])        # keep the two sides exact mirrors
        N = sym(L.vertex_normals(V, F))
        disp = L.bilinear(Hmap, V[:, 0], -V[:, 1]) * N[:, 2] ** 2
        V = sym(V + N * disp[:, None])
        # how much of the plain colour each point takes (see plain_rows)
        hz = np.clip((head_end + 40 * k - V[:, 0]) / (40 * k), 0, 1)
        w_head = hz * np.clip((0.62 - np.abs(N[:, 2])) / 0.3, 0, 1)
        w_belly = np.clip((-N[:, 1] - 0.93) / 0.05, 0, 1)
        wpl = np.maximum(w_head, w_belly)
        tpos = np.clip((proj - body.lines.top(colsv)) / np.maximum(body.lines.bot(colsv) - body.lines.top(colsv), 1), 0, 1)
        if fine:
            N = sym(L.vertex_normals(V, F))
            dv = np.where(direct, L.bilinear(det_body, src[:, 0], src[:, 1]), L.bilinear(det_fold, src[:, 0], src[:, 1]))
            V = sym(V + N * (0.55 * U * dv * (1 - wpl))[:, None])
        return V, F, (src, direct, wpl, tpos)

    det_fold = K.detail_map(skin_fold, D["body_reg"])
    lin = 1.0
    xs = np.arange(lines.c0, lines.c1 + 1e-6, 0.6 * k / lin)
    Vb, Fb, (srcb, dirb, wplb, tposb) = body_mesh(xs, 480, True)
    pb = Part("body", Vb, Fb); pb.src = srcb; pb.pic = skin_pic; pb.pic_fold = skin_fold; pb.direct = dirb
    pb.wpl, pb.tpos = wplb, tposb
    parts = [pb]

    # game body: evenly spaced rings, a little closer over the head
    u = np.linspace(0, 1, 2000); dens = 1 + 0.9 * np.exp(-(u / 0.2) ** 2)
    cu = np.cumsum(dens); cu = (cu - cu[0]) / (cu[-1] - cu[0])
    NR = 80
    xg = lines.c0 + (lines.c1 - lines.c0) * np.interp(np.linspace(0, 1, NR), cu, u)
    Vg, Fg, _ = body_mesh(xg, 38, False)
    game = {"body": (Vg, Fg, K.mirror_ring_index(NR, 38), "body")}

    # ---- the fins
    spec = {  # name: (relief amplitude, thickness at root, at edge, rounding, game triangles per face)
        "fin_dorsal": (0.35, t_base, t_edge, 1.2, 150), "fin_adipose": (0.4, 2.2 * t_base, 0.9 * t_base, 3.5 * U, 40),
        "fin_tail": (0.35, t_base, t_edge, 1.2, 300), "fin_anal": (0.35, t_base, t_edge, 1.2, 150),
        "fin_pectoral_l": (0.35, 0.8 * t_base, t_edge, 1.2, 110), "fin_pelvic_l": (0.35, 0.8 * t_base, t_edge, 1.2, 80),
    }
    angles = {"fin_pectoral_l": 34.0, "fin_pelvic_l": 28.0}
    hinges = {"fin_pectoral_l": R["pectoral"]["hinge"], "fin_pelvic_l": R["pelvic"]["hinge"]}
    node_extras = {}
    for name, (amp, tb, te, rr, gbud) in spec.items():
        m = fins[name]
        if name in hinges:
            base = K.line_mask(P.M.shape, hinges[name], 2)
        else:
            base = bases[name]
        bd = nd.distance_transform_edt(~base).astype(np.float32)
        reach = 0.28 * float(bd[m].max())
        prof = K.fin_profile(bd, tb, te, reach, rr)
        r_, c_ = np.nonzero(m)
        r0, r1, c0_, c1_ = r_.min() - 3, r_.max() + 4, c_.min() - 3, c_.max() + 4
        crop = m[r0:r1, c0_:c1_]
        step = 0.62 * k / lin
        Vf, Ff = L.slab(crop, (r0, c0_), step, prof)
        fpic = K.bleed(P.rgb, m, 1)
        fdet = K.detail_map(P.rgb, m)
        src = np.c_[Vf[:, 0], -Vf[:, 1]]
        # fine relief (fin rays), never more than most of the fin's thickness
        Nf = L.vertex_normals(Vf, Ff)
        hz = np.abs(Vf[:, 2])
        rel = np.clip(amp * U * L.bilinear(fdet, src[:, 0], src[:, 1]), -0.7 * hz, 0.7 * hz + 0.3 * U)
        Vf = Vf + Nf * rel[:, None]
        area = m.sum(); spacing = np.sqrt(2.0 * area / gbud)
        p2, tri, is_out = K.fin_sheet_game(crop, spacing, prof)
        Vgf, Fgf, vmf = K.sheet_from_2d(p2, tri, is_out, (r0, c0_), prof)
        if name in hinges:
            place, mid, ax, z_root = placer(body, hinges[name], angles[name], tb, U)
            cen = np.array([c_.mean(), -r_.mean()])
            hn = np.array([-ax[1], ax[0]]); sgn = 1.0 if (cen - mid) @ hn > 0 else -1.0
            Vf = place(Vf, sgn); Vgf = place(Vgf, sgn)
            for side, sg in (("l", 1), ("r", -1)):
                nm = name[:-2] + "_" + side
                Vs = Vf * [1, 1, sg]; Fs = Ff if sg > 0 else Ff[:, [0, 2, 1]]
                p = Part(nm, Vs, Fs); p.src = src; p.pic = fpic
                parts.append(p)
                game[nm] = (Vgf * [1, 1, sg], Fgf if sg > 0 else Fgf[:, [0, 2, 1]], None, name[:-2])
                node_extras[nm] = dict(hinge_point_build=[float(mid[0]), float(mid[1]), float(sg * z_root)],
                                       hinge_axis_build=[float(ax[0]), float(ax[1]), 0.0],
                                       spread_deg=angles[name])
        else:
            p = Part(name, Vf, Ff); p.src = src; p.pic = fpic
            parts.append(p)
            game[name] = (Vgf, Fgf, vmf, name)
    order = ["body", "fin_dorsal", "fin_adipose", "fin_tail", "fin_anal", "fin_pelvic_l", "fin_pelvic_r",
             "fin_pectoral_l", "fin_pectoral_r"]
    parts = sorted(parts, key=lambda p: order.index(p.name))
    sculpt_tris = int(sum(p.ntri for p in parts))
    log(f"  sculpt {sculpt_tris:,} triangles: " + ", ".join(f"{p.name} {p.ntri:,}" for p in parts))

    # ---- paint the sculpt
    def paint(p, pic, pic_fold=None):
        C = L.bilinear(pic.astype(np.float32), p.src[:, 0], p.src[:, 1])
        if pic_fold is not None:
            Cf = L.bilinear(pic_fold.astype(np.float32), p.src[:, 0], p.src[:, 1])
            C = np.where(p.direct[:, None], C, Cf)
            cols, tc, bc = plain_rows(pic_fold)
            x = p.src[:, 0]
            top_c = np.stack([np.interp(x, cols, tc[:, j]) for j in range(3)], 1)
            bot_c = np.stack([np.interp(x, cols, bc[:, j]) for j in range(3)], 1)
            b = np.clip((p.tpos - 0.3) / 0.4, 0, 1); b = b * b * (3 - 2 * b)
            plain = top_c * (1 - b[:, None]) + bot_c * b[:, None]
            C = C * (1 - p.wpl[:, None]) + plain * p.wpl[:, None]
        return C
    for p in parts:
        p.N = L.vertex_normals(p.V, p.F)
        p.C = paint(p, p.pic, getattr(p, "pic_fold", None))
    t_sculpt = time.time() - t0

    # ---- the game model and its texture layout (the far side shares his side's texture)
    GV, GF, GL, VM = [], [], [], []; off = 0; offs = {}
    for li, p in enumerate(parts):
        v, f, vm, _ = game[p.name]
        offs[p.name] = off
        GV.append(v); GF.append(f + off); GL.append(np.full(len(f), li)); off += len(v)
    for p in parts:                       # each point's mirror twin: same part, or the paired fin's other side
        v, f, vm, grp = game[p.name]
        if vm is not None:
            VM.append(vm + offs[p.name])
        else:
            other = grp + ("_r" if p.name.endswith("_l") else "_l")
            VM.append(np.arange(len(v)) + offs[other])
    GV = np.concatenate(GV); GF = np.concatenate(GF); GL = np.concatenate(GL); VM = np.concatenate(VM)
    canon, twin, perm = mirror_info(GV, GF, VM)
    layout = K.mirrored_layout(GV, GF, canon, twin, perm, 1024)
    log(f"  game model {len(GF):,} triangles ({canon.sum():,} with their own texture space)")

    # build frame -> game frame: head toward +X, back up +Y, his side toward -Z, metres, centred
    tips = np.nonzero(P.M.any(0))[0]
    scale = R["length_m"] / float(tips[-1] - tips[0])
    Mx = np.diag([-1.0, 1.0, -1.0]) * scale
    centre = (GV.min(0) + GV.max(0)) / 2
    tvec = -(Mx @ centre)
    to_game = lambda q: (Mx @ np.asarray(q, float)) + tvec
    ne = {}
    for nm, e in node_extras.items():
        ne[nm] = dict(hinge_point=[round(float(x), 5) for x in to_game(e["hinge_point_build"])],
                      hinge_axis=[round(float(x), 5) for x in (np.diag([-1.0, 1.0, -1.0]) @ np.array(e["hinge_axis_build"]))],
                      spread_deg=e["spread_deg"],
                      note="hinge where the fin joins the body; vertices are in the fish's own frame (no offset), "
                           "so the game's swimming bend moves the fin with the body")

    results = {}
    variants = [("plain", None)] + ([("even", True)] if even else [])
    for vname, _ in variants:
        if vname == "even":
            for p in parts:
                if p.name == "body":
                    pic = K.bleed(K.even_light(skin_src, reg, sigma=0.12 * depth), reg, 1)
                    p.C = paint(p, pic, K.fill_smooth(pic, eye_disc))
                    continue
                else:
                    fm = fins[p.name[:-2] + "_l"] if p.name.endswith("_r") else fins[p.name]
                    pic = K.bleed(K.even_light(P.rgb, fm, sigma=0.12 * depth), fm, 1)
                p.C = L.bilinear(pic.astype(np.float32), p.src[:, 0], p.src[:, 1])
        g = L.bake(parts, GV, GF, GL, 1024, layout=layout, raster=canon)
        g2 = L.transform_game(g, Mx, tvec)
        path = os.path.join(OUT if vname == "plain" else WORK, f"{size}.glb" if vname == "plain" else f"{size}-even.glb")
        groups = {p.name: [i] for i, p in enumerate(parts)}
        extras = dict(species="dorado", game_name=TITLE, real_fish="golden dorado (Salminus brasiliensis)",
                      size_class=size, length_m=R["length_m"], length_is_proposal=True,
                      frame="head +X, back +Y, painted left side -Z, metres, origin at the bounding box centre")
        kb = L.write_glb_nodes(path, g2, GL, f"{TITLE} ({size})", groups, rough=0.62, normal_px=1024,
                               extras=extras, node_extras=ne) / 1024
        results[vname] = dict(path=path, kb=round(kb), coverage=round(float(g["coverage"]), 3))
        log(f"  wrote {path} ({kb:.0f} KB, texture coverage {g['coverage']*100:.0f}%)")
    bb = g2["V"].max(0) - g2["V"].min(0)
    node_tris = {p.name: int((GL == i).sum()) for i, p in enumerate(parts)}
    info = dict(id=size, name=f"{TITLE} ({size})", file=f"{size}.glb", length_m=R["length_m"], size_is_proposal=True,
                sculpt_triangles=sculpt_tris, sculpt_parts={p.name: int(p.ntri) for p in parts},
                triangles=int(len(GF)), node_triangles=node_tris, kb=results["plain"]["kb"],
                size_m=[round(float(x), 4) for x in bb], metres_per_picture_px=round(scale, 6),
                hinges=ne, picture=f"reference/dorado/{size}.png",
                seconds=dict(sculpt_and_paint=round(t_sculpt), total=round(time.time() - t0)))
    os.makedirs(WORK, exist_ok=True)
    json.dump(info, open(os.path.join(WORK, f"{size}.json"), "w"), indent=1)
    # cutouts: the body with its skin filled in, and the fins on their own
    cut = os.path.join(OUT, "cutouts"); os.makedirs(cut, exist_ok=True)
    K.save_cutout(os.path.join(cut, f"{size}-body.png"), D["skin"], D["body_reg"])
    allf = np.zeros_like(P.M)
    for nm in ("fin_dorsal", "fin_adipose", "fin_tail", "fin_anal", "fin_pectoral_l", "fin_pelvic_l"):
        allf |= fins[nm] & ~(bases.get(nm, np.zeros_like(P.M)) & D["body_reg"])
    K.save_cutout(os.path.join(cut, f"{size}-fins.png"), P.rgb, allf)
    masks = dict(fins); masks["far pelvic (left out)"] = D["far"]; masks["skin refilled"] = D["holes"]
    K.parts_map(os.path.join(cut, f"{size}-parts.png"), P, masks, lines,
                curves=[D["opercle"], D["preopercle"], D["jaw"], np.array(R["maxilla"] + R["maxilla"][:1]),
                        np.array(R["mouth"] + R["mouth"][:1])])
    log(f"  done in {time.time() - t0:.0f} s")
    return info


def mirror_info(GV, GF, vm):
    """Which game faces get their own texture space (his side of the body, the front of each middle-line fin,
    both faces of his side's paired fins) and, for every other face, its mirror twin and corner order.
    vm = each point's mirror twin."""
    cz = GV[GF].mean(1)[:, 2]
    canon = cz >= 0
    key = {}
    for f in np.nonzero(canon)[0]:
        key[frozenset(GF[f].tolist())] = f
    twin = np.arange(len(GF)); perm = np.tile([0, 1, 2], (len(GF), 1))
    for f in np.nonzero(~canon)[0]:
        mv = vm[GF[f]]
        t = key.get(frozenset(mv.tolist()))
        if t is None:
            canon[f] = True; key[frozenset(GF[f].tolist())] = f
            continue
        twin[f] = t
        perm[f] = [list(GF[t]).index(v) for v in mv]
    return canon, twin, perm


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    for s in (args or ["massive", "adult", "baby"]):
        if "--read" in sys.argv:
            P = K.FishPic(os.path.join(ART, s + ".png")); D = read(s, P, READ[s])
            masks = dict(D["fins"]); masks["far pelvic"] = D["far"]; masks["skin refilled"] = D["holes"]
            K.parts_map(os.path.join(WORK, f"{s}_parts.png"), P, masks, D["lines"],
                        curves=[D["opercle"], D["preopercle"], D["jaw"], np.array(READ[s]["maxilla"]), np.array(READ[s]["mouth"])])
            Image.fromarray(D["skin"]).save(os.path.join(WORK, f"{s}_skin.png"))
        else:
            build(s, even="--even" in sys.argv)
