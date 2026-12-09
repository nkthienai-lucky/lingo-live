import { useCallback, useState } from 'react';
import type { AppSettings } from '../../../core/storage/types';
import { useAppStore } from '../../../state/appStore';
import { formatUiError } from '../../utils/formatUiError';

/** Persists a preference patch and keeps the failure next to the control that caused it. */
export function usePreferenceUpdate() {
  const updateSettings = useAppStore((s) => s.updateSettings);
  const [error, setError] = useState<string | null>(null);
  const apply = useCallback(
    async (patch: Partial<AppSettings>) => {
      setError(null);
      try {
        await updateSettings(patch);
      } catch (err) {
        setError(formatUiError(err));
      }
    },
    [updateSettings],
  );
  return { apply, error };
}
