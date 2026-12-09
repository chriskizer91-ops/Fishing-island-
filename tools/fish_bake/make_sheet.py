"""The proof sheet models/dorado/dorado-sheet.jpg: for each size, his picture above the game model drawn from the
same angle; then the far side, from above, from below, head-on, three-quarter and the bent swimming view from
above; then the same fish lit from other directions, as painted and with the broad painted light evened out;
then the numbers.

Run:  python3 -I make_sheet.py         (reads models/dorado/manifest.json; draws with render.py)
"""
import json, os, sys, textwrap
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from render import render

REPO = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(REPO, "models", "dorado")
ART = os.path.join(REPO, "reference", "dorado")
WORK = "/tmp/claude-0/s/894596899525/scratchpad/fish_bake/work"
TMP = "/tmp/claude-0/s/894596899525/scratchpad/fish_bake/sheet"
BGC = "#26303a"; BG = (38, 48, 58); INK = (240, 236, 226); SOFT = (178, 186, 196); GOLD = (236, 190, 100)
W = 1080


def font(sz, bold=False):
    for f in (["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"] if bold else []) + \
             ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]:
        if os.path.exists(f):
            return ImageFont.truetype(f, sz)
    return ImageFont.load_default()


def bbox_of(im, tol=14):
    a = np.asarray(im.convert("RGB")).astype(int)
    m = np.abs(a - np.array(BG)).sum(-1) > tol
    m = nd.binary_opening(m, iterations=1)
    ys, xs = np.nonzero(m)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


