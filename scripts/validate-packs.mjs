/* global console */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

z.config({ jitless: true });

const PACK_PATH_RE = /^\/packs\/(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+$/;
function isSafePackAssetPath(rawPath) {
  const normalized = rawPath.trim();
  if (!PACK_PATH_RE.test(normalized)) {
    return false;
  }
  const segments = normalized.split('/');
  return !segments.some((segment) => segment === '.' || segment === '..');
}
const PackAssetPathSchema = z
  .string()
  .min(1)
  .refine(isSafePackAssetPath, 'Asset path must start with /packs/ without traversal');

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '..');
const PUBLIC_DIR = resolve(REPO_ROOT, 'public');
const PACKS_DIR = resolve(PUBLIC_DIR, 'packs');
const MANIFEST_PATH = resolve(PACKS_DIR, 'manifest.json');

const EXPECTED_SCENARIO_PACK_COUNT = 12;
const EXPECTED_EXAM_PACK_COUNT = 7;
const MAX_WEBP_BYTES = 51_200;
const MAX_TOTAL_IMAGE_BYTES = 307_200;
const MAX_WEBP_WIDTH_PX = 720;
const MAX_M4A_BYTES = 40_960;

const TrackIdSchema = z.enum(['beginner', 'everyday', 'workplace', 'exam', 'byo']);
const ExamTypeSchema = z.enum([
  'toeic_speaking',
  'ielts_speaking',
  'hskk_basic',
  'hskk_inter',
  'hskk_adv',
  'topik_speaking',
  'bjt',
]);

const WarmupPhraseSchema = z.object({
  phrase: z.string().min(1),
  phonetics: z.string().optional(),
  meaningVi: z.string().min(1),
  example: z.string().min(1),
});

const GuidedTemplateSchema = z.object({
  pattern: z.string().min(1),
  phonetics: z.string().optional(),
  hintVi: z.string().min(1),
});

const ScenarioPackSchema = z.object({
  id: z.string().min(1),
  language: z.string().min(1),
  track: TrackIdSchema,
  minBand: z.string().min(1),
  maxBand: z.string().min(1),
  titleVi: z.string().min(1),
  aiPersona: z.string().min(1),
  openingPrompt: z.string().min(1),
  objectiveChecklist: z.array(z.string().min(1)).min(1),
  warmupPhrases: z.array(WarmupPhraseSchema),
  templates: z.array(GuidedTemplateSchema),
  staticHints: z.array(z.string().min(1)),
});

const ExamQuestionItemSchema = z.object({
  qNum: z.number().int().positive(),
  partId: z.string().min(1),
  turnControlMode: z.enum(['locked_timer', 'flexible_ptt']).optional(),
  promptSource: z.enum(['ai_live', 'static_audio', 'text_only']).optional(),
  infoReadingSeconds: z.number().int().nonnegative().optional(),
  sharedPrepGroupId: z.string().min(1).optional(),
  sharedPrepSeconds: z.number().int().nonnegative().optional(),
  prepSeconds: z.number().int().nonnegative(),
  speakSeconds: z.number().int().positive(),
  hasScratchpad: z.boolean(),
  cueCardBullets: z.array(z.string().min(1)).optional(),
  promptText: z.string().min(1),
  imageAssetPath: PackAssetPathSchema.optional(),
  audioAssetPath: PackAssetPathSchema.optional(),
  infoCard: z
    .object({
      title: z.string().min(1),
      subtitle: z.string().optional(),
      rows: z.array(
        z.object({
          time: z.string().optional(),
          label: z.string().min(1),
          note: z.string().optional(),
        }),
      ),
    })
    .optional(),
});

const ExamPackSchema = z.object({
  id: z.string().min(1),
  examType: ExamTypeSchema,
  language: z.string().min(1),
  titleVi: z.string().min(1),
  questions: z.array(ExamQuestionItemSchema).min(1),
});

const PackManifestSchema = z.object({
  version: z.number().int().positive(),
  scenarios: z.array(
    z.object({
      id: z.string().min(1),
      language: z.string().min(1),
      track: TrackIdSchema,
      path: PackAssetPathSchema,
      count: z.number().int().nonnegative().optional(),
    }),
  ),
  exams: z.array(
    z.object({
      id: z.string().min(1),
      examType: ExamTypeSchema,
      language: z.string().min(1),
      titleVi: z.string().min(1),
      path: PackAssetPathSchema,
    }),
  ),
});

