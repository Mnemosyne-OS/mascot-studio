/**
 * Lights placed around a fur creature, on top of its day / night / spotlight ambience. Up to three,
 * kept in the flat fur config as `l<n>x`, `l<n>y` (where it comes from, seen from the camera, on a
 * unit disc), `l<n>b` (1 = behind the creature), `l<n>c` (colour) and `l<n>p` (strength, 0 = none).
 * fur/stage.html reads the same keys.
 */
import type { FurConfig } from './characters';

export const LIGHT_SLOTS = [1, 2, 3] as const;
export type LightSlot = (typeof LIGHT_SLOTS)[number];

export const LIGHT_COLORS = ['#ffd9a8', '#ffffff', '#ff5a5a', '#ff9f43', '#ffe14d', '#5eff9a', '#4dd2ff', '#6b7cff', '#c86bff', '#ff6bd5'] as const;
export const LIGHT_POWER_MAX = 2;

export interface PlacedLight {
  slot: LightSlot;
  x: number;
  y: number;
  behind: boolean;
  color: string;
  power: number;
}

/** Where a new light goes: a warm key on the left, a cool fill on the right, a white rim behind. */
const STARTS: Record<LightSlot, Omit<PlacedLight, 'slot'>> = {
  1: { x: -0.65, y: 0.45, behind: false, color: '#ffd9a8', power: 1 },
  2: { x: 0.75, y: 0.15, behind: false, color: '#4dd2ff', power: 0.8 },
  3: { x: 0.1, y: 0.55, behind: true, color: '#ffffff', power: 1.2 },
};

const LIGHT_KEY = /^l[123][xybcp]$/;
/** True for a key of the placed lights (they change the light only, never the creature). */
export const isLightKey = (key: string): boolean => LIGHT_KEY.test(key);

const n = (v: unknown, fallback: number): number => {
  const x = Number(v);
  return Number.isFinite(x) ? x : fallback;
};

/** Keeps a point on the disc: a light comes from somewhere on the half-sphere it faces. */
export function onDisc(x: number, y: number): [number, number] {
  const r = Math.hypot(x, y);
  return r > 1 ? [x / r, y / r] : [x, y];
}

/** The lights a config holds, slot order; a light at strength 0 is not placed. */
export function readLights(cfg: FurConfig | undefined): PlacedLight[] {
  const out: PlacedLight[] = [];
  for (const slot of LIGHT_SLOTS) {
    const power = Math.min(LIGHT_POWER_MAX, Math.max(0, n(cfg?.[`l${slot}p`], 0)));
    if (power <= 0) continue;
    const [x, y] = onDisc(n(cfg?.[`l${slot}x`], STARTS[slot].x), n(cfg?.[`l${slot}y`], STARTS[slot].y));
    const color = String(cfg?.[`l${slot}c`] ?? '') || STARTS[slot].color;
    out.push({ slot, x, y, behind: n(cfg?.[`l${slot}b`], 0) === 1, color, power });
  }
  return out;
}

/** The config keys of one light's change. */
export function lightPatch(slot: LightSlot, change: Partial<Omit<PlacedLight, 'slot'>>): FurConfig {
  const patch: FurConfig = {};
  if (change.x !== undefined || change.y !== undefined) {
    const [x, y] = onDisc(change.x ?? 0, change.y ?? 0);
    if (change.x !== undefined) patch[`l${slot}x`] = Math.round(x * 100) / 100;
    if (change.y !== undefined) patch[`l${slot}y`] = Math.round(y * 100) / 100;
  }
  if (change.behind !== undefined) patch[`l${slot}b`] = change.behind ? 1 : 0;
  if (change.color !== undefined) patch[`l${slot}c`] = change.color;
  if (change.power !== undefined) patch[`l${slot}p`] = Math.min(LIGHT_POWER_MAX, Math.max(0, change.power));
  return patch;
}

/** Places a light in the first free slot, at its starting spot; null when all three are placed. */
export function addLight(cfg: FurConfig | undefined): { slot: LightSlot; patch: FurConfig } | null {
  const used = new Set(readLights(cfg).map((l) => l.slot));
  const slot = LIGHT_SLOTS.find((s) => !used.has(s));
  if (!slot) return null;
  return { slot, patch: lightPatch(slot, STARTS[slot]) };
}

/** Takes a light away (its other keys stay, harmless, so a new one starts from its own spot). */
export function removeLight(slot: LightSlot): FurConfig {
  return { [`l${slot}p`]: 0 };
}

/** The light's direction seen from the camera, as the stage lights the fur with it. */
export function lightDirection(l: Pick<PlacedLight, 'x' | 'y' | 'behind'>): [number, number, number] {
  const [x, y] = onDisc(l.x, l.y);
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y)) * (l.behind ? -1 : 1);
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

/** The placed-light keys of a config, so a new random look keeps the lights. */
export function lightKeysOf(cfg: FurConfig | undefined): FurConfig {
  return Object.fromEntries(Object.entries(cfg ?? {}).filter(([k]) => isLightKey(k)));
}
