"""The fish kit: Christopher's sword method (cut out, sculpt in fine detail, paint from the picture, thin to a
game model and bake, save and check) adapted to a fish seen from its left side, head to the left.

In plain words, for one picture:
1. Read the outline column by column. Where a fin stands on the back or hangs under the belly, the body's own
   back line and belly line are carried smoothly across the fin's base.
2. Cut every fin out as its own part. Fins on the middle line (dorsal, adipose, tail, anal) are found as the
   part of the picture beyond the body line. The paired fins (pectoral, pelvic) are painted on top of the body,
   so they are found by their orange colour inside a box drawn round each, plus whatever hangs below the belly.
3. Fill in the body's skin where a paired fin hid it: each hidden pixel copies the pixel at the same height on
   the body (the same fraction of the way from back to belly) a fin's width further along, so the scale rows and
   the painted light carry straight across, blended softly at the edge.
4. Sculpt the body as a loft: at every column a rounded cross-section as deep as the picture shows and as wide
   as the real fish is (a width-to-depth ratio along the body), with the head given real form: the gill cover
   stands proud with an edge, the jaw bone and jaw line are cut in, the eye is domed, the open mouth is a
   shallow recess painted with his own teeth and pink inside. Where the head faces forward, up or down, and
   along the belly's middle line, a folded side picture would show as a mirror, so those take a plain colour
   read from his picture nearby (his back's olive above, his jaw's pale gold below), blended into his picture.
   Fins are thin sheets, thicker at the base. The paired fins are hinged where they join the body, angled out
   from it, and copied mirrored to the far side.
5. Paint it: every point takes its colour from the picture. The far side is the picture mirrored (his rule:
   hidden sides copy a seen stretch). The back and belly, which the picture only shows edge-on, continue the
   upper (or lower) side's scales: the picture is read at no less than a set density up to just inside the
   outline, then folded back, so both sides meet at the middle line with the same colour and no seam.
   Fine relief (scales, fin rays, the gill cover's lines) is raised from the picture's own light and dark.
6. Thin it: the game body is a regular loft with evenly spaced rings along its length (so it bends smoothly in
   the game's swimming wave), the fins regular triangle sheets. Both sides share one texture (the far side is a
   mirror), which doubles the detail a 1024 px texture can hold. Colour and surface direction are baked from the
   sculpt into a 1024 px colour JPEG (q85) and a 1024 px normal map (q80).
"""
import json, os, time
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.interpolate import PchipInterpolator
from scipy.spatial import Delaunay, cKDTree
import lib17 as L

WORK = "/tmp/claude-0/s/894596899525/scratchpad/fish_bake"


# ---------------------------------------------------------------- the picture

class FishPic:
    """His picture: RGBA, fish = alpha above half. x = column, row down; build units are picture pixels."""
    def __init__(self, path):
        a = np.asarray(Image.open(path).convert("RGBA"))
        self.rgb = a[..., :3].copy()
        M = a[..., 3] > 128
        lab, n = nd.label(M)
        sizes = nd.sum(M, lab, range(1, n + 1))
        M = lab == (1 + int(np.argmax(sizes)))
        holes = nd.binary_fill_holes(M) & ~M
        hl, hn = nd.label(holes)
        if hn:
            hs = nd.sum(holes, hl, range(1, hn + 1))
            small = np.zeros(hn + 1, bool); small[1:] = hs < 60
            M |= small[hl]
        self.M = M
        self.H, self.W = M.shape
        self.k = self.W / 1279.0                       # size of this picture against the massive one
        hsv = np.asarray(Image.fromarray(self.rgb).convert("HSV")).astype(np.float32)
        self.h = hsv[..., 0] * 360 / 255; self.s = hsv[..., 1] / 255; self.v = hsv[..., 2] / 255
        sg = max(1.0, 2.0 * self.k)
        w = nd.gaussian_filter(M.astype(np.float32), sg)
        self.hs = nd.gaussian_filter(np.where(M, self.h, 0), sg) / np.maximum(w, 1e-3)
        self.lum = self.rgb.astype(np.float32) @ np.array([0.3, 0.55, 0.15], np.float32)
        self.rows, self.cols = np.mgrid[0:self.H, 0:self.W]


