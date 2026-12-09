import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  BookOpen,
  Check,
  Loader2,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LingoAppError } from '../../core/errors/AppError';
import { stripJaRubyAnnotations } from '../../core/languages/JaRubyParser';
import {
  DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
  resolveModelFallbackCandidates,
  runWithEvalModelFallback,
} from '../../core/gemini/RestClient';
import {
  fetchEdgeDictionaryLookup,
  lookupWordPhrase,
  type WordLookupResponse,
} from '../../core/gemini/WordLookup';
import { getCachedWordLookup, setCachedWordLookup } from '../../core/gemini/WordLookupCache';
import type { LanguageCode, ScenarioPack } from '../../core/storage/types';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { formatUiError } from '../utils/formatUiError';
import {
  getPhoneticsLangAttr,
  isRubyAstLanguage,
  speakSampleWithBrowserTts,
} from '../utils/languageHelpers';
import { ModalShell } from './ModalShell';
import { RubyText } from './RubyText';

export interface WordLookupModalProps {
  isOpen: boolean;
  phrase: string | null;
  contextSentence?: string;
  language?: LanguageCode;
  scenario?: ScenarioPack | null;
  onClose: () => void;
}

function speakSlowBrowserTts(text: string, bcp47: string, rate = 0.85): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !window.speechSynthesis) {
    return;
  }
  const UtteranceCtor = window.SpeechSynthesisUtterance ?? globalThis.SpeechSynthesisUtterance;
  if (typeof UtteranceCtor !== 'function') {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new UtteranceCtor(text);
    utterance.lang = bcp47;
    utterance.rate = rate;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Gracefully ignore speechSynthesis failures on unsupported environments.
  }
}

/**
 * Local-first + Gemini REST word lookup dialog (`SPEC-UX-01` §4, `TC-31`).
 * Checks `activeScenario.warmupPhrases` and `phrasebook` before falling back to REST,
 * and allows 1-tap TTS sample playback and Phrasebook pinning.
 */
