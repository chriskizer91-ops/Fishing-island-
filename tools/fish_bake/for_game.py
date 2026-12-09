"""Makes the game's copies of the quick picture models: the same pictures, smaller.

    python3 -I tools/fish_bake/for_game.py <fish> [<fish> ...]

Reads dist/quick/<fish>/<size>.webp (made by quick.py) and writes
dist/quick-game/<fish>/<size>.webp, 768 dots wide. The game packs these in
for every fish that has no code-built model (tools/build.mjs).
"""
import os
import sys
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
SRC = os.path.join(ROOT, 'dist', 'quick')
OUT = os.path.join(ROOT, 'dist', 'quick-game')
WIDE = 768

for fish in sys.argv[1:]:
    os.makedirs(os.path.join(OUT, fish), exist_ok=True)
    for name in sorted(os.listdir(os.path.join(SRC, fish))):
        if not name.endswith('.webp'):
            continue
        dst = os.path.join(OUT, fish, name)
        src = os.path.join(SRC, fish, name)
        if os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src):
            continue
        im = Image.open(src).convert('RGBA')
        im = im.resize((WIDE, max(1, round(im.height * WIDE / im.width))), Image.LANCZOS)
        im.save(dst, 'WEBP', quality=80, method=4, exact=True)
