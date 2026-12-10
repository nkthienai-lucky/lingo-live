import { isPhonologicalMistakeCategory, makeMistakeKey } from '../core/scoring/MistakeBankManager';
import type {
  AppSettings,
  LanguageCode,
  MistakeEntry,
  SessionRecord,
  TrackId,
  TrainingMode,
} from '../core/storage/types';
import { useAppStore } from './appStore';
import { useSessionStore } from './sessionStore';

/**
 * Shared "Retry Drill" launcher (`UX-DBF-25`): Mistake Bank, Weakness Radar and any other review
 * surface start a drill through here so the level (`track` / `targetBand`) is always set instead
 * of silently falling back to whatever Home last selected.
 */

export type RetryDrillResult = 'started' | 'no_key' | 'busy' | 'empty';

export interface RetryDrillContext {
  track?: TrackId;
  targetBand?: string;
  situationId?: string;
}

export interface RetryDrillRequest extends RetryDrillContext {
  language: LanguageCode;
  mode: TrainingMode;
  sentences: ReadonlyArray<string>;
  mistakeIds: ReadonlyArray<string>;
}

function sessionMentions(session: SessionRecord, mistake: MistakeEntry): boolean {
  if (session.injectedMistakeIds.includes(mistake.id)) {
    return true;
  }
  const key = makeMistakeKey(mistake.language, mistake.category, mistake.patternSummary);
  return (session.evaluation?.extractedMistakes ?? []).some(
    (item) => makeMistakeKey(mistake.language, item.category, item.patternSummary) === key,
  );
}

/**
 * Level for drilling `mistake`: the session it came from (or, failing that, the latest session in
 * that language), otherwise the learner's saved preference when it is the same language. When
 * nothing is known the fields are omitted rather than guessed for a different language.
 */
export function resolveRetryContext(
  mistake: MistakeEntry,
  sessions: ReadonlyArray<SessionRecord>,
  settings: Pick<AppSettings, 'preferredLanguage' | 'preferredTrack' | 'preferredBand'>,
): RetryDrillContext {
  const sameLanguage = sessions
    .filter((s) => s.deletedAt == null && s.language === mistake.language)
    .sort((a, b) => b.createdAt - a.createdAt);
  const source = sameLanguage.find((s) => sessionMentions(s, mistake)) ?? sameLanguage[0];
  if (source) {
    return {
      track: source.track,
      targetBand: source.targetBand,
      ...(source.situationId ? { situationId: source.situationId } : {}),
    };
  }
  if (settings.preferredLanguage === mistake.language) {
    return { track: settings.preferredTrack, targetBand: settings.preferredBand };
  }
  return {};
}

/** Drill mode for a mistake: sound/tone/pitch problems get a pronunciation drill, the rest Coach. */
export function drillModeForMistake(mistake: MistakeEntry): TrainingMode {
  return isPhonologicalMistakeCategory(mistake.category) ? 'pronunciation' : 'coach';
}

function unlockAudio(): void {
  void useAppStore
    .getState()
    .adapters?.audio.initOnUserGesture()
    .catch(() => undefined);
}

/**
 * Starts a drill. Must run inside the click handler: it unlocks the `AudioContext` synchronously
 * before anything else (`ADR-002`, iOS Safari). Refuses without an active key and while a
 * background evaluation runs (starting then would drop its result).
 */
export function launchRetryDrill(request: RetryDrillRequest): RetryDrillResult {
  unlockAudio();
  const app = useAppStore.getState();
  if (!app.apiKeys.some((item) => item.id === app.activeKeyId || item.isActive)) {
    return 'no_key';
  }
  if (useSessionStore.getState().sessionState === 'Evaluating') {
    return 'busy';
  }
  const sentences = request.sentences.map((s) => s.trim()).filter(Boolean);
  if (request.mode === 'pronunciation' && sentences.length === 0) {
    return 'empty';
  }
  void useSessionStore.getState().startSession({
    language: request.language,
    mode: request.mode,
    ...(request.track ? { track: request.track } : {}),
    ...(request.targetBand ? { targetBand: request.targetBand } : {}),
    ...(request.situationId ? { situationId: request.situationId } : {}),
    targetMistakeIds: [...request.mistakeIds],
    ...(sentences.length > 0 ? { targetSentences: sentences } : {}),
  });
  app.setActiveScreen('stage');
  return 'started';
}

/** Retry Drill for one Mistake Bank entry (`UX-DBF-25`). */
export function launchMistakeRetryDrill(mistake: MistakeEntry): RetryDrillResult {
  const app = useAppStore.getState();
  return launchRetryDrill({
    language: mistake.language,
    mode: drillModeForMistake(mistake),
    sentences: [mistake.correctedUtterance],
    mistakeIds: [mistake.id],
    ...resolveRetryContext(mistake, app.sessions, app.settings),
  });
}
