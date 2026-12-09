import { AlertTriangle, Bookmark, Compass, History, ShieldAlert, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { LibraryTabId } from '../../core/storage/types';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { MistakeBankPanel } from '../components/MistakeBankPanel';
import { PhrasebookPanel } from '../components/PhrasebookPanel';
import { LibraryHistoryPanel } from '../components/library/LibraryHistoryPanel';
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

export interface LibraryScreenProps {
  onOpenKeyVault?: () => void;
}

/**
 * Screen 5: Learner Library — Mistake Bank, Phrasebook, Study Path & Progress Charts, Session History.
 * Separated cleanly from SettingsScreen. Exported as both named and default export for `React.lazy()`.
 */
export function LibraryScreen({ onOpenKeyVault }: LibraryScreenProps) {
  const settings = useAppStore((s) => s.settings);
  const sessions = useAppStore((s) => s.sessions);
  const mistakes = useAppStore((s) => s.mistakes);
  const phrasebook = useAppStore((s) => s.phrasebook);
  const byoFallbackNotice = useAppStore((s) => s.byoFallbackNotice);
  const clearByoFallbackNotice = useAppStore((s) => s.clearByoFallbackNotice);

  const activeTab = useAppStore((s) => s.activeLibraryTab);
  const setActiveTab = useAppStore((s) => s.setActiveLibraryTab);
  const [progressSubTab, setProgressSubTab] = useState<'charts' | 'study_path'>('charts');
  const [localVaultOpen, setLocalVaultOpen] = useState(false);
  const hasMountedScrollRef = useRef(false);
  const tabRefs = useRef<Record<LibraryTabId, HTMLButtonElement | null>>({
    mistakes: null,
    phrasebook: null,
    progress: null,
    history: null,
  });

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

  const tabs: Array<{
    id: LibraryTabId;
    label: string;
    icon: typeof ShieldAlert;
    badgeCount?: number;
  }> = [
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
            {t('screens.library.title')}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">{t('screens.library.subtitle')}</p>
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

        <div
          role="tablist"
          aria-label={t('screens.library.title')}
          className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 sm:grid-cols-4"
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
                className={`lingo-press lingo-focusable min-h-11 min-w-0 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-2 text-xs font-medium md:gap-2 md:px-3.5 md:text-sm ${
                  isSelected
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] [box-shadow:var(--shadow-pill-active)] ring-1 ring-[var(--border-subtle)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/50 hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{tab.label}</span>
                {typeof tab.badgeCount === 'number' && tab.badgeCount > 0 && (
                  <span
                    aria-hidden="true"
                    className={`shrink-0 tabular-nums rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none ${
                      isSelected
                        ? 'bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {tab.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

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
              aria-label="Phân mục Tiến độ"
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
                Biểu đồ &amp; Radar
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
                Lộ trình 15 bài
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
                  <SpeakingProgressChart />
                  <WeaknessRadarSvg
                    language={settings.preferredLanguage}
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

export default LibraryScreen;
