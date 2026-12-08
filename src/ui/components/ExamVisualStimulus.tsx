import { CalendarClock, FileText, Layers } from 'lucide-react';
import { stripJaRubyAnnotations } from '../../core/languages/JaRubyParser';
import type { ExamQuestionItem, LanguageCode } from '../../core/storage/types';
import { t } from '../../locales';
import { RubyText } from './RubyText';

export interface ExamVisualStimulusProps {
  examId: string;
  question: ExamQuestionItem;
  activeLanguage: LanguageCode;
  isRubyAst: boolean;
  fallbackImagePath?: string;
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

const FOUR_PANEL_TITLES = [
  'Bối cảnh ban đầu',
  'Sự việc phát sinh',
  'Hành động xử lý',
  'Kết quả / Kết luận',
] as const;

const FOUR_PANEL_FALLBACK_GUIDES = [
  'Giới thiệu nhân vật, địa điểm và tình huống mở đầu.',
  'Mô tả sự cố hoặc tình huống bất ngờ xảy ra.',
  'Nêu cách nhân vật giải quyết hoặc trao đổi.',
  'Kết thúc câu chuyện và nêu kết quả cuối cùng.',
] as const;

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

  return FOUR_PANEL_TITLES.map((title, idx) => {
    const parsed = segments[idx];
    return {
      step: String(idx + 1),
      title,
      scenePrompt: parsed ?? FOUR_PANEL_FALLBACK_GUIDES[idx]!,
      fromSource: Boolean(parsed),
    };
  });
}

/**
 * Rich visual stimulus renderer for `exam_sim`:
 * - Picture prompt (`imageAssetPath`)
 * - Numeric survey/data `infoCard` -> inline SVG horizontal Bar Chart + table (`TOPIK Q4/Q5`)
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
  const hasCueCard =
    !isFourPanel && Boolean(question.cueCardBullets && question.cueCardBullets.length > 0);

  if (!imageSrc && !infoCard && !isFourPanel && !hasCueCard) {
    return null;
  }

  const maxNumericValue =
    numericRows.length > 0 ? Math.max(...numericRows.map((r) => r.value), 1) : 100;
  const chartHeight = Math.max(88, numericRows.length * 32 + 12);

  return (
    <div className="flex flex-col gap-3">
      {imageSrc && (
        <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
          <img
            src={imageSrc}
            alt={t('components.examControlHeader.pictureAlt', { qNum: question.qNum })}
            className="max-h-64 w-full object-contain"
          />
        </div>
      )}

      {isFourPanel && (
        <div
          data-testid="exam-visual-storyboard"
          className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)]">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Trình tự câu chuyện 4 bước (4-Panel Storyboard)</span>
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
                  <span className="text-xs font-semibold text-[var(--accent-text)]">
                    {panel.title}
                  </span>
                </div>
                <p
                  lang={panel.fromSource ? activeLanguage : undefined}
                  className="text-xs leading-relaxed text-[var(--text-primary)]"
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
            <svg
              role="img"
              data-testid="exam-visual-bar-chart"
              aria-label={`Biểu đồ số liệu ${infoCard.title}`}
              viewBox={`0 0 420 ${chartHeight}`}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2"
            >
              {numericRows.map((row, idx) => {
                const y = 8 + idx * 32;
                const barMaxW = 210;
                const barW = Math.max(10, Math.round((row.value / maxNumericValue) * barMaxW));
                const cleanLabel = row.label.includes('{')
                  ? stripJaRubyAnnotations(row.label)
                  : row.label;
                const shortLabel =
                  cleanLabel.length > 18 ? `${cleanLabel.slice(0, 17)}…` : cleanLabel;
                return (
                  <g key={`${question.qNum}-bar-${idx}`}>
                    <text
                      x={4}
                      y={y + 14}
                      fontSize="11"
                      fill="var(--text-primary)"
                      fontWeight="500"
                    >
                      {shortLabel}
                    </text>
                    <rect
                      x={145}
                      y={y + 2}
                      width={barMaxW}
                      height={16}
                      rx={4}
                      fill="var(--bg-recessed)"
                    />
                    <rect
                      x={145}
                      y={y + 2}
                      width={barW}
                      height={16}
                      rx={4}
                      fill="var(--accent-solid-bg)"
                    />
                    <text
                      x={364}
                      y={y + 14}
                      fontSize="11"
                      fontWeight="700"
                      fill="var(--accent-text)"
                    >
                      {row.displayValue}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  <th className="py-1.5 pe-3 font-medium">
                    {isNumericDataCard ? 'Số liệu' : t('components.examControlHeader.infoTimeCol')}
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
                      {isRubyAst ? <RubyText text={row.label} lang={activeLanguage} /> : row.label}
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
        </div>
      )}

      {hasCueCard && question.cueCardBullets && (
        <div
          data-testid="exam-visual-cue-card"
          lang={activeLanguage}
          className="rounded-xl border border-[var(--accent-text)]/35 bg-[var(--tint-brand-bg)]/45 p-3"
        >
          <p className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)]">
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('components.examControlHeader.cueCardTitle')}</span>
          </p>
          <ul className="list-disc space-y-1 ps-5 text-xs text-[var(--text-primary)]">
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
