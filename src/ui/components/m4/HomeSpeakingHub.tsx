import { useEffect, useMemo, useState } from 'react';
import { modeFamilyOf } from '../../../core/scoring/modeFamily';
import { InlineAlert } from '../ui/InlineAlert';
import '../../../locales/lazy/home';
import type { DailyPlanItem } from '../../../core/scoring/DailySpeakingPlanner';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { useOnboardingStore } from '../../../state/onboardingStore';
import { useSessionStore } from '../../../state/sessionStore';
import { useUiEphemeralStore } from '../../../state/uiEphemeralStore';
import { canReloadNow } from '../../utils/reloadApp';
import { formatUiError } from '../../utils/formatUiError';
import { formatTrainingModeLabel } from '../../utils/languageHelpers';
import { DailyProgress } from '../home/DailyProgress';
import { FirstSessionCard } from '../home/FirstSessionCard';
import { FIRST_SESSION_MIN_SPEAKING_SEC } from '../onboarding/OnboardingChecklist';
import { HomeHero, type HeroView } from '../home/HomeHero';
import { launchPlanItem, lessonToPlanItem, startCurrentSetup } from '../home/launchPlanItem';
import { MoreSuggestions } from '../home/MoreSuggestions';
import { QuickReviewCard } from '../home/QuickReviewCard';
import { WeeklyGoalLine } from '../home/WeeklyGoalLine';
import { StartBlockedSheet, type BlockedKind } from '../home/StartBlockedSheet';
import { getStartBlock, unlockAudioOnGesture } from '../home/startGuard';
import { useHomePlan } from '../home/useHomePlan';
import { useSetupAxes } from '../setup/useSetupAxes';

/** Rough length of a session per mode when the lesson has no `estimatedMinutes`. */
const SETUP_MINUTES: Partial<Record<string, number>> = { exam_sim: 10, diary: 2, drill_432: 9 };
const DEFAULT_SETUP_MINUTES = 5;

export interface HomeSpeakingHubProps {
  onOpenKeyVault?: () => void;
  /** Opens the setup sheet; `onApplied` runs after the learner applied a new setup. */
  onOpenSetup?: (opts?: { onApplied?: () => void }) => void;
  onOpenByo?: () => void;
}

/**
 * Lazy Home content (`SPEC-P4-M4` §3.2, UX v2): one hero with the only primary CTA, today's goal
 * (or the first-session card), one quick-review card and a short list of other suggestions.
 */
