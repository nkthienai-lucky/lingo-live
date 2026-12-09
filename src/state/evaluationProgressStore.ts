import { create } from 'zustand';

/** Real stages of one evaluator run (`UX-DBF-16`); they only ever advance forward. */
export type EvaluationPhase = 'preparing' | 'sending' | 'scoring' | 'saving';

const PHASE_ORDER: Record<EvaluationPhase, number> = {
  preparing: 0,
  sending: 1,
  scoring: 2,
  saving: 3,
};

export interface EvaluationProgressState {
  active: boolean;
  startedAtMs: number | null;
  phase: EvaluationPhase;
  /** Clips actually sent to the evaluator (0 for a text-only run). */
  clipCount: number;
  clipBytes: number;
  quickViewRequested: boolean;
}

export type EvaluationStepId = 'prepare' | 'send' | 'score' | 'save';

export interface EvaluationStep {
  id: EvaluationStepId;
  status: 'done' | 'active' | 'pending';
  /** Only meaningful for `prepare`: whether audio clips are part of this run. */
  audio?: boolean;
  clipCount?: number;
  clipBytes?: number;
}

const INITIAL_STATE: EvaluationProgressState = {
  active: false,
  startedAtMs: null,
  phase: 'preparing',
  clipCount: 0,
  clipBytes: 0,
  quickViewRequested: false,
};

export const useEvaluationProgressStore = create<EvaluationProgressState>(() => ({
  ...INITIAL_STATE,
}));

let controller: AbortController | null = null;
let activeToken = 0;

export interface EvaluationRunHandle {
  signal: AbortSignal;
  /** Identifies this run so a stale run cannot end a newer one. */
  token: number;
}

/** Marks a new evaluator run as started; the previous run (if any) is superseded. */
export function beginEvaluation(startedAtMs: number = Date.now()): EvaluationRunHandle {
  controller = new AbortController();
  activeToken += 1;
  useEvaluationProgressStore.setState({
    ...INITIAL_STATE,
    active: true,
    startedAtMs,
  });
  return { signal: controller.signal, token: activeToken };
}

/** Advances to `phase` (never backwards) and optionally records clip statistics. */
export function setEvaluationPhase(
  phase: EvaluationPhase,
  patch: Partial<Pick<EvaluationProgressState, 'clipCount' | 'clipBytes'>> = {},
): void {
  const current = useEvaluationProgressStore.getState();
  if (!current.active) {
    return;
  }
  const nextPhase = PHASE_ORDER[phase] >= PHASE_ORDER[current.phase] ? phase : current.phase;
  useEvaluationProgressStore.setState({ ...patch, phase: nextPhase });
}

/** Clears the progress state, but only when `token` still owns it. */
export function endEvaluation(token: number): void {
  if (token !== activeToken) {
    return;
  }
  controller = null;
  useEvaluationProgressStore.setState({ ...INITIAL_STATE });
}

/**
 * User chose "quick view from text": aborts the in-flight evaluator request. Only effective while
 * the request is outstanding (`sending`); afterwards the real result is already on its way.
 */
export function requestQuickView(): boolean {
  const current = useEvaluationProgressStore.getState();
  if (!current.active || current.phase !== 'sending' || !controller) {
    return false;
  }
  useEvaluationProgressStore.setState({ quickViewRequested: true });
  controller.abort();
  return true;
}

/** Ordered checklist derived from the real phase (no fake always-ticked steps). */
export function getEvaluationSteps(
  state: Pick<EvaluationProgressState, 'phase' | 'clipCount' | 'clipBytes'>,
): EvaluationStep[] {
  const current = PHASE_ORDER[state.phase];
  const statusOf = (index: number): EvaluationStep['status'] =>
    index < current ? 'done' : index === current ? 'active' : 'pending';
  return [
    {
      id: 'prepare',
      status: statusOf(0),
      audio: state.clipCount > 0,
      clipCount: state.clipCount,
      clipBytes: state.clipBytes,
    },
    { id: 'send', status: statusOf(1) },
    { id: 'score', status: statusOf(2) },
    { id: 'save', status: statusOf(3) },
  ];
}

export function resetEvaluationProgressForTesting(): void {
  controller?.abort();
  controller = null;
  activeToken += 1;
  useEvaluationProgressStore.setState({ ...INITIAL_STATE });
}
