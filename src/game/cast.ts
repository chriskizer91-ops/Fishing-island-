/**
 * Casting (docs/GAME-RULES.md; tried out in the Cast and Reel Lab): you aim at
 * a fish you can see, hold to build power and let go. Where the float lands
 * decides what happens next.
 *
 * Positions here are flat, in metres from the angler: x to the right, y
 * straight out over the water.
 */

export const CAST = {
  /** The shortest and longest cast (m). */
  near: 8,
  far: 58,
  /** A float landing this close to a fish scares it off (m). */
  spook: 2.2,
  /** A fish this close to the float comes over to look (m). */
  notice: 9,
  /** Seconds for the power to run from nothing to full; it then runs back down. */
  chargeTime: 1.1,
  /** How far left or right you can aim (radians). */
  maxAim: 0.95,
};

/** How far a cast of this power (0..1) goes. */
export function castDistance(power: number): number {
  return CAST.near + (CAST.far - CAST.near) * Math.max(0, Math.min(1, power));
}

/** Where a cast lands: `aim` in radians, 0 = straight out, positive = to the right. */
export function castLanding(power: number, aim: number): { x: number; y: number } {
  const d = castDistance(power);
  return { x: Math.sin(aim) * d, y: Math.cos(aim) * d };
}

export type CastOutcome = 'spooked' | 'interested' | 'nothing';

/**
 * How far off a float seems to a fish (m). A fish sees what is ahead of it best: a float in its path counts as
 * nearer than it is, one behind its tail as further. So lead a cruising fish: cast where it is going, not where
 * it has been. (`heading` in radians, 0 = toward +x, turning toward +y; without one, the plain distance.)
 */
export function seenFrom(f: { x: number; y: number; heading?: number }, x: number, y: number): number {
  const dx = x - f.x, dy = y - f.y, d = Math.hypot(dx, dy);
  if (f.heading === undefined || d < 1e-6) return d;
  const ahead = (dx * Math.cos(f.heading) + dy * Math.sin(f.heading)) / d;
  return d * (1.2 - 0.4 * ahead);
}

/** What the fish make of a float landing at (x, y): the nearest one is scared off, comes to look, or nothing notices. */
export function judgeCast<T extends { x: number; y: number; heading?: number }>(x: number, y: number, fishes: T[]): { what: CastOutcome; fish: T | null } {
  let near: T | null = null, nearD = Infinity;
  let best: T | null = null, bestD = Infinity;
  for (const f of fishes) {
    const d = Math.hypot(f.x - x, f.y - y);
    if (d < nearD) { nearD = d; near = f; }
    const seen = seenFrom(f, x, y);
    if (seen < bestD) { bestD = seen; best = f; }
  }
  if (near && nearD < CAST.spook) return { what: 'spooked', fish: near };
  if (best && bestD < CAST.notice) return { what: 'interested', fish: best };
  return { what: 'nothing', fish: null };
}
