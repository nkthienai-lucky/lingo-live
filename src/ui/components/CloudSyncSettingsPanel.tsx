import { AlertTriangle, CheckCircle2, Cloud, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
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

/**
 * Optional Cloudflare D1 Cloud Sync settings panel (`SPEC-UX-01` §4, `TC-41..42`).
 * Isolates `SYNC_TOKEN` (stored via `saveSyncToken` in `vaultMeta`) and transient E2EE passphrase
 * from `AppSettings` / Zustand plain state.
 */
export function CloudSyncSettingsPanel() {
  const adapters = useAppStore((s) => s.adapters);
  const settings = useAppStore((s) => s.settings);
  const isNonWebTarget = Boolean(adapters?.target && adapters.target !== 'web');
  const syncTokenConfigured = useAppStore((s) => s.syncTokenConfigured);
  const syncBusy = useAppStore((s) => s.syncBusy);
  const syncLastResult = useAppStore((s) => s.syncLastResult);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const saveSyncToken = useAppStore((s) => s.saveSyncToken);
  const clearSyncToken = useAppStore((s) => s.clearSyncToken);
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
  const isSyncConfigured = settings.syncEnabled && syncTokenConfigured;

  return (
    <section
      aria-label={t('components.cloudSyncSettingsPanel.title')}
      className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Cloud className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            {t('components.cloudSyncSettingsPanel.title')}
          </h3>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
            syncTokenConfigured
              ? 'bg-[var(--tint-success-bg)] text-[var(--state-success)]'
              : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
          }`}
        >
          {syncTokenConfigured
            ? t('components.cloudSyncSettingsPanel.tokenConfigured')
            : t('components.cloudSyncSettingsPanel.tokenMissing')}
        </span>
      </div>

      <p className="text-xs text-[var(--text-secondary)]">
        {t('components.cloudSyncSettingsPanel.localFirstDesc')}
      </p>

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
          <span className="font-medium text-[var(--text-secondary)]">
            {t('components.cloudSyncSettingsPanel.tokenLabel')}
          </span>
          <input
            type="password"
            autoComplete="off"
            aria-label={t('components.cloudSyncSettingsPanel.tokenLabel')}
            value={tokenInput}
            placeholder={t('components.cloudSyncSettingsPanel.tokenPlaceholder')}
            onChange={(e) => setTokenInput(e.target.value)}
            className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
          />
        </label>
        <button
          type="button"
          onClick={() => {
            void handleSaveToken();
          }}
          className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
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
            className="min-h-11 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--state-recording)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>{t('components.cloudSyncSettingsPanel.clearToken')}</span>
          </button>
        )}
      </div>

      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium text-[var(--text-secondary)]">
          {t('components.cloudSyncSettingsPanel.endpointLabel')}
        </span>
        <input
          type="text"
          aria-label={t('components.cloudSyncSettingsPanel.endpointLabel')}
          value={endpointDraft}
          placeholder={t('components.cloudSyncSettingsPanel.endpointPlaceholder')}
          onChange={(e) => setEndpointDraft(e.target.value)}
          onBlur={handleEndpointBlur}
          className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
        />
      </label>

      <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[var(--text-primary)]">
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
          <label className="flex flex-col gap-1.5 text-sm">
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
              className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            />
          </label>
        )}
      </div>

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

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3">
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col gap-0.5 text-xs text-[var(--text-secondary)]"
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

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={testingConn || syncBusy}
            onClick={() => {
              void handleTestConnection();
            }}
            className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
          >
            {testingConn
              ? t('components.cloudSyncSettingsPanel.testing')
              : t('components.cloudSyncSettingsPanel.testConnection')}
          </button>

          <button
            type="button"
            disabled={syncBusy}
            onClick={() => {
              void handleSyncNow();
            }}
            className={`min-h-11 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 ${
              isSyncConfigured
                ? 'bg-[var(--accent-solid-bg)] text-white hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)]'
                : 'border border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <RefreshCw
              className={`h-4 w-4 ${syncBusy ? 'animate-spin motion-reduce:animate-none' : ''}`}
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
    </section>
  );
}
