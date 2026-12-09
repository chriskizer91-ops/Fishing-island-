"""Draw a fish model from set views with headless Chromium and three.js (the game's own engine).

Copied from the sword repo's tools/fantasy_weapons_01/render.py and changed for fish:
three.js comes from this repo's node_modules, Chromium from /opt/pw-browsers, and the views are
the fish's own (his painted side faces -Z, head toward +X, back up +Y).

Run:  python3 -I render.py out_prefix model.glb [view ...]
Views:
  his      his painted side (looking from -Z), head to the left, as in his picture
  far      the far side (looking from +Z), the mirrored copy
  top      from above, head to the left, his side at the bottom
  bottom   from below, head to the left, his side at the top
  head     head-on (looking from +X), his side on the right
  three    three-quarter: from the front, above and his side
  bent     from above with the game's swimming bend applied (two moments of the stroke, one picture each)
  bent3    the same bend seen three-quarter
Options (as --name=value): light=<preset> (default "day"; also "below", "behind", "raking", "overhead"),
  size=<px>, bend=<amount> (0.3 gentle swim, 1 thrashing; default 1), bg=<css colour>.
Writes out_prefix_<view>.png.
"""
import base64, os, sys
from playwright.sync_api import sync_playwright

THREE = "/home/user/Fishing-island-/node_modules/three/"
CHROME = "/opt/pw-browsers/chromium"
PAGE = r"""<!DOCTYPE html><html><body style="margin:0;background:BG">
<canvas id=c width=SIZEW height=SIZEH></canvas>
<script type="importmap">{"imports":{"three":"/lib/build/three.module.js"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from '/lib/examples/jsm/loaders/GLTFLoader.js';
const r = new THREE.WebGLRenderer({canvas: document.getElementById('c'), antialias: true, preserveDrawingBuffer: true});
r.outputColorSpace = THREE.SRGBColorSpace;
r.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color('BG');
const hemi = new THREE.HemisphereLight('#f4f1e8', '#8c857a', 1.5); scene.add(hemi);
const key = new THREE.DirectionalLight('#fff4e0', 2.0); scene.add(key);
const rim = new THREE.DirectionalLight('#fff6ea', 0.6); scene.add(rim);
// The game's swimming flex (src/fish/kit.ts, WIGGLE_VERT), copied exactly: x along the body, head at +X.
const uW = { value: new THREE.Vector4(0, 0, 0, 1) };
const WIG = `
float fishXn = clamp((uWiggle.z - position.x) / uWiggle.w, 0.0, 1.0);
float fishPh = uWiggle.x - 5.2 * fishXn;
float fishA = uWiggle.y * uWiggle.w * (0.02 - 0.06 * fishXn + 0.2 * fishXn * fishXn);
float fishDA = uWiggle.y * uWiggle.w * (-0.06 + 0.4 * fishXn);
float fishSlope = -(fishDA * sin(fishPh) - 5.2 * fishA * cos(fishPh)) / uWiggle.w;
`;
function addWiggle(m) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWiggle = uW;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uWiggle;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${WIG}\nobjectNormal.x -= fishSlope * objectNormal.z;\nobjectNormal = normalize(objectNormal);`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += fishA * sin(fishPh);');
  };
  m.customProgramCacheKey = () => 'wig';
  m.needsUpdate = true;
}
const LIGHTS = {   // key light direction (toward the light), in the view's own frame: x right, y up, z toward the camera
  day: [[0.45, 0.8, 0.75], 2.0, 1.5, 0.6],
  overhead: [[0.0, 1.0, 0.15], 2.4, 1.1, 0.0],
  below: [[0.1, -1.0, 0.35], 2.4, 0.6, 0.0],
  behind: [[-0.3, 0.3, -1.0], 2.6, 0.7, 0.0],
  raking: [[-1.0, 0.25, 0.15], 2.8, 0.45, 0.0],
  neutral: [[0.0, 0.25, 1.0], 0.3 * Math.PI, 0.75 * Math.PI, 0.0],
};
window.go = async (url, views, opt) => {
  const gltf = await new GLTFLoader().loadAsync(url);
  const g = gltf.scene; const names = [];
  if (opt.unlit) g.traverse(o => { if (o.isMesh) o.material = new THREE.MeshBasicMaterial({map: o.material.map}); });
  g.traverse(o => { if (o.isMesh) { names.push(o.name); } });
  scene.add(g);
  const box = new THREE.Box3().setFromObject(g); const c = box.getCenter(new THREE.Vector3());
  const sz = box.getSize(new THREE.Vector3());
  const out = {names};
  for (const v of views) {
    const D = {his:[0,0,-1], far:[0,0,1], top:[0,1,0], bottom:[0,-1,0], head:[1,0,0], three:[0.62,0.5,-0.6],
               bent:[0,1,0], bent3:[0.62,0.5,-0.6], back3:[-0.7,0.45,-0.55]}[v];
    const UP = {top:[0,0,1], bent:[0,0,1], bottom:[0,0,-1]}[v] || [0,1,0];
    const dir = new THREE.Vector3(...D).normalize();
    const half = (v === 'head') ? Math.max(sz.y, sz.z) * 0.62 : sz.x * 0.56;
    const W = opt.w, H = opt.h, asp = W / H;
    const cam = new THREE.OrthographicCamera(-half * asp, half * asp, half, -half, half * 0.01, half * 40);
    cam.position.copy(c).addScaledVector(dir, sz.length() * 3);
    cam.up.set(...UP); cam.lookAt(c); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const L = LIGHTS[opt.light || 'day'];
    const ld = new THREE.Vector3(...L[0]).normalize().transformDirection(cam.matrixWorld);
    key.position.copy(ld); key.intensity = L[1]; hemi.intensity = L[2];
    const neutral = (opt.light === 'neutral');
    key.color.set(neutral ? '#ffffff' : '#fff4e0'); hemi.color.set(neutral ? '#ffffff' : '#f4f1e8');
    hemi.groundColor.set(neutral ? '#ffffff' : '#8c857a');
    rim.position.copy(ld.clone().multiplyScalar(-1).add(new THREE.Vector3(0, 0.3, 0))); rim.intensity = L[3];
    if (v.startsWith('bent')) {
      g.traverse(o => { if (o.isMesh) addWiggle(o.material); });
      const len = sz.x; uW.value.set(0, opt.bend ?? 1.0, box.max.x, len);
      // two moments of the stroke, side by side (top half and bottom half of the picture)
      const shots = [];
      for (const ph of [1.2, 1.2 + Math.PI]) {
        uW.value.x = ph; r.render(scene, cam); shots.push(r.domElement.toDataURL('image/png'));
      }
      out[v] = shots;
      g.traverse(o => { if (o.isMesh) { o.material.onBeforeCompile = () => {}; o.material.customProgramCacheKey = () => 'plain'; o.material.needsUpdate = true; } });
      continue;
    }
    r.render(scene, cam);
    out[v] = r.domElement.toDataURL('image/png');
  }
  return out;
};
window.ready = true;
</script></body></html>"""


