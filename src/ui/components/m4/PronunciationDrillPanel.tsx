import { CheckCircle2, Gauge, Play, RotateCcw, SkipForward, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { isRubyAstLanguage } from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';

function phaseLabel(phase: 'model_audio' | 'user_speak' | 'ai_feedback' | 'done'): string {
  switch (phase) {
    case 'model_audio':
      return 'Đang nghe câu mẫu';
    case 'user_speak':
      return 'Nhấn giữ nút Mic để đọc theo';
    case 'ai_feedback':
      return 'AI đang nhận xét trọng tâm';
    case 'done':
      return 'Đã hoàn thành lượt luyện';
  }
}

/**
 * Lazy-loaded Stage panel for `pronunciation` drill & `Retry Drill` (`SPEC-P4-M4` §4.1–§4.2):
 * shows sentence progress, attempts, pass badge, 1.0x/0.85x model playback,
 * Retry / Next controls, quick sentence pills, and self-pass toggle.
 */
export function PronunciationDrillPanel() {
  const sessionState = useSessionStore((s) => s.sessionState);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const pronunciationState = useSessionStore((s) => s.pronunciationState);
  const turnAudioBlobsById = useSessionStore((s) => s.turnAudioBlobsById);
  const activeSessionRecord = useSessionStore((s) => s.activeSessionRecord);
  const playPronunciationModel = useSessionStore((s) => s.playPronunciationModel);
  const retryCurrentPronunciationSentence = useSessionStore(
    (s) => s.retryCurrentPronunciationSentence,
  );
  const nextPronunciationSentence = useSessionStore((s) => s.nextPronunciationSentence);
  const selectPronunciationSentence = useSessionStore((s) => s.selectPronunciationSentence);
  const togglePronunciationSelfPassed = useSessionStore((s) => s.togglePronunciationSelfPassed);

  const adapters = useAppStore((s) => s.adapters);
  const languageRegistry = useAppStore((s) => s.languageRegistry);

  const [lazyUserBlob, setLazyUserBlob] = useState<Blob | null>(null);
  const [userAudioUrl, setUserAudioUrl] = useState<string | null>(null);
  const [isPlayingSelf, setIsPlayingSelf] = useState(false);
  const userAudioRef = useRef<HTMLAudioElement | null>(null);

  const currentSentence =
    pronunciationState && pronunciationState.sentences.length > 0
      ? (pronunciationState.sentences[pronunciationState.currentIndex] ??
        pronunciationState.sentences[0] ??
        null)
      : null;
  const lastUserTurnId = currentSentence?.lastUserTurnId ?? null;
  const storeUserBlob = lastUserTurnId ? (turnAudioBlobsById[lastUserTurnId]?.blob ?? null) : null;
  const sessionId = activeSessionRecord?.id ?? '';

  useEffect(() => {
    let cancelled = false;
    setLazyUserBlob(null);
    if (storeUserBlob || !lastUserTurnId || !adapters?.localDb) {
      return;
    }
    const loadBlob = async () => {
      try {
        const primary = sessionId
          ? await adapters.localDb.getAudioBlob(`${sessionId}:${lastUserTurnId}`)
          : null;
        if (cancelled) {
          return;
        }
        const record = primary ?? (await adapters.localDb.getAudioBlob(lastUserTurnId));
        if (!cancelled) {
          setLazyUserBlob(record?.blob ?? null);
        }
      } catch {
        if (!cancelled) {
          setLazyUserBlob(null);
        }
      }
    };
    void loadBlob();
    return () => {
      cancelled = true;
    };
  }, [adapters, sessionId, storeUserBlob, lastUserTurnId]);

  const effectiveUserBlob = storeUserBlob ?? lazyUserBlob;

  useEffect(() => {
    if (!effectiveUserBlob || typeof URL.createObjectURL !== 'function') {
      setUserAudioUrl(null);
      setIsPlayingSelf(false);
      return;
    }
    const objectUrl = URL.createObjectURL(effectiveUserBlob);
    setUserAudioUrl(objectUrl);
    return () => {
      if (userAudioRef.current) {
        userAudioRef.current.pause();
        userAudioRef.current = null;
      }
      setIsPlayingSelf(false);
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [effectiveUserBlob]);

  if (!pronunciationState || pronunciationState.sentences.length === 0 || !currentSentence) {
    return null;
  }

  const total = pronunciationState.sentences.length;
  const current = currentSentence;
  const attempts = pronunciationState.attemptsByIndex[current.index] ?? current.attempts;
  const isPassed = Boolean(pronunciationState.completedByIndex[current.index] ?? current.passed);
  const isReady = sessionState === 'Ready';
  const isRubyAst = isRubyAstLanguage(languageRegistry, activeLanguage);

  const handlePlaySelfRecording = () => {
    if (!userAudioUrl || typeof Audio !== 'function') {
      return;
    }
    if (userAudioRef.current && isPlayingSelf) {
      userAudioRef.current.pause();
      userAudioRef.current.currentTime = 0;
      setIsPlayingSelf(false);
      return;
    }
    try {
      const audio = new Audio(userAudioUrl);
      userAudioRef.current = audio;
      setIsPlayingSelf(true);
      audio.onended = () => setIsPlayingSelf(false);
      audio.onerror = () => setIsPlayingSelf(false);
      void audio.play().catch(() => setIsPlayingSelf(false));
    } catch {
      setIsPlayingSelf(false);
    }
  };

  return (
    <section
      aria-label="Luyện Phát âm & Nhịp"
      data-testid="pronunciation-drill-panel"
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="pronunciation-progress"
            className="rounded-lg bg-[var(--tint-brand-bg)] px-2.5 py-1 tabular-nums text-xs font-bold text-[var(--accent-text)]"
          >
            Câu {pronunciationState.currentIndex + 1} / {total}
          </span>
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            {phaseLabel(pronunciationState.phase)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="pronunciation-attempts"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 tabular-nums text-xs font-medium text-[var(--text-secondary)]"
          >
            {attempts} lượt thử
          </span>

          {current.decisionPending && (
            <span
              data-testid="pronunciation-decision-pending"
              className="rounded-lg border border-[var(--state-ai-speaking)] bg-[var(--tint-ai-bg)] px-2.5 py-1 text-xs font-medium text-[var(--state-ai-speaking)]"
            >
              Đang chấm phát âm...
            </span>
          )}

          {!current.decisionPending && current.decisionPassed !== undefined && (
            <span
              data-testid="pronunciation-decision-badge"
              className={`rounded-lg border px-2.5 py-1 tabular-nums text-xs font-semibold ${
                current.decisionPassed
                  ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                  : 'border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
              }`}
            >
              {current.decisionPassed
                ? `AI Decision: Đạt · ${Math.round((current.decisionConfidence ?? 0) * 100)}% (${current.decisionScore ?? 0}/4)`
                : `AI Decision: Cần thử lại · ${current.decisionScore ?? 0}/4`}
            </span>
          )}

          {isPassed && (
            <span
              data-testid="pronunciation-passed-badge"
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--state-success)] bg-[var(--tint-success-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--state-success)]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Đã đạt</span>
            </span>
          )}

          {current.avoidedMistakeIds && current.avoidedMistakeIds.length > 0 && (
            <span
              data-testid="pronunciation-avoided-mistake-badge"
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--state-success)] bg-[var(--tint-success-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--state-success)]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Đã tránh lỗi mục tiêu</span>
            </span>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
        <p
          lang={activeLanguage}
          data-testid="pronunciation-target-sentence"
          className="text-base font-semibold text-[var(--text-primary)]"
        >
          {isRubyAst ? (
            <RubyText text={current.promptText} lang={activeLanguage} />
          ) : (
            current.promptText
          )}
        </p>

        {current.feedbackVi && (
          <p
            data-testid="pronunciation-feedback"
            className="mt-2 text-xs font-medium text-[var(--state-waiting)]"
          >
            {current.feedbackVi}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="pronunciation-play-1x-btn"
          disabled={!isReady}
          onClick={() => playPronunciationModel(current.index, 1.0)}
          className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent-text)] bg-[var(--tint-brand-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Nghe mẫu (1.0x)</span>
        </button>

        <button
          type="button"
          data-testid="pronunciation-play-slow-btn"
          disabled={!isReady}
          onClick={() => playPronunciationModel(current.index, 0.85)}
          className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
        >
          <Gauge className="h-3.5 w-3.5 text-[var(--state-waiting)]" aria-hidden="true" />
          <span>Nghe chậm (0.85x)</span>
        </button>

        {lastUserTurnId && (
          <button
            type="button"
            data-testid="pronunciation-play-self-btn"
            disabled={!userAudioUrl}
            aria-pressed={isPlayingSelf}
            onClick={handlePlaySelfRecording}
            className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--state-ai-speaking)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
          >
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isPlayingSelf ? 'Dừng phát lại' : 'Nghe lại giọng mình'}</span>
          </button>
        )}

        <button
          type="button"
          data-testid="pronunciation-retry-btn"
          disabled={!isReady}
          onClick={() => retryCurrentPronunciationSentence()}
          className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Thử lại câu này</span>
        </button>

        <button
          type="button"
          data-testid="pronunciation-next-btn"
          disabled={!isReady || pronunciationState.phase === 'done'}
          onClick={() => nextPronunciationSentence()}
          className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-3.5 py-1.5 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 disabled:shadow-none"
        >
          <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Câu tiếp</span>
        </button>

        <button
          type="button"
          data-testid="pronunciation-self-pass-btn"
          aria-pressed={isPassed}
          onClick={() => togglePronunciationSelfPassed(current.index)}
          className={`min-h-11 inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] ${
            isPassed
              ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)]'
              : 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isPassed ? 'Đã đánh dấu đạt' : 'Tự đánh dấu đạt'}</span>
        </button>
      </div>

      {total > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {pronunciationState.sentences.map((item, idx) => {
            const active = idx === pronunciationState.currentIndex;
            const itemPassed = Boolean(
              pronunciationState.completedByIndex[item.index] ?? item.passed,
            );
            return (
              <button
                key={`${item.index}-${item.promptText.slice(0, 16)}`}
                type="button"
                disabled={!isReady}
                aria-current={active ? 'step' : undefined}
                data-testid={`pronunciation-pill-${idx}`}
                onClick={() => selectPronunciationSentence(idx)}
                className={`min-h-10 min-w-10 rounded-lg border px-2.5 py-1 tabular-nums text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 ${
                  active
                    ? 'border-[var(--accent-solid-bg)] bg-[var(--accent-solid-bg)] text-white [box-shadow:var(--shadow-cta)]'
                    : itemPassed
                      ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                      : 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default PronunciationDrillPanel;
