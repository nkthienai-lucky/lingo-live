import { createAppError } from '../errors/AppError';
import {
  AppSettingsSchema,
  CustomScenarioRecordSchema,
  MistakeEntrySchema,
  PhrasebookEntrySchema,
  SessionRecordSchema,
  parseWithSchema,
} from './schemas';
import { FORBIDDEN_RECORD_KEYS } from './constants';
import type {
  AppSettings,
  CefrLevel,
  JourneyAnchor,
  JourneySource,
  SyncEntityEnvelope,
} from './types';
import {
  UX_V2_SETTINGS_DEFAULTS,
  resolveUxSettings,
  type ResolvedUxSettings,
} from './uxSettingsDefaults';

export type StudyPathProgressMap = NonNullable<AppSettings['studyPathProgress']>;
export type JourneyAnchorMap = NonNullable<AppSettings['speakingJourneyByLanguage']>;

export type SyncableEntityType =
  'settings' | 'sessions' | 'mistakes' | 'phrasebook' | 'customScenarios';

export { UX_V2_SETTINGS_DEFAULTS, resolveUxSettings };
export type { ResolvedUxSettings };

export const DEFAULT_APP_SETTINGS: AppSettings = {
  id: 'default',
  liveModelId: '',
  evaluatorModelId: '',
  translateModelId: '',
  preferredLanguage: 'en',
  preferredTrack: 'everyday',
  preferredBand: 'B1',
  micMode: 'hands_free',
  a11yTapToTogglePtt: false,
  vadSilenceMs: 1200,
  slowModeRate: 1.0,
  transcriptLevel: 2,
  theme: 'light',
  voiceByLanguage: {},
  audioQuotaMb: 50,
  maxAudioSessions: 15,
  syncEnabled: false,
  syncIncludeApiKeys: false,
  syncCursor: null,
  lastSyncedAt: null,
  ...UX_V2_SETTINGS_DEFAULTS,
  updatedAt: 0,
};

/** Returns a fresh cloned default `AppSettings` object. */
export function cloneDefaultSettings(): AppSettings {
  return {
    ...DEFAULT_APP_SETTINGS,
    voiceByLanguage: {},
  };
}

/** Strips device-local Cloud Sync metadata before pushing settings to D1 (`ADR-005`). */
export function stripLocalSyncFieldsFromSettings(settings: AppSettings): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...settings };
  delete copy.syncEndpointUrl;
  delete copy.syncCursor;
  delete copy.lastSyncedAt;
  delete copy.syncEnabled;
  return copy;
}

/**
 * Merges multi-device `studyPathProgress` maps via per-language set-union of
 * `completedLessonIds` and `max(updatedAt)` so offline completions on different
 * devices never overwrite each other during LWW settings sync.
 */
export function mergeStudyPathProgress(
  local?: StudyPathProgressMap,
  incoming?: StudyPathProgressMap,
): StudyPathProgressMap | undefined {
  if (!local && !incoming) {
    return undefined;
  }

  const merged: StudyPathProgressMap = {};
  const languages = new Set<string>([...Object.keys(local ?? {}), ...Object.keys(incoming ?? {})]);

  for (const lang of languages) {
    const localEntry = local?.[lang];
    const incomingEntry = incoming?.[lang];
    const unionIds = Array.from(
      new Set<string>([
        ...(localEntry?.completedLessonIds ?? []),
        ...(incomingEntry?.completedLessonIds ?? []),
      ]),
    ).sort();
    merged[lang] = {
      completedLessonIds: unionIds,
      updatedAt: Math.max(localEntry?.updatedAt ?? 0, incomingEntry?.updatedAt ?? 0),
    };
  }

  return merged;
}

/**
 * Monotonically merges `completedSituationIds` across devices via sorted set-union
 * (capped at 5000 entries matching `AppSettingsSchema`).
 */
