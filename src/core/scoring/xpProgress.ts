/**
 * Pure XP & speaking-journey engine (`WP-1.5c`, spec `SPEC-UX-VIS-01` §5.5).
 *
 * Effort XP per session (speaking time and completion, each with a per-day/per-language cap; one-time
 * mistake-fix bonus) feeds a per-language journey of CEFR stages split into 100-XP steps.
 * No I/O, no store access, no clock reads: callers pass `now` where it matters. Kept out of the
 * entry bundle — load it with a dynamic `import()` (or statically from an already-lazy chunk).
 */
import { mapBandToCefrFloor } from '../languages/bandCefrFloor';
import { mapCefrToTargetBand } from '../languages/LanguageRegistry';
import { mergeJourneyAnchors, type JourneyAnchorMap } from '../storage/settingsSync';
import type {
  AppSettings,
  CefrLevel,
  JourneyAnchor,
  LanguageCode,
  SessionRecord,
  SessionXpAward,
  TrainingMode,
} from '../storage/types';
import { toLocalDateKey } from './SpeakingStreakCalculator';
import { getEvaluationTrustLevel } from '../../state/evaluationHelpers';

export const XP_RULES_VERSION = 1;
export const SPEAKING_XP_PER_10_SEC = 1;
/** Per local day, per language. */
export const SPEAKING_XP_DAILY_CAP = 120;
export const MIN_SESSION_COMPLETION_SEC = 60;
export const COMPLETION_XP_PER_MIN = 2;
/** Per session. */
export const COMPLETION_XP_MAX = 20;
/**
 * Per local day, per language (on top of the per-session cap). Together with the speaking daily
 * cap this guarantees one long session never earns less than the same time split into short ones.
 */
export const COMPLETION_XP_DAILY_CAP = 20;
export const MISTAKE_RESOLVED_XP = 25;
export const STEP_XP = 100;
/** Modes not listed use multiplier 1. A multiplier of 0 also withholds completion XP. */
export const MODE_XP_MULTIPLIER: Partial<Record<TrainingMode, number>> = {
  shadowing: 0.5,
  pronunciation: 0.5,
  interpret: 0.5,
  placement: 0,
};
export const JOURNEY_STAGES: ReadonlyArray<{
  cefr: CefrLevel;
  nameKey: string;
  checkpointXp: number | null;
}> = [
  { cefr: 'A0', nameKey: 'uxJourney.stage.a0', checkpointXp: 150 },
  { cefr: 'A1', nameKey: 'uxJourney.stage.a1', checkpointXp: 300 },
  { cefr: 'A2', nameKey: 'uxJourney.stage.a2', checkpointXp: 600 },
  { cefr: 'B1', nameKey: 'uxJourney.stage.b1', checkpointXp: 1100 },
  { cefr: 'B2', nameKey: 'uxJourney.stage.b2', checkpointXp: 1900 },
  { cefr: 'C1', nameKey: 'uxJourney.stage.c1', checkpointXp: 3000 },
  { cefr: 'C2', nameKey: 'uxJourney.stage.c2', checkpointXp: null },
];

/** Mistake-fix confirmations required before the one-time bonus is paid. */
const CONFIRMATIONS_FOR_FIX = 3;

/** Running per-language history state used while replaying sessions in chronological order. */
interface XpLedger {
  speakingByDay: Map<string, number>;
  completionByDay: Map<string, number>;
  confirmationsByMistake: Map<string, number>;
}

function isLive(session: SessionRecord): boolean {
  return !session.deletedAt;
}

function dayKeyOf(session: SessionRecord): string {
  return toLocalDateKey(session.endedAt ?? session.createdAt);
}

