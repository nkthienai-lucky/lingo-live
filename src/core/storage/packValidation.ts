import { z } from 'zod';
import { parseJaRuby, stripJaRubyAnnotations } from '../languages/JaRubyParser';
import {
  BUILTIN_EN_PROFILE,
  BUILTIN_JA_PROFILE,
  BUILTIN_KO_PROFILE,
  BUILTIN_ZH_PROFILE,
  getAllowedBandsForTrack,
  getCatalogLevelsForLanguage,
  resolveSituationNativeLevel,
} from '../languages/LanguageRegistry';
import {
  CatalogPackSchema,
  ExamPackSchema,
  PackManifestSchema,
  ScenarioPackSchema,
  StudyPathPackSchema,
} from './schemas';
import type {
  CatalogSituation,
  CefrLevel,
  ExamPack,
  LanguageProfile,
  PackManifest,
  ScenarioPack,
  SpeakingDomainId,
  StudyPathPack,
} from './types';

export const EXPECTED_SCENARIO_PACK_COUNT = 12;
export const EXPECTED_EXAM_PACK_COUNT = 14;
export const EXPECTED_STUDY_PATH_PACK_COUNT = 4;
export const EXPECTED_CATALOG_PACK_COUNT = 4;
export const EXPECTED_CATALOG_ITEMS_PER_LEVEL = 100;
export const EXPECTED_CATALOG_ITEMS_BY_LANG: Record<string, number> = {
  en: 700,
  zh: 800,
  ja: 700,
  ko: 700,
};
/** @deprecated Use `EXPECTED_CATALOG_ITEMS_BY_LANG` for per-language totals. */
export const EXPECTED_CATALOG_ITEMS_PER_LANG = 700;
export const MAX_CATALOG_BYTES = 512_000; // < 500 KiB
export const MIN_STUDY_PATH_LESSONS = 15;

export const REQUIRED_CEFR_LEVELS: readonly CefrLevel[] = [
  'A0',
  'A1',
  'A2',
  'B1',
  'B2',
  'C1',
  'C2',
];
export const REQUIRED_SPEAKING_DOMAINS: readonly SpeakingDomainId[] = [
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
];

const BUILTIN_PROFILES_BY_LANG: Record<string, LanguageProfile> = {
  en: BUILTIN_EN_PROFILE,
  zh: BUILTIN_ZH_PROFILE,
  ja: BUILTIN_JA_PROFILE,
  ko: BUILTIN_KO_PROFILE,
};
export const REQUIRED_SCENARIO_LANGUAGES = ['en', 'zh', 'ja', 'ko'] as const;
export const REQUIRED_SCENARIO_TRACKS = ['beginner', 'everyday', 'workplace'] as const;
export const REQUIRED_EXAM_TYPES = [
  'toeic_speaking',
  'ielts_speaking',
  'hskk_basic',
  'hskk_inter',
  'hskk_adv',
  'topik_speaking',
  'bjt',
] as const;

export const MAX_WEBP_BYTES = 51_200;
export const MAX_TOTAL_IMAGE_BYTES = 307_200;
export const MAX_WEBP_WIDTH_PX = 720;
export const MAX_M4A_BYTES = 40_960;

const KANJI_RE = /[\u4e00-\u9fff]/;
const BRACKET_RUBY_TYPO_RE = /\[[^[\]|]+\|[^[\]|]+\]/;
const ScenarioPackListSchema = z.array(ScenarioPackSchema).min(2);

/** Disk file descriptor passed into `validatePackCollection()` from Node scripts or Vitest. */
export interface PackDiskFileInput {
  assetPath: string;
  size: number;
  bytes?: Uint8Array;
}

/** In-memory parsed pack bundle passed into `validatePackCollection()`. */
export interface PackCollectionValidationInput {
  manifestRaw: unknown;
  scenariosByPath: ReadonlyMap<string, unknown>;
  examsByPath: ReadonlyMap<string, unknown>;
  studyPathsByPath?: ReadonlyMap<string, unknown>;
  catalogsByPath?: ReadonlyMap<string, unknown>;
  diskFiles: ReadonlyArray<PackDiskFileInput>;
}

/** Verified summary metrics returned by `validatePackCollection()`. */
export interface PackValidationSummary {
  manifest: PackManifest;
  scenarioPacks: Map<string, ScenarioPack[]>;
  examPacks: Map<string, ExamPack>;
  studyPathPacks: Map<string, StudyPathPack>;
  catalogPacks: Map<string, CatalogSituation[]>;
  scenarioCount: number;
  examQuestionCount: number;
  studyPathLessonCount: number;
  catalogSituationCount: number;
  referencedImagesCount: number;
  totalImageBytes: number;
  referencedAudioCount: number;
  totalAudioBytes: number;
}

