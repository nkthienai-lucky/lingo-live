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
}> {
  const href = url.pathToFileURL(path.resolve(nodeProcess.cwd(), 'scripts/check-bundle.mjs')).href;
  return (await import(/* @vite-ignore */ href)) as Awaited<ReturnType<typeof loadBudgets>>;
}

describe('check-bundle chunk budgets (WP-1.0, UX-XC-18)', () => {
  it('sets the documented ceilings: Stage 30 KiB, CSS 20 KiB, modal 10 KiB (gzip-9)', async () => {
    const { CHUNK_BUDGET_BYTES } = await loadBudgets();
    expect(CHUNK_BUDGET_BYTES).toEqual({ stage: 30 * 1024, css: 20 * 1024, modal: 10 * 1024 });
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
      { file: 'assets/StageScreen-abc.js', gzipBytes: 30 * 1024 + 1 },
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
