"""Shared tools, copied from the sword repo (fantasy-item-modeling-resource-, tools/fantasy_weapons_01/lib17.py)
with three small changes for fish: bake() can draw only the faces that own their texture space (mirrored
faces share it), write_glb_nodes() can put extras on each node, and the files say they come from fish_bake.

Original summary: build a detailed sculpt from parts, paint it from
Christopher's picture, thin it to a game model and bake the paint and surface detail onto it.

Plain-words summary of the method (used by every item script):
1. Each item is split into its real parts (blade, guard, grip, band, leaf, candle, flame ...).
   Every part gets its true 3D form with one of a few builders:
     slab     a flat piece with a shaped cross-section (blade wedge, leaf, guard, ribbon)
     revolve  a round piece turned around an axis (grip, pommel, candle, acorn, bell, ring band)
     tube     a round cord following a path (rope, wick, stems, wraps)
   Parts are built very finely so the whole sculpt has a million triangles or more.
2. The sculpt is painted from the picture: every point the picture can see takes its colour
   straight from the picture. Points the picture cannot see (the back, the far side) borrow
   colour from the matching seen point of the same part (turned round its axis, or straight
   through a flat piece), never from a different part, so there are no smears.
3. Fine relief (bark, wraps, engraving, scales) is pushed in or out of the sculpt from the
   picture's own light and dark lines.
4. Each part is thinned to a game-sized mesh, all parts share one 1024 px texture laid out by
   xatlas, and the sculpt's colour and surface direction (normal map) are baked into it.
5. Saved as a GLB (the same kind of file as his older items), metres, Y up.
"""
import io, json, os, struct, time

# Sculpt density (for the sculpt-size test only): 1 = the normal million-plus sculpt.
# Lower values build every part with proportionally fewer points along each direction.
LIN = float(os.environ.get("SCULPT_LIN", "1"))
_GAME = [False]          # True while game parts are built (never thinned by LIN)


def _lin():
    return 1.0 if _GAME[0] else LIN
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.spatial import cKDTree

# ---------------------------------------------------------------- small maths

def normalize(v, axis=-1):
    n = np.linalg.norm(v, axis=axis, keepdims=True)
    return v / np.maximum(n, 1e-12)


def vertex_normals(V, F):
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    vn = np.zeros_like(V)
    for k in range(3):
        np.add.at(vn, F[:, k], fn)
    return normalize(vn)


def bilinear(img, x, y):
    """Sample img (H,W[,C]) at float pixel coords x (col), y (row)."""
    H, W = img.shape[:2]
    x = np.clip(x, 0, W - 1.001); y = np.clip(y, 0, H - 1.001)
    x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int)
    fx = x - x0; fy = y - y0
    if img.ndim == 3:
        fx = fx[:, None]; fy = fy[:, None]
    a = img[y0, x0]; b = img[y0, x0 + 1]; c = img[y0 + 1, x0]; d = img[y0 + 1, x0 + 1]
    return (a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy)


def rot_axis(axis, ang):
    a = normalize(np.asarray(axis, float)); c, s = np.cos(ang), np.sin(ang)
    x, y, z = a
    return np.array([[c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s],
                     [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s],
                     [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)]])


def sdf_of_mask(mask, smooth=0.8):
    """Signed distance in pixels (positive inside) of a boolean mask, lightly smoothed."""
    m = mask.astype(bool)
    din = nd.distance_transform_edt(m) - 0.5
    dout = nd.distance_transform_edt(~m) - 0.5
    s = np.where(m, din, -dout).astype(np.float32)
    if smooth:
        s = nd.gaussian_filter(s, smooth)
    return s


# ---------------------------------------------------------------- part builders
# All builders work in "picture units": x right, y up, z toward the viewer, 1 unit = 1 pixel
# of the (possibly rotated) picture. Row r of the picture is y = -r.

class Part:
    def __init__(self, name, V, F, fill="nearest", axis=None, region=None, relief=None,
                 budget=1000, smooth_game=True, emissive=False, detail=0.0, rough=0.7, keep_back=False, game=None):
        self.name, self.V, self.F = name, np.asarray(V, np.float64), np.asarray(F, np.int64)
        self.fill, self.axis, self.region = fill, axis, region
        self.relief = relief or []      # list of (image HxW float, amplitude in units)
        self.budget, self.emissive, self.detail = budget, emissive, detail
        self.rough = rough
        self.game = game                # optional: function giving a low-resolution version directly
        self.mapfn = None               # for fill='map': hidden point -> the seen point it copies

    @property
    def ntri(self):
        return len(self.F)


