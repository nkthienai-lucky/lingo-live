/* global console, process */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '..');
const DIST_DIR = resolve(REPO_ROOT, 'dist');
const INDEX_HTML_PATH = resolve(DIST_DIR, 'index.html');

const TARGET = (process.env.VITE_TARGET || 'web').trim();
const IS_NATIVE_TARGET = TARGET === 'capacitor' || TARGET === 'tauri';
const MAX_ENTRY_JS_GZIP_BYTES = 184_320; // 180 KiB
/** Lazy chunk ceilings (gzip-9 bytes) agreed in `PLAN-UX-V2` §1.6 so UI v2 cannot bloat Stage/CSS/modals. */
export const CHUNK_BUDGET_BYTES = {
  stage: 31 * 1024,
  css: 20 * 1024,
  modal: 10 * 1024,
};
/** Total self-hosted `woff2` ceiling (raw bytes; woff2 is already Brotli-compressed), spec §5.2. */
export const FONT_BUDGET_BYTES = 45 * 1024;
const REQUIRED_DIST_FILES = IS_NATIVE_TARGET
  ? ['index.html', '404.html', 'worklets/pcm-processor.js']
  : [
      'index.html',
      '404.html',
      'worklets/pcm-processor.js',
      '_headers',
      'manifest.webmanifest',
      'sw.js',
    ];
const FORBIDDEN_NATIVE_FILES = ['_headers', 'manifest.webmanifest', 'sw.js', 'registerSW.js'];
const EXPECTED_CSP =
  "default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' https://generativelanguage.googleapis.com wss://generativelanguage.googleapis.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";
const FORBIDDEN_ENTRY_MARKERS = IS_NATIVE_TARGET
  ? ['pinyin-pro', 'getNumOfTone', 'addDict']
  : [
      'pinyin-pro',
      'getNumOfTone',
      'addDict',
      '@capacitor',
      '@tauri-apps',
      'LingoAudioPlugin',
      'CapacitorSqliteAdapter',
    ];

function assertRequiredFilesExist() {
  for (const relPath of REQUIRED_DIST_FILES) {
    const absPath = resolve(DIST_DIR, relPath);
    if (!existsSync(absPath)) {
      throw new Error(`Missing required build artifact: dist/${relPath}`);
    }
    if (statSync(absPath).size <= 0) {
      throw new Error(`Empty build artifact: dist/${relPath}`);
    }
  }
  if (IS_NATIVE_TARGET) {
    for (const forbidden of FORBIDDEN_NATIVE_FILES) {
      if (existsSync(resolve(DIST_DIR, forbidden))) {
        throw new Error(
          `Native target "${TARGET}" must not include Web/PWA artifact: dist/${forbidden}`,
        );
      }
    }
  }
}

function assertZeroInlineScripts(html) {
  const scriptTagRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = scriptTagRe.exec(html)) !== null) {
    const attrs = match[1] ?? '';
    const inner = (match[2] ?? '').trim();
    if (!/\bsrc\s*=/i.test(attrs)) {
      throw new Error(
        'CSP violation: found inline <script> without src attribute in dist/index.html',
      );
    }
    if (inner.length > 0) {
      throw new Error('CSP violation: found non-empty <script> body in dist/index.html');
    }
  }
}

