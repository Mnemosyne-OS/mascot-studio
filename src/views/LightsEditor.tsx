/**
 * The lights palette of a fur creature: up to three lights to place around it. A disc seen from
 * the camera says where each one comes from (drag its dot), in front of the creature or behind
 * it (a rim of colour); each has its colour and strength.
 */
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { Key } from '../i18n/strings';
import { IconPlus, IconTrash } from '../Icons';
import type { FurConfig } from '../model/characters';
import { LIGHT_COLORS, LIGHT_POWER_MAX, addLight, lightPatch, onDisc, readLights, removeLight, type LightSlot } from '../model/lights';

type T = (key: Key, vars?: Record<string, string | number>) => string;

const PAD = 168;
const R = 70;
const C0 = PAD / 2;

export function LightsEditor({ cfg, onChange, t }: { cfg: FurConfig; onChange: (patch: FurConfig, live?: boolean) => void; t: T }): JSX.Element {
  const lights = readLights(cfg);
  const [chosen, setChosen] = useState<LightSlot | null>(null);
  const current = lights.find((l) => l.slot === chosen) ?? lights[0] ?? null;
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<LightSlot | null>(null);

  const toDisc = (e: ReactPointerEvent): [number, number] => {
    const m = svg.current?.getScreenCTM();
    if (!m) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return onDisc((p.x - C0) / R, (C0 - p.y) / R);
  };
  const place = () => {
    const added = addLight(cfg);
    if (!added) return;
    onChange(added.patch);
    setChosen(added.slot);
  };

  return (
    <>
      <div className="lights-slots">
        {lights.map((l) => (
          <button
            key={l.slot}
            type="button"
            className={`lights-slot${current?.slot === l.slot ? ' chosen' : ''}`}
            title={t('lights.n', { n: l.slot })}
            aria-label={t('lights.n', { n: l.slot })}
            aria-pressed={current?.slot === l.slot}
            onClick={() => setChosen(l.slot)}
          >
            {/* The light's own colour: data, not a theme colour */}
            <span className="lights-dot" style={{ background: l.color }} />
          </button>
        ))}
        <button type="button" className="icon-btn" title={t('lights.add')} aria-label={t('lights.add')} disabled={lights.length >= 3} onClick={place}>
          <IconPlus />
        </button>
        {current && (
          <button type="button" className="icon-btn" title={t('lights.remove')} aria-label={t('lights.remove')} onClick={() => onChange(removeLight(current.slot))}>
            <IconTrash />
          </button>
        )}
      </div>
      {lights.length > 0 && (
        <svg
          ref={svg}
          className="lights-pad"
          viewBox={`0 0 ${PAD} ${PAD}`}
          role="img"
          aria-label={t('lights.pad')}
          onPointerMove={(e) => {
            if (drag === null) return;
            const [x, y] = toDisc(e);
            onChange(lightPatch(drag, { x, y }), true);
          }}
          onPointerUp={() => setDrag(null)}
          onPointerCancel={() => setDrag(null)}
        >
          <circle className="lights-rim" cx={C0} cy={C0} r={R} />
          <line className="axis" x1={C0 - R} y1={C0} x2={C0 + R} y2={C0} />
          <line className="axis" x1={C0} y1={C0 - R} x2={C0} y2={C0 + R} />
          {/* The creature, in its own fur colour */}
          <circle className="lights-body" cx={C0} cy={C0} r={20} style={{ fill: String(cfg.fur ?? '') || undefined }} />
          {lights.map((l) => (
            <g
              key={l.slot}
              className={`lights-handle${l.behind ? ' behind' : ''}${current?.slot === l.slot ? ' chosen' : ''}`}
              onPointerDown={(e) => {
                e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId);
                setChosen(l.slot);
                setDrag(l.slot);
              }}
            >
              <line className="lights-ray" x1={C0 + l.x * R} y1={C0 - l.y * R} x2={C0} y2={C0} style={{ stroke: l.color }} />
              <circle cx={C0 + l.x * R} cy={C0 - l.y * R} r={11} style={{ fill: l.behind ? 'transparent' : l.color, stroke: l.color }} />
              <text x={C0 + l.x * R} y={C0 - l.y * R + 0.5}>
                {l.slot}
              </text>
            </g>
          ))}
        </svg>
      )}
      {current && (
        <>
          <div className="pal-row">
            <span>{t('lights.where')}</span>
            <div className="segmented" role="group" aria-label={t('lights.where')}>
              <button type="button" className={current.behind ? '' : 'chosen'} onClick={() => onChange(lightPatch(current.slot, { behind: false }))}>
                {t('lights.front')}
              </button>
              <button type="button" className={current.behind ? 'chosen' : ''} onClick={() => onChange(lightPatch(current.slot, { behind: true }))}>
                {t('lights.behind')}
              </button>
            </div>
          </div>
          <div className="pal-row swatch-row">
            <span>{t('lights.color')}</span>
            <div className="swatches">
              {LIGHT_COLORS.map((col) => (
                <button
                  key={col}
                  type="button"
                  className={`swatch${current.color === col ? ' chosen' : ''}`}
                  style={{ background: col }}
                  aria-label={col}
                  onClick={() => onChange(lightPatch(current.slot, { color: col }))}
                />
              ))}
              <input type="color" value={current.color} aria-label={t('lights.color')} onChange={(e) => onChange(lightPatch(current.slot, { color: e.target.value }))} />
            </div>
          </div>
          <div className="pal-row">
            <span>{t('lights.power')}</span>
            <input
              type="range"
              aria-label={t('lights.power')}
              min={0.1}
              max={LIGHT_POWER_MAX}
              step={0.01}
              value={current.power}
              onChange={(e) => onChange(lightPatch(current.slot, { power: Number(e.target.value) }), true)}
            />
            <output>{current.power.toFixed(2)}</output>
          </div>
        </>
      )}
    </>
  );
}
