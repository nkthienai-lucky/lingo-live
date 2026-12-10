import '../../locales/lazy/components';
import { CalendarClock, FileText, Layers } from 'lucide-react';
import { stripJaRubyAnnotations } from '../../core/languages/JaRubyParser';
import type { ExamQuestionItem, LanguageCode } from '../../core/storage/types';
import { t } from '../../locales';
import { ExamImageZoom } from './ExamImageZoom';
import { RubyText } from './RubyText';

export interface ExamVisualStimulusProps {
  examId: string;
  question: ExamQuestionItem;
  activeLanguage: LanguageCode;
  isRubyAst: boolean;
  fallbackImagePath?: string;
  /** Strict exam: invented hint frames are not part of the real test, so they are hidden. */
  strict?: boolean;
}

interface NumericChartRow {
  label: string;
  value: number;
  displayValue: string;
  note?: string;
}

function parseNumericInfoRows(
  rows: NonNullable<ExamQuestionItem['infoCard']>['rows'],
): NumericChartRow[] {
  const parsed: NumericChartRow[] = [];
  for (const row of rows) {
    const raw = (row.time ?? row.note ?? '').trim();
    const match = raw.match(/(\d+(?:\.\d+)?)/);
    if (!match) {
      return [];
    }
    const num = Number.parseFloat(match[1]!);
    if (!Number.isFinite(num) || num < 0) {
      return [];
    }
    parsed.push({
      label: row.label,
      value: num,
      displayValue: raw,
      note: row.note,
    });
  }
  return parsed;
}

function isTopikPictureSequenceQuestion(examId: string, question: ExamQuestionItem): boolean {
  const part = question.partId.toLowerCase();
  const prompt = question.promptText.toLowerCase();
  return (
    part.includes('picture_sequence') ||
    part.includes('4_panel') ||
    part.includes('4-panel') ||
    /4[-\s]?panel|picture\s*sequence|네\s*컷/i.test(prompt) ||
    (examId.toLowerCase().includes('topik') && part.includes('sequence'))
  );
}

function stripStepPrefix(text: string): string {
  return text.replace(/^(?:[①②③④]|\(?[1-4][).:]|[-•])\s*/u, '').trim();
}

function parseFourPanelScenes(
  question: ExamQuestionItem,
): Array<{ step: string; title: string; scenePrompt: string; fromSource: boolean }> {
  const bullets = (question.cueCardBullets ?? [])
    .map((b) => stripStepPrefix(b))
    .filter((b) => b.length > 0);

  let segments: string[] = bullets;
  if (segments.length === 0) {
    const rawPrompt = question.promptText.trim();
    const numberedParts = rawPrompt
      .split(/(?=(?:^|\s)(?:[①②③④]|\(?[1-4][).]))/u)
      .map((s) => stripStepPrefix(s))
      .filter((s) => s.length > 0);

    if (numberedParts.length >= 2) {
      segments = numberedParts;
    } else {
      const sentenceParts = rawPrompt
        .split(/(?<=[.!?。！？])\s+|\s*;\s*|\n+/)
        .map((s) => stripStepPrefix(s))
        .filter((s) => s.length > 0);
      segments = sentenceParts;
    }
  }

  return (['1', '2', '3', '4'] as const).map((step, idx) => {
    const parsed = segments[idx];
    return {
      step,
      title: t(`uxMode.exam.stimulus.panelTitles.${step}`),
      scenePrompt: parsed ?? t(`uxMode.exam.stimulus.panelGuides.${step}`),
      fromSource: Boolean(parsed),
    };
  });
}

/**
 * Rich visual stimulus renderer for `exam_sim`:
 * - Picture prompt (`imageAssetPath`)
 * - Numeric survey/data `infoCard` -> HTML horizontal bars (text >= 14px) + the table in a `<details>` (`TOPIK Q4/Q5`)
 * - Schedule/event `infoCard` -> structured Schedule Table Card (`TOEIC Q8-Q10`, `BJT`)
 * - 4-panel picture sequence -> 4-step Storyboard Frame (`TOPIK Q3`)
 * - `cueCardBullets` -> styled Cue Card frame (`IELTS Part 2`)
 */
