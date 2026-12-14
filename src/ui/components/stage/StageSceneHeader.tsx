import { lazy, Suspense } from 'react';
import { stripJaRubyAnnotations } from '../../../core/languages/JaRubyParser';
import { modeFamilyOf } from '../../../core/scoring/modeFamily';
import type { TrainingMode } from '../../../core/storage/types';
import { useSessionStore } from '../../../state/sessionStore';
import { FAMILY_CLASSES, STICKER_FRAME } from '../../utils/familyClasses';

// Start fetching the icon chunk as soon as the Stage chunk evaluates (during connect), so the disc is
// not empty when the first turn begins.
const loadModeGlyph = () => import('../mode/ModeGlyph');
void loadModeGlyph();
const ModeGlyph = lazy(loadModeGlyph);

export interface StageSceneHeaderProps {
  mode: TrainingMode;
  /** "Track · band · mode" line, kept as one text run. */
  meta: string;
  modeLabel: string;
}

/**
 * Identity block of the Stage header (`UX-1.8`, `SPEC-UX-01` §4.20): a sticker disc in the mode's
 * family colour with its icon, the situation title (falls back to the mode name), then the language
 * chip and the track/band/mode line. Colour only identifies the mode; it never carries turn state.
 */
export function StageSceneHeader({ mode, meta, modeLabel }: StageSceneHeaderProps) {
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const scenarioTitle = useSessionStore((s) => s.activeScenario?.titleVi);
  const family = modeFamilyOf(mode);
  const title = scenarioTitle ? stripJaRubyAnnotations(scenarioTitle) : modeLabel;

  return (
    <div
      data-testid="stage-scene-header"
      data-family={family}
      className="flex min-w-0 items-center gap-2.5 lg:order-1"
    >
      <span
        aria-hidden="true"
        className={`flex h-10 w-10 shrink-0 -rotate-3 items-center justify-center rounded-xl ${FAMILY_CLASSES[family].pair} ${STICKER_FRAME}`}
      >
        <Suspense fallback={null}>
          <ModeGlyph mode={mode} className="h-5 w-5" />
        </Suspense>
      </span>
      <div className="flex min-w-0 flex-col">
        <p className="ll-display truncate text-sm font-extrabold text-[var(--text-primary)] sm:text-base">
          {title}
        </p>
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="shrink-0 rounded-md bg-[var(--tint-brand-bg)] px-1.5 py-0.5 text-2xs font-bold uppercase text-[var(--accent-text)]">
            {activeLanguage}
          </span>
          <span className="truncate text-xs font-semibold text-[var(--text-secondary)]">
            {meta}
          </span>
        </div>
      </div>
    </div>
  );
}
