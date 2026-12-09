import type { TurnRecord } from '../../../../core/storage/types';

/** Minimum similarity for the fuzzy fallback; below it the A/B button is hidden (`UX-DBF-19`). */
export const FUZZY_MATCH_THRESHOLD = 0.6;
/** A `turnIndex` is only trusted when the turn text is at least this similar to the quoted text. */
const TURN_INDEX_SANITY_THRESHOLD = 0.3;
/** A quoted fragment this long (letters only) that sits inside a turn counts as an exact hit. */
const MIN_CONTAINMENT_CHARS = 6;

export interface SourceTurn {
  turn: TurnRecord;
  /** 1-based position among the learner's turns ("Lượt #3 của bạn"). */
  userTurnNumber: number;
  /** 1-based position in the full transcript (the `[n]` the Evaluator saw). */
  transcriptIndex: number;
  /** The AI turn right before it, when there is one ("AI hỏi → Bạn trả lời"). */
  promptTurn: TurnRecord | null;
  how: 'turnIndex' | 'fuzzy';
}

export interface ResolveSourceTurnInput {
  turns: ReadonlyArray<TurnRecord>;
  /** 1-based transcript index from the Evaluator; absent on old records. */
  turnIndex?: number | undefined;
  /** Quoted learner text (`userUtterance` / `userSaid`). */
  utterance: string;
  /** Whether a WAV clip exists for a turn (store map or `hasAudioClip`). */
  hasClip: (turn: TurnRecord) => boolean;
}

/** Lower-cases, drops `{kanji|kana}` readings, punctuation and spacing so ja/zh/ko compare too. */
export function normalizeForMatch(text: string): string {
  return text
    .replace(/\{([^|{}]+)\|[^|{}]*\}/g, '$1')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

function bigrams(value: string): Map<string, number> {
  const grams = new Map<string, number>();
  const size = value.length < 2 ? 1 : 2;
  for (let i = 0; i + size <= value.length; i += 1) {
    const gram = value.slice(i, i + size);
    grams.set(gram, (grams.get(gram) ?? 0) + 1);
  }
  return grams;
}

function gramCount(value: string): number {
  return value.length < 2 ? value.length : value.length - 1;
}

/** 0..1 similarity (Dice on character bigrams; a long fragment contained in a turn scores 1). */
export function textSimilarity(a: string, b: string): number {
  const na = normalizeForMatch(a);
  const nb = normalizeForMatch(b);
  if (!na || !nb) {
    return 0;
  }
  if (na === nb) {
    return 1;
  }
  const [short, long] = na.length <= nb.length ? [na, nb] : [nb, na];
  if (short.length >= MIN_CONTAINMENT_CHARS && long.includes(short)) {
    return 1;
  }
  const ga = bigrams(na);
  const gb = bigrams(nb);
  let overlap = 0;
  for (const [gram, count] of ga) {
    overlap += Math.min(count, gb.get(gram) ?? 0);
  }
  return (2 * overlap) / (gramCount(na) + gramCount(nb));
}

function describe(
  turns: ReadonlyArray<TurnRecord>,
  index: number,
  how: SourceTurn['how'],
): SourceTurn {
  const turn = turns[index]!;
  let userTurnNumber = 0;
  for (let i = 0; i <= index; i += 1) {
    if (turns[i]!.speaker === 'user') {
      userTurnNumber += 1;
    }
  }
  let promptTurn: TurnRecord | null = null;
  for (let i = index - 1; i >= 0; i -= 1) {
    const prev = turns[i]!;
    if (prev.speaker === 'ai') {
      promptTurn = prev;
      break;
    }
    if (prev.speaker === 'user') {
      break;
    }
  }
  return { turn, userTurnNumber, transcriptIndex: index + 1, promptTurn, how };
}

/**
 * Finds the learner turn an Evaluator item came from (`UX-DBF-19`): trusts a sane `turnIndex`,
 * otherwise falls back to a thresholded fuzzy match. Returns `null` (hide A/B) when the turn has no
 * clip, the match is weak, or two turns match equally well. It never guesses the last turn.
 */
export function resolveSourceTurn(input: ResolveSourceTurnInput): SourceTurn | null {
  const { turns, turnIndex, utterance, hasClip } = input;
  if (!utterance.trim()) {
    return null;
  }

  if (turnIndex != null && Number.isInteger(turnIndex) && turnIndex >= 1) {
    const candidate = turns[turnIndex - 1];
    if (
      candidate &&
      candidate.speaker === 'user' &&
      textSimilarity(candidate.text, utterance) >= TURN_INDEX_SANITY_THRESHOLD
    ) {
      return hasClip(candidate) ? describe(turns, turnIndex - 1, 'turnIndex') : null;
    }
  }

  let bestIndex = -1;
  let bestScore = 0;
  let tied = false;
  turns.forEach((turn, idx) => {
    if (turn.speaker !== 'user' || !hasClip(turn)) {
      return;
    }
    const score = textSimilarity(turn.text, utterance);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = idx;
      tied = false;
    } else if (score === bestScore && score > 0) {
      tied = true;
    }
  });
  if (bestIndex < 0 || bestScore < FUZZY_MATCH_THRESHOLD || tied) {
    return null;
  }
  return describe(turns, bestIndex, 'fuzzy');
}

/** The AI turn right before the learner turn `turnId` ("AI hỏi → Bạn trả lời"), if any. */
export function findPromptTurn(
  turns: ReadonlyArray<TurnRecord>,
  turnId: string,
): TurnRecord | null {
  const index = turns.findIndex((turn) => turn.id === turnId);
  return index < 0 ? null : describe(turns, index, 'turnIndex').promptTurn;
}
