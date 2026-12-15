import '../../../locales/lazy/components';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock,
  Compass,
  Flag,
  Gift,
  Loader2,
  Mountain,
  PartyPopper,
  Play,
  Rocket,
  Sprout,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import { InlineAlert } from '../ui/InlineAlert';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { modeFamilyOf } from '../../../core/scoring/modeFamily';
import type { StudyPathLesson, StudyPathPack } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { formatUiError } from '../../utils/formatUiError';
import { formatTrainingModeLabel } from '../../utils/languageHelpers';
import { SegmentedControl } from '../ui/SegmentedControl';
import { BongCelebrate } from '../mascot/BongCelebrate';
import { BongSleep } from '../mascot/BongSleep';
import { BongWave } from '../mascot/BongWave';

export interface StudyPathPanelProps {
  language?: string;
  onOpenKeyVault?: () => void;
}

const BUILTIN_PATH_LANGS = ['en', 'zh', 'ja', 'ko'] as const;

/**
 * Each stage borrows a mode-family colour pair for its header band (identification only; the
 * family `fg` on family `bg` pairs are checked in `contrast-pairs.json`).
 */
const STAGE_LOOKS: Array<{ band: string; fill: string; iconColor: string; icon: LucideIcon }> = [
  {
    band: 'bg-[var(--family-talk-bg)] text-[var(--family-talk-fg)]',
    fill: 'bg-[var(--family-talk-fg)]',
    iconColor: 'text-[var(--family-talk-fg)]',
    icon: Sprout,
  },
  {
    band: 'bg-[var(--family-sound-bg)] text-[var(--family-sound-fg)]',
    fill: 'bg-[var(--family-sound-fg)]',
    iconColor: 'text-[var(--family-sound-fg)]',
    icon: Mountain,
  },
  {
    band: 'bg-[var(--family-exam-bg)] text-[var(--family-exam-fg)]',
    fill: 'bg-[var(--family-exam-fg)]',
    iconColor: 'text-[var(--family-exam-fg)]',
    icon: Rocket,
  },
  {
    band: 'bg-[var(--family-reflex-bg)] text-[var(--family-reflex-fg)]',
    fill: 'bg-[var(--family-reflex-fg)]',
    iconColor: 'text-[var(--family-reflex-fg)]',
    icon: Flag,
  },
];

/**
 * Guided 15-lesson Study Path navigator & progress tracker (`FR-16`, `TC-49`).
 */
