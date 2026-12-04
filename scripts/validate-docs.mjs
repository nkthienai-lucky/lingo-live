/* global console, process */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DEFAULT_REPO_ROOT = resolve(__dirname, '..');

const DOC_ID_LINE_RE = /\|\s*\*\*Doc ID\*\*\s*\|\s*`[^`]+`\s*\|/;
const MARKDOWN_LINK_RE = /!?\[[^\]]*\]\(([^)]+)\)/g;
const URI_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

function toPosix(filePath) {
  return filePath.replace(/\\/g, '/');
}

function collectMarkdownFiles(dirPath) {
  if (!existsSync(dirPath)) {
    return [];
  }
  const results = [];
  const entries = readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const absPath = resolve(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectMarkdownFiles(absPath));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      results.push(absPath);
    }
  }
  return results.sort();
}

function stripCodeBlocks(markdown) {
  return markdown.replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]+`/g, '');
}

function normalizeLinkTarget(rawTarget) {
  let target = rawTarget.trim();
  if (target.startsWith('<') && target.endsWith('>')) {
    target = target.slice(1, -1).trim();
  }
  const titleIdx = target.search(/\s+["']/);
  if (titleIdx > 0) {
    target = target.slice(0, titleIdx).trim();
  }
  return target;
}

function requiresDocId(relPosixPath) {
  return (
    /^docs\/[0-9][^/]*\.md$/.test(relPosixPath) ||
    /^docs\/specs\/[^/]+\.md$/.test(relPosixPath) ||
    /^docs\/adr\/[^/]+\.md$/.test(relPosixPath)
  );
}

/**
 * Validates markdown links across `docs/**\/*.md` and `Doc ID` headers on
 * `docs/[0-9]*.md`, `docs/specs/*.md`, and `docs/adr/*.md` (`SPEC-OPS-01` §3.1).
 */
export function validateDocs(repoRoot = DEFAULT_REPO_ROOT) {
  const docsDir = resolve(repoRoot, 'docs');
  const markdownFiles = collectMarkdownFiles(docsDir);
  const brokenLinks = [];
  const missingDocIds = [];
  let checkedLinks = 0;
  let checkedDocIdFiles = 0;

  for (const absFile of markdownFiles) {
    const relFile = toPosix(relative(repoRoot, absFile));
    const content = readFileSync(absFile, 'utf8');

    if (requiresDocId(relFile)) {
      checkedDocIdFiles += 1;
      if (!DOC_ID_LINE_RE.test(content)) {
        missingDocIds.push(relFile);
      }
    }

    const sanitized = stripCodeBlocks(content);
    let match;
    MARKDOWN_LINK_RE.lastIndex = 0;
    while ((match = MARKDOWN_LINK_RE.exec(sanitized)) !== null) {
      const link = normalizeLinkTarget(match[1] ?? '');
      if (!link || link.startsWith('#') || URI_SCHEME_RE.test(link)) {
        continue;
      }

      const targetWithoutAnchor = link.split('#')[0].split('?')[0];
      if (!targetWithoutAnchor) {
        continue;
      }

      checkedLinks += 1;
      const resolvedAbs = resolve(dirname(absFile), targetWithoutAnchor);
      const relFromRepo = toPosix(relative(repoRoot, resolvedAbs));
      if (relFromRepo.startsWith('..') || !existsSync(resolvedAbs)) {
        brokenLinks.push({
          file: relFile,
          link,
          resolvedTarget: relFromRepo,
        });
      }
    }
  }

  return {
    checkedFiles: markdownFiles.length,
    checkedDocIdFiles,
    checkedLinks,
    brokenLinks,
    missingDocIds,
  };
}

function runCli() {
  const result = validateDocs(DEFAULT_REPO_ROOT);
  if (result.brokenLinks.length > 0 || result.missingDocIds.length > 0) {
    console.error(
      `[validate-docs] FAILED: Broken links: ${JSON.stringify(result.brokenLinks)}; Missing Doc IDs: ${JSON.stringify(result.missingDocIds)}`,
    );
    process.exit(1);
  }

  console.log(
    `[validate-docs] OK: ${result.checkedFiles} docs scanned, ${result.checkedLinks} local links verified (Broken links: []), ${result.checkedDocIdFiles} Doc ID headers verified.`,
  );
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  resolve(process.argv[1]) === __filename;

if (isDirectRun) {
  runCli();
}
