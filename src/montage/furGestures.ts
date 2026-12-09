/**
 * The body moves a 3D (fur) actor plays inside a montage clip: the clip's `gesture` names one,
 * its `gestureAt` says when it starts. Each one is a pure function of the seconds since it
 * started, so a frame looks the same played, scrubbed or exported.
 * The first nine are the fur stage's own moves (`fur/stage.html`, the `move` order the character
 * sheet plays), cut to a length when the stage loops them. The last six are new, made for the
 * montage: they use the depth and the turn a flat sticker does not have.
 * What a gesture adds is split by who draws it. The stage turns and squashes the body (rx, ry,
 * rz, squash). The montage moves and scales the picture (dx, dy, scale), so the sign the creature
 * holds goes with it.
 */

const TAU = Math.PI * 2;

/**
 * One unit of the fur stage in the space a mascot is drawn in (400 units per `size`): a
 * creature at rest is about 2.2 stage units tall and is drawn 320 units tall.
 */
export const STAGE_UNIT = 145;

/** Every gesture a clip can name, in the order the catalog lists them: the stage's nine, then the montage's six. */
export const FUR_GESTURES = [
  'saut',
  'tourne',
  'salto',
  'danse',
  'hoche',
  'non',
  'trepigne',
  'fier',
  'tremble',
  'toupie',
  'vrille',
  'regarde',
  'avance',
  'recule',
  'rebond',
] as const;

/** The name of one gesture, as a clip's `gesture` field holds it. */
export type FurGesture = (typeof FUR_GESTURES)[number];

/** How long each gesture lasts, in seconds. A held one (a state more than a move) lasts until its clip ends. */
export const GESTURE_SECONDS: Readonly<Record<FurGesture, number>> = {
  saut: 0.9,
  tourne: 1,
  salto: 1.2,
  danse: 2.1,
  hoche: 1.6,
  non: 1.1,
  trepigne: 1.2,
  fier: Infinity,
  tremble: Infinity,
  toupie: 1.1,
  vrille: 1.1,
  regarde: 1.8,
  avance: 1.4,
  recule: 1.3,
  rebond: 1.4,
};

/** What a gesture adds to the creature at one moment: neutral is NO_GESTURE. */
export interface GestureMotion {
  /** Montage part, in the mascot's units: moved (dx to the right, dy down) and scaled about its feet. */
  dx: number;
  dy: number;
  scale: number;
  /** Stage part: pitch (rx), turn (ry, above 0 toward the right of the stage) and roll (rz) in radians, and the volume-keeping squash (above 1 is taller). */
  rx: number;
  ry: number;
  rz: number;
  squash: number;
}

/** No gesture: nothing moved, scaled, turned or squashed. */
export const NO_GESTURE: Readonly<GestureMotion> = Object.freeze({ dx: 0, dy: 0, scale: 1, rx: 0, ry: 0, rz: 0, squash: 1 });

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

function smoothstep(a: number, b: number, v: number): number {
  const x = clamp01((v - a) / (b - a));
  return x * x * (3 - 2 * x);
}

