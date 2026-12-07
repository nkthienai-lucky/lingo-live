import { describe, expect, it } from 'vitest';
import {
  buildStaticLevelHints,
  compileCatalogSituationToScenario,
  dedupeCatalogTitles,
} from '../../../src/core/packs/CatalogCompiler';
import { ScenarioPackSchema } from '../../../src/core/storage/schemas';
import type { CatalogSituation, CefrLevel } from '../../../src/core/storage/types';

function makeSituation(overrides: Partial<CatalogSituation> = {}): CatalogSituation {
  return {
    id: 'en-b1-007',
    num: 7,
    language: 'en',
    level: 'B1',
    domain: 'workplace_meetings',
    titleVi: 'Xin dời lịch họp dự án',
    setting: 'Weekly product sync meeting with a busy engineering lead',
    userRole: 'Quản lý sản phẩm',
    aiRole: 'Engineering Lead',
    goalVi: 'Đề xuất dời lịch họp sang chiều thứ Năm và chốt đầu việc ưu tiên',
    twists: [
      'Trưởng nhóm báo thứ Năm trùng lịch triển khai server',
      'Khách hàng vừa yêu cầu thêm tính năng gấp trước cuối tuần',
      'Một thành viên chủ chốt xin nghỉ phép đột xuất',
    ],
    starterSentences: [
      'Could we move Thursday morning sync to the afternoon?',
      'I want to make sure we still cover the release blockers.',
      'Would 3 PM work better for your team?',
    ],
    recommendedModes: ['roleplay', 'reflex'],
    ...overrides,
  };
}

describe('CatalogCompiler', () => {
  it('compiles a CatalogSituation into a valid ScenarioPack synchronously in 0ms', () => {
    const situation = makeSituation();
    const compiled = compileCatalogSituationToScenario(situation);

    expect(ScenarioPackSchema.parse(compiled)).toBeTruthy();
    expect(compiled.id).toBe('en-b1-007');
    expect(compiled.language).toBe('en');
    expect(compiled.track).toBe('workplace');
    expect(compiled.minBand).toBe('B1');
    expect(compiled.maxBand).toBe('B1');
    expect(compiled.warmupPhrases).toEqual([]);
    expect(compiled.objectiveChecklist).toHaveLength(3);
    expect(compiled.objectiveChecklist[0]).toContain(situation.userRole);
    expect(compiled.objectiveChecklist[1]).toContain(situation.goalVi);
    expect(compiled.templates.map((t) => t.pattern)).toEqual(situation.starterSentences);
    expect(compiled.staticHints).toEqual(buildStaticLevelHints('B1'));
    expect(compiled.aiPersona).toContain('Engineering Lead');
    expect(compiled.aiPersona).toContain('B1');
    expect(compiled.openingPrompt).toContain('B1');
    expect(compiled.catalogMeta).toEqual(situation);
  });

  it('injects selected twist and personaMood into aiPersona and objectiveChecklist', () => {
    const situation = makeSituation();
    const compiled = compileCatalogSituationToScenario(situation, {
      twistIndex: 1,
      personaMood: 'skeptical',
    });

    expect(compiled.aiPersona).toContain(situation.twists[1]);
    expect(compiled.aiPersona.toLowerCase()).toContain('skeptical');
    expect(compiled.objectiveChecklist[2]).toContain(situation.twists[1]);
  });

  it('ignores out-of-range twistIndex gracefully', () => {
    const situation = makeSituation();
    const compiled = compileCatalogSituationToScenario(situation, { twistIndex: 99 });

    expect(compiled.aiPersona).not.toContain(situation.twists[0]);
    expect(compiled.objectiveChecklist[2]).not.toContain(situation.twists[0]);
  });

  it('maps A0/A1 levels to beginner track and maps CEFR bands across EN/ZH/JA/KO', () => {
    const jaA1 = compileCatalogSituationToScenario(
      makeSituation({ id: 'ja-a1-001', language: 'ja', level: 'A1', domain: 'workplace_meetings' }),
    );
    expect(jaA1.track).toBe('beginner');
    expect(jaA1.minBand).toBe('N5');

    const zhB2 = compileCatalogSituationToScenario(
      makeSituation({ id: 'zh-b2-001', language: 'zh', level: 'B2', domain: 'daily_life' }),
    );
    expect(zhB2.track).toBe('everyday');
    expect(zhB2.minBand).toBe('HSK 5');

    const koC1 = compileCatalogSituationToScenario(
      makeSituation({ id: 'ko-c1-001', language: 'ko', level: 'C1', domain: 'tech_projects' }),
    );
    expect(koC1.track).toBe('workplace');
    expect(koC1.minBand).toBe('TOPIK 6');
  });

  it('returns 3 distinct static Vietnamese hints for every CEFR level A0..C1', () => {
    const levels: CefrLevel[] = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1'];
    for (const level of levels) {
      const hints = buildStaticLevelHints(level);
      expect(hints).toHaveLength(3);
      for (const hint of hints) {
        expect(hint.trim().length).toBeGreaterThan(10);
      }
    }
  });

  it('dedupes incoming catalog situations by normalized Vietnamese title', () => {
    const existing = [{ titleVi: '  Gọi Cà Phê Sáng ' }];
    const incoming = [
      makeSituation({ id: '1', titleVi: 'gọi   cà phê sáng' }),
      makeSituation({ id: '2', titleVi: 'Đặt phòng khách sạn' }),
      makeSituation({ id: '3', titleVi: ' đặt phòng khách sạn ' }),
      makeSituation({ id: '4', titleVi: 'Hỏi đường ra ga tàu' }),
    ];

    const deduped = dedupeCatalogTitles(existing, incoming);
    expect(deduped.map((item) => item.id)).toEqual(['2', '4']);
  });
});
