/**
 * Deterministic animation solver for mascots.
 * Produces repeatable pose transforms, blink curves, speech mouth opening, and entrance squash/stretch
 * for any timestamp `t` (in seconds), making frame-by-frame video renders 100% deterministic.
 *
 * @module mascot-lib/motion
 */

export const TAU = Math.PI * 2;

export const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * clamp(t);

export function easeOutCubic(t) {
  const x = clamp(t);
  return 1 - Math.pow(1 - x, 3);
}

export function easeOutBack(t, overshoot = 1.65) {
  const x = clamp(t);
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + overshoot * Math.pow(x - 1, 2);
}

/**
 * Deterministic blink openness (1 = fully open, 0 = shut).
 * Blinks cleanly every ~3.4 seconds with a crisp 160ms curve.
 */
export function computeBlink(t, seed = 0) {
  const period = 3.4;
  const phase = (((t + seed * 0.73) % period) + period) % period;
  if (phase > 0.16) return 1;
  const u = phase / 0.16;
  return Math.abs(Math.cos(u * Math.PI));
}

/**
 * Synthetic talking cadence when `autoTalk` is active and no explicit `speechRms` is provided.
 */
export function computeAutoTalk(t) {
  const gate = Math.sin(t * 2.1) > -0.35 ? 1 : 0.12;
  const wave =
    0.5 +
    0.28 * Math.sin(t * 15.5) +
    0.16 * Math.sin(t * 23.0 + 1.1) +
    0.1 * Math.cos(t * 9.3);
  return clamp(wave * gate, 0, 1);
}

/**
 * Computes entrance transform and squash/stretch at time `t`.
 */
export function computeEntrance(entrance = 'none', t = 0, duration = 0.45) {
  if (!entrance || entrance === 'none') {
    return { dx: 0, dy: 0, sx: 1, sy: 1, alpha: 1, rot: 0, puff: 0 };
  }
  const u = clamp(t / Math.max(0.08, duration));
  if (u >= 1) {
    return { dx: 0, dy: 0, sx: 1, sy: 1, alpha: 1, rot: 0, puff: 0 };
  }
  if (entrance === 'pop') {
    const s = Math.max(0.01, easeOutBack(u, 1.9));
    const stretch = 1 + Math.sin(u * Math.PI * 1.5) * 0.14 * (1 - u);
    return {
      dx: 0,
      dy: (1 - u) * 18,
      sx: s * stretch,
      sy: s / stretch,
      alpha: clamp(u * 4),
      rot: (1 - easeOutCubic(u)) * -0.12,
      puff: u > 0.15 && u < 0.85 ? Math.sin(((u - 0.15) / 0.7) * Math.PI) : 0,
    };
  }
  if (entrance === 'slideUp') {
    const e = easeOutBack(u, 1.1);
    const sq = 1 + Math.sin(u * Math.PI) * 0.12;
    return {
      dx: 0,
      dy: (1 - e) * 180,
      sx: 1 / sq,
      sy: sq,
      alpha: clamp(u * 3.5),
      rot: 0,
      puff: 0,
    };
  }
  if (entrance === 'slideLeft') {
    const e = easeOutBack(u, 1.15);
    return {
      dx: (1 - e) * -220,
      dy: 0,
      sx: 1,
      sy: 1,
      alpha: clamp(u * 3.5),
      rot: (1 - easeOutCubic(u)) * -0.18,
      puff: 0,
    };
  }
  if (entrance === 'slideRight') {
    const e = easeOutBack(u, 1.15);
    return {
      dx: (1 - e) * 220,
      dy: 0,
      sx: 1,
      sy: 1,
      alpha: clamp(u * 3.5),
      rot: (1 - easeOutCubic(u)) * 0.18,
      puff: 0,
    };
  }
  if (entrance === 'drop') {
    // Drop then squash on ground impact at u=0.55
    if (u < 0.55) {
      const f = u / 0.55;
      const y = -220 * (1 - f * f);
      return { dx: 0, dy: y, sx: 0.9, sy: 1.12, alpha: clamp(u * 5), rot: 0, puff: 0 };
    }
    const r = (u - 0.55) / 0.45;
    const damp = Math.sin(r * Math.PI) * (1 - r);
    return {
      dx: 0,
      dy: damp * 14,
      sx: 1 + damp * 0.24,
      sy: 1 - damp * 0.22,
      alpha: 1,
      rot: 0,
      puff: Math.sin(r * Math.PI),
    };
  }
  return { dx: 0, dy: 0, sx: 1, sy: 1, alpha: 1, rot: 0, puff: 0 };
}

