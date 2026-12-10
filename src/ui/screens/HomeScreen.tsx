import { Bookmark, Compass, FilePlus2, Flame, MessageSquare } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { t } from '../../locales';
import type { LibraryTabId } from '../../core/storage/types';
import { useAppStore } from '../../state/appStore';
import { useOnboardingStore } from '../../state/onboardingStore';
import { Button } from '../components/ui/Button';
// Eager on purpose: for a first-time visitor this card's text is the largest paint (LCP). Behind a lazy
// boundary it waited for the hub chunk and appeared ~300 ms later than on `main`.
import { HomeKeyCards } from '../components/onboarding/HomeKeyCards';
import { prefetchNow, prefetchOnIdle } from '../utils/prefetch';

const loadSetupSheet = () => import('../components/setup/SetupSheet');
const loadByoModal = () => import('../components/ByoContentModal');
const loadPlacementModal = () => import('../components/QuickPlacementModal');
const loadAiExamModal = () => import('../components/m4/AiExamGeneratorModal');
const loadHub = () => import('../components/m4/HomeSpeakingHub');

const KeyVaultModal = lazy(() => import('../components/KeyVaultModal'));
const ByoContentModal = lazy(loadByoModal);
const QuickPlacementModal = lazy(loadPlacementModal);
const HomeSpeakingHub = lazy(loadHub);
const FirstRunWizard = lazy(() => import('../components/onboarding/FirstRunWizard'));
const TryWithoutKey = lazy(() => import('../components/onboarding/TryWithoutKey'));
const SetupSheet = lazy(loadSetupSheet);
const AiExamGeneratorModal = lazy(loadAiExamModal);

/** Reserves the hub's height (measured) so its late arrival never shifts the content below it. */
function HubFallback() {
  return (
    <div
      role="status"
      aria-label={t('uxHome.hubLoading')}
      className="flex min-h-[640px] flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:min-h-[600px] [box-shadow:var(--shadow-card)]"
    >
      <div className="lingo-shimmer h-5 w-24 rounded-lg" />
      <div className="lingo-shimmer h-7 w-3/4 rounded-lg" />
      <div className="lingo-shimmer mt-auto h-12 w-full rounded-xl" />
    </div>
  );
}

/**
 * First paint of a brand-new visitor (`isReturningVisitor()` is false), shown while the database is
 * still opening: such a visitor has no key by definition, so the first-run card can appear without
 * waiting for boot. Actions stay inert until the real Home replaces this with identical layout.
 */
export function FirstVisitHome() {
  const noop = () => undefined;
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-3.5 px-4 py-3 pb-24 sm:gap-4 sm:py-4 sm:pb-10 focus:outline-none">
      <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
        {t('screens.home.title')}
      </h1>
      <HomeKeyCards
        showFirstRun
        inert
        onOpenWizard={noop}
        onOpenTrial={noop}
        onOpenKeyVault={noop}
        onDismissFirstRun={noop}
      />
      <HubFallback />
    </main>
  );
}

export interface HomeScreenProps {
  onOpenKeyVault?: () => void;
}

interface SetupRequest {
  onApplied?: () => void;
}

interface StatTile {
  testId: string;
  label: string;
  value: number;
  tab: LibraryTabId;
  tint: string;
  icon: typeof MessageSquare;
  iconClass: string;
}

/**
 * Screen 1: Home (`DOC-03` §1, UX v2). A light, eager shell (title, stats, key prompt, secondary
 * links) around the lazy hub that holds the hero and its single primary CTA. The 4-axis setup lives
 * in the lazy `SetupSheet`, so none of it ships in the entry chunk. Modals render outside
 * `<main inert>` so background landmarks stay masked (`SPEC-UX-01`).
 */
