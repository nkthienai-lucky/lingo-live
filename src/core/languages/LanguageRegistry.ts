import { createAppError } from '../errors/AppError';
import { BUILTIN_LANGUAGE_CODES, FORBIDDEN_RECORD_KEYS } from '../storage/constants';
import type {
  CatalogSituation,
  CefrLevel,
  ExamPack,
  LanguageCode,
  LanguageProfile,
  SpeakingDomainId,
  TrackId,
} from '../storage/types';
import {
  JaRubyPhoneticsProvider,
  KoRomanizerProvider,
  LazyZhPinyinProvider,
  NoopPhoneticsProvider,
  type PhoneticsProvider,
} from './PhoneticsProvider';

const BEGINNER_BANDS = new Set([
  'A0',
  'A1',
  'HSK 1',
  'HSK 2',
  'HSK 1-2',
  'N5',
  'TOPIK I',
  'TOPIK 1',
]);
const VALID_SPEED_UNITS = new Set(['wpm', 'spm', 'cpm']);
const VALID_PHONETICS_MODES = new Set(['none', 'pinyin_lazy', 'ruby_ast', 'hangul_rr']);
const VALID_TRACK_IDS = new Set<TrackId>(['beginner', 'everyday', 'workplace', 'exam', 'byo']);

function failProfileValidation(firstPath: string): never {
  throw createAppError('LL-CNT-702', {
    safeContext: { firstPath },
  });
}

function assertNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    failProfileValidation(field);
  }
  return value;
}

function validateLanguageProfile(raw: unknown, rejectBuiltin: boolean): LanguageProfile {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    failProfileValidation('root');
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_RECORD_KEYS.has(key)) {
      failProfileValidation(key);
    }
  }

  const code = assertNonEmptyString(obj.code, 'code');
  if (code !== code.trim() || /\s/.test(code) || FORBIDDEN_RECORD_KEYS.has(code)) {
    failProfileValidation('code');
  }
  if (rejectBuiltin && BUILTIN_LANGUAGE_CODES.has(code.toLowerCase())) {
    failProfileValidation('code');
  }

  const nameVi = assertNonEmptyString(obj.nameVi, 'nameVi');
  const bcp47 = assertNonEmptyString(obj.bcp47, 'bcp47');
  const speedUnitRaw = obj.speedUnit;
  if (typeof speedUnitRaw !== 'string' || !VALID_SPEED_UNITS.has(speedUnitRaw)) {
    failProfileValidation('speedUnit');
  }
  const phoneticsModeRaw = obj.phoneticsMode;
  if (typeof phoneticsModeRaw !== 'string' || !VALID_PHONETICS_MODES.has(phoneticsModeRaw)) {
    failProfileValidation('phoneticsMode');
  }
  const defaultVoiceName = assertNonEmptyString(obj.defaultVoiceName, 'defaultVoiceName');

  if (!Array.isArray(obj.bandOptions) || obj.bandOptions.length === 0) {
    failProfileValidation('bandOptions');
  }
  const bandOptions: string[] = [];
  for (let i = 0; i < obj.bandOptions.length; i += 1) {
    bandOptions.push(assertNonEmptyString(obj.bandOptions[i], `bandOptions.${i}`));
  }

  if (!Array.isArray(obj.availableTracks) || obj.availableTracks.length === 0) {
    failProfileValidation('availableTracks');
  }
  const availableTracks: TrackId[] = [];
  for (let i = 0; i < obj.availableTracks.length; i += 1) {
    const tr = obj.availableTracks[i];
    if (typeof tr !== 'string' || !VALID_TRACK_IDS.has(tr as TrackId)) {
      failProfileValidation(`availableTracks.${i}`);
    }
    availableTracks.push(tr as TrackId);
  }

  return {
    code,
    nameVi,
    bcp47,
    speedUnit: speedUnitRaw as LanguageProfile['speedUnit'],
    phoneticsMode: phoneticsModeRaw as LanguageProfile['phoneticsMode'],
    defaultVoiceName,
    bandOptions,
    availableTracks,
  };
}
const WORKPLACE_DOMAINS = new Set<SpeakingDomainId>([
  'workplace_meetings',
  'job_interview',
  'business_negotiation',
  'tech_projects',
]);

