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

interface ValidateDocsResult {
  checkedFiles: number;
  checkedDocIdFiles: number;
  checkedLinks: number;
  brokenLinks: Array<{ file: string; link: string; resolvedTarget: string }>;
  missingDocIds: string[];
}

const nodeProcess = (globalThis as unknown as { process: NodeProcess }).process;
const fs = nodeProcess.getBuiltinModule('node:fs');
const os = nodeProcess.getBuiltinModule('node:os');
const path = nodeProcess.getBuiltinModule('node:path');
const url = nodeProcess.getBuiltinModule('node:url');

async function loadValidateDocs(): Promise<(repoRoot?: string) => ValidateDocsResult> {
  const scriptUrl = url.pathToFileURL(
    path.resolve(nodeProcess.cwd(), 'scripts/validate-docs.mjs'),
  ).href;
  const mod = (await import(/* @vite-ignore */ scriptUrl)) as {
    validateDocs: (repoRoot?: string) => ValidateDocsResult;
  };
  return mod.validateDocs;
}

const tempDirs: string[] = [];

function createTempDocsRepo(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lingo-validate-docs-'));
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

describe('validate-docs', () => {
  it('passes on the repository docs directory', async () => {
    const validateDocs = await loadValidateDocs();
    const result = validateDocs(path.resolve(nodeProcess.cwd()));
    expect(result.brokenLinks).toEqual([]);
    expect(result.missingDocIds).toEqual([]);
    expect(result.checkedFiles).toBeGreaterThan(0);
    expect(result.checkedDocIdFiles).toBeGreaterThan(0);
  });

  it('strips #anchors when verifying local links and ignores non-target Doc ID files', async () => {
    const validateDocs = await loadValidateDocs();
    const root = createTempDocsRepo({
      'README.md': '# Root',
      'docs/00-intro.md': [
        '# Intro',
        '| **Doc ID** | `DOC-00` |',
        'See [Spec](specs/my-spec.md#section-1) and [Readme](../README.md) and [External](https://example.com).',
      ].join('\n'),
      'docs/specs/my-spec.md': '# Spec\n| **Doc ID** | `SPEC-01` |\n[Back](#top)',
      'docs/adr/ADR-001.md': '# ADR\n| **Doc ID** | `ADR-001` |\n',
      'docs/PROJECT_STATE.md': '# State without requiring Doc ID check outside target globs\n',
    });

    const result = validateDocs(root);
    expect(result.brokenLinks).toEqual([]);
    expect(result.missingDocIds).toEqual([]);
    expect(result.checkedDocIdFiles).toBe(3);
  });

  it('reports broken local links and missing Doc ID headers strictly on target doc patterns', async () => {
    const validateDocs = await loadValidateDocs();
    const root = createTempDocsRepo({
      'docs/01-prd.md': '# Missing Doc ID\nBroken [link](specs/missing.md#anchor).\n',
      'docs/specs/spec-a.md': '# Missing Doc ID too\n',
      'docs/adr/ADR-002.md': '# Missing Doc ID ADR\n',
      'docs/superpowers/note.md': '# Non-target doc without Doc ID is allowed\n',
    });

    const result = validateDocs(root);
    expect(result.brokenLinks).toEqual([
      {
        file: 'docs/01-prd.md',
        link: 'specs/missing.md#anchor',
        resolvedTarget: 'docs/specs/missing.md',
      },
    ]);
    expect(result.missingDocIds).toEqual([
      'docs/01-prd.md',
      'docs/adr/ADR-002.md',
      'docs/specs/spec-a.md',
    ]);
  });
});
