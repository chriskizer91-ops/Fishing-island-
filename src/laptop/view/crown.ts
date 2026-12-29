/**
 * Water thrown up, for the laptop edition: what a big fish does when it crashes back in (from the owner's own video).
 * A ragged crown of thin clear sheets rises all round it and leans outward; its edge runs out into fingers, ropes and
 * beads; one or two long tongues of water are flung aside; the hollow it leaves closes with a white boil; a wide mist
 * of tiny drops hangs over it all and the last of it lies on the water as a torn ring of froth.
 *
 * All of it moves in the drawing program. Every bit of water is thrown from the ring at its own moment with its own
 * speed and then simply falls, so a burst is only a few numbers (where, how old, how big, which way, which seed).
 * Five draws for up to four bursts: the froth lying on the sea, the water (sheets, tongues, ropes), the white lumps,
 * the mist and the drops.
 */
import * as THREE from 'three';
import { laterTexture, paintedFirst } from '../../props/closeup';

const BURSTS = 4;
/** How long a burst lasts, in its own time (a burst from a small fish is quicker). */
const LIFE = 2.6;
const DROPS = 2000;
const MIST = 9000;
const PUFFS = 1500;
/** The splash of a metre of fish is this much wider than the fish (measured in the video). */
const WIDE = 1.32;

// ---- what the bits of a burst are, and how they fly -----------------------------------------------------------------
const FLY = /* glsl */ `
precision highp float;
attribute vec4 iAt;   // where it broke the surface, and its age (s)
attribute vec4 iHow;  // its size, strength, and the way the fish was going
attribute float iSeed;
uniform float uHide;
uniform sampler2D tFroth;
const float TAU = 6.2831853;
float hash(float n) { return fract(sin(n * 91.3458 + iSeed * 47.853) * 43758.5453); }
float wave(float x, float k) { // smooth noise along a line, -1 to 1
  float i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(hash(i + k * 17.0), hash(i + 1.0 + k * 17.0), f) * 2.0 - 1.0;
}
float round1(float a, float n, float k) { // the same round a ring of n steps, a from 0 to 1, without a seam
  float x = a * n, i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(hash(mod(i + n, n) + k * 17.0), hash(mod(i + 1.0 + n, n) + k * 17.0), f) * 2.0 - 1.0;
}
/** Smooth uneven noise over the water itself, two at once, each about -0.5 to 0.5. */
vec2 uneven(vec2 at, float round2) { // (x goes round in round2 steps; 0 = it does not)
  vec2 i = floor(at), f = at - i;
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float x1 = i.x + 1.0;
  if (round2 > 0.5) { i.x = mod(i.x + round2, round2); x1 = mod(x1 + round2, round2); }
  vec4 k = vec4(i.x + i.y * 57.0, x1 + i.y * 57.0, i.x + (i.y + 1.0) * 57.0, x1 + (i.y + 1.0) * 57.0);
  vec4 h = fract(sin(k * 12.9898 + iSeed * 78.233) * 43758.5453), g = fract(h * 91.731 + 0.37);
  vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
  return vec2(dot(h, w), dot(g, w)) - 0.5;
}
float T() { return iAt.w / sqrt(iHow.x); } // its own time: small splashes are over sooner
/** From the burst's own space (x is the way the fish was going, 1 = its length) to the world. */
vec3 toWorld(vec3 p) {
  vec2 d = iHow.zw;
  return iAt.xyz + iHow.x * vec3(p.x * d.x - p.z * d.y, p.y, p.x * d.y + p.z * d.x);
}
vec3 turn(vec3 n) { vec2 d = iHow.zw; return vec3(n.x * d.x - n.z * d.y, n.y, n.x * d.y + n.z * d.x); }

float power() { return sqrt(clamp(iHow.y, 0.05, 2.0)); }
/** How many fingers the crown has. */
float count() { return floor(8.0 + 5.0 * hash(3.0)); }
/** The middle of finger c, and how strong it is. */
vec2 finger(float c) {
  float h = hash(c * 3.1 + 11.0), g = hash(c * 5.7 + 12.0);
  // (one long one at least, and another somewhere across from it)
  float n = count(), first = floor(hash(21.0) * n), second = mod(first + 2.0 + floor(hash(22.0) * (n - 4.0)), n);
  float far = abs(c - first) < 0.5 ? 1.0 : abs(c - second) < 0.5 ? 0.8 : 0.0;
  return vec2(c + 0.5 + 0.72 * (g - 0.5), max(far, 0.08 + 0.62 * h * h * h));
}
/** How far the water at angle a (0..1 round the ring) is drawn up into a finger. */
vec4 fingers(float a) { // (and how far off its middle is, in turns; which it is; and how wholly the water is its own)
  float n = count(), x = a * n, i = floor(x), f = 0.0, next2 = 0.0, mid = 0.0, which = 0.0;
  for (float k = -1.0; k < 1.5; k += 1.0) {
    float c = mod(i + k + n, n);
    vec2 g = finger(c);
    float off = i + k + (g.x - c) - x, d = abs(off) / (0.4 + 0.45 * hash(c + 60.0));
    float e = max(0.0, 1.0 - d), s = g.y * (0.24 * e * e + 0.76 * pow(e, 8.0)); // a low skirt, and a thin spire
    if (s > f) { next2 = f; f = s; mid = off / n; which = c; } else next2 = max(next2, s);
  }
  // (between two fingers the water goes to neither)
  return vec4(f, mid, which, smoothstep(0.0, 0.6, (f - next2) / max(f, 0.001)));
}
/** The speed (out, up) the ring throws water at, at angle a and t0 after the start. */
vec2 thrown(float a, float t0, float f) {
  float web = max(0.95, 1.85 + 0.95 * round1(a, 5.0, 1.0) + 0.3 * cos(a * TAU));
  float up = (web + 2.4 * f) * exp(-t0 * 5.0);
  float outward = (0.72 + 0.55 * f + 0.22 * round1(a, 7.0, 2.0)) * (1.0 - 1.2 * t0);
  return vec2(outward, up) * power();
}
/** Where the water thrown at angle a, t0 after the start, is at time t. */
vec3 ringAt(float a, float t0, float t) {
  vec4 fm = fingers(a);
  float f = fm.x, ang = a * TAU;
  vec2 v = thrown(a, t0, f);
  float fly = t - t0;
  vec2 r = vec2(0.36, 0.25) + 0.5 * sqrt(max(t0, 0.0)) * vec2(0.6, 0.7);
  r *= 0.6 + 0.4 * power();
  r *= 1.0 + 0.08 * round1(a, 9.0, 5.0);
  vec2 dir = vec2(cos(ang), sin(ang));
  vec2 way = normalize(dir / r * vec2(r.y, r.y) + dir * 0.4);
  vec3 p = vec3(dir.x * r.x, 0.0, dir.y * r.y);
  // (the crown leans the way the fish was going; a finger wanders as it is drawn out)
  float wander = f * fm.w * (wave(t0 * 34.0, 107.0 + fm.z) * 0.55 + (hash(fm.z + 140.0) - 0.5) * 0.9);
  p.xz += (way * v.x + vec2(0.38, 0.0) * power() + vec2(-way.y, way.x) * wander) * fly;
  p.y = v.y * fly - 4.9 * fly * fly;
  // nothing thrown is even: every part of it goes its own way a little, more the longer it flies
  vec2 u1 = uneven(vec2(a * 14.0, t0 * 9.0 ), 14.0), u2 = uneven(vec2(a * 34.0, t0 * 24.0  + 30.0), 34.0);
  vec2 off = u1 * 0.8 + u2 * 0.3;
  p.xz += (way * off.x + vec2(-way.y, way.x) * off.y) * fly * power();
  p.y += (u1.y * 0.7 + u2.x * 0.35) * fly * power();
  // a finger draws itself together into a rope as it goes
  p.xz += vec2(-way.y, way.x) * fm.y * fm.w * TAU * (0.4 + v.x * fly) * 0.94 * smoothstep(0.0, 0.17, fly) * exp(-t0 * 4.0) * smoothstep(0.0, 0.1, f);
  return p;
}
/** A tongue flung aside: x across it (-1..1), t0 since it started. */
vec3 tongueAt(float x, float t0, float t, float j) {
  float h = hash(j + 100.0), a = (j < 0.5 ? 0.42 + 0.2 * h : j < 1.5 ? 0.12 + 0.16 * h : 0.7 + 0.2 * h) * TAU;
  if (hash(130.0) > 0.5) a = -a;
  vec2 dir = vec2(cos(a), sin(a)), side = vec2(-dir.y, dir.x);
  float big = j < 0.5 ? 1.0 : 0.55 + 0.4 * hash(j + 104.0);
  float fly = t - t0, s = 1.0 - t0 / 0.4;
  float sp = big * power() * (1.0 - (j < 0.5 ? 0.24 : 0.5) * pow(abs(x), 1.5)) * (1.0 - 0.42 * t0 / 0.4) * (1.0 + 0.1 * wave(x * 2.3, 20.0 + j) + 0.05 * wave(x * 7.0, 24.0 + j));
  float wide = (j < 0.5 ? 0.46 * (1.0 - 0.8 * s * s) : 0.2 * (1.0 - 0.95 * s * s));
  vec2 at = dir * vec2(0.36, 0.27) + side * x * (j < 0.5 ? 0.09 : 0.04);
  vec2 out2 = dir * (1.55 + 0.35 * hash(j + 108.0)) * sp + side * (x * wide + 0.3 * (hash(j + 110.0) - 0.5) + 0.12 * wave(t0 * 14.0, 26.0 + j));
  vec3 p = vec3(at.x, 0.0, at.y);
  p.xz += out2 * fly;
  vec2 u1 = uneven(vec2(x * 1.3 + j * 9.0, t0 * 11.0 + 60.0), 0.0), u2 = uneven(vec2(x * 3.4 + j * 9.0, t0 * 26.0 + 90.0), 0.0);
  p.xz += (dir * (u1.x * 0.6 + u2.x * 0.3) + side * (u1.y * 0.9 + u2.y * 0.35)) * fly;
  // (hollow across, like a gutter, and rolling over as it goes)
  p.y = (3.05 - 0.35 * x * (hash(j + 112.0) - 0.5) + 0.35 * x * x) * sp * fly - 4.9 * fly * fly + (u1.y * 0.6 + u2.x * 0.3) * fly;
  return p;
}
`;