/** Native proficiency level metadata for a language's catalog tabs & band selectors. */
export interface CatalogLevelSpec {
  key: string;
  label: string;
  cefr: CefrLevel;
  defaultBand: string;
}

export const DEFAULT_CEFR_CATALOG_LEVELS: ReadonlyArray<CatalogLevelSpec> = [
  { key: 'A0', label: 'A0', cefr: 'A0', defaultBand: 'A0' },
  { key: 'A1', label: 'A1', cefr: 'A1', defaultBand: 'A1' },
  { key: 'A2', label: 'A2', cefr: 'A2', defaultBand: 'A2' },
  { key: 'B1', label: 'B1', cefr: 'B1', defaultBand: 'B1' },
  { key: 'B2', label: 'B2', cefr: 'B2', defaultBand: 'B2' },
  { key: 'C1', label: 'C1', cefr: 'C1', defaultBand: 'C1' },
  { key: 'C2', label: 'C2', cefr: 'C2', defaultBand: 'C2' },
];

/** Canonical native level systems for each built-in language (`EN CEFR`, `ZH HSK 3.0`, `JA JLPT/BJT`, `KO TOPIK`). */
export const CATALOG_LEVELS_BY_LANGUAGE: Record<string, ReadonlyArray<CatalogLevelSpec>> = {
  en: DEFAULT_CEFR_CATALOG_LEVELS,
  zh: [
    { key: 'A0', label: 'Pinyin (A0)', cefr: 'A0', defaultBand: 'A0' },
    { key: 'HSK 1', label: 'HSK 1', cefr: 'A1', defaultBand: 'HSK 1' },
    { key: 'HSK 2', label: 'HSK 2', cefr: 'A2', defaultBand: 'HSK 2' },
    { key: 'HSK 3', label: 'HSK 3', cefr: 'B1', defaultBand: 'HSK 3' },
    { key: 'HSK 4', label: 'HSK 4', cefr: 'B1', defaultBand: 'HSK 4' },
    { key: 'HSK 5', label: 'HSK 5', cefr: 'B2', defaultBand: 'HSK 5' },
    { key: 'HSK 6', label: 'HSK 6', cefr: 'C1', defaultBand: 'HSK 6' },
    { key: 'HSK 7-9', label: 'HSK 7–9', cefr: 'C2', defaultBand: 'HSK 7' },
  ],
  ja: [
    { key: 'A0', label: 'Kana (A0)', cefr: 'A0', defaultBand: 'A0' },
    { key: 'N5', label: 'N5', cefr: 'A1', defaultBand: 'N5' },
    { key: 'N4', label: 'N4', cefr: 'A2', defaultBand: 'N4' },
    { key: 'N3', label: 'N3', cefr: 'B1', defaultBand: 'N3' },
    { key: 'N2', label: 'N2', cefr: 'B2', defaultBand: 'N2' },
    { key: 'N1', label: 'N1', cefr: 'C1', defaultBand: 'N1' },
    { key: 'N1+', label: 'N1+ / J1+', cefr: 'C2', defaultBand: 'N1+' },
  ],
  ko: [
    { key: 'A0', label: 'Hangul (A0)', cefr: 'A0', defaultBand: 'A0' },
    { key: 'TOPIK 1', label: 'TOPIK 1', cefr: 'A1', defaultBand: 'TOPIK 1' },
    { key: 'TOPIK 2', label: 'TOPIK 2', cefr: 'A2', defaultBand: 'TOPIK 2' },
    { key: 'TOPIK 3', label: 'TOPIK 3', cefr: 'B1', defaultBand: 'TOPIK 3' },
    { key: 'TOPIK 4', label: 'TOPIK 4', cefr: 'B1', defaultBand: 'TOPIK 4' },
    { key: 'TOPIK 5', label: 'TOPIK 5', cefr: 'B2', defaultBand: 'TOPIK 5' },
    { key: 'TOPIK 6', label: 'TOPIK 6', cefr: 'C1', defaultBand: 'TOPIK 6' },
  ],
};