function easeInOutCubic(v: number): number {
  const x = clamp01(v);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

/** 0 at both ends of [0, len] and 1 in between, reached in `ramp` seconds. */
function envelope(p: number, len: number, ramp = 0.2): number {
  return Math.min(clamp01(p / ramp), clamp01((len - p) / ramp));
}

/** Up over `rise` seconds, held, down over the last `fall` seconds of [0, len]. */
function plateau(p: number, len: number, rise: number, fall: number): number {
  return Math.min(smoothstep(0, rise, p), 1 - smoothstep(len - fall, len, p));
}

/** Whether `name` is a gesture a fur creature plays (any other name plays nothing). */
export function isFurGesture(name: unknown): name is FurGesture {
  return typeof name === 'string' && (FUR_GESTURES as readonly string[]).includes(name);
}

/** The gesture's motion `p` seconds after it started: neutral before it starts and once it is over. */
export function gestureMotion(name: string | undefined, p: number): GestureMotion {
  if (!isFurGesture(name) || !(p >= 0) || p >= GESTURE_SECONDS[name]) return { ...NO_GESTURE };
  const g: GestureMotion = { ...NO_GESTURE };
  const U = STAGE_UNIT;
  switch (name) {
    // The fur stage's own moves
    case 'saut':
      // Two hops (the stage's hop, made higher to read from across the stage)
      g.dy = -Math.abs(Math.sin(p * 7)) * 0.3 * U;
      break;
    case 'tourne':
      g.ry = TAU * smoothstep(0, 0.9, p);
      break;
    case 'salto':
      g.rx = -TAU * smoothstep(0.1, 0.9, p);
      g.dy = -Math.sin(Math.min(1, p / 1.1) * Math.PI) * 0.9 * U;
      break;
    case 'danse': {
      const k = envelope(p, GESTURE_SECONDS.danse);
      g.dx = Math.sin(p * 6) * 0.35 * U * k;
      g.dy = -Math.abs(Math.sin(p * 12)) * 0.22 * U * k;
      g.rz = -Math.cos(p * 6) * 0.22 * k;
      g.ry = Math.sin(p * 6) * 0.35 * k;
      break;
    }
    case 'hoche':
      g.rx = Math.sin(p * 7) * 0.12 * Math.max(0, 1 - p / 1.6);
      break;
    case 'non':
      g.ry = Math.sin(p * 14) * 0.28 * Math.max(0, 1 - p / 1.1);
      break;
    case 'trepigne': {
      const k = envelope(p, GESTURE_SECONDS.trepigne, 0.1);
      g.dy = -Math.abs(Math.sin(p * 16)) * 0.1 * U * k;
      g.rz = Math.sin(p * 16) * 0.08 * k;
      break;
    }
    case 'fier': {
      const k = Math.min(1, p / 0.4);
      g.squash = 1 + k * 0.08;
      g.rx = -k * 0.12;
      break;
    }
    case 'tremble':
      g.dx = Math.sin(p * 50) * 0.03 * U;
      break;
    // Made for the montage
    case 'toupie': {
      // Two fast turns on itself, lifted a little in the middle
      const u = p / GESTURE_SECONDS.toupie;
      g.ry = 2 * TAU * easeInOutCubic(u);
      g.dy = -Math.sin(u * Math.PI) * 0.12 * U;
      break;
    }
    case 'vrille': {
      // Crouches, jumps while turning once, lands
      const air = clamp01((p - 0.15) / 0.8);
      g.dy = -Math.sin(air * Math.PI) * 0.6 * U;
      g.ry = TAU * smoothstep(0.2, 0.9, p);
      if (p < 0.15) g.squash = 1 - 0.16 * Math.sin((p / 0.15) * Math.PI);
      else if (p < 0.95) g.squash = 1 + 0.08 * Math.sin(air * Math.PI);
      else g.squash = 1 - 0.12 * Math.sin(((p - 0.95) / 0.15) * Math.PI);
      break;
    }
    case 'regarde':
      // Looks to its right, then to its left
      g.ry = 0.75 * Math.sin((TAU * p) / GESTURE_SECONDS.regarde) * envelope(p, GESTURE_SECONDS.regarde, 0.15);
      break;
    case 'avance': {
      // A step toward the camera: bigger and lower on the stage, then back to its place
      const k = plateau(p, GESTURE_SECONDS.avance, 0.35, 0.45);
      g.scale = 1 + 0.28 * k;
      g.dy = 0.1 * U * k;
      g.squash = 1 + 0.05 * Math.sin(p * 14) * k;
      break;
    }
    case 'recule': {
      // Startled: a hop back, smaller and higher (further away), leaning back, then it returns
      const k = plateau(p, GESTURE_SECONDS.recule, 0.25, 0.55);
      g.scale = 1 - 0.2 * k;
      g.dy = -0.12 * U * k - (p < 0.3 ? Math.sin((p / 0.3) * Math.PI) * 0.15 * U : 0);
      g.rx = -0.1 * k;
      break;
    }
    case 'rebond':
      g.dy = -Math.abs(Math.sin(p * 9)) * Math.exp(-p * 2.2) * 0.4 * U;
      g.squash = 1 + 0.22 * Math.sin(p * 18) * Math.exp(-p * 3);
      break;
  }
  return g;
}
