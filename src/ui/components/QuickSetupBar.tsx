import {
  AlertTriangle,
  ChevronDown,
  Compass,
  FilePlus2,
  Headphones,
  KeyRound,
  Play,
  SlidersHorizontal,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { stripJaRubyAnnotations } from '../../core/languages/JaRubyParser';
import {
  getAllowedBandsForTrack,
  getCatalogLevelsForLanguage,
  mapBandToCatalogLevel,
  resolveSituationNativeLevel,
} from '../../core/languages/LanguageRegistry';
import { selectTopInjectedMistakes } from '../../core/scoring/MistakeBankManager';
import { mapTargetBandToCefr } from '../../core/scoring/WpmSpmCpmCalculator';
import { BUILTIN_LANGUAGE_CODES } from '../../core/storage/constants';
import type {
  CatalogSituation,
  CefrLevel,
  ExamPack,
  LanguageCode,
  TrackId,
} from '../../core/storage/types';
import { t } from '../../locales';
import {
  selectAiCatalogSituations,
  selectAllExamsForLanguage,
  selectByoScenarios,
  useAppStore,
  type M1PracticeMode,
} from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { formatUiError } from '../utils/formatUiError';
import { formatTrainingModeLabel, isRubyAstLanguage } from '../utils/languageHelpers';
import { formatCatalogLevelBadge } from './m4/catalogDisplay';
import { SpeakingPartnerBar } from './m4/SpeakingPartnerBar';
import { RubyText } from './RubyText';
import { SelectField } from './ui/SelectField';

const ByoContentModal = lazy(() => import('./ByoContentModal'));
const QuickPlacementModal = lazy(() => import('./QuickPlacementModal'));
const DebateSetupBar = lazy(() => import('./m3/DebateSetupBar'));
const AiExamGeneratorModal = lazy(() => import('./m4/AiExamGeneratorModal'));

const ALL_TRACKS: ReadonlyArray<TrackId> = ['beginner', 'everyday', 'workplace', 'exam', 'byo'];

const MODE_OPTION_DESCRIPTIONS: Record<M1PracticeMode, string> = {
  roleplay: 'Nhập vai hội thoại thực tế với AI theo bối cảnh.',
  coach: 'Gia sư sửa lỗi nhẹ nhàng và gợi ý cách nói tự nhiên.',
  shadowing: 'Nghe mẫu bản xứ và nhại lại đúng ngữ điệu, tốc độ.',
  diary: 'Độc thoại nhật ký 120s rèn phản xạ kể chuyện liền mạch.',
  drill_432: 'Nói cùng chủ đề qua 3 vòng 4p → 3p → 2p để tăng trôi chảy.',
  debate: 'Tranh luận 2 chiều bảo vệ quan điểm cùng AI phản biện.',
  interpret: 'Dịch nói song ngữ Việt ↔ ngoại ngữ theo từng lượt.',
  reflex: 'Trả lời câu hỏi nhanh dưới áp lực đồng hồ đếm ngược.',
  pronunciation: 'Luyện phát âm chuẩn, trọng âm và nhịp điệu từng câu.',
  retell: 'Nghe đoạn ngắn rồi tóm tắt, kể lại bằng lời của bạn.',
  exam_sim: 'Mô phỏng bài thi nói chuẩn áp lực thời gian thật.',
};

const TOEIC_PARTS: ReadonlyArray<
  'all' | 'read_aloud' | 'picture' | 'questions' | 'info' | 'opinion'
> = ['all', 'read_aloud', 'picture', 'questions', 'info', 'opinion'];

function getExamPartSelectorConfig(examType: ExamPack['examType']): {
  label: string;
  options: Array<{ value: string; label: string }>;
} | null {
  switch (examType) {
    case 'toeic_speaking':
      return {
        label: t('components.quickSetupBar.examPartLabel'),
        options: TOEIC_PARTS.map((part) => ({
          value: part,
          label: t(`components.quickSetupBar.examParts.${part}`),
        })),
      };
    case 'ielts_speaking':
      return {
        label: 'Phần thi IELTS',
        options: [
          { value: 'all', label: 'Toàn bài (Part 1–3)' },
          { value: 'part1', label: 'Part 1 · Phỏng vấn ngắn' },
          { value: 'part2', label: 'Part 2 · Cue Card (2 phút)' },
          { value: 'part3', label: 'Part 3 · Thảo luận sâu' },
        ],
      };
    case 'hskk_basic':
      return {
        label: 'Phần thi HSKK',
        options: [
          { value: 'all', label: 'Toàn bài HSKK' },
          { value: 'repeat', label: 'Nghe & Nhắc lại' },
          { value: 'quick_answer', label: 'Trả lời nhanh' },
          { value: 'open_question', label: 'Trả lời tự do' },
        ],
      };
    case 'hskk_inter':
      return {
        label: 'Phần thi HSKK',
        options: [
          { value: 'all', label: 'Toàn bài HSKK' },
          { value: 'repeat', label: 'Nghe & Nhắc lại' },
          { value: 'picture', label: 'Miêu tả tranh' },
          { value: 'open_question', label: 'Trả lời tự do' },
        ],
      };
    case 'hskk_adv':
      return {
        label: 'Phần thi HSKK',
        options: [
          { value: 'all', label: 'Toàn bài HSKK' },
          { value: 'repeat_passage', label: 'Nghe & Kể lại đoạn văn' },
          { value: 'read_aloud', label: 'Đọc thành tiếng' },
          { value: 'open_question', label: 'Trả lời mở rộng' },
        ],
      };
    case 'topik_speaking':
      return {
        label: 'Phần thi TOPIK',
        options: [
          { value: 'all', label: 'Toàn bài (Q1–Q6)' },
          { value: 'q1_answer', label: 'Q1 · Trả lời câu hỏi' },
          { value: 'q2_picture', label: 'Q2 · Miêu tả tranh' },
          { value: 'q3_situation', label: 'Q3 · Đối thoại tình huống' },
          { value: 'q4_data', label: 'Q4 · Phân tích biểu đồ' },
          { value: 'q5_opinion_1', label: 'Q5 · Trình bày quan điểm 1' },
          { value: 'q6_opinion_2', label: 'Q6 · Trình bày quan điểm 2' },
        ],
      };
    case 'bjt':
      return {
        label: 'Phần thi BJT',
        options: [
          { value: 'all', label: 'Toàn bài BJT' },
          { value: 'greeting_response', label: 'Chào hỏi & Phản hồi' },
          { value: 'schedule_info', label: 'Lịch trình & Thông tin' },
          { value: 'apology_proposal', label: 'Xin lỗi & Đề xuất' },
          { value: 'business_opinion', label: 'Quan điểm công việc' },
        ],
      };
    default:
      return null;
  }
}

function formatScenarioOptionTitle(title: string, levelBadge: string): string {
  const trimmed = title.trim();
  const suffix = `(${levelBadge})`;
  if (!levelBadge || trimmed.endsWith(suffix) || trimmed.includes(suffix)) {
    return trimmed;
  }
  return `${trimmed} ${suffix}`;
}

/** Maps a track-specific target band label (e.g. `HSK 4`, `N3`, `TOEIC 140+`) to its canonical CEFR level. */
export function mapBandToCefrLevel(band: string): CefrLevel {
  return mapTargetBandToCefr(band);
}

export interface QuickSetupBarProps {
  onOpenKeyVault?: () => void;
  onOpenByo?: () => void;
  onOpenPlacement?: () => void;
  onOpenAiExam?: () => void;
}

/**
 * @deprecated Legacy all-in-one setup bar. Home v2 (`WP-2.8`) no longer renders it: the hero
 * (`home/HomeHero`) starts sessions and `setup/SetupSheet` edits the four axes, so this file is
 * not in the entry chunk. It stays only because `M2Features`, `M4SpeakingModes`,
 * `M4CatalogHome` and `ux-v2-block-while-grading-ui` (owned by other work packages) still render it;
 * delete it together with those tests (`WP-3.5`).
 *
 * 4-axis Home setup bar (`SPEC-UX-01` §4) with HTTPS security check (`TC-12`),
 * empty Key CTA, headphone tip (`BR-07`), top-2 Mistake Bank preview (`BR-18`),
 * and synchronous user-gesture session launch.
 */
export function QuickSetupBar({
  onOpenKeyVault,
  onOpenByo,
  onOpenPlacement,
  onOpenAiExam,
}: QuickSetupBarProps) {
  const isSecureContext = useAppStore((s) => s.isSecureContext);
  const settings = useAppStore((s) => s.settings);
  const apiKeys = useAppStore((s) => s.apiKeys);
  const activeKeyId = useAppStore((s) => s.activeKeyId);
  const mistakes = useAppStore((s) => s.mistakes);
  const manifest = useAppStore((s) => s.manifest);
  const scenariosByKey = useAppStore((s) => s.scenariosByKey);
  const customScenarios = useAppStore((s) => s.customScenarios);
  const catalogsByLanguage = useAppStore((s) => s.catalogsByLanguage);
  const selectedSituationTwistIndex = useAppStore((s) => s.selectedSituationTwistIndex);
  const customLanguageProfiles = useAppStore((s) => s.customLanguageProfiles);
  const byoFallbackNotice = useAppStore((s) => s.byoFallbackNotice);
  const selectedScenarioId = useAppStore((s) => s.selectedScenarioId);
  const selectedExamId = useAppStore((s) => s.selectedExamId);
  const examPartFilter = useAppStore((s) => s.examPartFilter);
  const selectedMode = useAppStore((s) => s.selectedMode);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const selectSetupAxis = useAppStore((s) => s.selectSetupAxis);
  const selectCatalogSituation = useAppStore((s) => s.selectCatalogSituation);
  const hydrateCatalogWarmup = useAppStore((s) => s.hydrateCatalogWarmup);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const clearByoFallbackNotice = useAppStore((s) => s.clearByoFallbackNotice);

  const [isByoOpen, setIsByoOpen] = useState(false);
  const [isPlacementOpen, setIsPlacementOpen] = useState(false);
  const [isAiExamOpen, setIsAiExamOpen] = useState(false);
  const [isPartnerOpen, setIsPartnerOpen] = useState(false);

  const sessionState = useSessionStore((s) => s.sessionState);
  const startSession = useSessionStore((s) => s.startSession);
  const enterWarmup = useSessionStore((s) => s.enterWarmup);

  const isSessionLocked =
    sessionState !== 'Idle' &&
    sessionState !== 'Warmup' &&
    sessionState !== 'Debrief' &&
    sessionState !== 'ErrorFallback';

  // Read customLanguageProfiles length so selector re-evaluates when custom languages change.
  void customLanguageProfiles.length;
  const profiles = languageRegistry.listProfiles();
  const activeProfile =
    profiles.find((p) => p.code === settings.preferredLanguage) ??
    profiles[0] ??
    languageRegistry.requireProfile('en');

  const availableTracks = ALL_TRACKS.filter(
    (tr) => tr === 'byo' || activeProfile.availableTracks.includes(tr),
  );
  const isExamTrack = settings.preferredTrack === 'exam';
  const isByoTrack = settings.preferredTrack === 'byo';
  const axisKey = `${activeProfile.code}:${settings.preferredTrack}`;
  const scenarioList = isByoTrack
    ? selectByoScenarios(customScenarios, activeProfile.code).map((item) => item.pack)
    : (scenariosByKey[axisKey] ?? []);
  const activeScenario =
    scenarioList.find((item) => item.id === selectedScenarioId) ?? scenarioList[0] ?? null;

  const allLangCatalogSituations: CatalogSituation[] = (() => {
    if (isExamTrack || isByoTrack) {
      return [];
    }
    const merged: CatalogSituation[] = [];
    const seenIds = new Set<string>();
    for (const sit of selectAiCatalogSituations(customScenarios, activeProfile.code)) {
      if (!seenIds.has(sit.id)) {
        seenIds.add(sit.id);
        merged.push(sit);
      }
    }
    for (const sit of catalogsByLanguage[activeProfile.code] ?? []) {
      if (!seenIds.has(sit.id)) {
        seenIds.add(sit.id);
        merged.push(sit);
      }
    }
    return merged.sort((a, b) => a.num - b.num);
  })();
  const catalogIdSet = new Set(allLangCatalogSituations.map((sit) => sit.id));
  const catalogLevelSpecs = getCatalogLevelsForLanguage(settings.preferredLanguage);
  const firstLevelLabel = catalogLevelSpecs[0]?.label ?? 'A0';
  const lastLevelLabel = catalogLevelSpecs[catalogLevelSpecs.length - 1]?.label ?? 'C2';
  const activeCatalogLevelKey = mapBandToCatalogLevel(
    settings.preferredLanguage,
    settings.preferredBand,
  );
  const activeCatalogLevelLabel =
    catalogLevelSpecs.find((spec) => spec.key === activeCatalogLevelKey)?.label ??
    activeCatalogLevelKey;
  const levelCatalogSituations = allLangCatalogSituations.filter(
    (sit) => resolveSituationNativeLevel(sit) === activeCatalogLevelKey,
  );
  const levelCatalogIdSet = new Set(levelCatalogSituations.map((sit) => sit.id));

  const activeCatalogSituation =
    !isExamTrack && !isByoTrack && selectedScenarioId
      ? (allLangCatalogSituations.find((sit) => sit.id === selectedScenarioId) ?? null)
      : null;

  const examsForLanguage = selectAllExamsForLanguage(manifest, settings, activeProfile.code);
  const selectedExam =
    examsForLanguage.find((exam) => exam.id === selectedExamId) ?? examsForLanguage[0] ?? null;
  const examPartSelector =
    isExamTrack && selectedExam ? getExamPartSelectorConfig(selectedExam.examType) : null;

  const allowedBands = getAllowedBandsForTrack(
    activeProfile,
    settings.preferredTrack,
    isExamTrack ? selectedExam?.examType : undefined,
  );
  const isInvalidBandCombo = !allowedBands.includes(settings.preferredBand);
  const bandOptionsToRender = isInvalidBandCombo
    ? [settings.preferredBand, ...allowedBands]
    : allowedBands;

  const hasManifestScenariosForAxis = (manifest?.scenarios ?? []).some(
    (entry) => entry.language === activeProfile.code && entry.track === settings.preferredTrack,
  );
  const hasLoadedScenariosKey = Object.prototype.hasOwnProperty.call(scenariosByKey, axisKey);
  const hasEmptyByo = isByoTrack && scenarioList.length === 0;
  const isBuiltInLanguage = BUILTIN_LANGUAGE_CODES.has(activeProfile.code.toLowerCase());
  const hasNoScenariosForNonExam =
    isBuiltInLanguage &&
    !isExamTrack &&
    !isByoTrack &&
    scenarioList.length === 0 &&
    !activeCatalogSituation &&
    (settings.preferredTrack === 'beginner' ||
      hasLoadedScenariosKey ||
      (manifest !== null && !hasManifestScenariosForAxis));
  const isInvalidCombo =
    (isExamTrack && examsForLanguage.length === 0) ||
    hasNoScenariosForNonExam ||
    isInvalidBandCombo;
  const activeKey = apiKeys.find((item) => item.id === activeKeyId || item.isActive) ?? null;
  const hasActiveKey = activeKey !== null;
  const canStart =
    isSecureContext && hasActiveKey && !isSessionLocked && !isInvalidCombo && !hasEmptyByo;
  const isRubyAstActive = isRubyAstLanguage(languageRegistry, activeProfile.code);

  const openPlacementDialog = () => {
    if (onOpenPlacement) {
      onOpenPlacement();
    } else {
      setIsPlacementOpen(true);
    }
  };
  const openByoDialog = () => {
    if (onOpenByo) {
      onOpenByo();
    } else {
      setIsByoOpen(true);
    }
  };
  const openAiExamDialog = () => {
    if (onOpenAiExam) {
      onOpenAiExam();
    } else {
      setIsAiExamOpen(true);
    }
  };

  const topMistakes = selectTopInjectedMistakes(mistakes, activeProfile.code, 2);

  const partnerCorrectionLabel =
    settings.correctionIntensity === 'gentle'
      ? 'Nhẹ'
      : settings.correctionIntensity === 'strict'
        ? 'Gắt'
        : 'Cân bằng';
  const partnerPaceLabel =
    settings.aiPaceStyle === 'slow_clear'
      ? 'Chậm rõ'
      : settings.aiPaceStyle === 'fast_challenging'
        ? 'Nhanh'
        : 'Tự nhiên';
  const partnerMoodLabel =
    settings.personaMood === 'busy'
      ? 'Bận rộn'
      : settings.personaMood === 'skeptical'
        ? 'Khó tính'
        : 'Thân thiện';
  const partnerVoiceLabel =
    settings.voiceByLanguage?.[activeProfile.code] || activeProfile.defaultVoiceName || 'Aoede';

  const isGradingInBackground = sessionState === 'Evaluating';

  const handleStartNow = () => {
    if (isGradingInBackground) {
      // The store refuses and explains via toast; stay on Home so the grade keeps running.
      void startSession();
      return;
    }
    if (!canStart) {
      return;
    }
    // Must invoke startSession synchronously inside click handler to preserve iOS Safari audio gesture.
    void startSession();
    setActiveScreen('stage');
  };

  const handleWarmup = () => {
    if (isSessionLocked || !hasActiveKey) {
      return;
    }
    if (activeCatalogSituation) {
      void hydrateCatalogWarmup(activeCatalogSituation);
    }
    enterWarmup();
    setActiveScreen('warmup');
  };

  const trackLabel = (track: TrackId): string => {
    switch (track) {
      case 'beginner':
        return t('components.quickSetupBar.tracks.beginner');
      case 'everyday':
        return t('components.quickSetupBar.tracks.everyday');
      case 'workplace':
        return t('components.quickSetupBar.tracks.workplace');
      case 'exam':
        return t('components.quickSetupBar.tracks.exam');
      case 'byo':
        return t('components.quickSetupBar.tracks.byo');
    }
  };

  return (
    <section
      aria-label={t('components.quickSetupBar.title')}
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-4 [box-shadow:var(--shadow-card)]"
    >
      {!isSecureContext && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-[var(--state-recording)]/50 bg-[var(--tint-rec-bg)] p-3.5 text-sm text-[var(--state-recording)]"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <p className="font-medium">{t('components.quickSetupBar.insecureContextBanner')}</p>
        </div>
      )}

      {!hasActiveKey && (
        <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--accent-text)]/30 bg-gradient-to-r from-[var(--tint-brand-bg)]/60 via-[var(--bg-elevated)] to-[var(--bg-surface)] p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
              <KeyRound
                className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]"
                aria-hidden="true"
              />
              <span>Bắt đầu nói trong 60 giây</span>
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
              <span className="font-semibold text-[var(--text-primary)]">
                1. Kết nối Gemini Key
              </span>
              {' → '}
              <span>2. Kiểm tra trình độ</span>
              {' → '}
              <span>3. Nói 60s đầu tiên</span>
            </p>
          </div>
          <button
            type="button"
            data-testid="empty-key-vault-cta"
            onClick={onOpenKeyVault}
            className="lingo-press lingo-focusable min-h-11 shrink-0 rounded-xl border border-transparent bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)]"
          >
            {t('components.quickSetupBar.openKeyVault')}
          </button>
        </div>
      )}

      {byoFallbackNotice && (
        <div
          role="status"
          data-testid="quicksetup-byo-fallback"
          className="flex items-start justify-between gap-2.5 rounded-xl border border-[var(--state-waiting)]/50 bg-[var(--tint-wait-bg)] p-3 text-xs text-[var(--state-waiting)]"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">{t('components.quickSetupBar.byoFallbackBanner')}</p>
              <p>{formatUiError(byoFallbackNotice)}</p>
            </div>
          </div>
          <button
            type="button"
            aria-label={t('components.quickSetupBar.dismissBanner')}
            onClick={() => clearByoFallbackNotice()}
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg p-1.5 hover:bg-[var(--bg-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {hasEmptyByo && (
        <div
          data-testid="empty-byo-notice"
          className="flex flex-col gap-2.5 rounded-xl border border-[var(--state-ai-speaking)]/40 bg-[var(--tint-ai-bg)]/55 p-3 text-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <span className="text-[var(--text-primary)]">
            {t('components.quickSetupBar.noScenarioOption')}
          </span>
          <button
            type="button"
            data-testid="quicksetup-byo-empty-cta"
            disabled={isSessionLocked}
            onClick={openByoDialog}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-elevated)] disabled:opacity-50 sm:w-auto"
          >
            <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('components.quickSetupBar.byoEmptyCta')}</span>
          </button>
        </div>
      )}

      {isInvalidCombo && (
        <div
          data-testid="invalid-combo-notice"
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--state-waiting)]/50 bg-[var(--tint-wait-bg)] p-3 text-sm text-[var(--state-waiting)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('components.quickSetupBar.invalidComboNotice')}</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            {t('components.quickSetupBar.languageLabel')}
          </span>
          <SelectField
            aria-label={t('components.quickSetupBar.languageLabel')}
            value={settings.preferredLanguage}
            disabled={isSessionLocked}
            onChange={(e) => {
              void selectSetupAxis({ language: e.target.value as LanguageCode });
            }}
          >
            {profiles.map((profile) => (
              <option key={profile.code} value={profile.code}>
                {profile.code.toUpperCase()} — {profile.nameVi}
              </option>
            ))}
          </SelectField>
        </label>

        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            {t('components.quickSetupBar.trackLabel')}
          </span>
          <SelectField
            aria-label={t('components.quickSetupBar.trackLabel')}
            value={settings.preferredTrack}
            disabled={isSessionLocked}
            onChange={(e) => {
              void selectSetupAxis({ track: e.target.value as TrackId });
            }}
          >
            {availableTracks.map((tr) => {
              const isDisabledTrack = tr === 'exam' && examsForLanguage.length === 0;
              return (
                <option key={tr} value={tr} disabled={isDisabledTrack}>
                  {trackLabel(tr)}
                </option>
              );
            })}
          </SelectField>
        </label>

        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            {t('components.quickSetupBar.bandLabel')}
          </span>
          <SelectField
            aria-label={t('components.quickSetupBar.bandLabel')}
            value={settings.preferredBand}
            disabled={isSessionLocked}
            onChange={(e) => {
              void selectSetupAxis({ band: e.target.value });
            }}
          >
            {bandOptionsToRender.map((band) => (
              <option key={band} value={band} disabled={!allowedBands.includes(band)}>
                {band}
              </option>
            ))}
          </SelectField>
        </label>

        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            {t('components.quickSetupBar.modeLabel')}
          </span>
          <SelectField
            aria-label={t('components.quickSetupBar.modeLabel')}
            value={isExamTrack ? 'exam_sim' : selectedMode}
            disabled={isSessionLocked || isExamTrack}
            optionDescriptions={isExamTrack ? undefined : MODE_OPTION_DESCRIPTIONS}
            onChange={(e) => {
              void selectSetupAxis({ mode: e.target.value as M1PracticeMode });
            }}
          >
            {isExamTrack ? (
              <option value="exam_sim">{t('components.quickSetupBar.modes.exam_sim')}</option>
            ) : (
              <>
                {(
                  [
                    'roleplay',
                    'coach',
                    'shadowing',
                    'diary',
                    'drill_432',
                    'debate',
                    'interpret',
                    'reflex',
                    'pronunciation',
                    'retell',
                  ] as const
                ).map((modeId) => (
                  <option key={modeId} value={modeId}>
                    {formatTrainingModeLabel(modeId)}
                  </option>
                ))}
              </>
            )}
          </SelectField>
        </label>
      </div>

      {!isExamTrack && selectedMode === 'debate' && (
        <div className="lingo-panel-in">
          <Suspense fallback={null}>
            <DebateSetupBar disabled={isSessionLocked} />
          </Suspense>
        </div>
      )}

      <div className="grid grid-cols-1 items-end gap-3 lg:grid-cols-[1fr_auto]">
        <div className="min-w-0">
          {isExamTrack ? (
            <div className="flex flex-col gap-2.5">
              {examsForLanguage.length > 0 && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1.5 text-sm">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      {t('components.quickSetupBar.examVariantLabel')}
                    </span>
                    <SelectField
                      aria-label={t('components.quickSetupBar.examVariantLabel')}
                      value={selectedExam?.id ?? selectedExamId}
                      disabled={isSessionLocked}
                      onChange={(e) => {
                        void selectSetupAxis({ examId: e.target.value });
                      }}
                    >
                      {examsForLanguage.map((exam) => (
                        <option key={exam.id} value={exam.id}>
                          {exam.titleVi}
                        </option>
                      ))}
                    </SelectField>
                  </label>

                  {examPartSelector && (
                    <label className="flex flex-col gap-1.5 text-sm">
                      <span className="text-xs font-medium text-[var(--text-secondary)]">
                        {examPartSelector.label}
                      </span>
                      <SelectField
                        aria-label={examPartSelector.label}
                        value={
                          examPartSelector.options.some((opt) => opt.value === examPartFilter)
                            ? examPartFilter
                            : 'all'
                        }
                        disabled={isSessionLocked}
                        onChange={(e) => {
                          void selectSetupAxis({ examPartFilter: e.target.value });
                        }}
                      >
                        {examPartSelector.options.map((part) => (
                          <option key={part.value} value={part.value}>
                            {part.label}
                          </option>
                        ))}
                      </SelectField>
                    </label>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="open-ai-exam-btn"
                  disabled={isSessionLocked}
                  onClick={openAiExamDialog}
                  className="lingo-press lingo-focusable min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-chip)] bg-[var(--tint-ai-bg)]/60 px-3.5 py-2 text-xs font-semibold text-[var(--state-ai-speaking)] hover:bg-[var(--tint-ai-bg)] disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>AI Sinh Đề Mới</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="quicksetup-scenario-select"
                  className="text-xs font-medium text-[var(--text-secondary)]"
                >
                  {t('components.quickSetupBar.scenarioLabel')}
                </label>
                {!isByoTrack && allLangCatalogSituations.length > 0 && (
                  <button
                    type="button"
                    data-testid="jump-to-catalog-btn"
                    onClick={() => {
                      const prefersReduced =
                        typeof window !== 'undefined' &&
                        typeof window.matchMedia === 'function' &&
                        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                      document.getElementById('catalog-browser')?.scrollIntoView({
                        behavior: prefersReduced ? 'auto' : 'smooth',
                        block: 'start',
                      });
                    }}
                    className="lingo-focusable rounded px-1 py-0.5 text-xs font-medium text-[var(--accent-text)] underline-offset-2 hover:underline"
                  >
                    Kho {allLangCatalogSituations.length} tình huống ({firstLevelLabel}–
                    {lastLevelLabel}) ↓
                  </button>
                )}
              </div>
              <SelectField
                id="quicksetup-scenario-select"
                aria-label={t('components.quickSetupBar.scenarioLabel')}
                value={activeCatalogSituation?.id ?? activeScenario?.id ?? ''}
                disabled={
                  isSessionLocked ||
                  (scenarioList.length === 0 &&
                    !activeCatalogSituation &&
                    levelCatalogSituations.length === 0)
                }
                onChange={(e) => {
                  const nextId = e.target.value;
                  if (!isByoTrack && nextId && catalogIdSet.has(nextId)) {
                    void selectCatalogSituation(nextId, null);
                    return;
                  }
                  void selectSetupAxis({ scenarioId: nextId || null });
                }}
              >
                {scenarioList.length === 0 &&
                !activeCatalogSituation &&
                levelCatalogSituations.length === 0 ? (
                  <option value="">{t('components.quickSetupBar.noScenarioOption')}</option>
                ) : (
                  <>
                    {activeCatalogSituation &&
                      !scenarioList.some((sc) => sc.id === activeCatalogSituation.id) &&
                      !levelCatalogIdSet.has(activeCatalogSituation.id) && (
                        <option value={activeCatalogSituation.id}>
                          #{String(activeCatalogSituation.num).padStart(3, '0')}{' '}
                          {formatScenarioOptionTitle(
                            isRubyAstActive
                              ? stripJaRubyAnnotations(activeCatalogSituation.titleVi)
                              : activeCatalogSituation.titleVi,
                            formatCatalogLevelBadge(
                              activeCatalogSituation.language,
                              resolveSituationNativeLevel(activeCatalogSituation),
                            ),
                          )}
                        </option>
                      )}
                    {scenarioList.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {formatScenarioOptionTitle(
                          isRubyAstActive ? stripJaRubyAnnotations(sc.titleVi) : sc.titleVi,
                          `${sc.minBand}–${sc.maxBand}`,
                        )}
                      </option>
                    ))}
                    {!isByoTrack && levelCatalogSituations.length > 0 && (
                      <optgroup
                        label={`Kho Speaking cấp ${activeCatalogLevelLabel} (${levelCatalogSituations.length} tình huống)`}
                      >
                        {levelCatalogSituations.map((sit) => (
                          <option key={sit.id} value={sit.id}>
                            #{String(sit.num).padStart(3, '0')}{' '}
                            {formatScenarioOptionTitle(
                              isRubyAstActive ? stripJaRubyAnnotations(sit.titleVi) : sit.titleVi,
                              formatCatalogLevelBadge(
                                sit.language,
                                resolveSituationNativeLevel(sit),
                              ),
                            )}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </>
                )}
              </SelectField>
            </div>
          )}
        </div>

        {(() => {
          const showWarmupCta =
            !isExamTrack &&
            selectedMode !== 'interpret' &&
            (Boolean(activeCatalogSituation) ||
              (activeScenario !== null && activeScenario.warmupPhrases.length > 0));
          return (
            <div
              className={`grid w-full min-w-0 ${
                showWarmupCta ? 'grid-cols-2' : 'grid-cols-1'
              } gap-2 lg:flex lg:w-auto lg:items-center lg:gap-2.5`}
            >
              {showWarmupCta && (
                <button
                  type="button"
                  disabled={isSessionLocked || !hasActiveKey}
                  onClick={handleWarmup}
                  className="lingo-press lingo-focusable min-h-11 min-w-0 inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-2.5 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-recessed)] disabled:cursor-not-allowed disabled:opacity-50 lg:w-auto lg:flex-initial lg:gap-2 lg:px-4 lg:text-sm"
                >
                  <Zap
                    className="h-4 w-4 shrink-0 text-[var(--state-waiting)]"
                    aria-hidden="true"
                  />
                  <span>{t('components.quickSetupBar.warmupCta')}</span>
                </button>
              )}

              <button
                type="button"
                data-testid="start-session-btn"
                disabled={!canStart && !isGradingInBackground}
                aria-disabled={isGradingInBackground || undefined}
                onClick={handleStartNow}
                className="lingo-press lingo-focusable aria-disabled:cursor-not-allowed aria-disabled:border-[var(--border-subtle)] aria-disabled:bg-[var(--bg-elevated)] aria-disabled:text-[var(--text-secondary)] aria-disabled:shadow-none min-h-11 min-w-0 inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-transparent bg-[var(--accent-solid-bg)] px-3 py-2.5 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] disabled:cursor-not-allowed disabled:border-[var(--border-subtle)] disabled:bg-[var(--bg-elevated)] disabled:text-[var(--text-secondary)] disabled:shadow-none lg:w-auto lg:flex-initial lg:gap-2 lg:px-5 lg:text-sm"
              >
                <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {isGradingInBackground
                    ? t('uxDebrief.blockedWhileGrading.startLabel')
                    : t('components.quickSetupBar.startSession')}
                </span>
              </button>
            </div>
          );
        })()}
      </div>

      {!isExamTrack &&
        ((isRubyAstActive && (activeCatalogSituation || activeScenario)) ||
          (activeCatalogSituation && selectedSituationTwistIndex !== null)) && (
          <div className="flex flex-wrap items-center gap-2">
            {isRubyAstActive && (activeCatalogSituation || activeScenario) && (
              <span
                lang={activeProfile.code}
                className="text-xs font-medium text-[var(--text-primary)]"
              >
                <RubyText text={activeCatalogSituation?.titleVi ?? activeScenario!.titleVi} />
              </span>
            )}
            {activeCatalogSituation && selectedSituationTwistIndex !== null && (
              <span
                data-testid="quicksetup-twist-badge"
                className="lingo-twist-enter inline-flex w-fit items-center gap-1 rounded-lg border border-[var(--state-waiting)]/40 bg-[var(--tint-wait-bg)] px-2.5 py-1 text-xs font-medium text-[var(--state-waiting)]"
              >
                Twist: {activeCatalogSituation.twists[selectedSituationTwistIndex]}
              </span>
            )}
          </div>
        )}

      <div className="flex flex-col">
        <button
          type="button"
          data-testid="toggle-speaking-partner-btn"
          aria-expanded={isPartnerOpen}
          disabled={isSessionLocked}
          onClick={() => setIsPartnerOpen((prev) => !prev)}
          className="lingo-press lingo-focusable min-h-11 flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-recessed)] px-3.5 py-2 text-left text-xs hover:bg-[var(--bg-elevated)] disabled:opacity-60"
        >
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--state-ai-speaking)]">
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Bạn đối thoại AI:</span>
            </span>
            <span className="truncate text-[var(--text-secondary)]">
              Sửa {partnerCorrectionLabel} · {partnerPaceLabel} · {partnerMoodLabel} · Giọng{' '}
              <strong className="font-medium text-[var(--text-primary)]">
                {partnerVoiceLabel}
              </strong>
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[var(--accent-text)]">
            <span>{isPartnerOpen ? 'Thu gọn' : 'Tùy chỉnh'}</span>
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-200 ${isPartnerOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </span>
        </button>

        <div
          className={`lingo-collapse ${isPartnerOpen ? 'mt-2.5' : ''}`}
          data-open={isPartnerOpen ? 'true' : 'false'}
        >
          <div className="lingo-collapse-inner">
            {isPartnerOpen && (
              <SpeakingPartnerBar
                activeLanguage={activeProfile.code}
                defaultVoiceName={activeProfile.defaultVoiceName}
                disabled={isSessionLocked}
              />
            )}
          </div>
        </div>
      </div>

      {topMistakes.length > 0 && (
        <div
          data-testid="mistake-bank-preview"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-recessed)] p-3.5"
        >
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--state-waiting)]">
            {t('components.quickSetupBar.mistakeBankTitle', { count: topMistakes.length })}
          </p>
          <ul className="flex flex-col gap-2 text-sm">
            {topMistakes.map((mistake) => {
              const mistakeRuby = isRubyAstLanguage(languageRegistry, mistake.language);
              return (
                <li
                  key={mistake.id}
                  className="flex flex-wrap items-baseline justify-between gap-2"
                >
                  <div>
                    <span
                      lang={mistake.language}
                      className="font-medium text-[var(--text-primary)]"
                    >
                      {mistakeRuby ? (
                        <RubyText text={mistake.patternSummary} />
                      ) : (
                        mistake.patternSummary
                      )}
                    </span>
                    {mistake.correctedUtterance && (
                      <span
                        lang={mistake.language}
                        className="ms-2 text-xs text-[var(--state-success)]"
                      >
                        →{' '}
                        {mistakeRuby ? (
                          <RubyText text={mistake.correctedUtterance} />
                        ) : (
                          mistake.correctedUtterance
                        )}
                      </span>
                    )}
                  </div>
                  <span className="tabular-nums text-xs text-[var(--text-secondary)]">
                    {t('components.quickSetupBar.mistakeOccurrences', {
                      count: mistake.occurrences,
                    })}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="flex flex-col gap-2.5 border-t border-[var(--border-subtle)] pt-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:w-auto lg:items-center">
          <button
            type="button"
            disabled={isSessionLocked}
            onClick={openPlacementDialog}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-recessed)] disabled:opacity-50 lg:w-auto"
          >
            <Compass className="h-3.5 w-3.5 text-[var(--state-ai-speaking)]" aria-hidden="true" />
            <span>{t('components.quickSetupBar.placementCta')}</span>
          </button>

          <button
            type="button"
            disabled={isSessionLocked}
            onClick={openByoDialog}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-recessed)] disabled:opacity-50 lg:w-auto"
          >
            <FilePlus2 className="h-3.5 w-3.5 text-[var(--state-success)]" aria-hidden="true" />
            <span>{t('components.quickSetupBar.byoCta')}</span>
          </button>
        </div>

        <p className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
          <Headphones className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('components.quickSetupBar.headphoneTip')}</span>
        </p>
      </div>

      {(!onOpenByo || !onOpenPlacement || !onOpenAiExam) && (
        <Suspense fallback={null}>
          {!onOpenByo && isByoOpen && (
            <ByoContentModal isOpen={isByoOpen} onClose={() => setIsByoOpen(false)} />
          )}
          {!onOpenPlacement && isPlacementOpen && (
            <QuickPlacementModal
              isOpen={isPlacementOpen}
              onClose={() => setIsPlacementOpen(false)}
            />
          )}
          {!onOpenAiExam && isAiExamOpen && (
            <AiExamGeneratorModal isOpen={isAiExamOpen} onClose={() => setIsAiExamOpen(false)} />
          )}
        </Suspense>
      )}
    </section>
  );
}
