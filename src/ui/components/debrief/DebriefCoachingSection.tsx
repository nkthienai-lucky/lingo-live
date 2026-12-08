import {
  ArrowLeftRight,
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  Gauge,
  RefreshCw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { stripJaRubyAnnotations } from '../../../core/languages/JaRubyParser';
import { findMistakeByExtractedPattern } from '../../../core/scoring/MistakeBankManager';
import type { MistakeEntry, SessionRecord, TurnRecord } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { getMistakeCategoryLabel } from '../../utils/mistakeLabels';
import { RubyText } from '../RubyText';

export interface DebriefCoachingSectionProps {
  session: SessionRecord;
  mistakes: MistakeEntry[];
  isRubyAst: boolean;
  onLaunchRetryDrill: (sentences: string[], mistakeIds: string[]) => void;
}

function speakCoachingSample(text: string, bcp47: string, rate: 1.0 | 0.9, isRubyAst: boolean) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !window.speechSynthesis) {
    return;
  }
  const UtteranceCtor = window.SpeechSynthesisUtterance ?? globalThis.SpeechSynthesisUtterance;
  if (typeof UtteranceCtor !== 'function') {
    return;
  }
  const cleanText = isRubyAst ? stripJaRubyAnnotations(text) : text;
  if (!cleanText.trim()) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new UtteranceCtor(cleanText);
    utterance.lang = bcp47;
    utterance.rate = rate;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Gracefully ignore speechSynthesis failures on unsupported environments.
  }
}

function findMatchingUserAudioTurn(
  turns: ReadonlyArray<TurnRecord>,
  turnAudioBlobsById: Record<string, { blob: Blob }>,
  utteranceText: string,
): TurnRecord | null {
  const audioTurns = turns.filter(
    (turn) =>
      turn.speaker === 'user' && (turn.hasAudioClip || Boolean(turnAudioBlobsById[turn.id])),
  );
  if (audioTurns.length === 0) {
    return null;
  }
  const normalizedTarget = utteranceText.trim().toLowerCase();
  if (normalizedTarget) {
    const exactOrSub = audioTurns.find((turn) => {
      const normTurn = turn.text.trim().toLowerCase();
      return (
        normTurn === normalizedTarget ||
        (normTurn.length > 0 &&
          (normTurn.includes(normalizedTarget) || normalizedTarget.includes(normTurn)))
      );
    });
    if (exactOrSub) {
      return exactOrSub;
    }
  }
  return audioTurns[audioTurns.length - 1] ?? null;
}

/**
 * Post-session Coaching Section:
 * 1) 3-step Upgrade Ladder cards with TTS (`1.0x`/`0.9x`), Pin, A/B Comparison, and Retry Drill CTAs
 * 2) Extracted Mistakes strikethrough/diff cards with 3-segment mastery meter, TTS, Pin, A/B, & Retry Drill CTAs
 */
