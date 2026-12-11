import '../../../locales/lazy/components';
import '../../../locales/lazy/nav';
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
import { isRubyAstLanguage } from '../../utils/languageHelpers';
import { CatalogAiSheet } from './CatalogAiSheet';
import {
  CatalogDomainChips,
  CatalogLevelTabs,
  CatalogScopeRow,
  CatalogSearchRow,
} from './CatalogFilters';
import { CatalogPager } from './CatalogPager';
import { CatalogSituationCard } from './CatalogSituationCard';
import { CatalogEmpty, CatalogLoadError, CatalogSkeleton } from './CatalogStates';
import { foldForSearch, pickCardMode } from './catalogDisplay';
import { formatDomainLabel } from './catalogLabels';

const PAGE_SIZE = 20;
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
  const [aiSheetOpen, setAiSheetOpen] = useState(false);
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

  const handleToggleFavorite = (sit: CatalogSituation) => {
    setFavPopSeqById((prev) => ({ ...prev, [sit.id]: (prev[sit.id] ?? 0) + 1 }));
    void toggleFavoriteSituation(sit.id);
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
      setAiSheetOpen(false);
      if (onOpenKeyVault) {
        onOpenKeyVault();
      }
      setAiStatus({
        kind: 'error',
        message: t('uxNav.catalog.ai.needKey'),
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
      setAiSheetOpen(false);
      setAiStatus({
        kind: 'success',
        message: t('uxNav.catalog.ai.added', { count: created.length, level: activeLevelBadge }),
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
      aria-label={t('uxNav.catalog.region')}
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

      <CatalogLevelTabs
        levelSpecs={levelSpecs}
        selectedLevelKey={selectedLevelKey}
        onSelect={setSelectedLevelKey}
      />

      <CatalogSearchRow
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        statusFilter={statusFilter}
        onStatusChange={setStatusFilter}
        isSessionLocked={isSessionLocked}
        onOpenAi={() => setAiSheetOpen(true)}
      />

      {hasQuery && (
        <CatalogScopeRow
          searchScope={searchScope}
          levelBadge={activeLevelBadge}
          onToggle={() => patchUi({ scope: searchScope === 'level' ? 'all' : 'level', page: 1 })}
        />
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

      <CatalogDomainChips selectedDomain={selectedDomain} onSelect={setSelectedDomain} />

      <div ref={gridRef} className="scroll-mt-20" />
      {isLoadingCatalog ? (
        <CatalogSkeleton />
      ) : loadFailed ? (
        <CatalogLoadError onRetry={() => setLoadAttempt((n) => n + 1)} />
      ) : pagedSituations.length === 0 ? (
        <CatalogEmpty
          hasQuery={hasQuery}
          pinnedToLevel={searchScope === 'level'}
          query={searchQuery.trim()}
          generateDisabled={isGeneratingAi || isSessionLocked}
          onClearFilters={clearFilters}
          onSearchAllLevels={() => patchUi({ scope: 'all', page: 1 })}
          onGenerate={generateForQuery}
        />
      ) : (
        <ul className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-2">
          {pagedSituations.map((sit) => (
            <CatalogSituationCard
              key={sit.id}
              sit={sit}
              activeLang={activeLang}
              selectedMode={selectedMode}
              twistIdx={twistByCardId[sit.id] ?? null}
              spinSeq={twistSpinSeqById[sit.id] ?? 0}
              favPopSeq={favPopSeqById[sit.id] ?? 0}
              isFav={favoriteSet.has(sit.id)}
              isDone={completedSet.has(sit.id)}
              isSelected={selectedScenarioId === sit.id}
              isRubyAst={isRubyAstActive}
              isSessionLocked={isSessionLocked}
              canStartLive={canStartLive}
              hasActiveKey={hasActiveKey}
              onToggleFavorite={handleToggleFavorite}
              onDelete={handleDeleteAi}
              onClearTwist={handleClearTwist}
              onToggleTwist={handleToggleRandomTwist}
              onWarmup={handleWarmup}
              onStart={handleStartNow}
            />
          ))}
        </ul>
      )}

      <CatalogPager
        safePage={safePage}
        totalPages={totalPages}
        count={filteredSituations.length}
        onGoTo={goToPage}
      />

      <CatalogAiSheet
        isOpen={aiSheetOpen}
        onClose={() => setAiSheetOpen(false)}
        levelLabel={activeLevelBadge}
        domainLabel={
          selectedDomain === 'all'
            ? t('components.catalogBrowser.filterAll')
            : formatDomainLabel(selectedDomain)
        }
        topicHint={topicHint}
        onTopicHintChange={setTopicHint}
        isGenerating={isGeneratingAi}
        disabled={isSessionLocked}
        onSubmit={() => {
          void handleExpandAiCatalog();
        }}
      />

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
