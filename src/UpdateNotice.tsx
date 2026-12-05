import { useEffect, useState } from 'react';
import { onHostConfig, type MnemoCartridgeSDK } from './sdk/mnemo-sdk';
import { foldHostConfig, UPDATE_STRINGS, updateLang, type NoticeState } from './updateStrings';

export function UpdateNotice({ sdk, bundledVersion, initialLang }: {
  sdk: MnemoCartridgeSDK;
  bundledVersion: string;
  initialLang?: string;
}): JSX.Element {
  const [notice, setNotice] = useState<NoticeState>(initialLang ? { lang: initialLang } : {});
  const [unheard, setUnheard] = useState(false);
  useEffect(() => onHostConfig((cfg) => setNotice((prev) => foldHostConfig(prev, cfg)), { apply: false }), []);

  const s = UPDATE_STRINGS[updateLang(notice.lang)];
  const version = notice.version ?? bundledVersion;
  const update = notice.update;
  const open = (): void => {
    sdk.showUpdateInHub()
      .then((r) => setUnheard(!r?.opened))
      .catch((err: unknown) => {
        console.warn('[UpdateNotice] the Hub could not be opened:', err);
        setUnheard(true);
      });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {update?.state === 'newer' ? (
        <button type="button" onClick={open} style={styles.badgeNew}>{s.badgeNew(version, update.latestVersion)}</button>
      ) : (
        <span style={styles.badge} title={update?.state === 'current' ? s.current : undefined}>{s.badge(version)}</span>
      )}
      {update?.state === 'newer' && (
        <p role="status" style={styles.line}>
          {update.critical ? s.critical(update.latestVersion) : s.available(update.latestVersion)}{' '}
          {unheard ? s.openYourself : <button type="button" onClick={open} style={styles.link}>{s.open}</button>}
        </p>
      )}
    </div>
  );
}

const styles = {
  badge: {
    alignSelf: 'flex-start',
    fontSize: 11,
    fontWeight: 600,
    padding: '2px 9px',
    borderRadius: 999,
    color: 'var(--g-muted, #9490a6)',
    border: '1px solid var(--glass-edge, rgba(255,255,255,0.16))',
  },
  badgeNew: {
    alignSelf: 'flex-start',
    fontSize: 11,
    fontWeight: 600,
    padding: '2px 9px',
    borderRadius: 999,
    cursor: 'pointer',
    color: '#fff',
    background: 'var(--g-accent, #7c6bf5)',
    border: '1px solid transparent',
  },
  line: { margin: 0, fontSize: 12, color: 'var(--g-text)' },
  link: {
    font: 'inherit',
    padding: 0,
    border: 'none',
    background: 'none',
    cursor: 'pointer',
    color: 'var(--g-accent, #7c6bf5)',
    textDecoration: 'underline',
  },
} as const;
