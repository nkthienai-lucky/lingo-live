import '../../../locales/lazy/drill';
import { Scale } from 'lucide-react';
import { useState } from 'react';
import type { LanguageCode } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { isRubyAstLanguage } from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';
import { useTimerAnnouncer } from '../../hooks/useTimerAnnouncer';
import { PhaseAnnouncer } from '../mode/PhaseAnnouncer';
import { PhaseBar, type PhaseAction } from '../mode/PhaseBar';
import { isAdvancedDebateBand } from './debateBands';

interface ConnectorChip {
  phrase: string;
  hintVi: string;
}

const DEBATE_STAGE_KEYS = [
  'uxDrill.debate.stageOpening',
  'uxDrill.debate.stageRebuttal',
  'uxDrill.debate.stageClosing',
] as const;

/** A debate round is about six learner turns (opening, rebuttals, closing); a guide, not a limit. */
const DEBATE_TARGET_TURNS = 6;

function getDiscourseConnectors(language: LanguageCode, targetBand: string): ConnectorChip[] {
  const advanced = isAdvancedDebateBand(targetBand);
  switch (language) {
    case 'zh':
      return advanced
        ? [
            { phrase: '不可否认的是，', hintVi: 'Nhượng bộ: Không thể phủ nhận rằng...' },
            {
              phrase: '然而从另一方面来看，',
              hintVi: 'Phản biện: Tuy nhiên xét ở khía cạnh khác...',
            },
            { phrase: '更具体地说，', hintVi: 'Dẫn chứng: Nói cụ thể hơn là...' },
            { phrase: '综上所述，', hintVi: 'Kết luận: Tóm lại là...' },
          ]
        : [
            { phrase: '我认为', hintVi: 'Mở bài: Tôi cho rằng...' },
            { phrase: '首先，', hintVi: 'Luận điểm 1: Đầu tiên...' },
            { phrase: '但是，', hintVi: 'Phản biện: Nhưng...' },
            { phrase: '所以，', hintVi: 'Kết luận: Vì vậy...' },
          ];
    case 'ja':
      return advanced
        ? [
            { phrase: '{確|たし}かに〜ですが、', hintVi: 'Nhượng bộ: Đúng là... nhưng' },
            { phrase: '{一方|いっぽう}で、', hintVi: 'Phản biện: Mặt khác...' },
            { phrase: '{具体的|ぐたいてき}には、', hintVi: 'Dẫn chứng: Cụ thể là...' },
            { phrase: '{結論|けつろん}として、', hintVi: 'Kết luận: Kết luận lại...' },
          ]
        : [
            { phrase: '{私|わたし}は〜と{思|おも}います。', hintVi: 'Mở bài: Tôi nghĩ là...' },
            { phrase: 'まず、', hintVi: 'Luận điểm 1: Trước hết...' },
            { phrase: 'しかし、', hintVi: 'Phản biện: Tuy nhiên...' },
            { phrase: '{例|たと}えば、', hintVi: 'Ví dụ: Chẳng hạn như...' },
          ];
    case 'ko':
      return advanced
        ? [
            { phrase: '물론 ~지만,', hintVi: 'Nhượng bộ: Tất nhiên là... nhưng' },
            { phrase: '반면에,', hintVi: 'Phản biện: Ngược lại...' },
            { phrase: '구체적으로 보면,', hintVi: 'Dẫn chứng: Xét cụ thể thì...' },
            { phrase: '결론적으로,', hintVi: 'Kết luận: Tóm lại...' },
          ]
        : [
            { phrase: '제 생각에는', hintVi: 'Mở bài: Theo suy nghĩ của tôi...' },
            { phrase: '먼저,', hintVi: 'Luận điểm 1: Trước tiên...' },
            { phrase: '하지만,', hintVi: 'Phản biện: Nhưng mà...' },
            { phrase: '예를 들어,', hintVi: 'Ví dụ: Ví dụ như...' },
          ];
    case 'en':
    default:
      return advanced
        ? [
            { phrase: 'Admittedly,', hintVi: 'Nhượng bộ: Phải thừa nhận rằng...' },
            { phrase: 'On the contrary,', hintVi: 'Phản biện: Trái lại...' },
            { phrase: 'To substantiate this,', hintVi: 'Dẫn chứng: Để chứng minh điều này...' },
            { phrase: 'In conclusion,', hintVi: 'Kết luận: Tóm lại...' },
          ]
        : [
            { phrase: 'In my opinion,', hintVi: 'Mở bài: Theo quan điểm của tôi...' },
            { phrase: 'First of all,', hintVi: 'Luận điểm 1: Trước hết...' },
            { phrase: 'However,', hintVi: 'Phản biện: Tuy nhiên...' },
            { phrase: 'For example,', hintVi: 'Ví dụ: Ví dụ như...' },
          ];
  }
}

/**
 * Lazy-loaded Stage panel for `debate` mode (`FR-16`):
 * pins the Debate motion, PRO/CON stance badge, 3-stage round progress
 * (`Mở bài` -> `Phản biện` -> `Kết luận`), and 4 band-calibrated discourse connector chips.
 */
