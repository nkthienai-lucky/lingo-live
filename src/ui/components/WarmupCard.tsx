import {
  AlertTriangle,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  Home,
  KeyRound,
  Mic,
  SkipForward,
  Volume2,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SituationWarmupData } from '../../core/gemini/CatalogAiGenerator';
import { stripJaRubyAnnotations } from '../../core/languages/JaRubyParser';
import { romanizeKoreanWithRules } from '../../core/languages/KoRomanizer';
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
import { SegmentedControl } from './ui/SegmentedControl';

const LazyWordLookupModal = lazy(() => import('./WordLookupModal'));

type WarmupViewMode = 'list' | 'deck';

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
  const adapters = useAppStore((s) => s.adapters);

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
  const [micCheckStatus, setMicCheckStatus] = useState<
    'idle' | 'checking' | 'ready' | 'quiet' | 'denied' | 'error'
  >('idle');
  const [micCheckRms, setMicCheckRms] = useState(0);
  const [micCheckMessage, setMicCheckMessage] = useState<string | null>(null);
  const attemptedHydrateIdsRef = useRef<Set<string>>(new Set());
  const speechTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const micCheckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const micCheckRunIdRef = useRef(0);
  const micCheckActiveRef = useRef(false);
  const micCheckPeakRmsRef = useRef(0);
  const micCheckChunkCountRef = useRef(0);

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
      if (micCheckTimerRef.current) {
        clearTimeout(micCheckTimerRef.current);
        micCheckTimerRef.current = null;
      }
      micCheckRunIdRef.current += 1;
      if (micCheckActiveRef.current) {
        micCheckActiveRef.current = false;
        void adapters?.audio?.stopCapture?.().catch(() => undefined);
      }
    };
  }, [adapters]);

  const finishMicCaptureCheck = (runId: number) => {
    if (micCheckRunIdRef.current !== runId) {
      return;
    }
    if (micCheckTimerRef.current) {
      clearTimeout(micCheckTimerRef.current);
      micCheckTimerRef.current = null;
    }
    micCheckActiveRef.current = false;
    try {
      adapters?.audio?.setMicGate?.(false);
    } catch {
      // Ignore optional mic gate cleanup errors in stubbed test environments
    }
    void adapters?.audio?.stopCapture?.().catch(() => undefined);

    if (micCheckChunkCountRef.current > 0 && micCheckPeakRmsRef.current < 0.008) {
      setMicCheckStatus('quiet');
      setMicCheckMessage('Đã nhận micro nhưng tín hiệu hơi nhỏ — hãy nói gần micro hơn.');
    } else {
      setMicCheckStatus('ready');
      setMicCheckMessage('Micro sẵn sàng thu âm.');
    }
  };

  const handleMicCheck = async () => {
    if (micCheckStatus === 'checking') {
      finishMicCaptureCheck(micCheckRunIdRef.current);
      return;
    }

    const runId = micCheckRunIdRef.current + 1;
    micCheckRunIdRef.current = runId;
    micCheckPeakRmsRef.current = 0;
    micCheckChunkCountRef.current = 0;
    setMicCheckRms(0);
    setMicCheckStatus('checking');
    setMicCheckMessage('Đang kiểm tra micro trong 3 giây...');

    const audioAdapter = adapters?.audio;
    if (!audioAdapter?.requestPermission) {
      setMicCheckStatus('ready');
      setMicCheckMessage('Chưa có trình thu trực tiếp — kiểm tra quyền khi vào nói.');
      return;
    }

    let granted = false;
    try {
      granted = await audioAdapter.requestPermission();
    } catch {
      if (micCheckRunIdRef.current !== runId) {
        return;
      }
      setMicCheckStatus('error');
      setMicCheckMessage('Không thể kiểm tra quyền Micro trên trình duyệt này.');
      return;
    }

    if (micCheckRunIdRef.current !== runId) {
      return;
    }

    if (!granted) {
      setMicCheckStatus('denied');
      setMicCheckMessage('Chưa được cấp quyền Micro — hãy cho phép truy cập trong trình duyệt.');
      return;
    }

    if (typeof audioAdapter.startCapture !== 'function') {
      setMicCheckStatus('ready');
      setMicCheckMessage('Đã cấp quyền Micro — sẵn sàng thu âm.');
      return;
    }

    try {
      await audioAdapter.initOnUserGesture?.();
    } catch {
      // Ignore AudioContext init failure in non-gesture test stubs
    }

    try {
      audioAdapter.setMicGate?.(true);
      micCheckActiveRef.current = true;
      await audioAdapter.startCapture((chunk) => {
        if (micCheckRunIdRef.current !== runId) {
          return;
        }
        micCheckChunkCountRef.current += 1;
        const energy = Number.isFinite(chunk.rmsEnergy) ? Math.max(0, chunk.rmsEnergy) : 0;
        if (energy > micCheckPeakRmsRef.current) {
          micCheckPeakRmsRef.current = energy;
        }
        setMicCheckRms(energy);
      });
    } catch {
      micCheckActiveRef.current = false;
      if (micCheckRunIdRef.current !== runId) {
        return;
      }
      setMicCheckStatus('ready');
      setMicCheckMessage('Đã cấp quyền Micro (chưa đo được mức âm thanh thử nghiệm).');
      return;
    }

    if (micCheckRunIdRef.current !== runId) {
      micCheckActiveRef.current = false;
      void audioAdapter.stopCapture?.().catch(() => undefined);
      return;
    }

    micCheckTimerRef.current = setTimeout(() => {
      finishMicCaptureCheck(runId);
    }, 3000);
  };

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

  const userRoleLabel = matchedCatalogSituation?.userRole ?? 'Bạn';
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

  const safeDeckIndex = phrases.length > 0 ? Math.min(deckIndex, phrases.length - 1) : 0;
  const activeDeckPhrase = phrases[safeDeckIndex] ?? null;
  const micHaloScale = Number((1 + Math.min(0.28, micCheckRms * 1.4)).toFixed(3));
  const micHaloOpacity = Number((0.35 + Math.min(0.55, micCheckRms * 2.5)).toFixed(3));

  const renderPhraseContent = (phraseText: string): ReactNode => {
    if (isRubyAst) {
      return <RubyText text={phraseText} lang={resolvedLanguage} />;
    }
    return phraseText;
  };

  const renderPhraseCard = (item: WarmupPhrase) => {
    const isPinned = pinnedPhraseSet.has(item.phrase.trim().toLowerCase());
    const isActiveSpoken = activeSpokenPhrase === item.phrase;
    const spokenPlain = isRubyAst ? stripJaRubyAnnotations(item.phrase) : item.phrase;
    const koPhonology = resolvedLanguage === 'ko' ? romanizeKoreanWithRules(item.phrase) : null;
    const resolvedPhonetics =
      item.phonetics ??
      autoPhoneticsByPhrase[item.phrase] ??
      (koPhonology && koPhonology.romanized !== item.phrase ? koPhonology.romanized : undefined);
    const koRules = koPhonology?.rules ?? [];
    const isMasked = activeRecallMode && !revealedByPhrase[item.phrase];

    return (
      <li
        key={item.phrase}
        className={`lingo-card-hover flex h-full flex-col justify-between gap-3.5 rounded-2xl border p-4 sm:p-4.5 ${
          isActiveSpoken
            ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] ring-2 ring-[var(--ring-soft)] [box-shadow:var(--shadow-card)]'
            : 'border-[var(--border-subtle)]/80 bg-[var(--bg-elevated)]/85'
        }`}
      >
        <div className="flex flex-col gap-1.5">
          {isMasked ? (
            <span
              lang={resolvedLanguage}
              aria-hidden="true"
              className="select-none text-base font-semibold leading-snug text-[var(--text-primary)] opacity-60 blur-sm transition-[filter,opacity] duration-200"
            >
              {isRubyAst ? <RubyText text={item.phrase} lang={resolvedLanguage} /> : item.phrase}
            </span>
          ) : (
            <button
              type="button"
              lang={resolvedLanguage}
              title="Chạm để tra nghĩa"
              onClick={() => setLookupTarget({ phrase: spokenPlain, contextSentence: spokenPlain })}
              className="lingo-focusable inline cursor-pointer self-start rounded text-left text-base font-semibold leading-snug text-[var(--text-primary)] decoration-dotted underline-offset-4 hover:text-[var(--accent-text)] hover:underline"
            >
              {renderPhraseContent(item.phrase)}
            </button>
          )}
          {resolvedPhonetics && (
            <span
              lang={phoneticsLangAttr}
              aria-hidden={isMasked || undefined}
              className={`text-xs text-[var(--text-secondary)] transition-[filter,opacity] duration-200 ${
                isMasked ? 'blur-sm opacity-60 select-none' : 'opacity-100'
              }`}
            >
              {resolvedPhonetics}
            </span>
          )}
          {koRules.length > 0 && (
            <div
              data-testid="warmup-ko-rules"
              aria-hidden={isMasked || undefined}
              className={`flex flex-wrap gap-1 pt-0.5 transition-[filter,opacity] duration-200 ${
                isMasked ? 'blur-sm opacity-60 select-none' : 'opacity-100'
              }`}
            >
              {koRules.map((note) => (
                <span
                  key={note.rule}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent-text)]"
                >
                  {note.labelVi}
                </span>
              ))}
            </div>
          )}
          <p className="text-sm font-medium text-[var(--state-success)]">{item.meaningVi}</p>
          {item.example && (
            <p
              lang={resolvedLanguage}
              aria-hidden={isMasked || undefined}
              className={`text-xs italic text-[var(--text-secondary)] transition-[filter,opacity] duration-200 ${
                isMasked ? 'blur-sm opacity-60 select-none' : 'opacity-100'
              }`}
            >
              {isRubyAst ? <RubyText text={item.example} lang={resolvedLanguage} /> : item.example}
            </p>
          )}
        </div>

        <div className="mt-auto grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-label={`${t('components.warmupCard.listenSample')}: ${spokenPlain}`}
            onClick={() => handleListenPhrase(item.phrase, spokenPlain)}
            className={`lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
              isActiveSpoken
                ? 'border-[var(--accent-text)] bg-[var(--bg-surface)] text-[var(--accent-text)]'
                : 'border-[var(--border-control)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
            }`}
          >
            <Volume2
              className={`h-3.5 w-3.5 shrink-0 ${isActiveSpoken ? 'animate-pulse motion-reduce:animate-none' : ''}`}
              aria-hidden="true"
            />
            <span>{t('components.warmupCard.listenSample')}</span>
          </button>

          <button
            type="button"
            disabled={isPinned}
            aria-label={isPinned ? 'Đã ghim' : 'Ghim vào Phrasebook'}
            onClick={() => {
              void handlePinPhrase(item);
            }}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] disabled:border-[var(--state-success)] disabled:bg-[var(--tint-success-bg)] disabled:text-[var(--state-success)]"
          >
            {isPinned ? (
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Bookmark className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{isPinned ? 'Đã ghim' : 'Ghim sổ tay'}</span>
          </button>

          {isMasked && (
            <button
              type="button"
              onClick={() => setRevealedByPhrase((prev) => ({ ...prev, [item.phrase]: true }))}
              className="lingo-press lingo-focusable col-span-2 min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--bg-canvas)]"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Hiện câu</span>
            </button>
          )}
        </div>
      </li>
    );
  };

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
                  Đã nghe {listenedCount}/{phrases.length} cụm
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
                ariaLabel="Chế độ xem cụm từ khởi động"
                testId="warmup-view-mode-toggle"
                size="sm"
                variant="surface"
                fullWidth
                options={[
                  { value: 'list', label: 'Tất cả' },
                  { value: 'deck', label: 'Từng thẻ' },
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
              className={`lingo-press lingo-focusable min-h-10 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-medium sm:w-auto ${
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
              <span>Tự nhớ L2</span>
            </button>
          </div>
        )}
      </div>

      <div
        data-testid="warmup-mic-check-bar"
        className={`relative flex flex-col gap-2 overflow-hidden rounded-2xl border px-3.5 py-2 transition-[border-color,background-color] duration-200 sm:flex-row sm:items-center sm:justify-between ${
          micCheckStatus === 'checking'
            ? 'border-[var(--state-recording)]/55 bg-[var(--tint-rec-bg)]/55'
            : micCheckStatus === 'ready'
              ? 'border-[var(--state-success)]/45 bg-[var(--tint-success-bg)]/45'
              : 'border-[var(--border-subtle)]/80 bg-[var(--bg-elevated)]/85'
        }`}
      >
        <div className="relative z-10 flex flex-wrap items-center gap-2.5">
          <div className="relative inline-flex items-center justify-center">
            {micCheckStatus === 'checking' && (
              <span
                aria-hidden="true"
                style={{
                  transform: `scale(${micHaloScale})`,
                  opacity: micHaloOpacity,
                }}
                className="pointer-events-none absolute -inset-1.5 rounded-full border border-[var(--state-recording)]/60 bg-[var(--state-recording)]/15 transition-transform duration-100 motion-reduce:hidden"
              />
            )}
            <button
              type="button"
              data-testid="warmup-mic-check-btn"
              onClick={() => {
                void handleMicCheck();
              }}
              className={`lingo-press lingo-focusable relative min-h-10 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                micCheckStatus === 'checking'
                  ? 'border-[var(--state-recording)] bg-[var(--tint-rec-bg)] text-[var(--state-recording)]'
                  : micCheckStatus === 'ready'
                    ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                    : 'border-[var(--border-control)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
              }`}
            >
              {micCheckStatus === 'ready' ? (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {micCheckStatus === 'checking' ? 'Đang kiểm tra micro (3s)...' : 'Kiểm tra micro'}
              </span>
            </button>
          </div>

          {micCheckMessage && (
            <span
              role="status"
              data-testid="warmup-mic-check-status"
              className={`text-xs font-medium ${
                micCheckStatus === 'denied' || micCheckStatus === 'error'
                  ? 'text-[var(--state-recording)]'
                  : micCheckStatus === 'quiet'
                    ? 'text-[var(--state-waiting)]'
                    : micCheckStatus === 'ready'
                      ? 'text-[var(--state-success)]'
                      : 'text-[var(--text-secondary)]'
              }`}
            >
              {micCheckMessage}
            </span>
          )}
        </div>

        {micCheckStatus === 'checking' && (
          <div
            aria-hidden="true"
            className="relative z-10 h-2 w-24 overflow-hidden rounded-full bg-[var(--bg-recessed)]"
          >
            <div
              style={{
                transform: `scaleX(${Math.min(1, Math.max(0.08, Math.round(micCheckRms * 300) / 100))})`,
              }}
              className="h-full w-full origin-left rounded-full bg-[var(--state-success)] transition-transform duration-150 ease-out"
            />
          </div>
        )}
      </div>

      {resolvedScenario && (
        <div
          data-testid="warmup-mission-brief"
          className="flex flex-col gap-2 rounded-2xl border border-[var(--border-subtle)]/75 bg-[linear-gradient(135deg,var(--tint-brand-bg)_0%,var(--bg-surface)_100%)] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-text)]">
              <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {isRubyAst ? (
                  <RubyText text={userRoleLabel} lang={resolvedLanguage} />
                ) : (
                  userRoleLabel
                )}{' '}
                ↔{' '}
                {isRubyAst ? <RubyText text={aiRoleLabel} lang={resolvedLanguage} /> : aiRoleLabel}
              </span>
            </div>
            {missionBandLabel && (
              <span className="rounded-full bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-text)]">
                {missionBandLabel}
              </span>
            )}
          </div>

          {missionGoal && (
            <p className="text-xs leading-relaxed text-[var(--text-primary)]">
              <span className="font-semibold">Mục tiêu: </span>
              {isRubyAst ? <RubyText text={missionGoal} lang={resolvedLanguage} /> : missionGoal}
            </p>
          )}

          {missionStarter && (
            <div className="rounded-xl bg-[var(--bg-surface)]/85 px-3 py-2 text-xs">
              <span className="font-medium text-[var(--text-secondary)]">Câu mở đầu: </span>
              <span lang={resolvedLanguage} className="font-medium text-[var(--text-primary)]">
                {isRubyAst ? (
                  <RubyText text={missionStarter} lang={resolvedLanguage} />
                ) : (
                  missionStarter
                )}
              </span>
            </div>
          )}
        </div>
      )}

      {!isSecureContext && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--state-recording)] bg-[var(--tint-rec-bg)] p-3 text-sm text-[var(--state-recording)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="font-medium">{t('components.quickSetupBar.insecureContextBanner')}</p>
        </div>
      )}

      {!hasActiveKey && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] p-3.5">
          <div className="flex items-center gap-2.5 text-sm text-[var(--state-waiting)]">
            <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('components.quickSetupBar.addKeyPrompt')}</span>
          </div>
          {onOpenKeyVault && (
            <button
              type="button"
              data-testid="warmup-empty-key-vault-cta"
              onClick={onOpenKeyVault}
              className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] sm:w-auto"
            >
              {t('components.quickSetupBar.openKeyVault')}
            </button>
          )}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--state-recording)] bg-[var(--tint-rec-bg)] p-3 text-sm text-[var(--state-recording)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {matchedCatalogSituation && selectedSituationTwistIndex !== null && (
        <div
          data-testid="warmup-twist-badge"
          className="rounded-xl border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-3 py-2 text-xs font-medium text-[var(--state-waiting)]"
        >
          Biến cố: {matchedCatalogSituation.twists[selectedSituationTwistIndex]}
        </div>
      )}

      {isHydratingWarmup && (
        <div className="flex flex-col gap-3" aria-live="polite">
          <p className="text-xs text-[var(--text-secondary)]">
            Đang tạo cụm từ khởi động riêng cho tình huống...
          </p>
          {phrases.length === 0 && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2" aria-hidden="true">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="flex flex-col gap-2.5 rounded-2xl border border-[var(--border-subtle)]/80 bg-[var(--bg-elevated)] p-4"
                >
                  <div className="h-5 w-2/3 rounded lingo-shimmer" />
                  <div className="h-3 w-1/3 rounded lingo-shimmer" />
                  <div className="h-4 w-1/2 rounded lingo-shimmer" />
                  <div className="mt-1 flex gap-2">
                    <div className="h-10 w-24 rounded-lg lingo-shimmer" />
                    <div className="h-10 w-28 rounded-lg lingo-shimmer" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {fallbackWarmup && (
        <p
          data-testid="warmup-static-fallback-notice"
          className="rounded-xl border border-[var(--border-subtle)]/80 bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-secondary)]"
        >
          Đang dùng câu mở đầu & chiến lược mẫu cấp độ {matchedCatalogSituation?.level} (ngoại tuyến
          hoặc giới hạn API). Bạn có thể vào nói trực tiếp ngay.
        </p>
      )}

      {phrases.length === 0 && !isHydratingWarmup ? (
        <p className="rounded-2xl border border-[var(--border-subtle)]/80 bg-[var(--bg-elevated)] p-4 text-sm text-[var(--text-secondary)]">
          {t('components.warmupCard.emptyNotice')}
        </p>
      ) : phrases.length > 0 && viewMode === 'deck' && activeDeckPhrase ? (
        <div data-testid="warmup-focus-deck" className="flex flex-col gap-3">
          <ul className="mx-auto w-full max-w-xl">{renderPhraseCard(activeDeckPhrase)}</ul>

          <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-2">
            <button
              type="button"
              data-testid="warmup-deck-prev"
              disabled={safeDeckIndex === 0}
              onClick={() => setDeckIndex((prev) => Math.max(0, prev - 1))}
              className="lingo-press lingo-focusable min-h-10 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Trước</span>
            </button>

            <div className="flex items-center gap-2">
              <span className="tabular-nums text-xs font-semibold text-[var(--text-secondary)]">
                Thẻ {safeDeckIndex + 1} / {phrases.length}
              </span>
              <div className="hidden items-center gap-1 sm:flex" aria-hidden="true">
                {phrases.map((item, idx) => (
                  <span
                    key={item.phrase}
                    className={`h-1.5 rounded-full transition-all duration-200 ${
                      idx === safeDeckIndex
                        ? 'w-4 bg-[var(--accent-text)]'
                        : listenedMap[item.phrase]
                          ? 'w-1.5 bg-[var(--state-success)]'
                          : 'w-1.5 bg-[var(--border-control)]'
                    }`}
                  />
                ))}
              </div>
            </div>

            <button
              type="button"
              data-testid="warmup-deck-next"
              disabled={safeDeckIndex >= phrases.length - 1}
              onClick={() => setDeckIndex((prev) => Math.min(phrases.length - 1, prev + 1))}
              className="lingo-press lingo-focusable min-h-10 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <span>Sau</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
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
            Chiến lược giao tiếp ({matchedCatalogSituation?.level})
          </p>
          <ul className="list-disc space-y-1 pl-4 text-xs text-[var(--text-primary)]">
            {catalogStaticHints.map((hint) => (
              <li key={hint}>{hint}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 pt-1 max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:-mx-5 max-sm:bg-[var(--bg-surface)]/95 max-sm:px-5 max-sm:pt-3 max-sm:backdrop-blur max-sm:border-t max-sm:border-[var(--border-subtle)] thumb-zone-safe md:flex md:items-center md:justify-between md:gap-3">
        <div className="contents md:flex md:items-center md:gap-2.5">
          <button
            type="button"
            onClick={handleGoHome}
            className="lingo-press lingo-focusable order-2 min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] md:order-none md:w-auto"
          >
            <Home className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('components.warmupCard.backHomeCta')}</span>
          </button>

          <button
            type="button"
            disabled={!canStartLive}
            onClick={handleSkip}
            className="lingo-press lingo-focusable order-3 min-h-11 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50 md:order-none md:w-auto"
          >
            <SkipForward className="h-4 w-4" aria-hidden="true" />
            <span>{t('components.warmupCard.skipCta')}</span>
          </button>
        </div>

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
          className="lingo-press lingo-focusable order-1 col-span-2 min-h-11 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid-bg)] px-5 py-2.5 text-sm font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none md:order-none md:col-span-1 md:w-auto"
        >
          <Mic className="h-4 w-4" aria-hidden="true" />
          <span>{t('components.warmupCard.startLiveCta')}</span>
        </button>
      </div>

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
