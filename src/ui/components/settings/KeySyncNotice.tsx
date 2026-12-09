import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';

export type KeySyncState = 'native' | 'local' | 'synced' | 'pending';

/**
 * Where the API key actually lives (`UX-NAV-11`, `OD-07`). `synced` mirrors the real mechanism:
 * the server issues a per-account vault key, so its operator can decrypt the synced key.
 */
export function useKeySyncState(): KeySyncState {
  const target = useAppStore((s) => s.adapters?.target);
  const status = useAppStore((s) => s.googleAuthStatus);
  const dbReady = useAppStore((s) => s.googleDbReady);
  const keySyncActive = useAppStore((s) => s.googleKeySyncActive);
  if (target && target !== 'web') {
    return 'native';
  }
  if (status !== 'signed_in') {
    return 'local';
  }
  return dbReady && keySyncActive ? 'synced' : 'pending';
}

export function KeySyncNotice({ testId, className = '' }: { testId: string; className?: string }) {
  const state = useKeySyncState();
  return (
    <p data-testid={testId} className={`text-xs text-[var(--text-secondary)] ${className}`.trim()}>
      {t(`uxSettings.keySync.${state}`)}
    </p>
  );
}
