import { Award, Check, Compass, Flame, Play, ShieldCheck, Sparkles, Target } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  buildDailySpeakingPlan,
  type DailyPlanItem,
} from '../../../core/scoring/DailySpeakingPlanner';
import {
  computeSpeakingDailySummary,
  computeSpeakingStreakSummary,
  DEFAULT_DAILY_SPEAKING_GOAL_MINUTES,
} from '../../../core/scoring/SpeakingStreakCalculator';
import type { WeaknessAxisId } from '../../../core/scoring/WeaknessRadarCalc';
import type { StudyPathLesson, StudyPathPack } from '../../../core/storage/types';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { formatUiError } from '../../utils/formatUiError';
import { formatTrainingModeLabel } from '../../utils/languageHelpers';
import { SegmentedControl } from '../ui/SegmentedControl';

const GOAL_MINUTES_OPTIONS = [5, 10, 15, 20, 30] as const;
const BUILTIN_PATH_LANGS = new Set(['en', 'zh', 'ja', 'ko']);
const RING_RADIUS = 19;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const WEAKEST_AXIS_LABELS_VI: Record<WeaknessAxisId, string> = {
  fluency: 'Độ lưu loát',
  lexical: 'Vốn từ',
  grammar: 'Ngữ pháp',
  pronunciation: 'Phát âm',
};

export interface HomeSpeakingHubProps {
  onOpenKeyVault?: () => void;
}

/**
 * Lazy-loaded Speaking-First Daily Hub (`SPEC-P4-M4` §3.2):
 * renders today's active speaking goal ring, >=60s/day streak counter,
 * and 1-click Continue Next Study Path Lesson supporting scenarioId, situationId, and examId.
 */