export function WordLookupModal({
  isOpen,
  phrase,
  contextSentence,
  language,
  scenario,
  onClose,
}: WordLookupModalProps) {
  const storeActiveLanguage = useSessionStore((s) => s.activeLanguage);
  const storeActiveScenario = useSessionStore((s) => s.activeScenario);
  const activeLanguage = language ?? storeActiveLanguage;
  const activeScenario = scenario !== undefined ? scenario : storeActiveScenario;

  const adapters = useAppStore((s) => s.adapters);
  const settings = useAppStore((s) => s.settings);
  const phrasebook = useAppStore((s) => s.phrasebook);
  const restClient = useAppStore((s) => s.restClient);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const pinPhrase = useAppStore((s) => s.pinPhrase);

  const isRubyAst = isRubyAstLanguage(languageRegistry, activeLanguage);
  const phoneticsLangAttr = getPhoneticsLangAttr(languageRegistry, activeLanguage);
  const bcp47 = languageRegistry.getProfile(activeLanguage)?.bcp47 ?? activeLanguage;
  const rubyLangAttr = activeLanguage === 'ja' || isRubyAst ? activeLanguage : undefined;

  const [loading, setLoading] = useState(false);
  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [hasActiveApiKey, setHasActiveApiKey] = useState(false);
  const [result, setResult] = useState<WordLookupResponse | null>(null);
  const [aiContextResult, setAiContextResult] = useState<WordLookupResponse | null>(null);
  const [historyStack, setHistoryStack] = useState<
    Array<{ phrase: string; contextSentence?: string }>
  >([]);
  const [overrideTarget, setOverrideTarget] = useState<{
    phrase: string;
    contextSentence?: string;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pinning, setPinning] = useState(false);
  const [retrySeq, setRetrySeq] = useState(0);
  const aiAbortRef = useRef<AbortController | null>(null);

  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setHistoryStack([]);
    setOverrideTarget(null);
    setAiContextResult(null);
  }, [isOpen, phrase, contextSentence, activeLanguage]);

  const activePhrase = overrideTarget ? overrideTarget.phrase : phrase;
  const activeContextSentence = overrideTarget ? overrideTarget.contextSentence : contextSentence;
  const targetKey = isOpen && activePhrase ? `${activeLanguage}::${activePhrase}` : null;
  const latestTargetKeyRef = useRef<string | null>(targetKey);
  latestTargetKeyRef.current = targetKey;
  const pinTargetSeqRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    pinTargetSeqRef.current += 1;
    setPinning(false);
  }, [targetKey]);

  useEffect(() => {
    if (!isOpen || !activePhrase) {
      aiAbortRef.current?.abort();
      setResult(null);
      setAiContextResult(null);
      setErrorMessage(null);
      setLoading(false);
      setAiAnalyzing(false);
      return;
    }

    let cancelled = false;
    const abortController = new AbortController();
    setLoading(true);
    setAiAnalyzing(false);
    setResult(null);
    setAiContextResult(null);
    setErrorMessage(null);

    const resolveLookup = async () => {
      const currentPhrasebook = useAppStore.getState().phrasebook;
      const activeKeyPromise = adapters
        ? adapters.keyStorage.getActiveKey().catch(() => null)
        : Promise.resolve(null);
      void activeKeyPromise.then((k) => {
        if (!cancelled) {
          setHasActiveApiKey(Boolean(k?.rawApiKey?.trim()));
        }
      });

      try {
        // Tier 1: Zero-cost in-memory warmup & Phrasebook matches
        try {
          const localHit = await lookupWordPhrase({
            language: activeLanguage,
            phrase: activePhrase,
            ...(activeContextSentence ? { contextSentence: activeContextSentence } : {}),
            warmupPhrases: activeScenario?.warmupPhrases,
            phrasebook: currentPhrasebook,
          });
          if (!cancelled) {
            setResult(localHit);
          }
          return;
        } catch (localErr) {
          if (!(localErr instanceof LingoAppError) || localErr.code !== 'LL-AUTH-101') {
            throw localErr;
          }
        }

        // Tier 2: Persistent LRU cache (0ms, works offline)
        const cachedHit = getCachedWordLookup(activeLanguage, activePhrase);
        if (cachedHit) {
          if (!cancelled) {
            setResult(cachedHit);
          }
          return;
        }

        // Tier 3: Free bilingual + monolingual Edge dictionary (/api/dictionary, 0 Gemini quota)
        const dictHit = await fetchEdgeDictionaryLookup({
          language: activeLanguage,
          phrase: activePhrase,
          signal: abortController.signal,
        });
        if (cancelled || abortController.signal.aborted) {
          return;
        }
        if (dictHit) {
          setCachedWordLookup(activeLanguage, activePhrase, dictHit, 'dictionary');
          setResult(dictHit);
          return;
        }

        // Tier 4: Gemini REST fallback when offline/missing from open dictionaries
        const activeKey = await activeKeyPromise;
        if (cancelled || abortController.signal.aborted) {
          return;
        }
        if (!activeKey?.rawApiKey?.trim()) {
          throw new LingoAppError('LL-AUTH-101');
        }
        const evalModels = activeKey.profile.discoveredEvalModels ?? [];
        const liveModels = activeKey.profile.discoveredLiveModels ?? [];
        const safeTranslateModel =
          settings.translateModelId &&
          !liveModels.includes(settings.translateModelId) &&
          (evalModels.length === 0 || evalModels.includes(settings.translateModelId))
            ? settings.translateModelId
            : '';
        const evalCandidates = resolveModelFallbackCandidates(
          settings.evaluatorModelId || safeTranslateModel,
          evalModels.length > 0 ? evalModels : ['gemini-2.5-flash'],
          2,
          DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
        );

        const { result: restHit } = await runWithEvalModelFallback(
          evalCandidates,
          (candidateModelId) =>
            lookupWordPhrase({
              language: activeLanguage,
              phrase: activePhrase,
              ...(activeContextSentence ? { contextSentence: activeContextSentence } : {}),
              warmupPhrases: activeScenario?.warmupPhrases,
              phrasebook: useAppStore.getState().phrasebook,
              apiKey: activeKey.rawApiKey,
              modelId: candidateModelId,
              restClient,
              timeoutMs: 12_000,
              signal: abortController.signal,
              skipLocalCache: true,
            }),
          { fallbackOnTimeout: true },
        );
        if (!cancelled) {
          setCachedWordLookup(activeLanguage, activePhrase, restHit, 'rest');
          setResult(restHit);
        }
      } catch (err) {
        if (!cancelled && !abortController.signal.aborted) {
          const isOffline =
            (typeof navigator !== 'undefined' && navigator.onLine === false) ||
            (err instanceof LingoAppError && err.code === 'LL-NET-201');
          const formatted =
            err instanceof LingoAppError && err.code === 'LL-EVAL-502'
              ? 'LL-EVAL-502: Không thể đọc kết quả tra từ từ AI. Hãy bấm Thử lại.'
              : formatUiError(err);
          setErrorMessage(
            isOffline
              ? `${formatted} — ${t('components.wordLookupModal.offlineError')}`
              : formatted,
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void resolveLookup();

    return () => {
      cancelled = true;
      abortController.abort();
      aiAbortRef.current?.abort();
    };
  }, [
    isOpen,
    activePhrase,
    activeContextSentence,
    activeLanguage,
    activeScenario,
    adapters,
    settings.translateModelId,
    settings.evaluatorModelId,
    restClient,
    retrySeq,
  ]);

  const isPinned = useMemo(() => {
    const targetPhrase = (result?.phrase ?? activePhrase ?? '').trim().toLowerCase();
    if (!targetPhrase) {
      return false;
    }
    return phrasebook.some(
      (entry) =>
        !entry.deletedAt &&
        entry.language === activeLanguage &&
        entry.phrase.trim().toLowerCase() === targetPhrase,
    );
  }, [phrasebook, activeLanguage, result, activePhrase]);

  const modalOpen = isOpen && Boolean(activePhrase);
  const displayPhrase = result?.phrase ?? activePhrase ?? '';
  const spokenPhrase = isRubyAst ? stripJaRubyAnnotations(displayPhrase) : displayPhrase;

  const handlePin = async () => {
    if (!result || isPinned || pinning || !targetKey) {
      return;
    }
    const pinSeq = pinTargetSeqRef.current;
    const capturedTargetKey = targetKey;
    setPinning(true);
    setErrorMessage(null);
    try {
      await pinPhrase({
        language: activeLanguage,
        phrase: result.phrase,
        ...(result.phonetics ? { phonetics: result.phonetics } : {}),
        meaningVi: result.meaningVi,
        ...(result.example ? { contextNote: result.example } : {}),
      });
    } catch (err) {
      if (
        isMountedRef.current &&
        pinTargetSeqRef.current === pinSeq &&
        latestTargetKeyRef.current === capturedTargetKey
      ) {
        setErrorMessage(formatUiError(err));
      }
    } finally {
      if (
        isMountedRef.current &&
        pinTargetSeqRef.current === pinSeq &&
        latestTargetKeyRef.current === capturedTargetKey
      ) {
        setPinning(false);
      }
    }
  };

  const handleAnalyzeWithAi = async () => {
    if (!activePhrase || !activeContextSentence || aiAnalyzing || !adapters) {
      return;
    }
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;
    const capturedTarget = targetKey;
    setAiAnalyzing(true);
    setErrorMessage(null);
    try {
      const activeKey = await adapters.keyStorage.getActiveKey();
      if (controller.signal.aborted || latestTargetKeyRef.current !== capturedTarget) {
        return;
      }
      if (!activeKey?.rawApiKey?.trim()) {
        throw new LingoAppError('LL-AUTH-101');
      }
      const evalModels = activeKey.profile.discoveredEvalModels ?? [];
      const liveModels = activeKey.profile.discoveredLiveModels ?? [];
      const safeTranslateModel =
        settings.translateModelId &&
        !liveModels.includes(settings.translateModelId) &&
        (evalModels.length === 0 || evalModels.includes(settings.translateModelId))
          ? settings.translateModelId
          : '';
      const evalCandidates = resolveModelFallbackCandidates(
        settings.evaluatorModelId || safeTranslateModel,
        evalModels.length > 0 ? evalModels : ['gemini-2.5-flash'],
        2,
        DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
      );
      const { result: restHit } = await runWithEvalModelFallback(
        evalCandidates,
        (candidateModelId) =>
          lookupWordPhrase({
            language: activeLanguage,
            phrase: activePhrase,
            contextSentence: activeContextSentence,
            warmupPhrases: activeScenario?.warmupPhrases,
            phrasebook: useAppStore.getState().phrasebook,
            apiKey: activeKey.rawApiKey,
            modelId: candidateModelId,
            restClient,
            timeoutMs: 12_000,
            signal: controller.signal,
            skipLocalCache: true,
          }),
        { fallbackOnTimeout: true },
      );
      if (
        isMountedRef.current &&
        !controller.signal.aborted &&
        latestTargetKeyRef.current === capturedTarget
      ) {
        // Keep base dictionary/local cache intact; attach AI context analysis additively in state.
        setAiContextResult(restHit);
      }
    } catch (err) {
      if (
        isMountedRef.current &&
        !controller.signal.aborted &&
        latestTargetKeyRef.current === capturedTarget
      ) {
        setErrorMessage(
          err instanceof LingoAppError && err.code === 'LL-EVAL-502'
            ? 'LL-EVAL-502: Không thể đọc kết quả tra từ từ AI. Hãy bấm Thử lại.'
            : formatUiError(err),
        );
      }
    } finally {
      if (isMountedRef.current && latestTargetKeyRef.current === capturedTarget) {
        setAiAnalyzing(false);
      }
    }
  };

  const handleLookupSynonym = (syn: string) => {
    const cleanSyn = syn.trim();
    if (!cleanSyn || !activePhrase) {
      return;
    }
    setHistoryStack((prev) => [
      ...prev,
      { phrase: activePhrase, contextSentence: activeContextSentence },
    ]);
    setOverrideTarget({ phrase: cleanSyn, contextSentence: undefined });
  };

  const handleGoBack = () => {
    setHistoryStack((prev) => {
      if (prev.length === 0) {
        return prev;
      }
      const previous = prev[prev.length - 1]!;
      const nextStack = prev.slice(0, -1);
      setOverrideTarget(nextStack.length === 0 ? null : previous);
      return nextStack;
    });
  };

  const showAiContextBtn = Boolean(
    result &&
    result.source !== 'rest' &&
    !aiContextResult &&
    Boolean(activeContextSentence) &&
    hasActiveApiKey,
  );

  const sourceBadgeLabel = result
    ? result.source === 'local'
      ? t('components.wordLookupModal.localBadge')
      : result.source === 'cache'
        ? t('components.wordLookupModal.cacheBadge')
        : result.source === 'dictionary'
          ? t('components.wordLookupModal.dictionaryBadge')
          : t('components.wordLookupModal.restBadge')
    : '';

  return (
    <ModalShell
      isOpen={modalOpen}
      onClose={onClose}
      title={t('components.wordLookupModal.title')}
      icon={<BookOpen className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />}
      closeLabel={t('components.wordLookupModal.close')}
      maxWidthClass="max-w-md"
      initialFocusRef={closeButtonRef}
      closeButtonRef={closeButtonRef}
      footer={
        <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
          {showAiContextBtn && (
            <button
              type="button"
              data-testid="word-lookup-ai-context-btn"
              disabled={aiAnalyzing}
              onClick={() => {
                void handleAnalyzeWithAi();
              }}
              className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] disabled:opacity-60"
            >
              {aiAnalyzing ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {aiAnalyzing
                  ? t('components.wordLookupModal.aiContextLoading')
                  : t('components.wordLookupModal.aiContextBtn')}
              </span>
            </button>
          )}
          <button
            type="button"
            disabled={!result || isPinned || pinning}
            onClick={() => {
              void handlePin();
            }}
            className={`min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] ${
              showAiContextBtn ? '' : 'sm:col-span-2'
            } ${
              isPinned
                ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)] opacity-95'
                : !result || pinning
                  ? 'cursor-not-allowed border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] opacity-60'
                  : 'border-transparent bg-[var(--accent-solid-bg)] text-white hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)]'
            }`}
          >
            {isPinned ? (
              <Check className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Bookmark className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {isPinned
                ? t('components.wordLookupModal.pinned')
                : t('components.wordLookupModal.pinPhrasebook')}
            </span>
          </button>
        </div>
      }
    >
      {historyStack.length > 0 && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            data-testid="word-lookup-back-btn"
            onClick={handleGoBack}
            className="lingo-press lingo-focusable min-h-9 inline-flex items-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--bg-canvas)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Quay lại</span>
          </button>
          <span className="truncate text-[11px] text-[var(--text-secondary)]">
            Từ trước: {historyStack[historyStack.length - 1]?.phrase}
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span lang={activeLanguage} className="text-xl font-bold text-[var(--text-primary)]">
            {isRubyAst ? <RubyText text={displayPhrase} lang={rubyLangAttr} /> : displayPhrase}
          </span>
          {displayPhrase && (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => speakSampleWithBrowserTts(spokenPhrase, bcp47)}
                className="min-h-11 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('components.warmupCard.listenSample')}</span>
              </button>
              <button
                type="button"
                data-testid="word-lookup-slow-tts-btn"
                aria-label={`${t('components.warmupCard.listenSample')} chậm 0.85x`}
                onClick={() => speakSlowBrowserTts(spokenPhrase, bcp47, 0.85)}
                className="min-h-11 inline-flex items-center rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-2.5 py-1 tabular-nums text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
              >
                0.85x
              </button>
            </div>
          )}
        </div>
        {result && (
          <div className="flex flex-wrap items-center gap-1.5">
            {result.partOfSpeech && (
              <span className="rounded-md border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
                {result.partOfSpeech}
              </span>
            )}
            {result.jlptOrLevel && (
              <span className="rounded-md bg-[var(--tint-brand-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]">
                {result.jlptOrLevel}
              </span>
            )}
            <span className="rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 text-xs text-[var(--text-secondary)]">
              {sourceBadgeLabel}
            </span>
          </div>
        )}
      </div>

      {(() => {
        const cleanSpoken = spokenPhrase.trim();
        let tokens: string[] = [];
        if (cleanSpoken) {
          if (
            (activeLanguage === 'zh' || activeLanguage === 'ja' || activeLanguage === 'ko') &&
            typeof Intl !== 'undefined' &&
            typeof Intl.Segmenter === 'function'
          ) {
            const seen = new Set<string>();
            for (const part of new Intl.Segmenter(activeLanguage, { granularity: 'word' }).segment(
              cleanSpoken,
            )) {
              const seg = part.segment.trim();
              if (seg && part.isWordLike !== false && !seen.has(seg)) {
                seen.add(seg);
                tokens.push(seg);
              }
            }
          } else {
            const seen = new Set<string>();
            for (const rawWord of cleanSpoken.split(/\s+/)) {
              const cleaned = rawWord.replace(/^[^\p{L}\p{N}'-]+|[^\p{L}\p{N}'-]+$/gu, '');
              if (cleaned && !seen.has(cleaned.toLowerCase())) {
                seen.add(cleaned.toLowerCase());
                tokens.push(cleaned);
              }
            }
          }
        }
        tokens = tokens.slice(0, 8);
        if (tokens.length < 2) {
          return null;
        }
        return (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 px-3 py-2">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Tra từng từ:
            </span>
            {tokens.map((tok) => (
              <button
                key={tok}
                type="button"
                lang={activeLanguage}
                onClick={() => handleLookupSynonym(tok)}
                className="lingo-press lingo-focusable min-h-8 cursor-pointer rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2 py-0.5 text-xs font-medium text-[var(--accent-text)] hover:border-[var(--accent-text)] hover:bg-[var(--tint-brand-bg)]"
              >
                {tok}
              </button>
            ))}
          </div>
        );
      })()}

      {loading && (
        <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
          <Loader2
            className="h-4 w-4 animate-spin text-[var(--accent-text)] motion-reduce:animate-none"
            aria-hidden="true"
          />
          <span>{t('components.wordLookupModal.loading')}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--state-recording)] bg-[var(--tint-rec-bg)] p-3 text-xs text-[var(--state-recording)]"
        >
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setRetrySeq((s) => s + 1)}
            className="lingo-press lingo-focusable min-h-9 shrink-0 rounded-lg border border-[var(--state-recording)]/50 bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            Thử lại
          </button>
        </div>
      )}

      {result && (
        <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-sm">
          {result.phonetics && (
            <div>
              <span className="text-xs text-[var(--text-secondary)]">
                {t('components.wordLookupModal.phoneticsLabel')}:{' '}
              </span>
              <span lang={phoneticsLangAttr} className="font-medium text-[var(--text-primary)]">
                {isRubyAst ? (
                  <RubyText text={result.phonetics} lang={rubyLangAttr} />
                ) : (
                  result.phonetics
                )}
              </span>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <div>
              <span className="text-xs text-[var(--text-secondary)]">
                {t('components.wordLookupModal.meaningLabel')}:{' '}
              </span>
              <span className="font-semibold text-[var(--accent-text)]">{result.meaningVi}</span>
            </div>
            {result.meaningDetailVi && (
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                <span className="font-medium text-[var(--text-primary)]">
                  {t('components.wordLookupModal.meaningDetailLabel')}:{' '}
                </span>
                {result.meaningDetailVi}
              </p>
            )}
          </div>

          {result.definitionL2 && (
            <div className="rounded-lg border border-[var(--border-subtle)]/80 bg-[var(--bg-surface)] p-2.5">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                {t('components.wordLookupModal.definitionL2Label', {
                  lang: activeLanguage.toUpperCase(),
                })}
              </p>
              <p
                lang={activeLanguage}
                className="text-xs leading-relaxed text-[var(--text-primary)]"
              >
                {isRubyAst ? (
                  <RubyText text={result.definitionL2} lang={rubyLangAttr} />
                ) : (
                  result.definitionL2
                )}
              </p>
            </div>
          )}

          {result.senses && result.senses.length > 0 && (
            <div className="flex flex-col gap-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                {t('components.wordLookupModal.sensesLabel')}
              </p>
              <ul className="flex flex-col gap-1.5 text-xs">
                {result.senses.slice(0, 4).map((sense, idx) => (
                  <li key={idx} className="flex flex-wrap items-baseline gap-1.5">
                    {sense.partOfSpeech && (
                      <span className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                        {sense.partOfSpeech}
                      </span>
                    )}
                    {sense.meaningVi && (
                      <span className="font-medium text-[var(--text-primary)]">
                        {sense.meaningVi}
                      </span>
                    )}
                    {sense.definitionL2 && (
                      <span lang={activeLanguage} className="text-[var(--text-secondary)]">
                        — {sense.definitionL2}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.example && (
            <div className="flex flex-col gap-0.5">
              <div>
                <span className="text-xs text-[var(--text-secondary)]">
                  {t('components.wordLookupModal.exampleLabel')}:{' '}
                </span>
                <span lang={activeLanguage} className="italic text-[var(--text-primary)]">
                  {isRubyAst ? (
                    <RubyText text={result.example} lang={rubyLangAttr} />
                  ) : (
                    result.example
                  )}
                </span>
              </div>
              {result.exampleVi && (
                <p className="text-xs text-[var(--text-secondary)]">
                  {t('components.wordLookupModal.exampleViLabel')}: {result.exampleVi}
                </p>
              )}
            </div>
          )}

          {result.synonyms && result.synonyms.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[11px] text-[var(--text-secondary)]">
                {t('components.wordLookupModal.synonymsLabel')}:
              </span>
              {result.synonyms.slice(0, 5).map((syn) => (
                <button
                  key={syn}
                  type="button"
                  lang={activeLanguage}
                  onClick={() => handleLookupSynonym(syn)}
                  className="lingo-press lingo-focusable min-h-8 cursor-pointer rounded-md border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-text)] hover:border-[var(--accent-text)] hover:bg-[var(--tint-brand-bg)]"
                >
                  {syn}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {aiContextResult && (
        <div
          data-testid="word-lookup-ai-context-card"
          className="lingo-panel-in flex flex-col gap-2 rounded-xl border border-[var(--accent-text)]/35 bg-[var(--tint-brand-bg)]/55 p-3.5 text-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('components.wordLookupModal.aiContextBtn')}</span>
            </span>
            <span className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
              {t('components.wordLookupModal.restBadge')}
            </span>
          </div>

          <div>
            <span className="text-xs text-[var(--text-secondary)]">
              {t('components.wordLookupModal.meaningLabel')}:{' '}
            </span>
            <span className="font-semibold text-[var(--accent-text)]">
              {aiContextResult.meaningVi}
            </span>
          </div>

          {aiContextResult.meaningDetailVi && (
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              <span className="font-medium text-[var(--text-primary)]">
                {t('components.wordLookupModal.meaningDetailLabel')}:{' '}
              </span>
              {aiContextResult.meaningDetailVi}
            </p>
          )}

          {aiContextResult.definitionL2 && (
            <p lang={activeLanguage} className="text-xs leading-relaxed text-[var(--text-primary)]">
              {isRubyAst ? (
                <RubyText text={aiContextResult.definitionL2} lang={rubyLangAttr} />
              ) : (
                aiContextResult.definitionL2
              )}
            </p>
          )}

          {aiContextResult.example && (
            <div className="flex flex-col gap-0.5 text-xs">
              <span lang={activeLanguage} className="italic text-[var(--text-primary)]">
                {isRubyAst ? (
                  <RubyText text={aiContextResult.example} lang={rubyLangAttr} />
                ) : (
                  aiContextResult.example
                )}
              </span>
              {aiContextResult.exampleVi && (
                <p className="text-[var(--text-secondary)]">{aiContextResult.exampleVi}</p>
              )}
            </div>
          )}
        </div>
      )}
    </ModalShell>
  );
}

export default WordLookupModal;
