/**
 * English UI locale (`WP-3.9`, decision D-5): structure parity with `vi`, lazy loading, the `vi`
 * fallback while strings are still downloading, re-render notifications and boot restore.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const LOCALES_DIR = resolve(__dirname, '../../src/locales');
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;
/** Intentional self-names: the selector shows each language in its own language. */
const VIETNAMESE_ALLOWED = new Set(['uxSettings.appearance.languageVi']);
const VIETNAMESE_DIACRITICS =
  /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;

type Tree = { [key: string]: string | Tree };

function readTree(locale: string, file: string): Tree {
  return JSON.parse(readFileSync(resolve(LOCALES_DIR, locale, file), 'utf8')) as Tree;
}

function flatten(node: Tree, prefix: string, out = new Map<string, string>()) {
  for (const [key, value] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      out.set(path, value);
    } else {
      flatten(value, path, out);
    }
  }
  return out;
}

function placeholders(template: string): string {
  return [...new Set([...template.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]))].sort().join('|');
}

function jsonFiles(locale: string): string[] {
  return readdirSync(resolve(LOCALES_DIR, locale))
    .filter((f) => f.endsWith('.json'))
    .sort();
}

function importedFragments(file: string, dir: string): string[] {
  const source = readFileSync(resolve(LOCALES_DIR, file), 'utf8');
  return [
    ...source.matchAll(new RegExp(`^import (?!type)\\w+ from '\\./${dir}/([\\w.]+\\.json)'`, 'gm')),
  ]
    .map((m) => m[1])
    .sort();
}

function flatLocale(locale: string): Map<string, string> {
  const all = new Map<string, string>();
  for (const file of jsonFiles(locale)) {
    flatten(readTree(locale, file), file.split('.')[0], all);
  }
  return all;
}

