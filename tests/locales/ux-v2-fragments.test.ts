import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  getLocale,
  loadLocale,
  registerLocale,
  setLocale,
  t,
  viDictionary,
  type LocaleKey,
} from '../../src/locales';

const LOCALES_DIR = resolve(__dirname, '../../src/locales');
const FRAGMENT_DIR = resolve(LOCALES_DIR, 'vi');

/** Namespaces that already carried strings before the split (frozen by `WP-1.0`). */
const EXISTING_NAMESPACES = [
  'settingsRecovery',
  'retellMask',
  'app',
  'nav',
  'screens',
  'components',
  'stageMic',
  'shortcuts',
  'exam',
  'errors',
  'debriefTrust',
  'err',
];

/** Empty fragments reserved for the UI/UX v2 work packages (`PLAN-UX-V2` §1.4). */
const RESERVED_NAMESPACES = [
  'uxOverlay',
  'uxPrimitives',
  'uxShell',
  'uxMic',
  'uxStage',
  'uxDebrief',
  'uxSettings',
  'uxMode',
  'uxDrill',
  'uxNav',
  'uxHome',
  'uxOnboarding',
  'uxReview',
  'uxProgress',
  'uxPlatform',
];

function flatten(node: unknown, prefix = '', out: Record<string, string> = {}) {
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      out[path] = value;
    } else {
      flatten(value, path, out);
    }
  }
  return out;
}

describe('vi locale fragments (WP-1.0, UX-XC-20)', () => {
  const snapshot = JSON.parse(
    readFileSync(resolve(__dirname, 'fixtures/vi-flat-snapshot.json'), 'utf8'),
  ) as Record<string, string>;

  it('has one JSON fragment per namespace and no monolithic vi.json', () => {
    expect(existsSync(resolve(LOCALES_DIR, 'vi.json'))).toBe(false);
    const files = readdirSync(FRAGMENT_DIR)
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.replace(/\.json$/, ''))
      .sort();
    expect(files).toEqual([...EXISTING_NAMESPACES, ...RESERVED_NAMESPACES].sort());
  });

  it('keeps every reserved fragment empty so work packages can add keys without conflicts', () => {
    for (const ns of RESERVED_NAMESPACES) {
      const raw = JSON.parse(readFileSync(resolve(FRAGMENT_DIR, `${ns}.json`), 'utf8'));
      expect(raw, ns).toEqual({});
    }
  });

  it('preserves every key -> value pair of the original vi.json (573 strings)', () => {
    expect(Object.keys(snapshot)).toHaveLength(573);
    expect(flatten(viDictionary)).toEqual(snapshot);
    for (const [key, value] of Object.entries(snapshot)) {
      expect(t(key as LocaleKey)).toBe(value);
    }
  });

  it('merges fragments as top-level namespaces', () => {
    expect(Object.keys(viDictionary).sort()).toEqual(
      [...EXISTING_NAMESPACES, ...RESERVED_NAMESPACES].sort(),
    );
  });
});

describe('t() plural + dynamic locale infrastructure (UX-XC-20)', () => {
  afterEach(() => {
    setLocale('vi');
  });

  it('defaults to vi', () => {
    expect(getLocale()).toBe('vi');
  });

  it('resolves `<key>_other` for vi when a numeric count is passed', () => {
    registerLocale('vi-x-demo', { demo: { items_other: '{{count}} mục' } });
    setLocale('vi-x-demo');
    // @ts-expect-error demo keys are registered at runtime only
    expect(t('demo.items', { count: 4 })).toBe('4 mục');
  });

  it('uses Intl.PluralRules categories for registered locales and falls back to _other', () => {
    registerLocale('xx-en', {
      demo: { n_one: '{{count}} item', n_other: '{{count}} items', only_other: 'many {{count}}' },
    });
    setLocale('xx-en');
    // @ts-expect-error runtime-only keys
    expect(t('demo.n', { count: 1 })).toBe('1 item');
    // @ts-expect-error runtime-only keys
    expect(t('demo.n', { count: 3 })).toBe('3 items');
    // @ts-expect-error runtime-only keys
    expect(t('demo.only', { count: 1 })).toBe('many 1');
  });

  it('falls back to vi when the active locale lacks a key', () => {
    registerLocale('xx-partial', {});
    setLocale('xx-partial');
    expect(t('app.name')).toBe('LingoLive');
  });

  it('loadLocale resolves false for locales without a registered loader and keeps vi active', async () => {
    await expect(loadLocale('zz')).resolves.toBe(false);
    expect(getLocale()).toBe('vi');
  });
});
