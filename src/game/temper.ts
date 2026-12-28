/**
 * How each kind of fish fights (the owner, 2026-12-28: each fish is to fight in its own way, and to feel real to someone
 * who fishes). What each does is taken from what anglers, guides and captains say of the real fish (docs/FISH-FIGHTS.md);
 * how it is played is in `fight.ts`.
 */
import { rulesFor, type SpeciesId } from './catch';

export type Move =
  /** Away from him, taking line; and the same straight down into deep water. */
  | 'run' | 'sound'
  /** Clear of the water, once or in a string. */
  | 'jump'
  /** Wrenching its head from side to side. */
  | 'shake'
  /** Straight at him, leaving the line slack. */
  | 'charge'
  /** For the rocks, roots or weed; and what comes of it if it gets there. */
  | 'dive' | 'snag'
  /** Flat on the bottom, not to be moved. */
  | 'hug'
  /** Broadside, round and round. */
  | 'circle'
  /** Up for a mouthful of air. */
  | 'gulp'
  /** Rolling itself up in the line, so that its rough skin wears it. */
  | 'roll';

/** How a jump looks: over and over; upright along the surface on its tail; a clean arc; long and low, skipping away; half out, back and shoulders. */
export type JumpStyle = 'cartwheel' | 'tailwalk' | 'arc' | 'greyhound' | 'heave';

export interface Temper {
  /** What it does the moment it feels the hook, and what it does when it is brought close with fight left in it. */
  first: Move;
  close: Move;
  /** What it does after that: how often against the others, and (as shares of its strength) only below or only above. */
  moves: { move: Move; often: number; below?: number; above?: number }[];
  /** Against an ordinary fish: how long its runs are, how fast, and how long its strength lasts. */
  runs: number;
  speed: number;
  lasts: number;
  /** It keeps changing direction as it runs. */
  swerves?: boolean;
  /** The most jumps in one string, what they look like, and how readily it throws a hook (1 = like most). */
  jumps: number;
  leaps: JumpStyle[];
  throws: number;
  /** What is different in the really big ones. */
  big?: Partial<Omit<Temper, 'big'>>;
  /** What a player learns by landing one, for the journal. */
  says: string;
}

/** A fish with nothing particular about it: it runs, and rests. */
export const PLAIN: Temper = { first: 'run', close: 'run', moves: [{ move: 'run', often: 1 }], runs: 1, speed: 1, lasts: 1, jumps: 1, leaps: ['arc'], throws: 1, says: '' };

const m = (move: Move, often: number, when: { below?: number; above?: number } = {}): Temper['moves'][number] => ({ move, often, ...when });

