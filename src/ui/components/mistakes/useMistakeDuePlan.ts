import { useMemo } from 'react';
import {
  buildDailySpeakingPlan,
  type DailyPlanItem,
} from '../../../core/scoring/DailySpeakingPlanner';
import { isMistakeDue } from '../../../core/scoring/MistakeBankManager';
import type { LanguageCode } from '../../../core/storage/types';
import { useAppStore } from '../../../state/appStore';

/** Rough speaking time per mistake in a due drill, used only for the "~X phút" hint. */
const MINUTES_PER_DUE_MISTAKE = 1.5;
const MAX_DRILL_MISTAKES = 4;

export interface MistakeDuePlan {
  language: LanguageCode;
  dueCount: number;
  minutes: number;
  /** `plan-drill-mistakes` of the daily planner (`UX-DBF-24`); `null` when nothing is due. */
  item: DailyPlanItem | null;
}

/**
 * Due-today summary for the Mistake Bank. Reuses the planner's `plan-drill-mistakes` item so the
 * bar, Home and Debrief launch the same drill. Picks the language filter, otherwise the language
 * with the most due mistakes (ties go to the learner's preferred language).
 */
export function useMistakeDuePlan(languageFilter: string): MistakeDuePlan | null {
  const mistakes = useAppStore((s) => s.mistakes);
  const sessions = useAppStore((s) => s.sessions);
  const phrasebook = useAppStore((s) => s.phrasebook);
  const settings = useAppStore((s) => s.settings);

  return useMemo(() => {
    const now = Date.now();
    const dueByLanguage = new Map<LanguageCode, number>();
    for (const entry of mistakes) {
      if (isMistakeDue(entry, now)) {
        dueByLanguage.set(entry.language, (dueByLanguage.get(entry.language) ?? 0) + 1);
      }
    }
    let language: LanguageCode | null = null;
    if (languageFilter !== 'all') {
      language = dueByLanguage.has(languageFilter) ? languageFilter : null;
    } else {
      let best = 0;
      for (const [code, count] of dueByLanguage) {
        if (count > best || (count === best && code === settings.preferredLanguage)) {
          best = count;
          language = code;
        }
      }
    }
    if (!language) {
      return null;
    }
    const latest = sessions
      .filter((s) => s.deletedAt == null && s.language === language)
      .sort((a, b) => b.createdAt - a.createdAt)[0];
    const plan = buildDailySpeakingPlan({
      language,
      preferredTrack: latest?.track ?? settings.preferredTrack,
      preferredBand: latest?.targetBand ?? settings.preferredBand,
      sessions,
      mistakes,
      phrasebook,
      studyPathPack: null,
      completedLessonIds: [],
      now,
    });
    const track =
      latest?.track ??
      (language === settings.preferredLanguage ? settings.preferredTrack : undefined);
    const found = [plan.primary, ...plan.quickDrills].find(
      (entry) => entry?.id === 'plan-drill-mistakes',
    );
    const item: DailyPlanItem | null = found ? { ...found, ...(track ? { track } : {}) } : null;
    const dueCount = dueByLanguage.get(language) ?? 0;
    return {
      language,
      dueCount,
      minutes: Math.max(
        1,
        Math.round(Math.min(dueCount, MAX_DRILL_MISTAKES) * MINUTES_PER_DUE_MISTAKE),
      ),
      item,
    };
  }, [languageFilter, mistakes, phrasebook, sessions, settings]);
}
