import { Activity, Download, FilePlus2, FileUp, Globe, KeyRound, Play, Trash2 } from 'lucide-react';
import { useMemo, useState, type ChangeEvent } from 'react';
import { stripJaRubyAnnotations } from '../../../core/languages/JaRubyParser';
import type { AppSettings } from '../../../core/storage/types';
import { t } from '../../../locales';
import { selectByoScenarios, useAppStore, type AppTheme } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { downloadJsonFile } from '../../utils/downloadJsonFile';
import { formatUiError } from '../../utils/formatUiError';
import { isRubyAstLanguage } from '../../utils/languageHelpers';
import { CloudSyncSettingsPanel } from '../CloudSyncSettingsPanel';
import { RubyText } from '../RubyText';

export interface LibrarySettingsPanelProps {
  onOpenKeyVault: () => void;
  onOpenByo: () => void;
  onOpenCustomLang: () => void;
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

function hasEncryptedKeysField(rawJson: string): boolean {
  try {
    const parsed = JSON.parse(rawJson) as {
      includeApiKeys?: unknown;
      encryptedApiKeys?: unknown;
    } | null;
    return Boolean(parsed && parsed.includeApiKeys && parsed.encryptedApiKeys);
  } catch {
    return false;
  }
}

/**
 * Settings, Key Vault trigger, Cloud Sync, BYO & Custom Language management,
 * JSON Backup/Restore, and Zero-Telemetry Diagnostics panel (`SPEC-UX-01` §4).
 */
export function LibrarySettingsPanel({
  onOpenKeyVault,
  onOpenByo,
  onOpenCustomLang,
}: LibrarySettingsPanelProps) {
  const settings = useAppStore((s) => s.settings);
  const theme = useAppStore((s) => s.theme);
  const customScenarios = useAppStore((s) => s.customScenarios);
  const customLanguageProfiles = useAppStore((s) => s.customLanguageProfiles);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const appVersion = useAppStore((s) => s.appVersion);
  const setTheme = useAppStore((s) => s.setTheme);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const selectSetupAxis = useAppStore((s) => s.selectSetupAxis);
  const deleteCustomScenario = useAppStore((s) => s.deleteCustomScenario);
  const removeCustomLanguageProfile = useAppStore((s) => s.removeCustomLanguageProfile);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const exportBackup = useAppStore((s) => s.exportBackup);
  const importBackup = useAppStore((s) => s.importBackup);
  const exportDiagnostics = useAppStore((s) => s.exportDiagnostics);

  const [includeApiKeys, setIncludeApiKeys] = useState(false);
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [backupFeedback, setBackupFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  const [importPassphrase, setImportPassphrase] = useState('');
  const [pendingImportJson, setPendingImportJson] = useState<string | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [diagMessage, setDiagMessage] = useState<string | null>(null);
  const [preferenceError, setPreferenceError] = useState<string | null>(null);

  const activeByoScenarios = useMemo(() => selectByoScenarios(customScenarios), [customScenarios]);

  const applyPreferenceUpdate = async (patch: Partial<AppSettings>) => {
    setPreferenceError(null);
    try {
      await updateSettings(patch);
    } catch (err) {
      setPreferenceError(formatUiError(err));
    }
  };

  const handleExportBackup = async () => {
    setBackupFeedback(null);
    if (includeApiKeys && !exportPassphrase.trim()) {
      setBackupFeedback({
        kind: 'error',
        message: t('screens.library.settingsPanel.exportPassphraseRequired'),
      });
      return;
    }
    try {
      const result = await exportBackup(
        includeApiKeys
          ? { includeApiKeys: true, passphrase: exportPassphrase.trim() }
          : { includeApiKeys: false },
      );
      setExportPassphrase('');
      await downloadJsonFile(result.json, result.filename);
      setBackupFeedback({
        kind: 'success',
        message: t('screens.library.settingsPanel.exportSuccess', { filename: result.filename }),
      });
    } catch (err) {
      setBackupFeedback({ kind: 'error', message: formatUiError(err) });
    }
  };

  const executeImportBackup = async (rawJson: string, passphrase?: string) => {
    setBackupFeedback(null);
    try {
      await importBackup(rawJson, passphrase);
      const next = useAppStore.getState();
      setPendingImportJson(null);
      setImportPassphrase('');
      setBackupFeedback({
        kind: 'success',
        message: t('screens.library.settingsPanel.importSuccess', {
          sessions: next.sessions.length,
          mistakes: next.mistakes.length,
          phrases: next.phrasebook.length,
        }),
      });
    } catch (err) {
      setBackupFeedback({ kind: 'error', message: formatUiError(err) });
    }
  };

  const handleImportFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    setSelectedFileName(file.name);
    setPendingImportJson(null);
    setBackupFeedback(null);
    try {
      const rawJson = await readFileAsText(file);
      const needsPassphrase = hasEncryptedKeysField(rawJson);
      if (needsPassphrase) {
        setPendingImportJson(rawJson);
        setBackupFeedback({
          kind: 'error',
          message: t('screens.library.settingsPanel.importPassphraseNeeded'),
        });
        return;
      }
      await executeImportBackup(rawJson);
    } catch (err) {
      setBackupFeedback({ kind: 'error', message: formatUiError(err) });
    }
  };

  const handleCancelPendingImport = () => {
    setPendingImportJson(null);
    setImportPassphrase('');
    setSelectedFileName(null);
    setBackupFeedback(null);
  };

  const handleExportDiagnostics = async () => {
    const events = useSessionStore.getState().diagnosticEvents;
    const result = exportDiagnostics(events);
    try {
      await downloadJsonFile(result.json, result.filename);
      setDiagMessage(
        t('screens.library.settingsPanel.diagnosticsSuccess', { filename: result.filename }),
      );
    } catch (err) {
      setDiagMessage(formatUiError(err));
    }
  };

  return (
    <div
      role="tabpanel"
      id="library-panel-settings"
      aria-labelledby="library-tab-settings"
      className="flex flex-col gap-6"
    >
      {/* Section 1: Preferences & Interface */}
      <section className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">
          {t('screens.library.settingsPanel.preferencesTitle')}
        </h2>

        {preferenceError && (
          <p role="alert" className="text-xs font-medium text-[var(--state-recording)]">
            {preferenceError}
          </p>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[var(--text-secondary)]">
              {t('screens.library.settingsPanel.micModeLabel')}
            </span>
            <select
              aria-label={t('screens.library.settingsPanel.micModeLabel')}
              value={settings.micMode}
              onChange={(e) => {
                void applyPreferenceUpdate({
                  micMode: e.target.value as 'hands_free' | 'push_to_talk',
                });
              }}
              className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <option value="hands_free">{t('screens.library.settingsPanel.micHandsFree')}</option>
              <option value="push_to_talk">
                {t('screens.library.settingsPanel.micPushToTalk')}
              </option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[var(--text-secondary)]">
              {t('screens.library.settingsPanel.vadSilenceLabel')}
            </span>
            <select
              aria-label={t('screens.library.settingsPanel.vadSilenceLabel')}
              value={settings.vadSilenceMs}
              onChange={(e) => {
                void applyPreferenceUpdate({
                  vadSilenceMs: Number(e.target.value) as 800 | 1200 | 2500,
                });
              }}
              className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <option value={800}>
                {t('screens.library.settingsPanel.vadMsOption', { ms: 800 })}
              </option>
              <option value={1200}>
                {t('screens.library.settingsPanel.vadMsOption', { ms: 1200 })}
              </option>
              <option value={2500}>
                {t('screens.library.settingsPanel.vadMsOption', { ms: 2500 })}
              </option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[var(--text-secondary)]">
              {t('screens.library.settingsPanel.slowModeLabel')}
            </span>
            <select
              aria-label={t('screens.library.settingsPanel.slowModeLabel')}
              value={settings.slowModeRate}
              onChange={(e) => {
                void applyPreferenceUpdate({
                  slowModeRate: Number(e.target.value) as 0.85 | 1.0,
                });
              }}
              className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <option value={1}>{t('screens.library.settingsPanel.slowNormal')}</option>
              <option value={0.85}>{t('screens.library.settingsPanel.slowSlow')}</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[var(--text-secondary)]">
              {t('screens.library.settingsPanel.transcriptLevelLabel')}
            </span>
            <select
              aria-label={t('screens.library.settingsPanel.transcriptLevelLabel')}
              value={settings.transcriptLevel}
              onChange={(e) => {
                void applyPreferenceUpdate({
                  transcriptLevel: Number(e.target.value) as 0 | 1 | 2 | 3,
                });
              }}
              className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <option value={0}>{t('components.transcriptPane.levelShort0')}</option>
              <option value={1}>{t('components.transcriptPane.levelShort1')}</option>
              <option value={2}>{t('components.transcriptPane.levelShort2')}</option>
              <option value={3}>{t('components.transcriptPane.levelShort3')}</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[var(--text-secondary)]">
              {t('screens.library.settingsPanel.themeLabel')}
            </span>
            <select
              aria-label={t('screens.library.settingsPanel.themeLabel')}
              value={theme}
              onChange={(e) => setTheme(e.target.value as AppTheme)}
              className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <option value="system">{t('screens.library.settingsPanel.themeSystem')}</option>
              <option value="dark">{t('screens.library.settingsPanel.themeDark')}</option>
              <option value="light">{t('screens.library.settingsPanel.themeLight')}</option>
            </select>
          </label>

          <label className="min-h-11 flex cursor-pointer items-center gap-2.5 self-end rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={settings.a11yTapToTogglePtt}
              onChange={(e) => {
                void applyPreferenceUpdate({ a11yTapToTogglePtt: e.target.checked });
              }}
              className="h-4 w-4 rounded border-[var(--border-control)]"
            />
            <span>{t('screens.library.settingsPanel.a11yTapToToggleLabel')}</span>
          </label>
        </div>
      </section>

      {/* Section 2: Key Vault, Cloud Sync & Custom Content */}
      <div className="flex flex-col gap-5">
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]">
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {t('screens.library.settingsPanel.keyVaultTitle')}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {t('screens.library.settingsPanel.keyVaultDesc')}
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenKeyVault}
            className="min-h-11 inline-flex items-center gap-2 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-4 py-2 text-sm font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            <span>{t('screens.library.settingsPanel.openKeyVault')}</span>
          </button>
        </section>

        <CloudSyncSettingsPanel />

        <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                {t('screens.library.settingsPanel.byoTitle')}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {t('screens.library.settingsPanel.byoDesc')}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenByo}
              className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--state-success)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('screens.library.settingsPanel.byoCreateBtn')}</span>
            </button>
          </div>

          {activeByoScenarios.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              {t('screens.library.settingsPanel.byoEmpty')}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {activeByoScenarios.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[var(--tint-brand-bg)] px-2 py-0.5 font-bold uppercase text-[var(--accent-text)]">
                      {item.pack.language}
                    </span>
                    <span
                      lang={item.pack.language}
                      className="font-medium text-[var(--text-primary)]"
                    >
                      {isRubyAstLanguage(languageRegistry, item.pack.language) ? (
                        <RubyText text={item.pack.titleVi} />
                      ) : (
                        item.pack.titleVi
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void selectSetupAxis({
                          language: item.pack.language,
                          track: 'byo',
                          band: item.pack.minBand,
                          scenarioId: item.pack.id,
                        });
                        setActiveScreen('home');
                      }}
                      className="min-h-11 inline-flex items-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                    >
                      <Play className="h-3 w-3" aria-hidden="true" />
                      <span>{t('screens.library.settingsPanel.byoLaunchBtn')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void deleteCustomScenario(item.id);
                      }}
                      aria-label={`${t('components.mistakeBankPanel.deleteBtn')}: ${
                        isRubyAstLanguage(languageRegistry, item.pack.language)
                          ? stripJaRubyAnnotations(item.pack.titleVi)
                          : item.pack.titleVi
                      }`}
                      className="min-h-11 inline-flex items-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 font-medium text-[var(--state-recording)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('components.mistakeBankPanel.deleteBtn')}</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                {t('screens.library.settingsPanel.customLangTitle')}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {t('screens.library.settingsPanel.customLangDesc')}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenCustomLang}
              className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('screens.library.settingsPanel.customLangBtn')}</span>
            </button>
          </div>

          {customLanguageProfiles.length > 0 && (
            <ul className="flex flex-col gap-2">
              {customLanguageProfiles.map((profile) => (
                <li
                  key={profile.code}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[var(--tint-brand-bg)] px-2 py-0.5 font-bold uppercase text-[var(--accent-text)]">
                      {profile.code}
                    </span>
                    <span className="font-medium text-[var(--text-primary)]">{profile.nameVi}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void removeCustomLanguageProfile(profile.code);
                    }}
                    aria-label={`${t('components.customLanguageModal.deleteBtn')}: ${profile.code}`}
                    className="min-h-11 inline-flex items-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 font-medium text-[var(--state-recording)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('components.customLanguageModal.deleteBtn')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Section 3: Backup, Restore & Diagnostics */}
      <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]">
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {t('screens.library.settingsPanel.backupTitle')}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {t('screens.library.settingsPanel.backupDesc')}
            </p>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={includeApiKeys}
                onChange={(e) => {
                  setIncludeApiKeys(e.target.checked);
                  setBackupFeedback(null);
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
                  autoComplete="off"
                  aria-label={t('screens.library.settingsPanel.exportPassphraseLabel')}
                  placeholder={t('screens.library.settingsPanel.exportPassphrasePlaceholder')}
                  value={exportPassphrase}
                  onChange={(e) => setExportPassphrase(e.target.value)}
                  className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                />
              </label>
            )}

            <div>
              <button
                type="button"
                onClick={() => {
                  void handleExportBackup();
                }}
                className="min-h-11 inline-flex items-center gap-2 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>{t('screens.library.settingsPanel.exportBackupBtn')}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium text-[var(--text-secondary)]">
                {t('screens.library.settingsPanel.importPassphraseLabel')}
              </span>
              <input
                type="password"
                autoComplete="off"
                aria-label={t('screens.library.settingsPanel.importPassphraseLabel')}
                placeholder={t('screens.library.settingsPanel.importPassphrasePlaceholder')}
                value={importPassphrase}
                onChange={(e) => setImportPassphrase(e.target.value)}
                className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
              />
            </label>

            <label className="group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--border-control)] bg-[var(--bg-surface)] p-4 text-center transition-colors hover:border-[var(--accent-solid-bg)] hover:bg-[var(--bg-canvas)]">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--tint-success-bg)] text-[var(--state-success)]">
                <FileUp className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                {t('screens.library.settingsPanel.importBackupLabel')}
              </span>
              <span className="text-xs text-[var(--text-secondary)]">
                {selectedFileName ?? 'Chọn tệp .json đã xuất trước đó'}
              </span>
              <input
                type="file"
                accept=".json,application/json"
                aria-label={t('screens.library.settingsPanel.importBackupLabel')}
                onChange={(e) => {
                  void handleImportFileChange(e);
                }}
                className="sr-only"
              />
            </label>

            {pendingImportJson && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void executeImportBackup(
                      pendingImportJson,
                      importPassphrase.trim() || undefined,
                    );
                  }}
                  className="min-h-11 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                >
                  {t('screens.library.settingsPanel.importConfirmBtn')}
                </button>
                <button
                  type="button"
                  onClick={handleCancelPendingImport}
                  className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                >
                  {t('components.keyVaultModal.cancelDelete')}
                </button>
              </div>
            )}
          </div>

          {backupFeedback && (
            <p
              role={backupFeedback.kind === 'error' ? 'alert' : 'status'}
              className={`text-xs font-medium ${
                backupFeedback.kind === 'error'
                  ? 'text-[var(--state-recording)]'
                  : 'text-[var(--state-success)]'
              }`}
            >
              {backupFeedback.message}
            </p>
          )}
        </section>

        <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]">
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {t('screens.library.settingsPanel.diagnosticsTitle')}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {t('screens.library.settingsPanel.diagnosticsDesc')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                void handleExportDiagnostics();
              }}
              className="min-h-11 inline-flex items-center gap-2 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <Activity className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
              <span>{t('screens.library.settingsPanel.exportDiagnosticsBtn')}</span>
            </button>

            {diagMessage && (
              <span role="status" className="text-xs font-medium text-[var(--state-success)]">
                {diagMessage}
              </span>
            )}
          </div>
        </section>

        <footer className="pb-4 text-center text-xs text-[var(--text-secondary)]">
          {t('app.versionLabel', {
            version: appVersion.startsWith('v') ? appVersion : `v${appVersion}`,
          })}
        </footer>
      </div>
    </div>
  );
}
