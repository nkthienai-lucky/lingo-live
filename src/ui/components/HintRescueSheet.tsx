import '../../locales/lazy/components';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Gauge,
  Lightbulb,
  Loader2,
  RotateCcw,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { InlineAlert } from './ui/InlineAlert';
import { type FormEvent, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
  resolveModelFallbackCandidates,
  runWithEvalModelFallback,
} from '../../core/gemini/RestClient';
import { translateViToL2QuickRescue, type ViToL2RescueResult } from '../../core/gemini/WordLookup';
import { stripJaRubyAnnotations } from '../../core/languages/JaRubyParser';
import { selectTopInjectedMistakes } from '../../core/scoring/MistakeBankManager';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { useAutoPauseMicWhile } from '../hooks/useAutoPauseMicWhile';
import { formatUiError } from '../utils/formatUiError';
import {
  getPhoneticsLangAttr,
  isRubyAstLanguage,
  speakSampleWithBrowserTts,
} from '../utils/languageHelpers';
import { RubyText } from './RubyText';
import { Sheet } from './ui/Sheet';

// Matches Tailwind's `sm` breakpoint: below it the hint panel is a bottom sheet (`UX-STG-06`).
const MOBILE_QUERY = '(max-width: 639px)';

function subscribeMobile(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => undefined;
  }
  const query = window.matchMedia(MOBILE_QUERY);
  query.addEventListener?.('change', onChange);
  return () => query.removeEventListener?.('change', onChange);
}

function isMobileViewport(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(MOBILE_QUERY).matches
    : false;
}

export interface HintRescueSheetProps {
  isOpen: boolean;
  onToggle: () => void;
  hideTemplates?: boolean;
  hideSlowModeToggle?: boolean;
}

/**
 * Instant (`< 50ms`, zero REST wait) rescue hints, A0 guided templates, top Mistake Bank reminders,
 * Slow Mode (`0.85x / 1.0x`) toggle, and Slow Repeat (`R`) trigger (`SPEC-UX-01` §4, `TC-15..16`).
 */