export function mergeCompletedSituationIds(
  local?: string[],
  incoming?: string[],
): string[] | undefined {
  if (!local && !incoming) {
    return undefined;
  }
  const union = Array.from(new Set<string>([...(local ?? []), ...(incoming ?? [])])).sort();
  return union.length > 5000 ? union.slice(-5000) : union;
}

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

/**
 * Merges monotonic `studyPathProgress`, `completedSituationIds` and `speakingJourneyByLanguage`
 * into `existingSettings` when an incoming settings record is older or tied in LWW; returns
 * `null` if unchanged.
 */
export function mergeMonotonicSettingsFields(
  existingSettings: AppSettings,
  incomingSettings: AppSettings,
): AppSettings | null {
  const unionProgress = mergeStudyPathProgress(
    existingSettings.studyPathProgress,
    incomingSettings.studyPathProgress,
  );
  const unionCompleted = mergeCompletedSituationIds(
    existingSettings.completedSituationIds,
    incomingSettings.completedSituationIds,
  );
  const mergedAnchors = mergeJourneyAnchors(
    existingSettings.speakingJourneyByLanguage,
    incomingSettings.speakingJourneyByLanguage,
  );
  const progressChanged = !areRecordsEquivalent(existingSettings.studyPathProgress, unionProgress);
  const completedChanged = !areRecordsEquivalent(
    existingSettings.completedSituationIds,
    unionCompleted,
  );
  const anchorsChanged = !areRecordsEquivalent(
    existingSettings.speakingJourneyByLanguage,
    mergedAnchors,
  );
  if (!progressChanged && !completedChanged && !anchorsChanged) {
    return null;
  }
  return {
    ...existingSettings,
    ...(unionProgress !== undefined ? { studyPathProgress: unionProgress } : {}),
    ...(unionCompleted !== undefined ? { completedSituationIds: unionCompleted } : {}),
    ...(mergedAnchors !== undefined ? { speakingJourneyByLanguage: mergedAnchors } : {}),
  };
}

/**
 * Preserves local-only sync endpoint/cursor/toggle fields and unions monotonic
 * `studyPathProgress` + `completedSituationIds` + `speakingJourneyByLanguage` when applying
 * incoming remote/backup settings.
 */
export function mergeLocalSyncFields(
  incoming: AppSettings,
  localBase: AppSettings,
  resetCursorAndLastSynced = false,
): AppSettings {
  const mergedStudyPath = mergeStudyPathProgress(
    localBase.studyPathProgress,
    incoming.studyPathProgress,
  );
  const mergedCompletedSituations = mergeCompletedSituationIds(
    localBase.completedSituationIds,
    incoming.completedSituationIds,
  );
  const mergedAnchors = mergeJourneyAnchors(
    localBase.speakingJourneyByLanguage,
    incoming.speakingJourneyByLanguage,
  );
  const merged: AppSettings = {
    ...incoming,
    id: 'default',
    syncEnabled: localBase.syncEnabled,
    ...(mergedStudyPath !== undefined ? { studyPathProgress: mergedStudyPath } : {}),
    ...(mergedCompletedSituations !== undefined
      ? { completedSituationIds: mergedCompletedSituations }
      : {}),
    ...(mergedAnchors !== undefined ? { speakingJourneyByLanguage: mergedAnchors } : {}),
  };
  if (resetCursorAndLastSynced) {
    merged.syncCursor = null;
    merged.lastSyncedAt = null;
  } else {
    if (localBase.syncCursor !== undefined) {
      merged.syncCursor = localBase.syncCursor;
    } else {
      delete merged.syncCursor;
    }
    if (localBase.lastSyncedAt !== undefined) {
      merged.lastSyncedAt = localBase.lastSyncedAt;
    } else {
      delete merged.lastSyncedAt;
    }
  }
  if (localBase.syncEndpointUrl !== undefined) {
    merged.syncEndpointUrl = localBase.syncEndpointUrl;
  } else {
    delete merged.syncEndpointUrl;
  }
  return merged;
}

