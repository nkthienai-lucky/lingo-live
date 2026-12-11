import { describe, expect, it } from 'vitest';

interface ChunkBudgetInput {
  file: string;
  gzipBytes: number;
}

interface ChunkBudgetResult {
  violations: Array<{
    file: string;
    kind: 'stage' | 'css' | 'modal';
    gzipBytes: number;
    limit: number;
  }>;
  summary: ChunkBudgetInput[];
}

interface NodeProcess {
  cwd(): string;
  getBuiltinModule(name: 'node:path'): { resolve(...p: string[]): string };
  getBuiltinModule(name: 'node:url'): { pathToFileURL(p: string): { href: string } };
}

const nodeProcess = (globalThis as unknown as { process: NodeProcess }).process;
const path = nodeProcess.getBuiltinModule('node:path');
const url = nodeProcess.getBuiltinModule('node:url');

async function loadBudgets(): Promise<{
  evaluateChunkBudgets: (chunks: ChunkBudgetInput[]) => ChunkBudgetResult;
  CHUNK_BUDGET_BYTES: { stage: number; css: number; modal: number };
  FONT_BUDGET_BYTES: number;
  findFontBudgetProblems: (files: Array<{ name: string; bytes: number }>) => string[];
}> {
  const href = url.pathToFileURL(path.resolve(nodeProcess.cwd(), 'scripts/check-bundle.mjs')).href;
  return (await import(/* @vite-ignore */ href)) as Awaited<ReturnType<typeof loadBudgets>>;
}

describe('check-bundle chunk budgets (WP-1.0, UX-XC-18)', () => {
  it('sets the documented ceilings: Stage 31 KiB, CSS 20 KiB, modal 10 KiB (gzip-9)', async () => {
    const { CHUNK_BUDGET_BYTES } = await loadBudgets();
    expect(CHUNK_BUDGET_BYTES).toEqual({ stage: 31 * 1024, css: 20 * 1024, modal: 10 * 1024 });
  });

  it('passes chunks within budget and ignores unrelated chunks', async () => {
    const { evaluateChunkBudgets } = await loadBudgets();
    const result = evaluateChunkBudgets([
      { file: 'assets/StageScreen-abc.js', gzipBytes: 25_453 },
      { file: 'assets/index-abc.css', gzipBytes: 15_453 },
      { file: 'assets/WordLookupModal-abc.js', gzipBytes: 5_652 },
      { file: 'assets/DebriefScreen-abc.js', gzipBytes: 99_999 },
    ]);
    expect(result.violations).toEqual([]);
    expect(result.summary).toHaveLength(4);
  });

  it('flags an oversized Stage chunk, CSS bundle and modal chunk', async () => {
    const { evaluateChunkBudgets } = await loadBudgets();
    const result = evaluateChunkBudgets([
      { file: 'assets/StageScreen-abc.js', gzipBytes: 31 * 1024 + 1 },
      { file: 'assets/index-abc.css', gzipBytes: 20 * 1024 + 1 },
      { file: 'assets/KeyVaultModal-abc.js', gzipBytes: 10 * 1024 + 1 },
    ]);
    expect(result.violations.map((v) => `${v.kind}:${v.file}`)).toEqual([
      'stage:assets/StageScreen-abc.js',
      'css:assets/index-abc.css',
      'modal:assets/KeyVaultModal-abc.js',
    ]);
  });
});

describe('check-bundle font budget (WP-1.5a1, spec §5.2)', () => {
  it('caps the total self-hosted woff2 at 45 KiB', async () => {
    const { FONT_BUDGET_BYTES } = await loadBudgets();
    expect(FONT_BUDGET_BYTES).toBe(45 * 1024);
  });

  it('flags woff2 files whose total exceeds the budget', async () => {
    const { findFontBudgetProblems } = await loadBudgets();
    expect(
      findFontBudgetProblems([
        { name: 'a.woff2', bytes: 30_000 },
        { name: 'b.woff2', bytes: 20_000 },
      ]),
    ).toHaveLength(1);
    expect(findFontBudgetProblems([{ name: 'a.woff2', bytes: 30_000 }])).toEqual([]);
  });

  it('passes exactly at the budget and with no fonts', async () => {
    const { findFontBudgetProblems } = await loadBudgets();
    expect(findFontBudgetProblems([{ name: 'a.woff2', bytes: 45 * 1024 }])).toEqual([]);
    expect(findFontBudgetProblems([{ name: 'a.woff2', bytes: 45 * 1024 + 1 }])).toHaveLength(1);
    expect(findFontBudgetProblems([])).toEqual([]);
  });

  it('only counts .woff2 files', async () => {
    const { findFontBudgetProblems } = await loadBudgets();
    expect(
      findFontBudgetProblems([
        { name: 'a.woff2', bytes: 30_000 },
        { name: 'index.css', bytes: 99_999 },
      ]),
    ).toEqual([]);
  });
});