const CEFR_TO_NATIVE_FALLBACK: Record<string, Partial<Record<CefrLevel, string>>> = {
  zh: { A0: 'A0', A1: 'HSK 1', A2: 'HSK 2', B1: 'HSK 4', B2: 'HSK 5', C1: 'HSK 6', C2: 'HSK 7-9' },
  ja: { A0: 'A0', A1: 'N5', A2: 'N4', B1: 'N3', B2: 'N2', C1: 'N1', C2: 'N1+' },
  ko: {
    A0: 'A0',
    A1: 'TOPIK 1',
    A2: 'TOPIK 2',
    B1: 'TOPIK 4',
    B2: 'TOPIK 5',
    C1: 'TOPIK 6',
    C2: 'TOPIK 6',
  },
};

const CEFR_TO_BAND_BY_LANGUAGE: Record<string, Record<CefrLevel, string>> = {
  en: {
    A0: 'A0',
    A1: 'A1',
    A2: 'A2',
    B1: 'B1',
    B2: 'B2',
    C1: 'C1',
    C2: 'C2',
  },
  zh: {
    A0: 'A0',
    A1: 'HSK 1',
    A2: 'HSK 2',
    B1: 'HSK 3',
    B2: 'HSK 5',
    C1: 'HSK 6',
    C2: 'HSK 7',
  },
  ja: {
    A0: 'A0',
    A1: 'N5',
    A2: 'N4',
    B1: 'N3',
    B2: 'N2',
    C1: 'N1',
    C2: 'N1+',
  },
  ko: {
    A0: 'A0',
    A1: 'TOPIK 1',
    A2: 'TOPIK 2',
    B1: 'TOPIK 3',
    B2: 'TOPIK 5',
    C1: 'TOPIK 6',
    C2: 'TOPIK 6',
  },
};

/** Returns the language-native catalog levels (`A0..C2`, `HSK 1..7-9`, `N5..N1+`, `TOPIK 1..6`). */
export function getCatalogLevelsForLanguage(
  language: LanguageCode,
): ReadonlyArray<CatalogLevelSpec> {
  return CATALOG_LEVELS_BY_LANGUAGE[language.trim().toLowerCase()] ?? DEFAULT_CEFR_CATALOG_LEVELS;
}

/** Resolves a `CatalogSituation`'s canonical native level key with fallback from `(language, level)`. */
export function resolveSituationNativeLevel(
  situation: Pick<CatalogSituation, 'language' | 'level' | 'nativeLevel'>,
): string {
  const explicit = situation.nativeLevel?.trim();
  if (explicit) {
    return explicit;
  }
  const fallbackTable = CEFR_TO_NATIVE_FALLBACK[situation.language.trim().toLowerCase()];
  return fallbackTable?.[situation.level] ?? situation.level;
}