/**
 * Computes full frame state for a mascot render pass.
 */
export function computePose(spec = {}, t = 0) {
  const expression = spec.expression ?? 'happy';
  const prop = spec.prop ?? 'none';
  const mascot = spec.mascot ?? 'bip';
  const isHuman = ['alex', 'maya', 'nova', 'marcus'].includes(mascot);
  const defaultStyle = ['krab', 'octo', 'daemon', 'bitbot'].includes(mascot)
    ? 'cli-block'
    : isHuman
      ? 'cinema'
      : 'cartoon';
  const style = spec.style ?? defaultStyle;
  const time = Number.isFinite(t) ? t : 0;

  const ent = computeEntrance(spec.entrance ?? 'none', time, spec.entranceDuration ?? 0.45);
  const autoTalk = Boolean(spec.autoTalk || expression === 'talking');
  const rawRms = typeof spec.speechRms === 'number' ? clamp(spec.speechRms) : null;
  const talk = rawRms !== null ? rawRms : autoTalk ? computeAutoTalk(time) : 0;

  // Idle energy depends on expression (grounded subtle breathing for semi-realistic humans)
  const grounded = isHuman || style === 'cinema';
  let bobFreq = grounded ? 1.5 : 2.6;
  let bobAmp = grounded ? 1.6 : 5.5;
  let tiltAmp = grounded ? 0.012 : 0.035;
  let jitterX = 0;
  let jitterY = 0;

  if (expression === 'excited' || expression === 'proud') {
    bobFreq = grounded ? 3.2 : 6.2;
    bobAmp = grounded ? 3.4 : 10.5;
    tiltAmp = grounded ? 0.025 : 0.065;
  } else if (expression === 'panicked' || expression === 'angry') {
    bobFreq = grounded ? 6.5 : 11.0;
    bobAmp = grounded ? 2.0 : 4.0;
    jitterX = Math.sin(time * 47) * (grounded ? 1.1 : 2.8);
    jitterY = Math.cos(time * 53) * (grounded ? 0.9 : 2.2);
  } else if (expression === 'sleepy') {
    bobFreq = 1.25;
    bobAmp = grounded ? 1.4 : 3.0;
    tiltAmp = grounded ? 0.02 : 0.05;
  } else if (expression === 'dizzy') {
    bobFreq = grounded ? 2.4 : 3.6;
    bobAmp = grounded ? 2.6 : 5.0;
    tiltAmp = grounded ? 0.045 : 0.09;
  } else if (expression === 'deadpan') {
    bobFreq = 1.4;
    bobAmp = grounded ? 1.0 : 2.0;
    tiltAmp = 0.008;
  }

  const wave = Math.sin(time * bobFreq);
  const bobY = -Math.abs(wave) * bobAmp + talk * (grounded ? -1.2 : -3.5);
  const squash = grounded
    ? 1 + wave * 0.006 + talk * 0.008
    : 1 + wave * (expression === 'excited' ? 0.045 : 0.022) + talk * 0.035;
  const idleTilt = Math.sin(time * (bobFreq * 0.5)) * tiltAmp;

  const lookX = clamp(spec.lookX ?? 0, -1, 1);
  const lookY = clamp(spec.lookY ?? 0, -1, 1);

  return {
    mascot,
    expression,
    prop,
    time,
    talk,
    blink: computeBlink(time, mascot.length),
    bobY,
    squashX: ent.sx / squash,
    squashY: ent.sy * squash,
    dx: ent.dx + jitterX,
    dy: ent.dy + bobY + jitterY + (Number(spec.walkBobY) || 0),
    rot: ent.rot + idleTilt + lookX * 0.04 + (Number(spec.walkRot) || 0),
    alpha: ent.alpha,
    puff: ent.puff,
    lookX,
    lookY,
    flipX: Boolean(spec.flipX),
    signText: String(spec.signText ?? 'WOW!').slice(0, 14),
    stickerOutline: Boolean(spec.stickerOutline),
    theme: spec.theme ?? 'kawaii',
    style,
  };
}
