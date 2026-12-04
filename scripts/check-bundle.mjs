/* global console */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '..');
const DIST_DIR = resolve(REPO_ROOT, 'dist');
const INDEX_HTML_PATH = resolve(DIST_DIR, 'index.html');

const MAX_ENTRY_JS_GZIP_BYTES = 184_320; // 180 KiB
const REQUIRED_DIST_FILES = [
  'index.html',
  'worklets/pcm-processor.js',
  '_headers',
  'manifest.webmanifest',
  'sw.js',
  'registerSW.js',
];
const FORBIDDEN_ENTRY_MARKERS = ['pinyin-pro', 'getNumOfTone', 'addDict'];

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

function checkBundle() {
  assertRequiredFilesExist();

  const indexHtml = readFileSync(INDEX_HTML_PATH, 'utf8');
  assertZeroInlineScripts(indexHtml);

  const entryRefs = extractEntryJsRefs(indexHtml);
  if (entryRefs.length === 0) {
    throw new Error(
      'No <script src> or <link rel="modulepreload"> JS entries found in dist/index.html',
    );
  }

  let totalGzipBytes = 0;
  const assetSummaries = [];

  for (const ref of entryRefs) {
    const { absPath, cleanPath } = resolveDistAssetPath(ref);
    const bytes = readFileSync(absPath);
    const text = bytes.toString('utf8');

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

  console.log(
    `[check-bundle] OK: ${totalGzipBytes} B gzip-9 (< ${MAX_ENTRY_JS_GZIP_BYTES} B / 180 KiB) across ${assetSummaries.length} entry JS assets [${assetSummaries.join(', ')}]; strict CSP & PWA/worklet artifacts verified; 0 pinyin-pro in entry JS.`,
  );
}

checkBundle();
