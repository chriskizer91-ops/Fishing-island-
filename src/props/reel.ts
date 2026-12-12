/**
 * The spinning reel as it is seen in the catch close-up, a hand's length from his eyes, modelled on the reel in the
 * owner's video (`reference/videos/catch-landing.mp4`): a dark metal body with polished gold rings, a silver spool
 * wound with pale line, the rotor cup with its two arms and the chrome bail wire, a drag knob on the front, and the
 * handle on the left with a rubber knob. Real metal, so it catches the sky and the sun.
 *
 * Drawn in the rod's own space and in the same place as the simpler reel of Sandcastle Cays (`rod.ts`): the rod along
 * +x, the reel hanging below it (-y), the handle on the -z side; one unit of `size` is that small reel. Its foot sits
 * at `FOOT`, so the rod grows it about that point and hangs it under its reel seat.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** Where the reel's foot meets the reel seat, and the middle of the spool's axis, in the reel's own units. */
export const FOOT = new THREE.Vector3(0.265, -0.0108, 0);
const AX = 0.252; // the body's middle, along the rod
const AY = -0.066; // the spool's axis, below the rod

/** The wound line: fine turns of pale nylon, a little uneven. */
function lineTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 128;
  const g = c.getContext('2d');
  if (!g) return null;
  for (let y = 0; y < 128; y++) {
    const k = 0.78 + 0.22 * Math.abs(Math.sin(y * 1.9)) - (y % 2) * 0.08;
    const v = Math.round(255 * k);
    g.fillStyle = `rgb(${v},${Math.round(v * 1.02)},${Math.round(v * 0.95)})`;
    g.fillRect(0, y, 16, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 6);
  return t;
}

/** A shape turned round the rod's direction (x): `profile` is [along x, radius] pairs, front to back in any order. */
function turned(profile: [number, number][], sides = 48): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(profile.map(([x, r]) => new THREE.Vector2(r, x)), sides);
  g.rotateZ(-Math.PI / 2); // (the lathe turns round y; this lays its axis along x)
  return g;
}

/** A ring of round wire round the x axis, at `x`, of radius `r`. */
function hoop(x: number, r: number, wire: number): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(r, wire, 8, 56);
  g.rotateY(Math.PI / 2);
  g.translate(x, 0, 0);
  return g;
}

/**
 * The reel, as a group in the reel's own units with its foot at `FOOT`. `body` is the body's colour (each rod's own:
 * gunmetal, or gold on the big game rods).
 */
