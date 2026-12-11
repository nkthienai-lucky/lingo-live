import '../../locales/lazy/components';
import { Eye, EyeOff } from 'lucide-react';
import { FALLBACK_SPEECH_BCP47 } from '../utils/format';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { SituationWarmupData } from '../../core/gemini/CatalogAiGenerator';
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
import '../../locales/lazy/onboarding';
import { useOnboardingStore } from '../../state/onboardingStore';
import { SegmentedControl } from './ui/SegmentedControl';
import { useMicCheck } from './warmup/useMicCheck';
import { WarmupCtaBar } from './warmup/WarmupCtaBar';
import { WarmupDeckNav } from './warmup/WarmupDeckNav';
import { WarmupMicCheckBar } from './warmup/WarmupMicCheckBar';
import { WarmupMissionBrief } from './warmup/WarmupMissionBrief';
import { WarmupNotices } from './warmup/WarmupNotices';
import { WarmupPhraseCard } from './warmup/WarmupPhraseCard';

const LazyWordLookupModal = lazy(() => import('./WordLookupModal'));

type WarmupViewMode = 'list' | 'deck';

export interface WarmupCardProps {
  scenario?: ScenarioPack | null;
  language?: LanguageCode;
  onStartLive?: () => void;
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
  const adapters = useAppStore((s) => s.adapters);
  const micCheck = useMicCheck(adapters?.audio);
  const micCheckStatus = micCheck.status;
  const micCheckRms = micCheck.rms;
  const micCheckMessage = micCheck.message;

