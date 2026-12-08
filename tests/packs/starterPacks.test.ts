import { describe, expect, it } from 'vitest';
import {
  getCatalogLevelsForLanguage,
  resolveSituationNativeLevel,
} from '../../src/core/languages/LanguageRegistry';
import {
  assertValidJaRubyText,
  EXPECTED_CATALOG_ITEMS_BY_LANG,
  EXPECTED_CATALOG_ITEMS_PER_LEVEL,
  EXPECTED_EXAM_PACK_COUNT,
  MAX_CATALOG_BYTES,
  MAX_M4A_BYTES,
  MAX_TOTAL_IMAGE_BYTES,
  MAX_WEBP_BYTES,
  MAX_WEBP_WIDTH_PX,
  parseWebpDimensions,
  REQUIRED_SCENARIO_LANGUAGES,
  REQUIRED_SPEAKING_DOMAINS,
  validateM4aBytes,
  validatePackCollection,
  type PackDiskFileInput,
} from '../../src/core/storage/packValidation';
import { PackManifestSchema } from '../../src/core/storage/schemas';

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
  dirname(p: string): string;
  join(...paths: string[]): string;
  relative(from: string, to: string): string;
  resolve(...paths: string[]): string;
}

interface NodeUrlModule {
  fileURLToPath(url: string): string;
}

interface NodeProcess {
  getBuiltinModule(name: 'node:fs'): NodeFsModule;
  getBuiltinModule(name: 'node:path'): NodePathModule;
  getBuiltinModule(name: 'node:url'): NodeUrlModule;
}

const nodeProcess = (globalThis as unknown as { process: NodeProcess }).process;
const fs = nodeProcess.getBuiltinModule('node:fs');
const path = nodeProcess.getBuiltinModule('node:path');
const url = nodeProcess.getBuiltinModule('node:url');

const TEST_DIR = path.dirname(url.fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TEST_DIR, '../..');
const PUBLIC_DIR = path.resolve(REPO_ROOT, 'public');
const PACKS_DIR = path.resolve(PUBLIC_DIR, 'packs');
const MANIFEST_PATH = path.resolve(PACKS_DIR, 'manifest.json');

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

function loadPackInputsFromDisk() {
  const manifestRaw: unknown = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const manifest = PackManifestSchema.parse(manifestRaw);

  const scenariosByPath = new Map<string, unknown>();
  for (const entry of manifest.scenarios) {
    const absPath = resolvePublicAsset(entry.path);
    if (fs.existsSync(absPath)) {
      scenariosByPath.set(entry.path, JSON.parse(fs.readFileSync(absPath, 'utf8')));
    }
  }

  const examsByPath = new Map<string, unknown>();
  for (const entry of manifest.exams) {
    const absPath = resolvePublicAsset(entry.path);
    if (fs.existsSync(absPath)) {
      examsByPath.set(entry.path, JSON.parse(fs.readFileSync(absPath, 'utf8')));
    }
  }

  const studyPathsByPath = new Map<string, unknown>();
  for (const entry of manifest.studyPaths ?? []) {
    const absPath = resolvePublicAsset(entry.path);
    if (fs.existsSync(absPath)) {
      studyPathsByPath.set(entry.path, JSON.parse(fs.readFileSync(absPath, 'utf8')));
    }
  }

  const catalogsByPath = new Map<string, unknown>();
  for (const entry of manifest.catalogs ?? []) {
    const absPath = resolvePublicAsset(entry.path);
    if (fs.existsSync(absPath)) {
      catalogsByPath.set(entry.path, JSON.parse(fs.readFileSync(absPath, 'utf8')));
    }
  }

  const diskFiles: PackDiskFileInput[] = walkFilesRecursive(PACKS_DIR).map((absPath) => {
    const relPosix = path.relative(PUBLIC_DIR, absPath).replace(/\\/g, '/');
    const assetPath = `/${relPosix}`;
    const size = fs.statSync(absPath).size;
    const lower = assetPath.toLowerCase();
    const bytes =
      lower.endsWith('.webp') || lower.endsWith('.m4a')
        ? new Uint8Array(fs.readFileSync(absPath))
        : undefined;
    return { assetPath, size, bytes };
  });

  return {
    manifestRaw,
    scenariosByPath,
    examsByPath,
    studyPathsByPath,
    catalogsByPath,
    diskFiles,
  };
}

