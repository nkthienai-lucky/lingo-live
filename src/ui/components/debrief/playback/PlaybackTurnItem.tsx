import '../../../../locales/lazy/components';
import type { LanguageCode, MistakeCategory, TurnRecord } from '../../../../core/storage/types';
import { t } from '../../../../locales';
import { getMistakeCategoryLabel } from '../../../utils/mistakeLabels';
import { RubyText } from '../../RubyText';
import { TurnPlayer } from './TurnPlayer';
import '../../../../locales/lazy/uxReview';

export interface PlaybackFeedbackChip {
  kind: 'mistake' | 'upgrade';
  category?: MistakeCategory;
}

export interface PlaybackTurnItemProps {
  sessionId: string;
  turn: TurnRecord;
  turnNumber: number;
  promptTurn: TurnRecord | null;
  language: LanguageCode;
  isRubyAst: boolean;
  phoneticsLangAttr?: string;
  storeBlob: Blob | null;
  feedback: ReadonlyArray<PlaybackFeedbackChip>;
}

function Line({
  text,
  language,
  isRubyAst,
}: {
  text: string;
  language: LanguageCode;
  isRubyAst: boolean;
}) {
  return <span lang={language}>{isRubyAst ? <RubyText text={text} lang={language} /> : text}</span>;
}

/**
 * One "AI asked -> you answered" pair of the self-playback list (`UX-DBF-21`) with feedback chips
 * (icon + text, never colour alone) and the clip player.
 */
export function PlaybackTurnItem({
  sessionId,
  turn,
  turnNumber,
  promptTurn,
  language,
  isRubyAst,
  phoneticsLangAttr,
  storeBlob,
  feedback,
}: PlaybackTurnItemProps) {
  return (
    <li
      data-testid={`playback-turn-${turnNumber}`}
      className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--accent-text)]">
          {t('components.debriefScoreCard.turnLabel', { index: turnNumber })}
        </span>
        {feedback.length > 0 && (
          <ul
            aria-label={t('uxReview.playback.feedbackChips')}
            className="flex flex-wrap items-center gap-1.5"
          >
            {feedback.map((chip, idx) => (
              <li
                key={`${chip.kind}-${idx}`}
                data-testid="playback-feedback-chip"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${
                  chip.kind === 'mistake'
                    ? 'bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
                    : 'bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                }`}
              >
                <span aria-hidden="true">{chip.kind === 'mistake' ? '!' : '↑'}</span>
                {chip.kind === 'mistake' && chip.category
                  ? t('uxReview.playback.chipMistake', {
                      category: getMistakeCategoryLabel(chip.category),
                    })
                  : t('uxReview.playback.upgradeChip')}
              </li>
            ))}
          </ul>
        )}
      </div>

      {promptTurn?.text && (
        <p className="line-clamp-2 rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-sm text-[var(--text-secondary)]">
          <span className="me-1.5 text-xs font-semibold text-[var(--state-ai-speaking)]">
            {t('uxReview.playback.aiAsked')}
          </span>
          <Line text={promptTurn.text} language={language} isRubyAst={isRubyAst} />
        </p>
      )}

      {(turn.examQuestionNum != null || turn.targetPromptText) && (
        <div className="rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-sm text-[var(--text-secondary)]">
          {turn.examQuestionNum != null && (
            <span className="me-1.5 text-xs font-semibold text-[var(--state-ai-speaking)]">
              {t('uxReview.playback.questionNumber', { index: turn.examQuestionNum })}
            </span>
          )}
          {turn.targetPromptText && (
            <Line text={turn.targetPromptText} language={language} isRubyAst={isRubyAst} />
          )}
        </div>
      )}

      <p className="text-sm text-[var(--text-primary)]">
        <span className="me-1.5 text-xs font-semibold text-[var(--accent-text)]">
          {t('uxReview.playback.youAnswered')}
        </span>
        {turn.text ? <Line text={turn.text} language={language} isRubyAst={isRubyAst} /> : '—'}
      </p>

      {turn.phonetics && (
        <p lang={phoneticsLangAttr} className="text-sm text-[var(--text-secondary)]">
          {turn.phonetics}
        </p>
      )}

      <TurnPlayer sessionId={sessionId} turn={turn} turnNumber={turnNumber} storeBlob={storeBlob} />
    </li>
  );
}
