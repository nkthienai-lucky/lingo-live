import '../../../locales/lazy/components';
import { BookOpen, CheckCircle2, ChevronDown, Info, Sparkles } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import type { MistakeEntry, SessionRecord, TurnRecord } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { getEvaluationTrustLevel } from '../../../state/evaluationHelpers';
import { useSessionStore } from '../../../state/sessionStore';
import { usePinPhrase } from '../../hooks/usePinPhrase';
import { formatLanguageName } from '../../utils/languageHelpers';
import { SrsLegend } from '../mistakes/SrsLegend';
import { CoachingLadderItem } from './CoachingLadderItem';
import { CoachingMistakeItem } from './CoachingMistakeItem';
import type { CoachingContext } from './coachingShared';
import { GlossaryHint } from './GlossaryHint';
import { stopAllPlayback } from './playback/playbackCoordinator';
import { resolveSourceTurn } from './playback/resolveSourceTurn';
import { DEBRIEF_TOP_MISTAKES, type DebriefRankedMistake } from './useDebriefViewModel';
import '../../../locales/lazy/uxReview';

export interface DebriefCoachingSectionProps {
  session: SessionRecord;
  mistakes: MistakeEntry[];
  isRubyAst: boolean;
  /** Which half to render: the main mistakes above the fold, or the upgrade-ladder accordion. */
  part: 'mistakes' | 'ladder';
  /** Mistakes ranked by Mistake Bank occurrences (`useDebriefViewModel`); first N are "main". */
  rankedMistakes?: ReadonlyArray<DebriefRankedMistake>;
  /** Phone layout: one main mistake in a compact card, the others behind "Xem thêm". */
  compact?: boolean;
  onLaunchRetryDrill: (
    sentences: string[],
    mistakeIds: string[],
    options?: { phonological?: boolean },
  ) => void;
}

const BOX = 'flex items-center gap-2.5 rounded-xl border p-3.5 text-sm';

/**
 * Post-session coaching: the upgrade ladder (accordion) and the extracted mistakes above the fold.
 * A/B compare only shows when the learner turn behind an item is known (`turnIndex` from the
 * Evaluator, or a confident text match); otherwise the button is hidden, never a guessed turn.
 */
