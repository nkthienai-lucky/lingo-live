import { BookOpen, Home, RotateCcw } from 'lucide-react';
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
  const sessionState = useSessionStore((s) => s.sessionState);
  const resetToIdle = useSessionStore((s) => s.resetToIdle);

  const isEvaluating = sessionState === 'Evaluating';

  const handleNavigate = (screen: 'home' | 'library') => {
    if (isEvaluating) {
      return;
    }
    resetToIdle();
    setActiveScreen(screen);
  };

  return (
    <main
      tabIndex={-1}
      className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-6 focus:outline-none"
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1
            tabIndex={-1}
            className="text-2xl font-bold text-[var(--text-primary)] focus:outline-none"
          >
            {t('screens.debrief.title')}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">{t('screens.debrief.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isEvaluating}
            onClick={() => handleNavigate('home')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Home className="h-4 w-4 text-[var(--state-ai-speaking)]" aria-hidden="true" />
            <span>{t('screens.debrief.backHome')}</span>
          </button>

          <button
            type="button"
            disabled={isEvaluating}
            onClick={() => handleNavigate('home')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--state-success)] bg-[var(--bg-elevated)] px-3.5 py-2 text-sm font-semibold text-[var(--state-success)] hover:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>{t('screens.debrief.newSession')}</span>
          </button>

          <button
            type="button"
            disabled={isEvaluating}
            onClick={() => handleNavigate('library')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <BookOpen className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
            <span>{t('screens.debrief.openMistakes')}</span>
          </button>
        </div>
      </header>

      <DebriefScoreCard />
    </main>
  );
}

export default DebriefScreen;
