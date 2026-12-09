import '../../../locales/lazy/nav';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Mic,
  Search,
  Shuffle,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { stripJaRubyAnnotations } from '../../../core/languages/JaRubyParser';
import {
  deriveTrackFromCatalog,
  getCatalogLevelsForLanguage,
  mapBandToCatalogLevel,
  mapCefrToTargetBand,
  resolveSituationNativeLevel,
} from '../../../core/languages/LanguageRegistry';
import { compileCatalogSituationToScenario } from '../../../core/packs/CatalogCompiler';
import { BUILTIN_LANGUAGE_CODES } from '../../../core/storage/constants';
import type {
  CatalogSituation,
  CustomScenarioRecord,
  SpeakingDomainId,
} from '../../../core/storage/types';
import { t } from '../../../locales';
import { selectAiCatalogSituations, useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { useUiEphemeralStore, type CatalogStatusFilter } from '../../../state/uiEphemeralStore';
import { formatUiError } from '../../utils/formatUiError';
import { formatTrainingModeLabel, isRubyAstLanguage } from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';
import { SelectField } from '../ui/SelectField';
import {
  DOMAIN_LABELS_VI,
  foldForSearch,
  formatCatalogLevelBadge,
  pickCardMode,
  SPEAKING_DOMAINS,
} from './catalogDisplay';

const PAGE_SIZE = 20;
const SKELETON_CARDS = 6;
const UNDO_WINDOW_MS = 5_000;

function scrollGridIntoView(el: HTMLElement | null): void {
  if (!el || typeof el.scrollIntoView !== 'function') {
    return;
  }
  const reduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
}

export interface CatalogBrowserProps {
  onOpenKeyVault?: () => void;
}

/**
 * Lazy-loaded 2,900+ Level-Indexed Speaking Catalog Browser + `#101+` AI Expander (`SPEC-P4-M4` §3.1–3.2).
 */
export function CatalogBrowser({ onOpenKeyVault }: CatalogBrowserProps) {
  const isSecureContext = useAppStore((s) => s.isSecureContext);
  const apiKeys = useAppStore((s) => s.apiKeys);
  const activeKeyId = useAppStore((s) => s.activeKeyId);
  const settings = useAppStore((s) => s.settings);
  const customScenarios = useAppStore((s) => s.customScenarios);
  const catalogsByLanguage = useAppStore((s) => s.catalogsByLanguage);
  const selectedMode = useAppStore((s) => s.selectedMode);
  const selectedScenarioId = useAppStore((s) => s.selectedScenarioId);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const loadCatalogForLanguage = useAppStore((s) => s.loadCatalogForLanguage);
  const selectCatalogSituation = useAppStore((s) => s.selectCatalogSituation);
  const generateAiCatalogBatch = useAppStore((s) => s.generateAiCatalogBatch);
  const deleteCustomScenario = useAppStore((s) => s.deleteCustomScenario);
  const restoreCustomScenario = useAppStore((s) => s.restoreCustomScenario);
  const toggleFavoriteSituation = useAppStore((s) => s.toggleFavoriteSituation);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);

  const sessionState = useSessionStore((s) => s.sessionState);
  const startSession = useSessionStore((s) => s.startSession);
  const enterWarmup = useSessionStore((s) => s.enterWarmup);

  const activeLang = settings.preferredLanguage;
  const levelSpecs = useMemo(() => getCatalogLevelsForLanguage(activeLang), [activeLang]);

  // View state lives in the session-only UI store so filters, page and level survive Stage/Debrief
  // round trips (`UX-NAV-07`). The level defaults to the learner's band on the very first render
  // (`UX-NAV-26`) and again whenever language or band change.
  const ui = useUiEphemeralStore((s) => s.catalog);
  const patchUi = useUiEphemeralStore((s) => s.patchCatalog);
  const levelCtx = `${activeLang}|${settings.preferredBand}`;
  const bandLevelKey = useMemo(() => {
    const mapped = mapBandToCatalogLevel(activeLang, settings.preferredBand);
    if (levelSpecs.some((spec) => spec.key === mapped)) {
      return mapped;
    }
    return levelSpecs.find((spec) => spec.cefr === 'A1')?.key ?? levelSpecs[0]?.key ?? 'A1';
  }, [activeLang, settings.preferredBand, levelSpecs]);
  const storedLevelValid =
    ui.levelCtx === levelCtx &&
    ui.levelKey !== null &&
    levelSpecs.some((spec) => spec.key === ui.levelKey);
  const selectedLevelKey = storedLevelValid ? (ui.levelKey as string) : bandLevelKey;
  const selectedDomain = ui.domain;
  const statusFilter = ui.status;
  const searchQuery = ui.query;
  const searchScope = ui.scope;
  const page = ui.page;
  const setSelectedLevelKey = (key: string) => patchUi({ levelKey: key, levelCtx, page: 1 });
  const setSelectedDomain = (domain: SpeakingDomainId | 'all') => patchUi({ domain, page: 1 });
  const setStatusFilter = (status: CatalogStatusFilter) => patchUi({ status, page: 1 });
  const setSearchQuery = (query: string) => patchUi({ query, page: 1 });
  const [twistByCardId, setTwistByCardId] = useState<Record<string, number | null>>({});
  const [twistSpinSeqById, setTwistSpinSeqById] = useState<Record<string, number>>({});
  const [favPopSeqById, setFavPopSeqById] = useState<Record<string, number>>({});
  const gridRef = useRef<HTMLDivElement | null>(null);

  const activeLevelSpec = levelSpecs.find((spec) => spec.key === selectedLevelKey) ?? levelSpecs[0];
  const activeLevelBadge = activeLevelSpec?.label ?? selectedLevelKey;

  const hasBuiltinCatalog = BUILTIN_LANGUAGE_CODES.has(activeLang.toLowerCase());
  const staticCatalog = catalogsByLanguage[activeLang];

  const [isLoadingCatalog, setIsLoadingCatalog] = useState<boolean>(
    () => hasBuiltinCatalog && !staticCatalog,
  );
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [topicHint, setTopicHint] = useState('');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiStatus, setAiStatus] = useState<{ kind: 'success' | 'error'; message: string } | null>(
    null,
  );
  const [undoDelete, setUndoDelete] = useState<{
    record: CustomScenarioRecord;
    num: string;
  } | null>(null);

  // Load the catalog only now (the Explore tab or the Home card that mounts this component), never
  // at boot (`UX-NAV-31`); a failure keeps a retry affordance instead of a bare red line (`UX-NAV-29`).
  useEffect(() => {
    setCatalogError(null);
    setLoadFailed(false);
    const existingCatalog = useAppStore.getState().catalogsByLanguage[activeLang];
    if (!hasBuiltinCatalog || existingCatalog) {
      setIsLoadingCatalog(false);
      return;
    }
    let cancelled = false;
    setIsLoadingCatalog(true);
    void loadCatalogForLanguage(activeLang)
      .catch(() => {
        if (!cancelled) {
          setLoadFailed(true);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingCatalog(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeLang, hasBuiltinCatalog, loadCatalogForLanguage, loadAttempt]);

  const completedSet = useMemo(
    () => new Set(settings.completedSituationIds ?? []),
    [settings.completedSituationIds],
  );
  const favoriteSet = useMemo(
    () => new Set(settings.favoriteSituationIds ?? []),
    [settings.favoriteSituationIds],
  );

  const aiSituationsForLang = useMemo(
    () => selectAiCatalogSituations(customScenarios, activeLang),
    [customScenarios, activeLang],
  );

  const levelSituations = useMemo(() => {
    const curated = (staticCatalog ?? []).filter(
      (sit) => resolveSituationNativeLevel(sit) === selectedLevelKey,
    );
    const aiForLevel = aiSituationsForLang.filter(
      (sit) => resolveSituationNativeLevel(sit) === selectedLevelKey,
    );
    return [...curated, ...aiForLevel].sort((a, b) => a.num - b.num);
  }, [staticCatalog, aiSituationsForLang, selectedLevelKey]);

  const levelCompletedCount = useMemo(
    () => levelSituations.filter((sit) => completedSet.has(sit.id)).length,
    [levelSituations, completedSet],
  );

  const isRubyAstActive = isRubyAstLanguage(languageRegistry, activeLang);
  const hasQuery = searchQuery.trim().length > 0;
  const searchAllLevels = hasQuery && searchScope === 'all';

  // A keyword searches every level unless the learner pins it to the selected one (`UX-NAV-27`).
  const searchPool = useMemo(() => {
    if (!searchAllLevels) {
      return levelSituations;
    }
    const levelOrder = new Map(levelSpecs.map((spec, index) => [spec.key, index]));
    return [...(staticCatalog ?? []), ...aiSituationsForLang].sort(
      (a, b) =>
        (levelOrder.get(resolveSituationNativeLevel(a)) ?? 0) -
          (levelOrder.get(resolveSituationNativeLevel(b)) ?? 0) || a.num - b.num,
    );
  }, [searchAllLevels, levelSituations, levelSpecs, staticCatalog, aiSituationsForLang]);

  const filteredSituations = useMemo(() => {
    const query = foldForSearch(searchQuery.trim());
    const numQuery = query.startsWith('#') ? query.slice(1) : query;

    return searchPool.filter((sit) => {
      if (selectedDomain !== 'all' && sit.domain !== selectedDomain) {
        return false;
      }
      if (statusFilter === 'completed' && !completedSet.has(sit.id)) {
        return false;
      }
      if (statusFilter === 'uncompleted' && completedSet.has(sit.id)) {
        return false;
      }
      if (statusFilter === 'favorite' && !favoriteSet.has(sit.id)) {
        return false;
      }
      if (!query) {
        return true;
      }
      const paddedNum = String(sit.num).padStart(3, '0');
      if (
        String(sit.num) === numQuery ||
        paddedNum.includes(numQuery) ||
        `#${paddedNum}`.includes(query)
      ) {
        return true;
      }
      const plainTitle = isRubyAstActive ? stripJaRubyAnnotations(sit.titleVi) : sit.titleVi;
      return foldForSearch(`${plainTitle} ${sit.userRole} ${sit.goalVi}`).includes(query);
    });
  }, [
    searchPool,
    selectedDomain,
    statusFilter,
    searchQuery,
    completedSet,
    favoriteSet,
    isRubyAstActive,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredSituations.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedSituations = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredSituations.slice(start, start + PAGE_SIZE);
  }, [filteredSituations, safePage]);

  const hasActiveKey = apiKeys.some((item) => item.id === activeKeyId || item.isActive);
  const isSessionLocked =
    sessionState !== 'Idle' &&
    sessionState !== 'Warmup' &&
    sessionState !== 'Debrief' &&
    sessionState !== 'ErrorFallback';
  const canStartLive = isSecureContext && hasActiveKey && !isSessionLocked;

  const handleToggleRandomTwist = (sit: CatalogSituation) => {
    setTwistByCardId((prev) => {
      const current = prev[sit.id] ?? null;
      const candidates = [0, 1, 2].filter((idx) => idx !== current);
      const nextIdx = candidates[Math.floor(Math.random() * candidates.length)] ?? 0;
      return { ...prev, [sit.id]: nextIdx };
    });
    setTwistSpinSeqById((prev) => ({
      ...prev,
      [sit.id]: (prev[sit.id] ?? 0) + 1,
    }));
  };

  const handleClearTwist = (sitId: string) => {
    setTwistByCardId((prev) => ({ ...prev, [sitId]: null }));
  };

  const handleStartNow = (sit: CatalogSituation) => {
    if (!canStartLive) {
      return;
    }
    const twistIdx = twistByCardId[sit.id] ?? null;
    const derivedTrack = deriveTrackFromCatalog(sit.level, sit.domain);
    const targetBand = mapCefrToTargetBand(sit.language, sit.level);
    const compiled = compileCatalogSituationToScenario(sit, {
      twistIndex: twistIdx,
      personaMood: settings.personaMood,
    });
    const modeToUse = pickCardMode(sit, selectedMode);

    // Must invoke startSession synchronously inside click handler to preserve iOS Safari audio gesture.
    void startSession({
      language: sit.language,
      track: derivedTrack,
      targetBand,
      mode: modeToUse,
      scenario: compiled,
      situationId: sit.id,
      twistApplied: twistIdx !== null ? compiled.catalogMeta?.twists[twistIdx] : undefined,
    });
    setActiveScreen('stage');
    void selectCatalogSituation(sit.id, twistIdx).catch(() => undefined);
  };

  const handleWarmup = async (sit: CatalogSituation) => {
    if (isSessionLocked) {
      return;
    }
    const twistIdx = twistByCardId[sit.id] ?? null;
    try {
      await selectCatalogSituation(sit.id, twistIdx);
      enterWarmup();
      setActiveScreen('warmup');
    } catch (err) {
      setCatalogError(formatUiError(err));
    }
  };

  // `?situation=<id>` deep link: select (never start) the situation once its catalog is loaded.
  const pendingSituationId = useUiEphemeralStore((s) => s.pendingSituationId);
  useEffect(() => {
    if (!pendingSituationId || !staticCatalog) {
      return;
    }
    const target = [...staticCatalog, ...aiSituationsForLang].find(
      (sit) => sit.id === pendingSituationId,
    );
    useUiEphemeralStore.getState().setPendingSituation(null);
    if (!target) {
      return;
    }
    patchUi({
      levelKey: resolveSituationNativeLevel(target),
      levelCtx,
      query: '',
      domain: 'all',
      status: 'all',
      scope: 'all',
      page: 1,
    });
    void selectCatalogSituation(target.id, null).catch(() => undefined);
  }, [
    pendingSituationId,
    staticCatalog,
    aiSituationsForLang,
    patchUi,
    levelCtx,
    selectCatalogSituation,
  ]);

  const handleDeleteAi = (sit: CatalogSituation, numLabel: string) => {
    const record = useAppStore.getState().customScenarios.find((entry) => entry.id === sit.id);
    void deleteCustomScenario(sit.id);
    if (record) {
      setUndoDelete({ record, num: numLabel });
    }
  };

  const handleUndoDelete = () => {
    if (!undoDelete) {
      return;
    }
    const { record, num } = undoDelete;
    setUndoDelete(null);
    void restoreCustomScenario(record).then(() =>
      setAiStatus({ kind: 'success', message: t('uxNav.catalog.undo.restored', { num }) }),
    );
  };

  useEffect(() => {
    if (!undoDelete) {
      return;
    }
    const timer = window.setTimeout(() => setUndoDelete(null), UNDO_WINDOW_MS);
    return () => window.clearTimeout(timer);
  }, [undoDelete]);

  const goToPage = useCallback(
    (next: number) => {
      patchUi({ page: next });
      // After the new page renders, bring the top of the grid into view (`UX-NAV-32`).
      window.requestAnimationFrame(() => scrollGridIntoView(gridRef.current));
    },
    [patchUi],
  );

  const clearFilters = () =>
    patchUi({ query: '', domain: 'all', status: 'all', scope: 'all', page: 1 });

  const generateForQuery = () => {
    const topic = searchQuery.trim();
    if (!topic) {
      return;
    }
    setTopicHint(topic);
    void handleExpandAiCatalog(topic);
  };

  const handleExpandAiCatalog = async (topicOverride?: string) => {
    if (isGeneratingAi || isSessionLocked) {
      return;
    }
    if (!hasActiveKey) {
      if (onOpenKeyVault) {
        onOpenKeyVault();
      }
      setAiStatus({
        kind: 'error',
        message: 'Vui lòng thêm Gemini API key hoạt động trước khi sinh tình huống AI.',
      });
      return;
    }
    setAiStatus(null);
    setIsGeneratingAi(true);
    try {
      const created = await generateAiCatalogBatch({
        language: activeLang,
        level: activeLevelSpec?.cefr ?? 'B1',
        nativeLevel: activeLevelSpec?.key,
        domain: selectedDomain === 'all' ? undefined : selectedDomain,
        topicHint: (topicOverride ?? topicHint).trim() || undefined,
        count: 10,
      });
      setTopicHint('');
      setAiStatus({
        kind: 'success',
        message: `Đã thêm ${created.length} tình huống AI mới (#101+) cho cấp độ ${activeLevelBadge}.`,
      });
    } catch (err) {
      setAiStatus({
        kind: 'error',
        message: formatUiError(err),
      });
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const firstLevelLabel = levelSpecs[0]?.label ?? 'A0';
  const lastLevelLabel = levelSpecs[levelSpecs.length - 1]?.label ?? 'C2';
  // The count comes from the loaded data, never a hardcoded "2.900+" (`UX-NAV-35`).
  const catalogSubtitle = staticCatalog?.length
    ? t('uxNav.catalog.subtitle', {
        count: staticCatalog.length,
        first: firstLevelLabel,
        last: lastLevelLabel,
      })
    : t('uxNav.catalog.subtitleNoCount', { first: firstLevelLabel, last: lastLevelLabel });

  return (
    <section
      id="catalog-browser"
      aria-label="Kho bài luyện nói"
      data-testid="catalog-browser"
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-4 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-[var(--text-primary)] sm:text-lg">
              {t('components.catalogBrowser.heading', { level: activeLevelBadge })}{' '}
              <span data-testid="catalog-level-completion">
                {levelCompletedCount}/{levelSituations.length}
              </span>{' '}
              {t('components.catalogBrowser.headingSpoken')}
            </h2>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">{catalogSubtitle}</p>
        </div>
      </div>

      <div
        role="group"
        aria-label="Cấp độ luyện nói"
        className="no-scrollbar flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 md:flex-wrap md:overflow-visible"
      >
        {levelSpecs.map((spec) => {
          const active = selectedLevelKey === spec.key;
          return (
            <button
              key={spec.key}
              type="button"
              data-testid={`catalog-level-tab-${spec.key}`}
              aria-pressed={active}
              onClick={() => setSelectedLevelKey(spec.key)}
              className={`lingo-press lingo-focusable h-9 max-sm:h-11 shrink-0 whitespace-nowrap rounded-xl border px-2.5 text-xs font-semibold sm:px-3 ${
                active
                  ? 'border-[var(--accent-solid-bg)] bg-[var(--accent-solid-bg)] text-white [box-shadow:var(--shadow-cta)]'
                  : 'border-[var(--border-chip)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-recessed)]'
              }`}
            >
              {spec.label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-2 lg:grid-cols-[1.15fr_1fr] lg:items-center">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_minmax(148px,auto)] sm:items-center">
          <div className="relative w-full min-w-0">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Tìm kiếm bài luyện nói"
              data-testid="catalog-search-input"
              placeholder="Tìm tên, vai, mục tiêu hoặc #001..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="lingo-field h-11 w-full rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] py-1.5 pl-9 pr-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] [box-shadow:var(--shadow-control)] [&::-webkit-search-cancel-button]:hidden"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Xóa từ khóa tìm kiếm"
                onClick={() => setSearchQuery('')}
                className="lingo-press lingo-focusable absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <SelectField
            aria-label="Lọc trạng thái hoàn thành"
            data-testid="catalog-status-filter"
            value={statusFilter}
            selectClassName="h-11 min-w-[144px]"
            onChange={(e) => setStatusFilter(e.target.value as CatalogStatusFilter)}
          >
            <option value="all">{t('components.catalogBrowser.filterAll')}</option>
            <option value="uncompleted">{t('components.catalogBrowser.filterUncompleted')}</option>
            <option value="completed">{t('components.catalogBrowser.filterCompleted')}</option>
            <option value="favorite">{t('components.catalogBrowser.filterFavorite')}</option>
          </SelectField>
        </div>

        <div className="flex flex-col items-stretch gap-1.5 rounded-xl border border-[var(--state-ai-speaking)]/25 bg-[var(--tint-ai-bg)]/35 p-1 sm:flex-row sm:items-center">
          <input
            type="text"
            aria-label="Từ khóa gợi ý kịch bản AI"
            placeholder="Gợi ý AI (vd: bán hàng B2B)..."
            value={topicHint}
            disabled={isGeneratingAi || isSessionLocked}
            onChange={(e) => setTopicHint(e.target.value)}
            className="lingo-field h-9 max-sm:h-11 w-full min-w-0 flex-1 rounded-lg border border-[var(--border-control)] bg-[var(--surface-control)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
          />
          <button
            type="button"
            data-testid="catalog-ai-expand-btn"
            disabled={isGeneratingAi || isSessionLocked}
            onClick={() => {
              void handleExpandAiCatalog();
            }}
            className="lingo-press lingo-focusable h-9 max-sm:h-11 shrink-0 inline-flex w-full sm:w-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--accent-text)]/40 bg-[var(--tint-brand-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-solid-bg)] hover:text-white disabled:cursor-not-allowed disabled:border-[var(--border-subtle)] disabled:bg-[var(--bg-elevated)] disabled:text-[var(--text-secondary)]"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isGeneratingAi ? 'Đang sinh AI...' : '+10 tình huống AI'}</span>
          </button>
        </div>
      </div>

      {hasQuery && (
        <div className="flex flex-wrap items-center gap-2" data-testid="catalog-scope-row">
          <button
            type="button"
            data-testid="catalog-scope-chip"
            aria-pressed={searchScope === 'level'}
            aria-label={t(
              searchScope === 'level'
                ? 'uxNav.catalog.scopeChipActiveHint'
                : 'uxNav.catalog.scopeChipHint',
              { level: activeLevelBadge },
            )}
            onClick={() => patchUi({ scope: searchScope === 'level' ? 'all' : 'level', page: 1 })}
            className={`lingo-press lingo-focusable inline-flex min-h-9 max-sm:min-h-11 items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium ${
              searchScope === 'level'
                ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                : 'border-[var(--border-chip)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span>{t('uxNav.catalog.scopeChip', { level: activeLevelBadge })}</span>
            {searchScope === 'level' && <X className="h-3.5 w-3.5" aria-hidden="true" />}
          </button>
          {searchScope === 'all' && (
            <span className="text-xs text-[var(--text-secondary)]">
              {t('uxNav.catalog.searchAllLevelsNote')}
            </span>
          )}
        </div>
      )}

      {aiStatus && (
        <p
          role={aiStatus.kind === 'error' ? 'alert' : 'status'}
          data-testid="catalog-ai-status"
          className={`rounded-xl border px-3 py-2 text-xs font-medium ${
            aiStatus.kind === 'error'
              ? 'border-[var(--state-recording)]/50 bg-[var(--tint-rec-bg)] text-[var(--state-recording)]'
              : 'border-[var(--state-success)]/50 bg-[var(--tint-success-bg)] text-[var(--state-success)]'
          }`}
        >
          {aiStatus.message}
        </p>
      )}

      {catalogError && (
        <p
          role="alert"
          className="rounded-xl border border-[var(--state-recording)]/50 bg-[var(--tint-rec-bg)] px-3 py-2 text-xs font-medium text-[var(--state-recording)]"
        >
          {catalogError}
        </p>
      )}

      <div
        role="group"
        aria-label="Bộ lọc lĩnh vực giao tiếp"
        className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 md:flex-wrap md:overflow-visible"
      >
        <button
          type="button"
          data-testid="catalog-domain-all"
          aria-pressed={selectedDomain === 'all'}
          onClick={() => setSelectedDomain('all')}
          className={`lingo-press lingo-focusable min-h-9 max-sm:min-h-11 shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium ${
            selectedDomain === 'all'
              ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
              : 'border-[var(--border-chip)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          {t('components.catalogBrowser.filterAll')}
        </button>
        {SPEAKING_DOMAINS.map((domain) => {
          const active = selectedDomain === domain;
          return (
            <button
              key={domain}
              type="button"
              data-testid={`catalog-domain-${domain}`}
              aria-pressed={active}
              onClick={() => setSelectedDomain(domain)}
              className={`lingo-press lingo-focusable min-h-9 max-sm:min-h-11 shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium ${
                active
                  ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                  : 'border-[var(--border-chip)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {DOMAIN_LABELS_VI[domain]}
            </button>
          );
        })}
      </div>

      <div ref={gridRef} className="scroll-mt-20" />
      {isLoadingCatalog ? (
        <div
          role="status"
          data-testid="catalog-skeleton"
          className="grid grid-cols-1 gap-3 md:grid-cols-2"
        >
          <span className="sr-only">{t('uxNav.catalog.loading')}</span>
          {Array.from({ length: SKELETON_CARDS }, (_, index) => (
            <div
              key={index}
              aria-hidden="true"
              className="lingo-shimmer h-[168px] rounded-2xl border border-[var(--border-subtle)]"
            />
          ))}
        </div>
      ) : loadFailed ? (
        <div
          role="alert"
          data-testid="catalog-load-error"
          className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[var(--border-subtle)] p-6 text-center"
        >
          <AlertTriangle className="h-6 w-6 text-[var(--state-waiting)]" aria-hidden="true" />
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            {t('uxNav.catalog.error.title')}
          </p>
          <p className="max-w-md text-xs text-[var(--text-secondary)]">
            {t(
              typeof navigator !== 'undefined' && navigator.onLine === false
                ? 'uxNav.catalog.error.offline'
                : 'uxNav.catalog.error.generic',
            )}
          </p>
          <button
            type="button"
            data-testid="catalog-retry-btn"
            onClick={() => setLoadAttempt((n) => n + 1)}
            className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center rounded-xl border border-[var(--accent-text)]/40 bg-[var(--tint-brand-bg)] px-4 text-sm font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-solid-bg)] hover:text-white"
          >
            {t('uxNav.catalog.error.retry')}
          </button>
        </div>
      ) : pagedSituations.length === 0 ? (
        <div
          data-testid="catalog-empty"
          className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center"
        >
          <p className="text-sm text-[var(--text-secondary)]">{t('uxNav.catalog.empty.title')}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              data-testid="catalog-empty-clear"
              onClick={clearFilters}
              className="lingo-press lingo-focusable min-h-11 inline-flex items-center rounded-xl border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-recessed)]"
            >
              {t('uxNav.catalog.empty.clearFilters')}
            </button>
            {hasQuery && searchScope === 'level' && (
              <button
                type="button"
                data-testid="catalog-empty-all-levels"
                onClick={() => patchUi({ scope: 'all', page: 1 })}
                className="lingo-press lingo-focusable min-h-11 inline-flex items-center rounded-xl border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-recessed)]"
              >
                {t('uxNav.catalog.empty.searchAllLevels')}
              </button>
            )}
            {hasQuery && (
              <button
                type="button"
                data-testid="catalog-empty-generate"
                disabled={isGeneratingAi || isSessionLocked}
                onClick={generateForQuery}
                className="lingo-press lingo-focusable min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent-text)]/40 bg-[var(--tint-brand-bg)] px-3.5 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-solid-bg)] hover:text-white disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('uxNav.catalog.empty.generateAi', { query: searchQuery.trim() })}</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <ul className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-2">
          {pagedSituations.map((sit) => {
            const twistIdx = twistByCardId[sit.id] ?? null;
            const spinSeq = twistSpinSeqById[sit.id] ?? 0;
            const favPopSeq = favPopSeqById[sit.id] ?? 0;
            const isFav = favoriteSet.has(sit.id);
            const isDone = completedSet.has(sit.id);
            const isSelected = selectedScenarioId === sit.id;
            const isAiSituation = Boolean(sit.isCustomAi || sit.num >= 101);
            const numLabel = `#${String(sit.num).padStart(3, '0')}`;

            return (
              <li
                key={sit.id}
                data-testid={`catalog-card-${sit.id}`}
                className={`lingo-card-hover flex h-full flex-col justify-between gap-2.5 rounded-2xl border p-3.5 sm:p-4 ${
                  isSelected
                    ? 'border-[var(--accent-text)]/65 bg-gradient-to-b from-[var(--tint-brand-bg)]/35 to-[var(--bg-elevated)]/90 [box-shadow:var(--shadow-control)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/80 [box-shadow:var(--shadow-control)]'
                }`}
              >
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-2xs">
                      <span className="rounded-md bg-[var(--tint-brand-bg)]/70 px-1.5 py-0.5 font-mono font-semibold text-[var(--accent-text)]">
                        {numLabel}
                      </span>
                      <span className="font-semibold text-[var(--state-ai-speaking)]">
                        {formatCatalogLevelBadge(sit.language, resolveSituationNativeLevel(sit))}
                      </span>
                      <span className="text-[var(--text-secondary)]" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        {DOMAIN_LABELS_VI[sit.domain]}
                      </span>
                      {isAiSituation && (
                        <span className="rounded-md bg-[var(--tint-ai-bg)] px-1.5 py-0.5 font-semibold text-[var(--state-ai-speaking)]">
                          AI
                        </span>
                      )}
                      {isDone && (
                        <span
                          data-testid={`catalog-done-badge-${sit.id}`}
                          className="inline-flex items-center gap-1 rounded-md bg-[var(--tint-success-bg)] px-2 py-0.5 font-medium text-[var(--state-success)]"
                        >
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          <span>{t('components.catalogBrowser.spokenBadge')}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {isAiSituation && (
                        <button
                          type="button"
                          aria-label={`Xóa tình huống AI ${numLabel}`}
                          onClick={() => handleDeleteAi(sit, numLabel)}
                          className="lingo-press lingo-focusable min-h-10 min-w-10 max-sm:min-h-11 max-sm:min-w-11 inline-flex items-center justify-center rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] text-[var(--state-recording)] hover:bg-[var(--tint-rec-bg)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid={`catalog-fav-btn-${sit.id}`}
                        aria-pressed={isFav}
                        aria-label={isFav ? `Bỏ yêu thích ${numLabel}` : `Yêu thích ${numLabel}`}
                        onClick={() => {
                          setFavPopSeqById((prev) => ({
                            ...prev,
                            [sit.id]: (prev[sit.id] ?? 0) + 1,
                          }));
                          void toggleFavoriteSituation(sit.id);
                        }}
                        className={`lingo-press lingo-focusable min-h-10 min-w-10 max-sm:min-h-11 max-sm:min-w-11 inline-flex items-center justify-center rounded-lg border bg-[var(--bg-surface)] ${
                          isFav
                            ? 'border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
                            : 'border-[var(--border-chip)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Star
                          key={favPopSeq}
                          className={isFav && favPopSeq > 0 ? 'h-4 w-4 lingo-pop' : 'h-4 w-4'}
                          fill={isFav ? 'currentColor' : 'none'}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </div>

                  <h3
                    lang={sit.language}
                    className="text-[15px] font-semibold leading-snug text-[var(--text-primary)]"
                  >
                    {isRubyAstActive ? (
                      <RubyText text={sit.titleVi} lang={activeLang} />
                    ) : (
                      sit.titleVi
                    )}
                  </h3>

                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    Vai: <span className="text-[var(--text-primary)]">{sit.userRole}</span>
                  </p>
                  <p className="line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {sit.goalVi}
                  </p>

                  {sit.recommendedModes && sit.recommendedModes.length > 0 && (
                    <div
                      data-testid={`catalog-modes-${sit.id}`}
                      className="flex flex-wrap items-center gap-1 pt-0.5"
                    >
                      {sit.recommendedModes.slice(0, 3).map((modeId) => (
                        <span
                          key={modeId}
                          className="rounded-md border border-[var(--border-chip)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-2xs font-medium text-[var(--text-secondary)]"
                        >
                          {formatTrainingModeLabel(modeId)}
                        </span>
                      ))}
                    </div>
                  )}

                  {twistIdx !== null && (
                    <div
                      key={`${sit.id}-twist-${twistIdx}`}
                      data-testid={`catalog-twist-preview-${sit.id}`}
                      className="lingo-twist-enter mt-1 flex items-center justify-between gap-2 rounded-xl border border-[var(--state-waiting)]/35 bg-gradient-to-r from-[var(--tint-wait-bg)] to-[var(--tint-wait-bg)]/60 px-3 py-2 text-xs leading-snug text-[var(--state-waiting)]"
                    >
                      <span>
                        {t('components.catalogBrowser.twist', {
                          twist: sit.twists[twistIdx] ?? '',
                        })}
                      </span>
                      <button
                        type="button"
                        aria-label={`Bỏ biến cố ${numLabel}`}
                        onClick={() => handleClearTwist(sit.id)}
                        className="lingo-press lingo-focusable relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg hover:bg-[var(--bg-surface)]/75 after:absolute after:-inset-2 after:content-['']"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-1.5 border-t border-[var(--border-subtle)]/60 pt-2.5">
                  <button
                    type="button"
                    data-testid={`catalog-twist-btn-${sit.id}`}
                    onClick={() => handleToggleRandomTwist(sit)}
                    className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex w-full items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2 py-1 text-2xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-recessed)] lg:px-2.5 lg:text-xs"
                  >
                    <Shuffle
                      key={spinSeq}
                      className={
                        spinSeq > 0
                          ? 'h-3.5 w-3.5 text-[var(--state-waiting)] lingo-spin-once'
                          : 'h-3.5 w-3.5 text-[var(--state-waiting)]'
                      }
                      aria-hidden="true"
                    />
                    <span>{t('components.catalogBrowser.changeTwist')}</span>
                  </button>

                  <button
                    type="button"
                    data-testid={`catalog-warmup-btn-${sit.id}`}
                    disabled={isSessionLocked}
                    onClick={() => {
                      void handleWarmup(sit);
                    }}
                    className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex w-full items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2 py-1.5 text-2xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-recessed)] disabled:opacity-50 lg:px-2.5 lg:text-xs"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('components.catalogBrowser.warmup')}</span>
                  </button>

                  <button
                    type="button"
                    data-testid={`catalog-start-btn-${sit.id}`}
                    disabled={!canStartLive}
                    title={!hasActiveKey ? t('components.catalogBrowser.needKey') : undefined}
                    onClick={() => handleStartNow(sit)}
                    className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex w-full items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[var(--accent-text)]/40 bg-[var(--tint-brand-bg)] px-2 py-1.5 text-2xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-solid-bg)] hover:text-white disabled:cursor-not-allowed disabled:border-[var(--border-subtle)] disabled:bg-[var(--bg-surface)] disabled:text-[var(--text-secondary)] lg:px-2.5 lg:text-xs"
                  >
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('components.catalogBrowser.speakNow')}</span>
                    <span
                      data-testid={`catalog-start-mode-${sit.id}`}
                      className="rounded bg-[var(--bg-recessed)] px-1 py-px text-2xs font-medium text-[var(--text-secondary)]"
                    >
                      {formatTrainingModeLabel(pickCardMode(sit, selectedMode))}
                    </span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-col gap-2.5 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <span data-testid="catalog-pagination-info" className="tabular-nums">
          {t('uxNav.catalog.pageInfo', {
            page: safePage,
            total: totalPages,
            count: filteredSituations.length,
          })}
        </span>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
          <button
            type="button"
            data-testid="catalog-prev-page"
            disabled={safePage <= 1}
            onClick={() => goToPage(Math.max(1, safePage - 1))}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full justify-center sm:w-auto items-center gap-1 rounded-lg border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-3 py-1.5 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-recessed)] disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('components.catalogBrowser.prevPage')}</span>
          </button>
          <button
            type="button"
            data-testid="catalog-next-page"
            disabled={safePage >= totalPages}
            onClick={() => goToPage(Math.min(totalPages, safePage + 1))}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full justify-center sm:w-auto items-center gap-1 rounded-lg border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-3 py-1.5 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-recessed)] disabled:opacity-40"
          >
            <span>Trang sau</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {undoDelete && (
        <div
          role="status"
          data-testid="catalog-undo-snackbar"
          className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-sm text-[var(--text-primary)] [box-shadow:var(--shadow-card)] lg:bottom-6"
        >
          <span>{t('uxNav.catalog.undo.deleted', { num: undoDelete.num })}</span>
          <button
            type="button"
            data-testid="catalog-undo-btn"
            onClick={handleUndoDelete}
            className="lingo-press lingo-focusable min-h-11 rounded-lg px-3 text-sm font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-surface)]"
          >
            {t('uxNav.catalog.undo.action')}
          </button>
        </div>
      )}
    </section>
  );
}

export default CatalogBrowser;
