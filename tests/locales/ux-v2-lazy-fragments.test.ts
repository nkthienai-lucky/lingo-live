/**
 * Lazy locale fragments (entry-size work, `PLAN-UX-V2` section 1.6).
 *
 * `src/locales/index.ts` imports only the EAGER fragments (strings the entry chunk can render);
 * every other fragment is imported by a tiny module in `src/locales/lazy/` that registers it, and
 * that module is imported by the lazy screens/modals that render those strings. These tests prove
 *
 * 1. runtime: a dictionary with only eager fragments falls back to the raw key (never throws), and
 *    importing the lazy module makes the key resolve;
 * 2. static: no entry-reachable code references a lazy key, and every lazy chunk that references a
 *    lazy fragment imports its register module (or is only ever loaded from a chunk that does).
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const SRC = resolve(__dirname, '../../src');
const FRAGMENT_DIR = resolve(SRC, 'locales/vi');
const LAZY_DIR = resolve(SRC, 'locales/lazy');
const INDEX_FILE = resolve(SRC, 'locales/index.ts');

type Tree = { [key: string]: string | Tree };

function readJson(file: string): Tree {
  return JSON.parse(readFileSync(resolve(FRAGMENT_DIR, file), 'utf8')) as Tree;
}

function flatten(node: Tree, prefix: string, out: Map<string, string> = new Map()) {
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

/** `uxDebrief.entry.json` and `uxDebrief.json` both contribute to namespace `uxDebrief`. */
function namespaceOf(file: string): string {
  return file.split('.')[0];
}

function firstLeaf(file: string): [string, string] {
  const leaves = [...flatten(readJson(file), namespaceOf(file))];
  expect(leaves.length, `${file} must not be empty`).toBeGreaterThan(0);
  return leaves[0];
}

