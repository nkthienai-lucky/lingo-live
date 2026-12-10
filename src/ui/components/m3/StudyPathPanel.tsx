import '../../../locales/lazy/components';
import { Check, CheckCircle2, ChevronDown, Circle, Compass, Loader2, Play } from 'lucide-react';
import { InlineAlert } from '../ui/InlineAlert';
import { useEffect, useMemo, useState } from 'react';
import type { StudyPathLesson, StudyPathPack } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { formatUiError } from '../../utils/formatUiError';
import { formatTrainingModeLabel } from '../../utils/languageHelpers';
import { SegmentedControl } from '../ui/SegmentedControl';

export interface StudyPathPanelProps {
  language?: string;
  onOpenKeyVault?: () => void;
}

const BUILTIN_PATH_LANGS = ['en', 'zh', 'ja', 'ko'] as const;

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
  const [pack, setPack] = useState<StudyPathPack | null>(null);
  const [isLoading, setIsLoading] = useState(false);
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
        title: `Chặng ${stageIndex} · Bài ${firstOrder}–${lastOrder}`,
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
      setLoadError(
        'Vui lòng thêm Gemini API key hoạt động trong Key Vault trước khi bắt đầu bài học.',
      );
      onOpenKeyVault?.();
      return;
    }
    if (launchesDirectStage && !isSecureContext) {
      setLoadError(
        'Trình duyệt đang chạy HTTP không an toàn (LL-AUD-301). Cần HTTPS hoặc localhost để bật Micro.',
      );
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

  return (
    <section
      aria-label={t('components.studyPath.title')}
      data-testid="study-path-panel"
      className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Compass className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {pack?.titleVi ?? t('components.studyPath.title')}
          </h2>
        </div>

        <SegmentedControl
          ariaLabel={t('components.studyPath.languageLabel')}
          scrollable
          size="sm"
          value={selectedLang}
          onChange={setSelectedLang}
          options={langOptions}
        />
      </div>

      {pack?.descriptionVi && (
        <p className="text-xs text-[var(--text-secondary)]">{pack.descriptionVi}</p>
      )}

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
          <span>
            {t('components.studyPath.progressText', {
              done: completedCount,
              total: totalCount,
            })}
          </span>
          <span className="tabular-nums font-semibold text-[var(--text-primary)]">
            {progressPct}%
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-recessed)]"
        >
          <div
            className="h-full rounded-full bg-[var(--state-success)] transition-all"
            style={{ width: `${progressPct}%` }}
          />
        </div>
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
              className="h-24 rounded-xl border border-[var(--border-subtle)] lingo-shimmer"
            />
          ))}
        </div>
      ) : !pack ? (
        <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-secondary)]">
          {t('components.studyPath.unavailable')}
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {milestoneGroups.map((group) => {
            const overrideKey = `${selectedLang}-${group.stageIndex}`;
            const defaultExpanded = group.containsNext || group.doneCount < group.lessons.length;
            const isExpanded = expandedOverrides[overrideKey] ?? defaultExpanded;
            const isStageComplete = group.doneCount === group.lessons.length;
            const stagePanelId = `study-stage-${selectedLang}-${group.stageIndex}`;

            return (
              <div
                key={group.title}
                className="flex flex-col gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/35 p-3"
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
                  className="lingo-press lingo-focusable flex min-h-10 max-sm:min-h-11 w-full items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-[var(--bg-elevated)]/70"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--text-secondary)]">
                      {group.title}
                    </h3>
                    <span
                      className={`tabular-nums rounded-full px-2 py-0.5 text-2xs font-semibold ${
                        isStageComplete
                          ? 'bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {group.doneCount}/{group.lessons.length}
                    </span>
                  </div>
                  <ChevronDown
                    aria-hidden="true"
                    className={`h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-200 ${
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
                    <ol
                      start={group.startOrder}
                      className="relative flex flex-col gap-3 pt-2 pl-6 sm:pl-7"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute bottom-6 left-[9px] top-6 w-0.5 rounded-full bg-[var(--border-subtle)] sm:left-[11px]"
                      />
                      {group.lessons.map((lesson) => {
                        const isDone = completedSet.has(lesson.id);
                        const isNext = lesson.id === nextLessonId;
                        const isLaunching = launchingId === lesson.id;
                        return (
                          <li
                            key={lesson.id}
                            data-testid={`study-lesson-${lesson.id}`}
                            className={`lingo-card-hover relative flex flex-col gap-3 rounded-xl border p-3.5 md:flex-row md:items-center md:justify-between sm:p-4 ${
                              isNext
                                ? 'border-[var(--accent-solid-bg)] bg-[var(--tint-brand-bg)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`absolute -left-6 top-4 flex h-5 w-5 items-center justify-center rounded-full sm:-left-7 sm:h-6 sm:w-6 ${
                                isDone
                                  ? 'bg-[var(--state-success-solid)] text-[var(--on-success)] shadow-sm'
                                  : isNext
                                    ? 'border-2 border-[var(--accent-solid-bg)] bg-[var(--bg-surface)] ring-4 ring-[var(--accent-solid-bg)]/20'
                                    : 'border-2 border-[var(--border-control)] bg-[var(--bg-surface)]'
                              }`}
                            >
                              {isDone ? (
                                <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                              ) : isNext ? (
                                <span className="h-2 w-2 rounded-full bg-[var(--accent-solid-bg)]" />
                              ) : (
                                <span className="h-1.5 w-1.5 rounded-full bg-[var(--text-secondary)]/50" />
                              )}
                            </span>
                            <div className="flex min-w-0 flex-1 flex-col gap-1">
                              <div className="flex flex-wrap items-center gap-1.5 text-2xs">
                                <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 font-semibold text-[var(--accent-text)]">
                                  {t('components.studyPath.lessonOrder', { order: lesson.order })}
                                </span>
                                {isNext && (
                                  <span className="rounded bg-[var(--accent-solid-bg)] px-2 py-0.5 font-semibold text-white">
                                    {t('components.studyPath.nextUp')}
                                  </span>
                                )}
                                <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-secondary)]">
                                  {formatTrainingModeLabel(lesson.mode)}
                                </span>
                                <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-secondary)]">
                                  {lesson.targetBand}
                                </span>
                                <span className="tabular-nums text-[var(--text-secondary)]">
                                  {t('components.studyPath.minutes', {
                                    min: lesson.estimatedMinutes,
                                  })}
                                </span>
                              </div>
                              <p className="text-sm font-semibold text-[var(--text-primary)]">
                                {lesson.titleVi}
                              </p>
                              <p className="text-xs text-[var(--text-secondary)]">
                                {lesson.goalVi}
                              </p>
                            </div>

                            <div className="grid w-full grid-cols-[1fr_auto] gap-2 md:flex md:w-auto md:shrink-0 md:items-center">
                              <button
                                type="button"
                                disabled={launchingId !== null}
                                onClick={() => void handleStartLesson(lesson)}
                                className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--accent-solid-bg)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)] disabled:opacity-50 md:w-auto"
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
                                className={`lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium md:w-auto ${
                                  isDone
                                    ? 'text-[var(--state-success)]'
                                    : 'text-[var(--text-secondary)] underline decoration-dotted underline-offset-4 hover:text-[var(--text-primary)]'
                                }`}
                              >
                                {isDone ? (
                                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                  <Circle className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                                <span>
                                  {isDone
                                    ? t('components.studyPath.markUndone')
                                    : t('components.studyPath.markDone')}
                                </span>
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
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