export function ExamVisualStimulus({
  examId,
  question,
  activeLanguage,
  isRubyAst,
  fallbackImagePath,
  strict = false,
}: ExamVisualStimulusProps) {
  const imageSrc = question.imageAssetPath ?? fallbackImagePath;
  const infoCard = question.infoCard;
  const numericRows = infoCard ? parseNumericInfoRows(infoCard.rows) : [];
  const isNumericDataCard =
    Boolean(infoCard) &&
    numericRows.length >= 2 &&
    (question.partId.includes('data') ||
      examId.toLowerCase().includes('topik') ||
      numericRows.every((r) => r.displayValue.includes('%')));
  const isFourPanel = isTopikPictureSequenceQuestion(examId, question);
  const fourPanelScenes = isFourPanel ? parseFourPanelScenes(question) : [];
  const hasInventedPanels = fourPanelScenes.some((panel) => !panel.fromSource);
  const showStoryboard = isFourPanel && !(strict && hasInventedPanels);
  const hasCueCard =
    !isFourPanel && Boolean(question.cueCardBullets && question.cueCardBullets.length > 0);

  if (!imageSrc && !infoCard && !showStoryboard && !hasCueCard) {
    return null;
  }

  const maxNumericValue =
    numericRows.length > 0 ? Math.max(...numericRows.map((r) => r.value), 1) : 100;

  return (
    <div className="flex flex-col gap-3">
      {imageSrc && (
        <ExamImageZoom
          src={imageSrc}
          alt={question.imageAltVi ?? t('uxMode.exam.stimulus.pictureAlt', { qNum: question.qNum })}
        />
      )}

      {showStoryboard && (
        <div
          data-testid="exam-visual-storyboard"
          className={`flex flex-col gap-2 rounded-xl border bg-[var(--bg-elevated)] p-3 ${
            hasInventedPanels
              ? 'border-dashed border-[var(--border-control)]'
              : 'border-[var(--border-subtle)]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-[var(--accent-text)]">
            <Layers className="h-4 w-4" aria-hidden="true" />
            <span>{t('uxMode.exam.stimulus.storyboardTitle')}</span>
            {hasInventedPanels && (
              <span
                data-testid="exam-storyboard-fallback-note"
                className="rounded-md border border-dashed border-[var(--border-control)] px-1.5 py-0.5 text-xs font-medium text-[var(--text-secondary)]"
              >
                {t('uxMode.exam.stimulus.storyboardHint')}
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {fourPanelScenes.map((panel) => (
              <div
                key={panel.step}
                data-testid={`exam-storyboard-panel-${panel.step}`}
                className="flex flex-col gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-start"
              >
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--tint-brand-bg)] text-xs font-bold text-[var(--accent-text)]">
                    {panel.step}
                  </span>
                  <span className="text-sm font-semibold text-[var(--accent-text)]">
                    {panel.title}
                  </span>
                </div>
                <p
                  lang={panel.fromSource ? activeLanguage : undefined}
                  className={`text-base leading-relaxed ${
                    panel.fromSource ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {panel.fromSource && isRubyAst ? (
                    <RubyText text={panel.scenePrompt} lang={activeLanguage} />
                  ) : (
                    panel.scenePrompt
                  )}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {infoCard && (
        <div
          data-testid={isNumericDataCard ? 'exam-visual-data-card' : 'exam-visual-schedule-card'}
          className="flex flex-col gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3
                lang={activeLanguage}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]"
              >
                {!isNumericDataCard && (
                  <CalendarClock
                    className="h-4 w-4 shrink-0 text-[var(--accent-text)]"
                    aria-hidden="true"
                  />
                )}
                <span>
                  {isRubyAst ? (
                    <RubyText text={infoCard.title} lang={activeLanguage} />
                  ) : (
                    infoCard.title
                  )}
                </span>
              </h3>
              {infoCard.subtitle && (
                <p lang={activeLanguage} className="text-xs text-[var(--text-secondary)]">
                  {isRubyAst ? (
                    <RubyText text={infoCard.subtitle} lang={activeLanguage} />
                  ) : (
                    infoCard.subtitle
                  )}
                </p>
              )}
            </div>
          </div>

          {isNumericDataCard && (
            <ul
              data-testid="exam-visual-bar-chart"
              aria-label={t('uxMode.exam.stimulus.chartLabel', { title: infoCard.title })}
              className="flex flex-col gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
            >
              {numericRows.map((row, idx) => {
                const pct = Math.max(2, Math.round((row.value / maxNumericValue) * 100));
                const cleanLabel = row.label.includes('{')
                  ? stripJaRubyAnnotations(row.label)
                  : row.label;
                return (
                  <li
                    key={`${question.qNum}-bar-${idx}`}
                    lang={activeLanguage}
                    className="flex flex-col gap-1"
                  >
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="font-medium text-[var(--text-primary)]">{cleanLabel}</span>
                      <span className="tabular-nums font-bold text-[var(--accent-text)]">
                        {row.displayValue}
                      </span>
                    </div>
                    <div
                      aria-hidden="true"
                      className="h-3.5 w-full overflow-hidden rounded bg-[var(--bg-recessed)]"
                    >
                      <div
                        className="h-full rounded bg-[var(--accent-solid-bg)]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {isNumericDataCard ? (
            <details data-testid="exam-visual-data-table" className="text-sm">
              <summary className="min-h-11 inline-flex cursor-pointer items-center font-medium text-[var(--accent-text)] lingo-focusable">
                {t('uxMode.exam.stimulus.showTable')}
              </summary>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-start text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      <th className="py-1.5 pe-3 font-medium">
                        {isNumericDataCard
                          ? t('uxMode.exam.stimulus.dataColumn')
                          : t('components.examControlHeader.infoTimeCol')}
                      </th>
                      <th className="py-1.5 pe-3 font-medium">
                        {t('components.examControlHeader.infoLabelCol')}
                      </th>
                      <th className="py-1.5 font-medium">
                        {t('components.examControlHeader.infoNoteCol')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {infoCard.rows.map((row, idx) => (
                      <tr
                        key={`${question.qNum}-row-${idx}`}
                        className="border-b border-[var(--border-subtle)] last:border-b-0"
                      >
                        <td className="tabular-nums py-1.5 pe-3 font-semibold text-[var(--accent-text)]">
                          {row.time ? (
                            isRubyAst ? (
                              <RubyText text={row.time} lang={activeLanguage} />
                            ) : (
                              row.time
                            )
                          ) : (
                            '—'
                          )}
                        </td>
                        <td
                          lang={activeLanguage}
                          className="py-1.5 pe-3 font-medium text-[var(--text-primary)]"
                        >
                          {isRubyAst ? (
                            <RubyText text={row.label} lang={activeLanguage} />
                          ) : (
                            row.label
                          )}
                        </td>
                        <td lang={activeLanguage} className="py-1.5 text-[var(--text-secondary)]">
                          {row.note ? (
                            isRubyAst ? (
                              <RubyText text={row.note} lang={activeLanguage} />
                            ) : (
                              row.note
                            )
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-start text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                    <th className="py-1.5 pe-3 font-medium">
                      {isNumericDataCard
                        ? t('uxMode.exam.stimulus.dataColumn')
                        : t('components.examControlHeader.infoTimeCol')}
                    </th>
                    <th className="py-1.5 pe-3 font-medium">
                      {t('components.examControlHeader.infoLabelCol')}
                    </th>
                    <th className="py-1.5 font-medium">
                      {t('components.examControlHeader.infoNoteCol')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {infoCard.rows.map((row, idx) => (
                    <tr
                      key={`${question.qNum}-row-${idx}`}
                      className="border-b border-[var(--border-subtle)] last:border-b-0"
                    >
                      <td className="tabular-nums py-1.5 pe-3 font-semibold text-[var(--accent-text)]">
                        {row.time ? (
                          isRubyAst ? (
                            <RubyText text={row.time} lang={activeLanguage} />
                          ) : (
                            row.time
                          )
                        ) : (
                          '—'
                        )}
                      </td>
                      <td
                        lang={activeLanguage}
                        className="py-1.5 pe-3 font-medium text-[var(--text-primary)]"
                      >
                        {isRubyAst ? (
                          <RubyText text={row.label} lang={activeLanguage} />
                        ) : (
                          row.label
                        )}
                      </td>
                      <td lang={activeLanguage} className="py-1.5 text-[var(--text-secondary)]">
                        {row.note ? (
                          isRubyAst ? (
                            <RubyText text={row.note} lang={activeLanguage} />
                          ) : (
                            row.note
                          )
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {hasCueCard && question.cueCardBullets && (
        <div
          data-testid="exam-visual-cue-card"
          lang={activeLanguage}
          className="rounded-xl border border-[var(--accent-text)]/35 bg-[var(--tint-brand-bg)]/45 p-3"
        >
          <p className="mb-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-text)]">
            <FileText className="h-4 w-4" aria-hidden="true" />
            <span>{t('components.examControlHeader.cueCardTitle')}</span>
          </p>
          <ul className="list-disc space-y-1 ps-5 text-base leading-relaxed text-[var(--text-primary)]">
            {question.cueCardBullets.map((bullet, idx) => (
              <li key={idx}>
                {isRubyAst ? <RubyText text={bullet} lang={activeLanguage} /> : bullet}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