export function HomeSpeakingHub({ onOpenKeyVault }: HomeSpeakingHubProps) {
  const isSecureContext = useAppStore((s) => s.isSecureContext);
  const adapters = useAppStore((s) => s.adapters);
  const apiKeys = useAppStore((s) => s.apiKeys);
  const activeKeyId = useAppStore((s) => s.activeKeyId);
  const settings = useAppStore((s) => s.settings);
  const sessions = useAppStore((s) => s.sessions);
  const mistakes = useAppStore((s) => s.mistakes);
  const phrasebook = useAppStore((s) => s.phrasebook);
  const manifest = useAppStore((s) => s.manifest);
  const packLoader = useAppStore((s) => s.packLoader);
  const catalogsByLanguage = useAppStore((s) => s.catalogsByLanguage);
  const setDailySpeakingGoal = useAppStore((s) => s.setDailySpeakingGoal);
  const selectSetupAxis = useAppStore((s) => s.selectSetupAxis);
  const selectCatalogSituation = useAppStore((s) => s.selectCatalogSituation);
  const loadCatalogForLanguage = useAppStore((s) => s.loadCatalogForLanguage);
  const setActiveStudyPathLesson = useAppStore((s) => s.setActiveStudyPathLesson);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const openLibraryTab = useAppStore((s) => s.openLibraryTab);

  const sessionState = useSessionStore((s) => s.sessionState);

  const [studyPathPack, setStudyPathPack] = useState<StudyPathPack | null>(null);
  const [launchingLesson, setLaunchingLesson] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);

  const activeLang = settings.preferredLanguage;
  const isBuiltinPathLang = BUILTIN_PATH_LANGS.has(activeLang.toLowerCase());
  const pathLanguage = isBuiltinPathLang ? activeLang.toLowerCase() : 'en';

  useEffect(() => {
    let cancelled = false;
    const loadPath = async () => {
      if (!packLoader.loadStudyPathPack) {
        return;
      }
      try {
        const entry = manifest?.studyPaths?.find((item) => item.language === pathLanguage);
        if (!entry) {
          if (!cancelled) {
            setStudyPathPack(null);
          }
          return;
        }
        const loaded = await packLoader.loadStudyPathPack(entry.path);
        if (!cancelled) {
          setStudyPathPack(loaded);
        }
      } catch {
        if (!cancelled) {
          setStudyPathPack(null);
        }
      }
    };
    void loadPath();
    return () => {
      cancelled = true;
    };
  }, [manifest, packLoader, pathLanguage]);

  const goalMinutes = settings.dailySpeakingGoalMinutes ?? DEFAULT_DAILY_SPEAKING_GOAL_MINUTES;
  const summary = useMemo(
    () => computeSpeakingDailySummary(sessions, goalMinutes),
    [sessions, goalMinutes],
  );
  const streakSummary = useMemo(
    () => computeSpeakingStreakSummary(sessions, goalMinutes),
    [sessions, goalMinutes],
  );
  const consistencyDays = useMemo(
    () =>
      streakSummary.last7Days.map((day, idx, arr) => ({
        dateKey: day.dateKey,
        label: day.dayLabelVi,
        qualified: day.metStreak,
        freezeUsed: day.frozen,
        isToday: idx === arr.length - 1,
      })),
    [streakSummary.last7Days],
  );
  const streakFreezesEarned = streakSummary.streakFreezesEarned;
  const streakFreezeUsed = streakSummary.streakFreezeUsed;

  const completedLessonIds = useMemo(
    () => new Set(settings.studyPathProgress?.[pathLanguage]?.completedLessonIds ?? []),
    [settings.studyPathProgress, pathLanguage],
  );

  const { nextLesson, completedCount, totalLessons } = useMemo(() => {
    if (!studyPathPack) {
      return { nextLesson: null as StudyPathLesson | null, completedCount: 0, totalLessons: 0 };
    }
    const sorted = studyPathPack.lessons.slice().sort((a, b) => a.order - b.order);
    const done = sorted.filter((l) => completedLessonIds.has(l.id)).length;
    const next = sorted.find((l) => !completedLessonIds.has(l.id)) ?? null;
    return { nextLesson: next, completedCount: done, totalLessons: sorted.length };
  }, [studyPathPack, completedLessonIds]);

  const dailyPlan = useMemo(
    () =>
      buildDailySpeakingPlan({
        language: activeLang,
        preferredBand: settings.preferredBand,
        preferredTrack: settings.preferredTrack,
        sessions,
        mistakes,
        phrasebook,
        studyPathPack: isBuiltinPathLang ? studyPathPack : null,
        completedLessonIds: isBuiltinPathLang
          ? (settings.studyPathProgress?.[pathLanguage]?.completedLessonIds ?? [])
          : [],
        catalogSituations: isBuiltinPathLang ? (catalogsByLanguage[pathLanguage] ?? []) : [],
      }),
    [
      activeLang,
      isBuiltinPathLang,
      pathLanguage,
      settings.preferredBand,
      settings.preferredTrack,
      settings.studyPathProgress,
      sessions,
      mistakes,
      phrasebook,
      studyPathPack,
      catalogsByLanguage,
    ],
  );

  const hasActiveKey = apiKeys.some((item) => item.id === activeKeyId || item.isActive);
  const isSessionLocked =
    sessionState !== 'Idle' &&
    sessionState !== 'Warmup' &&
    sessionState !== 'Debrief' &&
    sessionState !== 'ErrorFallback';
  const canStartLive = isSecureContext && hasActiveKey && !isSessionLocked;

  const ringOffset =
    RING_CIRCUMFERENCE - (Math.min(100, summary.goalProgressPct) / 100) * RING_CIRCUMFERENCE;

  const handleContinueLesson = async (lesson: StudyPathLesson) => {
    if (isSessionLocked || launchingLesson) {
      return;
    }
    setLaunchError(null);
    setLaunchingLesson(true);
    try {
      if (canStartLive) {
        // Preserve iOS Safari user-gesture unlock before any async catalog/pack loading.
        void adapters?.audio.initOnUserGesture().catch(() => undefined);
      }
      const currentSessionState = useSessionStore.getState().sessionState;
      if (currentSessionState === 'Debrief' || currentSessionState === 'ErrorFallback') {
        useSessionStore.getState().resetToIdle();
      }

      if (lesson.situationId) {
        if (!catalogsByLanguage[pathLanguage]) {
          await loadCatalogForLanguage(pathLanguage);
        }
        await selectCatalogSituation(lesson.situationId);
        if (lesson.mode !== 'placement') {
          await selectSetupAxis({ mode: lesson.mode });
        }
      } else {
        await selectSetupAxis({
          language: pathLanguage,
          track: lesson.track,
          band: lesson.targetBand,
          ...(lesson.mode !== 'placement' ? { mode: lesson.mode } : {}),
          ...(lesson.scenarioId ? { scenarioId: lesson.scenarioId } : {}),
          ...(lesson.examId ? { examId: lesson.examId } : {}),
        });
      }

      if (canStartLive) {
        setActiveStudyPathLesson(lesson.id);
        void useSessionStore.getState().startSession({
          language: pathLanguage,
          track: lesson.track,
          targetBand: lesson.targetBand,
          ...(lesson.mode !== 'placement' ? { mode: lesson.mode } : {}),
        });
        setActiveScreen('stage');
      } else if (!hasActiveKey && onOpenKeyVault) {
        onOpenKeyVault();
      }
    } catch (err) {
      setLaunchError(formatUiError(err));
    } finally {
      setLaunchingLesson(false);
    }
  };

  const handleLaunchPlanItem = async (item: DailyPlanItem) => {
    if (isSessionLocked || launchingLesson) {
      return;
    }
    setLaunchError(null);
    setLaunchingLesson(true);
    try {
      if (canStartLive) {
        void adapters?.audio.initOnUserGesture().catch(() => undefined);
      }
      const currentSessionState = useSessionStore.getState().sessionState;
      if (currentSessionState === 'Debrief' || currentSessionState === 'ErrorFallback') {
        useSessionStore.getState().resetToIdle();
      }
      if (item.situationId) {
        if (!catalogsByLanguage[pathLanguage]) {
          await loadCatalogForLanguage(pathLanguage);
        }
        await selectCatalogSituation(item.situationId);
        if (item.mode !== 'placement') {
          await selectSetupAxis({
            ...(item.track ? { track: item.track } : {}),
            mode: item.mode,
          });
        }
      } else if (item.scenarioId || item.examId || item.track) {
        await selectSetupAxis({
          language: item.language,
          ...(item.track ? { track: item.track } : {}),
          band: item.targetBand,
          ...(item.mode !== 'placement' ? { mode: item.mode } : {}),
          ...(item.scenarioId ? { scenarioId: item.scenarioId } : {}),
          ...(item.examId ? { examId: item.examId } : {}),
        });
      }
      if (canStartLive) {
        if (item.lessonId) {
          setActiveStudyPathLesson(item.lessonId);
        }
        void useSessionStore.getState().startSession({
          language: item.language,
          ...(item.track ? { track: item.track } : {}),
          targetBand: item.targetBand,
          ...(item.mode !== 'placement' ? { mode: item.mode } : {}),
          ...(item.situationId ? { situationId: item.situationId } : {}),
          ...(item.targetPhrases?.length ? { targetPhrases: item.targetPhrases } : {}),
          ...(item.targetSentences ? { targetSentences: item.targetSentences } : {}),
          ...(item.targetMistakeIds ? { targetMistakeIds: item.targetMistakeIds } : {}),
        });
        setActiveScreen('stage');
      } else if (!hasActiveKey && onOpenKeyVault) {
        onOpenKeyVault();
      }
    } catch (err) {
      setLaunchError(formatUiError(err));
    } finally {
      setLaunchingLesson(false);
    }
  };

  return (
    <section
      aria-label="Mục tiêu nói hôm nay và Lộ trình"
      data-testid="home-speaking-hub"
      className="grid grid-cols-1 items-stretch divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] [box-shadow:var(--shadow-card)] lg:grid-cols-12 lg:divide-x lg:divide-y-0"
    >
      <div className="flex flex-col justify-between gap-3 p-3.5 sm:p-4 lg:col-span-7">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div
              role="progressbar"
              aria-label="Tiến độ mục tiêu nói hôm nay"
              aria-valuenow={summary.goalProgressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              className="relative flex h-13 w-13 shrink-0 items-center justify-center"
            >
              <svg className="h-13 w-13 -rotate-90" viewBox="0 0 48 48" aria-hidden="true">
                <circle
                  cx="24"
                  cy="24"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="var(--border-subtle)"
                  strokeOpacity="0.65"
                  strokeWidth="4"
                />
                <circle
                  cx="24"
                  cy="24"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="var(--accent-solid-bg)"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={ringOffset}
                  className={`transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none ${
                    summary.goalProgressPct > 0 ? 'drop-shadow-[0_0_6px_rgba(37,99,235,0.35)]' : ''
                  }`}
                />
              </svg>
              <span
                data-testid="daily-goal-pct"
                className="absolute text-[11px] font-bold tabular-nums text-[var(--text-primary)]"
              >
                {summary.goalProgressPct}%
              </span>
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                  <Target className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Mục tiêu nói hôm nay</span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <div
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs ${
                      summary.todayActiveSec >= 60
                        ? 'border-[var(--state-waiting)]/35 bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
                        : 'border-[var(--border-chip)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <Flame
                      className="h-3.5 w-3.5 shrink-0 text-[var(--state-waiting)]"
                      aria-hidden="true"
                    />
                    <span
                      data-testid="speaking-streak-count"
                      className="font-bold tabular-nums text-[var(--text-primary)]"
                    >
                      {streakSummary.streakDays} ngày
                    </span>
                    <span className="text-[11px] text-[var(--text-secondary)]">· ≥ 60s/ngày</span>
                  </div>

                  {(streakFreezesEarned > 0 || streakFreezeUsed) && (
                    <span
                      data-testid="streak-freeze-pill"
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[var(--border-chip)] bg-[var(--tint-ai-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--state-ai-speaking)]"
                    >
                      <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>
                        {streakFreezeUsed
                          ? 'Đã dùng Freeze hôm qua'
                          : `${streakFreezesEarned} Freeze`}
                      </span>
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <p
                  data-testid="daily-goal-summary"
                  className="tabular-nums text-base font-bold text-[var(--text-primary)]"
                >
                  {summary.todayMinutes} / {summary.goalMinutes} phút
                </p>
                <span className="text-xs text-[var(--text-secondary)]">
                  {summary.todayActiveSec >= 60
                    ? 'Đã đạt mốc 60 giây giữ Streak!'
                    : `Còn ${Math.max(0, 60 - summary.todayActiveSec)}s để giữ chuỗi`}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 border-t border-[var(--border-subtle)]/70 pt-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div
            data-testid="streak-7d-strip"
            aria-label="Chuỗi 7 ngày gần nhất"
            className="flex items-center gap-1.5"
          >
            {consistencyDays.map((day) => (
              <div
                key={day.dateKey}
                title={`${day.label} (${day.dateKey})`}
                className="flex flex-col items-center gap-0.5"
              >
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-bold transition-transform duration-200 ${
                    day.qualified
                      ? 'scale-105 border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                      : day.freezeUsed
                        ? 'border-[var(--state-ai-speaking)] bg-[var(--tint-ai-bg)] text-[var(--state-ai-speaking)]'
                        : day.isToday
                          ? 'border-[var(--accent-text)]/65 bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          : 'border-[var(--border-chip)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                  } ${day.isToday ? 'ring-2 ring-[var(--accent-text)]/25' : ''}`}
                >
                  {day.qualified ? (
                    <Check className="h-3 w-3" aria-hidden="true" />
                  ) : day.freezeUsed ? (
                    '❄'
                  ) : (
                    day.label
                  )}
                </span>
              </div>
            ))}
          </div>

          <div className="flex w-full items-center justify-between gap-2 sm:w-auto">
            <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-[var(--text-secondary)]">
              Mục tiêu:
            </span>
            <SegmentedControl
              ariaLabel="Chọn mục tiêu phút mỗi ngày"
              variant="accent"
              size="sm"
              className="shrink-0 tabular-nums"
              value={goalMinutes}
              onChange={(minutes) => {
                void setDailySpeakingGoal(minutes);
              }}
              options={GOAL_MINUTES_OPTIONS.map((minutes) => ({
                value: minutes,
                label: `${minutes}p`,
                ariaLabel: `Mục tiêu ${minutes} phút mỗi ngày`,
              }))}
            />
          </div>
        </div>

        {(dailyPlan.dueMistakesCount > 0 ||
          dailyPlan.duePhrasesCount > 0 ||
          dailyPlan.quickDrills.length > 0 ||
          dailyPlan.weakestAxis !== null) && (
          <div
            data-testid="home-daily-plan-strip"
            className="grid grid-cols-1 gap-2 border-t border-[var(--border-subtle)] pt-2.5 sm:grid-cols-2"
          >
            {(dailyPlan.dueMistakesCount > 0 || dailyPlan.duePhrasesCount > 0) && (
              <button
                type="button"
                data-testid="home-srs-due-summary"
                onClick={() => openLibraryTab('mistakes')}
                className="lingo-press lingo-focusable min-h-9 inline-flex w-full items-center justify-start gap-1.5 rounded-xl border border-[var(--state-waiting)]/40 bg-[var(--tint-wait-bg)] px-3 py-2 text-left text-[11px] font-semibold text-[var(--state-waiting)] hover:opacity-90"
              >
                <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>
                  Đến hạn ôn: {dailyPlan.dueMistakesCount} lỗi · {dailyPlan.duePhrasesCount} cụm →
                </span>
              </button>
            )}
            {dailyPlan.weakestAxis && dailyPlan.weakestScorePct !== null && (
              <button
                type="button"
                data-testid="home-weakest-axis-pill"
                onClick={() => openLibraryTab('progress')}
                className="lingo-press lingo-focusable min-h-9 inline-flex w-full items-center justify-start gap-1.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-surface)] px-3 py-2 text-left text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]"
              >
                <span>
                  Trọng tâm: {WEAKEST_AXIS_LABELS_VI[dailyPlan.weakestAxis]} ·{' '}
                  {dailyPlan.weakestScorePct}% →
                </span>
              </button>
            )}
            {dailyPlan.quickDrills.slice(0, 2).map((drill) => (
              <button
                key={drill.id}
                type="button"
                data-testid={`daily-quick-drill-${drill.id}`}
                disabled={isSessionLocked || launchingLesson}
                onClick={() => {
                  void handleLaunchPlanItem(drill);
                }}
                className="lingo-press lingo-focusable min-h-9 inline-flex w-full items-center justify-start gap-1.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-surface)] px-3 py-2 text-left text-[11px] font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] disabled:opacity-50"
              >
                <Play className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{drill.titleVi}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div
        data-testid="continue-study-path-card"
        className="flex flex-col gap-3 bg-gradient-to-br from-[var(--tint-brand-bg)]/45 via-[var(--bg-elevated)]/70 to-[var(--bg-surface)] p-3.5 sm:p-4 lg:col-span-5"
      >
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <Compass className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Bài lộ trình tiếp theo</span>
              </span>
              {totalLessons > 0 && (
                <span className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 tabular-nums text-[11px] text-[var(--text-primary)]">
                  {completedCount}/{totalLessons}
                </span>
              )}
            </div>
            {totalLessons > 0 && (
              <div
                aria-hidden="true"
                className="h-1 w-full overflow-hidden rounded-full bg-[var(--bg-recessed)]"
              >
                <div
                  className="h-full rounded-full bg-[var(--accent-solid-bg)] transition-[width] duration-300 ease-out"
                  style={{ width: `${Math.round((completedCount / totalLessons) * 100)}%` }}
                />
              </div>
            )}
          </div>

          {nextLesson ? (
            nextLesson.order === 1 &&
            dailyPlan.primary?.lessonId &&
            dailyPlan.primary.lessonId !== nextLesson.id ? (
              <div className="flex flex-col gap-0.5">
                <p className="line-clamp-1 text-sm font-semibold text-[var(--text-primary)]">
                  {dailyPlan.primary.titleVi}
                </p>
                <p className="line-clamp-1 text-xs text-[var(--text-secondary)]">
                  Đúng trình độ {settings.preferredBand} ·{' '}
                  {formatTrainingModeLabel(dailyPlan.primary.mode)} · {dailyPlan.primary.targetBand}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-0.5">
                <p className="line-clamp-1 text-sm font-semibold text-[var(--text-primary)]">
                  Bài #{nextLesson.order}: {nextLesson.titleVi}
                </p>
                <p className="line-clamp-1 text-xs text-[var(--text-secondary)]">
                  {formatTrainingModeLabel(nextLesson.mode)} · {nextLesson.targetBand} ·{' '}
                  {nextLesson.estimatedMinutes} phút
                </p>
              </div>
            )
          ) : dailyPlan.primary ? (
            <div className="flex flex-col gap-0.5">
              <p className="line-clamp-1 text-sm font-semibold text-[var(--text-primary)]">
                {dailyPlan.primary.titleVi}
              </p>
              <p className="line-clamp-1 text-xs text-[var(--text-secondary)]">
                {formatTrainingModeLabel(dailyPlan.primary.mode)} · {dailyPlan.primary.targetBand}
              </p>
            </div>
          ) : studyPathPack ? (
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--state-success)]">
              <Award className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Đã hoàn thành toàn bộ {totalLessons}/{totalLessons} bài lộ trình!
              </span>
            </div>
          ) : (
            <p className="text-xs text-[var(--text-secondary)]">
              Chọn tình huống bên dưới hoặc mở Thư viện để xem lộ trình 15 bài.
            </p>
          )}
        </div>

        {nextLesson ? (
          nextLesson.order === 1 &&
          dailyPlan.primary?.lessonId &&
          dailyPlan.primary.lessonId !== nextLesson.id ? (
            <div className="mt-auto flex flex-col gap-1.5">
              {launchError && (
                <p role="alert" className="text-xs font-medium text-[var(--state-recording)]">
                  {launchError}
                </p>
              )}

              <button
                type="button"
                data-testid="continue-study-path-btn"
                disabled={isSessionLocked || launchingLesson}
                onClick={() => {
                  void handleLaunchPlanItem(dailyPlan.primary!);
                }}
                className={`lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:border-[var(--border-subtle)] disabled:bg-[var(--bg-elevated)] disabled:text-[var(--text-secondary)] disabled:shadow-none ${
                  hasActiveKey
                    ? 'border-transparent bg-[var(--accent-solid-bg)] text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)]'
                    : 'border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{launchingLesson ? 'Đang mở bài...' : 'Luyện bài tiếp theo'}</span>
              </button>

              <button
                type="button"
                data-testid="daily-plan-level-match-btn"
                disabled={isSessionLocked || launchingLesson}
                onClick={() => {
                  void handleContinueLesson(nextLesson);
                }}
                className="lingo-focusable min-h-9 rounded-lg py-1.5 text-start text-[11px] font-medium text-[var(--accent-text)] underline-offset-2 hover:underline disabled:opacity-50"
              >
                Hoặc bắt đầu từ Bài #{nextLesson.order}: {nextLesson.titleVi} →
              </button>
            </div>
          ) : (
            <div className="mt-auto flex flex-col gap-1.5">
              {launchError && (
                <p role="alert" className="text-xs font-medium text-[var(--state-recording)]">
                  {launchError}
                </p>
              )}

              <button
                type="button"
                data-testid="continue-study-path-btn"
                disabled={isSessionLocked || launchingLesson}
                onClick={() => {
                  void handleContinueLesson(nextLesson);
                }}
                className={`lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:border-[var(--border-subtle)] disabled:bg-[var(--bg-elevated)] disabled:text-[var(--text-secondary)] disabled:shadow-none ${
                  hasActiveKey
                    ? 'border-transparent bg-[var(--accent-solid-bg)] text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)]'
                    : 'border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{launchingLesson ? 'Đang mở bài...' : 'Luyện bài tiếp theo'}</span>
              </button>

              {dailyPlan.primary &&
                dailyPlan.primary.lessonId &&
                dailyPlan.primary.lessonId !== nextLesson.id && (
                  <button
                    type="button"
                    data-testid="daily-plan-level-match-btn"
                    disabled={isSessionLocked || launchingLesson}
                    onClick={() => {
                      void handleLaunchPlanItem(dailyPlan.primary!);
                    }}
                    className="lingo-focusable min-h-9 rounded-lg py-1.5 text-start text-[11px] font-medium text-[var(--accent-text)] underline-offset-2 hover:underline disabled:opacity-50"
                  >
                    Đúng trình độ {settings.preferredBand}: {dailyPlan.primary.titleVi} →
                  </button>
                )}
            </div>
          )
        ) : dailyPlan.primary ? (
          <div className="mt-auto flex flex-col gap-1.5">
            <button
              type="button"
              data-testid="daily-plan-primary-btn"
              disabled={isSessionLocked || launchingLesson}
              onClick={() => {
                void handleLaunchPlanItem(dailyPlan.primary!);
              }}
              className={`lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold disabled:opacity-50 ${
                hasActiveKey
                  ? 'border-transparent bg-[var(--accent-solid-bg)] text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)]'
                  : 'border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Luyện gợi ý hôm nay</span>
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export default HomeSpeakingHub;
