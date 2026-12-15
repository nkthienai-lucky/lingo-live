import { useCallback, useEffect, useState } from 'react';
import type { StudyPathPack } from '../../core/storage/types';
import { useAppStore } from '../../state/appStore';

export const BUILTIN_PATH_LANGS: ReadonlySet<string> = new Set(['en', 'zh', 'ja', 'ko']);

export interface StudyPathPackState {
  pack: StudyPathPack | null;
  /** The pack failed to load (not merely "no path for this language"), `UX-NAV-29`. */
  error: boolean;
  retry: () => void;
  /** The language whose path is loaded (non built-in languages fall back to `en`). */
  pathLanguage: string;
  isBuiltinPathLang: boolean;
}

/**
 * Loads the Study Path pack for a language through the pack loader; `null` while loading or when
 * the manifest has no path for it. Shared by Home and the Debrief "what next" card so both agree on
 * the next lesson.
 */
export function useStudyPathPack(language: string): StudyPathPackState {
  const manifest = useAppStore((s) => s.manifest);
  const packLoader = useAppStore((s) => s.packLoader);
  const isBuiltinPathLang = BUILTIN_PATH_LANGS.has(language.toLowerCase());
  const pathLanguage = isBuiltinPathLang ? language.toLowerCase() : 'en';
  // Start from the loader's cache when the pack is already in memory, so returning to Home does not
  // render the hero without the path and then swap it a moment later (`UX-PERF-06`).
  const [pack, setPack] = useState<StudyPathPack | null>(() => {
    const entry = manifest?.studyPaths?.find((item) => item.language === pathLanguage);
    return (entry && packLoader.peekStudyPathPack?.(entry.path)) || null;
  });
  const [error, setError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!packLoader.loadStudyPathPack) {
        return;
      }
      const entry = manifest?.studyPaths?.find((item) => item.language === pathLanguage);
      if (!entry) {
        setPack(null);
        setError(false);
        return;
      }
      try {
        const loaded = await packLoader.loadStudyPathPack(entry.path);
        if (!cancelled) {
          setPack(loaded);
          setError(false);
        }
      } catch {
        if (!cancelled) {
          setPack(null);
          setError(true);
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [manifest, packLoader, pathLanguage, retryTick]);

  const retry = useCallback(() => setRetryTick((tick) => tick + 1), []);
  return { pack, error, retry, pathLanguage, isBuiltinPathLang };
}
