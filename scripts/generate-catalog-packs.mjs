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
import { LEVEL_C2_ITEMS } from './catalog-data/level-c2.mjs';
import { LEVEL_BRIDGE_B1_ITEMS } from './catalog-data/level-bridge-b1.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const OUTPUT_DIR = resolve(__dirname, '../public/packs/catalog');

const MAX_CATALOG_BYTES = 512_000;
const LANGUAGES = ['en', 'zh', 'ja', 'ko'];
const LEVELS_BY_LANGUAGE = {
  en: [
    { code: 'A0', nativeLevel: 'A0', slug: 'a0', items: LEVEL_A0_ITEMS },
    { code: 'A1', nativeLevel: 'A1', slug: 'a1', items: LEVEL_A1_ITEMS },
    { code: 'A2', nativeLevel: 'A2', slug: 'a2', items: LEVEL_A2_ITEMS },
    { code: 'B1', nativeLevel: 'B1', slug: 'b1', items: LEVEL_B1_ITEMS },
    { code: 'B2', nativeLevel: 'B2', slug: 'b2', items: LEVEL_B2_ITEMS },
    { code: 'C1', nativeLevel: 'C1', slug: 'c1', items: LEVEL_C1_ITEMS },
    { code: 'C2', nativeLevel: 'C2', slug: 'c2', items: LEVEL_C2_ITEMS },
  ],
  zh: [
    { code: 'A0', nativeLevel: 'A0', slug: 'a0', items: LEVEL_A0_ITEMS },
    { code: 'A1', nativeLevel: 'HSK 1', slug: 'a1', items: LEVEL_A1_ITEMS },
    { code: 'A2', nativeLevel: 'HSK 2', slug: 'a2', items: LEVEL_A2_ITEMS },
    { code: 'B1', nativeLevel: 'HSK 3', slug: 'hsk3', items: LEVEL_BRIDGE_B1_ITEMS },
    { code: 'B1', nativeLevel: 'HSK 4', slug: 'b1', items: LEVEL_B1_ITEMS },
    { code: 'B2', nativeLevel: 'HSK 5', slug: 'b2', items: LEVEL_B2_ITEMS },
    { code: 'C1', nativeLevel: 'HSK 6', slug: 'c1', items: LEVEL_C1_ITEMS },
    { code: 'C2', nativeLevel: 'HSK 7-9', slug: 'hsk79', items: LEVEL_C2_ITEMS },
  ],
  ja: [
    { code: 'A0', nativeLevel: 'A0', slug: 'a0', items: LEVEL_A0_ITEMS },
    { code: 'A1', nativeLevel: 'N5', slug: 'a1', items: LEVEL_A1_ITEMS },
    { code: 'A2', nativeLevel: 'N4', slug: 'a2', items: LEVEL_A2_ITEMS },
    { code: 'B1', nativeLevel: 'N3', slug: 'b1', items: LEVEL_B1_ITEMS },
    { code: 'B2', nativeLevel: 'N2', slug: 'b2', items: LEVEL_B2_ITEMS },
    { code: 'C1', nativeLevel: 'N1', slug: 'c1', items: LEVEL_C1_ITEMS },
    { code: 'C2', nativeLevel: 'N1+', slug: 'c2', items: LEVEL_C2_ITEMS },
  ],
  ko: [
    { code: 'A0', nativeLevel: 'A0', slug: 'a0', items: LEVEL_A0_ITEMS },
    { code: 'A1', nativeLevel: 'TOPIK 1', slug: 'a1', items: LEVEL_A1_ITEMS },
    { code: 'A2', nativeLevel: 'TOPIK 2', slug: 'a2', items: LEVEL_A2_ITEMS },
    { code: 'B1', nativeLevel: 'TOPIK 3', slug: 'topik3', items: LEVEL_BRIDGE_B1_ITEMS },
    { code: 'B1', nativeLevel: 'TOPIK 4', slug: 'b1', items: LEVEL_B1_ITEMS },
    { code: 'B2', nativeLevel: 'TOPIK 5', slug: 'b2', items: LEVEL_B2_ITEMS },
    { code: 'C1', nativeLevel: 'TOPIK 6', slug: 'c1', items: LEVEL_C1_ITEMS },
  ],
};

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
const BRACKET_RUBY_RE = /\[[^[\]|]+\|[^[\]|]+\]/;
const KANJI_RE = /[\u4e00-\u9faf\u3400-\u4dbf]/;

function assertValidJaRubyText(text, context) {
  if (BRACKET_RUBY_RE.test(text)) {
    throw new Error(`Bracketed [kanji|kana] typo in ${context}: "${text}"`);
  }
  const tokens = [...text.matchAll(RUBY_PAIR_RE)];
  for (const match of tokens) {
    if (KANJI_RE.test(match[2])) {
      throw new Error(`Kanji found inside reading part in ${context}: "${text}"`);
    }
  }
  const stripped = text.replace(RUBY_PAIR_RE, '');
  if (
    stripped.includes('{') ||
    stripped.includes('}') ||
    stripped.includes('|') ||
    KANJI_RE.test(stripped)
  ) {
    throw new Error(`Unwrapped or malformed JA ruby in ${context}: "${text}"`);
  }
}

function assertValidRubyIfAnnotated(text, context) {
  if (BRACKET_RUBY_RE.test(text)) {
    throw new Error(`Bracketed [kanji|kana] typo in ${context}: "${text}"`);
  }
  if (!text.includes('{') && !text.includes('}')) {
    return;
  }
  assertValidJaRubyText(text, context);
}

function deriveRecommendedModes(level, domain) {
  const isUpper = level === 'B2' || level === 'C1' || level === 'C2';
  if (isUpper && (domain === 'society_debate' || domain === 'culture_media')) {
    return ['debate', 'retell'];
  }
  if (
    domain === 'workplace_meetings' ||
    domain === 'job_interview' ||
    domain === 'business_negotiation' ||
    domain === 'tech_projects'
  ) {
    if (isUpper) {
      return ['coach', 'drill_432'];
    }
    return level === 'A0' ? ['roleplay'] : ['coach'];
  }
  if (
    isUpper &&
    (domain === 'food_shopping' || domain === 'travel_transport' || domain === 'health_emergency')
  ) {
    return ['roleplay', 'reflex'];
  }
  return ['roleplay'];
}

function buildLanguageCatalog(lang) {
  const entries = [];
  const seenDomains = new Set();
  const levels = LEVELS_BY_LANGUAGE[lang];
  if (!levels) {
    throw new Error(`Missing level configuration for language "${lang}"`);
  }

  for (const level of levels) {
    if (level.items.length !== 100) {
      throw new Error(
        `Level ${level.code} (${level.nativeLevel}) expected 100 items, got ${level.items.length}`,
      );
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
        throw new Error(
          `Duplicate or empty titleVi in (${lang}, ${level.nativeLevel}): "${raw.titleVi}"`,
        );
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
          if (level.code === 'A0') {
            assertValidJaRubyText(s, id);
          } else {
            assertValidRubyIfAnnotated(s, id);
          }
        }
      }

      entries.push({
        id,
        num,
        language: lang,
        level: level.code,
        nativeLevel: level.nativeLevel,
        domain: raw.domain,
        titleVi: raw.titleVi.trim(),
        setting: raw.setting.trim(),
        userRole: raw.userRole.trim(),
        aiRole: raw.aiRole.trim(),
        goalVi: raw.goalVi.trim(),
        twists: raw.twists.map((t) => t.trim()),
        starterSentences: starters.map((s) => s.trim()),
        recommendedModes: deriveRecommendedModes(level.code, raw.domain),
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
