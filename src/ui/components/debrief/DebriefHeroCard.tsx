import { AlertCircle, Award, Clock, Flame, Gauge, RefreshCw } from 'lucide-react';
import {
  classifyPaceAgainstBenchmark,
  getCefrPaceBenchmark,
} from '../../../core/scoring/WpmSpmCpmCalculator';
import type { SessionRecord } from '../../../core/storage/types';
import { t } from '../../../locales';
import { formatExamTypeLabel } from '../../../state/sessionHelpers';
import { formatClock } from '../../utils/formatClock';
import { formatTrainingModeLabel } from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';

export interface DebriefHeroCardProps {
  session: SessionRecord;
  isRubyAst: boolean;
  speedDisplay: string;
  canBatchRetry: boolean;
  onBatchRetry: () => void;
}

function estimateRingProgressPct(session: SessionRecord): number {
  const evaluation = session.evaluation;
  if (!evaluation) {
    return 72;
  }
  if (typeof evaluation.scaledNumericScore === 'number') {
    if (session.examType === 'toeic_speaking' || session.examType === 'topik_speaking') {
      return Math.max(12, Math.min(100, Math.round((evaluation.scaledNumericScore / 200) * 100)));
    }
    if (
      session.examType === 'hskk_basic' ||
      session.examType === 'hskk_inter' ||
      session.examType === 'hskk_adv'
    ) {
      return Math.max(12, Math.min(100, Math.round(evaluation.scaledNumericScore)));
    }
    if (session.examType === 'bjt') {
      return Math.max(12, Math.min(100, Math.round((evaluation.scaledNumericScore / 800) * 100)));
    }
  }
  const numeric = Number.parseFloat(evaluation.overallBand);
  if (Number.isFinite(numeric) && numeric > 0) {
    if (numeric <= 9) {
      return Math.max(12, Math.min(100, Math.round((numeric / 9) * 100)));
    }
    if (numeric <= 10) {
      return Math.max(12, Math.min(100, Math.round((numeric / 10) * 100)));
    }
  }
  switch (evaluation.cefrEquivalent) {
    case 'C2':
      return 96;
    case 'C1':
      return 88;
    case 'B2':
      return 78;
    case 'B1':
      return 66;
    case 'A2':
      return 52;
    case 'A1':
      return 38;
    case 'A0':
      return 22;
    default:
      return 70;
  }
}

/**
 * Celebratory Debrief hero score ring, exam calibration badges, 3-KPI strip, and batch retry CTA.
 */
