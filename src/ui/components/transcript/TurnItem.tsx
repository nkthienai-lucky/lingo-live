import '../../../locales/lazy/components';
import {
  Bot,
  Eye,
  EyeOff,
  Languages,
  MoreHorizontal,
  Play,
  Sparkles,
  UserRound,
  Volume2,
} from 'lucide-react';
import { type KeyboardEvent, memo, useCallback, useId, useMemo, useRef, useState } from 'react';
import { LingoAppError } from '../../../core/errors/AppError';
import { parseJaRuby } from '../../../core/languages/JaRubyParser';
import type {
  LanguageCode,
  PhrasebookEntry,
  TranscriptFontScale,
  TurnRecord,
} from '../../../core/storage/types';
import { t } from '../../../locales';
import { useSessionStore } from '../../../state/sessionStore';
import { RubyText } from '../RubyText';
import { getTranscriptTextClass } from './fontScale';
import { extractRecastSegments } from './recast';
import { findPhraseMarks, PHRASE_MARK_TONE } from './phraseMarks';
import { TurnBody, type WordClickHandler } from './TurnBody';

const ACTION_BTN =
  'inline-flex min-h-11 items-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] lingo-focusable disabled:opacity-50 sm:min-h-9';

export interface TurnItemProps {
  turn: TurnRecord;
  /** 1-based position among the turns of the same speaker (used in accessible names). */
  ordinal: number;
  level: 1 | 2 | 3;
  language: LanguageCode;
  isRubyAst: boolean;
  phonetics: string | undefined;
  phoneticsLangAttr: string | undefined;
  fontScale: TranscriptFontScale;
  isLatestTurn: boolean;
  isLatestAiTurn: boolean;
  /** Latest AI turn whose audio is still replayable from the in-memory cache. */
  canReplayLatest: boolean;
  sessionReady: boolean;
  /** Older turns skip layout/paint until scrolled near (`content-visibility`). */
  deferPaint: boolean;
  isStoryTurn: boolean;
  storyRevealed: boolean;
  /** A0–A2 learners see the Vietnamese translation by default; B1+ taps to reveal it. */
  scaffoldVi: boolean;
  onWordClick: WordClickHandler | undefined;
  /** Phrasebook entries picked as this session's targets; user turns that say one get a status chip. */
  targetPhrases: ReadonlyArray<PhrasebookEntry>;
  onToggleStory: () => void;
  onRevealStory: () => void;
  replayLastAiTurn: () => void;
  replayAiTurnById: ((turnId: string, rate?: 1 | 0.85) => Promise<void>) | undefined;
  translateAiTurn: (turnId: string) => Promise<void>;
}

/**
 * One committed turn: a single tab stop (`article[tabindex=0]`) whose words are reached with the
 * arrow keys, a replay button, and a `⋯` menu for the rarely used actions (`UX-XC-02`, `UX-STG-18`).
 * Memoised so streaming interim text and other turns never re-render it (`UX-XC-36`).
 */
