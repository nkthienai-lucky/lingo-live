import type { LanguageRegistry } from '../../core/languages/LanguageRegistry';
import type { LanguageCode, LanguageProfile, TrainingMode } from '../../core/storage/types';
import { t } from '../../locales';
import { useSessionStore } from '../../state/sessionStore';

/** Translates a `LearningTrack` identifier into a localized Vietnamese display label. */
export function formatTrackLabel(track: string): string {
  switch (track) {
    case 'beginner':
      return t('components.quickSetupBar.tracks.beginner');
    case 'everyday':
      return t('components.quickSetupBar.tracks.everyday');
    case 'workplace':
      return t('components.quickSetupBar.tracks.workplace');
    case 'exam':
      return t('components.quickSetupBar.tracks.exam');
    case 'byo':
      return t('components.quickSetupBar.tracks.byo');
    default:
      return track;
  }
}

/** Translates a `TrainingMode` identifier into a localized Vietnamese display label. */
export function formatTrainingModeLabel(mode: TrainingMode | string): string {
  switch (mode) {
    case 'roleplay':
      return t('components.quickSetupBar.modes.roleplay');
    case 'coach':
      return t('components.quickSetupBar.modes.coach');
    case 'shadowing':
      return t('components.quickSetupBar.modes.shadowing');
    case 'diary':
      return t('components.quickSetupBar.modes.diary');
    case 'drill_432':
      return t('components.quickSetupBar.modes.drill_432');
    case 'debate':
      return t('components.quickSetupBar.modes.debate');
    case 'interpret':
      return t('components.quickSetupBar.modes.interpret');
    case 'exam_sim':
      return t('components.quickSetupBar.modes.exam_sim');
    case 'reflex':
      return t('components.quickSetupBar.modes.reflex');
    case 'pronunciation':
      return t('components.quickSetupBar.modes.pronunciation');
    case 'retell':
      return t('components.quickSetupBar.modes.retell');
    case 'placement':
      return 'Quick Placement';
    default:
      return mode;
  }
}

/** Returns the `phoneticsMode` configured for `language`, falling back cleanly for built-ins. */
export function getLanguagePhoneticsMode(
  registry: LanguageRegistry,
  language: LanguageCode,
): LanguageProfile['phoneticsMode'] {
  const profile = registry.getProfile(language);
  if (profile) {
    return profile.phoneticsMode;
  }
  if (language === 'ja') {
    return 'ruby_ast';
  }
  if (language === 'zh') {
    return 'pinyin_lazy';
  }
  if (language === 'ko') {
    return 'hangul_rr';
  }
  return 'none';
}

/** Returns `true` when `language` uses `{kanji|kana}` Furigana ruby annotations. */
export function isRubyAstLanguage(registry: LanguageRegistry, language: LanguageCode): boolean {
  return getLanguagePhoneticsMode(registry, language) === 'ruby_ast';
}

/** Returns the HTML `lang` attribute for rendered Latin phonetics (`zh-Latn-pinyin` / `ko-Latn`), or `undefined`. */
export function getPhoneticsLangAttr(
  registry: LanguageRegistry,
  language: LanguageCode,
): string | undefined {
  const mode = getLanguagePhoneticsMode(registry, language);
  // Latin-script phonetics must not carry the CJK/Hangul language tag (`UX-DS-14`): screen readers
  // would pronounce pinyin/romaja with a Chinese/Korean voice and the CJK font stack would apply.
  if (mode === 'pinyin_lazy') {
    return 'zh-Latn-pinyin';
  }
  if (mode === 'hangul_rr') {
    return 'ko-Latn';
  }
  return undefined;
}

/** Resolves the speech pace unit (`WPM` / `SPM` / `CPM`) from `LanguageProfile` or recorded value. */
export function formatSpeedUnit(
  registry: LanguageRegistry,
  language: LanguageCode,
  fallbackUnit?: 'wpm' | 'spm' | 'cpm',
): 'WPM' | 'SPM' | 'CPM' {
  const unit = fallbackUnit ?? registry.getProfile(language)?.speedUnit ?? 'wpm';
  return unit.toUpperCase() as 'WPM' | 'SPM' | 'CPM';
}

/** Upper bound for holding the mic closed when the engine never reports `end`/`error`. */
const SAMPLE_TTS_HOLD_TIMEOUT_MS = 45_000;

/**
 * Speaks a short target-language sample phrase via browser `speechSynthesis` when supported.
 *
 * `speechSynthesis` bypasses `AudioEngine`, so `isPlaying()` is false while it speaks and the
 * sample would leak into the Turn WAV (`BR-07`, `UX-STG-08`, `UX-MODE-19`). In a `Ready` session
 * the capture gate is therefore held closed until `end`/`error` (or a safety timeout) through
 * `suspendMicGate`, which re-syncs the gate to whatever the session state dictates afterwards.
 * Outside a live session nothing about the mic is touched.
 */
export function speakSampleWithBrowserTts(
  text: string,
  bcp47: string,
  options: { rate?: number } = {},
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !window.speechSynthesis) {
    return;
  }
  const UtteranceCtor = window.SpeechSynthesisUtterance ?? globalThis.SpeechSynthesisUtterance;
  if (typeof UtteranceCtor !== 'function') {
    return;
  }
  const session = useSessionStore.getState();
  const releaseMic = session.sessionState === 'Ready' ? session.suspendMicGate('sample_tts') : null;
  let safetyTimer: ReturnType<typeof setTimeout> | null = null;
  let released = false;
  const release = () => {
    if (released) {
      return;
    }
    released = true;
    if (safetyTimer !== null) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
    releaseMic?.();
  };
  try {
    window.speechSynthesis.cancel();
    const utterance = new UtteranceCtor(text);
    utterance.lang = bcp47;
    if (options.rate !== undefined) {
      utterance.rate = options.rate;
    }
    if (releaseMic) {
      utterance.onend = release;
      utterance.onerror = release;
      safetyTimer = setTimeout(release, SAMPLE_TTS_HOLD_TIMEOUT_MS);
    }
    window.speechSynthesis.speak(utterance);
  } catch {
    // Gracefully ignore speechSynthesis failures on unsupported environments.
    release();
  }
}