export function StudyPathPanel({ language: propLanguage, onOpenKeyVault }: StudyPathPanelProps) {
  const isSecureContext = useAppStore((s) => s.isSecureContext);
  const apiKeys = useAppStore((s) => s.apiKeys);
  const activeKeyId = useAppStore((s) => s.activeKeyId);
  const adapters = useAppStore((s) => s.adapters);
  const settings = useAppStore((s) => s.settings);
  const manifest = useAppStore((s) => s.manifest);
  const packLoader = useAppStore((s) => s.packLoader);
  const selectSetupAxis = useAppStore((s) => s.selectSetupAxis);
  const loadCatalogForLanguage = useAppStore((s) => s.loadCatalogForLanguage);
  const selectCatalogSituation = useAppStore((s) => s.selectCatalogSituation);
  const hydrateCatalogWarmup = useAppStore((s) => s.hydrateCatalogWarmup);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const setActiveStudyPathLesson = useAppStore((s) => s.setActiveStudyPathLesson);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const hasActiveKey = apiKeys.some((item) => item.id === activeKeyId || item.isActive);

  const initialLang = BUILTIN_PATH_LANGS.includes(
    (propLanguage ?? settings.preferredLanguage) as (typeof BUILTIN_PATH_LANGS)[number],
  )
    ? (propLanguage ?? settings.preferredLanguage)
    : 'en';
  const [selectedLang, setSelectedLang] = useState<string>(initialLang);
  // A cached pack renders on the first frame; otherwise start in the loading state, never in the
  // "no path" state that used to flash before the skeleton on every visit (`UX-PERF-06`).
  const [pack, setPack] = useState<StudyPathPack | null>(() => {
    const entry = manifest?.studyPaths?.find((item) => item.language === initialLang);
    return (entry && packLoader.peekStudyPathPack?.(entry.path)) || null;
  });
  const [isLoading, setIsLoading] = useState(() => pack === null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [expandedOverrides, setExpandedOverrides] = useState<Record<string, boolean>>({});

  const langOptions = useMemo(
    () => BUILTIN_PATH_LANGS.map((code) => ({ value: code, label: code.toUpperCase() })),
    [],
  );

  useEffect(() => {
    if (
      propLanguage &&
      BUILTIN_PATH_LANGS.includes(propLanguage as (typeof BUILTIN_PATH_LANGS)[number])
    ) {
      setSelectedLang(propLanguage);
    }
  }, [propLanguage]);

  useEffect(() => {
    let cancelled = false;
    const loadPack = async () => {
      setLoadError(null);
      const cachedEntry = manifest?.studyPaths?.find((item) => item.language === selectedLang);
      const cached = cachedEntry ? packLoader.peekStudyPathPack?.(cachedEntry.path) : undefined;
      if (cached) {
        setPack(cached);
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      try {
        const activeManifest = manifest ?? (await packLoader.loadManifest());
        const entry = activeManifest.studyPaths?.find((item) => item.language === selectedLang);
        if (!entry || !packLoader.loadStudyPathPack) {
          if (!cancelled) {
            setPack(null);
          }
          return;
        }
        const loaded = await packLoader.loadStudyPathPack(entry.path);
        if (!cancelled) {
          setPack(loaded);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(formatUiError(err));
          setPack(null);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };
    void loadPack();
    return () => {
      cancelled = true;
    };
  }, [manifest, packLoader, selectedLang]);

  const completedSet = useMemo(() => {
    const ids = settings.studyPathProgress?.[selectedLang]?.completedLessonIds ?? [];
    return new Set(ids);
  }, [settings.studyPathProgress, selectedLang]);

  const sortedLessons = useMemo(() => {
    if (!pack) {
      return [] as StudyPathLesson[];
    }
    return pack.lessons.slice().sort((a, b) => a.order - b.order);
  }, [pack]);

  const nextLessonId = useMemo(
    () => sortedLessons.find((lesson) => !completedSet.has(lesson.id))?.id ?? null,
    [sortedLessons, completedSet],
  );

  const milestoneGroups = useMemo(() => {
    const groups: Array<{
      stageIndex: number;
      title: string;
      startOrder: number;
      lessons: StudyPathLesson[];
      doneCount: number;
      containsNext: boolean;
    }> = [];
    for (let i = 0; i < sortedLessons.length; i += 5) {
      const slice = sortedLessons.slice(i, i + 5);
      if (slice.length === 0) {
        continue;
      }
      const firstOrder = slice[0]!.order;
      const lastOrder = slice[slice.length - 1]!.order;
      const stageIndex = Math.floor(i / 5) + 1;
      const doneCount = slice.filter((lesson) => completedSet.has(lesson.id)).length;
      const containsNext = slice.some((lesson) => lesson.id === nextLessonId);
      groups.push({
        stageIndex,
        title: t('components.studyPath.stage_title', {
          stage: stageIndex,
          first: firstOrder,
          last: lastOrder,
        }),
        startOrder: firstOrder,
        lessons: slice,
        doneCount,
        containsNext,
      });
    }
    return groups;
  }, [completedSet, nextLessonId, sortedLessons]);

  const completedCount = useMemo(() => {
    if (!pack) {
      return completedSet.size;
    }
    return pack.lessons.filter((lesson) => completedSet.has(lesson.id)).length;
  }, [completedSet, pack]);

  const totalCount = pack?.lessons.length ?? 15;
  const progressPct =
    totalCount > 0 ? Math.min(100, Math.round((completedCount / totalCount) * 100)) : 0;

  const handleToggleCompleted = async (lessonId: string) => {
    const currentMap = settings.studyPathProgress ?? {};
    const existingIds = currentMap[selectedLang]?.completedLessonIds ?? [];
    const nextIds = existingIds.includes(lessonId)
      ? existingIds.filter((id) => id !== lessonId)
      : [...existingIds, lessonId].sort();
    try {
      await updateSettings({
        studyPathProgress: {
          ...currentMap,
          [selectedLang]: {
            completedLessonIds: nextIds,
            updatedAt: Date.now(),
          },
        },
      });
    } catch (err) {
      setLoadError(formatUiError(err));
    }
  };

  const handleStartLesson = async (lesson: StudyPathLesson) => {
    const launchesDirectStage = Boolean(
      lesson.examId ||
      lesson.mode === 'exam_sim' ||
      lesson.mode === 'interpret' ||
      lesson.mode === 'placement',
    );
    if (launchesDirectStage && !hasActiveKey) {
      setLoadError(t('components.studyPath.error_no_key'));
      onOpenKeyVault?.();
      return;
    }
    if (launchesDirectStage && !isSecureContext) {
      setLoadError(t('components.quickSetupBar.insecureContextBanner'));
      return;
    }

    setLaunchingId(lesson.id);
    setLoadError(null);
    try {
      void adapters?.audio.initOnUserGesture().catch(() => undefined);
      const sessionState = useSessionStore.getState().sessionState;
      if (sessionState === 'Debrief' || sessionState === 'ErrorFallback') {
        useSessionStore.getState().resetToIdle();
      }
      setActiveStudyPathLesson(lesson.id);
      if (lesson.situationId) {
        let langCatalog = useAppStore.getState().catalogsByLanguage[selectedLang];
        if (!langCatalog) {
          langCatalog = await loadCatalogForLanguage(selectedLang);
        }
        await selectCatalogSituation(lesson.situationId);
        if (lesson.mode !== 'placement') {
          await selectSetupAxis({ mode: lesson.mode });
        }
        const matchedSituation = langCatalog?.find((item) => item.id === lesson.situationId);
        if (matchedSituation) {
          void hydrateCatalogWarmup(matchedSituation);
        }
      } else {
        await selectSetupAxis({
          language: selectedLang,
          track: lesson.track,
          band: lesson.targetBand,
          ...(lesson.mode !== 'placement' ? { mode: lesson.mode } : {}),
          ...(lesson.scenarioId ? { scenarioId: lesson.scenarioId } : {}),
          ...(lesson.examId ? { examId: lesson.examId } : {}),
        });
      }

      if (
        lesson.examId ||
        lesson.mode === 'exam_sim' ||
        lesson.mode === 'interpret' ||
        lesson.mode === 'placement'
      ) {
        void useSessionStore.getState().startSession({
          language: selectedLang,
          track: lesson.track,
          targetBand: lesson.targetBand,
          ...(lesson.mode !== 'placement' ? { mode: lesson.mode } : {}),
        });
        setActiveScreen('stage');
      } else {
        useSessionStore.getState().enterWarmup();
        setActiveScreen('warmup');
      }
    } catch (err) {
      setLoadError(formatUiError(err));
    } finally {
      setLaunchingId(null);
    }
  };

  const nextLesson = sortedLessons.find((lesson) => lesson.id === nextLessonId) ?? null;
  const minutesLeft = sortedLessons
    .filter((lesson) => !completedSet.has(lesson.id))
    .reduce((sum, lesson) => sum + lesson.estimatedMinutes, 0);
  const currentStage =
    milestoneGroups.find((group) => group.containsNext)?.stageIndex ?? milestoneGroups.length;
  const isPathComplete = pack !== null && completedCount >= totalCount && totalCount > 0;
  const ringRadius = 34;
  const ringLength = 2 * Math.PI * ringRadius;

  return (
    <section
      aria-label={t('components.studyPath.title')}
      data-testid="study-path-panel"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-secondary)]">
          <Compass className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          {t('components.studyPath.languageLabel')}
        </p>
        <SegmentedControl
          ariaLabel={t('components.studyPath.languageLabel')}
          scrollable
          size="sm"
          variant="accent"
          value={selectedLang}
          onChange={setSelectedLang}
          options={langOptions}
        />
      </div>

      {/* Journey hero: ink card, Bóng, progress ring and the one "keep going" action. */}
      <div className="ll-card ll-card--ink relative flex flex-col gap-4 overflow-hidden p-5 sm:p-6">
        <span
          aria-hidden="true"
          className="ll-blob -right-10 -top-12 h-40 w-40 bg-[var(--accent-solid-bg)] opacity-30"
        />
        <div className="relative flex items-center gap-4">
          <div
            role="progressbar"
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t('components.studyPath.progressText', {
              done: completedCount,
              total: totalCount,
            })}
            className="relative h-[88px] w-[88px] shrink-0"
          >
            <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90" aria-hidden="true">
              <circle
                cx="40"
                cy="40"
                r={ringRadius}
                fill="none"
                stroke="var(--on-ink)"
                strokeOpacity={0.18}
                strokeWidth={8}
              />
              <circle
                cx="40"
                cy="40"
                r={ringRadius}
                fill="none"
                stroke="var(--highlight)"
                strokeWidth={8}
                strokeLinecap="round"
                strokeDasharray={ringLength}
                strokeDashoffset={ringLength * (1 - progressPct / 100)}
                className="transition-[stroke-dashoffset] duration-[var(--dur-slow)] ease-out"
              />
            </svg>
            <span className="ll-display absolute inset-0 flex items-center justify-center text-xl tabular-nums text-[var(--on-ink)]">
              {progressPct}%
            </span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p className="text-xs font-bold uppercase tracking-wide text-[var(--highlight)]">
              {t('components.studyPath.heroEyebrow')}
            </p>
            <h2 className="text-xl leading-tight text-[var(--on-ink)] sm:text-2xl">
              {pack?.titleVi ?? t('components.studyPath.title')}
            </h2>
            <p className="text-sm font-semibold text-[var(--on-ink)]">
              {t('components.studyPath.progressText', {
                done: completedCount,
                total: totalCount,
              })}
            </p>
          </div>
          {pack &&
            (isPathComplete ? (
              <BongCelebrate size={84} className="max-sm:hidden shrink-0" />
            ) : (
              <BongWave size={84} className="lingo-float max-sm:hidden shrink-0" />
            ))}
        </div>

        {pack?.descriptionVi && (
          <p className="relative text-sm text-[var(--on-ink)]">{pack.descriptionVi}</p>
        )}

        {pack && (
          <div className="relative flex flex-wrap gap-2 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--on-ink)]/25 px-2.5 py-1 text-[var(--on-ink)]">
              <Flag className="h-3.5 w-3.5" aria-hidden="true" />
              {t('components.studyPath.stageCount', {
                current: currentStage,
                total: milestoneGroups.length,
              })}
            </span>
            {minutesLeft > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--on-ink)]/25 px-2.5 py-1 text-[var(--on-ink)]">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {t('components.studyPath.minutesLeft', { min: minutesLeft })}
              </span>
            )}
          </div>
        )}

        {pack && (
          <div
            data-testid="study-path-continue"
            className="relative flex flex-col gap-3 rounded-2xl border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-[var(--highlight)] p-4 text-[var(--ink)] sm:flex-row sm:items-center sm:justify-between"
          >
            {nextLesson ? (
              <>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="text-xs font-bold uppercase tracking-wide">
                    {t('components.studyPath.continueEyebrow')} ·{' '}
                    {t('components.studyPath.lessonOrder', { order: nextLesson.order })}
                  </p>
                  <p className="ll-display text-base leading-snug">{nextLesson.titleVi}</p>
                </div>
                <button
                  type="button"
                  data-testid="study-path-continue-btn"
                  disabled={launchingId !== null}
                  onClick={() => void handleStartLesson(nextLesson)}
                  className="lingo-press lingo-focusable inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--ink)] px-5 text-sm font-bold text-[var(--on-ink)] disabled:opacity-50"
                >
                  {launchingId === nextLesson.id ? (
                    <Loader2
                      className="h-4 w-4 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                  ) : (
                    <Play className="h-4 w-4" aria-hidden="true" />
                  )}
                  {t('components.studyPath.continueCta')}
                </button>
              </>
            ) : (
              <div className="flex items-center gap-3">
                <PartyPopper className="h-6 w-6 shrink-0" aria-hidden="true" />
                <div className="flex flex-col gap-0.5">
                  <p className="ll-display text-base">{t('components.studyPath.allDoneTitle')}</p>
                  <p className="text-sm">{t('components.studyPath.allDoneBody')}</p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {loadError && (
        <InlineAlert tone="danger" className="text-xs">
          {loadError}
        </InlineAlert>
      )}

      {isLoading ? (
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">{t('components.studyPath.loading')}</span>
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              aria-hidden="true"
              className="h-24 rounded-2xl border border-[var(--border-subtle)] lingo-shimmer"
            />
          ))}
        </div>
      ) : !pack ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-[var(--border-control-strong)] bg-[var(--bg-surface)] p-6 text-center">
          <BongSleep size={88} />
          <p className="text-sm text-[var(--text-secondary)]">
            {t('components.studyPath.unavailable')}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {milestoneGroups.map((group) => {
            const overrideKey = `${selectedLang}-${group.stageIndex}`;
            const defaultExpanded = group.containsNext || group.doneCount < group.lessons.length;
            const isExpanded = expandedOverrides[overrideKey] ?? defaultExpanded;
            const isStageComplete = group.doneCount === group.lessons.length;
            const stagePanelId = `study-stage-${selectedLang}-${group.stageIndex}`;
            const look = STAGE_LOOKS[(group.stageIndex - 1) % STAGE_LOOKS.length]!;
            const StageIcon = look.icon;
            const stagePct = Math.round((group.doneCount / group.lessons.length) * 100);

            return (
              <div
                key={group.title}
                data-testid={`study-stage-${group.stageIndex}`}
                className="lingo-rise overflow-hidden rounded-2xl border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-[var(--bg-surface)] [box-shadow:var(--shadow-sticker)]"
                style={{ '--i': group.stageIndex - 1 } as CSSProperties}
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  aria-controls={stagePanelId}
                  onClick={() =>
                    setExpandedOverrides((prev) => ({
                      ...prev,
                      [overrideKey]: !isExpanded,
                    }))
                  }
                  className={`lingo-focusable flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left ${look.band}`}
                >
                  <span
                    aria-hidden="true"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-[var(--bg-surface)]"
                  >
                    {isStageComplete ? (
                      <Trophy className={`h-5 w-5 ${look.iconColor}`} aria-hidden="true" />
                    ) : (
                      <StageIcon className={`h-5 w-5 ${look.iconColor}`} aria-hidden="true" />
                    )}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <h3 className="text-base leading-tight">{group.title}</h3>
                    <span
                      role="progressbar"
                      aria-label={t('components.studyPath.stageProgressLabel', {
                        stage: group.stageIndex,
                        done: group.doneCount,
                        total: group.lessons.length,
                      })}
                      aria-valuenow={stagePct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="block h-2 w-full max-w-56 overflow-hidden rounded-full bg-[var(--bg-surface)]"
                    >
                      <span
                        className={`block h-full rounded-full transition-[width] duration-[var(--dur-slow)] ${look.fill}`}
                        style={{ width: `${stagePct}%` }}
                      />
                    </span>
                  </span>
                  <span
                    className={`tabular-nums shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      isStageComplete
                        ? 'bg-[var(--state-success-solid)] text-[var(--on-success)]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                    }`}
                  >
                    {group.doneCount}/{group.lessons.length}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`h-5 w-5 shrink-0 transition-transform duration-200 ${
                      isExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <div className="lingo-collapse" data-open={isExpanded ? 'true' : 'false'}>
                  <div
                    id={stagePanelId}
                    inert={isExpanded ? undefined : true}
                    className="lingo-collapse-inner"
                  >
                    <div className="flex flex-col px-3 pb-4 pt-4 sm:px-5">
                      <ol start={group.startOrder} className="flex flex-col gap-3">
                        {group.lessons.map((lesson) => {
                          const isDone = completedSet.has(lesson.id);
                          const isNext = lesson.id === nextLessonId;
                          const isLaunching = launchingId === lesson.id;
                          const family = modeFamilyOf(lesson.mode);
                          return (
                            <li
                              key={lesson.id}
                              data-testid={`study-lesson-${lesson.id}`}
                              data-state={isDone ? 'done' : isNext ? 'current' : 'upcoming'}
                              aria-current={isNext ? 'step' : undefined}
                              className="relative grid grid-cols-[3rem_minmax(0,1fr)] gap-3"
                            >
                              <span
                                aria-hidden="true"
                                data-walked={isDone ? 'true' : 'false'}
                                className="ll-trail left-[calc(1.5rem-2px)] top-12 -bottom-4"
                              />
                              <span
                                aria-hidden="true"
                                className={`relative mt-1 flex h-12 w-12 items-center justify-center rounded-full text-lg ll-display ${
                                  isDone
                                    ? 'border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-[var(--state-success-solid)] text-[var(--on-success)]'
                                    : isNext
                                      ? 'lingo-node-pulse border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-[var(--highlight)] text-[var(--ink)] [box-shadow:var(--shadow-sticker)]'
                                      : 'border-2 border-dashed border-[var(--border-control-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                                }`}
                              >
                                {isDone ? (
                                  <Check className="h-6 w-6 stroke-[3]" />
                                ) : (
                                  <span className="tabular-nums">{lesson.order}</span>
                                )}
                              </span>

                              <div
                                className={`lingo-card-hover flex min-w-0 flex-col gap-3 rounded-2xl p-3.5 sm:p-4 md:flex-row md:items-center md:justify-between ${
                                  isNext
                                    ? 'border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-[var(--tint-brand-bg)] [box-shadow:var(--shadow-sticker)]'
                                    : isDone
                                      ? 'border border-[var(--state-success)]/35 bg-[var(--tint-success-bg)]/45'
                                      : 'border border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                                }`}
                              >
                                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-2xs font-bold uppercase tracking-wide text-[var(--accent-text)]">
                                      {t('components.studyPath.lessonOrder', {
                                        order: lesson.order,
                                      })}
                                    </span>
                                    {isNext && (
                                      <span className="rounded-full bg-accent-solid px-2 py-0.5 text-2xs font-bold text-on-accent">
                                        {t('components.studyPath.nextUp')}
                                      </span>
                                    )}
                                  </div>
                                  <p className="ll-display text-base leading-snug text-[var(--text-primary)]">
                                    {lesson.titleVi}
                                  </p>
                                  <p className="text-xs text-[var(--text-secondary)]">
                                    {lesson.goalVi}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                    <span className={`ll-badge ll-badge--family-${family}`}>
                                      {formatTrainingModeLabel(lesson.mode)}
                                    </span>
                                    <span className="ll-badge">{lesson.targetBand}</span>
                                    <span className="ll-badge tabular-nums">
                                      <Clock className="h-3 w-3" aria-hidden="true" />
                                      {t('components.studyPath.minutes', {
                                        min: lesson.estimatedMinutes,
                                      })}
                                    </span>
                                  </div>
                                </div>

                                <div className="grid w-full grid-cols-[1fr_auto] gap-2 md:flex md:w-auto md:shrink-0 md:items-center">
                                  <button
                                    type="button"
                                    disabled={launchingId !== null}
                                    onClick={() => void handleStartLesson(lesson)}
                                    className={`lingo-focusable ll-btn ll-btn--sm min-h-11 w-full whitespace-nowrap font-bold md:w-auto ${
                                      isNext
                                        ? 'll-btn--primary ll-btn--sticker'
                                        : 'll-btn--secondary'
                                    }`}
                                  >
                                    {isLaunching ? (
                                      <Loader2
                                        className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                                    )}
                                    <span>{t('components.studyPath.startLesson')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    aria-pressed={isDone}
                                    onClick={() => void handleToggleCompleted(lesson.id)}
                                    data-testid={`study-lesson-mark-${lesson.id}`}
                                    className={`lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold md:w-auto ${
                                      isDone
                                        ? 'text-[var(--state-success)]'
                                        : 'text-[var(--text-secondary)] underline decoration-dotted underline-offset-4 hover:text-[var(--text-primary)]'
                                    }`}
                                  >
                                    {isDone ? (
                                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                                    ) : (
                                      <Circle className="h-4 w-4" aria-hidden="true" />
                                    )}
                                    <span>
                                      {isDone
                                        ? t('components.studyPath.markUndone')
                                        : t('components.studyPath.markDone')}
                                    </span>
                                  </button>
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ol>

                      {/* Stage finish line: a small goal that turns into a trophy once every lesson is done. */}
                      <div
                        data-testid={`study-stage-goal-${group.stageIndex}`}
                        className="mt-3 grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-3"
                      >
                        <span
                          aria-hidden="true"
                          className={`relative flex h-12 w-12 items-center justify-center rounded-full border-[length:var(--border-sticker)] ${
                            isStageComplete
                              ? 'border-[var(--sticker-border-color)] bg-[var(--highlight)] text-[var(--ink)] [box-shadow:var(--shadow-sticker)]'
                              : 'border-dashed border-[var(--border-control-strong)] bg-[var(--bg-recessed)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {isStageComplete ? (
                            <Trophy className="h-6 w-6" />
                          ) : (
                            <Gift className="h-6 w-6" />
                          )}
                        </span>
                        <p
                          className={`text-sm font-bold ${
                            isStageComplete
                              ? 'text-[var(--state-success)]'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {isStageComplete
                            ? t('components.studyPath.milestoneDone', {
                                stage: group.stageIndex,
                              })
                            : t('components.studyPath.milestoneLocked', {
                                stage: group.stageIndex,
                                count: group.lessons.length - group.doneCount,
                              })}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default StudyPathPanel;
