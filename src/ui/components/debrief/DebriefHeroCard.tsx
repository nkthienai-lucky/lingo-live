import '../../../locales/lazy/components';
import { AlertCircle, Award } from 'lucide-react';
import { t } from '../../../locales';
import { formatExamTypeLabel } from '../../../state/sessionHelpers';
import type { SessionRecord } from '../../../core/storage/types';
import { modeFamilyOf } from '../../../core/scoring/modeFamily';
import { FAMILY_CLASSES } from '../../utils/familyClasses';
import { formatTrackLabel, formatTrainingModeLabel } from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';
import { DebriefHeroDetails } from './DebriefHeroDetails';
import { selectScoreWarnings } from './ScoreExplanation';
import type { DebriefConfidenceLevel, DebriefViewModel } from './useDebriefViewModel';

export interface DebriefHeroCardProps {
  session: SessionRecord;
  viewModel: DebriefViewModel;
  isRubyAst: boolean;
  speedDisplay: string;
  /** `true` while an audio re-grade runs: the old numbers stay visible but marked as updating. */
  isUpdating?: boolean;
  /**
   * Phone layout: the hero keeps only identity, score and trust. "Cách tính", speaking metrics and
   * the daily impact are then rendered by the parent as `DebriefHeroDetails` below the next action.
   */
  compact?: boolean;
}

const RING_RADIUS = 34;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const CONFIDENCE_KEY = {
  high: 'uxDebrief.hero.levelHigh',
  medium: 'uxDebrief.hero.levelMedium',
  low: 'uxDebrief.hero.levelLow',
  none: 'uxDebrief.hero.levelNone',
} as const satisfies Record<DebriefConfidenceLevel, string>;

function formatGap(gap: number): string {
  return String(Math.round(gap * 10) / 10);
}

/**
 * Debrief hero v2 (`UX-DBF-10`, `UX-DBF-43`): answers "how well did I speak" first — score with its
 * trust level, target gap, one summary sentence — and demotes KPIs and streak to compact rows.
 * No session-starting CTA lives here; the Next Best Action card owns the single primary button.
 */
