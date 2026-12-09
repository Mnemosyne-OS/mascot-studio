/**
 * The Gesture row of the montage's Position palette, shown for a fur creature's clip: one tile
 * per gesture (montage/furGestures.ts) and one for none, the start of the gesture in its clip,
 * and what went wrong with it once the clip changed around it. A tile a rule keeps off is greyed
 * out, the reason in its tooltip (montage/gestureRules.ts). Picking writes `gesture` and
 * `gestureAt`, the fields a film imported as JSON carries; picking the clip's own gesture again
 * writes only when it left its window.
 */
import type { ScenarioBeat } from '@mascot-engine';
import type { Key } from '../i18n/strings';
import { FUR_GESTURES, isFurGesture, type FurGesture } from './furGestures';
import { gestureBlockers, gestureIssues, gestureWindow, placeGesture, type GestureClip, type GestureIssue } from './gestureRules';
import { MotionGlyph } from './MotionGlyph';

type Translate = (key: Key, vars?: Record<string, string | number>) => string;

// Kept in the module: a component file that also exports a constant breaks Fast Refresh
const GESTURE_LABEL_KEYS: Readonly<Record<FurGesture, Key>> = {
  saut: 'tl.gesture.saut',
  tourne: 'tl.gesture.tourne',
  salto: 'tl.gesture.salto',
  danse: 'tl.gesture.danse',
  hoche: 'tl.gesture.hoche',
  non: 'tl.gesture.non',
  trepigne: 'tl.gesture.trepigne',
  fier: 'tl.gesture.fier',
  tremble: 'tl.gesture.tremble',
  toupie: 'tl.gesture.toupie',
  vrille: 'tl.gesture.vrille',
  regarde: 'tl.gesture.regarde',
  avance: 'tl.gesture.avance',
  recule: 'tl.gesture.recule',
  rebond: 'tl.gesture.rebond',
};

const ISSUE_KEYS: Readonly<Record<GestureIssue, Key>> = {
  bubble: 'tl.gestureBubble',
  sign: 'tl.gestureSign',
  room: 'tl.gestureRoom',
  outside: 'tl.gestureOutside',
};

/** The start slider's step: every entrance, exit and gesture length is a multiple of it. */
const START_STEP = 0.05;

/**
 * What is wrong with the clip's gesture, one line each; nothing when all is well. `goesOn`: a
 * later clip of the track goes on with the gesture (`gestureGoesOn`), as after a cut. `twice`:
 * part of it plays twice, on this clip and on the one that goes on with it (`gesturePlaysTwice`).
 */
export function GestureIssueNotes({
  clip,
  goesOn = false,
  twice = false,
  t,
}: {
  clip: GestureClip;
  goesOn?: boolean;
  twice?: boolean;
  t: Translate;
}): JSX.Element | null {
  const g = clip.gesture;
  const issues = gestureIssues(clip, goesOn);
  if (!isFurGesture(g) || (issues.length === 0 && !twice)) return null;
  const name = t(GESTURE_LABEL_KEYS[g]);
  return (
    <>
      {issues.map((issue) => (
        <p key={issue} className="ms-move-warn">
          {t(ISSUE_KEYS[issue], { name })}
        </p>
      ))}
      {twice && <p className="ms-move-warn">{t('tl.gestureTwice', { name })}</p>}
    </>
  );
}

export function GesturePicker({
  clip,
  goesOn = false,
  twice = false,
  t,
  onPatch,
}: {
  clip: GestureClip;
  /** A later clip of the track goes on with the gesture (`gestureGoesOn`), as after a cut. */
  goesOn?: boolean;
  /** Part of the gesture plays twice, here and on the clip that goes on with it (`gesturePlaysTwice`). */
  twice?: boolean;
  t: Translate;
  /** Writes on the clip; `step` marks an undo step first (a tile, not a slider being dragged). */
  onPatch: (patch: Partial<ScenarioBeat>, step: boolean) => void;
}): JSX.Element {
  const current: FurGesture | 'none' = isFurGesture(clip.gesture) ? clip.gesture : 'none';
  const win = current === 'none' ? null : gestureWindow(clip, current);
  const at = Number(clip.gestureAt) || 0;
  // A start the rules accept (an imported one within their slack, one cut in two) stays reachable
  const fits = !gestureIssues(clip, goesOn).includes('outside');
  const lo = win ? (fits ? Math.min(win.from, at) : win.from) : 0;
  const hi = win ? (fits ? Math.max(win.to, at) : win.to) : 0;
  const title = t('tl.gestureTitle');
  const none = t('tl.gestureNone');
  return (
    <div className="ms-move-row" role="group" aria-label={title}>
      <span className="ms-drawer-sublabel">{title}</span>
      <div className="ms-move-tiles">
        <button
          type="button"
          className={`ms-move-tile${current === 'none' ? ' chosen' : ''}`}
          aria-pressed={current === 'none'}
          aria-label={none}
          title={none}
          onClick={() => onPatch({ gesture: 'none' }, true)}
        >
          <MotionGlyph kind="gesture" id="none" size={30} />
        </button>
        {FUR_GESTURES.map((g) => {
          const name = t(GESTURE_LABEL_KEYS[g]);
          // The clip's own gesture stays pickable: picking it again brings it back inside its window
          // when it left it, and leaves it where it is otherwise (cut in two, it would play twice)
          const blocker = g === current ? undefined : gestureBlockers(clip, g)[0];
          return (
            <button
              key={g}
              type="button"
              className={`ms-move-tile${current === g ? ' chosen' : ''}`}
              aria-pressed={current === g}
              aria-label={name}
              title={blocker ? t(ISSUE_KEYS[blocker], { name }) : name}
              disabled={Boolean(blocker)}
              onClick={() => {
                if (g === current && fits) return;
                const placed = placeGesture(clip, g);
                if (placed) onPatch(placed, true);
              }}
            >
              <MotionGlyph kind="gesture" id={g} size={30} />
            </button>
          );
        })}
      </div>
      {win && (
        <label className="ms-tl-field">
          {t('tl.gestureAt', { s: at.toFixed(2) })}
          <input
            type="range"
            min={lo}
            max={hi}
            step={START_STEP}
            value={Math.max(lo, Math.min(hi, at))}
            onChange={(e) => onPatch({ gestureAt: Math.round((parseFloat(e.target.value) || 0) * 100) / 100 }, false)}
          />
        </label>
      )}
      <GestureIssueNotes clip={clip} goesOn={goesOn} twice={twice} t={t} />
    </div>
  );
}