function canonicalizeForComparison(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeForComparison);
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const normalized: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const entry = record[key];
      if (entry === undefined || (key === 'deletedAt' && entry === null)) {
        continue;
      }
      normalized[key] = canonicalizeForComparison(entry);
    }
    return normalized;
  }
  return value;
}

/** Structural canonical comparison used for LWW tie-break conflict detection. */
export function areRecordsEquivalent(a: unknown, b: unknown): boolean {
  return (
    JSON.stringify(canonicalizeForComparison(a)) === JSON.stringify(canonicalizeForComparison(b))
  );
}

/** Strips redundant null `deletedAt` fields before local persistence. */
export function omitNullDeletedAt<T extends { deletedAt?: number | null }>(record: T): T {
  if (record.deletedAt == null) {
    const copy = { ...record };
    delete copy.deletedAt;
    return copy;
  }
  return record;
}

/** Parses and validates a `SyncEntityEnvelope` payload for Web/Mobile D1 delta sync. */
export function parseSyncPayload(envelope: SyncEntityEnvelope): unknown {
  let parsed: unknown;
  try {
    parsed = JSON.parse(envelope.payloadJson);
  } catch {
    throw createAppError('LL-SYNC-805', {
      safeContext: { entityType: envelope.entityType, reason: 'invalid_json' },
    });
  }

  switch (envelope.entityType) {
    case 'settings': {
      const candidate =
        typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
          ? { syncEnabled: false, ...(parsed as Record<string, unknown>) }
          : parsed;
      const settings = parseWithSchema(AppSettingsSchema, candidate, 'LL-SYNC-805');
      return { ...settings, id: 'default' as const, updatedAt: envelope.updatedAt };
    }
    case 'sessions': {
      const session = parseWithSchema(SessionRecordSchema, parsed, 'LL-SYNC-805');
      return omitNullDeletedAt({
        ...session,
        id: envelope.entityId,
        updatedAt: envelope.updatedAt,
        ...(envelope.deletedAt != null ? { deletedAt: envelope.deletedAt } : {}),
      });
    }
    case 'mistakes': {
      const mistake = parseWithSchema(MistakeEntrySchema, parsed, 'LL-SYNC-805');
      return omitNullDeletedAt({
        ...mistake,
        id: envelope.entityId,
        updatedAt: envelope.updatedAt,
        ...(envelope.deletedAt != null ? { deletedAt: envelope.deletedAt } : {}),
      });
    }
    case 'phrasebook': {
      const phrase = parseWithSchema(PhrasebookEntrySchema, parsed, 'LL-SYNC-805');
      return omitNullDeletedAt({
        ...phrase,
        id: envelope.entityId,
        updatedAt: envelope.updatedAt,
        ...(envelope.deletedAt != null ? { deletedAt: envelope.deletedAt } : {}),
      });
    }
    case 'customScenarios': {
      const scenario = parseWithSchema(CustomScenarioRecordSchema, parsed, 'LL-SYNC-805');
      return omitNullDeletedAt({
        ...scenario,
        id: envelope.entityId,
        updatedAt: envelope.updatedAt,
        ...(envelope.deletedAt != null ? { deletedAt: envelope.deletedAt } : {}),
      });
    }
    default:
      return null;
  }
}

/** Converts a local entity record into a `SyncEntityEnvelope` for D1 push. */
export function toSyncEnvelope<
  T extends { id: string; updatedAt: number; deletedAt?: number | null },
>(entityType: Exclude<SyncableEntityType, 'settings'>, record: T): SyncEntityEnvelope {
  return {
    entityType,
    entityId: record.id,
    payloadJson: JSON.stringify(record),
    updatedAt: record.updatedAt,
    ...(record.deletedAt != null ? { deletedAt: record.deletedAt } : {}),
  };
}