export const TEMPERS: Record<SpeciesId, Temper> = {
  // the river
  bass: { first: 'run', close: 'sound', moves: [m('run', 1.8), m('dive', 0.9), m('shake', 1.6), m('jump', 1.4)], runs: 0.6, speed: 1, lasts: 1, jumps: 2, leaps: ['arc'], throws: 1,
    says: 'Hits hard and fights close in: short dashes, a jump or two, and a last dive under the boat.' },
  arowana: { first: 'jump', close: 'jump', moves: [m('jump', 3.5), m('run', 1.4), m('shake', 0.8)], runs: 0.6, speed: 1.1, lasts: 0.85, jumps: 3, leaps: ['arc', 'cartwheel'], throws: 1.3,
    says: 'Light, and always in the air. Its bony mouth lets go of a hook, so give slack each time it jumps.' },
  payara: { first: 'run', close: 'shake', moves: [m('run', 2, { above: 0.4 }), m('jump', 2.6), m('shake', 1.4)], runs: 1.35, speed: 1.4, lasts: 0.75, jumps: 2, leaps: ['cartwheel', 'arc'], throws: 1.6,
    says: 'One wild minute of fast runs and head-shaking leaps, then it fades. Its mouth is like rock, and the hook often comes loose.' },
  dorado: { first: 'jump', close: 'jump', moves: [m('jump', 3.4), m('run', 2), m('dive', 0.5)], runs: 0.9, speed: 1.25, lasts: 0.85, jumps: 4, leaps: ['arc', 'cartwheel'], throws: 1.2,
    says: 'The leaper of the river. Give slack for every jump, right up to the boat.' },
  ray: { first: 'hug', close: 'hug', moves: [m('hug', 3), m('sound', 1.4)], runs: 1, speed: 0.65, lasts: 1.05, jumps: 1, leaps: ['heave'], throws: 0.5,
    says: 'Clamps itself flat to the bottom. Do not tug: pull steadily until it lifts, then keep it coming.' },
  wolffish: { first: 'dive', close: 'jump', moves: [m('dive', 2.2), m('shake', 1.6), m('run', 0.8), m('jump', 1, { below: 0.6 })], runs: 0.5, speed: 1.1, lasts: 0.95, jumps: 2, leaps: ['heave', 'arc'], throws: 1.3,
    says: 'A short, rough brawl. It drives for the nearest log, then jumps right at the boat.' },
  tambaqui: { first: 'run', close: 'run', moves: [m('run', 2.4), m('sound', 1.6), m('dive', 1)], runs: 1.35, speed: 0.85, lasts: 1.15, jumps: 1, leaps: ['heave'], throws: 0.7,
    says: 'Long, heavy runs into the drowned trees, and one last burst at the boat when it looks beaten.' },
  shovelnose: { first: 'run', close: 'run', moves: [m('run', 3.4), m('dive', 1), m('shake', 0.7)], runs: 1.1, speed: 1.2, lasts: 1, swerves: true, jumps: 1, leaps: ['heave'], throws: 0.8,
    says: 'The quick one among the big catfish: one hard run after another, low down, always changing direction.' },
  catfish: { first: 'dive', close: 'sound', moves: [m('hug', 2), m('sound', 1.7), m('dive', 1.2, { above: 0.35 })], runs: 1.15, speed: 0.85, lasts: 1.05, jumps: 1, leaps: ['heave'], throws: 0.6,
    says: 'Heads straight for the sunken logs. Stop it there, and the rest is a slow haul off the bottom.' },
  arapaima: { first: 'run', close: 'jump', moves: [m('shake', 1.8), m('jump', 1.5), m('gulp', 1.4, { below: 0.75 }), m('sound', 1.2)], runs: 0.75, speed: 1, lasts: 1, jumps: 2, leaps: ['arc', 'heave'], throws: 1.3,
    big: { jumps: 1, leaps: ['heave'] }, says: 'It must come up for air. That is your moment to gain line, but watch for the leap and the great shake of its head.' },
  // the sea
  bonefish: { first: 'run', close: 'circle', moves: [m('run', 2.2, { above: 0.45 }), m('charge', 2), m('circle', 1.8, { below: 0.65 })], runs: 1.6, speed: 1.55, lasts: 0.9, jumps: 1, leaps: ['arc'], throws: 1.1,
    says: 'All speed. After the long first run it turns and comes straight at you: reel as fast as you can.' },
  snook: { first: 'dive', close: 'shake', moves: [m('dive', 2.2), m('jump', 1.6), m('shake', 1.5), m('run', 1)], runs: 0.9, speed: 1.15, lasts: 0.95, jumps: 3, leaps: ['arc'], throws: 1,
    big: { jumps: 1, leaps: ['heave'] }, says: 'Won or lost in the first seconds: it bolts for cover. Hold hard, then give slack for the jumps.' },
  jack: { first: 'run', close: 'run', moves: [m('circle', 2.8), m('sound', 1.8), m('run', 1.1)], runs: 1.15, speed: 1.15, lasts: 1.25, jumps: 1, leaps: ['heave'], throws: 0.5,
    says: 'Never jumps and never gives up. It circles with its flat side to you: take line each time it swings your way.' },
  mahi: { first: 'jump', close: 'jump', moves: [m('jump', 2.8), m('run', 1.8), m('sound', 1.2, { below: 0.65 })], runs: 0.95, speed: 1.3, lasts: 0.9, jumps: 4, leaps: ['cartwheel', 'tailwalk'], throws: 1.1,
    big: { close: 'sound' }, says: 'Lights up and cartwheels the moment it is hooked. The big ones go straight down beside the boat.' },
  barracuda: { first: 'run', close: 'shake', moves: [m('run', 2, { above: 0.35 }), m('jump', 2, { above: 0.3 }), m('shake', 1, { below: 0.7 })], runs: 0.8, speed: 1.65, lasts: 0.7, jumps: 3, leaps: ['greyhound'], throws: 0.9,
    says: 'A searing run and long flat leaps, then it is nearly spent. Press it once the runs get short.' },
  sailfish: { first: 'jump', close: 'jump', moves: [m('jump', 3.6), m('run', 2.2)], runs: 1.1, speed: 1.6, lasts: 0.8, jumps: 5, leaps: ['tailwalk', 'greyhound', 'tailwalk'], throws: 1,
    says: 'Speed and air, not strength. Slack for the tail-walking, then wind up the line at once.' },
  tarpon: { first: 'jump', close: 'run', moves: [m('jump', 2.6), m('run', 1.8), m('gulp', 1.7, { below: 0.65 })], runs: 1.1, speed: 1.1, lasts: 1.1, jumps: 4, leaps: ['cartwheel', 'arc'], throws: 1.6,
    big: { jumps: 3 }, says: 'Give it slack every time it leaps, or it throws the hook. When it rolls up to gulp air, pull hard and spoil its breath.' },
  grouper: { first: 'dive', close: 'sound', moves: [m('dive', 2.4), m('sound', 1.6, { below: 0.85 }), m('shake', 1.2)], runs: 0.7, speed: 0.75, lasts: 0.8, jumps: 1, leaps: ['heave'], throws: 0.4,
    says: 'One brute dive for its hole. Give nothing for the first half minute, and it is nearly yours.' },
  marlin: { first: 'run', close: 'run', moves: [m('jump', 2.4, { above: 0.25 }), m('run', 1.6, { above: 0.4 }), m('sound', 2, { below: 0.75 }), m('charge', 0.9)], runs: 1.6, speed: 1.5, lasts: 1.05, jumps: 4, leaps: ['greyhound', 'tailwalk'], throws: 1.1,
    big: { jumps: 2, leaps: ['greyhound', 'heave'] }, says: 'A blazing first run and leaps across the sea, then it goes deep and it is a test of patience.' },
  shark: { first: 'run', close: 'roll', moves: [m('run', 2.4), m('shake', 1.8), m('roll', 1.8), m('sound', 1.4)], runs: 0.9, speed: 0.95, lasts: 1.15, swerves: true, jumps: 1, leaps: ['heave'], throws: 0.6,
    says: 'It pulls and pulls, turning all the time. When it rolls up in the line, ease off, or its rough skin wears it through.' },
};

/** How this fish fights: as its kind does, and as the big ones of its kind do if it is one of the two biggest sizes of five or the biggest of three. */
export function temperOf(id: SpeciesId, classIndex = 0): Temper {
  const t = TEMPERS[id], sizes = rulesFor(id).classes.length;
  return t.big && classIndex >= (sizes === 5 ? 3 : 2) ? { ...t, ...t.big } : t;
}
