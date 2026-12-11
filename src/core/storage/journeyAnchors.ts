import { FORBIDDEN_RECORD_KEYS } from './constants';
import type { AppSettings, CefrLevel, JourneyAnchor, JourneySource } from './types';

/**
 * Speaking-journey anchor merge (`BR-38`, `WP-1.5c`), kept free of the Zod schemas so the entry
 * chunk (`appStore`) can merge a placement anchor without pulling them in. Re-exported by
 * `settingsSync` for sync and backup restore.
 */
export type JourneyAnchorMap = NonNullable<AppSettings['speakingJourneyByLanguage']>;

const CEFR_RANK: Readonly<Record<CefrLevel, number>> = {
  A0: 0,
  A1: 1,
  A2: 2,
  B1: 3,
  B2: 4,
  C1: 5,
  C2: 6,
};
const JOURNEY_SOURCE_RANK: Readonly<Record<JourneySource, number>> = {
  self: 0,
  placement: 1,
  checkpoint: 2,
};

function isJourneyAnchor(value: unknown): value is JourneyAnchor {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const { cefr, anchoredAt, source } = value as Record<string, unknown>;
  return (
    typeof cefr === 'string' &&
    Object.prototype.hasOwnProperty.call(CEFR_RANK, cefr) &&
    typeof anchoredAt === 'number' &&
    Number.isFinite(anchoredAt) &&
    anchoredAt >= 0 &&
    typeof source === 'string' &&
    Object.prototype.hasOwnProperty.call(JOURNEY_SOURCE_RANK, source)
  );
}

/**
 * Precedence used by `mergeJourneyAnchors` (commutative and idempotent): a verified anchor
 * (`checkpoint`/`placement`) always beats `self`; between verified anchors the higher CEFR wins
 * (never demote), then `checkpoint` > `placement`, then the earlier `anchoredAt`. Between `self`
 * anchors a same-level pair keeps the earlier `anchoredAt` (spec §5.5: a same-level anchor keeps
 * its start so in-stage XP is not lost) while different levels let the newer one win (self follows
 * the band the user edits). That self rule makes chains like B1@100 / B2@200 / B1@300
 * order-dependent; it is associative whenever no two self anchors share a level.
 */
function journeyAnchorOutranks(a: JourneyAnchor, b: JourneyAnchor): boolean {
  const aVerified = a.source !== 'self';
  const bVerified = b.source !== 'self';
  if (aVerified !== bVerified) {
    return aVerified;
  }
  if (!aVerified) {
    if (a.cefr === b.cefr) {
      return a.anchoredAt < b.anchoredAt;
    }
    if (a.anchoredAt !== b.anchoredAt) {
      return a.anchoredAt > b.anchoredAt;
    }
    return CEFR_RANK[a.cefr] > CEFR_RANK[b.cefr];
  }
  if (a.cefr !== b.cefr) {
    return CEFR_RANK[a.cefr] > CEFR_RANK[b.cefr];
  }
  if (a.source !== b.source) {
    return JOURNEY_SOURCE_RANK[a.source] > JOURNEY_SOURCE_RANK[b.source];
  }
  return a.anchoredAt < b.anchoredAt;
}

/**
 * Merges per-language speaking-journey anchors (`WP-1.5c`) for sync and backup restore:
 * per language, `checkpoint` > `placement` > `self`, never demoting a verified level; a missing
 * incoming map/entry never erases a local anchor. Prototype keys and malformed entries are dropped.
 */
export function mergeJourneyAnchors(
  local: AppSettings['speakingJourneyByLanguage'],
  incoming: AppSettings['speakingJourneyByLanguage'],
): AppSettings['speakingJourneyByLanguage'] {
  if (!local && !incoming) {
    return undefined;
  }
  const merged: JourneyAnchorMap = {};
  for (const source of [local, incoming]) {
    for (const [lang, anchor] of Object.entries(source ?? {})) {
      if (FORBIDDEN_RECORD_KEYS.has(lang) || !isJourneyAnchor(anchor)) {
        continue;
      }
      const current = Object.prototype.hasOwnProperty.call(merged, lang) ? merged[lang] : undefined;
      if (!current || journeyAnchorOutranks(anchor, current)) {
        merged[lang] = { cefr: anchor.cefr, anchoredAt: anchor.anchoredAt, source: anchor.source };
      }
    }
  }
  return merged;
}