def bleed(img, mask, erode=2):
    core = nd.binary_erosion(mask, iterations=erode) if erode else mask
    if not core.any():
        core = mask
    idx = nd.distance_transform_edt(~core, return_distances=False, return_indices=True)
    return img[idx[0], idx[1]]


def poly(shape, pts):
    im = Image.new("L", (shape[1], shape[0]), 0)
    ImageDraw.Draw(im).polygon([tuple(map(float, p)) for p in pts], fill=255)
    return np.asarray(im) > 0


def line_mask(shape, pts, width=1):
    im = Image.new("L", (shape[1], shape[0]), 0)
    ImageDraw.Draw(im).line([tuple(map(float, p)) for p in pts], fill=255, width=width)
    return np.asarray(im) > 0


def resample(pts, step=1.0):
    P = np.asarray(pts, float)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    t = np.arange(0, d[-1], step)
    return np.c_[np.interp(t, d, P[:, 0]), np.interp(t, d, P[:, 1])]


def snap_curve(lum, pts, search=5, smooth=25):
    """Move a hand-placed line onto the painted dark line next to it (each point slides along the line's
    normal to the darkest pixel within `search` px), then smooth it."""
    P = resample(pts, 1.0)
    T = np.gradient(P, axis=0); T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
    Nn = np.c_[-T[:, 1], T[:, 0]]
    ls = nd.gaussian_filter(lum, 1.0)
    offs = np.arange(-search, search + 0.5, 0.5)
    Q = P[:, None, :] + offs[None, :, None] * Nn[:, None, :]
    vals = L.bilinear(ls, Q[..., 0].ravel(), Q[..., 1].ravel()).reshape(Q.shape[:2])
    vals += 1.2 * np.abs(offs)[None, :]                      # prefer staying close to the hand-placed line
    o = offs[np.argmin(vals, axis=1)]
    o = nd.uniform_filter1d(o, smooth, mode="nearest")
    return P + o[:, None] * Nn


# ---------------------------------------------------------------- step 1: the body's outline

def body_lines(P, c0, c1, top_gaps=(), bot_gaps=(), extrap=None, smooth=5):
    """Back line and belly line of the body (picture rows) for every column c0..c1.
    top_gaps / bot_gaps: column ranges where a fin hides the line; the line is carried smoothly across.
    extrap = (a, b): past column b (the tail's root) both lines carry on straight, as fitted over a..b."""
    cols = np.arange(c0, c1 + 1)
    top = np.full(len(cols), np.nan); bot = np.full(len(cols), np.nan)
    for i, c in enumerate(cols):
        rr = np.nonzero(P.M[:, c])[0] if 0 <= c < P.W else []
        if len(rr):
            top[i], bot[i] = rr.min(), rr.max()
    for a, b in top_gaps:
        top[(cols >= a) & (cols <= b)] = np.nan
    for a, b in bot_gaps:
        bot[(cols >= a) & (cols <= b)] = np.nan
    if extrap:
        a, b = extrap
        for arr in (top, bot):
            s = (cols >= a) & (cols <= b) & ~np.isnan(arr)
            k, m = np.polyfit(cols[s], arr[s], 1)
            arr[cols > b] = k * cols[cols > b] + m
    out = []
    for arr in (top, bot):
        ok = ~np.isnan(arr)
        f = PchipInterpolator(cols[ok], arr[ok], extrapolate=True)
        arr = f(cols)
        arr = nd.uniform_filter1d(arr, smooth, mode="nearest")
        out.append(arr)
    top, bot = out
    return cols, top, bot