function readAscii(bytes: Uint8Array, start: number, end: number): string {
  let out = '';
  for (let i = start; i < end && i < bytes.length; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function bytesContainAscii(bytes: Uint8Array, needle: string): boolean {
  if (needle.length === 0 || bytes.length < needle.length) {
    return false;
  }
  const codes = Array.from(needle, (ch) => ch.charCodeAt(0));
  outer: for (let i = 0; i <= bytes.length - codes.length; i += 1) {
    for (let j = 0; j < codes.length; j += 1) {
      if (bytes[i + j] !== codes[j]) {
        continue outer;
      }
    }
    return true;
  }
  return false;
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function normalizeCatalogTitleVi(title: string): string {
  return title.trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
}

function validateJaCatalogStringIfRuby(text: string, contextLabel: string): void {
  if (text.includes('{') || text.includes('}')) {
    assertValidJaRubyText(text, contextLabel);
  } else if (BRACKET_RUBY_TYPO_RE.test(text)) {
    throw new Error(`Bracketed [kanji|kana] typo in ${contextLabel} (use {kanji|kana}): "${text}"`);
  }
}

/** Validates a single language catalog pack (`700–800` items, `100` per native level, `12` domains, `< 500 KiB`). */
function validateCatalogEntries(
  manifest: PackManifest,
  catalogsByPath: ReadonlyMap<string, unknown> | undefined,
  diskFileByPath: ReadonlyMap<string, PackDiskFileInput>,
): {
  catalogPacks: Map<string, CatalogSituation[]>;
  catalogById: Map<string, CatalogSituation>;
  seenCatalogFiles: Set<string>;
  catalogSituationCount: number;
} {
  const entries = manifest.catalogs ?? [];
  if (entries.length < EXPECTED_CATALOG_PACK_COUNT) {
    throw new Error(
      `Manifest catalogs length must be >= ${EXPECTED_CATALOG_PACK_COUNT}, got ${entries.length}`,
    );
  }

  const seenCatalogPackIds = new Set<string>();
  const seenCatalogFiles = new Set<string>();
  const coveredCatalogLangs = new Set<string>();
  const catalogById = new Map<string, CatalogSituation>();
  const catalogPacks = new Map<string, CatalogSituation[]>();
  let catalogSituationCount = 0;

  for (const entry of entries) {
    if (seenCatalogPackIds.has(entry.id)) {
      throw new Error(`Duplicate manifest catalog entry id: ${entry.id}`);
    }
    seenCatalogPackIds.add(entry.id);
    if (seenCatalogFiles.has(entry.path)) {
      throw new Error(`Duplicate manifest catalog path: ${entry.path}`);
    }
    seenCatalogFiles.add(entry.path);
    coveredCatalogLangs.add(entry.language);

    const diskFile = diskFileByPath.get(entry.path);
    if (!diskFile) {
      throw new Error(`Missing catalog file on disk: ${entry.path}`);
    }
    if (diskFile.size <= 0 || diskFile.size >= MAX_CATALOG_BYTES) {
      throw new Error(
        `Catalog file size ${diskFile.size} B exceeds < ${MAX_CATALOG_BYTES} B (< 500 KiB) limit: ${entry.path}`,
      );
    }

    const raw = catalogsByPath?.get(entry.path);
    if (raw === undefined) {
      throw new Error(`Missing catalog JSON file: ${entry.path}`);
    }
    const items = CatalogPackSchema.parse(raw);

    const expectedTotal =
      EXPECTED_CATALOG_ITEMS_BY_LANG[entry.language] ?? EXPECTED_CATALOG_ITEMS_PER_LANG;
    if (items.length !== entry.count || items.length !== expectedTotal) {
      throw new Error(
        `Catalog ${entry.id} count mismatch: manifest=${entry.count}, actual=${items.length}, expected=${expectedTotal}`,
      );
    }

    const nativeLevelSpecs = getCatalogLevelsForLanguage(entry.language);
    const expectedCefrByNativeLevel = new Map(
      nativeLevelSpecs.map((spec) => [spec.key, spec.cefr]),
    );
    const numsByNativeLevel = new Map<string, Set<number>>();
    const titlesByNativeLevel = new Map<string, Set<string>>();
    const coveredDomains = new Set<SpeakingDomainId>();

    for (const situation of items) {
      if (situation.language !== entry.language) {
        throw new Error(
          `Catalog situation ${situation.id} language "${situation.language}" mismatches manifest "${entry.language}"`,
        );
      }
      if (catalogById.has(situation.id)) {
        throw new Error(`Duplicate catalog situation id: ${situation.id}`);
      }
      catalogById.set(situation.id, situation);

      const nativeLevel = resolveSituationNativeLevel(situation);
      const expectedCefr = expectedCefrByNativeLevel.get(nativeLevel);
      if (!expectedCefr) {
        throw new Error(
          `Catalog situation ${situation.id} has unexpected nativeLevel "${nativeLevel}" for language "${entry.language}"`,
        );
      }
      if (situation.level !== expectedCefr) {
        throw new Error(
          `Catalog situation ${situation.id} level "${situation.level}" mismatches expected CEFR "${expectedCefr}" for nativeLevel "${nativeLevel}"`,
        );
      }

      if (situation.num < 1 || situation.num > EXPECTED_CATALOG_ITEMS_PER_LEVEL) {
        throw new Error(
          `Catalog situation ${situation.id} num ${situation.num} out of range 1..${EXPECTED_CATALOG_ITEMS_PER_LEVEL}`,
        );
      }

      let levelNums = numsByNativeLevel.get(nativeLevel);
      if (!levelNums) {
        levelNums = new Set<number>();
        numsByNativeLevel.set(nativeLevel, levelNums);
      }
      if (levelNums.has(situation.num)) {
        throw new Error(
          `Duplicate catalog num ${situation.num} in (${situation.language}, ${nativeLevel})`,
        );
      }
      levelNums.add(situation.num);

      let levelTitles = titlesByNativeLevel.get(nativeLevel);
      if (!levelTitles) {
        levelTitles = new Set<string>();
        titlesByNativeLevel.set(nativeLevel, levelTitles);
      }
      const normTitle = normalizeCatalogTitleVi(situation.titleVi);
      if (!normTitle || levelTitles.has(normTitle)) {
        throw new Error(
          `Duplicate catalog titleVi "${situation.titleVi}" in (${situation.language}, ${nativeLevel})`,
        );
      }
      levelTitles.add(normTitle);

      coveredDomains.add(situation.domain);

      if (entry.language === 'ja') {
        validateJaCatalogStringIfRuby(situation.titleVi, `${situation.id}.titleVi`);
        validateJaCatalogStringIfRuby(situation.userRole, `${situation.id}.userRole`);
        validateJaCatalogStringIfRuby(situation.goalVi, `${situation.id}.goalVi`);
        for (const [idx, twist] of situation.twists.entries()) {
          validateJaCatalogStringIfRuby(twist, `${situation.id}.twists[${idx}]`);
        }
        for (const [idx, sentence] of situation.starterSentences.entries()) {
          validateJaCatalogStringIfRuby(sentence, `${situation.id}.starterSentences[${idx}]`);
        }
      }

      catalogSituationCount += 1;
    }

    for (const spec of nativeLevelSpecs) {
      const countForLevel = numsByNativeLevel.get(spec.key)?.size ?? 0;
      if (countForLevel !== EXPECTED_CATALOG_ITEMS_PER_LEVEL) {
        throw new Error(
          `Catalog ${entry.id} native level ${spec.key} has ${countForLevel} items, expected ${EXPECTED_CATALOG_ITEMS_PER_LEVEL}`,
        );
      }
    }

    for (const domain of REQUIRED_SPEAKING_DOMAINS) {
      if (!coveredDomains.has(domain)) {
        throw new Error(`Catalog ${entry.id} missing required SpeakingDomainId: ${domain}`);
      }
    }

    catalogPacks.set(entry.language, items);
  }

  for (const lang of REQUIRED_SCENARIO_LANGUAGES) {
    if (!coveredCatalogLangs.has(lang)) {
      throw new Error(`Manifest missing required catalog language: ${lang}`);
    }
  }

  return {
    catalogPacks,
    catalogById,
    seenCatalogFiles,
    catalogSituationCount,
  };
}

/** Parses RIFF/WEBP container dimensions (`VP8X`, `VP8L`, or `VP8 `). */
export function parseWebpDimensions(
  bytes: Uint8Array,
  fileLabel: string,
): { width: number; height: number } {
  if (bytes.length < 30) {
    throw new Error(`Invalid WebP (too small): ${fileLabel}`);
  }
  const riff = readAscii(bytes, 0, 4);
  const webp = readAscii(bytes, 8, 12);
  if (riff !== 'RIFF' || webp !== 'WEBP') {
    throw new Error(`Invalid RIFF/WEBP header in ${fileLabel}`);
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunkType = readAscii(bytes, 12, 16);
  if (chunkType === 'VP8X') {
    const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
    const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
    return { width, height };
  }
  if (chunkType === 'VP8L') {
    const bits = view.getUint32(21, true);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }
  if (chunkType === 'VP8 ') {
    const width = view.getUint16(26, true) & 0x3fff;
    const height = view.getUint16(28, true) & 0x3fff;
    return { width, height };
  }
  throw new Error(`Unsupported WebP chunk type "${chunkType}" in ${fileLabel}`);
}

/** Validates a `.webp` image buffer against size (`<= 50KB`), RIFF/WEBP header, and width (`<= 720px`). */
export function validateWebpBytes(bytes: Uint8Array, fileLabel: string): number {
  if (bytes.byteLength <= 0 || bytes.byteLength > MAX_WEBP_BYTES) {
    throw new Error(
      `WebP size ${bytes.byteLength} B exceeds ${MAX_WEBP_BYTES} B limit: ${fileLabel}`,
    );
  }
  const { width, height } = parseWebpDimensions(bytes, fileLabel);
  if (width <= 0 || width > MAX_WEBP_WIDTH_PX || height <= 0) {
    throw new Error(
      `WebP dimensions ${width}x${height} exceed ${MAX_WEBP_WIDTH_PX}px: ${fileLabel}`,
    );
  }
  return bytes.byteLength;
}

/** Validates an iOS-safe `.m4a` audio buffer (`<= 40KB`, `ftyp` header, and `mp4a` atom). */
export function validateM4aBytes(bytes: Uint8Array, fileLabel: string): number {
  if (!fileLabel.toLowerCase().endsWith('.m4a')) {
    throw new Error(`Audio asset must use iOS-safe .m4a format: ${fileLabel}`);
  }
  if (bytes.byteLength <= 0 || bytes.byteLength > MAX_M4A_BYTES) {
    throw new Error(
      `M4A size ${bytes.byteLength} B exceeds ${MAX_M4A_BYTES} B limit: ${fileLabel}`,
    );
  }
  if (bytes.byteLength < 12 || readAscii(bytes, 4, 8) !== 'ftyp') {
    throw new Error(`Invalid MP4/M4A ftyp header in ${fileLabel}`);
  }
  if (!bytesContainAscii(bytes, 'mp4a')) {
    throw new Error(`Missing mp4a AAC track atom in ${fileLabel}`);
  }
  return bytes.byteLength;
}

/**
 * Validates that a Japanese string has zero `LL-CNT-705` syntax errors, zero bracketed `[kanji|kana]`
 * typos, zero stray `|` characters, and zero unwrapped Kanji after stripping `{kanji|kana}` annotations.
 */
export function assertValidJaRubyText(text: string, contextLabel: string): void {
  const parsed = parseJaRuby(text);
  if (parsed.warnings.length > 0) {
    const first = parsed.warnings[0];
    throw new Error(
      `[LL-CNT-705] Malformed {kanji|kana} syntax in ${contextLabel} (${first.reason} at ${first.index}): "${text}"`,
    );
  }
  for (const seg of parsed.segments) {
    if (seg.type === 'ruby') {
      if (KANJI_RE.test(seg.rt)) {
        throw new Error(`Reading part contains Kanji in ${contextLabel}: "${text}"`);
      }
      continue;
    }
    if (BRACKET_RUBY_TYPO_RE.test(seg.text)) {
      throw new Error(
        `Bracketed [kanji|kana] typo in ${contextLabel} (use {kanji|kana}): "${text}"`,
      );
    }
    if (seg.text.includes('|')) {
      throw new Error(`Stray '|' outside {kanji|kana} in ${contextLabel}: "${text}"`);
    }
    if (KANJI_RE.test(seg.text)) {
      throw new Error(`Unwrapped Kanji in ${contextLabel}: "${text}"`);
    }
  }
}

/** Validates every Japanese string field in a `ScenarioPack` (`openingPrompt`, `warmupPhrases`, `templates`, `staticHints`, `objectiveChecklist`, `titleVi`). */
export function validateJaScenarioStrings(scenario: ScenarioPack): void {
  assertValidJaRubyText(scenario.titleVi, `${scenario.id}.titleVi`);
  assertValidJaRubyText(scenario.aiPersona, `${scenario.id}.aiPersona`);
  assertValidJaRubyText(scenario.openingPrompt, `${scenario.id}.openingPrompt`);
  for (const [idx, obj] of scenario.objectiveChecklist.entries()) {
    assertValidJaRubyText(obj, `${scenario.id}.objectiveChecklist[${idx}]`);
  }
  for (const [idx, item] of scenario.warmupPhrases.entries()) {
    assertValidJaRubyText(item.phrase, `${scenario.id}.warmupPhrases[${idx}].phrase`);
    assertValidJaRubyText(item.example, `${scenario.id}.warmupPhrases[${idx}].example`);
    assertValidJaRubyText(item.meaningVi, `${scenario.id}.warmupPhrases[${idx}].meaningVi`);
    if (item.phonetics) {
      assertValidJaRubyText(item.phonetics, `${scenario.id}.warmupPhrases[${idx}].phonetics`);
    }
  }
  for (const [idx, tpl] of scenario.templates.entries()) {
    assertValidJaRubyText(tpl.pattern, `${scenario.id}.templates[${idx}].pattern`);
    assertValidJaRubyText(tpl.hintVi, `${scenario.id}.templates[${idx}].hintVi`);
    if (tpl.phonetics) {
      assertValidJaRubyText(tpl.phonetics, `${scenario.id}.templates[${idx}].phonetics`);
    }
  }
  for (const [idx, hint] of scenario.staticHints.entries()) {
    assertValidJaRubyText(hint, `${scenario.id}.staticHints[${idx}]`);
  }
}

/** Validates every Japanese string field in a `BJT` / JA `ExamPack`. */
export function validateJaExamStrings(exam: ExamPack): void {
  assertValidJaRubyText(exam.titleVi, `${exam.id}.titleVi`);
  for (const q of exam.questions) {
    assertValidJaRubyText(q.promptText, `${exam.id}.Q${q.qNum}.promptText`);
    for (const [idx, bullet] of (q.cueCardBullets ?? []).entries()) {
      assertValidJaRubyText(bullet, `${exam.id}.Q${q.qNum}.cueCardBullets[${idx}]`);
    }
    if (q.infoCard) {
      assertValidJaRubyText(q.infoCard.title, `${exam.id}.Q${q.qNum}.infoCard.title`);
      if (q.infoCard.subtitle) {
        assertValidJaRubyText(q.infoCard.subtitle, `${exam.id}.Q${q.qNum}.infoCard.subtitle`);
      }
      for (const [idx, row] of q.infoCard.rows.entries()) {
        if (row.time) {
          assertValidJaRubyText(row.time, `${exam.id}.Q${q.qNum}.infoCard.rows[${idx}].time`);
        }
        assertValidJaRubyText(row.label, `${exam.id}.Q${q.qNum}.infoCard.rows[${idx}].label`);
        if (row.note) {
          assertValidJaRubyText(row.note, `${exam.id}.Q${q.qNum}.infoCard.rows[${idx}].note`);
        }
      }
    }
  }
}

/** Enforces `SPEC-SCORE-01` §3 density limits on a `ScenarioPack`. */
export function validateScenarioDensity(scenario: ScenarioPack, fileLabel: string): void {
  if (scenario.objectiveChecklist.length < 2 || scenario.objectiveChecklist.length > 3) {
    throw new Error(
      `Scenario ${scenario.id} (${fileLabel}) objectiveChecklist must have 2-3 items`,
    );
  }
  if (scenario.warmupPhrases.length < 5 || scenario.warmupPhrases.length > 8) {
    throw new Error(`Scenario ${scenario.id} (${fileLabel}) warmupPhrases must have 5-8 items`);
  }
  if (scenario.templates.length < 2 || scenario.templates.length > 4) {
    throw new Error(`Scenario ${scenario.id} (${fileLabel}) templates must have 2-4 items`);
  }
  if (scenario.staticHints.length < 3) {
    throw new Error(`Scenario ${scenario.id} (${fileLabel}) staticHints must have >= 3 items`);
  }
  for (const item of scenario.warmupPhrases) {
    if (scenario.language === 'en') {
      if (countWords(item.example) > 18) {
        throw new Error(`Scenario ${scenario.id} example exceeds 18 words: "${item.example}"`);
      }
    } else {
      const plain =
        scenario.language === 'ja' ? stripJaRubyAnnotations(item.example) : item.example;
      if (Array.from(plain).length > 28) {
        throw new Error(`Scenario ${scenario.id} example exceeds 28 chars: "${item.example}"`);
      }
    }
  }
}

/** Validates the entire `public/packs/` collection using `schemas.ts` and `JaRubyParser.ts` as single source of truth. */
export function validatePackCollection(
  input: PackCollectionValidationInput,
): PackValidationSummary {
  const manifest = PackManifestSchema.parse(input.manifestRaw);

  if (manifest.scenarios.length < EXPECTED_SCENARIO_PACK_COUNT) {
    throw new Error(
      `Manifest scenarios length must be >= ${EXPECTED_SCENARIO_PACK_COUNT}, got ${manifest.scenarios.length}`,
    );
  }
  if (manifest.exams.length < EXPECTED_EXAM_PACK_COUNT) {
    throw new Error(
      `Manifest exams length must be >= ${EXPECTED_EXAM_PACK_COUNT}, got ${manifest.exams.length}`,
    );
  }

  const diskFileByPath = new Map<string, PackDiskFileInput>();
  for (const file of input.diskFiles) {
    diskFileByPath.set(file.assetPath, file);
  }

  const seenManifestScenarioIds = new Set<string>();
  const seenScenarioFiles = new Set<string>();
  const scenarioById = new Map<string, ScenarioPack>();
  const coveredLangTracks = new Set<string>();
  const scenarioPacks = new Map<string, ScenarioPack[]>();
  let scenarioCount = 0;

  for (const entry of manifest.scenarios) {
    if (seenManifestScenarioIds.has(entry.id)) {
      throw new Error(`Duplicate manifest scenario entry id: ${entry.id}`);
    }
    seenManifestScenarioIds.add(entry.id);
    if (seenScenarioFiles.has(entry.path)) {
      throw new Error(`Duplicate manifest scenario path: ${entry.path}`);
    }
    seenScenarioFiles.add(entry.path);
    coveredLangTracks.add(`${entry.language}:${entry.track}`);

    const raw = input.scenariosByPath.get(entry.path);
    if (raw === undefined) {
      throw new Error(`Missing scenario JSON file: ${entry.path}`);
    }
    const items = ScenarioPackListSchema.parse(raw);

    if (entry.count !== undefined && items.length !== entry.count) {
      throw new Error(
        `Manifest count mismatch for ${entry.id}: expected ${entry.count}, got ${items.length}`,
      );
    }

    for (const scenario of items) {
      if (scenario.language !== entry.language || scenario.track !== entry.track) {
        throw new Error(
          `Scenario ${scenario.id} metadata (${scenario.language}/${scenario.track}) mismatches manifest (${entry.language}/${entry.track})`,
        );
      }
      if (scenarioById.has(scenario.id)) {
        throw new Error(`Duplicate scenario id: ${scenario.id}`);
      }
      scenarioById.set(scenario.id, scenario);
      validateScenarioDensity(scenario, entry.path);
      if (scenario.language === 'ja') {
        validateJaScenarioStrings(scenario);
      }
      scenarioCount += 1;
    }

    scenarioPacks.set(entry.id, items);
  }

  for (const lang of REQUIRED_SCENARIO_LANGUAGES) {
    for (const track of REQUIRED_SCENARIO_TRACKS) {
      if (!coveredLangTracks.has(`${lang}:${track}`)) {
        throw new Error(`Manifest missing required scenario pack coverage: ${lang}:${track}`);
      }
    }
  }

  const seenExamIds = new Set<string>();
  const seenExamFiles = new Set<string>();
  const examTypeCounts = new Map<string, number>();
  const examPacks = new Map<string, ExamPack>();
  const referencedImages = new Set<string>();
  const referencedAudio = new Set<string>();
  let examQuestionCount = 0;

  for (const entry of manifest.exams) {
    if (seenExamIds.has(entry.id)) {
      throw new Error(`Duplicate exam id: ${entry.id}`);
    }
    seenExamIds.add(entry.id);
    if (seenExamFiles.has(entry.path)) {
      throw new Error(`Duplicate exam path: ${entry.path}`);
    }
    seenExamFiles.add(entry.path);

    const raw = input.examsByPath.get(entry.path);
    if (raw === undefined) {
      throw new Error(`Missing exam JSON file: ${entry.path}`);
    }
    const exam = ExamPackSchema.parse(raw);
    if (
      exam.id !== entry.id ||
      exam.examType !== entry.examType ||
      exam.language !== entry.language
    ) {
      throw new Error(`Exam ${exam.id} metadata mismatches manifest entry ${entry.id}`);
    }
    examTypeCounts.set(exam.examType, (examTypeCounts.get(exam.examType) ?? 0) + 1);
    if (exam.language === 'ja') {
      validateJaExamStrings(exam);
    }

    const seenQNums = new Set<number>();
    for (const question of exam.questions) {
      if (seenQNums.has(question.qNum)) {
        throw new Error(`Exam ${exam.id} has duplicate qNum ${question.qNum}`);
      }
      seenQNums.add(question.qNum);

      if (question.promptSource === 'static_audio' && !question.audioAssetPath) {
        throw new Error(
          `Exam ${exam.id} Q${question.qNum} uses promptSource=static_audio without audioAssetPath`,
        );
      }

      if (question.imageAssetPath) {
        const asset = diskFileByPath.get(question.imageAssetPath);
        if (!asset || !asset.bytes) {
          throw new Error(`Missing WebP asset: ${question.imageAssetPath}`);
        }
        validateWebpBytes(asset.bytes, question.imageAssetPath);
        referencedImages.add(question.imageAssetPath);
      }

      if (question.audioAssetPath) {
        const asset = diskFileByPath.get(question.audioAssetPath);
        if (!asset || !asset.bytes) {
          throw new Error(`Missing M4A asset: ${question.audioAssetPath}`);
        }
        validateM4aBytes(asset.bytes, question.audioAssetPath);
        referencedAudio.add(question.audioAssetPath);
      }

      examQuestionCount += 1;
    }

    examPacks.set(exam.id, exam);
  }

  for (const examType of REQUIRED_EXAM_TYPES) {
    const count = examTypeCounts.get(examType) ?? 0;
    if (count < 2) {
      throw new Error(`Manifest requires >= 2 exam packs for examType ${examType}, got ${count}`);
    }
  }

  const { catalogPacks, catalogById, seenCatalogFiles, catalogSituationCount } =
    validateCatalogEntries(manifest, input.catalogsByPath, diskFileByPath);

  const studyPathPacks = new Map<string, StudyPathPack>();
  const seenStudyPathFiles = new Set<string>();
  let studyPathLessonCount = 0;

  const studyPathEntries = manifest.studyPaths ?? [];
  if (studyPathEntries.length < EXPECTED_STUDY_PATH_PACK_COUNT) {
    throw new Error(
      `Manifest studyPaths length must be >= ${EXPECTED_STUDY_PATH_PACK_COUNT}, got ${studyPathEntries.length}`,
    );
  }

  const seenStudyPathIds = new Set<string>();
  const coveredStudyLanguages = new Set<string>();
  const seenLessonIds = new Set<string>();

  for (const entry of studyPathEntries) {
    if (seenStudyPathIds.has(entry.id)) {
      throw new Error(`Duplicate studyPath id: ${entry.id}`);
    }
    seenStudyPathIds.add(entry.id);
    if (seenStudyPathFiles.has(entry.path)) {
      throw new Error(`Duplicate studyPath path: ${entry.path}`);
    }
    seenStudyPathFiles.add(entry.path);
    coveredStudyLanguages.add(entry.language);

    const raw = input.studyPathsByPath?.get(entry.path);
    if (raw === undefined) {
      throw new Error(`Missing studyPath JSON file: ${entry.path}`);
    }
    const pack = StudyPathPackSchema.parse(raw);
    if (pack.id !== entry.id || pack.language !== entry.language) {
      throw new Error(`StudyPath ${pack.id} metadata mismatches manifest entry ${entry.id}`);
    }
    if (pack.lessons.length < MIN_STUDY_PATH_LESSONS || pack.lessons.length !== entry.lessonCount) {
      throw new Error(
        `StudyPath ${pack.id} lesson count invalid: expected ${entry.lessonCount} (>= ${MIN_STUDY_PATH_LESSONS}), got ${pack.lessons.length}`,
      );
    }

    const sortedOrders = pack.lessons.map((l) => l.order).sort((a, b) => a - b);
    const seenTargetKeysInPath = new Set<string>();
    for (let i = 0; i < pack.lessons.length; i += 1) {
      const lesson = pack.lessons[i]!;
      if (sortedOrders[i] !== i + 1) {
        throw new Error(`StudyPath ${pack.id} has non-sequential order at index ${i}`);
      }
      if (seenLessonIds.has(lesson.id)) {
        throw new Error(`Duplicate StudyPath lesson id: ${lesson.id}`);
      }
      seenLessonIds.add(lesson.id);

      if (lesson.track === 'byo') {
        throw new Error(
          `StudyPath ${pack.id} lesson ${lesson.id} cannot use track "byo" (must be beginner/everyday/workplace/exam)`,
        );
      }

      if (lesson.scenarioId) {
        const scenario = scenarioById.get(lesson.scenarioId);
        if (!scenario) {
          throw new Error(
            `StudyPath ${pack.id} lesson ${lesson.id} references unknown scenarioId "${lesson.scenarioId}"`,
          );
        }
        if (scenario.language !== pack.language) {
          throw new Error(
            `StudyPath ${pack.id} lesson ${lesson.id} scenarioId "${lesson.scenarioId}" language mismatch`,
          );
        }
      }
      if (lesson.situationId) {
        const situation = catalogById.get(lesson.situationId);
        if (!situation) {
          throw new Error(
            `StudyPath ${pack.id} lesson ${lesson.id} references unknown situationId "${lesson.situationId}"`,
          );
        }
        if (situation.language !== pack.language) {
          throw new Error(
            `StudyPath ${pack.id} lesson ${lesson.id} situationId "${lesson.situationId}" language mismatch`,
          );
        }
      }
      if (lesson.examId) {
        const exam = examPacks.get(lesson.examId);
        if (!exam) {
          throw new Error(
            `StudyPath ${pack.id} lesson ${lesson.id} references unknown examId "${lesson.examId}"`,
          );
        }
        if (exam.language !== pack.language) {
          throw new Error(
            `StudyPath ${pack.id} lesson ${lesson.id} examId "${lesson.examId}" language mismatch`,
          );
        }
        if (lesson.track !== 'exam') {
          throw new Error(
            `StudyPath ${pack.id} lesson ${lesson.id} with examId must use track "exam"`,
          );
        }
      } else if (lesson.track === 'exam') {
        throw new Error(
          `StudyPath ${pack.id} lesson ${lesson.id} with track "exam" must reference examId`,
        );
      }

      const refCount =
        (lesson.scenarioId ? 1 : 0) + (lesson.situationId ? 1 : 0) + (lesson.examId ? 1 : 0);
      if (refCount !== 1) {
        throw new Error(
          `StudyPath ${pack.id} lesson ${lesson.id} must reference exactly one of scenarioId, situationId, or examId`,
        );
      }
      const targetKey = lesson.scenarioId
        ? `scenario:${lesson.scenarioId}`
        : lesson.situationId
          ? `situation:${lesson.situationId}`
          : `exam:${lesson.examId}`;
      if (seenTargetKeysInPath.has(targetKey)) {
        throw new Error(
          `StudyPath ${pack.id} lesson ${lesson.id} duplicates target "${targetKey}"`,
        );
      }
      seenTargetKeysInPath.add(targetKey);

      const profile = BUILTIN_PROFILES_BY_LANG[pack.language];
      if (profile) {
        const examType = lesson.examId ? examPacks.get(lesson.examId)?.examType : undefined;
        const allowedBands = getAllowedBandsForTrack(profile, lesson.track, examType);
        if (!allowedBands.includes(lesson.targetBand)) {
          throw new Error(
            `StudyPath ${pack.id} lesson ${lesson.id} targetBand "${lesson.targetBand}" is not valid for track "${lesson.track}" (allowed: ${allowedBands.join(', ')})`,
          );
        }
      }
      studyPathLessonCount += 1;
    }

    studyPathPacks.set(pack.language, pack);
  }

  for (const lang of REQUIRED_SCENARIO_LANGUAGES) {
    if (!coveredStudyLanguages.has(lang)) {
      throw new Error(`Manifest missing required studyPath language: ${lang}`);
    }
  }

  let totalImageBytes = 0;
  let totalAudioBytes = 0;

  for (const file of input.diskFiles) {
    const lower = file.assetPath.toLowerCase();
    if (lower.endsWith('.ogg') || lower.endsWith('.opus')) {
      throw new Error(`Forbidden Ogg/Opus audio file under public/packs/: ${file.assetPath}`);
    }
    if (file.assetPath.startsWith('/packs/scenarios/') && lower.endsWith('.json')) {
      if (!seenScenarioFiles.has(file.assetPath)) {
        throw new Error(`Unindexed scenario pack file: ${file.assetPath}`);
      }
    }
    if (file.assetPath.startsWith('/packs/exams/') && lower.endsWith('.json')) {
      if (!seenExamFiles.has(file.assetPath)) {
        throw new Error(`Unindexed exam pack file: ${file.assetPath}`);
      }
    }
    if (file.assetPath.startsWith('/packs/study-paths/') && lower.endsWith('.json')) {
      if (!seenStudyPathFiles.has(file.assetPath)) {
        throw new Error(`Unindexed study-path file: ${file.assetPath}`);
      }
    }
    if (file.assetPath.startsWith('/packs/catalog/') && lower.endsWith('.json')) {
      if (!seenCatalogFiles.has(file.assetPath)) {
        throw new Error(`Unindexed catalog pack file: ${file.assetPath}`);
      }
    }
    if (file.assetPath.startsWith('/packs/images/') && !lower.endsWith('.webp')) {
      throw new Error(`Unsupported non-webp file in public/packs/images/: ${file.assetPath}`);
    }
    if (file.assetPath.startsWith('/packs/audio/') && !lower.endsWith('.m4a')) {
      throw new Error(`Unsupported non-m4a file in public/packs/audio/: ${file.assetPath}`);
    }

    if (lower.endsWith('.webp')) {
      if (!file.bytes) {
        throw new Error(`Missing WebP bytes for ${file.assetPath}`);
      }
      if (!referencedImages.has(file.assetPath)) {
        throw new Error(`Unreferenced WebP asset: ${file.assetPath}`);
      }
      totalImageBytes += validateWebpBytes(file.bytes, file.assetPath);
    }

    if (lower.endsWith('.m4a')) {
      if (!file.bytes) {
        throw new Error(`Missing M4A bytes for ${file.assetPath}`);
      }
      if (!referencedAudio.has(file.assetPath)) {
        throw new Error(`Unreferenced M4A asset: ${file.assetPath}`);
      }
      totalAudioBytes += validateM4aBytes(file.bytes, file.assetPath);
    }
  }

  if (totalImageBytes > MAX_TOTAL_IMAGE_BYTES) {
    throw new Error(
      `Total starter images size ${totalImageBytes} B exceeds ${MAX_TOTAL_IMAGE_BYTES} B limit`,
    );
  }

  return {
    manifest,
    scenarioPacks,
    examPacks,
    studyPathPacks,
    catalogPacks,
    scenarioCount,
    examQuestionCount,
    studyPathLessonCount,
    catalogSituationCount,
    referencedImagesCount: referencedImages.size,
    totalImageBytes,
    referencedAudioCount: referencedAudio.size,
    totalAudioBytes,
  };
}
