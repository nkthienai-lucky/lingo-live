import {
  Activity,
  AlertTriangle,
  Bookmark,
  Clock,
  Compass,
  Download,
  FilePlus2,
  FileUp,
  Globe,
  History,
  KeyRound,
  Play,
  Settings,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import { stripJaRubyAnnotations } from '../../core/languages/JaRubyParser';
import type { AppSettings } from '../../core/storage/types';
import { t } from '../../locales';
import { selectByoScenarios, useAppStore, type AppTheme } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { CloudSyncSettingsPanel } from '../components/CloudSyncSettingsPanel';
import { MistakeBankPanel } from '../components/MistakeBankPanel';
import { PhrasebookPanel } from '../components/PhrasebookPanel';
import { RubyText } from '../components/RubyText';
import { downloadJsonFile } from '../utils/downloadJsonFile';
import { formatClock } from '../utils/formatClock';
import { formatUiError } from '../utils/formatUiError';
import { isRubyAstLanguage } from '../utils/languageHelpers';

const KeyVaultModal = lazy(() => import('../components/KeyVaultModal'));
const ByoContentModal = lazy(() => import('../components/ByoContentModal'));
const CustomLanguageModal = lazy(() => import('../components/CustomLanguageModal'));
const StudyPathPanel = lazy(() => import('../components/m3/StudyPathPanel'));
const WeaknessRadarSvg = lazy(() => import('../components/m3/WeaknessRadarSvg'));
const SpeakingProgressChart = lazy(() => import('../components/m4/SpeakingProgressChart'));

type LibraryTabId = 'mistakes' | 'phrasebook' | 'progress' | 'history' | 'settings';

export interface LibraryScreenProps {
  onOpenKeyVault?: () => void;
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
 * Screen 5: Library, History, Settings, Key Vault Trigger, Cloud Sync, Backup & Diagnostics (`DOC-03` §1).
 * Exported as both named and default export for `React.lazy()`.
 */
export function LibraryScreen({ onOpenKeyVault }: LibraryScreenProps) {
  const settings = useAppStore((s) => s.settings);
  const theme = useAppStore((s) => s.theme);
  const sessions = useAppStore((s) => s.sessions);
  const customScenarios = useAppStore((s) => s.customScenarios);
  const customLanguageProfiles = useAppStore((s) => s.customLanguageProfiles);
  const byoFallbackNotice = useAppStore((s) => s.byoFallbackNotice);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const appVersion = useAppStore((s) => s.appVersion);
  const setTheme = useAppStore((s) => s.setTheme);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const selectSetupAxis = useAppStore((s) => s.selectSetupAxis);
  const clearByoFallbackNotice = useAppStore((s) => s.clearByoFallbackNotice);
  const deleteCustomScenario = useAppStore((s) => s.deleteCustomScenario);
  const removeCustomLanguageProfile = useAppStore((s) => s.removeCustomLanguageProfile);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const exportBackup = useAppStore((s) => s.exportBackup);
  const importBackup = useAppStore((s) => s.importBackup);
  const exportDiagnostics = useAppStore((s) => s.exportDiagnostics);

  const [activeTab, setActiveTab] = useState<LibraryTabId>('mistakes');
  const [localVaultOpen, setLocalVaultOpen] = useState(false);
  const [isByoOpen, setIsByoOpen] = useState(false);
  const [isCustomLangOpen, setIsCustomLangOpen] = useState(false);
  const tabRefs = useRef<Record<LibraryTabId, HTMLButtonElement | null>>({
    mistakes: null,
    phrasebook: null,
    progress: null,
    history: null,
    settings: null,
  });

  const [includeApiKeys, setIncludeApiKeys] = useState(false);
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [backupFeedback, setBackupFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  const [importPassphrase, setImportPassphrase] = useState('');
  const [pendingImportJson, setPendingImportJson] = useState<string | null>(null);
  const [diagMessage, setDiagMessage] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [preferenceError, setPreferenceError] = useState<string | null>(null);

  const visibleSessions = useMemo(
    () =>
      sessions
        .filter((item) => item.deletedAt == null)
        .slice()
        .sort((a, b) => b.createdAt - a.createdAt),
    [sessions],
  );

  const handleOpenKeyVault = () => {
    if (onOpenKeyVault) {
      onOpenKeyVault();
      return;
    }
    setLocalVaultOpen(true);
  };

  const handleViewPastDebrief = async (session: (typeof visibleSessions)[number]) => {
    setHistoryError(null);
    try {
      await useSessionStore.getState().viewPastSession(session);
      setActiveScreen('debrief');
    } catch (err) {
      setHistoryError(formatUiError(err));
    }
  };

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

  const tabs: Array<{ id: LibraryTabId; label: string; icon: typeof ShieldAlert }> = [
    { id: 'mistakes', label: t('screens.library.tabs.mistakes'), icon: ShieldAlert },
    { id: 'phrasebook', label: t('screens.library.tabs.phrasebook'), icon: Bookmark },
    { id: 'progress', label: t('screens.library.tabs.progress'), icon: Compass },
    { id: 'history', label: t('screens.library.tabs.history'), icon: History },
    { id: 'settings', label: t('screens.library.tabs.settings'), icon: Settings },
  ];

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % tabs.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = tabs.length - 1;
    }
    if (nextIndex === null) {
      return;
    }
    event.preventDefault();
    const targetTab = tabs[nextIndex];
    if (targetTab) {
      setActiveTab(targetTab.id);
      tabRefs.current[targetTab.id]?.focus();
    }
  };

  const isLocalModalBlocking = (!onOpenKeyVault && localVaultOpen) || isByoOpen || isCustomLangOpen;
  const activeByoScenarios = useMemo(() => selectByoScenarios(customScenarios), [customScenarios]);

  return (
    <>
      <main
        tabIndex={-1}
        inert={isLocalModalBlocking ? true : undefined}
        aria-hidden={isLocalModalBlocking || undefined}
        className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-6 focus:outline-none"
      >
        <header className="flex flex-col gap-1">
          <h1
            tabIndex={-1}
            className="text-2xl font-bold text-[var(--text-primary)] focus:outline-none"
          >
            {t('screens.library.title')}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">{t('screens.library.subtitle')}</p>
        </header>

        {byoFallbackNotice && (
          <div
            role="status"
            data-testid="library-byo-fallback"
            className="flex items-start justify-between gap-2.5 rounded-xl border border-[var(--state-waiting)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--state-waiting)]"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">{t('components.quickSetupBar.byoFallbackBanner')}</p>
                <p>{formatUiError(byoFallbackNotice)}</p>
              </div>
            </div>
            <button
              type="button"
              aria-label={t('components.quickSetupBar.dismissBanner')}
              onClick={() => clearByoFallbackNotice()}
              className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg p-1.5 hover:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <div
          role="tablist"
          aria-label={t('screens.library.title')}
          className="flex flex-wrap gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5"
        >
          {tabs.map((tab, index) => {
            const Icon = tab.icon;
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                id={`library-tab-${tab.id}`}
                role="tab"
                type="button"
                tabIndex={isSelected ? 0 : -1}
                aria-selected={isSelected}
                aria-controls={`library-panel-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, index)}
                className={`min-h-11 inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] ${
                  isSelected
                    ? 'bg-[var(--bg-elevated)] text-[var(--state-ai-speaking)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {activeTab === 'mistakes' && (
          <div role="tabpanel" id="library-panel-mistakes" aria-labelledby="library-tab-mistakes">
            <MistakeBankPanel />
          </div>
        )}

        {activeTab === 'phrasebook' && (
          <div
            role="tabpanel"
            id="library-panel-phrasebook"
            aria-labelledby="library-tab-phrasebook"
          >
            <PhrasebookPanel />
          </div>
        )}

        {activeTab === 'progress' && (
          <div
            role="tabpanel"
            id="library-panel-progress"
            aria-labelledby="library-tab-progress"
            className="flex flex-col gap-5"
          >
            <Suspense fallback={null}>
              <SpeakingProgressChart />
              <WeaknessRadarSvg language={settings.preferredLanguage} />
              <StudyPathPanel language={settings.preferredLanguage} />
            </Suspense>
          </div>
        )}

        {activeTab === 'history' && (
          <section
            role="tabpanel"
            id="library-panel-history"
            aria-labelledby="library-tab-history"
            className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
          >
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              {t('screens.library.tabs.history')}
            </h2>

            {historyError && (
              <p role="alert" className="text-xs font-medium text-[var(--state-recording)]">
                {historyError}
              </p>
            )}

            {visibleSessions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-secondary)]">
                {t('screens.library.historyPanel.empty')}
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {visibleSessions.map((session) => {
                  const band = session.evaluation?.overallBand ?? session.targetBand;
                  const isFallback = session.evaluationMode === 'text_fallback';
                  return (
                    <li
                      key={session.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
                    >
                      <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 font-bold uppercase text-[var(--state-ai-speaking)]">
                            {session.language}
                          </span>
                          <span className="text-[var(--text-secondary)]">
                            {session.track} · {session.mode}
                          </span>
                          <span className="tabular-nums font-semibold text-[var(--state-success)]">
                            {t('screens.library.historyPanel.bandLabel', { band })}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 font-medium ${
                              isFallback
                                ? 'bg-[var(--bg-surface)] text-[var(--state-waiting)]'
                                : 'bg-[var(--bg-surface)] text-[var(--state-success)]'
                            }`}
                          >
                            {isFallback
                              ? t('screens.library.historyPanel.modeFallback')
                              : t('screens.library.historyPanel.modeAudio')}
                          </span>
                        </div>

                        <h3
                          lang={session.language}
                          className="text-sm font-semibold text-[var(--text-primary)]"
                        >
                          {isRubyAstLanguage(languageRegistry, session.language) ? (
                            <RubyText text={session.topicTitle} />
                          ) : (
                            session.topicTitle
                          )}
                        </h3>

                        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                          <span>{new Date(session.createdAt).toLocaleString('vi-VN')}</span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('screens.library.historyPanel.activeSpeaking', {
                              time: formatClock(session.activeSpeakingSec),
                            })}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          void handleViewPastDebrief(session);
                        }}
                        className="min-h-11 rounded-xl border border-[var(--state-ai-speaking)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--state-ai-speaking)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                      >
                        {t('screens.library.historyPanel.viewDebrief')}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {activeTab === 'settings' && (
          <div
            role="tabpanel"
            id="library-panel-settings"
            aria-labelledby="library-tab-settings"
            className="flex flex-col gap-5"
          >
            <section className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                {t('screens.library.settingsPanel.preferencesTitle')}
              </h2>

              {preferenceError && (
                <p role="alert" className="text-xs font-medium text-[var(--state-recording)]">
                  {preferenceError}
                </p>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-sm">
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
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                  >
                    <option value="hands_free">
                      {t('screens.library.settingsPanel.micHandsFree')}
                    </option>
                    <option value="push_to_talk">
                      {t('screens.library.settingsPanel.micPushToTalk')}
                    </option>
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-sm">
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
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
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

                <label className="flex flex-col gap-1 text-sm">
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
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                  >
                    <option value={1}>{t('screens.library.settingsPanel.slowNormal')}</option>
                    <option value={0.85}>{t('screens.library.settingsPanel.slowSlow')}</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-sm">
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
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                  >
                    <option value={0}>{t('components.transcriptPane.levelShort0')}</option>
                    <option value={1}>{t('components.transcriptPane.levelShort1')}</option>
                    <option value={2}>{t('components.transcriptPane.levelShort2')}</option>
                    <option value={3}>{t('components.transcriptPane.levelShort3')}</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium text-[var(--text-secondary)]">
                    {t('screens.library.settingsPanel.themeLabel')}
                  </span>
                  <select
                    aria-label={t('screens.library.settingsPanel.themeLabel')}
                    value={theme}
                    onChange={(e) => setTheme(e.target.value as AppTheme)}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                  >
                    <option value="system">{t('screens.library.settingsPanel.themeSystem')}</option>
                    <option value="dark">{t('screens.library.settingsPanel.themeDark')}</option>
                    <option value="light">{t('screens.library.settingsPanel.themeLight')}</option>
                  </select>
                </label>

                <label className="flex items-center gap-2.5 self-end rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={settings.a11yTapToTogglePtt}
                    onChange={(e) => {
                      void applyPreferenceUpdate({ a11yTapToTogglePtt: e.target.checked });
                    }}
                    className="h-4 w-4 rounded border-[var(--border-subtle)]"
                  />
                  <span>{t('screens.library.settingsPanel.a11yTapToToggleLabel')}</span>
                </label>
              </div>
            </section>

            <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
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
                onClick={handleOpenKeyVault}
                className="min-h-11 inline-flex items-center gap-2 rounded-xl border border-[var(--state-ai-speaking)] bg-[var(--bg-elevated)] px-4 py-2 text-sm font-semibold text-[var(--state-ai-speaking)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                <span>{t('screens.library.settingsPanel.openKeyVault')}</span>
              </button>
            </section>

            <CloudSyncSettingsPanel />

            <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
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
                  onClick={() => setIsByoOpen(true)}
                  className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--state-success)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--state-success)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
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
                        <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 font-bold uppercase text-[var(--state-ai-speaking)]">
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
                          className="min-h-11 inline-flex items-center gap-1 rounded-lg border border-[var(--state-ai-speaking)] bg-[var(--bg-surface)] px-2.5 py-1 font-semibold text-[var(--state-ai-speaking)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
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
                          className="min-h-11 inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium text-[var(--state-recording)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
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

            <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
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
                  onClick={() => setIsCustomLangOpen(true)}
                  className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--state-ai-speaking)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--state-ai-speaking)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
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
                        <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 font-bold uppercase text-[var(--state-ai-speaking)]">
                          {profile.code}
                        </span>
                        <span className="font-medium text-[var(--text-primary)]">
                          {profile.nameVi}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void removeCustomLanguageProfile(profile.code);
                        }}
                        aria-label={`${t('components.customLanguageModal.deleteBtn')}: ${profile.code}`}
                        className="min-h-11 inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium text-[var(--state-recording)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('components.customLanguageModal.deleteBtn')}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <div className="flex flex-col gap-1">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  {t('screens.library.settingsPanel.backupTitle')}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {t('screens.library.settingsPanel.backupDesc')}
                </p>
              </div>

              <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
                <label className="flex items-center gap-2.5 text-sm text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={includeApiKeys}
                    onChange={(e) => {
                      setIncludeApiKeys(e.target.checked);
                      setBackupFeedback(null);
                    }}
                    className="h-4 w-4 rounded border-[var(--border-subtle)]"
                  />
                  <span>{t('screens.library.settingsPanel.includeApiKeysLabel')}</span>
                </label>

                {includeApiKeys && (
                  <label className="flex flex-col gap-1 text-sm">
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
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                    />
                  </label>
                )}

                <div>
                  <button
                    type="button"
                    onClick={() => {
                      void handleExportBackup();
                    }}
                    className="inline-flex items-center gap-2 rounded-xl border border-[var(--state-ai-speaking)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--state-ai-speaking)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>{t('screens.library.settingsPanel.exportBackupBtn')}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
                <label className="flex flex-col gap-1 text-sm">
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
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                    <FileUp className="h-4 w-4 text-[var(--state-success)]" aria-hidden="true" />
                    <span>{t('screens.library.settingsPanel.importBackupLabel')}</span>
                  </span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    aria-label={t('screens.library.settingsPanel.importBackupLabel')}
                    onChange={(e) => {
                      void handleImportFileChange(e);
                    }}
                    className="text-xs text-[var(--text-secondary)] file:me-3 file:rounded-lg file:border file:border-[var(--border-subtle)] file:bg-[var(--bg-surface)] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-[var(--text-primary)]"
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
                      className="rounded-xl border border-[var(--state-success)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--state-success)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                    >
                      {t('screens.library.settingsPanel.importConfirmBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelPendingImport}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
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

            <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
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
                  onClick={handleExportDiagnostics}
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                >
                  <Activity
                    className="h-4 w-4 text-[var(--state-ai-speaking)]"
                    aria-hidden="true"
                  />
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
        )}
      </main>

      <Suspense fallback={null}>
        {!onOpenKeyVault && localVaultOpen && (
          <KeyVaultModal isOpen={localVaultOpen} onClose={() => setLocalVaultOpen(false)} />
        )}
        {isByoOpen && <ByoContentModal isOpen={isByoOpen} onClose={() => setIsByoOpen(false)} />}
        {isCustomLangOpen && (
          <CustomLanguageModal
            isOpen={isCustomLangOpen}
            onClose={() => setIsCustomLangOpen(false)}
          />
        )}
      </Suspense>
    </>
  );
}

export default LibraryScreen;
