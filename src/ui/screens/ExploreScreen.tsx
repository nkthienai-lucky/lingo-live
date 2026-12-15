import '../../locales/lazy/nav';
import {
  BookOpenCheck,
  Check,
  CheckCircle2,
  Compass,
  GraduationCap,
  Library,
  Mic,
  Star,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { ExamPack } from '../../core/storage/types';
import { t } from '../../locales';
import { selectAllExamsForLanguage, useAppStore } from '../../state/appStore';
import { useToastStore } from '../../state/toastStore';
import { useUiEphemeralStore, type ExploreTab } from '../../state/uiEphemeralStore';
import { DEFAULT_BAND_BY_EXAM_TYPE } from '../components/m4/catalogDisplay';
import CatalogBrowser from '../components/m4/CatalogBrowser';
import {
  EXAM_FAMILY_BY_TYPE,
  FAMILY_CLASSES,
  STICKER_FRAME,
} from '../components/m4/catalogVisuals';
import { BongListen } from '../components/mascot/BongListen';
import { Tabs, type TabItem } from '../components/ui/Tabs';
import { useRememberedScroll } from '../nav/useRememberedScroll';
import { formatUiError } from '../utils/formatUiError';
import { lazyPreload } from '../utils/lazyPreload';

const KeyVaultModal = lazy(() => import('../components/KeyVaultModal'));
const StudyPathPanel = lazyPreload(() => import('../components/m3/StudyPathPanel'));

/** Short exam name painted on the exam tile's colour disc (proper nouns, not translated). */
const EXAM_TAG: Record<ExamPack['examType'], string> = {
  toeic_speaking: 'TOEIC',
  ielts_speaking: 'IELTS',
  hskk_basic: 'HSKK',
  hskk_inter: 'HSKK',
  hskk_adv: 'HSKK',
  topik_speaking: 'TOPIK',
  bjt: 'BJT',
};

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
  const selectedExam = exams.find((exam) => exam.id === selectedExamId);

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
      className="flex flex-col gap-4"
    >
      {/* Exam room hero: sticker card in the HomeHero gradient, one Bóng per screen (sm+). */}
      <div
        className={`relative flex items-center gap-4 overflow-hidden rounded-2xl bg-gradient-to-br from-[var(--tint-brand-bg)] via-[var(--bg-surface)] to-[var(--tint-wait-bg)] p-4 sm:p-5 ${STICKER_FRAME}`}
      >
        <span
          aria-hidden="true"
          className="ll-blob -right-8 -bottom-10 h-32 w-32 bg-[var(--family-exam-bg)] opacity-70"
        />
        <span
          aria-hidden="true"
          className={`relative flex h-12 w-12 shrink-0 rotate-[-6deg] items-center justify-center rounded-2xl ${FAMILY_CLASSES.exam.pair} ${STICKER_FRAME}`}
        >
          <GraduationCap className="h-6 w-6" />
        </span>
        <div className="relative flex min-w-0 flex-1 flex-col gap-1">
          <p className="text-2xs font-bold uppercase tracking-wide text-[var(--accent-text)]">
            {t('uxNav.explore.exams.eyebrow')}
          </p>
          <h2
            id="explore-exams-title"
            className="text-lg leading-tight text-[var(--text-primary)] sm:text-xl"
          >
            {t('uxNav.explore.exams.title')}
          </h2>
          <p className="text-sm text-[var(--text-primary)]">{t('uxNav.explore.exams.intro')}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <span
              data-testid="explore-exams-count"
              className="ll-badge ll-badge--family-exam tabular-nums"
            >
              {t('uxNav.explore.exams.count', { count: exams.length })}
            </span>
            {selectedExam && (
              <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-[var(--highlight)] px-2 py-0.5 text-xs font-semibold text-[var(--ink)]">
                <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {t('uxNav.explore.exams.selectedChip', { title: selectedExam.titleVi })}
                </span>
              </span>
            )}
          </div>
        </div>
        <BongListen size={76} className="lingo-float relative shrink-0 max-sm:hidden" />
      </div>

      {exams.length === 0 ? (
        <p
          className={`rounded-2xl border-dashed bg-[var(--bg-surface)] p-6 text-center text-sm text-[var(--text-secondary)] border-[length:var(--border-sticker)] border-[var(--border-control-strong)]`}
        >
          {t('uxNav.explore.exams.empty')}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {exams.map((exam, index) => {
            const isSelected = exam.id === selectedExamId;
            const family = FAMILY_CLASSES[EXAM_FAMILY_BY_TYPE[exam.examType] ?? 'exam'];
            return (
              <li
                key={exam.id}
                data-testid={`explore-exam-${exam.id}`}
                data-selected={isSelected || undefined}
                style={{ '--i': index } as CSSProperties}
                className={`lingo-rise flex items-center gap-3 rounded-2xl bg-[var(--bg-surface)] p-3 sm:p-3.5 border-[length:var(--border-sticker)] ${
                  isSelected
                    ? 'border-[var(--sticker-border-color)] [box-shadow:var(--shadow-sticker-lg)]'
                    : 'border-[var(--border-subtle)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-2xs font-black tracking-tight ${family.pair} ${
                    isSelected ? STICKER_FRAME : ''
                  }`}
                >
                  {EXAM_TAG[exam.examType] ?? 'EXAM'}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="truncate text-sm font-bold text-[var(--text-primary)]">
                    {exam.titleVi}
                  </span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="ll-badge">
                      {exam.source === 'custom'
                        ? t('uxNav.explore.exams.custom')
                        : t('uxNav.explore.exams.builtin')}
                    </span>
                    <span className="text-2xs font-semibold text-[var(--text-secondary)]">
                      {t('uxNav.explore.exams.target', {
                        band: DEFAULT_BAND_BY_EXAM_TYPE[exam.examType],
                      })}
                    </span>
                  </span>
                </div>
                <button
                  type="button"
                  data-testid={`explore-exam-select-${exam.id}`}
                  aria-pressed={isSelected}
                  onClick={() => void pick(exam)}
                  className={`lingo-press lingo-focusable inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl px-3.5 text-xs font-bold ${
                    isSelected
                      ? 'border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-[var(--highlight)] text-[var(--ink)]'
                      : 'll-btn--sticker bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-recessed)]'
                  }`}
                >
                  {isSelected && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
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
        className="ll-btn--sticker lingo-press lingo-focusable inline-flex min-h-12 items-center justify-center gap-2 self-stretch rounded-2xl bg-accent-solid px-5 text-sm font-bold text-on-accent hover:bg-[var(--accent-solid-hover)] sm:self-start"
      >
        <Mic className="h-4 w-4" aria-hidden="true" />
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
  const spokenCount = settings.completedSituationIds?.length ?? 0;
  const favoriteCount = settings.favoriteSituationIds?.length ?? 0;
  const tab = useUiEphemeralStore((s) => s.exploreTab);
  const setTab = useUiEphemeralStore((s) => s.setExploreTab);
  const [localVaultOpen, setLocalVaultOpen] = useState(false);
  useRememberedScroll('explore');
  // Warm the study-path panel so the "Lộ trình" sub-tab opens without a second loading step.
  useEffect(() => {
    void StudyPathPanel.preload();
  }, []);

  const handleOpenKeyVault = () => {
    if (onOpenKeyVault) {
      onOpenKeyVault();
      return;
    }
    setLocalVaultOpen(true);
  };

  const tabs: Array<TabItem<ExploreTab>> = [
    {
      id: 'catalog',
      label: t('uxNav.explore.tab.catalog'),
      icon: Library,
      hint: t('uxNav.explore.tabHint.catalog'),
      tone: 'talk',
    },
    {
      id: 'path',
      label: t('uxNav.explore.tab.path'),
      icon: Compass,
      hint: t('uxNav.explore.tabHint.path'),
      tone: 'reflex',
    },
    {
      id: 'exams',
      label: t('uxNav.explore.tab.exams'),
      icon: GraduationCap,
      hint: t('uxNav.explore.tabHint.exams'),
      tone: 'exam',
    },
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
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="lingo-float flex h-12 w-12 shrink-0 rotate-[-4deg] items-center justify-center rounded-2xl border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-[var(--family-exam-bg)] text-[var(--family-exam-fg)] [box-shadow:var(--shadow-sticker)]"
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
          </div>
          <ul
            aria-label={t('uxNav.explore.statsLabel')}
            data-testid="explore-stats"
            className="flex flex-wrap gap-2"
          >
            <li className="inline-flex items-center gap-1.5 rounded-full border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-[var(--family-talk-bg)] px-3 py-1 text-xs font-bold text-[var(--family-talk-fg)]">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span data-testid="explore-stat-spoken" className="tabular-nums">
                {t('uxNav.explore.stats.spoken', { count: spokenCount })}
              </span>
            </li>
            <li className="inline-flex items-center gap-1.5 rounded-full border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-[var(--highlight)] px-3 py-1 text-xs font-bold text-[var(--ink)]">
              <Star className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true" />
              <span data-testid="explore-stat-favorites" className="tabular-nums">
                {t('uxNav.explore.stats.favorites', { count: favoriteCount })}
              </span>
            </li>
          </ul>
        </header>

        <Tabs
          idPrefix="explore"
          ariaLabel={t('uxNav.explore.tabsLabel')}
          tabs={tabs}
          value={tab}
          onChange={setTab}
          variant="tiles"
          className="grid grid-cols-3 gap-2 sm:gap-3"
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