function extractEntryJsRefs(html) {
  const refs = new Set();

  const scriptSrcRe = /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let match;
  while ((match = scriptSrcRe.exec(html)) !== null) {
    const src = match[1];
    if (src) {
      refs.add(src);
    }
  }

  const modulePreloadRe = /<link\b[^>]*>/gi;
  while ((match = modulePreloadRe.exec(html)) !== null) {
    const tag = match[0];
    if (!/\brel\s*=\s*["']modulepreload["']/i.test(tag)) {
      continue;
    }
    const hrefMatch = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (hrefMatch?.[1]) {
      refs.add(hrefMatch[1]);
    }
  }

  return Array.from(refs);
}

function resolveDistAssetPath(webPath) {
  const cleanPath = webPath.split('?')[0].split('#')[0].replace(/^\/+/, '');
  const absPath = resolve(DIST_DIR, cleanPath);
  const rel = relative(DIST_DIR, absPath);
  if (rel.startsWith('..') || rel === '') {
    throw new Error(`Entry asset path escapes dist/: ${webPath}`);
  }
  if (!existsSync(absPath)) {
    throw new Error(`Entry JS asset referenced in dist/index.html not found: dist/${cleanPath}`);
  }
  return { absPath, cleanPath };
}

function parseHeadersBlocks(headersText) {
  const blocks = new Map();
  let currentPath = null;
  for (const rawLine of headersText.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    if (!rawLine.startsWith(' ') && !rawLine.startsWith('\t')) {
      currentPath = trimmed;
      if (!blocks.has(currentPath)) {
        blocks.set(currentPath, []);
      }
    } else if (currentPath) {
      blocks.get(currentPath).push(trimmed);
    }
  }
  return blocks;
}

function assertHeadersRules() {
  const headersPath = resolve(DIST_DIR, '_headers');
  const headersText = readFileSync(headersPath, 'utf8');
  const blocks = parseHeadersBlocks(headersText);

  const globalHeaders = blocks.get('/*') ?? [];
  const expectedCspLine = `Content-Security-Policy: ${EXPECTED_CSP}`;
  if (!globalHeaders.includes(expectedCspLine)) {
    throw new Error(
      `CSP header mismatch in dist/_headers /* block. Expected exact: ${expectedCspLine}`,
    );
  }

  for (const noStorePath of ['/', '/index.html', '/sw.js', '/manifest.webmanifest']) {
    const rules = blocks.get(noStorePath) ?? [];
    if (!rules.includes('Cache-Control: no-cache, no-store, must-revalidate')) {
      throw new Error(
        `Missing Cache-Control: no-cache, no-store, must-revalidate for "${noStorePath}" in dist/_headers`,
      );
    }
  }

  for (const revalidatePath of ['/worklets/pcm-processor.js', '/packs/*']) {
    const rules = blocks.get(revalidatePath) ?? [];
    if (!rules.includes('Cache-Control: no-cache, must-revalidate')) {
      throw new Error(
        `Missing Cache-Control: no-cache, must-revalidate for "${revalidatePath}" in dist/_headers`,
      );
    }
  }

  if (blocks.has('/registerSW.js') || existsSync(resolve(DIST_DIR, 'registerSW.js'))) {
    throw new Error('Duplicate SW registration artifact registerSW.js must not be present');
  }
}

function classifyChunk(file) {
  const base = file.split('/').pop() ?? file;
  if (base.endsWith('.css')) {
    return 'css';
  }
  if (/^StageScreen-[^/]*\.js$/.test(base)) {
    return 'stage';
  }
  if (/Modal-[^/]*\.js$/.test(base)) {
    return 'modal';
  }
  return null;
}

/** Pure budget check over `{ file, gzipBytes }` chunks; exported for unit tests. */
export function evaluateChunkBudgets(chunks) {
  const violations = [];
  for (const chunk of chunks) {
    const kind = classifyChunk(chunk.file);
    if (kind && chunk.gzipBytes > CHUNK_BUDGET_BYTES[kind]) {
      violations.push({
        file: chunk.file,
        kind,
        gzipBytes: chunk.gzipBytes,
        limit: CHUNK_BUDGET_BYTES[kind],
      });
    }
  }
  return { violations, summary: [...chunks] };
}

function collectDistChunks() {
  const assetsDir = resolve(DIST_DIR, 'assets');
  if (!existsSync(assetsDir)) {
    return [];
  }
  return readdirSync(assetsDir)
    .filter((name) => name.endsWith('.js') || name.endsWith('.css'))
    .map((name) => ({
      file: `assets/${name}`,
      gzipBytes: gzipSync(readFileSync(resolve(assetsDir, name)), { level: 9 }).length,
    }));
}

/** Pure font budget check over `{ name, bytes }` files; only `.woff2` counts. Exported for unit tests. */
export function findFontBudgetProblems(files) {
  const fonts = files.filter((file) => file.name.endsWith('.woff2'));
  const total = fonts.reduce((sum, file) => sum + file.bytes, 0);
  if (total <= FONT_BUDGET_BYTES) {
    return [];
  }
  return [
    `woff2 total ${total} B > ${FONT_BUDGET_BYTES} B (${fonts
      .map((file) => `${file.name}=${file.bytes}`)
      .join(', ')})`,
  ];
}

function assertFontBudget() {
  const assetsDir = resolve(DIST_DIR, 'assets');
  const files = existsSync(assetsDir)
    ? readdirSync(assetsDir)
        .filter((name) => name.endsWith('.woff2'))
        .map((name) => ({ name, bytes: statSync(resolve(assetsDir, name)).size }))
    : [];
  const total = files.reduce((sum, file) => sum + file.bytes, 0);
  console.log(
    `[check-bundle] fonts: ${files.length} woff2, ${total} B (<= ${FONT_BUDGET_BYTES} B / 45 KiB)${files
      .map((file) => ` ${file.name}=${file.bytes}`)
      .join(',')}`,
  );
  const problems = findFontBudgetProblems(files);
  if (problems.length > 0) {
    throw new Error(`Font budget exceeded: ${problems.join('; ')}`);
  }
}

/** Leaf strings of a JSON locale fragment. */
function collectLocaleStrings(node, out = []) {
  for (const value of Object.values(node)) {
    if (typeof value === 'string') {
      out.push(value);
    } else if (value && typeof value === 'object') {
      collectLocaleStrings(value, out);
    }
  }
  return out;
}

/**
 * Lazy locale fragments (`src/locales/lazy/*.ts`) and every non-default locale (`en.ts`, `en-lazy.ts`)
 * must ship with their own chunks, not in the entry: the longest quote-free run of each fragment must be absent from every entry asset and
 * present in at least one other chunk. Exported for unit tests.
 */
export function findLazyLocaleLeaks(lazyFragments, entryTexts, otherTexts) {
  const problems = [];
  for (const { name, strings } of lazyFragments) {
    const marker = strings
      .flatMap((value) => value.split(/["\\\n{}$`]/))
      .reduce((best, part) => (part.length > best.length ? part : best), '');
    if (marker.length < 12) {
      continue; // empty / reserved fragment
    }
    if (entryTexts.some((text) => text.includes(marker))) {
      problems.push(`lazy locale fragment "${name}" leaked into the entry chunk ("${marker}")`);
    } else if (!otherTexts.some((text) => text.includes(marker))) {
      problems.push(
        `lazy locale fragment "${name}" is missing from every lazy chunk ("${marker}")`,
      );
    }
  }
  return problems;
}

function assertLazyLocalesOutOfEntry(entryAbsPaths) {
  const lazyDir = resolve(REPO_ROOT, 'src/locales/lazy');
  if (!existsSync(lazyDir)) {
    return;
  }
  const lazyFragments = [];
  for (const file of readdirSync(lazyDir).filter((name) => name.endsWith('.ts'))) {
    const source = readFileSync(resolve(lazyDir, file), 'utf8');
    for (const match of source.matchAll(/from\s+'\.\.\/vi\/([\w.]+\.json)'/g)) {
      const json = JSON.parse(readFileSync(resolve(REPO_ROOT, 'src/locales/vi', match[1]), 'utf8'));
      lazyFragments.push({ name: match[1], strings: collectLocaleStrings(json) });
    }
  }
  // `WP-3.9`: every non-default locale ships in its own chunks (`src/locales/<code>.ts` and
  // `<code>-lazy.ts`), so none of its strings may sit in the entry chunk either.
  const localesDir = resolve(REPO_ROOT, 'src/locales');
  for (const file of readdirSync(localesDir).filter((name) =>
    /^[a-z]{2}(?:-lazy)?\.ts$/.test(name),
  )) {
    const source = readFileSync(resolve(localesDir, file), 'utf8');
    for (const match of source.matchAll(/from\s+'\.\/([a-z]{2})\/([\w.]+\.json)'/g)) {
      const json = JSON.parse(readFileSync(resolve(localesDir, match[1], match[2]), 'utf8'));
      lazyFragments.push({ name: `${match[1]}/${match[2]}`, strings: collectLocaleStrings(json) });
    }
  }
  const entrySet = new Set(entryAbsPaths);
  const assetsDir = resolve(DIST_DIR, 'assets');
  const otherTexts = [];
  for (const name of readdirSync(assetsDir).filter((n) => n.endsWith('.js'))) {
    const abs = resolve(assetsDir, name);
    if (!entrySet.has(abs)) {
      otherTexts.push(readFileSync(abs, 'utf8'));
    }
  }
  const entryTexts = entryAbsPaths.map((abs) => readFileSync(abs, 'utf8'));
  const problems = findLazyLocaleLeaks(lazyFragments, entryTexts, otherTexts);
  if (problems.length > 0) {
    throw new Error(`Lazy locale isolation violation: ${problems.join('; ')}`);
  }
}

function assertChunkBudgets() {
  const { violations, summary } = evaluateChunkBudgets(collectDistChunks());
  const largest = [...summary].sort((a, b) => b.gzipBytes - a.gzipBytes).slice(0, 12);
  console.log(
    `[check-bundle] chunk sizes (gzip-9, ${summary.length} total; largest 12): ${largest
      .map((chunk) => `${chunk.file.replace('assets/', '')}=${chunk.gzipBytes}`)
      .join(', ')}`,
  );
  if (violations.length > 0) {
    throw new Error(
      `Chunk budget exceeded: ${violations
        .map((v) => `${v.file} ${v.gzipBytes} B > ${v.limit} B (${v.kind})`)
        .join('; ')}`,
    );
  }
}

function checkBundle() {
  assertRequiredFilesExist();
  if (!IS_NATIVE_TARGET) {
    assertHeadersRules();
  }

  const indexHtml = readFileSync(INDEX_HTML_PATH, 'utf8');
  assertZeroInlineScripts(indexHtml);
  if (indexHtml.includes('registerSW.js')) {
    throw new Error('dist/index.html must not reference registerSW.js (injectRegister: false)');
  }

  const entryRefs = extractEntryJsRefs(indexHtml);
  if (entryRefs.length === 0) {
    throw new Error(
      'No <script src> or <link rel="modulepreload"> JS entries found in dist/index.html',
    );
  }

  let totalGzipBytes = 0;
  const assetSummaries = [];
  const entryAbsPaths = [];

  for (const ref of entryRefs) {
    const { absPath, cleanPath } = resolveDistAssetPath(ref);
    const bytes = readFileSync(absPath);
    const text = bytes.toString('utf8');
    entryAbsPaths.push(absPath);

    for (const marker of FORBIDDEN_ENTRY_MARKERS) {
      if (text.includes(marker)) {
        throw new Error(
          `Bundle isolation violation: entry asset dist/${cleanPath} contains "${marker}"`,
        );
      }
    }

    const gzipBytes = gzipSync(bytes, { level: 9 }).length;
    totalGzipBytes += gzipBytes;
    assetSummaries.push(`dist/${cleanPath} (${gzipBytes} B gzip-9)`);
  }

  if (totalGzipBytes >= MAX_ENTRY_JS_GZIP_BYTES) {
    throw new Error(
      `Entry JS gzip-9 budget exceeded: ${totalGzipBytes} B >= ${MAX_ENTRY_JS_GZIP_BYTES} B (${assetSummaries.join(', ')})`,
    );
  }

  assertLazyLocalesOutOfEntry(entryAbsPaths);
  assertChunkBudgets();
  assertFontBudget();

  console.log(
    `[check-bundle] OK (${TARGET}): ${totalGzipBytes} B gzip-9 (< ${MAX_ENTRY_JS_GZIP_BYTES} B / 180 KiB) across ${assetSummaries.length} entry JS assets [${assetSummaries.join(', ')}]; strict CSP & ${IS_NATIVE_TARGET ? 'clean native' : 'PWA/worklet'} artifacts verified; 0 pinyin-pro in entry JS.`,
  );
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  resolve(process.argv[1]) === __filename;

if (isDirectRun) {
  checkBundle();
}
