import { AlertCircle, Bookmark, Check, Loader2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LingoAppError } from '../../core/errors/AppError';
import {
  DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
  resolveModelFallbackCandidates,
  runWithEvalModelFallback,
} from '../../core/gemini/RestClient';
import { lookupWordPhrase, type WordLookupResponse } from '../../core/gemini/WordLookup';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { formatUiError } from '../utils/formatUiError';
import { getPhoneticsLangAttr, isRubyAstLanguage } from '../utils/languageHelpers';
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
 * and allows 1-tap pinning into Phrasebook.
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

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<WordLookupResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pinning, setPinning] = useState(false);

  const dialogRef = useRef<HTMLDivElement | null>(null);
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

  useDialogFocus({
    isOpen: isOpen && Boolean(phrase),
    dialogRef,
    initialFocusRef: closeButtonRef,
    onClose,
  });

  useEffect(() => {
    if (!isOpen || !phrase) {
      setResult(null);
      setErrorMessage(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setResult(null);
    setErrorMessage(null);

    const resolveLookup = async () => {
      const currentPhrasebook = useAppStore.getState().phrasebook;
      try {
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

        const activeKey = adapters ? await adapters.keyStorage.getActiveKey() : null;
        if (cancelled) {
          return;
        }
        const evalModels = activeKey?.profile.discoveredEvalModels ?? [];
        const liveModels = activeKey?.profile.discoveredLiveModels ?? [];
        const safeTranslateModel =
          settings.translateModelId &&
          !liveModels.includes(settings.translateModelId) &&
          (evalModels.length === 0 || evalModels.includes(settings.translateModelId))
            ? settings.translateModelId
            : '';
        const evalCandidates = resolveModelFallbackCandidates(
          settings.evaluatorModelId || safeTranslateModel,
          evalModels,
          3,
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
              apiKey: activeKey?.rawApiKey,
              modelId: candidateModelId,
              restClient,
            }),
        );
        if (!cancelled) {
          setResult(restHit);
        }
      } catch (err) {
        if (!cancelled) {
          const isOffline =
            (typeof navigator !== 'undefined' && navigator.onLine === false) ||
            (err instanceof LingoAppError && err.code === 'LL-NET-201');
          const formatted = formatUiError(err);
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

  if (!isOpen || !phrase) {
    return null;
  }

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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="word-lookup-modal-title"
        className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl focus:outline-none"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <h2
            id="word-lookup-modal-title"
            className="text-base font-semibold text-[var(--text-primary)]"
          >
            {t('components.wordLookupModal.title')}
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label={t('components.wordLookupModal.close')}
            onClick={onClose}
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <span lang={activeLanguage} className="text-xl font-bold text-[var(--text-primary)]">
            {isRubyAst ? <RubyText text={result?.phrase ?? phrase} /> : (result?.phrase ?? phrase)}
          </span>
          {result && (
            <span className="rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 text-xs text-[var(--text-secondary)]">
              {result.source === 'local'
                ? t('components.wordLookupModal.localBadge')
                : t('components.wordLookupModal.restBadge')}
            </span>
          )}
        </div>

        {loading && (
          <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>{t('components.wordLookupModal.loading')}</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[var(--state-recording)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--state-recording)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        {result && (
          <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-sm">
            {result.phonetics && (
              <div>
                <span className="text-xs text-[var(--text-secondary)]">
                  {t('components.wordLookupModal.phoneticsLabel')}:{' '}
                </span>
                <span lang={phoneticsLangAttr} className="font-medium text-[var(--text-primary)]">
                  {isRubyAst ? <RubyText text={result.phonetics} /> : result.phonetics}
                </span>
              </div>
            )}

            <div>
              <span className="text-xs text-[var(--text-secondary)]">
                {t('components.wordLookupModal.meaningLabel')}:{' '}
              </span>
              <span className="font-semibold text-[var(--state-ai-speaking)]">
                {result.meaningVi}
              </span>
            </div>

            {result.example && (
              <div>
                <span className="text-xs text-[var(--text-secondary)]">
                  {t('components.wordLookupModal.exampleLabel')}:{' '}
                </span>
                <span lang={activeLanguage} className="italic text-[var(--text-primary)]">
                  {isRubyAst ? <RubyText text={result.example} /> : result.example}
                </span>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={!result || isPinned || pinning}
            onClick={() => {
              void handlePin();
            }}
            className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:border-[var(--state-success)] disabled:text-[var(--state-success)] disabled:opacity-80"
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
      </div>
    </div>
  );
}
