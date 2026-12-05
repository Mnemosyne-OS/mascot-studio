import { useCallback, useEffect, useState } from 'react';
import { onHostConfig } from '../sdk/mnemo-sdk';
import { isLang, translate, type Key, type Lang } from './strings';

function initialLang(): Lang {
  try {
    const base = new URLSearchParams(window.location.search).get('lang')?.split('-')[0]?.toLowerCase();
    if (isLang(base)) return base;
  } catch (err) {
    console.warn('[mascot-studio] language not read from URL:', err);
  }
  return 'en';
}

export function useI18n() {
  const [lang, setLang] = useState<Lang>(initialLang);

  useEffect(
    () =>
      onHostConfig(
        (cfg) => {
          const base = cfg.lang?.split('-')[0]?.toLowerCase();
          if (isLang(base)) setLang(base);
        },
        { apply: false }
      ),
    []
  );

  const t = useCallback((key: Key, vars?: Record<string, string | number>) => translate(lang, key, vars), [lang]);
  return { lang, t };
}
