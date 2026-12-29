"""
The laptop edition's hands and arms (bake.py --laptop calls build() here): bare finger ends with real nails, black
fingerless gloves with a grey suede back, and the olive sleeves of a cotton jacket. Seen at 40 cm through his own eyes.

All of it is modelled in code on the same body and the same joints as the usual man, so every pose still fits:
  fingers  each finger end is a fine grid laid on the body's own finger, shaped like a working man's, and painted by
           what is where (nail, knuckle creases, blood in the finger ends); the nails are plates of their own
  gloves   the body's hand made finer and a little larger, cut off at the finger joints with a turned hem; which piece
           of cloth a point belongs to is worked out from where it is on the hand, and the seams run between the pieces
  sleeves  a tube of cloth let fall round the arm (a small cloth simulation), so its folds are real ones
Pictures are worked out per point of the picture from the place on the hand it shows, never copied from anywhere.
Everything is made for his left side and mirrored, except the sleeves, which fall differently on each side.
"""
import io, os
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage
from scipy.spatial import cKDTree


DRAFT = 4 if os.environ.get('DRAFT') else 1  # (small pictures, for a quick look at the shapes)


def unit(a): return a / np.maximum(1e-12, np.linalg.norm(a, axis=-1, keepdims=True))
def step(a, b, x):
    k = np.clip((x - a) / (b - a), 0, 1)
    return k * k * (3 - 2 * k)
def bump(x, w): return np.exp(-(x / w) ** 2)


# ---- finer meshes ----------------------------------------------------------------------------------------------------
def finer(P, A, F, UV, FU):
    """One step of Catmull-Clark: points, what they carry, faces of four, and the picture's own points (kept in line)."""
    n = len(P)
    X = np.concatenate([P, A], 1)
    e = np.stack([F, np.roll(F, -1, 1)], 2).reshape(-1, 2)
    es = np.sort(e, 1)
    E, inv, cnt = np.unique(es, axis=0, return_inverse=True, return_counts=True)
    inv = inv.reshape(-1, 4)
    fp = X[F].mean(1)
    ef = np.zeros((len(E), X.shape[1])); np.add.at(ef, inv.ravel(), np.repeat(fp, 4, 0))
    mid = X[E].mean(1)
    rim = cnt == 1
    ep = np.where(rim[:, None], mid, (X[E].sum(1) + ef) / 4)
    val = np.zeros(n); np.add.at(val, F.ravel(), 1)
    Q = np.zeros_like(X); np.add.at(Q, F.ravel(), np.repeat(fp, 4, 0)); Q /= np.maximum(1, val)[:, None]
    ne = np.zeros(n); R = np.zeros_like(X)
    for k in (0, 1): np.add.at(ne, E[:, k], 1); np.add.at(R, E[:, k], mid)
    R /= np.maximum(1, ne)[:, None]
    v = (Q + 2 * R + (ne[:, None] - 3) * X) / np.maximum(1, ne)[:, None]
    onrim = np.zeros(n, bool); onrim[E[rim].ravel()] = True
    rs = np.zeros_like(X); rc = np.zeros(n)
    for a, b in ((0, 1), (1, 0)): np.add.at(rs, E[rim][:, a], X[E[rim][:, b]]); np.add.at(rc, E[rim][:, a], 1)
    v[onrim] = X[onrim] * 0.75 + rs[onrim] / rc[onrim][:, None] * 0.25
    NX = np.concatenate([v, ep, fp])
    ei, fi = inv + n, np.arange(len(F))[:, None] + n + len(E)
    NF = np.concatenate([np.stack([F[:, i], ei[:, i], fi[:, 0], ei[:, i - 1]], 1) for i in range(4)])
    ue = np.sort(np.stack([FU, np.roll(FU, -1, 1)], 2).reshape(-1, 2), 1)
    UE, ui = np.unique(ue, axis=0, return_inverse=True)
    ui = ui.reshape(-1, 4) + len(UV)
    uf = np.arange(len(F))[:, None] + len(UV) + len(UE)
    NU = np.concatenate([UV, UV[UE].mean(1), UV[FU].mean(1)])
    NFU = np.concatenate([np.stack([FU[:, i], ui[:, i], uf[:, 0], ui[:, i - 1]], 1) for i in range(4)])
    return NX[:, :3], NX[:, 3:], NF, NU, NFU


def normals(P, T):
    n = np.zeros_like(P)
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    for i in range(3): np.add.at(n, T[:, i], fn)
    return unit(n)


def smooth_over(E, x, n, k=0.5):
    """Even out values over a mesh's edges."""
    c = np.zeros(len(x))
    for a, b in ((0, 1), (1, 0)): np.add.at(c, E[:, a], 1)
    for _ in range(n):
        s = np.zeros_like(x)
        for a, b in ((0, 1), (1, 0)): np.add.at(s, E[:, a], x[E[:, b]])
        x = x * (1 - k) + k * (s.T / np.maximum(1, c)).T
    return x


def edges(T): return np.unique(np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1), axis=0)


def cut(T, X, g):
    """Keep the part of a triangle mesh where g > 0, cut cleanly along g = 0. X is what the points carry (rows)."""
    inside = g > 0
    c = inside[T].sum(1)
    out = [T[c == 3]]
    new, at = [], {}
    def between(a, b):
        k = (min(a, b), max(a, b))
        if k not in at:
            t = g[a] / (g[a] - g[b]); at[k] = len(X) + len(new); new.append(X[a] * (1 - t) + X[b] * t)
        return at[k]
    more = []
    for t in T[(c == 1) | (c == 2)]:
        i = [q for q in range(3) if inside[t[q]]]
        if len(i) == 1:
            a, b, d = t[i[0]], t[(i[0] + 1) % 3], t[(i[0] + 2) % 3]
            more.append((a, between(a, b), between(a, d)))
        else:
            o = ({0, 1, 2} - set(i)).pop()
            d, a, b = t[o], t[(o + 1) % 3], t[(o + 2) % 3]
            p, q = between(a, d), between(b, d)
            more += [(a, b, q), (a, q, p)]
    X = np.concatenate([X, np.array(new).reshape(-1, X.shape[1])])
    T = np.concatenate(out + [np.array(more, int).reshape(-1, 3)])
    ok = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])
    return tidy(T[ok], X)


def tidy(T, X):
    u, inv = np.unique(T, return_inverse=True)
    return inv.reshape(-1, 3), X[u]


def rims(T, P):
    """The open edges of a mesh, as closed loops of points (joined where two points are at the same place)."""
    key = {}
    same = np.array([key.setdefault(tuple(k), i) for i, k in enumerate(np.round(P * 2e6).astype(int).tolist())])
    d = {}
    for a, b, c in same[T]:
        for e in ((a, b), (b, c), (c, a)): d[e] = d.get(e, 0) + 1
    nxt = {a: b for a, b in d if (b, a) not in d and a != b}
    loops = []
    while nxt:
        a = next(iter(nxt)); lp = []
        while a in nxt: lp.append(a); a = nxt.pop(a)
        loops.append(lp)
    return loops


# ---- noise -----------------------------------------------------------------------------------------------------------
def _h(i, seed):
    i = (i[..., 0] * 73856093 ^ i[..., 1] * 19349663 ^ i[..., 2] * 83492791 ^ seed * 2654435761) & 0xffffffff
    i = ((i ^ (i >> 15)) * 2246822519) & 0xffffffff
    i = ((i ^ (i >> 13)) * 3266489917) & 0xffffffff
    return ((i ^ (i >> 16)) & 0xffffff) / 0xffffff


def noise(p, size, seed=0):
    """Smooth 3D noise, about -1 to 1, with lumps of this size (metres; one number or one per direction)."""
    q = p / np.asarray(size)
    i = np.floor(q).astype(np.int64); f = q - i
    f = (f * f * (3 - 2 * f)).astype(np.float32)
    v = 0
    for x in (0, 1):
        for y in (0, 1):
            for z in (0, 1):
                k = np.abs(1 - x - f[..., 0]) * np.abs(1 - y - f[..., 1]) * np.abs(1 - z - f[..., 2])
                v = v + k * _h(i + np.array([x, y, z]), seed).astype(np.float32)
    return v * 2 - 1


def cells(p, size, seed=0):
    """Distance to the nearest and the next nearest of scattered dots (in sizes): the grain of leather, pores."""
    q = p / size
    i = np.floor(q).astype(np.int64); f = q - i
    a = np.full(p.shape[:-1], 9.0, np.float32); b = a.copy()
    for x in (-1, 0, 1):
        for y in (-1, 0, 1):
            for z in (-1, 0, 1):
                o = np.array([x, y, z]); c = i + o
                d = np.sqrt(sum((o[k] + 0.15 + 0.7 * _h(c, seed + 11 * k) - f[..., k]) ** 2 for k in range(3))).astype(np.float32)
                b = np.where(d < a, a, np.minimum(b, d)); a = np.minimum(a, d)
    return a, b


# ---- pictures --------------------------------------------------------------------------------------------------------
class Sheet:
    """A picture's points, each knowing the place on the model it shows and whatever else the model's points carry."""
    def __init__(self, W, H, T, uv, X):
        self.W, self.H = W, H
        self.X = np.zeros((H, W, X.shape[1]), np.float32)
        self.on = np.zeros((H, W), bool)
        twice = 0
        px = uv * [W, H] - 0.5
        for t in T:
            a, b, c = px[t]
            d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
            if abs(d) < 1e-9: continue
            x0, x1 = max(0, int(np.floor(min(a[0], b[0], c[0])))), min(W - 1, int(np.ceil(max(a[0], b[0], c[0]))))
            y0, y1 = max(0, int(np.floor(min(a[1], b[1], c[1])))), min(H - 1, int(np.ceil(max(a[1], b[1], c[1]))))
            x, y = np.arange(x0, x1 + 1)[None], np.arange(y0, y1 + 1)[:, None]
            k1 = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / d
            k2 = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / d
            k0 = 1 - k1 - k2
            m = (k0 >= -0.001) & (k1 >= -0.001) & (k2 >= -0.001)
            if not m.any(): continue
            r = k0[..., None] * X[t[0]] + k1[..., None] * X[t[1]] + k2[..., None] * X[t[2]]
            in_ = (k0 > 0.02) & (k1 > 0.02) & (k2 > 0.02)
            twice += (self.on[y0:y1 + 1, x0:x1 + 1] & in_).sum()
            self.X[y0:y1 + 1, x0:x1 + 1][m] = r[m]
            self.on[y0:y1 + 1, x0:x1 + 1] |= m
        print('picture', W, 'x', H, 'used', round(float(self.on.mean()), 2), 'used twice', int(twice))
        # (a margin round every piece, so its edge never shows the empty part)
        d, self.near = ndimage.distance_transform_edt(~self.on, return_indices=True)
        self.margin = d
        self.metric()

    def metric(self):
        P = self.X[..., :3]
        ok = self.on
        def slope(a, ax):
            f, b = np.roll(a, -1, ax), np.roll(a, 1, ax)
            of, ob = np.roll(ok, -1, ax) & ok, np.roll(ok, 1, ax) & ok
            of, ob = of[..., None], ob[..., None]
            return np.where(of & ob, (f - b) / 2, np.where(of, f - a, np.where(ob, a - b, 0)))
        self.slope = slope
        self.Pu, self.Pv = slope(P, 1), slope(P, 0)
        E, F, G = (self.Pu ** 2).sum(-1), (self.Pu * self.Pv).sum(-1), (self.Pv ** 2).sum(-1)
        det = np.maximum(E * G - F * F, 1e-20)
        self.E, self.F, self.G, self.det = E, F, G, det
        self.gmax = np.sqrt(np.maximum(E, G) / det)
        self.texel = np.sqrt(np.sqrt(det))  # metres to a point of the picture

    def steep(self, g):
        """How fast a value changes over the surface (per metre)."""
        a, b = self.slope(g[..., None], 1)[..., 0], self.slope(g[..., None], 0)[..., 0]
        return np.sqrt(np.maximum(0, (self.G * a * a - 2 * self.F * a * b + self.E * b * b) / self.det))

    def spread(self, a):
        return a[self.near[0], self.near[1]]

    def relief(self, h):
        """The normal picture of a height (metres)."""
        a, b = self.slope(h[..., None], 1)[..., 0], self.slope(h[..., None], 0)[..., 0]
        n = np.stack([-a * self.gmax, b * self.gmax, np.ones_like(h)], -1)
        n[..., :2] = np.clip(n[..., :2], -2.2, 2.2)
        return self.spread(unit(n)) * 0.5 + 0.5

    def blur(self, a, s):
        w = ndimage.gaussian_filter(self.on.astype(np.float32), s)
        return ndimage.gaussian_filter(np.where(self.on, a, 0).astype(np.float32), s) / np.maximum(1e-4, w)


