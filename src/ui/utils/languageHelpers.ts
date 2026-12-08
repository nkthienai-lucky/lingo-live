import type { LanguageRegistry } from '../../core/languages/LanguageRegistry';
import type { LanguageCode, LanguageProfile, TrainingMode } from '../../core/storage/types';
import { t } from '../../locales';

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

/** Returns the HTML `lang` attribute appropriate for rendered phonetics (`zh` / `ko`), or `undefined`. */
export function getPhoneticsLangAttr(
  registry: LanguageRegistry,
  language: LanguageCode,
): string | undefined {
  const mode = getLanguagePhoneticsMode(registry, language);
  if (mode === 'pinyin_lazy') {
    return 'zh';
  }
  if (mode === 'hangul_rr') {
    return 'ko';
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

/** Speaks a short target-language sample phrase via browser `speechSynthesis` when supported. */
export function speakSampleWithBrowserTts(text: string, bcp47: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !window.speechSynthesis) {
    return;
  }
  const UtteranceCtor = window.SpeechSynthesisUtterance ?? globalThis.SpeechSynthesisUtterance;
  if (typeof UtteranceCtor !== 'function') {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new UtteranceCtor(text);
    utterance.lang = bcp47;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Gracefully ignore speechSynthesis failures on unsupported environments.
  }
}