function safeSeconds(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** Total chronological order: `createdAt`, then `id` (deterministic on `createdAt` ties). */
function compareChronological(a: SessionRecord, b: SessionRecord): number {
  return a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function byCreatedAt(sessions: ReadonlyArray<SessionRecord>): SessionRecord[] {
  return [...sessions].sort(compareChronological);
}

function totalOf(award: SessionXpAward): number {
  return award.speaking + award.completion + award.mistakes;
}

/**
 * IDs this session confirms as fixed: (`decisionCalibration?.resolvedMistakeIdsConfirmed` ??
 * `evaluation.resolvedMistakeIds` ?? []) ∩ `injectedMistakeIds`, minus every
 * `pronunciationMetrics.sentences[].avoidedMistakeIds`; mode `'pronunciation'` → [].
 */
export function confirmedMistakeIds(session: SessionRecord): string[] {
  if (session.mode === 'pronunciation') {
    return [];
  }
  const evaluation = session.evaluation;
  const confirmed =
    evaluation?.decisionCalibration?.resolvedMistakeIdsConfirmed ??
    evaluation?.resolvedMistakeIds ??
    [];
  const injected = new Set(session.injectedMistakeIds ?? []);
  const avoided = new Set(
    (session.pronunciationMetrics?.sentences ?? []).flatMap((s) => s.avoidedMistakeIds ?? []),
  );
  return [...new Set(confirmed)].filter((id) => injected.has(id) && !avoided.has(id));
}

/** Scored by the Evaluator (audio, or text-only / Decision-calibrated estimate), not a placeholder. */
function hasRealScore(session: SessionRecord): boolean {
  const trust = getEvaluationTrustLevel(session);
  return trust === 'audio' || trust === 'estimated';
}

function computeAwardWithLedger(session: SessionRecord, ledger: XpLedger): SessionXpAward {
  const seconds = safeSeconds(session.activeSpeakingSec);
  const multiplier = MODE_XP_MULTIPLIER[session.mode] ?? 1;

  const rawSpeaking = Math.floor((seconds / 10) * SPEAKING_XP_PER_10_SEC * multiplier);
  const day = dayKeyOf(session);
  const usedToday = ledger.speakingByDay.get(day) ?? 0;
  const speaking = Math.max(0, Math.min(rawSpeaking, SPEAKING_XP_DAILY_CAP - usedToday));

  // Exam completion needs a real scoring result: the runner always stores an evaluation, but the
  // local text fallback is a placeholder (band = target band), not a score (`BR-36`).
  const examComplete =
    session.mode !== 'exam_sim' ||
    ((session.examPartFilter ?? 'all') === 'all' && hasRealScore(session));
  const completionToday = ledger.completionByDay.get(day) ?? 0;
  const completion =
    multiplier > 0 && examComplete && seconds >= MIN_SESSION_COMPLETION_SEC
      ? Math.max(
          0,
          Math.min(
            Math.floor((seconds * COMPLETION_XP_PER_MIN) / 60),
            COMPLETION_XP_MAX,
            COMPLETION_XP_DAILY_CAP - completionToday,
          ),
        )
      : 0;

  const fixed = confirmedMistakeIds(session).filter(
    (id) => (ledger.confirmationsByMistake.get(id) ?? 0) + 1 === CONFIRMATIONS_FOR_FIX,
  );
  const mistakes = fixed.length * MISTAKE_RESOLVED_XP;

  return { speaking, completion, mistakes, rulesVersion: XP_RULES_VERSION };
}

function recordInLedger(ledger: XpLedger, session: SessionRecord, award: SessionXpAward): void {
  const day = dayKeyOf(session);
  ledger.speakingByDay.set(day, (ledger.speakingByDay.get(day) ?? 0) + award.speaking);
  ledger.completionByDay.set(day, (ledger.completionByDay.get(day) ?? 0) + award.completion);
  for (const id of confirmedMistakeIds(session)) {
    ledger.confirmationsByMistake.set(id, (ledger.confirmationsByMistake.get(id) ?? 0) + 1);
  }
}

/** Replays already-filtered, chronologically sorted sessions; persisted `xpAwarded` wins. */
function replay(sorted: ReadonlyArray<SessionRecord>): {
  awards: Map<string, SessionXpAward>;
  ledger: XpLedger;
} {
  const ledger: XpLedger = {
    speakingByDay: new Map(),
    completionByDay: new Map(),
    confirmationsByMistake: new Map(),
  };
  const awards = new Map<string, SessionXpAward>();
  for (const session of sorted) {
    const award = session.xpAwarded ?? computeAwardWithLedger(session, ledger);
    awards.set(session.id, award);
    recordInLedger(ledger, session, award);
  }
  return { awards, ledger };
}

/**
 * XP for one session given the sessions before it (any language; filtered here to the same
 * language, not deleted, and strictly earlier by (`createdAt`, `id`)). Speaking XP (≤ 120) and
 * completion XP (≤ 20 per session) are each reduced by what the same language already earned that
 * local day (daily caps `SPEAKING_XP_DAILY_CAP` / `COMPLETION_XP_DAILY_CAP`); a mistake earns +25
 * when this session's confirmation is its 3rd across priorSessions + this session.
 */
export function computeSessionXpAward(
  session: SessionRecord,
  priorSessions: ReadonlyArray<SessionRecord>,
): SessionXpAward {
  const priors = priorSessions.filter(
    (prior) =>
      prior.language === session.language &&
      isLive(prior) &&
      compareChronological(prior, session) < 0,
  );
  const { ledger } = replay(byCreatedAt(priors));
  return computeAwardWithLedger(session, ledger);
}

/**
 * XP per session of one language (deleted sessions skipped): persisted `xpAwarded` when present,
 * otherwise rebuilt with the current rules in (`createdAt`, `id`) order.
 */
export function resolveSessionXp(
  sessions: ReadonlyArray<SessionRecord>,
  language: LanguageCode,
): Map<string, SessionXpAward> {
  const own = sessions.filter((session) => session.language === language && isLive(session));
  return replay(byCreatedAt(own)).awards;
}

/**
 * Unverified (`self`) anchor: CEFR floor of the latest session's `targetBand` in that language,
 * else of `fallbackBand` (the selected situation's band), else `A0`; custom languages map to `A0`.
 * `anchoredAt` is the first session's `createdAt`, or `now` with no sessions.
 */
export function deriveSelfAnchor(
  language: LanguageCode,
  sessions: ReadonlyArray<SessionRecord>,
  fallbackBand: string | undefined,
  now: number,
): JourneyAnchor {
  const own = byCreatedAt(
    sessions.filter((session) => session.language === language && isLive(session)),
  );
  const latestBand = [...own].reverse().find((session) => session.targetBand?.trim())?.targetBand;
  const band = latestBand ?? (fallbackBand?.trim() ? fallbackBand : undefined);
  return {
    cefr: band ? mapBandToCefrFloor(language, band) : 'A0',
    anchoredAt: own[0]?.createdAt ?? now,
    source: 'self',
  };
}

function ownAnchor(
  journey: JourneyAnchorMap | undefined,
  language: LanguageCode,
): JourneyAnchor | undefined {
  return journey && Object.prototype.hasOwnProperty.call(journey, language)
    ? journey[language]
    : undefined;
}

/**
 * Anchor map with a verified placement for `language` merged in (`mergeJourneyAnchors` rules:
 * never demotes a verified level). A placement at the current anchor's level keeps its
 * `anchoredAt` so in-stage XP is not lost; otherwise the stage starts at `now`.
 */
export function applyPlacementAnchor(
  journey: JourneyAnchorMap | undefined,
  language: LanguageCode,
  cefr: CefrLevel,
  now: number,
): JourneyAnchorMap {
  const existing = ownAnchor(journey, language);
  const anchoredAt = existing?.cefr === cefr ? existing.anchoredAt : now;
  return (
    mergeJourneyAnchors(journey, { [language]: { cefr, anchoredAt, source: 'placement' } }) ?? {}
  );
}

/**
 * A `self` anchor follows a band edit: a new CEFR floor starts a new stage at `now`; the same
 * floor keeps it. Verified anchors and missing anchors are left alone (same reference returned).
 */
export function followBandEdit(
  journey: JourneyAnchorMap | undefined,
  language: LanguageCode,
  band: string,
  now: number,
): JourneyAnchorMap | undefined {
  const existing = ownAnchor(journey, language);
  const cefr = mapBandToCefrFloor(language, band);
  if (existing?.source !== 'self' || existing.cefr === cefr) {
    return journey;
  }
  return { ...journey, [language]: { cefr, anchoredAt: now, source: 'self' } };
}

/**
 * Anchor map after a setup-axis change (`selectSetupAxis`): a verified `placement` merges in;
 * otherwise a `self` anchor of `language` follows `editedBand` (pass it only when the user picked
 * the band directly, `SetupAxisPatch.bandEditedByUser`).
 */
export function journeyAfterAxis(
  journey: JourneyAnchorMap | undefined,
  placement: { language: LanguageCode; cefr: CefrLevel } | undefined,
  language: LanguageCode,
  editedBand: string | undefined,
  now: number,
): JourneyAnchorMap | undefined {
  if (placement) {
    return applyPlacementAnchor(journey, placement.language, placement.cefr, now);
  }
  return editedBand === undefined ? journey : followBandEdit(journey, language, editedBand, now);
}

/**
 * Anchor map with a derived `self` anchor for `language` (fallback band = `preferredBand` when it
 * is the preferred language), or `undefined` if the language already has an anchor.
 */
export function withSelfAnchor(
  settings: Pick<AppSettings, 'speakingJourneyByLanguage' | 'preferredLanguage' | 'preferredBand'>,
  sessions: ReadonlyArray<SessionRecord>,
  language: LanguageCode,
  now: number,
): JourneyAnchorMap | undefined {
  const journey = settings.speakingJourneyByLanguage;
  if (ownAnchor(journey, language)) {
    return undefined;
  }
  const fallbackBand = settings.preferredLanguage === language ? settings.preferredBand : undefined;
  return { ...journey, [language]: deriveSelfAnchor(language, sessions, fallbackBand, now) };
}

export interface JourneySummary {
  language: LanguageCode;
  stageIndex: number;
  cefr: CefrLevel;
  nativeLabel: string;
  stageNameKey: string;
  verified: boolean;
  /** XP from sessions with `createdAt ≥ anchor.anchoredAt`; never clamped (overflow is kept). */
  xpInStage: number;
  /** `null` on the last stage (C2). */
  xpToCheckpoint: number | null;
  /**
   * Number of **completed** 100-XP steps (0 at 0 XP), capped at `stepsTotal`; on C2 it is uncapped.
   * UI (`WP-2.9`): a "Bước n/N" chip showing the step in progress should render
   * `min(stepIndex + 1, stepsTotal)` while `!checkpointUnlocked`.
   */
  stepIndex: number;
  /**
   * `ceil(checkpointXp / 100)`. **0 on C2** (last stage, open-ended): the UI (`WP-2.9`) must not
   * render "n/0" there — show a step count (`stepIndex`) or the "Về đích" state instead.
   */
  stepsTotal: number;
  /** XP beyond the checkpoint ("Đầy · +N XP dư"). */
  overflowXp: number;
  checkpointUnlocked: boolean;
  lifetimeXp: number;
  lastSessionBreakdown: SessionXpAward | null;
}

/** Journey summary for one language from its sessions and current anchor. */
export function computeJourney(input: {
  language: LanguageCode;
  sessions: ReadonlyArray<SessionRecord>;
  anchor: JourneyAnchor;
}): JourneySummary {
  const { language, sessions, anchor } = input;
  const own = byCreatedAt(
    sessions.filter((session) => session.language === language && isLive(session)),
  );
  const awards = replay(own).awards;

  let lifetimeXp = 0;
  let xpInStage = 0;
  for (const session of own) {
    const total = totalOf(awards.get(session.id)!);
    lifetimeXp += total;
    if (session.createdAt >= anchor.anchoredAt) {
      xpInStage += total;
    }
  }

  const foundIndex = JOURNEY_STAGES.findIndex((stage) => stage.cefr === anchor.cefr);
  const stageIndex = foundIndex >= 0 ? foundIndex : 0;
  const stage = JOURNEY_STAGES[stageIndex];
  const xpToCheckpoint = stage.checkpointXp;
  const stepsTotal = xpToCheckpoint === null ? 0 : Math.ceil(xpToCheckpoint / STEP_XP);
  const completedSteps = Math.floor(xpInStage / STEP_XP);
  const checkpointUnlocked = xpToCheckpoint !== null && xpInStage >= xpToCheckpoint;
  const last = own[own.length - 1];

  return {
    language,
    stageIndex,
    cefr: stage.cefr,
    nativeLabel: mapCefrToTargetBand(language, stage.cefr),
    stageNameKey: stage.nameKey,
    verified: anchor.source !== 'self',
    xpInStage,
    xpToCheckpoint,
    stepIndex: xpToCheckpoint === null ? completedSteps : Math.min(stepsTotal, completedSteps),
    stepsTotal,
    overflowXp: checkpointUnlocked ? xpInStage - xpToCheckpoint : 0,
    checkpointUnlocked,
    lifetimeXp,
    lastSessionBreakdown: last ? awards.get(last.id)! : null,
  };
}