export function HomeScreen({ onOpenKeyVault }: HomeScreenProps) {
  const sessions = useAppStore((s) => s.sessions);
  const mistakes = useAppStore((s) => s.mistakes);
  const phrasebook = useAppStore((s) => s.phrasebook);
  const apiKeys = useAppStore((s) => s.apiKeys);
  const activeKeyId = useAppStore((s) => s.activeKeyId);
  const openLibraryTab = useAppStore((s) => s.openLibraryTab);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);

  const [localVaultOpen, setLocalVaultOpen] = useState(false);
  const [isByoOpen, setIsByoOpen] = useState(false);
  const [isPlacementOpen, setIsPlacementOpen] = useState(false);
  const [isAiExamOpen, setIsAiExamOpen] = useState(false);
  const [setupRequest, setSetupRequest] = useState<SetupRequest | null>(null);
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [isTrialOpen, setIsTrialOpen] = useState(false);
  const firstRunDismissed = useOnboardingStore((s) => s.firstRunDismissed);
  const dismissFirstRun = useOnboardingStore((s) => s.dismissFirstRun);
  const keyVaultRequest = useOnboardingStore((s) => s.keyVaultRequest);
  const placementRequest = useOnboardingStore((s) => s.placementRequest);
  const preferredBand = useAppStore((s) => s.settings.preferredBand);
  const bandAtPlacementOpenRef = useRef<string | null>(null);

  useEffect(() => prefetchOnIdle([loadSetupSheet, loadByoModal, loadPlacementModal]), []);

  const hasActiveKey = apiKeys.some((item) => item.id === activeKeyId || item.isActive);
  const hasLiveSession = sessions.some((s) => !s.deletedAt);
  const showFirstRun = !hasActiveKey && !hasLiveSession && !firstRunDismissed;
  const stats: StatTile[] = [
    {
      testId: 'home-stat-sessions',
      label: t('screens.home.totalSessions'),
      value: sessions.filter((s) => !s.deletedAt).length,
      tab: 'history',
      tint: 'bg-[var(--tint-ai-bg)]',
      icon: MessageSquare,
      iconClass: 'text-[var(--state-ai-speaking)]',
    },
    {
      testId: 'home-stat-mistakes',
      label: t('screens.home.openMistakes'),
      value: mistakes.filter((m) => m.status === 'open' && !m.deletedAt).length,
      tab: 'mistakes',
      tint: 'bg-[var(--tint-wait-bg)]',
      icon: Flame,
      iconClass: 'text-[var(--state-waiting)]',
    },
    {
      testId: 'home-stat-phrases',
      label: t('screens.home.pinnedPhrases'),
      value: phrasebook.filter((p) => !p.deletedAt).length,
      tab: 'phrasebook',
      tint: 'bg-[var(--tint-success-bg)]',
      icon: Bookmark,
      iconClass: 'text-[var(--state-success)]',
    },
  ];

  const handleOpenKeyVault = () => {
    if (onOpenKeyVault) {
      onOpenKeyVault();
      return;
    }
    setLocalVaultOpen(true);
  };

  // Checklist steps ask Home (owner of the modals) to open them (`UX-NAV-09`).
  const seenRequestsRef = useRef({ key: keyVaultRequest, placement: placementRequest });
  useEffect(() => {
    if (keyVaultRequest !== seenRequestsRef.current.key) {
      seenRequestsRef.current.key = keyVaultRequest;
      handleOpenKeyVault();
    }
    if (placementRequest !== seenRequestsRef.current.placement) {
      seenRequestsRef.current.placement = placementRequest;
      openPlacement();
    }
  });

  const openPlacement = () => {
    bandAtPlacementOpenRef.current = preferredBand;
    setIsPlacementOpen(true);
  };
  const closePlacement = () => {
    setIsPlacementOpen(false);
    if (
      bandAtPlacementOpenRef.current !== null &&
      bandAtPlacementOpenRef.current !== preferredBand
    ) {
      useOnboardingStore.getState().confirmLevel();
    }
    bandAtPlacementOpenRef.current = null;
  };

  const isLocalModalBlocking =
    (!onOpenKeyVault && localVaultOpen) ||
    isByoOpen ||
    isPlacementOpen ||
    isAiExamOpen ||
    isWizardOpen ||
    isTrialOpen ||
    setupRequest !== null;

  return (
    <>
      <main
        tabIndex={-1}
        inert={isLocalModalBlocking ? true : undefined}
        aria-hidden={isLocalModalBlocking || undefined}
        className="mx-auto flex w-full max-w-3xl flex-col gap-3.5 px-4 py-3 pb-24 sm:gap-4 sm:py-4 sm:pb-10 focus:outline-none"
      >
        <h1
          tabIndex={-1}
          className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl focus:outline-none"
        >
          {t('screens.home.title')}
        </h1>

        {!hasActiveKey && (
          <HomeKeyCards
            showFirstRun={showFirstRun}
            onOpenWizard={() => setIsWizardOpen(true)}
            onOpenTrial={() => setIsTrialOpen(true)}
            onOpenKeyVault={handleOpenKeyVault}
            onDismissFirstRun={dismissFirstRun}
          />
        )}
        <Suspense fallback={<HubFallback />}>
          <HomeSpeakingHub
            onOpenKeyVault={handleOpenKeyVault}
            onOpenSetup={(opts) => setSetupRequest(opts ?? {})}
            onOpenByo={() => setIsByoOpen(true)}
          />
        </Suspense>

        <section
          aria-label={t('screens.home.statsSummary')}
          className="grid w-full grid-cols-3 divide-x divide-[var(--border-subtle)]/70 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 [box-shadow:var(--shadow-control)]"
        >
          {stats.map((stat) => (
            <button
              key={stat.testId}
              type="button"
              onClick={() => openLibraryTab(stat.tab)}
              className="lingo-press lingo-focusable flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1.5 text-center hover:bg-[var(--bg-elevated)]"
            >
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md ${stat.tint}`}
                >
                  <stat.icon className={`h-3 w-3 ${stat.iconClass}`} aria-hidden="true" />
                </span>
                <span
                  data-testid={stat.testId}
                  className="text-sm font-bold tabular-nums text-[var(--text-primary)]"
                >
                  {stat.value}
                </span>
              </span>
              <span className="text-xs leading-tight text-[var(--text-secondary)]">
                {stat.label}
              </span>
            </button>
          ))}
        </section>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button
            variant="ghost"
            className="justify-start"
            onClick={openPlacement}
            onPointerEnter={() => prefetchNow(loadPlacementModal)}
            onFocus={() => prefetchNow(loadPlacementModal)}
          >
            <Compass className="h-4 w-4 text-[var(--state-ai-speaking)]" aria-hidden="true" />
            <span>{t('components.quickSetupBar.placementCta')}</span>
          </Button>
          <Button
            variant="ghost"
            className="justify-start"
            onClick={() => setIsByoOpen(true)}
            onPointerEnter={() => prefetchNow(loadByoModal)}
            onFocus={() => prefetchNow(loadByoModal)}
          >
            <FilePlus2 className="h-4 w-4 text-[var(--state-success)]" aria-hidden="true" />
            <span>{t('components.quickSetupBar.byoCta')}</span>
          </Button>
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
          {t('components.quickSetupBar.headphoneTip')}
        </p>
      </main>

      <Suspense fallback={null}>
        {!onOpenKeyVault && localVaultOpen && (
          <KeyVaultModal isOpen={localVaultOpen} onClose={() => setLocalVaultOpen(false)} />
        )}
        {isByoOpen && <ByoContentModal isOpen={isByoOpen} onClose={() => setIsByoOpen(false)} />}
        {isPlacementOpen && (
          <QuickPlacementModal isOpen={isPlacementOpen} onClose={closePlacement} />
        )}
        {isAiExamOpen && (
          <AiExamGeneratorModal isOpen={isAiExamOpen} onClose={() => setIsAiExamOpen(false)} />
        )}
        {isWizardOpen && (
          <FirstRunWizard
            isOpen
            onClose={() => setIsWizardOpen(false)}
            onOpenPlacement={openPlacement}
            onTry={() => setIsTrialOpen(true)}
          />
        )}
        {isTrialOpen && (
          <TryWithoutKey
            isOpen
            onClose={() => setIsTrialOpen(false)}
            onOpenKeyVault={handleOpenKeyVault}
          />
        )}
        {setupRequest && (
          <SetupSheet
            isOpen
            onClose={() => setSetupRequest(null)}
            onApplied={setupRequest.onApplied}
            onChangeLesson={() => {
              setSetupRequest(null);
              setActiveScreen('explore');
            }}
            onOpenAiExam={() => {
              setSetupRequest(null);
              setIsAiExamOpen(true);
            }}
          />
        )}
      </Suspense>
    </>
  );
}
