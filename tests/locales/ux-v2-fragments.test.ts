/**
 * Locale fragment contract (WP-1.0, UX-XC-20).
 *
 * `fixtures/vi-flat-snapshot.json` is the frozen baseline of the pre-split `vi.json` (573 strings; the 135 legacy keys no UI reads were
 * removed in WP-3.5, leaving 438).
 * Work packages may ADD keys to their own fragments, but must never lose a baseline key or silently
 * change its value. The only values rewritten on purpose are listed in `INTENTIONAL_COPY_CHANGES`
 * (the snapshot already carries the new value; the old text is kept here for the audit trail):
 *
 * - `err.cnt.ai_generation_schema_mismatch` (WP-1.4, UX-XC-19): the 51-code `err.*` catalog was
 *   rewritten against the UI glossary (audit 06 section 4) to remove jargon; this is the only
 *   pre-existing `err.*` string whose text changed. Mapping to the other 50 codes is additive.
 * - `screens.home.title` (WP-3.7, UX-NAV-17): the Home `h1` no longer says "Chọn cấu hình luyện nói".
 */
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

/** Fragments reserved for the UI/UX v2 work packages (`PLAN-UX-V2` section 1.4); owners add keys over time. */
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

/** Baseline keys whose copy was rewritten on purpose; the snapshot holds the NEW value. */
const INTENTIONAL_COPY_CHANGES: Record<string, { was: string; reason: string }> = {
  'err.cnt.ai_generation_schema_mismatch': {
    was: 'Dữ liệu AI sinh ra không khớp cấu trúc chuẩn. Đã giữ nguyên kho tĩnh an toàn.',
    reason: 'WP-1.4 / UX-XC-19: jargon-free err.* copy',
  },
  'screens.home.title': {
    was: 'Chọn cấu hình luyện nói',
    reason: 'WP-3.7 / UX-NAV-17: Home v2 has no configuration form; the h1 asks what to practise',
  },
};

/** Files of a namespace: `<ns>.json` plus optional `<ns>.entry.json` (entry-chunk part, see `src/locales/index.ts`). */
function fragmentFiles(ns: string): string[] {
  return readdirSync(FRAGMENT_DIR)
    .filter((f) => f === `${ns}.json` || f === `${ns}.entry.json`)
    .sort();
}

function readFragment(ns: string): unknown {
  return fragmentFiles(ns)
    .map(
      (f) => JSON.parse(readFileSync(resolve(FRAGMENT_DIR, f), 'utf8')) as Record<string, unknown>,
    )
    .reduce((merged, body) => deepMerge(merged, body), {});
}

function deepMerge(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...a };
  for (const [key, value] of Object.entries(b)) {
    const prev = out[key];
    if (typeof value === 'object' && value !== null && typeof prev === 'object' && prev !== null) {
      out[key] = deepMerge(prev as Record<string, unknown>, value as Record<string, unknown>);
    } else {
      expect(prev, `${key} defined twice across fragment files`).toBeUndefined();
      out[key] = value;
    }
  }
  return out;
}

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
    const files = [
      ...new Set(
        readdirSync(FRAGMENT_DIR)
          .filter((f) => f.endsWith('.json'))
          .map((f) => f.split('.')[0]),
      ),
    ].sort();
    expect(files).toEqual([...EXISTING_NAMESPACES, ...RESERVED_NAMESPACES].sort());
  });

  it('keeps every reserved fragment present as a valid JSON object and never lets one fragment override another', () => {
    for (const ns of RESERVED_NAMESPACES) {
      const raw = readFragment(ns);
      expect(raw, ns).toBeTypeOf('object');
      expect(raw, ns).not.toBeNull();
      expect(Array.isArray(raw), ns).toBe(false);
    }

    const owner = new Map<string, string>();
    for (const ns of [...EXISTING_NAMESPACES, ...RESERVED_NAMESPACES]) {
      for (const key of Object.keys(flatten({ [ns]: readFragment(ns) }))) {
        expect(owner.has(key), `${key} is defined by both ${owner.get(key)} and ${ns}`).toBe(false);
        owner.set(key, ns);
        // A fragment may only contribute keys under its own namespace.
        expect(key.startsWith(`${ns}.`), `${key} escapes namespace ${ns}`).toBe(true);
      }
    }
    // The merged dictionary is exactly the union of fragments: nothing shadowed or dropped.
    expect(Object.keys(flatten(viDictionary)).sort()).toEqual([...owner.keys()].sort());
  });

  it('keeps every key of the original vi.json  and only intentional copy changes differ', () => {
    expect(Object.keys(snapshot)).toHaveLength(438);
    const current = flatten(viDictionary);
    for (const [key, value] of Object.entries(snapshot)) {
      expect(current, `baseline key lost: ${key}`).toHaveProperty([key]);
      expect(current[key], key).toBe(value);
      expect(t(key as LocaleKey)).toBe(value);
    }
    // The audit-trail list must stay honest: each entry is a baseline key whose text really changed.
    for (const [key, { was }] of Object.entries(INTENTIONAL_COPY_CHANGES)) {
      expect(snapshot, key).toHaveProperty([key]);
      expect(snapshot[key], `${key} snapshot must carry the NEW copy`).not.toBe(was);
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