def slab(mask, origin_rc, step, profile, z0=0.0, bend=None, extra=None):
    """A flat piece cut to `mask` (bool HxW, picture pixels) with a cross-section from `profile`.

    origin_rc: (row, col) of mask[0,0] in the picture. profile(sdf, x, y, extra) -> half
    thickness (0 at the outline). Front at z0+h, back at z0-h, joined at the outline.
    bend(V) -> V optionally curves the finished piece.
    """
    step = step / _lin()
    sdf = sdf_of_mask(mask)
    gy, gx = np.gradient(sdf)
    H, W = mask.shape
    rr = np.arange(0, H - 1, step); cc = np.arange(0, W - 1, step)
    R, C = np.meshgrid(rr, cc, indexing="ij")
    s = bilinear(sdf, C.ravel(), R.ravel()).reshape(R.shape)
    inside = s > 0
    # cells touching the inside
    cin = inside[:-1, :-1] | inside[1:, :-1] | inside[:-1, 1:] | inside[1:, 1:]
    used = np.zeros_like(inside)
    used[:-1, :-1] |= cin; used[1:, :-1] |= cin; used[:-1, 1:] |= cin; used[1:, 1:] |= cin
    idx = -np.ones(R.shape, np.int64)
    n = used.sum(); idx[used] = np.arange(n)
    pr, pc, ps = R[used].astype(float), C[used].astype(float), s[used]
    # snap outside points onto the outline
    out = ps <= 0
    if out.any():
        g_r = bilinear(gy, pc[out], pr[out]); g_c = bilinear(gx, pc[out], pr[out])
        gl2 = np.maximum(g_r ** 2 + g_c ** 2, 1e-6)
        r_start, c_start = pr[out].copy(), pc[out].copy()
        for _ in range(3):
            sv = bilinear(sdf, pc[out], pr[out])
            pr[out] -= sv * g_r / gl2; pc[out] -= sv * g_c / gl2
        # never move a point further than its own cell (a flat spot in the distance field could
        # otherwise throw it far away)
        dr, dc = pr[out] - r_start, pc[out] - c_start
        dl = np.hypot(dr, dc); lim = 1.5 * step
        k = np.where(dl > lim, lim / np.maximum(dl, 1e-9), 1.0)
        pr[out] = r_start + dr * k; pc[out] = c_start + dc * k
    x = pc + origin_rc[1]; y = -(pr + origin_rc[0])
    h = np.where(out, 0.0, profile(np.maximum(ps, 0), x, y, extra))
    h = np.maximum(h, 0)
    inner = ~out
    ni = inner.sum()
    # front: all used points (outline points shared); back: inner points duplicated
    back_id = -np.ones(n, np.int64); back_id[inner] = n + np.arange(ni)
    back_id[out] = np.nonzero(out)[0]
    V = np.zeros((n + ni, 3))
    V[:n, 0] = x; V[:n, 1] = y; V[:n, 2] = z0 + h
    V[n:, 0] = x[inner]; V[n:, 1] = y[inner]; V[n:, 2] = z0 - h[inner]
    a = idx[:-1, :-1][cin]; b = idx[:-1, 1:][cin]; c = idx[1:, :-1][cin]; d = idx[1:, 1:][cin]
    # rows go down the picture (y decreasing): a(top-left) b(top-right) c(bottom-left) d(bottom-right)
    Ff = np.r_[np.c_[a, c, b], np.c_[b, c, d]]
    Fb = back_id[Ff][:, [0, 2, 1]]
    F = np.r_[Ff, Fb]
    # drop triangles with all three points on the outline (they would be flat and doubled)
    allout = out[Ff].all(1)
    F = np.r_[Ff[~allout], Fb[~allout]]
    F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    if bend is not None:
        V = bend(V)
    return V, F


def revolve(s_vals, radius, origin, axis, ref, n_theta=256, close=(True, True)):
    """Turn a profile round an axis. radius(s, theta) -> r (arrays). ref = direction of theta=0.
    Returns V, F; the ends are closed with a single point on the axis."""
    A = normalize(np.asarray(axis, float)); U = np.asarray(ref, float)
    U = normalize(U - A * (U @ A)); Vv = np.cross(A, U)
    if _lin() < 1:
        n_theta = max(12, int(round(n_theta * _lin())))
        s_vals = np.interp(np.linspace(0, len(s_vals) - 1, max(4, int(len(s_vals) * _lin()))), np.arange(len(s_vals)), s_vals)
    th = np.linspace(0, 2 * np.pi, n_theta, endpoint=False)
    S, T = np.meshgrid(s_vals, th, indexing="ij")
    r = radius(S, T)
    P = (np.asarray(origin, float)[None, None] + S[..., None] * A
         + r[..., None] * (np.cos(T)[..., None] * U + np.sin(T)[..., None] * Vv))
    ns, nt = S.shape
    V = P.reshape(-1, 3)
    ids = np.arange(ns * nt).reshape(ns, nt)
    a = ids[:-1]; b = np.roll(ids[:-1], -1, 1); c = ids[1:]; d = np.roll(ids[1:], -1, 1)
    F = np.r_[np.c_[a.ravel(), b.ravel(), c.ravel()], np.c_[b.ravel(), d.ravel(), c.ravel()]]
    extra = []
    if close[0]:
        p0 = len(V) + len(extra); extra.append(origin + s_vals[0] * A)
        r0 = ids[0]; F = np.r_[F, np.c_[np.full(nt, p0), np.roll(r0, -1), r0]]
    if close[1]:
        p1 = len(V) + len(extra); extra.append(origin + s_vals[-1] * A)
        r1 = ids[-1]; F = np.r_[F, np.c_[np.full(nt, p1), r1, np.roll(r1, -1)]]
    if extra:
        V = np.r_[V, np.array(extra)]
    # make sure faces point outward (test against the axis)
    cen = V[F].mean(1); fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    radial = cen - (origin + ((cen - origin) @ A)[:, None] * A)
    if (np.einsum("ij,ij->i", fn, radial) < 0).mean() > 0.5:
        F = F[:, [0, 2, 1]]
    return V, F


