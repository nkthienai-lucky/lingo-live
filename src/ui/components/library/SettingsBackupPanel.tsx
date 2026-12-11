import { Activity, AlertTriangle, DatabaseBackup, Download, FileUp, Loader2 } from 'lucide-react';
import { forwardRef, useState, type ChangeEvent } from 'react';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { downloadJsonFile } from '../../utils/downloadJsonFile';
import { formatUiError } from '../../utils/formatUiError';
import { formatDate } from '../../utils/format';
import { EXPORT_BACKUP_BUTTON_ID } from '../settings/ids';

type Feedback = { kind: 'success' | 'error'; message: string } | null;
type BusyState = 'idle' | 'exporting' | 'reading' | 'importing';

interface PendingImport {
  rawJson: string;
  filename: string;
  needsPassphrase: boolean;
  counts: { sessions: number; mistakes: number; phrases: number };
}

function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsText(file);
  });
}

/** Device-local stamp of the last successful export (not synced; wiped by "Xóa toàn bộ dữ liệu"). */
const LAST_BACKUP_KEY = 'lingo_live_last_backup_at';

function readLastBackupAt(): number | null {
  try {
    const value = Number(globalThis.localStorage?.getItem(LAST_BACKUP_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function writeLastBackupAt(timestamp: number): void {
  try {
    globalThis.localStorage?.setItem(LAST_BACKUP_KEY, String(timestamp));
  } catch {
    // Storage unavailable (private mode): the export itself already succeeded.
  }
}

const BUTTON_SECONDARY =
  'lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] [box-shadow:var(--shadow-control)] hover:bg-[var(--surface-control-hover)] disabled:opacity-60';
const FIELD =
  'lingo-field min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] [box-shadow:var(--shadow-control)]';

/**
 * "Dữ liệu & sao lưu" Settings group (FR-14, UC-08, UX-NAV-42, UX-XC-26):
 * JSON backup export (API keys omitted by default, BR-22), validated restore with explicit
 * overwrite confirmation, and scrubbed diagnostics export (TC-40). The forwarded ref points at
 * the primary export button so `EXPORT_BACKUP` recovery CTAs can focus it.
 */
export const SettingsBackupPanel = forwardRef<HTMLButtonElement>(
  function SettingsBackupPanel(_props, exportBtnRef) {
    const exportBackup = useAppStore((s) => s.exportBackup);
    const importBackup = useAppStore((s) => s.importBackup);
    const exportDiagnostics = useAppStore((s) => s.exportDiagnostics);

    const [includeApiKeys, setIncludeApiKeys] = useState(false);
    const [exportPassphrase, setExportPassphrase] = useState('');
    const [importPassphrase, setImportPassphrase] = useState('');
    const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
    const [busy, setBusy] = useState<BusyState>('idle');
    const [feedback, setFeedback] = useState<Feedback>(null);
    const [diagFeedback, setDiagFeedback] = useState<Feedback>(null);
    const [lastBackupAt, setLastBackupAt] = useState<number | null>(readLastBackupAt);

    const isBusy = busy !== 'idle';

    const handleExportBackup = async () => {
      setFeedback(null);
      const passphrase = exportPassphrase.trim();
      if (includeApiKeys && !passphrase) {
        setFeedback({
          kind: 'error',
          message: t('screens.library.settingsPanel.exportPassphraseRequired'),
        });
        return;
      }
      setBusy('exporting');
      try {
        const result = await exportBackup(
          includeApiKeys ? { includeApiKeys: true, passphrase } : { includeApiKeys: false },
        );
        setExportPassphrase('');
        await downloadJsonFile(result.json, result.filename);
        const exportedAt = Date.now();
        writeLastBackupAt(exportedAt);
        setLastBackupAt(exportedAt);
        setFeedback({
          kind: 'success',
          message: t('screens.library.settingsPanel.exportSuccess', {
            filename: result.filename,
          }),
        });
      } catch (err) {
        setFeedback({ kind: 'error', message: formatUiError(err) });
      } finally {
        setBusy('idle');
      }
    };

    const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      setPendingImport(null);
      setFeedback(null);
      if (!file) {
        return;
      }
      setBusy('reading');
      try {
        const rawJson = await readFileAsText(file);
        const { parseAndValidateBackup } = await import('../../../core/storage/BackupCrypto');
        const payload = parseAndValidateBackup(rawJson);
        setPendingImport({
          rawJson,
          filename: file.name,
          needsPassphrase: Boolean(payload.includeApiKeys && payload.encryptedApiKeys),
          counts: {
            sessions: payload.sessions.length,
            mistakes: payload.mistakes.length,
            phrases: payload.phrasebook.length,
          },
        });
      } catch (err) {
        setFeedback({ kind: 'error', message: formatUiError(err) });
      } finally {
        setBusy('idle');
      }
    };

    const handleConfirmImport = async () => {
      if (!pendingImport) {
        return;
      }
      setFeedback(null);
      if (pendingImport.needsPassphrase && !importPassphrase.trim()) {
        setFeedback({
          kind: 'error',
          message: t('screens.library.settingsPanel.importPassphraseNeeded'),
        });
        return;
      }
      setBusy('importing');
      try {
        await importBackup(
          pendingImport.rawJson,
          pendingImport.needsPassphrase ? importPassphrase.trim() : undefined,
        );
        const next = useAppStore.getState();
        setPendingImport(null);
        setImportPassphrase('');
        setFeedback({
          kind: 'success',
          message: t('screens.library.settingsPanel.importSuccess', {
            sessions: next.sessions.length,
            mistakes: next.mistakes.length,
            phrases: next.phrasebook.length,
          }),
        });
      } catch (err) {
        setFeedback({ kind: 'error', message: formatUiError(err) });
      } finally {
        setBusy('idle');
      }
    };

    const handleCancelImport = () => {
      setPendingImport(null);
      setImportPassphrase('');
      setFeedback(null);
    };

    const handleExportDiagnostics = async () => {
      setDiagFeedback(null);
      try {
        const result = exportDiagnostics(useSessionStore.getState().diagnosticEvents);
        await downloadJsonFile(result.json, result.filename);
        setDiagFeedback({
          kind: 'success',
          message: t('screens.library.settingsPanel.diagnosticsSuccess', {
            filename: result.filename,
          }),
        });
      } catch (err) {
        setDiagFeedback({ kind: 'error', message: formatUiError(err) });
      }
    };

    const busyLabel =
      busy === 'exporting'
        ? t('settingsRecovery.exporting')
        : busy === 'reading'
          ? t('settingsRecovery.readingFile')
          : busy === 'importing'
            ? t('settingsRecovery.importing')
            : '';

    return (
      <section
        id="settings-backup"
        aria-labelledby="settings-backup-title"
        aria-busy={isBusy}
        className="flex scroll-mt-24 flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
      >
        <div className="flex items-start gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--tint-brand-bg)] text-[var(--accent-text)]">
            <DatabaseBackup className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3
              id="settings-backup-title"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              {t('settingsRecovery.dataSectionTitle')}
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {t('settingsRecovery.dataSectionDesc')}
            </p>
          </div>
        </div>

        {/* Export (safe) */}
        <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={includeApiKeys}
              onChange={(e) => {
                setIncludeApiKeys(e.target.checked);
                setFeedback(null);
              }}
              className="h-4 w-4 rounded border-[var(--border-control)]"
            />
            <span>{t('screens.library.settingsPanel.includeApiKeysLabel')}</span>
          </label>

          {includeApiKeys && (
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium text-[var(--text-secondary)]">
                {t('screens.library.settingsPanel.exportPassphraseLabel')}
              </span>
              <input
                type="password"
                autoComplete="new-password"
                value={exportPassphrase}
                placeholder={t('screens.library.settingsPanel.exportPassphrasePlaceholder')}
                onChange={(e) => setExportPassphrase(e.target.value)}
                className={FIELD}
              />
            </label>
          )}

          <button
            ref={exportBtnRef}
            id={EXPORT_BACKUP_BUTTON_ID}
            type="button"
            disabled={isBusy}
            onClick={() => {
              void handleExportBackup();
            }}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] disabled:opacity-60 sm:w-auto sm:self-start"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{t('settingsRecovery.exportBtn')}</span>
          </button>
          <p data-testid="last-backup-stamp" className="text-xs text-[var(--text-secondary)]">
            {lastBackupAt === null
              ? t('uxSettings.backup.never')
              : t('uxSettings.backup.last', {
                  time: formatDate(lastBackupAt, { dateStyle: 'medium', timeStyle: 'short' }),
                })}
          </p>
        </div>

        {/* Restore (destructive) */}
        <div className="flex flex-col gap-3 rounded-xl border border-[var(--state-recording)]/45 bg-[var(--tint-rec-bg)]/40 p-4">
          <div className="flex items-start gap-2 text-sm">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--state-recording)]"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-0.5">
              <h4 className="font-semibold text-[var(--text-primary)]">
                {t('settingsRecovery.dangerZoneTitle')}
              </h4>
              <p className="text-xs text-[var(--text-secondary)]">
                {t('settingsRecovery.dangerZoneDesc')}
              </p>
            </div>
          </div>

          {!pendingImport && (
            <label className={`${BUTTON_SECONDARY} cursor-pointer self-start`}>
              <FileUp className="h-4 w-4" aria-hidden="true" />
              <span>{t('settingsRecovery.chooseFileLabel')}</span>
              <input
                type="file"
                accept=".json,application/json"
                disabled={isBusy}
                aria-label={t('settingsRecovery.chooseFileLabel')}
                onChange={(e) => {
                  void handleFileChange(e);
                }}
                className="sr-only"
              />
            </label>
          )}

          {pendingImport && (
            <div className="lingo-panel-in flex flex-col gap-3">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {t('settingsRecovery.importConfirmPrompt', {
                  filename: pendingImport.filename,
                  ...pendingImport.counts,
                })}
              </p>

              {pendingImport.needsPassphrase && (
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="font-medium text-[var(--text-secondary)]">
                    {t('screens.library.settingsPanel.importPassphraseLabel')}
                  </span>
                  <input
                    type="password"
                    autoComplete="off"
                    value={importPassphrase}
                    placeholder={t('screens.library.settingsPanel.importPassphrasePlaceholder')}
                    onChange={(e) => setImportPassphrase(e.target.value)}
                    className={FIELD}
                  />
                </label>
              )}

              <div className="grid grid-cols-1 gap-2 sm:flex">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    void handleConfirmImport();
                  }}
                  className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
                >
                  {t('settingsRecovery.importConfirmBtn')}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleCancelImport}
                  className={BUTTON_SECONDARY}
                >
                  {t('settingsRecovery.cancelBtn')}
                </button>
              </div>
            </div>
          )}
        </div>

        <div aria-live="polite" className="text-xs">
          {isBusy && (
            <p className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
              <Loader2
                className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              <span>{busyLabel}</span>
            </p>
          )}
        </div>

        {feedback && (
          <p
            role={feedback.kind === 'error' ? 'alert' : 'status'}
            className={`text-xs font-medium ${
              feedback.kind === 'error'
                ? 'text-[var(--state-recording)]'
                : 'text-[var(--state-success)]'
            }`}
          >
            {feedback.message}
          </p>
        )}

        {/* Diagnostics (scrubbed, zero-telemetry) */}
        <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-4">
          <h4 className="text-sm font-semibold text-[var(--text-primary)]">
            {t('screens.library.settingsPanel.diagnosticsTitle')}
          </h4>
          <p className="text-xs text-[var(--text-secondary)]">
            {t('screens.library.settingsPanel.diagnosticsDesc')}
          </p>
          <button
            type="button"
            onClick={() => {
              void handleExportDiagnostics();
            }}
            className={`${BUTTON_SECONDARY} self-start`}
          >
            <Activity className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            <span>{t('screens.library.settingsPanel.exportDiagnosticsBtn')}</span>
          </button>
          {diagFeedback && (
            <p
              role={diagFeedback.kind === 'error' ? 'alert' : 'status'}
              className={`text-xs font-medium ${
                diagFeedback.kind === 'error'
                  ? 'text-[var(--state-recording)]'
                  : 'text-[var(--state-success)]'
              }`}
            >
              {diagFeedback.message}
            </p>
          )}
        </div>
      </section>
    );
  },
);