export function DebriefCoachingSection({
  session,
  mistakes,
  isRubyAst,
  onLaunchRetryDrill,
}: DebriefCoachingSectionProps) {
  const adapters = useAppStore((s) => s.adapters);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const phrasebook = useAppStore((s) => s.phrasebook);
  const pinPhrase = useAppStore((s) => s.pinPhrase);
  const turnAudioBlobsById = useSessionStore((s) => s.turnAudioBlobsById);
  const storeTurns = useSessionStore((s) => s.turns);

  const [pinningKey, setPinningKey] = useState<string | null>(null);
  const [abPlayingKey, setAbPlayingKey] = useState<string | null>(null);
  const activeAbAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeAbUrlRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);
  const abSeqRef = useRef(0);

  const stopActiveAbAudio = () => {
    if (activeAbAudioRef.current) {
      activeAbAudioRef.current.onended = null;
      activeAbAudioRef.current.onerror = null;
      activeAbAudioRef.current.pause();
      activeAbAudioRef.current = null;
    }
    if (activeAbUrlRef.current && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(activeAbUrlRef.current);
      activeAbUrlRef.current = null;
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abSeqRef.current += 1;
      stopActiveAbAudio();
    };
  }, []);

  const pinnedPhraseSet = useMemo(() => {
    const set = new Set<string>();
    for (const p of phrasebook) {
      if (p.deletedAt == null && p.language === session.language) {
        set.add(p.phrase.trim().toLowerCase());
      }
    }
    return set;
  }, [phrasebook, session.language]);

  if (session.mode === 'interpret') {
    return null;
  }

  const bcp47 = languageRegistry.getProfile(session.language)?.bcp47 ?? session.language;
  const sessionTurns = session.turns.length > 0 ? session.turns : storeTurns;
  const evaluation = session.evaluation;
  const upgradeLadder = evaluation?.upgradeLadder ?? [];
  const extractedMistakes = evaluation?.extractedMistakes ?? [];

  const handlePinCoachingPhrase = async (
    key: string,
    phrase: string,
    meaningVi: string,
    contextNote: string,
  ) => {
    if (!phrase.trim() || pinningKey === key) {
      return;
    }
    setPinningKey(key);
    try {
      await pinPhrase({
        language: session.language,
        phrase: phrase.trim(),
        meaningVi: meaningVi.trim() || phrase.trim(),
        contextNote,
      });
    } catch {
      // Non-blocking error; phrasebook state stays consistent.
    } finally {
      setPinningKey((curr) => (curr === key ? null : curr));
    }
  };

  const handleAbCompare = async (abKey: string, userTurn: TurnRecord, upgradedText: string) => {
    abSeqRef.current += 1;
    const reqSeq = abSeqRef.current;

    if (abPlayingKey === abKey) {
      stopActiveAbAudio();
      setAbPlayingKey(null);
      return;
    }

    stopActiveAbAudio();

    let blob: Blob | null = turnAudioBlobsById[userTurn.id]?.blob ?? null;
    if (!blob && adapters?.localDb) {
      try {
        const primary = await adapters.localDb.getAudioBlob(`${session.id}:${userTurn.id}`);
        const record = primary ?? (await adapters.localDb.getAudioBlob(userTurn.id));
        blob = record?.blob ?? null;
      } catch {
        blob = null;
      }
    }
    if (!isMountedRef.current || reqSeq !== abSeqRef.current) {
      return;
    }
    if (!blob || typeof URL.createObjectURL !== 'function' || typeof Audio !== 'function') {
      speakCoachingSample(upgradedText, bcp47, 1.0, isRubyAst);
      return;
    }
    const objectUrl = URL.createObjectURL(blob);
    activeAbUrlRef.current = objectUrl;
    const audio = new Audio(objectUrl);
    activeAbAudioRef.current = audio;
    setAbPlayingKey(abKey);
    const finishAb = (playUpgrade: boolean) => {
      if (activeAbAudioRef.current !== audio || reqSeq !== abSeqRef.current) {
        return;
      }
      stopActiveAbAudio();
      if (!isMountedRef.current) {
        return;
      }
      setAbPlayingKey((curr) => (curr === abKey ? null : curr));
      if (playUpgrade) {
        speakCoachingSample(upgradedText, bcp47, 1.0, isRubyAst);
      }
    };
    audio.onended = () => finishAb(true);
    audio.onerror = () => finishAb(true);
    try {
      await audio.play();
    } catch {
      finishAb(true);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            {t('components.debriefScoreCard.upgradeLadderTitle')}
          </h3>
        </div>
        {upgradeLadder.length === 0 ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--tint-success-bg)] p-3.5 text-sm text-[var(--state-success)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('components.debriefScoreCard.noUpgradeLadder')}</span>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {upgradeLadder.map((item, idx) => {
              const normalizedSaid = item.userSaid.trim().toLowerCase();
              const matchedExtracted = normalizedSaid
                ? extractedMistakes.find(
                    (em) => em.userUtterance.trim().toLowerCase() === normalizedSaid,
                  )
                : undefined;
              const matchingMistake =
                (matchedExtracted
                  ? findMistakeByExtractedPattern(
                      mistakes,
                      session.language,
                      matchedExtracted.category,
                      matchedExtracted.patternSummary,
                    )
                  : undefined) ??
                (normalizedSaid
                  ? mistakes.find(
                      (m) =>
                        m.deletedAt == null &&
                        m.status === 'open' &&
                        m.language === session.language &&
                        m.userUtterance.trim().toLowerCase() === normalizedSaid,
                    )
                  : undefined);
              const upgradePhrase = (item.plusOneBand || item.naturalTargetBand).trim();
              const isPinned = pinnedPhraseSet.has(upgradePhrase.toLowerCase());
              const pinKey = `upgrade-${idx}`;
              const abTurn = findMatchingUserAudioTurn(
                sessionTurns,
                turnAudioBlobsById,
                item.userSaid,
              );
              const abKey = `ab-upgrade-${idx}`;
              return (
                <li
                  key={`${idx}-${item.userSaid.slice(0, 24)}`}
                  className="lingo-card-hover flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-sm"
                >
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                    <div className="flex flex-col gap-1 rounded-lg border border-[var(--border-subtle)] border-l-2 border-l-[var(--border-control)] bg-[var(--bg-surface)] p-3">
                      <span className="text-xs font-semibold text-[var(--text-secondary)]">
                        1. {t('components.debriefScoreCard.userSaidLabel')}
                      </span>
                      <p lang={session.language} className="text-[var(--text-primary)]">
                        {isRubyAst ? <RubyText text={item.userSaid} /> : item.userSaid}
                      </p>
                    </div>

                    <div className="flex flex-col gap-1 rounded-lg border border-[var(--border-subtle)] border-l-2 border-l-[var(--state-ai-speaking)] bg-[var(--tint-ai-bg)] p-3">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--state-ai-speaking)]">
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        2.{' '}
                        {t('components.debriefScoreCard.naturalTargetLabel', {
                          band: session.targetBand,
                        })}
                      </span>
                      <p lang={session.language} className="text-[var(--text-primary)]">
                        {isRubyAst ? (
                          <RubyText text={item.naturalTargetBand} />
                        ) : (
                          item.naturalTargetBand
                        )}
                      </p>
                    </div>

                    <div className="flex flex-col gap-1 rounded-lg border border-[var(--border-subtle)] border-l-2 border-l-[var(--state-success)] bg-[var(--tint-success-bg)] p-3">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--state-success)]">
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        3. {t('components.debriefScoreCard.plusOneBandLabel')}
                      </span>
                      <p lang={session.language} className="font-medium text-[var(--text-primary)]">
                        {isRubyAst ? <RubyText text={item.plusOneBand} /> : item.plusOneBand}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--border-subtle)] pt-2.5">
                    <p className="text-xs text-[var(--text-secondary)]">
                      <strong className="font-semibold text-[var(--text-primary)]">
                        {t('components.debriefScoreCard.whyBetterLabel')}:{' '}
                      </strong>
                      {item.whyBetterVi}
                    </p>

                    <div className="flex flex-wrap items-center gap-2">
                      {upgradePhrase && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              speakCoachingSample(upgradePhrase, bcp47, 1.0, isRubyAst)
                            }
                            className="lingo-press lingo-focusable min-h-10 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]"
                          >
                            <Volume2
                              className="h-3.5 w-3.5 text-[var(--accent-text)]"
                              aria-hidden="true"
                            />
                            <span>Nghe mẫu</span>
                          </button>

                          <button
                            type="button"
                            aria-label="Nghe chậm 0.9x"
                            onClick={() =>
                              speakCoachingSample(upgradePhrase, bcp47, 0.9, isRubyAst)
                            }
                            className="lingo-press lingo-focusable min-h-10 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          >
                            <Gauge
                              className="h-3.5 w-3.5 text-[var(--state-waiting)]"
                              aria-hidden="true"
                            />
                            <span>0.9x</span>
                          </button>

                          {abTurn && (
                            <button
                              type="button"
                              data-testid={abKey}
                              aria-pressed={abPlayingKey === abKey}
                              onClick={() => {
                                void handleAbCompare(abKey, abTurn, upgradePhrase);
                              }}
                              className={`lingo-press lingo-focusable min-h-10 inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium ${
                                abPlayingKey === abKey
                                  ? 'border-[var(--state-ai-speaking)] bg-[var(--tint-ai-bg)] text-[var(--state-ai-speaking)]'
                                  : 'border-[var(--border-control)] bg-[var(--bg-surface)] text-[var(--state-ai-speaking)] hover:bg-[var(--bg-canvas)]'
                              }`}
                            >
                              <ArrowLeftRight
                                className={`h-3.5 w-3.5 ${
                                  abPlayingKey === abKey
                                    ? 'animate-pulse motion-reduce:animate-none'
                                    : ''
                                }`}
                                aria-hidden="true"
                              />
                              <span>
                                {abPlayingKey === abKey ? 'Đang so sánh...' : 'A/B So sánh'}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isPinned || pinningKey === pinKey}
                            onClick={() => {
                              void handlePinCoachingPhrase(
                                pinKey,
                                upgradePhrase,
                                item.meaningVi ?? item.naturalTargetBand,
                                item.whyBetterVi,
                              );
                            }}
                            className="lingo-press lingo-focusable min-h-10 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] disabled:border-[var(--state-success)] disabled:bg-[var(--tint-success-bg)] disabled:text-[var(--state-success)]"
                          >
                            {isPinned ? (
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>{isPinned ? 'Đã ghim' : 'Ghim'}</span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        data-testid={`retry-upgrade-${idx}`}
                        onClick={() =>
                          onLaunchRetryDrill(
                            [item.naturalTargetBand, item.plusOneBand],
                            matchingMistake ? [matchingMistake.id] : [],
                          )
                        }
                        className="lingo-press lingo-focusable min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-canvas)]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Luyện nói lại câu này</span>
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            {t('components.debriefScoreCard.extractedMistakesTitle')}
          </h3>
        </div>
        {extractedMistakes.length === 0 ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--tint-success-bg)] p-3.5 text-sm text-[var(--state-success)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('components.debriefScoreCard.noExtractedMistakes')}</span>
          </div>
        ) : (
          <>
            <p className="text-xs font-medium text-[var(--state-success)]">
              {t('components.debriefScoreCard.extractedMistakesNote')}
            </p>
            <ul className="flex flex-col gap-3">
              {extractedMistakes.map((mistake, idx) => {
                const matchedEntry = findMistakeByExtractedPattern(
                  mistakes,
                  session.language,
                  mistake.category,
                  mistake.patternSummary,
                );
                const resolvedCount = matchedEntry?.resolvedCount ?? 0;
                const clampedMastery = Math.max(0, Math.min(3, resolvedCount));
                const correctedPhrase = mistake.correctedUtterance.trim();
                const isPinned = correctedPhrase
                  ? pinnedPhraseSet.has(correctedPhrase.toLowerCase())
                  : false;
                const pinKey = `mistake-${idx}`;
                const abTurn = findMatchingUserAudioTurn(
                  sessionTurns,
                  turnAudioBlobsById,
                  mistake.userUtterance,
                );
                const abKey = `ab-mistake-${idx}`;

                return (
                  <li
                    key={`${mistake.category}-${idx}`}
                    className="lingo-card-hover flex flex-col gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-[var(--tint-wait-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--state-waiting)]">
                          {getMistakeCategoryLabel(mistake.category)}
                        </span>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {isRubyAst ? (
                            <RubyText text={mistake.patternSummary} lang={session.language} />
                          ) : (
                            mistake.patternSummary
                          )}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1" aria-hidden="true">
                          {[0, 1, 2].map((seg) => (
                            <span
                              key={seg}
                              className={`h-1.5 w-4 rounded-full transition-colors duration-300 motion-reduce:transition-none ${
                                seg < clampedMastery
                                  ? 'bg-[var(--state-success)]'
                                  : 'bg-[var(--bg-recessed)]'
                              }`}
                            />
                          ))}
                        </div>
                        <span
                          data-testid={`debrief-mistake-progress-${idx}`}
                          className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 tabular-nums text-xs font-medium text-[var(--text-secondary)]"
                        >
                          Đã sửa {resolvedCount}/3 lần
                        </span>
                      </div>
                    </div>

                    <div
                      lang={session.language}
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                    >
                      <del className="text-[var(--state-recording)] decoration-[var(--state-recording)]/70">
                        {isRubyAst ? (
                          <RubyText text={mistake.userUtterance} />
                        ) : (
                          mistake.userUtterance
                        )}
                      </del>
                      <ArrowRight
                        className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]"
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-[var(--state-success)]">
                        {isRubyAst ? (
                          <RubyText text={mistake.correctedUtterance} />
                        ) : (
                          mistake.correctedUtterance
                        )}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <p className="text-xs text-[var(--text-secondary)]">
                        {mistake.explanationVi}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        {correctedPhrase && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                speakCoachingSample(correctedPhrase, bcp47, 1.0, isRubyAst)
                              }
                              className="lingo-press lingo-focusable min-h-10 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]"
                            >
                              <Volume2
                                className="h-3.5 w-3.5 text-[var(--accent-text)]"
                                aria-hidden="true"
                              />
                              <span>Nghe mẫu</span>
                            </button>

                            <button
                              type="button"
                              aria-label="Nghe chậm 0.9x"
                              onClick={() =>
                                speakCoachingSample(correctedPhrase, bcp47, 0.9, isRubyAst)
                              }
                              className="lingo-press lingo-focusable min-h-10 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            >
                              <Gauge
                                className="h-3.5 w-3.5 text-[var(--state-waiting)]"
                                aria-hidden="true"
                              />
                              <span>0.9x</span>
                            </button>

                            {abTurn && (
                              <button
                                type="button"
                                data-testid={abKey}
                                aria-pressed={abPlayingKey === abKey}
                                onClick={() => {
                                  void handleAbCompare(abKey, abTurn, correctedPhrase);
                                }}
                                className={`lingo-press lingo-focusable min-h-10 inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium ${
                                  abPlayingKey === abKey
                                    ? 'border-[var(--state-ai-speaking)] bg-[var(--tint-ai-bg)] text-[var(--state-ai-speaking)]'
                                    : 'border-[var(--border-control)] bg-[var(--bg-surface)] text-[var(--state-ai-speaking)] hover:bg-[var(--bg-canvas)]'
                                }`}
                              >
                                <ArrowLeftRight
                                  className={`h-3.5 w-3.5 ${
                                    abPlayingKey === abKey
                                      ? 'animate-pulse motion-reduce:animate-none'
                                      : ''
                                  }`}
                                  aria-hidden="true"
                                />
                                <span>
                                  {abPlayingKey === abKey ? 'Đang so sánh...' : 'A/B So sánh'}
                                </span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isPinned || pinningKey === pinKey}
                              onClick={() => {
                                void handlePinCoachingPhrase(
                                  pinKey,
                                  correctedPhrase,
                                  mistake.explanationVi || mistake.patternSummary,
                                  mistake.patternSummary,
                                );
                              }}
                              className="lingo-press lingo-focusable min-h-10 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] disabled:border-[var(--state-success)] disabled:bg-[var(--tint-success-bg)] disabled:text-[var(--state-success)]"
                            >
                              {isPinned ? (
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              <span>{isPinned ? 'Đã ghim' : 'Ghim'}</span>
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          data-testid={`retry-mistake-${idx}`}
                          onClick={() =>
                            onLaunchRetryDrill(
                              [mistake.correctedUtterance],
                              matchedEntry ? [matchedEntry.id] : [],
                            )
                          }
                          className="lingo-press lingo-focusable min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-canvas)]"
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Luyện nói lại câu này</span>
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