def tube(path, radius, n_around=24, closed=False, twist=None, up=None):
    """A round cord along path (N,3). radius scalar, array (N,) or f(i_frac, theta)."""
    P = np.asarray(path, float)
    if _lin() < 1:
        keep = np.unique(np.linspace(0, len(P) - 1, max(6, int(len(P) * _lin()))).round().astype(int))
        P = P[keep]
        n_around = max(6, int(round(n_around * _lin())))
    N = len(P)
    if closed:
        Tn = normalize(np.roll(P, -1, 0) - np.roll(P, 1, 0))
    else:
        Tn = normalize(np.gradient(P, axis=0))
    # parallel transport frames
    up = np.array([0, 0, 1.0]) if up is None else np.asarray(up, float)
    Nn = np.zeros_like(P)
    n0 = up - Tn[0] * (up @ Tn[0])
    if np.linalg.norm(n0) < 1e-6:
        n0 = np.array([1.0, 0, 0]) - Tn[0] * Tn[0, 0]
    Nn[0] = normalize(n0)
    for i in range(1, N):
        v = Nn[i - 1] - Tn[i] * (Nn[i - 1] @ Tn[i]); Nn[i] = normalize(v)
    Bn = np.cross(Tn, Nn)
    th = np.linspace(0, 2 * np.pi, n_around, endpoint=False)
    t = np.linspace(0, 1, N)
    if callable(radius):
        r = radius(t[:, None], th[None, :])
    else:
        r = np.broadcast_to(np.asarray(radius, float).reshape(-1, 1) if np.ndim(radius) else radius, (N, n_around))
    tw = 0 if twist is None else twist * t[:, None]
    V = (P[:, None] + r[..., None] * (np.cos(th + tw)[..., None] * Nn[:, None] + np.sin(th + tw)[..., None] * Bn[:, None]))
    V = V.reshape(-1, 3)
    ids = np.arange(N * n_around).reshape(N, n_around)
    if closed:
        a = ids; c = np.roll(ids, -1, 0)
    else:
        a = ids[:-1]; c = ids[1:]
    b = np.roll(a, -1, 1); d = np.roll(c, -1, 1)
    F = np.r_[np.c_[a.ravel(), c.ravel(), b.ravel()], np.c_[b.ravel(), c.ravel(), d.ravel()]]
    if not closed:
        p0, p1 = len(V), len(V) + 1
        V = np.r_[V, P[:1], P[-1:]]
        F = np.r_[F, np.c_[np.full(n_around, p0), ids[0], np.roll(ids[0], -1)],
                  np.c_[np.full(n_around, p1), np.roll(ids[-1], -1), ids[-1]]]
    # orient outward
    cen = V[F].mean(1); fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    near = cKDTree(P).query(cen)[1]
    if (np.einsum("ij,ij->i", fn, cen - P[near]) < 0).mean() > 0.5:
        F = F[:, [0, 2, 1]]
    return V, F