export function DebriefHeroCard({
  session,
  isRubyAst,
  speedDisplay,
  canBatchRetry,
  onBatchRetry,
}: DebriefHeroCardProps) {
  const evaluation = session.evaluation;
  const isHskkExam =
    session.examType === 'hskk_basic' ||
    session.examType === 'hskk_inter' ||
    session.examType === 'hskk_adv';

  const ringPct = estimateRingProgressPct(session);
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - ringPct / 100);
  const paceBenchmark = getCefrPaceBenchmark(session.language, session.targetBand);
  const paceClass = classifyPaceAgainstBenchmark(session.speedMetric, paceBenchmark);
  const isTextFallback = session.evaluationMode === 'text_fallback';
  const fillerDisplay = isTextFallback ? '—' : session.fillerCount;
  const calibrationDivergenceVi = evaluation?.decisionCalibration?.calibrationDivergenceVi;

  return (
    <section className="flex flex-col gap-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-[var(--tint-brand-bg)] px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-[var(--accent-text)]">
              {session.language}
            </span>
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              {session.track} · {formatTrainingModeLabel(session.mode)}
            </span>
          </div>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">
            {isRubyAst ? (
              <RubyText text={session.topicTitle} lang={session.language} />
            ) : (
              session.topicTitle
            )}
          </h2>
          {canBatchRetry && (
            <div className="pt-1">
              <button
                type="button"
                onClick={onBatchRetry}
                className="min-h-11 inline-flex items-center gap-2 rounded-xl bg-[var(--accent-solid-bg)] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Luyện nói lại tất cả câu cần sửa</span>
              </button>
            </div>
          )}
        </div>

        {session.mode !== 'interpret' && (
          <div className="flex items-center gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3">
            <svg aria-hidden="true" viewBox="0 0 84 84" className="h-20 w-20 shrink-0 -rotate-90">
              <circle
                cx="42"
                cy="42"
                r={radius}
                fill="none"
                stroke="var(--bg-recessed)"
                strokeWidth="7"
              />
              <circle
                cx="42"
                cy="42"
                r={radius}
                fill="none"
                stroke="var(--state-success)"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
              />
            </svg>

            <div className="flex flex-col items-end gap-1 text-end">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {t('components.debriefScoreCard.overallBand')}
              </span>
              <div className="flex items-baseline gap-1.5">
                <Award className="h-5 w-5 text-[var(--state-success)]" aria-hidden="true" />
                <span className="tabular-nums text-2xl font-bold text-[var(--state-success)]">
                  {evaluation?.overallBand ?? session.targetBand}
                </span>
              </div>
              {session.examType === 'toeic_speaking' &&
                typeof evaluation?.scaledNumericScore === 'number' && (
                  <span className="tabular-nums text-xs font-semibold text-[var(--state-ai-speaking)]">
                    {t('components.debriefScoreCard.toeicScoreLabel', {
                      score: evaluation.scaledNumericScore,
                    })}
                  </span>
                )}
              {session.examType === 'ielts_speaking' && evaluation?.overallBand && (
                <span className="tabular-nums text-xs font-semibold text-[var(--state-ai-speaking)]">
                  {t('components.debriefScoreCard.ieltsScoreLabel', {
                    score: evaluation.overallBand,
                  })}
                </span>
              )}
              {isHskkExam && typeof evaluation?.scaledNumericScore === 'number' && (
                <span className="tabular-nums text-xs font-semibold text-[var(--state-ai-speaking)]">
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
                  <>
                    <span className="tabular-nums text-xs font-semibold text-[var(--state-ai-speaking)]">
                      {t('components.debriefScoreCard.topikScoreLabel', {
                        score: evaluation.scaledNumericScore,
                      })}
                    </span>
                    {evaluation.honorificPenaltyApplied && (
                      <span className="rounded-md border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-2 py-0.5 text-xs font-medium text-[var(--state-waiting)]">
                        {t('components.debriefScoreCard.topikPenaltyNotice')}
                      </span>
                    )}
                  </>
                )}
              {session.examType === 'bjt' && typeof evaluation?.scaledNumericScore === 'number' && (
                <span className="tabular-nums text-xs font-semibold text-[var(--state-ai-speaking)]">
                  {t('components.debriefScoreCard.bjtScoreLabel', {
                    score: evaluation.scaledNumericScore,
                  })}
                </span>
              )}
              {evaluation?.partialSampleWarning === true && (
                <span className="rounded-md border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-2 py-0.5 text-xs font-medium text-[var(--state-waiting)]">
                  {t('components.debriefScoreCard.partialSampleBadge')}
                </span>
              )}
              {evaluation?.cefrEquivalent && (
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  {t('components.debriefScoreCard.cefrLabel', { level: evaluation.cefrEquivalent })}
                </span>
              )}
              {calibrationDivergenceVi && (
                <span
                  data-testid="debrief-calibration-divergence"
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--state-waiting)]"
                >
                  <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{calibrationDivergenceVi}</span>
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--tint-success-bg)] text-[var(--state-success)]">
            <Clock className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="flex flex-col">
            <span className="text-xs text-[var(--text-secondary)]">
              {t('components.debriefScoreCard.activeSpeakingLabel')}
            </span>
            <span
              data-testid="debrief-active-speaking"
              className="tabular-nums text-base font-bold text-[var(--text-primary)]"
            >
              {formatClock(session.activeSpeakingSec)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--tint-ai-bg)] text-[var(--state-ai-speaking)]">
            <Gauge className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="flex flex-col">
            <span className="text-xs text-[var(--text-secondary)]">
              {t('components.debriefScoreCard.speedLabel')}
            </span>
            <span
              data-testid="debrief-speed-metric"
              className="tabular-nums text-base font-bold text-[var(--text-primary)]"
            >
              {speedDisplay}
            </span>
            <span
              data-testid="debrief-pace-benchmark"
              className={`mt-0.5 inline-flex w-fit rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
                paceClass === 'optimal'
                  ? 'bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                  : paceClass === 'slow'
                    ? 'bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
                    : paceClass === 'fast'
                      ? 'bg-[var(--tint-ai-bg)] text-[var(--state-ai-speaking)]'
                      : 'text-[var(--text-secondary)]'
              }`}
            >
              {paceClass === 'optimal'
                ? `Đạt chuẩn ${paceBenchmark.cefr} (${paceBenchmark.minOptimal}–${paceBenchmark.maxOptimal})`
                : paceClass === 'slow'
                  ? `Hơi chậm · Chuẩn ${paceBenchmark.cefr}: ${paceBenchmark.minOptimal}–${paceBenchmark.maxOptimal}`
                  : paceClass === 'fast'
                    ? `Nhanh · Chuẩn ${paceBenchmark.cefr}: ${paceBenchmark.minOptimal}–${paceBenchmark.maxOptimal}`
                    : `Chuẩn ${paceBenchmark.cefr}: ${paceBenchmark.minOptimal}–${paceBenchmark.maxOptimal} ${paceBenchmark.unit.toUpperCase()}`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]">
            <Flame className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="flex flex-col">
            <span className="text-xs text-[var(--text-secondary)]">
              {t('components.debriefScoreCard.fillerLabel')}
            </span>
            <span
              data-testid="debrief-filler-count"
              className="tabular-nums text-base font-bold text-[var(--text-primary)]"
            >
              {fillerDisplay}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
