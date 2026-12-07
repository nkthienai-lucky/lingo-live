import { ArrowRight, BookOpen, CheckCircle2, RefreshCw, Sparkles } from 'lucide-react';
import { findMistakeByExtractedPattern } from '../../../core/scoring/MistakeBankManager';
import type { MistakeEntry, SessionRecord } from '../../../core/storage/types';
import { t } from '../../../locales';
import { getMistakeCategoryLabel } from '../../utils/mistakeLabels';
import { RubyText } from '../RubyText';

export interface DebriefCoachingSectionProps {
  session: SessionRecord;
  mistakes: MistakeEntry[];
  isRubyAst: boolean;
  onLaunchRetryDrill: (sentences: string[], mistakeIds: string[]) => void;
}

/**
 * Post-session Coaching Section:
 * 1) 3-step Upgrade Ladder cards with Retry Drill CTAs
 * 2) Extracted Mistakes strikethrough/diff cards with 3-segment mastery meter & Retry Drill CTAs
 */
export function DebriefCoachingSection({
  session,
  mistakes,
  isRubyAst,
  onLaunchRetryDrill,
}: DebriefCoachingSectionProps) {
  if (session.mode === 'interpret') {
    return null;
  }

  const evaluation = session.evaluation;
  const upgradeLadder = evaluation?.upgradeLadder ?? [];
  const extractedMistakes = evaluation?.extractedMistakes ?? [];

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            {t('components.debriefScoreCard.upgradeLadderTitle')}
          </h3>
        </div>
        {upgradeLadder.length === 0 ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--tint-success-bg)] p-3.5 text-sm text-[var(--state-success)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('components.debriefScoreCard.noUpgradeLadder')}</span>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {upgradeLadder.map((item, idx) => {
              const normalizedSaid = item.userSaid.trim().toLowerCase();
              const matchingMistake = mistakes.find(
                (m) =>
                  m.deletedAt == null &&
                  m.status === 'open' &&
                  m.language === session.language &&
                  m.userUtterance.trim().toLowerCase() === normalizedSaid,
              );
              return (
                <li
                  key={`${idx}-${item.userSaid.slice(0, 24)}`}
                  className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-sm"
                >
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                    <div className="flex flex-col gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                      <span className="text-xs font-semibold text-[var(--text-secondary)]">
                        1. {t('components.debriefScoreCard.userSaidLabel')}
                      </span>
                      <p lang={session.language} className="text-[var(--text-primary)]">
                        {isRubyAst ? <RubyText text={item.userSaid} /> : item.userSaid}
                      </p>
                    </div>

                    <div className="flex flex-col gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--tint-ai-bg)] p-3">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--state-ai-speaking)]">
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        2.{' '}
                        {t('components.debriefScoreCard.naturalTargetLabel', {
                          band: session.targetBand,
                        })}
                      </span>
                      <p lang={session.language} className="text-[var(--text-primary)]">
                        {isRubyAst ? (
                          <RubyText text={item.naturalTargetBand} />
                        ) : (
                          item.naturalTargetBand
                        )}
                      </p>
                    </div>

                    <div className="flex flex-col gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--tint-success-bg)] p-3">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--state-success)]">
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        3. {t('components.debriefScoreCard.plusOneBandLabel')}
                      </span>
                      <p lang={session.language} className="font-medium text-[var(--text-primary)]">
                        {isRubyAst ? <RubyText text={item.plusOneBand} /> : item.plusOneBand}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--border-subtle)] pt-2.5">
                    <p className="text-xs text-[var(--text-secondary)]">
                      <strong className="font-semibold text-[var(--text-primary)]">
                        {t('components.debriefScoreCard.whyBetterLabel')}:{' '}
                      </strong>
                      {item.whyBetterVi}
                    </p>

                    <button
                      type="button"
                      data-testid={`retry-upgrade-${idx}`}
                      onClick={() =>
                        onLaunchRetryDrill(
                          [item.naturalTargetBand, item.plusOneBand],
                          matchingMistake ? [matchingMistake.id] : [],
                        )
                      }
                      className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Luyện nói lại câu này</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            {t('components.debriefScoreCard.extractedMistakesTitle')}
          </h3>
        </div>
        {extractedMistakes.length === 0 ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--tint-success-bg)] p-3.5 text-sm text-[var(--state-success)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('components.debriefScoreCard.noExtractedMistakes')}</span>
          </div>
        ) : (
          <>
            <p className="text-xs font-medium text-[var(--state-success)]">
              {t('components.debriefScoreCard.extractedMistakesNote')}
            </p>
            <ul className="flex flex-col gap-3">
              {extractedMistakes.map((mistake, idx) => {
                const matchedEntry = findMistakeByExtractedPattern(
                  mistakes,
                  session.language,
                  mistake.category,
                  mistake.patternSummary,
                );
                const resolvedCount = matchedEntry?.resolvedCount ?? 0;
                const clampedMastery = Math.max(0, Math.min(3, resolvedCount));

                return (
                  <li
                    key={`${mistake.category}-${idx}`}
                    className="flex flex-col gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-[var(--tint-wait-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--state-waiting)]">
                          {getMistakeCategoryLabel(mistake.category)}
                        </span>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {isRubyAst ? (
                            <RubyText text={mistake.patternSummary} lang={session.language} />
                          ) : (
                            mistake.patternSummary
                          )}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1" aria-hidden="true">
                          {[0, 1, 2].map((seg) => (
                            <span
                              key={seg}
                              className={`h-1.5 w-4 rounded-full ${
                                seg < clampedMastery
                                  ? 'bg-[var(--state-success)]'
                                  : 'bg-[var(--bg-recessed)]'
                              }`}
                            />
                          ))}
                        </div>
                        <span
                          data-testid={`debrief-mistake-progress-${idx}`}
                          className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 tabular-nums text-xs font-medium text-[var(--text-secondary)]"
                        >
                          Đã sửa {resolvedCount}/3 lần
                        </span>
                      </div>
                    </div>

                    <div
                      lang={session.language}
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                    >
                      <del className="text-[var(--state-recording)] decoration-[var(--state-recording)]/70">
                        {isRubyAst ? (
                          <RubyText text={mistake.userUtterance} />
                        ) : (
                          mistake.userUtterance
                        )}
                      </del>
                      <ArrowRight
                        className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]"
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-[var(--state-success)]">
                        {isRubyAst ? (
                          <RubyText text={mistake.correctedUtterance} />
                        ) : (
                          mistake.correctedUtterance
                        )}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <p className="text-xs text-[var(--text-secondary)]">
                        {mistake.explanationVi}
                      </p>
                      <button
                        type="button"
                        data-testid={`retry-mistake-${idx}`}
                        onClick={() =>
                          onLaunchRetryDrill(
                            [mistake.correctedUtterance],
                            matchedEntry ? [matchedEntry.id] : [],
                          )
                        }
                        className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Luyện nói lại câu này</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
