import { Award, ChevronDown } from 'lucide-react';
import type { SessionRecord } from '../../../core/storage/types';
import { t, type LocaleKey } from '../../../locales';
import { getEvaluationTrustLevel } from '../../../state/evaluationHelpers';
import { RubyText } from '../RubyText';
import { ACCORDION_CLASS, AccordionSummary } from './AccordionParts';
import { splitFirstSentence } from './useDebriefViewModel';

export { DebriefPlaybackAccordion } from './playback/DebriefPlaybackAccordion';
export type { DebriefPlaybackAccordionProps } from './playback/DebriefPlaybackAccordion';

function ratioLevelKey(ratio: number): LocaleKey {
  if (ratio >= 0.75) {
    return 'uxDebrief.criteria.levelGood';
  }
  return ratio >= 0.6 ? 'uxDebrief.criteria.levelFair' : 'uxDebrief.criteria.levelLow';
}

export interface DebriefCriteriaAccordionProps {
  session: SessionRecord;
  isRubyAst: boolean;
}

/**
 * Per-criterion scores with a text level (never colour alone, `UX-AV-05`), the rest of the audio
 * notes, and the Decision calibration folded into "Chi tiết kỹ thuật" (`UX-DBF-07`).
 */
export function DebriefCriteriaAccordion({ session, isRubyAst }: DebriefCriteriaAccordionProps) {
  const evaluation = session.evaluation;
  if (session.mode === 'interpret') {
    return null;
  }
  const trustLevel = getEvaluationTrustLevel(session);
  const isPlaceholderScore = trustLevel === 'placeholder';
  const dimensions = !isPlaceholderScore ? (evaluation?.dimensions ?? []) : [];
  const notes = evaluation?.audioPronunciationNotesVi ?? '';
  // The hero already shows the first sentence of audio notes; only the remainder belongs here.
  const notesText = trustLevel === 'audio' ? splitFirstSentence(notes).rest : notes;
  const calibration = evaluation?.decisionCalibration;

  return (
    <details data-testid="debrief-criteria-accordion" className={ACCORDION_CLASS}>
      <AccordionSummary title={t('uxDebrief.criteria.title', { count: dimensions.length })} />
      <div className="flex flex-col gap-4 pb-4">
        {isPlaceholderScore && (
          <p
            data-testid="debrief-criteria-placeholder"
            className="text-sm text-[var(--text-secondary)]"
          >
            {t('debriefTrust.criteriaPlaceholder')}
          </p>
        )}

        {dimensions.length > 0 && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {dimensions.map((dim) => {
              const ratio = dim.maxScore > 0 ? Math.min(1, dim.score / dim.maxScore) : 0;
              return (
                <div
                  key={dim.key}
                  className="flex flex-col gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[var(--text-secondary)]">{dim.labelVi}</span>
                    <span className="tabular-nums font-bold text-[var(--text-primary)]">
                      {dim.score}/{dim.maxScore}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-recessed)]">
                    <div
                      className="h-full rounded-full bg-[var(--state-ai-speaking)] transition-[width] duration-500 ease-out motion-reduce:transition-none"
                      style={{ width: `${Math.round(ratio * 100)}%` }}
                    />
                  </div>
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    {t(ratioLevelKey(ratio))}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {notesText && (
          <section className="flex flex-col gap-1.5">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {t('uxDebrief.criteria.notesTitle')}
            </h3>
            <p className="text-sm leading-relaxed text-[var(--text-primary)]">
              {isRubyAst ? <RubyText text={notesText} lang={session.language} /> : notesText}
            </p>
          </section>
        )}

        {calibration && (
          <details
            data-testid="debrief-decision-calibration"
            className="group/tech rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3 py-1 text-xs"
          >
            <summary className="lingo-focusable flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] [&::-webkit-details-marker]:hidden">
              <span className="inline-flex flex-wrap items-center gap-x-2">
                <Award className="h-4 w-4 text-[var(--state-ai-speaking)]" aria-hidden="true" />
                <span>{t('uxDebrief.tech.title')}</span>
                <span className="tabular-nums text-[var(--text-secondary)]">
                  {t('uxDebrief.tech.calibration', {
                    cefr: calibration.calibratedCefr,
                    pct: Math.round(calibration.cefrConfidence * 100),
                  })}
                </span>
              </span>
              <ChevronDown
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 transition-transform duration-150 group-open/tech:rotate-180"
              />
            </summary>
            <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] py-3">
              <span className="tabular-nums text-[11px] text-[var(--text-secondary)]">
                {t('uxDebrief.tech.forCurious')} · 0 output tokens
                {calibration.latencyMs !== undefined ? ` · ${calibration.latencyMs}ms` : ''}
              </span>
              {Object.keys(calibration.cefrProbabilities).length > 0 && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {(['A0', 'A1', 'A2', 'B1', 'B2', 'C1'] as const).map((lvl) => {
                    const pct = Math.round((calibration.cefrProbabilities[lvl] ?? 0) * 100);
                    const isCalibrated = calibration.calibratedCefr === lvl;
                    return (
                      <div
                        key={lvl}
                        className={`flex flex-col gap-1 rounded-lg border p-2 ${
                          isCalibrated
                            ? 'border-[var(--state-ai-speaking)] bg-[var(--tint-ai-bg)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                        }`}
                      >
                        <div className="flex items-center justify-between font-medium">
                          <span
                            className={
                              isCalibrated
                                ? 'font-bold text-[var(--state-ai-speaking)]'
                                : 'text-[var(--text-primary)]'
                            }
                          >
                            {lvl}
                          </span>
                          <span className="tabular-nums text-[var(--text-secondary)]">{pct}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-recessed)]">
                          <div
                            className="h-full rounded-full bg-[var(--state-ai-speaking)]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {calibration.rubricScores.length > 0 && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {calibration.rubricScores.map((rs) => (
                    <div
                      key={rs.key}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2"
                    >
                      <span className="font-medium text-[var(--text-secondary)]">{rs.labelVi}</span>
                      <span className="tabular-nums font-semibold text-[var(--text-primary)]">
                        {rs.score}/{rs.maxScore} · {Math.round(rs.confidence * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </details>
        )}
      </div>
    </details>
  );
}
