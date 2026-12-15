import '../../../locales/lazy/components';
import '../../../locales/lazy/nav';
import { Dices, Library } from 'lucide-react';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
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
import { BongListen } from '../mascot/BongListen';
import { CatalogAiSheet } from './CatalogAiSheet';
import {
  CatalogDomainChips,
  CatalogLevelTabs,
  CatalogScopeRow,
  CatalogSearchRow,
  type LevelProgress,
} from './CatalogFilters';
import { CatalogPager } from './CatalogPager';
import { CatalogSituationCard } from './CatalogSituationCard';
import { CatalogEmpty, CatalogLoadError, CatalogSkeleton } from './CatalogStates';
import { foldForSearch, pickCardMode } from './catalogDisplay';
import { formatDomainLabel } from './catalogLabels';
import { STICKER_FRAME } from './catalogVisuals';

/**
 * Search text per situation, folded once and kept for the session (`UX-PERF-08`): each keystroke
 * used to re-run Unicode normalisation over every card's title, role and goal.
 */
const foldedSearchCache = new WeakMap<CatalogSituation, string>();
const foldedSearchCacheRuby = new WeakMap<CatalogSituation, string>();
function foldedSearchText(sit: CatalogSituation, isRubyAst: boolean): string {
  const cache = isRubyAst ? foldedSearchCacheRuby : foldedSearchCache;
  let folded = cache.get(sit);
  if (folded === undefined) {
    const plainTitle = isRubyAst ? stripJaRubyAnnotations(sit.titleVi) : sit.titleVi;
    folded = foldForSearch(`${plainTitle} ${sit.userRole} ${sit.goalVi}`);
    cache.set(sit, folded);
  }
  return folded;
}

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

  // Spoken / total per level for the mini bars on the level tabs (`UX-1.7`).
  const progressByLevel = useMemo(() => {
    const map: Record<string, LevelProgress> = {};
    for (const sit of [...(staticCatalog ?? []), ...aiSituationsForLang]) {
      const key = resolveSituationNativeLevel(sit);
      const entry = (map[key] ??= { done: 0, total: 0 });
      entry.total += 1;
      if (completedSet.has(sit.id)) {
        entry.done += 1;
      }
    }
    return map;
  }, [staticCatalog, aiSituationsForLang, completedSet]);

  const levelPct =
    levelSituations.length > 0
      ? Math.round((levelCompletedCount / levelSituations.length) * 100)
      : 0;

  // "Bốc thăm": narrows the grid to one random situation of the level (unspoken first) through
  // the ordinary `#NNN` search pinned to the level, so it is undone with the search clear button.
  const handleSurprise = () => {
    const unspoken = levelSituations.filter((sit) => !completedSet.has(sit.id));
    const pool = unspoken.length > 0 ? unspoken : levelSituations;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (!pick) {
      return;
    }
    patchUi({
      query: `#${String(pick.num).padStart(3, '0')}`,
      scope: 'level',
      domain: 'all',
      status: 'all',
      page: 1,
    });
  };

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

  // Typing stays instant: the field shows each key at once and the ~700-card filter runs on the
  // deferred query, which React can interrupt while the next key arrives (`UX-PERF-08`).
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const filteredSituations = useMemo(() => {
    const query = foldForSearch(deferredSearchQuery.trim());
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
      return foldedSearchText(sit, isRubyAstActive).includes(query);
    });
  }, [
    searchPool,
    selectedDomain,
    statusFilter,
    deferredSearchQuery,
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
      className="flex flex-col gap-4"
    >
      {/* Level hero: sticker card in the HomeHero gradient, the level's spoken count as a big
          number with its bar, a "draw one" shortcut and Bóng (sm+, one per screen). */}
      <div
        data-testid="catalog-hero"
        className={`relative flex items-center gap-4 overflow-hidden rounded-2xl bg-gradient-to-br from-[var(--tint-success-bg)] via-[var(--bg-surface)] to-[var(--tint-wait-bg)] p-4 sm:p-5 ${STICKER_FRAME}`}
      >
        <span
          aria-hidden="true"
          className="ll-blob -right-10 -top-12 h-36 w-36 bg-[var(--family-talk-bg)] opacity-80"
        />
        <div className="relative flex min-w-0 flex-1 flex-col gap-2">
          <p className="inline-flex items-center gap-1.5 text-2xs font-bold uppercase tracking-wide text-[var(--accent-text)]">
            <Library className="h-3.5 w-3.5" aria-hidden="true" />
            {t('uxNav.catalog.hero.eyebrow', { level: activeLevelBadge })}
          </p>
          <h2 className="text-lg leading-tight text-[var(--text-primary)] sm:text-2xl">
            {t('uxNav.catalog.hero.title')}
          </h2>
          <div className="flex flex-wrap items-end gap-x-2 gap-y-1">
            <span
              data-testid="catalog-level-completion"
              className="ll-display text-3xl leading-none tabular-nums text-[var(--text-primary)]"
            >
              {levelCompletedCount}/{levelSituations.length}
            </span>
            <span className="pb-0.5 text-sm font-semibold text-[var(--text-primary)]">
              {t('uxNav.catalog.hero.progress', { level: activeLevelBadge })}
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={levelPct}
            aria-label={t('uxNav.catalog.hero.progressLabel', {
              level: activeLevelBadge,
              done: levelCompletedCount,
              total: levelSituations.length,
            })}
            className="h-3 w-full max-w-md overflow-hidden rounded-full border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-[var(--bg-surface)]"
          >
            <div
              aria-hidden="true"
              className="h-full rounded-full bg-[var(--state-success-solid)] transition-[width] duration-[var(--dur-slow)] ease-out"
              style={{ width: `${levelPct}%` }}
            />
          </div>
          <p className="text-xs text-[var(--text-secondary)]">{catalogSubtitle}</p>
          <button
            type="button"
            data-testid="catalog-surprise-btn"
            disabled={levelSituations.length === 0}
            onClick={handleSurprise}
            className="ll-btn--sticker lingo-press lingo-focusable mt-1 inline-flex min-h-11 w-fit items-center gap-2 rounded-xl bg-[var(--ink)] px-4 text-sm font-bold text-[var(--on-ink)] disabled:opacity-50"
          >
            <Dices className="h-4 w-4" aria-hidden="true" />
            {t('uxNav.catalog.hero.surprise')}
          </button>
        </div>
        <BongListen size={92} className="lingo-float relative shrink-0 max-sm:hidden" />
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:p-4 [box-shadow:var(--shadow-card)]">
        <CatalogLevelTabs
          levelSpecs={levelSpecs}
          selectedLevelKey={selectedLevelKey}
          onSelect={setSelectedLevelKey}
          progressByKey={progressByLevel}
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
      </div>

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
        <ul className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2">
          {pagedSituations.map((sit, index) => (
            <CatalogSituationCard
              key={sit.id}
              index={index}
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
