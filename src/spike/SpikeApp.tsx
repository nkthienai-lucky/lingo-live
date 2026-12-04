import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { WebAudioEngine } from '../adapters/web/WebAudioEngine';
import { AiTurnAudioCache } from '../core/audio/AiTurnAudioCache';
import { TurnWavRecorder, type CompletedTurnWav } from '../core/audio/TurnWavRecorder';
import { createAppError, LingoAppError, type LingoErrorCode } from '../core/errors/AppError';
import { LiveWsClient, type LiveClientEvent, type LiveWsLike } from '../core/gemini/LiveWsClient';
import {
  GeminiRestClient,
  selectAndTrimEvaluatorClips,
  type DiscoveredModels,
  type TurnAudioInput,
} from '../core/gemini/RestClient';
import { RingLogger } from '../core/storage/DiagnosticsScrubber';

type SpikeSessionState =
  'Idle' | 'SetupPending' | 'Listening' | 'UserSpeaking' | 'AiSpeaking' | 'Disconnected';

interface EvaluatorSampleResult {
  overallScore: number;
  summaryVi: string;
  strengths: string[];
  improvements: string[];
}

const EVAL_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    overallScore: { type: 'NUMBER' },
    summaryVi: { type: 'STRING' },
    strengths: { type: 'ARRAY', items: { type: 'STRING' } },
    improvements: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['overallScore', 'summaryVi', 'strengths', 'improvements'],
};

const STYLES: Record<string, CSSProperties> = {
  page: {
    minHeight: '100vh',
    backgroundColor: '#0b0f17',
    color: '#e5e7eb',
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    padding: '20px',
    boxSizing: 'border-box',
  },
  container: {
    maxWidth: '920px',
    margin: '0 auto',
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  card: {
    backgroundColor: '#131a26',
    border: '1px solid #243044',
    borderRadius: '10px',
    padding: '16px',
  },
  row: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '10px',
    alignItems: 'center',
  },
  col: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    flex: '1 1 220px',
  },
  label: {
    fontSize: '12px',
    color: '#9ca3af',
    fontWeight: 600,
  },
  input: {
    backgroundColor: '#0b0f17',
    color: '#f3f4f6',
    border: '1px solid #334155',
    borderRadius: '6px',
    padding: '8px 10px',
    fontSize: '14px',
  },
  button: {
    backgroundColor: '#2563eb',
    color: '#ffffff',
    border: 'none',
    borderRadius: '6px',
    padding: '9px 14px',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
  },
  secondaryButton: {
    backgroundColor: '#1f2937',
    color: '#e5e7eb',
    border: '1px solid #374151',
    borderRadius: '6px',
    padding: '9px 14px',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
  },
  dangerButton: {
    backgroundColor: '#b91c1c',
    color: '#ffffff',
    border: 'none',
    borderRadius: '6px',
    padding: '9px 14px',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
  },
  badgeOk: {
    display: 'inline-block',
    padding: '4px 10px',
    borderRadius: '999px',
    backgroundColor: '#064e3b',
    color: '#6ee7b7',
    fontSize: '12px',
    fontWeight: 600,
  },
  badgeWarn: {
    display: 'inline-block',
    padding: '4px 10px',
    borderRadius: '999px',
    backgroundColor: '#7f1d1d',
    color: '#fca5a5',
    fontSize: '12px',
    fontWeight: 600,
  },
  pre: {
    backgroundColor: '#070a10',
    border: '1px solid #1f2937',
    borderRadius: '6px',
    padding: '12px',
    fontSize: '12px',
    overflowX: 'auto',
    maxHeight: '260px',
    margin: 0,
    color: '#cbd5e1',
  },
};

function toAppError(err: unknown, fallbackCode: LingoErrorCode): LingoAppError {
  return err instanceof LingoAppError ? err : createAppError(fallbackCode);
}

/**
 * Temporary M0 verification harness validating HTTPS guard, model discovery,
 * synchronous AudioContext unlock, Live WS streaming, zero-echo Turn WAV, AI RAM replay,
 * Evaluator JSON fallback, and redacted diagnostic bundle export.
 */