class Lines:
    def __init__(self, cols, top, bot):
        self.cols, self.top_a, self.bot_a = cols, top, bot
        self.c0, self.c1 = cols[0], cols[-1]

    def top(self, c):
        return np.interp(c, self.cols, self.top_a)

    def bot(self, c):
        return np.interp(c, self.cols, self.bot_a)

    def region(self, P):
        c = P.cols; r = P.rows
        inside = (c >= self.c0) & (c <= self.c1)
        return inside & (r >= self.top(c)) & (r <= self.bot(c))


# ---------------------------------------------------------------- step 2: the fins

def clean(m, open_=1, close=2, keep_largest=True):
    if open_:
        m = nd.binary_opening(m, iterations=open_)
    if close:
        m = nd.binary_closing(m, iterations=close)
    m = nd.binary_fill_holes(m)
    if keep_largest and m.any():
        lab, n = nd.label(m)
        m = lab == (1 + int(np.argmax(nd.sum(m, lab, range(1, n + 1)))))
    return m


def median_fin(P, lines, cols, side, embed, roi=None, extra=None):
    """A fin on the middle line: the picture beyond the body line in a column range, plus `embed` px reaching
    into the body under its base (so it stays attached when seen from above or when the body bends)."""
    c, r = P.cols, P.rows
    inc = (c >= cols[0]) & (c <= cols[1])
    if side == "top":
        beyond = P.M & inc & (r < lines.top(c))
    else:
        beyond = P.M & inc & (r > lines.bot(c))
    if roi is not None:
        beyond &= poly(P.M.shape, roi)
    beyond = clean(beyond, open_=1, close=1)
    if extra is not None:
        beyond |= extra
    # columns where the fin meets the body line
    base_cols = np.unique(c[beyond & (np.abs(r - (lines.top(c) if side == "top" else lines.bot(c))) < 2.5)])
    if side == "top":
        emb = (r >= lines.top(c) - 1) & (r <= lines.top(c) + embed)
    else:
        emb = (r <= lines.bot(c) + 1) & (r >= lines.bot(c) - embed)
    emb &= np.isin(c, base_cols) & P.M
    base = emb.copy()
    return beyond | emb, base


def paired_fin(P, lines, roi, hue_max=30.5, cut=None, grow=1, outline=None):
    """A paired fin painted over the body: orange inside its box (or, where its colour is too close to the
    body's, an outline traced by hand), plus whatever of it hangs below the belly."""
    c, r = P.cols, P.rows
    R = poly(P.M.shape, roi)
    below = P.M & R & (r > lines.bot(c))
    if outline is not None:
        orange = P.M & poly(P.M.shape, outline)
    else:
        orange = P.M & R & (P.hs < hue_max)
    m = below | orange
    if cut is not None:
        for cpoly in cut:
            m &= ~poly(P.M.shape, cpoly)
    m = clean(m, open_=1, close=3)
    if grow:
        m = nd.binary_dilation(m, iterations=grow) & P.M & R
    return m


# ---------------------------------------------------------------- step 3: the skin under the fins

