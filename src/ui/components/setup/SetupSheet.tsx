import { Sparkles } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import '../../../locales/lazy/home';
import type { AppSettings, ExamStrictness } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore, type SetupAxisPatch } from '../../../state/appStore';
import { formatUiError } from '../../utils/formatUiError';
import { isScaffoldBand } from '../transcript/scaffoldBand';
import { Button } from '../ui/Button';
import { InlineAlert } from '../ui/InlineAlert';
import { SegmentedControl } from '../ui/SegmentedControl';
import { SelectField } from '../ui/SelectField';
import { Sheet } from '../ui/Sheet';
import { ExamPartPicker } from './ExamPartPicker';
import { LanguageTrackBandPicker } from './LanguageTrackBandPicker';
import { PartnerSummary } from './PartnerSummary';
import {
  getDraftOptions,
  reconcileDraft,
  useSetupAxes,
  type SetupContext,
  type SetupDraft,
} from './useSetupAxes';

/** Default transcript level (`TranscriptPane`): 3 shows the Vietnamese translation, 1 text only. */
const SCAFFOLD_TRANSCRIPT_LEVEL = 3;
const FOLDED_TRANSCRIPT_LEVEL = 1;

const DebateSetupBar = lazy(() => import('../m3/DebateSetupBar'));

export interface SetupSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Opens the Explore tab so the learner can pick another lesson (`UX-NAV-36`). */
  onChangeLesson: () => void;
  onOpenAiExam: () => void;
  /** Runs after "Áp dụng" succeeded (Home then shows the stored setup as the hero lesson). */
  onApplied?: () => void;
}

/**
 * "Tùy chỉnh buổi nói" bottom sheet (`UX-NAV-17`, `UX-NAV-25` lite, `UX-MODE-06`): the four setup
 * axes, exam part and strictness, debate setup and partner summary. Edits live in a local draft;
 * only "Áp dụng" writes them through `selectSetupAxis` (one call), "Hủy" changes nothing.
 */
