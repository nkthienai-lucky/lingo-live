import type {
  LanguageCode,
  MistakeCategory,
  SessionRecord,
  TrackId,
  TrainingMode,
} from '../storage/types';
import type { DailyPlanItem, DailySpeakingPlan } from './DailySpeakingPlanner';
import { isPhonologicalMistakeCategory } from './MistakeBankManager';
import type { WeaknessAxisId } from './WeaknessRadarCalc';

/** Retry Drill size bounds (`UX-DBF-23`): the evaluator only gets 3-5 short clips per drill. */
export const NBA_MIN_DRILL_SENTENCES = 3;
export const NBA_MAX_DRILL_SENTENCES = 5;

export type NextBestActionKind =
  | 'regrade_audio'
  | 'check_mic'
  | 'retry_drill'
  | 'review_due'
  | 'replay_twist'
  | 'practice_weakest'
  | 'plan_primary'
  | 'rest';

/** Parameters needed to start the drill session for a `retry_drill` action. */
export interface NextBestActionLaunch {
  mode: TrainingMode;
  language: LanguageCode;
  track: TrackId;
  targetBand: string;
  targetSentences: string[];
  targetMistakeIds: string[];
}

export interface NextBestAction {
  kind: NextBestActionKind;
  /** Rough duration shown next to the CTA, `null` when it has no fixed length. */
  estMinutes: number | null;
  /** Number of sentences (`retry_drill`) or due mistakes (`review_due`). */
  count?: number;
  /** Minutes still needed to reach today's goal (`replay_twist`). */
  minutesLeft?: number;
  axis?: WeaknessAxisId;
  launch?: NextBestActionLaunch;
  /** Daily-plan item the CTA launches (`review_due`, `practice_weakest`, `plan_primary`). */
  planItem?: DailyPlanItem;
}

export interface NextBestActionPlan {
  primary: NextBestAction;
  /** At most 2 alternatives, never repeating the primary kind. */
  secondary: NextBestAction[];
  goalReached: boolean;
}

export interface NextBestActionMistake {
  category: MistakeCategory;
  /** Corrected sentence the learner should practise. */
  sentence: string;
  /** Mistake Bank `occurrences` (use 1 for a brand-new mistake). */
  occurrences: number;
  mistakeId?: string;
}

export interface NextBestActionInput {
  session: Pick<SessionRecord, 'language' | 'track' | 'targetBand' | 'mode'>;
  trustLevel: 'audio' | 'estimated' | 'placeholder' | 'unscored';
  evaluationMode?: SessionRecord['evaluationMode'];
  emptySession: boolean;
  /** `true` while the WAV clips can still be re-sent to the evaluator (`BR-17`). */
  hasWav: boolean;
  /** `false` for modes with no replay (Live Interpret) or when no key / secure context. */
  canReplay: boolean;
  /** Mistakes extracted from the audio evaluation of this session. */
  sessionMistakes: ReadonlyArray<NextBestActionMistake>;
  /** Upgrade-ladder sentences used to pad a short drill up to the minimum. */
  extraSentences: ReadonlyArray<string>;
  dailyPlan: Pick<
    DailySpeakingPlan,
    'primary' | 'quickDrills' | 'dueMistakesCount' | 'weakestAxis'
  > | null;
  todayMinutes: number;
  goalMinutes: number;
}

function estimateDrillMinutes(sentenceCount: number): number {
  return Math.max(2, Math.ceil(sentenceCount * 0.8));
}

