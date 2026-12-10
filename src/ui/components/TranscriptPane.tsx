import '../../locales/lazy/components';
import { ArrowDown } from 'lucide-react';
import { type ReactNode, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import {
  getLanguagePhoneticsMode,
  getPhoneticsLangAttr,
  isRubyAstLanguage,
} from '../utils/languageHelpers';
import { InterimBubble } from './transcript/InterimBubble';
import { isScaffoldBand } from './transcript/scaffoldBand';
import { TurnItem } from './transcript/TurnItem';
import { SegmentedControl } from './ui/SegmentedControl';

type TranscriptLevel = 0 | 1 | 2 | 3;

/** Turns older than this many from the end skip paint until scrolled near (`content-visibility`). */
const RECENT_TURN_WINDOW = 6;

export interface TranscriptPaneProps {
  onWordClick?: (word: string, contextSentence: string) => void;
  headerAction?: ReactNode;
}

/**
 * Live transcript viewer (`SPEC-UX-01` §4, `TC-15`, `TC-23`, `TC-31`): `0: Hidden`, `1: Original`,
 * `2: With lazy phonetics` (hidden for languages without phonetics), `3: Clickable word lookup`.
 *
 * v2: committed turns live in a focusable `role="log"`; streaming text is rendered outside the
 * accessibility tree by `InterimBubble`; each turn is a memoised single tab stop (`TurnItem`).
 */
function TranscriptPaneImpl({ onWordClick, headerAction }: TranscriptPaneProps) {
  const sessionState = useSessionStore((s) => s.sessionState);
  const activeMode = useSessionStore((s) => s.activeMode);
  const retellState = useSessionStore((s) => s.retellState);
  const turns = useSessionStore((s) => s.turns);
  const hasLiveDraft = useSessionStore((s) => Boolean(s.interimUserText || s.aiDraftText));
  const activeTargetPhrases = useSessionStore((s) => s.activeTargetPhrases);
  const transcriptLevel = useSessionStore((s) => s.transcriptLevel);
  const readySubState = useSessionStore((s) => s.readySubState);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const activeTargetBand = useSessionStore((s) => s.activeTargetBand);
  const canReplayAiTurn = useSessionStore((s) => s.canReplayAiTurn);
  const setTranscriptLevel = useSessionStore((s) => s.setTranscriptLevel);
  const replayLastAiTurn = useSessionStore((s) => s.replayLastAiTurn);
  const replayAiTurnById = useSessionStore((s) => s.replayAiTurnById);
  const translateAiTurn = useSessionStore((s) => s.translateAiTurn);

  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const fontScale = useAppStore((s) => s.settings.transcriptFontScale) ?? 'md';
  const srAnnouncements = useAppStore((s) => s.settings.srAnnouncements) ?? 'short';

  const [phoneticsByKey, setPhoneticsByKey] = useState<Record<string, string>>({});
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [showStoryText, setShowStoryText] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);

  const phoneticsMode = getLanguagePhoneticsMode(languageRegistry, activeLanguage);
  const phoneticsLangAttr = getPhoneticsLangAttr(languageRegistry, activeLanguage);
  const isRubyAst = isRubyAstLanguage(languageRegistry, activeLanguage);
  const needsLazyPhonetics = phoneticsMode === 'pinyin_lazy' || phoneticsMode === 'hangul_rr';
  // `en` has no phonetics, so level 2 would be identical to level 1 (`UX-STG-20`).
  const hasPhoneticsLevel = phoneticsMode !== 'none';
  const levelOptions: ReadonlyArray<TranscriptLevel> = hasPhoneticsLevel ? [0, 1, 2, 3] : [0, 1, 3];
  const shownLevel: TranscriptLevel =
    !hasPhoneticsLevel && transcriptLevel === 2 ? 1 : transcriptLevel;
  const itemLevel: 1 | 2 | 3 = shownLevel === 0 ? 1 : shownLevel;
  const scaffoldVi = isScaffoldBand(activeLanguage, activeTargetBand);

  const isRetellListenPhase = activeMode === 'retell' && retellState?.phase === 'listen_story';
  // HF-07 (UX-MODE-17): keep the story masked in every Retell phase (listen_story,
  // user_retell, qa) until the session reaches Debrief / retellState is cleared.
  const isRetellMaskActive =
    activeMode === 'retell' && retellState !== null && sessionState !== 'Debrief';
  // Story turns = the first `storyTurnCount` AI turns (recorded when Retell enters
  // `user_retell`). Later AI turns are Phase 3 Q&A questions and stay visible. Legacy state
  // without the field falls back to "AI turns before the learner's first turn".
  const storyTurnCount = retellState?.storyTurnCount;
  const retellStoryTurnIds = useMemo(() => {
    if (!isRetellMaskActive) {
      return new Set<string>();
    }
    if (typeof storyTurnCount === 'number') {
      return new Set(
        turns
          .filter((turn) => turn.speaker === 'ai')
          .slice(0, storyTurnCount)
          .map((turn) => turn.id),
      );
    }
    const firstUserIdx = turns.findIndex((turn) => turn.speaker === 'user');
    const storyTurns = firstUserIdx === -1 ? turns : turns.slice(0, firstUserIdx);
    return new Set(storyTurns.filter((turn) => turn.speaker === 'ai').map((turn) => turn.id));
  }, [isRetellMaskActive, storyTurnCount, turns]);

  useEffect(() => {
    setShowStoryText(false);
  }, [activeMode, retellState?.phase]);

  useEffect(() => {
    if (!needsLazyPhonetics || turns.length === 0) {
      setPhoneticsByKey((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return;
    }
    const activeKeys = new Set(turns.map((turn) => `${activeLanguage}:${turn.id}:${turn.text}`));
    setPhoneticsByKey((prev) => {
      const keys = Object.keys(prev);
      if (keys.every((k) => activeKeys.has(k))) {
        return prev;
      }
      const next: Record<string, string> = {};
      for (const k of keys) {
        if (activeKeys.has(k)) {
          next[k] = prev[k];
        }
      }
      return next;
    });
  }, [activeLanguage, needsLazyPhonetics, turns]);

  useEffect(() => {
    if (!needsLazyPhonetics || transcriptLevel < 2) {
      return;
    }

    const pendingTurns = turns.filter((turn) => {
      if (turn.phonetics || !turn.text.trim()) {
        return false;
      }
      const cacheKey = `${activeLanguage}:${turn.id}:${turn.text}`;
      return !phoneticsByKey[cacheKey];
    });

    if (pendingTurns.length === 0) {
      return;
    }

    let cancelled = false;
    for (const turn of pendingTurns) {
      const cacheKey = `${activeLanguage}:${turn.id}:${turn.text}`;
      void languageRegistry
        .getPhonetics(activeLanguage, turn.text)
        .then((phonetics) => {
          if (cancelled || !phonetics) {
            return;
          }
          setPhoneticsByKey((prev) =>
            prev[cacheKey] === phonetics ? prev : { ...prev, [cacheKey]: phonetics },
          );
        })
        .catch(() => undefined);
    }

    return () => {
      cancelled = true;
    };
  }, [
    activeLanguage,
    needsLazyPhonetics,
    transcriptLevel,
    turns,
    languageRegistry,
    phoneticsByKey,
  ]);

  const latestAiTurnId = useMemo(() => {
    for (let i = turns.length - 1; i >= 0; i -= 1) {
      if (turns[i].speaker === 'ai') {
        return turns[i].id;
      }
    }
    return null;
  }, [turns]);

  // Position of each turn among turns of the same speaker, for "Phát lại lượt AI 3" labels.
  const ordinalByTurnId = useMemo(() => {
    const counts = { ai: 0, user: 0 };
    const result = new Map<string, number>();
    for (const turn of turns) {
      counts[turn.speaker] += 1;
      result.set(turn.id, counts[turn.speaker]);
    }
    return result;
  }, [turns]);

  // `onWordClick` is usually an inline closure; routing through a ref keeps `TurnItem` memoised.
  const onWordClickRef = useRef(onWordClick);
  onWordClickRef.current = onWordClick;
  const hasWordClick = Boolean(onWordClick);
  const stableWordClick = useCallback((word: string, contextSentence: string) => {
    onWordClickRef.current?.(word, contextSentence);
  }, []);
  const toggleStory = useCallback(() => setShowStoryText((prev) => !prev), []);
  const revealStory = useCallback(() => setShowStoryText(true), []);

  const levelLabel = (lvl: TranscriptLevel): string => {
    switch (lvl) {
      case 0:
        return t('components.transcriptPane.levelShort0');
      case 1:
        return t('components.transcriptPane.levelShort1');
      case 2:
        return t('components.transcriptPane.levelShort2');
      case 3:
        return t('components.transcriptPane.levelShort3');
    }
  };

  const isDisconnected = sessionState === 'Reconnecting' || sessionState === 'ErrorFallback';

  const scrollToEnd = useCallback(() => {
    const el = scrollContainerRef.current;
    if (el && isNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  useEffect(() => {
    if (shownLevel === 0) {
      setShowJumpToLatest(false);
      isNearBottomRef.current = true;
      return;
    }
    scrollToEnd();
  }, [turns.length, shownLevel, scrollToEnd]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) {
      return;
    }
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 48;
    isNearBottomRef.current = nearBottom;
    setShowJumpToLatest(!nearBottom && turns.length > 0);
  };

  const scrollToLatest = () => {
    const el = scrollContainerRef.current;
    if (!el) {
      return;
    }
    el.scrollTop = el.scrollHeight;
    isNearBottomRef.current = true;
    setShowJumpToLatest(false);
  };

  const sessionReady = sessionState === 'Ready';

  return (
    <section
      aria-label={t('components.transcriptPane.title')}
      className="flex h-full min-h-0 flex-col gap-3 rounded-2xl border border-[var(--border-subtle)]/80 bg-[var(--bg-surface)]/95 p-3 [box-shadow:var(--shadow-card)] sm:p-4"
    >
      <div className="flex flex-row flex-wrap items-center justify-between gap-x-2 gap-y-2 border-b border-[var(--border-subtle)]/80 pb-2 xl:pb-3">
        <div className="flex items-center gap-2">
          {/* The region is already named by `aria-label`; on phones the title only costs a row. */}
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--text-secondary)] max-sm:sr-only">
            {t('components.transcriptPane.title')}
          </h2>
          {headerAction}
        </div>

        <SegmentedControl
          ariaLabel={t('uxStage.transcript.levelAria')}
          size="sm"
          variant="accent"
          options={levelOptions.map((lvl) => ({
            value: lvl,
            label: levelLabel(lvl),
          }))}
          value={shownLevel}
          onChange={(lvl) => {
            void setTranscriptLevel(lvl);
          }}
          className="inline-flex w-auto shrink-0 [&_button]:px-1.5 [&_button]:text-2xs xl:[&_button]:px-2.5 xl:[&_button]:text-xs"
        />
      </div>

      {isDisconnected && turns.length > 0 && (
        <p className="rounded-lg border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-3 py-1.5 text-xs text-[var(--state-waiting)]">
          {t('components.transcriptPane.offlinePreserved')}
        </p>
      )}

      {shownLevel === 3 && (
        <p className="text-xs text-[var(--text-secondary)]">
          {t('components.transcriptPane.tapWordHint')}
        </p>
      )}

      {shownLevel === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-recessed)] p-6 text-center text-sm text-[var(--text-secondary)]">
          {t('components.transcriptPane.hiddenNotice')}
        </div>
      ) : (
        <div className="relative flex min-h-0 flex-1 flex-col lg:min-h-40">
          <div
            ref={scrollContainerRef}
            role="log"
            tabIndex={0}
            aria-label={t('uxStage.transcript.logLabel')}
            // An AI turn is committed at `turnComplete`, while its audio may still be playing: stay silent
            // until then so a screen reader never talks over the AI (`UX-XC-01`, `A-16`).
            aria-live={
              srAnnouncements === 'off' || readySubState === 'AiSpeaking' ? 'off' : 'polite'
            }
            aria-relevant="additions"
            data-font-scale={fontScale}
            onScroll={handleScroll}
            className="flex flex-1 flex-col gap-3 overflow-y-auto pe-1 lingo-focusable"
          >
            {turns.length === 0 && !hasLiveDraft && (
              <p className="py-8 text-center text-sm text-[var(--text-secondary)]">
                {t('components.transcriptPane.empty')}
              </p>
            )}

            {turns.map((turn, index) => {
              const isAi = turn.speaker === 'ai';
              const isLatestAiTurn = isAi && turn.id === latestAiTurnId;
              return (
                <TurnItem
                  key={turn.id}
                  turn={turn}
                  ordinal={ordinalByTurnId.get(turn.id) ?? index + 1}
                  level={itemLevel}
                  language={activeLanguage}
                  isRubyAst={isRubyAst}
                  phonetics={
                    turn.phonetics ?? phoneticsByKey[`${activeLanguage}:${turn.id}:${turn.text}`]
                  }
                  phoneticsLangAttr={phoneticsLangAttr}
                  fontScale={fontScale}
                  isLatestTurn={index === turns.length - 1}
                  isLatestAiTurn={isLatestAiTurn}
                  canReplayLatest={isLatestAiTurn && canReplayAiTurn}
                  sessionReady={sessionReady}
                  deferPaint={index < turns.length - RECENT_TURN_WINDOW}
                  isStoryTurn={retellStoryTurnIds.has(turn.id)}
                  storyRevealed={showStoryText}
                  scaffoldVi={scaffoldVi}
                  onWordClick={hasWordClick ? stableWordClick : undefined}
                  targetPhrases={activeTargetPhrases}
                  onToggleStory={toggleStory}
                  onRevealStory={revealStory}
                  replayLastAiTurn={replayLastAiTurn}
                  replayAiTurnById={replayAiTurnById}
                  translateAiTurn={translateAiTurn}
                />
              );
            })}

            <InterimBubble
              speaker="ai"
              language={activeLanguage}
              level={itemLevel}
              isRubyAst={isRubyAst}
              fontScale={fontScale}
              maskDraft={isRetellListenPhase && !showStoryText}
              onGrow={scrollToEnd}
            />
            <InterimBubble
              speaker="user"
              language={activeLanguage}
              level={itemLevel}
              isRubyAst={isRubyAst}
              fontScale={fontScale}
              onGrow={scrollToEnd}
            />
          </div>

          {showJumpToLatest && (
            <button
              type="button"
              onClick={scrollToLatest}
              className="absolute bottom-2 right-2 inline-flex min-h-11 items-center gap-1 rounded-full border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] [box-shadow:var(--shadow-card)] hover:bg-[var(--bg-elevated)] lingo-focusable sm:min-h-9"
            >
              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('uxStage.transcript.jumpLatest')}</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** Memoised: `StageScreen` re-renders (clock, mic level) must not re-render the transcript. */
export const TranscriptPane = memo(TranscriptPaneImpl);
