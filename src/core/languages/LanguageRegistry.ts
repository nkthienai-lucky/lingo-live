import { createAppError } from '../errors/AppError';
import { BUILTIN_LANGUAGE_CODES, FORBIDDEN_RECORD_KEYS } from '../storage/constants';
import type {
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

const BEGINNER_BANDS = new Set(['A0', 'A1', 'HSK 1-2', 'N5', 'TOPIK I', 'TOPIK 1']);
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

const CEFR_TO_BAND_BY_LANGUAGE: Record<string, Record<CefrLevel, string>> = {
  en: {
    A0: 'A0',
    A1: 'A1',
    A2: 'A2',
    B1: 'B1',
    B2: 'B2',
    C1: 'C1',
  },
  zh: {
    A0: 'A0',
    A1: 'HSK 1-2',
    A2: 'HSK 1-2',
    B1: 'HSK 3',
    B2: 'HSK 5',
    C1: 'HSK 6',
  },
  ja: {
    A0: 'A0',
    A1: 'N5',
    A2: 'N4',
    B1: 'N3',
    B2: 'N2',
    C1: 'N1',
  },
  ko: {
    A0: 'A0',
    A1: 'TOPIK 1',
    A2: 'TOPIK 2',
    B1: 'TOPIK 3',
    B2: 'TOPIK 5',
    C1: 'TOPIK 6',
  },
};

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
  'TOEIC 140+',
  'J5',
  'J4',
  'J3',
  'J2',
  'J1',
  'J1+',
]);
const TOEIC_BANDS = new Set(['B1', 'B2', 'C1', 'TOEIC 140+']);
const IELTS_BANDS = new Set(['B1', 'B2', 'C1', 'IELTS 5.5', 'IELTS 6.5', 'IELTS 7.5']);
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
    'IELTS 5.5',
    'IELTS 6.5',
    'IELTS 7.5',
    'TOEIC 140+',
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
  bandOptions: ['A0', 'HSK 1-2', 'HSK 3', 'HSK 4', 'HSK 5', 'HSK 6'],
  availableTracks: ['everyday', 'beginner', 'workplace', 'exam', 'byo'],
};

export const BUILTIN_JA_PROFILE: LanguageProfile = {
  code: 'ja',
  nameVi: 'Tiếng Nhật',
  bcp47: 'ja-JP',
  speedUnit: 'cpm',
  phoneticsMode: 'ruby_ast',
  defaultVoiceName: 'Aoede',
  bandOptions: ['A0', 'N5', 'N4', 'N3', 'N2', 'N1', 'J5', 'J4', 'J3', 'J2', 'J1', 'J1+'],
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