function resolvePackPath(packRelativeOrUrlPath) {
  const normalized = packRelativeOrUrlPath.startsWith('/')
    ? packRelativeOrUrlPath.slice(1)
    : `packs/${packRelativeOrUrlPath}`;
  const resolved = resolve(PUBLIC_DIR, normalized);
  const rel = relative(PACKS_DIR, resolved);
  if (rel.startsWith('..') || rel === '') {
    throw new Error(`Path escapes public/packs/: ${packRelativeOrUrlPath}`);
  }
  return resolved;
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

function readJsonFile(filePath) {
  if (!existsSync(filePath)) {
    throw new Error(`Missing JSON file: ${relative(REPO_ROOT, filePath)}`);
  }
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

function countWords(text) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Mirrors `parseJaRuby()` in `src/core/languages/JaRubyParser.ts` so Node ESM
 * pack validation detects every `LL-CNT-705` malformed `{kanji|kana}` issue cleanly.
 */
function parseJaRubyForValidation(input) {
  const warnings = [];
  const strippedParts = [];
  let textStart = 0;
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (ch === '}') {
      strippedParts.push(input.slice(textStart, i + 1));
      warnings.push({ reason: 'stray_close_brace', index: i });
      i += 1;
      textStart = i;
      continue;
    }
    if (ch !== '{') {
      i += 1;
      continue;
    }

    strippedParts.push(input.slice(textStart, i));
    let depth = 1;
    let sawNested = false;
    let closeIndex = -1;
    for (let j = i + 1; j < input.length; j += 1) {
      if (input[j] === '{') {
        depth += 1;
        sawNested = true;
      } else if (input[j] === '}') {
        depth -= 1;
        if (depth === 0) {
          closeIndex = j;
          break;
        }
      }
    }

    if (closeIndex === -1) {
      warnings.push({ reason: 'unclosed_brace', index: i });
      strippedParts.push(input.slice(i));
      textStart = input.length;
      break;
    }

    const rawToken = input.slice(i, closeIndex + 1);
    if (sawNested) {
      warnings.push({ reason: 'nested_brace', index: i });
      strippedParts.push(rawToken);
    } else {
      const parts = input.slice(i + 1, closeIndex).split('|');
      if (parts.length < 2) {
        warnings.push({ reason: 'missing_pipe', index: i });
        strippedParts.push(rawToken);
      } else if (parts.length > 2) {
        warnings.push({ reason: 'extra_pipe', index: i });
        strippedParts.push(rawToken);
      } else if (parts[0].trim().length === 0 || parts[1].trim().length === 0) {
        warnings.push({ reason: 'empty_part', index: i });
        strippedParts.push(rawToken);
      } else {
        strippedParts.push(parts[0]);
      }
    }

    i = closeIndex + 1;
    textStart = i;
  }

  if (textStart < input.length) {
    strippedParts.push(input.slice(textStart));
  }

  return { stripped: strippedParts.join(''), warnings };
}

function assertValidJaRubyText(text, contextLabel) {
  const { warnings } = parseJaRubyForValidation(text);
  if (warnings.length > 0) {
    const first = warnings[0];
    throw new Error(
      `[LL-CNT-705] Malformed {kanji|kana} syntax in ${contextLabel} (${first.reason} at ${first.index}): "${text}"`,
    );
  }
}

function assertValidJaScenarioRuby(scenario) {
  assertValidJaRubyText(scenario.openingPrompt, `${scenario.id}.openingPrompt`);
  for (const [idx, item] of scenario.warmupPhrases.entries()) {
    assertValidJaRubyText(item.phrase, `${scenario.id}.warmupPhrases[${idx}].phrase`);
    assertValidJaRubyText(item.example, `${scenario.id}.warmupPhrases[${idx}].example`);
  }
  for (const [idx, tpl] of scenario.templates.entries()) {
    assertValidJaRubyText(tpl.pattern, `${scenario.id}.templates[${idx}].pattern`);
  }
}

function assertValidJaExamRuby(exam) {
  for (const q of exam.questions) {
    assertValidJaRubyText(q.promptText, `${exam.id}.Q${q.qNum}.promptText`);
    for (const bullet of q.cueCardBullets ?? []) {
      assertValidJaRubyText(bullet, `${exam.id}.Q${q.qNum}.cueCardBullet`);
    }
    if (q.infoCard) {
      assertValidJaRubyText(q.infoCard.title, `${exam.id}.Q${q.qNum}.infoCard.title`);
      if (q.infoCard.subtitle) {
        assertValidJaRubyText(q.infoCard.subtitle, `${exam.id}.Q${q.qNum}.infoCard.subtitle`);
      }
      for (const row of q.infoCard.rows) {
        assertValidJaRubyText(row.label, `${exam.id}.Q${q.qNum}.infoCard.row.label`);
        if (row.note) {
          assertValidJaRubyText(row.note, `${exam.id}.Q${q.qNum}.infoCard.row.note`);
        }
      }
    }
  }
}

function parseWebpDimensions(bytes, fileLabel) {
  if (bytes.length < 30) {
    throw new Error(`Invalid WebP (too small): ${fileLabel}`);
  }
  const riff = bytes.subarray(0, 4).toString('ascii');
  const webp = bytes.subarray(8, 12).toString('ascii');
  if (riff !== 'RIFF' || webp !== 'WEBP') {
    throw new Error(`Invalid RIFF/WEBP header in ${fileLabel}`);
  }

  const chunkType = bytes.subarray(12, 16).toString('ascii');
  if (chunkType === 'VP8X') {
    const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
    const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
    return { width, height };
  }
  if (chunkType === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }
  if (chunkType === 'VP8 ') {
    const width = bytes.readUInt16LE(26) & 0x3fff;
    const height = bytes.readUInt16LE(28) & 0x3fff;
    return { width, height };
  }
  throw new Error(`Unsupported WebP chunk type "${chunkType}" in ${fileLabel}`);
}

function validateWebpFile(filePath) {
  if (!existsSync(filePath)) {
    throw new Error(`Missing WebP asset: ${relative(REPO_ROOT, filePath)}`);
  }
  const label = relative(REPO_ROOT, filePath);
  const size = statSync(filePath).size;
  if (size <= 0 || size > MAX_WEBP_BYTES) {
    throw new Error(`WebP size ${size} B exceeds ${MAX_WEBP_BYTES} B limit: ${label}`);
  }
  const bytes = readFileSync(filePath);
  const { width, height } = parseWebpDimensions(bytes, label);
  if (width <= 0 || width > MAX_WEBP_WIDTH_PX || height <= 0) {
    throw new Error(`WebP dimensions ${width}x${height} exceed ${MAX_WEBP_WIDTH_PX}px: ${label}`);
  }
  return size;
}

function validateM4aFile(filePath) {
  if (!existsSync(filePath)) {
    throw new Error(`Missing M4A asset: ${relative(REPO_ROOT, filePath)}`);
  }
  const label = relative(REPO_ROOT, filePath);
  if (!filePath.toLowerCase().endsWith('.m4a')) {
    throw new Error(`Audio asset must use iOS-safe .m4a format: ${label}`);
  }
  const size = statSync(filePath).size;
  if (size <= 0 || size > MAX_M4A_BYTES) {
    throw new Error(`M4A size ${size} B exceeds ${MAX_M4A_BYTES} B limit: ${label}`);
  }
  const bytes = readFileSync(filePath);
  if (bytes.length < 12 || bytes.subarray(4, 8).toString('ascii') !== 'ftyp') {
    throw new Error(`Invalid MP4/M4A ftyp header in ${label}`);
  }
  return size;
}

function validateScenarioDensity(scenario, fileLabel) {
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
        scenario.language === 'ja' ? parseJaRubyForValidation(item.example).stripped : item.example;
      if (Array.from(plain).length > 28) {
        throw new Error(`Scenario ${scenario.id} example exceeds 28 chars: "${item.example}"`);
      }
    }
  }
}

