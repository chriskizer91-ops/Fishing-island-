"""
Makes the fisherman (models/angler/angler.glb) from MakeHuman's public-domain human body.

The data is the npm package `ara3d-data` 1.4.0 (CC0): MakeHuman's body, clothes, hat, hair and photographed skin.
It is not kept in this repo (100 MB); fetch it into an empty folder and point this at it:

  npm pack ara3d-data@1.4.0 && tar xzf ara3d-data-1.4.0.tgz
  python3 -I tools/angler_bake/bake.py <that folder>/package/assets [out.glb]
  (with --laptop: the man of the laptop edition, models/angler/laptop.glb; his hands and arms are made in laptop.py)

What comes out: one skeleton (metres, y up, feet at 0, facing +z, his left at +x) and a mesh each for skin,
overalls, hat, hair, eyes and boots. Every joint's own axes are the world's axes in the rest pose, so a pose is
simply how far each joint has turned from rest.
"""
import gzip, io, json, struct, sys
import numpy as np
from PIL import Image, ImageFilter

LAPTOP = '--laptop' in sys.argv  # his hands and arms as the laptop edition shows them (laptop.py)
if LAPTOP: sys.argv.remove('--laptop')
SRC, OUT = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else 'models/angler/laptop.glb' if LAPTOP else 'models/angler/angler.glb')
T = {'Uint32Array': '<u4', 'Uint8Array': 'u1', 'Float32Array': '<f4', 'Uint16Array': '<u2'}


def load(name):
    b = gzip.decompress(open(f'{SRC}/{name}.pack', 'rb').read())
    n = struct.unpack('<I', b[4:8])[0]
    j = json.loads(b[8:8 + n])
    start = len(b) - max(a['offset'] + a['length'] * np.dtype(T[a['type']]).itemsize for a in j['arrays'])
    return j['meta'], {a['name']: np.frombuffer(b, T[a['type']], a['length'], start + a['offset']) for a in j['arrays']}


meta, base = load('base')
V = base['positions'].reshape(-1, 3).astype(np.float64).copy()

# ---- the man: a strong, middle-aged, slightly heavy-set man --------------------------------------------------------
tm, ta = load('targets')
KEYS = tm['targets']


def shape(key, k):
    if key not in KEYS or not k:
        if k: print('no such shape:', key)
        return
    o, n, s = KEYS[key]
    d = np.stack([(ta[c + 'lo'][o:o + n].astype(np.int32) | (ta[c + 'hi'][o:o + n].astype(np.int32) << 8)).astype(np.uint16).view(np.int16) for c in 'xyz'], 1) * s
    V[ta['idx'][o:o + n]] += d * k


AGE = {'young': 0.3, 'old': 0.7}
MUSCLE = {'averagemuscle': 0.4, 'maxmuscle': 0.6}
WEIGHT = {'averageweight': 0.7, 'maxweight': 0.3}
for a, ka in AGE.items():
    shape(f'macrodetails/caucasian-male-{a}', ka)
    for m, km in MUSCLE.items():
        for w, kw in WEIGHT.items():
            shape(f'macrodetails/universal-male-{a}-{m}-{w}', ka * km * kw)
            shape(f'macrodetails/height/male-{a}-{m}-{w}-maxheight', ka * km * kw * 0.25)
            shape(f'macrodetails/proportions/male-{a}-{m}-{w}-idealproportions', ka * km * kw * 0.5)
for s in 'lr':  # a working man's hands and forearms
    shape(f'armslegs/{s}-hand-scale-incr', 0.35)
    shape(f'armslegs/{s}-hand-fingers-diameter-incr', 0.55)
    shape(f'armslegs/{s}-lowerarm-muscle-incr', 0.6)

BODY = 13380


def fit(p, m):
    """Lay a garment on the shaped body: each of its points hangs off three of the body's."""
    r = p['refs'].reshape(-1, 3).astype(int)
    w = p['weights'].reshape(-1, 3)
    o = p['offsets'].reshape(-1, 3)
    sc = np.array([abs(V[a][i] - V[b][i]) / den for i, (a, b, den) in enumerate(m['scale'])])
    return (V[r] * w[:, :, None]).sum(1) + o * sc, r, w


# ---- skeleton: only the joints that are wanted; a dropped joint's skin goes to its parent ----------------------------
bones = {b['name']: b for b in meta['bones']}
order = [b['name'] for b in meta['bones']]


