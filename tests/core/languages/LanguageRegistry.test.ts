import { afterEach, describe, expect, it, vi } from 'vitest';
import { LingoAppError } from '../../../src/core/errors/AppError';
import {
  BUILTIN_EN_PROFILE,
  BUILTIN_JA_PROFILE,
  BUILTIN_KO_PROFILE,
  BUILTIN_ZH_PROFILE,
  LanguageRegistry,
  deriveTrackFromCatalog,
  getAllowedBandsForTrack,
  getCatalogLevelsForLanguage,
  mapBandToCatalogLevel,
  mapCatalogLevelToTargetBand,
  mapCefrToTargetBand,
  resolveSituationNativeLevel,
} from '../../../src/core/languages/LanguageRegistry';
import {
  JaRubyPhoneticsProvider,
  KoRomanizerProvider,
  LazyZhPinyinProvider,
  NoopPhoneticsProvider,
  type PinyinProLoader,
} from '../../../src/core/languages/PhoneticsProvider';
import type { LanguageProfile } from '../../../src/core/storage/types';

describe('LanguageRegistry & Lazy ZH Pinyin (TC-23, BR-10, ADR-004)', () => {
  it('never imports pinyin-pro at module load, registry init, or EN usage, and loads it only on ZH', async () => {
    vi.resetModules();
    const pinyinMock = vi.fn(() => 'nǐ hǎo');
    const moduleFactory = vi.fn(() => ({ pinyin: pinyinMock }));
    vi.doMock('pinyin-pro', moduleFactory);

    const { LanguageRegistry: FreshRegistry } =
      await import('../../../src/core/languages/LanguageRegistry');
    const registry = new FreshRegistry();
    expect(moduleFactory).not.toHaveBeenCalled();

    await expect(registry.getPhonetics('en', 'Hello world')).resolves.toBeUndefined();
    expect(moduleFactory).not.toHaveBeenCalled();
    expect(pinyinMock).not.toHaveBeenCalled();

    await expect(registry.getPhonetics('zh', '你好')).resolves.toBe('nǐ hǎo');
    expect(moduleFactory).toHaveBeenCalledTimes(1);
    expect(pinyinMock).toHaveBeenCalledWith('你好', { toneType: 'symbol' });

    vi.doUnmock('pinyin-pro');
    vi.resetModules();
  });

  it('caches dynamic pinyin-pro loader and skips loading on empty ZH input', async () => {
    const loaderSpy = vi.fn<PinyinProLoader>(async () => ({
      pinyin: (text: string) => `mock:${text}`,
    }));

    const registry = new LanguageRegistry({
      zhProvider: new LazyZhPinyinProvider(loaderSpy),
    });

    expect(registry.has('en')).toBe(true);
    expect(registry.has('zh')).toBe(true);
    expect(loaderSpy).not.toHaveBeenCalled();

    expect(await registry.getPhonetics('en', 'Hello world')).toBeUndefined();
    expect(loaderSpy).not.toHaveBeenCalled();

    expect(await registry.getPhonetics('zh', '   ')).toBeUndefined();
    expect(loaderSpy).not.toHaveBeenCalled();

    expect(await registry.getPhonetics('zh', '你好')).toBe('mock:你好');
    expect(await registry.getPhonetics('zh', '谢谢')).toBe('mock:谢谢');
    expect(loaderSpy).toHaveBeenCalledTimes(1);
  });

  it('clears cached modulePromise when pinyin-pro loader rejects transiently so subsequent calls retry', async () => {
    const loaderSpy = vi
      .fn<PinyinProLoader>()
      .mockRejectedValueOnce(new Error('Transient network failure'))
      .mockResolvedValueOnce({
        pinyin: (text: string) => `recovered:${text}`,
      });

    const provider = new LazyZhPinyinProvider(loaderSpy);
    await expect(provider.getPhonetics('你好')).rejects.toThrow('Transient network failure');
    await expect(provider.getPhonetics('你好')).resolves.toBe('recovered:你好');
    expect(loaderSpy).toHaveBeenCalledTimes(2);
  });

  it('dynamically imports real pinyin-pro for zh and returns tone-marked Pinyin ("nǐ hǎo" for "你好")', async () => {
    const registry = new LanguageRegistry();
    expect(registry.getProfile('en')?.bcp47).toBe('en-US');
    expect(registry.getProfile('zh')?.bcp47).toBe('cmn-CN');
    expect(registry.getProfile('zh')?.phoneticsMode).toBe('pinyin_lazy');

    const result = await registry.getPhonetics('zh', '你好');
    expect(result).toBe('nǐ hǎo');
  });

  it('supports word segmentation for ZH and EN, custom profile registration with Zod validation, and AppError on unknown codes', () => {
    const registry = new LanguageRegistry();

    const zhWords = registry.segmentWords('zh', '我喜欢学习中文');
    expect(zhWords.length).toBeGreaterThan(0);
    expect(zhWords.join('')).toBe('我喜欢学习中文');

    const enWords = registry.segmentWords('en', 'Hello, world!');
    expect(enWords).toEqual(['Hello,', 'world!']);

    const jaProfile: LanguageProfile = {
      code: 'ja',
      nameVi: 'Tiếng Nhật',
      bcp47: 'ja-JP',
      speedUnit: 'cpm',
      phoneticsMode: 'ruby_ast',
      defaultVoiceName: 'Aoede',
      bandOptions: ['N5', 'N4', 'N3'],
      availableTracks: ['everyday', 'workplace'],
    };
    registry.register(jaProfile, new NoopPhoneticsProvider('ruby_ast'));
    expect(registry.requireProfile('ja').speedUnit).toBe('cpm');

    expect(() =>
      registry.register({
        code: '',
        nameVi: 'Invalid',
        bcp47: 'xx',
        speedUnit: 'wpm',
        phoneticsMode: 'none',
        defaultVoiceName: 'Aoede',
        bandOptions: [],
        availableTracks: [],
      }),
    ).toThrow(LingoAppError);

    expect(() => registry.requireProfile('fr')).toThrow(LingoAppError);
    try {
      registry.requireProfile('fr');
    } catch (err) {
      expect((err as LingoAppError).code).toBe('LL-CNT-702');
    }
  });

  describe('M2 Built-in JA/KO Profiles, Providers & Custom Profile JSON (FR-08)', () => {
    const originalSegmenter = Intl.Segmenter;

    afterEach(() => {
      Object.defineProperty(Intl, 'Segmenter', {
        value: originalSegmenter,
        configurable: true,
        writable: true,
      });
    });

    it('registers BUILTIN_JA_PROFILE and BUILTIN_KO_PROFILE and adds beginner + byo tracks to EN/ZH', () => {
      const registry = new LanguageRegistry();
      const profiles = registry.listProfiles();
      expect(profiles.map((p) => p.code)).toEqual(['en', 'zh', 'ja', 'ko']);

      expect(BUILTIN_EN_PROFILE.availableTracks).toEqual(
        expect.arrayContaining(['beginner', 'everyday', 'workplace', 'exam', 'byo']),
      );
      expect(BUILTIN_ZH_PROFILE.availableTracks).toEqual(
        expect.arrayContaining(['beginner', 'everyday', 'workplace', 'exam', 'byo']),
      );

      expect(BUILTIN_JA_PROFILE.speedUnit).toBe('cpm');
      expect(BUILTIN_JA_PROFILE.phoneticsMode).toBe('ruby_ast');
      expect(BUILTIN_JA_PROFILE.bandOptions).toEqual(
        expect.arrayContaining(['N5', 'N4', 'N3', 'N2', 'N1', 'J5', 'J1+']),
      );
      expect(BUILTIN_JA_PROFILE.availableTracks).toEqual(
        expect.arrayContaining(['beginner', 'everyday', 'workplace', 'exam', 'byo']),
      );

      expect(BUILTIN_KO_PROFILE.speedUnit).toBe('spm');
      expect(BUILTIN_KO_PROFILE.phoneticsMode).toBe('hangul_rr');
      expect(BUILTIN_KO_PROFILE.bandOptions).toEqual(
        expect.arrayContaining(['TOPIK 1', 'TOPIK 2', 'TOPIK 3', 'TOPIK 4', 'TOPIK 5', 'TOPIK 6']),
      );
      expect(BUILTIN_KO_PROFILE.availableTracks).toEqual(
        expect.arrayContaining(['beginner', 'everyday', 'workplace', 'exam', 'byo']),
      );

      expect(getAllowedBandsForTrack(BUILTIN_EN_PROFILE, 'exam', 'ielts_speaking')).toEqual([
        'B1',
        'B2',
        'C1',
        'C2',
        'IELTS 5.5',
        'IELTS 6.5',
        'IELTS 7.5',
        'IELTS 8.5',
      ]);
      expect(getAllowedBandsForTrack(BUILTIN_JA_PROFILE, 'beginner')).toEqual(['A0', 'N5']);
      expect(getAllowedBandsForTrack(BUILTIN_JA_PROFILE, 'everyday')).toEqual([
        'N5',
        'N4',
        'N3',
        'N2',
        'N1',
        'N1+',
      ]);
      expect(getAllowedBandsForTrack(BUILTIN_JA_PROFILE, 'exam')).toEqual([
        'J5',
        'J4',
        'J3',
        'J2',
        'J1',
        'J1+',
      ]);
      expect(getAllowedBandsForTrack(BUILTIN_JA_PROFILE, 'exam', 'bjt')).toEqual([
        'J5',
        'J4',
        'J3',
        'J2',
        'J1',
        'J1+',
      ]);
      expect(getAllowedBandsForTrack(BUILTIN_KO_PROFILE, 'beginner')).toEqual(['A0', 'TOPIK 1']);
      expect(getAllowedBandsForTrack(BUILTIN_KO_PROFILE, 'exam', 'topik_speaking')).toEqual([
        'TOPIK 1',
        'TOPIK 2',
        'TOPIK 3',
        'TOPIK 4',
        'TOPIK 5',
        'TOPIK 6',
      ]);
    });

    it('provides JaRubyPhoneticsProvider and KoRomanizerProvider with Intl.Segmenter and safe fallbacks', async () => {
      const registry = new LanguageRegistry();
      const jaProvider = registry.getPhoneticsProvider('ja');
      const koProvider = registry.getPhoneticsProvider('ko');

      expect(jaProvider).toBeInstanceOf(JaRubyPhoneticsProvider);
      expect(jaProvider.mode).toBe('ruby_ast');
      expect(koProvider).toBeInstanceOf(KoRomanizerProvider);
      expect(koProvider.mode).toBe('hangul_rr');

      await expect(registry.getPhonetics('ja', '{会議|かいぎ}です')).resolves.toBe('かいぎです');
      await expect(registry.getPhonetics('ja', '会議です')).resolves.toBeUndefined();
      expect((jaProvider as JaRubyPhoneticsProvider).parseRuby('{会議|かいぎ}').segments).toEqual([
        { type: 'ruby', base: '会議', rt: 'かいぎ' },
      ]);

      await expect(registry.getPhonetics('ko', '감사합니다')).resolves.toBe('gam-sa-ham-ni-da');
      await expect(registry.getPhonetics('ko', '   ')).resolves.toBeUndefined();

      expect(registry.segmentWords('ja', '{明日|あした}の{会議|かいぎ}').join('')).toBe(
        '明日の会議',
      );
      expect(registry.segmentWords('ko', '한국어 공부')).toEqual(['한국어', '공부']);

      Object.defineProperty(Intl, 'Segmenter', {
        value: undefined,
        configurable: true,
        writable: true,
      });
      expect(registry.segmentWords('ja', '明日 会議')).toEqual(['明日', '会議']);
      expect(registry.segmentWords('ko', '한국어 공부')).toEqual(['한국어', '공부']);
    });

    it('validates and registers custom LanguageProfile JSON via registerCustomProfileJson and lists via listCustomProfiles', () => {
      const registry = new LanguageRegistry();
      expect(registry.listCustomProfiles()).toEqual([]);

      const customJson = JSON.stringify({
        code: 'fr',
        nameVi: 'Tiếng Pháp',
        bcp47: 'fr-FR',
        speedUnit: 'wpm',
        phoneticsMode: 'none',
        defaultVoiceName: 'Aoede',
        bandOptions: ['A0', 'A1', 'A2', 'B1', 'B2'],
        availableTracks: ['beginner', 'everyday', 'workplace', 'byo'],
      });

      const registered = registry.registerCustomProfileJson(customJson);
      expect(registered.code).toBe('fr');
      expect(registry.has('fr')).toBe(true);
      expect(registry.listCustomProfiles()).toEqual([registered]);

      expect(() => registry.registerCustomProfileJson('{invalid json')).toThrow(LingoAppError);
      try {
        registry.registerCustomProfileJson(JSON.stringify({ code: '', nameVi: 'Bad' }));
      } catch (err) {
        expect((err as LingoAppError).code).toBe('LL-CNT-702');
      }

      // Rejects reserved built-in language codes and untrimmed/whitespace codes
      for (const badCode of ['ja', 'en', ' fr ', 'fr en']) {
        const badJson = JSON.stringify({
          code: badCode,
          nameVi: 'Bad',
          bcp47: 'xx-XX',
          speedUnit: 'wpm',
          phoneticsMode: 'none',
          defaultVoiceName: 'Aoede',
          bandOptions: ['A1'],
          availableTracks: ['everyday'],
        });
        expect(() => registry.registerCustomProfileJson(badJson)).toThrow(LingoAppError);
      }

      expect(() =>
        registry.register({
          code: ' fr ',
          nameVi: 'Untrimmed',
          bcp47: 'fr-FR',
          speedUnit: 'wpm',
          phoneticsMode: 'none',
          defaultVoiceName: 'Aoede',
          bandOptions: ['A1'],
          availableTracks: ['everyday'],
        }),
      ).toThrow(LingoAppError);
      expect(registry.listCustomProfiles()).toEqual([registered]);
    });
  });

  describe('M4 CEFR A1 Support, Track Derivation & Target Band Mapping', () => {
    it('includes A1 in BUILTIN_EN_PROFILE.bandOptions and allows A1 on beginner and everyday tracks', () => {
      expect(BUILTIN_EN_PROFILE.bandOptions).toContain('A1');
      expect(getAllowedBandsForTrack(BUILTIN_EN_PROFILE, 'beginner')).toEqual(['A0', 'A1']);
      expect(getAllowedBandsForTrack(BUILTIN_EN_PROFILE, 'everyday')).toEqual([
        'A1',
        'A2',
        'B1',
        'B2',
        'C1',
        'C2',
      ]);
      expect(getAllowedBandsForTrack(BUILTIN_JA_PROFILE, 'beginner')).toEqual(['A0', 'N5']);
      expect(getAllowedBandsForTrack(BUILTIN_KO_PROFILE, 'beginner')).toEqual(['A0', 'TOPIK 1']);
    });

    it('derives beginner/workplace/everyday tracks from CEFR level and domain', () => {
      expect(deriveTrackFromCatalog('A0', 'workplace_meetings')).toBe('beginner');
      expect(deriveTrackFromCatalog('A1', 'job_interview')).toBe('beginner');
      expect(deriveTrackFromCatalog('B1', 'workplace_meetings')).toBe('workplace');
      expect(deriveTrackFromCatalog('B2', 'job_interview')).toBe('workplace');
      expect(deriveTrackFromCatalog('C1', 'business_negotiation')).toBe('workplace');
      expect(deriveTrackFromCatalog('B1', 'tech_projects')).toBe('workplace');
      expect(deriveTrackFromCatalog('B1', 'daily_life')).toBe('everyday');
      expect(deriveTrackFromCatalog('C1', 'society_debate')).toBe('everyday');
    });

    it('maps CEFR levels to native target bands across EN, ZH, JA, KO and unknown fallback', () => {
      expect(mapCefrToTargetBand('en', 'A1')).toBe('A1');
      expect(mapCefrToTargetBand('en', 'C1')).toBe('C1');
      expect(mapCefrToTargetBand('en', 'C2')).toBe('C2');
      expect(mapCefrToTargetBand('zh', 'A0')).toBe('A0');
      expect(mapCefrToTargetBand('zh', 'A1')).toBe('HSK 1');
      expect(mapCefrToTargetBand('zh', 'A2')).toBe('HSK 2');
      expect(mapCefrToTargetBand('zh', 'B1')).toBe('HSK 3');
      expect(mapCefrToTargetBand('zh', 'B2')).toBe('HSK 5');
      expect(mapCefrToTargetBand('zh', 'C1')).toBe('HSK 6');
      expect(mapCefrToTargetBand('zh', 'C2')).toBe('HSK 7');
      expect(mapCefrToTargetBand('ja', 'A1')).toBe('N5');
      expect(mapCefrToTargetBand('ja', 'C1')).toBe('N1');
      expect(mapCefrToTargetBand('ja', 'C2')).toBe('N1+');
      expect(mapCefrToTargetBand('ko', 'A1')).toBe('TOPIK 1');
      expect(mapCefrToTargetBand('ko', 'B1')).toBe('TOPIK 3');
      expect(mapCefrToTargetBand('ko', 'B2')).toBe('TOPIK 5');
      expect(mapCefrToTargetBand('ko', 'C1')).toBe('TOPIK 6');
      expect(mapCefrToTargetBand('fr', 'B2')).toBe('B2');
    });

    it('provides native catalog level systems (EN A0-C2, ZH HSK 1-9, JA N5-N1+, KO TOPIK 1-6) and preserves HSK 7-9 bands', () => {
      expect(getCatalogLevelsForLanguage('en').map((l) => l.key)).toEqual([
        'A0',
        'A1',
        'A2',
        'B1',
        'B2',
        'C1',
        'C2',
      ]);
      expect(getCatalogLevelsForLanguage('zh').map((l) => l.key)).toEqual([
        'A0',
        'HSK 1',
        'HSK 2',
        'HSK 3',
        'HSK 4',
        'HSK 5',
        'HSK 6',
        'HSK 7-9',
      ]);
      expect(getCatalogLevelsForLanguage('ja').map((l) => l.key)).toEqual([
        'A0',
        'N5',
        'N4',
        'N3',
        'N2',
        'N1',
        'N1+',
      ]);
      expect(getCatalogLevelsForLanguage('ko').map((l) => l.key)).toEqual([
        'A0',
        'TOPIK 1',
        'TOPIK 2',
        'TOPIK 3',
        'TOPIK 4',
        'TOPIK 5',
        'TOPIK 6',
      ]);

      expect(mapBandToCatalogLevel('zh', 'HSK 1-2')).toBe('HSK 1');
      expect(mapBandToCatalogLevel('zh', 'HSK 9')).toBe('HSK 7-9');
      expect(mapBandToCatalogLevel('ja', 'J1+')).toBe('N1+');
      expect(mapBandToCatalogLevel('ko', 'TOPIK 3')).toBe('TOPIK 3');
      expect(mapBandToCatalogLevel('en', 'IELTS 8.5')).toBe('C2');

      expect(mapCatalogLevelToTargetBand('zh', 'HSK 7-9', 'HSK 9')).toBe('HSK 9');
      expect(mapCatalogLevelToTargetBand('zh', 'HSK 7-9', 'HSK 3')).toBe('HSK 7');
      expect(resolveSituationNativeLevel({ language: 'zh', level: 'C2' })).toBe('HSK 7-9');
      expect(
        resolveSituationNativeLevel({ language: 'ko', level: 'B1', nativeLevel: 'TOPIK 3' }),
      ).toBe('TOPIK 3');
    });
  });
});