def webp(a, q, size=None):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype('u1'))
    if size: im = im.resize(size, Image.LANCZOS)
    b = io.BytesIO(); im.save(b, 'WEBP', quality=q, method=6); return b.getvalue()


# ---- what the hand is made of ----------------------------------------------------------------------------------------
THUMB, INDEX, MIDDLE, RING, LITTLE = 1, 2, 3, 4, 5
# how far past the joint the glove's finger ends (metres), how much thicker than the body's his fingers are, and nails:
# half as wide, long, where the root of the nail is before the finger's end
HEM = {1: -0.007, 2: 0.0035, 3: 0.004, 4: 0.004, 5: 0.0035}
FAT = {1: 1.10, 2: 1.13, 3: 1.12, 4: 1.12, 5: 1.12}
NAIL = {1: (0.0069, 0.0142), 2: (0.0060, 0.0122), 3: (0.0063, 0.0128), 4: (0.0059, 0.0120), 5: (0.0048, 0.0098)}


class Hand:
    """His left hand as the body has it, made finer, with the lines of its bones."""
    def __init__(self, c):
        self.c = c
        W, slot, keep, F, FU = c['W'], c['slot'], c['keep'], c['F'], c['FU']
        self.P0 = c['P']
        self.J = J = lambda n: c['H'][slot[n + '.L']]
        self.wrist, self.elbow = J('wrist'), J('lowerarm01')
        self.along = unit(self.wrist - self.elbow)
        up = (self.P0 - self.wrist) @ self.along
        arm = W[:, c['ARM']].sum(1)
        ok = ((arm[F] > 0.5) & (up[F] > -0.16)).all(1)
        F, FU = F[ok], FU[ok]
        u, inv = np.unique(F, return_inverse=True); F = inv.reshape(-1, 4)
        uu, inv = np.unique(FU, return_inverse=True); FU = inv.reshape(-1, 4)
        P, A, UV = self.P0[u], W[u].astype(np.float64), c['UV'][uu]
        self.l0 = (P, A, F, UV, FU)
        l1 = finer(*self.l0)
        self.l1, self.l2 = l1, finer(*l1)
        self.P, self.A, self.F2, self.UV2, self.FU2 = self.l2
        # (the hand's own four bones never move apart from it: counted as one, no point hangs on more than four joints)
        w0 = slot['wrist.L']
        for i in range(1, 5):
            j = slot[f'metacarpal{i}.L']; self.A[:, w0] += self.A[:, j]; self.A[:, j] = 0
        self.T2 = np.concatenate([self.F2[:, [0, 1, 2]], self.F2[:, [0, 2, 3]]])
        self.N = normals(self.P, self.T2)
        self.A = np.maximum(0, smooth_over(edges(self.T2), self.A, 6)); self.A /= self.A.sum(1)[:, None]
        self.l2 = (self.P, self.A, self.F2, self.UV2, self.FU2)
        # the hand's own directions: along it, out of the palm, across it toward the thumb
        k2, k3, k5 = J('finger2-1'), J('finger3-1'), J('finger5-1')
        self.ex = unit(k3 - self.wrist)
        self.ez = -unit(np.cross(k2 - self.wrist, k5 - self.wrist))
        self.ey = np.cross(self.ez, self.ex)
        if self.ey @ (k2 - k5) < 0: self.ey = -self.ey
        self.ez = unit(self.ez - self.ex * (self.ez @ self.ex))
        self.fing = {f: Finger(self, f) for f in range(1, 6)}

    def own(self, A, f, first=1):
        return A[:, [self.c['slot'][f'finger{f}-{j}.L'] for j in range(first, 4)]].sum(1)


class Finger:
    """One finger's line of bones, and the way round it: 0 on its back, turning toward the thumb's side."""
    def __init__(self, h, f):
        self.f = f
        a, b, c = (h.J(f'finger{f}-{j}') for j in (1, 2, 3))
        d = unit(c - b) * 0.4 + unit(h.c['Tl'][h.c['slot'][f'finger{f}-3.L']] - c) * 0.6
        own = h.own(h.A, f, 2) > 0.7
        q = h.P[own]
        d = unit(d)
        far = ((q - c) @ d).max()
        self.pts = np.array([a, b, c, c + d * far])
        self.len = np.linalg.norm(np.diff(self.pts, axis=0), axis=1)
        self.at = np.concatenate([[0], np.cumsum(self.len)])  # distance along to each joint, and the end
        ax = unit(np.diff(self.pts, axis=0))
        side = unit(np.cross(ax[1], h.ez))  # the line it bends about
        if side @ h.ey < 0: side = -side
        if f == THUMB:
            # (the thumb faces another way: its nail lies where the body's own thumb nail does: away from the palm's middle)
            back = unit(-h.ez * 0.35 + h.ey * 0.9)
            back = unit(back - ax[2] * (back @ ax[2])); side = unit(np.cross(back, ax[2]))
            if side @ h.ez > 0: side = -side
            self.backdir = back
        else: self.backdir = -h.ez
        self.side, self.ax = side, ax

    def frame(self, s):
        """The middle line at a distance along: where, which way it goes, its back, its side."""
        s = np.asarray(s, float)
        i = np.clip(np.searchsorted(self.at, s) - 1, 0, 2)
        p = self.pts[i] + self.ax[i] * (s - self.at[i])[:, None]
        # (the way it goes turns gently at a joint)
        x = np.zeros_like(p)
        for k in (1, 2):
            t = step(-0.008, 0.008, s - self.at[k])[:, None]
            x = np.where((i == k - 1)[:, None] | (i == k)[:, None], self.ax[k - 1] * (1 - t) + self.ax[k] * t, x)
        x = unit(x)
        z = unit(self.side - x * (x @ self.side)[:, None])
        y = np.cross(z, x)
        if (y @ self.backdir).mean() < 0: y = -y
        return p, x, y, z

    def where(self, p):
        """Of points in space: how far along the finger, how far from its middle line, and the way round (radians)."""
        best = None
        for i in range(3):
            t = (p - self.pts[i]) @ self.ax[i]
            lo, hi = (-9 if i == 0 else 0), (9 if i == 2 else self.len[i])
            q = self.pts[i] + self.ax[i] * np.clip(t, lo, hi)[:, None]
            d = np.linalg.norm(p - q, axis=1)
            s = self.at[i] + np.clip(t, lo, hi)
            if best is None: best = [d, s]
            else:
                m = d < best[0]; best = [np.where(m, d, best[0]), np.where(m, s, best[1])]
        c, x, y, z = self.frame(best[1])
        return best[1], best[0], np.arctan2(((p - c) * z).sum(1), ((p - c) * y).sum(1))


def hit(o, d, tri):
    """How far out from points `o` along `d` the skin is (the last triangle met)."""
    a, e1, e2 = tri[:, 0], tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]
    out = np.zeros(len(o))
    for i in range(0, len(o), 64):
        O, D = o[i:i + 64, None], d[i:i + 64, None]
        q = np.cross(D, e2[None]); det = (e1[None] * q).sum(-1)
        det = np.where(abs(det) < 1e-16, 1e-16, det)
        s = O - a[None]; u = (s * q).sum(-1) / det
        r = np.cross(s, e1[None]); v = (D * r).sum(-1) / det
        t = (e2[None] * r).sum(-1) / det
        ok = (u > -1e-4) & (v > -1e-4) & (u + v < 1.0001) & (t > 0)
        out[i:i + 64] = np.where(ok, t, 0).max(1)
    return out


# ---- the bare finger ends --------------------------------------------------------------------------------------------
AROUND, ROWS, CAP = 32, 16, 10


