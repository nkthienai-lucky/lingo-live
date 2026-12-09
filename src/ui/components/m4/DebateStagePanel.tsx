import { Scale, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { stripJaRubyAnnotations } from '../../../core/languages/JaRubyParser';
import type { LanguageCode } from '../../../core/storage/types';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { isRubyAstLanguage, speakSampleWithBrowserTts } from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';

interface ConnectorChip {
  phrase: string;
  hintVi: string;
}

const DEBATE_STAGES = ['Mở bài', 'Phản biện', 'Kết luận'] as const;

function isAdvancedBand(targetBand: string): boolean {
  const upper = targetBand.trim().toUpperCase();
  if (
    upper.includes('B2') ||
    upper.includes('C1') ||
    upper.includes('C2') ||
    upper.includes('HSK 5') ||
    upper.includes('HSK 6') ||
    upper.includes('HSK 7') ||
    upper.includes('N2') ||
    upper.includes('N1') ||
    upper.includes('J2') ||
    upper.includes('J1') ||
    upper.includes('TOPIK 4') ||
    upper.includes('TOPIK 5') ||
    upper.includes('TOPIK 6')
  ) {
    return true;
  }
  const num = Number.parseFloat(upper.replace(/[^0-9.]/g, ''));
  return Number.isFinite(num) && num >= 7.0 && num <= 9.0;
}

function getDiscourseConnectors(language: LanguageCode, targetBand: string): ConnectorChip[] {
  const advanced = isAdvancedBand(targetBand);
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

  if (activeMode !== 'debate') {
    return null;
  }

  const motion =
    debateConfig?.motion?.trim() || activeScenario?.titleVi || 'Chủ đề tranh biện tự do';
  const stance = debateConfig?.userStance ?? 'pro';
  const isPro = stance === 'pro';

  const userTurnCount = turns.filter((turn) => turn.speaker === 'user').length;
  const activeStageIdx = userTurnCount === 0 ? 0 : userTurnCount <= 2 ? 1 : 2;

  const isRubyAst = isRubyAstLanguage(languageRegistry, activeLanguage);
  const bcp47 = languageRegistry.getProfile(activeLanguage)?.bcp47 ?? 'en-US';
  const connectors = getDiscourseConnectors(activeLanguage, activeTargetBand);
  const activeChip = selectedChipIdx !== null ? connectors[selectedChipIdx] : null;

  return (
    <section
      aria-label="Bảng điều phối Tranh biện (Debate)"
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
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Chủ đề tranh biện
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
          {isPro ? 'Ủng hộ (PRO)' : 'Phản đối (CON)'}
        </span>
      </div>

      <ol
        aria-label="Tiến trình tranh biện"
        data-testid="debate-round-indicator"
        className="grid grid-cols-3 gap-2"
      >
        {DEBATE_STAGES.map((stageLabel, idx) => {
          const isCurrent = idx === activeStageIdx;
          const isDone = idx < activeStageIdx;
          return (
            <li
              key={stageLabel}
              aria-current={isCurrent ? 'step' : undefined}
              className={`rounded-xl border px-2.5 py-1.5 text-center text-xs font-semibold ${
                isCurrent
                  ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                  : isDone
                    ? 'border-[var(--state-success)]/50 bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-recessed)] text-[var(--text-secondary)]'
              }`}
            >
              {idx + 1}. {stageLabel}
            </li>
          );
        })}
      </ol>

      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
          Từ nối gợi ý ({activeTargetBand}) — chạm để nghe mẫu
        </span>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {connectors.map((chip, idx) => {
            const isSelected = selectedChipIdx === idx;
            const spokenPlain = isRubyAst ? stripJaRubyAnnotations(chip.phrase) : chip.phrase;
            return (
              <button
                key={chip.phrase}
                type="button"
                data-testid={`debate-connector-chip-${idx}`}
                aria-pressed={isSelected}
                onClick={() => {
                  setSelectedChipIdx(isSelected ? null : idx);
                  speakSampleWithBrowserTts(spokenPlain, bcp47);
                }}
                className={`min-h-10 inline-flex w-full items-center justify-start gap-1.5 rounded-xl border px-3 py-1.5 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] ${
                  isSelected
                    ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                    : 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
                }`}
              >
                <Volume2 className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
                <span lang={activeLanguage}>
                  {isRubyAst ? <RubyText text={chip.phrase} lang={activeLanguage} /> : chip.phrase}
                </span>
              </button>
            );
          })}
        </div>

        {activeChip && <p className="text-xs text-[var(--state-success)]">{activeChip.hintVi}</p>}
      </div>
    </section>
  );
}

export default DebateStagePanel;
