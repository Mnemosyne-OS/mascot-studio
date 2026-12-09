/**
 * The two ways a character is drawn live: a fur stage (iframe driven by FurPuppet) and a
 * vector canvas (mascot-lib's drawMascot on a requestAnimationFrame loop).
 */
import { useEffect, useRef, useState } from 'react';
import { drawMascot, renderMascotSvg } from '@mascot-engine';
import { FurPuppet, furStageUrl } from '../engines/furPuppet';
import type { Character } from '../model/characters';

/** A fur stage. `onPuppet` receives the puppet once the stage answered, and null on unmount. */
export function FurStage({
  capture = false,
  className,
  title,
  onPuppet,
}: {
  capture?: boolean;
  className?: string;
  title: string;
  onPuppet: (p: FurPuppet | null) => void;
}): JSX.Element {
  const ref = useRef<HTMLIFrameElement>(null);
  const cb = useRef(onPuppet);
  cb.current = onPuppet;
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const puppet = new FurPuppet(el);
    let alive = true;
    puppet.ready.then(() => alive && cb.current(puppet)).catch(() => alive && cb.current(null));
    return () => {
      alive = false;
      puppet.dispose();
      cb.current(null);
    };
  }, [capture]);
  return <iframe ref={ref} className={className} title={title} src={furStageUrl(capture)} />;
}

/** A vector mascot animated live with an expression. */
export function VectorStage({
  character,
  expression,
  talk = false,
  className,
}: {
  character: Character;
  expression: string;
  talk?: boolean;
  className?: string;
}): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null);
  const spec = useRef({ character, expression, talk });
  spec.current = { character, expression, talk };
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return undefined;
    let raf = 0;
    const t0 = performance.now();
    const loop = () => {
      const { character: c, expression: e, talk: tk } = spec.current;
      const s = canvas.width;
      ctx.clearRect(0, 0, s, s);
      if (c.vector) {
        drawMascot(ctx, { ...c.vector, expression: e, autoTalk: tk, shadow: true, x: s / 2, y: s / 2, size: s * 0.82 }, (performance.now() - t0) / 1000);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className={className} width={640} height={640} />;
}

const svgCache = new Map<string, string>();

/** A still image of a character: the fur stage's photo, or the vector drawn as SVG. */
export function CharacterThumb({ character, size = 96 }: { character: Character; size?: number }): JSX.Element {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (character.engine === 'fur') {
      setSrc(character.thumb ?? null);
      return;
    }
    if (!character.vector) return;
    const key = JSON.stringify(character.vector);
    let url = svgCache.get(key);
    if (!url) {
      try {
        const svg = renderMascotSvg({ ...character.vector, expression: 'happy', stickerOutline: false }, 0.6, { width: 400, height: 400 });
        url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        svgCache.set(key, url);
      } catch (err) {
        console.error('[mascot-studio] thumbnail not drawn:', character.vector.mascot, err);
        url = '';
      }
    }
    setSrc(url || null);
  }, [character.engine, character.thumb, character.vector]);
  if (!src) {
    // A fur character without its photo yet: the capture stage is still loading, so it turns
    const loading = character.engine === 'fur' ? ' thumb-loading' : '';
    return <span className={`thumb thumb-empty${loading}`} style={{ width: size, height: size }} aria-hidden="true" />;
  }
  return <img className="thumb" src={src} width={size} height={size} alt="" draggable={false} />;
}