export function SetupSheet({
  isOpen,
  onClose,
  onChangeLesson,
  onOpenAiExam,
  onApplied,
}: SetupSheetProps) {
  const settings = useAppStore((s) => s.settings);
  const registry = useAppStore((s) => s.languageRegistry);
  const manifest = useAppStore((s) => s.manifest);
  const selectedExamId = useAppStore((s) => s.selectedExamId);
  const examPartFilter = useAppStore((s) => s.examPartFilter);
  const selectedMode = useAppStore((s) => s.selectedMode);
  const selectSetupAxis = useAppStore((s) => s.selectSetupAxis);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const view = useSetupAxes();

  const ctx: SetupContext = useMemo(
    () => ({ registry, manifest, settings }),
    [registry, manifest, settings],
  );
  const [draft, setDraft] = useState<SetupDraft>(() =>
    reconcileDraft(
      {
        language: settings.preferredLanguage,
        track: settings.preferredTrack,
        band: settings.preferredBand,
        mode: selectedMode,
        examId: selectedExamId,
        examPartFilter,
      },
      {},
      ctx,
    ),
  );
  const [strictness, setStrictness] = useState<ExamStrictness>(
    settings.examStrictnessDefault ?? 'practice',
  );
  // The debate motion/stance edit the store directly; "Hủy" (or closing) must give them back, so the
  // sheet behaves like one draft (`UX-NAV-25`).
  const debateAtOpenRef = useRef(useAppStore.getState().debateDraft);
  const appliedRef = useRef(false);
  useEffect(() => {
    const atOpen = debateAtOpenRef.current;
    return () => {
      if (!appliedRef.current) {
        useAppStore.getState().setDebateDraft(atOpen);
      }
    };
  }, []);
  // The band the learner picked in the target-level select (`WP-1.5c`): only that edit lets a `self`
  // journey anchor follow; a band the draft reconciled from a language/track change does not.
  const pickedBandRef = useRef<string | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  const options = getDraftOptions(draft, ctx);
  const profiles = registry.listProfiles();
  const draftProfile = profiles.find((p) => p.code === draft.language) ?? profiles[0];
  const isExamTrack = draft.track === 'exam';
  const lessonTitle =
    view.activeCatalogSituation?.titleVi ??
    view.activeScenario?.titleVi ??
    view.selectedExam?.titleVi ??
    null;

  const handleApply = async () => {
    if (isApplying) {
      return;
    }
    setApplyError(null);
    setIsApplying(true);
    try {
      const patch: SetupAxisPatch = {
        language: draft.language,
        track: draft.track,
        band: draft.band,
        ...(pickedBandRef.current !== null && pickedBandRef.current === draft.band
          ? { bandEditedByUser: true as const }
          : {}),
        ...(isExamTrack
          ? { examId: draft.examId, examPartFilter: draft.examPartFilter }
          : { mode: draft.mode }),
      };
      await selectSetupAxis(patch);
      const settingsPatch: Partial<AppSettings> = {};
      if (isExamTrack && strictness !== (settings.examStrictnessDefault ?? 'practice')) {
        settingsPatch.examStrictnessDefault = strictness;
      }
      // `UX-BM-12`: crossing the A2/B1 line moves the default transcript scaffold with it.
      const wasScaffold = isScaffoldBand(settings.preferredLanguage, settings.preferredBand);
      const isScaffold = isScaffoldBand(draft.language, draft.band);
      if (wasScaffold !== isScaffold) {
        settingsPatch.transcriptLevel = isScaffold
          ? SCAFFOLD_TRANSCRIPT_LEVEL
          : FOLDED_TRANSCRIPT_LEVEL;
      }
      if (Object.keys(settingsPatch).length > 0) {
        await updateSettings(settingsPatch);
      }
      appliedRef.current = true;
      onApplied?.();
      onClose();
    } catch (err) {
      setApplyError(formatUiError(err));
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      dialogTestId="setup-sheet"
      title={t('uxHome.setup.title')}
      subtitle={t('uxHome.setup.subtitle')}
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          <Button variant="secondary" data-testid="setup-cancel-btn" onClick={onClose}>
            {t('uxHome.setup.cancel')}
          </Button>
          <Button
            variant="primary"
            data-testid="setup-apply-btn"
            loading={isApplying}
            onClick={() => {
              void handleApply();
            }}
          >
            {t('uxHome.setup.apply')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {!isExamTrack && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-recessed)] px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                {t('uxHome.setup.currentLesson')}
              </p>
              <p data-testid="setup-current-lesson" className="truncate text-sm font-semibold">
                {lessonTitle ?? t('uxHome.setup.noLesson')}
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              data-testid="setup-change-lesson-btn"
              onClick={onChangeLesson}
            >
              {t('uxHome.hero.changeLesson')}
            </Button>
          </div>
        )}

        <LanguageTrackBandPicker
          draft={draft}
          options={options}
          profiles={profiles}
          onChange={(patch) => {
            if (patch.band !== undefined) {
              pickedBandRef.current = patch.band;
            }
            setDraft((prev) => reconcileDraft(prev, patch, ctx));
          }}
        />

        {isExamTrack && (
          <div className="flex flex-col gap-3">
            {options.exams.length > 0 && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    {t('components.quickSetupBar.examVariantLabel')}
                  </span>
                  <SelectField
                    aria-label={t('components.quickSetupBar.examVariantLabel')}
                    value={draft.examId}
                    onChange={(e) =>
                      setDraft((prev) => reconcileDraft(prev, { examId: e.target.value }, ctx))
                    }
                  >
                    {options.exams.map((exam) => (
                      <option key={exam.id} value={exam.id}>
                        {exam.titleVi}
                      </option>
                    ))}
                  </SelectField>
                </label>
                <ExamPartPicker
                  examType={options.examType}
                  value={draft.examPartFilter}
                  onChange={(value) => setDraft((prev) => ({ ...prev, examPartFilter: value }))}
                />
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <SegmentedControl
                ariaLabel={t('uxHome.setup.strictness.label')}
                semantics="radio"
                value={strictness}
                onChange={setStrictness}
                options={[
                  { value: 'practice', label: t('uxHome.setup.strictness.practice') },
                  { value: 'strict', label: t('uxHome.setup.strictness.strict') },
                ]}
              />
              <p className="text-xs text-[var(--text-secondary)]">
                {t('uxHome.setup.strictness.hint')}
              </p>
            </div>
            <div>
              <Button
                variant="secondary"
                size="sm"
                data-testid="open-ai-exam-btn"
                onClick={onOpenAiExam}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {t('uxHome.setup.aiExam')}
              </Button>
            </div>
          </div>
        )}

        {!isExamTrack && draft.mode === 'debate' && (
          <Suspense fallback={null}>
            <DebateSetupBar />
          </Suspense>
        )}

        {draftProfile && <PartnerSummary profile={draftProfile} />}

        {applyError && (
          <InlineAlert tone="danger">
            <p className="font-medium">{t('uxHome.setup.applyError')}</p>
            <p className="text-xs">{applyError}</p>
          </InlineAlert>
        )}
      </div>
    </Sheet>
  );
}

export default SetupSheet;
