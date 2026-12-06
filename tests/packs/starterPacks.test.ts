import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { parseJaRuby, stripJaRubyAnnotations } from '../../src/core/languages/JaRubyParser';
import {
  ExamPackSchema,
  PackManifestSchema,
  ScenarioPackSchema,
} from '../../src/core/storage/schemas';
import type { ExamPack, ScenarioPack } from '../../src/core/storage/types';

interface NodeFsDirent {
  name: string;
  isDirectory(): boolean;
  isFile(): boolean;
}

interface NodeFsModule {
  existsSync(path: string): boolean;
  readdirSync(path: string, options: { withFileTypes: true }): NodeFsDirent[];
  readFileSync(path: string): Uint8Array;
  readFileSync(path: string, encoding: 'utf8'): string;
  statSync(path: string): { size: number };
}

interface NodePathModule {
  resolve(...paths: string[]): string;
  join(...paths: string[]): string;
  relative(from: string, to: string): string;
}

interface NodeProcess {
  cwd(): string;
  getBuiltinModule(name: 'node:fs'): NodeFsModule;
  getBuiltinModule(name: 'node:path'): NodePathModule;
}

const nodeProcess = (globalThis as unknown as { process: NodeProcess }).process;
const fs = nodeProcess.getBuiltinModule('node:fs');
const path = nodeProcess.getBuiltinModule('node:path');

const REPO_ROOT = nodeProcess.cwd();
const PUBLIC_DIR = path.resolve(REPO_ROOT, 'public');
const PACKS_DIR = path.resolve(PUBLIC_DIR, 'packs');
const MANIFEST_PATH = path.resolve(PACKS_DIR, 'manifest.json');

const MAX_WEBP_BYTES = 51_200;
const MAX_TOTAL_STARTER_IMAGES_BYTES = 307_200;
const MAX_WEBP_WIDTH_PX = 720;
const MAX_M4A_BYTES = 40_960;

function resolvePublicAsset(assetPath: string): string {
  const normalized = assetPath.startsWith('/') ? assetPath.slice(1) : `packs/${assetPath}`;
  return path.resolve(PUBLIC_DIR, normalized);
}