def finger_ends(h):
    """Fine grids for the finger ends and their nails, with their places in one picture, and what the painter must know."""
    W, H, PX = 2048 // DRAFT, 1024 // DRAFT, 8200.0 / DRAFT  # the picture, and its points to a metre
    pos, idx, uv, info, wt = [], [], [], [], []
    count = 0
    tree = cKDTree(h.P)
    for col, f in enumerate((THUMB, INDEX, MIDDLE, RING, LITTLE)):
        g = h.fing[f]
        own = h.own(h.A, f, 1 if f == THUMB else 1) > 0.5
        T = h.T2[own[h.T2].all(1)]
        tri = h.P[T]
        joint = 2 if f == THUMB else 1
        start = g.at[joint] + HEM[f] - 0.0095
        end = g.at[3]
        # the rounded end is measured out from a middle point a little before the finger's end
        mid = end - 0.0082
        s = np.linspace(start, mid, ROWS)
        th = np.linspace(-np.pi / 2, 1.5 * np.pi, AROUND + 1)[:-1]
        c, x, y, z = g.frame(s)
        O = np.repeat(c[:, None], AROUND, 1)
        D = y[:, None] * np.cos(th)[None, :, None] + z[:, None] * np.sin(th)[None, :, None]
        a = np.linspace(0, np.pi / 2, CAP + 1)[1:]
        D2 = (y[-1] * np.cos(th)[:, None] + z[-1] * np.sin(th)[:, None])[None] * np.cos(a)[:, None, None] + x[-1] * np.sin(a)[:, None, None]
        O = np.concatenate([O, np.broadcast_to(c[-1], D2.shape)]); D = np.concatenate([D, D2])
        r = hit(O.reshape(-1, 3), D.reshape(-1, 3), tri).reshape(ROWS + CAP, AROUND)
        r[-1] = r[-1].mean()
        bad = r <= 0
        if bad.any(): r[bad] = np.median(r)
        # the body's own nails and edges are evened out
        rs = ndimage.gaussian_filter(r, (1.2, 1.3), mode=('nearest', 'wrap'))
        for _ in range(2): rs = ndimage.gaussian_filter(rs, (0.8, 1.0), mode=('nearest', 'wrap'))
        rs[-1] = rs[-1].mean()
        r = rs
        # how far along each point is, and the shape of a working man's finger: thicker at the joint, full at the pulp
        P = O + D * r[..., None]
        sa = np.concatenate([s, mid + np.sin(a) * r[ROWS:, :].mean(1)])[:, None]
        back = np.cos(th)[None]
        dip = g.at[2]
        k = FAT[f] * np.ones_like(r)
        if f != THUMB: k += 0.045 * bump(sa - dip, 0.006) * (0.6 + 0.4 * np.abs(np.sin(th))[None])
        k += 0.05 * bump(sa - (end - 0.0105), 0.007) * np.clip(-back, 0, 1)       # the pulp
        k -= 0.03 * bump(sa - (dip + end - 0.010) / 2, 0.005) * np.clip(-back, 0, 1)
        k -= 0.035 * step(end - 0.016, end - 0.004, sa) * np.clip(back, 0, 1) ** 2   # flatter under the nail
        r = r * k
        P = O + D * r[..., None]
        # the nail's bed: the finger's back there as one smooth curve
        F0 = g.frame(np.array([end - 0.010])); o, ex, ey, ez = (q[0] for q in F0)
        L = lambda p: np.stack([(p - o) @ ex, (p - o) @ ey, (p - o) @ ez], -1)
        hw, nl = NAIL[f]
        edge = L(P[-1, 0])[0]
        tipx = edge - (0.0004 if f != THUMB else 0.0012)
        root = tipx - nl
        q = L(P).reshape(-1, 3)
        m = (q[:, 1] > 0) & (np.abs(q[:, 2]) < hw * 1.05) & (q[:, 0] > root - 0.003) & (q[:, 0] < tipx - 0.004)
        basis = lambda x, z: np.stack([np.ones_like(x), x * 1e2, z ** 2 * 1e4, x ** 2 * 1e4, x * z ** 2 * 1e6], -1)
        co = np.linalg.lstsq(basis(q[m, 0], q[m, 2]), q[m, 1], rcond=None)[0]
        co[3] = min(co[3], -0.0004)
        bed = lambda x, z: basis(x, z) @ co
        def outline(a, b):
            """The nail's shape: a from side to side (-1 to 1), b from its root to its free end (0 to 1)."""
            w = hw * (0.90 + 0.13 * np.sin(np.pi * np.clip(b * 0.8 + 0.1, 0, 1)) - 0.10 * step(0.75, 1.0, b) * np.abs(a) ** 3)
            return root + nl * b + (1 - b) ** 2 * a ** 2 * 0.0042 - b ** 3 * (0.62 * a ** 2 + 0.38 * a ** 4) * 0.0046, a * w
        # what is under the nail lies just below it, and the skin stands up in a low fold round it
        q = L(P)
        na = q[..., 2] / hw
        nb = (q[..., 0] - root - (na ** 2) * 0.0042 * np.clip(1 - (q[..., 0] - root) / nl, 0, 1) ** 2) / nl
        inn = np.minimum(np.minimum((1 - np.abs(na)) * hw, nb * nl), (1.45 - nb) * nl)  # metres inside the nail's edge
        inn = inn - 0.004 * step(0.0035, 0.0, q[..., 1])
        # (the finger's end drops away below the free end of the nail)
        want = bed(np.clip(q[..., 0], root - 0.002, tipx), np.clip(q[..., 2], -hw * 1.1, hw * 1.1)) - 0.00050 - 0.0002 * step(0.8, 1.05, nb)
        under = step(-0.0006, 0.0010, inn) * (q[..., 1] > 0.002)
        q[..., 1] = q[..., 1] * (1 - under) + np.minimum(want, q[..., 1] + 0.0006) * under
        fold = bump(inn + 0.0011, 0.0011) * step(0.95, 0.45, nb) * step(-0.05, 0.3, back)
        q[..., 1] += fold * 0.00045
        P = o + q[..., [0]] * ex + q[..., [1]] * ey + q[..., [2]] * ez
        nrow = ROWS + CAP
        # its place in the picture: back and front halves, each unrolled so nothing is stretched
        mer = np.concatenate([np.zeros((1, AROUND)), np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2), 0)]).mean(1)
        fromend = mer[-1] - mer
        rad = np.linalg.norm(P - P.mean(1, keepdims=True), axis=2).mean(1)
        rad[-1] = 0
        for half in (0, 1):
            j = np.arange(AROUND // 2 + 1) + half * (AROUND // 2)
            ang = th[0] + j * 2 * np.pi / AROUND
            G = P[:, j % AROUND]
            turn = ang - (0 if half == 0 else np.pi)
            cx = (col + 0.34) * W / 5
            cy = 8 / DRAFT + half * H / 2
            U = np.stack([cx + turn[None] * rad[:, None] * PX, np.broadcast_to((cy + fromend * PX)[:, None], (nrow, len(j)))], -1) / [W, H]
            n = len(j)
            ids = count + np.arange(nrow * n).reshape(nrow, n)
            quad = np.stack([ids[:-1, :-1], ids[:-1, 1:], ids[1:, 1:], ids[1:, :-1]], -1).reshape(-1, 4)
            t = np.concatenate([quad[:, [0, 2, 1]], quad[:, [0, 3, 2]]])
            if (normals(G.reshape(-1, 3), t - count) * (G - c[0]).reshape(-1, 3)).sum(1)[:n * 8].mean() < 0: t = t[:, [0, 2, 1]]
            pos.append(G.reshape(-1, 3)); uv.append(U.reshape(-1, 2)); idx.append(t)
            local = L(G).reshape(-1, 3)
            sg = np.broadcast_to(sa, r.shape)[:, j % AROUND].reshape(-1)
            info.append(np.stack([np.full(len(local), f), sg - dip, np.broadcast_to(ang[None], (nrow, n)).reshape(-1), local[:, 0] - root, local[:, 1], local[:, 2], end - sg, np.zeros(len(local)), sg - g.at[1], inn[:, j % AROUND].reshape(-1)], 1))
            count += nrow * n
            wt.append((O + D * (r / k)[..., None])[:, j % AROUND].reshape(-1, 3))
        # the nail: a thin curved plate, its sides and root going in under the skin, its free end with a thickness
        NA, NB = 10, 9
        aa, bb = np.meshgrid(np.linspace(-1, 1, NA + 1), np.concatenate([np.linspace(0, 1, NB), [1.0, 1.0]]))
        xx, zz = outline(aa, bb)
        yy = bed(xx, zz) + 0.00022 - 0.00080 * np.abs(aa) ** 6 - 0.0007 * np.clip(1 - bb / 0.12, 0, 1) ** 2
        yy += 0.00008 * bb ** 2
        yy[NB] -= 0.00045; xx[NB] -= 0.00005
        yy[NB + 1] -= 0.0011; xx[NB + 1] -= 0.0011
        G = o + xx[..., None] * ex + yy[..., None] * ey + zz[..., None] * ez
        ids = count + np.arange(G.shape[0] * G.shape[1]).reshape(G.shape[:2])
        quad = np.stack([ids[:-1, :-1], ids[:-1, 1:], ids[1:, 1:], ids[1:, :-1]], -1).reshape(-1, 4)
        cx, cy = (col + 0.82) * W / 5, 40 / DRAFT
        arc = zz / np.cos(np.clip(np.abs(zz) / hw * 0.6, 0, 1))
        U = np.stack([cx + arc * 9500 / DRAFT, cy + (np.clip(bb, 0, 1) * nl + np.array([0] * NB + [0.0005, 0.0016])[:, None]) * 9500 / DRAFT], -1) / [W, H]
        t = np.concatenate([quad[:, [0, 1, 2]], quad[:, [0, 2, 3]]])
        nn = normals(G.reshape(-1, 3), t - count)
        if (nn @ ey).mean() < 0: t = t[:, [0, 2, 1]]
        pos.append(G.reshape(-1, 3)); uv.append(U.reshape(-1, 2)); idx.append(t)
        z0 = np.zeros(G.shape[0] * G.shape[1])
        info.append(np.stack([z0 + f, z0, z0, (bb * nl).reshape(-1), aa.reshape(-1), zz.reshape(-1), z0, z0 + 1, bb.reshape(-1), z0], 1))
        wt.append(np.repeat((o + (root * 0.2) * ex)[None], len(z0), 0) * 0 + (o + 0.002 * ex + 0.004 * ey))
        count += len(z0)
        print(f'finger {f}: {2 * np.abs(L(P[ROWS - 4])[:, 2]).max() * 1000:.1f} mm wide, {(np.ptp(L(P[ROWS - 4])[:, 1])) * 1000:.1f} deep, bare {(end - start - 0.0095) * 1000:.0f} mm, nail {hw * 2000:.0f} x {nl * 1000:.0f}')
    pos, idx, uv, info, wt = (np.concatenate(a) for a in (pos, idx, uv, info, wt))
    d, i = tree.query(wt, k=4)
    k = 1 / (d + 1e-4); k /= k.sum(1)[:, None]
    A = (h.A[i] * k[..., None]).sum(1)
    # (normals over the join of the two halves)
    key = np.unique(np.round(pos * 1e6).astype(int), axis=0, return_inverse=True)[1].ravel()
    n = normals_joined(pos, idx, key)
    return dict(P=pos, T=idx, uv=uv, info=info, A=A, N=n, size=(W, H))


def normals_joined(P, T, key):
    n = np.zeros((key.max() + 1, 3))
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    for i in range(3): np.add.at(n, key[T[:, i]], fn)
    return unit(n)[key]


# ---- the gloves ------------------------------------------------------------------------------------------------------
WRIST = 0.006  # where the hand part ends and the knitted cuff begins (metres past the wrist joint)
CUFF = 0.080


def folds(h, P):
    """The big soft folds of the glove's cloth (metres out)."""
    q = P - h.wrist
    x, y, z = q @ h.ex, q @ h.ey, q @ h.ez
    out = np.zeros(len(P))
    # cloth gathers across the wrist
    w = step(0.034, 0.004, x)
    wave = noise(np.stack([x * 1.0, y * 0.22, z * 0.22], 1), 0.0085, 5) + 0.5 * noise(np.stack([x, y * 0.3, z * 0.3], 1), 0.005, 6)
    out += w * wave * 0.0011
    # and puffs a little just before the cuff
    out += 0.0016 * bump(x - 0.004, 0.007)
    # long soft hollows on the back and round the ball of the thumb
    out += 0.0007 * noise(np.stack([x * 0.55, y, z], 1), 0.016, 7) * step(0.0, 0.03, x)
    return out


def glove(h):
    P, A, F, UV, FU = h.l2
    P = P.copy()
    T = h.T2; E = edges(T); N = h.N
    # over his thickened fingers
    for f, g in h.fing.items():
        w = step(0.25, 0.95, h.own(A, f, 2 if f == THUMB else 1))
        m = w > 0
        s, r, th = g.where(P[m])
        c = g.frame(s)[0]
        k = FAT[f] - 1 + (0.045 * bump(s - g.at[1], 0.008) if f != THUMB else 0)
        P[m] += (P[m] - c) * (k * w[m])[:, None]
    skin = P.copy()
    N = normals(P, T)
    fw = np.stack([h.own(A, f, 1) for f in range(1, 6)], 1)
    thick = 0.0013 + 0.0005 * fw.max(1)
    G = P + N * thick[:, None]
    # cloth bridges the small hollows of the hand; it never cuts into it
    for _ in range(3):
        G = smooth_over(E, G, 4)
        N = normals(G, T)
        short = thick * 0.8 - ((G - skin) * N).sum(1)
        G = G + N * np.maximum(0, short)[:, None]
    G = smooth_over(E, G, 1)
    N = normals(G, T)
    # where each finger's cloth ends
    cutat = np.full(len(G), 0.05)
    for f, g in h.fing.items():
        m = fw[:, f - 1] > 0.5
        s = g.where(G[m])[0]
        end = g.at[2 if f == THUMB else 1] + HEM[f]
        cutat[m] = end - s
    G = G + N * (folds(h, G) + 0.00045 * step(0.0052, 0.0042, cutat))[:, None]
    # folds across the fingers near their joints
    q = np.zeros(len(G))
    for f, g in h.fing.items():
        m = fw[:, f - 1] > 0.4
        s, r, th = g.where(G[m])
        j = g.at[1]
        amp = 0.0006 * step(0.4, 0.9, fw[m, f - 1]) * step(0.004, 0.010, cutat[m])
        q[m] += amp * noise(np.stack([s, th * 0.004 + f, s * 0], 1), 0.0062, 30 + f)
    G = G + N * q[:, None]
    N = normals(G, T)
    up = (G - h.wrist) @ h.ex
    cutat = np.minimum(cutat, up - WRIST)
    # triangles: small ones only where the body's own faces are large
    P1, A1, F1, UV1, FU1 = h.l1
    nq = len(F1)
    ei = np.stack([F[i * nq:(i + 1) * nq, 1] for i in range(4)], 1); fi = F[:nq, 2]
    eu = np.stack([FU[i * nq:(i + 1) * nq, 1] for i in range(4)], 1); fu = FU[:nq, 2]
    far = np.linalg.norm(G[F1] - G[np.roll(F1, -1, 1)], axis=2)
    big = far > 0.0044
    tris = []
    for a in range(nq):
        if cutat[F1[a]].max() < -0.004: continue
        ring = []
        for i in range(4):
            ring.append((F1[a, i], FU1[a, i]))
            if big[a, i]: ring.append((ei[a, i], eu[a, i]))
        if len(ring) == 4: tris += [(ring[0], ring[1], ring[2]), (ring[0], ring[2], ring[3])]
        else: tris += [((fi[a], fu[a]), ring[i], ring[(i + 1) % len(ring)]) for i in range(len(ring))]
    tr = np.array(tris).reshape(-1, 2)
    pair, inv = np.unique(tr, axis=0, return_inverse=True)
    tr = inv.reshape(-1, 3)
    X = np.concatenate([G[pair[:, 0]], N[pair[:, 0]], UV[pair[:, 1]], A[pair[:, 0]]], 1)
    tr, X = cut(tr, X, cutat[pair[:, 0]])
    X[:, 3:6] = unit(X[:, 3:6])
    # the turned edges
    key = {}
    rows, more = [X], []
    n = len(X)
    for lp in rims(tr, X[:, :3]):
        lp = np.array(lp)
        if len(lp) < 12: continue
        R = X[lp]
        mid = R[:, :3].mean(0)
        wrist = np.linalg.norm(mid - h.wrist) < 0.03
        out_ = R[:, 3:6]
        d = R[:, :3]
        ax = unit(np.cross(np.roll(d, -1, 0) - np.roll(d, 1, 0), out_))
        inner = X[:, :3].mean(0)
        if ((mid - inner) @ ax.T).mean() < 0: ax = -ax
        # (evened, so the edge is not ragged)
        steps = [(0.0005, -0.0004), (0.0003, -0.0014), (-0.0012, -0.0032)] if not wrist else [(0.0010, -0.0005), (0.0008, -0.0020), (-0.0020, -0.0052)]
        # (the inside of the edge is one plain dark: its points lie together in the picture, in the middle of the hem)
        go = np.arange(len(lp)) * 2 * np.pi / len(lp)
        ringat = lambda k: R[0, 6:8] + np.stack([np.cos(go), np.sin(go)], 1) * 0.00035 * (1 + k) if not wrist else R[:, 6:8]
        first = R.copy(); first[:, 6:8] = ringat(0)
        rows.append(first); prev = np.arange(n, n + len(lp)); n += len(lp)
        for k, (a, b) in enumerate(steps):
            r = R.copy(); r[:, 6:8] = ringat(k + 1)
            r[:, :3] = d + ax * a + out_ * b
            r[:, 3:6] = unit(ax * (1 if b > -0.0015 else 0.6) + out_ * (0.8 if b > -0.0005 else 0.1))
            ids = np.arange(n, n + len(lp)); n += len(lp)
            rows.append(r)
            q, w = np.roll(prev, -1), np.roll(ids, -1)
            more += [np.stack([prev, ids, w], 1), np.stack([prev, w, q], 1)]
            prev = ids
    X = np.concatenate(rows)
    more = np.concatenate(more)
    # (each strip faces outward)
    fn = np.cross(X[more[:, 1], :3] - X[more[:, 0], :3], X[more[:, 2], :3] - X[more[:, 0], :3])
    flip = (fn * X[more].mean(1)[:, 3:6]).sum(1) < 0
    more[flip] = more[flip][:, [0, 2, 1]]
    tr = np.concatenate([tr, more])
    hand = dict(P=X[:, :3], N=X[:, 3:6], uv=X[:, 6:8], A=X[:, 8:], T=tr)
    full = dict(P=G, N=N, F=F, FU=FU, UV=UV, fw=fw, cutat=cutat)
    print('glove hand', len(tr), 'triangles')
    return hand, full, cuff(h, G, A)


def cuff(h, G, A):
    """The knitted cuff: a snug tube from under the glove's edge up the forearm."""
    NA, NR = 40, 20
    al = h.along
    e1 = unit(-h.ez - al * (-h.ez @ al)); e2 = np.cross(al, e1)
    if e2 @ h.ey < 0: e2 = -e2
    t = np.linspace(0.016, -CUFF, NR)
    th = np.arange(NA) * 2 * np.pi / NA
    # the forearm's middle line
    c0 = h.wrist + al * t[:, None]
    near = np.abs((h.P - h.wrist) @ al)[:, None]
    D = np.cos(th)[:, None] * e1 + np.sin(th)[:, None] * e2
    cen = []
    for k, q in enumerate(c0):
        m = np.abs((h.P - q) @ al) < 0.008
        cen.append(h.P[m].mean(0) - al * ((h.P[m].mean(0) - q) @ al))
    cen = ndimage.gaussian_filter1d(np.array(cen), 2, axis=0, mode='nearest')
    r = hit(np.repeat(cen, NA, 0), np.tile(D, (NR, 1)), h.P[h.T2]).reshape(NR, NA)
    r = ndimage.gaussian_filter(r, (1.0, 1.2), mode=('nearest', 'wrap'))
    P0 = cen[:, None] + D[None] * r[..., None]
    q = np.stack([np.broadcast_to(t[:, None], r.shape), np.cos(th)[None] * np.ones_like(r) * 0.009, np.sin(th)[None] * np.ones_like(r) * 0.009], -1)
    r = r + 0.0019 + 0.0007 * noise(q, 0.009, 3) + 0.0009 * bump(t[:, None] + 0.016, 0.004) + 0.0006 * bump(t[:, None] + 0.030, 0.005)
    r -= 0.0030 * step(0.003, 0.010, t)[:, None]  # (well inside the glove's own edge)
    P = cen[:, None] + D[None] * r[..., None]
    j = np.arange(NA + 1)
    X = P[:, j % NA].reshape(-1, 3)
    ids = np.arange(NR * (NA + 1)).reshape(NR, NA + 1)
    quad = np.stack([ids[:-1, :-1], ids[:-1, 1:], ids[1:, 1:], ids[1:, :-1]], -1).reshape(-1, 4)
    T = np.concatenate([quad[:, [0, 1, 2]], quad[:, [0, 2, 3]]])
    key = (np.arange(NR)[:, None] * NA + j[None] % NA).ravel()
    n = normals_joined(X, T, key)
    if (n * (X - cen.repeat(NA + 1, 0))).sum(1).mean() < 0: T = T[:, [0, 2, 1]]; n = -n
    d, i = cKDTree(h.P).query(P0[:, j % NA].reshape(-1, 3), k=4)
    k = 1 / (d + 1e-4); k /= k.sum(1)[:, None]
    around_, along_ = np.broadcast_to(j[None] / NA, (NR, NA + 1)).ravel(), np.repeat(t, NA + 1)
    return dict(P=X, N=n, T=T, A=(h.A[i] * k[..., None]).sum(1), a=around_, t=along_, r=float(r.mean()))


# ---- the sleeves -----------------------------------------------------------------------------------------------------
class Arm:
    """The middle line of his arm from the shoulder seam to where the sleeve ends, and how far out his body is from it."""
    def __init__(self, h, shirt):
        c = h.c
        S, E, Wr = h.J('upperarm01'), h.elbow, h.wrist
        n = 400
        L1, L2 = np.linalg.norm(E - S), np.linalg.norm(Wr - E)
        t = np.linspace(0.030, L1 + L2 - 0.052, n)
        far = np.linspace(-0.1, L1 + L2 + 0.05, 1200)
        line = np.where((far < L1)[:, None], S + unit(E - S) * far[:, None], E + unit(Wr - E) * (far - L1)[:, None])
        line = ndimage.gaussian_filter1d(line, 0.022 / (far[1] - far[0]), axis=0, mode='nearest')
        self.C = np.stack([np.interp(t, far, line[:, k]) for k in range(3)], 1)
        self.t = t; self.elbowat = L1
        T = unit(np.gradient(self.C, axis=0))
        # a frame carried along without twisting: first direction outward from the bend of the elbow
        a = unit(-(unit(E - S) * -1 + unit(Wr - E)))
        A = np.zeros_like(T); q = a
        for k in range(n): q = unit(q - T[k] * (q @ T[k])); A[k] = q
        self.T, self.A, self.B = T, A, np.cross(T, A)
        W = c['W'][:, c['ARM']].sum(1)
        F = c['F'][(W[c['F']] > 0.4).all(1)]
        F = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]])
        tri = np.concatenate([c['P'][F], shirt])
        self.NT = 64; ks = np.arange(0, n, 4)
        th = np.arange(self.NT) * 2 * np.pi / self.NT
        D = self.A[ks][:, None] * np.cos(th)[None, :, None] + self.B[ks][:, None] * np.sin(th)[None, :, None]
        r = np.zeros((len(ks), self.NT))
        for i, k in enumerate(ks):
            near = tri[np.linalg.norm(tri.mean(1) - self.C[k], axis=1) < 0.11]
            r[i] = hit(np.repeat(self.C[k][None], self.NT, 0), D[i], near)
        r[r > 0.095] = 0
        for i in range(len(ks)):
            z = r[i] == 0
            if z.any() and not z.all(): r[i, z] = np.interp(np.flatnonzero(z), np.flatnonzero(~z), r[i, ~z], period=self.NT)
        r = np.maximum(r, 0.03)
        r = np.maximum(r, ndimage.gaussian_filter(r, (1.5, 1.5), mode=('nearest', 'wrap')))
        # (at the shoulder the tee's edge is ragged: the sleeve is sewn on in an even round)
        for i in range(6): r[i] = r[i] * i / 6 + (ndimage.gaussian_filter1d(r[i], 5, mode='wrap') + 0.004) * (1 - i / 6)
        self.r = ndimage.zoom(r, (n / len(ks), 1), order=1)
        self.n = n
        self.tree = cKDTree(self.C)

    def where(self, X):
        k = self.tree.query(X)[1]
        k1 = np.clip(k, 1, self.n - 2)
        d = X - self.C[k1]
        d = d - self.T[k1] * (d * self.T[k1]).sum(-1, keepdims=True)
        x, y = (d * self.A[k1]).sum(-1), (d * self.B[k1]).sum(-1)
        r = np.hypot(x, y)
        a = (np.arctan2(y, x) % (2 * np.pi)) / (2 * np.pi) * self.NT
        i = np.floor(a).astype(int); f = a - i
        return k1, d / np.maximum(1e-6, r)[..., None], r, self.r[k1, i % self.NT] * (1 - f) + self.r[k1, (i + 1) % self.NT] * f