def wanted(n):
    s = n.split('.')[0]
    return s in ('root', 'head', 'spine01', 'spine02', 'spine03', 'spine04', 'spine05', 'neck01', 'neck02', 'clavicle', 'shoulder01', 'upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'wrist', 'pelvis', 'upperleg01', 'upperleg02', 'lowerleg01', 'lowerleg02', 'foot') or s.startswith('finger') or s.startswith('metacarpal')


def keeper(n):
    while not wanted(n):
        n = bones[n]['parent']
    return n


keep = []


def add(n):
    if n in keep: return
    p = bones[n]['parent']
    if p: add(keeper(p))
    keep.append(n)


for n in order:
    if wanted(n): add(n)
slot = {n: i for i, n in enumerate(keep)}
toSlot = np.array([slot[keeper(n)] for n in order])
joint = lambda name: V[np.array(meta['joints'][name])].mean(0)
head = np.array([joint(bones[n]['head']) for n in keep])
tail = np.array([joint(bones[n]['tail']) for n in keep])

W = np.zeros((len(V), len(keep)), np.float32)
off = base['wOff']
who = np.repeat(np.arange(len(V)), np.diff(off))
np.add.at(W, (who, toSlot[base['wBone']]), base['wVal'])

# MakeHuman's arms are a little short for this work: the bones are lengthened, and what hangs on them moves along
ARM = {s: np.array([slot[n] for n in keep if n.endswith('.' + s) and n.split('.')[0].rstrip('0123456789-') in ('upperarm', 'lowerarm', 'wrist', 'metacarpal', 'finger')]) for s in 'LR'}
UP, FORE = 0.19, 0.12
seg = {s: (head[slot['upperarm01.' + s]].copy(), head[slot['lowerarm01.' + s]].copy(), head[slot['wrist.' + s]].copy()) for s in 'LR'}


def longer(p, w):
    p = p.copy()
    for s in 'LR':
        S, E, Wr = seg[s]
        k = w[:, ARM[s]].sum(1)[:, None]
        q = p.copy()
        for a, b, f in ((S, E, UP), (E, Wr, FORE)):
            d = b - a
            p += k * np.clip(((q - a) @ d) / (d @ d), 0, 1)[:, None] * d * f
    return p


one = np.eye(len(keep), dtype=np.float32)
up1 = np.array([slot[keeper(bones[n]['parent'])] if bones[n]['parent'] else 0 for n in keep])
head, tail = longer(head, np.maximum(one, 0)), longer(tail, one)

floor = V[:BODY, 1].min()
SCALE = 0.1 * 1.08  # MakeHuman works in decimetres; he stands 1.80 m


def place(p):
    q = p.copy()
    q[:, 1] -= floor
    return q * SCALE


# ---- meshes ---------------------------------------------------------------------------------------------------------
def mesh(pos, weights, fv, fu, uv, drop=None, keepface=None, colour=None):
    pos = longer(pos, weights)
    q = fv.reshape(-1, 4).astype(int)
    qu = fu.reshape(-1, 4).astype(int)
    ok = np.ones(len(q), bool)
    if drop is not None: ok &= ~drop[q].all(1)
    if keepface is not None: ok &= keepface(q)
    q, qu = q[ok], qu[ok]
    # smooth normals over the whole surface, before it is cut at the picture's seams
    n = np.zeros_like(pos)
    fn = np.cross(pos[q[:, 2]] - pos[q[:, 0]], pos[q[:, 3]] - pos[q[:, 1]])
    for i in range(4): np.add.at(n, q[:, i], fn)
    n /= np.maximum(1e-9, np.linalg.norm(n, axis=1))[:, None]
    pair = np.stack([q.ravel(), qu.ravel()], 1)
    u, inv = np.unique(pair, axis=0, return_inverse=True)
    inv = inv.reshape(-1, 4)
    tri = np.concatenate([inv[:, [0, 1, 2]], inv[:, [0, 2, 3]]])
    tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
    w = weights[u[:, 0]]
    top = np.argsort(-w, 1)[:, :4]
    tw = np.take_along_axis(w, top, 1)
    tw = np.maximum(tw, 0)
    tw /= np.maximum(1e-9, tw.sum(1))[:, None]
    t = uv.reshape(-1, 2)[u[:, 1]].copy()
    t[:, 1] = 1 - t[:, 1]
    return dict(pos=place(pos[u[:, 0]]).astype('<f4'), nor=n[u[:, 0]].astype('<f4'), uv=t.astype('<f4'), joints=top.astype('u1'), weights=tw.astype('<f4'), idx=tri.astype('<u4'), colour=None if colour is None else colour[u[:, 0]])


def garment(name, **kw):
    m, p = load('proxies/' + name)
    pos, r, w = fit(p, m)
    gw = np.maximum(0, (W[r] * w[:, :, None]).sum(1))
    return mesh(pos, gw, p['faceVerts'], p['faceUVs'], p['uvs'], **kw), p


drop = np.zeros(len(V), bool)
suit, sp = garment('outfit_male_worksuit01')
boots, bp = garment('shoes_shoes01')
for p in (sp, bp): drop[p['deleteVerts']] = True
def sunhat():
    """The hat with its feather off and its brim let out into a sun hat."""
    m, p = load('proxies/hat_fedora01')
    pos, r, w = fit(p, m)
    f = p['faceVerts'].reshape(-1, 4).astype(int)
    lab = np.arange(len(pos))
    while True:
        lo = lab[f].min(1)
        new = lab.copy()
        for i in range(4): np.minimum.at(new, f[:, i], lo)
        if (new == lab).all(): break
        lab = new
    size = np.bincount(lab, minlength=len(pos))
    print('hat pieces', sorted(size[size > 0].tolist(), reverse=True))
    # the brim let out to an even width all round, whatever the old one was
    lowest = np.percentile(pos[:, 1], 40)
    high = pos[pos[:, 1] > lowest + 0.25]
    c = np.array([0, 0, (high[:, 2].max() + high[:, 2].min()) / 2])
    oldx, oldy, oldz = pos.copy().T
    x, z = pos[:, 0] - c[0], pos[:, 2] - c[2]
    rad, ang = np.hypot(x, z), np.arctan2(x, z)
    bins = ((ang + np.pi) / (2 * np.pi) * 24).astype(int) % 24
    edge = np.array([rad[bins == b].max() if (bins == b).any() else 0 for b in range(24)])
    inner = np.array([rad[(bins == b) & (pos[:, 1] > lowest + 0.12)].max() if ((bins == b) & (pos[:, 1] > lowest + 0.12)).any() else 0 for b in range(24)])
    smoothen = lambda a: (np.roll(a, 1) + 2 * a + np.roll(a, -1)) / 4
    edge, inner = smoothen(edge), smoothen(smoothen(inner))
    # (never inside his head)
    hb = V[:BODY]; hr, ha = np.hypot(hb[:, 0] - c[0], hb[:, 2] - c[2]), np.arctan2(hb[:, 0] - c[0], hb[:, 2] - c[2])
    hh = np.abs(hb[:, 1] - lowest - 0.15) < 0.35
    hbin = ((ha + np.pi) / (2 * np.pi) * 24).astype(int) % 24
    skull = np.array([hr[hh & (hbin == b)].max() if (hh & (hbin == b)).any() else 0 for b in range(24)])
    wide = np.maximum(inner, skull + 0.05)
    wide = np.maximum(wide, smoothen(np.maximum(wide, np.maximum(np.roll(wide, 1), np.roll(wide, -1)))))
    print('hat: crown', inner.round(2).tolist(), 'skull', skull.round(2).tolist())
    at = lambda a: np.interp(ang, -np.pi + (np.arange(24) + 0.5) * 2 * np.pi / 24, a, period=2 * np.pi)
    t = np.clip((rad - at(inner)) / np.maximum(0.05, at(edge) - at(inner)), 0, 1) * (pos[:, 1] < lowest + 0.3)
    want = at(inner) + 0.86 + 0.10 * np.cos(ang) ** 2
    new = np.where(t > 0, at(inner) + t * (want - at(inner)), rad)
    pos[:, 0], pos[:, 2] = c[0] + np.sin(ang) * new, c[2] + np.cos(ang) * new
    # the old brim is folded over on itself: it is cut away, and a clean one put in its place, an upper and an under side
    flat = np.median(pos[t > 0.3, 1])
    near = (t < 0.12) & (pos[:, 1] < lowest + 0.3)
    AN, RN = 48, 6
    a = np.arange(AN) * 2 * np.pi / AN
    ring = lambda v: np.interp(a, -np.pi + (np.arange(24) + 0.5) * 2 * np.pi / 24, v, period=2 * np.pi)
    seat = np.array([np.median(pos[near & (bins == b), 1]) if (near & (bins == b)).any() else flat for b in range(24)])
    seat = ring(smoothen(smoothen(seat)))
    # (the crown's lowest points are drawn in and down to where the brim leaves it)
    high_ = oldy > lowest + 0.12
    low = (t >= 0.12) & ~high_
    pos[high_, 0], pos[high_, 2], pos[high_, 1] = oldx[high_], oldz[high_], oldy[high_]
    pos[low, 0], pos[low, 2] = (c[0] + np.sin(ang) * (at(wide) + 0.02))[low], (c[2] + np.cos(ang) * (at(wide) + 0.02))[low]
    pos[low, 1] = np.interp(ang, a, seat, period=2 * np.pi)[low] - 0.06
    r0, r1 = ring(wide) - 0.10, ring(inner) + 0.86 + 0.10 * np.cos(a) ** 2
    bp, bf = [], []
    for under in (0, 1):
        for q in range(RN + 1):
            k = q / RN
            y = seat * (1 - k) ** 2 + (1 - (1 - k) ** 2) * (flat - 0.02) - 0.16 * k ** 2 + 0.03 * k * np.cos(2 * a) - under * 0.05 * (1 - 0.6 * k)
            rr = r0 + k * (r1 - r0)
            bp.append(np.stack([c[0] + np.sin(a) * rr, y, c[2] + np.cos(a) * rr], 1))
    at_ = lambda under, q, i: (under * (RN + 1) + q) * AN + i % AN
    for i in range(AN):
        for q in range(RN):
            bf.append([at_(0, q, i), at_(0, q + 1, i), at_(0, q + 1, i + 1), at_(0, q, i + 1)])
            bf.append([at_(1, q, i), at_(1, q, i + 1), at_(1, q + 1, i + 1), at_(1, q + 1, i)])
        bf.append([at_(0, RN, i), at_(1, RN, i), at_(1, RN, i + 1), at_(0, RN, i + 1)])
    bp = np.concatenate(bp)
    buv = np.stack([0.34 + 0.07 * (bp[:, 0] - c[0]) / r1.max(), 0.5 + 0.13 * (bp[:, 2] - c[2]) / r1.max()], 1)
    gw = np.maximum(0, (W[r] * w[:, :, None]).sum(1))
    n0, u0 = len(pos), len(p['uvs']) // 2 if np.ndim(p['uvs']) == 1 else len(p['uvs'])
    bf = np.array(bf)
    keep_ = np.concatenate([(size[lab[f[:, 0]]] > 40) & ((t[f] < 0.12) | high_[f]).any(1), np.ones(len(bf), bool)])
    faces, fuv = np.concatenate([f, bf + n0])[keep_], np.concatenate([p['faceUVs'].reshape(-1, 4).astype(int), bf + u0])[keep_]
    gw = np.concatenate([gw, np.repeat(gw[[np.argmax(pos[:, 1])]], len(bp), 0)])
    return mesh(np.concatenate([pos, bp]), gw, faces, fuv, np.concatenate([np.reshape(p['uvs'], (-1, 2)), buv]))


hat = sunhat()
# the hair under the hat is left out: only what shows below the band
hatlow = np.percentile(hat['pos'][:, 1], 45)
hm, hp = load('proxies/hair_short01')
under = fit(hp, hm)[0]
hair, _ = garment('hair_short01', drop=None, keepface=lambda q: (place(under)[q][:, :, 1].max(1) < hatlow - 0.04))
brows, _ = garment('eyebrows_eyebrow001')
eyes, _ = garment('eyes_low-poly')


def gaiter():
    """A sun gaiter: a tube of thin cloth from the collar up over his chin, mouth and nose, tucked under his sunglasses.
    It is laid round the outside of his neck and face, so no features show but the shape of them."""
    B = V[:BODY]
    own = W[:BODY, slot['head']] + W[:BODY, slot['neck01']] + W[:BODY, slot['neck02']]
    el = V[np.array(meta['joints']['eye.L____head'])].mean(0)
    neck, hd = head[slot['neck01']], head[slot['head']]
    lo, hi = neck[1] - 0.28, el[1] - 0.02
    NA, NY = 56, 30
    ys = np.linspace(lo, hi, NY)
    P = B[(own > 0.3) & (B[:, 1] > lo - 0.3) & (B[:, 1] < hi + 0.3)]
    # (and his collar: the foot of the gaiter lies over it)
    sm, sp0 = load('proxies/outfit_male_worksuit01')
    shirt = fit(sp0, sm)[0]
    shirt = shirt[(np.hypot(shirt[:, 0], shirt[:, 2] - neck[2]) < 1.0) & (shirt[:, 1] > lo - 0.1) & (shirt[:, 1] < neck[1] + 0.9)]
    P = np.vstack([P, shirt])
    # the line down the middle of neck and head
    cz = np.interp(ys, [neck[1], hd[1], el[1]], [neck[2] + 0.05, hd[2] + 0.12, hd[2] + 0.35])
    ang = np.arange(NA) / NA * 2 * np.pi
    R = np.zeros((NY, NA))
    for i, y in enumerate(ys):
        q = P[abs(P[:, 1] - y) < 0.13]
        a, r = np.arctan2(q[:, 0], q[:, 2] - cz[i]), np.hypot(q[:, 0], q[:, 2] - cz[i])
        for t in range(NA):
            d = np.abs((a - ang[t] + np.pi) % (2 * np.pi) - np.pi)
            near = d < 0.14
            R[i, t] = (r[near] * np.cos(d[near])).max() if near.any() else 0
    for i in range(NY):  # (a gap in the points is filled from its neighbours)
        z = R[i] == 0
        if z.any() and (~z).any(): R[i, z] = np.interp(np.flatnonzero(z), np.flatnonzero(~z), R[i, ~z], period=NA)

    def soft(a, n):
        for _ in range(n):
            a = a * 0.5 + (np.roll(a, 1, 1) + np.roll(a, -1, 1)) * 0.25
            b = np.vstack([a[:1], a, a[-1:]])
            a = b[1:-1] * 0.5 + (b[:-2] + b[2:]) * 0.25
        return a
    # cloth stretched over him: it bridges the hollows and never cuts into him
    C = soft(np.maximum(R, soft(R, 6)), 2)
    C = np.maximum(C, R) + 0.045
    C = soft(C, 1)
    # bunched in soft rings round the neck, smooth over the face
    v = np.linspace(0, 1, NY)[:, None]
    ring = np.clip((0.5 - v) / 0.4, 0, 1)
    C += ring * (0.05 + 0.045 * np.sin(v * 46 + 1.3 * np.sin(ang[None] * 2 + 0.6) + 0.7 * np.sin(ang[None] * 3)))
    C += np.clip((0.3 - v) / 0.3, 0, 1) * 0.05
    # the top edge: high on the nose, dipping under the glasses, over the tops of the ears behind
    top = np.zeros(NA)
    f = np.abs((ang + np.pi) % (2 * np.pi) - np.pi)
    top = -0.03 - 0.13 * np.exp(-((f - 0.62) / 0.34) ** 2) - 0.02 * (f > 1.2)
    pos = np.zeros((NY + 1, NA, 3))
    for i in range(NY):
        pos[i, :, 0], pos[i, :, 2] = np.sin(ang) * C[i], cz[i] + np.cos(ang) * C[i]
        pos[i, :, 1] = ys[i] + top * (i / (NY - 1)) ** 2
    pos[NY] = pos[NY - 1]  # a turned-in hem
    pos[NY, :, 0] *= 0.95
    pos[NY, :, 2] = cz[-1] + (pos[NY - 1, :, 2] - cz[-1]) * 0.95
    p3 = pos.reshape(-1, 3)
    # it moves with the skin under it
    w = np.stack([W[:BODY][((B - x) ** 2).sum(1).argsort()[:6]].mean(0) for x in p3])
    w[:, [i for i in range(len(keep)) if keep[i] not in ('head', 'neck01', 'neck02', 'spine01')]] = 0
    quads, uvs, uvq = [], [], []
    for i in range(NY + 1):
        for t in range(NA + 1): uvs.append((t / NA, 0.02 + 0.96 * i / NY))
    for i in range(NY):
        for t in range(NA):
            n = (t + 1) % NA
            quads.append((i * NA + t, i * NA + n, (i + 1) * NA + n, (i + 1) * NA + t))
            uvq.append((i * (NA + 1) + t, i * (NA + 1) + t + 1, (i + 1) * (NA + 1) + t + 1, (i + 1) * (NA + 1) + t))
    # the face under it is left out
    inner = np.interp(B[:, 1], ys, cz)
    a = np.arctan2(B[:, 0], B[:, 2] - inner)
    edge = hi + np.interp(np.abs(a), np.linspace(0, np.pi, 40), np.interp(np.linspace(0, np.pi, 40), f[:NA // 2 + 1], top[:NA // 2 + 1]))
    drop[:BODY] |= (own > 0.3) & (B[:, 1] < edge - 0.1) & (B[:, 1] > lo + 0.3)
    return mesh(p3, w, np.array(quads), np.array(uvq), np.array(uvs))


def gloves():
    """Cotton deck gloves with a rubber-dipped palm and fingers, worn for big fish: his own hands, a few millimetres larger."""
    out = []
    B, faces = V[:BODY], base['faceVerts'].reshape(-1, 4).astype(int)
    n = np.zeros_like(B)
    fn = np.cross(B[faces[:, 2]] - B[faces[:, 0]], B[faces[:, 3]] - B[faces[:, 1]])
    for i in range(4): np.add.at(n, faces[:, i], fn)
    n /= np.maximum(1e-9, np.linalg.norm(n, axis=1))[:, None]
    hand = np.zeros(BODY)
    palm = np.zeros(BODY)
    for s in 'LR':
        own = W[:BODY, [slot[k] for k in keep if k.endswith('.' + s) and k.split('.')[0].rstrip('0123456789-') in ('wrist', 'metacarpal', 'finger')]].sum(1)
        S0, E0, W0 = (joint(f'{j}.{s}____head') for j in ('upperarm01', 'lowerarm01', 'wrist'))
        along = W0 - E0; far = np.linalg.norm(along); along /= far
        up = (B - W0) @ along  # (how far past the wrist, decimetres)
        arm = W[:BODY, ARM[s]].sum(1) > 0.5
        cuff = arm & (up > -0.45)
        hand = np.where(cuff, 1, hand)
        a, b, c = joint(f'finger2-1.{s}____head') - W0, joint(f'finger5-1.{s}____head') - W0, 0
        pn = np.cross(a, b); pn /= np.linalg.norm(pn); pn *= -1 if s == 'L' else 1
        knuckle = (joint(f'finger3-1.{s}____head') - W0) @ along
        palm = np.where(cuff, np.maximum(np.clip((n @ pn) * 1.6 + 0.35, 0, 1) * np.clip((up + 0.1) / 0.3, 0, 1), np.clip((up - knuckle * 0.92) / 0.12, 0, 1)), palm)
        # knitted cloth is thicker at the cuff
        thick = 0.028 + 0.03 * np.clip((-0.05 - up) / 0.2, 0, 1)
        B = np.where(cuff[:, None], B + n * thick[:, None], B)
    knit, rubber = np.array([128, 140, 146]), np.array([205, 92, 26])
    # (colours painted on the points are read as light, not as a picture's values)
    col = (((knit * (1 - palm[:, None]) + rubber * palm[:, None]) / 255) ** 2.2 * 255).astype('u1')
    ok = hand > 0
    return mesh(B, W[:BODY], base['faceVerts'], base['faceUVs'], base['uvs'], keepface=lambda q: ok[q].all(1), colour=col)


def cloth(size=512):
    """The gaiter's cloth: sea blue fading to pale, printed with faint fish scales, finely knitted."""
    y, x = np.mgrid[0:size, 0:size] / size
    n = 26
    r = np.floor(y * n)
    cx = (x * n * 1.7 + 0.5 * (r % 2)) % 1 - 0.5
    cy = (y * n) % 1
    d = np.hypot(cx, cy * 0.9)
    rim = np.exp(-((d - 0.52) / 0.05) ** 2)
    t = np.clip(1 - y, 0, 1)[..., None]
    col = np.array([0.17, 0.42, 0.52]) * (1 - t) + np.array([0.52, 0.70, 0.74]) * t
    knit = 1 + 0.035 * np.sin(x * size * 1.6) * np.sin(y * size * 1.6)
    col = col * (1 - 0.22 * rim[..., None]) * knit[..., None]
    return jpg(Image.fromarray((np.clip(col, 0, 1) * 255).astype('u1')), 84)


wrap = gaiter()
mitts = gloves()
skin = mesh(V[:BODY], W[:BODY], base['faceVerts'], base['faceUVs'], base['uvs'], drop=drop)


def glasses():
    """A pair of plain wraparound sunglasses, set on his eyes."""
    el, er = V[np.array(meta['joints']['eye.L____head'])].mean(0), V[np.array(meta['joints']['eye.R____head'])].mean(0)
    face = V[:BODY]
    mid = (el + er) / 2
    near = face[(abs(face[:, 0]) < 0.12) & (abs(face[:, 1] - mid[1]) < 0.1)]
    zf = near[:, 2].max() + 0.02  # the bridge of the nose
    pos, quads = [], []
    half = abs(el[0]) * 2.28
    def strip(top, bot, n0, n1, thick, curve):
        """A curved plate from x0 to x1, its edges given by top(x) and bot(x), wrapping back round the face."""
        xs = np.linspace(n0, n1, 15)
        o = len(pos)
        for x in xs:
            z = zf - curve(x)
            for yy, dz in ((top(x), 0), (bot(x), 0), (bot(x), -thick), (top(x), -thick)): pos.append((x, mid[1] + yy, z + dz))
        for i in range(len(xs) - 1):
            a, b = o + i * 4, o + i * 4 + 4
            for k in range(4): quads.append((a + k, a + (k + 1) % 4, b + (k + 1) % 4, b + k))
        quads.append((o, o + 3, o + 2, o + 1)); e = o + (len(xs) - 1) * 4
        quads.append((e, e + 1, e + 2, e + 3))
    wrap = lambda x: 0.62 * (abs(x) / half) ** 2.6
    lens = len(quads)
    for s in (1, -1):
        lo, hi = sorted((s * 0.085, s * half * 0.985))
        r = lambda x: np.clip((abs(x) - 0.085) / (half - 0.085), 0, 1)
        strip(lambda x: 0.13 - 0.02 * r(x), lambda x: 0.10 - 0.33 * np.sin(np.pi * np.clip(r(x) * 0.86 + 0.08, 0, 1)) ** 0.6, lo, hi, 0.02, wrap)
    frame = len(quads)
    strip(lambda x: 0.165 - 0.02 * (x / half) ** 2, lambda x: 0.115 - 0.02 * (x / half) ** 2, -half, half, 0.045, lambda x: wrap(x) - 0.012)
    # the arms, back to the ears
    for s in (1, -1):
        o = len(pos)
        z0 = zf - wrap(half)
        for z, dy in ((z0, 0), (z0 - 1.05, -0.03), (z0 - 1.25, -0.16)):
            for yy, dx in ((0.155, 0), (0.11, 0), (0.11, 0.03), (0.155, 0.03)): pos.append((s * (half + dx), mid[1] + yy + dy, z))
        for i in range(2):
            a, b = o + i * 4, o + i * 4 + 4
            for k in range(4): quads.append((a + k, a + (k + 1) % 4, b + (k + 1) % 4, b + k))
    P = np.array(pos)
    w = np.zeros((len(P), len(keep)), np.float32); w[:, slot['head']] = 1
    def part(q):
        q = np.array(q)
        # flat faces: every face keeps its own corners
        pp = P[q.ravel()]
        idx = np.arange(len(pp))
        return mesh(pp, w[q.ravel()], idx, idx, np.zeros((len(pp), 2)))
    return part(quads[lens:frame]), part(quads[frame:])


def jpg(im, q=82):
    b = io.BytesIO()
    im.convert('RGB').save(b, 'WEBP', quality=q, method=6)
    return b.getvalue()


def tex(name, size, fn=None, q=82, alpha=False):
    im = Image.open(f'{SRC}/textures/{name}')
    im = im.convert('RGBA' if alpha else 'RGB')
    if fn: im = fn(im)
    im = im.resize((size, size), Image.LANCZOS)
    if alpha:
        b = io.BytesIO(); im.save(b, 'WEBP', quality=q, method=6); return b.getvalue()
    return jpg(im, q)


def dye(rgb, mixk=1.0, gamma=1.0):
    """Recolour cloth: keep its light and shade, change its colour. White cloth (the shirt) is left as an off-white."""
    def f(im):
        a = np.asarray(im).astype(np.float32) / 255
        lum = a @ np.array([0.3, 0.55, 0.15], np.float32)
        sat = a.max(2) - a.min(2)
        k = np.clip((sat - 0.06) / 0.1, 0, 1)[..., None] * mixk
        ref = np.median(lum[sat > 0.15]) if (sat > 0.15).any() else 0.5
        col = (lum / max(ref, 0.05))[..., None] ** gamma * (np.array(rgb, np.float32) / 255)
        white = a * np.array([0.86, 0.84, 0.78], np.float32)
        return Image.fromarray((np.clip(col * k + white * (1 - k), 0, 1) * 255).astype('u1'))
    return f


def straw(im):
    a = np.asarray(im.convert('L')).astype(np.float32) / 255
    a = a / np.median(a)
    return Image.fromarray((np.clip((0.55 + 0.45 * a)[..., None] * np.array([0.80, 0.66, 0.42], np.float32), 0, 1) * 255).astype('u1'))


def tanned(im):
    """Weathered: a little redder and darker than the photograph, with stubble on the jaw left to the shading."""
    a = np.asarray(im).astype(np.float32) / 255
    g = a.mean(2, keepdims=True)
    a = (a - g) * 1.12 + g
    a = np.clip(a, 0, 1) ** 1.18 * np.array([0.97, 0.88, 0.82], np.float32)
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype('u1'))


def relief(name, size, strength):
    """Fine skin relief (creases, knuckles, pores) read from the light and dark of the photograph."""
    im = Image.open(f'{SRC}/textures/{name}').convert('L')
    a = np.asarray(im).astype(np.float32) / 255
    lo = np.asarray(im.filter(ImageFilter.GaussianBlur(9))).astype(np.float32) / 255
    h = a - lo
    h = np.asarray(Image.fromarray(h).resize((size, size), Image.BOX))
    gx = np.roll(h, -1, 1) - np.roll(h, 1, 1)
    gy = np.roll(h, -1, 0) - np.roll(h, 1, 0)
    # (the hands are at the bottom of the picture: their creases are kept deep, the face is left smoother)
    k = np.full_like(h, 0.3)
    k[int(size * 0.79):, int(size * 0.35):int(size * 0.72)] = 1.0
    k = k * strength
    n = np.stack([-gx * k, gy * k, np.ones_like(h)], 2)
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return jpg(Image.fromarray(((n * 0.5 + 0.5) * 255).astype('u1')), 88)


SKIN = 'skin_middleage_caucasian_male_bare.jpg'
shades, rims = glasses()
mats = [
    ('skin', skin, tex(SKIN, 2048, tanned, 80), relief(SKIN, 1024, 14), 0.62, 'OPAQUE', False),
    ('overalls', suit, tex('outfit_male_worksuit01.jpg', 1024, dye((74, 84, 58)), 80), tex('outfit_male_worksuit01_normal.jpg', 1024, q=80), 0.85, 'OPAQUE', True),
    ('hat', hat, tex('outfit_fedora01.jpg', 512, straw, 82), tex('outfit_fedora01_normal.jpg', 512, q=80), 0.9, 'OPAQUE', True),
    ('hair', hair, tex('hair_short01.png', 512, q=75, alpha=True), None, 0.7, 'MASK', True),
    ('brows', brows, tex('eyebrow_eyebrow001.png' if False else __import__('os').path.basename(sorted(__import__('glob').glob(f'{SRC}/textures/*eyebrow001*'))[0]), 256, alpha=True), None, 0.8, 'MASK', True),
    ('eyes', eyes, None, None, 0.15, 'OPAQUE', False),
    ('shades', shades, None, None, 0.08, 'OPAQUE', True),
    ('rims', rims, None, None, 0.45, 'OPAQUE', True),
    ('gaiter', wrap, cloth(), None, 0.82, 'OPAQUE', True),
    ('gloves', mitts, None, relief(SKIN, 512, 7), 0.86, 'OPAQUE', True),
    ('boots', boots, tex('outfit_shoes01.jpg', 512, q=78), None, 0.6, 'OPAQUE', True),
]
PLAIN = {'gloves': [1, 1, 1], 'eyes': [0.75, 0.72, 0.68], 'shades': [0.02, 0.025, 0.03], 'rims': [0.03, 0.03, 0.035]}
if LAPTOP:
    import importlib.util, os
    spec = importlib.util.spec_from_file_location('laptop', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'laptop.py'))
    laptop = importlib.util.module_from_spec(spec); spec.loader.exec_module(laptop)
    mats = laptop.dress(mats, PLAIN, globals())
# ---- write the glb --------------------------------------------------------------------------------------------------
blob, views, accs, images, textures, materials, meshes, nodes = b'', [], [], [], [], [], [], []


def view(b):
    global blob
    blob += b'\0' * (-len(blob) % 4)
    views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(b)})
    blob += b
    return len(views) - 1