/** Static `import ... from '<spec>'` / `import '<spec>'` / `export ... from '<spec>'` (value imports only). */
const STATIC_IMPORT_RE =
  /(?:^|\n)\s*(?:import|export)\s+(?!type\b)(?:[^;'"]*?\bfrom\s*)?['"]([^'"]+)['"]/g;
const DYNAMIC_IMPORT_RE = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
const STRING_KEY_RE = /(['"`])([A-Za-z]\w*(?:\.[\w-]+)+)\1/g;
const TEMPLATE_PREFIX_RE = /`([A-Za-z]\w*\.[\w.-]*)\$\{/g;

function resolveSpecifier(from: string, spec: string): string | null {
  if (!spec.startsWith('.')) {
    return null;
  }
  const base = resolve(dirname(from), spec);
  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    resolve(base, 'index.ts'),
    resolve(base, 'index.tsx'),
  ]) {
    if (existsSync(candidate) && /\.(tsx?|json)$/.test(candidate)) {
      return candidate;
    }
  }
  return null;
}

function walkSources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const abs = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      return walkSources(abs);
    }
    return /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [abs] : [];
  });
}

const sourceCache = new Map<string, string>();
function source(file: string): string {
  let text = sourceCache.get(file);
  if (text === undefined) {
    text = readFileSync(file, 'utf8');
    sourceCache.set(file, text);
  }
  return text;
}

function staticDeps(file: string): string[] {
  if (!/\.tsx?$/.test(file)) {
    return [];
  }
  return [...source(file).matchAll(STATIC_IMPORT_RE)]
    .map((m) => resolveSpecifier(file, m[1]))
    .filter((dep): dep is string => dep !== null);
}

function dynamicDeps(file: string): string[] {
  return [...source(file).matchAll(DYNAMIC_IMPORT_RE)]
    .map((m) => resolveSpecifier(file, m[1]))
    .filter((dep): dep is string => dep !== null && /\.tsx?$/.test(dep));
}

function closure(root: string, exclude: ReadonlySet<string> = new Set()): Set<string> {
  const seen = new Set<string>();
  const stack = [root];
  while (stack.length > 0) {
    const file = stack.pop() as string;
    if (seen.has(file) || exclude.has(file)) {
      continue;
    }
    seen.add(file);
    stack.push(...staticDeps(file));
  }
  return seen;
}

/** Fragment bookkeeping: which JSON files are eager (imported by index.ts) or lazy (by a lazy module). */
const lazyModules = existsSync(LAZY_DIR)
  ? readdirSync(LAZY_DIR)
      .filter((f) => f.endsWith('.ts'))
      .map((f) => resolve(LAZY_DIR, f))
  : [];

function fragmentsImportedBy(file: string): string[] {
  return [
    ...source(file).matchAll(
      /import\s+(?!type\b)[\w{}\s,]+\s+from\s+['"]\.{1,2}\/(?:vi\/)?([\w.]+\.json)['"]/g,
    ),
  ].map((m) => m[1]);
}

const eagerFragments = fragmentsImportedBy(INDEX_FILE);
const lazyFragmentsByModule = new Map(lazyModules.map((m) => [m, fragmentsImportedBy(m)]));
const lazyFragments = [...lazyFragmentsByModule.values()].flat();
const allFragmentFiles = readdirSync(FRAGMENT_DIR).filter((f) => f.endsWith('.json'));

/** leaf key -> owning fragment file */
const keyOwner = new Map<string, string>();
for (const file of allFragmentFiles) {
  for (const key of flatten(readJson(file), namespaceOf(file)).keys()) {
    keyOwner.set(key, file);
  }
}
const knownNamespaces = new Set(allFragmentFiles.map(namespaceOf));

/** Fragment files whose leaves are matched by a string literal / template prefix found in code. */
function fragmentsReferencedBy(file: string): Map<string, string> {
  const text = source(file);
  const literals: { text: string; prefixOnly: boolean }[] = [];
  for (const m of text.matchAll(STRING_KEY_RE)) {
    if (knownNamespaces.has(m[2].split('.')[0])) {
      literals.push({ text: m[2], prefixOnly: false });
    }
  }
  for (const m of text.matchAll(TEMPLATE_PREFIX_RE)) {
    if (knownNamespaces.has(m[1].split('.')[0])) {
      literals.push({ text: m[1], prefixOnly: true });
    }
  }
  const hits = new Map<string, string>(); // fragment file -> sample literal
  for (const literal of literals) {
    for (const [key, owner] of keyOwner) {
      const matches = literal.prefixOnly
        ? key.startsWith(literal.text)
        : key === literal.text ||
          key.startsWith(`${literal.text}.`) ||
          key.startsWith(`${literal.text}_`);
      if (matches && !hits.has(owner)) {
        hits.set(owner, literal.text);
      }
    }
  }
  return hits;
}

describe('lazy locale fragments: registry', () => {
  it('imports every fragment JSON exactly once, either eagerly or from one lazy module', () => {
    const all = [...eagerFragments, ...lazyFragments].sort();
    expect(all).toEqual([...allFragmentFiles].sort());
    expect(new Set(all).size).toBe(all.length);
  });

  it('keeps every fragment key unique across files', () => {
    const owner = new Map<string, string>();
    for (const file of allFragmentFiles) {
      for (const key of flatten(readJson(file), namespaceOf(file)).keys()) {
        expect(owner.has(key), `${key} defined by ${owner.get(key)} and ${file}`).toBe(false);
        owner.set(key, file);
      }
    }
  });

  it('only lets a fragment contribute keys under its own namespace', () => {
    for (const file of allFragmentFiles) {
      expect(Object.keys(readJson(file)), file).not.toContain(namespaceOf(file));
    }
  });
});

describe('lazy locale fragments: runtime behaviour', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('resolves entry-needed keys without importing any lazy module', async () => {
    const locales = await import('../../src/locales');
    for (const file of eagerFragments) {
      const leaves = flatten(readJson(file), namespaceOf(file));
      for (const [key, value] of [...leaves].slice(0, 3)) {
        expect(locales.t(key as never), key).toBe(value);
      }
    }
  });

  it.each(['stage', 'debrief', 'settings'].map((name) => [name]))(
    'falls back to the raw key before `lazy/%s` is imported, then resolves the real copy',
    async (name) => {
      const modulePath = resolve(LAZY_DIR, `${name}.ts`);
      expect(existsSync(modulePath), `src/locales/lazy/${name}.ts must exist`).toBe(true);
      const fragmentFile = fragmentsImportedBy(modulePath).find(
        (f) => !f.includes('.entry.') && flatten(readJson(f), namespaceOf(f)).size > 0,
      ) as string;
      const [key, value] = firstLeaf(fragmentFile);

      const locales = await import('../../src/locales');
      expect(() => locales.t(key as never)).not.toThrow();
      expect(locales.t(key as never)).toBe(key);

      await import(/* @vite-ignore */ modulePath);
      expect(locales.t(key as never)).toBe(value);
    },
  );

  it('makes the screen modules register their fragments when they are imported', async () => {
    const [key, value] = firstLeaf('uxSettings.json');
    const locales = await import('../../src/locales');
    expect(locales.t(key as never)).toBe(key);
    await import('../../src/ui/screens/SettingsScreen');
    expect(locales.t(key as never)).toBe(value);
  });

  it('registerLocaleFragment merges deeply, is idempotent and rejects silent duplicates', async () => {
    const locales = await import('../../src/locales');
    const fragment = { demoNs: { a: { one: 'Một' }, b: 'Hai' } };
    locales.registerLocaleFragment(fragment);
    locales.registerLocaleFragment(fragment);
    locales.registerLocaleFragment({ demoNs: { a: { two: 'Ba' } } });
    expect(locales.t('demoNs.a.one' as never)).toBe('Một');
    expect(locales.t('demoNs.a.two' as never)).toBe('Ba');
    expect(locales.t('demoNs.b' as never)).toBe('Hai');
    expect(() => locales.registerLocaleFragment({ demoNs: { b: 'Khác' } })).toThrow(/demoNs\.b/);
    expect(locales.t('demoNs.b' as never)).toBe('Hai');
  });
});

describe('lazy locale fragments: import-graph guard', () => {
  const entryFile = resolve(SRC, 'main.tsx');
  const entrySet = closure(entryFile);

  /** Files that dynamically import a lazy root, grouped by root. */
  const dynamicEdges = new Map<string, Set<string>>(); // root -> importers
  for (const file of walkSources(SRC)) {
    for (const target of dynamicDeps(file)) {
      if (!dynamicEdges.has(target)) {
        dynamicEdges.set(target, new Set());
      }
      dynamicEdges.get(target)?.add(file);
    }
  }
  const lazyRoots = [...dynamicEdges.keys()].filter((root) => !entrySet.has(root));
  const rootClosure = new Map(lazyRoots.map((root) => [root, closure(root, entrySet)]));

  /** Only importers that are themselves loaded count as parents (dead files are ignored). */
  function parentsOf(root: string): (string | 'entry')[] {
    const owners = new Set<string | 'entry'>();
    for (const importer of dynamicEdges.get(root) ?? []) {
      if (entrySet.has(importer)) {
        owners.add('entry');
      }
      for (const [other, files] of rootClosure) {
        if (other !== root && files.has(importer)) {
          owners.add(other);
        }
      }
    }
    return [...owners];
  }

  function registers(root: string, lazyModule: string): boolean {
    return [...(rootClosure.get(root) ?? [])].some((file) => staticDeps(file).includes(lazyModule));
  }

  function covered(root: string, lazyModule: string, visiting = new Set<string>()): boolean {
    if (registers(root, lazyModule)) {
      return true;
    }
    if (visiting.has(root)) {
      return false;
    }
    visiting.add(root);
    const parents = parentsOf(root);
    return (
      parents.length > 0 &&
      parents.every((parent) => parent !== 'entry' && covered(parent, lazyModule, visiting))
    );
  }

  it('finds the lazy screens (sanity check of the import-graph walker)', () => {
    const names = lazyRoots.map((f) => f.split('/').pop());
    expect(names).toEqual(
      expect.arrayContaining([
        'StageScreen.tsx',
        'DebriefScreen.tsx',
        'SettingsScreen.tsx',
        'ReviewScreen.tsx',
        'ExploreScreen.tsx',
      ]),
    );
    expect(entrySet.has(resolve(SRC, 'App.tsx'))).toBe(true);
    expect(entrySet.has(resolve(SRC, 'ui/screens/StageScreen.tsx'))).toBe(false);
  });

  it('never references a lazy fragment key from code reachable from the entry chunk', () => {
    const violations: string[] = [];
    for (const file of entrySet) {
      if (!/\.tsx?$/.test(file) || file.startsWith(resolve(SRC, 'locales'))) {
        continue;
      }
      for (const [fragment, literal] of fragmentsReferencedBy(file)) {
        if (lazyFragments.includes(fragment)) {
          violations.push(
            `${file.replace(`${SRC}/`, 'src/')} uses "${literal}" (vi/${fragment}); move that key into an eager fragment (e.g. ${namespaceOf(fragment)}.entry.json)`,
          );
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('imports the register module in every lazy chunk that renders a lazy fragment', () => {
    const missing = new Map<string, string>();
    for (const root of lazyRoots) {
      for (const file of rootClosure.get(root) ?? []) {
        if (file.startsWith(resolve(SRC, 'locales'))) {
          continue;
        }
        for (const [fragment, literal] of fragmentsReferencedBy(file)) {
          const lazyModule = [...lazyFragmentsByModule].find(([, list]) =>
            list.includes(fragment),
          )?.[0];
          if (lazyModule && !covered(root, lazyModule)) {
            const rel = (f: string) => f.replace(`${SRC}/`, 'src/');
            missing.set(
              `${rel(root)} -> ${rel(lazyModule)}`,
              `import '${rel(lazyModule).replace('src/', '')}' in ${rel(root)} (${rel(file)} uses "${literal}")`,
            );
          }
        }
      }
    }
    expect([...missing.values()]).toEqual([]);
  });
});

describe('lazy locale fragments: build gate (scripts/check-bundle.mjs)', () => {
  it('flags a lazy fragment that leaks into the entry or is missing from every lazy chunk', async () => {
    const href = pathToFileURL(resolve(__dirname, '../../scripts/check-bundle.mjs')).href;
    const { findLazyLocaleLeaks } = (await import(/* @vite-ignore */ href)) as {
      findLazyLocaleLeaks: (
        fragments: { name: string; strings: string[] }[],
        entryTexts: string[],
        otherTexts: string[],
      ) => string[];
    };
    const fragments = [
      { name: 'demo.json', strings: ['Xin chào', 'Đây là một chuỗi đủ dài để làm dấu hiệu'] },
      { name: 'empty.json', strings: [] },
    ];
    const marker = 'Đây là một chuỗi đủ dài để làm dấu hiệu';
    expect(findLazyLocaleLeaks(fragments, ['x'], [`a:"${marker}"`])).toEqual([]);
    expect(findLazyLocaleLeaks(fragments, [`a:"${marker}"`], [`b:"${marker}"`])).toEqual([
      expect.stringContaining('leaked into the entry'),
    ]);
    expect(findLazyLocaleLeaks(fragments, ['x'], ['y'])).toEqual([
      expect.stringContaining('missing from every lazy chunk'),
    ]);
  });
});
