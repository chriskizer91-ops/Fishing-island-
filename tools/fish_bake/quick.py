"""Quick picture models: every fish picture in reference/ puffed up into a 3D model, with no hand work.

This is the fast cousin of dorado.py. dorado.py reads each picture by hand (fin by fin, the gill cover, the jaw)
and sculpts a fine model before baking it down; that takes a helper about twenty minutes a species. This script
reads only the picture's outline, so it does all 74 pictures in under a minute, and the result is "the picture,
with thickness": his painting on both sides of a rounded body with thin fins. No million-triangle sculpt, no
painted back or belly, no hinged fins.

How one picture is read (head to the left, see-through background):
  Stalk     the narrowest column of the rear part of the picture is the tail stalk.
  Body      a fin always starts at a crease in the outline, where the outline suddenly turns outward. So the back
            line is the widest line that stays inside the outline from the head to the stalk without ever
            creasing outward: it follows the back where the back is bare and runs straight on under each fin.
            The belly line is found the same way. The first tenth of the fish (snout, jaws, bill) is taken as
            it is. A fin that joins the body with no crease (the mahi's long back fin) can't be found this way;
            for those, HINTS says what share of the outline to take off along a stretch.
  Thickness the body is an oval at each column: as deep as the picture shows, and as wide as the real fish is for
            its depth (HINTS `fat`; the picture can't show it). Past the stalk the body thins away into the tail.
  Fins      everything else in the outline is a thin sheet.
  Ray       painted from above, so it is a low dome instead, lying flat.

Writes, for each picture, into dist/quick/<fish>/:
  <size>.webp    the picture, cropped, at most 1024 px wide, colours carried past the outline so edges stay clean
  <size>.h.png   the shape: one pixel for each corner of the model's grid. Red is half the thickness there (255 =
                 the thickest point), green is 255 wherever the model has a corner.
and dist/quick/manifest.json (for each size: picture shape, thickness, how much of the width the fish fills).
`--proof <folder>` also saves a check picture for each fish: the body lines drawn on the picture, and the shape.

Run:  python3 -I tools/fish_bake/quick.py [fish ...] [--proof <folder>]
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.optimize import linprog

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
REF = os.path.join(REPO, "reference")
OUT = os.path.join(REPO, "dist", "quick")
TEX_W = 1024      # widest picture kept
GRID = 220        # model grid: cells along the picture's width
ORDER = ["baby", "adult", "medium", "large", "massive", "supermassive"]

# Half-width of the body as a share of its half-depth, along the body (0 = snout, 1 = the body's end in the tail)
RATIO = [(0.0, 0.50), (0.05, 0.70), (0.14, 0.80), (0.30, 0.72), (0.50, 0.58), (0.70, 0.50), (0.88, 0.42), (1.0, 0.34)]

# What the outline can't tell. fat: how wide the real fish is for its depth (1 = an ordinary fish).
# crease: how sharply the body's own outline may turn outward (bigger follows more of the outline).
# shave_top/shave_bot: (from, to, share) takes a fin with no crease off the back or belly; from and to are shares
# of the fish's length, share is of the fish's depth there. head: how much of the front is taken as it is
# (head_bot: the same for the belly line alone).
# mirror: (from, share) for a back fin that carries straight on from the forehead (see body_lines).
# snout: whiskers reach in front of the snout; the body starts where the outline is this share of its tallest.
# ped: where to look for the tail stalk.
HINTS = {
    "bass": dict(fat=0.9), "arowana": dict(fat=0.7), "payara": dict(fat=0.75), "dorado": dict(fat=1.0),
    "ray": dict(flat=True, fat=0.2), "wolffish": dict(fat=1.35), "tambaqui": dict(fat=0.6),
    "shovelnose": dict(fat=1.4, snout=0.06), "catfish": dict(fat=1.4, snout=0.2, head=0.03), "arapaima": dict(fat=1.25),
    "bonefish": dict(fat=1.2), "snook": dict(fat=1.0), "jack": dict(fat=0.65), "mahi": dict(fat=0.6, shave_top=[(0.06, 0.92, 0.2)]),
    "barracuda": dict(fat=1.4), "sailfish": dict(fat=0.9, head=0.27, head_bot=0.22, mirror=(0.2, 0.8)), "tarpon": dict(fat=0.8), "grouper": dict(fat=1.1),
    "marlin": dict(fat=1.05, head=0.28, head_bot=0.22, mirror=(0.2, 0.8)), "shark": dict(fat=1.0),
}


def longest_run(col):
    """(first, last) row of the longest unbroken run of True in a column, or None."""
    idx = np.flatnonzero(col)
    if not len(idx):
        return None
    breaks = np.flatnonzero(np.diff(idx) > 1)
    starts = np.r_[idx[0], idx[breaks + 1]]
    ends = np.r_[idx[breaks], idx[-1]]
    k = int(np.argmax(ends - starts))
    return int(starts[k]), int(ends[k])


def fill_nan(v):
    x = np.arange(len(v))
    ok = ~np.isnan(v)
    return np.interp(x, x[ok], v[ok])


def outward(f, free_from, bend):
    """The widest line that stays inside the outline `f` (distance out from the fish's middle, per sample) without
    ever creasing outward by more than `bend`: it follows the body's own outline and runs straight on under a
    fin, because a fin always starts at a crease. Samples before `free_from` are kept as they are (the head)."""
    n = len(f)
    A = np.zeros((n - 2, n))
    for i in range(n - 2):
        A[i, i], A[i, i + 1], A[i, i + 2] = 1, -2, 1
    keep = np.arange(n - 2) >= free_from
    bounds = [(v, v) if i < free_from else (None, v) for i, v in enumerate(f)]
    res = linprog(-np.ones(n), A_ub=A[keep], b_ub=np.full(int(keep.sum()), bend), bounds=bounds, method="highs")
    return res.x if res.status == 0 else f


def body_lines(mask, D, hint):
    """The back line and belly line (rows, per column), the stalk's column, and the body's end column."""
    H, W = mask.shape
    cols = np.flatnonzero(mask.any(0))
    x0, x1 = int(cols[0]), int(cols[-1])
    top = np.full(W, np.nan)
    bot = np.full(W, np.nan)
    for x in range(x0, x1 + 1):
        run = longest_run(mask[:, x])
        if run:
            top[x], bot[x] = run
    top, bot = fill_nan(top), fill_nan(bot)
    # whiskers that reach in front of the snout are not the body's front
    tall = np.flatnonzero((bot - top + 1)[x0:x1 + 1] >= hint.get("snout", 0.0) * np.max(bot - top + 1))
    x0 = x0 + int(tall[0])
    extent = nd.gaussian_filter1d(bot - top + 1, max(1.0, 0.004 * W))
    # the stalk: the column where the whole outline, fins and all, is shortest (a forked tail is tall, not short)
    rows = np.arange(H)[:, None]
    whole = np.where(mask, rows, -1).max(0) - np.where(mask, rows, H).min(0) + 1.0
    whole = nd.gaussian_filter1d(np.where(mask.any(0), whole, 1e9), max(1.0, 0.004 * W))
    a, b = hint.get("ped", (0.60, 0.95))
    a, b = int(x0 + a * (x1 - x0)), int(x0 + b * (x1 - x0))
    xp = a + int(np.argmin(whole[a:b]))
    # a fin too smooth to find by its crease: take a set share off the outline along a stretch
    for key, line, sign in (("shave_top", top, 1), ("shave_bot", bot, -1)):
        for g0, g1, share in hint.get(key, ()):
            xs = np.arange(int(x0 + g0 * (x1 - x0)), int(x0 + g1 * (x1 - x0)))
            line[xs] += sign * share * extent[xs] * np.sin(np.pi * (xs - xs[0]) / max(1, len(xs) - 1)) ** 0.5
    mid = (top[xp] + bot[xp]) / 2
    step = max(1, (xp - x0) // 220)
    xs = np.arange(x0, xp + 1, step)
    half = float(np.median((bot - top)[x0:xp + 1])) / 2
    bend = hint.get("crease", 12.0) * half / max(1.0, xp - x0) ** 2 * step * step
    head = int(np.searchsorted(xs, x0 + hint.get("head", 0.10) * (x1 - x0)))
    down = outward(bot[xs] - mid, int(np.searchsorted(xs, x0 + hint.get("head_bot", hint.get("head", 0.10)) * (x1 - x0))), bend)
    f_up = mid - top[xs]
    if "mirror" in hint:
        # a back fin that carries straight on from the forehead: the back is the belly, mirrored about the
        # line from the snout tip to the stalk, and a little shallower
        m0, share = hint["mirror"]
        axis = np.interp(xs, [x0, xp], [(top[x0] + bot[x0]) / 2, mid])
        cap = (mid - axis) + share * (down - (axis - mid))
        f_up = np.where(xs >= x0 + m0 * (x1 - x0), np.minimum(f_up, np.maximum(cap, 1.0)), f_up)
    up = outward(f_up, head, bend)
    allx = np.arange(W)
    top = np.minimum(np.maximum(mid - np.interp(allx, xs, up), top), mid + 1e9)
    bot = np.maximum(np.minimum(mid + np.interp(allx, xs, down), bot), top + 2)
    top[:x0], bot[:x0] = top[x0], bot[x0]
    top[xp:], bot[xp:] = top[xp], bot[xp]
    h_ped = max(2.0, (bot[xp] - top[xp]) / 2)
    x_end = min(W - 1, int(xp + 3 * h_ped))
    # smooth: lightly at the head, more along the body (the line under a fin can come to a point)
    lite = [nd.gaussian_filter1d(v, max(1.0, 0.003 * W), mode="nearest") for v in (top, bot)]
    more = [nd.gaussian_filter1d(v, max(1.5, 0.02 * W), mode="nearest") for v in (top, bot)]
    k = np.clip((allx - xs[min(head, len(xs) - 1)]) / (0.06 * W), 0, 1)
    top, bot = (lite[i] * (1 - k) + more[i] * k for i in (0, 1))
    return top, bot, xp, x_end, x0


def shape(mask, D, hint):
    """Half the thickness at every pixel, in pixels."""
    H, W = mask.shape
    R = D.max()
    if hint.get("flat"):
        t = np.clip(D / R, 0, 1)
        z = np.minimum(hint["fat"] * R * np.sqrt(1 - (1 - t) ** 2), 0.9 * D)
        return nd.gaussian_filter(z, 1.2) * mask, None
    top, bot, xp, x_end, x0 = body_lines(mask, D, hint)
    xs = np.arange(W)
    s = np.clip((xs - x0) / max(1, x_end - x0), 0, 1)
    ratio = np.interp(s, [p[0] for p in RATIO], [p[1] for p in RATIO]) * hint.get("fat", 1.0)
    # The body closes a little inside the outline (a cell and a bit of the model's grid), leaving a thin rim. A
    # body that closed exactly on the outline would be cut open along the back and belly, because the grid
    # can't follow the outline that closely.
    c, h = (top + bot) / 2, np.maximum(1.0, (bot - top) / 2 - 1.3 * W / GRID)
    fade = np.clip(1 - (xs - xp) / max(1.0, x_end - xp), 0, 1)       # the body thins away past the stalk
    u = (np.arange(H)[:, None] - c[None, :]) / h[None, :]
    zb = (ratio * h * fade * (xs >= x0))[None, :] * np.sqrt(np.clip(1 - u * u, 0, 1))
    body_r = float(np.max(h[x0:xp + 1]))
    zf = hint.get("fin", 1.0) * 0.03 * body_r * np.clip(D / 2.5, 0, 1)
    z = np.maximum(zb, zf) * mask
    z = nd.gaussian_filter(z, 1.2) * mask
    return z, (top, bot, xp, x_end)


def load(path):
    """His picture cropped to the fish with a small margin, at most TEX_W wide. Returns RGBA floats 0..1."""
    im = Image.open(path).convert("RGBA")
    box = im.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
    im = im.crop(box)
    k = min(1.0, (TEX_W * 0.96) / im.width)
    im = im.resize((max(8, round(im.width * k)), max(8, round(im.height * k))), Image.LANCZOS)
    pad = max(6, round(im.width * 0.02))
    canvas = Image.new("RGBA", (im.width + 2 * pad, im.height + 2 * pad), (0, 0, 0, 0))
    canvas.paste(im, (pad, pad))
    return np.asarray(canvas).astype(np.float32) / 255, pad


def bleed(rgba):
    """Carry the fish's colours out past its outline, so a soft edge never shows the empty background."""
    solid = nd.binary_erosion(rgba[..., 3] > 0.8, iterations=1)
    idx = nd.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    out = rgba.copy()
    out[..., :3] = rgba[idx[0], idx[1], :3]
    return out


def one(fish, size, proof=None):
    rgba, pad = load(os.path.join(REF, fish, size + ".png"))
    H, W = rgba.shape[:2]
    mask = rgba[..., 3] >= 0.5
    D = nd.distance_transform_edt(mask)
    z, lines = shape(mask, D, HINTS.get(fish, {}))
    zmax = float(z.max())
    os.makedirs(os.path.join(OUT, fish), exist_ok=True)
    tex = os.path.join(OUT, fish, size + ".webp")
    Image.fromarray((bleed(rgba) * 255 + 0.5).astype(np.uint8)).save(tex, "WEBP", quality=84, method=4, exact=True)
    # the shape, one pixel for each corner of the model's grid
    gw, gh = GRID + 1, max(2, round(GRID * H / W) + 1)
    zs = np.asarray(Image.fromarray((z / zmax).astype(np.float32), "F").resize((gw, gh), Image.BOX))
    near = np.asarray(Image.fromarray(nd.binary_dilation(mask, iterations=max(2, W // GRID + 1)).astype(np.float32), "F").resize((gw, gh), Image.BOX)) > 0
    hm = np.zeros((gh, gw, 3), np.uint8)
    hm[..., 0] = np.clip(zs * 255 + 0.5, 0, 255)
    hm[..., 1] = near * 255
    hpath = os.path.join(OUT, fish, size + ".h.png")
    Image.fromarray(hm).save(hpath, optimize=True)
    if proof:
        os.makedirs(proof, exist_ok=True)
        show = Image.fromarray((np.concatenate([rgba[..., :3] * rgba[..., 3:] + 0.45 * (1 - rgba[..., 3:])], 2) * 255).astype(np.uint8))
        if lines:
            top, bot, xp, x_end = lines
            d = ImageDraw.Draw(show)
            d.line([(x, float(top[x])) for x in range(0, min(W, x_end + 1), 2)], fill=(255, 0, 255), width=2)
            d.line([(x, float(bot[x])) for x in range(0, min(W, x_end + 1), 2)], fill=(0, 255, 255), width=2)
            d.line([(xp, 0), (xp, H)], fill=(255, 255, 0), width=1)
            for f in range(1, 10):
                x = pad + (W - 2 * pad) * f / 10
                d.line([(x, 0), (x, 8 if f != 5 else 16)], fill=(255, 255, 255), width=1)
        grey = Image.fromarray((np.clip(z / zmax, 0, 1) * 255).astype(np.uint8)).convert("RGB")
        both = Image.new("RGB", (W, 2 * H))
        both.paste(show, (0, 0)); both.paste(grey, (0, H))
        both.save(os.path.join(proof, f"{fish}-{size}.jpg"), quality=82)
    return dict(id=size, w=W, h=H, grid=[gw, gh], thick=round(zmax / W, 5), fills=round((W - 2 * pad) / W, 4),
                flat=bool(HINTS.get(fish, {}).get("flat")), kb=round((os.path.getsize(tex) + os.path.getsize(hpath)) / 1024))


def main():
    args = sys.argv[1:]
    proof = None
    if "--proof" in args:
        i = args.index("--proof"); proof = args[i + 1]; del args[i:i + 2]
    every = sorted(d for d in os.listdir(REF) if os.path.isdir(os.path.join(REF, d)))
    manifest_path = os.path.join(OUT, "manifest.json")
    manifest = json.load(open(manifest_path)) if os.path.exists(manifest_path) and args else {}
    for fish in (args or every):
        sizes = [s for s in ORDER if os.path.exists(os.path.join(REF, fish, s + ".png"))]
        manifest[fish] = [one(fish, s, proof) for s in sizes]
        print(fish, " ".join(f"{m['id']}:{m['kb']}KB" for m in manifest[fish]))
    os.makedirs(OUT, exist_ok=True)
    json.dump(manifest, open(manifest_path, "w"), indent=1)
    total = sum(m["kb"] for v in manifest.values() for m in v)
    print(f"{sum(len(v) for v in manifest.values())} models, {total / 1024:.1f} MB")


main()