def acc(a, ct, ty, mm=False, norm=False):
    d = {'bufferView': view(a.tobytes()), 'componentType': ct, 'count': len(a) if ty != 'SCALAR' else a.size, 'type': ty}
    if mm: d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
    if norm: d['normalized'] = True
    accs.append(d)
    return len(accs) - 1


def weigh(w):
    """How much each joint moves a point. (Rounded to a byte they no longer add up to one, which moves points by up to
    4 mm; the laptop edition, seen close, has them finer and always adding up.)"""
    if not LAPTOP: return acc((w * 255).round().astype('u1'), 5121, 'VEC4', norm=True)
    k = np.floor(w.astype(np.float64) * 65535).astype(np.int64)
    k[:, 0] += 65535 - k.sum(1)
    return acc(k.astype('<u2'), 5123, 'VEC4', norm=True)


def texture(b):
    images.append({'bufferView': view(b), 'mimeType': 'image/webp'})
    textures.append({'extensions': {'EXT_texture_webp': {'source': len(images) - 1}}})
    return len(textures) - 1


H = place(head)
for i, n in enumerate(keep):
    p = keeper(bones[n]['parent']) if bones[n]['parent'] else None
    nodes.append({'name': n, 'translation': (H[i] - (H[slot[p]] if p else 0)).round(6).tolist(), 'children': [], 'extras': {'tail': (place(tail)[i] - H[i]).round(5).tolist()}})
