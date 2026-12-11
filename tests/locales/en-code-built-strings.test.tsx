/**
 * Strings that are built in code (not JSX text) must follow the active UI locale (`WP-3.9`, gaps
 * closed): OAuth messages, study-path / warm-up / plan / placement / debate copy, catalog labels and
 * `AppError` resolution. English must never fall back to Vietnamese; `vi` (default) stays byte-identical.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ERROR_CATALOG,
  LingoAppError,
  createAppError,
  type AppError,
} from '../../src/core/errors/AppError';
import { getLocale, loadLocale, setLocale, t } from '../../src/locales';
import { mapAuthErrorMessage } from '../../src/state/appStore';
import { createInitialPlacementState, formatExamTypeLabel } from '../../src/state/sessionHelpers';
import { ErrorSurface } from '../../src/ui/components/ui/ErrorSurface';
import { lessonToPlanItem } from '../../src/ui/components/home/launchPlanItem';
import { SPEAKING_DOMAINS } from '../../src/ui/components/m4/catalogDisplay';
import { formatDomainLabel, formatLevelBadge } from '../../src/ui/components/m4/catalogLabels';
import { EXAM_TYPE_OPTIONS } from '../../src/ui/components/m4/examTypeOptions';
import { resolveErrorMessage } from '../../src/ui/utils/formatUiError';
import { formatLanguageName } from '../../src/ui/utils/languageHelpers';
import type { StudyPathLesson } from '../../src/core/storage/types';

const VI_DIACRITICS = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;

const LESSON = {
  id: 'en-sp-03',
  order: 3,
  titleVi: 'Order coffee',
  goalVi: 'goal',
  mode: 'roleplay',
  track: 'beginner',
  targetBand: 'A1',
} as unknown as StudyPathLesson;

async function useLocale(locale: 'vi' | 'en'): Promise<void> {
  await loadLocale(locale);
  expect(getLocale()).toBe(locale);
}

describe('code-built UI strings follow the active locale', () => {
  beforeEach(async () => {
    await useLocale('en');
  });
  afterEach(() => {
    cleanup();
    setLocale('vi');
  });

  it('OAuth error messages are English in en and unchanged in vi', async () => {
    for (const code of [
      'not_configured',
      'oauth_cancelled',
      'oauth_state_mismatch',
      'oauth_token_exchange_failed',
      'oauth_userinfo_failed',
      'something_else',
    ]) {
      const message = mapAuthErrorMessage(code);
      expect(message).not.toMatch(VI_DIACRITICS);
      expect(message).toMatch(/Google/);
    }
    expect(mapAuthErrorMessage('oauth_cancelled')).toBe('You cancelled Google sign-in.');
    setLocale('vi');
    expect(mapAuthErrorMessage('oauth_cancelled')).toBe('Bạn đã hủy đăng nhập Google.');
    expect(mapAuthErrorMessage('x')).toBe('Đăng nhập Google chưa hoàn tất, vui lòng thử lại.');
  });

  it('study-path stage title and launch errors are English in en', () => {
    expect(t('components.studyPath.stage_title', { stage: 2, first: 6, last: 10 })).toBe(
      'Stage 2 · Lessons 6–10',
    );
    expect(t('components.studyPath.error_no_key')).not.toMatch(VI_DIACRITICS);
    expect(t('components.quickSetupBar.insecureContextBanner')).toContain('LL-AUD-301');
    expect(t('components.quickSetupBar.insecureContextBanner')).not.toMatch(VI_DIACRITICS);
    setLocale('vi');
    expect(t('components.studyPath.stage_title', { stage: 2, first: 6, last: 10 })).toBe(
      'Chặng 2 · Bài 6–10',
    );
  });

  it('warm-up fallback labels and debate objectives are English in en, byte-identical in vi', () => {
    expect(t('components.warmupCard.sample_sentence', { n: 2 })).toBe('Sample sentence 2');
    expect(t('components.warmupCard.starter_confirm')).not.toMatch(VI_DIACRITICS);
    expect(
      t('app.debate.objective_stance', { stance: t('app.debate.stance_pro'), motion: 'M' }),
    ).toBe('State your In favor (PRO) position and opening argument on: "M"');
    expect(t('app.debate.title', { motion: 'M' })).toBe('Debate: M');
    setLocale('vi');
    expect(t('components.warmupCard.sample_sentence', { n: 2 })).toBe('Câu mẫu 2');
    expect(t('app.debate.title', { motion: 'M' })).toBe('Tranh biện: M');
    expect(
      t('app.debate.objective_stance', { stance: t('app.debate.stance_con'), motion: 'M' }),
    ).toBe('Nêu rõ lập trường Phản đối (CON) và luận điểm mở đầu về: "M"');
  });

  it('plan items, placement rungs, exam labels and language names resolve per locale', () => {
    expect(lessonToPlanItem(LESSON, 'en').titleVi).toBe('Lesson 3: Order coffee');
    const rungs = createInitialPlacementState('en').rungs;
    expect(rungs).toHaveLength(4);
    for (const rung of rungs) {
      expect(`${rung.labelVi} ${rung.promptHintVi}`).not.toMatch(VI_DIACRITICS);
    }
    expect(rungs.map((r) => r.durationLimitSec)).toEqual([20, 30, 45, 60]);
    expect(formatExamTypeLabel('hskk_inter')).toBe('HSKK Intermediate');
    expect(formatExamTypeLabel(undefined)).toBe('Speaking practice');
    expect(formatLanguageName({ code: 'zh', nameVi: 'Tiếng Trung' })).toBe('Chinese');
    expect(formatLanguageName({ code: 'fr', nameVi: 'Tiếng Pháp' })).toBe('Tiếng Pháp');
    expect(formatLevelBadge('zh', 'A0')).toBe('A0 (Beginner)');
    for (const domain of SPEAKING_DOMAINS) {
      expect(formatDomainLabel(domain)).not.toMatch(VI_DIACRITICS);
    }
    for (const opt of EXAM_TYPE_OPTIONS) {
      expect(t(opt.labelKey)).not.toMatch(VI_DIACRITICS);
    }
    setLocale('vi');
    expect(lessonToPlanItem(LESSON, 'en').titleVi).toBe('Bài 3: Order coffee');
    expect(createInitialPlacementState('en').rungs[0]!.labelVi).toBe(
      'Nấc 1 · Chào hỏi & giới thiệu (20s)',
    );
    expect(formatExamTypeLabel('hskk_inter')).toBe('HSKK Trung cấp');
    expect(formatExamTypeLabel(undefined)).toBe('Luyện nói');
    expect(formatLanguageName({ code: 'zh', nameVi: 'Tiếng Trung' })).toBe('Tiếng Trung');
    expect(formatLevelBadge('zh', 'A0')).toBe('A0 (Khởi đầu)');
    expect(formatDomainLabel('daily_life')).toBe('Sinh hoạt & Nhà cửa');
  });
});

describe('AppError resolution follows the active locale (formatUiError / ErrorSurface)', () => {
  beforeEach(async () => {
    await useLocale('en');
  });
  afterEach(() => {
    cleanup();
    setLocale('vi');
  });

  /** An `AppError` that lost its `messageKey` (plain object, e.g. rebuilt from persisted data). */
  function keyless(code: 'LL-NET-201' | 'LL-SYNC-802'): AppError {
    const { messageKey: _drop, ...rest } = { ...ERROR_CATALOG[code], code };
    void _drop;
    return rest;
  }

  it('a keyless AppError resolves to English in en (was Vietnamese userMessageVi) and to the same vi text in vi', () => {
    const err = keyless('LL-NET-201');
    expect(err.messageKey).toBeUndefined();
    // Before: `ErrorSurface` rendered `err.userMessageVi` (Vietnamese) for non-`LingoAppError` objects.
    expect(err.userMessageVi).toMatch(VI_DIACRITICS);
    const english = resolveErrorMessage(err);
    expect(english).toBe(t('err.net.offline'));
    expect(english).not.toMatch(VI_DIACRITICS);

    render(<ErrorSurface error={err} />);
    expect(screen.getByTestId('error-surface')).not.toHaveTextContent(VI_DIACRITICS);
    expect(screen.getByTestId('error-surface')).toHaveTextContent(english);

    setLocale('vi');
    expect(resolveErrorMessage(err)).toBe(err.userMessageVi);
  });

  it('a context-specific userMessageVi override without its own key keeps its text', () => {
    const err = createAppError('LL-SYNC-802', { userMessageVi: 'Custom context text' });
    expect(resolveErrorMessage(err)).toBe('Custom context text');
  });

  it('an override that brings its own messageKey is localized through that key', () => {
    const err = createAppError('LL-DB-606', {
      messageKey: 'err.platform.unsupported_target',
      userMessageVi: 'Nền tảng này chưa được hỗ trợ.',
    });
    expect(err).toBeInstanceOf(LingoAppError);
    expect(resolveErrorMessage(err)).toBe('This platform is not supported.');
    setLocale('vi');
    expect(resolveErrorMessage(err)).toBe('Nền tảng này chưa được hỗ trợ.');
  });

  it('every catalog code resolves to a non-Vietnamese sentence in en', () => {
    for (const code of Object.keys(ERROR_CATALOG) as Array<keyof typeof ERROR_CATALOG>) {
      expect(resolveErrorMessage(createAppError(code)), code).not.toMatch(VI_DIACRITICS);
    }
  });
});

describe('source guard: no Vietnamese literals left in the converted code paths', () => {
  const FILES = [
    'src/state/appStore.ts',
    'src/state/sessionStore.ts',
    'src/state/placementRunner.ts',
    'src/core/scoring/DailySpeakingPlanner.ts',
    'src/adapters/index.ts',
    'src/ui/components/m3/StudyPathPanel.tsx',
    'src/ui/components/WarmupCard.tsx',
    'src/ui/components/home/launchPlanItem.ts',
    'src/ui/components/m4/examTypeOptions.ts',
    'src/ui/components/m4/catalogLabels.ts',
    'src/ui/components/setup/LanguageTrackBandPicker.tsx',
    'src/ui/utils/formatUiError.ts',
  ];

  function stripComments(source: string): string {
    return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  }

  it.each(FILES)('%s has no Vietnamese diacritics outside comments', (file) => {
    const source = stripComments(readFileSync(resolve(__dirname, '../..', file), 'utf8'));
    const offenders = source.split('\n').filter((line) => VI_DIACRITICS.test(line));
    expect(offenders).toEqual([]);
  });
});