export function HomeSpeakingHub({ onOpenKeyVault, onOpenSetup, onOpenByo }: HomeSpeakingHubProps) {
  const sessions = useAppStore((s) => s.sessions);
  const settings = useAppStore((s) => s.settings);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const openLibraryTab = useAppStore((s) => s.openLibraryTab);
  const sessionState = useSessionStore((s) => s.sessionState);

  const view = useSetupAxes();
  const { plan, pathLanguage, nextLesson, pathError, retryPath, minutesFor } = useHomePlan();

  // Kept outside the component so the choice survives Home remounting after a trip to Explore.
  const heroSource = useUiEphemeralStore((s) => s.heroSource);
  const setHeroSource = useUiEphemeralStore((s) => s.setHeroSource);
  const [blocked, setBlocked] = useState<BlockedKind | null>(null);
  const [isLaunching, setIsLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);

  // A lesson picked while Home is open (BYO modal, placement, ...) must become what the hero starts;
  // otherwise "Nói ngay" would silently launch today's suggestion instead of the lesson just chosen.
  const selectionKey = `${view.activeScenario?.id ?? ''}|${view.activeCatalogSituation?.id ?? ''}|${view.selectedExam?.id ?? ''}`;
  useEffect(() => {
    const { heroSelectionKey, setHeroSelectionKey } = useUiEphemeralStore.getState();
    if (heroSelectionKey === selectionKey) {
      return;
    }
    setHeroSelectionKey(selectionKey);
    // First sight of a selection only records it; a change (also while Home was unmounted) is a pick.
    if (heroSelectionKey !== null && !isLaunching) {
      setHeroSource('setup');
    }
  }, [selectionKey, isLaunching, setHeroSource]);

  const isFirstSession = useMemo(() => sessions.every((session) => session.deletedAt), [sessions]);
  // The onboarding checklist stays until a session with >= 60s of speaking exists (`UX-NAV-09`).
  const showChecklist = useMemo(
    () =>
      sessions.every(
        (session) =>
          session.deletedAt || session.activeSpeakingSec < FIRST_SESSION_MIN_SPEAKING_SEC,
      ),
    [sessions],
  );
  const isGrading = sessionState === 'Evaluating';

  const heroPlanItem = heroSource === 'plan' ? plan.primary : null;
  const hero: HeroView = useMemo(() => {
    if (heroPlanItem) {
      const modeLabel = formatTrainingModeLabel(heroPlanItem.mode);
      return {
        source: 'plan',
        title: heroPlanItem.titleVi,
        levelLabel: heroPlanItem.targetBand,
        modeLabel,
        family: modeFamilyOf(heroPlanItem.mode),
        minutes: minutesFor(heroPlanItem),
        configSummary: t('uxHome.hero.configChipSummary', {
          language: heroPlanItem.language.toUpperCase(),
          band: heroPlanItem.targetBand,
          mode: modeLabel,
        }),
      };
    }
    const modeLabel = formatTrainingModeLabel(view.mode);
    return {
      source: 'setup',
      title:
        view.activeCatalogSituation?.titleVi ??
        view.activeScenario?.titleVi ??
        view.selectedExam?.titleVi ??
        t('uxHome.hero.freeTalk'),
      levelLabel: view.band,
      modeLabel,
      family: modeFamilyOf(view.mode),
      minutes: SETUP_MINUTES[view.mode] ?? DEFAULT_SETUP_MINUTES,
      configSummary: t('uxHome.hero.configChipSummary', {
        language: view.language.toUpperCase(),
        band: view.band,
        mode: modeLabel,
      }),
    };
  }, [heroPlanItem, minutesFor, view]);

  /** Shared guard for every start button: audio unlock first, then explain or fix instead of disabling. */
  const guardedStart = (run: () => void, checkSetup: boolean, label: string = hero.title) => {
    unlockAudioOnGesture();
    const block = getStartBlock(checkSetup ? view.invalidReason : null);
    if (block === null) {
      run();
      return;
    }
    if (block.kind === 'busy') {
      // The store refuses and explains with a toast; stay on Home so the grade keeps running.
      void useSessionStore.getState().startSession();
    } else if (block.kind === 'no_key') {
      // `UX-NAV-08`: remember what the learner asked for; the key vault offers "Tiếp tục" after saving
      // and a NEW tap runs it (never auto-start after an await, `ADR-002`).
      useOnboardingStore
        .getState()
        .setPendingIntent({ label, run: () => guardedStart(run, false, label) });
      onOpenKeyVault?.();
    } else {
      setBlocked(block);
    }
  };

  const runPlanItem = (item: DailyPlanItem) => {
    setLaunchError(null);
    setIsLaunching(true);
    launchPlanItem(item)
      .catch((err: unknown) => setLaunchError(formatUiError(err)))
      .finally(() => setIsLaunching(false));
  };

  const handleHeroStart = () => {
    guardedStart(() => {
      if (heroPlanItem) {
        runPlanItem(heroPlanItem);
      } else {
        startCurrentSetup();
      }
    }, heroPlanItem === null);
  };

  const handleLaunchItem = (item: DailyPlanItem) => guardedStart(() => runPlanItem(item), false);

  const closeBlocked = () => setBlocked(null);

  const reviewDrill =
    plan.quickDrills.find((d) => d.kind === 'mistake_drill') ??
    plan.quickDrills.find((d) => d.kind === 'phrase_drill') ??
    null;
  const otherDrills = plan.quickDrills.filter((d) => d.id !== reviewDrill?.id).slice(0, 2);
  const nextLessonItem =
    nextLesson && nextLesson.id !== heroPlanItem?.lessonId
      ? lessonToPlanItem(nextLesson, pathLanguage)
      : null;
  const hasReview = plan.dueMistakesCount > 0 || plan.duePhrasesCount > 0;

  return (
    <div data-testid="home-speaking-hub" className="flex flex-col gap-3.5">
      <HomeHero
        hero={hero}
        isLaunching={isLaunching}
        isGrading={isGrading}
        needsKey={!view.hasActiveKey}
        canReturnToPlan={heroSource === 'setup' && plan.primary !== null}
        onStart={handleHeroStart}
        onChangeLesson={() => setActiveScreen('explore')}
        onOpenSetup={() => onOpenSetup?.({ onApplied: () => setHeroSource('setup') })}
        onReturnToPlan={() => setHeroSource('plan')}
      />
      {launchError && (
        <InlineAlert tone="danger" className="text-sm">
          {launchError}
        </InlineAlert>
      )}

      {showChecklist && <FirstSessionCard />}
      {!isFirstSession && (
        <>
          <DailyProgress showStreak />
          <WeeklyGoalLine />
        </>
      )}

      {hasReview && (
        <QuickReviewCard
          language={settings.preferredLanguage}
          dueMistakes={plan.dueMistakesCount}
          duePhrases={plan.duePhrasesCount}
          drill={reviewDrill}
          isLaunching={isLaunching}
          onLaunch={handleLaunchItem}
          onOpenMistakes={() => openLibraryTab('mistakes')}
        />
      )}

      <MoreSuggestions
        nextLesson={nextLessonItem}
        drills={otherDrills}
        weakestAxis={plan.weakestAxis}
        weakestScorePct={plan.weakestScorePct}
        pathError={pathError}
        isLaunching={isLaunching}
        onLaunch={handleLaunchItem}
        onRetryPath={retryPath}
        onOpenProgress={() => openLibraryTab('progress')}
      />

      <StartBlockedSheet
        block={blocked}
        onClose={closeBlocked}
        onOpenHttps={() => {
          closeBlocked();
          if (canReloadNow()) {
            window.location.assign(window.location.href.replace(/^http:/, 'https:'));
          }
        }}
        onOpenMistakes={() => {
          closeBlocked();
          openLibraryTab('mistakes');
        }}
        onOpenSetup={() => {
          closeBlocked();
          onOpenSetup?.({ onApplied: () => setHeroSource('setup') });
        }}
        onOpenByo={() => {
          closeBlocked();
          onOpenByo?.();
        }}
      />
    </div>
  );
}

export default HomeSpeakingHub;