const WATER_VERT = /* glsl */ `
${FLY}
attribute float part; // 0 the crown, 3 and up the tongues, 10 and up the ropes
varying vec3 vWorld, vNormal2, vAcross;
varying vec2 vMat;  // the place in the water itself, so its pattern is carried along with it
varying vec4 vHow;  // along it (0 foot, 1 tip), how much a finger, how thin it is drawn, time since thrown
varying vec3 vKind; // froth, rope, how high over the sea
void main() {
  float t = T(), sz = iHow.x;
  float fine = pow(sz, -0.45); // (thicknesses do not shrink as fast as the splash does)
  vec3 p, n, across = vec3(1.0, 0.0, 0.0);
  vKind = vec3(0.0);
  bool gone = uHide > 0.5 || sz <= 0.0;
  if (part < 9.5) {
    float along = 1.0 - abs(position.y), side = position.y < 0.0 ? -1.0 : 1.0;
    bool ring = part < 0.5;
    float t1 = t - (ring ? 0.0 : 0.02 + 0.03 * (part - 3.0));
    float te = ring ? 0.24 : 0.4;
    gone = gone || t1 <= 0.0;
    float span = min(max(t1, 0.001), te), t0 = span * (1.0 - along);
    float a = position.x, e = 0.0035, et = 0.012 * span + 0.0005;
    float b = t0 > et ? -1.0 : 1.0;
    vec3 pa, pt;
    float f = 0.0;
    if (ring) {
      p = ringAt(a, t0, t1);
      pa = ringAt(a + e, t0, t1) - ringAt(a - e, t0, t1);
      pt = (ringAt(a, t0 + et * b, t1) - p) * b;
      f = fingers(a).x;
      vMat = vec2(a * 3.0, t0 * 2.4 + iSeed);
    } else {
      float j = part - 3.0;
      gone = gone || (j > 0.5 && hash(j + 140.0) > (j > 1.5 ? 0.45 : 0.8));
      p = tongueAt(a, t0, t1, j);
      pa = tongueAt(a + e * 8.0, t0, t1, j) - tongueAt(a - e * 8.0, t0, t1, j);
      pt = (tongueAt(a, t0 + et * b, t1, j) - p) * b;
      f = 0.35 + 0.3 * (1.0 - a * a);
      vMat = vec2(a * (j < 0.5 ? 0.34 : 0.16) + j * 0.43, t0 * 3.0 + j * 0.31 + iSeed);
    }
    n = normalize(cross(pt, pa) + vec3(0.0, 1.0e-6, 0.0));
    across = normalize(pa + vec3(1.0e-6, 0.0, 0.0));
    float thick = mix(0.004, 0.0022, along) + 0.0085 * smoothstep(0.15, 0.9, f) * along;
    thick *= sqrt(clamp((1.0 - along) / 0.07, 0.0, 1.0)) * fine;
    p += n * side * thick;
    // round the lip the wall turns over
    n = normalize(n * side * clamp((1.0 - along) / 0.05, 0.05, 1.0) - normalize(pt + 1.0e-6) * (1.0 - clamp((1.0 - along) / 0.05, 0.0, 1.0)));
    // (how far it has been drawn out: the thinner, the sooner it tears)
    float drawn = length(cross(pa, pt)) / (et * (ring ? 2.0 * e : 16.0 * e));
    vHow = vec4(along, f, ring ? drawn / 5.0 : drawn / 0.9, t1);
    vKind.x = ring ? 0.0 : 0.35;
  } else {
    // a rope: a finger's tip drawn out further, which thins, wavers and pulls itself into beads
    float k = part - 10.0, ang = position.x * TAU;
    float bead = floor(position.y / 5.0 + 0.01), phi = (position.y - bead * 5.0 - 2.0) * 0.5; // -1..1 along each bead
    float n0 = count(), c = mod(k, n0);
    vec2 g = finger(c);
    float a = g.x / n0, f = fingers(a).x, again = step(n0, k);
    a += again * (hash(k + 200.0) - 0.5) * 0.12;
    float t1 = t - again * 0.03;
    gone = gone || t1 <= 0.004;
    vec3 s0 = ringAt(a, 0.0, 1.0), foot = ringAt(a, 0.0, 0.0);
    vec3 vel = s0 - foot + vec3(0.0, 4.9, 0.0);
    float longer = (0.18 + 0.5 * hash(k + 205.0)) * (0.6 + again * 0.5);
    vec3 pull = vel * longer * t1;
    float len = max(length(pull), 1.0e-4);
    vec3 along = pull / len;
    float q0 = (bead + 0.5) / 13.0, lot = hash(k * 13.0 + bead + 220.0);
    float cut = smoothstep(0.14, 0.4, t1 + q0 * 0.16 + (lot - 0.5) * 0.12) * smoothstep(0.0, 0.1, q0);
    float thin = (0.0068 - 0.004 * q0) * (0.65 + 0.6 * hash(k + 215.0)) * fine * smoothstep(0.0, 0.05, t1);
    float round2 = thin * (0.7 + 1.5 * lot * lot), half2 = len / 26.0;
    // each length of the rope draws itself up into a drop
    float reach = mix(half2, min(half2, round2 * (1.0 + 0.8 * hash(k + bead * 3.0 + 260.0))), cut);
    float q = q0 + (lot - 0.5) * 0.05 * cut + phi * reach / len;
    float ends = sqrt(max(0.0, 1.0 - phi * phi));
    float rad = mix(thin * (0.8 + 0.4 * wave(q * 31.0, 95.0 + k)), round2 * ends, cut) * smoothstep(1.0, 0.97, q);
    vec3 off = vec3(wave(q * 4.0, 30.0 + k), wave(q * 4.0, 50.0 + k), wave(q * 4.0, 70.0 + k)) * 0.24 * q
             + vec3(wave(q * 11.0, 31.0 + k), wave(q * 11.0, 51.0 + k), wave(q * 11.0, 71.0 + k)) * 0.04 * q
             + (vec3(lot, hash(lot * 91.0), hash(lot * 57.0 + 3.0)) - 0.5) * 0.3 * smoothstep(0.75, 1.0, cut);
    p = foot + (vel * (1.0 + longer * q) + off) * t1 - vec3(0.0, 4.9 * t1 * t1, 0.0);
    vec3 u = normalize(cross(along, vec3(0.3, 0.2, 0.9))), w = cross(along, u);
    n = u * cos(ang) + w * sin(ang);
    p += n * rad;
    n = normalize(mix(n, n * ends + along * phi, cut));
    vMat = vec2(position.x * 0.1 + k * 0.17, q * 0.7 + iSeed);
    vHow = vec4(1.0, 1.0, t1, t1);
    vKind = vec3(0.25, 1.0, 0.0);
  }
  vKind.z = p.y * sz;
  vWorld = toWorld(p);
  vNormal2 = turn(n);
  vAcross = turn(across);
  gl_Position = gone ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

/** What water in the air looks like: shared by the sheets and the drops. */
const LOOK = /* glsl */ `
precision highp float;
uniform sampler2D tFroth, tBehind;
uniform samplerCube tSky;
uniform float uBehind, uSkyOn;
uniform vec2 uScreen;
uniform vec3 uSun, uSunLight, uSkyLight, uTeal;
vec3 sky(vec3 r) {
  float up = clamp(r.y, 0.0, 1.0);
  vec3 s = mix(vec3(0.42, 0.62, 0.78), vec3(0.1, 0.26, 0.55), sqrt(up)) * uSkyLight * 1.3;
  if (uSkyOn > 0.5) s = textureCube(tSky, vec3(r.x, max(r.y, 0.02), r.z)).rgb;
  // (looking down into it, it mirrors the sea)
  return mix(uTeal, s, smoothstep(-0.12, 0.12, r.y));
}
float glint(vec3 n, vec3 v, float tight) {
  return pow(max(dot(n, normalize(uSun + v)), 0.0), tight);
}
vec3 behind(vec3 n, float bend) {
  vec2 uv = gl_FragCoord.xy / uScreen + (mat3(viewMatrix) * n).xy * bend;
  return texture2D(tBehind, clamp(uv, 0.002, 0.998)).rgb;
}
`;

const WATER_FRAG = /* glsl */ `
${LOOK}
varying vec3 vWorld, vNormal2, vAcross;
varying vec2 vMat;
varying vec4 vHow;
varying vec3 vKind;
void main() {
  vec3 eye = cameraPosition - vWorld;
  float dist = length(eye);
  vec3 v = eye / dist, n = normalize(vNormal2);
  if (dot(n, v) < 0.0) n = -n;
  float along = vHow.x, fing = vHow.y, age = vHow.w, froth = vKind.x, rope = vKind.y;
  // the pattern in the water: a lace of threads between thin clear panes, drawn out along the way it was thrown
  vec4 a = texture2D(tFroth, vMat), b = texture2D(tFroth, vMat * vec2(1.9, 1.6) + 0.37), c = texture2D(tFroth, vMat * vec2(4.3, 3.3) + 0.71);
  // (as it ages the panes go first and leave the threads)
  float lace = a.r * 0.6 + b.r * 0.4, threads = smoothstep(0.15, 0.45, age) * (1.0 - froth);
  float cloud = a.g * 0.6 + b.g * 0.4;
  float body = cloud * mix(0.62, 0.45, threads) + lace * mix(0.38, 0.62, threads);
  // it is eaten away from the top edge down as it ages; fingers hold together longest
  float eat = 0.02 + 0.86 * smoothstep(0.1, 0.62, age) + 0.34 * smoothstep(0.55, 1.0, along) * (1.0 - 0.6 * smoothstep(0.1, 0.5, fing) * (1.0 - smoothstep(0.2, 0.4, age)))
            - 0.2 * smoothstep(0.04, 0.4, fing) * (1.0 - smoothstep(0.2, 0.42, age)) - 0.1 * (1.0 - along) - 0.1 * froth;
  if (froth > 0.3) { // (a tongue also frays along its sides)
    eat = 0.08 + 0.5 * smoothstep(0.2, 0.7, age) + 0.42 * smoothstep(0.45, 1.0, along) + 0.6 * smoothstep(0.27, 0.0, fing - 0.35);
  }
  eat += 0.3 * smoothstep(1.4, 3.6, vHow.z) * smoothstep(0.1, 0.25, age);
  eat += 0.45 * smoothstep(0.3, 0.0, along) * smoothstep(0.22, 0.42, age - (froth > 0.3 ? 0.16 : 0.0));
  float left = body - eat;
  float px = max(fwidth(left), 1.0e-4);
  float there = mix(smoothstep(0.0, max(0.11, px * 1.5), left), 1.0, rope);
  there *= 1.0 - smoothstep(0.6, 0.85, age) * (1.0 - rope);
  // (its foot melts into the sea, and once it has left the water it frays there too)
  there *= mix(0.15 + 0.85 * smoothstep(0.0, 0.075, vKind.z + (cloud - 0.5) * 0.09), 1.0, rope);
  if (there <= 0.004) discard;
  float rim = (1.0 - smoothstep(0.02, 0.13, left)) * (1.0 - rope);
  // the surface is dented by the same pattern: thick threads, thin panes, a round lip at every torn edge
  vec3 across = normalize(vAcross - n * dot(vAcross, n)), down = cross(n, across);
  vec2 tilt = (vec2(a.g, a.a) - vec2(0.5, 0.35)) * 0.7 + (vec2(b.a, b.g) - vec2(0.35, 0.5)) * 0.7 + (vec2(c.g, c.a) - vec2(0.5, 0.35)) * 0.45;
  n = normalize(n + (across * tilt.x + down * tilt.y) * (1.0 - 0.7 * rope));
  float facing = clamp(dot(n, v), 0.0, 1.0);
  float fres = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
  float facing2 = 1.0 - facing;
  // where it is white: torn, thick or full of air
  float air = smoothstep(0.42, 0.78, lace * 0.62 + cloud * 0.4 + froth * 0.16 + c.g * 0.1 + 0.08 * fing);
  air = clamp(air * 0.72 + rim * 0.5 + froth * 0.2 + 0.13 + 0.22 * (1.0 - smoothstep(0.04, 0.3, age)), 0.0, 1.0);
  air = mix(air, 0.25 + 0.75 * smoothstep(0.25, 0.7, facing2) * (0.35 + 0.65 * b.g), rope);
  float sunny = 0.35 + 0.65 * smoothstep(-0.5, 0.9, dot(n, uSun));
  float grain = 0.74 + 0.26 * smoothstep(0.25, 0.8, c.g * 0.6 + b.g * 0.4 + 0.25 * c.r);
  vec3 white = (uSunLight * vec3(0.93, 1.0, 1.06) * sunny * 0.92 + uSkyLight * (0.55 + 0.25 * n.y)) * mix(vec3(0.74, 0.9, 0.94), vec3(1.0), air) * grain;
  // the clear part: what is behind it, bent; until there is a picture of that, only a thin tint
  float clearA = 0.1;
  vec3 pane = uTeal * 1.25;
  if (uBehind > 0.5) {
    pane = behind(n, 0.11 / max(dist, 0.5)) * vec3(0.9, 0.98, 0.97) + uTeal * 0.12;
    clearA = 0.72;
  }
  vec3 mirror = sky(reflect(-v, n));
  float g = glint(n, v, 900.0) * 26.0 + glint(n, v, 90.0) * 0.9;
  float whiteA = air * mix(0.9, 0.96, froth);
  float seen = whiteA + (1.0 - whiteA) * clearA;
  vec3 col = (white * whiteA + pane * (1.0 - whiteA) * clearA) / seen;
  float shineA = clamp(fres * 0.9, 0.0, 1.0);
  col = mix(col, mirror, shineA) + uSunLight * g;
  float alpha = clamp(max(seen, shineA) + g * 0.5, 0.0, 1.0) * there * smoothstep(0.45, 0.85, dist); // (not across the very lens)
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---- loose drops, each a little lens ---------------------------------------------------------------------------------
const DROP_VERT = /* glsl */ `
${FLY}
attribute float id;
uniform float uPx;
varying vec2 vQ;
varying vec3 vWorld;
varying vec4 vDrop; // its half length over its radius, how bright, and how big on the screen (pixels), its own number
varying vec3 vAx, vSide;
void main() {
  float t = T(), sz = iHow.x, fine = pow(sz, -0.45);
  float h1 = hash(id + 300.0), h2 = hash(id * 1.7 + 301.0), h3 = hash(id * 2.3 + 302.0), h4 = hash(id * 3.1 + 303.0), h5 = hash(id * 4.3 + 304.0);
  float kind = hash(id * 5.9 + 305.0);
  vec3 p0, vel;
  float t0;
  if (kind < 0.5) {
    // torn off the crown's edge, most of them off its fingers
    float a = h1;
    if (h2 < 0.65) { float n = count(); a = finger(floor(h1 * n)).x / n + (h3 - 0.5) * 0.03; }
    t0 = 0.12 * h4 * h4;
    p0 = ringAt(a, t0, t0);
    vel = ringAt(a, t0, t0 + 1.0) - p0 + vec3(0.0, 4.9, 0.0);
    vel *= 0.72 + 0.6 * h5;
    vel += (vec3(hash(id + 310.0), hash(id + 311.0), hash(id + 312.0)) - 0.5) * 0.55;
  } else if (kind < 0.64) {
    // off the tongues
    float j = floor(h1 * 2.2);
    t0 = 0.2 * h2;
    p0 = tongueAt(h3 * 2.0 - 1.0, t0, t0, j);
    vel = tongueAt((h3 * 2.0 - 1.0) * 1.3, t0, t0 + 1.0, j) - p0 + vec3(0.0, 4.9, 0.0);
    vel *= 0.8 + 0.4 * h5;
    vel += (vec3(hash(id + 310.0), hash(id + 311.0), hash(id + 312.0)) - 0.5) * 0.6;
  } else if (kind < 0.84) {
    // scattered wide by the first blow
    float a = h1 * TAU;
    t0 = 0.05 * h2;
    p0 = vec3(cos(a) * 0.42, 0.0, sin(a) * 0.3);
    vel = vec3(cos(a) * (0.5 + 2.2 * h3), 0.7 + 1.9 * h4 * h4, sin(a) * (0.5 + 2.2 * h3)) * power();
  } else {
    // out of the boil
    t0 = 0.17 + 0.16 * h2;
    float a = h1 * TAU;
    p0 = vec3(cos(a) * 0.34 * h3, 0.0, sin(a) * 0.13 * h3);
    vel = vec3(cos(a) * (0.2 + 0.9 * h4), 1.2 + 1.7 * h5, sin(a) * (0.2 + 0.9 * h4)) * power();
  }
  float fly = t - t0;
  vec3 p = p0 + vel * fly - vec3(0.0, 4.9 * fly * fly, 0.0);
  // (some lie on the water a moment as bubbles before they go)
  float lie = 0.0;
  if (p.y < 0.003 && fly > 0.02) {
    float land = vel.y / 4.9;
    lie = max(fly - land, 1.0e-3);
    p = vec3(p0.x + vel.x * land, 0.003, p0.z + vel.z * land) + vec3(vel.x, 0.0, vel.z) * 0.06 * lie;
  }
  float stay = max(0.0, hash(id * 6.7 + 306.0) * 1.9 - 0.4);
  bool gone = uHide > 0.5 || fly <= 0.0 || lie > stay;
  float r = (0.0027 + 0.0058 * pow(hash(id * 7.7 + 320.0), 3.0)) * fine * sz;
  r *= smoothstep(0.0, 0.03, fly) * (1.0 - 0.8 * smoothstep(0.5 * stay, stay, lie));
  if (lie > 0.0) vel = vec3(0.0, 9.8 * fly, 0.0);
  vWorld = toWorld(p);
  vec3 cc = (viewMatrix * vec4(vWorld, 1.0)).xyz;
  vec3 vv = (viewMatrix * vec4(turn(vel - vec3(0.0, 9.8 * fly, 0.0)) * sqrt(sz), 0.0)).xyz;
  vec3 vd = normalize(cc);
  vec3 ax = vv - dot(vv, vd) * vd;
  float L = length(ax);
  ax = L > 1.0e-4 ? ax / L : vec3(0.0, 1.0, 0.0);
  vec3 side = normalize(cross(vd, ax));
  float mm = uPx * -cc.z, rad = max(r, mm * 0.8);
  // (a camera's shutter: a fast drop is a short streak)
  float half1 = min(L * 0.0012, r * 0.9) + r * 0.3 * hash(id + 330.0);
  vec3 q = cc + side * position.x * rad + ax * position.y * (half1 + rad);
  vQ = vec2(position.x, position.y * (half1 + rad) / rad);
  vDrop = vec4(half1 / rad, clamp(r / rad, 0.25, 1.0), rad / mm, hash(id * 9.1 + 340.0));
  vDrop.y *= smoothstep(0.15, 0.4, -cc.z);
  vAx = ax; vSide = side;
  gl_Position = gone ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * vec4(q, 1.0);
}`;

const DROP_FRAG = /* glsl */ `
${LOOK}
varying vec2 vQ;
varying vec3 vWorld;
varying vec4 vDrop;
varying vec3 vAx, vSide;
void main() {
  float y = sign(vQ.y) * max(abs(vQ.y) - vDrop.x, 0.0);
  vec2 q = vec2(vQ.x, y);
  float d = dot(q, q);
  if (d > 1.0) discard;
  float z = sqrt(1.0 - d);
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 nv = normalize(vSide * q.x + vAx * q.y + vec3(0.0, 0.0, z));
  vec3 n = normalize((vec4(nv, 0.0) * viewMatrix).xyz);
  float edge = 1.0 - smoothstep(1.0 - 1.6 / max(vDrop.z, 1.6), 1.0, sqrt(d));
  // seen through it, the world is upside down: the bright sky in its lower half, the sea in its upper
  vec3 through = uTeal * 0.8;
  if (uBehind > 0.5) through = behind(n, 0.09) * 0.95;
  vec3 bent = refract(-v, n, 0.75);
  bent = refract(bent, normalize(-n + bent * 1.1), 1.33);
  if (dot(bent, bent) > 0.1) { vec3 up = sky(bent); through = mix(through, mix(up, vec3(dot(up, vec3(0.3, 0.6, 0.1))), 0.55), 0.4); }
  float fres = 0.02 + 0.98 * pow(1.0 - z, 1.7);
  vec3 col = mix(through, sky(reflect(-v, n)) * 0.6 + uSunLight * 0.75, smoothstep(0.35, 0.8, fres * 1.6));
  // the sun: a hot point on it, and the light it gathers on its far side
  float g = glint(n, v, 60.0) * 7.0;
  float gather = pow(max(dot(-n + v * 0.6, uSun), 0.0), 3.0) * 1.3;
  col += uSunLight * (g + gather);
  // too small to show any of that, it is a point of light, some bright, some dull
  float small = 1.0 - smoothstep(0.9, 2.0, vDrop.z);
  col = mix(col, uSunLight * (0.45 + 1.6 * vDrop.w * vDrop.w) + uSkyLight * 0.4, small);
  float a = mix(clamp(0.5 + fres + g, 0.0, 1.0), 0.95, small) * edge * vDrop.y;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---- white water: lumps of froth torn out of the boil, and off the tongue and the crown ---------------------------------
const PUFF_VERT = /* glsl */ `
${FLY}
attribute float id;
varying vec2 vQ;
varying vec4 vPuff; // its number, how far gone, how solid, how high in the heap
varying vec3 vWorld;
void main() {
  float t = T();
  float h1 = hash(id + 500.0), h2 = hash(id * 1.7 + 501.0), h3 = hash(id * 2.3 + 502.0), h4 = hash(id * 3.1 + 503.0), h5 = hash(id * 4.3 + 504.0);
  float kind = hash(id * 5.9 + 505.0), t0, life, r, solid;
  vec3 p0, vel;
  if (kind < 0.78) {
    // the hollow closes and leaps up white, in spikes, the longest in the middle; under them a softer heap
    float c = floor(h1 * 10.0), a = hash(c + 520.0) * TAU, m = hash(c + 535.0);
    float up = hash(id * 6.3 + 506.0), heap = step(0.86, hash(id * 7.9 + 507.0));
    t0 = 0.12 + 0.12 * hash(c + 550.0) + 0.08 * h4;
    vec2 foot = vec2(cos(a) * 0.36, sin(a) * 0.15) * m;
    p0 = vec3(foot.x, 0.0, foot.y) + vec3(h2 - 0.5, 0.0, h4 - 0.5) * vec3(0.2, 0.0, 0.12);
    float tall = (3.1 - 1.2 * m) * (0.45 + 0.65 * hash(c + 565.0));
    // (thin and fast at a spike's tip, thick and slow at its foot)
    vel = vec3(cos(a) * 0.75 * m + 0.12, 0.35 + tall * pow(up, 1.4), sin(a) * 0.6 * m) * power() * (0.4 + 0.6 * up);
    vel.y /= 0.4 + 0.6 * up;
    vel += (vec3(h2, h3, h5) - 0.5) * vec3(0.55, 0.3, 0.55) * (1.1 - up);
    r = mix(0.012 + 0.036 * h5 * h5 * (1.25 - up), 0.05 + 0.03 * h4, heap); life = 0.4 + 0.4 * h4 * h4; solid = mix(1.0, 0.6, heap);
  } else if (kind < 0.9) {
    float x = h3 * 2.0 - 1.0;
    t0 = 0.02 + 0.3 * h2;
    p0 = tongueAt(x, t0 - 0.02, t0 - 0.02, 0.0);
    vel = tongueAt(x * 0.9, t0 - 0.02, t0 + 0.98, 0.0) - p0 + vec3(0.0, 4.9, 0.0);
    r = 0.01 + 0.034 * h5 * h5; life = 0.4 + 0.2 * h4; solid = 0.6;
  } else {
    t0 = 0.01 + 0.2 * h2;
    p0 = ringAt(h1, t0, t0);
    vel = ringAt(h1, t0, t0 + 1.0) - p0 + vec3(0.0, 4.9, 0.0);
    r = 0.01 + 0.032 * h5 * h5; life = 0.35 + 0.2 * h4; solid = 0.5;
  }
  float fly = t - t0, slow = (1.0 - exp(-0.8 * max(fly, 0.0))) / 0.8;
  vec3 p = p0 + vec3(vel.x * slow, vel.y * fly - 4.9 * fly * fly, vel.z * slow);
  p.y = max(p.y, 0.01 + 0.2 * r);
  r *= (0.5 + 1.2 * smoothstep(0.0, 0.35, fly)) * iHow.x * (0.7 + 0.3 * power());
  vWorld = toWorld(p);
  vPuff = vec4(h4 + id, clamp(fly / life, 0.0, 1.0), solid * smoothstep(0.0, 0.05, fly), smoothstep(0.0, 0.3, p.y));
  vec4 c = viewMatrix * vec4(vWorld, 1.0);
  // drawn out along the way it flies
  vec3 vv = (viewMatrix * vec4(turn(vel - vec3(0.0, 9.8 * fly, 0.0)), 0.0)).xyz;
  vec2 ax = length(vv.xy) > 0.05 ? normalize(vv.xy) : vec2(0.0, 1.0);
  vQ = position.xy;
  float longer = 1.0 + 1.4 * min(1.0, length(vv.xy) * 0.45) * (1.0 - 0.75 * h5) * (1.0 - smoothstep(0.2, 0.5, fly));
  c.xy += (ax * position.y * longer + vec2(ax.y, -ax.x) * position.x) * r;
  bool gone = uHide > 0.5 || fly <= 0.0 || fly > life;
  gl_Position = gone ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * c;
}`;
const PUFF_FRAG = /* glsl */ `
${LOOK}
varying vec2 vQ;
varying vec4 vPuff;
varying vec3 vWorld;
void main() {
  float d = dot(vQ, vQ);
  if (d > 1.0) discard;
  vec2 m = vQ * 0.09 + fract(vPuff.x * vec2(0.137, 0.731));
  vec4 a = texture2D(tFroth, m), b = texture2D(tFroth, m * 2.6 + 0.3), c = texture2D(tFroth, m * 5.0 + 0.6);
  float lumps = a.g * 0.5 + b.g * 0.3 + a.r * 0.25 + b.r * 0.2;
  float left = lumps + (c.g - 0.5) * 0.25 - 0.32 - d * 0.55 - vPuff.y * vPuff.y * 0.7;
  float al = smoothstep(0.0, 0.32, left) * vPuff.z;
  if (al < 0.004) discard;
  vec3 up = normalize(vec3(0.0, 1.0, 0.0) * 0.6 + (vec4(vQ, sqrt(1.0 - d), 0.0) * viewMatrix).xyz);
  float sunny = 0.5 + 0.5 * smoothstep(-0.3, 0.9, dot(up, uSun));
  float deep = 0.52 + 0.48 * smoothstep(0.3, 0.8, lumps + 0.25 * (c.g - 0.5));
  vec3 col = (uSunLight * vec3(0.93, 1.0, 1.06) * sunny * 0.86 + uSkyLight * 0.55) * deep * mix(vec3(0.84, 0.94, 0.97), vec3(1.0), vPuff.w);
  gl_FragColor = vec4(col, al * 0.9);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---- the mist: pinpoints of light ------------------------------------------------------------------------------------
const MIST_VERT = /* glsl */ `
${FLY}
attribute float id;
uniform float uPx;
varying float vA;
varying float vBig;
void main() {
  float t = T(), sz = iHow.x;
  float h1 = hash(id + 400.0), h2 = hash(id * 1.3 + 401.0), h3 = hash(id * 2.9 + 402.0), h4 = hash(id * 3.7 + 403.0), h5 = hash(id * 4.9 + 404.0), h6 = hash(id * 6.1 + 405.0);
  float a = h1 * TAU, t0 = 0.24 * h2 * h2;
  // thickest where the crown is strongest, and in a few clouds
  a += 0.35 * wave(h1 * 9.0, 11.0);
  vec2 dir = vec2(cos(a), sin(a));
  float far = 0.35 + 2.5 * h3 * h3;
  vec3 p = vec3(dir.x * 0.4, 0.0, dir.y * 0.3) * (0.5 + 0.6 * h4);
  vec3 vel = vec3(dir.x * far + 0.35, (0.5 + 2.3 * h4) * (1.0 - 0.45 * h3), dir.y * far) * power();
  float fly = t - t0;
  // (the air soon stops anything so small)
  float drag = 1.5, slow = (1.0 - exp(-drag * max(fly, 0.0))) / drag;
  p += vec3(vel.x, 0.0, vel.z) * slow;
  p.y = (vel.y + 5.5) * slow - 5.5 * fly;
  float lie = 0.0;
  if (p.y < 0.004) {
    // down again: the bigger ones lie on the water a moment as bubbles
    float land = max(0.05, 0.19 * vel.y);
    lie = fly - land;
    p.y = 0.004;
    p.xz += dir * 0.05 * lie;
  }
  float stay = h6 < 0.4 ? 0.12 : 0.35 + 2.0 * h6 * h5;
  vec3 w = toWorld(p);
  vec4 c = viewMatrix * vec4(w, 1.0);
  float mm = uPx * -c.z;
  float r = (0.0021 + 0.0062 * h5 * h5 * h5) * (0.55 + 0.45 * sz);
  float px = 2.0 * r / mm; // how many pixels across it is
  float drawn = clamp(px, 1.5, 9.0);
  // it twinkles as it turns through the sun
  float glitter = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(t * (30.0 + 40.0 * h6) + h2 * 40.0), 3.0);
  vA = (0.35 + 0.65 * h6) * glitter * min(1.0, px * px / (drawn * drawn) * 2.6 + 0.2);
  vA *= 1.0 - smoothstep(0.6 * stay, stay, lie);
  vA *= smoothstep(0.1, 0.5, -c.z);
  vBig = drawn;
  gl_PointSize = drawn;
  bool gone = uHide > 0.5 || fly <= 0.0 || lie > stay || h2 > 0.35 + 0.65 * clamp(iHow.y, 0.0, 1.0);
  gl_Position = gone ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * c;
}`;
const MIST_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uSunLight, uSkyLight;
varying float vA;
varying float vBig;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = 1.0 - smoothstep(0.55, 1.0, d);
  // (one big enough to see is a bubble: a bright ring)
  a *= mix(1.0, 0.35 + 0.65 * smoothstep(0.2, 0.7, d), smoothstep(3.0, 5.0, vBig));
  gl_FragColor = vec4(uSunLight * 1.25 + uSkyLight * 0.5, a * clamp(vA * 1.25, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---- the froth left lying on the water --------------------------------------------------------------------------------
const FROTH_VERT = /* glsl */ `
${FLY}
varying vec2 vP;
varying float vT;
varying vec3 vWorld;
void main() {
  float t = T();
  vec2 q = position.xy * (0.62 + 0.72 * (1.0 - exp(-1.7 * t)));
  vP = q;
  vT = t;
  vWorld = toWorld(vec3(q.x, 0.012, q.y));
  vec4 c = viewMatrix * vec4(vWorld, 1.0);
  gl_Position = projectionMatrix * c;
  // (drawn as if a hand nearer, so a ripple does not cut through it)
  vec4 near2 = projectionMatrix * vec4(c.xyz * (1.0 - 0.07 / max(0.5, -c.z)), 1.0);
  gl_Position.z = near2.z / near2.w * gl_Position.w;
  if (uHide > 0.5 || gl_Position.w < 0.55 || t < 0.02) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const FROTH_FRAG = /* glsl */ `
${LOOK}
varying vec2 vP;
varying float vT;
varying vec3 vWorld;
uniform float uLife;
uniform vec4 uHull, uHullX;
void main() {
  // (none inside the boat: the same sum as in ocean.ts)
  if (uHull.y > 0.0 && vWorld.x > uHullX.x && vWorld.x < uHullX.w) {
    float hb = max(0.0, (uHullX.y - vWorld.x) / (uHullX.y - uHullX.x)), hs = max(0.0, (vWorld.x - uHullX.z) / (uHullX.w - uHullX.z));
    if (abs(vWorld.z - uHull.x) < uHull.y * (1.0 - pow(hb, 2.2)) * (1.0 - (1.0 - uHull.z) * hs * hs)) discard;
  }
  float r = length(vP * vec2(0.95, 1.08)), a = atan(vP.y, vP.x);
  vec2 m = vP * 1.5;
  vec4 w = texture2D(tFroth, vP * 0.6 + 0.13);
  vec2 bend = (w.ga - 0.5) * 0.14;
  vec4 n1 = texture2D(tFroth, m + bend), n2 = texture2D(tFroth, m * 2.6 - bend), n3 = texture2D(tFroth, m * 6.1);
  float lace = n1.r * 0.45 + n2.r * 0.35 + n3.r * 0.2, cloud = n1.g * 0.55 + n2.g * 0.45;
  // the ring runs out with what the crown let fall, sharp in front and trailing a net behind; the middle boils white and clears
  vec4 round3 = texture2D(tFroth, vec2(cos(a), sin(a)) * 0.21 + 0.4);
  float at = 0.42 + 0.6 * (1.0 - exp(-1.7 * vT)) + (w.g - 0.5) * 0.16 + (round3.g - 0.5) * 0.12, in2 = at - r;
  float ring = smoothstep(-0.03, 0.03, in2) * exp(-max(in2, 0.0) / (0.07 + 0.06 * vT)) * smoothstep(0.18, 0.5, vT) * (0.6 + 0.5 * smoothstep(0.3, 0.6, round3.g));
  float net = smoothstep(-0.02, 0.1, in2) * smoothstep(0.3, 0.7, vT) * 0.42;
  float mid = (1.0 - smoothstep(0.08, 0.5 + 0.15 * vT, r)) * smoothstep(0.1, 0.32, vT) * (0.68 - 0.36 * smoothstep(0.45, 1.1, vT));
  float old = smoothstep(0.7, uLife, vT);
  float have = max(max(ring * 0.95, mid), net) - old * 0.55;
  float f = lace * 0.62 + cloud * 0.4 + have * 0.85 + ring * 0.12 - 0.8;
  float a1 = smoothstep(0.0, 0.24, f) * smoothstep(0.02, 0.2, have);
  if (a1 < 0.004) discard;
  vec3 col = (uSunLight * 0.82 + uSkyLight * 0.55) * (0.72 + 0.3 * n3.g + 0.12 * lace);
  gl_FragColor = vec4(col, a1 * (0.55 + 0.4 * smoothstep(0.1, 0.4, f)));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---- the pattern: r a lace of threads, g cloud, b fine cloud, a round bubbles ------------------------------------------
const PATTERN = 512;
function* paintPattern(data: Uint8Array): Generator {
  const N = PATTERN;
  const rnd = (x: number, y: number, k: number): number => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (u: number, v: number, cells: number, k: number): number => {
    const x = u * cells, y = v * cells, i = Math.floor(x), j = Math.floor(y);
    let f = x - i, g = y - j;
    f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
    const w = (n: number): number => ((n % cells) + cells) % cells;
    const a = rnd(w(i), w(j), k), b = rnd(w(i + 1), w(j), k), c = rnd(w(i), w(j + 1), k), d = rnd(w(i + 1), w(j + 1), k);
    return a + (b - a) * f + (c - a) * g + (a - b - c + d) * f * g;
  };
  let f1 = 0, f2 = 0;
  const cells = (u: number, v: number, n: number, k: number): void => {
    const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y);
    f1 = f2 = 9;
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) {
      const cx = (((i + p) % n) + n) % n, cy = (((j + q) % n) + n) % n;
      const d = Math.hypot(i + p + rnd(cx, cy, k) - x, j + q + rnd(cx, cy, k + 1) - y);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
  };
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const u = i / N, v = j / N, o = (j * N + i) * 4;
      const wx = noise(u, v, 6, 1) - 0.5, wy = noise(u, v, 6, 2) - 0.5;
      const cloud = noise(u, v, 5, 3) * 0.44 + noise(u, v, 11, 4) * 0.28 + noise(u, v, 23, 5) * 0.16 + noise(u, v, 47, 6) * 0.12;
      const fine = noise(u, v, 40, 7) * 0.6 + noise(u, v, 90, 8) * 0.4;
      cells(u + wx * 0.09, v + wy * 0.09, 9, 9);
      const big = Math.max(0, 1 - (f2 - f1) * 2.6);
      cells(u + wx * 0.05, v + wy * 0.05, 22, 11);
      const small = Math.max(0, 1 - (f2 - f1) * 2.1), round = Math.max(0, 1 - f1 * 1.5);
      data[o] = 255 * Math.min(1, big * big * 0.7 + small * small * 0.42 + fine * 0.1);
      data[o + 1] = 255 * Math.min(1, Math.max(0, (cloud - 0.5) * 1.9 + 0.5));
      data[o + 2] = 255 * fine;
      data[o + 3] = 255 * round;
    }
    if (j % 8 === 7) yield;
  }
}

// ---- the shapes the drawing programs bend -----------------------------------------------------------------------------
/** The crown, the boil, the tongues and the ropes: grids whose x and y are only the place in each part. */
function waterShape(): THREE.InstancedBufferGeometry {
  const pos: number[] = [], part: number[] = [], index: number[] = [];
  const grid = (id: number, nx: number, ny: number, x0: number, x1: number, y0: number, y1: number, closer = false): void => {
    const first = part.length;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      let y = y0 + ((y1 - y0) * j) / ny;
      // (more rows near the torn edge)
      if (closer) y = Math.sign(y) * Math.pow(Math.abs(y), 1.35);
      pos.push(x0 + ((x1 - x0) * i) / nx, y, 0);
      part.push(id);
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = first + j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  };
  grid(0, 240, 28, 0, 1, -1, 1, true);
  grid(3, 22, 60, -1, 1, -1, 1, true);
  grid(4, 12, 48, -1, 1, -1, 1, true);
  grid(5, 12, 48, -1, 1, -1, 1, true);
  for (let k = 0; k < 13; k++) grid(10 + k, 7, 64, 0, 1, 0, 64);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(index);
  return g;
}
function dropShape(n: number): THREE.InstancedBufferGeometry {
  const pos: number[] = [], id: number[] = [], index: number[] = [];
  for (let k = 0; k < n; k++) {
    pos.push(-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0);
    id.push(k, k, k, k);
    index.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4 + 2, k * 4 + 1, k * 4 + 3);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('id', new THREE.Float32BufferAttribute(id, 1));
  g.setIndex(index);
  return g;
}
function mistShape(): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MIST * 3), 3));
  g.setAttribute('id', new THREE.BufferAttribute(Float32Array.from({ length: MIST }, (_, i) => i), 1));
  return g;
}
function frothShape(): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  g.setIndex([0, 2, 1, 1, 2, 3]);
  return g;
}