function walkFilesRecursive(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFilesRecursive(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function readAscii(bytes: Uint8Array, start: number, end: number): string {
  return new TextDecoder('ascii').decode(bytes.subarray(start, end));
}

function readWebpDimensions(bytes: Uint8Array): { width: number; height: number } {
  expect(readAscii(bytes, 0, 4)).toBe('RIFF');
  expect(readAscii(bytes, 8, 12)).toBe('WEBP');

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
  throw new Error(`Unsupported WebP chunk type: ${chunkType}`);
}

function assertValidJaRubyText(text: string, contextLabel: string): void {
  const parsed = parseJaRuby(text);
  expect(parsed.hasMalformedSyntax, `${contextLabel} has malformed ruby: ${text}`).toBe(false);
  expect(parsed.warnings, `${contextLabel} emitted LL-CNT-705 warnings`).toHaveLength(0);
}

function assertValidJaRubyScenario(scenario: ScenarioPack): void {
  assertValidJaRubyText(scenario.openingPrompt, `${scenario.id}.openingPrompt`);
  for (const [idx, phrase] of scenario.warmupPhrases.entries()) {
    assertValidJaRubyText(phrase.phrase, `${scenario.id}.warmupPhrases[${idx}].phrase`);
    assertValidJaRubyText(phrase.example, `${scenario.id}.warmupPhrases[${idx}].example`);
  }
  for (const [idx, tpl] of scenario.templates.entries()) {
    assertValidJaRubyText(tpl.pattern, `${scenario.id}.templates[${idx}].pattern`);
  }
}

function assertValidJaRubyExam(exam: ExamPack): void {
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

describe('M2 public/packs content & asset budgets', () => {
  it('validates manifest.json, all 12 EN/ZH/JA/KO scenario packs (>= 24 scenarios), density rules, and JA ruby syntax', () => {
    expect(fs.existsSync(MANIFEST_PATH)).toBe(true);
    const manifestJson = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    const manifest = PackManifestSchema.parse(manifestJson);

    expect(manifest.scenarios).toHaveLength(12);
    expect(manifest.exams).toHaveLength(7);

    const expectedScenarioPackIds = [
      'en-beginner',
      'en-everyday',
      'en-workplace',
      'zh-beginner',
      'zh-everyday',
      'zh-workplace',
      'ja-beginner',
      'ja-everyday',
      'ja-workplace',
      'ko-beginner',
      'ko-everyday',
      'ko-workplace',
    ];
    expect(manifest.scenarios.map((s) => s.id).sort()).toEqual(expectedScenarioPackIds.sort());

    const scenarioIds = new Set<string>();
    let totalScenarios = 0;

    for (const entry of manifest.scenarios) {
      const filePath = resolvePublicAsset(entry.path);
      expect(fs.existsSync(filePath)).toBe(true);

      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const scenarios: ScenarioPack[] = z.array(ScenarioPackSchema).min(2).parse(raw);

      if (entry.count !== undefined) {
        expect(scenarios).toHaveLength(entry.count);
      }

      for (const scenario of scenarios) {
        expect(scenario.language).toBe(entry.language);
        expect(scenario.track).toBe(entry.track);
        expect(scenarioIds.has(scenario.id)).toBe(false);
        scenarioIds.add(scenario.id);
        totalScenarios += 1;

        expect(scenario.objectiveChecklist.length).toBeGreaterThanOrEqual(2);
        expect(scenario.objectiveChecklist.length).toBeLessThanOrEqual(3);
        expect(scenario.warmupPhrases.length).toBeGreaterThanOrEqual(5);
        expect(scenario.warmupPhrases.length).toBeLessThanOrEqual(8);
        expect(scenario.templates.length).toBeGreaterThanOrEqual(2);
        expect(scenario.templates.length).toBeLessThanOrEqual(4);
        expect(scenario.staticHints.length).toBeGreaterThanOrEqual(3);

        for (const phrase of scenario.warmupPhrases) {
          if (scenario.language === 'en') {
            expect(countWords(phrase.example)).toBeLessThanOrEqual(18);
          } else {
            const plain =
              scenario.language === 'ja' ? stripJaRubyAnnotations(phrase.example) : phrase.example;
            expect(Array.from(plain).length).toBeLessThanOrEqual(28);
          }
        }

        if (scenario.language === 'ja') {
          assertValidJaRubyScenario(scenario);
        }
      }
    }

    expect(totalScenarios).toBeGreaterThanOrEqual(24);
  });

  it('validates all 7 exam packs (TOEIC, IELTS P1-P3, HSKK Basic/Inter/Adv, TOPIK Q1-Q6, BJT) and asset paths', () => {
    const manifest = PackManifestSchema.parse(JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')));
    expect(manifest.exams.map((e) => e.id).sort()).toEqual([
      'bjt-01',
      'hskk-adv-01',
      'hskk-basic-01',
      'hskk-inter-01',
      'ielts-speaking-01',
      'toeic-speaking-01',
      'topik-speaking-01',
    ]);

    const examsById = new Map<string, ExamPack>();
    for (const entry of manifest.exams) {
      const examPath = resolvePublicAsset(entry.path);
      expect(fs.existsSync(examPath)).toBe(true);
      const exam = ExamPackSchema.parse(JSON.parse(fs.readFileSync(examPath, 'utf8')));
      expect(exam.id).toBe(entry.id);
      expect(exam.examType).toBe(entry.examType);
      expect(exam.language).toBe(entry.language);
      examsById.set(exam.id, exam);

      for (const q of exam.questions) {
        if (q.imageAssetPath) {
          const imagePath = resolvePublicAsset(q.imageAssetPath);
          expect(fs.existsSync(imagePath)).toBe(true);
        }
        if (q.audioAssetPath) {
          const audioPath = resolvePublicAsset(q.audioAssetPath);
          expect(fs.existsSync(audioPath)).toBe(true);
        }
      }
    }

    // 1. TOEIC Speaking Q1-Q11
    const toeic = examsById.get('toeic-speaking-01')!;
    expect(toeic.questions).toHaveLength(11);
    expect(toeic.questions.map((q) => q.qNum)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    for (const q of toeic.questions.slice(0, 2)) {
      expect(q.partId).toBe('read_aloud');
      expect(q.turnControlMode).toBe('locked_timer');
      expect(q.prepSeconds).toBe(45);
      expect(q.speakSeconds).toBe(45);
      expect(q.hasScratchpad).toBe(true);
    }
    for (const q of toeic.questions.slice(2, 4)) {
      expect(q.partId).toBe('picture');
      expect(q.prepSeconds).toBe(45);
      expect(q.speakSeconds).toBe(30);
      expect(q.imageAssetPath).toMatch(/^\/packs\/images\/toeic-q[34]\.webp$/);
    }
    const [tq8, tq9, tq10] = toeic.questions.slice(7, 10);
    expect(tq8.infoReadingSeconds).toBe(45);
    expect(tq8.sharedPrepSeconds).toBe(45);
    expect(tq9.sharedPrepGroupId).toBe('q8-q10');
    expect(tq10.infoCard!.rows.length).toBeGreaterThanOrEqual(4);

    // 2. IELTS Speaking Parts 1-3
    const ielts = examsById.get('ielts-speaking-01')!;
    const p1 = ielts.questions.filter((q) => q.partId === 'part1');
    const p2 = ielts.questions.filter((q) => q.partId === 'part2');
    const p3 = ielts.questions.filter((q) => q.partId === 'part3');
    expect(p1.length).toBeGreaterThanOrEqual(2);
    expect(p2).toHaveLength(1);
    expect(p3.length).toBeGreaterThanOrEqual(2);
    for (const q of [...p1, ...p3]) {
      expect(q.turnControlMode).toBe('flexible_ptt');
    }
    expect(p2[0].turnControlMode).toBe('locked_timer');
    expect(p2[0].prepSeconds).toBe(60);
    expect(p2[0].speakSeconds).toBe(120);
    expect(p2[0].hasScratchpad).toBe(true);
    expect(p2[0].cueCardBullets?.length).toBeGreaterThanOrEqual(3);

    // 3. HSKK Basic / Inter / Adv (.m4a static_audio & hskk-picture-01.webp)
    const hskkBasic = examsById.get('hskk-basic-01')!;
    const hskkInter = examsById.get('hskk-inter-01')!;
    const hskkAdv = examsById.get('hskk-adv-01')!;
    expect(
      hskkBasic.questions.some(
        (q) =>
          q.promptSource === 'static_audio' &&
          q.audioAssetPath === '/packs/audio/hskk-basic-q1.m4a',
      ),
    ).toBe(true);
    expect(
      hskkInter.questions.some(
        (q) =>
          q.promptSource === 'static_audio' &&
          q.audioAssetPath === '/packs/audio/hskk-inter-q1.m4a',
      ),
    ).toBe(true);
    expect(
      hskkInter.questions.some((q) => q.imageAssetPath === '/packs/images/hskk-picture-01.webp'),
    ).toBe(true);
    expect(
      hskkAdv.questions.some(
        (q) =>
          q.promptSource === 'static_audio' && q.audioAssetPath === '/packs/audio/hskk-adv-q1.m4a',
      ),
    ).toBe(true);

    // 4. TOPIK Speaking Q1-Q6
    const topik = examsById.get('topik-speaking-01')!;
    expect(topik.questions).toHaveLength(6);
    expect(topik.questions.map((q) => q.qNum)).toEqual([1, 2, 3, 4, 5, 6]);

    // 5. BJT Business Japanese (4 tasks + valid {kanji|kana})
    const bjt = examsById.get('bjt-01')!;
    expect(bjt.questions).toHaveLength(4);
    assertValidJaRubyExam(bjt);
  });

  it('enforces zero .ogg/.opus files, .m4a <= 40KB, and .webp <= 50KB (<= 300KB total)', () => {
    const allPackFiles = walkFilesRecursive(PACKS_DIR);
    expect(allPackFiles.length).toBeGreaterThan(0);

    for (const filePath of allPackFiles) {
      const lower = filePath.toLowerCase();
      expect(lower.endsWith('.ogg') || lower.endsWith('.opus')).toBe(false);
    }

    const audioFiles = walkFilesRecursive(path.resolve(PACKS_DIR, 'audio'));
    expect(audioFiles.map((f) => path.relative(PACKS_DIR, f)).sort()).toEqual([
      'audio/hskk-adv-q1.m4a',
      'audio/hskk-basic-q1.m4a',
      'audio/hskk-inter-q1.m4a',
    ]);
    for (const audioPath of audioFiles) {
      const stat = fs.statSync(audioPath);
      expect(stat.size).toBeGreaterThan(0);
      expect(stat.size).toBeLessThanOrEqual(MAX_M4A_BYTES);
      const header = readAscii(fs.readFileSync(audioPath), 4, 8);
      expect(header).toBe('ftyp');
    }

    const imageFiles = walkFilesRecursive(path.resolve(PACKS_DIR, 'images'));
    expect(imageFiles.length).toBeGreaterThanOrEqual(3);
    let totalImageBytes = 0;
    for (const imagePath of imageFiles) {
      expect(imagePath.endsWith('.webp')).toBe(true);
      const stat = fs.statSync(imagePath);
      expect(stat.size).toBeGreaterThan(0);
      expect(stat.size).toBeLessThanOrEqual(MAX_WEBP_BYTES);
      totalImageBytes += stat.size;

      const dims = readWebpDimensions(fs.readFileSync(imagePath));
      expect(dims.width).toBeGreaterThan(0);
      expect(dims.width).toBeLessThanOrEqual(MAX_WEBP_WIDTH_PX);
      expect(dims.height).toBeGreaterThan(0);
    }
    expect(totalImageBytes).toBeLessThanOrEqual(MAX_TOTAL_STARTER_IMAGES_BYTES);
  });
});