export function DebateStagePanel() {
  const activeMode = useSessionStore((s) => s.activeMode);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const activeTargetBand = useSessionStore((s) => s.activeTargetBand);
  const activeScenario = useSessionStore((s) => s.activeScenario);
  const debateConfig = useSessionStore((s) => s.debateConfig);
  const turns = useSessionStore((s) => s.turns);

  const languageRegistry = useAppStore((s) => s.languageRegistry);

  const [selectedChipIdx, setSelectedChipIdx] = useState<number | null>(null);

  const [manualStageIdx, setManualStageIdx] = useState<number | null>(null);

  // The stage follows the learner's turns until they move it by hand (`UX-MODE-28`): a manual
  // choice sticks, so "Phản biện" can start earlier or "Mở bài" can be revisited. It is a guide for
  // the learner; the AI partner is not told (no extra frame is sent).
  const userTurnCount = turns.filter((turn) => turn.speaker === 'user').length;
  const autoStageIdx = userTurnCount === 0 ? 0 : userTurnCount <= 2 ? 1 : 2;
  const activeStageIdx = manualStageIdx ?? autoStageIdx;
  const lastStageIdx = DEBATE_STAGE_KEYS.length - 1;
  const announcement = useTimerAnnouncer({
    phaseKey: String(activeStageIdx),
    phaseLabel: t(DEBATE_STAGE_KEYS[activeStageIdx] ?? DEBATE_STAGE_KEYS[0]),
    remainingSec: 0,
  });

  if (activeMode !== 'debate') {
    return null;
  }

  const motion =
    debateConfig?.motion?.trim() || activeScenario?.titleVi || t('uxDrill.debate.motionFallback');
  const stance = debateConfig?.userStance ?? 'pro';
  const isPro = stance === 'pro';

  const isRubyAst = isRubyAstLanguage(languageRegistry, activeLanguage);
  const connectors = getDiscourseConnectors(activeLanguage, activeTargetBand);
  const stageName = (idx: number) => t(DEBATE_STAGE_KEYS[idx] ?? DEBATE_STAGE_KEYS[0]);
  const previousStage: PhaseAction | undefined =
    activeStageIdx > 0
      ? {
          label: t('uxDrill.debate.prevStage', { stage: stageName(activeStageIdx - 1) }),
          onClick: () => setManualStageIdx(activeStageIdx - 1),
          testId: 'debate-prev-stage-btn',
        }
      : undefined;
  const nextStage: PhaseAction | undefined =
    activeStageIdx < lastStageIdx
      ? {
          label: t('uxDrill.debate.nextStage', { stage: stageName(activeStageIdx + 1) }),
          onClick: () => setManualStageIdx(activeStageIdx + 1),
          testId: 'debate-next-stage-btn',
        }
      : undefined;
  const activeChip = selectedChipIdx !== null ? connectors[selectedChipIdx] : null;

  return (
    <section
      aria-label={t('uxDrill.debate.title')}
      data-testid="debate-stage-panel"
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <Scale
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--state-ai-speaking)]"
            aria-hidden="true"
          />
          <div className="flex flex-col gap-0.5">
            <span className="text-2xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              {t('uxDrill.debate.motionLabel')}
            </span>
            <p
              data-testid="debate-pinned-motion"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              {motion}
            </p>
          </div>
        </div>

        <span
          data-testid="debate-stance-badge"
          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
            isPro
              ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)]'
              : 'border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
          }`}
        >
          {isPro ? t('uxDrill.debate.pro') : t('uxDrill.debate.con')}
        </span>
      </div>

      <PhaseAnnouncer message={announcement} politeness="polite" />
      <div data-testid="debate-round-indicator">
        <PhaseBar
          mode="debate"
          title={t('uxDrill.debate.stagesLabel')}
          progress={{
            label: t('uxDrill.debate.turnLabel'),
            current: Math.min(userTurnCount + 1, DEBATE_TARGET_TURNS),
            total: DEBATE_TARGET_TURNS,
            testId: 'debate-turn-progress',
          }}
          secondaryActions={[previousStage, nextStage]}
          steps={DEBATE_STAGE_KEYS.map((stageKey, idx) => ({
            id: stageKey,
            label: `${idx + 1}. ${t(stageKey)}`,
            state: idx < activeStageIdx ? 'done' : idx === activeStageIdx ? 'active' : 'todo',
          }))}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-2xs font-semibold text-[var(--text-secondary)]">
          {t('uxDrill.debate.connectorsLabel', { band: activeTargetBand })}
        </span>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {connectors.map((chip, idx) => {
            const isSelected = selectedChipIdx === idx;
            return (
              <button
                key={chip.phrase}
                type="button"
                data-testid={`debate-connector-chip-${idx}`}
                aria-pressed={isSelected}
                // `UX-MODE-19`: text and meaning only. Browser TTS during a live session could be
                // captured by the open mic and overlaps the AI audio outside the `isPlaying()` gate.
                onClick={() => setSelectedChipIdx(isSelected ? null : idx)}
                className={`min-h-10 max-sm:min-h-11 inline-flex w-full items-center justify-start gap-1.5 rounded-xl border px-3 py-1.5 text-left text-xs font-medium transition-colors lingo-focusable ${
                  isSelected
                    ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                    : 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
                }`}
              >
                <span lang={activeLanguage}>
                  {isRubyAst ? <RubyText text={chip.phrase} lang={activeLanguage} /> : chip.phrase}
                </span>
              </button>
            );
          })}
        </div>

        {activeChip ? (
          <p className="text-xs text-[var(--state-success)]">{activeChip.hintVi}</p>
        ) : (
          <p className="text-xs text-[var(--text-secondary)]">{t('uxDrill.debate.noAudioNote')}</p>
        )}
      </div>
    </section>
  );
}

export default DebateStagePanel;
