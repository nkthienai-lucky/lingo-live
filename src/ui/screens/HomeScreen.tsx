import { Bookmark, ChevronRight, Flame, MessageSquare } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { QuickSetupBar } from '../components/QuickSetupBar';

const KeyVaultModal = lazy(() => import('../components/KeyVaultModal'));
const ByoContentModal = lazy(() => import('../components/ByoContentModal'));
const QuickPlacementModal = lazy(() => import('../components/QuickPlacementModal'));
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
    (!onOpenKeyVault && localVaultOpen) || isByoOpen || isPlacementOpen || isAiExamOpen;

  return (
    <>
      <main
        tabIndex={-1}
        inert={isLocalModalBlocking ? true : undefined}
        aria-hidden={isLocalModalBlocking || undefined}
        className="mx-auto flex w-full max-w-5xl flex-col gap-3.5 px-4 py-3 pb-24 sm:gap-4 sm:py-4 sm:pb-10 focus:outline-none"
      >
        <header className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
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

          <section
            aria-label={t('screens.home.statsSummary')}
            className="grid w-full grid-cols-3 divide-x divide-[var(--border-subtle)]/70 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 [box-shadow:var(--shadow-control)] sm:inline-flex sm:w-fit sm:max-w-full sm:flex-wrap sm:items-center sm:gap-1 sm:divide-x-0 sm:rounded-full"
          >
            <button
              type="button"
              onClick={() => openLibraryTab('history')}
              className="lingo-press lingo-focusable group flex min-h-9 flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1.5 text-center text-xs hover:bg-[var(--bg-elevated)] sm:inline-flex sm:flex-row sm:justify-start sm:gap-1.5 sm:rounded-full sm:px-2.5 sm:py-1 sm:text-left"
            >
              <span className="inline-flex items-center gap-1.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[var(--tint-ai-bg)]">
                  <MessageSquare
                    className="h-3 w-3 text-[var(--state-ai-speaking)]"
                    aria-hidden="true"
                  />
                </span>
                <span
                  data-testid="home-stat-sessions"
                  className="tabular-nums font-bold text-[var(--text-primary)]"
                >
                  {totalSessions}
                </span>
              </span>
              <span className="text-[11px] leading-tight text-[var(--text-secondary)]">
                {t('screens.home.totalSessions')}
              </span>
              <ChevronRight
                className="hidden h-3.5 w-3.5 text-[var(--text-secondary)] opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100 sm:block"
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => openLibraryTab('mistakes')}
              className="lingo-press lingo-focusable group flex min-h-9 flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1.5 text-center text-xs hover:bg-[var(--bg-elevated)] sm:inline-flex sm:flex-row sm:justify-start sm:gap-1.5 sm:rounded-full sm:px-2.5 sm:py-1 sm:text-left"
            >
              <span className="inline-flex items-center gap-1.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[var(--tint-wait-bg)]">
                  <Flame className="h-3 w-3 text-[var(--state-waiting)]" aria-hidden="true" />
                </span>
                <span
                  data-testid="home-stat-mistakes"
                  className="tabular-nums font-bold text-[var(--text-primary)]"
                >
                  {openMistakes}
                </span>
              </span>
              <span className="text-[11px] leading-tight text-[var(--text-secondary)]">
                {t('screens.home.openMistakes')}
              </span>
              <ChevronRight
                className="hidden h-3.5 w-3.5 text-[var(--text-secondary)] opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100 sm:block"
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => openLibraryTab('phrasebook')}
              className="lingo-press lingo-focusable group flex min-h-9 flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1.5 text-center text-xs hover:bg-[var(--bg-elevated)] sm:inline-flex sm:flex-row sm:justify-start sm:gap-1.5 sm:rounded-full sm:px-2.5 sm:py-1 sm:text-left"
            >
              <span className="inline-flex items-center gap-1.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[var(--tint-success-bg)]">
                  <Bookmark className="h-3 w-3 text-[var(--state-success)]" aria-hidden="true" />
                </span>
                <span
                  data-testid="home-stat-phrases"
                  className="tabular-nums font-bold text-[var(--text-primary)]"
                >
                  {pinnedPhrases}
                </span>
              </span>
              <span className="text-[11px] leading-tight text-[var(--text-secondary)]">
                {t('screens.home.pinnedPhrases')}
              </span>
              <ChevronRight
                className="hidden h-3.5 w-3.5 text-[var(--text-secondary)] opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100 sm:block"
                aria-hidden="true"
              />
            </button>
          </section>
        </header>

        <QuickSetupBar
          onOpenKeyVault={handleOpenKeyVault}
          onOpenByo={() => setIsByoOpen(true)}
          onOpenPlacement={() => setIsPlacementOpen(true)}
          onOpenAiExam={() => setIsAiExamOpen(true)}
        />

        <Suspense
          fallback={
            <div
              aria-hidden="true"
              className="grid min-h-[260px] grid-cols-1 gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-4 [box-shadow:var(--shadow-card)] lg:min-h-[208px] lg:grid-cols-12"
            >
              <div className="lingo-shimmer min-h-[140px] rounded-xl lg:col-span-7" />
              <div className="lingo-shimmer min-h-[112px] rounded-xl lg:col-span-5" />
            </div>
          }
        >
          <HomeSpeakingHub onOpenKeyVault={handleOpenKeyVault} />
        </Suspense>

        <Suspense
          fallback={
            <div
              aria-hidden="true"
              className="flex min-h-[420px] flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 [box-shadow:var(--shadow-card)]"
            >
              <div className="lingo-shimmer h-6 w-56 rounded-lg" />
              <div className="lingo-shimmer h-11 w-full rounded-xl" />
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="lingo-shimmer h-36 rounded-xl" />
                <div className="lingo-shimmer h-36 rounded-xl" />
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
        {isAiExamOpen && (
          <AiExamGeneratorModal isOpen={isAiExamOpen} onClose={() => setIsAiExamOpen(false)} />
        )}
      </Suspense>
    </>
  );
}
