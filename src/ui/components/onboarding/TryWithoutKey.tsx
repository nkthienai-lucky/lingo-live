import '../../../locales/lazy/onboarding';
import { FALLBACK_SPEECH_BCP47 } from '../../utils/format';
import { Mic, Play, Square, Volume2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CompletedTurnWav } from '../../../core/audio/TurnWavRecorder';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import {
  createTrialRecorder,
  TRIAL_MAX_SECONDS,
  type TrialRecorder,
} from '../../../state/trialRecorder';
import { speakSampleWithBrowserTts } from '../../utils/languageHelpers';
import { Button } from '../ui/Button';
import { Sheet } from '../ui/Sheet';

/** One short, level-neutral sentence per language (target-language content, not UI copy). */
const TRIAL_PHRASES: Record<string, string> = {
  en: 'Hi, my name is Linh. Nice to meet you.',
  zh: '你好，我叫小玲。很高兴认识你。',
  ja: 'はじめまして、リンです。よろしくお願いします。',
  ko: '안녕하세요, 저는 린이에요. 만나서 반갑습니다.',
};

type TrialPhase = 'idle' | 'starting' | 'recording' | 'done' | 'denied' | 'error';

export interface TryWithoutKeyProps {
  isOpen: boolean;
  onClose: () => void;
  /** Opens the key vault / wizard after the learner is convinced; the trial closes first. */
  onOpenKeyVault: () => void;
}

function cancelBrowserSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis?.cancel?.();
  }
}

/**
 * "Nói thử không cần key" (`OD-04`, `UX-BM-02`): listen to a sample, record yourself and hear it
 * back. 100% local: Shared Core `TurnWavRecorder` through the audio engine, `speechSynthesis`
 * for the sample, no `MediaRecorder`, no network request (`BR-07`, `BR-09`, `ADR-002`).
 */
