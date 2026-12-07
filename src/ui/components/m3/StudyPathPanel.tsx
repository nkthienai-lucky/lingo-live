import { CheckCircle2, Circle, Compass, Play } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { StudyPathLesson, StudyPathPack } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { formatUiError } from '../../utils/formatUiError';
import { formatTrainingModeLabel } from '../../utils/languageHelpers';

export interface StudyPathPanelProps {
  language?: string;
}

const BUILTIN_PATH_LANGS = ['en', 'zh', 'ja', 'ko'] as const;

/**
 * Guided 15-lesson Study Path navigator & progress tracker (`FR-16`, `TC-49`).
 */
export function StudyPathPanel({ language: propLanguage }: StudyPathPanelProps) {
  const settings = useAppStore((s) => s.settings);
  const manifest = useAppStore((s) => s.manifest);
  const packLoader = useAppStore((s) => s.packLoader);
  const selectSetupAxis = useAppStore((s) => s.selectSetupAxis);
  const loadCatalogForLanguage = useAppStore((s) => s.loadCatalogForLanguage);
  const selectCatalogSituation = useAppStore((s) => s.selectCatalogSituation);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const setActiveStudyPathLesson = useAppStore((s) => s.setActiveStudyPathLesson);
  const updateSettings = useAppStore((s) => s.updateSettings);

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
    setLaunchingId(lesson.id);
    setLoadError(null);
    try {
      const sessionState = useSessionStore.getState().sessionState;
      if (sessionState === 'Debrief' || sessionState === 'ErrorFallback') {
        useSessionStore.getState().resetToIdle();
      }
      setActiveStudyPathLesson(lesson.id);
      if (lesson.situationId) {
        if (!useAppStore.getState().catalogsByLanguage[selectedLang]) {
          await loadCatalogForLanguage(selectedLang);
        }
        await selectCatalogSituation(lesson.situationId);
        if (lesson.mode !== 'placement') {
          await selectSetupAxis({ mode: lesson.mode });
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
      setActiveScreen('home');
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
      className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Compass className="h-5 w-5 text-[var(--state-ai-speaking)]" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {pack?.titleVi ?? t('components.studyPath.title')}
          </h2>
        </div>

        <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
          <span>{t('components.studyPath.languageLabel')}</span>
          <select
            aria-label={t('components.studyPath.languageLabel')}
            value={selectedLang}
            onChange={(e) => setSelectedLang(e.target.value)}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
          >
            {BUILTIN_PATH_LANGS.map((code) => (
              <option key={code} value={code}>
                {code.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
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
          <span>{progressPct}%</span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
        >
          <div
            className="h-full rounded-full bg-[var(--state-success)] transition-all"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {loadError && (
        <p role="alert" className="text-xs font-medium text-[var(--state-recording)]">
          {loadError}
        </p>
      )}

      {isLoading ? (
        <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-secondary)]">
          {t('components.studyPath.loading')}
        </p>
      ) : !pack ? (
        <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-secondary)]">
          {t('components.studyPath.unavailable')}
        </p>
      ) : (
        <ol className="flex flex-col gap-2.5">
          {pack.lessons
            .slice()
            .sort((a, b) => a.order - b.order)
            .map((lesson) => {
              const isDone = completedSet.has(lesson.id);
              return (
                <li
                  key={lesson.id}
                  data-testid={`study-lesson-${lesson.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 font-semibold text-[var(--state-ai-speaking)]">
                        {t('components.studyPath.lessonOrder', { order: lesson.order })}
                      </span>
                      <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-secondary)]">
                        {formatTrainingModeLabel(lesson.mode)}
                      </span>
                      <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-secondary)]">
                        {lesson.targetBand}
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        {t('components.studyPath.minutes', { min: lesson.estimatedMinutes })}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      {lesson.titleVi}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">{lesson.goalVi}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={isDone}
                      onClick={() => void handleToggleCompleted(lesson.id)}
                      className={`min-h-11 inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] ${
                        isDone
                          ? 'border-[var(--state-success)] bg-[var(--bg-surface)] text-[var(--state-success)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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

                    <button
                      type="button"
                      disabled={launchingId !== null}
                      onClick={() => void handleStartLesson(lesson)}
                      className="min-h-11 inline-flex items-center gap-1 rounded-lg bg-[var(--state-ai-speaking)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('components.studyPath.startLesson')}</span>
                    </button>
                  </div>
                </li>
              );
            })}
        </ol>
      )}
    </section>
  );
}

export default StudyPathPanel;
