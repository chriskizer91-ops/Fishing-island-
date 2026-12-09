"""Write models/dorado/manifest.json from the numbers each build saved in the scratch folder.

Run:  python3 -I make_manifest.py
"""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(REPO, "models", "dorado")
WORK = "/tmp/claude-0/s/894596899525/scratchpad/fish_bake/work"

NOTE = ("Lengths are proposals, snout to tail tips, waiting for the owner's word. Each GLB: one root node, then the "
        "named parts body, fin_dorsal, fin_adipose, fin_tail, fin_anal, fin_pelvic_l, fin_pelvic_r, fin_pectoral_l, "
        "fin_pectoral_r (l = his painted left side, r = the mirrored far side). Head toward +X, back up +Y, painted "
        "side toward -Z, metres, origin at the centre of the bounding box. No part has an offset of its own, so the "
        "game's swimming bend (by position along the body) moves fins and body together. Paired fins carry "
        "hinge_point and hinge_axis in their node extras, for flapping them. One 1024 px colour JPEG (q85) and one "
        "1024 px normal map JPEG (q80), shared by all parts.")


def main():
    items = []
    for size in ("baby", "adult", "massive"):
        p = os.path.join(WORK, f"{size}.json")
        if not os.path.exists(p):
            continue
        d = json.load(open(p))
        d["file_kb"] = round(os.path.getsize(os.path.join(OUT, d["file"])) / 1024)
        d["texture"] = dict(colour="1024 px JPEG q85", normal="1024 px JPEG q80",
                            note="his side and the far side share the same texture (mirror)")
        items.append(d)
    man = dict(species="dorado", game_name="Gilded River Dorado", real_fish="golden dorado (Salminus brasiliensis)",
               method="picture to sculpt to baked game model (tools/fish_bake)", note=NOTE, sizes=items)
    json.dump(man, open(os.path.join(OUT, "manifest.json"), "w"), indent=1)
    print(os.path.join(OUT, "manifest.json"), [(d["id"], d["triangles"], d["file_kb"]) for d in items])


if __name__ == "__main__":
    main()