/** Matches a band label to a catalog level key, or `null` when the label is not recognised. */
function matchBandToCatalogLevel(lang: string, band: string): string | null {
  const norm = band
    .trim()
    .toUpperCase()
    .replace(/\u2013/g, '-');
  if (lang === 'en') {
    if (norm === 'A0') return 'A0';
    if (norm === 'A1') return 'A1';
    if (norm === 'A2') return 'A2';
    if (norm === 'B1' || norm === 'TOEIC 140+' || norm === 'IELTS 5.5') return 'B1';
    if (norm === 'B2' || norm === 'IELTS 6.5') return 'B2';
    if (norm === 'C1' || norm === 'IELTS 7.5' || norm === 'TOEIC 180+') return 'C1';
    if (norm === 'C2' || norm === 'IELTS 8.5' || norm.includes('8.0')) return 'C2';
    return null;
  }
  if (lang === 'zh') {
    if (norm === 'A0') return 'A0';
    if (norm === 'HSK 1' || norm === 'HSK 1-2' || norm === 'A1') return 'HSK 1';
    if (norm === 'HSK 2' || norm === 'A2') return 'HSK 2';
    if (norm === 'HSK 3' || norm === 'B1') return 'HSK 3';
    if (norm === 'HSK 4') return 'HSK 4';
    if (norm === 'HSK 5' || norm === 'B2') return 'HSK 5';
    if (norm === 'HSK 6' || norm === 'C1') return 'HSK 6';
    if (
      norm === 'HSK 7' ||
      norm === 'HSK 8' ||
      norm === 'HSK 9' ||
      norm === 'HSK 7-9' ||
      norm === 'C2'
    ) {
      return 'HSK 7-9';
    }
    return null;
  }
  if (lang === 'ja') {
    if (norm === 'A0') return 'A0';
    if (norm === 'N5' || norm === 'J5' || norm === 'A1') return 'N5';
    if (norm === 'N4' || norm === 'J4' || norm === 'A2') return 'N4';
    if (norm === 'N3' || norm === 'J3' || norm === 'B1') return 'N3';
    if (norm === 'N2' || norm === 'J2' || norm === 'B2') return 'N2';
    if (norm === 'N1' || norm === 'J1' || norm === 'C1') return 'N1';
    if (norm === 'N1+' || norm === 'J1+' || norm === 'C2') return 'N1+';
    return null;
  }
  if (lang === 'ko') {
    if (norm === 'A0') return 'A0';
    if (norm === 'TOPIK 1' || norm === 'TOPIK I' || norm === 'A1') return 'TOPIK 1';
    if (norm === 'TOPIK 2' || norm === 'A2') return 'TOPIK 2';
    if (norm === 'TOPIK 3' || norm === 'B1') return 'TOPIK 3';
    if (norm === 'TOPIK 4' || norm === 'TOPIK II') return 'TOPIK 4';
    if (norm === 'TOPIK 5' || norm === 'B2') return 'TOPIK 5';
    if (norm === 'TOPIK 6' || norm === 'C1' || norm === 'C2') return 'TOPIK 6';
    return null;
  }
  if (
    norm === 'A0' ||
    norm === 'A1' ||
    norm === 'A2' ||
    norm === 'B1' ||
    norm === 'B2' ||
    norm === 'C1' ||
    norm === 'C2'
  ) {
    return norm;
  }
  return null;
}

/** Maps any target band label (`HSK 4`, `HSK 8`, `N2`, `J1+`, `TOPIK 3`, `IELTS 6.5`, etc.) to a catalog level key. */
export function mapBandToCatalogLevel(language: LanguageCode, band: string): string {
  const lang = language.trim().toLowerCase();
  return matchBandToCatalogLevel(lang, band) ?? CEFR_TO_BAND_BY_LANGUAGE[lang]?.B1 ?? 'B1';
}

const CEFR_ASCENDING: ReadonlyArray<CefrLevel> = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/**
 * Maps a target band (`IELTS 6.5`, `HSK 4`, `N3`, `J2`, `TOPIK II`, `B1+`, ...) to the lowest CEFR
 * it guarantees (`WP-1.5c` journey anchors): the highest CEFR whose `CEFR_TO_BAND_BY_LANGUAGE`
 * band sits at or below it in catalog order (ties keep the lower CEFR). Unknown bands and
 * non-built-in languages return `'A0'`.
 */
export function mapBandToCefrFloor(language: LanguageCode, band: string): CefrLevel {
  const lang = language.trim().toLowerCase();
  const table = BUILTIN_LANGUAGE_CODES.has(lang) ? CEFR_TO_BAND_BY_LANGUAGE[lang] : undefined;
  const level =
    table && matchBandToCatalogLevel(lang, band.trim().replace(/^([ABC][12])\+$/i, '$1'));
  if (!table || !level) {
    return 'A0';
  }
  const order = getCatalogLevelsForLanguage(lang).map((spec) => spec.key);
  const levelIndex = order.indexOf(level);
  let floor: CefrLevel = 'A0';
  let floorIndex = -1;
  for (const cefr of CEFR_ASCENDING) {
    const index = order.indexOf(matchBandToCatalogLevel(lang, table[cefr]) ?? '');
    if (index > floorIndex && index <= levelIndex) {
      floor = cefr;
      floorIndex = index;
    }
  }
  return floor;
}

