import { BookOpen, Home, RotateCcw } from 'lucide-react';
import type { LibraryTabId } from '../../core/storage/types';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { DebriefScoreCard } from '../components/DebriefScoreCard';

/**
 * Screen 4: Post-session Debrief & Self-Playback (`DOC-03` §1, §2.3).
 * Exported as both named and default export for `React.lazy()`.
 */
export function DebriefScreen() {
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const setActiveLibraryTab = useAppStore((s) => s.setActiveLibraryTab);
  const sessionState = useSessionStore((s) => s.sessionState);
  const resetToIdle = useSessionStore((s) => s.resetToIdle);

  const isEvaluating = sessionState === 'Evaluating';

  const handleNavigate = (screen: 'home' | 'library', libraryTab?: LibraryTabId) => {
    if (isEvaluating) {
      return;
    }
    resetToIdle();
    if (screen === 'library' && libraryTab) {
      setActiveLibraryTab(libraryTab);
    }
    setActiveScreen(screen);
  };

  return (
    <main
      tabIndex={-1}
      className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-6 max-sm:pb-24 focus:outline-none"
    >
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div className="flex flex-col gap-1">
          <h1
            tabIndex={-1}
            className="text-2xl font-bold tracking-tight text-[var(--text-primary)] focus:outline-none"
          >
            {t('screens.debrief.title')}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">{t('screens.debrief.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-30 max-sm:justify-between max-sm:border-t max-sm:border-[var(--border-subtle)] max-sm:bg-[var(--bg-surface)]/95 max-sm:px-4 max-sm:pt-2.5 max-sm:backdrop-blur-md max-sm:thumb-zone-safe sm:gap-2.5">
          <button
            type="button"
            disabled={isEvaluating}
            onClick={() => handleNavigate('home')}
            className="min-h-11 inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50 sm:px-3.5 sm:text-sm"
          >
            <Home className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            <span>{t('screens.debrief.backHome')}</span>
          </button>

          <button
            type="button"
            disabled={isEvaluating}
            onClick={() => handleNavigate('library', 'mistakes')}
            className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50 sm:px-3.5 sm:text-sm"
          >
            <BookOpen className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
            <span>{t('screens.debrief.openMistakes')}</span>
          </button>

          <button
            type="button"
            disabled={isEvaluating}
            onClick={() => handleNavigate('home')}
            className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50 sm:px-4 sm:text-sm"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>{t('screens.debrief.newSession')}</span>
          </button>
        </div>
      </header>

      <DebriefScoreCard />
    </main>
  );
}

export default DebriefScreen;
