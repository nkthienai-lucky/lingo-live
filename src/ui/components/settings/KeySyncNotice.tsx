import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';

export type KeySyncState = 'native' | 'local' | 'off' | 'locked' | 'synced';

/**
 * Where the API key actually lives (`UX-NAV-11`, `BR-35`). Key sync is opt-in and end-to-end
 * encrypted with the user's own Sync Passphrase (`ADR-005` §4.2): `synced` means the passphrase is
 * unlocked in this session, `locked` means it is on but the passphrase is not entered yet.
 */
export function useKeySyncState(): KeySyncState {
  const target = useAppStore((s) => s.adapters?.target);
  const status = useAppStore((s) => s.googleAuthStatus);
  const enabled = useAppStore((s) => s.settings.syncIncludeApiKeys);
  const unlocked = useAppStore((s) => s.keySyncUnlocked);
  if (target && target !== 'web') {
    return 'native';
  }
  if (status !== 'signed_in') {
    return 'local';
  }
  if (!enabled) {
    return 'off';
  }
  return unlocked ? 'synced' : 'locked';
}

export function KeySyncNotice({ testId, className = '' }: { testId: string; className?: string }) {
  const state = useKeySyncState();
  return (
    <p data-testid={testId} className={`text-xs text-[var(--text-secondary)] ${className}`.trim()}>
      {t(`uxSettings.keySync.${state}`)}
    </p>
  );
}