export function SpikeApp() {
  const isSecureContext = typeof window !== 'undefined' ? window.isSecureContext : false;

  const restClient = useMemo(() => new GeminiRestClient(), []);
  const audioEngineRef = useRef<WebAudioEngine | null>(null);
  const wsClientRef = useRef<LiveWsClient | null>(null);
  const turnRecorderRef = useRef(new TurnWavRecorder());
  const aiCacheRef = useRef(new AiTurnAudioCache());
  const loggerRef = useRef(new RingLogger(50));

  const completedTurnsRef = useRef<TurnAudioInput[]>([]);
  const turnCounterRef = useRef(0);
  const aiTurnActiveRef = useRef(false);
  const pendingTurnCompleteRef = useRef(false);
  const suppressAiAudioUntilTurnCompleteRef = useRef(false);
  const intentionalDisconnectRef = useRef(false);
  const drainTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const turnWavUrlRef = useRef<string | null>(null);
  const sessionStateRef = useRef<SpikeSessionState>('Idle');

  const [apiKey, setApiKey] = useState('');
  const [discovered, setDiscovered] = useState<DiscoveredModels | null>(null);
  const [selectedLiveModel, setSelectedLiveModel] = useState('');
  const [selectedEvalModel, setSelectedEvalModel] = useState('');
  const [customModelId, setCustomModelId] = useState('');
  const [customEvalModelId, setCustomEvalModelId] = useState('');

  const [sessionState, setSessionState] = useState<SpikeSessionState>('Idle');
  const [disableAutoVad, setDisableAutoVad] = useState(false);
  const disableAutoVadRef = useRef(disableAutoVad);
  disableAutoVadRef.current = disableAutoVad;
  const [playbackRate, setPlaybackRate] = useState<0.85 | 1.0>(1.0);
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [isEvaluating, setIsEvaluating] = useState(false);

  const [lastError, setLastError] = useState<LingoAppError | null>(null);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [inputTranscript, setInputTranscript] = useState('');
  const [outputTranscript, setOutputTranscript] = useState('');
  const [lastTurnWav, setLastTurnWav] = useState<CompletedTurnWav | null>(null);
  const [turnWavUrl, setTurnWavUrl] = useState<string | null>(null);
  const [hasAiReplay, setHasAiReplay] = useState(false);
  const [evalResultJson, setEvalResultJson] = useState<string | null>(null);
  const [diagVersion, setDiagVersion] = useState(0);

  const pushLog = useCallback(
    (
      level: 'INFO' | 'WARN' | 'ERROR' | 'DEBUG',
      event: {
        fromState?: string;
        toState?: string;
        httpStatus?: number;
        wsCloseCode?: number;
        errorCode?: LingoErrorCode;
        estimatedTpm?: number;
        detail?: string;
      },
    ) => {
      loggerRef.current.push(level, event);
      setDiagVersion((v) => v + 1);
    },
    [],
  );

  const updateSessionState = useCallback(
    (next: SpikeSessionState, detail?: string) => {
      const prev = sessionStateRef.current;
      sessionStateRef.current = next;
      setSessionState(next);
      if (prev !== next) {
        pushLog('INFO', { fromState: prev, toState: next, detail });
      }
    },
    [pushLog],
  );

  const reportError = useCallback(
    (err: LingoAppError, detail?: string) => {
      setLastError(err);
      pushLog('ERROR', {
        errorCode: err.code,
        httpStatus: err.httpStatus,
        wsCloseCode: err.wsCloseCode,
        detail,
      });
    },
    [pushLog],
  );

  const clearDrainTimer = useCallback(() => {
    if (drainTimerRef.current !== null) {
      clearTimeout(drainTimerRef.current);
      drainTimerRef.current = null;
    }
  }, []);

  const replaceTurnWavUrl = useCallback((nextBlob: Blob | null) => {
    if (turnWavUrlRef.current) {
      URL.revokeObjectURL(turnWavUrlRef.current);
      turnWavUrlRef.current = null;
    }
    if (nextBlob && typeof URL.createObjectURL === 'function') {
      const url = URL.createObjectURL(nextBlob);
      turnWavUrlRef.current = url;
      setTurnWavUrl(url);
    } else {
      setTurnWavUrl(null);
    }
  }, []);

  const finalizeActiveUserTurn = useCallback(() => {
    const completed = turnRecorderRef.current.finishTurn();
    if (!completed) {
      return;
    }
    completedTurnsRef.current.push({
      turnId: completed.turnId,
      pcm16k: completed.pcm,
    });
    setLastTurnWav(completed);
    replaceTurnWavUrl(completed.blob);
    pushLog('INFO', {
      detail: `user_turn_wav_finalized durationSec=${completed.durationSec.toFixed(2)}`,
    });
  }, [pushLog, replaceTurnWavUrl]);

  const beginNextUserTurn = useCallback(() => {
    turnCounterRef.current += 1;
    turnRecorderRef.current.startTurn(`turn-${turnCounterRef.current}`);
  }, []);

  const getAudioEngine = useCallback((): WebAudioEngine => {
    if (!audioEngineRef.current) {
      audioEngineRef.current = new WebAudioEngine();
    }
    return audioEngineRef.current;
  }, []);

  const getWsClient = useCallback((): LiveWsClient => {
    if (!wsClientRef.current) {
      wsClientRef.current = new LiveWsClient((url) => new WebSocket(url) as unknown as LiveWsLike);
    }
    return wsClientRef.current;
  }, []);

  useEffect(() => {
    const audioEngine = getAudioEngine();
    const wsClient = getWsClient();

    const offAudioErr = audioEngine.onError((err) => {
      reportError(err, 'audio_engine_error');
    });

    const offAudioInt = audioEngine.onInterruption((type) => {
      pushLog('WARN', { detail: `audio_interruption:${type}` });
    });

    const offDrained = audioEngine.onPlaybackDrained(() => {
      if (!pendingTurnCompleteRef.current) {
        return;
      }
      pendingTurnCompleteRef.current = false;
      clearDrainTimer();
      drainTimerRef.current = setTimeout(() => {
        if (audioEngine.isPlaying()) {
          return;
        }
        if (!disableAutoVadRef.current) {
          audioEngine.setMicGate(true);
          beginNextUserTurn();
        }
        updateSessionState('Listening', 'playback_drained_150ms_guard');
      }, 150);
    });

    const offWsEvent = wsClient.onEvent((ev: LiveClientEvent) => {
      switch (ev.type) {
        case 'setup_complete': {
          aiTurnActiveRef.current = false;
          pendingTurnCompleteRef.current = false;
          suppressAiAudioUntilTurnCompleteRef.current = false;
          audioEngine.setMicGate(!disableAutoVadRef.current);
          if (!disableAutoVadRef.current) {
            beginNextUserTurn();
          }
          updateSessionState('Listening', 'setup_complete');
          break;
        }
        case 'audio_24k': {
          if (suppressAiAudioUntilTurnCompleteRef.current) {
            break;
          }
          if (!aiTurnActiveRef.current) {
            aiTurnActiveRef.current = true;
            pendingTurnCompleteRef.current = false;
            clearDrainTimer();
            audioEngine.setMicGate(false);
            finalizeActiveUserTurn();
            turnCounterRef.current += 1;
            aiCacheRef.current.beginTurn(`ai-turn-${turnCounterRef.current}`);
            updateSessionState('AiSpeaking', 'ai_audio_started');
          }
          aiCacheRef.current.appendBase64Pcm24k(ev.base64Pcm);
          audioEngine.enqueuePlaybackPcm24k(ev.base64Pcm);
          break;
        }
        case 'interim_input_transcript': {
          setInterimTranscript(ev.text);
          break;
        }
        case 'input_transcript': {
          setInterimTranscript('');
          setInputTranscript((prev) => (prev ? `${prev} ${ev.text}` : ev.text));
          break;
        }
        case 'output_transcript': {
          setOutputTranscript((prev) => (prev ? `${prev} ${ev.text}` : ev.text));
          break;
        }
        case 'interrupted': {
          aiTurnActiveRef.current = false;
          pendingTurnCompleteRef.current = false;
          suppressAiAudioUntilTurnCompleteRef.current = false;
          clearDrainTimer();
          audioEngine.flushPlayback();
          aiCacheRef.current.discardCurrentTurn();
          if (!disableAutoVadRef.current) {
            audioEngine.setMicGate(true);
            beginNextUserTurn();
          } else {
            audioEngine.setMicGate(false);
          }
          updateSessionState('Listening', 'barge_in_interrupted');
          break;
        }
        case 'turn_complete': {
          aiTurnActiveRef.current = false;
          if (suppressAiAudioUntilTurnCompleteRef.current) {
            suppressAiAudioUntilTurnCompleteRef.current = false;
            break;
          }
          aiCacheRef.current.completeTurn();
          setHasAiReplay(Boolean(aiCacheRef.current.getLastCompletedTurnChunks()?.length));
          if (!audioEngine.isPlaying()) {
            clearDrainTimer();
            drainTimerRef.current = setTimeout(() => {
              if (audioEngine.isPlaying()) {
                return;
              }
              if (!disableAutoVadRef.current) {
                audioEngine.setMicGate(true);
                beginNextUserTurn();
              }
              updateSessionState('Listening', 'turn_complete_idle');
            }, 150);
          } else {
            pendingTurnCompleteRef.current = true;
          }
          break;
        }
        case 'resumption_update': {
          pushLog('INFO', { detail: 'session_resumption_handle_updated' });
          break;
        }
        case 'go_away': {
          pushLog('WARN', { detail: `server_go_away_ms=${ev.timeLeftMs}` });
          break;
        }
        case 'usage_update': {
          pushLog(ev.tpmWarning ? 'WARN' : 'DEBUG', {
            estimatedTpm: ev.totalTokens,
            errorCode: ev.tpmWarning ? 'LL-LIVE-403' : undefined,
          });
          break;
        }
        case 'error': {
          reportError(ev.error, 'live_ws_error');
          break;
        }
        case 'closed': {
          clearDrainTimer();
          aiTurnActiveRef.current = false;
          pendingTurnCompleteRef.current = false;
          suppressAiAudioUntilTurnCompleteRef.current = false;
          finalizeActiveUserTurn();
          aiCacheRef.current.discardCurrentTurn();
          void audioEngine.stopCapture();
          audioEngine.flushPlayback();
          pushLog('INFO', { wsCloseCode: ev.code, detail: 'ws_closed' });
          if (intentionalDisconnectRef.current) {
            intentionalDisconnectRef.current = false;
          } else {
            updateSessionState('Disconnected', 'ws_closed');
          }
          break;
        }
      }
    });

    return () => {
      offAudioErr();
      offAudioInt();
      offDrained();
      offWsEvent();
    };
  }, [
    beginNextUserTurn,
    clearDrainTimer,
    finalizeActiveUserTurn,
    getAudioEngine,
    getWsClient,
    pushLog,
    reportError,
    updateSessionState,
  ]);

  useEffect(() => {
    return () => {
      clearDrainTimer();
      if (turnWavUrlRef.current) {
        URL.revokeObjectURL(turnWavUrlRef.current);
        turnWavUrlRef.current = null;
      }
      wsClientRef.current?.disconnect();
      if (audioEngineRef.current) {
        void audioEngineRef.current.dispose();
      }
    };
  }, [clearDrainTimer]);

  const handleDiscoverModels = async () => {
    setLastError(null);
    setIsDiscovering(true);
    try {
      const result = await restClient.discoverModels(apiKey, {
        customLiveModelId: customModelId.trim() || undefined,
      });
      setDiscovered(result);
      setSelectedLiveModel(result.recommendedLiveModel ?? result.liveModels[0] ?? '');
      setSelectedEvalModel(result.recommendedEvalModel ?? result.evalModels[0] ?? '');
      pushLog('INFO', {
        detail: `models_discovered live=${result.liveModels.length} eval=${result.evalModels.length}`,
      });
    } catch (err) {
      reportError(toAppError(err, 'LL-NET-201'), 'discover_models_failed');
    } finally {
      setIsDiscovering(false);
    }
  };

  const handleConnectAndSpeak = () => {
    if (sessionStateRef.current !== 'Idle' && sessionStateRef.current !== 'Disconnected') {
      return;
    }

    setLastError(null);
    if (!window.isSecureContext) {
      reportError(createAppError('LL-AUD-301'), 'insecure_context_blocked');
      return;
    }

    const trimmedKey = apiKey.trim();
    if (!trimmedKey) {
      reportError(createAppError('LL-AUTH-101'), 'missing_api_key');
      return;
    }

    const liveModel = customModelId.trim() || selectedLiveModel.trim();
    if (!liveModel) {
      reportError(createAppError('LL-NET-207'), 'missing_live_model');
      return;
    }

    const audioEngine = getAudioEngine();
    const wsClient = getWsClient();

    intentionalDisconnectRef.current = false;
    suppressAiAudioUntilTurnCompleteRef.current = false;

    // Synchronous call inside user gesture handler before any async awaits (iOS Safari Autoplay rule)
    const gestureInitPromise = audioEngine.initOnUserGesture();
    audioEngine.setPlaybackRate(playbackRate);
    audioEngine.setMicGate(!disableAutoVad);
    updateSessionState('SetupPending', 'connect_clicked');

    void (async () => {
      try {
        await gestureInitPromise;
        await audioEngine.startCapture((chunk) => {
          const isGateOpen = audioEngine.isMicGateOpen();
          const isAiPlaying = audioEngine.isPlaying();
          if (!wsClient.isSetupComplete() || !isGateOpen || isAiPlaying) {
            return;
          }
          wsClient.sendPcm16k(chunk.pcm16kBase64);
          const pushed = turnRecorderRef.current.pushChunk(chunk, {
            isMicGateOpen: isGateOpen,
            isAiPlaying,
          });
          if (pushed.capError) {
            reportError(pushed.capError, 'turn_max_duration_reached');
          }
        });

        if (intentionalDisconnectRef.current) {
          void audioEngine.stopCapture();
          return;
        }

        wsClient.connect({
          apiKey: trimmedKey,
          modelId: liveModel,
          systemInstruction:
            'You are a concise, friendly speaking partner for LingoLive M0 verification.',
          disableAutoVad,
          resumptionHandle: wsClient.getResumptionHandle() ?? undefined,
        });
      } catch (err) {
        if (intentionalDisconnectRef.current) {
          return;
        }
        reportError(toAppError(err, 'LL-AUD-304'), 'connect_and_speak_failed');
        updateSessionState('Idle', 'connect_failed');
      }
    })();
  };

  const handleDisconnect = () => {
    intentionalDisconnectRef.current = true;
    suppressAiAudioUntilTurnCompleteRef.current = false;
    clearDrainTimer();
    aiTurnActiveRef.current = false;
    pendingTurnCompleteRef.current = false;
    finalizeActiveUserTurn();
    aiCacheRef.current.discardCurrentTurn();
    getWsClient().disconnect();
    const audioEngine = getAudioEngine();
    void audioEngine.stopCapture();
    audioEngine.flushPlayback();
    updateSessionState('Idle', 'manual_disconnect');
  };

  const handlePttStart = () => {
    const wsClient = getWsClient();
    if (!wsClient.isSetupComplete() || !disableAutoVadRef.current) {
      return;
    }
    const audioEngine = getAudioEngine();
    clearDrainTimer();
    audioEngine.flushPlayback();
    aiCacheRef.current.discardCurrentTurn();
    aiTurnActiveRef.current = false;
    pendingTurnCompleteRef.current = false;

    audioEngine.setMicGate(true);
    beginNextUserTurn();
    wsClient.sendActivityStart();
    updateSessionState('UserSpeaking', 'ptt_hold_start');
  };

  const handlePttEnd = () => {
    const wsClient = getWsClient();
    if (!wsClient.isSetupComplete() || !disableAutoVadRef.current) {
      return;
    }
    const audioEngine = getAudioEngine();
    audioEngine.setMicGate(false);
    wsClient.sendActivityEnd();
    finalizeActiveUserTurn();
    if (sessionStateRef.current === 'UserSpeaking') {
      updateSessionState('Listening', 'ptt_hold_end');
    }
  };

  const handleInterrupt = () => {
    if (!getWsClient().isSetupComplete()) {
      return;
    }
    const audioEngine = getAudioEngine();
    clearDrainTimer();
    suppressAiAudioUntilTurnCompleteRef.current = true;
    aiTurnActiveRef.current = false;
    pendingTurnCompleteRef.current = false;
    audioEngine.flushPlayback();
    aiCacheRef.current.discardCurrentTurn();
    if (!disableAutoVadRef.current) {
      audioEngine.setMicGate(true);
      beginNextUserTurn();
    } else {
      audioEngine.setMicGate(false);
    }
    updateSessionState('Listening', 'manual_interrupt');
  };

  const handleReplayAi = () => {
    const chunks = aiCacheRef.current.getLastCompletedTurnChunks();
    if (!chunks || chunks.length === 0) {
      return;
    }
    const audioEngine = getAudioEngine();
    const initPromise = audioEngine.initOnUserGesture();
    audioEngine.setPlaybackRate(playbackRate);
    void initPromise
      .then(() => {
        for (const chunk of chunks) {
          audioEngine.enqueuePlaybackPcm24k(chunk);
        }
        pushLog('INFO', { detail: `ai_ram_replay_chunks=${chunks.length}` });
      })
      .catch((err) => {
        reportError(toAppError(err, 'LL-AUD-304'), 'ai_replay_failed');
      });
  };

  const handleToggleSlowRate = () => {
    const nextRate: 0.85 | 1.0 = playbackRate === 1.0 ? 0.85 : 1.0;
    setPlaybackRate(nextRate);
    getAudioEngine().setPlaybackRate(nextRate);
    pushLog('INFO', { detail: `playback_rate=${nextRate}` });
  };

  const handleTestEvaluator = async () => {
    setLastError(null);
    const evalModel = customEvalModelId.trim() || selectedEvalModel.trim();
    if (!evalModel) {
      reportError(createAppError('LL-NET-207'), 'missing_eval_model');
      return;
    }

    setIsEvaluating(true);
    try {
      const selected = selectAndTrimEvaluatorClips(completedTurnsRef.current);
      if (selected.warningCode) {
        reportError(createAppError(selected.warningCode), 'evaluator_clips_trimmed');
      }

      const result = await restClient.evaluateJson<EvaluatorSampleResult>({
        apiKey,
        modelId: evalModel,
        promptText:
          'Evaluate the learner speaking sample concisely and return JSON matching the schema.',
        responseSchema: EVAL_RESPONSE_SCHEMA,
        clips: selected.clips,
      });

      setEvalResultJson(JSON.stringify(result, null, 2));
      pushLog('INFO', { detail: `evaluator_ok clips=${selected.clips.length}` });
    } catch (err) {
      const appErr = toAppError(err, 'LL-EVAL-506');
      reportError(appErr, 'evaluator_failed_preserve_wav');
    } finally {
      setIsEvaluating(false);
    }
  };

  const diagnosticBundleJson = useMemo(() => {
    void diagVersion;
    return loggerRef.current.exportDiagnosticBundle({
      appVersion: '0.1.0-m0',
      platform: 'web-spike',
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
      sampleRate: audioEngineRef.current?.getSampleRate() || null,
      isSecureContext,
    });
  }, [diagVersion, isSecureContext]);

  const handleDownloadDiagnostics = () => {
    if (typeof URL.createObjectURL !== 'function') {
      return;
    }
    const blob = new Blob([diagnosticBundleJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `lingo-live-diag-${Date.now()}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const liveModels = discovered?.liveModels ?? [];
  const evalModels = discovered?.evalModels ?? [];
  const isSessionActive = sessionState !== 'Idle' && sessionState !== 'Disconnected';
  const isSessionConnected =
    sessionState === 'Listening' ||
    sessionState === 'UserSpeaking' ||
    sessionState === 'AiSpeaking';

  return (
    <main style={STYLES.page}>
      <div style={STYLES.container}>
        <header style={{ ...STYLES.card, ...STYLES.row, justifyContent: 'space-between' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '20px' }}>LingoLive — M0 Technical Spike Harness</h1>
            <div style={{ fontSize: '12px', color: '#9ca3af', marginTop: '4px' }}>
              Session State: <strong>{sessionState}</strong>
            </div>
          </div>
          <span
            data-testid="secure-context-indicator"
            style={isSecureContext ? STYLES.badgeOk : STYLES.badgeWarn}
          >
            {isSecureContext
              ? 'HTTPS / Secure Context: OK'
              : 'Insecure HTTP Context — Mic Blocked (LL-AUD-301)'}
          </span>
        </header>

        {lastError && (
          <section
            data-testid="status-error"
            role="alert"
            style={{ ...STYLES.card, borderColor: '#ef4444', backgroundColor: '#2a1215' }}
          >
            <strong>{lastError.code}</strong> ({lastError.severity}): {lastError.userMessageVi}
          </section>
        )}

        <section style={STYLES.card}>
          <div style={STYLES.row}>
            <div style={STYLES.col}>
              <label htmlFor="spike-api-key" style={STYLES.label}>
                Gemini API Key (RAM only)
              </label>
              <input
                id="spike-api-key"
                type="password"
                autoComplete="off"
                placeholder="AIza..."
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                style={STYLES.input}
              />
            </div>
            <div style={{ alignSelf: 'flex-end' }}>
              <button
                type="button"
                onClick={handleDiscoverModels}
                disabled={isDiscovering}
                style={STYLES.button}
              >
                {isDiscovering ? 'Discovering...' : 'Discover Models'}
              </button>
            </div>
          </div>

          <div style={{ ...STYLES.row, marginTop: '12px' }}>
            <div style={STYLES.col}>
              <label htmlFor="spike-live-model" style={STYLES.label}>
                Live Model (BidiGenerateContent)
              </label>
              <select
                id="spike-live-model"
                value={selectedLiveModel}
                onChange={(e) => setSelectedLiveModel(e.target.value)}
                style={STYLES.input}
              >
                {liveModels.length === 0 ? (
                  <option value="">(Click Discover Models)</option>
                ) : (
                  liveModels.map((modelId) => (
                    <option key={modelId} value={modelId}>
                      {modelId}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div style={STYLES.col}>
              <label htmlFor="spike-eval-model" style={STYLES.label}>
                Eval Model (generateContent)
              </label>
              <select
                id="spike-eval-model"
                value={selectedEvalModel}
                onChange={(e) => setSelectedEvalModel(e.target.value)}
                style={STYLES.input}
              >
                {evalModels.length === 0 ? (
                  <option value="">(Click Discover Models)</option>
                ) : (
                  evalModels.map((modelId) => (
                    <option key={modelId} value={modelId}>
                      {modelId}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div style={STYLES.col}>
              <label htmlFor="spike-custom-model" style={STYLES.label}>
                Custom Model ID (Live override)
              </label>
              <input
                id="spike-custom-model"
                type="text"
                placeholder="e.g. gemini-2.5-flash-live-preview"
                value={customModelId}
                onChange={(e) => setCustomModelId(e.target.value)}
                style={STYLES.input}
              />
            </div>

            <div style={STYLES.col}>
              <label htmlFor="spike-custom-eval-model" style={STYLES.label}>
                Custom Eval Model ID
              </label>
              <input
                id="spike-custom-eval-model"
                type="text"
                placeholder="e.g. gemini-2.5-flash"
                value={customEvalModelId}
                onChange={(e) => setCustomEvalModelId(e.target.value)}
                style={STYLES.input}
              />
            </div>
          </div>
        </section>

        <section style={STYLES.card}>
          <div style={STYLES.row}>
            <button
              type="button"
              disabled={isSessionActive}
              onClick={handleConnectAndSpeak}
              style={STYLES.button}
            >
              Connect &amp; Speak (Sync AudioContext)
            </button>
            <button type="button" onClick={handleDisconnect} style={STYLES.secondaryButton}>
              Disconnect
            </button>
            <button
              type="button"
              disabled={!isSessionConnected || !disableAutoVad}
              onPointerDown={handlePttStart}
              onPointerUp={handlePttEnd}
              onPointerCancel={handlePttEnd}
              style={STYLES.secondaryButton}
            >
              PTT Hold
            </button>
            <button
              type="button"
              disabled={!isSessionConnected}
              onClick={handleInterrupt}
              style={STYLES.dangerButton}
            >
              Interrupt
            </button>
            <button type="button" onClick={handleToggleSlowRate} style={STYLES.secondaryButton}>
              Playback: {playbackRate}x
            </button>
            <label style={{ ...STYLES.label, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <input
                type="checkbox"
                disabled={isSessionActive}
                checked={disableAutoVad}
                onChange={(e) => setDisableAutoVad(e.target.checked)}
              />
              Manual VAD (PTT only)
            </label>
          </div>

          <div style={{ marginTop: '12px', fontSize: '13px', display: 'grid', gap: '6px' }}>
            <div>
              <strong>User (input):</strong> {inputTranscript || '—'}{' '}
              {interimTranscript ? <em>({interimTranscript})</em> : null}
            </div>
            <div>
              <strong>AI (output):</strong> {outputTranscript || '—'}
            </div>
          </div>
        </section>

        <section style={STYLES.card}>
          <div style={{ ...STYLES.row, justifyContent: 'space-between' }}>
            <div>
              <strong>Self-Playback &amp; Evaluator</strong>
              <div style={{ fontSize: '12px', color: '#9ca3af', marginTop: '2px' }}>
                {lastTurnWav
                  ? `Latest Turn WAV: ${lastTurnWav.turnId} (${lastTurnWav.durationSec.toFixed(2)}s)`
                  : 'No user turn WAV recorded yet'}
              </div>
            </div>
            <div style={STYLES.row}>
              <button
                type="button"
                onClick={handleReplayAi}
                disabled={!hasAiReplay}
                style={STYLES.secondaryButton}
              >
                Replay AI (RAM)
              </button>
              <button
                type="button"
                onClick={handleTestEvaluator}
                disabled={isEvaluating}
                style={STYLES.button}
              >
                {isEvaluating ? 'Evaluating...' : 'Test Evaluator JSON'}
              </button>
            </div>
          </div>

          {turnWavUrl && (
            <div style={{ marginTop: '10px' }}>
              <audio controls src={turnWavUrl} style={{ width: '100%' }} />
            </div>
          )}

          {evalResultJson && (
            <pre data-testid="evaluator-result" style={{ ...STYLES.pre, marginTop: '10px' }}>
              {evalResultJson}
            </pre>
          )}
        </section>

        <section style={STYLES.card}>
          <div style={{ ...STYLES.row, justifyContent: 'space-between', marginBottom: '8px' }}>
            <strong>Redacted Diagnostic Bundle Preview</strong>
            <button
              type="button"
              onClick={handleDownloadDiagnostics}
              style={STYLES.secondaryButton}
            >
              Download Diagnostic JSON
            </button>
          </div>
          <pre data-testid="diagnostic-preview" style={STYLES.pre}>
            {diagnosticBundleJson}
          </pre>
        </section>
      </div>
    </main>
  );
}
