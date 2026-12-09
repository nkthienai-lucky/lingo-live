import { resolveUxSettings } from '../core/storage/uxSettingsDefaults';
import { useAppStore } from './appStore';

/**
 * Applies "Gia hạn thời gian luyện" (x1 / x1.5 / x2) to a practice countdown (Diary, 4-3-2).
 * Never call it for Exam Sim: official timings are fixed (`BR-05`).
 */
export function extendDrillSeconds(baseSeconds: number): number {
  const factor = resolveUxSettings(useAppStore.getState().settings).drillTimeExtension;
  return Math.round(baseSeconds * factor);
}
