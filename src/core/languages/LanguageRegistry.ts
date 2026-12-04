import { createAppError } from '../errors/AppError';
import { LanguageProfileSchema, parseWithSchema } from '../storage/schemas';
import type { LanguageCode, LanguageProfile } from '../storage/types';
import {
  LazyZhPinyinProvider,
  NoopPhoneticsProvider,
  type PhoneticsProvider,
} from './PhoneticsProvider';

export const BUILTIN_EN_PROFILE: LanguageProfile = {
  code: 'en',
  nameVi: 'Tiếng Anh',
  bcp47: 'en-US',
  speedUnit: 'wpm',
  phoneticsMode: 'none',
  defaultVoiceName: 'Aoede',
  bandOptions: ['A0', 'A2', 'B1', 'B2', 'C1', 'IELTS 5.5', 'IELTS 6.5', 'IELTS 7.5', 'TOEIC 140+'],
  availableTracks: ['everyday', 'workplace', 'exam'],
};

export const BUILTIN_ZH_PROFILE: LanguageProfile = {
  code: 'zh',
  nameVi: 'Tiếng Trung',
  bcp47: 'cmn-CN',
  speedUnit: 'spm',
  phoneticsMode: 'pinyin_lazy',
  defaultVoiceName: 'Kore',
  bandOptions: ['A0', 'HSK 1-2', 'HSK 3', 'HSK 4', 'HSK 5', 'HSK 6'],
  availableTracks: ['everyday', 'workplace', 'exam'],
};

/** Optional constructor overrides for `LanguageRegistry` (primarily for testing lazy providers). */
export interface LanguageRegistryOptions {
  registerDefaults?: boolean;
  zhProvider?: PhoneticsProvider;
}

/**
 * Central registry of supported target language profiles (`EN`, `ZH`, plus M2 `JA`/`KO`/custom)
 * and their lazy-loaded phonetics/segmentation providers (`BR-10`, `ADR-004`).
 */
export class LanguageRegistry {
  private readonly profiles = new Map<LanguageCode, LanguageProfile>();
  private readonly providers = new Map<LanguageCode, PhoneticsProvider>();

  constructor(options: LanguageRegistryOptions = {}) {
    if (options.registerDefaults ?? true) {
      this.register(BUILTIN_EN_PROFILE, new NoopPhoneticsProvider('none'));
      this.register(BUILTIN_ZH_PROFILE, options.zhProvider ?? new LazyZhPinyinProvider());
    }
  }

  /** Validates via Zod (`LL-CNT-702`) and registers a language profile and optional phonetics provider. */
  register(profile: LanguageProfile, provider?: PhoneticsProvider): void {
    const validated = parseWithSchema(LanguageProfileSchema, profile, 'LL-CNT-702');
    this.profiles.set(validated.code, validated);

    if (provider) {
      this.providers.set(validated.code, provider);
      return;
    }

    if (validated.phoneticsMode === 'pinyin_lazy') {
      this.providers.set(validated.code, new LazyZhPinyinProvider());
    } else {
      this.providers.set(validated.code, new NoopPhoneticsProvider(validated.phoneticsMode));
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
