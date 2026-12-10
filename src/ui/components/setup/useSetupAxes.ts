import {
  getAllowedBandsForTrack,
  type LanguageRegistry,
} from '../../../core/languages/LanguageRegistry';
import { BUILTIN_LANGUAGE_CODES } from '../../../core/storage/constants';
import type {
  AppSettings,
  CatalogSituation,
  ExamPack,
  LanguageCode,
  PackManifest,
  ScenarioPack,
  TrackId,
} from '../../../core/storage/types';
import {
  selectAiCatalogSituations,
  selectAllExamsForLanguage,
  selectByoScenarios,
  useAppStore,
  type M1PracticeMode,
  type MergedExamEntry,
} from '../../../state/appStore';

export const ALL_TRACKS: ReadonlyArray<TrackId> = [
  'beginner',
  'everyday',
  'workplace',
  'exam',
  'byo',
];

export const SETUP_MODES: ReadonlyArray<Exclude<M1PracticeMode, 'exam_sim'>> = [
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
];

/** Why the current axes cannot start a session (drives the "fix it" sheet, `UX-NAV-19`). */
export type InvalidReason = 'exam_no_pack' | 'no_scenarios' | 'band' | 'empty_byo';

/** Values the setup sheet edits as a draft; nothing reaches the store until "Áp dụng". */
export interface SetupDraft {
  language: LanguageCode;
  track: TrackId;
  band: string;
  mode: M1PracticeMode;
  examId: string;
  examPartFilter: string;
}

export interface SetupContext {
  registry: LanguageRegistry;
  manifest: PackManifest | null;
  settings: AppSettings;
}

export interface DraftOptions {
  tracks: TrackId[];
  exams: MergedExamEntry[];
  bands: string[];
  examType: ExamPack['examType'] | undefined;
}

function profileFor(registry: LanguageRegistry, language: LanguageCode) {
  return (
    registry.listProfiles().find((p) => p.code === language) ??
    registry.listProfiles()[0] ??
    registry.requireProfile('en')
  );
}

/** Options (tracks, exams, bands) that are valid for a draft; `reconcileDraft` keeps the draft inside them. */
export function getDraftOptions(draft: SetupDraft, ctx: SetupContext): DraftOptions {
  const profile = profileFor(ctx.registry, draft.language);
  const exams = selectAllExamsForLanguage(ctx.manifest, ctx.settings, profile.code);
  const tracks = ALL_TRACKS.filter((tr) => tr === 'byo' || profile.availableTracks.includes(tr));
  const exam = exams.find((item) => item.id === draft.examId) ?? exams[0];
  const examType = draft.track === 'exam' ? exam?.examType : undefined;
  return {
    tracks,
    exams,
    bands: getAllowedBandsForTrack(profile, draft.track, examType),
    examType,
  };
}

/** Applies `patch` to `draft`, then repairs track, exam, band and mode so the draft stays startable. */
export function reconcileDraft(
  draft: SetupDraft,
  patch: Partial<SetupDraft>,
  ctx: SetupContext,
): SetupDraft {
  const next: SetupDraft = { ...draft, ...patch };
  if (patch.language !== undefined && patch.language !== draft.language) {
    next.examId = '';
    next.examPartFilter = 'all';
  }
  if (patch.examId !== undefined && patch.examId !== draft.examId) {
    next.examPartFilter = 'all';
  }
  const options = getDraftOptions(next, ctx);
  const examTrackUsable = options.exams.length > 0;
  if (!options.tracks.includes(next.track) || (next.track === 'exam' && !examTrackUsable)) {
    next.track = options.tracks.find((tr) => tr !== 'exam') ?? 'everyday';
  }
  const exam = options.exams.find((item) => item.id === next.examId) ?? options.exams[0];
  next.examId = exam?.id ?? '';
  const bands = getDraftOptions(next, ctx).bands;
  if (!bands.includes(next.band) && bands.length > 0) {
    next.band = bands[0]!;
  }
  if (next.track === 'exam') {
    next.mode = 'exam_sim';
  } else if (next.mode === 'exam_sim') {
    next.mode = 'roleplay';
  }
  return next;
}