for i, n in enumerate(keep):
    p = bones[n]['parent']
    if p: nodes[slot[keeper(p)]]['children'].append(i)
for n in nodes:
    if not n['children']: del n['children']
ibm = np.tile(np.eye(4, dtype='<f4'), (len(keep), 1, 1))
ibm[:, 3, :3] = -H
skinj = {'joints': list(range(len(keep))), 'skeleton': slot['root'], 'inverseBindMatrices': acc(ibm.reshape(-1, 16), 5126, 'MAT4')}
for name, m, col, nor, rough, alpha, two, *shine in mats:
    mt = {'name': name, 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': rough}, 'alphaMode': alpha, 'doubleSided': two}
    if col: mt['pbrMetallicRoughness']['baseColorTexture'] = {'index': texture(col)}
    if name in PLAIN: mt['pbrMetallicRoughness']['baseColorFactor'] = PLAIN[name] + [1]
    if nor: mt['normalTexture'] = {'index': texture(nor)}
    if alpha == 'MASK': mt['alphaCutoff'] = 0.45
    if shine:  # (red: how much light gets in; green: how rough)
        t = {'index': texture(shine[0])}
        mt['pbrMetallicRoughness']['metallicRoughnessTexture'] = mt['occlusionTexture'] = t
    materials.append(mt)
    uvq = m['uv']
    small = len(m['pos']) < 65536
    prim = {'attributes': {'POSITION': acc(m['pos'], 5126, 'VEC3', True), 'NORMAL': acc(np.pad((m['nor'] * 127).round().astype('i1'), ((0, 0), (0, 1))), 5120, 'VEC3', norm=True), 'TEXCOORD_0': acc(uvq, 5126, 'VEC2'), 'JOINTS_0': acc(m['joints'], 5121, 'VEC4'), 'WEIGHTS_0': weigh(m['weights'])}, 'indices': acc(m['idx'].ravel().astype('<u2' if small else '<u4'), 5123 if small else 5125, 'SCALAR'), 'material': len(materials) - 1}
    views[accs[prim['attributes']['NORMAL']]['bufferView']]['byteStride'] = 4
    if m['colour'] is not None: prim['attributes']['COLOR_0'] = acc(np.pad(m['colour'], ((0, 0), (0, 1)), constant_values=255), 5121, 'VEC4', norm=True)
    meshes.append({'name': name, 'primitives': [prim]})
    nodes.append({'name': 'mesh:' + name, 'mesh': len(meshes) - 1, 'skin': 0})
    print(f"{name:9} {len(m['pos']):6} points {len(m['idx']):6} triangles  picture {len(col or b'') // 1024} KB relief {len(nor or b'') // 1024} KB")
roots = [slot['root']] + list(range(len(keep), len(nodes)))
g = {'asset': {'version': '2.0', 'generator': 'tools/angler_bake'}, 'extensionsUsed': ['EXT_texture_webp'], 'extensionsRequired': ['EXT_texture_webp'], 'scene': 0, 'scenes': [{'nodes': roots}], 'nodes': nodes, 'meshes': meshes, 'materials': materials, 'textures': textures, 'images': images, 'skins': [skinj], 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}
j = json.dumps(g, separators=(',', ':')).encode()
j += b' ' * (-len(j) % 4)
blob += b'\0' * (-len(blob) % 4)
open(OUT, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(blob)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
print('height', round(float(place(V[:BODY])[:, 1].max()), 3), 'm;', len(keep), 'joints;', OUT, (28 + len(j) + len(blob)) // 1024, 'KB')
for n in ('shoulder01.L', 'upperarm01.L', 'lowerarm01.L', 'wrist.L', 'finger3-1.L', 'finger3-3.L'): print(n, H[slot[n]].round(3))