/** Maps a language's catalog level key back to its target band setting, preserving HSK 7/8/9 selection when applicable. */
export function mapCatalogLevelToTargetBand(
  language: LanguageCode,
  catalogLevelKey: string,
  currentBand?: string,
): string {
  const lang = language.trim().toLowerCase();
  if (lang === 'zh' && catalogLevelKey === 'HSK 7-9') {
    const trimmed = currentBand?.trim().toUpperCase();
    if (trimmed === 'HSK 7' || trimmed === 'HSK 8' || trimmed === 'HSK 9') {
      return currentBand!.trim();
    }
  }
  const specs = getCatalogLevelsForLanguage(lang);
  const found = specs.find((spec) => spec.key === catalogLevelKey);
  if (found) {
    return found.defaultBand;
  }
  return mapCefrToTargetBand(lang, 'B1');
}

/** Derives a compatible `TrackId` from a catalog situation's CEFR level and domain (`SPEC-P4-M4` §3.1). */
export function deriveTrackFromCatalog(
  level: CefrLevel,
  domain: SpeakingDomainId,
): 'beginner' | 'everyday' | 'workplace' {
  if (level === 'A0' || level === 'A1') {
    return 'beginner';
  }
  if (WORKPLACE_DOMAINS.has(domain)) {
    return 'workplace';
  }
  return 'everyday';
}

/** Maps a canonical CEFR level (`A0..C1`) to the language profile's native target band (`SPEC-P4-M4` §3.1). */
export function mapCefrToTargetBand(language: LanguageCode, level: CefrLevel): string {
  const table = CEFR_TO_BAND_BY_LANGUAGE[language.toLowerCase()];
  return table ? table[level] : level;
}
const EXAM_ONLY_BANDS = new Set([
  'IELTS 5.5',
  'IELTS 6.5',
  'IELTS 7.5',
  'IELTS 8.5',
  'TOEIC 140+',
  'TOEIC 180+',
  'J5',
  'J4',
  'J3',
  'J2',
  'J1',
  'J1+',
]);
const TOEIC_BANDS = new Set(['B1', 'B2', 'C1', 'C2', 'TOEIC 140+', 'TOEIC 180+']);
const IELTS_BANDS = new Set([
  'B1',
  'B2',
  'C1',
  'C2',
  'IELTS 5.5',
  'IELTS 6.5',
  'IELTS 7.5',
  'IELTS 8.5',
]);
const BJT_BANDS = new Set(['J5', 'J4', 'J3', 'J2', 'J1', 'J1+']);

/**
 * Returns the valid target band options for a `(LanguageProfile, TrackId, examType?)` combination,
 * excluding invalid combinations (e.g., `A0` / `A2` on `exam` track, or exam-only scores on non-exam tracks).
 */
export function getAllowedBandsForTrack(
  profile: LanguageProfile,
  track: TrackId,
  examType?: ExamPack['examType'],
): string[] {
  let filtered: string[];
  if (track === 'beginner') {
    filtered = profile.bandOptions.filter((b) => BEGINNER_BANDS.has(b));
  } else if (track === 'exam') {
    if (profile.code === 'en') {
      if (examType === 'toeic_speaking') {
        filtered = profile.bandOptions.filter((b) => TOEIC_BANDS.has(b));
      } else if (examType === 'ielts_speaking') {
        filtered = profile.bandOptions.filter((b) => IELTS_BANDS.has(b));
      } else {
        filtered = profile.bandOptions.filter((b) => b !== 'A0' && b !== 'A1' && b !== 'A2');
      }
    } else if (profile.code === 'ja' && (!examType || examType === 'bjt')) {
      filtered = profile.bandOptions.filter((b) => BJT_BANDS.has(b));
    } else {
      filtered = profile.bandOptions.filter((b) => b !== 'A0');
    }
  } else if (track === 'everyday' || track === 'workplace') {
    filtered = profile.bandOptions.filter((b) => b !== 'A0' && !EXAM_ONLY_BANDS.has(b));
  } else {
    filtered = [...profile.bandOptions];
  }
  return filtered.length > 0 ? filtered : [...profile.bandOptions];
}

export const BUILTIN_EN_PROFILE: LanguageProfile = {
  code: 'en',
  nameVi: 'Tiếng Anh',
  bcp47: 'en-US',
  speedUnit: 'wpm',
  phoneticsMode: 'none',
  defaultVoiceName: 'Aoede',
  bandOptions: [
    'A0',
    'A1',
    'A2',
    'B1',
    'B2',
    'C1',
    'C2',
    'IELTS 5.5',
    'IELTS 6.5',
    'IELTS 7.5',
    'IELTS 8.5',
    'TOEIC 140+',
    'TOEIC 180+',
  ],
  availableTracks: ['everyday', 'beginner', 'workplace', 'exam', 'byo'],
};

