/**
 * The names of mascot-lib's catalogue (backgrounds, effects, styles, expressions, objects, music,
 * colour themes, character roles) in the person's language. mascot-lib writes them in French for
 * every tool that shares it, so the studio translates them here, never in the library. A name
 * without a translation shows the library's own label.
 */
import type { Key } from './strings';

export type LibKind = 'bg' | 'fx' | 'style' | 'exp' | 'face' | 'prop' | 'stage' | 'music' | 'mood' | 'theme' | 'role';

const PREFIX: Record<LibKind, string> = {
  bg: 'bgName',
  fx: 'fxName',
  style: 'style',
  exp: 'expName',
  // A clip's mood, a vector expression or a fur creature's (joie, rire…), as the sheet names it
  face: 'mood',
  prop: 'propName',
  stage: 'stageName',
  music: 'musicName',
  mood: 'musicMood',
  theme: 'themeName',
  role: 'roleName',
};

export function libName(t: (key: Key) => string, kind: LibKind, id: string, fallback?: string): string {
  const key = `${PREFIX[kind]}.${id}` as Key;
  const name = t(key);
  return name === key ? (fallback ?? id) : name;
}
