import '../../locales/lazy/debriefTrust';
import '../../locales/lazy/nav';
import { AlertTriangle, Bookmark, Compass, History, ShieldAlert, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { LibraryTabId } from '../../core/storage/types';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { MistakeBankPanel } from '../components/MistakeBankPanel';
import { PhrasebookPanel } from '../components/PhrasebookPanel';
import { Tabs, type TabItem } from '../components/ui/Tabs';
import { LibraryHistoryPanel } from '../components/library/LibraryHistoryPanel';
import { ProgressLanguageFilter } from '../components/m4/ProgressLanguageFilter';
import '../../locales/lazy/progress';
import { useRememberedScroll } from '../nav/useRememberedScroll';
import { formatUiError } from '../utils/formatUiError';

const KeyVaultModal = lazy(() => import('../components/KeyVaultModal'));
const StudyPathPanel = lazy(() => import('../components/m3/StudyPathPanel'));
const WeaknessRadarSvg = lazy(() => import('../components/m3/WeaknessRadarSvg'));
const SpeakingProgressChart = lazy(() => import('../components/m4/SpeakingProgressChart'));

function scrollToTopRespectingMotion(): void {
  if (
    typeof window === 'undefined' ||
    typeof window.scrollTo !== 'function' ||
    (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
  ) {
    return;
  }
  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  try {
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  } catch {
    // Fallback for environments without smooth scroll support.
  }
}

export interface ReviewScreenProps {
  onOpenKeyVault?: () => void;
}

/**
 * Tab "Ôn tập" (formerly Library) — Mistake Bank, Phrasebook, Study Path & Progress Charts, Session History.
 * Separated cleanly from SettingsScreen. Exported as both named and default export for `React.lazy()`.
 */
export function ReviewScreen({ onOpenKeyVault }: ReviewScreenProps) {
  const settings = useAppStore((s) => s.settings);
  const sessions = useAppStore((s) => s.sessions);
  const mistakes = useAppStore((s) => s.mistakes);
  const phrasebook = useAppStore((s) => s.phrasebook);
  const byoFallbackNotice = useAppStore((s) => s.byoFallbackNotice);
  const clearByoFallbackNotice = useAppStore((s) => s.clearByoFallbackNotice);

  const activeTab = useAppStore((s) => s.activeLibraryTab);
  const setActiveTab = useAppStore((s) => s.setActiveLibraryTab);
  const [progressSubTab, setProgressSubTab] = useState<'charts' | 'study_path'>('charts');
  const [progressLanguage, setProgressLanguage] = useState<string>(
    () => settings.preferredLanguage || 'all',
  );
  const [localVaultOpen, setLocalVaultOpen] = useState(false);
  const hasMountedScrollRef = useRef(false);
  useRememberedScroll('review');

  useEffect(() => {
    if (!hasMountedScrollRef.current) {
      hasMountedScrollRef.current = true;
      return;
    }
    scrollToTopRespectingMotion();
  }, [activeTab, progressSubTab]);

  const visibleSessions = useMemo(
    () =>
      sessions
        .filter((item) => item.deletedAt == null)
        .slice()
        .sort((a, b) => b.createdAt - a.createdAt),
    [sessions],
  );

  const openMistakesCount = useMemo(
    () => mistakes.filter((m) => m.deletedAt == null && m.status === 'open').length,
    [mistakes],
  );
  const activePhrasesCount = useMemo(
    () => phrasebook.filter((p) => p.deletedAt == null).length,
    [phrasebook],
  );

  const handleOpenKeyVault = () => {
    if (onOpenKeyVault) {
      onOpenKeyVault();
      return;
    }
    setLocalVaultOpen(true);
  };

  const tabs: Array<TabItem<LibraryTabId>> = [
    {
      id: 'mistakes',
      label: t('screens.library.tabs.mistakes'),
      icon: ShieldAlert,
      badgeCount: openMistakesCount,
    },
    {
      id: 'phrasebook',
      label: t('screens.library.tabs.phrasebook'),
      icon: Bookmark,
      badgeCount: activePhrasesCount,
    },
    { id: 'progress', label: t('screens.library.tabs.progress'), icon: Compass },
    { id: 'history', label: t('screens.library.tabs.history'), icon: History },
  ];

  const isLocalModalBlocking = !onOpenKeyVault && localVaultOpen;

  return (
    <>
      <main
        tabIndex={-1}
        inert={isLocalModalBlocking ? true : undefined}
        aria-hidden={isLocalModalBlocking || undefined}
        className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-5 pb-24 sm:py-6 sm:pb-10 focus:outline-none"
      >
        <header className="flex flex-col gap-1">
          <h1
            tabIndex={-1}
            className="text-2xl font-bold tracking-tight text-[var(--text-primary)] focus:outline-none"
          >
            {t('uxNav.review.title')}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">{t('uxNav.review.subtitle')}</p>
        </header>

        {byoFallbackNotice && (
          <div
            role="status"
            data-testid="library-byo-fallback"
            className="flex items-start justify-between gap-2.5 rounded-xl border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] p-3 text-xs text-[var(--state-waiting)]"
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
              className="lingo-press lingo-focusable min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg p-1.5 hover:bg-[var(--bg-surface)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <Tabs
          idPrefix="library"
          ariaLabel={t('uxNav.review.title')}
          tabs={tabs}
          value={activeTab}
          onChange={setActiveTab}
          className="no-scrollbar grid grid-flow-col auto-cols-[minmax(max-content,1fr)] gap-1.5 overflow-x-auto"
        />

        {activeTab === 'mistakes' && (
          <div
            key="mistakes"
            role="tabpanel"
            id="library-panel-mistakes"
            aria-labelledby="library-tab-mistakes"
            className="lingo-panel-in"
          >
            <MistakeBankPanel onOpenKeyVault={handleOpenKeyVault} />
          </div>
        )}

        {activeTab === 'phrasebook' && (
          <div
            key="phrasebook"
            role="tabpanel"
            id="library-panel-phrasebook"
            aria-labelledby="library-tab-phrasebook"
            className="lingo-panel-in"
          >
            <PhrasebookPanel onOpenKeyVault={handleOpenKeyVault} />
          </div>
        )}

        {activeTab === 'progress' && (
          <div
            key="progress"
            role="tabpanel"
            id="library-panel-progress"
            aria-labelledby="library-tab-progress"
            className="lingo-panel-in flex flex-col gap-5"
          >
            <div
              role="group"
              aria-label={t('screens.library.progressSubtabs')}
              className="grid w-full grid-cols-2 gap-1 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-elevated)] p-1 sm:inline-grid sm:w-auto sm:grid-cols-2"
            >
              <button
                type="button"
                aria-pressed={progressSubTab === 'charts'}
                onClick={() => setProgressSubTab('charts')}
                className={`lingo-press lingo-focusable min-h-11 sm:min-h-10 rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                  progressSubTab === 'charts'
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] [box-shadow:var(--shadow-pill-active)] ring-1 ring-[var(--border-subtle)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t('uxNav.review.subTab.charts')}
              </button>
              <button
                type="button"
                aria-pressed={progressSubTab === 'study_path'}
                onClick={() => setProgressSubTab('study_path')}
                className={`lingo-press lingo-focusable min-h-11 sm:min-h-10 rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                  progressSubTab === 'study_path'
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] [box-shadow:var(--shadow-pill-active)] ring-1 ring-[var(--border-subtle)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t('uxNav.review.subTab.path')}
              </button>
            </div>

            <Suspense
              fallback={
                <div
                  aria-hidden="true"
                  className="flex min-h-[380px] flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
                >
                  <div className="h-6 w-52 rounded-lg lingo-shimmer" />
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="h-16 rounded-xl lingo-shimmer" />
                    <div className="h-16 rounded-xl lingo-shimmer" />
                    <div className="h-16 rounded-xl lingo-shimmer" />
                  </div>
                  <div className="h-44 rounded-xl lingo-shimmer" />
                </div>
              }
            >
              {progressSubTab === 'charts' ? (
                <div key="charts" className="lingo-panel-in flex flex-col gap-5">
                  <ProgressLanguageFilter value={progressLanguage} onChange={setProgressLanguage} />
                  <SpeakingProgressChart languageFilter={progressLanguage} />
                  <WeaknessRadarSvg
                    language={progressLanguage}
                    onOpenKeyVault={handleOpenKeyVault}
                  />
                </div>
              ) : (
                <div key="study_path" className="lingo-panel-in">
                  <StudyPathPanel
                    language={settings.preferredLanguage}
                    onOpenKeyVault={handleOpenKeyVault}
                  />
                </div>
              )}
            </Suspense>
          </div>
        )}

        {activeTab === 'history' && <LibraryHistoryPanel visibleSessions={visibleSessions} />}
      </main>

      <Suspense fallback={null}>
        {!onOpenKeyVault && localVaultOpen && (
          <KeyVaultModal isOpen={localVaultOpen} onClose={() => setLocalVaultOpen(false)} />
        )}
      </Suspense>
    </>
  );
}

export default ReviewScreen;
