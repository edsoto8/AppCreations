/**
 * The dials you are most likely to want to turn.
 * Distances are metres. Seasonal colours live in `seasons/palette.ts`.
 */

export const TREE = {
  /** Change this for a different oak; the same seed always grows the same tree. */
  seed: 1847,

  trunk: {
    /** Where the lowest limbs leave the trunk. */
    height: 2.9,
    /** Radius at roughly chest height. */
    radius: 0.66,
    /** Extra width at ground level, as a multiple of `radius`. */
    flare: 1.05,
    /** How far the trunk wanders sideways over its height. */
    lean: 0.32,
  },

  /** The volume the branches grow to fill. */
  crown: {
    centerY: 7.1,
    /** Horizontal reach. Raise for a broader tree. */
    radius: 8.8,
    /** Height above and depth below `centerY`. */
    up: 5.5,
    down: 3.3,
    /** 0 = smooth dome, 0.4 = very lumpy outline. */
    irregularity: 0.38,
  },

  limbs: {
    count: 13,
    /** How strongly limbs bend and wander. */
    gnarl: 0.55,
  },

  branching: {
    /** Number of points the branches compete for. More = denser winter tree. */
    attractors: 8200,
    /** How far a branch can sense open space, and how close it gets before stopping. */
    influence: 2.7,
    clearance: 0.44,
    step: 0.27,
    /** Higher = thicker limbs relative to twigs. */
    taper: 1.14,
  },

  roots: { count: 9, reach: 5.2 },
} as const;

export const WIND = {
  /** 0 = still air, 1 = gentle breeze, 2 = blustery. */
  strength: 1,
  /** How quickly gusts pass. */
  speed: 1,
} as const;

export const CAMERA = {
  /** Three-quarter opening view, in degrees. */
  azimuth: 34,
  elevation: 5,
  minElevation: -5,
  maxElevation: 62,
} as const;