def ellipsoid(center, radii, n=96, axes=np.eye(3)):
    th = np.linspace(0, np.pi, n // 2 + 1)[1:-1]
    s_vals = -np.cos(th)
    def rad(S, T):
        return np.sqrt(np.maximum(1 - S ** 2, 0))
    V, F = revolve(s_vals, rad, np.zeros(3), [0, 1, 0], [0, 0, 1], n_theta=n)
    V[-2] = [0, -1, 0]; V[-1] = [0, 1, 0]
    V = V * np.asarray(radii, float)
    V = V @ np.asarray(axes, float) + np.asarray(center, float)
    return V, F


# ---------------------------------------------------------------- camera & painting

class Camera:
    """Orthographic view that took the picture: cam = R @ world; col = s*xc + ox; row = -s*yc + oy."""
    def __init__(self, R=np.eye(3), s=1.0, ox=0.0, oy=0.0):
        self.R, self.s, self.ox, self.oy = np.asarray(R, float), s, ox, oy

    def project(self, V):
        C = V @ self.R.T
        return self.s * C[:, 0] + self.ox, -self.s * C[:, 1] + self.oy, C[:, 2]

    def view_dir_world(self):
        return self.R.T @ np.array([0, 0, 1.0])   # direction from item toward the camera


def zbuffer(parts, cam, shape):
    zb = np.full(shape, -np.inf, np.float32)
    H, W = shape
    for p in parts:
        # sample triangles densely enough: vertices + triangle centres
        pts = np.r_[p.V, p.V[p.F].mean(1)]
        c, r, z = cam.project(pts)
        for dc in (0, 1):
            for dr in (0, 1):
                ci = np.clip(np.floor(c).astype(int) + dc, 0, W - 1)
                ri = np.clip(np.floor(r).astype(int) + dr, 0, H - 1)
                np.maximum.at(zb, (ri, ci), z.astype(np.float32))
    return zb


def visible(V, N, cam, zb, tol):
    c, r, z = cam.project(V)
    H, W = zb.shape
    ci = np.clip(np.round(c).astype(int), 0, W - 1); ri = np.clip(np.round(r).astype(int), 0, H - 1)
    nz = (N @ cam.R.T)[:, 2]
    inside = (c >= 0) & (c < W) & (r >= 0) & (r < H)
    return inside & (nz > 0.02) & (z >= zb[ri, ci] - tol), c, r


def clamp_region(c, r, region_idx):
    """Move source pixels to the nearest pixel of the part's own region in the picture."""
    if region_idx is None:
        return c, r
    H, W = region_idx[0].shape
    ci = np.clip(np.round(c).astype(int), 0, W - 1); ri = np.clip(np.round(r).astype(int), 0, H - 1)
    nr = region_idx[0][ri, ci]; nc = region_idx[1][ri, ci]
    moved = (nr != ri) | (nc != ci)
    return np.where(moved, nc, c), np.where(moved, nr, r)


def region_index(region):
    if region is None:
        return None
    return nd.distance_transform_edt(~region, return_distances=False, return_indices=True)


def paint(parts, cam, shape, tol=3.0, rot_steps=36, log=print):
    """Find, for every sculpt point, the picture pixel its colour and relief come from."""
    zb = zbuffer(parts, cam, shape)
    for p in parts:
        N = vertex_normals(p.V, p.F); p.N = N
        vis, c, r = visible(p.V, N, cam, zb, tol)
        sq = getattr(p, "squeeze", None)      # optional: where in the picture a point is painted
        if sq is not None:
            c, r, _ = cam.project(sq(p.V))
        sc, sr = c.copy(), r.copy()
        hid = ~vis
        if p.fill == "rot" and hid.any():
            O, A = p.axis
            A = normalize(np.asarray(A, float)); O = np.asarray(O, float)
            todo = np.nonzero(hid)[0]
            Vd = cam.view_dir_world(); Vd = normalize(Vd - A * (Vd @ A))
            Bd = np.cross(A, Vd)
            rel = p.V[todo] - O
            ax = rel @ A; u = rel @ Vd; w = rel @ Bd
            rad = np.hypot(u, w); phi = np.arctan2(w, u)        # 0 = facing the camera
            Nrel_u = N[todo] @ Vd; Nrel_w = N[todo] @ Bd; Na = N[todo] @ A
            nphi = np.arctan2(Nrel_w, Nrel_u); nrad = np.hypot(Nrel_u, Nrel_w)
            # mirror to the front first, then walk toward the centre until a seen point is found
            mphi = np.sign(phi) * (np.pi - np.abs(phi))
            found = np.zeros(len(todo), bool)
            for k in range(rot_steps + 1):
                f = k / rot_steps
                tphi = mphi * (1 - f)
                dphi = tphi - phi
                q = O + ax[:, None] * A + rad[:, None] * (np.cos(tphi)[:, None] * Vd + np.sin(tphi)[:, None] * Bd)
                qn_phi = nphi + dphi
                qn = Na[:, None] * A + nrad[:, None] * (np.cos(qn_phi)[:, None] * Vd + np.sin(qn_phi)[:, None] * Bd)
                v2, c2, r2 = visible(q, qn, cam, zb, tol)
                if sq is not None:
                    c2, r2, _ = cam.project(sq(q))
                take = v2 & ~found
                sc[todo[take]] = c2[take]; sr[todo[take]] = r2[take]; found |= take
                if found.all():
                    break
            left = todo[~found]
            hid = np.zeros(len(p.V), bool); hid[left] = True
        if p.fill == "map" and hid.any():
            q = p.mapfn(p.V[hid])
            c2, r2, _ = cam.project(q)
            sc[hid] = c2; sr[hid] = r2
            hid = np.zeros(len(p.V), bool)
        if p.fill in ("rot", "nearest") and hid.any() and vis.any():
            tree = cKDTree(p.V[vis])
            j = tree.query(p.V[hid])[1]
            sc[hid] = sc[vis][j]; sr[hid] = sr[vis][j]
        # 'through' keeps its own projection
        ri = region_index(p.region)
        sc, sr = clamp_region(sc, sr, ri)
        p.src = np.c_[sc, sr]
        p.vis = vis
        log(f"  painted {p.name}: {vis.mean()*100:.0f}% seen directly")
    return zb


def seam_smoother(p, jump=10.0, rings=4):
    """Where neighbouring sculpt points copy picture pixels far apart (a seam between copied
    stretches), return a function that blends values across it, a few points either side."""
    import scipy.sparse as sp
    E = np.r_[p.F[:, [0, 1]], p.F[:, [1, 2]], p.F[:, [2, 0]]]
    d = np.linalg.norm(p.src[E[:, 0]] - p.src[E[:, 1]], axis=1)
    hidden = ~p.vis
    seam = np.zeros(len(p.V), bool)
    bad = (d > jump) & (hidden[E[:, 0]] | hidden[E[:, 1]])
    seam[E[bad, 0]] = True; seam[E[bad, 1]] = True
    if not seam.any():
        return None
    n = len(p.V)
    A = sp.coo_matrix((np.ones(len(E) * 2), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), shape=(n, n)).tocsr()
    A.data[:] = 1
    zone = seam.copy()
    for _ in range(rings):
        zone = zone | (A @ zone.astype(np.float32) > 0)
    zone &= ~p.vis | seam
    deg = np.asarray(A.sum(1)).ravel(); deg[deg == 0] = 1
    Dinv = sp.diags(1 / deg)
    W = Dinv @ A
    def smooth(x, iters=6):
        x = x.copy()
        for _ in range(iters):
            y = W @ x
            x[zone] = 0.5 * x[zone] + 0.5 * y[zone]
        return x
    return smooth


def apply_relief(parts):
    for p in parts:
        p.smoother = seam_smoother(p) if p.fill in ("map", "rot") else None
        disp = np.zeros(len(p.V))
        for img, amp in p.relief:
            disp += amp * bilinear(img, p.src[:, 0], p.src[:, 1])
        if np.any(disp) and p.smoother is not None:
            disp = p.smoother(disp, 6)
        if np.any(disp):
            p.V = p.V + p.N * disp[:, None]
            p.N = vertex_normals(p.V, p.F)


def colours(parts, pic):
    for p in parts:
        p.C = bilinear(pic.astype(np.float32), p.src[:, 0], p.src[:, 1])
        if getattr(p, "smoother", None) is not None:
            p.C = p.smoother(p.C, 8)


def detail_map(pic, mask, s_small=1.0, s_big=5.0):
    """Light-and-dark lines of the picture as a relief map (about -1..1), zero off the item."""
    L = pic.astype(np.float32) @ np.array([0.3, 0.55, 0.15]) / 255
    d = nd.gaussian_filter(L, s_small) - nd.gaussian_filter(L, s_big)
    d = d / (np.percentile(np.abs(d[mask]), 98) + 1e-6)
    return np.clip(d, -1.5, 1.5) * mask


# ---------------------------------------------------------------- game model & bake

def simplify(V, F, target):
    import fast_simplification
    if len(F) <= target:
        return V, F
    v2, f2 = V.astype(np.float32), F.astype(np.int32)
    for _ in range(4):
        if len(f2) <= target * 1.08:
            break
        v2, f2 = fast_simplification.simplify(v2, f2, target_reduction=1 - target / len(f2))
    return v2.astype(np.float64), f2.astype(np.int64)


def build_game(parts, log=print):
    GV, GF, GL = [], [], []
    off = 0
    for li, p in enumerate(parts):
        if p.game is not None:
            _GAME[0] = True
            try:
                v, f = p.game()
            finally:
                _GAME[0] = False
            v, f = np.asarray(v, float), np.asarray(f, np.int64)
        else:
            v, f = simplify(p.V, p.F, p.budget)
        GV.append(v); GF.append(f + off); GL.append(np.full(len(f), li)); off += len(v)
        p.game_tris = len(f)
        log(f"  game {p.name}: {len(f)} triangles")
    return np.concatenate(GV), np.concatenate(GF), np.concatenate(GL)


def uv_layout(V, F, size=1024, padding=4):
    import xatlas
    atlas = xatlas.Atlas()
    atlas.add_mesh(V.astype(np.float32), F.astype(np.uint32))
    co = xatlas.ChartOptions(); co.max_iterations = 2
    po = xatlas.PackOptions(); po.resolution = size; po.padding = padding; po.bilinear = True
    po.bruteForce = False
    atlas.generate(co, po)
    vmap, idx, uv = atlas[0]
    return vmap.astype(np.int64), idx.astype(np.int64), uv.astype(np.float64)


def bake(parts, GV, GF, GL, size=1024, log=print, layout=None, raster=None):
    """Bake colour, normal and emissive maps from the painted sculpt onto the game mesh.
    layout = (vmap, idx, uv) of a ready-made texture layout; raster = which faces own their texture
    space (a mirrored face shares the texture of its twin, so only the twin is drawn)."""
    vmap, idx, uv = layout if layout is not None else uv_layout(GV, GF, size)
    # smooth normals on the un-split game mesh, then carried to the split vertices
    GN = vertex_normals(GV, GF)
    V2 = GV[vmap]; N2 = GN[vmap]; F2 = idx
    L2 = GL
    # rasterise triangle ids in uv space
    W = H = size
    px = uv[:, 0] * W; py = (1 - uv[:, 1]) * H
    idimg = Image.new("I", (W, H), -1)
    dr = ImageDraw.Draw(idimg)
    for t, (a, b, c) in enumerate(F2):
        if raster is not None and not raster[t]:
            continue
        dr.polygon([(px[a], py[a]), (px[b], py[b]), (px[c], py[c])], fill=int(t))
    tid = np.asarray(idimg, np.int64)
    # conservative growth by one texel so edges are covered
    cov = tid >= 0
    gi = nd.distance_transform_edt(~cov, return_distances=True, return_indices=True)
    grow = (gi[0] <= 1.5) & ~cov
    tid[grow] = tid[gi[1][0][grow], gi[1][1][grow]]
    cov = tid >= 0
    rr, cc = np.nonzero(cov)
    t = tid[rr, cc]
    tri = F2[t]
    x = cc + 0.5; y = rr + 0.5
    ax, ay = px[tri[:, 0]], py[tri[:, 0]]; bx, by = px[tri[:, 1]], py[tri[:, 1]]; cx, cy = px[tri[:, 2]], py[tri[:, 2]]
    den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    den = np.where(np.abs(den) < 1e-12, 1e-12, den)
    w0 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / den
    w1 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / den
    w0 = np.clip(w0, -0.5, 1.5); w1 = np.clip(w1, -0.5, 1.5); w2 = 1 - w0 - w1
    P = w0[:, None] * V2[tri[:, 0]] + w1[:, None] * V2[tri[:, 1]] + w2[:, None] * V2[tri[:, 2]]
    Nn = normalize(w0[:, None] * N2[tri[:, 0]] + w1[:, None] * N2[tri[:, 1]] + w2[:, None] * N2[tri[:, 2]])
    # per-face tangent frame from uv (v up)
    e1 = V2[F2[:, 1]] - V2[F2[:, 0]]; e2 = V2[F2[:, 2]] - V2[F2[:, 0]]
    d1 = uv[F2[:, 1]] - uv[F2[:, 0]]; d2 = uv[F2[:, 2]] - uv[F2[:, 0]]
    r = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    r = np.where(np.abs(r) < 1e-14, 1e-14, r)
    Tf = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / r[:, None]
    Bf = (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / r[:, None]
    T = Tf[t]; B = Bf[t]
    T = normalize(T - Nn * np.einsum("ij,ij->i", T, Nn)[:, None])
    B = normalize(B - Nn * np.einsum("ij,ij->i", B, Nn)[:, None])
    col = np.zeros((len(t), 3)); nrm = np.zeros((len(t), 3)); emi = np.zeros(len(t))
    lab = L2[t]
    for li, p in enumerate(parts):
        s = lab == li
        if not s.any():
            continue
        tree = cKDTree(p.V)
        d, j = tree.query(P[s], k=4)
        wgt = 1 / np.maximum(d, 1e-6); wgt /= wgt.sum(1, keepdims=True)
        col[s] = np.einsum("ij,ijk->ik", wgt, p.C[j])
        n = normalize(np.einsum("ij,ijk->ik", wgt, p.N[j]))
        nrm[s] = n
        if isinstance(p.emissive, np.ndarray):      # glow strength per sculpt point (0..1)
            emi[s] = np.einsum("ij,ij->i", wgt, p.emissive[j])
        else:
            emi[s] = 1.0 if p.emissive else 0.0
    tn = np.c_[np.einsum("ij,ij->i", nrm, T), np.einsum("ij,ij->i", nrm, B), np.einsum("ij,ij->i", nrm, Nn)]
    tn[:, 2] = np.maximum(tn[:, 2], 0.05); tn = normalize(tn)
    cimg = np.zeros((H, W, 3), np.float32); nimg = np.zeros((H, W, 3), np.float32); eimg = np.zeros((H, W), np.float32)
    cimg[rr, cc] = col; nimg[rr, cc] = tn * 0.5 + 0.5; eimg[rr, cc] = emi
    # pad islands outward so mip-maps never see black
    pi = nd.distance_transform_edt(~cov, return_distances=False, return_indices=True)
    cimg = cimg[pi[0], pi[1]]; nimg = nimg[pi[0], pi[1]]; eimg = eimg[pi[0], pi[1]]
    cimg = np.clip(cimg, 0, 255).astype(np.uint8)
    nimg = np.clip(nimg * 255, 0, 255).astype(np.uint8)
    emap = None
    if eimg.max() > 0:
        emap = np.clip(cimg.astype(np.float32) * eimg[..., None], 0, 255).astype(np.uint8)
    return dict(V=V2, N=N2, F=F2, uv=uv, color=cimg, normal=nimg, emissive=emap,
                coverage=cov.mean(), cover=cov, layout=(vmap, idx, uv))


# ---------------------------------------------------------------- GLB writer

def _jpeg(arr, q=90):
    b = io.BytesIO(); Image.fromarray(arr).save(b, "JPEG", quality=q, subsampling=0 if q >= 92 else 2); return b.getvalue()


def write_glb(path, g, name, rough=0.72, jpeg_q=(85, 80), normal_px=None, extras=None):
    import pygltflib as G
    V = g["V"].astype(np.float32); N = normalize(g["N"]).astype(np.float32)
    UV = np.c_[g["uv"][:, 0], 1 - g["uv"][:, 1]].astype(np.float32)
    I = g["F"].astype(np.uint32).ravel()
    blobs = []
    def add(b):
        off = sum(len(x) for x in blobs); pad = (-len(b)) % 4
        blobs.append(b + b"\0" * pad); return off, len(b)
    views, accs = [], []
    for arr, tgt, typ, ct in [(V, 34962, "VEC3", 5126), (N, 34962, "VEC3", 5126), (UV, 34962, "VEC2", 5126), (I, 34963, "SCALAR", 5125)]:
        off, ln = add(arr.tobytes())
        views.append(G.BufferView(buffer=0, byteOffset=off, byteLength=ln, target=tgt))
        acc = G.Accessor(bufferView=len(views) - 1, componentType=ct, count=len(arr) if arr.ndim > 1 else len(arr), type=typ)
        if typ == "VEC3" and len(accs) == 0:
            acc.min = V.min(0).tolist(); acc.max = V.max(0).tolist()
        accs.append(acc)
    images, textures = [], []
    def add_img(arr, q):
        off, ln = add(_jpeg(arr, q))
        views.append(G.BufferView(buffer=0, byteOffset=off, byteLength=ln))
        images.append(G.Image(bufferView=len(views) - 1, mimeType="image/jpeg"))
        textures.append(G.Texture(source=len(images) - 1, sampler=0))
        return len(textures) - 1
    nrm = g["normal"]
    if normal_px and normal_px < nrm.shape[0]:
        nrm = np.asarray(Image.fromarray(nrm).resize((normal_px, normal_px), Image.LANCZOS))
    tc = add_img(g["color"], jpeg_q[0]); tn = add_img(nrm, jpeg_q[1])
    mat = G.Material(name=name, pbrMetallicRoughness=G.PbrMetallicRoughness(
        baseColorTexture=G.TextureInfo(index=tc), metallicFactor=0.0, roughnessFactor=rough),
        normalTexture=G.NormalMaterialTexture(index=tn, scale=1.0), doubleSided=False)
    if g.get("emissive") is not None:
        te = add_img(g["emissive"], jpeg_q[0])
        mat.emissiveTexture = G.TextureInfo(index=te); mat.emissiveFactor = [1.0, 1.0, 1.0]
    prim = G.Primitive(attributes=G.Attributes(POSITION=0, NORMAL=1, TEXCOORD_0=2), indices=3, material=0)
    gl = G.GLTF2(scene=0, scenes=[G.Scene(nodes=[0])], nodes=[G.Node(mesh=0, name=name, extras=extras or {})],
                 meshes=[G.Mesh(primitives=[prim], name=name)], materials=[mat], accessors=accs,
                 bufferViews=views, buffers=[G.Buffer(byteLength=sum(len(x) for x in blobs))],
                 images=images, textures=textures,
                 samplers=[G.Sampler(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)],
                 asset=G.Asset(version="2.0", generator="Fishing-island fish_bake (from fantasy_weapons_01)"))
    gl.set_binary_blob(b"".join(blobs))
    gl.save_binary(path)
    return os.path.getsize(path)


def transform_game(g, M, t):
    """Apply rotation*scale M (3x3, det>0) and translation t to the game model."""
    g = dict(g)
    g["V"] = g["V"] @ M.T + t
    Ninv = np.linalg.inv(M).T
    g["N"] = normalize(g["N"] @ Ninv.T)
    return g


def lathe(rt, yt, nt, origin, axis=(0, 1, 0), ref=(0, 0, 1), n_theta=256, rmod=None):
    """Turn a profile curve round an axis. rt, yt: arrays (profile radius and height along it).
    rmod(i_profile_index_array, theta) -> extra radius (drips, lobes). Profile points with r=0
    become a single shared point (closed ends)."""
    A = normalize(np.asarray(axis, float)); U = np.asarray(ref, float)
    U = normalize(U - A * (U @ A)); Vv = np.cross(A, U)
    if _lin() < 1:
        n_theta = max(12, int(round(n_theta * _lin())))
    th = np.linspace(0, 2 * np.pi, n_theta, endpoint=False)
    I, T = np.meshgrid(np.arange(len(rt)), th, indexing="ij")
    r = rt[I] + (rmod(I, T) if rmod is not None else 0)
    r = np.where(rt[I] <= 0, 0, np.maximum(r, 0))
    P = (np.asarray(origin, float) + yt[I][..., None] * A
         + r[..., None] * (np.cos(T)[..., None] * U + np.sin(T)[..., None] * Vv))
    ns, nth = I.shape
    V = P.reshape(-1, 3)
    ids = np.arange(ns * nth).reshape(ns, nth)
    # weld the rings with r=0 into one point
    for k in np.nonzero(rt <= 0)[0]:
        ids[k] = ids[k, 0]
    a = ids[:-1]; b = np.roll(ids[:-1], -1, 1); c = ids[1:]; d = np.roll(ids[1:], -1, 1)
    F = np.r_[np.c_[a.ravel(), c.ravel(), b.ravel()], np.c_[b.ravel(), c.ravel(), d.ravel()]]
    F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    used = np.unique(F); remap = -np.ones(len(V), np.int64); remap[used] = np.arange(len(used))
    V = V[used]; F = remap[F]
    cen = V[F].mean(1); fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    o = np.asarray(origin, float)
    radial = cen - (o + ((cen - o) @ A)[:, None] * A)
    if (np.einsum("ij,ij->i", fn, radial) < 0).mean() > 0.5:
        F = F[:, [0, 2, 1]]
    return V, F


def write_glb_nodes(path, g, GL, title, groups, pivots=None, rough=0.72, jpeg_q=(85, 80), normal_px=None, extras=None,
                    node_extras=None):
    """Like write_glb, but the game model is split into named nodes (for live effects in three.js):
    groups = {"blade": [part indices], "hilt": [...], ...}. All nodes share one material and one
    texture atlas. pivots = {"charm": (x, y, z)}: that node's origin is moved to the point (its
    vertices are stored relative to it and the node is placed there), so it can swing round it.
    The nodes hang under one root node named after the item."""
    import pygltflib as G
    pivots = pivots or {}
    V = g["V"].astype(np.float32); N = normalize(g["N"]).astype(np.float32)
    UV = np.c_[g["uv"][:, 0], 1 - g["uv"][:, 1]].astype(np.float32)
    F = g["F"]; GL = np.asarray(GL)
    blobs = []
    def add(b):
        off = sum(len(x) for x in blobs); pad = (-len(b)) % 4
        blobs.append(b + b"\0" * pad); return off, len(b)
    views, accs, meshes, nodes = [], [], [], []
    def acc_for(arr, tgt, typ, ct, mm=False):
        off, ln = add(arr.tobytes())
        views.append(G.BufferView(buffer=0, byteOffset=off, byteLength=ln, target=tgt))
        a = G.Accessor(bufferView=len(views) - 1, componentType=ct, count=len(arr), type=typ)
        if mm:
            a.min = arr.min(0).tolist(); a.max = arr.max(0).tolist()
        accs.append(a); return len(accs) - 1
    for name, idx in groups.items():
        sel = np.isin(GL, idx)
        if not sel.any():
            continue
        f = F[sel]; used = np.unique(f); remap = -np.ones(len(V), np.int64); remap[used] = np.arange(len(used))
        piv = np.asarray(pivots.get(name, (0, 0, 0)), np.float32)
        v = V[used] - piv
        a0 = acc_for(np.ascontiguousarray(v), 34962, "VEC3", 5126, mm=True)
        a1 = acc_for(np.ascontiguousarray(N[used]), 34962, "VEC3", 5126)
        a2 = acc_for(np.ascontiguousarray(UV[used]), 34962, "VEC2", 5126)
        a3 = acc_for(remap[f].astype(np.uint32).ravel(), 34963, "SCALAR", 5125)
        meshes.append(G.Mesh(name=name, primitives=[G.Primitive(attributes=G.Attributes(POSITION=a0, NORMAL=a1, TEXCOORD_0=a2),
                                                               indices=a3, material=0)]))
        nd_ = G.Node(mesh=len(meshes) - 1, name=name, extras=(node_extras or {}).get(name, {}))
        if name in pivots:
            nd_.translation = [float(x) for x in piv]
        nodes.append(nd_)
    images, textures = [], []
    def add_img(arr, q):
        off, ln = add(_jpeg(arr, q))
        views.append(G.BufferView(buffer=0, byteOffset=off, byteLength=ln))
        images.append(G.Image(bufferView=len(views) - 1, mimeType="image/jpeg"))
        textures.append(G.Texture(source=len(images) - 1, sampler=0))
        return len(textures) - 1
    nrm = g["normal"]
    if normal_px and normal_px < nrm.shape[0]:
        nrm = np.asarray(Image.fromarray(nrm).resize((normal_px, normal_px), Image.LANCZOS))
    tc = add_img(g["color"], jpeg_q[0]); tn = add_img(nrm, jpeg_q[1])
    mat = G.Material(name=title, pbrMetallicRoughness=G.PbrMetallicRoughness(
        baseColorTexture=G.TextureInfo(index=tc), metallicFactor=0.0, roughnessFactor=rough),
        normalTexture=G.NormalMaterialTexture(index=tn, scale=1.0), doubleSided=False)
    if g.get("emissive") is not None:
        te = add_img(g["emissive"], jpeg_q[0])
        mat.emissiveTexture = G.TextureInfo(index=te); mat.emissiveFactor = [1.0, 1.0, 1.0]
    root = G.Node(name=title, children=list(range(1, len(nodes) + 1)), extras=extras or {})
    gl = G.GLTF2(scene=0, scenes=[G.Scene(nodes=[0])], nodes=[root] + nodes,
                 meshes=meshes, materials=[mat], accessors=accs,
                 bufferViews=views, buffers=[G.Buffer(byteLength=sum(len(x) for x in blobs))],
                 images=images, textures=textures,
                 samplers=[G.Sampler(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)],
                 asset=G.Asset(version="2.0", generator="Fishing-island fish_bake (from fantasy_weapons_01)"))
    gl.set_binary_blob(b"".join(blobs))
    gl.save_binary(path)
    return os.path.getsize(path)


def glb_world_positions(path):
    """All vertex positions of a GLB written by write_glb or write_glb_nodes, in the item's own
    frame (node translations added), as {node name: (N,3) array}."""
    import pygltflib
    g = pygltflib.GLTF2().load(path); blob = g.binary_blob(); out = {}
    for nd_ in g.nodes:
        if nd_.mesh is None:
            continue
        acc = g.accessors[g.meshes[nd_.mesh].primitives[0].attributes.POSITION]
        bv = g.bufferViews[acc.bufferView]
        P = np.frombuffer(blob[bv.byteOffset:bv.byteOffset + bv.byteLength], np.float32).reshape(-1, 3).astype(np.float64)
        out[nd_.name] = P + np.asarray(nd_.translation or [0, 0, 0], float)
    return out
