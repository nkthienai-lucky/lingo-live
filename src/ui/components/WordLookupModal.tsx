import { AlertCircle, Bookmark, BookOpen, Check, Loader2, Sparkles, Volume2 } from 'lucide-react';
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
  onClose: () => void;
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
  onClose,
}: WordLookupModalProps) {
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const activeScenario = useSessionStore((s) => s.activeScenario);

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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pinning, setPinning] = useState(false);
  const [retrySeq, setRetrySeq] = useState(0);
  const aiAbortRef = useRef<AbortController | null>(null);

  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  const targetKey = isOpen && phrase ? `${activeLanguage}::${phrase}` : null;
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
    if (!isOpen || !phrase) {
      aiAbortRef.current?.abort();
      setResult(null);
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
            phrase,
            ...(contextSentence ? { contextSentence } : {}),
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
        const cachedHit = getCachedWordLookup(activeLanguage, phrase);
        if (cachedHit) {
          if (!cancelled) {
            setResult(cachedHit);
          }
          return;
        }

        // Tier 3: Free bilingual + monolingual Edge dictionary (/api/dictionary, 0 Gemini quota)
        const dictHit = await fetchEdgeDictionaryLookup({
          language: activeLanguage,
          phrase,
          signal: abortController.signal,
        });
        if (cancelled || abortController.signal.aborted) {
          return;
        }
        if (dictHit) {
          setCachedWordLookup(activeLanguage, phrase, dictHit, 'dictionary');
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
              phrase,
              ...(contextSentence ? { contextSentence } : {}),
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
          setCachedWordLookup(activeLanguage, phrase, restHit, 'rest');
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
    phrase,
    contextSentence,
    activeLanguage,
    activeScenario,
    adapters,
    settings.translateModelId,
    settings.evaluatorModelId,
    restClient,
    retrySeq,
  ]);

  const isPinned = useMemo(() => {
    const targetPhrase = (result?.phrase ?? phrase ?? '').trim().toLowerCase();
    if (!targetPhrase) {
      return false;
    }
    return phrasebook.some(
      (entry) =>
        !entry.deletedAt &&
        entry.language === activeLanguage &&
        entry.phrase.trim().toLowerCase() === targetPhrase,
    );
  }, [phrasebook, activeLanguage, result, phrase]);

  const modalOpen = isOpen && Boolean(phrase);
  const displayPhrase = result?.phrase ?? phrase ?? '';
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
    if (!phrase || !contextSentence || aiAnalyzing || !adapters) {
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
            phrase,
            contextSentence,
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
        setCachedWordLookup(activeLanguage, phrase, restHit, 'rest');
        setResult(restHit);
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
        <>
          {result && result.source !== 'rest' && Boolean(contextSentence) && hasActiveApiKey && (
            <button
              type="button"
              data-testid="word-lookup-ai-context-btn"
              disabled={aiAnalyzing}
              onClick={() => {
                void handleAnalyzeWithAi();
              }}
              className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] disabled:opacity-60"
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
            className={`min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] ${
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
        </>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span lang={activeLanguage} className="text-xl font-bold text-[var(--text-primary)]">
            {isRubyAst ? <RubyText text={displayPhrase} lang={rubyLangAttr} /> : displayPhrase}
          </span>
          {displayPhrase && (
            <button
              type="button"
              onClick={() => speakSampleWithBrowserTts(spokenPhrase, bcp47)}
              className="min-h-11 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('components.warmupCard.listenSample')}</span>
            </button>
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
                <span
                  key={syn}
                  lang={activeLanguage}
                  className="rounded-md border border-[var(--border-chip)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
                >
                  {syn}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </ModalShell>
  );
}
