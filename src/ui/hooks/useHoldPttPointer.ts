import {
  useCallback,
  useEffect,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { lightImpact } from '../../adapters/shared/haptics';
import { resolveUxSettings } from '../../core/storage/uxSettingsDefaults';
import { useAppStore } from '../../state/appStore';

/** Haptic cue per platform, gated by the "Rung phản hồi" setting (`UX-XC-44`). */
function hapticTap(target: Element | null): void {
  lightImpact(resolveUxSettings(useAppStore.getState().settings).hapticsEnabled, target);
}

export interface UseHoldPttPointerOptions {
  isEnabled: boolean;
  isHoldMode: boolean;
  isToggleMode: boolean;
  isPttPressed: boolean;
  onSetPttPressed: (pressed: boolean) => void;
  onTogglePtt: () => void;
  onHandsFreeToggle?: () => void;
}

/**
 * Shared accessible PTT pointer/click controller (`SPEC-UX-01` §4, `TC-09`, `TC-35`).
 * Manages pointer capture (`setPointerCapture` / `lostpointercapture`), `pointercancel`,
 * `window.blur` and unmount safety release, and platform haptic feedback (`lightImpact`).
 */
export function useHoldPttPointer({
  isEnabled,
  isHoldMode,
  isToggleMode,
  isPttPressed,
  onSetPttPressed,
  onTogglePtt,
  onHandsFreeToggle,
}: UseHoldPttPointerOptions) {
  const pointerHeldRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const isPttPressedRef = useRef(isPttPressed);
  isPttPressedRef.current = isPttPressed;

  const releaseHeldPointerPtt = useCallback(() => {
    if (!isHoldMode) {
      pointerHeldRef.current = false;
      activePointerIdRef.current = null;
      return;
    }
    if (pointerHeldRef.current || isPttPressedRef.current) {
      pointerHeldRef.current = false;
      activePointerIdRef.current = null;
      onSetPttPressed(false);
    }
  }, [isHoldMode, onSetPttPressed]);

  useEffect(() => {
    const handleWindowBlur = () => {
      releaseHeldPointerPtt();
    };
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('blur', handleWindowBlur);
      if (pointerHeldRef.current) {
        pointerHeldRef.current = false;
        activePointerIdRef.current = null;
        onSetPttPressed(false);
      }
    };
  }, [releaseHeldPointerPtt, onSetPttPressed]);

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (!isEnabled || !isHoldMode) {
        return;
      }
      event.preventDefault();
      if (typeof window !== 'undefined') {
        window.getSelection?.()?.removeAllRanges?.();
      }
      pointerHeldRef.current = true;
      activePointerIdRef.current = typeof event.pointerId === 'number' ? event.pointerId : null;
      if (typeof event.pointerId === 'number') {
        try {
          event.currentTarget.setPointerCapture?.(event.pointerId);
        } catch {
          // Ignore synthetic pointerId capture failures in test/unsupported environments.
        }
      }
      hapticTap(event.currentTarget);
      onSetPttPressed(true);
    },
    [isEnabled, isHoldMode, onSetPttPressed],
  );

  const handleContextMenu = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>) => {
      if (isHoldMode) {
        event.preventDefault();
      }
    },
    [isHoldMode],
  );

  const handlePointerRelease = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (
        activePointerIdRef.current !== null &&
        typeof event.pointerId === 'number' &&
        event.pointerId !== activePointerIdRef.current
      ) {
        return;
      }
      if (typeof event.pointerId === 'number') {
        try {
          if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
            event.currentTarget.releasePointerCapture?.(event.pointerId);
          }
        } catch {
          // Ignore release errors when pointer capture was already dropped.
        }
      }
      releaseHeldPointerPtt();
    },
    [releaseHeldPointerPtt],
  );

  const handleClick = useCallback(
    (event?: ReactMouseEvent<HTMLButtonElement>) => {
      if (!isEnabled || isHoldMode) {
        return;
      }
      hapticTap(event?.currentTarget ?? null);
      if (isToggleMode) {
        onTogglePtt();
        return;
      }
      onHandsFreeToggle?.();
    },
    [isEnabled, isHoldMode, isToggleMode, onTogglePtt, onHandsFreeToggle],
  );

  return {
    handlePointerDown,
    handlePointerRelease,
    releaseHeldPointerPtt,
    handleClick,
    handleContextMenu,
  };
}