interface Burst { x: number; y: number; z: number; age: number; size: number; strength: number; dx: number; dz: number; seed: number }

export class Crown {
  readonly object = new THREE.Group();
  /** The height of the sea, if known: the froth and the foot of the crown then ride the swell. */
  height: ((x: number, z: number) => number) | null = null;
  private readonly bursts: Burst[] = [];
  private readonly at = new THREE.InstancedBufferAttribute(new Float32Array(BURSTS * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly how = new THREE.InstancedBufferAttribute(new Float32Array(BURSTS * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly seed = new THREE.InstancedBufferAttribute(new Float32Array(BURSTS), 1).setUsage(THREE.DynamicDrawUsage);
  private readonly shapes: THREE.InstancedBufferGeometry[] = [];
  private readonly u: Record<string, THREE.IUniform>;
  private readonly sun: THREE.DirectionalLight | null;
  private readonly water: THREE.Mesh | null;

  constructor(private readonly scene: THREE.Scene) {
    this.object.name = 'catch:crown';
    this.water = (scene.getObjectByName('water') as THREE.Mesh | undefined) ?? null;
    let sun = scene.getObjectByName('sun') as THREE.DirectionalLight | undefined;
    if (!sun) scene.traverse((o) => { if (!sun && (o as THREE.DirectionalLight).isDirectionalLight) sun = o as THREE.DirectionalLight; });
    this.sun = sun ?? null;
    this.u = {
      tFroth: { value: laterTexture(PATTERN, PATTERN, false, [90, 128, 128, 90], paintPattern) },
      tBehind: { value: null }, uBehind: { value: 0 }, uScreen: { value: new THREE.Vector2(1, 1) },
      tSky: { value: null }, uSkyOn: { value: 0 },
      uSun: { value: new THREE.Vector3(0.4, 0.85, 0.3).normalize() }, uSunLight: { value: new THREE.Color(1, 0.95, 0.85) }, uSkyLight: { value: new THREE.Color(0.34, 0.42, 0.5) },
      uTeal: { value: new THREE.Color(0.012, 0.13, 0.15) },
      uHull: { value: new THREE.Vector4() }, uHullX: { value: new THREE.Vector4() },
      uHide: { value: 0 }, uPx: { value: 0.0016 }, uLife: { value: LIFE },
    };
    const make = (vertexShader: string, fragmentShader: string, side: THREE.Side = THREE.FrontSide): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.u, transparent: true, depthWrite: false, side });
    const add = (o: THREE.Mesh | THREE.Points, order: number): void => {
      const g = o.geometry as THREE.InstancedBufferGeometry;
      g.setAttribute('iAt', this.at);
      g.setAttribute('iHow', this.how);
      g.setAttribute('iSeed', this.seed);
      g.instanceCount = 0;
      this.shapes.push(g);
      o.frustumCulled = false;
      o.renderOrder = 5 + order;
      paintedFirst(o as THREE.Mesh);
      const paint = o.onBeforeRender;
      o.onBeforeRender = (r, s, cam, geo, mat, group) => {
        paint.call(o, r, s, cam, geo, mat, group);
        this.before(r, cam as THREE.PerspectiveCamera);
        (o.material as THREE.ShaderMaterial).uniformsNeedUpdate = true;
      };
      this.object.add(o);
    };
    add(new THREE.Mesh(frothShape(), make(FROTH_VERT, FROTH_FRAG, THREE.DoubleSide)), 0);
    add(new THREE.Mesh(waterShape(), make(WATER_VERT, WATER_FRAG)), 0.01);
    add(new THREE.Mesh(dropShape(PUFFS), make(PUFF_VERT, PUFF_FRAG, THREE.DoubleSide)), 0.015);
    add(new THREE.Points(mistShape(), make(MIST_VERT, MIST_FRAG)), 0.02);
    add(new THREE.Mesh(dropShape(DROPS), make(DROP_VERT, DROP_FRAG, THREE.DoubleSide)), 0.03);
    this.object.visible = false;
    scene.add(this.object);
  }

  /**
   * Water thrown up at (x, y, z), y being the surface there. `size` 1 for a fish a metre long; (dx, dz) the way it
   * was going; `strength` 1 for its full crash, 0.3 for a slap of the tail.
   */
  burst(x: number, y: number, z: number, size: number, dx: number, dz: number, strength: number): void {
    if (this.bursts.length >= BURSTS) {
      let oldest = 0;
      this.bursts.forEach((b, i) => { if (b.age > this.bursts[oldest].age) oldest = i; });
      this.bursts.splice(oldest, 1);
    }
    const l = Math.hypot(dx, dz), a = Math.random() * Math.PI * 2;
    this.bursts.push({
      x, y, z, age: 0, size: Math.min(4, Math.max(0.05, size)) * WIDE, strength,
      dx: l > 1e-4 ? dx / l : Math.cos(a), dz: l > 1e-4 ? dz / l : Math.sin(a), seed: Math.random(),
    });
    this.push();
  }

  update(dt: number): void {
    if (!this.bursts.length) return;
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      if ((b.age += dt) > LIFE * Math.sqrt(b.size)) this.bursts.splice(i, 1);
      else if (this.height) b.y = this.height(b.x, b.z);
    }
    this.push();
  }

  clear(): void {
    this.bursts.length = 0;
    this.push();
  }

  /** The scene without the spray (in light, not yet turned into film colours): what is seen bent through the water. */
  setScene(tex: THREE.Texture, width: number, height: number): void {
    this.u.tBehind.value = tex;
    this.u.uBehind.value = tex ? 1 : 0;
    (this.u.uScreen.value as THREE.Vector2).set(Math.max(1, width), Math.max(1, height));
  }

  /** Just before each draw: hidden from the under-water picture, and lit as the scene is. */
  private before(r: THREE.WebGLRenderer, cam: THREE.PerspectiveCamera): void {
    const u = this.u, target = r.getRenderTarget();
    // (that picture is the one drawn without the sea)
    u.uHide.value = (this.water ? !this.water.visible : false) ? 1 : 0;
    if (target) size.set(target.width, target.height); else r.getDrawingBufferSize(size);
    u.uPx.value = (2 * Math.tan(((cam.fov ?? 60) * Math.PI) / 360)) / Math.max(1, size.y);
    (u.uScreen.value as THREE.Vector2).copy(size);
    if (this.sun) {
      (u.uSun.value as THREE.Vector3).copy(this.sun.position).sub(this.sun.target.position).normalize();
      (u.uSunLight.value as THREE.Color).copy(this.sun.color).multiplyScalar(this.sun.intensity / Math.PI);
    }
    const w = (this.water?.material as THREE.ShaderMaterial | undefined)?.uniforms;
    if (w?.uHull) { (u.uHull.value as THREE.Vector4).copy(w.uHull.value as THREE.Vector4); (u.uHullX.value as THREE.Vector4).copy(w.uHullX.value as THREE.Vector4); }
    if (w?.tSky?.value) { u.tSky.value = w.tSky.value; u.uSkyOn.value = 1; }
  }

  private push(): void {
    const at = this.at.array as Float32Array, how = this.how.array as Float32Array, seed = this.seed.array as Float32Array;
    this.bursts.forEach((b, i) => {
      at.set([b.x, b.y, b.z, b.age], i * 4);
      how.set([b.size, b.strength, b.dx, b.dz], i * 4);
      seed[i] = b.seed;
    });
    for (const a of [this.at, this.how, this.seed]) a.needsUpdate = true;
    for (const g of this.shapes) g.instanceCount = this.bursts.length;
    this.object.visible = this.bursts.length > 0;
  }
}
const size = new THREE.Vector2();
