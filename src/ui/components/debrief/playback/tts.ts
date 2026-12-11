import { stripJaRubyAnnotations } from '../../../../core/languages/JaRubyParser';
import { claimPlayback } from './playbackCoordinator';

export type TtsStatus = 'started' | 'unsupported' | 'no_voice';

function getSynth(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !window.speechSynthesis) {
    return null;
  }
  return window.speechSynthesis;
}

function primarySubtag(bcp47: string): string {
  return bcp47.replace('_', '-').split('-')[0]!.toLowerCase();
}

/**
 * Whether the device has a system voice for `bcp47`: `true`/`false`, or `null` while the voice list
 * has not loaded yet (some browsers fill it asynchronously, so "unknown" must not block playback).
 */
export function hasSystemVoice(bcp47: string): boolean | null {
  const synth = getSynth();
  if (!synth || typeof synth.getVoices !== 'function') {
    return null;
  }
  const voices = synth.getVoices();
  if (voices.length === 0) {
    return null;
  }
  const wanted = primarySubtag(bcp47);
  return voices.some((voice) => primarySubtag(voice.lang || '') === wanted);
}

export interface SpeakOptions {
  text: string;
  bcp47: string;
  rate?: number;
  stripRuby?: boolean;
  onEnd?: () => void;
}

/**
 * Speaks `text` with the system voice and claims the single playback slot. Returns `no_voice`
 * (instead of staying silent) when the device has no voice for the language (`UX-DBF-20`).
 */
export function speakSample(options: SpeakOptions): TtsStatus {
  const synth = getSynth();
  const Ctor = window.SpeechSynthesisUtterance ?? globalThis.SpeechSynthesisUtterance;
  if (!synth || typeof Ctor !== 'function') {
    return 'unsupported';
  }
  if (hasSystemVoice(options.bcp47) === false) {
    return 'no_voice';
  }
  const text = (options.stripRuby ? stripJaRubyAnnotations(options.text) : options.text).trim();
  if (!text) {
    return 'unsupported';
  }
  let finished = false;
  const release = claimPlayback(() => {
    finished = true;
    try {
      synth.cancel();
    } catch {
      // Ignore engines that throw on cancel.
    }
  });
  const done = () => {
    if (finished) {
      return;
    }
    finished = true;
    release();
    options.onEnd?.();
  };
  try {
    synth.cancel();
    const utterance = new Ctor(text);
    utterance.lang = options.bcp47;
    utterance.rate = options.rate ?? 1;
    utterance.onend = done;
    utterance.onerror = done;
    synth.speak(utterance);
  } catch {
    done();
    return 'unsupported';
  }
  return 'started';
}
