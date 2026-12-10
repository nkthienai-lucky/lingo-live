import '../../../locales/lazy/components';
import { ChevronDown } from 'lucide-react';
import type { SessionRecord } from '../../../core/storage/types';
import { t } from '../../../locales';
import type { EvaluationTrustLevel } from '../../../state/evaluationHelpers';
import { ScoreEvidence } from './ScoreEvidence';

export type ScoreWarningKind = 'partial_sample' | 'divergence' | 'penalty';

export interface ScoreWarning {
  kind: ScoreWarningKind;
  text: string;
}

/**
 * Hero warning chips by priority (`UX-DBF-08`, `SPEC-SCORE-01` §1.2): a small sample outranks a
 * calibration divergence, which outranks a penalty. The hero shows `primary`; `demoted` ones are
 * listed inside "Cách tính" so no information is lost.
 */
export function selectScoreWarnings(session: SessionRecord): {
  primary: ScoreWarning | null;
  demoted: ScoreWarning[];
} {
  const evaluation = session.evaluation;
  const all: ScoreWarning[] = [];
  if (evaluation?.partialSampleWarning === true) {
    all.push({ kind: 'partial_sample', text: t('components.debriefScoreCard.partialSampleBadge') });
  }
  const divergence = evaluation?.decisionCalibration?.calibrationDivergenceVi;
  if (divergence) {
    all.push({ kind: 'divergence', text: divergence });
  }
  if (session.examType === 'topik_speaking' && evaluation?.honorificPenaltyApplied) {
    all.push({ kind: 'penalty', text: t('components.debriefScoreCard.topikPenaltyNotice') });
  }
  return { primary: all[0] ?? null, demoted: all.slice(1) };
}

function formatMean(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function buildFormulaText(session: SessionRecord): string {
  const evaluation = session.evaluation;
  const dims = evaluation?.dimensions ?? [];
  switch (session.examType) {
    case 'ielts_speaking': {
      if (dims.length > 0) {
        const mean = dims.reduce((sum, dim) => sum + dim.score, 0) / dims.length;
        return t('uxDebrief.explain.ielts', {
          count: dims.length,
          terms: dims.map((dim) => dim.score).join(' + '),
          mean: formatMean(mean),
          band: evaluation?.overallBand ?? '',
        });
      }
      break;
    }
    case 'toeic_speaking':
      return t('uxDebrief.explain.toeic');
    case 'hskk_basic':
    case 'hskk_inter':
    case 'hskk_adv':
      return t('uxDebrief.explain.hskk');
    case 'topik_speaking':
      return t('uxDebrief.explain.topik');
    case 'bjt':
      return t('uxDebrief.explain.bjt');
    default:
      break;
  }
  return t('uxDebrief.explain.generic', { band: session.targetBand });
}

export interface ScoreExplanationProps {
  session: SessionRecord;
  trustLevel: EvaluationTrustLevel;
  demotedWarnings: ScoreWarning[];
}

/**
 * Collapsible "Cách tính" under the headline score (`UX-DBF-05`, `UX-BM-05`, `UX-AV-05`): how the
 * score is derived, which criterion is weakest, and that it is an AI estimate rather than an
 * official score. Placeholder / unscored sessions only explain why there is no score.
 */
export function ScoreExplanation({ session, trustLevel, demotedWarnings }: ScoreExplanationProps) {
  const hasScore = trustLevel === 'audio' || trustLevel === 'estimated';
  const dims = session.evaluation?.dimensions ?? [];
  const weakest = hasScore
    ? dims
        .filter((dim) => dim.maxScore > 0)
        .reduce<(typeof dims)[number] | null>(
          (min, dim) =>
            min === null || dim.score / dim.maxScore < min.score / min.maxScore ? dim : min,
          null,
        )
    : null;

  return (
    <details
      data-testid="debrief-score-explanation"
      className="group w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm"
    >
      <summary className="lingo-focusable flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-medium text-[var(--accent-text)] [&::-webkit-details-marker]:hidden">
        <span>{t('uxDebrief.explain.summary')}</span>
        <ChevronDown
          aria-hidden="true"
          className="h-4 w-4 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <div className="flex flex-col gap-2 pb-2 text-[var(--text-secondary)]">
        {hasScore ? (
          <>
            <p>{buildFormulaText(session)}</p>
            {weakest && (
              <p>
                {t('uxDebrief.explain.weakest', {
                  label: weakest.labelVi,
                  score: weakest.score,
                  max: weakest.maxScore,
                })}
              </p>
            )}
            {weakest && (
              <ScoreEvidence
                session={session}
                dimensionKey={weakest.key}
                dimensionLabel={weakest.labelVi}
              />
            )}
            <p className="font-medium text-[var(--text-primary)]">
              {t('uxDebrief.explain.disclaimer')}
            </p>
          </>
        ) : (
          <p>{t('uxDebrief.explain.noScore')}</p>
        )}
        {demotedWarnings.length > 0 && (
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {demotedWarnings.map((warning) => (
              <li key={warning.kind}>{warning.text}</li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
