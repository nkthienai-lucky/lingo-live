/* global console, process */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DEFAULT_REPO_ROOT = resolve(__dirname, '..');
const BASE_LOCALE = 'vi';
const PLACEHOLDER_RE = /\{\{(\w+)\}\}/g;
const PLURAL_SUFFIX_RE = /_(zero|one|two|few|many|other)$/;

function toPosix(filePath) {
  return filePath.replace(/\\/g, '/');
}

function walkFiles(dirPath, predicate) {
  if (!existsSync(dirPath)) {
    return [];
  }
  const results = [];
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const absPath = resolve(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(absPath, predicate));
    } else if (entry.isFile() && predicate(entry.name)) {
      results.push(absPath);
    }
  }
  return results.sort();
}

function flatten(node, prefix, out) {
  for (const [key, value] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      out.set(path, value);
    } else if (value && typeof value === 'object') {
      flatten(value, path, out);
    }
  }
}

/**
 * Loads `src/locales/<locale>/<namespace>[.<part>].json` fragments into `Map<locale, Map<key, string>>`.
 * `<namespace>.entry.json` carries the entry-chunk part of a namespace whose rest is a lazy fragment;
 * a key defined by two fragments is reported in `duplicateKeys` (the union must be the full dictionary).
 */
function loadLocales(repoRoot, duplicateKeys = []) {
  const localesDir = resolve(repoRoot, 'src/locales');
  const locales = new Map();
  if (!existsSync(localesDir)) {
    return locales;
  }
  for (const entry of readdirSync(localesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue;
    }
    const dir = resolve(localesDir, entry.name);
    const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
    if (files.length === 0) {
      continue; // `lazy/` holds register modules, not a locale
    }
    const flat = new Map();
    for (const file of files) {
      const namespace = file.split('.')[0];
      const part = new Map();
      flatten(JSON.parse(readFileSync(resolve(dir, file), 'utf8')), namespace, part);
      for (const [key, value] of part) {
        if (flat.has(key)) {
          duplicateKeys.push({ locale: entry.name, key, file });
        }
        flat.set(key, value);
      }
    }
    locales.set(entry.name, flat);
  }
  return locales;
}

function placeholdersOf(template) {
  return [...new Set([...template.matchAll(PLACEHOLDER_RE)].map((m) => m[1]))].sort();
}

/** Resolves a call key (or its plural variants) in a dictionary; returns the templates found. */
function resolveTemplates(dict, key) {
  if (dict.has(key)) {
    return [dict.get(key)];
  }
  const variants = [];
  for (const [k, v] of dict) {
    if (
      k.startsWith(`${key}_`) &&
      PLURAL_SUFFIX_RE.test(k) &&
      k.length === key.length + 1 + k.split('_').pop().length
    ) {
      variants.push(v);
    }
  }
  return variants;
}

/** Extracts top-level property names of an object literal starting at `start` (`{`); null when unparseable. */
function parseObjectLiteralKeys(source, start) {
  let depth = 0;
  let index = start;
  const entries = [];
  let current = '';
  for (; index < source.length; index += 1) {
    const ch = source[index];
    if (ch === '{' || ch === '(' || ch === '[') {
      depth += 1;
      if (depth > 1) {
        current += ch;
      }
    } else if (ch === '}' || ch === ')' || ch === ']') {
      depth -= 1;
      if (depth === 0) {
        entries.push(current);
        break;
      }
      current += ch;
    } else if (ch === ',' && depth === 1) {
      entries.push(current);
      current = '';
    } else if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      current += ch;
      index += 1;
      while (index < source.length && source[index] !== quote) {
        if (source[index] === '\\') {
          current += source[index];
          index += 1;
        }
        current += source[index];
        index += 1;
      }
      current += quote;
    } else {
      current += ch;
    }
  }
  if (depth !== 0) {
    return null;
  }
  const names = [];
  for (const raw of entries) {
    const text = raw.trim();
    if (!text) {
      continue;
    }
    if (text.startsWith('...') || text.startsWith('[')) {
      return null;
    }
    const match = /^(?:'([^']+)'|"([^"]+)"|([A-Za-z_$][\w$]*))/.exec(text);
    if (!match) {
      return null;
    }
    names.push(match[1] ?? match[2] ?? match[3]);
  }
  return [...new Set(names)].sort();
}

const T_CALL_RE = /(?<![\w.$])t\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1\s*([,)])/g;
const TEMPLATE_PREFIX_RE = /`([A-Za-z][\w-]*(?:\.[\w-]+)*\.)\$\{/g;
const STRING_LITERAL_RE = /(['"`])([A-Za-z][\w-]*(?:\.[\w-]+)+)\1/g;

/**
 * Validates the Vietnamese UI dictionary against `t()` call sites (`UX-XC-18`):
 * - `missing`: static keys used in `t('…')` that do not exist in `vi` (error).
 * - `placeholderMismatches`: `{{var}}` set differs from the call's object literal (error).
 * - `duplicateKeys`: the same key defined by two fragments of one locale (error).
 * - `localeMismatches`: another `src/locales/<code>/` lacks a `vi` key, defines a key `vi` does not have
 *   (except extra plural forms of a `vi` key) or drifts placeholders (error).
 * - `unused`: `vi` keys never referenced as a string literal or dynamic prefix (warning only).
 */