describe('M2-M4 public/packs content & asset budgets', () => {
  it('validates entire public/packs collection via shared core packValidation (12 scenarios, 4 catalogs / 2900 situations, 14 exams, 4 study paths, JA ruby, media caps)', () => {
    expect(fs.existsSync(MANIFEST_PATH)).toBe(true);
    const inputs = loadPackInputsFromDisk();
    const summary = validatePackCollection(inputs);

    expect(summary.manifest.scenarios).toHaveLength(12);
    expect(summary.manifest.exams).toHaveLength(EXPECTED_EXAM_PACK_COUNT);
    expect(summary.manifest.exams).toHaveLength(14);
    expect(summary.catalogPacks.size).toBe(4);
    expect(summary.catalogSituationCount).toBe(2900);
    expect(summary.studyPathPacks.size).toBe(4);
    expect(summary.studyPathLessonCount).toBe(60);
    expect(summary.scenarioCount).toBeGreaterThanOrEqual(24);
    expect(summary.examQuestionCount).toBe(92);
    expect(summary.referencedImagesCount).toBe(3);
    expect(summary.totalImageBytes).toBeLessThanOrEqual(MAX_TOTAL_IMAGE_BYTES);
    expect(summary.referencedAudioCount).toBe(3);
  });

  it('validates exact timings, turnControlMode, hasScratchpad, and infoCard across all 14 exam packs (01 and 02)', () => {
    const { examPacks } = validatePackCollection(loadPackInputsFromDisk());

    for (const suffix of ['01', '02'] as const) {
      // 1. TOEIC Speaking Q1-Q11
      const toeic = examPacks.get(`toeic-speaking-${suffix}`)!;
      expect(toeic).toBeDefined();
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
        expect(q.turnControlMode).toBe('locked_timer');
        expect(q.prepSeconds).toBe(45);
        expect(q.speakSeconds).toBe(30);
        expect(q.hasScratchpad).toBe(true);
        expect(q.imageAssetPath).toMatch(/^\/packs\/images\/.+\.webp$/);
      }
      const [tq8, tq9, tq10] = toeic.questions.slice(7, 10);
      expect(tq8.infoReadingSeconds).toBe(45);
      expect(tq8.sharedPrepSeconds).toBe(45);
      expect(tq9.sharedPrepGroupId).toBe('q8-q10');
      expect(tq10.infoCard?.rows.length).toBeGreaterThanOrEqual(4);

      // 2. IELTS Speaking Parts 1-3
      const ielts = examPacks.get(`ielts-speaking-${suffix}`)!;
      expect(ielts).toBeDefined();
      const p1 = ielts.questions.filter((q) => q.partId === 'part1');
      const p2 = ielts.questions.filter((q) => q.partId === 'part2');
      const p3 = ielts.questions.filter((q) => q.partId === 'part3');
      expect(p1).toHaveLength(4);
      expect(p2).toHaveLength(1);
      expect(p3).toHaveLength(3);
      for (const q of p1) {
        expect(q.turnControlMode).toBe('flexible_ptt');
        expect(q.prepSeconds).toBe(0);
        expect(q.speakSeconds).toBe(45);
        expect(q.hasScratchpad).toBe(false);
      }
      expect(p2[0].turnControlMode).toBe('locked_timer');
      expect(p2[0].prepSeconds).toBe(60);
      expect(p2[0].speakSeconds).toBe(120);
      expect(p2[0].hasScratchpad).toBe(true);
      expect(p2[0].cueCardBullets?.length).toBe(4);
      for (const q of p3) {
        expect(q.turnControlMode).toBe('flexible_ptt');
        expect(q.prepSeconds).toBe(0);
        expect(q.speakSeconds).toBe(60);
        expect(q.hasScratchpad).toBe(false);
      }

      // 3. HSKK Basic
      const hskkBasic = examPacks.get(`hskk-basic-${suffix}`)!;
      expect(hskkBasic).toBeDefined();
      expect(hskkBasic.questions).toHaveLength(6);
      expect(hskkBasic.questions[0]).toMatchObject({
        qNum: 1,
        partId: 'repeat',
        turnControlMode: 'locked_timer',
        prepSeconds: 0,
        speakSeconds: 10,
        hasScratchpad: false,
      });
      expect(hskkBasic.questions[2]).toMatchObject({
        partId: 'quick_answer',
        prepSeconds: 0,
        speakSeconds: 10,
        hasScratchpad: false,
      });
      expect(hskkBasic.questions[4]).toMatchObject({
        partId: 'open_question',
        prepSeconds: 30,
        speakSeconds: 90,
        hasScratchpad: true,
      });

      // 4. HSKK Intermediate
      const hskkInter = examPacks.get(`hskk-inter-${suffix}`)!;
      expect(hskkInter).toBeDefined();
      expect(hskkInter.questions).toHaveLength(6);
      expect(hskkInter.questions[0]).toMatchObject({
        qNum: 1,
        partId: 'repeat',
        turnControlMode: 'locked_timer',
        prepSeconds: 0,
        speakSeconds: 10,
        hasScratchpad: false,
      });
      expect(hskkInter.questions[2]).toMatchObject({
        qNum: 3,
        partId: 'picture',
        turnControlMode: 'locked_timer',
        prepSeconds: 45,
        speakSeconds: 60,
        hasScratchpad: true,
      });
      expect(hskkInter.questions[2].imageAssetPath).toMatch(/^\/packs\/images\/.+\.webp$/);
      expect(hskkInter.questions[4]).toMatchObject({
        partId: 'open_question',
        prepSeconds: 45,
        speakSeconds: 120,
        hasScratchpad: true,
      });

      // 5. HSKK Advanced
      const hskkAdv = examPacks.get(`hskk-adv-${suffix}`)!;
      expect(hskkAdv).toBeDefined();
      expect(hskkAdv.questions).toHaveLength(5);
      expect(hskkAdv.questions[0]).toMatchObject({
        qNum: 1,
        partId: 'repeat_passage',
        turnControlMode: 'locked_timer',
        prepSeconds: 0,
        speakSeconds: 35,
        hasScratchpad: false,
      });
      expect(hskkAdv.questions[2]).toMatchObject({
        qNum: 3,
        partId: 'read_aloud',
        turnControlMode: 'locked_timer',
        prepSeconds: 45,
        speakSeconds: 60,
        hasScratchpad: true,
      });
      expect(hskkAdv.questions[3]).toMatchObject({
        partId: 'open_question',
        prepSeconds: 45,
        speakSeconds: 120,
        hasScratchpad: true,
      });

      // 6. TOPIK Speaking Q1-Q6
      const topik = examPacks.get(`topik-speaking-${suffix}`)!;
      expect(topik).toBeDefined();
      expect(topik.questions).toHaveLength(6);
      expect(topik.questions.map((q) => q.qNum)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(topik.questions.map((q) => [q.prepSeconds, q.speakSeconds, q.hasScratchpad])).toEqual([
        [20, 30, false],
        [30, 40, true],
        [30, 50, true],
        [40, 60, true],
        [50, 70, true],
        [70, 80, true],
      ]);
      for (const q of topik.questions) {
        expect(q.turnControlMode).toBe('locked_timer');
      }
      expect(topik.questions[1].imageAssetPath).toMatch(/^\/packs\/images\/.+\.webp$/);
      expect(topik.questions[3].infoCard?.rows.length).toBe(4);

      // 7. BJT Business Japanese Q1-Q4
      const bjt = examPacks.get(`bjt-${suffix}`)!;
      expect(bjt).toBeDefined();
      expect(bjt.questions).toHaveLength(4);
      expect(bjt.questions.map((q) => [q.prepSeconds, q.speakSeconds, q.hasScratchpad])).toEqual([
        [15, 30, false],
        [30, 45, true],
        [45, 60, true],
        [45, 90, true],
      ]);
      for (const q of bjt.questions) {
        expect(q.turnControlMode).toBe('locked_timer');
      }
      expect(bjt.questions[1].infoCard?.rows.length).toBe(3);
    }

    // Verify 01 vs 02 exam packs have distinct Q1 prompts
    expect(examPacks.get('toeic-speaking-01')!.questions[0].promptText).not.toBe(
      examPacks.get('toeic-speaking-02')!.questions[0].promptText,
    );
    expect(examPacks.get('ielts-speaking-01')!.questions[4].promptText).not.toBe(
      examPacks.get('ielts-speaking-02')!.questions[4].promptText,
    );
    expect(examPacks.get('bjt-01')!.questions[0].promptText).not.toBe(
      examPacks.get('bjt-02')!.questions[0].promptText,
    );
  });

  it('validates 2,900 catalog situations across 4 native level systems (EN A0-C2, ZH HSK 1-9, JA N5-N1+, KO TOPIK 1-6), 12 domains, uniqueness, size < 500 KiB, and 60 unique StudyPath lessons', () => {
    const inputs = loadPackInputsFromDisk();
    const { catalogPacks, studyPathPacks } = validatePackCollection(inputs);

    const globalIds = new Set<string>();

    for (const lang of REQUIRED_SCENARIO_LANGUAGES) {
      const items = catalogPacks.get(lang)!;
      expect(items).toHaveLength(EXPECTED_CATALOG_ITEMS_BY_LANG[lang]!);

      const diskFile = inputs.diskFiles.find(
        (f) => f.assetPath === `/packs/catalog/${lang}-catalog.json`,
      );
      expect(diskFile).toBeDefined();
      expect(diskFile!.size).toBeLessThan(MAX_CATALOG_BYTES);

      const domains = new Set(items.map((item) => item.domain));
      for (const domain of REQUIRED_SPEAKING_DOMAINS) {
        expect(domains.has(domain)).toBe(true);
      }

      const nativeSpecs = getCatalogLevelsForLanguage(lang);
      for (const spec of nativeSpecs) {
        const levelItems = items.filter((item) => resolveSituationNativeLevel(item) === spec.key);
        expect(levelItems).toHaveLength(EXPECTED_CATALOG_ITEMS_PER_LEVEL);
        expect(levelItems.map((i) => i.num).sort((a, b) => a - b)).toEqual(
          Array.from({ length: EXPECTED_CATALOG_ITEMS_PER_LEVEL }, (_, idx) => idx + 1),
        );

        const titles = new Set<string>();
        for (const item of levelItems) {
          expect(globalIds.has(item.id)).toBe(false);
          globalIds.add(item.id);
          expect(item.titleVi).not.toMatch(/^(?:Tình huống|Situation)\s*#\d+/i);
          expect(item.userRole).toMatch(/[^\u0020-\u007E]/);
          expect(item.userRole).not.toMatch(
            /\b(?:lead|rep|founder|manager|director|head|advisor|advocate|host|buddy|staff|dev|tester|buyer|seller|reader|writer|editor|curator|planner)\b/i,
          );
          titles.add(item.titleVi.trim().toLocaleLowerCase('vi'));
          expect(item.twists).toHaveLength(3);
          expect(new Set(item.twists).size).toBe(3);
          expect(item.starterSentences).toHaveLength(3);
          if (lang === 'ja') {
            for (const s of item.starterSentences) {
              if (s.includes('{') || s.includes('}')) {
                assertValidJaRubyText(s, `${item.id}.starterSentences`);
              }
              expect(s).not.toMatch(/\[[^[\]|]+\|[^[\]|]+\]/);
            }
          }
        }
        expect(titles.size).toBe(EXPECTED_CATALOG_ITEMS_PER_LEVEL);
      }
    }

    expect(globalIds.size).toBe(2900);

    // Study Paths: 15 unique target keys per language, spanning scenarios, catalog situations, and both exams
    for (const lang of REQUIRED_SCENARIO_LANGUAGES) {
      const sp = studyPathPacks.get(lang)!;
      expect(sp.lessons).toHaveLength(15);
      const targetKeys = new Set<string>();
      let situationRefs = 0;
      let examRefs = 0;
      for (const lesson of sp.lessons) {
        expect(lesson.track).not.toBe('byo');
        const key = lesson.scenarioId
          ? `scenario:${lesson.scenarioId}`
          : lesson.situationId
            ? `situation:${lesson.situationId}`
            : `exam:${lesson.examId}`;
        expect(targetKeys.has(key)).toBe(false);
        targetKeys.add(key);
        if (lesson.situationId) {
          situationRefs += 1;
        }
        if (lesson.examId) {
          examRefs += 1;
        }
      }
      expect(targetKeys.size).toBe(15);
      expect(situationRefs).toBeGreaterThanOrEqual(5);
      expect(examRefs).toBeGreaterThanOrEqual(2);
    }
  });

  it('enforces .m4a ftyp+mp4a headers, .webp <= 720px, and rejects JA ruby blind spots & Ogg files', () => {
    const { diskFiles } = loadPackInputsFromDisk();
    const audioFiles = diskFiles.filter((f) => f.assetPath.startsWith('/packs/audio/'));
    expect(audioFiles.map((f) => f.assetPath).sort()).toEqual([
      '/packs/audio/hskk-adv-q1.m4a',
      '/packs/audio/hskk-basic-q1.m4a',
      '/packs/audio/hskk-inter-q1.m4a',
    ]);
    for (const audio of audioFiles) {
      expect(audio.size).toBeLessThanOrEqual(MAX_M4A_BYTES);
      expect(validateM4aBytes(audio.bytes!, audio.assetPath)).toBe(audio.size);
    }

    const imageFiles = diskFiles.filter((f) => f.assetPath.endsWith('.webp'));
    expect(imageFiles.length).toBe(3);
    for (const image of imageFiles) {
      expect(image.size).toBeLessThanOrEqual(MAX_WEBP_BYTES);
      const dims = parseWebpDimensions(image.bytes!, image.assetPath);
      expect(dims.width).toBeLessThanOrEqual(MAX_WEBP_WIDTH_PX);
      expect(dims.height).toBeGreaterThan(0);
    }

    // Negative checks on shared validator guards
    expect(() => assertValidJaRubyText('[駅|えき]へ行く', 'test')).toThrow(/Bracketed/);
    expect(() => assertValidJaRubyText('結論ファースト', 'test')).toThrow(/Unwrapped Kanji/);
    expect(() => assertValidJaRubyText('{broken}', 'test')).toThrow(/LL-CNT-705/);

    const badM4a = new Uint8Array([0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20]);
    expect(() => validateM4aBytes(badM4a, '/packs/audio/fake.m4a')).toThrow(/mp4a/);

    const inputs = loadPackInputsFromDisk();
    expect(() =>
      validatePackCollection({
        ...inputs,
        diskFiles: [...inputs.diskFiles, { assetPath: '/packs/audio/legacy.ogg', size: 100 }],
      }),
    ).toThrow(/Forbidden Ogg\/Opus/);

    // Rejects broken StudyPath scenarioId reference
    const brokenStudyPaths = new Map(inputs.studyPathsByPath);
    const enPathRaw = brokenStudyPaths.get('/packs/study-paths/en.json') as {
      lessons: Array<Record<string, unknown>>;
    };
    brokenStudyPaths.set('/packs/study-paths/en.json', {
      ...enPathRaw,
      lessons: enPathRaw.lessons.map((lesson, idx) =>
        idx === 0 ? { ...lesson, scenarioId: 'non-existent-scenario' } : lesson,
      ),
    });
    expect(() =>
      validatePackCollection({
        ...inputs,
        studyPathsByPath: brokenStudyPaths,
      }),
    ).toThrow(/unknown scenarioId/);

    // Rejects broken StudyPath situationId reference
    const brokenSituationPaths = new Map(inputs.studyPathsByPath);
    brokenSituationPaths.set('/packs/study-paths/en.json', {
      ...enPathRaw,
      lessons: enPathRaw.lessons.map((lesson, idx) =>
        idx === 0
          ? { ...lesson, scenarioId: undefined, situationId: 'en-a0-999', examId: undefined }
          : lesson,
      ),
    });
    expect(() =>
      validatePackCollection({
        ...inputs,
        studyPathsByPath: brokenSituationPaths,
      }),
    ).toThrow(/unknown situationId/);

    // Rejects duplicate target across StudyPath lessons
    const dupStudyPaths = new Map(inputs.studyPathsByPath);
    const firstLesson = enPathRaw.lessons[0]!;
    dupStudyPaths.set('/packs/study-paths/en.json', {
      ...enPathRaw,
      lessons: enPathRaw.lessons.map((lesson, idx) =>
        idx === 1
          ? {
              ...lesson,
              track: firstLesson.track,
              targetBand: firstLesson.targetBand,
              scenarioId: firstLesson.scenarioId,
              situationId: firstLesson.situationId,
              examId: firstLesson.examId,
            }
          : lesson,
      ),
    });
    expect(() =>
      validatePackCollection({
        ...inputs,
        studyPathsByPath: dupStudyPaths,
      }),
    ).toThrow(/duplicates target/);

    // Rejects unindexed catalog file in public/packs/catalog/
    expect(() =>
      validatePackCollection({
        ...inputs,
        diskFiles: [
          ...inputs.diskFiles,
          { assetPath: '/packs/catalog/orphan-catalog.json', size: 120 },
        ],
      }),
    ).toThrow(/Unindexed catalog pack file/);

    // Rejects examType with < 2 packs even when total exams >= 14
    const manifestObj = inputs.manifestRaw as {
      exams: Array<Record<string, unknown>>;
      studyPaths?: Array<Record<string, unknown>>;
    };
    const skewedManifest = {
      ...manifestObj,
      exams: manifestObj.exams.map((ex) =>
        ex.id === 'bjt-02'
          ? { ...ex, id: 'toeic-speaking-03', examType: 'toeic_speaking', language: 'en' }
          : ex,
      ),
    };
    const skewedExams = new Map(inputs.examsByPath);
    const bjt02Raw = skewedExams.get('/packs/exams/bjt-02.json') as Record<string, unknown>;
    skewedExams.set('/packs/exams/bjt-02.json', {
      ...bjt02Raw,
      id: 'toeic-speaking-03',
      examType: 'toeic_speaking',
      language: 'en',
    });
    expect(() =>
      validatePackCollection({
        ...inputs,
        manifestRaw: skewedManifest,
        examsByPath: skewedExams,
      }),
    ).toThrow(/requires >= 2 exam packs for examType bjt/);

    // Rejects missing manifest.studyPaths unconditionally
    const { studyPaths: _omit, ...manifestNoStudy } = manifestObj;
    void _omit;
    expect(() =>
      validatePackCollection({
        ...inputs,
        manifestRaw: manifestNoStudy,
        studyPathsByPath: undefined,
      }),
    ).toThrow(/Manifest studyPaths length must be >= 4/);
  });
});
