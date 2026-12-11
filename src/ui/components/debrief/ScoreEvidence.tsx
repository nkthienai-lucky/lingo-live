import type { SessionRecord } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { RubyText } from '../RubyText';
import { formatLanguageName, isRubyAstLanguage } from '../../utils/languageHelpers';
import { AbCompareButton } from './playback/AbCompareButton';
import { resolveSourceTurn } from './playback/resolveSourceTurn';
import { evidenceForDimension } from './scoreEvidence';
import '../../../locales/lazy/uxReview';

export interface ScoreEvidenceProps {
  session: SessionRecord;
  dimensionKey: string;
  dimensionLabel: string;
}

/**
 * "Câu của bạn liên quan đến tiêu chí này" inside "Cách tính": the learner's own quoted sentences
 * (from the extracted mistakes of the matching categories) with the same A/B listen as the coaching
 * cards. The clip is the exact turn (`turnIndex`) or hidden; nothing is guessed (`UX-DBF-19`).
 */
export function ScoreEvidence({ session, dimensionKey, dimensionLabel }: ScoreEvidenceProps) {
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const turnAudioBlobsById = useSessionStore((s) => s.turnAudioBlobsById);
  const storeTurns = useSessionStore((s) => s.turns);

  const items = evidenceForDimension(dimensionKey, session.evaluation?.extractedMistakes ?? []);
  if (items.length === 0) {
    return null;
  }
  const profile = languageRegistry.getProfile(session.language);
  const isRubyAst = isRubyAstLanguage(languageRegistry, session.language);
  const turns = session.turns.length > 0 ? session.turns : storeTurns;

  return (
    <div data-testid="score-evidence" className="flex flex-col gap-2">
      <p className="text-xs font-semibold text-[var(--text-primary)]">
        {t('uxDebrief.explain.evidenceTitle', { label: dimensionLabel })}
      </p>
      <ul className="flex flex-col gap-2">
        {items.map((mistake, idx) => {
          const source = resolveSourceTurn({
            turns,
            turnIndex: mistake.turnIndex,
            utterance: mistake.userUtterance,
            hasClip: (turn) => turn.hasAudioClip || Boolean(turnAudioBlobsById[turn.id]),
          });
          return (
            <li
              key={`${idx}-${mistake.userUtterance.slice(0, 24)}`}
              className="flex flex-col gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
            >
              <q lang={session.language} className="text-sm text-[var(--text-primary)]">
                {isRubyAst ? (
                  <RubyText text={mistake.userUtterance} lang={session.language} />
                ) : (
                  mistake.userUtterance
                )}
              </q>
              <span className="text-xs">{mistake.explanationVi}</span>
              {source && (
                <AbCompareButton
                  sessionId={session.id}
                  source={source}
                  storeBlob={turnAudioBlobsById[source.turn.id]?.blob ?? null}
                  sampleText={mistake.correctedUtterance || mistake.userUtterance}
                  bcp47={profile?.bcp47 ?? session.language}
                  languageName={profile ? formatLanguageName(profile) : session.language}
                  stripRuby={isRubyAst}
                  testId={`ab-evidence-${idx}`}
                  compact
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
