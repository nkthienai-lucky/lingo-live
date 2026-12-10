import '../../../../locales/lazy/components';
import { useEffect, useMemo, useState } from 'react';
import type { SessionRecord, TurnAudioBlob, TurnRecord } from '../../../../core/storage/types';
import { t } from '../../../../locales';
import { useSessionStore } from '../../../../state/sessionStore';
import { ACCORDION_CLASS, AccordionSummary } from '../AccordionParts';
import { stopAllPlayback } from './playbackCoordinator';
import { PlaybackTurnItem, type PlaybackFeedbackChip } from './PlaybackTurnItem';
import { findPromptTurn, resolveSourceTurn } from './resolveSourceTurn';
import '../../../../locales/lazy/uxReview';

export interface DebriefPlaybackAccordionProps {
  session: SessionRecord;
  userTurns: TurnRecord[];
  turnAudioBlobsById: Record<string, TurnAudioBlob>;
  isRubyAst: boolean;
  phoneticsLangAttr?: string;
}

/** Maps each learner turn id to the Evaluator feedback that points at it (chips, `UX-DBF-21`). */
function collectFeedback(
  session: SessionRecord,
  turns: ReadonlyArray<TurnRecord>,
): Map<string, PlaybackFeedbackChip[]> {
  const byTurn = new Map<string, PlaybackFeedbackChip[]>();
  const add = (turnId: string, chip: PlaybackFeedbackChip) => {
    byTurn.set(turnId, [...(byTurn.get(turnId) ?? []), chip]);
  };
  for (const item of session.evaluation?.extractedMistakes ?? []) {
    const hit = resolveSourceTurn({
      turns,
      turnIndex: item.turnIndex,
      utterance: item.userUtterance,
      hasClip: () => true,
    });
    if (hit) {
      add(hit.turn.id, { kind: 'mistake', category: item.category });
    }
  }
  for (const item of session.evaluation?.upgradeLadder ?? []) {
    const hit = resolveSourceTurn({
      turns,
      turnIndex: item.turnIndex,
      utterance: item.userSaid,
      hasClip: () => true,
    });
    if (hit) {
      add(hit.turn.id, { kind: 'upgrade' });
    }
  }
  return byTurn;
}

/**
 * Self-playback of the learner's turns, collapsed by default (`UX-DBF-11`): "AI asked -> you
 * answered" pairs, feedback chips on the matching turn and a "only turns with feedback" filter.
 */
export function DebriefPlaybackAccordion({
  session,
  userTurns,
  turnAudioBlobsById,
  isRubyAst,
  phoneticsLangAttr,
}: DebriefPlaybackAccordionProps) {
  const storeTurns = useSessionStore((s) => s.turns);
  const [onlyFeedback, setOnlyFeedback] = useState(false);
  const allTurns = session.turns.length > 0 ? session.turns : storeTurns;
  const feedback = useMemo(() => collectFeedback(session, allTurns), [session, allTurns]);
  const withFeedback = userTurns.filter((turn) => feedback.has(turn.id)).length;

  useEffect(() => stopAllPlayback, []);

  const visible = userTurns
    .map((turn, idx) => ({ turn, number: idx + 1 }))
    .filter(({ turn }) => !onlyFeedback || feedback.has(turn.id));

  return (
    <details data-testid="debrief-playback-accordion" className={ACCORDION_CLASS}>
      <AccordionSummary title={t('uxDebrief.playback.title', { count: userTurns.length })} />
      <div className="flex flex-col gap-3 pb-4">
        {userTurns.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            {t('components.debriefScoreCard.noUserTurns')}
          </p>
        ) : (
          <>
            {withFeedback > 0 && (
              <button
                type="button"
                data-testid="playback-feedback-filter"
                aria-pressed={onlyFeedback}
                onClick={() => setOnlyFeedback((prev) => !prev)}
                className={`lingo-press lingo-focusable min-h-11 self-start rounded-lg border px-3 text-xs font-medium ${
                  onlyFeedback
                    ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                    : 'border-[var(--border-chip)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                {t('uxReview.playback.onlyFeedback', { count: withFeedback })}
              </button>
            )}
            <ul className="flex flex-col gap-3">
              {visible.map(({ turn, number }) => (
                <PlaybackTurnItem
                  key={`${session.id}:${turn.id}`}
                  sessionId={session.id}
                  turn={turn}
                  turnNumber={number}
                  promptTurn={findPromptTurn(allTurns, turn.id)}
                  language={session.language}
                  isRubyAst={isRubyAst}
                  phoneticsLangAttr={phoneticsLangAttr}
                  storeBlob={turnAudioBlobsById[turn.id]?.blob ?? null}
                  feedback={feedback.get(turn.id) ?? []}
                />
              ))}
            </ul>
          </>
        )}
      </div>
    </details>
  );
}
