import {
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
import { useEffect, useMemo, useRef, useState } from 'react';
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
import type { CatalogSituation, SpeakingDomainId } from '../../../core/storage/types';
import { selectAiCatalogSituations, useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { formatUiError } from '../../utils/formatUiError';
import { formatTrainingModeLabel, isRubyAstLanguage } from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';
import { SelectField } from '../ui/SelectField';
import { DOMAIN_LABELS_VI, formatCatalogLevelBadge, SPEAKING_DOMAINS } from './catalogDisplay';

const PAGE_SIZE = 20;

type CatalogStatusFilter = 'all' | 'uncompleted' | 'completed' | 'favorite';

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
  const toggleFavoriteSituation = useAppStore((s) => s.toggleFavoriteSituation);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);

  const sessionState = useSessionStore((s) => s.sessionState);
  const startSession = useSessionStore((s) => s.startSession);
  const enterWarmup = useSessionStore((s) => s.enterWarmup);

  const activeLang = settings.preferredLanguage;
  const levelSpecs = useMemo(() => getCatalogLevelsForLanguage(activeLang), [activeLang]);
  const [selectedLevelKey, setSelectedLevelKey] = useState<string>(() => {
    const specs = getCatalogLevelsForLanguage(activeLang);
    return specs.find((spec) => spec.cefr === 'A1')?.key ?? specs[0]?.key ?? 'A1';
  });
  const prevBandRef = useRef(settings.preferredBand);
  const [selectedDomain, setSelectedDomain] = useState<SpeakingDomainId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<CatalogStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [twistByCardId, setTwistByCardId] = useState<Record<string, number | null>>({});
  const [twistSpinSeqById, setTwistSpinSeqById] = useState<Record<string, number>>({});
  const [favPopSeqById, setFavPopSeqById] = useState<Record<string, number>>({});

  useEffect(() => {
    if (prevBandRef.current !== settings.preferredBand) {
      prevBandRef.current = settings.preferredBand;
      setSelectedLevelKey(mapBandToCatalogLevel(activeLang, settings.preferredBand));
      setPage(1);
      return;
    }
    if (!levelSpecs.some((spec) => spec.key === selectedLevelKey)) {
      const a1Fallback = levelSpecs.find((spec) => spec.cefr === 'A1')?.key;
      setSelectedLevelKey(a1Fallback ?? levelSpecs[0]?.key ?? 'A0');
      setPage(1);
    }
  }, [activeLang, settings.preferredBand, levelSpecs, selectedLevelKey]);

  const activeLevelSpec = levelSpecs.find((spec) => spec.key === selectedLevelKey) ?? levelSpecs[0];
  const activeLevelBadge = activeLevelSpec?.label ?? selectedLevelKey;

  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [topicHint, setTopicHint] = useState('');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiStatus, setAiStatus] = useState<{ kind: 'success' | 'error'; message: string } | null>(
    null,
  );

  const hasBuiltinCatalog = BUILTIN_LANGUAGE_CODES.has(activeLang.toLowerCase());
  const staticCatalog = catalogsByLanguage[activeLang];

  useEffect(() => {
    setPage(1);
    setCatalogError(null);
    const existingCatalog = useAppStore.getState().catalogsByLanguage[activeLang];
    if (!hasBuiltinCatalog || existingCatalog) {
      setIsLoadingCatalog(false);
      return;
    }
    let cancelled = false;
    setIsLoadingCatalog(true);
    void loadCatalogForLanguage(activeLang)
      .catch((err) => {
        if (!cancelled) {
          setCatalogError(formatUiError(err));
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
  }, [activeLang, hasBuiltinCatalog, loadCatalogForLanguage]);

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

  const filteredSituations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const numQuery = query.startsWith('#') ? query.slice(1) : query;

    return levelSituations.filter((sit) => {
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
      const haystack = `${plainTitle} ${sit.userRole} ${sit.goalVi}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [
    levelSituations,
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
    const modeToUse = selectedMode === 'exam_sim' ? 'roleplay' : selectedMode;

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

  const handleExpandAiCatalog = async () => {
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
        topicHint: topicHint.trim() || undefined,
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

  const activeModeLabel = formatTrainingModeLabel(
    selectedMode === 'exam_sim' ? 'roleplay' : selectedMode,
  );
  const firstLevelLabel = levelSpecs[0]?.label ?? 'A0';
  const lastLevelLabel = levelSpecs[levelSpecs.length - 1]?.label ?? 'C2';
  const totalCatalogCountLabel = staticCatalog?.length ? String(staticCatalog.length) : '2.900+';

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
              Kho Tình huống Nói ({activeLevelBadge} ·{' '}
              <span data-testid="catalog-level-completion">
                {levelCompletedCount}/{levelSituations.length}
              </span>{' '}
              đã nói)
            </h2>
            <span
              data-testid="catalog-active-mode-badge"
              className="inline-flex items-center rounded-full border border-[var(--accent-text)]/30 bg-[var(--tint-brand-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]"
            >
              Chế độ: {activeModeLabel}
            </span>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            {totalCatalogCountLabel} tình huống chuẩn hóa theo cấp độ {firstLevelLabel}–
            {lastLevelLabel} kèm Twist ngẫu nhiên và mở rộng vô hạn #101+.
          </p>
        </div>
      </div>

      <div
        role="group"
        aria-label="Cấp độ luyện nói"
        className="no-scrollbar scroll-fade-x flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 pr-6 sm:flex-wrap sm:pr-0"
      >
        {levelSpecs.map((spec) => {
          const active = selectedLevelKey === spec.key;
          return (
            <button
              key={spec.key}
              type="button"
              data-testid={`catalog-level-tab-${spec.key}`}
              aria-pressed={active}
              onClick={() => {
                setSelectedLevelKey(spec.key);
                setPage(1);
              }}
              className={`lingo-press lingo-focusable h-9 max-sm:h-10 shrink-0 whitespace-nowrap rounded-xl border px-2.5 text-xs font-semibold sm:px-3 ${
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
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              className="lingo-field h-10 max-sm:h-11 w-full rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] py-1.5 pl-9 pr-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] [box-shadow:var(--shadow-control)] [&::-webkit-search-cancel-button]:hidden"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Xóa từ khóa tìm kiếm"
                onClick={() => {
                  setSearchQuery('');
                  setPage(1);
                }}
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
            selectClassName="h-10 max-sm:h-11 min-w-[144px]"
            onChange={(e) => {
              setStatusFilter(e.target.value as CatalogStatusFilter);
              setPage(1);
            }}
          >
            <option value="all">Tất cả</option>
            <option value="uncompleted">Chưa nói</option>
            <option value="completed">Đã xong</option>
            <option value="favorite">Yêu thích</option>
          </SelectField>
        </div>

        <div className="flex flex-col items-stretch gap-2 rounded-xl border border-[var(--state-ai-speaking)]/25 bg-[var(--tint-ai-bg)]/35 p-2 sm:flex-row sm:items-center sm:p-1.5">
          <input
            type="text"
            aria-label="Từ khóa gợi ý kịch bản AI"
            placeholder="Gợi ý AI (vd: bán hàng B2B)..."
            value={topicHint}
            disabled={isGeneratingAi || isSessionLocked}
            onChange={(e) => setTopicHint(e.target.value)}
            className="lingo-field h-10 sm:h-9 w-full min-w-0 flex-1 rounded-lg border border-[var(--border-control)] bg-[var(--surface-control)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
          />
          <button
            type="button"
            data-testid="catalog-ai-expand-btn"
            disabled={isGeneratingAi || isSessionLocked}
            onClick={() => {
              void handleExpandAiCatalog();
            }}
            className="lingo-press lingo-focusable h-10 sm:h-9 shrink-0 inline-flex w-full sm:w-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--accent-text)]/40 bg-[var(--tint-brand-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-solid-bg)] hover:text-white disabled:cursor-not-allowed disabled:border-[var(--border-subtle)] disabled:bg-[var(--bg-elevated)] disabled:text-[var(--text-secondary)]"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isGeneratingAi ? 'Đang sinh AI...' : '+10 tình huống AI'}</span>
          </button>
        </div>
      </div>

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
        className="no-scrollbar scroll-fade-x flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 pr-6"
      >
        <button
          type="button"
          data-testid="catalog-domain-all"
          aria-pressed={selectedDomain === 'all'}
          onClick={() => {
            setSelectedDomain('all');
            setPage(1);
          }}
          className={`lingo-press lingo-focusable min-h-9 shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium ${
            selectedDomain === 'all'
              ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
              : 'border-[var(--border-chip)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Tất cả
        </button>
        {SPEAKING_DOMAINS.map((domain) => {
          const active = selectedDomain === domain;
          return (
            <button
              key={domain}
              type="button"
              data-testid={`catalog-domain-${domain}`}
              aria-pressed={active}
              onClick={() => {
                setSelectedDomain(domain);
                setPage(1);
              }}
              className={`lingo-press lingo-focusable min-h-9 shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium ${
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

      {isLoadingCatalog ? (
        <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-secondary)]">
          Đang tải kho tình huống...
        </p>
      ) : pagedSituations.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-secondary)]">
          Không tìm thấy tình huống nào khớp bộ lọc hiện tại.
        </p>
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
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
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
                          <span>Đã nói</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {isAiSituation && (
                        <button
                          type="button"
                          aria-label={`Xóa tình huống AI ${numLabel}`}
                          onClick={() => {
                            void deleteCustomScenario(sit.id);
                          }}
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
                          className="rounded-md border border-[var(--border-chip)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]"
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
                      <span>Biến cố: {sit.twists[twistIdx]}</span>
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

                <div className="grid grid-cols-[auto_1fr_1fr] items-center gap-1.5 border-t border-[var(--border-subtle)]/60 pt-2.5 sm:flex sm:justify-between sm:gap-2">
                  <button
                    type="button"
                    data-testid={`catalog-twist-btn-${sit.id}`}
                    onClick={() => handleToggleRandomTwist(sit)}
                    className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-recessed)] sm:px-2.5 sm:text-xs"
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
                    <span>Đổi Twist</span>
                  </button>

                  <button
                    type="button"
                    data-testid={`catalog-warmup-btn-${sit.id}`}
                    disabled={isSessionLocked}
                    onClick={() => {
                      void handleWarmup(sit);
                    }}
                    className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-recessed)] disabled:opacity-50 sm:ml-auto sm:px-3 sm:text-xs"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Khởi động</span>
                  </button>

                  <button
                    type="button"
                    data-testid={`catalog-start-btn-${sit.id}`}
                    disabled={!canStartLive}
                    title={!hasActiveKey ? 'Thêm API Key để bắt đầu nói' : undefined}
                    onClick={() => handleStartNow(sit)}
                    className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[var(--accent-text)]/40 bg-[var(--tint-brand-bg)] px-2 py-1.5 text-[11px] font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-solid-bg)] hover:text-white disabled:cursor-not-allowed disabled:border-[var(--border-subtle)] disabled:bg-[var(--bg-surface)] disabled:text-[var(--text-secondary)] sm:px-3.5 sm:text-xs"
                  >
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Nói ngay</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-col gap-2.5 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <span data-testid="catalog-pagination-info" className="tabular-nums">
          Trang {safePage}/{totalPages} · {filteredSituations.length} tình huống
        </span>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
          <button
            type="button"
            data-testid="catalog-prev-page"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full justify-center sm:w-auto items-center gap-1 rounded-lg border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-3 py-1.5 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-recessed)] disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Trang trước</span>
          </button>
          <button
            type="button"
            data-testid="catalog-next-page"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full justify-center sm:w-auto items-center gap-1 rounded-lg border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-3 py-1.5 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-recessed)] disabled:opacity-40"
          >
            <span>Trang sau</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}

export default CatalogBrowser;
