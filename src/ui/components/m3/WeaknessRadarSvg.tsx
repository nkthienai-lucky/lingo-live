import { Radar } from 'lucide-react';
import { useMemo } from 'react';
import { computeWeaknessRadar, type WeaknessAxisId } from '../../../core/scoring/WeaknessRadarCalc';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';

export interface WeaknessRadarSvgProps {
  language?: string;
}

const CENTER = 130;
const MAX_RADIUS = 72;

const AXIS_VECTORS: Record<WeaknessAxisId, { dx: number; dy: number; lx: number; ly: number }> = {
  fluency: { dx: 0, dy: -1, lx: 130, ly: 22 },
  lexical: { dx: 1, dy: 0, lx: 225, ly: 134 },
  grammar: { dx: 0, dy: 1, lx: 130, ly: 226 },
  pronunciation: { dx: -1, dy: 0, lx: 35, ly: 134 },
};

function getAxisLabel(axis: WeaknessAxisId): string {
  switch (axis) {
    case 'fluency':
      return t('components.weaknessRadar.axes.fluency');
    case 'lexical':
      return t('components.weaknessRadar.axes.lexical');
    case 'grammar':
      return t('components.weaknessRadar.axes.grammar');
    case 'pronunciation':
      return t('components.weaknessRadar.axes.pronunciation');
  }
}

/**
 * Lightweight inline 4-axis Weakness Radar SVG + accessible numeric table (`FR-16`, `TC-49`).
 */