def fill_skin(P, lines, holes, shifts=None, feather=3.0, passes=3):
    """Repaint the body where `holes` (fins painted over it) hide it: each hidden pixel copies the pixel at the
    same height on the body (same fraction of the way from back line to belly line) a fixed distance along the
    body. `shifts` = list of (column range, shift in px) to say where a hole copies from; otherwise the hole's
    own width plus a margin, toward the side with less fin on it. Done in a few passes, so a hole that copies
    from under another fin gets that fin's filled-in skin, not the fin. Returns the picture and a log."""
    orig = P.rgb.astype(np.float32)
    lab, n = nd.label(holes)
    log, jobs = [], []
    cov = np.zeros(holes.shape, np.float32)
    for k in range(1, n + 1):
        hk = lab == k
        rr, cc = np.nonzero(hk)
        D = None
        for (a, b), d in (shifts or []):
            if a <= cc.mean() <= b:
                D = d
        if D is None:
            w = cc.max() - cc.min() + 6
            best = None
            for d in (w, -w, 1.5 * w, -1.5 * w):
                c2 = cc + d
                if c2.min() < lines.c0 + 5 or c2.max() > lines.c1 - 5:
                    continue
                t = (rr - lines.top(cc)) / np.maximum(lines.bot(cc) - lines.top(cc), 1)
                r2 = lines.top(c2) + t * (lines.bot(c2) - lines.top(c2))
                bad = holes[np.clip(r2.round().astype(int), 0, P.H - 1), np.clip(c2.round().astype(int), 0, P.W - 1)].mean()
                if best is None or bad < best[0]:
                    best = (bad, d)
            D = best[1] if best else w
        grown = nd.binary_dilation(hk, iterations=int(np.ceil(feather)) + 1)
        rr, cc = np.nonzero(grown)
        t = (rr - lines.top(cc)) / np.maximum(lines.bot(cc) - lines.top(cc), 1)
        c2 = (cc + D).astype(float)
        r2 = lines.top(c2) + t * (lines.bot(c2) - lines.top(c2))
        din = nd.distance_transform_edt(~hk)[rr, cc]
        a = np.clip(1 - din / (feather + 1), 0, 1)
        take = a > cov[rr, cc]
        cov[rr[take], cc[take]] = a[take]
        jobs.append((rr[take], cc[take], c2[take], r2[take]))
        log.append((int(cc.mean()), int(D)))
    cur = orig.copy()
    for _ in range(passes):
        src = np.zeros_like(orig)
        for rr, cc, c2, r2 in jobs:
            src[rr, cc] = L.bilinear(cur, c2, r2)
        cur = orig * (1 - cov[..., None]) + src * cov[..., None]
    return np.clip(cur, 0, 255).astype(np.uint8), log


# ---------------------------------------------------------------- step 4: shapes

def sp(u, p):
    """Signed power for a rounded (superellipse) cross-section."""
    return np.sign(u) * np.abs(u) ** (2.0 / p)


class Body:
    """The body loft. At column x: centre row yc, half depth h from the picture's lines; half width
    W = h * ratio(x) from the real fish. Section angle phi: 0 = middle of the back, pi/2 = his side
    (toward the viewer, +z in build units), pi = middle of the belly, 3pi/2 = the far side."""
    def __init__(self, lines, ratio_keys, p=2.3, asym=0.08, end_half=1.0, end_len=30.0):
        self.lines = lines
        self.c0, self.c1 = float(lines.c0), float(lines.c1)
        u = np.array([k[0] for k in ratio_keys]); v = np.array([k[1] for k in ratio_keys])
        self.ratio = PchipInterpolator(u, v)
        self.p, self.asym, self.end_half, self.end_len = p, asym, end_half, end_len
        self.carve = None          # mouth: function (col, row) -> 0..1 of the width cut away
        self.relief = None         # head form: picture-sized height map (px), sampled at (col, row)

    def frame(self, x):
        top, bot = self.lines.top(x), self.lines.bot(x)
        yc = -(top + bot) / 2; h = np.maximum((bot - top) / 2, 0.3)
        u = np.clip((x - self.c0) / (self.c1 - self.c0), 0, 1)
        W = h * self.ratio(u)
        # toward the tail's root the body thins to the tail fin's base thickness
        e = np.clip((self.c1 - x) / self.end_len, 0, 1)
        W = self.end_half + (W - self.end_half) * (e * (2 - e))
        return yc, h, W

    def section(self, x, phi):
        """Points (x, y, z) for columns x (n,) and angles phi (m,): returns (n, m, 3) before head form."""
        yc, h, W = self.frame(x)
        cph, sph = np.cos(phi)[None], np.sin(phi)[None]
        t = sp(cph, self.p)
        y = yc[:, None] + h[:, None] * t
        z = W[:, None] * sp(sph, self.p) * (1 + self.asym * t)
        if self.carve is not None:
            row = -y; cut = self.carve(np.broadcast_to(x[:, None], y.shape), row)
            z = z * (1 - cut)
        X = np.broadcast_to(x[:, None], y.shape)
        return np.stack([X, y, z], -1)

    def side_z(self, x, y):
        """z of his side of the body at (x, y) (0 where (x, y) is off the body); head form included."""
        yc, h, W = self.frame(x)
        t = np.clip((y - yc) / h, -1, 1)
        c = np.sign(t) * np.abs(t) ** (self.p / 2)
        s = np.sqrt(np.clip(1 - c ** 2, 0, 1))
        z = W * sp(s, self.p) * (1 + self.asym * t)
        z = np.where(np.abs((y - yc) / h) <= 1, z, 0.0)
        if self.relief is not None:
            z = z + L.bilinear(self.relief, x, -y)
        return z


