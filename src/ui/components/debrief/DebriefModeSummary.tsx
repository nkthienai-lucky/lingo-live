import '../../../locales/lazy/components';
import type { PhrasebookEntry, SessionRecord } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { isRubyAstLanguage } from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';
import { ModeDiaryRewrites } from './ModeDiaryRewrites';
import { ModeInterpretSummary } from './ModeInterpretSummary';
import '../../../locales/lazy/uxReview';

export interface PronunciationRow {
  promptText: string;
  attempts: number;
  passed: boolean;
  feedbackVi?: string;
}

export interface DebriefModeSummaryProps {
  session: SessionRecord;
  isRubyAst: boolean;
  pronunciationRows: PronunciationRow[];
  phrasebook: PhrasebookEntry[];
  pinnedPairIndices: Set<number>;
  pinError: string | null;
  onPinPair: (
    idx: number,
    payload: { language: string; phrase: string; meaningVi: string; contextNote: string },
  ) => Promise<void>;
}

/**
 * Mode-specific Debrief breakdown cards: Live Interpret bilingual pairs, 4-3-2 Fluency Drill,
 * Reflex latency, Retell key points, Pronunciation sentence rows, and Voice Diary rewrites.
 */
export function DebriefModeSummary({
  session,
  isRubyAst,
  pronunciationRows,
  phrasebook,
  pinnedPairIndices,
  pinError,
  onPinPair,
}: DebriefModeSummaryProps) {
  const evaluation = session.evaluation;
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const bcp47 = languageRegistry.getProfile(session.language)?.bcp47 ?? session.language;
  const useRubyStrip = isRubyAst || isRubyAstLanguage(languageRegistry, session.language);

  const hasInterpret = session.mode === 'interpret' && Boolean(session.interpretMetrics);
  const hasDrill432 = Boolean(session.drill432Rounds && session.drill432Rounds.length > 0);
  const hasReflex = Boolean(session.reflexMetrics);
  const hasRetell = Boolean(evaluation?.retellKeyPointsCovered);
  const hasPronunciation = pronunciationRows.length > 0;
  const hasDiary = Boolean(evaluation?.diaryNaturalRewrite || evaluation?.diaryPlusOneRewrite);

  if (!hasInterpret && !hasDrill432 && !hasReflex && !hasRetell && !hasPronunciation && !hasDiary) {
    return null;
  }

  return (
    <div className="flex flex-col gap-4">
      <ModeInterpretSummary
        session={session}
        phrasebook={phrasebook}
        pinnedPairIndices={pinnedPairIndices}
        pinError={pinError}
        onPinPair={onPinPair}
      />

      {session.drill432Rounds && session.drill432Rounds.length > 0 && (
        <section
          data-testid="debrief-drill432-summary"
          className="flex flex-col gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)]"
        >
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {t('components.debriefScoreCard.drill432Title')}
          </h3>
          <ul className="flex flex-col gap-2 text-xs text-[var(--text-secondary)]">
            {session.drill432Rounds.map((round, idx) => {
              const prevRound = idx > 0 ? session.drill432Rounds![idx - 1] : null;
              const speedDelta =
                prevRound &&
                typeof round.speedMetric === 'number' &&
                typeof prevRound.speedMetric === 'number' &&
                round.speedUnit === prevRound.speedUnit
                  ? round.speedMetric - prevRound.speedMetric
                  : null;
              return (
                <li key={round.roundIndex} className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2 tabular-nums">
                    <span>
                      {t('components.debriefScoreCard.drill432RoundRow', {
                        round: round.roundIndex,
                        limit: round.durationLimitSec,
                        speed: round.speedMetric ?? '—',
                        unit: round.speedUnit.toUpperCase(),
                        words: round.wordCount,
                        sec: Math.round(round.activeSpeakingSec),
                      })}
                    </span>
                    {speedDelta !== null && (
                      <span
                        data-testid={`debrief-drill432-delta-${round.roundIndex}`}
                        className={`rounded-md px-1.5 py-0.5 text-2xs font-semibold ${
                          speedDelta >= 0
                            ? 'bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                            : 'bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
                        }`}
                      >
                        {speedDelta >= 0 ? `+${speedDelta}` : `${speedDelta}`}{' '}
                        {round.speedUnit.toUpperCase()}
                      </span>
                    )}
                  </div>
                  {round.interRoundTips && round.interRoundTips.length > 0 && (
                    <ul className="list-disc space-y-0.5 ps-5 text-2xs text-[var(--text-primary)]">
                      {round.interRoundTips.map((tip, tipIdx) => (
                        <li key={tipIdx}>{tip}</li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {session.reflexMetrics && (
        <section
          data-testid="debrief-reflex-summary"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-xs [box-shadow:var(--shadow-card)]"
        >
          <span className="font-semibold text-[var(--text-primary)]">
            {t('uxReview.modes.reflexTitle')}
          </span>
          <span className="tabular-nums text-[var(--text-secondary)]">
            {t('uxReview.modes.reflexStats', {
              onTime: session.reflexMetrics.onTimeTurns,
              total: session.reflexMetrics.totalTurns,
              ms: session.reflexMetrics.avgResponseLatencyMs,
              limit: session.reflexMetrics.turnTimeLimitSec,
            })}
          </span>
        </section>
      )}

      {evaluation?.retellKeyPointsCovered && (
        <section
          data-testid="debrief-retell-keypoints"
          className="flex flex-col gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-sm [box-shadow:var(--shadow-card)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {t('uxReview.modes.retellTitle')}
            </h3>
            <span className="rounded-lg bg-[var(--tint-success-bg)] px-2.5 py-1 tabular-nums text-xs font-bold text-[var(--state-success)]">
              {t('uxReview.modes.retellCovered', {
                covered: evaluation.retellKeyPointsCovered.covered,
                total: evaluation.retellKeyPointsCovered.total,
              })}
            </span>
          </div>
          {evaluation.retellKeyPointsCovered.missedPointsVi.length > 0 && (
            <ul className="flex flex-col gap-1 text-xs text-[var(--state-waiting)]">
              {evaluation.retellKeyPointsCovered.missedPointsVi.map((missed, idx) => (
                <li key={idx}>{t('uxReview.modes.retellMissed', { point: missed })}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      {pronunciationRows.length > 0 && (
        <section
          data-testid="debrief-pronunciation-summary"
          className="flex flex-col gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-sm [box-shadow:var(--shadow-card)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {t('uxReview.modes.pronTitle')}
            </h3>
            <span className="tabular-nums text-xs font-semibold text-[var(--state-ai-speaking)]">
              {t('uxReview.modes.pronPassed', {
                passed: pronunciationRows.filter((r) => r.passed).length,
                total: pronunciationRows.length,
              })}
            </span>
          </div>
          <ul className="flex flex-col gap-2">
            {pronunciationRows.map((row, idx) => (
              <li
                key={`${idx}-${row.promptText.slice(0, 16)}`}
                className="lingo-card-hover flex flex-col gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span lang={session.language} className="font-medium text-[var(--text-primary)]">
                    {isRubyAst ? (
                      <RubyText text={row.promptText} lang={session.language} />
                    ) : (
                      row.promptText
                    )}
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 font-semibold ${
                      row.passed
                        ? 'bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                        : 'bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
                    }`}
                  >
                    {row.passed
                      ? t('uxReview.modes.pronOk')
                      : t('uxReview.modes.pronRetry', { attempts: row.attempts })}
                  </span>
                </div>
                {row.feedbackVi && <p className="text-[var(--text-secondary)]">{row.feedbackVi}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <ModeDiaryRewrites session={session} bcp47={bcp47} isRubyAst={useRubyStrip} />
    </div>
  );
}
