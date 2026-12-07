import { Bookmark, Flame, KeyRound, MessageSquare } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { QuickSetupBar } from '../components/QuickSetupBar';

const KeyVaultModal = lazy(() => import('../components/KeyVaultModal'));
const ByoContentModal = lazy(() => import('../components/ByoContentModal'));
const QuickPlacementModal = lazy(() => import('../components/QuickPlacementModal'));
const CustomLanguageModal = lazy(() => import('../components/CustomLanguageModal'));
const HomeSpeakingHub = lazy(() => import('../components/m4/HomeSpeakingHub'));
const CatalogBrowser = lazy(() => import('../components/m4/CatalogBrowser'));
const AiExamGeneratorModal = lazy(() => import('../components/m4/AiExamGeneratorModal'));

export interface HomeScreenProps {
  onOpenKeyVault?: () => void;
}

/**
 * Screen 1: Quick Setup & Home Overview (`DOC-03` §1).
 * Combines quick stats summary, Key Vault trigger, `QuickSetupBar`, and accessible lazy modals
 * rendered outside `<main inert>` so background landmarks are properly masked (`SPEC-UX-01`).
 */
export function HomeScreen({ onOpenKeyVault }: HomeScreenProps) {
  const sessions = useAppStore((s) => s.sessions);
  const mistakes = useAppStore((s) => s.mistakes);
  const phrasebook = useAppStore((s) => s.phrasebook);

  const [localVaultOpen, setLocalVaultOpen] = useState(false);
  const [isByoOpen, setIsByoOpen] = useState(false);
  const [isPlacementOpen, setIsPlacementOpen] = useState(false);
  const [isCustomLangOpen, setIsCustomLangOpen] = useState(false);
  const [isAiExamOpen, setIsAiExamOpen] = useState(false);

  const totalSessions = sessions.filter((s) => !s.deletedAt).length;
  const openMistakes = mistakes.filter((m) => m.status === 'open' && !m.deletedAt).length;
  const pinnedPhrases = phrasebook.filter((p) => !p.deletedAt).length;

  const handleOpenKeyVault = () => {
    if (onOpenKeyVault) {
      onOpenKeyVault();
      return;
    }
    setLocalVaultOpen(true);
  };

  const isLocalModalBlocking =
    (!onOpenKeyVault && localVaultOpen) ||
    isByoOpen ||
    isPlacementOpen ||
    isCustomLangOpen ||
    isAiExamOpen;

  return (
    <>
      <main
        tabIndex={-1}
        inert={isLocalModalBlocking ? true : undefined}
        aria-hidden={isLocalModalBlocking || undefined}
        className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-4 sm:py-5 focus:outline-none"
      >
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h1
              tabIndex={-1}
              className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl focus:outline-none"
            >
              {t('screens.home.title')}
            </h1>
            <p className="text-xs text-[var(--text-secondary)] sm:text-sm">
              {t('screens.home.subtitle')}
            </p>
          </div>

          <button
            type="button"
            onClick={handleOpenKeyVault}
            className="min-h-11 inline-flex shrink-0 items-center gap-2 rounded-full border border-[var(--border-control)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] [box-shadow:var(--shadow-card)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] sm:text-sm"
          >
            <KeyRound className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            <span>{t('screens.home.manageKeysCta')}</span>
          </button>
        </header>

        <section
          aria-label={t('screens.home.statsSummary')}
          className="grid grid-cols-3 divide-x divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] [box-shadow:var(--shadow-card)]"
        >
          <div className="flex min-w-0 flex-col gap-1 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3 sm:px-4 sm:py-3">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--tint-ai-bg)] sm:h-8 sm:w-8">
              <MessageSquare
                className="h-4 w-4 text-[var(--state-ai-speaking)]"
                aria-hidden="true"
              />
            </div>
            <div className="flex min-w-0 flex-col">
              <span
                data-testid="home-stat-sessions"
                className="tabular-nums text-base font-bold leading-tight text-[var(--text-primary)] sm:text-lg"
              >
                {totalSessions}
              </span>
              <span className="truncate text-[11px] leading-tight text-[var(--text-secondary)] sm:text-xs">
                {t('screens.home.totalSessions')}
              </span>
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-1 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3 sm:px-4 sm:py-3">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--tint-wait-bg)] sm:h-8 sm:w-8">
              <Flame className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
            </div>
            <div className="flex min-w-0 flex-col">
              <span
                data-testid="home-stat-mistakes"
                className="tabular-nums text-base font-bold leading-tight text-[var(--text-primary)] sm:text-lg"
              >
                {openMistakes}
              </span>
              <span className="truncate text-[11px] leading-tight text-[var(--text-secondary)] sm:text-xs">
                {t('screens.home.openMistakes')}
              </span>
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-1 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3 sm:px-4 sm:py-3">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--tint-success-bg)] sm:h-8 sm:w-8">
              <Bookmark className="h-4 w-4 text-[var(--state-success)]" aria-hidden="true" />
            </div>
            <div className="flex min-w-0 flex-col">
              <span
                data-testid="home-stat-phrases"
                className="tabular-nums text-base font-bold leading-tight text-[var(--text-primary)] sm:text-lg"
              >
                {pinnedPhrases}
              </span>
              <span className="truncate text-[11px] leading-tight text-[var(--text-secondary)] sm:text-xs">
                {t('screens.home.pinnedPhrases')}
              </span>
            </div>
          </div>
        </section>

        <Suspense
          fallback={
            <div
              aria-hidden="true"
              className="min-h-[252px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] [box-shadow:var(--shadow-card)] lg:min-h-[136px]"
            />
          }
        >
          <HomeSpeakingHub onOpenKeyVault={handleOpenKeyVault} />
        </Suspense>

        <QuickSetupBar
          onOpenKeyVault={handleOpenKeyVault}
          onOpenByo={() => setIsByoOpen(true)}
          onOpenPlacement={() => setIsPlacementOpen(true)}
          onOpenCustomLanguage={() => setIsCustomLangOpen(true)}
          onOpenAiExam={() => setIsAiExamOpen(true)}
        />

        <Suspense fallback={null}>
          <CatalogBrowser onOpenKeyVault={handleOpenKeyVault} />
        </Suspense>
      </main>

      <Suspense fallback={null}>
        {!onOpenKeyVault && localVaultOpen && (
          <KeyVaultModal isOpen={localVaultOpen} onClose={() => setLocalVaultOpen(false)} />
        )}
        {isByoOpen && <ByoContentModal isOpen={isByoOpen} onClose={() => setIsByoOpen(false)} />}
        {isPlacementOpen && (
          <QuickPlacementModal isOpen={isPlacementOpen} onClose={() => setIsPlacementOpen(false)} />
        )}
        {isCustomLangOpen && (
          <CustomLanguageModal
            isOpen={isCustomLangOpen}
            onClose={() => setIsCustomLangOpen(false)}
          />
        )}
        {isAiExamOpen && (
          <AiExamGeneratorModal isOpen={isAiExamOpen} onClose={() => setIsAiExamOpen(false)} />
        )}
      </Suspense>
    </>
  );
}
