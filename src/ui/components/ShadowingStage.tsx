import { Gauge, Mic, Play, Repeat, Square } from 'lucide-react';
import { useEffect, useState } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { useHoldPttPointer } from '../hooks/useHoldPttPointer';
import {
  getLanguagePhoneticsMode,
  getPhoneticsLangAttr,
  isRubyAstLanguage,
} from '../utils/languageHelpers';
import { RubyText } from './RubyText';

/**
 * Lazy-loaded Shadowing Drill stage UI (`FR-15`, `SPEC-UX-01` §4, `TC-35`).
 * Renders `ShadowingModel -> ShadowingUser (PTT) -> ShadowingCompare` phases, sentence switcher,
 * Furigana/Romanization/Pinyin phonetics, `0.85x/1.0x` playback, shared pointer-hold PTT safety,
 * and sequential A/B comparison controls.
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
  const a11yTapToTogglePtt = useSessionStore((s) => s.a11yTapToTogglePtt);

  const startShadowingSentence = useSessionStore((s) => s.startShadowingSentence);
  const selectShadowingSentence = useSessionStore((s) => s.selectShadowingSentence);
  const playShadowingModel = useSessionStore((s) => s.playShadowingModel);
  const playShadowingAbComparison = useSessionStore((s) => s.playShadowingAbComparison);
  const stopShadowingPlayback = useSessionStore((s) => s.stopShadowingPlayback);
  const toggleSlowModeRate = useSessionStore((s) => s.toggleSlowModeRate);
  const setPttPressed = useSessionStore((s) => s.setPttPressed);
  const toggleA11yPtt = useSessionStore((s) => s.toggleA11yPtt);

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

  const {
    handlePointerDown,
    handlePointerRelease,
    releaseHeldPointerPtt,
    handleClick,
    handleContextMenu,
  } = useHoldPttPointer({
    isEnabled: isMicAllowed,
    isHoldMode: !a11yTapToTogglePtt,
    isToggleMode: a11yTapToTogglePtt,
    isPttPressed,
    onSetPttPressed: setPttPressed,
    onTogglePtt: toggleA11yPtt,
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

  const phases: ReadonlyArray<{
    id: 'ShadowingModel' | 'ShadowingUser' | 'ShadowingCompare';
    label: string;
  }> = [
    { id: 'ShadowingModel', label: t('components.shadowingStage.phaseModel') },
    { id: 'ShadowingUser', label: t('components.shadowingStage.phaseUser') },
    { id: 'ShadowingCompare', label: t('components.shadowingStage.phaseCompare') },
  ];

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
    <section
      aria-label={t('components.shadowingStage.title')}
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          {t('components.shadowingStage.title')}
        </h2>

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

      <div className="grid grid-cols-3 gap-2" role="list">
        {phases.map((phase) => {
          const isActive = shadowingPhase === phase.id;
          return (
            <div
              key={phase.id}
              role="listitem"
              aria-current={isActive ? 'step' : undefined}
              className={`rounded-xl border px-2.5 py-2 text-center text-xs font-semibold ${
                isActive
                  ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-recessed)] text-[var(--text-secondary)]'
              }`}
            >
              {phase.label}
            </div>
          );
        })}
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
                className={`min-h-11 rounded-xl border px-3 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 ${
                  selected
                    ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                    : 'border-[var(--border-control)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t('components.shadowingStage.sentenceLabel', { index: item.index + 1 })}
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

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button
          type="button"
          disabled={!isReady || isPttPressed || isPlaybackBusy}
          onClick={handleModelPlay}
          className="min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-3.5 py-2 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('components.shadowingStage.playModelBtn')}</span>
        </button>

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

        <button
          type="button"
          data-testid="shadowing-ptt-button"
          disabled={!isMicAllowed}
          draggable={false}
          aria-pressed={isPttPressed}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerRelease}
          onPointerCancel={handlePointerRelease}
          onLostPointerCapture={releaseHeldPointerPtt}
          onContextMenu={handleContextMenu}
          onClick={handleClick}
          className={`lingo-hold-surface min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-45 ${
            isPttPressed
              ? 'bg-[var(--state-recording-btn)] text-white'
              : 'border border-[var(--border-control)] bg-[var(--bg-recessed)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Mic className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {isPttPressed
              ? t('components.shadowingStage.pttActiveBtn')
              : a11yTapToTogglePtt
                ? t('components.shadowingStage.pttToggleBtn')
                : t('components.shadowingStage.pttHoldBtn')}
          </span>
        </button>
      </div>

      {isMicAllowed && (
        <p className="text-[11px] text-[var(--text-secondary)]">
          Dùng nút Micro chính bên dưới hoặc giữ [Space] để nhại lại câu mẫu.
        </p>
      )}
    </section>
  );
}

export default ShadowingStage;
