import { ExamControlHeader } from '../ExamControlHeader';
import { Scratchpad } from '../Scratchpad';

export interface ExamStagePanelProps {
  onRequestEndExam: () => void;
}

/**
 * Everything the Stage shows only in Exam Sim (sticky phase bar, stimulus, prompt, scratchpad), kept
 * in one lazy chunk so ordinary speaking sessions never download it and the Stage chunk stays within
 * its budget (`PLAN-UX-V2` §1.6).
 */
export function ExamStagePanel({ onRequestEndExam }: ExamStagePanelProps) {
  return (
    <>
      <ExamControlHeader onRequestEndExam={onRequestEndExam} />
      <Scratchpad />
    </>
  );
}

export default ExamStagePanel;
