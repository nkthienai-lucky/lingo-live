import { Bookmark, Check, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { stripJaRubyAnnotations } from '../../../core/languages/JaRubyParser';
import type { PhrasebookEntry, SessionRecord } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { formatUiError } from '../../utils/formatUiError';
import { isRubyAstLanguage, speakSampleWithBrowserTts } from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';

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
  const pinPhrase = useAppStore((s) => s.pinPhrase);
  const [pinningDiaryKey, setPinningDiaryKey] = useState<string | null>(null);
  const [pinnedDiaryLocal, setPinnedDiaryLocal] = useState<Record<string, boolean>>({});
  const bcp47 = languageRegistry.getProfile(session.language)?.bcp47 ?? session.language;
  const useRubyStrip = isRubyAst || isRubyAstLanguage(languageRegistry, session.language);

  const isDiaryPhrasePinned = (key: string, text: string): boolean => {
    if (pinnedDiaryLocal[key]) {
      return true;
    }
    const norm = text.trim().toLowerCase();
    return phrasebook.some(
      (p) =>
        p.deletedAt == null &&
        p.language === session.language &&
        p.phrase.trim().toLowerCase() === norm,
    );
  };

  const handlePinDiaryRewrite = async (key: string, text: string, label: string) => {
    const clean = text.trim();
    if (!clean || pinningDiaryKey === key) {
      return;
    }
    setPinningDiaryKey(key);
    try {
      await pinPhrase({
        language: session.language,
        phrase: clean,
        meaningVi: label,
        contextNote: 'Daily Voice Diary',
      });
      setPinnedDiaryLocal((prev) => ({ ...prev, [key]: true }));
    } catch {
      // Non-blocking error; phrasebook remains consistent.
    } finally {
      setPinningDiaryKey((curr) => (curr === key ? null : curr));
    }
  };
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
      {session.mode === 'interpret' && session.interpretMetrics && (
        <section
          data-testid="debrief-interpret-summary"
          className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {t('components.debriefScoreCard.interpretSummaryTitle')}
            </h3>
            <div className="flex flex-wrap gap-2 text-xs text-[var(--text-secondary)]">
              <span className="tabular-nums">
                {t('components.debriefScoreCard.interpretAvgLatency', {
                  ms: session.interpretMetrics.avgLatencyMs,
                })}
              </span>
              <span>·</span>
              <span className="tabular-nums">
                {t('components.debriefScoreCard.interpretP95Latency', {
                  ms: session.interpretMetrics.p95LatencyMs,
                })}
              </span>
              <span>·</span>
              <span className="tabular-nums">
                {t('components.debriefScoreCard.interpretPeakTpm', {
                  tokens: session.interpretMetrics.peakTpmTokens,
                })}
              </span>
              <span>·</span>
              <span className="tabular-nums">
                {t('components.debriefScoreCard.interpretRollovers', {
                  count: session.interpretMetrics.rolloverCount,
                })}
              </span>
            </div>
          </div>

          {pinError && (
            <p role="alert" className="text-xs font-medium text-[var(--state-recording)]">
              {pinError}
            </p>
          )}
          {session.interpretMetrics.bilingualPairs.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              {t('components.debriefScoreCard.interpretNoPairs')}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {session.interpretMetrics.bilingualPairs.map((pair, idx) => {
                const targetPhrase =
                  pair.direction === 'to_target' ? pair.translatedText : pair.sourceText;
                const meaningVi =
                  pair.direction === 'to_target' ? pair.sourceText : pair.translatedText;
                const isPinned =
                  pinnedPairIndices.has(idx) ||
                  phrasebook.some(
                    (p) =>
                      p.deletedAt == null &&
                      p.language === session.language &&
                      p.phrase === targetPhrase,
                  );
                return (
                  <li
                    key={`${idx}-${pair.sourceText.slice(0, 16)}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs"
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className="font-medium text-[var(--text-primary)]">
                        {pair.sourceText || '—'}
                      </span>
                      <span className="text-[var(--state-ai-speaking)]">
                        {pair.translatedText || '—'}
                      </span>
                    </div>
                    {targetPhrase.trim().length > 0 && (
                      <button
                        type="button"
                        disabled={isPinned}
                        onClick={() => {
                          void onPinPair(idx, {
                            language: session.language,
                            phrase: targetPhrase,
                            meaningVi: meaningVi || targetPhrase,
                            contextNote: 'Live Interpret',
                          }).catch((err) => formatUiError(err));
                        }}
                        className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-60"
                      >
                        {isPinned
                          ? t('components.debriefScoreCard.interpretPinned')
                          : t('components.debriefScoreCard.interpretPinBtn')}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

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
                        className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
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
                    <ul className="list-disc space-y-0.5 ps-5 text-[11px] text-[var(--text-primary)]">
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
          <span className="font-semibold text-[var(--text-primary)]">Phản xạ nhanh</span>
          <span className="tabular-nums text-[var(--text-secondary)]">
            Đúng nhịp: {session.reflexMetrics.onTimeTurns}/{session.reflexMetrics.totalTurns} · TB{' '}
            {session.reflexMetrics.avgResponseLatencyMs} ms (giới hạn{' '}
            {session.reflexMetrics.turnTimeLimitSec}s)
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
              Ý chính Nghe &amp; Kể lại
            </h3>
            <span className="rounded-lg bg-[var(--tint-success-bg)] px-2.5 py-1 tabular-nums text-xs font-bold text-[var(--state-success)]">
              {evaluation.retellKeyPointsCovered.covered} /{' '}
              {evaluation.retellKeyPointsCovered.total} ý chính
            </span>
          </div>
          {evaluation.retellKeyPointsCovered.missedPointsVi.length > 0 && (
            <ul className="flex flex-col gap-1 text-xs text-[var(--state-waiting)]">
              {evaluation.retellKeyPointsCovered.missedPointsVi.map((missed, idx) => (
                <li key={idx}>• Chưa nêu đủ: {missed}</li>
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
              Kết quả từng câu Phát âm &amp; Nhịp
            </h3>
            <span className="tabular-nums text-xs font-semibold text-[var(--state-ai-speaking)]">
              {pronunciationRows.filter((r) => r.passed).length}/{pronunciationRows.length} câu đạt
            </span>
          </div>
          <ul className="flex flex-col gap-2">
            {pronunciationRows.map((row, idx) => (
              <li
                key={`${idx}-${row.promptText.slice(0, 16)}`}
                className="flex flex-col gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span lang={session.language} className="font-medium text-[var(--text-primary)]">
                    {isRubyAst ? <RubyText text={row.promptText} /> : row.promptText}
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 font-semibold ${
                      row.passed
                        ? 'bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                        : 'bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
                    }`}
                  >
                    {row.passed ? 'Đạt' : `Cần luyện (${row.attempts} lượt)`}
                  </span>
                </div>
                {row.feedbackVi && <p className="text-[var(--text-secondary)]">{row.feedbackVi}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {(evaluation?.diaryNaturalRewrite || evaluation?.diaryPlusOneRewrite) && (
        <section
          data-testid="debrief-diary-rewrites"
          className="flex flex-col gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-sm [box-shadow:var(--shadow-card)]"
        >
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {t('components.debriefScoreCard.diaryRewriteTitle')}
          </h3>
          {evaluation.diaryNaturalRewrite && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--state-ai-speaking)]">
                  {t('components.debriefScoreCard.diaryNaturalLabel')}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      speakSampleWithBrowserTts(
                        useRubyStrip
                          ? stripJaRubyAnnotations(evaluation.diaryNaturalRewrite!)
                          : evaluation.diaryNaturalRewrite!,
                        bcp47,
                      )
                    }
                    className="min-h-9 inline-flex items-center gap-1 rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                    <span>Nghe mẫu</span>
                  </button>
                  <button
                    type="button"
                    disabled={
                      isDiaryPhrasePinned('natural', evaluation.diaryNaturalRewrite) ||
                      pinningDiaryKey === 'natural'
                    }
                    onClick={() => {
                      void handlePinDiaryRewrite(
                        'natural',
                        evaluation.diaryNaturalRewrite!,
                        t('components.debriefScoreCard.diaryNaturalLabel'),
                      );
                    }}
                    className="min-h-9 inline-flex items-center gap-1 rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:border-[var(--state-success)] disabled:bg-[var(--tint-success-bg)] disabled:text-[var(--state-success)]"
                  >
                    {isDiaryPhrasePinned('natural', evaluation.diaryNaturalRewrite) ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {isDiaryPhrasePinned('natural', evaluation.diaryNaturalRewrite)
                        ? 'Đã ghim'
                        : 'Ghim'}
                    </span>
                  </button>
                </div>
              </div>
              <p lang={session.language} className="mt-1 text-[var(--text-primary)]">
                {isRubyAst ? (
                  <RubyText text={evaluation.diaryNaturalRewrite} lang={session.language} />
                ) : (
                  evaluation.diaryNaturalRewrite
                )}
              </p>
            </div>
          )}
          {evaluation.diaryPlusOneRewrite && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--state-success)]">
                  {t('components.debriefScoreCard.diaryPlusOneLabel')}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      speakSampleWithBrowserTts(
                        useRubyStrip
                          ? stripJaRubyAnnotations(evaluation.diaryPlusOneRewrite!)
                          : evaluation.diaryPlusOneRewrite!,
                        bcp47,
                      )
                    }
                    className="min-h-9 inline-flex items-center gap-1 rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                    <span>Nghe mẫu</span>
                  </button>
                  <button
                    type="button"
                    disabled={
                      isDiaryPhrasePinned('plusone', evaluation.diaryPlusOneRewrite) ||
                      pinningDiaryKey === 'plusone'
                    }
                    onClick={() => {
                      void handlePinDiaryRewrite(
                        'plusone',
                        evaluation.diaryPlusOneRewrite!,
                        t('components.debriefScoreCard.diaryPlusOneLabel'),
                      );
                    }}
                    className="min-h-9 inline-flex items-center gap-1 rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:border-[var(--state-success)] disabled:bg-[var(--tint-success-bg)] disabled:text-[var(--state-success)]"
                  >
                    {isDiaryPhrasePinned('plusone', evaluation.diaryPlusOneRewrite) ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {isDiaryPhrasePinned('plusone', evaluation.diaryPlusOneRewrite)
                        ? 'Đã ghim'
                        : 'Ghim'}
                    </span>
                  </button>
                </div>
              </div>
              <p lang={session.language} className="mt-1 text-[var(--text-primary)]">
                {isRubyAst ? (
                  <RubyText text={evaluation.diaryPlusOneRewrite} lang={session.language} />
                ) : (
                  evaluation.diaryPlusOneRewrite
                )}
              </p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
