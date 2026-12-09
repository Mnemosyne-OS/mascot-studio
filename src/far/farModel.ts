/**
 * When MascotStudio draws its distance view, and how big.
 *
 * The board is CSS-scaled around the iframe, so the cartridge's own pixels
 * never change however far away it is: the zoom can only be learned from the
 * host (`MnemoHostConfig.zoom`). At 40% the studio's 13px tabs paint at 5px and
 * its montage is a smear, so from that far it shows only what someone would
 * come closer FOR, drawn at a constant apparent size (same rule as the Founders
 * Console's far view).
 *
 * The thresholds are the board's own (infinity-edition lib/canvasLod), so the
 * studio switches when every built-in window does.
 */

/** Below this zoom the distance view takes over. */
export const FAR_ENTER_ZOOM = 0.7;
/** It stays until the zoom is back above this: a wheel resting on the line cannot flicker it. */
export const FAR_EXIT_ZOOM = 0.78;
/** Never draw bigger than this many times the base size, however far away. */
export const FAR_MAX_SCALE = 5;

/**
 * Whether the distance view should show. An unknown zoom (no host, an older
 * host) is the normal view, never a degraded one on a guess.
 */
export function decideFar(zoom: number | undefined, wasFar: boolean): boolean {
  if (typeof zoom !== 'number' || !Number.isFinite(zoom) || zoom <= 0) return false;
  return wasFar ? zoom < FAR_EXIT_ZOOM : zoom < FAR_ENTER_ZOOM;
}

/**
 * The factor every length of the distance view is multiplied by: 1/zoom so it
 * lands on screen at its base size, capped, then shrunk to fit the window
 * (`frame`, the iframe's own box in world pixels) with a 10% margin.
 */
export function farLayoutScale(
  zoom: number,
  frame: { w: number; h: number },
  body: { width: number; height: number },
): number {
  const want = Number.isFinite(zoom) && zoom > 0 ? Math.min(FAR_MAX_SCALE, Math.max(1, 1 / zoom)) : 1;
  if (!frame.w || !frame.h) return want;
  const fit = Math.min((frame.w * 0.9) / body.width, (frame.h * 0.9) / body.height);
  return Math.max(0.1, Math.min(want, fit));
}