export function WeaknessRadarSvg({ language }: WeaknessRadarSvgProps) {
  const sessions = useAppStore((s) => s.sessions);
  const preferredLanguage = useAppStore((s) => s.settings.preferredLanguage);
  const activeLang = language ?? preferredLanguage;

  const summary = useMemo(() => computeWeaknessRadar(sessions, activeLang), [sessions, activeLang]);

  const axisScoreMap = useMemo(() => {
    const map: Record<WeaknessAxisId, number> = {
      fluency: 0,
      lexical: 0,
      grammar: 0,
      pronunciation: 0,
    };
    for (const item of summary.axes) {
      map[item.axis] = item.scorePercent;
    }
    return map;
  }, [summary.axes]);

  const polygonPoints = useMemo(() => {
    return (['fluency', 'lexical', 'grammar', 'pronunciation'] as const)
      .map((axis) => {
        const vec = AXIS_VECTORS[axis];
        const ratio = Math.max(0.08, axisScoreMap[axis] / 100);
        const x = (CENTER + vec.dx * MAX_RADIUS * ratio).toFixed(1);
        const y = (CENTER + vec.dy * MAX_RADIUS * ratio).toFixed(1);
        return `${x},${y}`;
      })
      .join(' ');
  }, [axisScoreMap]);

  return (
    <section
      aria-label={t('components.weaknessRadar.title')}
      data-testid="weakness-radar-panel"
      className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radar className="h-5 w-5 text-[var(--state-ai-speaking)]" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {t('components.weaknessRadar.title')}
          </h2>
        </div>

        {summary.eligible && (
          <span className="rounded-md bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]">
            {t('components.weaknessRadar.sessionCountBadge', { count: summary.sessionCount })}
          </span>
        )}
      </div>

      {!summary.eligible ? (
        <p
          data-testid="weakness-radar-empty"
          className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-secondary)]"
        >
          {t('components.weaknessRadar.notEnoughSessions', {
            count: summary.sessionCount,
            min: summary.minRequired,
          })}
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 md:items-center">
          <div className="flex flex-col items-center">
            <svg
              role="img"
              aria-label={t('components.weaknessRadar.svgAriaLabel', {
                language: activeLang.toUpperCase(),
                fluency: axisScoreMap.fluency,
                lexical: axisScoreMap.lexical,
                grammar: axisScoreMap.grammar,
                pronunciation: axisScoreMap.pronunciation,
              })}
              viewBox="0 0 260 250"
              className="h-56 w-full max-w-[260px]"
            >
              {[0.33, 0.66, 1].map((scale) => {
                const r = MAX_RADIUS * scale;
                const pts = `${CENTER},${CENTER - r} ${CENTER + r},${CENTER} ${CENTER},${CENTER + r} ${CENTER - r},${CENTER}`;
                return (
                  <polygon
                    key={scale}
                    points={pts}
                    fill="none"
                    stroke="var(--border-subtle)"
                    strokeWidth={1}
                  />
                );
              })}

              <line
                x1={CENTER}
                y1={CENTER - MAX_RADIUS}
                x2={CENTER}
                y2={CENTER + MAX_RADIUS}
                stroke="var(--border-subtle)"
                strokeWidth={1}
              />
              <line
                x1={CENTER - MAX_RADIUS}
                y1={CENTER}
                x2={CENTER + MAX_RADIUS}
                y2={CENTER}
                stroke="var(--border-subtle)"
                strokeWidth={1}
              />

              <polygon
                points={polygonPoints}
                fill="var(--state-ai-speaking)"
                fillOpacity={0.22}
                stroke="var(--state-ai-speaking)"
                strokeWidth={2}
              />

              {(['fluency', 'lexical', 'grammar', 'pronunciation'] as const).map((axis) => {
                const vec = AXIS_VECTORS[axis];
                const ratio = Math.max(0.08, axisScoreMap[axis] / 100);
                const cx = CENTER + vec.dx * MAX_RADIUS * ratio;
                const cy = CENTER + vec.dy * MAX_RADIUS * ratio;
                return <circle key={axis} cx={cx} cy={cy} r={4} fill="var(--state-ai-speaking)" />;
              })}

              <text
                x={AXIS_VECTORS.fluency.lx}
                y={AXIS_VECTORS.fluency.ly}
                textAnchor="middle"
                fontSize="11"
                fill="var(--text-primary)"
              >
                {getAxisLabel('fluency')} ({axisScoreMap.fluency}%)
              </text>
              <text
                x={AXIS_VECTORS.lexical.lx}
                y={AXIS_VECTORS.lexical.ly}
                textAnchor="middle"
                fontSize="11"
                fill="var(--text-primary)"
              >
                {getAxisLabel('lexical')} ({axisScoreMap.lexical}%)
              </text>
              <text
                x={AXIS_VECTORS.grammar.lx}
                y={AXIS_VECTORS.grammar.ly}
                textAnchor="middle"
                fontSize="11"
                fill="var(--text-primary)"
              >
                {getAxisLabel('grammar')} ({axisScoreMap.grammar}%)
              </text>
              <text
                x={AXIS_VECTORS.pronunciation.lx}
                y={AXIS_VECTORS.pronunciation.ly}
                textAnchor="middle"
                fontSize="11"
                fill="var(--text-primary)"
              >
                {getAxisLabel('pronunciation')} ({axisScoreMap.pronunciation}%)
              </text>
            </svg>
          </div>

          <div className="flex flex-col gap-3">
            <table
              aria-label={t('components.weaknessRadar.tableAriaLabel')}
              className="w-full border-collapse text-xs"
            >
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-left text-[var(--text-secondary)]">
                  <th className="py-1.5 font-medium">{t('components.weaknessRadar.axisColumn')}</th>
                  <th className="py-1.5 text-right font-medium">
                    {t('components.weaknessRadar.scoreColumn')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {summary.axes.map((item) => (
                  <tr
                    key={item.axis}
                    className="border-b border-[var(--border-subtle)] last:border-b-0"
                  >
                    <td className="py-2 font-medium text-[var(--text-primary)]">
                      {getAxisLabel(item.axis)}
                    </td>
                    <td className="py-2 text-right font-semibold text-[var(--state-ai-speaking)]">
                      {item.scorePercent}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex flex-wrap gap-2 text-xs">
              {summary.strongestAxis && (
                <span className="rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1 text-[var(--state-success)]">
                  {t('components.weaknessRadar.strongestLabel', {
                    axis: getAxisLabel(summary.strongestAxis),
                    score: axisScoreMap[summary.strongestAxis],
                  })}
                </span>
              )}
              {summary.weakestAxis && (
                <span className="rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1 text-[var(--state-waiting)]">
                  {t('components.weaknessRadar.weakestLabel', {
                    axis: getAxisLabel(summary.weakestAxis),
                    score: axisScoreMap[summary.weakestAxis],
                  })}
                </span>
              )}
            </div>

            {summary.textOnlyPronunciation && (
              <p className="text-[11px] text-[var(--text-secondary)]">
                {t('components.weaknessRadar.textFallbackNote')}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export default WeaknessRadarSvg;
