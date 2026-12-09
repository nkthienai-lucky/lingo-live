import '../../locales/lazy/drill';
import { Check, Gauge, Repeat, Square } from 'lucide-react';
import { useEffect, useState } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import {
  getLanguagePhoneticsMode,
  getPhoneticsLangAttr,
  isRubyAstLanguage,
} from '../utils/languageHelpers';
import { RubyText } from './RubyText';
import { useTimerAnnouncer } from '../hooks/useTimerAnnouncer';
import { PhaseAnnouncer } from './mode/PhaseAnnouncer';
import { PhaseBar, type PhaseStep } from './mode/PhaseBar';

/**
 * Lazy-loaded Shadowing Drill stage UI (`FR-15`, `SPEC-UX-01` §4, `TC-35`).
 * Renders `ShadowingModel -> ShadowingUser -> ShadowingCompare` on the shared `PhaseBar` with
 * `Câu x/y` progress and a check on shadowed sentences, sentence switcher, phonetics, `0.85x/1.0x`
 * playback and sequential A/B comparison. Recording uses the main Mic control only (`UX-MODE-24`).
 */
export function ShadowingStage() {
  const sessionState = useSessionStore((s) => s.sessionState);
  const shadowingPhase = useSessionStore((s) => s.shadowingPhase);
  const isShadowingPlaying = useSessionStore((s) => s.isShadowingPlaying);
  const shadowingTurns = useSessionStore((s) => s.shadowingTurns);
  const selectedSentenceIndex = useSessionStore((s) => s.selectedSentenceIndex);
  const slowModeRate = useSessionStore((s) => s.slowModeRate);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const isPttPressed = useSessionStore((s) => s.isPttPressed);

  const startShadowingSentence = useSessionStore((s) => s.startShadowingSentence);
  const selectShadowingSentence = useSessionStore((s) => s.selectShadowingSentence);
  const playShadowingModel = useSessionStore((s) => s.playShadowingModel);
  const playShadowingAbComparison = useSessionStore((s) => s.playShadowingAbComparison);
  const stopShadowingPlayback = useSessionStore((s) => s.stopShadowingPlayback);
  const toggleSlowModeRate = useSessionStore((s) => s.toggleSlowModeRate);

  const languageRegistry = useAppStore((s) => s.languageRegistry);

  const [resolvedPhoneticsByKey, setResolvedPhoneticsByKey] = useState<Record<string, string>>({});

  const activeEntry = shadowingTurns[selectedSentenceIndex] ?? shadowingTurns[0] ?? null;
  const phoneticsMode = getLanguagePhoneticsMode(languageRegistry, activeLanguage);
  const phoneticsLangAttr = getPhoneticsLangAttr(languageRegistry, activeLanguage);
  const isRubyAst = isRubyAstLanguage(languageRegistry, activeLanguage);
  const needsLazyPhonetics = phoneticsMode === 'hangul_rr' || phoneticsMode === 'pinyin_lazy';
  const activeEntryKey = activeEntry
    ? `${activeLanguage}:${activeEntry.index}:${activeEntry.promptText}`
    : null;

  const isReady = sessionState === 'Ready';
  const isMicAllowed = isReady && shadowingPhase === 'ShadowingUser';
  const isPlaybackBusy = isShadowingPlaying;

  const phaseLabelKey = {
    ShadowingModel: 'components.shadowingStage.phaseModel',
    ShadowingUser: 'components.shadowingStage.phaseUser',
    ShadowingCompare: 'components.shadowingStage.phaseCompare',
  } as const;
  const announcement = useTimerAnnouncer({
    phaseKey: shadowingPhase ?? '',
    ...(shadowingPhase ? { phaseLabel: t(phaseLabelKey[shadowingPhase]) } : {}),
    remainingSec: 0,
  });

  useEffect(() => {
    setResolvedPhoneticsByKey({});
  }, [activeLanguage, shadowingTurns]);

  useEffect(() => {
    if (!activeEntry || !activeEntryKey || activeEntry.phonetics || !needsLazyPhonetics) {
      return;
    }
    if (resolvedPhoneticsByKey[activeEntryKey]) {
      return;
    }
    let cancelled = false;
    void languageRegistry
      .getPhonetics(activeLanguage, activeEntry.promptText)
      .then((phonetics) => {
        if (!cancelled && phonetics) {
          setResolvedPhoneticsByKey((prev) =>
            prev[activeEntryKey] === phonetics ? prev : { ...prev, [activeEntryKey]: phonetics },
          );
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [
    activeEntry,
    activeEntryKey,
    activeLanguage,
    languageRegistry,
    needsLazyPhonetics,
    resolvedPhoneticsByKey,
  ]);

  if (!activeEntry) {
    return null;
  }

  const resolvedPhonetics =
    activeEntry.phonetics ?? (activeEntryKey ? resolvedPhoneticsByKey[activeEntryKey] : undefined);

  const phaseIds = ['ShadowingModel', 'ShadowingUser', 'ShadowingCompare'] as const;
  const phaseIdx = shadowingPhase ? phaseIds.indexOf(shadowingPhase) : 0;
  const steps: PhaseStep[] = phaseIds.map((id, idx) => ({
    id,
    label: t(phaseLabelKey[id]),
    state: idx < phaseIdx ? 'done' : idx === phaseIdx ? 'active' : 'todo',
  }));

  const handleModelPlay = () => {
    if (!isReady || isPttPressed || isPlaybackBusy) {
      return;
    }
    if (activeEntry.hasModelAudio) {
      void playShadowingModel(activeEntry.modelCacheTurnId ?? undefined, slowModeRate);
    } else {
      startShadowingSentence(activeEntry.index);
    }
  };

  return (
    <section aria-label={t('components.shadowingStage.title')} className="flex flex-col gap-3">
      <PhaseAnnouncer message={announcement} politeness="polite" />
      <PhaseBar
        title={t('components.shadowingStage.title')}
        steps={steps}
        progress={{
          label: t('uxDrill.shadowing.progressLabel'),
          current: shadowingTurns.findIndex((entry) => entry.index === activeEntry.index) + 1,
          total: shadowingTurns.length,
        }}
        status={isReady ? 'running' : 'reconnecting'}
        primaryAction={{
          label: t('components.shadowingStage.playModelBtn'),
          onClick: handleModelPlay,
          disabled: !isReady || isPttPressed || isPlaybackBusy,
          testId: 'shadowing-play-model-btn',
        }}
      />

      <div className="flex justify-end">
        <button
          type="button"
          aria-pressed={slowModeRate === 0.85}
          onClick={() => {
            void toggleSlowModeRate();
          }}
          className={`min-h-11 inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] ${
            slowModeRate === 0.85
              ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
              : 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
          }`}
        >
          <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {t('components.shadowingStage.speedBtn', {
              rate: slowModeRate === 0.85 ? '0.85x' : '1.0x',
            })}
          </span>
        </button>
      </div>

      {shadowingTurns.length > 1 && (
        <div
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label={t('components.shadowingStage.title')}
        >
          {shadowingTurns.map((item) => {
            const selected = item.index === activeEntry.index;
            return (
              <button
                key={item.index}
                type="button"
                disabled={isPttPressed}
                aria-pressed={selected}
                onClick={() => selectShadowingSentence(item.index)}
                className={`min-h-11 inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 ${
                  selected
                    ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                    : 'border-[var(--border-control)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t('components.shadowingStage.sentenceLabel', { index: item.index + 1 })}
                {item.hasUserAudio && (
                  <>
                    <Check className="h-3 w-3 text-[var(--state-success)]" aria-hidden="true" />
                    <span className="sr-only">
                      {t('uxDrill.shadowing.sentenceDone', { index: item.index + 1 })}
                    </span>
                  </>
                )}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-col gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
        <p lang={activeLanguage} className="text-base font-semibold text-[var(--text-primary)]">
          {isRubyAst ? (
            <RubyText text={activeEntry.promptText} lang={activeLanguage} />
          ) : (
            activeEntry.promptText
          )}
        </p>
        {resolvedPhonetics && (
          <p lang={phoneticsLangAttr} className="text-xs text-[var(--text-secondary)]">
            {resolvedPhonetics}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={!isReady || isPttPressed || isPlaybackBusy || !activeEntry.hasUserAudio}
          onClick={() => {
            void playShadowingAbComparison(activeEntry.index, slowModeRate);
          }}
          className="min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('components.shadowingStage.abCompareBtn')}</span>
        </button>

        <button
          type="button"
          disabled={!isReady}
          onClick={() => stopShadowingPlayback()}
          className="min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Square className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('components.shadowingStage.stopBtn')}</span>
        </button>
      </div>

      {isMicAllowed && (
        <p className="text-xs text-[var(--text-secondary)]">{t('uxDrill.shadowing.micHint')}</p>
      )}
    </section>
  );
}

export default ShadowingStage;
