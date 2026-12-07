import {
  AlertTriangle,
  Bookmark,
  Check,
  Home,
  KeyRound,
  Mic,
  SkipForward,
  Volume2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SituationWarmupData } from '../../core/gemini/CatalogAiGenerator';
import { stripJaRubyAnnotations } from '../../core/languages/JaRubyParser';
import {
  buildStaticLevelHints,
  compileCatalogSituationToScenario,
} from '../../core/packs/CatalogCompiler';
import type {
  CatalogSituation,
  LanguageCode,
  ScenarioPack,
  WarmupPhrase,
} from '../../core/storage/types';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { formatUiError } from '../utils/formatUiError';
import {
  getPhoneticsLangAttr,
  isRubyAstLanguage,
  speakSampleWithBrowserTts,
} from '../utils/languageHelpers';
import { RubyText } from './RubyText';

export interface WarmupCardProps {
  scenario?: ScenarioPack | null;
  language?: LanguageCode;
  onStartLive?: () => void;
  onSkip?: () => void;
  onGoHome?: () => void;
  onOpenKeyVault?: () => void;
}

/**
 * Pre-session 5–8 phrase Warm-up card (`SPEC-UX-01` §4) with safe `speechSynthesis`,
 * `[lang="zh"]` phonetics styling, and 1-tap Phrasebook pinning (`BR-34`, `TC-31`).
 */
