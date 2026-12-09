import type {
  LanguageCode,
  MistakeEntry,
  SessionRecord,
  TurnRecord,
} from '../../../core/storage/types';
import type { usePinPhrase } from '../../hooks/usePinPhrase';
import type { SourceTurn } from './playback/resolveSourceTurn';

/** Everything the mistake / upgrade cards of one Debrief need, resolved once by the section. */
export interface CoachingContext {
  session: SessionRecord;
  language: LanguageCode;
  mistakes: ReadonlyArray<MistakeEntry>;
  isRubyAst: boolean;
  bcp47: string;
  languageName: string;
  pin: ReturnType<typeof usePinPhrase>;
  /** Learner turn (and clip) behind an Evaluator item, or `null` when it cannot be identified. */
  sourceFor: (turnIndex: number | undefined, utterance: string) => SourceTurn | null;
  blobFor: (turn: TurnRecord) => Blob | null;
  onLaunchRetryDrill: (
    sentences: string[],
    mistakeIds: string[],
    options?: { phonological?: boolean },
  ) => void;
}
