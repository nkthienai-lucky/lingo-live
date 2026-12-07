/* global Buffer, console, process */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '..');
const PUBLIC_DIR = resolve(REPO_ROOT, 'public');
const PACKS_DIR = resolve(PUBLIC_DIR, 'packs');
const MANIFEST_PATH = resolve(PACKS_DIR, 'manifest.json');
const PACK_VALIDATION_ENTRY = resolve(REPO_ROOT, 'src/core/storage/packValidation.ts');

async function loadCorePackValidator() {
  const result = await build({
    entryPoints: [PACK_VALIDATION_ENTRY],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    logLevel: 'silent',
  });
  const code = result.outputFiles[0]?.text;
  if (!code) {
    throw new Error('Failed to bundle src/core/storage/packValidation.ts');
  }
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

function walkFilesRecursive(dir) {
  if (!existsSync(dir)) {
    return [];
  }
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFilesRecursive(full));
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

function resolvePackPath(packPath) {
  const normalized = packPath.startsWith('/') ? packPath.slice(1) : `packs/${packPath}`;
  const resolved = resolve(PUBLIC_DIR, normalized);
  const rel = relative(PACKS_DIR, resolved);
  if (rel.startsWith('..') || rel === '') {
    throw new Error(`Path escapes public/packs/: ${packPath}`);
  }
  return resolved;
}

function readJsonFile(filePath) {
  if (!existsSync(filePath)) {
    throw new Error(`Missing JSON file: ${relative(REPO_ROOT, filePath)}`);
  }
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid JSON in ${relative(REPO_ROOT, filePath)}: ${msg}`);
  }
}

async function main() {
  const { validatePackCollection } = await loadCorePackValidator();
  const manifestRaw = readJsonFile(MANIFEST_PATH);

  const scenariosByPath = new Map();
  for (const entry of Array.isArray(manifestRaw?.scenarios) ? manifestRaw.scenarios : []) {
    if (typeof entry?.path === 'string') {
      const filePath = resolvePackPath(entry.path);
      if (existsSync(filePath)) {
        scenariosByPath.set(entry.path, readJsonFile(filePath));
      }
    }
  }

  const examsByPath = new Map();
  for (const entry of Array.isArray(manifestRaw?.exams) ? manifestRaw.exams : []) {
    if (typeof entry?.path === 'string') {
      const filePath = resolvePackPath(entry.path);
      if (existsSync(filePath)) {
        examsByPath.set(entry.path, readJsonFile(filePath));
      }
    }
  }

  const studyPathsByPath = new Map();
  for (const entry of Array.isArray(manifestRaw?.studyPaths) ? manifestRaw.studyPaths : []) {
    if (typeof entry?.path === 'string') {
      const filePath = resolvePackPath(entry.path);
      if (existsSync(filePath)) {
        studyPathsByPath.set(entry.path, readJsonFile(filePath));
      }
    }
  }

  const catalogsByPath = new Map();
  for (const entry of Array.isArray(manifestRaw?.catalogs) ? manifestRaw.catalogs : []) {
    if (typeof entry?.path === 'string') {
      const filePath = resolvePackPath(entry.path);
      if (existsSync(filePath)) {
        catalogsByPath.set(entry.path, readJsonFile(filePath));
      }
    }
  }

  const diskFiles = walkFilesRecursive(PACKS_DIR).map((absPath) => {
    const relPosix = relative(PUBLIC_DIR, absPath).replace(/\\/g, '/');
    const assetPath = `/${relPosix}`;
    const size = statSync(absPath).size;
    const lower = assetPath.toLowerCase();
    const bytes =
      lower.endsWith('.webp') || lower.endsWith('.m4a')
        ? new Uint8Array(readFileSync(absPath))
        : undefined;
    return { assetPath, size, bytes };
  });

  const summary = validatePackCollection({
    manifestRaw,
    scenariosByPath,
    examsByPath,
    studyPathsByPath,
    catalogsByPath,
    diskFiles,
  });

  console.log(
    `[validate-packs] OK: ${summary.manifest.scenarios.length} scenario packs (${summary.scenarioCount} scenarios), ${summary.catalogPacks.size} catalog packs (${summary.catalogSituationCount} situations), ${summary.manifest.exams.length} exam packs (${summary.examQuestionCount} questions), ${summary.studyPathPacks.size} study paths (${summary.studyPathLessonCount} lessons), ${summary.referencedImagesCount} WebP images (${summary.totalImageBytes} B total), ${summary.referencedAudioCount} M4A clips (${summary.totalAudioBytes} B total).`,
  );
}

main().catch((err) => {
  console.error(`[validate-packs] FAILED: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
