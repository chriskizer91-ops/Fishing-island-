# Fish bake: the picture-to-model method, for fish

These scripts turn the owner's painted fish pictures in `reference/<species>/` into 3D game models in
`models/<species>/`. They are the sword method from his other repo (`Fantasy-item-modeling-resource-`,
`tools/fantasy_weapons_01/`): cut out, sculpt in fine detail (1 to 3 million triangles), paint from the picture,
thin to a light game model and bake, save and check. What changed for a fish is written at the top of `fishkit.py`.

So far there is one species: the Gilded River Dorado (`dorado.py`), in three sizes.

## The quick way: `quick.py`

`python3 -I tools/fish_bake/quick.py` turns all 74 pictures into 3D models in about half a minute, with no hand
work: the picture on both sides of a rounded body with thin fins. It reads only the picture's outline (how is
explained at the top of the file), so there is no fine sculpt, no painted back or belly and no hinged fins. Each
model is the picture (WebP, at most 1024 px wide) plus a small "shape" picture, about 90 KB together, written to
`dist/quick/`; the model itself is put together in the browser (`quickModel` in `lab/gallery.ts`). A few fish need
a hint the outline can't give (the `HINTS` table). `node tools/build-gallery.mjs` packs them, the careful dorado
and the fish built in code into one page, `dist/fish-gallery.html`; `node tools/gallery-look.mjs` photographs it.

The rest of this page is the careful way, one species at a time.

## Files

| File | What it does |
| --- | --- |
| `dorado.py` | The dorado: how each of his three pictures was read (body lines, fins, head lines, eye, mouth), the width of the real fish, the sizes (proposals). Builds the sculpt, paints it, makes the game model, bakes and saves. |
| `fishkit.py` | The fish tools: outline column by column, fin cut-outs, filling in the skin under the paired fins, the body loft with a real head (gill cover, jaw, eye, mouth), fin sheets, hinged paired fins, painting the back and belly, the mirrored texture layout. |
| `lib17.py` | Shared tools copied from the sword repo (painting helpers, simplifying, baking, GLB writing), with three small changes noted at its top. |
| `render.py` | Draws a model with headless Chromium and three.js: his side, far side, from above, from below, head-on, three-quarter, and the game's own swimming bend (`bent`, `bent3`), under several lights. |
| `make_manifest.py` | Writes `models/<species>/manifest.json` (sizes marked as proposals, triangles, file sizes, hinges). |
| `make_sheet.py` | The proof sheet `dorado-sheet.jpg`: his picture above the model from the same angle, six more views, the light comparison, the numbers. |
| `run_all.sh` | Rebuilds all three sizes, the manifest and the sheet (about a minute). |

## Run them

```
pip install --break-system-packages trimesh fast-simplification xatlas pygltflib manifold3d scipy pillow numpy playwright
cd tools/fish_bake
./run_all.sh
```

three.js comes from this repo's `node_modules/three`; Chromium from `/opt/pw-browsers/chromium`. The
million-triangle sculpts are never saved; the numbers and the evened-light variants go to the scratch folder named
in `fishkit.py` (`WORK`).

## What each GLB holds

One root node, then `body`, `fin_dorsal`, `fin_adipose`, `fin_tail`, `fin_anal`, `fin_pelvic_l`, `fin_pelvic_r`,
`fin_pectoral_l`, `fin_pectoral_r` (`_l` = his painted left side, `_r` = the mirrored far side). Head toward +X, back
up +Y, painted side toward -Z, metres, origin at the centre of the bounding box. No part has an offset of its own,
so the game's swimming bend (worked out from position along the body) moves fins and body together. Each paired fin
has `hinge_point` and `hinge_axis` in its extras for flapping it. One 1024 px colour JPEG (q85) and one 1024 px normal
map JPEG (q80), shared by all parts; the far side uses the same texture as his side (a mirror), which doubles the
detail the texture can hold.

## A second species

Copy `dorado.py`, then read the new pictures: the column ranges of each fin, a box round each paired fin and its
hinge, the gill cover line, the jaw lines, eye, nostril and mouth, the tail's root, and the real fish's width along
the body. `fishkit.py`, `render.py` and the sheet work as they are.
