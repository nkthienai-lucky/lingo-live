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
      <header className="flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-1">
          <h1
            tabIndex={-1}
            className="text-2xl font-bold tracking-tight text-[var(--text-primary)] focus:outline-none"
          >
            {t('screens.debrief.title')}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">{t('screens.debrief.subtitle')}</p>
        </div>

        <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-3 lg:flex lg:w-auto lg:flex-nowrap lg:items-center lg:gap-2.5">
          <button
            type="button"
            disabled={isEvaluating}
            onClick={() => handleNavigate('home')}
            className="min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50 lg:border-transparent lg:bg-transparent sm:px-3.5 sm:text-sm"
          >
            <Home className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            <span>{t('screens.debrief.backHome')}</span>
          </button>

          <button
            type="button"
            disabled={isEvaluating}
            onClick={() => handleNavigate('library', 'mistakes')}
            className="min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50 sm:px-3.5 sm:text-sm"
          >
            <BookOpen className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
            <span>{t('screens.debrief.openMistakes')}</span>
          </button>

          <button
            type="button"
            disabled={isEvaluating}
            onClick={() => handleNavigate('home')}
            className="col-span-2 min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-1 sm:px-4 sm:text-sm"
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