export const BUILTIN_ZH_PROFILE: LanguageProfile = {
  code: 'zh',
  nameVi: 'Tiếng Trung',
  bcp47: 'cmn-CN',
  speedUnit: 'spm',
  phoneticsMode: 'pinyin_lazy',
  defaultVoiceName: 'Kore',
  bandOptions: [
    'A0',
    'HSK 1',
    'HSK 2',
    'HSK 3',
    'HSK 4',
    'HSK 5',
    'HSK 6',
    'HSK 7',
    'HSK 8',
    'HSK 9',
  ],
  availableTracks: ['everyday', 'beginner', 'workplace', 'exam', 'byo'],
};

export const BUILTIN_JA_PROFILE: LanguageProfile = {
  code: 'ja',
  nameVi: 'Tiếng Nhật',
  bcp47: 'ja-JP',
  speedUnit: 'cpm',
  phoneticsMode: 'ruby_ast',
  defaultVoiceName: 'Aoede',
  bandOptions: ['A0', 'N5', 'N4', 'N3', 'N2', 'N1', 'N1+', 'J5', 'J4', 'J3', 'J2', 'J1', 'J1+'],
  availableTracks: ['everyday', 'beginner', 'workplace', 'exam', 'byo'],
};

export const BUILTIN_KO_PROFILE: LanguageProfile = {
  code: 'ko',
  nameVi: 'Tiếng Hàn',
  bcp47: 'ko-KR',
  speedUnit: 'spm',
  phoneticsMode: 'hangul_rr',
  defaultVoiceName: 'Kore',
  bandOptions: ['A0', 'TOPIK 1', 'TOPIK 2', 'TOPIK 3', 'TOPIK 4', 'TOPIK 5', 'TOPIK 6'],
  availableTracks: ['everyday', 'beginner', 'workplace', 'exam', 'byo'],
};

/** Optional constructor overrides for `LanguageRegistry` (primarily for testing lazy providers). */
export interface LanguageRegistryOptions {
  registerDefaults?: boolean;
  zhProvider?: PhoneticsProvider;
  jaProvider?: PhoneticsProvider;
  koProvider?: PhoneticsProvider;
}

function resolveDefaultProvider(mode: LanguageProfile['phoneticsMode']): PhoneticsProvider {
  if (mode === 'pinyin_lazy') {
    return new LazyZhPinyinProvider();
  }
  if (mode === 'ruby_ast') {
    return new JaRubyPhoneticsProvider();
  }
  if (mode === 'hangul_rr') {
    return new KoRomanizerProvider();
  }
  return new NoopPhoneticsProvider(mode);
}

/**
 * Central registry of supported target language profiles (`EN`, `ZH`, `JA`, `KO`, plus custom `FR-08`)
 * and their lazy-loaded phonetics/segmentation providers (`BR-10`, `ADR-004`).
 */
export class LanguageRegistry {
  private readonly profiles = new Map<LanguageCode, LanguageProfile>();
  private readonly providers = new Map<LanguageCode, PhoneticsProvider>();
  private readonly customCodes = new Set<LanguageCode>();

  constructor(options: LanguageRegistryOptions = {}) {
    if (options.registerDefaults ?? true) {
      this.register(BUILTIN_EN_PROFILE, new NoopPhoneticsProvider('none'));
      this.register(BUILTIN_ZH_PROFILE, options.zhProvider ?? new LazyZhPinyinProvider());
      this.register(BUILTIN_JA_PROFILE, options.jaProvider ?? new JaRubyPhoneticsProvider());
      this.register(BUILTIN_KO_PROFILE, options.koProvider ?? new KoRomanizerProvider());
    }
  }

