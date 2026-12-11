import type { LanguageCode, SessionRecord } from '../storage/types';

export type WeaknessAxisId = 'fluency' | 'lexical' | 'grammar' | 'pronunciation';

export interface WeaknessAxisScore {
  axis: WeaknessAxisId;
  /** Normalized 0..100 integer score (higher = stronger). */
  scorePercent: number;
  sampleCount: number;
}

export interface WeaknessRadarSummary {
  language: LanguageCode;
  eligible: boolean;
  hasEnoughData: boolean;
  isProvisional: boolean;
  sessionCount: number;
  minRequired: number;
  axes: WeaknessAxisScore[];
  weakestAxis: WeaknessAxisId | null;
  strongestAxis: WeaknessAxisId | null;
  textOnlyPronunciation: boolean;
}

const MIN_REQUIRED_SESSIONS = 3;

const AXIS_ORDER: readonly WeaknessAxisId[] = ['fluency', 'lexical', 'grammar', 'pronunciation'];

const EXACT_AXIS_ALIASES: Record<string, WeaknessAxisId[]> = {
  // IELTS Speaking criteria
  fc: ['fluency'],
  lr: ['lexical'],
  gra: ['grammar'],
  pr: ['pronunciation'],
  // TOEIC Speaking 5 task groups
  q1_q2: ['pronunciation'],
  'q1-q2': ['pronunciation'],
  q3_q4: ['lexical'],
  'q3-q4': ['lexical'],
  q5_q7: ['fluency'],
  'q5-q7': ['fluency'],
  q8_q10: ['grammar'],
  'q8-q10': ['grammar'],
  q11: ['fluency', 'grammar'],
  // HSKK / TOPIK / BJT compound criteria
  grammar_vocab: ['grammar', 'lexical'],
  grammar_vocabulary: ['grammar', 'lexical'],
  grammar_particles: ['grammar', 'lexical'],
  business_appropriateness: ['grammar', 'lexical'],
  keigo_accuracy: ['grammar'],
  honorifics_register: ['grammar'],
  tone_pronunciation: ['pronunciation'],
  pronunciation_batchim: ['pronunciation'],
  fluency_task: ['fluency'],
  task_completion: ['fluency'],
};

/**
 * Maps rubric dimension keys across TOEIC, IELTS, HSKK, TOPIK, BJT, and generic rubrics
 * onto 1 or more of the 4 Weakness Radar axes.
 */
export function mapDimensionToWeaknessAxes(rawKey: string): WeaknessAxisId[] {
  const key = rawKey.trim().toLowerCase();
  if (!key) {
    return [];
  }

  const exact = EXACT_AXIS_ALIASES[key];
  if (exact) {
    return exact;
  }

  const axes = new Set<WeaknessAxisId>();
  if (
    key.includes('pronun') ||
    key.includes('tone') ||
    key.includes('intonation') ||
    key.includes('pitch') ||
    key.includes('phonetic') ||
    key.includes('intelligib') ||
    key.includes('stress') ||
    key.includes('accent') ||
    key.includes('batchim') ||
    key.includes('mora')
  ) {
    axes.add('pronunciation');
  }
  if (
    key.includes('grammar') ||
    key.includes('register') ||
    key.includes('keigo') ||
    key.includes('honorific') ||
    key.includes('polite') ||
    key.includes('accuracy') ||
    key.includes('syntax') ||
    key.includes('sentence') ||
    key.includes('particle') ||
    key.includes('appropriate')
  ) {
    axes.add('grammar');
  }
  if (
    key.includes('lexical') ||
    key.includes('vocab') ||
    key.includes('expression') ||
    key.includes('word') ||
    key.includes('diction') ||
    key.includes('business')
  ) {
    axes.add('lexical');
  }
  if (
    key.includes('fluency') ||
    key.includes('coherence') ||
    key.includes('delivery') ||
    key.includes('pacing') ||
    key.includes('task') ||
    key.includes('content') ||
    key.includes('complete') ||
    key.includes('response')
  ) {
    axes.add('fluency');
  }

  return Array.from(axes);
}

/** Backwards-compatible primary-axis lookup for single-axis callers. */
export function mapDimensionKeyToWeaknessAxis(rawKey: string): WeaknessAxisId | null {
  return mapDimensionToWeaknessAxes(rawKey)[0] ?? null;
}

/**
 * Computes a deterministic 4-axis normalized skill radar (`0..100%`) for a target language
 * from `>= 3` non-deleted evaluated sessions (excluding `interpret` and empty turns).
 */