def fall(arm, X, Lu, Lv, steps, its, bend, top, gravity=0.6, clear=0.0016):
    """Let a tube of cloth settle: threads keep their length, folds resist bending, his arm is in the way. (It weighs
    little next to how stiff it is, so it stands off his arm instead of hanging from it like a wet sheet.)"""
    dt2 = gravity / 3600.0
    old = X.copy()
    roll = lambda a, k: np.roll(a, k, 1)
    def pull(X, d, cnt, i, j, L, k, press=1.0):
        """Threads from points i to points j (index pairs along the tube, turned round it)."""
        (i0, i1, ia), (j0, j1, ja) = i, j
        a, b = roll(X[i0:i1], -ia), roll(X[j0:j1], -ja)
        e = b - a
        l = np.sqrt((e * e).sum(-1, keepdims=True)) + 1e-9
        s = (l - L) / l
        s = np.where(s < 0, s * press, s) * 0.5 * k * e
        d[i0:i1] += roll(s, ia); d[j0:j1] -= roll(s, ja)
        cnt[i0:i1] += k; cnt[j0:j1] += k
    n = len(X)
    home = X.mean(1)
    Ld = np.sqrt(((Lu[:-1] + Lu[1:]) / 2) ** 2 + Lv ** 2)
    for q in range(steps):
        v = (X - old) * 0.90
        old = X.copy()
        X = X + np.clip(v, -0.006, 0.006)
        X[..., 1] -= dt2
        for _ in range(its):
            d = np.zeros_like(X); cnt = np.full((n, 1, 1), 1e-6)
            pull(X, d, cnt, (0, n, 0), (0, n, 1), Lu, 1.0)
            pull(X, d, cnt, (0, n - 1, 0), (1, n, 0), Lv, 1.0)
            pull(X, d, cnt, (0, n - 1, 0), (1, n, 1), Ld, 0.25)
            pull(X, d, cnt, (0, n - 1, 1), (1, n, 0), Ld, 0.25)
            pull(X, d, cnt, (0, n, 0), (0, n, 2), Lu * 2, bend, 0.6)
            pull(X, d, cnt, (0, n - 2, 0), (2, n, 0), Lv[:-1] + Lv[1:], bend, 0.6)
            X = X + d / cnt * 1.7
            X[0] = top
        k, o, r, body = arm.where(X.reshape(-1, 3))
        short = np.maximum(0, body + clear - r).reshape(X.shape[:2])
        on = short > 0
        # (it stands off the arm, but not far)
        loose = np.interp(k / arm.n, [0, 0.45, 0.62, 0.85, 1], [0.078, 0.070, 0.063, 0.050, 0.041])
        short -= 0.5 * np.maximum(0, r - np.maximum(loose, body + 0.012)).reshape(X.shape[:2])
        X = X + o.reshape(X.shape) * short[..., None]
        # (cloth lying on the arm does not slide freely)
        old = np.where(on[..., None], old + (X - old) * 0.55, old)
        # and does not all slide to one place
        X = X - (0.12 * (X.mean(1) - home))[:, None]
        # the sleeve's end stays above his wrist
        end = ((X - arm.C[-1]) @ arm.T[-1])
        X = X - np.maximum(0, end)[..., None] * arm.T[-1]
    return X