def fit(im, w, h, margin=6, pad_box=None):
    b = bbox_of(im) if pad_box is None else pad_box
    c = im.crop(b); k = min((w - 2 * margin) / c.width, (h - 2 * margin) / c.height)
    c = c.resize((max(1, int(c.width * k)), max(1, int(c.height * k))), Image.LANCZOS)
    out = Image.new("RGB", (w, h), BG); out.paste(c, ((w - c.width) // 2, (h - c.height) // 2))
    return out


def picture_on_bg(path):
    a = np.asarray(Image.open(path).convert("RGBA")).astype(np.float32)
    f = a[..., 3:] / 255.0
    rgb = a[..., :3] * f + np.array(BG, np.float32) * (1 - f)
    al = a[..., 3] > 128
    ys, xs = np.nonzero(al)
    return Image.fromarray(rgb.astype(np.uint8)), (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)


def label(d, xy, text, size=17, fill=SOFT, anchor="la"):
    d.text(xy, text, font=font(size), fill=fill, anchor=anchor)


def block(m):
    size = m["id"]; glb = os.path.join(OUT, m["file"]); even = os.path.join(WORK, f"{size}-even.glb")
    pre = os.path.join(TMP, size)
    S = 1200
    render(pre, glb, ["his"], size=S, light="neutral")
    render(pre, glb, ["far", "top", "bottom", "head", "three", "bent"], size=S)
    lights = [("below", "lit from below"), ("raking", "lit low from the head end"), ("overhead", "from above, sun overhead")]
    for lt, _ in lights:
        v = "top" if lt == "overhead" else "his"
        render(pre + f"_p_{lt}", glb, [v], size=900, light=lt)
        render(pre + f"_e_{lt}", even, [v], size=900, light=lt)
    pic, pb = picture_on_bg(os.path.join(ART, size + ".png"))
    ren = Image.open(pre + "_his.png").convert("RGB")
    rb = bbox_of(ren)
    fw = W - 20
    ph = round(fw * (pb[3] - pb[1]) / (pb[2] - pb[0]))
    rh = round(fw * (rb[3] - rb[1]) / (rb[2] - rb[0]))
    tile_w, tile_h = 352, 210
    lt_h = 150
    H = 56 + (ph + 30) + (rh + 30) + 2 * (tile_h + 30) + 34 + 2 * (lt_h + 28) + 120
    B = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(B)
    d.text((12, 12), f"{m['name']}", font=font(30, True), fill=INK)
    label(d, (W - 12, 22), f"{m['length_m']:.2f} m long (proposal)", 18, GOLD, "ra")
    y = 56
    B.paste(pic.crop(pb).resize((fw, ph), Image.LANCZOS), (10, y)); y += ph + 2
    label(d, (12, y), "His picture"); y += 28
    B.paste(ren.crop(rb).resize((fw, rh), Image.LANCZOS), (10, y)); y += rh + 2
    label(d, (12, y), "Game model, same angle (his painted side), plain white light"); y += 28
    names = [("far", "far side (the mirror)"), ("top", "from above"), ("bottom", "from below"),
             ("head", "head-on"), ("three", "three-quarter"), ("bent", "swimming bend, from above")]
    for k, (v, lb) in enumerate(names):
        cx = 6 + (k % 3) * (tile_w + 4); cy = y + (k // 3) * (tile_h + 30)
        if v == "bent":
            a = Image.open(pre + "_bent0.png").convert("RGB"); b = Image.open(pre + "_bent1.png").convert("RGB")
            ba, bb = bbox_of(a), bbox_of(b)
            box = (min(ba[0], bb[0]), min(ba[1], bb[1]), max(ba[2], bb[2]), max(ba[3], bb[3]))
            t1 = fit(a, tile_w, tile_h // 2, 3, box); t2 = fit(b, tile_w, tile_h // 2, 3, box)
            tile = Image.new("RGB", (tile_w, tile_h), BG); tile.paste(t1, (0, 0)); tile.paste(t2, (0, tile_h // 2))
        else:
            tile = fit(Image.open(f"{pre}_{v}.png").convert("RGB"), tile_w, tile_h)
        B.paste(tile, (cx, cy))
        label(d, (cx + tile_w // 2, cy + tile_h + 3), lb, 16, SOFT, "ma")
    y += 2 * (tile_h + 30) + 4
    label(d, (12, y), "His painting has its light painted in. Under other light:  top row as painted,  "
                      "bottom row with the broad light and dark evened out", 16, INK); y += 30
    for row, tag in ((0, "p"), (1, "e")):
        for k, (lt, lb) in enumerate(lights):
            v = "top" if lt == "overhead" else "his"
            im = Image.open(f"{pre}_{tag}_{lt}_{v}.png").convert("RGB")
            cx = 6 + k * (tile_w + 4)
            B.paste(fit(im, tile_w, lt_h), (cx, y))
            label(d, (cx + tile_w // 2, y + lt_h + 2), ("as painted, " if tag == "p" else "evened, ") + lb, 15, SOFT, "ma")
        y += lt_h + 28
    sz = m["size_m"]
    nt = m["node_triangles"]
    lines = [f"Sculpt {m['sculpt_triangles']:,} triangles  ->  game model {m['triangles']:,} triangles     "
             f"File {m['file_kb']:,} KB",
             "Parts: " + ", ".join(f"{k.replace('fin_', '')} {v:,}" for k, v in nt.items()),
             f"Size {sz[0]*100:.1f} long x {sz[1]*100:.1f} tall x {sz[2]*100:.1f} cm across (fins spread).  "
             f"Colour 1024 px JPEG q85, normal map 1024 px JPEG q80."]
    label(d, (12, y + 4), lines[0], 19, GOLD)
    label(d, (12, y + 32), lines[1], 15, SOFT)
    label(d, (12, y + 56), lines[2], 15, INK)
    return B.crop((0, 0, W, y + 90))


def main():
    os.makedirs(TMP, exist_ok=True)
    man = json.load(open(os.path.join(OUT, "manifest.json")))
    blocks = [block(m) for m in sorted(man["sizes"], key=lambda m: -m["length_m"])]
    head = Image.new("RGB", (W, 104), BG); d = ImageDraw.Draw(head)
    d.text((12, 12), "Gilded River Dorado  -  picture-to-model test", font=font(32, True), fill=INK)
    label(d, (12, 60), "Sculpted from his picture (1 to 3 million triangles), baked onto a light game model.", 17)
    label(d, (12, 80), "Sizes are proposals.", 17)
    Ht = head.height + sum(b.height + 16 for b in blocks)
    S = Image.new("RGB", (W, Ht), BG); S.paste(head, (0, 0)); y = head.height
    for b in blocks:
        S.paste(b, (0, y)); y += b.height + 16
        ImageDraw.Draw(S).line([(12, y - 8), (W - 12, y - 8)], fill=(80, 92, 106), width=2)
    out = os.path.join(OUT, "dorado-sheet.jpg")
    S.save(out, quality=88)
    print(out, S.size)


if __name__ == "__main__":
    main()
