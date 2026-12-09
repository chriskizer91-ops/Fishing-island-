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
              domed with a slight rim; the open mouth is a cut slot (dark inside, read from the mouth's own
              colours). Each line was placed by hand near the painted line, then moved onto the darkest pixels.
  Fins        dorsal, adipose, anal and tail: what lies beyond the body line, as thin sheets on the middle line,
              reaching a little into the body so they stay attached. Pectoral and pelvic: their orange inside a
              box drawn round each, plus what hangs below the belly. Behind the near pelvic fin the picture shows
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
        body_end=1095, extrap=(1000, 1040),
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
        eye=((137.0, 206.0), 17.5),
        opercle=[(290, 140), (312, 175), (327, 213), (333, 242), (330, 273), (318, 305), (296, 333), (262, 354),
                 (228, 370)],
        preopercle=[(232, 158), (255, 192), (264, 222), (267, 270), (256, 305), (236, 322), (212, 330)],
        maxilla=[(44, 222), (80, 230), (118, 252), (150, 272), (168, 284), (174, 296), (166, 304), (146, 300),
                 (120, 287), (95, 275), (60, 262), (40, 256)],
        jaw=[(22, 276), (60, 292), (100, 307), (150, 320), (200, 328), (250, 337)],
        mouth=[(16, 259), (30, 247), (60, 246), (100, 254), (133, 272), (152, 286), (133, 285), (100, 275),
               (60, 266), (30, 263)],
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
    fins["fin_pectoral_l"] = K.paired_fin(P, lines, pe["roi"], cut=pe.get("cut"), grow=1)
    fins["fin_pelvic_l"] = K.paired_fin(P, lines, pv["roi"], cut=pv.get("cut"), grow=1)
    # the far pelvic fin's sliver: neither body nor near fin
    far = np.zeros_like(P.M)
    for cp in pv.get("cut", []):
        far |= K.poly(P.M.shape, cp) & P.M & (r > lines.bot(c))
    body_reg = lines.region(P) & P.M
    # skin hidden by the paired fins, and the orange roots of the median fins inside the body line
    holes = (fins["fin_pectoral_l"] | fins["fin_pelvic_l"]) & body_reg
    holes = nd.binary_dilation(holes, iterations=max(1, int(round(2 * k)))) & body_reg
    for nm, side in (("fin_dorsal", "top"), ("fin_adipose", "top"), ("fin_anal", "bottom")):
        a, b = R[nm[4:]]["cols"]
        near = (np.abs(r - (lines.top(c) if side == "top" else lines.bot(c))) < 10 * k) & (c >= a) & (c <= b)
        holes |= near & body_reg & (P.hs < 30.5)
    holes = nd.binary_closing(holes, iterations=2) & body_reg
    skin, skin_log = K.fill_skin(P, lines, holes, shifts=[((a * 1.0, b * 1.0), d) for (a, b), d in
                                                          [((x0 * k / k, x1), s) for (x0, x1), s in R.get("skin_shift", [])]],
                                 feather=max(2.0, 3 * k))
    log(f"  skin filled under the fins: {holes.sum()} px, copied from {skin_log} (column, shift)")
    # head lines, snapped onto the painted lines
    op = K.snap_curve(P.lum, R["opercle"], search=5 * k)
    pre = K.snap_curve(P.lum, R["preopercle"], search=4 * k)
    jaw = K.snap_curve(P.lum, R["jaw"], search=4 * k)
    return dict(lines=lines, fins=fins, bases=bases, far=far, body_reg=body_reg, holes=holes, skin=skin,
                opercle=op, preopercle=pre, jaw=jaw)


def main_read(size):
    R = READ[size]
    P = K.FishPic(os.path.join(ART, size + ".png"))
    t0 = time.time()
    D = read(size, P, R)
    os.makedirs(WORK, exist_ok=True)
    masks = dict(D["fins"]); masks["far pelvic (left out)"] = D["far"]; masks["skin refilled"] = D["holes"]
    K.parts_map(os.path.join(WORK, f"{size}_parts.png"), P, masks, D["lines"],
                curves=[D["opercle"], D["preopercle"], D["jaw"], np.array(R["maxilla"] + R["maxilla"][:1]),
                        np.array(R["mouth"] + R["mouth"][:1])])
    Image.fromarray(D["skin"]).save(os.path.join(WORK, f"{size}_skin.png"))
    print("read in", round(time.time() - t0, 1), "s")


if __name__ == "__main__":
    for s in (sys.argv[1:] or ["massive"]):
        main_read(s)