export interface SetupAxesView {
  language: LanguageCode;
  track: TrackId;
  band: string;
  mode: M1PracticeMode;
  isExamTrack: boolean;
  isByoTrack: boolean;
  hasActiveKey: boolean;
  isSecureContext: boolean;
  invalidReason: InvalidReason | null;
  activeCatalogSituation: CatalogSituation | null;
  activeScenario: ScenarioPack | null;
  selectedExam: MergedExamEntry | null;
}

/**
 * Derived view of the axes currently stored (language / track / band / mode and the lesson they
 * resolve to). Same rules the Home start bar used (`BR-24`, empty BYO, invalid combos), shared by
 * the hero and the setup sheet.
 */
export function useSetupAxes(): SetupAxesView {
  const settings = useAppStore((s) => s.settings);
  const registry = useAppStore((s) => s.languageRegistry);
  const manifest = useAppStore((s) => s.manifest);
  const scenariosByKey = useAppStore((s) => s.scenariosByKey);
  const customScenarios = useAppStore((s) => s.customScenarios);
  const catalogsByLanguage = useAppStore((s) => s.catalogsByLanguage);
  const selectedScenarioId = useAppStore((s) => s.selectedScenarioId);
  const selectedExamId = useAppStore((s) => s.selectedExamId);
  const selectedMode = useAppStore((s) => s.selectedMode);
  const apiKeys = useAppStore((s) => s.apiKeys);
  const activeKeyId = useAppStore((s) => s.activeKeyId);
  const isSecureContext = useAppStore((s) => s.isSecureContext);
  // Re-evaluate when custom languages change (the registry object itself is stable).
  const customLanguageCount = useAppStore((s) => s.customLanguageProfiles.length);
  void customLanguageCount;

  const profile = profileFor(registry, settings.preferredLanguage);
  const track = settings.preferredTrack;
  const isExamTrack = track === 'exam';
  const isByoTrack = track === 'byo';
  const axisKey = `${profile.code}:${track}`;
  const scenarioList = isByoTrack
    ? selectByoScenarios(customScenarios, profile.code).map((item) => item.pack)
    : (scenariosByKey[axisKey] ?? []);
  const activeScenario =
    scenarioList.find((item) => item.id === selectedScenarioId) ?? scenarioList[0] ?? null;

  let activeCatalogSituation: CatalogSituation | null = null;
  if (!isExamTrack && !isByoTrack && selectedScenarioId) {
    const pool = [
      ...selectAiCatalogSituations(customScenarios, profile.code),
      ...(catalogsByLanguage[profile.code] ?? []),
    ];
    activeCatalogSituation = pool.find((sit) => sit.id === selectedScenarioId) ?? null;
  }

  const exams = selectAllExamsForLanguage(manifest, settings, profile.code);
  const selectedExam = exams.find((exam) => exam.id === selectedExamId) ?? exams[0] ?? null;
  const allowedBands = getAllowedBandsForTrack(
    profile,
    track,
    isExamTrack ? selectedExam?.examType : undefined,
  );
  const hasManifestScenariosForAxis = (manifest?.scenarios ?? []).some(
    (entry) => entry.language === profile.code && entry.track === track,
  );
  const hasLoadedScenariosKey = Object.prototype.hasOwnProperty.call(scenariosByKey, axisKey);
  const hasEmptyByo = isByoTrack && scenarioList.length === 0;
  const hasNoScenarios =
    BUILTIN_LANGUAGE_CODES.has(profile.code.toLowerCase()) &&
    !isExamTrack &&
    !isByoTrack &&
    scenarioList.length === 0 &&
    !activeCatalogSituation &&
    (track === 'beginner' ||
      hasLoadedScenariosKey ||
      (manifest !== null && !hasManifestScenariosForAxis));

  let invalidReason: InvalidReason | null = null;
  if (isExamTrack && exams.length === 0) {
    invalidReason = 'exam_no_pack';
  } else if (hasNoScenarios) {
    invalidReason = 'no_scenarios';
  } else if (!allowedBands.includes(settings.preferredBand)) {
    invalidReason = 'band';
  } else if (hasEmptyByo) {
    invalidReason = 'empty_byo';
  }

  return {
    language: profile.code,
    track,
    band: settings.preferredBand,
    mode: isExamTrack ? 'exam_sim' : selectedMode,
    isExamTrack,
    isByoTrack,
    hasActiveKey: apiKeys.some((item) => item.id === activeKeyId || item.isActive),
    isSecureContext,
    invalidReason,
    activeCatalogSituation,
    activeScenario,
    selectedExam,
  };
}
