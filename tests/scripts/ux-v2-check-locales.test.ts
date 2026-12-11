import { afterEach, describe, expect, it } from 'vitest';

interface NodeFsModule {
  mkdtempSync(prefix: string): string;
  mkdirSync(path: string, options?: { recursive?: boolean }): void;
  rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void;
  writeFileSync(path: string, data: string, encoding: 'utf8'): void;
}

interface NodeOsModule {
  tmpdir(): string;
}

interface NodePathModule {
  join(...paths: string[]): string;
  resolve(...paths: string[]): string;
}

interface NodeUrlModule {
  pathToFileURL(path: string): { href: string };
}

interface NodeProcess {
  cwd(): string;
  getBuiltinModule(name: 'node:fs'): NodeFsModule;
  getBuiltinModule(name: 'node:os'): NodeOsModule;
  getBuiltinModule(name: 'node:path'): NodePathModule;
  getBuiltinModule(name: 'node:url'): NodeUrlModule;
}

interface CheckLocalesResult {
  keyCount: number;
  missing: Array<{ file: string; key: string }>;
  placeholderMismatches: Array<{
    file: string;
    key: string;
    expected: string[];
    actual: string[];
  }>;
  localeMismatches: Array<{
    locale: string;
    key: string;
    kind: 'missing' | 'placeholders' | 'extra';
  }>;
  unused: string[];
}

const nodeProcess = (globalThis as unknown as { process: NodeProcess }).process;
const fs = nodeProcess.getBuiltinModule('node:fs');
const os = nodeProcess.getBuiltinModule('node:os');
const path = nodeProcess.getBuiltinModule('node:path');
const url = nodeProcess.getBuiltinModule('node:url');

async function loadCheckLocales(): Promise<(repoRoot?: string) => CheckLocalesResult> {
  const scriptUrl = url.pathToFileURL(
    path.resolve(nodeProcess.cwd(), 'scripts/check-locales.mjs'),
  ).href;
  const mod = (await import(/* @vite-ignore */ scriptUrl)) as {
    checkLocales: (repoRoot?: string) => CheckLocalesResult;
  };
  return mod.checkLocales;
}

const tempDirs: string[] = [];

function createTempRepo(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lingo-check-locales-'));
  tempDirs.push(root);
  for (const [relPath, content] of Object.entries(files)) {
    const absPath = path.join(root, relPath);
    fs.mkdirSync(path.join(absPath, '..'), { recursive: true });
    fs.writeFileSync(absPath, content, 'utf8');
  }
  return root;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

const BASE_FILES = {
  'src/locales/vi/app.json': JSON.stringify({ name: 'LingoLive', unusedKey: 'Không dùng' }),
  'src/locales/vi/exam.json': JSON.stringify({
    progress: 'Câu {{current}} / {{total}}',
    items_other: '{{count}} mục',
    group: { a: 'A', b: 'B' },
  }),
};

describe('check-locales (WP-1.0, UX-XC-18)', () => {
  it('reports missing static keys used in t() calls', async () => {
    const checkLocales = await loadCheckLocales();
    const root = createTempRepo({
      ...BASE_FILES,
      'src/ui/A.tsx': "export const a = t('app.name') + t('app.doesNotExist');",
    });
    const result = checkLocales(root);
    expect(result.missing).toEqual([{ file: 'src/ui/A.tsx', key: 'app.doesNotExist' }]);
  });

  it('reports placeholder mismatches between call variables and the template', async () => {
    const checkLocales = await loadCheckLocales();
    const root = createTempRepo({
      ...BASE_FILES,
      'src/ui/B.tsx': [
        "t('exam.progress', { current: 1, total: 3 });",
        "t('exam.progress', { current: 1 });",
        "t('exam.items', { count: n });",
      ].join('\n'),
    });
    const result = checkLocales(root);
    expect(result.placeholderMismatches).toEqual([
      {
        file: 'src/ui/B.tsx',
        key: 'exam.progress',
        expected: ['current', 'total'],
        actual: ['current'],
      },
    ]);
    expect(result.missing).toEqual([]);
  });

  it('treats dynamic template keys as usage of their prefix and only warns about unused keys', async () => {
    const checkLocales = await loadCheckLocales();
    const root = createTempRepo({
      ...BASE_FILES,
      'src/ui/C.tsx': 'const l = t(`exam.group.${part}`); const k = "app.name";',
    });
    const result = checkLocales(root);
    expect(result.missing).toEqual([]);
    expect(result.unused.sort()).toEqual(['app.unusedKey', 'exam.items_other', 'exam.progress']);
  });

  it('compares other locales against vi for missing keys and placeholder drift', async () => {
    const checkLocales = await loadCheckLocales();
    const root = createTempRepo({
      ...BASE_FILES,
      'src/locales/en/app.json': JSON.stringify({ name: 'LingoLive' }),
      'src/locales/en/exam.json': JSON.stringify({ progress: 'Question {{current}}' }),
    });
    const result = checkLocales(root);
    expect(result.localeMismatches).toContainEqual({
      locale: 'en',
      key: 'exam.progress',
      kind: 'placeholders',
    });
    expect(result.localeMismatches).toContainEqual({
      locale: 'en',
      key: 'app.unusedKey',
      kind: 'missing',
    });
  });

  it('flags keys a translation invents but allows extra plural forms of a vi key (WP-3.9)', async () => {
    const checkLocales = await loadCheckLocales();
    const root = createTempRepo({
      ...BASE_FILES,
      'src/locales/en/app.json': JSON.stringify({
        name: 'LingoLive',
        unusedKey: 'Unused',
        invented: 'Not in vi',
      }),
      'src/locales/en/exam.json': JSON.stringify({
        progress: 'Question {{current}} / {{total}}',
        items_other: '{{count}} items',
        items_one: '{{count}} item',
        rows_one: '{{count}} row',
        group: { a: 'A', b: 'B' },
      }),
    });
    const { localeMismatches } = checkLocales(root);
    expect(localeMismatches).toEqual(
      expect.arrayContaining([
        { locale: 'en', key: 'app.invented', kind: 'extra' },
        { locale: 'en', key: 'exam.rows_one', kind: 'extra' },
      ]),
    );
    expect(localeMismatches).toHaveLength(2);
  });

  it('passes on the real repository with zero missing keys and zero placeholder drift', async () => {
    const checkLocales = await loadCheckLocales();
    const result = checkLocales(path.resolve(nodeProcess.cwd()));
    expect(result.keyCount).toBeGreaterThanOrEqual(573);
    expect(result.missing).toEqual([]);
    expect(result.placeholderMismatches).toEqual([]);
    expect(result.localeMismatches).toEqual([]);
    expect(result.unused).toEqual([]);
  });

  it('counts casted template keys (`ns.group.${x}` as ...) as dynamic usage', async () => {
    const checkLocales = await loadCheckLocales();
    const root = createTempRepo({
      ...BASE_FILES,
      'src/ui/C.tsx': "const l = t(`exam.group.${part}` as 'exam.group.a');",
    });
    expect(checkLocales(root).unused).not.toContain('exam.group.a');
  });
});