export function checkLocales(repoRoot = DEFAULT_REPO_ROOT) {
  const duplicateKeys = [];
  const locales = loadLocales(repoRoot, duplicateKeys);
  const base = locales.get(BASE_LOCALE) ?? new Map();
  const sourceFiles = walkFiles(resolve(repoRoot, 'src'), (name) => /\.(ts|tsx)$/.test(name));

  const missing = [];
  const placeholderMismatches = [];
  const usedKeys = new Set();
  const dynamicPrefixes = new Set();

  for (const absFile of sourceFiles) {
    const relFile = toPosix(relative(repoRoot, absFile));
    const source = readFileSync(absFile, 'utf8');

    for (const match of source.matchAll(STRING_LITERAL_RE)) {
      usedKeys.add(match[2]);
    }
    // Keys built as `ns.group.${x}` (also through `as 'ns.group.y'` casts) count as usage of the prefix.
    for (const match of source.matchAll(TEMPLATE_PREFIX_RE)) {
      dynamicPrefixes.add(match[1]);
    }

    T_CALL_RE.lastIndex = 0;
    let match;
    while ((match = T_CALL_RE.exec(source)) !== null) {
      const [, quote, key, terminator] = match;
      if (quote === '`' && key.includes('${')) {
        dynamicPrefixes.add(key.slice(0, key.indexOf('${')));
        continue;
      }
      usedKeys.add(key);
      const templates = resolveTemplates(base, key);
      if (templates.length === 0) {
        missing.push({ file: relFile, key });
        continue;
      }
      if (terminator !== ',') {
        continue;
      }
      let cursor = T_CALL_RE.lastIndex;
      while (/\s/.test(source[cursor] ?? '')) {
        cursor += 1;
      }
      if (source[cursor] !== '{') {
        continue;
      }
      const actual = parseObjectLiteralKeys(source, cursor);
      if (actual === null) {
        continue;
      }
      const expected = [...new Set(templates.flatMap(placeholdersOf))].sort();
      if (expected.join('|') !== actual.join('|')) {
        placeholderMismatches.push({ file: relFile, key, expected, actual });
      }
    }
  }

  const localeMismatches = [];
  for (const [locale, dict] of locales) {
    if (locale === BASE_LOCALE) {
      continue;
    }
    for (const [key, template] of base) {
      const other = dict.get(key);
      if (other === undefined) {
        localeMismatches.push({ locale, key, kind: 'missing' });
      } else if (placeholdersOf(other).join('|') !== placeholdersOf(template).join('|')) {
        localeMismatches.push({ locale, key, kind: 'placeholders' });
      }
    }
    // A translation may not invent keys. The one exception is an extra plural form (`<key>_one`,
    // `<key>_few`...) of a key `vi` defines, because `vi` only needs `_other` while `en` needs `_one`.
    for (const [key, template] of dict) {
      if (base.has(key)) {
        continue;
      }
      const pluralBase = key.replace(PLURAL_SUFFIX_RE, '');
      const reference =
        pluralBase !== key ? (base.get(pluralBase) ?? base.get(`${pluralBase}_other`)) : undefined;
      if (reference === undefined) {
        localeMismatches.push({ locale, key, kind: 'extra' });
      } else if (placeholdersOf(template).join('|') !== placeholdersOf(reference).join('|')) {
        localeMismatches.push({ locale, key, kind: 'placeholders' });
      }
    }
  }

  const unused = [...base.keys()].filter((key) => {
    if (usedKeys.has(key)) {
      return false;
    }
    const pluralBase = key.replace(PLURAL_SUFFIX_RE, '');
    if (pluralBase !== key && usedKeys.has(pluralBase)) {
      return false;
    }
    for (const prefix of dynamicPrefixes) {
      if (key.startsWith(prefix)) {
        return false;
      }
    }
    return true;
  });

  return {
    keyCount: base.size,
    duplicateKeys,
    missing,
    placeholderMismatches,
    localeMismatches,
    unused,
  };
}

function runCli() {
  const strict = process.argv.includes('--strict');
  const result = checkLocales(DEFAULT_REPO_ROOT);
  if (result.unused.length > 0) {
    const log = strict ? console.error : console.warn;
    log(
      `[check-locales] ${strict ? 'FAILED' : 'WARN'}: ${result.unused.length} unused key(s):\n  ${result.unused.join('\n  ')}`,
    );
  }
  if (
    (strict && result.unused.length > 0) ||
    result.missing.length > 0 ||
    result.placeholderMismatches.length > 0 ||
    result.localeMismatches.length > 0 ||
    result.duplicateKeys.length > 0
  ) {
    console.error(
      `[check-locales] FAILED: missing=${JSON.stringify(result.missing)}; placeholderMismatches=${JSON.stringify(result.placeholderMismatches)}; localeMismatches=${JSON.stringify(result.localeMismatches)}; duplicateKeys=${JSON.stringify(result.duplicateKeys)}`,
    );
    process.exit(1);
  }
  console.log(
    `[check-locales] OK: ${result.keyCount} keys, 0 missing, 0 placeholder mismatches, ${result.unused.length} unused.`,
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
