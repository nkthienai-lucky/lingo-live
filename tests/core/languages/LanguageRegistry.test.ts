import { describe, expect, it, vi } from 'vitest';
import { LingoAppError } from '../../../src/core/errors/AppError';
import { LanguageRegistry } from '../../../src/core/languages/LanguageRegistry';
import {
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
});
