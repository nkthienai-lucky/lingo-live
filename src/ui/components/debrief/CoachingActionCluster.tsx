import { Bookmark, Check, ChevronDown, Gauge, RefreshCw, Volume2 } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { t } from '../../../locales';
import { AbCompareButton } from './playback/AbCompareButton';
import type { SourceTurn } from './playback/resolveSourceTurn';
import { speakSample } from './playback/tts';
import '../../../locales/lazy/uxReview';

export interface CoachingAbProps {
  sessionId: string;
  /** `null` hides A/B: the learner turn could not be identified with confidence (`UX-DBF-19`). */
  source: SourceTurn | null;
  storeBlob: Blob | null;
  testId: string;
}

export interface CoachingActionClusterProps {
  phrase: string;
  bcp47: string;
  languageName: string;
  isRubyAst: boolean;
  ab: CoachingAbProps;
  isPinned: boolean;
  isPinning: boolean;
  onPin: () => void;
  retryTestId: string;
  onRetry: () => void;
  /**
   * Phone layout: replay + retry stay one tap away; slow replay, A/B, pin and `detail` sit behind a
   * "Chi tiết" toggle so the main mistake fits the first screen.
   */
  compact?: boolean;
  detail?: ReactNode;
}

/** Listen / slow / A-B / pin / retry buttons shared by mistake and upgrade cards. */
export function CoachingActionCluster({
  phrase,
  bcp47,
  languageName,
  isRubyAst,
  ab,
  isPinned,
  isPinning,
  onPin,
  retryTestId,
  onRetry,
  compact = false,
  detail,
}: CoachingActionClusterProps) {
  const [expanded, setExpanded] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const panelId = useId();
  const hit = compact ? 'min-h-11' : 'min-h-9';

  const speak = (rate: number) => {
    const status = speakSample({ text: phrase, bcp47, rate, stripRuby: isRubyAst });
    setVoiceNotice(
      status === 'no_voice' ? t('uxReview.ab.noVoice', { language: languageName }) : null,
    );
  };

  const playButton = (
    <button
      type="button"
      onClick={() => speak(1)}
      className={`lingo-press lingo-focusable ${hit} inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface)] ${
        compact ? 'w-full justify-center border border-[var(--border-subtle)]' : ''
      }`}
    >
      <Volume2 className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
      <span>{t('uxReview.coaching.listenSample')}</span>
    </button>
  );
  const slowButton = (
    <button
      type="button"
      aria-label={t('uxReview.coaching.listenSlow')}
      onClick={() => speak(0.85)}
      className={`lingo-press lingo-focusable ${hit} inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]`}
    >
      <Gauge className="h-3.5 w-3.5 text-[var(--state-waiting)]" aria-hidden="true" />
      <span>0.85x</span>
    </button>
  );
  const abBlock = ab.source ? (
    <AbCompareButton
      sessionId={ab.sessionId}
      source={ab.source}
      storeBlob={ab.storeBlob}
      sampleText={phrase}
      bcp47={bcp47}
      languageName={languageName}
      stripRuby={isRubyAst}
      testId={ab.testId}
      compact={compact}
    />
  ) : null;
  const pinButton = (
    <button
      type="button"
      disabled={isPinned || isPinning}
      onClick={onPin}
      className={`lingo-press lingo-focusable ${hit} inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:bg-[var(--tint-success-bg)] disabled:text-[var(--state-success)]`}
    >
      {isPinned ? (
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span>{t(isPinned ? 'uxReview.coaching.pinned' : 'uxReview.coaching.pin')}</span>
    </button>
  );
  const retryButton = (
    <button
      type="button"
      data-testid={retryTestId}
      onClick={onRetry}
      className={`lingo-press lingo-focusable ${hit} inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--tint-brand-bg)] px-3 py-1 text-xs font-semibold text-[var(--accent-text)] hover:opacity-90 ${
        compact ? 'w-full' : 'col-span-2 sm:col-span-1'
      }`}
    >
      <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{t('uxReview.coaching.retry')}</span>
    </button>
  );
  const notice = voiceNotice && (
    <p role="status" className="text-xs text-[var(--state-waiting)]">
      {voiceNotice}
    </p>
  );

  if (compact) {
    return (
      <div className="flex flex-col gap-2">
        <div className="flex items-stretch gap-2">
          {phrase && <div className="flex-1">{playButton}</div>}
          <div className="flex-[1.4]">{retryButton}</div>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={() => setExpanded((prev) => !prev)}
            className="lingo-press lingo-focusable inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[var(--accent-text)]"
          >
            <span>{t('uxDebrief.mistakes.details')}</span>
            <ChevronDown
              aria-hidden="true"
              className={`h-4 w-4 transition-transform duration-150 motion-reduce:transition-none ${
                expanded ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
        {notice}
        {expanded && (
          <div id={panelId} className="flex flex-col gap-2">
            {detail}
            {phrase && (
              <div className="flex flex-wrap items-center gap-1.5">
                {slowButton}
                {pinButton}
              </div>
            )}
            {abBlock}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="grid w-full grid-cols-2 gap-1.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-surface)] p-1 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
        {phrase && (
          <>
            <div
              role="group"
              aria-label={t('uxReview.coaching.listenGroup')}
              className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5"
            >
              {playButton}
              <span aria-hidden="true" className="h-4 w-px bg-[var(--border-subtle)]" />
              {slowButton}
            </div>
            {pinButton}
          </>
        )}
        {retryButton}
      </div>
      {notice}
      {abBlock}
    </div>
  );
}