function buildRetryDrill(input: NextBestActionInput): NextBestAction | null {
  if (input.trustLevel !== 'audio' || input.sessionMistakes.length === 0) {
    return null;
  }
  const ranked = input.sessionMistakes
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      if (b.item.occurrences !== a.item.occurrences) {
        return b.item.occurrences - a.item.occurrences;
      }
      const phonoA = isPhonologicalMistakeCategory(a.item.category) ? 1 : 0;
      const phonoB = isPhonologicalMistakeCategory(b.item.category) ? 1 : 0;
      return phonoB - phonoA || a.index - b.index;
    })
    .map(({ item }) => item);

  const sentences: string[] = [];
  const mistakeIds: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string, mistakeId?: string): void => {
    const sentence = raw.trim();
    if (!sentence || seen.has(sentence)) {
      return;
    }
    seen.add(sentence);
    sentences.push(sentence);
    if (mistakeId && !mistakeIds.includes(mistakeId)) {
      mistakeIds.push(mistakeId);
    }
  };
  for (const item of ranked) {
    if (sentences.length >= NBA_MAX_DRILL_SENTENCES) {
      break;
    }
    push(item.sentence, item.mistakeId);
  }
  for (const extra of input.extraSentences) {
    if (sentences.length >= NBA_MIN_DRILL_SENTENCES) {
      break;
    }
    push(extra);
  }
  if (sentences.length === 0) {
    return null;
  }
  return {
    kind: 'retry_drill',
    estMinutes: estimateDrillMinutes(sentences.length),
    count: sentences.length,
    launch: {
      mode: 'pronunciation',
      language: input.session.language,
      track: input.session.track,
      targetBand: input.session.targetBand,
      targetSentences: sentences,
      targetMistakeIds: mistakeIds,
    },
  };
}

/**
 * Chooses the single best next step after a session (`UX-DBF-13`, audit 05 section 4.3): audio
 * re-grade -> mic check -> Retry Drill -> due SRS mistakes -> daily-goal replay -> weakest skill ->
 * Study Path -> rest. Pure and UI-free; the UI maps `kind` to copy and the launch to a session.
 */
export function planNextBestAction(input: NextBestActionInput): NextBestActionPlan {
  const plan = input.dailyPlan;
  const goalReached = input.todayMinutes >= input.goalMinutes;
  const candidates: NextBestAction[] = [];
  const replayAction: NextBestAction | null = input.canReplay
    ? {
        kind: 'replay_twist',
        estMinutes: null,
        minutesLeft: Math.max(1, Math.ceil(input.goalMinutes - input.todayMinutes)),
      }
    : null;

  if (input.evaluationMode === 'text_fallback' && input.hasWav) {
    candidates.push({ kind: 'regrade_audio', estMinutes: null });
  }
  if (input.emptySession) {
    candidates.push({ kind: 'check_mic', estMinutes: null });
    if (replayAction) {
      candidates.push(replayAction);
    }
  }
  const drill = buildRetryDrill(input);
  if (drill) {
    candidates.push(drill);
  }
  if (plan && plan.dueMistakesCount > 0) {
    const planItem = plan.quickDrills.find((item) => item.kind === 'mistake_drill');
    candidates.push({
      kind: 'review_due',
      estMinutes: 3,
      count: plan.dueMistakesCount,
      ...(planItem ? { planItem } : {}),
    });
  }
  if (replayAction && !goalReached) {
    candidates.push(replayAction);
  }
  if (plan && plan.weakestAxis) {
    // The drill is dropped from `quickDrills` when the axis scores >= 75% or the list is capped, and
    // `upgrade-transfer` is also a `weakness_drill`: only the item for this very axis can launch.
    const planItem = plan.quickDrills.find(
      (item) =>
        item.kind === 'weakness_drill' && item.id === `plan-drill-weakness-${plan.weakestAxis}`,
    );
    if (planItem) {
      candidates.push({
        kind: 'practice_weakest',
        estMinutes: 3,
        axis: plan.weakestAxis,
        planItem,
      });
    }
  }
  if (plan?.primary) {
    candidates.push({ kind: 'plan_primary', estMinutes: null, planItem: plan.primary });
  }
  if (replayAction && goalReached && input.evaluationMode === 'text_fallback') {
    // Text-only estimate: replaying stays a natural alternative even when the goal is met.
    candidates.push(replayAction);
  }

  const unique: NextBestAction[] = [];
  for (const candidate of candidates) {
    if (!unique.some((existing) => existing.kind === candidate.kind)) {
      unique.push(candidate);
    }
  }
  if (unique.length === 0) {
    return { primary: { kind: 'rest', estMinutes: null }, secondary: [], goalReached };
  }
  const [primary, ...rest] = unique;
  return { primary: primary!, secondary: rest.slice(0, 2), goalReached };
}
