import { Volume2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { segmentSentenceWords } from '../../core/gemini/WordLookup';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';

const LEVELS: ReadonlyArray<0 | 1 | 2 | 3> = [0, 1, 2, 3];

export interface TranscriptPaneProps {
  onWordClick?: (word: string, contextSentence: string) => void;
}

/**
 * 4-level live transcript viewer (`SPEC-UX-01` §4, `TC-15`, `TC-23`, `TC-31`):
 * `0: Hidden`, `1: Original`, `2: With lazy phonetics`, `3: Clickable word lookup`.
 */
export function TranscriptPane({ onWordClick }: TranscriptPaneProps) {
  const sessionState = useSessionStore((s) => s.sessionState);
  const turns = useSessionStore((s) => s.turns);
  const interimUserText = useSessionStore((s) => s.interimUserText);
  const aiDraftText = useSessionStore((s) => s.aiDraftText);
  const transcriptLevel = useSessionStore((s) => s.transcriptLevel);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const canReplayAiTurn = useSessionStore((s) => s.canReplayAiTurn);
  const setTranscriptLevel = useSessionStore((s) => s.setTranscriptLevel);
  const replayLastAiTurn = useSessionStore((s) => s.replayLastAiTurn);

  const languageRegistry = useAppStore((s) => s.languageRegistry);

  const [zhPhoneticsByKey, setZhPhoneticsByKey] = useState<Record<string, string>>({});

  useEffect(() => {
    if (activeLanguage !== 'zh' || turns.length === 0) {
      setZhPhoneticsByKey((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return;
    }
    const activeKeys = new Set(turns.map((turn) => `${turn.id}:${turn.text}`));
    setZhPhoneticsByKey((prev) => {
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
  }, [activeLanguage, turns]);

  useEffect(() => {
    if (activeLanguage !== 'zh' || transcriptLevel < 2) {
      return;
    }

    const pendingTurns = turns.filter((turn) => {
      if (turn.phonetics || !turn.text.trim()) {
        return false;
      }
      const cacheKey = `${turn.id}:${turn.text}`;
      return !zhPhoneticsByKey[cacheKey];
    });

    if (pendingTurns.length === 0) {
      return;
    }

    let cancelled = false;
    for (const turn of pendingTurns) {
      const cacheKey = `${turn.id}:${turn.text}`;
      void languageRegistry
        .getPhonetics('zh', turn.text)
        .then((phonetics) => {
          if (cancelled || !phonetics) {
            return;
          }
          setZhPhoneticsByKey((prev) =>
            prev[cacheKey] === phonetics ? prev : { ...prev, [cacheKey]: phonetics },
          );
        })
        .catch(() => undefined);
    }

    return () => {
      cancelled = true;
    };
  }, [activeLanguage, transcriptLevel, turns, languageRegistry, zhPhoneticsByKey]);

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
  const langAttr = activeLanguage === 'zh' ? 'zh' : activeLanguage;

  return (
    <section
      aria-label={t('components.transcriptPane.title')}
      className="flex h-full flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
          {t('components.transcriptPane.title')}
        </h2>

        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Transcript">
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
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] ${
                  active
                    ? 'border-[var(--state-ai-speaking)] bg-[var(--bg-elevated)] text-[var(--state-ai-speaking)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {levelLabel(lvl)}
              </button>
            );
          })}
        </div>
      </div>

      {isDisconnected && turns.length > 0 && (
        <p className="rounded-lg border border-[var(--state-waiting)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--state-waiting)]">
          {t('components.transcriptPane.offlinePreserved')}
        </p>
      )}

      {transcriptLevel === 3 && (
        <p className="text-xs text-[var(--text-secondary)]">
          {t('components.transcriptPane.tapWordHint')}
        </p>
      )}

      {transcriptLevel === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-6 text-center text-sm text-[var(--text-secondary)] opacity-75">
          {t('components.transcriptPane.hiddenNotice')}
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto pr-1">
          {turns.length === 0 && !interimUserText && !aiDraftText && (
            <p className="py-8 text-center text-sm text-[var(--text-secondary)]">
              {t('components.transcriptPane.empty')}
            </p>
          )}

          {turns.map((turn) => {
            const isAi = turn.speaker === 'ai';
            const resolvedPhonetics =
              turn.phonetics ?? zhPhoneticsByKey[`${turn.id}:${turn.text}`] ?? undefined;
            const tokens =
              transcriptLevel === 3 ? segmentSentenceWords(activeLanguage, turn.text) : [];
            const showReplayBtn = isAi && turn.id === latestAiTurnId && canReplayAiTurn;

            return (
              <article
                key={turn.id}
                className={`flex flex-col gap-1.5 rounded-xl border p-3 ${
                  isAi
                    ? 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-xs font-semibold ${
                      isAi ? 'text-[var(--state-ai-speaking)]' : 'text-[var(--state-success)]'
                    }`}
                  >
                    {isAi
                      ? t('components.transcriptPane.aiSpeaker')
                      : t('components.transcriptPane.userSpeaker')}
                  </span>

                  {showReplayBtn && (
                    <button
                      type="button"
                      disabled={sessionState !== 'Ready'}
                      onClick={() => replayLastAiTurn()}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--state-ai-speaking)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:opacity-50"
                    >
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('components.transcriptPane.replayAiTurn')}</span>
                    </button>
                  )}
                </div>

                {transcriptLevel === 3 && tokens.length > 0 ? (
                  <div
                    lang={langAttr}
                    className="flex flex-wrap gap-1 text-base text-[var(--text-primary)]"
                  >
                    {tokens.map((token, idx) => (
                      <button
                        key={`${turn.id}-tok-${idx}`}
                        type="button"
                        onClick={() => onWordClick?.(token, turn.text)}
                        className="rounded px-1 py-0.5 text-left underline decoration-[var(--border-subtle)] underline-offset-4 hover:bg-[var(--bg-surface)] hover:text-[var(--state-ai-speaking)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                      >
                        {token}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p lang={langAttr} className="text-base text-[var(--text-primary)]">
                    {turn.text}
                  </p>
                )}

                {transcriptLevel >= 2 && resolvedPhonetics && (
                  <p
                    lang={activeLanguage === 'zh' ? 'zh' : undefined}
                    className="text-xs text-[var(--text-secondary)]"
                  >
                    {resolvedPhonetics}
                  </p>
                )}
              </article>
            );
          })}

          {aiDraftText && (
            <div className="flex flex-col gap-1 rounded-xl border border-dashed border-[var(--state-ai-speaking)] bg-[var(--bg-elevated)] p-3">
              <span className="text-xs font-semibold text-[var(--state-ai-speaking)]">
                {t('components.transcriptPane.aiSpeaker')}
              </span>
              <p lang={langAttr} className="text-sm text-[var(--text-primary)]">
                {aiDraftText}
              </p>
            </div>
          )}

          {interimUserText && (
            <div className="flex flex-col gap-1 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <span className="text-xs font-semibold text-[var(--state-success)]">
                {t('components.transcriptPane.userSpeaker')}
              </span>
              <p lang={langAttr} className="text-sm italic text-[var(--text-secondary)]">
                {interimUserText}
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
