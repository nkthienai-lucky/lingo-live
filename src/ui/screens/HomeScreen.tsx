import {
  Bookmark,
  Compass,
  FilePlus2,
  Flame,
  MessageSquare,
  Moon,
  Sun,
  Sunrise,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from 'react';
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

/** Time-of-day greeting above the Home title: a small, friendly touch that costs no data. */
function HomeHeading({ focusable = false }: { focusable?: boolean }) {
  const hour = new Date().getHours();
  const [greeting, Icon] =
    hour < 11
      ? [t('screens.home.greetingMorning'), Sunrise]
      : hour < 18
        ? [t('screens.home.greetingAfternoon'), Sun]
        : [t('screens.home.greetingEvening'), Moon];
  return (
    <header className="flex flex-col gap-1 pt-1">
      <p className="inline-flex items-center gap-1.5 self-start rounded-full border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-[var(--highlight)] px-2.5 py-0.5 text-xs font-bold text-[var(--ink)]">
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        {greeting}
      </p>
      <h1
        tabIndex={focusable ? -1 : undefined}
        className="text-2xl leading-tight tracking-tight text-[var(--text-primary)] sm:text-3xl focus:outline-none"
      >
        {t('screens.home.title')}
      </h1>
      <p className="text-sm text-[var(--text-secondary)]">{t('screens.home.subtitle')}</p>
    </header>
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
      <HomeHeading />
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
        <HomeHeading focusable />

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
          className="grid w-full grid-cols-3 gap-2 sm:gap-3"
        >
          {stats.map((stat, idx) => (
            <button
              key={stat.testId}
              type="button"
              onClick={() => openLibraryTab(stat.tab)}
              className={`ll-card ll-card--interactive lingo-press lingo-focusable lingo-rise flex min-h-11 flex-col items-start gap-1.5 p-3 text-left sm:p-4 ${stat.tint}`}
              style={{ '--i': idx } as CSSProperties}
            >
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-[var(--bg-surface)]"
                aria-hidden="true"
              >
                <stat.icon className={`h-4 w-4 ${stat.iconClass}`} />
              </span>
              <span
                data-testid={stat.testId}
                className="ll-display text-2xl leading-none tabular-nums text-[var(--text-primary)] sm:text-3xl"
              >
                {stat.value}
              </span>
              <span className="text-xs font-semibold leading-tight text-[var(--text-secondary)]">
                {stat.label}
              </span>
            </button>
          ))}
        </section>

        <div
          role="group"
          aria-label={t('screens.home.quickActions')}
          className="grid grid-cols-1 gap-2 sm:grid-cols-2"
        >
          <Button
            variant="secondary"
            className="justify-start rounded-2xl py-3"
            onClick={openPlacement}
            onPointerEnter={() => prefetchNow(loadPlacementModal)}
            onFocus={() => prefetchNow(loadPlacementModal)}
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--tint-ai-bg)]"
            >
              <Compass className="h-4 w-4 text-[var(--state-ai-speaking)]" />
            </span>
            <span>{t('components.quickSetupBar.placementCta')}</span>
          </Button>
          <Button
            variant="secondary"
            className="justify-start rounded-2xl py-3"
            onClick={() => setIsByoOpen(true)}
            onPointerEnter={() => prefetchNow(loadByoModal)}
            onFocus={() => prefetchNow(loadByoModal)}
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--tint-success-bg)]"
            >
              <FilePlus2 className="h-4 w-4 text-[var(--state-success)]" />
            </span>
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
