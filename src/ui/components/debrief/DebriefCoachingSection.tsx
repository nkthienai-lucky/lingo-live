import {
  ArrowLeftRight,
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Gauge,
  Info,
  RefreshCw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { stripJaRubyAnnotations } from '../../../core/languages/JaRubyParser';
import { findMistakeByExtractedPattern } from '../../../core/scoring/MistakeBankManager';
import type { MistakeEntry, SessionRecord, TurnRecord } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { getEvaluationTrustLevel } from '../../../state/evaluationHelpers';
import { useSessionStore } from '../../../state/sessionStore';
import { getMistakeCategoryLabel } from '../../utils/mistakeLabels';
import { RubyText } from '../RubyText';
import { DEBRIEF_TOP_MISTAKES, type DebriefRankedMistake } from './useDebriefViewModel';

export interface DebriefCoachingSectionProps {
  session: SessionRecord;
  mistakes: MistakeEntry[];
  isRubyAst: boolean;
  /** Which half to render: the main mistakes above the fold, or the upgrade-ladder accordion. */
  part: 'mistakes' | 'ladder';
  /** Mistakes ranked by Mistake Bank occurrences (`useDebriefViewModel`); first N are "main". */
  rankedMistakes?: ReadonlyArray<DebriefRankedMistake>;
  /** Phone layout: one main mistake in a compact card, the others behind "Xem thêm". */
  compact?: boolean;
  onLaunchRetryDrill: (sentences: string[], mistakeIds: string[]) => void;
}

function speakCoachingSample(text: string, bcp47: string, rate: 1.0 | 0.85, isRubyAst: boolean) {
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

interface CoachingActionClusterProps {
  phrase: string;
  bcp47: string;
  isRubyAst: boolean;
  abTurn: TurnRecord | null;
  abKey: string;
  abPlayingKey: string | null;
  onAbCompare: (abKey: string, userTurn: TurnRecord, upgradedText: string) => Promise<void>;
  isPinned: boolean;
  isPinning: boolean;
  onPin: () => Promise<void>;
  retryTestId: string;
  onRetry: () => void;
  /**
   * Phone layout: replay + retry stay one tap away, slow replay / A/B / pin and `detail` sit behind
   * a "Chi tiết" toggle so the main mistake fits the first screen.
   */
  compact?: boolean;
  /** Extra content shown in the expanded compact panel (e.g. the explanation). */
  detail?: ReactNode;
}

function CoachingActionCluster({
  phrase,
  bcp47,
  isRubyAst,
  abTurn,
  abKey,
  abPlayingKey,
  onAbCompare,
  isPinned,
  isPinning,
  onPin,
  retryTestId,
  onRetry,
  compact = false,
  detail,
}: CoachingActionClusterProps) {
  const isAbPlaying = abPlayingKey === abKey;
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  const hit = compact ? 'min-h-11' : 'min-h-9';

  const playButton = (
    <button
      type="button"
      onClick={() => speakCoachingSample(phrase, bcp47, 1.0, isRubyAst)}
      className={`lingo-press lingo-focusable ${hit} inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface)] ${
        compact ? 'w-full justify-center border border-[var(--border-subtle)]' : ''
      }`}
    >
      <Volume2 className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
      <span>Nghe mẫu</span>
    </button>
  );
  const slowButton = (
    <button
      type="button"
      aria-label="Nghe chậm 0.85x"
      onClick={() => speakCoachingSample(phrase, bcp47, 0.85, isRubyAst)}
      className={`lingo-press lingo-focusable ${hit} inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]`}
    >
      <Gauge className="h-3.5 w-3.5 text-[var(--state-waiting)]" aria-hidden="true" />
      <span>0.85x</span>
    </button>
  );
  const abButton = abTurn ? (
    <button
      type="button"
      data-testid={abKey}
      aria-pressed={isAbPlaying}
      onClick={() => {
        void onAbCompare(abKey, abTurn, phrase);
      }}
      className={`lingo-press lingo-focusable ${hit} inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${
        isAbPlaying
          ? 'bg-[var(--tint-ai-bg)] text-[var(--state-ai-speaking)] ring-1 ring-[var(--state-ai-speaking)]/40'
          : 'text-[var(--state-ai-speaking)] hover:bg-[var(--bg-elevated)]'
      }`}
    >
      <ArrowLeftRight
        className={`h-3.5 w-3.5 ${isAbPlaying ? 'animate-pulse motion-reduce:animate-none' : ''}`}
        aria-hidden="true"
      />
      <span>{isAbPlaying ? 'Đang so sánh...' : 'A/B So sánh'}</span>
    </button>
  ) : null;
  const pinButton = (
    <button
      type="button"
      disabled={isPinned || isPinning}
      onClick={() => {
        void onPin();
      }}
      className={`lingo-press lingo-focusable ${hit} inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:bg-[var(--tint-success-bg)] disabled:text-[var(--state-success)]`}
    >
      {isPinned ? (
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span>{isPinned ? 'Đã ghim' : 'Ghim'}</span>
    </button>
  );
  const retryButton = (
    <button
      type="button"
      data-testid={retryTestId}
      onClick={onRetry}
      className={`lingo-press lingo-focusable ${hit} inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--tint-brand-bg)] px-3 py-1 text-xs font-semibold text-[var(--accent-text)] hover:opacity-90 ${
        compact ? 'w-full' : 'col-span-2 sm:col-span-1'
      }`}
    >
      <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Luyện nói lại câu này</span>
    </button>
  );

  if (compact) {
    return (
      <div className="flex flex-col gap-2">
        <div className="flex items-stretch gap-2">
          {phrase && <div className="flex-1">{playButton}</div>}
          <div className="flex-[1.4]">{retryButton}</div>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={() => setExpanded((prev) => !prev)}
            className="lingo-press lingo-focusable inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[var(--accent-text)]"
          >
            <span>{t('uxDebrief.mistakes.details')}</span>
            <ChevronDown
              aria-hidden="true"
              className={`h-4 w-4 transition-transform duration-150 motion-reduce:transition-none ${
                expanded ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
        {expanded && (
          <div id={panelId} className="flex flex-col gap-2">
            {detail}
            {phrase && (
              <div className="flex flex-wrap items-center gap-1.5">
                {slowButton}
                {abButton}
                {pinButton}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="grid w-full grid-cols-2 gap-1.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-surface)] p-1 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
      {phrase && (
        <>
          <div
            role="group"
            aria-label="Nghe mẫu và tốc độ chậm"
            className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5"
          >
            {playButton}
            <span aria-hidden="true" className="h-4 w-px bg-[var(--border-subtle)]" />
            {slowButton}
          </div>
          {abButton}
          {pinButton}
        </>
      )}
      {retryButton}
    </div>
  );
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
  part,
  rankedMistakes,
  compact = false,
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
  const isAudioEvaluation = getEvaluationTrustLevel(session) === 'audio';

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

  const ladderItemDiff = (item: (typeof upgradeLadder)[number], idx: number) => {
    const normalizedSaid = item.userSaid.trim().toLowerCase();
    const matchedExtracted = normalizedSaid
      ? extractedMistakes.find((em) => em.userUtterance.trim().toLowerCase() === normalizedSaid)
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
    const abTurn = findMatchingUserAudioTurn(sessionTurns, turnAudioBlobsById, item.userSaid);
    const abKey = `ab-upgrade-${idx}`;

    return (
      <li
        key={`${idx}-${item.userSaid.slice(0, 24)}`}
        className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-sm"
      >
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              {t('uxDebrief.ladder.userSaid')}
            </span>
            <p
              lang={session.language}
              className="text-[var(--text-secondary)] line-through decoration-[var(--state-recording)]/60"
            >
              {isRubyAst ? <RubyText text={item.userSaid} /> : item.userSaid}
            </p>
          </div>
          <div className="flex flex-col gap-0.5 rounded-lg border-l-2 border-l-[var(--state-success)] bg-[var(--tint-success-bg)] p-3">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--state-success)]">
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {t('uxDebrief.ladder.plusOne')}
            </span>
            <p lang={session.language} className="font-medium text-[var(--text-primary)]">
              {isRubyAst ? <RubyText text={item.plusOneBand} /> : item.plusOneBand}
            </p>
          </div>
          <details className="group/nat rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1">
            <summary className="lingo-focusable flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-[var(--state-ai-speaking)] [&::-webkit-details-marker]:hidden">
              <span>{t('uxDebrief.ladder.natural', { band: session.targetBand })}</span>
            </summary>
            <p lang={session.language} className="pb-2 text-[var(--text-primary)]">
              {isRubyAst ? <RubyText text={item.naturalTargetBand} /> : item.naturalTargetBand}
            </p>
          </details>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--border-subtle)] pt-2.5">
          <p className="text-xs text-[var(--text-secondary)]">
            <strong className="font-semibold text-[var(--text-primary)]">
              {t('components.debriefScoreCard.whyBetterLabel')}:{' '}
            </strong>
            {item.whyBetterVi}
          </p>

          <CoachingActionCluster
            phrase={upgradePhrase}
            bcp47={bcp47}
            isRubyAst={isRubyAst}
            abTurn={abTurn}
            abKey={abKey}
            abPlayingKey={abPlayingKey}
            onAbCompare={handleAbCompare}
            isPinned={isPinned}
            isPinning={pinningKey === pinKey}
            onPin={() =>
              handlePinCoachingPhrase(
                pinKey,
                upgradePhrase,
                item.meaningVi ?? item.naturalTargetBand,
                item.whyBetterVi,
              )
            }
            retryTestId={`retry-upgrade-${idx}`}
            onRetry={() =>
              onLaunchRetryDrill(
                [item.naturalTargetBand, item.plusOneBand],
                matchingMistake ? [matchingMistake.id] : [],
              )
            }
          />
        </div>
      </li>
    );
  };

  const mistakeItem = (idx: number) => {
    const mistake = extractedMistakes[idx]!;
    const ranked = rankedMistakes?.find((entry) => entry.index === idx);
    const matchedEntry = findMistakeByExtractedPattern(
      mistakes,
      session.language,
      mistake.category,
      mistake.patternSummary,
    );
    const resolvedCount = matchedEntry?.resolvedCount ?? 0;
    const clampedMastery = Math.max(0, Math.min(3, resolvedCount));
    const correctedPhrase = mistake.correctedUtterance.trim();
    const isPinned = correctedPhrase ? pinnedPhraseSet.has(correctedPhrase.toLowerCase()) : false;
    const pinKey = `mistake-${idx}`;
    const abTurn = findMatchingUserAudioTurn(
      sessionTurns,
      turnAudioBlobsById,
      mistake.userUtterance,
    );
    const abKey = `ab-mistake-${idx}`;

    if (compact) {
      return (
        <li
          key={`${mistake.category}-${idx}`}
          data-testid={`debrief-mistake-item-${idx}`}
          className="flex flex-col gap-2 text-sm [&:not(:first-child)]:border-t [&:not(:first-child)]:border-[var(--border-subtle)] [&:not(:first-child)]:pt-3"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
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
            {ranked && ranked.occurrences > 1 && (
              <span className="tabular-nums text-xs font-medium text-[var(--text-secondary)]">
                {t('uxDebrief.mistakes.times', { count: ranked.occurrences })}
              </span>
            )}
          </div>

          <div lang={session.language} className="flex flex-col gap-0.5">
            <del className="text-[var(--state-recording)] decoration-[var(--state-recording)]/70">
              {isRubyAst ? <RubyText text={mistake.userUtterance} /> : mistake.userUtterance}
            </del>
            <span className="flex items-start gap-1.5 font-semibold text-[var(--state-success)]">
              <ArrowRight
                className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]"
                aria-hidden="true"
              />
              <span>
                {isRubyAst ? (
                  <RubyText text={mistake.correctedUtterance} />
                ) : (
                  mistake.correctedUtterance
                )}
              </span>
            </span>
          </div>

          <CoachingActionCluster
            compact
            detail={
              <>
                <p className="text-xs text-[var(--text-secondary)]">{mistake.explanationVi}</p>
                <span
                  data-testid={`debrief-mistake-progress-${idx}`}
                  className="tabular-nums text-xs font-medium text-[var(--text-secondary)]"
                >
                  {t('uxDebrief.mistakes.fixedProgress', { resolved: resolvedCount })}
                </span>
              </>
            }
            phrase={correctedPhrase}
            bcp47={bcp47}
            isRubyAst={isRubyAst}
            abTurn={abTurn}
            abKey={abKey}
            abPlayingKey={abPlayingKey}
            onAbCompare={handleAbCompare}
            isPinned={isPinned}
            isPinning={pinningKey === pinKey}
            onPin={() =>
              handlePinCoachingPhrase(
                pinKey,
                correctedPhrase,
                mistake.explanationVi || mistake.patternSummary,
                mistake.patternSummary,
              )
            }
            retryTestId={`retry-mistake-${idx}`}
            onRetry={() =>
              onLaunchRetryDrill(
                [mistake.correctedUtterance],
                matchedEntry ? [matchedEntry.id] : [],
              )
            }
          />
        </li>
      );
    }

    return (
      <li
        key={`${mistake.category}-${idx}`}
        data-testid={`debrief-mistake-item-${idx}`}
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
            {ranked && ranked.occurrences > 1 && (
              <span className="tabular-nums text-xs font-medium text-[var(--text-secondary)]">
                {t('uxDebrief.mistakes.times', { count: ranked.occurrences })}
              </span>
            )}
            <div className="flex items-center gap-1" aria-hidden="true">
              {[0, 1, 2].map((seg) => (
                <span
                  key={seg}
                  className={`h-1.5 w-4 rounded-full transition-colors duration-300 motion-reduce:transition-none ${
                    seg < clampedMastery ? 'bg-[var(--state-success)]' : 'bg-[var(--bg-recessed)]'
                  }`}
                />
              ))}
            </div>
            <span
              data-testid={`debrief-mistake-progress-${idx}`}
              className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 tabular-nums text-xs font-medium text-[var(--text-secondary)]"
            >
              {t('uxDebrief.mistakes.fixedProgress', { resolved: resolvedCount })}
            </span>
          </div>
        </div>

        <div
          lang={session.language}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
        >
          <del className="text-[var(--state-recording)] decoration-[var(--state-recording)]/70">
            {isRubyAst ? <RubyText text={mistake.userUtterance} /> : mistake.userUtterance}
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
          <p className="text-xs text-[var(--text-secondary)]">{mistake.explanationVi}</p>
          <CoachingActionCluster
            phrase={correctedPhrase}
            bcp47={bcp47}
            isRubyAst={isRubyAst}
            abTurn={abTurn}
            abKey={abKey}
            abPlayingKey={abPlayingKey}
            onAbCompare={handleAbCompare}
            isPinned={isPinned}
            isPinning={pinningKey === pinKey}
            onPin={() =>
              handlePinCoachingPhrase(
                pinKey,
                correctedPhrase,
                mistake.explanationVi || mistake.patternSummary,
                mistake.patternSummary,
              )
            }
            retryTestId={`retry-mistake-${idx}`}
            onRetry={() =>
              onLaunchRetryDrill(
                [mistake.correctedUtterance],
                matchedEntry ? [matchedEntry.id] : [],
              )
            }
          />
        </div>
      </li>
    );
  };

  if (part === 'ladder') {
    return (
      <details
        data-testid="debrief-ladder-accordion"
        className="group rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-1 [box-shadow:var(--shadow-card)]"
      >
        <summary className="lingo-focusable flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-base font-semibold text-[var(--text-primary)] [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            {t('uxDebrief.ladder.title', { count: upgradeLadder.length })}
          </span>
          <ChevronDown
            aria-hidden="true"
            className="h-4 w-4 shrink-0 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
          />
        </summary>
        <div className="flex flex-col gap-3 pb-4">
          {upgradeLadder.length === 0 && !isAudioEvaluation ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-sm text-[var(--text-secondary)]">
              <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('debriefTrust.noUpgradeData')}</span>
            </div>
          ) : upgradeLadder.length === 0 ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--tint-success-bg)] p-3.5 text-sm text-[var(--state-success)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('components.debriefScoreCard.noUpgradeLadder')}</span>
            </div>
          ) : (
            <ul className="flex flex-col gap-3">{upgradeLadder.map(ladderItemDiff)}</ul>
          )}
        </div>
      </details>
    );
  }

  const order = rankedMistakes
    ? rankedMistakes.map((entry) => entry.index).filter((idx) => idx < extractedMistakes.length)
    : extractedMistakes.map((_, idx) => idx);
  const topCount = compact ? 1 : DEBRIEF_TOP_MISTAKES;
  const topOrder = order.slice(0, topCount);
  const moreOrder = order.slice(topCount);

  return (
    <section
      data-testid="debrief-mistakes-section"
      aria-labelledby="debrief-top-mistakes-title"
      className={`flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] [box-shadow:var(--shadow-card)] ${
        compact ? 'gap-2 p-3' : 'gap-3 p-4 sm:p-5'
      }`}
    >
      <div className="flex items-center gap-2">
        <BookOpen className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
        <h2
          id="debrief-top-mistakes-title"
          className="text-base font-semibold text-[var(--text-primary)]"
        >
          {t('uxDebrief.mistakes.title')}
        </h2>
      </div>
      {extractedMistakes.length === 0 && !isAudioEvaluation ? (
        <div
          data-testid="debrief-mistakes-no-data"
          className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-sm text-[var(--text-secondary)]"
        >
          <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('debriefTrust.noMistakesData')}</span>
        </div>
      ) : extractedMistakes.length === 0 ? (
        <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--tint-success-bg)] p-3.5 text-sm text-[var(--state-success)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('components.debriefScoreCard.noExtractedMistakes')}</span>
        </div>
      ) : (
        <>
          <p
            className={`text-xs font-medium text-[var(--state-success)] ${compact ? 'sr-only' : ''}`}
          >
            {t('components.debriefScoreCard.extractedMistakesNote')}
          </p>
          <ul
            data-testid="debrief-top-mistakes"
            className={`flex flex-col ${compact ? 'gap-2' : 'gap-3'}`}
          >
            {topOrder.map(mistakeItem)}
          </ul>
          {moreOrder.length > 0 && (
            <details data-testid="debrief-more-mistakes" className="group">
              <summary className="lingo-focusable flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-[var(--accent-text)] [&::-webkit-details-marker]:hidden">
                <span>{t('uxDebrief.mistakes.more', { count: moreOrder.length })}</span>
                <ChevronDown
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
                />
              </summary>
              <ul className="flex flex-col gap-3 pt-2">{moreOrder.map(mistakeItem)}</ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
