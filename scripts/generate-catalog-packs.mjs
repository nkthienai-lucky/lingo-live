/* global Buffer, console */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEVEL_A0_ITEMS } from './catalog-data/level-a0.mjs';
import { LEVEL_A1_ITEMS } from './catalog-data/level-a1.mjs';
import { LEVEL_A2_ITEMS } from './catalog-data/level-a2.mjs';
import { LEVEL_B1_ITEMS } from './catalog-data/level-b1.mjs';
import { LEVEL_B2_ITEMS } from './catalog-data/level-b2.mjs';
import { LEVEL_C1_ITEMS } from './catalog-data/level-c1.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const OUTPUT_DIR = resolve(__dirname, '../public/packs/catalog');

const MAX_CATALOG_BYTES = 358_400;
const LANGUAGES = ['en', 'zh', 'ja', 'ko'];
const LEVELS = [
  { code: 'A0', slug: 'a0', items: LEVEL_A0_ITEMS },
  { code: 'A1', slug: 'a1', items: LEVEL_A1_ITEMS },
  { code: 'A2', slug: 'a2', items: LEVEL_A2_ITEMS },
  { code: 'B1', slug: 'b1', items: LEVEL_B1_ITEMS },
  { code: 'B2', slug: 'b2', items: LEVEL_B2_ITEMS },
  { code: 'C1', slug: 'c1', items: LEVEL_C1_ITEMS },
];

const EXPECTED_DOMAINS = new Set([
  'daily_life',
  'food_shopping',
  'travel_transport',
  'health_emergency',
  'social_friends',
  'study_campus',
  'workplace_meetings',
  'job_interview',
  'business_negotiation',
  'tech_projects',
  'culture_media',
  'society_debate',
]);

const RUBY_PAIR_RE = /\{([^|{}]+)\|([^|{}]+)\}/g;
const KANJI_RE = /[\u4e00-\u9faf\u3400-\u4dbf]/;

function assertValidRubyIfAnnotated(text, context) {
  if (!text.includes('{') && !text.includes('}')) {
    return;
  }
  const stripped = text.replace(RUBY_PAIR_RE, '');
  if (stripped.includes('{') || stripped.includes('}') || KANJI_RE.test(stripped)) {
    throw new Error(`Invalid JA ruby annotation in ${context}: "${text}"`);
  }
}

function buildLanguageCatalog(lang) {
  const entries = [];
  const seenDomains = new Set();

  for (const level of LEVELS) {
    if (level.items.length !== 100) {
      throw new Error(`Level ${level.code} expected 100 items, got ${level.items.length}`);
    }
    const seenTitles = new Set();

    level.items.forEach((raw, idx) => {
      const num = idx + 1;
      const padded = String(num).padStart(3, '0');
      const id = `${lang}-${level.slug}-${padded}`;

      if (!EXPECTED_DOMAINS.has(raw.domain)) {
        throw new Error(`Invalid domain "${raw.domain}" at ${id}`);
      }
      seenDomains.add(raw.domain);

      const normalizedTitle = raw.titleVi.trim().toLowerCase();
      if (!normalizedTitle || seenTitles.has(normalizedTitle)) {
        throw new Error(`Duplicate or empty titleVi in (${lang}, ${level.code}): "${raw.titleVi}"`);
      }
      seenTitles.add(normalizedTitle);

      const starters = raw[lang];
      if (!Array.isArray(starters) || starters.length !== 3 || starters.some((s) => !s?.trim())) {
        throw new Error(`Invalid starterSentences at ${id}`);
      }
      if (
        !Array.isArray(raw.twists) ||
        raw.twists.length !== 3 ||
        raw.twists.some((t) => !t?.trim())
      ) {
        throw new Error(`Invalid twists at ${id}`);
      }

      if (lang === 'ja') {
        for (const s of starters) {
          assertValidRubyIfAnnotated(s, id);
        }
      }

      entries.push({
        id,
        num,
        language: lang,
        level: level.code,
        domain: raw.domain,
        titleVi: raw.titleVi.trim(),
        setting: raw.setting.trim(),
        userRole: raw.userRole.trim(),
        aiRole: raw.aiRole.trim(),
        goalVi: raw.goalVi.trim(),
        twists: raw.twists.map((t) => t.trim()),
        starterSentences: starters.map((s) => s.trim()),
      });
    });
  }

  if (seenDomains.size !== EXPECTED_DOMAINS.size) {
    throw new Error(`Catalog "${lang}" missing domains: covered ${seenDomains.size}/12`);
  }

  return entries;
}

function main() {
  mkdirSync(OUTPUT_DIR, { recursive: true });
  const globalIds = new Set();

  for (const lang of LANGUAGES) {
    const entries = buildLanguageCatalog(lang);
    for (const item of entries) {
      if (globalIds.has(item.id)) {
        throw new Error(`Duplicate global catalog ID: ${item.id}`);
      }
      globalIds.add(item.id);
    }

    const lines = entries.map((item) => JSON.stringify(item)).join(',\n');
    const jsonText = `[\n${lines}\n]\n`;
    const byteLength = Buffer.byteLength(jsonText, 'utf8');

    if (byteLength >= MAX_CATALOG_BYTES) {
      throw new Error(
        `Catalog ${lang}-catalog.json is ${byteLength} bytes (>= ${MAX_CATALOG_BYTES} limit)`,
      );
    }

    const outPath = resolve(OUTPUT_DIR, `${lang}-catalog.json`);
    writeFileSync(outPath, jsonText, 'utf8');
    console.log(
      `Generated ${lang}-catalog.json: ${entries.length} situations, ${byteLength} bytes (${(byteLength / 1024).toFixed(1)} KiB)`,
    );
  }
}

main();
