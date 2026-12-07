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
import { useEffect, useMemo, useState } from 'react';
import { stripJaRubyAnnotations } from '../../../core/languages/JaRubyParser';
import {
  deriveTrackFromCatalog,
  mapCefrToTargetBand,
} from '../../../core/languages/LanguageRegistry';
import { compileCatalogSituationToScenario } from '../../../core/packs/CatalogCompiler';
import { BUILTIN_LANGUAGE_CODES } from '../../../core/storage/constants';
import type { CatalogSituation, CefrLevel, SpeakingDomainId } from '../../../core/storage/types';
import { selectAiCatalogSituations, useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { formatUiError } from '../../utils/formatUiError';
import { isRubyAstLanguage } from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';
import {
  CEFR_LEVELS,
  DOMAIN_LABELS_VI,
  formatLevelBadge,
  SPEAKING_DOMAINS,
} from './catalogDisplay';

const PAGE_SIZE = 20;

type CatalogStatusFilter = 'all' | 'uncompleted' | 'completed' | 'favorite';

export interface CatalogBrowserProps {
  onOpenKeyVault?: () => void;
}

/**
 * Lazy-loaded 2,400+ Level-Indexed Speaking Catalog Browser + `#101+` AI Expander (`SPEC-P4-M4` §3.1–3.2).
 */
export function CatalogBrowser({ onOpenKeyVault }: CatalogBrowserProps) {
  const isSecureContext = useAppStore((s) => s.isSecureContext);
  const apiKeys = useAppStore((s) => s.apiKeys);
  const activeKeyId = useAppStore((s) => s.activeKeyId);
  const settings = useAppStore((s) => s.settings);
  const customScenarios = useAppStore((s) => s.customScenarios);
  const catalogsByLanguage = useAppStore((s) => s.catalogsByLanguage);
  const selectedMode = useAppStore((s) => s.selectedMode);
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
  const [selectedLevel, setSelectedLevel] = useState<CefrLevel>('A1');
  const [selectedDomain, setSelectedDomain] = useState<SpeakingDomainId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<CatalogStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [twistByCardId, setTwistByCardId] = useState<Record<string, number | null>>({});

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
    const curated = (staticCatalog ?? []).filter((sit) => sit.level === selectedLevel);
    const aiForLevel = aiSituationsForLang.filter((sit) => sit.level === selectedLevel);
    return [...curated, ...aiForLevel].sort((a, b) => a.num - b.num);
  }, [staticCatalog, aiSituationsForLang, selectedLevel]);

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
        level: selectedLevel,
        domain: selectedDomain === 'all' ? undefined : selectedDomain,
        topicHint: topicHint.trim() || undefined,
        count: 10,
      });
      setTopicHint('');
      setAiStatus({
        kind: 'success',
        message: `Đã thêm ${created.length} tình huống AI mới (#101+) cho cấp độ ${selectedLevel}.`,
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

  return (
    <section
      id="catalog-browser"
      aria-label="Kho bài luyện nói"
      data-testid="catalog-browser"
      className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-lg font-bold text-[var(--text-primary)]">
            Kho Tình huống Nói ({formatLevelBadge(activeLang, selectedLevel)} ·{' '}
            <span data-testid="catalog-level-completion">
              {levelCompletedCount}/{levelSituations.length}
            </span>{' '}
            đã nói)
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            600 tình huống chuẩn hóa theo cấp độ A0–C1 kèm Twist ngẫu nhiên và mở rộng vô hạn #101+.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            aria-label="Từ khóa gợi ý kịch bản AI"
            placeholder="Gợi ý riêng (vd: bán hàng B2B)..."
            value={topicHint}
            disabled={isGeneratingAi || isSessionLocked}
            onChange={(e) => setTopicHint(e.target.value)}
            className="min-h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
          />
          <button
            type="button"
            data-testid="catalog-ai-expand-btn"
            disabled={isGeneratingAi || isSessionLocked}
            onClick={() => {
              void handleExpandAiCatalog();
            }}
            className="min-h-10 inline-flex items-center gap-1.5 rounded-xl border border-[var(--state-ai-speaking)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--state-ai-speaking)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:opacity-50"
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
              ? 'border-[var(--state-recording)] bg-[var(--bg-elevated)] text-[var(--state-recording)]'
              : 'border-[var(--state-success)] bg-[var(--bg-elevated)] text-[var(--state-success)]'
          }`}
        >
          {aiStatus.message}
        </p>
      )}

      {catalogError && (
        <p
          role="alert"
          className="rounded-xl border border-[var(--state-recording)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--state-recording)]"
        >
          {catalogError}
        </p>
      )}

      <div role="group" aria-label="Cấp độ CEFR" className="flex flex-wrap gap-2">
        {CEFR_LEVELS.map((level) => {
          const active = selectedLevel === level;
          return (
            <button
              key={level}
              type="button"
              data-testid={`catalog-level-tab-${level}`}
              aria-pressed={active}
              onClick={() => {
                setSelectedLevel(level);
                setPage(1);
              }}
              className={`min-h-10 rounded-xl border px-3 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] ${
                active
                  ? 'border-[var(--state-ai-speaking)] bg-[var(--accent-solid-bg)] text-white'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
              }`}
            >
              {formatLevelBadge(activeLang, level)}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-48">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Tìm kiếm bài luyện nói"
            data-testid="catalog-search-input"
            placeholder="Tìm theo tên, vai nói, mục tiêu hoặc #001..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            className="min-h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
          />
        </div>

        <select
          aria-label="Lọc trạng thái hoàn thành"
          data-testid="catalog-status-filter"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as CatalogStatusFilter);
            setPage(1);
          }}
          className="min-h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
        >
          <option value="all">Tất cả</option>
          <option value="uncompleted">Chưa nói</option>
          <option value="completed">Đã xong</option>
          <option value="favorite">Yêu thích</option>
        </select>
      </div>

      <div role="group" aria-label="Bộ lọc lĩnh vực giao tiếp" className="flex flex-wrap gap-1.5">
        <button
          type="button"
          data-testid="catalog-domain-all"
          aria-pressed={selectedDomain === 'all'}
          onClick={() => {
            setSelectedDomain('all');
            setPage(1);
          }}
          className={`min-h-9 rounded-lg border px-2.5 py-1 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] ${
            selectedDomain === 'all'
              ? 'border-[var(--state-ai-speaking)] bg-[var(--bg-elevated)] text-[var(--state-ai-speaking)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
              className={`min-h-9 rounded-lg border px-2.5 py-1 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] ${
                active
                  ? 'border-[var(--state-ai-speaking)] bg-[var(--bg-elevated)] text-[var(--state-ai-speaking)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {pagedSituations.map((sit) => {
            const twistIdx = twistByCardId[sit.id] ?? null;
            const isFav = favoriteSet.has(sit.id);
            const isDone = completedSet.has(sit.id);
            const isAiSituation = Boolean(sit.isCustomAi || sit.num >= 101);
            const numLabel = `#${String(sit.num).padStart(3, '0')}`;

            return (
              <li
                key={sit.id}
                data-testid={`catalog-card-${sit.id}`}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
              >
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 font-mono font-bold text-[var(--state-ai-speaking)]">
                        {numLabel}
                      </span>
                      {isAiSituation && (
                        <span className="rounded bg-[var(--state-ai-speaking)]/15 px-1.5 py-0.5 font-semibold text-[var(--state-ai-speaking)]">
                          AI
                        </span>
                      )}
                      <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-secondary)]">
                        {DOMAIN_LABELS_VI[sit.domain]}
                      </span>
                      {isDone && (
                        <span
                          data-testid={`catalog-done-badge-${sit.id}`}
                          className="inline-flex items-center gap-1 rounded bg-[var(--bg-surface)] px-2 py-0.5 font-medium text-[var(--state-success)]"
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
                          className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--state-recording)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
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
                          void toggleFavoriteSituation(sit.id);
                        }}
                        className={`min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg border bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] ${
                          isFav
                            ? 'border-[var(--state-waiting)] text-[var(--state-waiting)]'
                            : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Star
                          className="h-4 w-4"
                          fill={isFav ? 'currentColor' : 'none'}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </div>

                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    {isRubyAstActive ? <RubyText text={sit.titleVi} /> : sit.titleVi}
                  </h3>

                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    Vai: <span className="text-[var(--text-primary)]">{sit.userRole}</span>
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">{sit.goalVi}</p>

                  {twistIdx !== null && (
                    <div
                      data-testid={`catalog-twist-preview-${sit.id}`}
                      className="mt-1 flex items-start justify-between gap-2 rounded-lg border border-[var(--state-waiting)]/40 bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--state-waiting)]"
                    >
                      <span>Biến cố: {sit.twists[twistIdx]}</span>
                      <button
                        type="button"
                        aria-label={`Bỏ biến cố ${numLabel}`}
                        onClick={() => handleClearTwist(sit.id)}
                        className="shrink-0 rounded p-0.5 hover:bg-[var(--bg-elevated)]"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    data-testid={`catalog-twist-btn-${sit.id}`}
                    onClick={() => handleToggleRandomTwist(sit)}
                    className="min-h-9 inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                  >
                    <Shuffle
                      className="h-3.5 w-3.5 text-[var(--state-waiting)]"
                      aria-hidden="true"
                    />
                    <span>Đổi Twist</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid={`catalog-warmup-btn-${sit.id}`}
                      disabled={isSessionLocked}
                      onClick={() => {
                        void handleWarmup(sit);
                      }}
                      className="min-h-9 inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:opacity-50"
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
                      className="min-h-9 inline-flex items-center gap-1 rounded-lg bg-[var(--state-recording-btn)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Nói ngay</span>
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)]">
        <span data-testid="catalog-pagination-info" className="tabular-nums">
          Trang {safePage}/{totalPages} · {filteredSituations.length} tình huống
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="catalog-prev-page"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="min-h-9 inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Trang trước</span>
          </button>
          <button
            type="button"
            data-testid="catalog-next-page"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="min-h-9 inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:opacity-40"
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
