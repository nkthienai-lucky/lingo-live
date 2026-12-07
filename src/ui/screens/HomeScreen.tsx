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
        className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-6 focus:outline-none"
      >
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1
              tabIndex={-1}
              className="text-2xl font-bold text-[var(--text-primary)] focus:outline-none"
            >
              {t('screens.home.title')}
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">{t('screens.home.subtitle')}</p>
          </div>

          <button
            type="button"
            onClick={handleOpenKeyVault}
            className="min-h-11 inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
          >
            <KeyRound className="h-4 w-4 text-[var(--state-ai-speaking)]" aria-hidden="true" />
            <span>{t('screens.home.manageKeysCta')}</span>
          </button>
        </header>

        <section
          aria-label={t('screens.home.statsSummary')}
          className="grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          <div className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
            <MessageSquare
              className="h-5 w-5 shrink-0 text-[var(--state-ai-speaking)]"
              aria-hidden="true"
            />
            <div className="flex flex-col">
              <span
                data-testid="home-stat-sessions"
                className="tabular-nums text-lg font-bold text-[var(--text-primary)]"
              >
                {totalSessions}
              </span>
              <span className="text-xs text-[var(--text-secondary)]">
                {t('screens.home.totalSessions')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
            <Flame className="h-5 w-5 shrink-0 text-[var(--state-waiting)]" aria-hidden="true" />
            <div className="flex flex-col">
              <span
                data-testid="home-stat-mistakes"
                className="tabular-nums text-lg font-bold text-[var(--text-primary)]"
              >
                {openMistakes}
              </span>
              <span className="text-xs text-[var(--text-secondary)]">
                {t('screens.home.openMistakes')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
            <Bookmark className="h-5 w-5 shrink-0 text-[var(--state-success)]" aria-hidden="true" />
            <div className="flex flex-col">
              <span
                data-testid="home-stat-phrases"
                className="tabular-nums text-lg font-bold text-[var(--text-primary)]"
              >
                {pinnedPhrases}
              </span>
              <span className="text-xs text-[var(--text-secondary)]">
                {t('screens.home.pinnedPhrases')}
              </span>
            </div>
          </div>
        </section>

        <Suspense fallback={null}>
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
