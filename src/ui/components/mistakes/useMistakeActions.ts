import { useEffect, useRef, useState } from 'react';
import type { MistakeEntry } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { launchPlanItem } from '../../../state/debriefActions';
import {
  DISMISS_UNDO_MS,
  dismissMistake,
  restoreDismissedMistake,
} from '../../../state/mistakeReview';
import { launchMistakeRetryDrill, type RetryDrillResult } from '../../../state/retryDrill';
import { useKeyGuard } from '../../hooks/useKeyGuard';
import { formatUiError } from '../../utils/formatUiError';
import type { MistakeDuePlan } from './useMistakeDuePlan';
import '../../../locales/lazy/uxReview';

interface ItemError {
  id: string;
  message: string;
}

function describeLaunch(result: RetryDrillResult): string | null {
  switch (result) {
    case 'busy':
      return t('uxReview.errors.busy');
    case 'no_key':
      return t('uxReview.errors.keyRequired');
    case 'empty':
      return t('uxReview.errors.noSentence');
    default:
      return null;
  }
}

/**
 * Action state of the Mistake Bank: Retry Drill, "review due now", "not a mistake" with a 5 s
 * Undo, and 2-step delete. Errors are kept per card (`itemError`) apart from list-level ones
 * (`panelError`) so a failure shows next to the button that caused it (`UX-DBF-28`).
 */
export function useMistakeActions(
  mistakes: ReadonlyArray<MistakeEntry>,
  plan: MistakeDuePlan | null,
  onOpenKeyVault?: () => void,
) {
  const deleteMistake = useAppStore((s) => s.deleteMistake);
  const { requireKey } = useKeyGuard(onOpenKeyVault);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [itemError, setItemError] = useState<ItemError | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [undoId, setUndoId] = useState<string | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (undoTimerRef.current) {
        clearTimeout(undoTimerRef.current);
      }
    },
    [],
  );

  const fail = (id: string, message: string) => setItemError({ id, message });

  const retry = (id: string) => {
    const mistake = mistakes.find((m) => m.id === id);
    setItemError(null);
    if (!mistake || !requireKey((message) => fail(id, message))) {
      return;
    }
    const message = describeLaunch(launchMistakeRetryDrill(mistake));
    if (message) {
      fail(id, message);
    }
  };

  const startDue = async () => {
    if (!plan?.item) {
      return;
    }
    setPanelError(null);
    if (!requireKey(setPanelError)) {
      return;
    }
    const result = await launchPlanItem(plan.item);
    if (result === 'busy') {
      setPanelError(t('uxReview.errors.busy'));
    } else if (result === 'insecure') {
      setPanelError(t('uxReview.errors.insecure'));
    } else if (result === 'no_key') {
      setPanelError(t('uxReview.errors.keyRequired'));
    }
  };

  const dismiss = async (id: string) => {
    setItemError(null);
    try {
      await dismissMistake(id);
    } catch (err) {
      fail(id, formatUiError(err));
      return;
    }
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
    }
    setUndoId(id);
    undoTimerRef.current = setTimeout(() => setUndoId(null), DISMISS_UNDO_MS);
  };

  const restore = async (id: string) => {
    setItemError(null);
    try {
      await restoreDismissedMistake(id);
      setUndoId((current) => (current === id ? null : current));
    } catch (err) {
      fail(id, formatUiError(err));
    }
  };

  const confirmDelete = async (id: string) => {
    if (deletingId !== null) {
      return;
    }
    setItemError(null);
    setDeletingId(id);
    try {
      await deleteMistake(id);
      setConfirmDeleteId(null);
    } catch (err) {
      fail(id, formatUiError(err));
    } finally {
      setDeletingId(null);
    }
  };

  return {
    confirmDeleteId,
    deletingId,
    itemError,
    panelError,
    setPanelError,
    undoId,
    retry,
    startDue,
    dismiss,
    restore,
    confirmDelete,
    askDelete: (id: string) => {
      setItemError(null);
      setConfirmDeleteId(id);
    },
    cancelDelete: () => {
      setItemError(null);
      setConfirmDeleteId(null);
    },
  };
}
