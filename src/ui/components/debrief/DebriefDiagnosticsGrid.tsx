import { Award, ChevronDown, Pause, Play, Volume2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import type {
  LanguageCode,
  SessionRecord,
  TurnAudioBlob,
  TurnRecord,
} from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { getEvaluationTrustLevel } from '../../../state/evaluationHelpers';
import { formatClock } from '../../utils/formatClock';
import { RubyText } from '../RubyText';

const WAVEFORM_BAR_COUNT = 32;
const FALLBACK_WAVEFORM_BARS: ReadonlyArray<number> = Array.from(
  { length: WAVEFORM_BAR_COUNT },
  (_, idx) => {
    const wave = 0.28 + 0.34 * Math.abs(Math.sin(idx * 0.55 + 0.4));
    return Math.round(wave * 100) / 100;
  },
);

function findWavDataOffset(bytes: Uint8Array): number {
  if (bytes.byteLength < 12) {
    return 0;
  }
  // RIFF/WAVE header check
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
    let offset = 12;
    while (offset + 8 <= bytes.byteLength) {
      const isData =
        bytes[offset] === 0x64 &&
        bytes[offset + 1] === 0x61 &&
        bytes[offset + 2] === 0x74 &&
        bytes[offset + 3] === 0x61;
      if (isData) {
        return offset + 8;
      }
      const chunkSize =
        bytes[offset + 4]! |
        (bytes[offset + 5]! << 8) |
        (bytes[offset + 6]! << 16) |
        (bytes[offset + 7]! << 24);
      if (chunkSize <= 0) {
        break;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
    return Math.min(44, bytes.byteLength);
  }
  return 0;
}

function computeWaveformPeaksFromBuffer(buffer: ArrayBuffer): number[] {
  const bytes = new Uint8Array(buffer);
  const dataStart = findWavDataOffset(bytes);
  const pcmBytes = bytes.byteLength - dataStart;
  const totalSamples = Math.floor(pcmBytes / 2);
  if (totalSamples < WAVEFORM_BAR_COUNT) {
    return [...FALLBACK_WAVEFORM_BARS];
  }
  const view = new DataView(buffer, dataStart, totalSamples * 2);
  const samplesPerBar = Math.max(1, Math.floor(totalSamples / WAVEFORM_BAR_COUNT));
  const rawPeaks: number[] = [];
  let maxPeak = 0;

  for (let b = 0; b < WAVEFORM_BAR_COUNT; b += 1) {
    const startSample = b * samplesPerBar;
    const endSample =
      b === WAVEFORM_BAR_COUNT - 1
        ? totalSamples
        : Math.min(totalSamples, startSample + samplesPerBar);
    const step = Math.max(1, Math.floor((endSample - startSample) / 48));
    let peak = 0;
    for (let s = startSample; s < endSample; s += step) {
      const amplitude = Math.abs(view.getInt16(s * 2, true)) / 32768;
      if (amplitude > peak) {
        peak = amplitude;
      }
    }
    rawPeaks.push(peak);
    if (peak > maxPeak) {
      maxPeak = peak;
    }
  }

  if (maxPeak < 0.005) {
    return [...FALLBACK_WAVEFORM_BARS];
  }

  return rawPeaks.map((peak) => {
    const normalized = Math.pow(peak / maxPeak, 0.75);
    return Math.max(0.14, Math.min(1, normalized));
  });
}

interface DebriefTurnPlaybackItemProps {
  sessionId: string;
  turn: TurnRecord;
  turnNumber: number;
  language: LanguageCode;
  isRubyAst: boolean;
  phoneticsLangAttr?: string;
  storeBlob: Blob | null;
}

function DebriefTurnPlaybackItem({
  sessionId,
  turn,
  turnNumber,
  language,
  isRubyAst,
  phoneticsLangAttr,
  storeBlob,
}: DebriefTurnPlaybackItemProps) {
  const adapters = useAppStore((s) => s.adapters);
  const [lazyBlob, setLazyBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState<1 | 0.85>(1);
  const [waveformBars, setWaveformBars] = useState<number[]>(() => [...FALLBACK_WAVEFORM_BARS]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState<number>(turn.durationSec);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLazyBlob(null);
    if (storeBlob || !turn.hasAudioClip || !adapters) {
      return;
    }

    const loadBlob = async () => {
      try {
        const primary = await adapters.localDb.getAudioBlob(`${sessionId}:${turn.id}`);
        if (cancelled) {
          return;
        }
        const record = primary ?? (await adapters.localDb.getAudioBlob(turn.id));
        if (!cancelled) {
          setLazyBlob(record?.blob ?? null);
        }
      } catch {
        if (!cancelled) {
          setLazyBlob(null);
        }
      }
    };

    void loadBlob();
    return () => {
      cancelled = true;
    };
  }, [adapters, sessionId, storeBlob, turn.hasAudioClip, turn.id]);

  const effectiveBlob = storeBlob ?? lazyBlob;

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setAudioDuration(turn.durationSec);
    if (!effectiveBlob || typeof URL.createObjectURL !== 'function') {
      setAudioUrl(null);
      return;
    }

    const objectUrl = URL.createObjectURL(effectiveBlob);
    setAudioUrl(objectUrl);

    return () => {
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [effectiveBlob, turn.durationSec]);

  useEffect(() => {
    let cancelled = false;
    if (!effectiveBlob || typeof effectiveBlob.arrayBuffer !== 'function') {
      setWaveformBars([...FALLBACK_WAVEFORM_BARS]);
      return;
    }
    void effectiveBlob
      .arrayBuffer()
      .then((buf) => {
        if (!cancelled) {
          setWaveformBars(computeWaveformPeaksFromBuffer(buf));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWaveformBars([...FALLBACK_WAVEFORM_BARS]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveBlob]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, audioUrl]);

  const handleSpeedChange = (nextRate: 1 | 0.85) => {
    setPlaybackRate(nextRate);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
    }
  };

  const totalDuration = useMemo(() => {
    if (Number.isFinite(audioDuration) && audioDuration > 0) {
      return audioDuration;
    }
    return Math.max(1, turn.durationSec || 1);
  }, [audioDuration, turn.durationSec]);

  const progressRatio = Math.max(
    0,
    Math.min(1, totalDuration > 0 ? currentTime / totalDuration : 0),
  );

  const handleTogglePlay = () => {
    const audioEl = audioRef.current;
    if (!audioEl) {
      return;
    }
    if (!audioEl.paused) {
      audioEl.pause();
      setIsPlaying(false);
      return;
    }
    try {
      const playPromise = audioEl.play();
      if (playPromise && typeof playPromise.then === 'function') {
        void playPromise
          .then(() => {
            setIsPlaying(true);
          })
          .catch(() => {
            setIsPlaying(false);
          });
      } else {
        setIsPlaying(true);
      }
    } catch {
      setIsPlaying(false);
    }
  };

  const seekToRatio = (ratio: number) => {
    const clamped = Math.max(0, Math.min(1, ratio));
    const nextTime = clamped * totalDuration;
    setCurrentTime(nextTime);
    if (audioRef.current) {
      audioRef.current.currentTime = nextTime;
    }
  };

  const handleWaveformClick = (event: MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) {
      return;
    }
    seekToRatio((event.clientX - rect.left) / rect.width);
  };

  const handleWaveformKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const stepRatio = Math.min(0.25, 2 / Math.max(1, totalDuration));
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      seekToRatio(progressRatio + stepRatio);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      seekToRatio(progressRatio - stepRatio);
    } else if (event.key === 'Home') {
      event.preventDefault();
      seekToRatio(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      seekToRatio(1);
    }
  };

  return (
    <li className="lingo-card-hover flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--accent-text)]">
          {t('components.debriefScoreCard.turnLabel', { index: turnNumber })}
        </span>
        <div className="flex items-center gap-2">
          {audioUrl && (
            <div
              role="group"
              aria-label={`Tốc độ phát lượt #${turnNumber}`}
              className="inline-flex rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] p-0.5 text-[11px]"
            >
              {([1, 0.85] as const).map((rate) => {
                const active = playbackRate === rate;
                return (
                  <button
                    key={rate}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSpeedChange(rate)}
                    className={`lingo-press lingo-focusable min-h-9 min-w-9 rounded-md px-2 py-0.5 font-semibold ${
                      active
                        ? 'bg-[var(--accent-solid-bg)] text-white [box-shadow:var(--shadow-pill-active)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {rate === 1 ? '1.0x' : '0.85x'}
                  </button>
                );
              })}
            </div>
          )}
          <span className="tabular-nums text-xs text-[var(--text-secondary)]">
            {formatClock(turn.durationSec)}
          </span>
        </div>
      </div>

      {(turn.examQuestionNum != null || turn.targetPromptText) && (
        <div className="rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)]">
          {turn.examQuestionNum != null && (
            <span className="me-1.5 font-semibold text-[var(--state-ai-speaking)]">
              Câu #{turn.examQuestionNum}
            </span>
          )}
          {turn.targetPromptText && (
            <span lang={language}>
              {isRubyAst ? (
                <RubyText text={turn.targetPromptText} lang={language} />
              ) : (
                turn.targetPromptText
              )}
            </span>
          )}
        </div>
      )}

      <p lang={language} className="text-sm text-[var(--text-primary)]">
        {turn.text ? isRubyAst ? <RubyText text={turn.text} lang={language} /> : turn.text : '—'}
      </p>

      {turn.phonetics && (
        <p lang={phoneticsLangAttr} className="text-xs text-[var(--text-secondary)]">
          {turn.phonetics}
        </p>
      )}

      {audioUrl ? (
        <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-2">
          <audio
            ref={audioRef}
            src={audioUrl}
            preload="metadata"
            aria-label={t('components.debriefScoreCard.turnAudioLabel', { index: turnNumber })}
            onLoadedMetadata={(e) => {
              const dur = e.currentTarget.duration;
              if (Number.isFinite(dur) && dur > 0) {
                setAudioDuration(dur);
              }
            }}
            onTimeUpdate={(e) => {
              setCurrentTime(e.currentTarget.currentTime);
            }}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onEnded={() => {
              setIsPlaying(false);
              setCurrentTime(0);
            }}
            className="sr-only"
          />

          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={
              isPlaying ? `Tạm dừng lượt nói #${turnNumber}` : `Phát lượt nói #${turnNumber}`
            }
            className="lingo-press lingo-focusable flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-solid-bg)] text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)]"
          >
            {isPlaying ? (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5 translate-x-[0.5px]" aria-hidden="true" />
            )}
          </button>

          <div
            role="slider"
            tabIndex={0}
            aria-label={`Thanh tua sóng âm lượt nói #${turnNumber}`}
            aria-valuemin={0}
            aria-valuemax={Math.round(totalDuration)}
            aria-valuenow={Math.round(currentTime)}
            onClick={handleWaveformClick}
            onKeyDown={handleWaveformKeyDown}
            className="lingo-focusable relative flex h-8 min-w-0 flex-1 cursor-pointer items-center rounded-md px-0.5"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 160 28"
              preserveAspectRatio="none"
              className="h-7 w-full"
            >
              {waveformBars.map((amp, barIdx) => {
                const barProgress = (barIdx + 0.5) / WAVEFORM_BAR_COUNT;
                const played = progressRatio > 0 && barProgress <= progressRatio;
                const h = Math.max(4, amp * 24);
                const y = (28 - h) / 2;
                const x = barIdx * 5 + 1;
                return (
                  <rect
                    key={barIdx}
                    x={x}
                    y={y}
                    width={3}
                    height={h}
                    rx={1.5}
                    fill={played ? 'var(--state-ai-speaking)' : 'var(--border-control)'}
                    fillOpacity={played ? 1 : 0.72}
                    className="transition-colors duration-100"
                  />
                );
              })}
            </svg>
          </div>

          <span className="shrink-0 tabular-nums text-[11px] font-medium text-[var(--text-secondary)]">
            {formatClock(isPlaying || currentTime > 0 ? currentTime : totalDuration)}
          </span>
        </div>
      ) : turn.hasAudioClip ? (
        <p className="text-xs text-[var(--text-secondary)]">
          {t('components.debriefScoreCard.wavMissing')}
        </p>
      ) : null}
    </li>
  );
}

export interface DebriefDiagnosticsGridProps {
  session: SessionRecord;
  userTurns: TurnRecord[];
  turnAudioBlobsById: Record<string, TurnAudioBlob>;
  isRubyAst: boolean;
  phoneticsLangAttr?: string;
}

/**
 * 12-column Diagnostics Grid:
 * Left (`lg:col-span-7`): rubric dimensions + Decision 1 calibration strip
 * Right (`lg:col-span-5`): highlighted pronunciation notes + WAV turn self-playback
 */
export function DebriefDiagnosticsGrid({
  session,
  userTurns,
  turnAudioBlobsById,
  isRubyAst,
  phoneticsLangAttr,
}: DebriefDiagnosticsGridProps) {
  const evaluation = session.evaluation;
  const showEvalDiagnostics = session.mode !== 'interpret';
  const isPlaceholderScore = getEvaluationTrustLevel(session) === 'placeholder';

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {showEvalDiagnostics && (
        <div className="flex flex-col gap-5 lg:col-span-7">
          {isPlaceholderScore && (
            <section
              data-testid="debrief-criteria-placeholder"
              className="flex flex-col gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
            >
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                {t('components.debriefScoreCard.criteriaTitle')}
              </h3>
              <p className="text-sm text-[var(--text-secondary)]">
                {t('debriefTrust.criteriaPlaceholder')}
              </p>
            </section>
          )}

          {!isPlaceholderScore && evaluation && evaluation.dimensions.length > 0 && (
            <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]">
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                {t('components.debriefScoreCard.criteriaTitle')}
              </h3>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {evaluation.dimensions.map((dim) => {
                  const ratioPct =
                    dim.maxScore > 0
                      ? Math.min(100, Math.round((dim.score / dim.maxScore) * 100))
                      : 0;
                  return (
                    <div
                      key={dim.key}
                      className="flex flex-col gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[var(--text-secondary)]">
                          {dim.labelVi}
                        </span>
                        <span className="tabular-nums font-bold text-[var(--text-primary)]">
                          {dim.score}/{dim.maxScore}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-recessed)]">
                        <div
                          className="h-full rounded-full bg-[var(--state-ai-speaking)] transition-[width] duration-500 ease-out motion-reduce:transition-none"
                          style={{ width: `${ratioPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {evaluation?.decisionCalibration && (
            <section
              data-testid="debrief-decision-calibration"
              className="flex flex-col gap-3 rounded-2xl border border-[var(--state-ai-speaking)]/35 bg-[var(--bg-surface)] p-5 text-xs [box-shadow:var(--shadow-card)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Award className="h-4 w-4 text-[var(--state-ai-speaking)]" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Hiệu chuẩn bởi Gemini Decision 1
                  </h3>
                </div>
                <span className="rounded-md bg-[var(--tint-ai-bg)] px-2 py-0.5 font-semibold text-[var(--state-ai-speaking)]">
                  CEFR {evaluation.decisionCalibration.calibratedCefr} ·{' '}
                  {Math.round(evaluation.decisionCalibration.cefrConfidence * 100)}% tin cậy
                </span>
              </div>

              <details className="group rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3 py-2">
                <summary className="lingo-focusable flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] [&::-webkit-details-marker]:hidden">
                  <span className="inline-flex items-center gap-1.5">
                    <span>Chi tiết kỹ thuật AI</span>
                    <ChevronDown
                      aria-hidden="true"
                      className="h-3.5 w-3.5 transition-transform duration-150 group-open:rotate-180"
                    />
                  </span>
                  <span className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 tabular-nums text-[11px] text-[var(--text-secondary)]">
                    0 output tokens
                    {evaluation.decisionCalibration.latencyMs !== undefined
                      ? ` · ${evaluation.decisionCalibration.latencyMs}ms`
                      : ''}
                  </span>
                </summary>

                <div className="mt-3 flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-3">
                  {Object.keys(evaluation.decisionCalibration.cefrProbabilities).length > 0 && (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                      {(['A0', 'A1', 'A2', 'B1', 'B2', 'C1'] as const).map((lvl) => {
                        const prob = evaluation.decisionCalibration!.cefrProbabilities[lvl] ?? 0;
                        const pct = Math.round(prob * 100);
                        const isCalibrated = evaluation.decisionCalibration!.calibratedCefr === lvl;
                        return (
                          <div
                            key={lvl}
                            className={`flex flex-col gap-1 rounded-lg border p-2 transition-colors ${
                              isCalibrated
                                ? 'border-[var(--state-ai-speaking)] bg-[var(--tint-ai-bg)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                            }`}
                          >
                            <div className="flex items-center justify-between font-medium">
                              <span
                                className={
                                  isCalibrated
                                    ? 'font-bold text-[var(--state-ai-speaking)]'
                                    : 'text-[var(--text-primary)]'
                                }
                              >
                                {lvl}
                              </span>
                              <span className="tabular-nums text-[var(--text-secondary)]">
                                {pct}%
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-recessed)]">
                              <div
                                className="h-full rounded-full bg-[var(--state-ai-speaking)] transition-[width] duration-500 ease-out motion-reduce:transition-none"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {evaluation.decisionCalibration.rubricScores.length > 0 && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {evaluation.decisionCalibration.rubricScores.map((rs) => (
                        <div
                          key={rs.key}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2"
                        >
                          <span className="font-medium text-[var(--text-secondary)]">
                            {rs.labelVi}
                          </span>
                          <span className="tabular-nums font-semibold text-[var(--text-primary)]">
                            {rs.score}/{rs.maxScore} · {Math.round(rs.confidence * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </details>
            </section>
          )}
        </div>
      )}

      <div
        className={`flex flex-col gap-5 ${showEvalDiagnostics ? 'lg:col-span-5' : 'lg:col-span-12'}`}
      >
        {showEvalDiagnostics && (
          <section className="flex flex-col gap-2.5 rounded-2xl border border-[var(--state-ai-speaking)]/25 bg-[linear-gradient(135deg,var(--tint-ai-bg)_0%,var(--bg-surface)_100%)] p-5 [box-shadow:var(--shadow-card)]">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              {t('components.debriefScoreCard.audioNotesTitle')}
            </h3>
            <p className="text-sm leading-relaxed text-[var(--text-primary)]">
              {evaluation?.audioPronunciationNotesVi ? (
                isRubyAst ? (
                  <RubyText text={evaluation.audioPronunciationNotesVi} lang={session.language} />
                ) : (
                  evaluation.audioPronunciationNotesVi
                )
              ) : (
                t('components.debriefScoreCard.noAudioNotes')
              )}
            </p>
          </section>
        )}

        <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]">
          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4 text-[var(--state-ai-speaking)]" aria-hidden="true" />
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              {t('components.debriefScoreCard.selfPlaybackTitle')}
            </h3>
          </div>
          {userTurns.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">
              {t('components.debriefScoreCard.noUserTurns')}
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {userTurns.map((turn, idx) => (
                <DebriefTurnPlaybackItem
                  key={`${session.id}:${turn.id}`}
                  sessionId={session.id}
                  turn={turn}
                  turnNumber={idx + 1}
                  language={session.language}
                  isRubyAst={isRubyAst}
                  phoneticsLangAttr={phoneticsLangAttr}
                  storeBlob={turnAudioBlobsById[turn.id]?.blob ?? null}
                />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
