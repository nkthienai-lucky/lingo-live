import { useCallback } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import '../../locales/lazy/uxReview';

export interface KeyGuard {
  hasActiveKey: boolean;
  /**
   * Returns `true` when an active Gemini key exists. Otherwise reports the message through
   * `onMissing` (so the caller can show it next to the button that was pressed), opens the
   * Key Vault when provided, and returns `false`.
   */
  requireKey: (onMissing?: (message: string) => void) => boolean;
}

/** Shared "needs an active API key" guard for review/launch buttons (`UX-DBF-28`, `UX-DBF-46`). */
export function useKeyGuard(onOpenKeyVault?: () => void): KeyGuard {
  const hasActiveKey = useAppStore((s) =>
    s.apiKeys.some((item) => item.id === s.activeKeyId || item.isActive),
  );
  const requireKey = useCallback(
    (onMissing?: (message: string) => void) => {
      if (hasActiveKey) {
        return true;
      }
      onMissing?.(t('uxReview.errors.keyRequired'));
      onOpenKeyVault?.();
      return false;
    },
    [hasActiveKey, onOpenKeyVault],
  );
  return { hasActiveKey, requireKey };
}
