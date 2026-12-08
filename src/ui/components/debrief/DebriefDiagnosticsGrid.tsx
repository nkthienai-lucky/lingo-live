import { Award, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  LanguageCode,
  SessionRecord,
  TurnAudioBlob,
  TurnRecord,
} from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { formatClock } from '../../utils/formatClock';
import { RubyText } from '../RubyText';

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
        <audio
          ref={audioRef}
          controls
          src={audioUrl}
          aria-label={t('components.debriefScoreCard.turnAudioLabel', { index: turnNumber })}
          className="h-9 w-full"
        />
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

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {showEvalDiagnostics && (
        <div className="flex flex-col gap-5 lg:col-span-7">
          {evaluation && evaluation.dimensions.length > 0 && (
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
                <div className="flex flex-wrap items-center gap-2 text-[var(--text-secondary)]">
                  <span className="rounded-md bg-[var(--tint-ai-bg)] px-2 py-0.5 font-semibold text-[var(--state-ai-speaking)]">
                    CEFR {evaluation.decisionCalibration.calibratedCefr} ·{' '}
                    {Math.round(evaluation.decisionCalibration.cefrConfidence * 100)}% tin cậy
                  </span>
                  <span className="rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 tabular-nums">
                    0 output tokens
                    {evaluation.decisionCalibration.latencyMs !== undefined
                      ? ` · ${evaluation.decisionCalibration.latencyMs}ms`
                      : ''}
                  </span>
                </div>
              </div>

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
                            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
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
                          <span className="tabular-nums text-[var(--text-secondary)]">{pct}%</span>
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
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2"
                    >
                      <span className="font-medium text-[var(--text-secondary)]">{rs.labelVi}</span>
                      <span className="tabular-nums font-semibold text-[var(--text-primary)]">
                        {rs.score}/{rs.maxScore} · {Math.round(rs.confidence * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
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