  const startSession = useSessionStore((s) => s.startSession);
  const resetToIdle = useSessionStore((s) => s.resetToIdle);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isHydratingWarmup, setIsHydratingWarmup] = useState(false);
  const [fallbackWarmupById, setFallbackWarmupById] = useState<Record<string, SituationWarmupData>>(
    {},
  );
  const [listenedMap, setListenedMap] = useState<Record<string, true>>({});
  const [activeSpokenPhrase, setActiveSpokenPhrase] = useState<string | null>(null);
  const [autoPhoneticsByPhrase, setAutoPhoneticsByPhrase] = useState<Record<string, string>>({});
  const [activeRecallMode, setActiveRecallMode] = useState(false);
  const [revealedByPhrase, setRevealedByPhrase] = useState<Record<string, true>>({});
  const [viewMode, setViewMode] = useState<WarmupViewMode>('list');
  const [deckIndex, setDeckIndex] = useState(0);
  const [lookupTarget, setLookupTarget] = useState<{
    phrase: string;
    contextSentence: string;
  } | null>(null);
  const attemptedHydrateIdsRef = useRef<Set<string>>(new Set());
  const speechTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
                hintVi: t('components.warmupCard.sample_sentence', { n: idx + 1 }),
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

  const bcp47 = languageRegistry.getProfile(resolvedLanguage)?.bcp47 ?? FALLBACK_SPEECH_BCP47;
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
      const starterLabels = [
        t('components.warmupCard.starter_opening'),
        t('components.warmupCard.starter_exchange'),
        t('components.warmupCard.starter_confirm'),
      ];
      return matchedCatalogSituation.starterSentences.map((sentence, idx) => ({
        phrase: sentence,
        meaningVi: starterLabels[idx] ?? starterLabels[0]!,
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

  const resolvedScenarioId = resolvedScenario?.id ?? null;
  useEffect(() => {
    setListenedMap({});
    setActiveSpokenPhrase(null);
    setRevealedByPhrase({});
    setDeckIndex(0);
  }, [resolvedScenarioId, resolvedLanguage]);

  useEffect(() => {
    const missing = phrases.filter(
      (item) => !item.phonetics && item.phrase.trim() && !autoPhoneticsByPhrase[item.phrase],
    );
    if (missing.length === 0 || !languageRegistry.has(resolvedLanguage)) {
      return;
    }
    let cancelled = false;
    for (const item of missing) {
      void languageRegistry
        .getPhonetics(resolvedLanguage, item.phrase)
        .then((phonetics) => {
          if (cancelled || !phonetics) {
            return;
          }
          setAutoPhoneticsByPhrase((prev) =>
            prev[item.phrase] === phonetics ? prev : { ...prev, [item.phrase]: phonetics },
          );
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [phrases, resolvedLanguage, languageRegistry, autoPhoneticsByPhrase]);

  useEffect(() => {
    return () => {
      if (speechTimerRef.current) {
        clearTimeout(speechTimerRef.current);
      }
    };
  }, []);

  const handleListenPhrase = (phraseKey: string, spokenPlain: string) => {
    setListenedMap((prev) => (prev[phraseKey] ? prev : { ...prev, [phraseKey]: true }));
    if (activeRecallMode) {
      setRevealedByPhrase((prev) => (prev[phraseKey] ? prev : { ...prev, [phraseKey]: true }));
    }
    setActiveSpokenPhrase(phraseKey);
    if (speechTimerRef.current) {
      clearTimeout(speechTimerRef.current);
    }
    speechTimerRef.current = setTimeout(() => {
      setActiveSpokenPhrase((curr) => (curr === phraseKey ? null : curr));
    }, 2200);
    speakSampleWithBrowserTts(spokenPlain, bcp47);
  };

  const listenedCount = phrases.reduce(
    (count, item) => (listenedMap[item.phrase] ? count + 1 : count),
    0,
  );
  const listenedPct = phrases.length > 0 ? Math.round((listenedCount / phrases.length) * 100) : 0;

  const userRoleLabel =
    matchedCatalogSituation?.userRole ?? t('uxOnboarding.warmup.defaultUserRole');
  const aiRoleLabel = matchedCatalogSituation?.aiRole ?? resolvedScenario?.aiPersona ?? '';
  const missionBandLabel = matchedCatalogSituation
    ? matchedCatalogSituation.level
    : resolvedScenario
      ? resolvedScenario.minBand === resolvedScenario.maxBand
        ? resolvedScenario.minBand
        : `${resolvedScenario.minBand}–${resolvedScenario.maxBand}`
      : null;
  const missionGoal =
    matchedCatalogSituation?.goalVi ?? resolvedScenario?.objectiveChecklist?.[0] ?? null;

  const hasDedicatedWarmupPhrases = Boolean(
    (hydratedWarmup && hydratedWarmup.warmupPhrases.length > 0) ||
    (resolvedScenario && resolvedScenario.warmupPhrases.length > 0),
  );
  const missionStarter = matchedCatalogSituation
    ? hasDedicatedWarmupPhrases
      ? (matchedCatalogSituation.starterSentences?.[0] ?? null)
      : null
    : (resolvedScenario?.openingPrompt ?? null);

  const handleStartLive = () => {
    if (!isSecureContext) {
      return;
    }
    // Hand the mic and speakers to the live session in this same click (`UX-STG-31`): stop the
    // sample voice and the mic check synchronously, before `startSession` unlocks AudioContext.
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    micCheck.cancelNow();
    const startLive = () => {
      if (onStartLive) {
        onStartLive();
        return;
      }
      void startSession();
      setActiveScreen('stage');
    };
    if (!hasActiveKey) {
      // Warm-up works without a key; only this step needs one (`UX-NAV-37`).
      useOnboardingStore.getState().setPendingIntent({
        label: resolvedScenario?.titleVi ?? t('uxOnboarding.warmup.startLive'),
        run: startLive,
      });
      onOpenKeyVault?.();
      return;
    }
    startLive();
  };

  const handlePinPhrase = async (item: WarmupPhrase) => {
    setErrorMessage(null);
    const resolvedPhonetics = item.phonetics ?? autoPhoneticsByPhrase[item.phrase];
    try {
      await pinPhrase({
        language: resolvedLanguage,
        phrase: item.phrase,
        ...(resolvedPhonetics ? { phonetics: resolvedPhonetics } : {}),
        meaningVi: item.meaningVi,
        ...(item.example ? { contextNote: item.example } : {}),
      });
    } catch (err) {
      setErrorMessage(formatUiError(err));
    }
  };

  const handleGoHome = () => {
    if (onGoHome) {
      onGoHome();
      return;
    }
    resetToIdle();
    setActiveScreen('home');
  };

  const safeDeckIndex = phrases.length > 0 ? Math.min(deckIndex, phrases.length - 1) : 0;
  const activeDeckPhrase = phrases[safeDeckIndex] ?? null;

  const renderPhraseCard = (item: WarmupPhrase) => (
    <WarmupPhraseCard
      key={item.phrase}
      item={item}
      language={resolvedLanguage}
      isRubyAst={isRubyAst}
      phoneticsLangAttr={phoneticsLangAttr}
      autoPhonetics={autoPhoneticsByPhrase[item.phrase]}
      isPinned={pinnedPhraseSet.has(item.phrase.trim().toLowerCase())}
      isActiveSpoken={activeSpokenPhrase === item.phrase}
      isMasked={activeRecallMode && !revealedByPhrase[item.phrase]}
      onLookup={(phrase) => setLookupTarget({ phrase, contextSentence: phrase })}
      onListen={handleListenPhrase}
      onPin={(entry) => {
        void handlePinPhrase(entry);
      }}
      onReveal={(phraseKey) => setRevealedByPhrase((prev) => ({ ...prev, [phraseKey]: true }))}
    />
  );

  return (
    <section
      aria-label={t('components.warmupCard.title')}
      className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)]/80 bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              {t('components.warmupCard.title')}
            </h2>
            {phrases.length > 0 && (
              <span
                data-testid="warmup-listened-progress"
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)]/80 bg-[var(--bg-recessed)] px-2.5 py-0.5 tabular-nums text-xs font-medium text-[var(--text-secondary)]"
              >
                <span>
                  {t('uxOnboarding.warmup.listened', {
                    done: listenedCount,
                    total: phrases.length,
                  })}
                </span>
                <span
                  aria-hidden="true"
                  className="inline-block h-1.5 w-10 overflow-hidden rounded-full bg-[var(--bg-elevated)]"
                >
                  <span
                    style={{ transform: `scaleX(${listenedPct / 100})` }}
                    className="block h-full w-full origin-left rounded-full bg-[var(--state-success)] transition-transform duration-300 ease-out"
                  />
                </span>
              </span>
            )}
          </div>

          {resolvedScenario && (
            <span className="rounded-xl bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]">
              {isRubyAst ? (
                <RubyText text={resolvedScenario.titleVi} lang={resolvedLanguage} />
              ) : (
                resolvedScenario.titleVi
              )}
            </span>
          )}
        </div>

        {phrases.length > 0 && (
          <div className="grid grid-cols-1 gap-2 sm:flex sm:items-center sm:justify-between">
            {phrases.length > 1 && (
              <SegmentedControl
                ariaLabel={t('uxOnboarding.warmup.viewModeLabel')}
                testId="warmup-view-mode-toggle"
                size="sm"
                variant="surface"
                fullWidth
                options={[
                  { value: 'list', label: t('uxOnboarding.warmup.viewList') },
                  { value: 'deck', label: t('uxOnboarding.warmup.viewDeck') },
                ]}
                value={viewMode}
                onChange={(nextMode) => setViewMode(nextMode)}
                className="sm:w-auto"
              />
            )}

            <button
              type="button"
              data-testid="warmup-active-recall-toggle"
              aria-pressed={activeRecallMode}
              onClick={() => {
                setActiveRecallMode((prev) => !prev);
                setRevealedByPhrase({});
              }}
              className={`lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-medium sm:w-auto ${
                activeRecallMode
                  ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                  : 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {activeRecallMode ? (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{t('uxOnboarding.warmup.recallL2')}</span>
            </button>
          </div>
        )}
      </div>

      <WarmupMicCheckBar
        status={micCheckStatus}
        rms={micCheckRms}
        message={micCheckMessage}
        onToggle={() => {
          void micCheck.toggle();
        }}
      />

      {resolvedScenario && (
        <WarmupMissionBrief
          language={resolvedLanguage}
          isRubyAst={isRubyAst}
          userRoleLabel={userRoleLabel}
          aiRoleLabel={aiRoleLabel}
          bandLabel={missionBandLabel}
          goal={missionGoal}
          starter={missionStarter}
        />
      )}

      <WarmupNotices
        isSecureContext={isSecureContext}
        hasActiveKey={hasActiveKey}
        onOpenKeyVault={onOpenKeyVault}
        errorMessage={errorMessage}
        matchedCatalogSituation={matchedCatalogSituation}
        selectedSituationTwistIndex={selectedSituationTwistIndex}
        isHydratingWarmup={isHydratingWarmup}
        phraseCount={phrases.length}
        hasFallbackWarmup={Boolean(fallbackWarmup)}
      />

      {phrases.length === 0 && !isHydratingWarmup ? (
        <p className="rounded-2xl border border-[var(--border-subtle)]/80 bg-[var(--bg-elevated)] p-4 text-sm text-[var(--text-secondary)]">
          {t('components.warmupCard.emptyNotice')}
        </p>
      ) : phrases.length > 0 && viewMode === 'deck' && activeDeckPhrase ? (
        <div data-testid="warmup-focus-deck" className="flex flex-col gap-3">
          <ul className="mx-auto w-full max-w-xl">{renderPhraseCard(activeDeckPhrase)}</ul>

          <WarmupDeckNav
            phrases={phrases}
            index={safeDeckIndex}
            listenedMap={listenedMap}
            onIndexChange={setDeckIndex}
          />
        </div>
      ) : phrases.length > 0 ? (
        <ul
          className={`grid grid-cols-1 gap-3.5 ${
            phrases.length === 3 ? 'md:grid-cols-2 lg:grid-cols-3' : 'md:grid-cols-2'
          }`}
        >
          {phrases.map((item) => renderPhraseCard(item))}
        </ul>
      ) : null}

      {catalogStaticHints.length > 0 && (
        <div
          data-testid="warmup-static-hints"
          className="flex flex-col gap-1.5 rounded-2xl border border-[var(--border-subtle)]/75 bg-[var(--bg-elevated)]/80 p-3.5"
        >
          <p className="text-xs font-semibold text-[var(--text-secondary)]">
            {t('uxOnboarding.warmup.strategyTitle', {
              level: matchedCatalogSituation?.level ?? '',
            })}
          </p>
          <ul className="list-disc space-y-1 pl-4 text-xs text-[var(--text-primary)]">
            {catalogStaticHints.map((hint) => (
              <li key={hint}>{hint}</li>
            ))}
          </ul>
        </div>
      )}

      <WarmupCtaBar
        isSecureContext={isSecureContext}
        onStart={handleStartLive}
        onGoHome={handleGoHome}
      />

      <Suspense fallback={null}>
        {lookupTarget && (
          <LazyWordLookupModal
            isOpen={true}
            phrase={lookupTarget.phrase}
            contextSentence={lookupTarget.contextSentence}
            language={resolvedLanguage}
            scenario={resolvedScenario}
            onClose={() => setLookupTarget(null)}
          />
        )}
      </Suspense>
    </section>
  );
}