def sleeve(h, arm, seed):
    """One sleeve of a cotton jacket, about a tenth longer than his arm, so that it lies in folds."""
    rnd = np.random.default_rng(seed)
    n = arm.n
    length = arm.t[-1] - arm.t[0]
    prof = lambda NL, NA: (np.interp(np.linspace(0, 1, NL), [0, 0.12, 0.45, 0.62, 0.85, 0.93, 1], [0.071, 0.070, 0.061, 0.054, 0.044, 0.040, 0.0385]))
    wind = 0.75
    def grid(NL, NA):
        extra = np.interp(np.linspace(0, 1, NL - 1), [0, 0.2, 0.40, 0.55, 0.70, 0.90, 0.95, 1], [1.02, 1.05, 1.12, 1.24, 1.16, 1.13, 1.03, 1.0]) + 0.02 * rnd.random()
        R = prof(NL, NA)
        th = np.arange(NA) * 2 * np.pi / NA
        k = np.linspace(0, n - 1, NL).astype(int)
        body = arm.r[k][:, (np.arange(NA) * arm.NT / NA).astype(int)]
        r = np.maximum(R[:, None], body + 0.003)
        # (turned a little along its length, as sleeves are: the folds then run slantwise)
        th = th[None] + wind * step(0.05, 0.95, np.linspace(0, 1, NL))[:, None]
        D = arm.A[k][:, None] * np.cos(th)[..., None] + arm.B[k][:, None] * np.sin(th)[..., None]
        X = arm.C[k][:, None] + D * r[..., None]
        Lu = np.maximum(R * 2 * np.pi, (r.mean(1)) * 2 * np.pi * 1.01) / NA
        Lv = np.full(NL - 1, length * extra / (NL - 1))
        return X, Lu[:, None, None], Lv[:, None, None]
    NL, NA = 72, 48
    X, Lu, Lv = grid(NL, NA)
    top = X[0].copy()
    # (where the folds begin: slack cloth pushed up his arm lies in rolls across it, broken and slanting)
    rows, cols = np.mgrid[0:NL, 0:NA].astype(float)
    q = np.stack([rows * 0.0075 + 0.010 * np.sin(cols / NA * 6.283 + seed), 0.028 * np.cos(cols / NA * 6.283), 0.028 * np.sin(cols / NA * 6.283)], -1)
    roll = noise(q, (0.030, 0.045, 0.045), seed) + 0.35 * noise(q, (0.014, 0.025, 0.025), seed + 1)
    X = X + unit(X - X.mean(1, keepdims=True)) * (0.0055 * roll * step(0, 8, rows) * step(NL, NL - 9, rows))[..., None]
    X = fall(arm, X, Lu, Lv, 260, 14, 0.18, top)
    # finer cloth from there on
    x2 = ndimage.zoom(np.concatenate([X[:, -4:], X, X[:, :4]], 1), (2, 2, 1), order=1, grid_mode=True, mode='nearest')[:, 8:-8]
    x2 = ndimage.gaussian_filter(x2, (0.8, 0.8, 0), mode=('nearest', 'wrap', 'nearest'))
    NL2, NA2 = x2.shape[:2]
    j = (np.arange(NL2) + 0.5) / 2 - 0.5
    Lu2 = np.interp(j, np.arange(NL), Lu[:, 0, 0])[:, None, None] / 2
    Lv2 = (np.interp(np.linspace(0, 1, NL2 - 1), np.linspace(0, 1, NL - 1), Lv[:, 0, 0]) * (NL - 1) / (NL2 - 1))[:, None, None]
    X = fall(arm, x2, Lu2, Lv2, 70, 14, 0.12, x2[0].copy())
    # (the end is hemmed, so it keeps rounder than the rest)
    k, o, r, body = arm.where(X.reshape(-1, 3)); r = r.reshape(X.shape[:2])
    calm = ndimage.gaussian_filter1d(r, 7, axis=1, mode='wrap'); calm[-7:] = calm[-7:].mean(0)
    X = X + o.reshape(X.shape) * ((calm - r) * 0.8 * step(NL2 - 12, NL2 - 5, np.arange(NL2))[:, None])[..., None]
    X = ndimage.gaussian_filter(X, (0.6, 0.6, 0), mode=('nearest', 'wrap', 'nearest'))
    k, o, r, body = arm.where(X.reshape(-1, 3))
    X = X + (o * np.maximum(0, body + 0.0012 - r)[:, None]).reshape(X.shape)
    return X


def sleeve_mesh(h, arm, X):
    """The cloth as triangles, its end turned in; how folded it is at each point is kept as light and dark."""
    NL, NA = X.shape[:2]
    du, dv = np.roll(X, -1, 1) - np.roll(X, 1, 1), np.gradient(X, axis=0)
    N = unit(np.cross(du, dv))
    k, o, r, body = arm.where(X.reshape(-1, 3)); o = o.reshape(X.shape)
    if (N * o).sum(-1).mean() < 0: N = -N
    # hollows between folds: how far a point lies below the cloth round it
    m = np.stack([ndimage.gaussian_filter(X[..., i], (4, 3.2), mode=('nearest', 'wrap')) for i in range(3)], -1)
    deep = ((m - X) * N).sum(-1)
    shade = 1 - 0.45 * step(0.0005, 0.0065, deep) + 0.10 * step(0.0005, 0.005, -deep)
    # every other thread is enough for the shape; the light is worked out from all of them
    rows = np.unique(np.concatenate([np.arange(0, NL, 2), [NL - 1]])); cols = np.arange(0, NA + 1, 2)
    length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(X, axis=0), axis=2).mean(1))]); length = length[-1] - length
    P, Nn, sh = (a[rows][:, cols % NA] for a in (X, N, shade))
    U = np.stack(np.meshgrid(cols / NA, length[rows]), -1)
    ends = []
    ax = arm.T[-1]; out_ = Nn[-1]
    # (inside, the turned-up cloth follows the sleeve itself a little way up, so no fold ever cuts through it)
    up = [int(np.argmin(np.abs(length[rows] - q))) for q in (0.007, 0.026)]
    for a, b, s in ((0.0008, -0.0006, 0.9), (0.0004, -0.0018, 0.6)):
        ends.append((P[-1] + ax * a + out_ * b, unit(ax + out_ * 0.4), np.full(len(cols), s), np.stack([cols / NA, np.full(len(cols), 0.0009)], 1)))
    for q, s in zip(up, (0.25, 0.12)): ends.append((P[q] - Nn[q] * 0.0034, -Nn[q], np.full(len(cols), s), np.stack([cols / NA, np.full(len(cols), 0.0005)], 1)))
    # and at the shoulder it is turned under
    under = P[0] + arm.T[0] * 0.006 - Nn[0] * 0.010, unit(-arm.T[0] + Nn[0] * 0.4), np.full(len(cols), 0.4), U[0]
    roll_ = P[0] - arm.T[0] * 0.002 - Nn[0] * 0.0025, unit(-arm.T[0] + Nn[0]), np.full(len(cols), 0.75), U[0]
    P, Nn, sh, U = (np.concatenate([a[None], b_[None], q]) for a, b_, q in zip(under, roll_, (P, Nn, sh, U)))
    P = np.concatenate([P] + [e[0][None] for e in ends]); Nn = np.concatenate([Nn] + [e[1][None] for e in ends]); sh = np.concatenate([sh] + [e[2][None] for e in ends]); U = np.concatenate([U] + [e[3][None] for e in ends])
    nr, nc = P.shape[:2]
    ids = np.arange(nr * nc).reshape(nr, nc)
    quad = np.stack([ids[:-1, :-1], ids[:-1, 1:], ids[1:, 1:], ids[1:, :-1]], -1).reshape(-1, 4)
    T = np.concatenate([quad[:, [0, 1, 2]], quad[:, [0, 2, 3]]])
    T = T[np.linalg.norm(np.cross(P.reshape(-1, 3)[T[:, 1]] - P.reshape(-1, 3)[T[:, 0]], P.reshape(-1, 3)[T[:, 2]] - P.reshape(-1, 3)[T[:, 0]]), axis=1) > 1e-12]
    body = (T.max(1) < len(rows) * nc) & (T.min(1) > 2 * nc)
    fn = np.cross(P.reshape(-1, 3)[T[:, 1]] - P.reshape(-1, 3)[T[:, 0]], P.reshape(-1, 3)[T[:, 2]] - P.reshape(-1, 3)[T[:, 0]])
    if (fn[body] * Nn.reshape(-1, 3)[T[body, 0]]).sum(1).mean() < 0: T = T[:, [0, 2, 1]]
    # it moves with the arm under it, evenly: from the arm's own points round about
    W = h.c['W']; own = W[:, h.c['ARM']].sum(1) > 0.5
    B, A = h.c['P'][own], W[own].astype(np.float64).copy()
    s = h.c['slot']
    A[:, s['wrist.L']] = 0  # (the hand can turn without taking the sleeve's end along)
    fingers = [i for i, q in enumerate(h.c['keep']) if q.startswith(('finger', 'metacarpal'))]
    A[:, fingers] = 0; A[A.sum(1) < 1e-6, s['lowerarm02.L']] = 1; A /= A.sum(1)[:, None]
    d, i = cKDTree(B).query(P.reshape(-1, 3), k=24)
    w = 1 / (d + 0.008) ** 2; w /= w.sum(1)[:, None]
    A = (A[i] * w[..., None]).sum(1).reshape(nr, nc, -1)
    A[:, -1] = A[:, 0]
    A = ndimage.gaussian_filter1d(A, 3.5, axis=0, mode='nearest')
    for q, k in enumerate(up): A[nr - 2 + q] = A[2 + k]  # (two rows were added at the shoulder)
    return dict(P=P.reshape(-1, 3), N=unit(Nn.reshape(-1, 3)), T=T, A=A.reshape(-1, A.shape[-1]), U=U.reshape(-1, 2), shade=sh.reshape(-1))


