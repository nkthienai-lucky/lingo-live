import '../../locales/lazy/components';
import { AlertTriangle, Cloud, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { formatDateTime } from '../utils/format';
import { useState } from 'react';
import { createAppError, LingoAppError, type LingoErrorCode } from '../../core/errors/AppError';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { formatUiError, resolveErrorMessage } from '../utils/formatUiError';
import { ConfirmDialog } from './settings/ConfirmDialog';
import { KeySyncControl } from './settings/KeySyncControl';
import { KeySyncNotice } from './settings/KeySyncNotice';

function formatSyncTime(ts: number | null | undefined): string {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) {
    return t('components.cloudSyncSettingsPanel.neverSynced');
  }
  return formatDateTime(ts);
}

function GoogleMarkIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

/**
 * Clean Google OAuth + Multi-User Cloudflare D1 Cloud Sync panel.
 * Signed-in users automatically sync progress, history, mistakes, and phrasebook without manual tokens.
 * The copy states the real key-sync mechanism (server-issued vault key, `OD-07`) and sign-out asks
 * for confirmation (`UX-NAV-47`).
 */
export function CloudSyncSettingsPanel() {
  const adapters = useAppStore((s) => s.adapters);
  const settings = useAppStore((s) => s.settings);
  const isNonWebTarget = Boolean(adapters?.target && adapters.target !== 'web');
  const syncBusy = useAppStore((s) => s.syncBusy);
  const syncLastResult = useAppStore((s) => s.syncLastResult);
  const googleAuthStatus = useAppStore((s) => s.googleAuthStatus);
  const googleUser = useAppStore((s) => s.googleUser);
  const googleDbReady = useAppStore((s) => s.googleDbReady);
  const googleAuthError = useAppStore((s) => s.googleAuthError);
  const signInWithGoogle = useAppStore((s) => s.signInWithGoogle);
  const signOutGoogle = useAppStore((s) => s.signOutGoogle);
  const clearGoogleAuthError = useAppStore((s) => s.clearGoogleAuthError);
  const runCloudSync = useAppStore((s) => s.runCloudSync);

  const [syncError, setSyncError] = useState<LingoAppError | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  const reportError = (err: unknown, fallbackCode: LingoErrorCode) => {
    if (err instanceof LingoAppError) {
      setSyncError(err);
      return;
    }
    setSyncError(createAppError(fallbackCode, { userMessageVi: formatUiError(err) }));
  };

  const handleSyncNow = async () => {
    setSyncError(null);
    try {
      await runCloudSync();
    } catch (err) {
      reportError(err, 'LL-SYNC-802');
    }
  };

  const isAuthError = syncError?.code === 'LL-SYNC-801';
  const isGoogleSignedIn = googleAuthStatus === 'signed_in' && googleUser !== null;
  const avatarLetter = (googleUser?.name?.trim()[0] || googleUser?.email?.[0] || 'G').toUpperCase();

  return (
    <section
      aria-label={t('uxSettings.sync.region')}
      className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--tint-brand-bg)] text-[var(--accent-text)]">
            <Cloud className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              {t('uxSettings.sync.title')}
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {isGoogleSignedIn
                ? t('uxSettings.sync.descSignedIn')
                : isNonWebTarget
                  ? t('uxSettings.sync.nativeUnavailable')
                  : t('uxSettings.sync.descSignedOut')}
            </p>
          </div>
        </div>

        <span
          className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
            isGoogleSignedIn
              ? 'bg-[var(--tint-success-bg)] text-[var(--state-success)]'
              : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${
              isGoogleSignedIn ? 'bg-[var(--state-success)]' : 'bg-[var(--text-secondary)]/60'
            }`}
          />
          <span>
            {isGoogleSignedIn ? t('uxSettings.sync.connected') : t('uxSettings.sync.disconnected')}
          </span>
        </span>
      </div>

      {googleAuthError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2.5 rounded-xl border border-[var(--state-recording)]/50 bg-[var(--tint-rec-bg)] px-3.5 py-2.5 text-xs text-[var(--state-recording)]"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{googleAuthError}</span>
          </div>
          <button
            type="button"
            onClick={() => clearGoogleAuthError()}
            className="lingo-press lingo-focusable min-h-9 max-sm:min-h-11 shrink-0 rounded-lg px-2 font-semibold hover:bg-[var(--bg-surface)]"
          >
            {t('uxSettings.sync.close')}
          </button>
        </div>
      )}

      {isGoogleSignedIn && googleUser ? (
        <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent-solid-bg)] text-sm font-bold text-white ring-2 ring-[var(--state-success)]/35 ring-offset-2 ring-offset-[var(--bg-surface)]"
              >
                {avatarLetter}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                  {googleUser.name}
                </p>
                <p className="truncate text-xs text-[var(--text-secondary)]">{googleUser.email}</p>
              </div>
            </div>

            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
              <button
                type="button"
                data-testid="google-sync-now-btn"
                disabled={syncBusy || !googleDbReady}
                onClick={() => {
                  void handleSyncNow();
                }}
                className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-3.5 py-2 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${syncBusy ? 'animate-spin motion-reduce:animate-none' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {syncBusy
                    ? t('components.cloudSyncSettingsPanel.syncing')
                    : t('uxSettings.sync.syncNow')}
                </span>
              </button>

              <button
                type="button"
                data-testid="google-signout-btn"
                disabled={syncBusy}
                onClick={() => setConfirmSignOut(true)}
                className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] [box-shadow:var(--shadow-control)] hover:bg-[var(--surface-control-hover)] disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('uxSettings.sync.signOut')}</span>
              </button>
            </div>
          </div>

          <KeySyncNotice testId="google-key-sync-badge" />
          <KeySyncControl onError={(err) => reportError(err, 'LL-SYNC-802')} />

          {syncBusy && (
            <div
              aria-hidden="true"
              className="h-1 w-full overflow-hidden rounded-full bg-[var(--bg-recessed)]"
            >
              <div className="h-full w-full lingo-shimmer" />
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {t('uxSettings.sync.signInPrompt')}
            </p>
            {!isNonWebTarget && (
              <p className="text-xs text-[var(--text-secondary)]">
                {googleAuthStatus === 'unconfigured'
                  ? t('uxSettings.sync.unconfigured')
                  : t('uxSettings.sync.signInHint')}
              </p>
            )}
          </div>

          <button
            type="button"
            data-testid="google-signin-btn"
            disabled={isNonWebTarget || googleAuthStatus === 'unconfigured'}
            onClick={() => signInWithGoogle('/?screen=settings')}
            className="lingo-press lingo-focusable min-h-11 w-full shrink-0 inline-flex items-center justify-center gap-2.5 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] [box-shadow:var(--shadow-control)] hover:bg-[var(--surface-control-hover)] disabled:cursor-not-allowed disabled:opacity-55 sm:w-auto"
          >
            <GoogleMarkIcon />
            <span>{t('uxSettings.sync.signInBtn')}</span>
          </button>
        </div>
      )}

      {syncError && (
        <div
          role="alert"
          className={`flex items-start gap-2.5 rounded-xl border p-3 text-sm ${
            isAuthError
              ? 'border-[var(--state-recording)] bg-[var(--tint-rec-bg)] text-[var(--state-recording)]'
              : 'border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
          }`}
        >
          {isAuthError ? (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <div className="flex flex-col gap-0.5">
            <span className="font-semibold">{syncError.code}</span>
            <span>{resolveErrorMessage(syncError)}</span>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmSignOut}
        title={t('uxSettings.sync.signOutTitle')}
        cancelLabel={t('uxSettings.sync.signOutCancel')}
        confirmLabel={t('uxSettings.sync.signOutConfirm')}
        confirmTestId="google-signout-confirm-btn"
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={() => {
          setConfirmSignOut(false);
          void signOutGoogle();
        }}
      >
        <p>{t('uxSettings.sync.signOutBody')}</p>
      </ConfirmDialog>

      <div
        role="status"
        aria-live="polite"
        className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]"
      >
        <span className="tabular-nums">
          {t('components.cloudSyncSettingsPanel.lastSyncedAt', {
            time: formatSyncTime(settings.lastSyncedAt),
          })}
        </span>
        {syncLastResult && (
          <span className="tabular-nums text-[var(--state-success)]">
            {t('components.cloudSyncSettingsPanel.syncStats', {
              pushed: syncLastResult.pushed,
              pulled: syncLastResult.pulled,
              conflicts: syncLastResult.lwwConflicts,
            })}
          </span>
        )}
      </div>
    </section>
  );
}
