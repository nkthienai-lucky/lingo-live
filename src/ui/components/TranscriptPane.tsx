import { ArrowDown, Eye, EyeOff, Languages, Play, Sparkles, Volume2 } from 'lucide-react';
import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { segmentSentenceWords } from '../../core/gemini/WordLookup';
import { parseJaRuby } from '../../core/languages/JaRubyParser';
import type { LanguageCode } from '../../core/storage/types';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import {
  getLanguagePhoneticsMode,
  getPhoneticsLangAttr,
  isRubyAstLanguage,
} from '../utils/languageHelpers';
import { RubyText } from './RubyText';

const LEVELS: ReadonlyArray<0 | 1 | 2 | 3> = [0, 1, 2, 3];
const RECAST_REGEX = /\[RECAST:\s*([^\]]+)\]/gi;
const LEADING_PUNCT_RE =
  /^([\s.,!?;:'"“”‘’()[\]{}<>«»、。！？；：「」『』（）【】《》—–-]*)(.*?)([\s.,!?;:'"“”‘’()[\]{}<>«»、。！？；：「」『』（）【】《》—–-]*)$/;

function stripIncompleteRecastPrefix(text: string): string {
  return text
    .replace(/\[RECAST(?::[^\]]*)?$/i, '')
    .replace(/\[(?:R(?:E(?:C(?:A(?:S(?:T)?)?)?)?)?)?$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function extractRecastSegments(
  text: string,
  stripIncomplete = false,
): { mainText: string; recasts: string[] } {
  const recasts: string[] = [];
  let mainText = text
    .replace(RECAST_REGEX, (_match, sentence: string) => {
      const cleaned = sentence.trim();
      if (cleaned.length > 0) {
        recasts.push(cleaned);
      }
      return '';
    })
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (stripIncomplete) {
    mainText = stripIncompleteRecastPrefix(mainText);
  }
  return { mainText, recasts };
}

function renderCleanWordSegments(
  language: LanguageCode,
  plainText: string,
  contextSentence: string,
  keyPrefix: string,
  onWordClick?: (word: string, contextSentence: string) => void,
): ReactNode[] {
  const btnClass =
    'inline cursor-pointer rounded text-start transition-colors hover:text-[var(--accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]';

  if (
    (language === 'zh' || language === 'ja' || language === 'ko') &&
    typeof Intl !== 'undefined' &&
    typeof Intl.Segmenter === 'function'
  ) {
    const segmenter = new Intl.Segmenter(language, { granularity: 'word' });
    const nodes: ReactNode[] = [];
    let idx = 0;
    for (const part of segmenter.segment(plainText)) {
      const seg = part.segment;
      if (seg.trim().length > 0 && part.isWordLike !== false) {
        nodes.push(
          <button
            key={`${keyPrefix}-seg-${idx}`}
            type="button"
            lang={language}
            onClick={() => onWordClick?.(seg.trim(), contextSentence)}
            className={btnClass}
          >
            {seg}
          </button>,
        );
      } else {
        nodes.push(<Fragment key={`${keyPrefix}-txt-${idx}`}>{seg}</Fragment>);
      }
      idx += 1;
    }
    return nodes;
  }

  const parts = plainText.split(/(\s+)/);
  return parts.map((part, idx) => {
    if (!part || /^\s+$/.test(part)) {
      return <Fragment key={`${keyPrefix}-ws-${idx}`}>{part}</Fragment>;
    }
    const match = part.match(LEADING_PUNCT_RE);
    const lead = match?.[1] ?? '';
    const core = match?.[2] ?? part;
    const trail = match?.[3] ?? '';
    if (!core) {
      return <Fragment key={`${keyPrefix}-punct-${idx}`}>{part}</Fragment>;
    }
    return (
      <Fragment key={`${keyPrefix}-word-${idx}`}>
        {lead}
        <button
          type="button"
          lang={language}
          onClick={() => onWordClick?.(core, contextSentence)}
          className={btnClass}
        >
          {core}
        </button>
        {trail}
      </Fragment>
    );
  });
}

type RubyLevel3Item = { kind: 'ruby'; base: string; raw: string } | { kind: 'word'; word: string };

export interface TranscriptPaneProps {
  onWordClick?: (word: string, contextSentence: string) => void;
}

/**
 * 4-level live transcript viewer (`SPEC-UX-01` §4, `TC-15`, `TC-23`, `TC-31`):
 * `0: Hidden`, `1: Original`, `2: With lazy phonetics`, `3: Clickable word lookup`.
 */
export function TranscriptPane({ onWordClick }: TranscriptPaneProps) {
  const sessionState = useSessionStore((s) => s.sessionState);
  const activeMode = useSessionStore((s) => s.activeMode);
  const retellState = useSessionStore((s) => s.retellState);
  const turns = useSessionStore((s) => s.turns);
  const interimUserText = useSessionStore((s) => s.interimUserText);
  const aiDraftText = useSessionStore((s) => s.aiDraftText);
  const transcriptLevel = useSessionStore((s) => s.transcriptLevel);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const canReplayAiTurn = useSessionStore((s) => s.canReplayAiTurn);
  const setTranscriptLevel = useSessionStore((s) => s.setTranscriptLevel);
  const replayLastAiTurn = useSessionStore((s) => s.replayLastAiTurn);
  const replayAiTurnById = useSessionStore((s) => s.replayAiTurnById);
  const translateAiTurn = useSessionStore((s) => s.translateAiTurn);

  const languageRegistry = useAppStore((s) => s.languageRegistry);

  const [phoneticsByKey, setPhoneticsByKey] = useState<Record<string, string>>({});
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [showStoryText, setShowStoryText] = useState(false);
  const [translatingTurnIds, setTranslatingTurnIds] = useState<Record<string, true>>({});
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const phoneticsMode = getLanguagePhoneticsMode(languageRegistry, activeLanguage);
  const phoneticsLangAttr = getPhoneticsLangAttr(languageRegistry, activeLanguage);
  const isRubyAst = isRubyAstLanguage(languageRegistry, activeLanguage);
  const needsLazyPhonetics = phoneticsMode === 'pinyin_lazy' || phoneticsMode === 'hangul_rr';
  const isRetellListenPhase = activeMode === 'retell' && retellState?.phase === 'listen_story';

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

  const levelLabel = (lvl: 0 | 1 | 2 | 3): string => {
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
  const langAttr = activeLanguage;
  const isCjkTight = activeLanguage === 'ja' || activeLanguage === 'zh';

  useEffect(() => {
    if (transcriptLevel === 0) {
      setShowJumpToLatest(false);
      isNearBottomRef.current = true;
      return;
    }
    const el = scrollContainerRef.current;
    if (!el || !isNearBottomRef.current) {
      return;
    }
    el.scrollTop = el.scrollHeight;
  }, [turns.length, interimUserText, aiDraftText, transcriptLevel]);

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

  return (
    <section
      aria-label={t('components.transcriptPane.title')}
      className="flex h-full min-h-0 flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
          {t('components.transcriptPane.title')}
        </h2>

        <div
          className="inline-flex flex-wrap items-center gap-0.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-recessed)] p-0.5"
          role="group"
          aria-label="Transcript"
        >
          {LEVELS.map((lvl) => {
            const active = transcriptLevel === lvl;
            return (
              <button
                key={lvl}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  void setTranscriptLevel(lvl);
                }}
                className={`min-h-10 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] ${
                  active
                    ? 'bg-[var(--accent-solid-bg)] text-white'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                {levelLabel(lvl)}
              </button>
            );
          })}
        </div>
      </div>

      {isDisconnected && turns.length > 0 && (
        <p className="rounded-lg border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-3 py-1.5 text-xs text-[var(--state-waiting)]">
          {t('components.transcriptPane.offlinePreserved')}
        </p>
      )}

      {transcriptLevel === 3 && (
        <p className="text-xs text-[var(--text-secondary)]">
          {t('components.transcriptPane.tapWordHint')}
        </p>
      )}

      {transcriptLevel === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-recessed)] p-6 text-center text-sm text-[var(--text-secondary)]">
          {t('components.transcriptPane.hiddenNotice')}
        </div>
      ) : (
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div
            ref={scrollContainerRef}
            onScroll={handleScroll}
            className="flex flex-1 flex-col gap-3 overflow-y-auto pe-1"
          >
            {turns.length === 0 && !interimUserText && !aiDraftText && (
              <p className="py-8 text-center text-sm text-[var(--text-secondary)]">
                {t('components.transcriptPane.empty')}
              </p>
            )}

            {turns.map((turn) => {
              const isAi = turn.speaker === 'ai';
              const { mainText, recasts } = isAi
                ? extractRecastSegments(turn.text)
                : { mainText: turn.text, recasts: [] as string[] };
              const displayText = recasts.length > 0 ? mainText : turn.text;
              const resolvedPhonetics =
                turn.phonetics ??
                phoneticsByKey[`${activeLanguage}:${turn.id}:${turn.text}`] ??
                undefined;
              const parsedRuby = isRubyAst ? parseJaRuby(displayText) : null;
              const hasInlineRuby =
                parsedRuby !== null && parsedRuby.segments.some((seg) => seg.type === 'ruby');
              const rubyLevel3Items: RubyLevel3Item[] =
                transcriptLevel === 3 && parsedRuby
                  ? parsedRuby.segments.flatMap((seg): RubyLevel3Item[] =>
                      seg.type === 'ruby'
                        ? [{ kind: 'ruby', base: seg.base, raw: `{${seg.base}|${seg.rt}}` }]
                        : segmentSentenceWords(activeLanguage, seg.text).map((word) => ({
                            kind: 'word',
                            word,
                          })),
                    )
                  : [];
              const tokens =
                transcriptLevel === 3 && !parsedRuby
                  ? segmentSentenceWords(activeLanguage, displayText)
                  : [];
              const showReplayBtn = isAi && turn.id === latestAiTurnId && canReplayAiTurn;
              const hasTurnAudio =
                Boolean(turn.audioCacheTurnId) || (turn.id === latestAiTurnId && canReplayAiTurn);
              const isMaskedStory = isAi && isRetellListenPhase && !showStoryText;
              const isTranslating = Boolean(translatingTurnIds[turn.id]);

              const handleTranslateTurn = async () => {
                if (isTranslating) {
                  return;
                }
                setTranslatingTurnIds((prev) => ({ ...prev, [turn.id]: true }));
                try {
                  await translateAiTurn(turn.id);
                } catch {
                  // Translation fallback/error handled without crashing Stage
                } finally {
                  setTranslatingTurnIds((prev) => {
                    const next = { ...prev };
                    delete next[turn.id];
                    return next;
                  });
                }
              };

              return (
                <article
                  key={turn.id}
                  className={`flex max-w-[92%] flex-col gap-1.5 rounded-2xl border p-3 sm:max-w-[85%] ${
                    isAi
                      ? 'self-start rounded-tl-sm border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                      : 'self-end rounded-tr-sm border-[var(--border-subtle)] bg-[var(--tint-brand-bg)]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        isAi ? 'text-[var(--state-ai-speaking)]' : 'text-[var(--accent-text)]'
                      }`}
                    >
                      {isAi
                        ? t('components.transcriptPane.aiSpeaker')
                        : t('components.transcriptPane.userSpeaker')}
                    </span>

                    {isAi && (
                      <div className="flex flex-wrap items-center gap-1">
                        {isRetellListenPhase && (
                          <button
                            type="button"
                            data-testid="retell-toggle-story-btn"
                            onClick={() => setShowStoryText((prev) => !prev)}
                            className="min-h-9 max-sm:min-h-10 inline-flex items-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                          >
                            {showStoryText ? (
                              <>
                                <EyeOff className="h-3 w-3" aria-hidden="true" />
                                <span>Ẩn lời thoại</span>
                              </>
                            ) : (
                              <>
                                <Eye className="h-3 w-3" aria-hidden="true" />
                                <span>Hiện lời thoại</span>
                              </>
                            )}
                          </button>
                        )}

                        {!showReplayBtn && (
                          <button
                            type="button"
                            data-testid={`ai-replay-1x-${turn.id}`}
                            aria-label="Phát lượt AI 1.0x"
                            disabled={sessionState !== 'Ready' || !hasTurnAudio}
                            onClick={() => {
                              if (replayAiTurnById) {
                                void replayAiTurnById(turn.id, 1);
                              } else if (turn.id === latestAiTurnId) {
                                replayLastAiTurn();
                              }
                            }}
                            className="min-h-9 max-sm:min-h-10 inline-flex items-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
                          >
                            <Play className="h-3 w-3" aria-hidden="true" />
                            <span>▶</span>
                          </button>
                        )}

                        <button
                          type="button"
                          data-testid={`ai-replay-slow-${turn.id}`}
                          aria-label="Phát chậm lượt AI 0.85x"
                          disabled={sessionState !== 'Ready' || !hasTurnAudio}
                          onClick={() => {
                            if (replayAiTurnById) {
                              void replayAiTurnById(turn.id, 0.85);
                            } else if (turn.id === latestAiTurnId) {
                              replayLastAiTurn();
                            }
                          }}
                          className="min-h-9 max-sm:min-h-10 inline-flex items-center rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2 py-0.5 tabular-nums text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
                        >
                          0.85x
                        </button>

                        <button
                          type="button"
                          data-testid={`ai-translate-vi-${turn.id}`}
                          aria-label="Dịch lượt AI sang tiếng Việt"
                          disabled={isTranslating}
                          onClick={() => {
                            void handleTranslateTurn();
                          }}
                          className="min-h-9 max-sm:min-h-10 inline-flex items-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
                        >
                          <Languages className="h-3 w-3" aria-hidden="true" />
                          <span>{isTranslating ? 'Đang dịch...' : 'Dịch VI'}</span>
                        </button>

                        {showReplayBtn && (
                          <button
                            type="button"
                            disabled={sessionState !== 'Ready'}
                            onClick={() => replayLastAiTurn()}
                            className="min-h-9 max-sm:min-h-10 inline-flex items-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2 py-0.5 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
                          >
                            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t('components.transcriptPane.replayAiTurn')}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {isMaskedStory ? (
                    <div
                      data-testid={`retell-masked-story-${turn.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--border-control)] bg-[var(--bg-recessed)] px-3 py-2 text-xs text-[var(--text-secondary)]"
                    >
                      <span>Đang luyện nghe đoạn mẫu — ẩn chữ để tập trung nghe trước.</span>
                      <button
                        type="button"
                        onClick={() => setShowStoryText(true)}
                        className="min-h-9 max-sm:min-h-10 inline-flex items-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-0.5 font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Hiện lời thoại</span>
                      </button>
                    </div>
                  ) : transcriptLevel === 3 && (rubyLevel3Items.length > 0 || tokens.length > 0) ? (
                    <div
                      lang={langAttr}
                      className={`flex flex-wrap text-base text-[var(--text-primary)] ${
                        isCjkTight ? 'gap-x-0.5 gap-y-1' : 'gap-1'
                      }`}
                    >
                      {parsedRuby
                        ? rubyLevel3Items.map((item, idx) =>
                            item.kind === 'ruby' ? (
                              <button
                                key={`${turn.id}-ruby-${idx}`}
                                type="button"
                                onClick={() => onWordClick?.(item.base, displayText)}
                                className="rounded px-1 py-0.5 text-start underline decoration-[var(--border-control)] underline-offset-4 hover:bg-[var(--bg-surface)] hover:text-[var(--accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                              >
                                <RubyText text={item.raw} lang={activeLanguage} />
                              </button>
                            ) : (
                              <button
                                key={`${turn.id}-tok-${idx}`}
                                type="button"
                                onClick={() => onWordClick?.(item.word, displayText)}
                                className="rounded px-1 py-0.5 text-start underline decoration-[var(--border-control)] underline-offset-4 hover:bg-[var(--bg-surface)] hover:text-[var(--accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                              >
                                {item.word}
                              </button>
                            ),
                          )
                        : tokens.map((token, idx) => (
                            <button
                              key={`${turn.id}-tok-${idx}`}
                              type="button"
                              onClick={() => onWordClick?.(token, displayText)}
                              className="rounded px-1 py-0.5 text-start underline decoration-[var(--border-control)] underline-offset-4 hover:bg-[var(--bg-surface)] hover:text-[var(--accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                            >
                              {token}
                            </button>
                          ))}
                    </div>
                  ) : onWordClick ? (
                    <p lang={langAttr} className="text-base text-[var(--text-primary)]">
                      {parsedRuby
                        ? parsedRuby.segments.map((seg, idx) =>
                            seg.type === 'ruby' ? (
                              <button
                                key={`${turn.id}-clean-ruby-${idx}`}
                                type="button"
                                lang={langAttr}
                                onClick={() => onWordClick(seg.base, displayText)}
                                className="inline cursor-pointer rounded text-start transition-colors hover:text-[var(--accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                              >
                                <RubyText
                                  text={`{${seg.base}|${seg.rt}}`}
                                  showRuby={transcriptLevel >= 2}
                                />
                              </button>
                            ) : (
                              <Fragment key={`${turn.id}-clean-txt-${idx}`}>
                                {renderCleanWordSegments(
                                  activeLanguage,
                                  seg.text,
                                  displayText,
                                  `${turn.id}-${idx}`,
                                  onWordClick,
                                )}
                              </Fragment>
                            ),
                          )
                        : renderCleanWordSegments(
                            activeLanguage,
                            displayText,
                            displayText,
                            turn.id,
                            onWordClick,
                          )}
                    </p>
                  ) : (
                    <p lang={langAttr} className="text-base text-[var(--text-primary)]">
                      {isRubyAst ? (
                        <RubyText
                          text={displayText}
                          showRuby={transcriptLevel >= 2}
                          lang={activeLanguage}
                        />
                      ) : (
                        displayText
                      )}
                    </p>
                  )}

                  {!isMaskedStory &&
                    recasts.map((recastSentence, recastIdx) => (
                      <div
                        key={`${turn.id}-recast-${recastIdx}`}
                        data-testid={`transcript-recast-${turn.id}`}
                        className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--state-success)]/45 bg-[var(--tint-success-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--state-success)]"
                      >
                        <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Gợi ý nói tự nhiên hơn:</span>
                        <span lang={langAttr} className="font-semibold text-[var(--text-primary)]">
                          {isRubyAst ? (
                            <RubyText
                              text={recastSentence}
                              showRuby={transcriptLevel >= 2}
                              lang={activeLanguage}
                            />
                          ) : (
                            recastSentence
                          )}
                        </span>
                      </div>
                    ))}

                  {!isMaskedStory &&
                    transcriptLevel >= 2 &&
                    resolvedPhonetics &&
                    !hasInlineRuby && (
                      <p lang={phoneticsLangAttr} className="text-xs text-[var(--text-secondary)]">
                        {resolvedPhonetics}
                      </p>
                    )}

                  {!isMaskedStory && isAi && turn.translationVi && (
                    <p
                      data-testid={`transcript-translation-${turn.id}`}
                      className="border-t border-[var(--border-subtle)]/70 pt-1.5 text-xs text-[var(--text-secondary)]"
                    >
                      {turn.translationVi}
                    </p>
                  )}
                </article>
              );
            })}

            {aiDraftText &&
              (() => {
                if (isRetellListenPhase && !showStoryText) {
                  return (
                    <div
                      data-testid="retell-masked-draft"
                      className="flex max-w-[92%] flex-col gap-1.5 self-start rounded-2xl rounded-tl-sm border border-dashed border-[var(--state-ai-speaking)] bg-[var(--tint-ai-bg)] p-3 sm:max-w-[85%]"
                    >
                      <span className="text-xs font-semibold text-[var(--state-ai-speaking)]">
                        {t('components.transcriptPane.aiSpeaker')}
                      </span>
                      <p className="text-xs text-[var(--text-secondary)]">Đang phát đoạn mẫu...</p>
                    </div>
                  );
                }
                const { mainText: draftMain, recasts: draftRecasts } = extractRecastSegments(
                  aiDraftText,
                  true,
                );
                if (!draftMain && draftRecasts.length === 0) {
                  return null;
                }
                return (
                  <div className="flex max-w-[92%] flex-col gap-1 self-start rounded-2xl rounded-tl-sm border border-dashed border-[var(--state-ai-speaking)] bg-[var(--tint-ai-bg)] p-3 sm:max-w-[85%]">
                    <span className="text-xs font-semibold text-[var(--state-ai-speaking)]">
                      {t('components.transcriptPane.aiSpeaker')}
                    </span>
                    {draftMain && (
                      <p lang={langAttr} className="text-sm text-[var(--text-primary)]">
                        {isRubyAst ? (
                          <RubyText
                            text={draftMain}
                            showRuby={transcriptLevel >= 2}
                            lang={activeLanguage}
                          />
                        ) : (
                          draftMain
                        )}
                      </p>
                    )}
                    {draftRecasts.map((recastSentence, idx) => (
                      <div
                        key={`draft-recast-${idx}`}
                        className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--state-success)]/45 bg-[var(--tint-success-bg)] px-2.5 py-1 text-xs font-medium text-[var(--state-success)]"
                      >
                        <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Gợi ý nói tự nhiên hơn:</span>
                        <span lang={langAttr} className="font-semibold text-[var(--text-primary)]">
                          {isRubyAst ? (
                            <RubyText
                              text={recastSentence}
                              showRuby={transcriptLevel >= 2}
                              lang={activeLanguage}
                            />
                          ) : (
                            recastSentence
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })()}

            {interimUserText && (
              <div className="flex max-w-[92%] flex-col gap-1 self-end rounded-2xl rounded-tr-sm border border-dashed border-[var(--border-control)] bg-[var(--bg-recessed)] p-3 sm:max-w-[85%]">
                <span className="text-xs font-semibold text-[var(--accent-text)]">
                  {t('components.transcriptPane.userSpeaker')}
                </span>
                <p lang={langAttr} className="text-sm italic text-[var(--text-secondary)]">
                  {interimUserText}
                </p>
              </div>
            )}
          </div>

          {showJumpToLatest && (
            <button
              type="button"
              onClick={scrollToLatest}
              className="min-h-9 absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] [box-shadow:var(--shadow-card)] hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>↓ Mới nhất</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