export function HintRescueSheet({
  isOpen,
  onToggle,
  hideTemplates = false,
  hideSlowModeToggle = false,
}: HintRescueSheetProps) {
  const sessionState = useSessionStore((s) => s.sessionState);
  const activeMode = useSessionStore((s) => s.activeMode);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const activeTargetBand = useSessionStore((s) => s.activeTargetBand);
  const activeScenario = useSessionStore((s) => s.activeScenario);
  const activeTargetPhrases = useSessionStore((s) => s.activeTargetPhrases);
  const slowModeRate = useSessionStore((s) => s.slowModeRate);
  const toggleSlowModeRate = useSessionStore((s) => s.toggleSlowModeRate);
  const requestSlowRepeat = useSessionStore((s) => s.requestSlowRepeat);

  const adapters = useAppStore((s) => s.adapters);
  const settings = useAppStore((s) => s.settings);
  const restClient = useAppStore((s) => s.restClient);
  const mistakes = useAppStore((s) => s.mistakes);
  const phrasebook = useAppStore((s) => s.phrasebook);
  const pinPhrase = useAppStore((s) => s.pinPhrase);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const injectedMistakes = selectTopInjectedMistakes(mistakes, activeLanguage, 2);
  const isRubyAst = isRubyAstLanguage(languageRegistry, activeLanguage);
  const phoneticsLangAttr = getPhoneticsLangAttr(languageRegistry, activeLanguage);
  const targetProfile = languageRegistry.getProfile(activeLanguage);
  const bcp47 = targetProfile?.bcp47 ?? activeLanguage;

  const [viQuery, setViQuery] = useState('');
  const [rescueLoading, setRescueLoading] = useState(false);
  const [rescueResult, setRescueResult] = useState<ViToL2RescueResult | null>(null);
  const [rescueError, setRescueError] = useState<string | null>(null);
  const [pinningRescue, setPinningRescue] = useState(false);
  const [viFocused, setViFocused] = useState(false);
  const isMobile = useSyncExternalStore(subscribeMobile, isMobileViewport, () => false);
  const micCanPause = sessionState === 'Ready' && activeMode !== 'exam_sim';

  // Typing Vietnamese must never reach Live or the Turn WAV (`UX-STG-07`, `BR-07`).
  useAutoPauseMicWhile(isOpen && viFocused, 'hint_typing');
  // Rotating across the breakpoint swaps the inline panel and the sheet: the focused field unmounts
  // without a `blur`, so drop the typing flag (and its mic hold) on layout change too.
  useEffect(() => {
    // Re-derive from the DOM: a sheet may focus its first field on open, before this effect runs.
    setViFocused(isOpen && document.activeElement?.id === 'hint-vi-rescue-input');
  }, [isOpen, isMobile]);

  useEffect(() => {
    setRescueResult(null);
    setRescueError(null);
    setViQuery('');
  }, [activeLanguage]);

  const pinnedSet = useMemo(() => {
    const set = new Set<string>();
    for (const p of phrasebook) {
      if (p.deletedAt == null && p.language === activeLanguage) {
        set.add(p.phrase.trim().toLowerCase());
      }
    }
    return set;
  }, [phrasebook, activeLanguage]);

  const staticHints = activeScenario?.staticHints ?? [];
  const templates = hideTemplates ? [] : (activeScenario?.templates ?? []);
  const targetPhrases = activeTargetPhrases ?? [];
  const isSlowRepeatDisabled = sessionState !== 'Ready' || activeMode === 'exam_sim';

  const handleViRescueSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanVi = viQuery.trim();
    if (!cleanVi || rescueLoading) {
      return;
    }
    setRescueLoading(true);
    setRescueError(null);
    try {
      const activeKey = adapters ? await adapters.keyStorage.getActiveKey() : null;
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
        evalModels.length > 0 ? evalModels : ['gemini-2.5-flash'],
        2,
        DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
      );
      const { result } = await runWithEvalModelFallback(
        evalCandidates,
        (candidateModelId) =>
          translateViToL2QuickRescue({
            vietnameseText: cleanVi,
            language: activeLanguage,
            targetBand: activeTargetBand,
            apiKey: activeKey?.rawApiKey ?? '',
            modelId: candidateModelId,
            restClient,
            timeoutMs: 12_000,
            ...(targetProfile ? { targetProfile } : {}),
          }),
        { fallbackOnTimeout: true },
      );
      setRescueResult(result);
    } catch (err) {
      setRescueError(formatUiError(err));
    } finally {
      setRescueLoading(false);
    }
  };

  const handlePinRescue = async () => {
    if (!rescueResult || pinningRescue) {
      return;
    }
    setPinningRescue(true);
    try {
      await pinPhrase({
        language: activeLanguage,
        phrase: rescueResult.phraseL2,
        ...(rescueResult.phonetics ? { phonetics: rescueResult.phonetics } : {}),
        meaningVi: viQuery.trim() || rescueResult.explanationVi,
        contextNote: rescueResult.usageTipVi,
      });
    } catch (err) {
      setRescueError(formatUiError(err));
    } finally {
      setPinningRescue(false);
    }
  };

  const isRescuePinned = rescueResult
    ? pinnedSet.has(rescueResult.phraseL2.trim().toLowerCase())
    : false;

  const panelBody = (
    <>
      {targetPhrases.length > 0 && (
        <div data-testid="hint-target-phrases-row" className="flex flex-col gap-1.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--state-success)]">
            {t('uxStage.hint.targetPhrasesTitle')}
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {targetPhrases.map((entry) => {
              const spoken = isRubyAst ? stripJaRubyAnnotations(entry.phrase) : entry.phrase;
              return (
                <button
                  key={entry.id}
                  type="button"
                  title={entry.meaningVi}
                  onClick={() => speakSampleWithBrowserTts(spoken, bcp47)}
                  className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--state-success)]/40 bg-[var(--tint-success-bg)] px-2.5 py-1 text-xs text-[var(--text-primary)] hover:opacity-90"
                >
                  <Volume2
                    className="h-3.5 w-3.5 shrink-0 text-[var(--state-success)]"
                    aria-hidden="true"
                  />
                  <span lang={activeLanguage} className="font-semibold">
                    {isRubyAst ? (
                      <RubyText text={entry.phrase} lang={activeLanguage} />
                    ) : (
                      entry.phrase
                    )}
                  </span>
                  <span className="text-2xs text-[var(--text-secondary)]">· {entry.meaningVi}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="hint-vi-rescue-input"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)]"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('uxStage.hint.rescueTitle')}</span>
          </label>
          {viFocused && micCanPause && (
            <span
              role="status"
              className="inline-flex items-center rounded-full border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-2 py-0.5 text-2xs font-medium text-[var(--state-waiting)]"
            >
              {t('uxStage.hint.typingPaused')}
            </span>
          )}
        </div>
        <form
          data-testid="hint-vi-rescue-form"
          onSubmit={(e) => {
            void handleViRescueSubmit(e);
          }}
          className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]"
        >
          <input
            id="hint-vi-rescue-input"
            data-testid="hint-vi-rescue-input"
            type="text"
            value={viQuery}
            onChange={(e) => setViQuery(e.target.value)}
            onFocus={() => setViFocused(true)}
            onBlur={() => setViFocused(false)}
            placeholder={t('uxStage.hint.rescuePlaceholder')}
            disabled={rescueLoading}
            className="lingo-field min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-base text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] sm:text-xs"
          />
          <button
            type="submit"
            data-testid="hint-vi-rescue-submit"
            disabled={rescueLoading || !viQuery.trim()}
            className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)] disabled:opacity-50 sm:w-auto"
          >
            {rescueLoading ? (
              <Loader2
                className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {rescueLoading ? t('uxStage.hint.rescueLoading') : t('uxStage.hint.rescueSubmit')}
            </span>
          </button>
        </form>

        {rescueError && (
          <InlineAlert tone="danger" className="text-xs">
            {rescueError}
          </InlineAlert>
        )}

        {rescueResult && (
          <div
            data-testid="hint-vi-rescue-result"
            className="lingo-panel-in flex flex-col gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-xs"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <p
                  lang={activeLanguage}
                  className="text-sm font-semibold text-[var(--text-primary)]"
                >
                  {isRubyAst ? (
                    <RubyText text={rescueResult.phraseL2} lang={activeLanguage} />
                  ) : (
                    rescueResult.phraseL2
                  )}
                </p>
                {rescueResult.phonetics && (
                  <p lang={phoneticsLangAttr} className="text-2xs text-[var(--text-secondary)]">
                    {rescueResult.phonetics}
                  </p>
                )}
              </div>
              <div className="grid w-full grid-cols-2 gap-1.5 sm:flex sm:w-auto sm:items-center">
                <button
                  type="button"
                  onClick={() => {
                    const spoken = isRubyAst
                      ? stripJaRubyAnnotations(rescueResult.phraseL2)
                      : rescueResult.phraseL2;
                    speakSampleWithBrowserTts(spoken, bcp47);
                  }}
                  className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex w-full items-center justify-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] sm:w-auto"
                >
                  <Volume2 className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>{t('uxStage.hint.listenSample')}</span>
                </button>
                <button
                  type="button"
                  disabled={isRescuePinned || pinningRescue}
                  onClick={() => {
                    void handlePinRescue();
                  }}
                  className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex w-full items-center justify-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] disabled:border-[var(--state-success)] disabled:bg-[var(--tint-success-bg)] disabled:text-[var(--state-success)] sm:w-auto"
                >
                  {isRescuePinned ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{isRescuePinned ? t('uxStage.hint.pinned') : t('uxStage.hint.pin')}</span>
                </button>
              </div>
            </div>
            <p className="text-[var(--text-secondary)]">{rescueResult.explanationVi}</p>
            <p className="font-medium text-[var(--state-success)]">
              {t('uxStage.hint.usageTip', { tip: rescueResult.usageTipVi })}
            </p>
          </div>
        )}
      </div>

      {staticHints.length === 0 &&
        templates.length === 0 &&
        injectedMistakes.length === 0 &&
        targetPhrases.length === 0 && (
          <p className="text-xs text-[var(--text-secondary)]">
            {t('components.hintRescueSheet.emptyHints')}
          </p>
        )}

      {staticHints.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            {t('components.hintRescueSheet.staticHintsTab')}
          </h3>
          <ul className="list-disc space-y-1 ps-5 text-sm text-[var(--text-primary)]">
            {staticHints.map((hint, idx) => (
              <li key={`hint-${idx}`}>
                {isRubyAst ? <RubyText text={hint} lang={activeLanguage} /> : hint}
              </li>
            ))}
          </ul>
        </div>
      )}

      {templates.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            {t('components.hintRescueSheet.templatesTab')}
          </h3>
          <ul className="flex flex-col gap-2">
            {templates.map((tpl, idx) => (
              <li
                key={`tpl-${idx}`}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
              >
                <p lang={activeLanguage} className="text-sm font-medium text-[var(--text-primary)]">
                  {isRubyAst ? <RubyText text={tpl.pattern} lang={activeLanguage} /> : tpl.pattern}
                </p>
                {tpl.phonetics && (
                  <p lang={phoneticsLangAttr} className="text-xs text-[var(--text-secondary)]">
                    {tpl.phonetics}
                  </p>
                )}
                <p className="text-xs text-[var(--state-success)]">{tpl.hintVi}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {injectedMistakes.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--state-waiting)]">
            {t('components.hintRescueSheet.mistakesTitle')}
          </h3>
          <ul className="flex flex-col gap-1.5">
            {injectedMistakes.map((mistake) => (
              <li
                key={mistake.id}
                className="rounded-xl border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] p-2.5 text-xs"
              >
                <p className="font-semibold text-[var(--text-primary)]">
                  {isRubyAst ? (
                    <RubyText text={mistake.patternSummary} lang={activeLanguage} />
                  ) : (
                    mistake.patternSummary
                  )}
                </p>
                <p lang={activeLanguage} className="text-[var(--state-success)]">
                  {isRubyAst ? (
                    <RubyText text={mistake.correctedUtterance} lang={activeLanguage} />
                  ) : (
                    mistake.correctedUtterance
                  )}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );

  return (
    <section
      aria-label={t('components.hintRescueSheet.title')}
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-col gap-2">
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={onToggle}
          className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]"
        >
          <span className="inline-flex items-center gap-2">
            <Lightbulb className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
            <span>
              {isOpen
                ? t('components.hintRescueSheet.closeLabel')
                : t('components.hintRescueSheet.collapsedLabel')}
            </span>
          </span>
          {isOpen ? (
            <ChevronUp className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
          )}
        </button>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {!hideSlowModeToggle && (
            <button
              type="button"
              onClick={() => {
                void toggleSlowModeRate();
              }}
              aria-pressed={slowModeRate === 0.85}
              className={`lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                slowModeRate === 0.85
                  ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                  : 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
              }`}
            >
              <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {t('components.hintRescueSheet.slowModeLabel')} (0.85x / 1.0x):{' '}
                <strong>{slowModeRate === 0.85 ? '0.85x' : '1.0x'}</strong>
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={isSlowRepeatDisabled}
            onClick={() => requestSlowRepeat()}
            className={`lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] disabled:cursor-not-allowed disabled:opacity-50 ${
              hideSlowModeToggle ? 'sm:col-span-2' : ''
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('components.hintRescueSheet.slowRepeatBtn')}</span>
          </button>
        </div>
      </div>

      {isOpen && isMobile && (
        <Sheet
          isOpen
          onClose={onToggle}
          title={t('uxStage.hint.sheetTitle')}
          closeLabel={t('uxStage.hint.closeLabel')}
          dialogTestId="hint-sheet"
          bodyClassName="flex flex-col gap-3"
        >
          {panelBody}
        </Sheet>
      )}

      {isOpen && !isMobile && (
        <div className="lingo-panel-in flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-3">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)]/70 pb-2">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              {t('uxStage.hint.sheetTitle')}
            </span>
            <button
              type="button"
              onClick={onToggle}
              aria-label={t('uxStage.hint.closeLabel')}
              className="lingo-press lingo-focusable min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg border border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          {panelBody}
        </div>
      )}
    </section>
  );
}