describe('en fragments mirror vi (WP-3.9)', () => {
  it('has exactly the same fragment files as vi', () => {
    expect(jsonFiles('en')).toEqual(jsonFiles('vi'));
  });

  it('splits eager and lazy fragments exactly like vi (nothing of en in the entry chunk)', () => {
    const viEager = importedFragments('index.ts', 'vi');
    expect(importedFragments('en.ts', 'en')).toEqual(viEager);
    const viLazy = jsonFiles('vi').filter((f) => !viEager.includes(f));
    expect(importedFragments('en-lazy.ts', 'en')).toEqual(viLazy);
    // `index.ts` must only reach `en` through dynamic imports.
    const index = readFileSync(resolve(LOCALES_DIR, 'index.ts'), 'utf8');
    expect(index).not.toMatch(/from\s+['"]\.\/en(?:-lazy)?['"]/);
    expect(index).not.toMatch(/from\s+['"]\.\/en\//);
  });

  it('defines every vi key with the same placeholders and invents none', () => {
    const vi = flatLocale('vi');
    const en = flatLocale('en');
    const missing = [...vi.keys()].filter((k) => !en.has(k));
    expect(missing).toEqual([]);
    const drift = [...vi].filter(([k, v]) => placeholders(v) !== placeholders(en.get(k) ?? ''));
    expect(drift.map(([k]) => k)).toEqual([]);
    const extras = [...en.keys()].filter((k) => {
      if (vi.has(k)) {
        return false;
      }
      const base = k.replace(PLURAL_SUFFIX, '');
      return base === k || !(vi.has(base) || vi.has(`${base}_other`));
    });
    expect(extras).toEqual([]);
  });

  it('has no empty strings and no Vietnamese left over in en copy', () => {
    const leftovers: string[] = [];
    for (const [key, value] of flatLocale('en')) {
      expect(value.trim(), key).not.toBe('');
      if (VIETNAMESE_DIACRITICS.test(value) && !VIETNAMESE_ALLOWED.has(key)) {
        leftovers.push(`${key}: ${value}`);
      }
    }
    expect(leftovers).toEqual([]);
  });

  it('covers every AppError messageKey in en', () => {
    const catalog = readFileSync(resolve(__dirname, '../../src/core/errors/AppError.ts'), 'utf8');
    const keys = [...catalog.matchAll(/messageKey: '(err\.[\w.]+)'/g)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(40);
    const en = flatLocale('en');
    expect(keys.filter((k) => !en.has(k))).toEqual([]);
  });
});

describe('en runtime loading (WP-3.9)', () => {
  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps vi by default and never leaks en strings before it is loaded', async () => {
    const locales = await import('../../src/locales');
    expect(locales.getLocale()).toBe('vi');
    locales.setLocale('en'); // not registered yet: ignored, never a raw key
    expect(locales.getLocale()).toBe('vi');
    expect(locales.t('nav.settings')).toBe('Cài đặt');
  });

  it('loadLocale(en) activates English for eager and lazy keys without touching vi', async () => {
    const locales = await import('../../src/locales');
    await expect(locales.loadLocale('en')).resolves.toBe(true);
    expect(locales.getLocale()).toBe('en');
    expect(locales.t('nav.settings')).toBe('Settings');
    expect(locales.t('uxSettings.appearance.languageLabel')).toBe('Interface language');
    expect(locales.t('app.versionLabel', { version: '1.2.3' })).toBe('Version 1.2.3');
    await import('../../src/locales/lazy/settings'); // the lazy vi register module of Settings
    await expect(locales.loadLocale('vi')).resolves.toBe(true);
    expect(locales.t('nav.settings')).toBe('Cài đặt');
    expect(locales.t('uxSettings.appearance.languageLabel')).toBe('Ngôn ngữ giao diện');
  });

  it('uses English plural forms (`_one`/`_other`) and vi keeps `_other` only', async () => {
    const locales = await import('../../src/locales');
    await locales.loadLocale('en');
    expect(locales.t('uxPrimitives.tabs.badgeCount', { count: 1 })).toBe('1 item');
    expect(locales.t('uxPrimitives.tabs.badgeCount', { count: 3 })).toBe('3 items');
    expect(locales.t('uxReview.bank.dueBar', { count: 1 })).toBe('1 mistake due today');
    expect(locales.t('uxReview.bank.dueBar', { count: 4 })).toBe('4 mistakes due today');
    expect(locales.t('uxReview.bank.dueBar', { count: 0 })).toBe('0 mistakes due today');
    await locales.loadLocale('vi');
    expect(locales.t('uxPrimitives.tabs.badgeCount', { count: 1 })).toBe('1 mục');
  });

  it('falls back to vi (never a raw key) while the lazy part downloads, then re-renders', async () => {
    const locales = await import('../../src/locales');
    await import('../../src/locales/lazy/settings');
    let releaseLazy: () => void = () => undefined;
    const lazyGate = new Promise<void>((resolve) => {
      releaseLazy = resolve;
    });
    const realLazy = locales.LOCALE_LAZY_LOADERS.en;
    locales.LOCALE_LAZY_LOADERS.en = async () => {
      await lazyGate;
      return realLazy();
    };
    const listener = vi.fn();
    locales.subscribeLocale(listener);
    const versionBefore = locales.getLocaleVersion();

    // Boot path: the eager part unblocks activation, the lazy part is still in flight.
    await expect(locales.loadLocale('en', { waitForLazy: false })).resolves.toBe(true);
    expect(locales.getLocale()).toBe('en');
    expect(locales.t('nav.settings')).toBe('Settings');
    const lazyKey = 'uxSettings.groups.connect.title';
    expect(locales.t(lazyKey as never)).toBe('Kết nối AI'); // vi fallback, not 'uxSettings.groups…'
    const afterActivate = listener.mock.calls.length;
    expect(locales.getLocaleVersion()).toBeGreaterThan(versionBefore);

    releaseLazy();
    await vi.waitFor(() => expect(locales.t(lazyKey as never)).toBe('Connect AI'));
    expect(listener.mock.calls.length).toBeGreaterThan(afterActivate);
  });

  it('waits for the lazy part when the user switches (no vi flash on lazy screens)', async () => {
    const locales = await import('../../src/locales');
    await locales.loadLocale('en');
    expect(locales.t('uxDebrief.hero.todayTitle')).toBe('Today');
    expect(locales.t('components.mistakeBankPanel.title')).toBe('Mistake log');
  });

  it('does not notify when switching to the already active locale and survives a failing loader', async () => {
    const locales = await import('../../src/locales');
    const listener = vi.fn();
    locales.subscribeLocale(listener);
    locales.setLocale('vi');
    expect(listener).not.toHaveBeenCalled();

    locales.LOCALE_LOADERS.en = () => Promise.reject(new Error('offline'));
    await expect(locales.loadLocale('en')).resolves.toBe(false);
    expect(locales.getLocale()).toBe('vi');
    expect(locales.t('nav.settings')).toBe('Cài đặt');
  });

  it('keeps every vi lazy fragment resolvable in en after loadLocale', async () => {
    const locales = await import('../../src/locales');
    await locales.loadLocale('en');
    const en = flatLocale('en');
    for (const file of jsonFiles('vi')) {
      const ns = file.split('.')[0];
      const [key] =
        [...flatten(readTree('en', file), ns)].find(([k]) => !PLURAL_SUFFIX.test(k)) ?? [];
      expect(key, file).toBeDefined();
      expect(locales.t(key as never), key).toBe(en.get(key as string));
    }
  });
});

describe('UI language boot restore (WP-3.9)', () => {
  beforeEach(() => {
    vi.resetModules();
    globalThis.localStorage.clear();
  });
  afterEach(() => {
    globalThis.localStorage.clear();
  });

  it('mounts synchronously (null) when nothing is saved or the saved language is vi', async () => {
    const boot = await import('../../src/locales/uiLanguage');
    expect(boot.prepareBootLocale()).toBeNull();
    globalThis.localStorage.setItem(boot.LOCALE_MIRROR_KEY, 'vi');
    expect(boot.prepareBootLocale()).toBeNull();
    globalThis.localStorage.setItem(boot.LOCALE_MIRROR_KEY, 'xx');
    expect(boot.readLocaleMirror()).toBeNull();
  });

  it('restores a saved English choice before first paint and mirrors switches', async () => {
    const locales = await import('../../src/locales');
    const boot = await import('../../src/locales/uiLanguage');
    globalThis.localStorage.setItem(boot.LOCALE_MIRROR_KEY, 'en');
    const pending = boot.prepareBootLocale();
    expect(pending).not.toBeNull();
    await pending;
    expect(locales.getLocale()).toBe('en');
    expect(locales.t('nav.explore')).toBe('Explore');

    await boot.applyUiLanguage('vi');
    expect(globalThis.localStorage.getItem(boot.LOCALE_MIRROR_KEY)).toBe('vi');
    expect(locales.getLocale()).toBe('vi');
  });

  it('paints in vi after the boot timeout but still switches when the download finishes', async () => {
    const locales = await import('../../src/locales');
    const boot = await import('../../src/locales/uiLanguage');
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const realEager = locales.LOCALE_LOADERS.en;
    locales.LOCALE_LOADERS.en = async () => {
      await gate;
      return realEager();
    };
    globalThis.localStorage.setItem(boot.LOCALE_MIRROR_KEY, 'en');
    vi.useFakeTimers();
    const pending = boot.prepareBootLocale() as Promise<void>;
    await vi.advanceTimersByTimeAsync(boot.BOOT_LOCALE_TIMEOUT_MS);
    await pending;
    expect(locales.getLocale()).toBe('vi');
    vi.useRealTimers();
    release();
    await vi.waitFor(() => expect(locales.getLocale()).toBe('en'));
  });
});