export function WarmupCard({
  scenario,
  language,
  onStartLive,
  onSkip,
  onGoHome,
  onOpenKeyVault,
}: WarmupCardProps) {
  const isSecureContext = useAppStore((s) => s.isSecureContext);
  const apiKeys = useAppStore((s) => s.apiKeys);
  const activeKeyId = useAppStore((s) => s.activeKeyId);
  const settings = useAppStore((s) => s.settings);
  const scenariosByKey = useAppStore((s) => s.scenariosByKey);
  const customScenarios = useAppStore((s) => s.customScenarios);
  const catalogsByLanguage = useAppStore((s) => s.catalogsByLanguage);
  const catalogWarmupById = useAppStore((s) => s.catalogWarmupById);
  const selectedSituationTwistIndex = useAppStore((s) => s.selectedSituationTwistIndex);
  const selectedScenarioId = useAppStore((s) => s.selectedScenarioId);
  const phrasebook = useAppStore((s) => s.phrasebook);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const hydrateCatalogWarmup = useAppStore((s) => s.hydrateCatalogWarmup);
  const pinPhrase = useAppStore((s) => s.pinPhrase);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);

  const startSession = useSessionStore((s) => s.startSession);
  const resetToIdle = useSessionStore((s) => s.resetToIdle);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isHydratingWarmup, setIsHydratingWarmup] = useState(false);
  const [fallbackWarmupById, setFallbackWarmupById] = useState<Record<string, SituationWarmupData>>(
    {},
  );
  const attemptedHydrateIdsRef = useRef<Set<string>>(new Set());

  const resolvedLanguage = language ?? settings.preferredLanguage;
  const resolvedScenario = useMemo(() => {
    if (scenario !== undefined) {
      return scenario;
    }
    const axisList = scenariosByKey[`${resolvedLanguage}:${settings.preferredTrack}`] ?? [];
    if (selectedScenarioId) {
      const axisMatch = axisList.find((item) => item.id === selectedScenarioId);
      if (axisMatch) {
        return axisMatch;
      }
      for (const group of Object.values(scenariosByKey)) {
        const match = group.find((item) => item.id === selectedScenarioId);
        if (match) {
          return match;
        }
      }
      const customMatch = customScenarios.find(
        (item) => !item.deletedAt && item.pack.id === selectedScenarioId,
      );
      if (customMatch) {
        return customMatch.pack;
      }
      const langCatalog = catalogsByLanguage[resolvedLanguage] ?? [];
      let catalogSit: CatalogSituation | undefined = langCatalog.find(
        (sit) => sit.id === selectedScenarioId,
      );
      if (!catalogSit) {
        for (const items of Object.values(catalogsByLanguage)) {
          const match = items.find((sit) => sit.id === selectedScenarioId);
          if (match) {
            catalogSit = match;
            break;
          }
        }
      }
      if (catalogSit) {
        return compileCatalogSituationToScenario(catalogSit, {
          twistIndex: selectedSituationTwistIndex,
          personaMood: settings.personaMood,
        });
      }
    }
    return axisList[0] ?? null;
  }, [
    scenario,
    scenariosByKey,
    customScenarios,
    catalogsByLanguage,
    resolvedLanguage,
    settings.preferredTrack,
    settings.personaMood,
    selectedScenarioId,
    selectedSituationTwistIndex,
  ]);

  const matchedCatalogSituation = resolvedScenario?.catalogMeta ?? null;
  const matchedCatalogSituationId = matchedCatalogSituation?.id ?? null;
  const matchedCatalogSituationRef = useRef(matchedCatalogSituation);
  matchedCatalogSituationRef.current = matchedCatalogSituation;

  const activeKey = apiKeys.find((item) => item.id === activeKeyId || item.isActive) ?? null;
  const activeKeyIdentifier = activeKey?.id ?? null;
  const hasActiveKey = activeKey !== null;
  const canStartLive = isSecureContext && hasActiveKey;

  const hydratedWarmup = matchedCatalogSituation
    ? catalogWarmupById[matchedCatalogSituation.id]
    : undefined;
  const fallbackWarmup = matchedCatalogSituation
    ? fallbackWarmupById[matchedCatalogSituation.id]
    : undefined;

  useEffect(() => {
    const situation = matchedCatalogSituationRef.current;
    const existingHydrated = matchedCatalogSituationId
      ? useAppStore.getState().catalogWarmupById[matchedCatalogSituationId]
      : undefined;
    if (!situation || !matchedCatalogSituationId || existingHydrated) {
      setIsHydratingWarmup(false);
      return;
    }
    const attemptKey = `${matchedCatalogSituationId}:${activeKeyIdentifier ?? 'none'}`;
    if (attemptedHydrateIdsRef.current.has(attemptKey)) {
      setIsHydratingWarmup(false);
      return;
    }
    attemptedHydrateIdsRef.current.add(attemptKey);

    let cancelled = false;
    setIsHydratingWarmup(true);
    void hydrateCatalogWarmup(situation)
      .then((res) => {
        if (!cancelled && res.fallbackUsed) {
          setFallbackWarmupById((prev) => ({
            ...prev,
            [situation.id]: {
              warmupPhrases: res.warmupPhrases,
              templates: res.templates,
              staticHints: res.staticHints,
            },
          }));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFallbackWarmupById((prev) => ({
            ...prev,
            [situation.id]: {
              warmupPhrases: [],
              templates: situation.starterSentences.map((pattern, idx) => ({
                pattern,
                hintVi: `Câu mẫu ${idx + 1}`,
              })),
              staticHints: buildStaticLevelHints(situation.level),
            },
          }));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsHydratingWarmup(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [matchedCatalogSituationId, activeKeyIdentifier, hydrateCatalogWarmup]);

  const bcp47 = languageRegistry.getProfile(resolvedLanguage)?.bcp47 ?? 'en-US';
  const phoneticsLangAttr = getPhoneticsLangAttr(languageRegistry, resolvedLanguage);
  const isRubyAst = isRubyAstLanguage(languageRegistry, resolvedLanguage);
  const phrases: WarmupPhrase[] = useMemo(() => {
    if (hydratedWarmup && hydratedWarmup.warmupPhrases.length > 0) {
      return hydratedWarmup.warmupPhrases.slice(0, 8);
    }
    if (resolvedScenario && resolvedScenario.warmupPhrases.length > 0) {
      return resolvedScenario.warmupPhrases.slice(0, 8);
    }
    if (matchedCatalogSituation) {
      const starterLabels = ['Câu mở đầu gợi ý', 'Câu trao đổi chính', 'Câu xác nhận / hỏi lại'];
      return matchedCatalogSituation.starterSentences.map((sentence, idx) => ({
        phrase: sentence,
        meaningVi: starterLabels[idx] ?? 'Câu mở đầu gợi ý',
        example: '',
      }));
    }
    return [];
  }, [hydratedWarmup, resolvedScenario, matchedCatalogSituation]);

  const catalogStaticHints = matchedCatalogSituation
    ? (hydratedWarmup?.staticHints ??
      fallbackWarmup?.staticHints ??
      buildStaticLevelHints(matchedCatalogSituation.level))
    : [];

  const pinnedPhraseSet = useMemo(() => {
    const set = new Set<string>();
    for (const entry of phrasebook) {
      if (!entry.deletedAt && entry.language === resolvedLanguage) {
        set.add(entry.phrase.trim().toLowerCase());
      }
    }
    return set;
  }, [phrasebook, resolvedLanguage]);

  const handleStartLive = () => {
    if (!canStartLive) {
      return;
    }
    if (onStartLive) {
      onStartLive();
      return;
    }
    void startSession();
    setActiveScreen('stage');
  };

  const handlePinPhrase = async (item: WarmupPhrase) => {
    setErrorMessage(null);
    try {
      await pinPhrase({
        language: resolvedLanguage,
        phrase: item.phrase,
        ...(item.phonetics ? { phonetics: item.phonetics } : {}),
        meaningVi: item.meaningVi,
        ...(item.example ? { contextNote: item.example } : {}),
      });
    } catch (err) {
      setErrorMessage(formatUiError(err));
    }
  };

  const handleSkip = () => {
    if (!canStartLive) {
      return;
    }
    if (onSkip) {
      onSkip();
      return;
    }
    handleStartLive();
  };

  const handleGoHome = () => {
    if (onGoHome) {
      onGoHome();
      return;
    }
    resetToIdle();
    setActiveScreen('home');
  };

  return (
    <section
      aria-label={t('components.warmupCard.title')}
      className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">
          {t('components.warmupCard.title')}
        </h2>
        {resolvedScenario && (
          <span className="rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]">
            {isRubyAst ? <RubyText text={resolvedScenario.titleVi} /> : resolvedScenario.titleVi}
          </span>
        )}
      </div>

      {!isSecureContext && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--state-recording)] bg-[var(--bg-elevated)] p-3 text-sm text-[var(--state-recording)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="font-medium">{t('components.quickSetupBar.insecureContextBanner')}</p>
        </div>
      )}

      {!hasActiveKey && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--state-waiting)] bg-[var(--bg-elevated)] p-3.5">
          <div className="flex items-center gap-2.5 text-sm text-[var(--state-waiting)]">
            <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('components.quickSetupBar.addKeyPrompt')}</span>
          </div>
          {onOpenKeyVault && (
            <button
              type="button"
              data-testid="warmup-empty-key-vault-cta"
              onClick={onOpenKeyVault}
              className="min-h-11 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
            >
              {t('components.quickSetupBar.openKeyVault')}
            </button>
          )}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--state-recording)] bg-[var(--bg-elevated)] p-3 text-sm text-[var(--state-recording)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {matchedCatalogSituation && selectedSituationTwistIndex !== null && (
        <div
          data-testid="warmup-twist-badge"
          className="rounded-xl border border-[var(--state-waiting)]/40 bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--state-waiting)]"
        >
          Biến cố: {matchedCatalogSituation.twists[selectedSituationTwistIndex]}
        </div>
      )}

      {isHydratingWarmup && (
        <p className="text-xs text-[var(--text-secondary)]">
          Đang tạo cụm từ khởi động riêng cho tình huống...
        </p>
      )}

      {fallbackWarmup && (
        <p
          data-testid="warmup-static-fallback-notice"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-secondary)]"
        >
          Đang dùng câu mở đầu & chiến lược mẫu cấp độ {matchedCatalogSituation?.level} (ngoại tuyến
          hoặc giới hạn API). Bạn có thể vào nói trực tiếp ngay.
        </p>
      )}

      {phrases.length === 0 ? (
        <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-sm text-[var(--text-secondary)]">
          {t('components.warmupCard.emptyNotice')}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {phrases.map((item) => {
            const isPinned = pinnedPhraseSet.has(item.phrase.trim().toLowerCase());
            const spokenPlain = isRubyAst ? stripJaRubyAnnotations(item.phrase) : item.phrase;
            return (
              <li
                key={item.phrase}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
              >
                <div className="flex flex-col gap-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      lang={resolvedLanguage}
                      className="text-base font-semibold text-[var(--text-primary)]"
                    >
                      {isRubyAst ? <RubyText text={item.phrase} /> : item.phrase}
                    </span>
                    {item.phonetics && (
                      <span
                        lang={phoneticsLangAttr}
                        className="text-xs text-[var(--text-secondary)]"
                      >
                        {item.phonetics}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-medium text-[var(--state-ai-speaking)]">
                    {item.meaningVi}
                  </p>
                  {item.example && (
                    <p
                      lang={resolvedLanguage}
                      className="text-xs italic text-[var(--text-secondary)]"
                    >
                      {isRubyAst ? <RubyText text={item.example} /> : item.example}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-label={`${t('components.warmupCard.listenSample')}: ${spokenPlain}`}
                    onClick={() => speakSampleWithBrowserTts(spokenPlain, bcp47)}
                    className="min-h-11 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                  >
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('components.warmupCard.listenSample')}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isPinned}
                    onClick={() => {
                      void handlePinPhrase(item);
                    }}
                    className="min-h-11 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:border-[var(--state-success)] disabled:text-[var(--state-success)]"
                  >
                    {isPinned ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {isPinned
                        ? t('components.warmupCard.pinned')
                        : t('components.warmupCard.pinPhrase')}
                    </span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {catalogStaticHints.length > 0 && (
        <div
          data-testid="warmup-static-hints"
          className="flex flex-col gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5"
        >
          <p className="text-xs font-semibold text-[var(--text-secondary)]">
            Chiến lược giao tiếp ({matchedCatalogSituation?.level})
          </p>
          <ul className="list-disc space-y-1 pl-4 text-xs text-[var(--text-primary)]">
            {catalogStaticHints.map((hint) => (
              <li key={hint}>{hint}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={handleGoHome}
          className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
        >
          <Home className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('components.warmupCard.backHomeCta')}</span>
        </button>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!canStartLive}
            onClick={handleSkip}
            className="min-h-11 inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <SkipForward className="h-4 w-4" aria-hidden="true" />
            <span>{t('components.warmupCard.skipCta')}</span>
          </button>

          <button
            type="button"
            disabled={!canStartLive}
            title={
              !isSecureContext
                ? t('errors.httpsRequired')
                : !hasActiveKey
                  ? t('components.quickSetupBar.addKeyPrompt')
                  : undefined
            }
            onClick={handleStartLive}
            className="min-h-11 inline-flex items-center gap-2 rounded-xl bg-[var(--state-recording-btn)] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
            <span>{t('components.warmupCard.startLiveCta')}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