def loft_faces(n_rings, n_around, close_start=True, close_end=True):
    ids = np.arange(n_rings * n_around).reshape(n_rings, n_around)
    a = ids[:-1]; b = np.roll(ids[:-1], -1, 1); c = ids[1:]; d = np.roll(ids[1:], -1, 1)
    # the far half's quads are split along the other diagonal, so the far side is an exact mirror of his side
    far = (np.arange(n_around) >= n_around // 2)[None].repeat(n_rings - 1, 0).ravel()
    a, b, c, d = a.ravel(), b.ravel(), c.ravel(), d.ravel()
    t1 = np.where(far[:, None], np.c_[a, c, d], np.c_[a, c, b])
    t2 = np.where(far[:, None], np.c_[a, d, b], np.c_[b, c, d])
    F = np.r_[t1, t2]
    extra = []
    nv = n_rings * n_around
    if close_start:
        F = np.r_[F, np.c_[np.full(n_around, nv), ids[0], np.roll(ids[0], -1)]]; extra.append("start"); nv += 1
    if close_end:
        F = np.r_[F, np.c_[np.full(n_around, nv), np.roll(ids[-1], -1), ids[-1]]]; extra.append("end"); nv += 1
    return F


def orient_out(V, F, inside_pt_fn):
    cen = V[F].mean(1); fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    if (np.einsum("ij,ij->i", fn, cen - inside_pt_fn(cen)) < 0).mean() > 0.5:
        F = F[:, [0, 2, 1]]
    return F


def mirror_ring_index(n_rings, n_around):
    """For a loft built by build_body: the index of each vertex's mirror twin on the other side."""
    i, j = np.divmod(np.arange(n_rings * n_around), n_around)
    mi = i * n_around + (n_around - j) % n_around
    nv = n_rings * n_around
    return np.r_[mi, nv, nv + 1]


def build_body(body, xs, n_around):
    """The loft at columns xs with n_around points round each section (n_around even; phi = 0 on the back)."""
    phi = np.arange(n_around) * 2 * np.pi / n_around
    S = body.section(xs, phi)                                   # (n, m, 3)
    V = S.reshape(-1, 3)
    yc0, _, _ = body.frame(xs[:1]); yc1, _, _ = body.frame(xs[-1:])
    V = np.r_[V, [[xs[0] - 0.3, yc0[0], 0.0]], [[xs[-1] + 0.3, yc1[0], 0.0]]]
    F = loft_faces(len(xs), n_around)
    def inner(P_):
        yc, _, _ = body.frame(P_[:, 0])
        return np.c_[P_[:, 0], yc, np.zeros(len(P_))]
    F = orient_out(V, F, inner)
    return V, F, phi


def head_form(shape, feats):
    """Height map (px, outward) of the head's form: gill cover, jaw bone, jaw line, eye. feats: list of dicts."""
    H = np.zeros(shape, np.float32)
    for f in feats:
        k = f["kind"]
        if k == "plate":                  # a raised plate with an edge (gill cover, jaw bone)
            m = poly(shape, f["poly"])
            din = nd.distance_transform_edt(m); dout = nd.distance_transform_edt(~m)
            H += f["height"] * np.clip(din / f["soft"], 0, 1) ** 0.6
            if f.get("groove"):
                H -= f["groove"] * np.exp(-(dout / f.get("groove_w", 2.0)) ** 2)
        elif k in ("ridge", "groove"):
            m = line_mask(shape, f["line"], 1)
            d = nd.distance_transform_edt(~m)
            H += (1 if k == "ridge" else -1) * f["height"] * np.exp(-(d / f["width"]) ** 2)
        elif k == "dome":                 # the eye
            cx, cy = f["center"]; R = f["R"]
            rr = np.hypot(np.arange(shape[1])[None] - cx, np.arange(shape[0])[:, None] - cy)
            H += f["height"] * np.sqrt(np.clip(1 - (rr / R) ** 2, 0, 1))
            H += f.get("rim", 0) * np.exp(-((rr - R * 1.12) / (0.12 * R)) ** 2)
    return nd.gaussian_filter(H, 0.6)


def fin_profile(base_dist, t_base, t_edge, reach, round_r=1.2):
    """Half thickness of a fin: t_base at its root, thinning to t_edge over `reach` px, rounded at the outline."""
    def prof(sd, x, y, e):
        db = L.bilinear(base_dist, x, -y)
        th = t_edge + (t_base - t_edge) * np.exp(-np.maximum(db, 0) / reach)
        rnd = np.sqrt(np.clip(1 - (1 - np.minimum(sd, round_r) / round_r) ** 2, 0, 1))
        return th * rnd
    return prof


def fin_sheet_game(mask, spacing, prof, sdf_px=None):
    """A light, even triangle sheet cut to `mask`: points along the outline and on a grid inside, joined by
    Delaunay triangles; front at +half thickness, back at -half thickness, the outline shared."""
    m = mask
    sdf = L.sdf_of_mask(m, smooth=0.0)
    # outline points: boundary pixels, thinned to ~0.55 spacing apart
    bd = m & ~nd.binary_erosion(m)
    br, bc = np.nonzero(bd)
    pts = np.c_[bc, br].astype(float)
    order = np.random.default_rng(1).permutation(len(pts))
    keep = []; tree_pts = []
    sel = np.zeros(len(pts), bool)
    tree = cKDTree(pts)
    taken = np.zeros(len(pts), bool)
    so = spacing * 0.5
    # greedy Poisson-disc thinning, favouring sharp corners first (fewer neighbours inside)
    cnt = nd.uniform_filter(m.astype(np.float32), 5)[br, bc]
    order = np.argsort(cnt)
    for i in order:
        if taken[i]:
            continue
        sel[i] = True
        for j in tree.query_ball_point(pts[i], so):
            taken[j] = True
    outline = pts[sel]
    # inside grid points (hexagonal), away from the outline
    H, W = m.shape
    ys = np.arange(0, H, spacing * 0.866)
    P = []
    for k, y in enumerate(ys):
        xs = np.arange((k % 2) * spacing / 2, W, spacing)
        P.append(np.c_[xs, np.full_like(xs, y)])
    P = np.concatenate(P)
    sv = L.bilinear(sdf, P[:, 0], P[:, 1])
    P = P[sv > spacing * 0.45]
    allp = np.r_[outline, P]
    tri = Delaunay(allp).simplices
    cen = allp[tri].mean(1)
    ok = L.bilinear(sdf, cen[:, 0], cen[:, 1]) > -0.3
    for a_, b_ in ((0, 1), (1, 2), (2, 0)):
        mid = (allp[tri[:, a_]] + allp[tri[:, b_]]) / 2
        ok &= L.bilinear(sdf, mid[:, 0], mid[:, 1]) > -1.2
    tri = tri[ok]
    used = np.unique(tri); remap = -np.ones(len(allp), int); remap[used] = np.arange(len(used))
    allp = allp[used]; tri = remap[tri]
    n_out = int((used < len(outline)).sum())
    is_out = np.zeros(len(allp), bool); is_out[:n_out] = True
    return allp, tri, is_out


def sheet_from_2d(p2, tri, is_out, origin_rc, prof):
    """2D sheet (crop pixel coords) -> front (+z) and back (-z) faces in build units. The outline points sit at
    the same place on both faces but are separate points, so each face keeps its own lighting at the edge.
    Returns V, F and the mirror map (each point's twin on the other face)."""
    x = p2[:, 0] + origin_rc[1]; y = -(p2[:, 1] + origin_rc[0])
    h = np.where(is_out, 0.0, prof(np.full(len(x), 99.0), x, y, None))
    n = len(x)
    V = np.r_[np.c_[x, y, h], np.c_[x, y, -h]]
    Ff = tri.copy()
    fn = np.cross(V[Ff[:, 1]] - V[Ff[:, 0]], V[Ff[:, 2]] - V[Ff[:, 0]])
    flip = fn[:, 2] < 0
    Ff[flip] = Ff[flip][:, [0, 2, 1]]
    Fb = (Ff + n)[:, [0, 2, 1]]
    vm = np.r_[np.arange(n) + n, np.arange(n)]
    return V, np.r_[Ff, Fb], vm


# ---------------------------------------------------------------- step 5: painting

def fold_rows(body, xs, phi, top_m, bot_m, kmin):
    """For each ring column x and each angle phi on the near half, the picture row its colour comes from.
    Straight projection where the side faces the picture; where the surface turns away (toward the back or the
    belly) the picture is read at no less than kmin rows per px of surface, and past the outline (less a margin)
    it folds back, so the back and belly continue the side's scales and meet at the middle line."""
    S = body.section(xs, phi)                       # (n, m, 3); phi in [0, pi]
    y, z = S[..., 1], S[..., 2]
    r_proj = -y
    ds = np.hypot(np.diff(y, axis=1), np.diff(z, axis=1))
    dr = np.diff(r_proj, axis=1)
    g = np.where(ds > 1e-9, dr / np.maximum(ds, 1e-9), 1.0)
    gf = np.maximum(g, kmin)
    im = np.argmax(z, axis=1)
    n, m = y.shape
    cum = np.c_[np.zeros(n), np.cumsum(gf * ds, axis=1)]           # integrated rows from phi=0
    ref = cum[np.arange(n), im]
    R = r_proj[np.arange(n), im][:, None] + (cum - ref[:, None])
    lo = (body.lines.top(xs) + top_m)[:, None]; hi = (body.lines.bot(xs) - bot_m)[:, None]
    for _ in range(3):
        R = np.where(R < lo, 2 * lo - R, R)
        R = np.where(R > hi, 2 * hi - R, R)
    return np.clip(R, lo, hi)


def fill_smooth(img, mask, iters=400):
    """Fill `mask` smoothly from the colours round it (used to take the eye out of the copy of the picture
    that the back and belly are folded from, so the eye is not painted a second time on top of the head)."""
    out = img.astype(np.float32).copy()
    r, c = np.nonzero(mask)
    r0, r1, c0, c1 = max(r.min() - 3, 0), r.max() + 4, max(c.min() - 3, 0), c.max() + 4
    sub = out[r0:r1, c0:c1]; m = mask[r0:r1, c0:c1]
    idx = nd.distance_transform_edt(m, return_distances=False, return_indices=True)
    sub[m] = sub[idx[0][m], idx[1][m]]
    for _ in range(iters):
        bl = nd.uniform_filter(sub, size=(3, 3, 1))
        sub[m] = bl[m]
    out[r0:r1, c0:c1] = sub
    return np.clip(out, 0, 255).astype(np.uint8)


def detail_map(rgb, mask, s_small=1.0, s_big=5.0):
    return L.detail_map(rgb, mask, s_small, s_big)


def even_light(rgb, mask, sigma, strength=0.6):
    """A gentle evening-out of the broad painted light and dark: the brightness, blurred very widely inside
    the part, is pulled halfway (strength) toward the part's average. Fine detail and colour are kept."""
    Lm = np.maximum(rgb.astype(np.float32) @ np.array([0.3, 0.55, 0.15], np.float32), 4.0)
    w = nd.gaussian_filter(mask.astype(np.float32), sigma)
    lb = nd.gaussian_filter(np.where(mask, np.log(Lm), 0), sigma) / np.maximum(w, 1e-4)
    ref = np.log(Lm[mask]).mean()
    gain = np.exp(strength * (ref - lb))
    out = rgb.astype(np.float32) * gain[..., None]
    out = np.where(mask[..., None], out, rgb)
    return np.clip(out, 0, 255).astype(np.uint8)


# ---------------------------------------------------------------- the game model's texture layout

def mirrored_layout(GV, GF, canon, twin, perm, size=1024, padding=4):
    """Texture layout where only the canonical faces (his side of the body, the front of each fin) get their own
    space; every mirrored face uses the texture of its twin. Returns (vmap, idx, uv) as lib17.bake expects,
    with idx in the same face order as GF."""
    import xatlas
    ci = np.nonzero(canon)[0]
    Fc = GF[ci]
    used = np.unique(Fc); remap = -np.ones(len(GV), int); remap[used] = np.arange(len(used))
    atlas = xatlas.Atlas()
    atlas.add_mesh(GV[used].astype(np.float32), remap[Fc].astype(np.uint32))
    co = xatlas.ChartOptions(); co.max_iterations = 2
    po = xatlas.PackOptions(); po.resolution = size; po.padding = padding; po.bilinear = True; po.bruteForce = False
    atlas.generate(co, po)
    vm, idx_c, uv_c = atlas[0]
    vm = used[vm.astype(int)]
    # canonical face k (position in ci) -> its 3 split vertices
    pos_of = -np.ones(len(GF), int); pos_of[ci] = np.arange(len(ci))
    verts = {}
    vmap, uvs = [], []
    idx = np.zeros((len(GF), 3), int)
    def vid(gv, u, v):
        key = (int(gv), round(float(u), 7), round(float(v), 7))
        j = verts.get(key)
        if j is None:
            j = len(vmap); verts[key] = j; vmap.append(gv); uvs.append((u, v))
        return j
    for f in range(len(GF)):
        k = pos_of[twin[f]]
        for c in range(3):
            sv = idx_c[k, perm[f][c]]
            idx[f, c] = vid(GF[f, c], uv_c[sv, 0], uv_c[sv, 1])
    return np.array(vmap, int), idx, np.array(uvs, float)


# ---------------------------------------------------------------- saving

def save_cutout(path, rgb, mask):
    a = nd.gaussian_filter(mask.astype(np.float32), 0.6)
    col = bleed(rgb, mask, 1)
    Image.fromarray(np.dstack([col, (a * 255).astype(np.uint8)])).save(path, optimize=True)


def parts_map(path, P, parts_masks, lines, curves=()):
    """A picture of how the picture was read: body lines, each fin in its own colour, the head's lines."""
    base = (np.asarray(Image.fromarray(P.rgb).convert("L"), np.float32) * 0.55).astype(np.uint8)
    out = np.dstack([base] * 3); out[~P.M] = (24, 26, 40)
    cols = [(255, 90, 40), (60, 200, 255), (255, 220, 40), (120, 255, 120), (255, 80, 220), (180, 120, 255),
            (255, 160, 90), (90, 255, 220)]
    for k, (name, m) in enumerate(parts_masks.items()):
        c = np.array(cols[k % len(cols)])
        out[m] = (out[m] * 0.4 + c * 0.6).astype(np.uint8)
    im = Image.fromarray(out); d = ImageDraw.Draw(im)
    d.line(list(zip(lines.cols, lines.top_a)), fill=(255, 255, 255), width=1)
    d.line(list(zip(lines.cols, lines.bot_a)), fill=(255, 255, 255), width=1)
    for cv in curves:
        d.line([tuple(p) for p in cv], fill=(255, 255, 0), width=1)
    im.save(path)
