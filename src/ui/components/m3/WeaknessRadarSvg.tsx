import '../../../locales/lazy/components';
import { Play, Radar } from 'lucide-react';
import { InlineAlert } from '../ui/InlineAlert';
import { useMemo, useState } from 'react';
import {
  computeEarlierWeaknessRadar,
  computeWeaknessRadar,
  RADAR_COMPARE_SKIP_SESSIONS,
  type WeaknessAxisId,
} from '../../../core/scoring/WeaknessRadarCalc';
import type {
  AppSettings,
  SessionRecord,
  TrackId,
  TrainingMode,
} from '../../../core/storage/types';
import '../../../locales/lazy/progress';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { formatTrainingModeLabel } from '../../utils/languageHelpers';

export interface WeaknessRadarSvgProps {
  language?: string;
  onOpenKeyVault?: () => void;
}

const CENTER_X = 230;
const CENTER_Y = 140;
const MAX_RADIUS = 82;

const AXIS_VECTORS: Record<
  WeaknessAxisId,
  { dx: number; dy: number; lx: number; ly: number; anchor: 'middle' | 'start' | 'end' }
> = {
  fluency: { dx: 0, dy: -1, lx: 230, ly: 24, anchor: 'middle' },
  lexical: { dx: 1, dy: 0, lx: 326, ly: 136, anchor: 'start' },
  grammar: { dx: 0, dy: 1, lx: 230, ly: 244, anchor: 'middle' },
  pronunciation: { dx: -1, dy: 0, lx: 134, ly: 136, anchor: 'end' },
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

function mapWeakestAxisToMode(axis: WeaknessAxisId): TrainingMode {
  switch (axis) {
    case 'fluency':
      return 'drill_432';
    case 'lexical':
      return 'retell';
    case 'grammar':
      return 'coach';
    case 'pronunciation':
      return 'pronunciation';
  }
}

/**
 * Track and band for a retry drill (`UX-DBF-25`): the latest session of that language wins; the
 * saved preference is used only when it belongs to the same language, otherwise the defaults of
 * `startSession` apply (never a band from another language).
 */
export function resolveRetryTarget(
  sessions: ReadonlyArray<SessionRecord>,
  language: string,
  settings: Pick<AppSettings, 'preferredLanguage' | 'preferredTrack' | 'preferredBand'>,
): { track?: TrackId; targetBand?: string } {
  let latest: SessionRecord | null = null;
  for (const s of sessions) {
    if (
      s.deletedAt == null &&
      s.language === language &&
      (!latest || s.createdAt > latest.createdAt)
    ) {
      latest = s;
    }
  }
  if (latest) {
    return { track: latest.track, targetBand: latest.targetBand };
  }
  if (settings.preferredLanguage === language) {
    return { track: settings.preferredTrack, targetBand: settings.preferredBand };
  }
  return {};
}

/**
 * Lightweight inline 4-axis Weakness Radar SVG + accessible numeric table (`FR-16`, `TC-49`).
 */
export function WeaknessRadarSvg({ language, onOpenKeyVault }: WeaknessRadarSvgProps) {
  const sessions = useAppStore((s) => s.sessions);
  const apiKeys = useAppStore((s) => s.apiKeys);
  const activeKeyId = useAppStore((s) => s.activeKeyId);
  const settings = useAppStore((s) => s.settings);
  const preferredLanguage = settings.preferredLanguage;
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const [guardError, setGuardError] = useState<string | null>(null);
  const activeLang = language && language !== 'all' ? language : preferredLanguage;
  const isAllFilter = language === 'all';
  const hasActiveKey = apiKeys.some((item) => item.id === activeKeyId || item.isActive);

  const summary = useMemo(() => computeWeaknessRadar(sessions, activeLang), [sessions, activeLang]);
  const isProvisional = summary.isProvisional;
  const showRadar = summary.eligible || isProvisional;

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

  // The radar before the latest 5 sessions: a faded outline to see what moved (`UX-DBF-32`).
  const earlierScoreMap = useMemo(() => {
    if (!summary.eligible) {
      return null;
    }
    const earlier = computeEarlierWeaknessRadar(sessions, activeLang);
    if (!earlier) {
      return null;
    }
    const map = {} as Record<WeaknessAxisId, { score: number; hasData: boolean }>;
    for (const item of earlier.axes) {
      map[item.axis] = { score: item.scorePercent, hasData: item.sampleCount > 0 };
    }
    return map;
  }, [sessions, activeLang, summary.eligible]);

  const toPolygon = (scores: Record<WeaknessAxisId, number>) =>
    (['fluency', 'lexical', 'grammar', 'pronunciation'] as const)
      .map((axis) => {
        const vec = AXIS_VECTORS[axis];
        const ratio = Math.max(0.08, scores[axis] / 100);
        const x = (CENTER_X + vec.dx * MAX_RADIUS * ratio).toFixed(1);
        const y = (CENTER_Y + vec.dy * MAX_RADIUS * ratio).toFixed(1);
        return `${x},${y}`;
      })
      .join(' ');
  const polygonPoints = useMemo(() => toPolygon(axisScoreMap), [axisScoreMap]);
  const earlierPoints = useMemo(
    () =>
      earlierScoreMap
        ? toPolygon({
            fluency: earlierScoreMap.fluency.score,
            lexical: earlierScoreMap.lexical.score,
            grammar: earlierScoreMap.grammar.score,
            pronunciation: earlierScoreMap.pronunciation.score,
          })
        : null,
    [earlierScoreMap],
  );

  const renderDelta = (axis: WeaknessAxisId, score: number | null) => {
    const earlier = earlierScoreMap?.[axis];
    if (score === null || !earlier || !earlier.hasData) {
      return '—';
    }
    const delta = score - earlier.score;
    return (
      <span
        data-testid={`weakness-radar-delta-${axis}`}
        aria-label={t(
          delta > 0
            ? 'uxProgress.radar.deltaUp'
            : delta < 0
              ? 'uxProgress.radar.deltaDown'
              : 'uxProgress.radar.deltaSame',
          { value: Math.abs(delta) },
        )}
      >
        {delta > 0 ? '▲ +' : delta < 0 ? '▼ −' : '= '}
        {Math.abs(delta)}
      </span>
    );
  };

  const emptyProgressPct =
    summary.minRequired > 0
      ? Math.min(100, Math.round((summary.sessionCount / summary.minRequired) * 100))
      : 0;

  return (
    <section
      aria-label={t('components.weaknessRadar.title')}
      data-testid="weakness-radar-panel"
      className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radar className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {t('components.weaknessRadar.title')}
          </h2>
        </div>

        {showRadar && (
          <div className="flex flex-wrap items-center gap-2">
            {isProvisional && (
              <span
                data-testid="weakness-radar-provisional-badge"
                className="rounded-lg border border-[var(--state-waiting)]/40 bg-[var(--tint-wait-bg)] px-2.5 py-1 text-xs font-medium text-[var(--state-waiting)]"
              >
                {t('uxProgress.radar.provisional')}
              </span>
            )}
            <span className="rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]">
              {t('components.weaknessRadar.sessionCountBadge', { count: summary.sessionCount })}
            </span>
          </div>
        )}
      </div>

      {guardError && (
        <InlineAlert tone="danger" className="text-xs">
          {guardError}
        </InlineAlert>
      )}

      {isAllFilter && (
        <p data-testid="weakness-radar-all-note" className="text-xs text-[var(--text-secondary)]">
          {t('uxProgress.filter.radarNote', { lang: activeLang.toUpperCase() })}
        </p>
      )}

      {!showRadar ? (
        <div
          data-testid="weakness-radar-empty"
          className="flex flex-col items-center gap-3.5 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4 text-center sm:p-6"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 320 168"
            className="h-40 w-full max-w-[340px] opacity-95"
          >
            {[0.35, 0.68, 1].map((scale) => {
              const r = 46 * scale;
              const pts = `160,${84 - r} ${160 + r},84 160,${84 + r} ${160 - r},84`;
              return (
                <polygon
                  key={scale}
                  points={pts}
                  fill="none"
                  stroke="var(--border-control)"
                  strokeOpacity={0.65}
                  strokeDasharray="3 3"
                  strokeWidth={1}
                />
              );
            })}
            <line
              x1={160}
              y1={38}
              x2={160}
              y2={130}
              stroke="var(--border-control)"
              strokeOpacity={0.5}
              strokeDasharray="2 3"
              strokeWidth={1}
            />
            <line
              x1={114}
              y1={84}
              x2={206}
              y2={84}
              stroke="var(--border-control)"
              strokeOpacity={0.5}
              strokeDasharray="2 3"
              strokeWidth={1}
            />
            <polygon
              points="160,48 195,84 160,113 125,84"
              fill="var(--state-ai-speaking)"
              fillOpacity={0.16}
              stroke="var(--state-ai-speaking)"
              strokeOpacity={0.6}
              strokeDasharray="4 3"
              strokeWidth={1.5}
            />
            <text
              x={160}
              y={22}
              textAnchor="middle"
              fontSize="10.5"
              fill="var(--text-primary)"
              fillOpacity={0.82}
            >
              {getAxisLabel('fluency')}
            </text>
            <text
              x={214}
              y={88}
              textAnchor="start"
              fontSize="10.5"
              fill="var(--text-primary)"
              fillOpacity={0.82}
            >
              {getAxisLabel('lexical')}
            </text>
            <text
              x={160}
              y={152}
              textAnchor="middle"
              fontSize="10.5"
              fill="var(--text-primary)"
              fillOpacity={0.82}
            >
              {getAxisLabel('grammar')}
            </text>
            <text
              x={106}
              y={88}
              textAnchor="end"
              fontSize="10.5"
              fill="var(--text-primary)"
              fillOpacity={0.82}
            >
              {getAxisLabel('pronunciation')}
            </text>
          </svg>
          <p className="max-w-sm text-sm text-[var(--text-secondary)]">
            {t('components.weaknessRadar.notEnoughSessions', {
              count: summary.sessionCount,
              min: summary.minRequired,
            })}
          </p>
          <div className="flex w-full max-w-xs flex-col gap-1.5">
            <div className="flex justify-between text-xs font-medium text-[var(--text-secondary)]">
              <span>{t('uxProgress.radar.unlockProgress')}</span>
              <span className="tabular-nums">
                {t('uxProgress.radar.unlockCount', {
                  count: summary.sessionCount,
                  required: summary.minRequired,
                })}
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={emptyProgressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-recessed)]"
            >
              <div
                className="h-full rounded-full bg-[var(--accent-solid-bg)] transition-all"
                style={{ width: `${emptyProgressPct}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => useAppStore.getState().setActiveScreen('home')}
            className="lingo-press lingo-focusable min-h-11 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)]"
          >
            {t('uxProgress.radar.goHome')}
          </button>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 md:items-center">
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
              viewBox="0 0 460 276"
              className="h-64 w-full max-w-[460px]"
            >
              {[0.33, 0.66, 1].map((scale) => {
                const r = MAX_RADIUS * scale;
                const pts = `${CENTER_X},${CENTER_Y - r} ${CENTER_X + r},${CENTER_Y} ${CENTER_X},${CENTER_Y + r} ${CENTER_X - r},${CENTER_Y}`;
                return (
                  <polygon
                    key={scale}
                    points={pts}
                    fill={scale === 1 ? 'var(--bg-elevated)' : 'none'}
                    fillOpacity={scale === 1 ? 0.35 : undefined}
                    stroke="var(--border-subtle)"
                    strokeWidth={1}
                  />
                );
              })}

              <line
                x1={CENTER_X}
                y1={CENTER_Y - MAX_RADIUS}
                x2={CENTER_X}
                y2={CENTER_Y + MAX_RADIUS}
                stroke="var(--border-subtle)"
                strokeWidth={1}
              />
              <line
                x1={CENTER_X - MAX_RADIUS}
                y1={CENTER_Y}
                x2={CENTER_X + MAX_RADIUS}
                y2={CENTER_Y}
                stroke="var(--border-subtle)"
                strokeWidth={1}
              />

              {earlierPoints && (
                <polygon
                  data-testid="weakness-radar-earlier"
                  points={earlierPoints}
                  fill="none"
                  stroke="var(--text-secondary)"
                  strokeOpacity={0.55}
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                />
              )}

              <polygon
                points={polygonPoints}
                fill="var(--state-ai-speaking)"
                fillOpacity={0.22}
                stroke="var(--state-ai-speaking)"
                strokeWidth={2}
                className="transition-all duration-500 ease-out motion-reduce:transition-none"
              />

              {(['fluency', 'lexical', 'grammar', 'pronunciation'] as const).map((axis) => {
                const vec = AXIS_VECTORS[axis];
                const ratio = Math.max(0.08, axisScoreMap[axis] / 100);
                const cx = CENTER_X + vec.dx * MAX_RADIUS * ratio;
                const cy = CENTER_Y + vec.dy * MAX_RADIUS * ratio;
                const isWeakest = summary.weakestAxis === axis;
                return (
                  <circle
                    key={axis}
                    cx={cx}
                    cy={cy}
                    r={isWeakest ? 5 : 4}
                    fill={isWeakest ? 'var(--state-waiting)' : 'var(--state-ai-speaking)'}
                    stroke="var(--bg-surface)"
                    strokeWidth={1.5}
                    className="transition-all duration-500 ease-out motion-reduce:transition-none"
                  />
                );
              })}

              {(['fluency', 'lexical', 'grammar', 'pronunciation'] as const).map((axis) => {
                const vec = AXIS_VECTORS[axis];
                return (
                  <text
                    key={axis}
                    x={vec.lx}
                    y={vec.ly}
                    textAnchor={vec.anchor}
                    fontSize="11"
                    fill="var(--text-primary)"
                  >
                    <tspan x={vec.lx} fontWeight="600">
                      {getAxisLabel(axis)}
                    </tspan>
                    <tspan x={vec.lx} dy="14" fontSize="10" fill="var(--accent-text)">
                      {axisScoreMap[axis]}%
                    </tspan>
                  </text>
                );
              })}
            </svg>
            {earlierPoints && (
              <p
                data-testid="weakness-radar-earlier-legend"
                className="text-2xs text-[var(--text-secondary)]"
              >
                {t('uxProgress.radar.earlierLegend', { count: RADAR_COMPARE_SKIP_SESSIONS })}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <table
              aria-label={t('components.weaknessRadar.tableAriaLabel')}
              className="w-full border-collapse text-xs"
            >
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-left text-[var(--text-secondary)]">
                  <th className="py-2 font-medium">{t('components.weaknessRadar.axisColumn')}</th>
                  <th className="py-2 text-right font-medium">
                    {t('components.weaknessRadar.scoreColumn')}
                  </th>
                  {earlierScoreMap && (
                    <th className="py-2 pl-2 text-right font-medium">
                      {t('uxProgress.radar.deltaColumn', { count: RADAR_COMPARE_SKIP_SESSIONS })}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {summary.axes.map((item) => (
                  <tr
                    key={item.axis}
                    className="border-b border-[var(--border-subtle)] last:border-b-0"
                  >
                    <td className="py-2.5 font-medium text-[var(--text-primary)]">
                      {getAxisLabel(item.axis)}
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center justify-end gap-2.5">
                        <div
                          aria-hidden="true"
                          className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--bg-recessed)]"
                        >
                          <div
                            className={`h-full rounded-full transition-all duration-500 ease-out motion-reduce:transition-none ${
                              item.axis === summary.weakestAxis
                                ? 'bg-[var(--state-waiting)]'
                                : 'bg-[var(--state-ai-speaking)]'
                            }`}
                            style={{ width: `${item.sampleCount > 0 ? item.scorePercent : 0}%` }}
                          />
                        </div>
                        <span className="w-9 text-right tabular-nums font-semibold text-[var(--accent-text)]">
                          {item.sampleCount > 0 ? `${item.scorePercent}%` : '—'}
                        </span>
                      </div>
                    </td>
                    {earlierScoreMap && (
                      <td className="py-2.5 pl-2 text-right text-2xs tabular-nums text-[var(--text-secondary)]">
                        {renderDelta(item.axis, item.sampleCount > 0 ? item.scorePercent : null)}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
              {summary.strongestAxis && (
                <span className="rounded-lg bg-[var(--tint-success-bg)] px-2.5 py-1 font-medium text-[var(--state-success)]">
                  {t('components.weaknessRadar.strongestLabel', {
                    axis: getAxisLabel(summary.strongestAxis),
                    score: axisScoreMap[summary.strongestAxis],
                  })}
                </span>
              )}
              {summary.weakestAxis && (
                <span className="rounded-lg bg-[var(--tint-wait-bg)] px-2.5 py-1 font-medium text-[var(--state-waiting)]">
                  {t('components.weaknessRadar.weakestLabel', {
                    axis: getAxisLabel(summary.weakestAxis),
                    score: axisScoreMap[summary.weakestAxis],
                  })}
                </span>
              )}
            </div>

            {summary.textOnlyPronunciation && (
              <p className="text-2xs text-[var(--text-secondary)]">
                {t('components.weaknessRadar.textFallbackNote')}
              </p>
            )}

            {summary.weakestAxis && (
              <div className="pt-1">
                <button
                  type="button"
                  data-testid="weakness-practice-weakest-btn"
                  onClick={() => {
                    if (!hasActiveKey) {
                      setGuardError(t('uxProgress.radar.needKey'));
                      onOpenKeyVault?.();
                      return;
                    }
                    setGuardError(null);
                    const targetMode = mapWeakestAxisToMode(summary.weakestAxis!);
                    const currentState = useSessionStore.getState().sessionState;
                    if (currentState === 'Debrief' || currentState === 'ErrorFallback') {
                      useSessionStore.getState().resetToIdle();
                    }
                    void useSessionStore.getState().startSession({
                      language: activeLang,
                      mode: targetMode,
                      ...resolveRetryTarget(sessions, activeLang, settings),
                    });
                    setActiveScreen('stage');
                  }}
                  className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] sm:w-auto"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {t('uxProgress.radar.practiceWeakest', {
                      skill: getAxisLabel(summary.weakestAxis),
                      mode: formatTrainingModeLabel(mapWeakestAxisToMode(summary.weakestAxis)),
                    })}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export default WeaknessRadarSvg;
