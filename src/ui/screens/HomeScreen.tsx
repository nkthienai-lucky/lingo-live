import { Bookmark, ChevronRight, Flame, MessageSquare } from 'lucide-react';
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
  const openLibraryTab = useAppStore((s) => s.openLibraryTab);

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
        className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-4 pb-24 sm:py-5 sm:pb-10 focus:outline-none"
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
        </header>

        <section
          aria-label={t('screens.home.statsSummary')}
          className="grid grid-cols-3 divide-x divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] [box-shadow:var(--shadow-card)]"
        >
          <button
            type="button"
            onClick={() => openLibraryTab('history')}
            className="group flex min-w-0 flex-col items-center gap-1 px-2.5 py-2.5 text-center transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring-focus)] sm:flex-row sm:items-center sm:gap-3 sm:px-4 sm:py-3 sm:text-left"
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--tint-ai-bg)] sm:h-8 sm:w-8">
              <MessageSquare
                className="h-4 w-4 text-[var(--state-ai-speaking)]"
                aria-hidden="true"
              />
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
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
            <ChevronRight
              className="hidden h-4 w-4 shrink-0 text-[var(--text-secondary)] opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100 sm:block"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => openLibraryTab('mistakes')}
            className="group flex min-w-0 flex-col items-center gap-1 px-2.5 py-2.5 text-center transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring-focus)] sm:flex-row sm:items-center sm:gap-3 sm:px-4 sm:py-3 sm:text-left"
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--tint-wait-bg)] sm:h-8 sm:w-8">
              <Flame className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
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
            <ChevronRight
              className="hidden h-4 w-4 shrink-0 text-[var(--text-secondary)] opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100 sm:block"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => openLibraryTab('phrasebook')}
            className="group flex min-w-0 flex-col items-center gap-1 px-2.5 py-2.5 text-center transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring-focus)] sm:flex-row sm:items-center sm:gap-3 sm:px-4 sm:py-3 sm:text-left"
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--tint-success-bg)] sm:h-8 sm:w-8">
              <Bookmark className="h-4 w-4 text-[var(--state-success)]" aria-hidden="true" />
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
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
            <ChevronRight
              className="hidden h-4 w-4 shrink-0 text-[var(--text-secondary)] opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100 sm:block"
              aria-hidden="true"
            />
          </button>
        </section>

        <Suspense
          fallback={
            <div
              aria-hidden="true"
              className="min-h-[300px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] [box-shadow:var(--shadow-card)] lg:min-h-[224px]"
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

        <Suspense
          fallback={
            <div
              aria-hidden="true"
              className="flex min-h-[420px] flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 [box-shadow:var(--shadow-card)]"
            >
              <div className="h-6 w-56 rounded-lg bg-[var(--bg-elevated)]" />
              <div className="h-11 w-full rounded-xl bg-[var(--bg-elevated)]" />
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="h-36 rounded-xl bg-[var(--bg-elevated)]" />
                <div className="h-36 rounded-xl bg-[var(--bg-elevated)]" />
              </div>
            </div>
          }
        >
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