export function createReel(body: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'reel';
  const metal = new THREE.MeshStandardMaterial({ color: body, metalness: 0.85, roughness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x24272b, metalness: 0.8, roughness: 0.34 });
  const silver = new THREE.MeshStandardMaterial({ color: 0xc6ccd2, metalness: 1, roughness: 0.2 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xcaa24e, metalness: 1, roughness: 0.26 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x1a1b1d, metalness: 0, roughness: 0.78 });
  const lineMap = lineTexture();
  const line = new THREE.MeshStandardMaterial({ color: 0xe6ebe0, map: lineMap, roughness: 0.5, metalness: 0 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, y = AY): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  // the foot, a slim plate held in the reel seat, and the leg curving down and back to the body
  const foot = new RoundedBoxGeometry(0.064, 0.0028, 0.011, 2, 0.0012);
  foot.translate(0.265, 0, 0);
  add(foot, metal, FOOT.y);
  const legPath = new THREE.CatmullRomCurve3([new THREE.Vector3(0.266, -0.012, 0), new THREE.Vector3(0.262, -0.03, 0), new THREE.Vector3(0.255, -0.045, 0), new THREE.Vector3(0.252, AY + 0.012, 0)]);
  const leg = new THREE.TubeGeometry(legPath, 16, 0.0052, 16, false);
  leg.scale(1, 1, 0.62); // (flat side to side, as a reel's leg is)
  add(leg, metal, 0);
  // the body: a rounded gear housing, flatter at the sides, with a gold-edged cover on each side
  const housing = new THREE.SphereGeometry(1, 48, 32);
  housing.scale(0.024, 0.021, 0.0168);
  housing.translate(AX - 0.002, 0, 0);
  add(housing, metal);
  for (const side of [1, -1]) {
    const plate = new THREE.CylinderGeometry(0.0128, 0.0136, 0.0022, 48);
    plate.rotateX(Math.PI / 2);
    plate.translate(AX - 0.001, 0, side * 0.0162);
    add(plate, dark);
    const edge = new THREE.TorusGeometry(0.0136, 0.0007, 8, 56);
    edge.translate(AX - 0.001, 0, side * 0.0172);
    add(edge, gold);
  }
  // a gold band round the body where it meets the rotor
  add(hoop(0.27, 0.0128, 0.0011), gold);

  // the rotor: a cup flaring forward round the spool's skirt, dark, with a gold lip
  add(turned([[0.266, 0.0], [0.266, 0.0105], [0.272, 0.0122], [0.28, 0.0175], [0.286, 0.0226], [0.289, 0.0232], [0.289, 0.0215]]), dark);
  add(hoop(0.2885, 0.0228, 0.0009), gold);
  // its two arms reaching forward past the spool, one above, one below, and the bail wire swung over between them
  for (const side of [1, -1]) {
    const arm = new RoundedBoxGeometry(0.02, 0.0042, 0.006, 2, 0.0016);
    arm.rotateZ(side * -0.18);
    arm.translate(0.297, side * 0.0245, 0);
    add(arm, dark);
    const pivot = new THREE.CylinderGeometry(0.0026, 0.0026, 0.0075, 24);
    pivot.rotateX(Math.PI / 2);
    pivot.translate(0.305, side * 0.0262, 0);
    add(pivot, gold);
  }
  const bail = new THREE.TorusGeometry(0.0262, 0.0011, 10, 64, Math.PI);
  bail.rotateZ(-Math.PI / 2);
  bail.rotateY(-Math.PI / 2);
  bail.translate(0.3055, 0, 0);
  add(bail, silver);
  const roller = new THREE.CylinderGeometry(0.0021, 0.0021, 0.005, 20);
  roller.rotateX(Math.PI / 2);
  roller.translate(0.3055, 0.0262, 0.003);
  add(roller, gold);

  // the spool: a silver skirt, the line wound on it, a polished front lip with a gold ring, and the drag knob
  add(turned([[0.2875, 0.0], [0.2875, 0.0222], [0.2905, 0.0224], [0.2905, 0.0192], [0.3095, 0.0192], [0.3095, 0.0224], [0.3125, 0.0222], [0.3135, 0.019], [0.3135, 0.0]]), silver);
  const wound = new THREE.CylinderGeometry(0.0206, 0.0206, 0.019, 64, 1, true);
  wound.rotateZ(-Math.PI / 2);
  wound.translate(0.3, 0, 0);
  add(wound, line);
  add(hoop(0.3128, 0.0204, 0.0008), gold);
  add(turned([[0.3135, 0.0], [0.3135, 0.0105], [0.316, 0.0108], [0.3175, 0.0098], [0.322, 0.0092], [0.3235, 0.0078], [0.3245, 0.0]], 40), rubber);
  add(hoop(0.3175, 0.0103, 0.0007), gold);
  // (ridges for the fingers on the drag knob)
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const rib = new THREE.BoxGeometry(0.0045, 0.0011, 0.0011);
    rib.translate(0.3198, Math.sin(a) * 0.0094, Math.cos(a) * 0.0094);
    add(rib, rubber);
  }

  // the handle, on the left: a hub with a gold cap, the crank arm down, and the knob sticking out
  const hub = new THREE.CylinderGeometry(0.0058, 0.0064, 0.012, 32);
  hub.rotateX(Math.PI / 2);
  hub.translate(AX, 0, -0.024);
  add(hub, metal);
  add(hoop(0, 0.006, 0.0008).rotateY(Math.PI / 2).translate(AX, 0, -0.0302), gold);
  const crank = new RoundedBoxGeometry(0.0072, 0.05, 0.0034, 2, 0.0015);
  crank.translate(AX, -0.021, -0.0315);
  add(crank, metal);
  const knobStem = new THREE.CylinderGeometry(0.0018, 0.0018, 0.006, 16);
  knobStem.rotateX(Math.PI / 2);
  knobStem.translate(AX, -0.044, -0.035);
  add(knobStem, silver);
  const knob = turned([[0, 0], [0, 0.0045], [0.004, 0.0058], [0.012, 0.0062], [0.0165, 0.005], [0.018, 0.003], [0.0182, 0]], 32);
  knob.rotateY(Math.PI / 2); // (its axis out to the side, along -z)
  knob.translate(AX, -0.044, -0.0375);
  add(knob, rubber);
  return group;
}
