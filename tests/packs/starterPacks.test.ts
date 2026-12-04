import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  ExamPackSchema,
  PackManifestSchema,
  ScenarioPackSchema,
} from '../../src/core/storage/schemas';
import type { ScenarioPack } from '../../src/core/storage/types';

interface NodeFsModule {
  existsSync(path: string): boolean;
  readFileSync(path: string): Uint8Array;
  readFileSync(path: string, encoding: 'utf8'): string;
  statSync(path: string): { size: number };
}

interface NodePathModule {
  resolve(...paths: string[]): string;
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
const MANIFEST_PATH = path.resolve(PUBLIC_DIR, 'packs/manifest.json');

const MAX_WEBP_BYTES = 51_200;
const MAX_TOTAL_STARTER_IMAGES_BYTES = 307_200;
const MAX_WEBP_WIDTH_PX = 720;

function resolvePublicAsset(assetPath: string): string {
  const normalized = assetPath.startsWith('/') ? assetPath.slice(1) : `packs/${assetPath}`;
  return path.resolve(PUBLIC_DIR, normalized);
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

describe('starter public/packs content', () => {
  it('validates manifest.json, all 8 EN/ZH scenarios, and content density rules', () => {
    expect(fs.existsSync(MANIFEST_PATH)).toBe(true);
    const manifestJson = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    const manifest = PackManifestSchema.parse(manifestJson);

    expect(manifest.scenarios).toHaveLength(4);
    expect(manifest.exams).toHaveLength(1);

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
            expect(Array.from(phrase.example).length).toBeLessThanOrEqual(28);
          }
        }
      }
    }

    expect(totalScenarios).toBe(8);
  });

  it('validates TOEIC Speaking Q1-Q11 exam pack, exact timings, infoCard rows, and .webp assets <= 50KB', () => {
    const manifest = PackManifestSchema.parse(JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')));
    const toeicEntry = manifest.exams.find((e) => e.id === 'toeic-speaking-01');
    expect(toeicEntry).toBeDefined();

    const examPath = resolvePublicAsset(toeicEntry!.path);
    expect(fs.existsSync(examPath)).toBe(true);

    const exam = ExamPackSchema.parse(JSON.parse(fs.readFileSync(examPath, 'utf8')));
    expect(exam.examType).toBe('toeic_speaking');
    expect(exam.language).toBe('en');
    expect(exam.questions).toHaveLength(11);
    expect(exam.questions.map((q) => q.qNum)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);

    // Q1-Q2: Read a text aloud (45s prep + scratchpad, 45s speak)
    for (const q of exam.questions.slice(0, 2)) {
      expect(q.partId).toBe('read_aloud');
      expect(q.turnControlMode).toBe('locked_timer');
      expect(q.prepSeconds).toBe(45);
      expect(q.speakSeconds).toBe(45);
      expect(q.hasScratchpad).toBe(true);
    }

    // Q3-Q4: Describe a picture (45s prep + scratchpad, 30s speak, valid .webp <= 50KB & <= 720px)
    let totalImageBytes = 0;
    for (const q of exam.questions.slice(2, 4)) {
      expect(q.partId).toBe('picture');
      expect(q.turnControlMode).toBe('locked_timer');
      expect(q.prepSeconds).toBe(45);
      expect(q.speakSeconds).toBe(30);
      expect(q.hasScratchpad).toBe(true);
      expect(q.imageAssetPath).toMatch(/^\/packs\/images\/toeic-q[34]\.webp$/);

      const imagePath = resolvePublicAsset(q.imageAssetPath!);
      expect(fs.existsSync(imagePath)).toBe(true);
      const imageStat = fs.statSync(imagePath);
      expect(imageStat.size).toBeGreaterThan(0);
      expect(imageStat.size).toBeLessThanOrEqual(MAX_WEBP_BYTES);
      totalImageBytes += imageStat.size;

      const dims = readWebpDimensions(fs.readFileSync(imagePath));
      expect(dims.width).toBeGreaterThan(0);
      expect(dims.width).toBeLessThanOrEqual(MAX_WEBP_WIDTH_PX);
      expect(dims.height).toBeGreaterThan(0);
    }
    expect(totalImageBytes).toBeLessThanOrEqual(MAX_TOTAL_STARTER_IMAGES_BYTES);

    // Q5-Q7: Respond to questions (3s prep, Q5-6: 15s, Q7: 30s)
    const [q5, q6, q7] = exam.questions.slice(4, 7);
    for (const q of [q5, q6, q7]) {
      expect(q.partId).toBe('questions');
      expect(q.turnControlMode).toBe('locked_timer');
      expect(q.prepSeconds).toBe(3);
      expect(q.hasScratchpad).toBe(false);
    }
    expect(q5.speakSeconds).toBe(15);
    expect(q6.speakSeconds).toBe(15);
    expect(q7.speakSeconds).toBe(30);

    // Q8-Q10: Respond using info provided (Q8 has infoReadingSeconds: 45, sharedPrepGroupId, prepSeconds: 3, infoCard.rows)
    const [q8, q9, q10] = exam.questions.slice(7, 10);
    expect(q8.infoReadingSeconds).toBe(45);
    expect(q8.sharedPrepSeconds).toBe(45);
    expect(q8.hasScratchpad).toBe(true);
    for (const q of [q8, q9, q10]) {
      expect(q.partId).toBe('info');
      expect(q.turnControlMode).toBe('locked_timer');
      expect(q.sharedPrepGroupId).toBe('q8-q10');
      expect(q.prepSeconds).toBe(3);
      expect(q.infoCard).toBeDefined();
      expect(q.infoCard!.rows.length).toBeGreaterThanOrEqual(4);
    }
    expect(q8.speakSeconds).toBe(15);
    expect(q9.speakSeconds).toBe(15);
    expect(q10.speakSeconds).toBe(30);

    // Q11: Express an opinion (45s prep + scratchpad, 60s speak)
    const q11 = exam.questions[10];
    expect(q11.partId).toBe('opinion');
    expect(q11.turnControlMode).toBe('locked_timer');
    expect(q11.prepSeconds).toBe(45);
    expect(q11.speakSeconds).toBe(60);
    expect(q11.hasScratchpad).toBe(true);
  });
});
