import '../../locales/lazy/debrief';
import '../../locales/lazy/debriefTrust';
import '../../locales/lazy/progress';
import { Home, Share2 } from 'lucide-react';
import { useState } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { DebriefScoreCard } from '../components/DebriefScoreCard';
import { ShareSummaryPanel } from '../components/debrief/ShareSummary';
import { Button } from '../components/ui/Button';

export interface DebriefScreenProps {
  onOpenKeyVault?: () => void;
}

/**
 * Screen 4: Post-session Debrief & Self-Playback (`DOC-03` §1, §2.3).
 * The header carries a single secondary "home" action (`UX-DBF-12`); the one primary CTA lives in
 * the Next Best Action card. While grading runs in the background, leaving must not reset the
 * session, otherwise the in-flight evaluation would be discarded.
 * Exported as both named and default export for `React.lazy()`.
 */
export function DebriefScreen({ onOpenKeyVault }: DebriefScreenProps = {}) {
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const sessionState = useSessionStore((s) => s.sessionState);
  const resetToIdle = useSessionStore((s) => s.resetToIdle);
  const record = useSessionStore((s) => s.activeSessionRecord);
  const [shareOpen, setShareOpen] = useState(false);

  const isEvaluating = sessionState === 'Evaluating';
  // A summary needs a finished session with a stored result; nothing to share while grading runs.
  const canShare = !isEvaluating && record !== null && !!record.evaluation;

  const handleHome = () => {
    if (!isEvaluating) {
      resetToIdle();
    }
    setActiveScreen('home');
  };

  return (
    <main
      tabIndex={-1}
      className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-6 max-sm:gap-2 max-sm:pt-3 max-sm:pb-24 focus:outline-none"
    >
      <header className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4 max-sm:items-center max-sm:pb-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h1
            tabIndex={-1}
            className="text-2xl font-bold tracking-tight text-[var(--text-primary)] focus:outline-none max-sm:text-base"
          >
            {t('screens.debrief.title')}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] max-sm:hidden">
            {t('screens.debrief.subtitle')}
          </p>
        </div>

        <Button
          variant="secondary"
          onClick={handleHome}
          className="shrink-0 whitespace-nowrap max-sm:w-11 max-sm:px-0"
        >
          <Home className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          <span className="max-sm:sr-only">{t('screens.debrief.backHome')}</span>
        </Button>
      </header>

      <DebriefScoreCard {...(onOpenKeyVault ? { onOpenKeyVault } : {})} />

      {canShare && (
        <div className="flex flex-col gap-3">
          <Button
            variant="secondary"
            data-testid="debrief-share-toggle"
            aria-expanded={shareOpen}
            onClick={() => setShareOpen((open) => !open)}
            className="self-start whitespace-nowrap"
          >
            <Share2 className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            {t('uxProgress.share.button')}
          </Button>
          {shareOpen && record && <ShareSummaryPanel session={record} />}
        </div>
      )}
    </main>
  );
}

export default DebriefScreen;