function validatePackTreeHygiene(referencedScenarioFiles, referencedExamFiles) {
  const allPackFiles = walkFilesRecursive(PACKS_DIR);
  for (const filePath of allPackFiles) {
    const lower = filePath.toLowerCase();
    if (lower.endsWith('.ogg') || lower.endsWith('.opus')) {
      throw new Error(
        `Forbidden Ogg/Opus audio file under public/packs/: ${relative(REPO_ROOT, filePath)}`,
      );
    }
    if (lower.endsWith('.m4a')) {
      validateM4aFile(filePath);
    }
  }

  for (const filePath of walkFilesRecursive(resolve(PACKS_DIR, 'scenarios'))) {
    if (filePath.endsWith('.json') && !referencedScenarioFiles.has(filePath)) {
      throw new Error(`Unindexed scenario pack file: ${relative(REPO_ROOT, filePath)}`);
    }
  }
  for (const filePath of walkFilesRecursive(resolve(PACKS_DIR, 'exams'))) {
    if (filePath.endsWith('.json') && !referencedExamFiles.has(filePath)) {
      throw new Error(`Unindexed exam pack file: ${relative(REPO_ROOT, filePath)}`);
    }
  }
}

function validateAllPacks() {
  const manifest = PackManifestSchema.parse(readJsonFile(MANIFEST_PATH));
  if (manifest.scenarios.length !== EXPECTED_SCENARIO_PACK_COUNT) {
    throw new Error(
      `Manifest scenarios length must be ${EXPECTED_SCENARIO_PACK_COUNT}, got ${manifest.scenarios.length}`,
    );
  }
  if (manifest.exams.length !== EXPECTED_EXAM_PACK_COUNT) {
    throw new Error(
      `Manifest exams length must be ${EXPECTED_EXAM_PACK_COUNT}, got ${manifest.exams.length}`,
    );
  }

  const seenScenarioIds = new Set();
  const seenExamIds = new Set();
  const referencedScenarioFiles = new Set();
  const referencedExamFiles = new Set();
  const referencedImages = new Set();
  const referencedAudio = new Set();

  let scenarioCount = 0;
  for (const entry of manifest.scenarios) {
    const filePath = resolvePackPath(entry.path);
    referencedScenarioFiles.add(filePath);
    const label = relative(REPO_ROOT, filePath);
    const items = z.array(ScenarioPackSchema).min(2).parse(readJsonFile(filePath));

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
      if (seenScenarioIds.has(scenario.id)) {
        throw new Error(`Duplicate scenario id: ${scenario.id}`);
      }
      seenScenarioIds.add(scenario.id);
      validateScenarioDensity(scenario, label);
      if (scenario.language === 'ja') {
        assertValidJaScenarioRuby(scenario);
      }
      scenarioCount += 1;
    }
  }

  let examQuestionCount = 0;
  for (const entry of manifest.exams) {
    if (seenExamIds.has(entry.id)) {
      throw new Error(`Duplicate exam id: ${entry.id}`);
    }
    seenExamIds.add(entry.id);

    const filePath = resolvePackPath(entry.path);
    referencedExamFiles.add(filePath);
    const exam = ExamPackSchema.parse(readJsonFile(filePath));
    if (
      exam.id !== entry.id ||
      exam.examType !== entry.examType ||
      exam.language !== entry.language
    ) {
      throw new Error(`Exam ${exam.id} metadata mismatches manifest entry ${entry.id}`);
    }
    if (exam.language === 'ja') {
      assertValidJaExamRuby(exam);
    }

    const seenQNums = new Set();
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
        const imagePath = resolvePackPath(question.imageAssetPath);
        validateWebpFile(imagePath);
        referencedImages.add(imagePath);
      }
      if (question.audioAssetPath) {
        const audioPath = resolvePackPath(question.audioAssetPath);
        validateM4aFile(audioPath);
        referencedAudio.add(audioPath);
      }
      examQuestionCount += 1;
    }
  }

  validatePackTreeHygiene(referencedScenarioFiles, referencedExamFiles);

  let totalStarterImageBytes = 0;
  const imagesDir = resolve(PACKS_DIR, 'images');
  if (existsSync(imagesDir)) {
    for (const filePath of walkFilesRecursive(imagesDir)) {
      if (!filePath.endsWith('.webp')) {
        throw new Error(
          `Unsupported non-webp file in public/packs/images/: ${relative(REPO_ROOT, filePath)}`,
        );
      }
      if (!referencedImages.has(filePath)) {
        throw new Error(`Unreferenced image asset: ${relative(REPO_ROOT, filePath)}`);
      }
      totalStarterImageBytes += validateWebpFile(filePath);
    }
  }

  let totalAudioBytes = 0;
  const audioDir = resolve(PACKS_DIR, 'audio');
  if (existsSync(audioDir)) {
    for (const filePath of walkFilesRecursive(audioDir)) {
      if (!referencedAudio.has(filePath)) {
        throw new Error(`Unreferenced audio asset: ${relative(REPO_ROOT, filePath)}`);
      }
      totalAudioBytes += validateM4aFile(filePath);
    }
  }

  if (totalStarterImageBytes > MAX_TOTAL_IMAGE_BYTES) {
    throw new Error(
      `Total starter images size ${totalStarterImageBytes} B exceeds ${MAX_TOTAL_IMAGE_BYTES} B limit`,
    );
  }

  console.log(
    `[validate-packs] OK: ${manifest.scenarios.length} scenario packs (${scenarioCount} scenarios), ${manifest.exams.length} exam packs (${examQuestionCount} questions), ${referencedImages.size} WebP images (${totalStarterImageBytes} B total), ${referencedAudio.size} M4A clips (${totalAudioBytes} B total).`,
  );
}

validateAllPacks();