export function DebriefHeroCard({
  session,
  viewModel,
  isRubyAst,
  speedDisplay,
  isUpdating = false,
  compact = false,
}: DebriefHeroCardProps) {
  const evaluation = session.evaluation;
  const { trustLevel, trustedBand, showRing, ringPct, confidence, target, summaryLine } = viewModel;
  const isHskkExam =
    session.examType === 'hskk_basic' ||
    session.examType === 'hskk_inter' ||
    session.examType === 'hskk_adv';
  const isAudioTrusted = trustLevel === 'audio';
  const hasNoRealScore = trustedBand === null;
  const warnings = selectScoreWarnings(session);
  const family = modeFamilyOf(session.mode);

  const confidenceText =
    confidence.pct !== null
      ? t('uxDebrief.hero.confidenceWithPct', {
          level: t(CONFIDENCE_KEY[confidence.level]),
          pct: confidence.pct,
        })
      : t('uxDebrief.hero.confidenceLabel', { level: t(CONFIDENCE_KEY[confidence.level]) });
  const targetText =
    target.gap === null
      ? t('uxDebrief.hero.target', { band: target.label })
      : target.gap > 0
        ? t('uxDebrief.hero.targetGap', { band: target.label, gap: formatGap(target.gap) })
        : t('uxDebrief.hero.targetReached', { band: target.label });

  return (
    <section
      data-testid="debrief-hero"
      data-family={family}
      aria-busy={isUpdating || undefined}
      className="ll-card ll-card--sticker relative flex flex-col gap-4 overflow-hidden bg-[var(--bg-surface)] p-4 pt-5 max-sm:gap-2 max-sm:p-3 max-sm:pt-4 sm:p-5 sm:pt-6"
    >
      <span
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-2 ${FAMILY_CLASSES[family].fill}`}
      />
      {isUpdating && (
        <p
          role="status"
          className="rounded-lg bg-[var(--tint-ai-bg)] px-3 py-1.5 text-xs font-medium text-[var(--accent-text)]"
        >
          {t('uxDebrief.hero.updating')}
        </p>
      )}

      <div
        className={`flex flex-col gap-4 max-sm:gap-2 ${isUpdating ? 'pointer-events-none opacity-60' : ''}`}
      >
        <div className="flex min-w-0 flex-col gap-1.5 max-sm:flex-row max-sm:items-center max-sm:gap-2">
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <span className="rounded-md bg-[var(--tint-brand-bg)] px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-[var(--accent-text)]">
              {session.language}
            </span>
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)] max-sm:sr-only">
              {formatTrackLabel(session.track)} · {formatTrainingModeLabel(session.mode)}
            </span>
          </div>
          <h2 className="ll-display text-xl font-extrabold text-[var(--text-primary)] max-sm:min-w-0 max-sm:truncate max-sm:text-base">
            {isRubyAst ? (
              <RubyText text={session.topicTitle} lang={session.language} />
            ) : (
              session.topicTitle
            )}
          </h2>
        </div>

        {session.mode !== 'interpret' && (
          <div className="flex flex-col gap-3 max-sm:gap-2">
            <div
              className={`flex flex-col gap-3 ${
                isAudioTrusted
                  ? 'max-sm:flex-row max-sm:items-center max-sm:gap-3'
                  : 'max-sm:gap-1.5'
              }`}
            >
              <div className="flex min-w-0 shrink-0 items-center gap-4">
                {showRing && ringPct !== null && (
                  <svg
                    data-testid="debrief-score-ring"
                    aria-hidden="true"
                    viewBox="0 0 84 84"
                    className="h-16 w-16 shrink-0 -rotate-90 max-sm:hidden sm:h-20 sm:w-20"
                  >
                    <circle
                      cx="42"
                      cy="42"
                      r={RING_RADIUS}
                      fill="none"
                      stroke="var(--bg-recessed)"
                      strokeWidth="7"
                    />
                    <circle
                      cx="42"
                      cy="42"
                      r={RING_RADIUS}
                      fill="none"
                      stroke="var(--accent-text)"
                      strokeWidth="7"
                      strokeLinecap="round"
                      strokeDasharray={RING_CIRCUMFERENCE}
                      strokeDashoffset={RING_CIRCUMFERENCE * (1 - ringPct / 100)}
                    />
                  </svg>
                )}

                <div
                  data-testid="debrief-hero-score"
                  data-trust={trustLevel}
                  className={`flex min-w-0 flex-col gap-1 ${isAudioTrusted ? 'max-sm:max-w-[6.5rem]' : ''}`}
                >
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    {isAudioTrusted
                      ? t('components.debriefScoreCard.overallBand')
                      : trustLevel === 'unscored'
                        ? t('debriefTrust.unscoredTitle')
                        : t('debriefTrust.estimatedTitle')}
                  </span>
                  <div className="flex items-baseline gap-1.5">
                    {isAudioTrusted ? (
                      <Award className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
                    ) : (
                      trustLevel === 'estimated' && (
                        <span className="rounded-md border border-[var(--border-chip)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-2xs font-semibold text-[var(--text-secondary)]">
                          {t('debriefTrust.estimatedBadge')}
                        </span>
                      )
                    )}
                    <span className="tabular-nums text-3xl font-bold text-[var(--text-primary)]">
                      {trustedBand ?? '—'}
                    </span>
                  </div>
                  {!isAudioTrusted && (
                    <span className="text-xs text-[var(--text-secondary)]">
                      {trustLevel === 'estimated'
                        ? t('debriefTrust.estimatedDesc')
                        : trustLevel === 'unscored'
                          ? t('debriefTrust.unscoredDesc')
                          : t('debriefTrust.placeholderDesc')}
                    </span>
                  )}
                </div>
              </div>

              {!hasNoRealScore && (
                <div
                  className={`flex min-w-0 flex-col gap-1 text-xs ${
                    isAudioTrusted
                      ? ''
                      : 'max-sm:flex-row max-sm:flex-wrap max-sm:gap-x-3 max-sm:gap-y-0.5'
                  }`}
                >
                  <span className="font-medium text-[var(--text-secondary)]">{targetText}</span>
                  <span data-testid="debrief-confidence" className="text-[var(--text-secondary)]">
                    {confidenceText}
                  </span>
                  {session.examType === 'toeic_speaking' &&
                    typeof evaluation?.scaledNumericScore === 'number' && (
                      <span className="tabular-nums font-semibold text-[var(--state-ai-speaking)]">
                        {t('components.debriefScoreCard.toeicScoreLabel', {
                          score: evaluation.scaledNumericScore,
                        })}
                      </span>
                    )}
                  {session.examType === 'ielts_speaking' && evaluation?.overallBand && (
                    <span className="tabular-nums font-semibold text-[var(--state-ai-speaking)]">
                      {t('components.debriefScoreCard.ieltsScoreLabel', {
                        score: evaluation.overallBand,
                      })}
                    </span>
                  )}
                  {isHskkExam && typeof evaluation?.scaledNumericScore === 'number' && (
                    <span className="tabular-nums font-semibold text-[var(--state-ai-speaking)]">
                      {t('components.debriefScoreCard.hskkScoreLabel', {
                        label: formatExamTypeLabel(session.examType),
                        score: evaluation.scaledNumericScore,
                      })}{' '}
                      ·{' '}
                      {evaluation.scaledNumericScore >= 60
                        ? t('components.debriefScoreCard.hskkPassed')
                        : t('components.debriefScoreCard.hskkFailed')}
                    </span>
                  )}
                  {session.examType === 'topik_speaking' &&
                    typeof evaluation?.scaledNumericScore === 'number' && (
                      <span className="tabular-nums font-semibold text-[var(--state-ai-speaking)]">
                        {t('components.debriefScoreCard.topikScoreLabel', {
                          score: evaluation.scaledNumericScore,
                        })}
                      </span>
                    )}
                  {session.examType === 'bjt' &&
                    typeof evaluation?.scaledNumericScore === 'number' && (
                      <span className="tabular-nums font-semibold text-[var(--state-ai-speaking)]">
                        {t('components.debriefScoreCard.bjtScoreLabel', {
                          score: evaluation.scaledNumericScore,
                        })}
                      </span>
                    )}
                  {evaluation?.cefrEquivalent && (
                    <span className="font-medium text-[var(--text-secondary)]">
                      {t('components.debriefScoreCard.cefrLabel', {
                        level: evaluation.cefrEquivalent,
                      })}
                    </span>
                  )}
                </div>
              )}
            </div>

            {warnings.primary && (
              <span
                data-testid="debrief-warning-chip"
                className="inline-flex w-fit max-w-full items-center gap-1 rounded-md border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-2 py-0.5 text-xs font-medium text-[var(--state-waiting)]"
              >
                {warnings.primary.kind === 'divergence' && (
                  <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                )}
                <span
                  data-testid={
                    warnings.primary.kind === 'divergence'
                      ? 'debrief-calibration-divergence'
                      : undefined
                  }
                >
                  {warnings.primary.text}
                </span>
              </span>
            )}

            {summaryLine && !compact && (
              <p
                data-testid="debrief-summary-line"
                className="text-sm text-[var(--text-primary)] max-sm:line-clamp-2"
                lang={isRubyAst ? session.language : undefined}
              >
                {summaryLine}
              </p>
            )}
          </div>
        )}

        {!compact && (
          <DebriefHeroDetails
            session={session}
            viewModel={viewModel}
            speedDisplay={speedDisplay}
            isUpdating={isUpdating}
          />
        )}
      </div>
    </section>
  );
}