def paint_sleeves(length, N=2048 // DRAFT):
    """The jacket's cotton: faded olive twill. Across the picture is once round the arm, down it is up the arm."""
    v, u = np.mgrid[0:N, 0:N].astype(np.float32) / N
    y = v * length                    # metres up from the sleeve's end
    round_ = np.interp(y, [0, 0.1, 0.3, 0.6], [0.29, 0.31, 0.39, 0.45])
    x = u * round_
    a = u * 2 * np.pi
    P = np.stack([np.cos(a) * round_ / 6.283, np.sin(a) * round_ / 6.283, y], -1).astype(np.float64)
    n0, n1, n2 = noise(P, 0.055, 101), noise(P, 0.016, 102), noise(P, 0.0045, 103)
    yarn = noise(np.stack([P[..., 0] * 1.0, P[..., 1], P[..., 2] * 0.04], -1), 0.0009, 104)
    weft = noise(np.stack([P[..., 0] * 0.08, P[..., 1] * 0.08, P[..., 2]], -1), 0.0009, 105)
    turns = np.round(N / 8)
    tw = np.sin((u * turns + v * N / 7.0) * 2 * np.pi)
    h = 0.00003 * tw + 0.000018 * (yarn + weft)
    # small creases that never iron out, mostly across the arm
    cr = noise(np.stack([P[..., 0] * 0.45, P[..., 1] * 0.45, y], -1) + (0.004 * n1)[..., None], 0.011, 106)
    h += 0.00022 * (1 - np.abs(cr)) ** 5 * (0.5 + 0.5 * n1) + 0.00022 * n1 + 0.00010 * n2
    # the end is turned up and stitched twice; one seam runs the length of the arm, felled flat with two rows of thread
    at = lambda d, w: bump(d, w)
    stx, sty = (x / 0.0028) % 1, (y / 0.0028) % 1
    dash = lambda t: step(0.08, 0.2, t) * step(0.84, 0.72, t)
    row = dash(stx) * (at(y - 0.0235, 0.00035) + at(y - 0.0175, 0.00035) + at(y - 0.0030, 0.00035))
    thick = step(0.0262, 0.0252, y)
    puck = 0.6 + 0.6 * noise(np.stack([x, y * 0.3, y * 0], -1).astype(np.float64), 0.0042, 107)
    h += 0.00045 * thick + 0.00025 * puck * (at(y - 0.0205, 0.0022) + at(y - 0.0270, 0.0014))
    sx = (u - 0.56) * round_
    sp = 0.6 + 0.6 * noise(np.stack([x * 0.2, y, y * 0], -1).astype(np.float64), 0.0048, 108)
    felled = step(-0.0052, -0.0046, sx) * step(0.0052, 0.0046, sx)
    row2 = dash(sty) * (at(sx - 0.0036, 0.00035) + at(sx + 0.0036, 0.00035)) * (y > 0.026)
    h += (0.00035 * felled + 0.0003 * sp * at(np.abs(sx) - 0.0062, 0.0014)) * (y > 0.026)
    rows = np.clip(row + row2, 0, 1)
    h += 0.00012 * rows - 0.00025 * (at(y - 0.0235, 0.0007) + at(y - 0.0030, 0.0007) + (at(sx - 0.0036, 0.0007) + at(sx + 0.0036, 0.0007)) * (y > 0.026)) * 0.5
    # colour
    c = mix(np.broadcast_to(rgb(141, 134, 107), (N, N, 3)), rgb(160, 152, 124), np.clip(0.4 + 0.45 * n0 + 0.3 * n1, 0, 1))
    c = c * (1 + 0.05 * tw + 0.03 * yarn + 0.022 * weft)[..., None]
    lo = ndimage.gaussian_filter(h, 7, mode=('nearest', 'wrap'))
    rub, cav = np.clip((h - lo) / 0.00022, 0, 1), np.clip((lo - h) / 0.00022, 0, 1)
    c = mix(c, rgb(184, 176, 150), 0.42 * rub * np.clip(0.5 + n2 + 0.4 * n1, 0, 1))
    c = c * (1 - 0.34 * cav)[..., None]
    c = mix(c, rgb(166, 158, 128), 0.75 * rows)
    # worn at the edge, wet and dirty near it
    c = mix(c, rgb(186, 178, 150), 0.5 * step(0.0022, 0.0004, y) * np.clip(0.4 + n2, 0, 1))
    wet = step(0.35, 0.75, 1.05 - y / 0.075 + 0.55 * n0 + 0.3 * n1)
    c = c * (1 - 0.26 * wet)[..., None]
    c = mix(c, rgb(84, 76, 58), 0.14 * step(0.35, 0.8, noise(P, 0.03, 110) + 0.3 * n1))
    rough = 0.93 - 0.22 * wet - 0.05 * rub
    px, py = 0.36 / N, length / N
    gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2, np.gradient(h, axis=0)
    g = 1 / min(px, py)
    n = unit(np.stack([-gx * g, gy * g, np.ones_like(h)], -1)) * 0.5 + 0.5
    return webp(c, 84), webp(n, 84), webp(np.stack([1 - 0.5 * cav, rough, rough * 0], -1), 80, (N // 2, N // 2))


# ---- painting --------------------------------------------------------------------------------------------------------
rgb = lambda *c: np.array(c, np.float32) / 255
def mix(a, b, k): return a + (b - a) * np.asarray(k)[..., None]
def cavity(sh, h, s, k):
    """How far a point lies below what is round it (0 to 1): where dirt and shade gather."""
    return np.clip((sh.blur(h, s) - h) / k, 0, 1)


def paint_fingers(e):
    W, H = e['size']
    sh = Sheet(W, H, e['T'], e['uv'], np.concatenate([e['P'], e['info']], 1))
    P = sh.X[..., :3]
    f, xd, th, xr, na, z, end, nail, xp, inn = (sh.X[..., 3 + i] for i in range(10))
    back = np.cos(th); front = np.clip(-back, 0, 1)
    f = np.round(f)
    thumb = f == THUMB
    q = P.astype(np.float64)
    n1, n2, n3 = noise(q, 0.007, 41), noise(q, 0.0028, 42), noise(q, 0.0009, 43)
    line = lambda d, w: bump(d, w)
    # ---- the skin's relief
    h = np.zeros((H, W), np.float32)
    along = np.stack([xd + 0.1 * f, np.sin(th) * 0.008, np.cos(th) * 0.008], -1)
    warp = 0.0009 * noise(along, (0.02, 0.005, 0.005), 44) + 0.00035 * noise(along, (0.01, 0.0016, 0.0016), 45)
    x = xd + warp
    back1 = step(0.05, 0.55, back)
    # the knuckle's folds: short lines across the back of the joint, bowed, some deeper than others
    for k, (at, dep) in enumerate([(-0.0052, 0.5), (-0.0036, 0.8), (-0.0021, 1.0), (-0.0008, 0.75), (0.0007, 1.0), (0.0021, 0.6), (0.0036, 0.4)]):
        bow = 0.0011 * np.sign(at + 0.0006) * (1 - back)
        on = np.clip(0.75 + 0.9 * noise(along * [0, 1, 1] + k * 0.1, 0.0035, 50 + k), 0, 1.2)
        h -= 0.00016 * dep * on * back1 * line(x - at * (1.25 if True else 1) - bow, 0.00027)
    puff = back1 * bump(xd + 0.0005, 0.0045)
    h += 0.00012 * puff * noise(along, (0.0021, 0.006, 0.006), 57)
    xk = xp + warp
    for k, (at, dep) in enumerate([(0.0045, 0.8), (0.0062, 0.9), (0.0080, 0.6), (0.0100, 0.4)]):
        h -= 0.00015 * dep * back1 * (~thumb) * line(xk - at, 0.0003)
    # the folds across the front of the joints
    fr = step(-0.25, 0.35, -back)
    soft = np.clip(0.55 + 0.9 * noise(along * [0.2, 1, 1], 0.0045, 58), 0.1, 1)
    h -= 0.00030 * soft * fr * line(x - 0.0004, 0.0007) + 0.00012 * soft * fr * line(x + 0.0016 + 0.0006 * n1, 0.0005)
    h -= 0.0002 * soft * fr * (~thumb) * (line(xk - 0.0058, 0.0007) + 0.6 * line(xk - 0.0088, 0.0006))
    # the fine net all skin has, stretched across the finger on its back
    a, b = cells(np.stack([P[..., 0], P[..., 1], P[..., 2]], -1).astype(np.float64), 0.00085, 61)
    net = np.exp(-((b - a) / 0.16) ** 2)
    h -= net * (0.000016 + 0.000014 * back1)
    a2, b2 = cells(q, 0.0021, 62)
    h -= np.exp(-((b2 - a2) / 0.10) ** 2) * 0.000022 * (0.3 + back1)
    # finger prints: ridges running round the middle of the pulp
    cz, cx = z * 1.0, (end - 0.0105)
    ring = np.sqrt((cz * 1.25) ** 2 + (cx * 0.85) ** 2 + 1e-9) + 0.0006 * n1
    h += 0.000010 * np.sin(ring * 2 * np.pi / 0.00052) * step(0.35, 0.8, front) * step(0.020, 0.014, end)
    h += n3 * 0.000010 + n2 * 0.00004
    # (how near the skin's fold round the nail is)
    near = (nail < 0.5) * step(-0.05, 0.3, back)
    # ---- its colour
    pale, mid, red = rgb(236, 205, 193), rgb(223, 177, 162), rgb(209, 135, 124)
    c = mix(np.broadcast_to(mid, (H, W, 3)), pale, np.clip(0.45 + 0.55 * n1 + 0.3 * n2, 0, 1))
    blood = 0.16 + 0.12 * n2 + 0.10 * n1
    blood += 0.34 * front * step(0.019, 0.007, end)             # the pulp
    blood += 0.38 * step(0.006, 0.001, end)                     # the very end
    blood += 0.42 * back1 * bump(xd + 0.0005, 0.0062)           # the knuckles
    blood += 0.40 * back1 * (~thumb) * bump(xp - 0.004, 0.006)
    blood += 0.30 * near * bump(inn + 0.0014, 0.0016)
    blood += 0.14 * step(0.6, 1.0, np.abs(np.sin(th)))          # the sides
    blood -= 0.12 * front * bump(xd - 0.004, 0.004)
    c = mix(c, red, np.clip(blood, 0, 0.85))
    c = mix(c, rgb(208, 164, 134), 0.22 * back1 * step(0.012, 0.022, end))  # the sun has been on the back of them
    # a vein or two showing blue along the back
    vein = bump(z - 0.0026 * np.sin(xd * 260 + f) - 0.0012, 0.0011) * back1 * step(-0.006, -0.012, xd)
    c = mix(c, rgb(150, 138, 140), 0.20 * vein)
    spots = cells(q, 0.0055, 66)[0]
    c = mix(c, rgb(158, 104, 80), 0.32 * step(0.13, 0.05, spots) * back1)
    c = c * (1 + 0.05 * n3)[..., None]
    cav = cavity(sh, h, 5, 0.00013)
    c = mix(c, rgb(150, 80, 64), 0.42 * cav)
    # dirt and shade where the skin meets the nail, and paler dry skin at its root
    c = mix(c, rgb(120, 66, 54), near * 0.42 * bump(inn - 0.0001, 0.00045))
    c = mix(c, rgb(240, 214, 196), near * step(0.007, 0.003, xr) * 0.45 * bump(inn + 0.0010, 0.0006))
    # ---- the nails
    nl = np.zeros_like(f)
    for k, (w_, l_) in NAIL.items(): nl = np.where(f == k, l_, nl)
    bb = xr / np.maximum(1e-4, nl)
    m = nail > 0.5
    nc = mix(np.broadcast_to(rgb(226, 176, 161), (H, W, 3)), rgb(236, 202, 188), np.clip(0.35 + 0.5 * n1 + 0.25 * n2, 0, 1))
    moon = step(0.0006, -0.0006, xr - nl * np.where(thumb, 0.25, 0.15) + na ** 2 * nl * 0.22)
    nc = mix(nc, rgb(243, 224, 212), 0.5 * moon)
    fe = xr - (nl - 0.0009 - 0.0004 * noise(np.stack([na * 0.004, f, f * 0], -1), 0.0016, 71)) + np.abs(na) ** 3 * -0.0006
    nc = mix(nc, rgb(222, 148, 130), 0.5 * bump(fe + 0.0007, 0.0006))
    nc = mix(nc, rgb(222, 202, 184), 0.7 * step(-0.0001, 0.0002, fe))
    nc = mix(nc, rgb(112, 84, 64), 0.42 * bump(fe - 0.0003, 0.00022) * np.clip(0.5 + n2, 0, 1))
    nc = mix(nc, rgb(150, 84, 68), 0.34 * step(0.88, 1.0, np.abs(na)) + 0.4 * step(0.0011, 0.0, xr))
    streak = noise(np.stack([na * 0.006 + f, xr * 0.05, f * 0], -1), 0.0005, 72)
    nc = nc * (1 + 0.035 * streak)[..., None]
    c = np.where(m[..., None], nc, c)
    h = np.where(m, 0.000012 * streak - 0.00002 * noise(np.stack([xr, na * 0.002, f], -1), 0.0016, 73), h)
    rough = np.where(m, 0.30 + 0.06 * n2, 0.47 + 0.08 * n1 + 0.05 * n3 + 0.12 * net * back1 - 0.08 * front)
    under = np.where(m & (np.abs(na) > 2), 0.5, 1)
    # shaded where a finger lies against its neighbour, and in under the glove's edge
    ao = (1 - 0.6 * cav) * (1 - near * 0.35 * bump(inn, 0.0006)) * under
    side = step(0.7, 1.0, np.abs(np.sin(th))) * (~thumb) * (~m)
    ao = ao * (1 - 0.30 * side * step(0.004, 0.02, end))
    hem = np.zeros_like(f)
    for k, v in HEM.items(): hem = np.where(f == k, (xd if k == THUMB else xp) - v, hem)
    under = np.where(m, 0, bump(np.maximum(0, hem), 0.0022))
    c = mix(c, rgb(96, 48, 40), 0.55 * under)
    ao = ao * (1 - 0.6 * under)
    print('fingers picture:', round(float(np.median(sh.texel[sh.on])) * 1000, 3), 'mm to a point')
    return webp(sh.spread(np.clip(c, 0, 1)), 90), webp(sh.relief(h), 92), webp(sh.spread(np.stack([ao, rough, ao * 0], -1)), 84, (W // 2, H // 2))


def paint_gloves(h, full, hand, cf, N=2048 // DRAFT):
    # where the two parts lie in the picture: the hand's own unfolding, let out as large as it goes; the cuff in an empty corner
    keepq = (full['cutat'][full['F']].max(1) > -0.0045) & (full['UV'][full['FU']][:, :, 1].min(1) > 0.6)
    F, FU = full['F'][keepq], full['FU'][keepq]
    lo, hi = full['UV'][FU].reshape(-1, 2).min(0), full['UV'][FU].reshape(-1, 2).max(0)
    k = (1 - 0.012) / (hi - lo).max()
    fit = lambda u: (u - lo) * k + 0.006
    UV = fit(full['UV'])
    hand['uv'] = fit(hand['uv'])
    cu = np.stack([0.008 + cf['a'] * 0.47, 0.008 + (0.016 - cf['t']) / (CUFF + 0.016) * 0.23], 1)
    cf['uv'] = cu
    pair, inv = np.unique(np.stack([F.ravel(), FU.ravel()], 1), axis=0, return_inverse=True)
    q = inv.reshape(-1, 4)
    T = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    n = len(pair)
    X = np.concatenate([full['P'], full['N'], full['fw'], full['cutat'][:, None], np.zeros((len(full['P']), 3))], 1)[pair[:, 0]]
    Xc = np.concatenate([cf['P'], cf['N'], np.zeros((len(cf['P']), 6)), np.ones((len(cf['P']), 1)), cf['a'][:, None], cf['t'][:, None]], 1)
    sh = Sheet(N, N, np.concatenate([T, cf['T'] + n]), np.concatenate([UV[pair[:, 1]], cu]), np.concatenate([X, Xc]))
    P, Nn = sh.X[..., :3].astype(np.float64), sh.X[..., 3:6]
    fw = sh.X[..., 6:11]; cutat = sh.X[..., 11]; iscuff = sh.X[..., 12] > 0.5; ca, ct = sh.X[..., 13], sh.X[..., 14]
    r = P - h.wrist
    x, y, z = r @ h.ex, r @ h.ey, r @ h.ez
    kn = (h.J('finger3-1') - h.wrist) @ h.ex
    mid = lambda j: (h.J(j) - h.wrist) @ h.ey
    y0 = np.clip(x / kn, 0, 1) * (mid('finger2-1') + mid('finger5-1')) / 2
    z0 = np.clip(x / kn, 0, 1) * ((h.J('finger3-1') - h.wrist) @ h.ez)
    phi = np.degrees(np.arctan2(y - y0, -(z - z0)))
    R = 0.032 * np.pi / 180
    # the grey piece on the back of the hand
    right = 62 - 22 * step(0.0, 0.9, x / kn)
    gD = np.minimum(right - phi, phi + 84) * R
    gT = np.minimum(np.minimum(166 - phi, phi + 60) * R, 0.74 * kn - x + 0.16 * (y - 0.03))
    s_all = np.zeros((N, N)); th_all = np.zeros((N, N)); joint = np.full((N, N), 1.0)
    for f, g in h.fing.items():
        m = (fw[..., f - 1] > 0.02) & sh.on & ~iscuff
        s, _, th = g.where(P[m])
        w = step(0.25, 0.75, fw[..., f - 1][m])
        deg = np.degrees(th)
        if f == THUMB:
            t = np.minimum(152 - deg, deg + 130) * 0.010 * np.pi / 180
            gT[m] = gT[m] * (1 - w) + t * w
            gD[m] = gD[m] * (1 - w) + np.minimum(gD[m], -0.004) * w
        else:
            a, b_ = (44, 78) if f == INDEX else (70, 70)
            t = np.minimum(a - deg, deg + b_) * 0.0095 * np.pi / 180
            gD[m] = gD[m] * (1 - w) + t * w
            gT[m] = gT[m] * (1 - w) - 0.004 * w
        big = w > 0.5
        idx = np.nonzero(m)
        s_all[idx[0][big], idx[1][big]] = s[big]; th_all[idx[0][big], idx[1][big]] = th[big]
        d = np.minimum(np.abs(s - g.at[1]), np.abs(s - g.at[2]) if f == THUMB else 9)
        joint[idx[0][big], idx[1][big]] = d[big]
    on_f = fw.max(-1) > 0.5
    dD = np.clip(gD / np.maximum(0.15, sh.steep(gD)), -0.02, 0.02)
    dT = np.clip(gT / np.maximum(0.15, sh.steep(gT)), -0.02, 0.02)
    dD, dT = sh.blur(dD, 1.5), sh.blur(dT, 1.5)
    grey = step(-0.0001, 0.0001, dD) * ~iscuff
    char = step(-0.0001, 0.0001, dT) * (1 - grey) * ~iscuff
    black = np.clip(1 - grey - char, 0, 1) * ~iscuff
    seam = np.where(dD > 0, dD, np.minimum(-dD, np.where(dD < -0.0001, np.abs(dT), 9)))   # how far to the nearest seam
    alongs = np.where(on_f, s_all, x)
    n0, n1, n2, n3 = noise(P, 0.018, 81), noise(P, 0.0065, 82), noise(P, 0.0022, 83), noise(P, 0.0007, 84)
    ht = np.zeros((N, N), np.float32)
    # ---- creases: across the fingers, across the wrist, and fanning out from between thumb and first finger
    crease = lambda n_, w: np.exp(-(n_ / w) ** 2)
    web = (h.J('finger1-2') + h.J('finger2-1')) / 2
    rw = P - web
    wd, wa = np.linalg.norm(rw, axis=-1), np.arctan2(rw @ h.ex, rw @ h.ey)
    fan = crease(noise(np.stack([wa * 0.020, wd * 0.18, wd * 0], -1), 0.0100, 85) + 0.2 * n1, 0.26) * bump(wd, 0.024)
    q = np.stack([x, y * 0.25, z * 0.25], -1)
    wr = crease(noise(q, 0.0075, 86) + 0.18 * n1, 0.17) * step(0.030, 0.006, x) * ~on_f
    fg = crease(noise(np.stack([s_all, th_all * 0.0035, on_f * 1.0], -1), 0.0048, 87) + 0.2 * n1, 0.2) * np.where(on_f, bump(joint, 0.011), 0)
    ht -= 0.00020 * fan + 0.00032 * wr + 0.00026 * fg
    ht += 0.00022 * n1 * (1 - 0.5 * grey) + 0.00005 * n2
    # ---- cloths
    w1 = (x + y + z * 0.7) / 0.00085; w2 = (x * 0.6 - y + z) / 0.0011
    twill = np.sin(w1 * 2 * np.pi) * (0.6 + 0.4 * np.sin(w2 * 2 * np.pi))
    ht += char * (0.000022 * twill + 0.00002 * n3)
    fib = noise(P, 0.0003, 88); fib2 = noise(np.stack([x * 0.6, y, z], -1), 0.0007, 89)
    ht += grey * (0.00004 * fib + 0.000035 * fib2)
    a, b = cells(P, 0.0011, 90)
    grain = np.clip((b - a) / 0.35, 0, 1)
    ht += black * (0.00006 * grain + 0.00001 * fib)
    # ---- seams: the cloth is drawn in, stands up on both sides, puckered; a thin cord lies in the one round the grey piece
    pucker = 0.7 + 0.5 * noise(np.stack([alongs, seam * 0.3, x * 0], -1), 0.0026, 91)
    ht += 0.00030 * pucker * bump(seam - 0.0013, 0.0009) - 0.00042 * bump(seam, 0.00045)
    atD = np.abs(dD) < 0.0042
    cord = bump(np.abs(dD) , 0.00042) * ~iscuff
    ht += 0.00055 * cord
    st = (alongs / 0.0025) % 1
    dash = step(0.10, 0.2, st) * step(0.78, 0.68, st) * bump(seam - 0.0019, 0.00026) * ~iscuff
    hole = bump(st - 0.92, 0.08) * bump(seam - 0.0019, 0.0003) * ~iscuff
    ht += 0.00020 * dash - 0.00012 * hole
    # ---- the turned hem of each finger, stitched down
    hd = np.where(on_f, cutat, 1)
    ang = th_all * 0.0085
    st2 = (ang / 0.0024) % 1
    dash2 = step(0.10, 0.2, st2) * step(0.80, 0.70, st2) * bump(hd - 0.0036, 0.00028)
    over = bump(hd - 0.0002, 0.0008) * (0.5 + 0.5 * np.sin(ang / 0.0009 * 2 * np.pi))   # whipped edge
    ht += 0.00018 * dash2 - 0.00022 * bump(hd - 0.0049, 0.0004) + 0.00014 * over
    # ---- the cuff: knitted ribs, a stitched band at its top, a seam down the thumb's side
    arc = ca * 2 * np.pi * cf['r']
    rib = 0.5 + 0.5 * np.cos(ca * 2 * np.pi * 96 + 0.5 * n1)
    knit = np.sin((ct / 0.0011 + 0.25 * np.cos(ca * 2 * np.pi * 96)) * 2 * np.pi)
    low = -0.008
    band = step(low - 0.0006, low + 0.0006, ct)
    kn_h = 0.00022 * rib ** 0.7 + 0.00004 * knit * rib
    bh = 0.00022 + 0.00003 * twill
    cuffh = kn_h * (1 - band) + bh * band - 0.0004 * bump(ct - low, 0.0006) + 0.0002 * n1
    std = (arc / 0.0025) % 1
    dash3 = step(0.10, 0.2, std) * step(0.80, 0.70, std) * bump(ct - low - 0.0022, 0.00028)
    side = np.abs(((ca - 0.30) + 0.5) % 1 - 0.5) * 2 * np.pi * cf['r']
    cuffh += 0.0002 * dash3 - 0.0004 * bump(side, 0.0005) + 0.00025 * bump(side - 0.0014, 0.0008)
    cuffh -= 0.00022 * crease(noise(np.stack([ct, np.cos(ca * 6.283) * 0.010, np.sin(ca * 6.283) * 0.010], -1), 0.008, 92) + 0.15 * n1, 0.24) * np.clip(0.5 + n1, 0, 1)
    ht = np.where(iscuff, cuffh, ht)
    # ---- colours
    CH, GR, BL, KN = rgb(82, 74, 74), rgb(143, 135, 133), rgb(46, 44, 47), rgb(74, 67, 68)
    c = CH * char[..., None] + GR * grey[..., None] + BL * black[..., None] + KN * iscuff[..., None]
    lum = 1 + char * (0.05 * twill + 0.10 * n1 + 0.10 * n0 + 0.10 * n3) + grey * (0.07 * fib + 0.055 * fib2 + 0.07 * n1 + 0.09 * n0 + 0.05 * n2) + black * (0.12 * n1 + 0.16 * (grain - 0.6)) + iscuff * (0.24 * (rib - 0.7) * (1 - band) + 0.1 * n1 + 0.08 * n3)
    c = c * lum[..., None]
    # rubbed pale on the folds and edges, dark and grimy in the creases
    cav = cavity(sh, ht, 7, 0.00022); top = np.clip((ht - sh.blur(ht, 7)) / 0.00022, 0, 1)
    rub = np.clip(0.6 * n1 + 0.7 * n2 + 0.1, 0, 1)
    c = mix(c, rgb(120, 114, 110), black * np.clip(0.55 * top * rub + 0.16 * step(0.35, 0.8, n2) * step(0.1, 0.6, n1), 0, 1))
    c = mix(c, rgb(104, 95, 91), char * 0.30 * top * rub)
    c = c * (1 - (0.45 - 0.2 * grey - 0.22 * char) * cav)[..., None]
    # stains on the grey: a few dark, soft-edged, where wet and dirty hands have been
    blot = step(0.42, 0.75, n0 * 0.9 + 0.35 * n1 + 0.15 * n2) * grey
    c = mix(c, rgb(92, 86, 84), 0.38 * blot)
    c = mix(c, rgb(108, 101, 98), 0.45 * grey * bump(seam, 0.0022))
    lint = step(0.80, 0.9, noise(np.stack([x * 0.3 + y * 0.8, y * 0.3 - z, z + x], -1), (0.0004, 0.0016, 0.0016), 93)) * step(0.1, 0.5, n1)
    c = mix(c, rgb(150, 144, 138), 0.30 * lint * (char + iscuff))
    # thread
    thr = np.clip(dash + dash2 + dash3 * iscuff, 0, 1)
    c = mix(c, rgb(33, 31, 32), 0.9 * np.clip(cord, 0, 1))
    c = mix(c, rgb(84, 79, 77), 0.75 * thr)
    c = mix(c, rgb(30, 28, 29), 0.7 * step(0.0052, 0.0044, hd) * (1 - thr))
    c = c * (1 - 0.6 * hole)[..., None]
    # wet from the fish and the line: darker and smoother toward the fingers, in patches
    wetness = np.where(on_f, step(0.030, 0.004, hd), 0) * 0.8 + 0.35 * step(0.4 * kn, kn, x) * ~iscuff
    wet = step(0.35, 1.0, wetness + 0.30 * n0 + 0.12 * n1)
    c = c * (1 - 0.30 * wet)[..., None]
    rough = 0.88 * char + 0.95 * grey + (0.56 + 0.10 * n1 - 0.10 * top * rub + 0.14 * (1 - grain)) * black + 0.92 * iscuff
    rough = np.where(thr > 0.4, 0.62, rough) - wet * (0.22 * black + 0.30 * char + 0.26 * grey)
    # between the fingers no light comes in
    deep = np.where(on_f, step(0.45, 0.95, np.abs(np.sin(th_all))), 0) * step(0.030, 0.012, hd) * (fw[..., 0] < 0.5)
    ao = (1 - 0.55 * cav) * (1 - 0.35 * deep) * np.where(iscuff, 1 - 0.65 * step(-0.002, 0.007, ct), 1)
    c = c * (0.55 + 0.45 * ao)[..., None]
    print('gloves picture:', round(float(np.median(sh.texel[sh.on])) * 1000, 3), 'mm to a point')
    dbg = np.stack([grey, char, black], -1)
    return webp(sh.spread(np.clip(c, 0, 1)), 86), webp(sh.relief(ht), 88), webp(sh.spread(np.stack([ao, rough, ao * 0], -1)), 82, (N // 2, N // 2)), sh


# ---- all of it -------------------------------------------------------------------------------------------------------
def both(m, c):
    """The left one and its mirror image (or a second one, mirrored), as one mesh for bake.py to write."""
    m, o = m if isinstance(m, list) else (m, m)
    n = len(m['P'])
    swap = np.array([c['slot'][k[:-1] + ('R' if k.endswith('.L') else 'L')] if k[-2:] in ('.L', '.R') else c['slot'][k] for k in c['keep']])
    A2 = np.zeros_like(o['A']); A2[:, swap] = o['A']
    P = np.concatenate([m['P'], o['P'] * [-1, 1, 1]]); N = np.concatenate([m['N'], o['N'] * [-1, 1, 1]])
    out = ready(P, N, np.concatenate([m['uv'], o['uv']]), np.concatenate([m['A'], A2]), np.concatenate([m['T'], o['T'][:, [0, 2, 1]] + n]))
    if 'shade' in m: out['colour'] = (np.clip(np.concatenate([m['shade'], o['shade']]) / 1.1, 0, 1) ** 2.2 * 255).astype('u1')[:, None].repeat(3, 1)
    return out


def ready(P, N, uv, A, T):
    top = np.argsort(-A, 1)[:, :4]
    w = np.maximum(0, np.take_along_axis(A, top, 1)); w /= np.maximum(1e-9, w.sum(1))[:, None]
    return dict(pos=P.astype('<f4'), nor=unit(N).astype('<f4'), uv=uv.astype('<f4'), joints=top.astype('u1'), weights=w.astype('<f4'), idx=T.astype('<u4'), colour=None)


def build(c):
    h = Hand(c)
    ends = finger_ends(h)
    hand, full, cf = glove(h)
    skin = paint_fingers(ends)
    cloth = paint_gloves(h, full, hand, cf)
    g = {k: np.concatenate([hand[k], cf[k] + (len(hand['P']) if k == 'T' else 0)]) for k in ('P', 'N', 'uv', 'A', 'T')}
    shirt = c['shirt']
    arm = Arm(h, shirt)
    halves = [sleeve_mesh(h, arm, sleeve(h, arm, seed)) for seed in (4, 9)]
    long_ = max(q['U'][:, 1].max() for q in halves)
    for q in halves: q['uv'] = q['U'] / [1, long_]
    worn, j = both(halves, c), c['jacket']
    j['idx'] = j['idx'] + len(worn['pos'])
    worn = {z: np.concatenate([worn[z], j[z]]) for z in worn}
    return dict(fingers=(both(ends, c), *skin), gloves=(both(g, c), *cloth[:3]), sleeves=(worn, *paint_sleeves(long_)))


def dress(mats, plain, b):
    """Put the new hands on the man bake.py has made: `b` is everything bake.py knows."""
    V, W, place, longer, n = b['V'], b['W'], b['place'], b['longer'], b['BODY']
    f = b['base']['faceVerts'].reshape(-1, 4).astype(int); fu = b['base']['faceUVs'].reshape(-1, 4).astype(int)
    ok = (f < n).all(1)
    c = dict(P=place(longer(V[:n], W[:n])), W=W[:n], F=f[ok], FU=fu[ok], UV=np.stack([b['base']['uvs'].reshape(-1, 2)[:, 0], 1 - b['base']['uvs'].reshape(-1, 2)[:, 1]], 1).astype(float),
             H=b['H_'] if 'H_' in b else place(b['head']), Tl=place(b['tail']), slot=b['slot'], keep=b['keep'], ARM=b['ARM']['L'], b=b)
    suit = next(x[1] for x in mats if x[0] == 'overalls')
    S, E = (b['place'](b['head'])[c['slot'][q + '.L']] for q in ('upperarm01', 'lowerarm01'))
    # his shirt becomes the jacket: its short sleeves are cut off inside the new long ones, and all but its collar is dyed
    white = (np.abs(suit['uv'] - [0.497, 0.193]) < [0.183, 0.147]).all(1)
    P, idx = suit['pos'].astype(float), suit['idx']
    ax = unit(E - S); M = P * np.stack([np.sign(P[:, 0]), np.ones(len(P)), np.ones(len(P))], 1)
    down = (M - S) @ ax
    armpart = suit['weights'] * np.isin(suit['joints'], [i for q in 'LR' for i in b['ARM'][q]])
    armpart = armpart.sum(1)
    cloth = white[idx].all(1)
    left = cloth & (P[idx][:, :, 0] > 0).all(1) & (armpart[idx] > 0.35).all(1)
    c['shirt'] = P[idx[left]]
    gone = cloth & (down[idx] > 0.070).all(1) & (armpart[idx] > 0.35).all(1)
    neck = b['place'](b['head'])[c['slot']['neck01']]
    collar = white & (np.hypot(P[:, 0], P[:, 2] - neck[2]) < 0.092) & (P[:, 1] > neck[1] - 0.03)
    # (the jacket's body is cut from the sleeves' cloth and drawn with them: wrapped round him, three times across the picture)
    jacket = cloth & ~gone & ~collar[idx].all(1)
    t = idx[jacket].ravel()
    a = np.arctan2(P[t, 0], P[t, 2] - 0.02) / (2 * np.pi)
    a = a.reshape(-1, 3); a = a - np.round(a - a[:, :1])
    JV = np.stack([a.ravel() * 3 + 0.56, 0.16 + (P[t, 1] - P[t, 1].min()) / np.ptp(P[t, 1]) * 0.80], 1)
    c['jacket'] = {**{z: suit[z][t] for z in ('pos', 'nor', 'joints', 'weights')}, 'uv': JV.astype('<f4'), 'idx': np.arange(len(t)).reshape(-1, 3).astype('<u4'), 'colour': np.full((len(t), 3), int((1 / 1.1) ** 2.2 * 255), 'u1')}
    suit['idx'] = idx[~gone & ~jacket].astype('<u4')
    m = build(c)
    out = [x for x in mats if x[0] != 'gloves']
    # nothing of his own arms shows any more
    skin = next(x[1] for x in mats if x[0] == 'skin')
    k = (skin['weights'] * np.isin(skin['joints'], [i for q in 'LR' for i in b['ARM'][q]])).sum(1)
    skin['idx'] = skin['idx'][~(k[skin['idx']] > 0.5).all(1)].astype('<u4')
    for q in (skin, suit):
        used, inv = np.unique(q['idx'], return_inverse=True)
        for z in ('pos', 'nor', 'uv', 'joints', 'weights', 'colour'):
            if q[z] is not None: q[z] = q[z][used]
        q['idx'] = inv.reshape(-1, 3).astype('<u4')
    for name, (mesh, colour, relief, shine) in m.items(): out.append((name, mesh, colour, relief, 1, 'OPAQUE', False, shine))
    return out
