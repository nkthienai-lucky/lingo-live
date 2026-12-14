import '../../locales/lazy/nav';
import { BookOpenCheck, Compass, GraduationCap, Library } from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';
import { t } from '../../locales';
import { selectAllExamsForLanguage, useAppStore } from '../../state/appStore';
import { useToastStore } from '../../state/toastStore';
import { useUiEphemeralStore, type ExploreTab } from '../../state/uiEphemeralStore';
import { DEFAULT_BAND_BY_EXAM_TYPE } from '../components/m4/catalogDisplay';
import CatalogBrowser from '../components/m4/CatalogBrowser';
import { Tabs, type TabItem } from '../components/ui/Tabs';
import { useRememberedScroll } from '../nav/useRememberedScroll';
import { formatUiError } from '../utils/formatUiError';

const KeyVaultModal = lazy(() => import('../components/KeyVaultModal'));
const StudyPathPanel = lazy(() => import('../components/m3/StudyPathPanel'));

export interface ExploreScreenProps {
  onOpenKeyVault?: () => void;
}

function ExamsPanel() {
  const manifest = useAppStore((s) => s.manifest);
  const settings = useAppStore((s) => s.settings);
  const selectedExamId = useAppStore((s) => s.selectedExamId);
  const selectSetupAxis = useAppStore((s) => s.selectSetupAxis);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const exams = useMemo(
    () => selectAllExamsForLanguage(manifest, settings, settings.preferredLanguage),
    [manifest, settings],
  );

  const pick = async (exam: (typeof exams)[number]) => {
    try {
      await selectSetupAxis({
        language: exam.language,
        track: 'exam',
        band: DEFAULT_BAND_BY_EXAM_TYPE[exam.examType],
        examId: exam.id,
      });
      useToastStore.getState().push({
        tone: 'success',
        message: t('uxNav.explore.exams.pickedToast', { title: exam.titleVi }),
      });
    } catch (err) {
      useToastStore.getState().push({
        tone: 'warning',
        message: `${t('uxNav.explore.exams.pickFailed')} ${formatUiError(err)}`,
      });
    }
  };

  return (
    <section
      aria-labelledby="explore-exams-title"
      data-testid="explore-exams"
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-4 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-col gap-1">
        <h2 id="explore-exams-title" className="text-base font-bold text-[var(--text-primary)]">
          {t('uxNav.explore.exams.title')}
        </h2>
        <p className="text-xs text-[var(--text-secondary)]">{t('uxNav.explore.exams.intro')}</p>
      </div>
      {exams.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-secondary)]">
          {t('uxNav.explore.exams.empty')}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {exams.map((exam) => {
            const isSelected = exam.id === selectedExamId;
            return (
              <li
                key={exam.id}
                data-testid={`explore-exam-${exam.id}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/80 p-3"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                    {exam.titleVi}
                  </span>
                  <span className="text-xs text-[var(--text-secondary)]">
                    {exam.source === 'custom'
                      ? t('uxNav.explore.exams.custom')
                      : t('uxNav.explore.exams.builtin')}
                  </span>
                </div>
                <button
                  type="button"
                  data-testid={`explore-exam-select-${exam.id}`}
                  aria-pressed={isSelected}
                  onClick={() => void pick(exam)}
                  className={`lingo-press lingo-focusable min-h-11 shrink-0 rounded-xl border px-3.5 text-xs font-semibold ${
                    isSelected
                      ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                      : 'border-[var(--border-chip)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-recessed)]'
                  }`}
                >
                  {isSelected ? t('uxNav.explore.exams.selected') : t('uxNav.explore.exams.select')}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        data-testid="explore-exams-go-speak"
        onClick={() => setActiveScreen('home')}
        className="lingo-press lingo-focusable min-h-11 self-start rounded-xl border border-[var(--accent-text)]/40 bg-[var(--tint-brand-bg)] px-4 text-sm font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-solid-bg)] hover:text-on-accent"
      >
        {t('uxNav.explore.exams.goSpeak')}
      </button>
    </section>
  );
}

/**
 * Tab "Khám phá" (`OD-05`): situation catalog, the 15-lesson study path and mock exams. Lazy chunk;
 * the catalog is fetched only once this screen mounts (`UX-NAV-31`), and its filters, page and
 * scroll offset are remembered for the session (`UX-NAV-07`).
 */
export function ExploreScreen({ onOpenKeyVault }: ExploreScreenProps) {
  const settings = useAppStore((s) => s.settings);
  const tab = useUiEphemeralStore((s) => s.exploreTab);
  const setTab = useUiEphemeralStore((s) => s.setExploreTab);
  const [localVaultOpen, setLocalVaultOpen] = useState(false);
  useRememberedScroll('explore');

  const handleOpenKeyVault = () => {
    if (onOpenKeyVault) {
      onOpenKeyVault();
      return;
    }
    setLocalVaultOpen(true);
  };

  const tabs: Array<TabItem<ExploreTab>> = [
    { id: 'catalog', label: t('uxNav.explore.tab.catalog'), icon: Library },
    { id: 'path', label: t('uxNav.explore.tab.path'), icon: Compass },
    { id: 'exams', label: t('uxNav.explore.tab.exams'), icon: GraduationCap },
  ];
  const isLocalModalBlocking = !onOpenKeyVault && localVaultOpen;

  return (
    <>
      <main
        tabIndex={-1}
        inert={isLocalModalBlocking ? true : undefined}
        aria-hidden={isLocalModalBlocking || undefined}
        className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-5 pb-24 sm:py-6 sm:pb-10 focus:outline-none"
      >
        <header className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex h-12 w-12 shrink-0 rotate-[-4deg] items-center justify-center rounded-2xl border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-[var(--family-exam-bg)] text-[var(--family-exam-fg)] [box-shadow:var(--shadow-sticker)]"
          >
            <BookOpenCheck className="h-6 w-6" />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h1
              tabIndex={-1}
              className="text-2xl leading-tight tracking-tight text-[var(--text-primary)] sm:text-3xl focus:outline-none"
            >
              {t('uxNav.explore.title')}
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">{t('uxNav.explore.subtitle')}</p>
          </div>
        </header>

        <Tabs
          idPrefix="explore"
          ariaLabel={t('uxNav.explore.tabsLabel')}
          tabs={tabs}
          value={tab}
          onChange={setTab}
          className="no-scrollbar grid grid-flow-col auto-cols-[minmax(max-content,1fr)] gap-1.5 overflow-x-auto"
        />

        <div
          key={tab}
          role="tabpanel"
          id={`explore-panel-${tab}`}
          aria-labelledby={`explore-tab-${tab}`}
          className="lingo-panel-in"
        >
          {tab === 'catalog' && <CatalogBrowser onOpenKeyVault={handleOpenKeyVault} />}
          {tab === 'path' && (
            <Suspense
              fallback={
                <div aria-hidden="true" className="lingo-shimmer min-h-[320px] rounded-2xl" />
              }
            >
              <StudyPathPanel
                language={settings.preferredLanguage}
                onOpenKeyVault={handleOpenKeyVault}
              />
            </Suspense>
          )}
          {tab === 'exams' && <ExamsPanel />}
        </div>
      </main>

      <Suspense fallback={null}>
        {!onOpenKeyVault && localVaultOpen && (
          <KeyVaultModal isOpen={localVaultOpen} onClose={() => setLocalVaultOpen(false)} />
        )}
      </Suspense>
    </>
  );
}

export default ExploreScreen;