function TurnItemImpl({
  turn,
  ordinal,
  level,
  language,
  isRubyAst,
  phonetics,
  phoneticsLangAttr,
  fontScale,
  isLatestTurn,
  isLatestAiTurn,
  canReplayLatest,
  sessionReady,
  deferPaint,
  isStoryTurn,
  storyRevealed,
  scaffoldVi,
  onWordClick,
  targetPhrases,
  onToggleStory,
  onRevealStory,
  replayLastAiTurn,
  replayAiTurnById,
  translateAiTurn,
}: TurnItemProps) {
  const isAi = turn.speaker === 'ai';
  const menuId = useId();
  const moreRef = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [showVi, setShowVi] = useState(scaffoldVi);

  const { mainText, recasts } = isAi
    ? extractRecastSegments(turn.text)
    : { mainText: turn.text, recasts: [] as string[] };
  const displayText = recasts.length > 0 ? mainText : turn.text;
  const isMaskedStory = isStoryTurn && !storyRevealed;
  const phraseMarks = useMemo(
    () => (isAi ? [] : findPhraseMarks(turn.text, targetPhrases)),
    [isAi, turn.text, targetPhrases],
  );
  // Inline `{kanji|kana}` readings replace the separate phonetics line.
  const hasInlineRuby =
    isRubyAst && parseJaRuby(displayText).segments.some((seg) => seg.type === 'ruby');
  const hasTurnAudio = Boolean(turn.audioCacheTurnId) || canReplayLatest;
  const textClass = getTranscriptTextClass(fontScale, isLatestTurn);
  const n = ordinal;

  const handleReplay = (rate: 1 | 0.85) => {
    if (replayAiTurnById) {
      void replayAiTurnById(turn.id, rate);
    } else if (isLatestAiTurn) {
      replayLastAiTurn();
    }
  };

  const handleTranslate = useCallback(async () => {
    setTranslating(true);
    setTranslateError(null);
    try {
      await translateAiTurn(turn.id);
      // `translateAiTurn` resolves silently when there is no key or the session moved on.
      const stored = useSessionStore.getState().turns.find((item) => item.id === turn.id);
      if (stored?.translationVi?.trim()) {
        setShowVi(true);
      } else {
        setTranslateError(t('uxStage.transcript.translateFailed'));
      }
    } catch (err) {
      setTranslateError(
        err instanceof LingoAppError
          ? t('uxStage.transcript.translateFailedCode', { code: err.code })
          : t('uxStage.transcript.translateFailed'),
      );
    } finally {
      setTranslating(false);
    }
  }, [translateAiTurn, turn.id]);

  const onArticleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const { key } = event;
    if (key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'Home' && key !== 'End') {
      return;
    }
    const target = event.target as HTMLElement;
    const isArticle = target === event.currentTarget;
    if (!isArticle && !target.hasAttribute('data-transcript-word')) {
      return;
    }
    const words = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('[data-transcript-word]'),
    );
    if (words.length === 0) {
      return;
    }
    const index = isArticle ? -1 : words.indexOf(target);
    let next: HTMLElement | undefined;
    if (key === 'ArrowRight') {
      next = words[Math.min(index + 1, words.length - 1)];
    } else if (key === 'ArrowLeft') {
      next = index <= 0 ? event.currentTarget : words[index - 1];
    } else if (key === 'Home') {
      next = words[0];
    } else {
      next = words[words.length - 1];
    }
    if (next) {
      event.preventDefault();
      next.focus();
    }
  };

  const closeMenu = () => {
    setMenuOpen(false);
    moreRef.current?.focus();
  };

  const borderClass = isLatestTurn
    ? isAi
      ? 'border-2 border-[var(--state-ai-speaking)] [box-shadow:var(--shadow-sticker)]'
      : 'border-2 border-[var(--sticker-border-color)] [box-shadow:var(--shadow-sticker)]'
    : 'border border-[var(--border-subtle)]';

  return (
    <article
      tabIndex={0}
      aria-label={t(isAi ? 'uxStage.transcript.turnAi' : 'uxStage.transcript.turnUser', { n })}
      data-turn-id={turn.id}
      onKeyDown={onArticleKeyDown}
      className={`group flex max-w-[92%] flex-col gap-1.5 rounded-2xl p-3.5 lingo-focusable sm:max-w-[85%] ${borderClass} ${
        isAi
          ? 'self-start rounded-tl-sm bg-[var(--bg-elevated)]'
          : 'self-end rounded-tr-sm bg-[var(--tint-brand-bg)]'
      } ${deferPaint ? '[content-visibility:auto] [contain-intrinsic-size:auto_96px]' : ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 text-xs font-bold ${
            isAi ? 'text-[var(--state-ai-speaking)]' : 'text-[var(--accent-text)]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`flex h-6 w-6 items-center justify-center rounded-full border-2 ${
              isAi
                ? 'border-[var(--state-ai-speaking)] bg-[var(--tint-ai-bg)]'
                : 'border-[var(--sticker-border-color)] bg-[var(--highlight)] text-[var(--ink)]'
            }`}
          >
            {isAi ? <Bot className="h-3.5 w-3.5" /> : <UserRound className="h-3.5 w-3.5" />}
          </span>
          {isAi
            ? t('components.transcriptPane.aiSpeaker')
            : t('components.transcriptPane.userSpeaker')}
        </span>

        {isAi && (
          <div
            className="flex flex-wrap items-center gap-1"
            onKeyDown={(event) => {
              if (event.key === 'Escape' && menuOpen) {
                event.stopPropagation();
                closeMenu();
              }
            }}
          >
            {isStoryTurn && (
              <button
                type="button"
                data-testid="retell-toggle-story-btn"
                onClick={onToggleStory}
                className={`${ACTION_BTN} text-2xs`}
              >
                {storyRevealed ? (
                  <>
                    <EyeOff className="h-3 w-3" aria-hidden="true" />
                    <span>{t('retellMask.hideText')}</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-3 w-3" aria-hidden="true" />
                    <span>{t('retellMask.showText')}</span>
                  </>
                )}
              </button>
            )}

            {canReplayLatest ? (
              <button
                type="button"
                disabled={!sessionReady}
                aria-label={t('uxStage.transcript.replayLatestLabel', { n })}
                onClick={() => replayLastAiTurn()}
                className={`${ACTION_BTN} text-[var(--accent-text)]`}
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('uxStage.transcript.replayLatest')}</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid={`ai-replay-1x-${turn.id}`}
                aria-label={t('uxStage.transcript.replay1xLabel', { n })}
                disabled={!sessionReady || !hasTurnAudio}
                onClick={() => handleReplay(1)}
                className={`${ACTION_BTN} text-2xs`}
              >
                <Play className="h-3 w-3" aria-hidden="true" />
                <span>1.0x</span>
              </button>
            )}

            <button
              ref={moreRef}
              type="button"
              aria-expanded={menuOpen}
              aria-controls={menuId}
              aria-label={t('uxStage.transcript.moreActionsLabel', { n })}
              onClick={() => setMenuOpen((prev) => !prev)}
              className={`${ACTION_BTN} min-w-11 justify-center px-1.5 sm:min-w-9`}
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {isAi && menuOpen && (
        <div
          id={menuId}
          role="group"
          aria-label={t('uxStage.transcript.moreActionsLabel', { n })}
          className="flex flex-wrap items-center gap-1.5"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              closeMenu();
            }
          }}
        >
          <button
            type="button"
            data-testid={`ai-replay-slow-${turn.id}`}
            aria-label={t('uxStage.transcript.replaySlowLabel', { n })}
            disabled={!sessionReady || !hasTurnAudio}
            onClick={() => handleReplay(0.85)}
            className={`${ACTION_BTN} tabular-nums text-[var(--text-secondary)]`}
          >
            {t('uxStage.transcript.replaySlow')}
          </button>
          {!turn.translationVi && (
            <button
              type="button"
              data-testid={`ai-translate-vi-${turn.id}`}
              aria-label={t(
                translating
                  ? 'uxStage.transcript.translatingLabel'
                  : 'uxStage.transcript.translateLabel',
                { n },
              )}
              aria-busy={translating}
              disabled={translating}
              onClick={() => {
                void handleTranslate();
              }}
              className={`${ACTION_BTN} text-[var(--accent-text)]`}
            >
              <Languages className="h-3 w-3" aria-hidden="true" />
              <span>
                {t(translating ? 'uxStage.transcript.translating' : 'uxStage.transcript.translate')}
              </span>
            </button>
          )}
        </div>
      )}

      {isAi && translateError && (
        <p
          role="alert"
          className="flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--state-recording)]"
        >
          <span>{translateError}</span>
          <button
            type="button"
            disabled={translating}
            onClick={() => {
              void handleTranslate();
            }}
            className={ACTION_BTN}
          >
            {t('uxStage.transcript.translateRetry')}
          </button>
        </p>
      )}

      {isMaskedStory ? (
        <div
          data-testid={`retell-masked-story-${turn.id}`}
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--border-control)] bg-[var(--bg-recessed)] px-3 py-2 text-xs text-[var(--text-secondary)]"
        >
          <span className="flex flex-col gap-0.5">
            <span>{t('retellMask.maskedNotice')}</span>
            <span className="font-medium text-[var(--text-primary)]">
              {t('retellMask.revealWarning')}
            </span>
          </span>
          <button
            type="button"
            data-testid="retell-reveal-story-btn"
            onClick={onRevealStory}
            className={`${ACTION_BTN} px-2.5 font-semibold text-[var(--accent-text)]`}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('retellMask.showText')}</span>
          </button>
        </div>
      ) : (
        <TurnBody
          turnId={turn.id}
          text={displayText}
          language={language}
          level={level}
          isRubyAst={isRubyAst}
          onWordClick={onWordClick}
          textClassName={textClass}
        />
      )}

      {!isMaskedStory &&
        recasts.map((recastSentence, recastIdx) => (
          <div
            key={`${turn.id}-recast-${recastIdx}`}
            data-testid={`transcript-recast-${turn.id}`}
            className="mt-0.5 flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--state-success)]/40 bg-[var(--tint-success-bg)]/85 px-3 py-2 text-xs font-medium text-[var(--state-success)] [box-shadow:var(--shadow-control)]"
          >
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--state-success)]/15">
              <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
            </span>
            <span>{t('uxStage.transcript.recastLead')}</span>
            <span lang={language} className="font-semibold text-[var(--text-primary)]">
              {isRubyAst ? (
                <RubyText text={recastSentence} showRuby={level >= 2} lang={language} />
              ) : (
                recastSentence
              )}
            </span>
          </div>
        ))}

      {phraseMarks.length > 0 && (
        <ul
          aria-label={t('uxStage.transcript.phraseMark.group')}
          data-testid={`transcript-phrase-marks-${turn.id}`}
          className="flex flex-wrap items-center gap-1"
        >
          {phraseMarks.map((mark) => (
            <li
              key={mark.id}
              data-mastery={mark.mastery}
              lang={language}
              className={`rounded-md border px-1.5 py-0.5 text-2xs font-medium ${PHRASE_MARK_TONE[mark.mastery]}`}
            >
              {t('uxStage.transcript.phraseMark.item', {
                phrase: mark.phrase,
                status: t(`uxStage.transcript.phraseMark.${mark.mastery}`),
              })}
            </li>
          ))}
        </ul>
      )}

      {!isMaskedStory && level >= 2 && phonetics && !hasInlineRuby && (
        <p lang={phoneticsLangAttr} className="text-xs text-[var(--text-secondary)]">
          {phonetics}
        </p>
      )}

      {!isMaskedStory && isAi && turn.translationVi && (
        <div className="border-t border-[var(--border-subtle)]/70 pt-1.5">
          {showVi ? (
            <p
              data-testid={`transcript-translation-${turn.id}`}
              className="text-xs text-[var(--text-secondary)]"
            >
              {turn.translationVi}
            </p>
          ) : (
            <button
              type="button"
              aria-expanded={false}
              onClick={() => setShowVi(true)}
              className={`${ACTION_BTN} text-[var(--accent-text)]`}
            >
              <Languages className="h-3 w-3" aria-hidden="true" />
              <span>{t('uxStage.transcript.showTranslation')}</span>
            </button>
          )}
        </div>
      )}
    </article>
  );
}

export const TurnItem = memo(TurnItemImpl);