def render(prefix, glb, views, size=640, height=None, **opt):
    assert os.path.isfile(glb), glb
    W = int(size); H = int(height or size)
    opt = dict(opt); opt["w"] = W; opt["h"] = H
    bg = opt.pop("bg", "#26303a")
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, headless=True,
                              args=["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
                                    "--ignore-gpu-blocklist"])
        try:
            pg = b.new_page(viewport={"width": W, "height": H})
            pg.set_default_timeout(120000)
            msgs = []
            pg.on("console", lambda m: msgs.append(m.text))
            pg.on("pageerror", lambda e: msgs.append(str(e)))

            def route(rt):
                u = rt.request.url.split("http://x", 1)[1]
                if u == "/":
                    rt.fulfill(body=PAGE.replace("SIZEW", str(W)).replace("SIZEH", str(H)).replace("BG", bg),
                               content_type="text/html")
                elif u.startswith("/lib/"):
                    rt.fulfill(path=THREE + u[5:], content_type="text/javascript")
                elif u.startswith("/model.glb"):
                    rt.fulfill(path=glb, content_type="model/gltf-binary")
                else:
                    rt.fulfill(status=404, body="")
            pg.route("http://x/**", route)
            pg.goto("http://x/")
            try:
                pg.wait_for_function("window.ready === true")
                out = pg.evaluate("([v,o]) => window.go('/model.glb', v, o)", [views, opt])
            except Exception:
                print("\n".join(msgs)); raise
        finally:
            b.close()
    files = []
    for k, d in out.items():
        if k == "names":
            continue
        if isinstance(d, list):
            for j, dd in enumerate(d):
                f = f"{prefix}_{k}{j}.png"; open(f, "wb").write(base64.b64decode(dd.split(",", 1)[1])); files.append(f)
        else:
            f = f"{prefix}_{k}.png"; open(f, "wb").write(base64.b64decode(d.split(",", 1)[1])); files.append(f)
    render.last_names = out["names"]
    return files


if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if not x.startswith("--")]
    opt = {}
    for x in sys.argv[1:]:
        if x.startswith("--"):
            k, _, v = x[2:].partition("=")
            try:
                opt[k] = float(v)
            except ValueError:
                opt[k] = v
    print(render(a[0], a[1], a[2:] or ["his", "far", "top", "bottom", "head", "three", "bent"], **opt))
    print("meshes:", render.last_names)
