// Builds the hand viewer (lab/hand-viewer.ts) into one page: dist/hand-viewer.html.
//
//   node tools/build-hand-viewer.mjs
import * as esbuild from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
mkdirSync(join(root, 'dist'), { recursive: true });
const built = await esbuild.build({ entryPoints: [join(root, 'lab/hand-viewer.ts')], bundle: true, minify: true, format: 'iife', target: ['es2020'], write: false, logLevel: 'warning' });
const code = built.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The hand</title>
<meta name="claude:search" content="A 3D model of a gloved hand from a fishing game, shown large on a sea-green background. Drag to turn it, pinch or scroll to zoom, and press buttons to curl the fingers into poses: flat, relaxed, reaching, gripping a fish's jaw, a fist. A switch shows the hand holding a fish up by its lower jaw.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;600&family=Barlow+Condensed:wght@600&display=swap" rel="stylesheet">
<style>
/* VOICE: a quiet workshop turntable; the hand is the whole show.
   IDEA: a model on a stand in a sea-lit studio, turned by hand.
   PICTURE: the hand itself, filling the screen, lit like the boat's deck.
   COLOUR and TYPE: deep sea teal ground, pale sand ink, one coral accent; Barlow Condensed titles, Barlow text.
   LAYOUT: full-screen stage, title top left, pose buttons in one wrapping row at the bottom. */
:root{color-scheme:dark;--bg:#0d3f46;--deep:#072a30;--ink:#f1eadb;--soft:#b9cfcc;--accent:#ff8a65}
*{box-sizing:border-box;min-width:0}
html,body{margin:0;height:100%}
body{background:radial-gradient(120% 90% at 60% 35%,#2b8d93 0%,var(--bg) 55%,var(--deep) 100%);color:var(--ink);font:16px/1.5 Barlow,system-ui,sans-serif;overflow:hidden}
#stage{position:fixed;inset:0}
#stage canvas{display:block;width:100%;height:100%;touch-action:none;cursor:grab}
#stage canvas:active{cursor:grabbing}
header{position:fixed;z-index:2;top:0;left:0;padding:18px max(4vw,16px);pointer-events:none;max-width:560px}
h1{font:600 clamp(32px,5vw,48px)/1.05 "Barlow Condensed",Barlow,sans-serif;margin:0;text-wrap:balance}
header p{margin:6px 0 0;color:var(--soft);font-size:15px}
#wait{position:fixed;z-index:1;inset:0;display:grid;place-items:center;color:var(--soft);font-size:17px}
body.ready #wait{display:none}
nav{position:fixed;z-index:2;left:0;right:0;bottom:0;display:flex;flex-wrap:wrap;gap:8px;justify-content:center;padding:14px max(4vw,12px) calc(14px + env(safe-area-inset-bottom));background:linear-gradient(transparent,rgba(4,26,30,.65))}
button{font:600 16px Barlow,sans-serif;color:var(--ink);background:rgba(7,42,48,.72);border:1.5px solid rgba(241,234,219,.28);border-radius:999px;min-height:44px;padding:0 18px;cursor:pointer}
button:hover{border-color:rgba(241,234,219,.6)}
button:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
button[aria-pressed=true]{background:var(--ink);color:var(--deep);border-color:var(--ink)}
#hold[aria-pressed=true]{background:var(--accent);border-color:var(--accent);color:#2a120a}
.sep{width:1px;background:rgba(241,234,219,.25);margin:4px 4px}
#note{position:fixed;z-index:2;right:max(4vw,16px);top:22px;margin:0;color:var(--soft);font-size:13px;pointer-events:none}
@media(max-width:600px){#note{display:none}button{padding:0 14px;font-size:15px}}
</style>
</head>
<body>
<header><h1>The hand</h1><p>The hand that lifts the fish, in the dark fingerless glove from your video. Drag to turn it; pinch or scroll to come closer.</p></header>
<p id="note"></p>
<div id="stage"></div>
<div id="wait">Shaping the hand…</div>
<nav aria-label="Poses">
<button data-pose="flat" aria-pressed="false">Flat</button>
<button data-pose="relaxed" aria-pressed="true">Relaxed</button>
<button data-pose="reaching" aria-pressed="false">Reaching</button>
<button data-pose="lipGrip" aria-pressed="false">Jaw grip</button>
<button data-pose="fist" aria-pressed="false">Fist</button>
<span class="sep" aria-hidden="true"></span>
<button id="hold" aria-pressed="false">Holding the fish</button>
</nav>
<script>setTimeout(function(){${code}},30)</script>
</body>
</html>
`;
const out = join(root, 'dist/hand-viewer.html');
writeFileSync(out, page);
console.log('built', out, Math.round(page.length / 1024), 'KB');