export function DebriefCoachingSection({
  session,
  mistakes,
  isRubyAst,
  part,
  rankedMistakes,
  compact = false,
  onLaunchRetryDrill,
}: DebriefCoachingSectionProps) {
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const turnAudioBlobsById = useSessionStore((s) => s.turnAudioBlobsById);
  const storeTurns = useSessionStore((s) => s.turns);
  const pin = usePinPhrase(session.language);

  useEffect(() => stopAllPlayback, []);

  const profile = languageRegistry.getProfile(session.language);
  const sessionTurns: ReadonlyArray<TurnRecord> =
    session.turns.length > 0 ? session.turns : storeTurns;

  const ctx = useMemo<CoachingContext>(
    () => ({
      session,
      language: session.language,
      mistakes,
      isRubyAst,
      bcp47: profile?.bcp47 ?? session.language,
      languageName: profile ? formatLanguageName(profile) : session.language,
      pin,
      sourceFor: (turnIndex, utterance) =>
        resolveSourceTurn({
          turns: sessionTurns,
          turnIndex,
          utterance,
          hasClip: (turn) => turn.hasAudioClip || Boolean(turnAudioBlobsById[turn.id]),
        }),
      blobFor: (turn) => turnAudioBlobsById[turn.id]?.blob ?? null,
      onLaunchRetryDrill,
    }),
    [
      session,
      mistakes,
      isRubyAst,
      profile,
      pin,
      sessionTurns,
      turnAudioBlobsById,
      onLaunchRetryDrill,
    ],
  );

  if (session.mode === 'interpret') {
    return null;
  }

  const evaluation = session.evaluation;
  const upgradeLadder = evaluation?.upgradeLadder ?? [];
  const extractedMistakes = evaluation?.extractedMistakes ?? [];
  const isAudioEvaluation = getEvaluationTrustLevel(session) === 'audio';

  if (part === 'ladder') {
    return (
      <>
        <details
          data-testid="debrief-ladder-accordion"
          className="group rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-1 [box-shadow:var(--shadow-card)]"
        >
          <summary className="lingo-focusable flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-base font-semibold text-[var(--text-primary)] [&::-webkit-details-marker]:hidden">
            <span className="inline-flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
              {t('uxDebrief.ladder.title', { count: upgradeLadder.length })}
            </span>
            <ChevronDown
              aria-hidden="true"
              className="h-4 w-4 shrink-0 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <div className="flex flex-col gap-3 pb-4">
            {upgradeLadder.length === 0 && !isAudioEvaluation ? (
              <div
                className={`${BOX} border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]`}
              >
                <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('debriefTrust.noUpgradeData')}</span>
              </div>
            ) : upgradeLadder.length === 0 ? (
              <div
                className={`${BOX} border-[var(--border-subtle)] bg-[var(--tint-success-bg)] text-[var(--state-success)]`}
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('components.debriefScoreCard.noUpgradeLadder')}</span>
              </div>
            ) : (
              <ul className="flex flex-col gap-3">
                {upgradeLadder.map((item, idx) => (
                  <CoachingLadderItem
                    key={`${idx}-${item.userSaid.slice(0, 24)}`}
                    ctx={ctx}
                    idx={idx}
                    item={item}
                  />
                ))}
              </ul>
            )}
          </div>
        </details>
        {compact && extractedMistakes.length > 0 && (
          <div className="flex flex-col gap-2 px-1">
            <SrsLegend />
            <GlossaryHint />
          </div>
        )}
      </>
    );
  }

  const order = rankedMistakes
    ? rankedMistakes.map((entry) => entry.index).filter((idx) => idx < extractedMistakes.length)
    : extractedMistakes.map((_, idx) => idx);
  const topOrder = order.slice(0, compact ? 1 : DEBRIEF_TOP_MISTAKES);
  const moreOrder = order.slice(topOrder.length);
  const renderItem = (idx: number) => (
    <CoachingMistakeItem
      key={`${extractedMistakes[idx]!.category}-${idx}`}
      ctx={ctx}
      idx={idx}
      mistake={extractedMistakes[idx]!}
      ranked={rankedMistakes?.find((entry) => entry.index === idx)}
      compact={compact}
    />
  );

  return (
    <section
      data-testid="debrief-mistakes-section"
      aria-labelledby="debrief-top-mistakes-title"
      className={`flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] [box-shadow:var(--shadow-card)] ${
        compact ? 'gap-2 p-3' : 'gap-3 p-4 sm:p-5'
      }`}
    >
      <div className="flex items-center gap-2">
        <BookOpen className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
        <h2
          id="debrief-top-mistakes-title"
          className="text-base font-semibold text-[var(--text-primary)]"
        >
          {t('uxDebrief.mistakes.title')}
        </h2>
      </div>
      {extractedMistakes.length === 0 && !isAudioEvaluation ? (
        <div
          data-testid="debrief-mistakes-no-data"
          className={`${BOX} border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]`}
        >
          <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('debriefTrust.noMistakesData')}</span>
        </div>
      ) : extractedMistakes.length === 0 ? (
        <div
          className={`${BOX} border-[var(--border-subtle)] bg-[var(--tint-success-bg)] text-[var(--state-success)]`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('components.debriefScoreCard.noExtractedMistakes')}</span>
        </div>
      ) : (
        <>
          <p
            className={`text-xs font-medium text-[var(--state-success)] ${compact ? 'sr-only' : ''}`}
          >
            {t('uxReview.coaching.savedNote')}
          </p>
          <ul
            data-testid="debrief-top-mistakes"
            className={`flex flex-col ${compact ? 'gap-2' : 'gap-3'}`}
          >
            {topOrder.map(renderItem)}
          </ul>
          {moreOrder.length > 0 && (
            <details data-testid="debrief-more-mistakes" className="group">
              <summary className="lingo-focusable flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-[var(--accent-text)] [&::-webkit-details-marker]:hidden">
                <span>{t('uxDebrief.mistakes.more', { count: moreOrder.length })}</span>
                <ChevronDown
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
                />
              </summary>
              <ul className="flex flex-col gap-3 pt-2">{moreOrder.map(renderItem)}</ul>
            </details>
          )}
          {!compact && (
            <>
              <SrsLegend />
              <GlossaryHint />
            </>
          )}
        </>
      )}
    </section>
  );
}