export function TryWithoutKey({ isOpen, onClose, onOpenKeyVault }: TryWithoutKeyProps) {
  const language = useAppStore((s) => s.settings.preferredLanguage);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const [phase, setPhase] = useState<TrialPhase>('idle');
  const [clip, setClip] = useState<CompletedTurnWav | null>(null);
  const [noAudio, setNoAudio] = useState(false);
  const [noVoice, setNoVoice] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const recorderRef = useRef<TrialRecorder | null>(null);
  const autoStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  const phrase = TRIAL_PHRASES[language] ?? TRIAL_PHRASES.en;
  const phraseLang = TRIAL_PHRASES[language] ? language : 'en';
  const bcp47 = useMemo(
    () => languageRegistry.getProfile(phraseLang)?.bcp47 ?? FALLBACK_SPEECH_BCP47,
    [languageRegistry, phraseLang],
  );

  const clearAutoStop = () => {
    if (autoStopRef.current) {
      clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
  };

  useEffect(
    () => () => {
      clearAutoStop();
      recorderRef.current?.cancel();
      cancelBrowserSpeech();
    },
    [],
  );

  const finish = async () => {
    clearAutoStop();
    const recorder = recorderRef.current;
    if (!recorder) {
      return;
    }
    const result = await recorder.stop();
    setClip(result);
    setNoAudio(result === null);
    setPhase('done');
  };

  const handleRecord = () => {
    // Everything audio-related starts synchronously here, inside the click.
    cancelBrowserSpeech();
    const audio = useAppStore.getState().adapters?.audio;
    if (!audio) {
      setPhase('error');
      return;
    }
    recorderRef.current ??= createTrialRecorder(audio, {
      onAutoStop: () => {
        void finish();
      },
    });
    const startPromise = recorderRef.current.start();
    setClip(null);
    setNoAudio(false);
    setPhase('starting');
    void startPromise.then((result) => {
      if (result === 'recording') {
        setPhase('recording');
        autoStopRef.current = setTimeout(() => {
          void finish();
        }, TRIAL_MAX_SECONDS * 1000);
      } else if (result === 'denied') {
        setPhase('denied');
      } else if (result === 'error') {
        setPhase('error');
      }
    });
  };

  const handlePlayback = () => {
    if (!clip || !recorderRef.current) {
      return;
    }
    setIsPlaying(true);
    void recorderRef.current
      .play(clip)
      .catch(() => undefined)
      .finally(() => setIsPlaying(false));
  };

  const isRecording = phase === 'recording' || phase === 'starting';
  const statusText =
    phase === 'recording'
      ? t('uxOnboarding.trial.recording', { seconds: TRIAL_MAX_SECONDS })
      : phase === 'denied'
        ? t('uxOnboarding.trial.denied')
        : phase === 'error'
          ? t('uxOnboarding.trial.error')
          : phase === 'done'
            ? noAudio
              ? t('uxOnboarding.trial.noAudio')
              : t('uxOnboarding.trial.result', { seconds: Math.round(clip?.durationSec ?? 0) })
            : null;

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('uxOnboarding.trial.title')}
      closeLabel={t('uxOnboarding.trial.close')}
      closeButtonRef={closeRef}
      dialogTestId="try-without-key"
      bodyClassName="flex flex-col gap-4"
      footer={
        <div className="flex w-full justify-end">
          <Button
            variant="primary"
            data-testid="trial-add-key-cta"
            onClick={() => {
              onClose();
              onOpenKeyVault();
            }}
          >
            {t('uxOnboarding.trial.ctaKey')}
          </Button>
        </div>
      }
    >
      <p className="text-sm text-[var(--text-secondary)]">{t('uxOnboarding.trial.intro')}</p>

      <div className="flex flex-col gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
        <span className="text-xs font-semibold text-[var(--text-secondary)]">
          {t('uxOnboarding.trial.phraseLabel')}
        </span>
        <p lang={phraseLang} data-testid="trial-phrase" className="text-lg font-semibold">
          {phrase}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button
          variant="secondary"
          data-testid="trial-listen-btn"
          disabled={isRecording}
          onClick={() => setNoVoice(speakSampleWithBrowserTts(phrase, bcp47) !== 'started')}
        >
          <Volume2 className="h-4 w-4" aria-hidden="true" />
          <span>{t('uxOnboarding.trial.listen')}</span>
        </Button>
        {noVoice && (
          <p
            role="status"
            data-testid="trial-no-voice"
            className="text-xs text-[var(--state-waiting)] sm:col-span-2"
          >
            {t('uxOnboarding.trial.noVoice')}
          </p>
        )}
        {isRecording ? (
          <Button
            variant="danger"
            data-testid="trial-stop-btn"
            disabled={phase === 'starting'}
            onClick={() => {
              void finish();
            }}
          >
            <Square className="h-4 w-4" aria-hidden="true" />
            <span>{t('uxOnboarding.trial.stop')}</span>
          </Button>
        ) : (
          <Button variant="primary" data-testid="trial-record-btn" onClick={handleRecord}>
            <Mic className="h-4 w-4" aria-hidden="true" />
            <span>
              {phase === 'done' ? t('uxOnboarding.trial.again') : t('uxOnboarding.trial.record')}
            </span>
          </Button>
        )}
      </div>

      {statusText && (
        <p
          role="status"
          data-testid="trial-status"
          className="text-sm font-medium text-[var(--text-primary)]"
        >
          {statusText}
        </p>
      )}

      {clip && (
        <Button
          variant="secondary"
          data-testid="trial-playback-btn"
          disabled={isPlaying}
          onClick={handlePlayback}
        >
          <Play className="h-4 w-4" aria-hidden="true" />
          <span>
            {isPlaying ? t('uxOnboarding.trial.playing') : t('uxOnboarding.trial.playback')}
          </span>
        </Button>
      )}
    </Sheet>
  );
}

export default TryWithoutKey;