export function computeWeaknessRadar(
  sessions: ReadonlyArray<SessionRecord>,
  language: LanguageCode,
): WeaknessRadarSummary {
  const targetLang = language.trim().toLowerCase();
  const validSessions = sessions.filter(
    (s) =>
      s.deletedAt == null &&
      s.language.trim().toLowerCase() === targetLang &&
      s.mode !== 'interpret' &&
      s.turns.length > 0 &&
      s.evaluation != null &&
      s.evaluation.dimensions.length > 0,
  );

  const sessionCount = validSessions.length;
  const hasEnoughData = sessionCount >= MIN_REQUIRED_SESSIONS;
  const isProvisional = sessionCount >= 1 && sessionCount < MIN_REQUIRED_SESSIONS;

  if (sessionCount === 0) {
    return {
      language,
      eligible: false,
      hasEnoughData: false,
      isProvisional: false,
      sessionCount,
      minRequired: MIN_REQUIRED_SESSIONS,
      axes: AXIS_ORDER.map((axis) => ({ axis, scorePercent: 0, sampleCount: 0 })),
      weakestAxis: null,
      strongestAxis: null,
      textOnlyPronunciation: false,
    };
  }

  const sorted = [...validSessions].sort((a, b) => b.createdAt - a.createdAt);
  const maxCreatedAt = sorted[0]!.createdAt;
  const minCreatedAt = sorted[sorted.length - 1]!.createdAt;
  const applyRecency = sorted.length > MIN_REQUIRED_SESSIONS && maxCreatedAt > minCreatedAt;
  const windowSessions = applyRecency ? sorted.slice(0, 10) : sorted;
  const windowLen = windowSessions.length;
  const hasMultimodalAudio = windowSessions.some((s) => s.evaluationMode === 'multimodal_audio');

  const totals: Record<
    WeaknessAxisId,
    { sumWeightedRatio: number; sumWeight: number; count: number }
  > = {
    fluency: { sumWeightedRatio: 0, sumWeight: 0, count: 0 },
    lexical: { sumWeightedRatio: 0, sumWeight: 0, count: 0 },
    grammar: { sumWeightedRatio: 0, sumWeight: 0, count: 0 },
    pronunciation: { sumWeightedRatio: 0, sumWeight: 0, count: 0 },
  };

  for (let idx = 0; idx < windowLen; idx += 1) {
    const session = windowSessions[idx]!;
    const weight = applyRecency
      ? 1 + (0.5 * (windowLen - 1 - idx)) / Math.max(1, windowLen - 1)
      : 1;

    for (const dim of session.evaluation!.dimensions) {
      if (dim.maxScore <= 0 || !Number.isFinite(dim.score) || !Number.isFinite(dim.maxScore)) {
        continue;
      }
      const mappedAxes = mapDimensionToWeaknessAxes(dim.key);
      if (mappedAxes.length === 0) {
        continue;
      }
      const normalized = Math.max(0, Math.min(1, dim.score / dim.maxScore));
      for (const axis of mappedAxes) {
        if (
          axis === 'pronunciation' &&
          hasMultimodalAudio &&
          session.evaluationMode === 'text_fallback'
        ) {
          continue;
        }
        totals[axis].sumWeightedRatio += normalized * weight;
        totals[axis].sumWeight += weight;
        totals[axis].count += 1;
      }
    }
  }

  const axes: WeaknessAxisScore[] = AXIS_ORDER.map((axis) => {
    const bucket = totals[axis];
    const scorePercent =
      bucket.sumWeight > 0 ? Math.round((bucket.sumWeightedRatio / bucket.sumWeight) * 100) : 0;
    return { axis, scorePercent, sampleCount: bucket.count };
  });

  const populated = axes.filter((item) => item.sampleCount > 0);
  let weakestAxis: WeaknessAxisId | null = null;
  let strongestAxis: WeaknessAxisId | null = null;
  if (populated.length >= 2) {
    weakestAxis = populated.reduce((min, cur) =>
      cur.scorePercent < min.scorePercent ? cur : min,
    ).axis;
    strongestAxis = populated.reduce((max, cur) =>
      cur.scorePercent > max.scorePercent ? cur : max,
    ).axis;
  }

  return {
    language,
    eligible: hasEnoughData,
    hasEnoughData,
    isProvisional,
    sessionCount,
    minRequired: MIN_REQUIRED_SESSIONS,
    axes,
    weakestAxis,
    strongestAxis,
    textOnlyPronunciation: validSessions.every((s) => s.evaluationMode === 'text_fallback'),
  };
}

/** How many of the latest sessions the "earlier" radar leaves out (`UX-DBF-32`). */
export const RADAR_COMPARE_SKIP_SESSIONS = 5;

/**
 * The radar as it was before the latest `skip` evaluated sessions of the language, or `null` when
 * what remains is too small (`< 3` sessions) to be a fair baseline.
 */
export function computeEarlierWeaknessRadar(
  sessions: ReadonlyArray<SessionRecord>,
  language: LanguageCode,
  skip: number = RADAR_COMPARE_SKIP_SESSIONS,
): WeaknessRadarSummary | null {
  const target = language.trim().toLowerCase();
  const recent = sessions
    .filter(
      (s) =>
        s.deletedAt == null &&
        s.language.trim().toLowerCase() === target &&
        s.mode !== 'interpret' &&
        s.turns.length > 0 &&
        s.evaluation != null &&
        s.evaluation.dimensions.length > 0,
    )
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, skip);
  const skipIds = new Set(recent.map((s) => s.id));
  const earlier = computeWeaknessRadar(
    sessions.filter((s) => !skipIds.has(s.id)),
    language,
  );
  return earlier.eligible ? earlier : null;
}
