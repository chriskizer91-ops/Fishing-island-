/**
 * The light for a given time of day. Brought over from the sailboat game
 * (Sandcastle Cays, `src/render/daylight.ts`, itself adapted from the raft
 * game's weather): it places the sun and moon, and sets the sky's colours,
 * the sun and sky lights, the haze and the water's night glow.
 *
 * Changes for the fishing game: there is no running clock here. The game
 * says what hour it is (`World.setTimeOfDay`), and this works out the light
 * for that hour. Rain and squalls are left out for now.
 */
import * as THREE from 'three';
import type { SkyState } from './sky';

const C = (hex: number) => new THREE.Color(hex);
const PAL = {
  zenithDay: C(0x2b78cf),
  zenithNight: C(0x070d1c),
  horizonDay: C(0xc4e2ee),
  horizonNight: C(0x101b2c),
  groundDay: C(0x2a8a96),
  groundNight: C(0x03111a),
  sunNoon: C(0xfff0d8),
  sunLow: C(0xff9248),
  moon: C(0x8aa0d8),
  sunsetGlow: C(0xffa877),
  duskZenith: C(0x3e5f9e),
};

const smoothstep = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface LightInfo {
  /** 0 at night, 1 in full day. */
  daylight: number;
  /** 1 at night, 0 by day. */
  night: number;
  /** 0..1, how high the sun is. */
  sunHeight: number;
  /** How thick the haze is (bigger = you see less far). */
  fogDensity: number;
}

/** Daylight runs 6:00-20:00 over the top of the sky; the night half goes under. */
function sunAngle(h: number): number {
  if (h >= 6 && h < 20) return (Math.PI * (h - 6)) / 14;
  const n = ((h - 20 + 24) % 24) / 10;
  return Math.PI * (1 + n);
}

const tmp = new THREE.Color();

/**
 * Set the sky colours and the two lights for `hour` (0..24).
 * @param haze  how hazy this place is (1 = the open sea; a forest lake is hazier)
 */
export function applyDaylight(hour: number, haze: number, SKY: SkyState, sun: THREE.DirectionalLight, hemi: THREE.HemisphereLight, fog: THREE.FogExp2): LightInfo {
  const a = sunAngle(((hour % 24) + 24) % 24);
  // The sun crosses a little to one side of overhead (the river mouth is in the tropics).
  // At the angler's back is +Z, so a late-morning sun stands high and ahead to the right.
  SKY.trueSun.set(Math.cos(a), Math.sin(a) * 0.95, -0.32).normalize();
  SKY.moonDir.set(-Math.cos(a), -Math.sin(a) * 0.95, 0.3).normalize();
  const sy = SKY.trueSun.y;
  const daylight = smoothstep(-0.08, 0.15, sy);
  const night = 1 - smoothstep(-0.14, 0.04, sy);
  const sunset = (1 - smoothstep(0.0, 0.3, sy)) * smoothstep(-0.18, 0.0, sy);
  // Clouds build in the afternoon and thin out overnight.
  const cover = 0.12 + 0.18 * Math.max(0, Math.sin(((hour - 9) / 24) * Math.PI * 2));
  SKY.night = night;
  SKY.cover = Math.max(0, cover);
  SKY.storm = 0;
  SKY.flash = 0;

  if (sy > 0.02) {
    SKY.sunDir.copy(SKY.trueSun);
    if (SKY.sunDir.y < 0.08) {
      SKY.sunDir.y = 0.08;
      SKY.sunDir.normalize();
    }
    SKY.sunColor.copy(PAL.sunLow).lerp(PAL.sunNoon, smoothstep(0.12, 0.5, sy));
  } else {
    SKY.sunDir.copy(SKY.moonDir);
    if (SKY.sunDir.y < 0.1) {
      SKY.sunDir.y = 0.1;
      SKY.sunDir.normalize();
    }
    SKY.sunColor.copy(PAL.moon).multiplyScalar(0.55);
  }

  SKY.zenith.copy(PAL.zenithNight).lerp(PAL.zenithDay, daylight);
  SKY.horizon.copy(PAL.horizonNight).lerp(PAL.horizonDay, daylight);
  // Golden hour: the horizon warms toward peach and the high sky deepens.
  SKY.horizon.lerp(PAL.sunsetGlow, sunset * 0.72);
  SKY.zenith.lerp(PAL.duskZenith, sunset * 0.45);
  SKY.ground.copy(PAL.groundNight).lerp(PAL.groundDay, daylight);

  const dim = 1 - 0.5 * SKY.cover;
  sun.color.copy(SKY.sunColor);
  sun.intensity = sy > 0.02 ? 3.3 * smoothstep(0.0, 0.18, sy) * dim : 1.5 * night;
  // Golden hour: less cool sky-fill, so the low warm sun shows.
  hemi.intensity = 0.55 * (0.55 + 0.45 * daylight) * (1 - 0.35 * sunset);
  hemi.color.copy(SKY.horizon).lerp(PAL.horizonDay, 0.5 * (1 - sunset));
  hemi.groundColor.copy(tmp.setRGB(0.78, 0.7, 0.55).multiplyScalar(0.3 + 0.7 * daylight));

  fog.color.copy(SKY.horizon);
  fog.density = (0.0026 + night * 0.002) * haze;

  return { daylight: daylight * (1 - 0.35 * SKY.cover), night, sunHeight: Math.max(0, sy), fogDensity: fog.density };
}
