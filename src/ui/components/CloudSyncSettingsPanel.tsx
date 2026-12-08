import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { createAppError, LingoAppError, type LingoErrorCode } from '../../core/errors/AppError';
import { isValidSyncEndpointUrl } from '../../core/storage/constants';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { formatUiError } from '../utils/formatUiError';

function formatSyncTime(ts: number | null | undefined): string {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) {
    return t('components.cloudSyncSettingsPanel.neverSynced');
  }
  return new Date(ts).toLocaleString('vi-VN');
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
 * Primary Google OAuth + Multi-User Cloudflare D1 Cloud Sync panel, plus collapsed
 * advanced `SYNC_TOKEN` fallback for self-hosted / native desktop & mobile deployments.
 */
export function CloudSyncSettingsPanel() {
  const adapters = useAppStore((s) => s.adapters);
  const settings = useAppStore((s) => s.settings);
  const isNonWebTarget = Boolean(adapters?.target && adapters.target !== 'web');
  const syncTokenConfigured = useAppStore((s) => s.syncTokenConfigured);
  const syncBusy = useAppStore((s) => s.syncBusy);
  const syncLastResult = useAppStore((s) => s.syncLastResult);
  const googleAuthStatus = useAppStore((s) => s.googleAuthStatus);
  const googleUser = useAppStore((s) => s.googleUser);
  const googleDbReady = useAppStore((s) => s.googleDbReady);
  const googleAuthError = useAppStore((s) => s.googleAuthError);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const saveSyncToken = useAppStore((s) => s.saveSyncToken);
  const clearSyncToken = useAppStore((s) => s.clearSyncToken);
  const signInWithGoogle = useAppStore((s) => s.signInWithGoogle);
  const signOutGoogle = useAppStore((s) => s.signOutGoogle);
  const clearGoogleAuthError = useAppStore((s) => s.clearGoogleAuthError);
  const testCloudSync = useAppStore((s) => s.testCloudSync);
  const runCloudSync = useAppStore((s) => s.runCloudSync);

  const [tokenInput, setTokenInput] = useState('');
  const [endpointDraft, setEndpointDraft] = useState(settings.syncEndpointUrl ?? '/api/sync');
  const [passphraseInput, setPassphraseInput] = useState('');
  const [testingConn, setTestingConn] = useState(false);
  const [connOkMsg, setConnOkMsg] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<LingoAppError | null>(null);

  useEffect(() => {
    setEndpointDraft(settings.syncEndpointUrl ?? '/api/sync');
  }, [settings.syncEndpointUrl]);

  const reportError = (err: unknown, fallbackCode: LingoErrorCode) => {
    if (err instanceof LingoAppError) {
      setSyncError(err);
      return;
    }
    setSyncError(createAppError(fallbackCode, { userMessageVi: formatUiError(err) }));
  };

  const handleSaveToken = async () => {
    setSyncError(null);
    setConnOkMsg(null);
    try {
      await saveSyncToken(tokenInput);
      setTokenInput('');
    } catch (err) {
      reportError(err, 'LL-DB-603');
    }
  };

  const handleClearToken = async () => {
    setSyncError(null);
    setConnOkMsg(null);
    try {
      await clearSyncToken();
    } catch (err) {
      reportError(err, 'LL-DB-603');
    }
  };

  const handleUpdateSettingsSafe = async (patch: Parameters<typeof updateSettings>[0]) => {
    setSyncError(null);
    try {
      await updateSettings(patch);
    } catch (err) {
      reportError(err, 'LL-DB-603');
    }
  };

  const validateEndpointUrl = (rawUrl: string): string | null => {
    const trimmed = rawUrl.trim();
    if (isNonWebTarget && (trimmed.length === 0 || trimmed.startsWith('/'))) {
      setSyncError(
        createAppError('LL-SYNC-802', {
          userMessageVi: t('components.cloudSyncSettingsPanel.nativeHttpsRequired'),
          safeContext: { reason: 'native_relative_endpoint_rejected' },
        }),
      );
      return null;
    }
    const normalized = trimmed || '/api/sync';
    if (!isValidSyncEndpointUrl(normalized)) {
      setSyncError(
        createAppError('LL-SYNC-802', {
          safeContext: { reason: 'invalid_sync_endpoint' },
        }),
      );
      return null;
    }
    return normalized;
  };

  const handleEndpointBlur = () => {
    const normalized = validateEndpointUrl(endpointDraft);
    if (!normalized) {
      return;
    }
    setEndpointDraft(normalized);
    if (normalized !== (settings.syncEndpointUrl ?? '/api/sync')) {
      void handleUpdateSettingsSafe({
        syncEndpointUrl: normalized,
        syncCursor: null,
        lastSyncedAt: null,
      });
    }
  };

  const handleTestConnection = async () => {
    setSyncError(null);
    setConnOkMsg(null);
    if (!validateEndpointUrl(settings.syncEndpointUrl ?? '/api/sync')) {
      return;
    }
    setTestingConn(true);
    try {
      const result = await testCloudSync();
      if (!result.ok) {
        setConnOkMsg(null);
        const storeErr = useAppStore.getState().lastAppError;
        if (storeErr) {
          setSyncError(storeErr);
        } else {
          setSyncError(
            createAppError(result.errorCode ?? 'LL-SYNC-802', {
              userMessageVi: t('components.cloudSyncSettingsPanel.connectionFailed'),
            }),
          );
        }
        return;
      }
      setConnOkMsg(t('components.cloudSyncSettingsPanel.connectionOk'));
    } catch (err) {
      reportError(err, 'LL-SYNC-802');
    } finally {
      setTestingConn(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncError(null);
    setConnOkMsg(null);
    if (!validateEndpointUrl(settings.syncEndpointUrl ?? '/api/sync')) {
      return;
    }
    const pass =
      settings.syncIncludeApiKeys && passphraseInput.trim() ? passphraseInput.trim() : undefined;
    try {
      await runCloudSync(pass);
      setPassphraseInput('');
    } catch (err) {
      reportError(err, 'LL-SYNC-802');
    }
  };

  const isAuthError = syncError?.code === 'LL-SYNC-801';
  const isGoogleSignedIn = googleAuthStatus === 'signed_in' && googleUser !== null;
  const avatarLetter = (googleUser?.name?.trim()[0] || googleUser?.email?.[0] || 'G').toUpperCase();

  return (
    <section
      aria-label="Tài khoản Google & Đồng bộ đám mây"
      className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--tint-brand-bg)] text-[var(--accent-text)]">
            <Cloud className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Tài khoản Google &amp; Đồng bộ đám mây
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Tự động lưu lịch sử, tiến độ, sổ lỗi và sổ cụm từ qua tài khoản Google (không upload
              WAV).
            </p>
          </div>
        </div>

        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
            isGoogleSignedIn || syncTokenConfigured
              ? 'bg-[var(--tint-success-bg)] text-[var(--state-success)]'
              : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
          }`}
        >
          {isGoogleSignedIn
            ? 'Đã kết nối Google'
            : syncTokenConfigured
              ? t('components.cloudSyncSettingsPanel.tokenConfigured')
              : 'Chưa đăng nhập'}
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
            className="min-h-9 shrink-0 rounded-lg px-2 font-semibold hover:bg-[var(--bg-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
          >
            Đóng
          </button>
        </div>
      )}

      {isGoogleSignedIn && googleUser ? (
        <div className="flex flex-col gap-3 rounded-xl border border-[var(--state-success)]/35 bg-[var(--bg-elevated)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent-solid-bg)] text-sm font-bold text-white"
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

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="google-sync-now-btn"
                disabled={syncBusy || !googleDbReady}
                onClick={() => {
                  void handleSyncNow();
                }}
                className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-3.5 py-2 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${syncBusy ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {syncBusy ? t('components.cloudSyncSettingsPanel.syncing') : 'Đồng bộ ngay'}
                </span>
              </button>

              <button
                type="button"
                data-testid="google-signout-btn"
                disabled={syncBusy}
                onClick={() => {
                  void signOutGoogle();
                }}
                className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={settings.syncIncludeApiKeys}
                onChange={(e) => {
                  void handleUpdateSettingsSafe({ syncIncludeApiKeys: e.target.checked });
                }}
                className="h-4 w-4 rounded border-[var(--border-control)]"
              />
              <span>{t('components.cloudSyncSettingsPanel.includeApiKeysLabel')}</span>
            </label>

            {settings.syncIncludeApiKeys && (
              <input
                type="password"
                autoComplete="off"
                aria-label={t('components.cloudSyncSettingsPanel.passphraseLabel')}
                value={passphraseInput}
                placeholder={t('components.cloudSyncSettingsPanel.passphrasePlaceholder')}
                onChange={(e) => setPassphraseInput(e.target.value)}
                className="h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
              />
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-elevated)] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Đăng nhập bằng Google để sao lưu tự động
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              {googleAuthStatus === 'unconfigured'
                ? 'Đang chờ kích hoạt Google OAuth trên máy chủ Cloudflare Pages — dữ liệu vẫn đang được lưu an toàn trên thiết bị.'
                : 'Chỉ 1 chạm ủy quyền Google, mọi thiết bị đăng nhập cùng tài khoản sẽ tự động đồng bộ.'}
            </p>
          </div>

          <button
            type="button"
            data-testid="google-signin-btn"
            disabled={isNonWebTarget || googleAuthStatus === 'unconfigured'}
            onClick={() => signInWithGoogle('/?screen=settings')}
            className="min-h-11 shrink-0 inline-flex items-center justify-center gap-2.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] shadow-sm transition-colors hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-55"
          >
            <GoogleMarkIcon />
            <span>Đăng nhập với Google</span>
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
            <span>{syncError.userMessageVi}</span>
          </div>
        </div>
      )}

      {connOkMsg && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-xl border border-[var(--state-success)] bg-[var(--tint-success-bg)] p-3 text-sm text-[var(--state-success)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{connOkMsg}</span>
        </div>
      )}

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
        {syncLastResult?.vaultPendingPassphrase && (
          <span className="text-[var(--state-waiting)]">
            {t('components.cloudSyncSettingsPanel.vaultPendingPassphrase')}
          </span>
        )}
      </div>

      <details
        data-testid="legacy-sync-token-details"
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-recessed)]/70 p-3"
      >
        <summary className="cursor-pointer select-none text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
          Tùy chọn nâng cao: Đồng bộ bằng Sync Token (tự host / ứng dụng native)
        </summary>

        <div className="mt-3 flex flex-col gap-3">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={settings.syncEnabled}
              onChange={(e) => {
                void handleUpdateSettingsSafe({ syncEnabled: e.target.checked });
              }}
              className="h-4 w-4 rounded border-[var(--border-control)]"
            />
            <span>{t('components.cloudSyncSettingsPanel.enableToggle')}</span>
          </label>

          <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-[200px] flex-1 flex-col gap-1.5 text-sm">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {t('components.cloudSyncSettingsPanel.tokenLabel')}
              </span>
              <input
                type="password"
                autoComplete="off"
                aria-label={t('components.cloudSyncSettingsPanel.tokenLabel')}
                value={tokenInput}
                placeholder={t('components.cloudSyncSettingsPanel.tokenPlaceholder')}
                onChange={(e) => setTokenInput(e.target.value)}
                className="h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                void handleSaveToken();
              }}
              className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              {t('components.cloudSyncSettingsPanel.saveToken')}
            </button>
            {syncTokenConfigured && (
              <button
                type="button"
                disabled={syncBusy}
                onClick={() => {
                  void handleClearToken();
                }}
                className="min-h-11 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--state-recording)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>{t('components.cloudSyncSettingsPanel.clearToken')}</span>
              </button>
            )}
          </div>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              {t('components.cloudSyncSettingsPanel.endpointLabel')}
            </span>
            <input
              type="text"
              aria-label={t('components.cloudSyncSettingsPanel.endpointLabel')}
              value={endpointDraft}
              placeholder={t('components.cloudSyncSettingsPanel.endpointPlaceholder')}
              onChange={(e) => setEndpointDraft(e.target.value)}
              onBlur={handleEndpointBlur}
              className="h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            />
          </label>

          {!isGoogleSignedIn && (
            <div className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={settings.syncIncludeApiKeys}
                  onChange={(e) => {
                    void handleUpdateSettingsSafe({ syncIncludeApiKeys: e.target.checked });
                  }}
                  className="h-4 w-4 rounded border-[var(--border-control)]"
                />
                <span>{t('components.cloudSyncSettingsPanel.includeApiKeysLabel')}</span>
              </label>

              {settings.syncIncludeApiKeys && (
                <label className="flex flex-col gap-1.5 text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">
                    {t('components.cloudSyncSettingsPanel.passphraseLabel')}
                  </span>
                  <input
                    type="password"
                    autoComplete="off"
                    aria-label={t('components.cloudSyncSettingsPanel.passphraseLabel')}
                    value={passphraseInput}
                    placeholder={t('components.cloudSyncSettingsPanel.passphrasePlaceholder')}
                    onChange={(e) => setPassphraseInput(e.target.value)}
                    className="h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                  />
                </label>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={testingConn || syncBusy}
              onClick={() => {
                void handleTestConnection();
              }}
              className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {testingConn
                ? t('components.cloudSyncSettingsPanel.testing')
                : t('components.cloudSyncSettingsPanel.testConnection')}
            </button>
            <button
              type="button"
              disabled={syncBusy || testingConn}
              onClick={() => {
                void handleSyncNow();
              }}
              className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)] transition-colors hover:bg-[var(--accent-solid-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:bg-[var(--bg-elevated)] disabled:text-[var(--text-secondary)] disabled:shadow-none"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncBusy ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>
                {syncBusy
                  ? t('components.cloudSyncSettingsPanel.syncing')
                  : t('components.cloudSyncSettingsPanel.syncNow')}
              </span>
            </button>
          </div>
        </div>
      </details>
    </section>
  );
}