  private registerValidated(validated: LanguageProfile, provider?: PhoneticsProvider): void {
    if (
      validated.code.length === 0 ||
      validated.code !== validated.code.trim() ||
      /\s/.test(validated.code) ||
      FORBIDDEN_RECORD_KEYS.has(validated.code)
    ) {
      throw createAppError('LL-CNT-702', {
        safeContext: { firstPath: 'code' },
      });
    }
    this.profiles.set(validated.code, validated);
    if (!BUILTIN_LANGUAGE_CODES.has(validated.code)) {
      this.customCodes.add(validated.code);
    }

    this.providers.set(validated.code, provider ?? resolveDefaultProvider(validated.phoneticsMode));
  }

  /** Validates (`LL-CNT-702`) and registers a language profile and optional phonetics provider. */
  register(profile: LanguageProfile, provider?: PhoneticsProvider): void {
    const validated = validateLanguageProfile(profile, false);
    this.registerValidated(validated, provider);
  }

  /** Validates (`LL-CNT-702`), rejecting built-ins & prototype keys, then registers custom profile. */
  registerCustomProfile(profile: LanguageProfile, provider?: PhoneticsProvider): LanguageProfile {
    const validated = validateLanguageProfile(profile, true);
    this.registerValidated(validated, provider);
    return validated;
  }

  /**
   * Parses and validates a custom `LanguageProfile` JSON string (`LL-CNT-702`),
   * then registers it in the registry (`FR-08`). Rejects reserved built-in language codes (`en`, `zh`, `ja`, `ko`).
   */
  registerCustomProfileJson(rawJson: string): LanguageProfile {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw createAppError('LL-CNT-702', {
        safeContext: { reason: 'invalid_json' },
      });
    }
    const validated = validateLanguageProfile(parsed, true);
    this.registerValidated(validated);
    return validated;
  }

  /** Lists all non-built-in custom language profiles registered via `registerCustomProfileJson()` / `register()`. */
  listCustomProfiles(): LanguageProfile[] {
    const custom: LanguageProfile[] = [];
    for (const code of this.customCodes) {
      const profile = this.profiles.get(code);
      if (profile) {
        custom.push(profile);
      }
    }
    return custom;
  }

  /** Unregisters a previously registered custom language profile (built-ins cannot be removed). */
  unregisterCustomProfile(code: LanguageCode): boolean {
    if (BUILTIN_LANGUAGE_CODES.has(code) || !this.customCodes.has(code)) {
      return false;
    }
    this.customCodes.delete(code);
    this.profiles.delete(code);
    this.providers.delete(code);
    return true;
  }

  /** Clears all non-built-in custom language profiles from the registry. */
  clearCustomProfiles(): void {
    for (const code of Array.from(this.customCodes)) {
      this.customCodes.delete(code);
      this.profiles.delete(code);
      this.providers.delete(code);
    }
  }

  /** Returns true if a language profile is registered for `code`. */
  has(code: LanguageCode): boolean {
    return this.profiles.has(code);
  }

  /** Returns the registered `LanguageProfile` for `code`, or `undefined`. */
  getProfile(code: LanguageCode): LanguageProfile | undefined {
    return this.profiles.get(code);
  }

  /** Returns the registered `LanguageProfile` for `code`, or throws `LL-CNT-702`. */
  requireProfile(code: LanguageCode): LanguageProfile {
    const profile = this.profiles.get(code);
    if (!profile) {
      throw createAppError('LL-CNT-702', {
        safeContext: { language: code },
      });
    }
    return profile;
  }

  /** Lists all registered language profiles. */
  listProfiles(): LanguageProfile[] {
    return Array.from(this.profiles.values());
  }

  /** Returns the phonetics provider for `code`, or throws `LL-CNT-702` if unregistered. */
  getPhoneticsProvider(code: LanguageCode): PhoneticsProvider {
    this.requireProfile(code);
    const provider = this.providers.get(code);
    if (!provider) {
      throw createAppError('LL-CNT-702', {
        safeContext: { language: code },
      });
    }
    return provider;
  }

  /** Resolves phonetics for `text` using the language's provider (lazy-loads `pinyin-pro` only for `zh`). */
  async getPhonetics(code: LanguageCode, text: string): Promise<string | undefined> {
    return this.getPhoneticsProvider(code).getPhonetics(text);
  }

  /** Segments `text` into words using the language's registered provider. */
  segmentWords(code: LanguageCode, text: string): string[] {
    return this.getPhoneticsProvider(code).segmentWords(text);
  }
}
