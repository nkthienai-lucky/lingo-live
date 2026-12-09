import { CalendarCheck, Clock, ListChecks, TrendingUp } from 'lucide-react';
import { useId, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { stripJaRubyAnnotations } from '../../../core/languages/JaRubyParser';
import {
  buildBandSeries,
  computeProgressKpis,
  type KpiWithDelta,
} from '../../../core/scoring/progressSeries';
import {
  computeDailyMinutesHistory,
  computeWeeklySpeakingGoal,
  DEFAULT_DAILY_SPEAKING_GOAL_MINUTES,
} from '../../../core/scoring/SpeakingStreakCalculator';
import { getCefrPaceBenchmark } from '../../../core/scoring/WpmSpmCpmCalculator';
import '../../../locales/lazy/debriefTrust';
import '../../../locales/lazy/progress';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { getEvaluationTrustLevel } from '../../../state/evaluationHelpers';
import { formatDate, formatNumber } from '../../utils/format';
import { BandTrendChart } from './BandTrendChart';
import { ProgressLanguageFilter } from './ProgressLanguageFilter';

const DAILY_SVG_W = 420;
const DAILY_SVG_H = 140;
const PAD_L = 40;
const PAD_R = 12;
const PAD_T = 14;
const PAD_B = 24;
const FOCUS_CLASS =
  'outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring-focus)]';

interface SpeedTrendPoint {
  x: number;
  y: number;
  speed: number;
  unit: string;
  dateLabel: string;
  minutes: number;
  topic: string;
}

function buildSmoothCurvePaths(
  points: ReadonlyArray<SpeedTrendPoint>,
  baselineY: number,
  minY: number,
): { strokePath: string; areaPath: string } {
  if (points.length === 0) {
    return { strokePath: '', areaPath: '' };
  }
  if (points.length === 1) {
    const p = points[0]!;
    return { strokePath: `M ${p.x.toFixed(1)} ${p.y.toFixed(1)}`, areaPath: '' };
  }
  const clampY = (val: number) => Math.max(minY, Math.min(baselineY, val));
  let strokePath = `M ${points[0]!.x.toFixed(1)} ${points[0]!.y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(points.length - 1, i + 2)]!;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);
    strokePath += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const areaPath = `${strokePath} L ${last.x.toFixed(1)} ${baselineY} L ${first.x.toFixed(1)} ${baselineY} Z`;
  return { strokePath, areaPath };
}

const shortDate = (ms: number) => formatDate(ms, { day: '2-digit', month: '2-digit' });
const dayKeyLabel = (dateKey: string) => dateKey.slice(5).split('-').reverse().join('/');

function KpiDelta({ kpi }: { kpi: KpiWithDelta }) {
  const hasPrevious = kpi.previous > 0 || kpi.total > 0;
  const text = !hasPrevious
    ? t('uxProgress.chart.deltaNone')
    : kpi.previous === 0 && kpi.total > 0
      ? t('uxProgress.chart.deltaNone')
      : kpi.delta > 0
        ? t('uxProgress.chart.deltaUp', { value: formatNumber(kpi.delta) })
        : kpi.delta < 0
          ? t('uxProgress.chart.deltaDown', { value: formatNumber(Math.abs(kpi.delta)) })
          : t('uxProgress.chart.deltaSame');
  return (
    <span data-testid="kpi-delta" className="text-xs text-[var(--text-secondary)]">
      {kpi.delta > 0 && kpi.previous > 0 ? '▲ ' : kpi.delta < 0 ? '▼ ' : ''}
      {text}
    </span>
  );
}

export interface SpeakingProgressChartProps {
  /** Language shared with the radar by the Progress tab; `undefined` keeps a local filter. */
  languageFilter?: string;
}

/**
 * Pure-SVG lazy progress panel mounted inside `ReviewScreen` (`UX-DBF-31..36`, `UX-XC-07`):
 * KPI strip with a change vs the previous 14 days, a forgiving weekly minutes goal, an accessible
 * 14-day bar chart (group + table, focusable columns, goal ✓), a band trend that plots audio-graded
 * sessions only, and the pace line with the CEFR optimal band.
 */
export function SpeakingProgressChart({
  languageFilter: sharedFilter,
}: SpeakingProgressChartProps) {
  const sessions = useAppStore((s) => s.sessions);
  const settings = useAppStore((s) => s.settings);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const gradientId = useId();
  const goalMinutes = settings.dailySpeakingGoalMinutes ?? DEFAULT_DAILY_SPEAKING_GOAL_MINUTES;

  const [localFilter, setLocalFilter] = useState<string>(() => settings.preferredLanguage || 'all');
  const languageFilter = sharedFilter ?? localFilter;
  const [activeDayIdx, setActiveDayIdx] = useState<number | null>(null);
  const [hoveredSpeedIdx, setHoveredSpeedIdx] = useState<number | null>(null);

  const filteredSessions = useMemo(
    () =>
      sessions.filter(
        (s) => s.deletedAt == null && (languageFilter === 'all' || s.language === languageFilter),
      ),
    [sessions, languageFilter],
  );

  const dailyHistory = useMemo(
    () => computeDailyMinutesHistory(filteredSessions, 14),
    [filteredSessions],
  );
  const kpis = useMemo(
    () => computeProgressKpis(filteredSessions, goalMinutes),
    [filteredSessions, goalMinutes],
  );
  const weekly = useMemo(
    () => computeWeeklySpeakingGoal(filteredSessions, goalMinutes),
    [filteredSessions, goalMinutes],
  );

  const recentSessions = useMemo(
    () =>
      filteredSessions
        .slice()
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(-20),
    [filteredSessions],
  );
  const bandPoints = useMemo(
    () => buildBandSeries(filteredSessions, { language: 'all', limit: 20 }),
    [filteredSessions],
  );

  const maxMinutes = useMemo(() => {
    const peak = Math.max(goalMinutes, ...dailyHistory.map((d) => d.activeMinutes), 5);
    return Math.ceil(peak / 5) * 5;
  }, [dailyHistory, goalMinutes]);

  const plotW = DAILY_SVG_W - PAD_L - PAD_R;
  const plotH = DAILY_SVG_H - PAD_T - PAD_B;
  const barStep = plotW / dailyHistory.length;
  const barW = Math.max(8, barStep * 0.62);
  const goalY = PAD_T + plotH * (1 - Math.min(1, goalMinutes / maxMinutes));
  const hideMaxLabel = Math.abs(goalY - (PAD_T + 4)) < 14;

  const hasMixedSpeedUnits = useMemo(() => {
    if (languageFilter !== 'all') {
      return false;
    }
    const units = new Set<string>();
    for (const s of recentSessions) {
      if (typeof s.speedMetric === 'number') {
        units.add(s.speedUnit);
      }
    }
    return units.size > 1;
  }, [languageFilter, recentSessions]);

  const speedPoints = useMemo(() => {
    const empty = {
      strokePath: '',
      areaPath: '',
      points: [] as SpeedTrendPoint[],
      minSpeed: 0,
      maxSpeed: 0,
      optimal: null as null | { y1: number; y2: number; min: number; max: number; cefr: string },
    };
    if (hasMixedSpeedUnits) {
      return empty;
    }
    const valid = recentSessions
      .map((s, idx) => ({ idx, session: s, speed: s.speedMetric }))
      .filter(
        (p): p is { idx: number; session: (typeof recentSessions)[number]; speed: number } =>
          typeof p.speed === 'number',
      );
    if (valid.length === 0) {
      return empty;
    }
    const minSpeed = Math.min(...valid.map((v) => v.speed));
    const maxSpeed = Math.max(...valid.map((v) => v.speed), minSpeed + 1);
    const total = Math.max(1, recentSessions.length - 1);
    const yOf = (speed: number) => 76 - ((speed - minSpeed) / (maxSpeed - minSpeed)) * 54;
    const points: SpeedTrendPoint[] = valid.map((pt) => {
      const x =
        valid.length === 1
          ? PAD_L + plotW / 2
          : PAD_L + (pt.idx / total) * (DAILY_SVG_W - PAD_L - PAD_R);
      const y = valid.length === 1 ? 76 - 0.5 * 54 : yOf(pt.speed);
      const minutes = Math.round((pt.session.activeSpeakingSec / 60) * 10) / 10;
      const topic = pt.session.topicTitle.includes('{')
        ? stripJaRubyAnnotations(pt.session.topicTitle)
        : pt.session.topicTitle;
      return {
        x,
        y,
        speed: pt.speed,
        unit: pt.session.speedUnit.toUpperCase(),
        dateLabel: shortDate(pt.session.createdAt),
        minutes,
        topic,
      };
    });
    const { strokePath, areaPath } = buildSmoothCurvePaths(points, 76, 22);
    let optimal = null as typeof empty.optimal;
    const latest = valid[valid.length - 1]!.session;
    if (valid.length > 1) {
      const bench = getCefrPaceBenchmark(latest.language, latest.targetBand);
      const hi = Math.min(76, Math.max(22, yOf(bench.maxOptimal)));
      const lo = Math.min(76, Math.max(22, yOf(bench.minOptimal)));
      if (bench.maxOptimal >= minSpeed && bench.minOptimal <= maxSpeed && lo > hi) {
        optimal = {
          y1: hi,
          y2: lo,
          min: bench.minOptimal,
          max: bench.maxOptimal,
          cefr: bench.cefr,
        };
      }
    }
    return { strokePath, areaPath, points, minSpeed, maxSpeed, optimal };
  }, [hasMixedSpeedUnits, plotW, recentSessions]);

  const activeDay = activeDayIdx !== null ? (dailyHistory[activeDayIdx] ?? null) : null;
  const activeSpeedPoint =
    hoveredSpeedIdx !== null ? (speedPoints.points[hoveredSpeedIdx] ?? null) : null;
  const speedUnit = speedPoints.points[0]?.unit ?? '';

  const onDailyKey = (event: ReactKeyboardEvent) => {
    if (event.key === 'Escape') {
      setActiveDayIdx(null);
    }
  };
  const kpiCard = (
    icon: React.ReactNode,
    label: string,
    value: string,
    kpi: KpiWithDelta,
    testId: string,
  ) => (
    <div
      data-testid={testId}
      className="lingo-card-hover flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--tint-brand-bg)] text-[var(--accent-text)]">
        {icon}
      </div>
      <div className="flex min-w-0 flex-col">
        <span className="text-xs text-[var(--text-secondary)]">{label}</span>
        <span className="tabular-nums text-base font-bold text-[var(--text-primary)]">{value}</span>
        <KpiDelta kpi={kpi} />
      </div>
    </div>
  );

  return (
    <section
      aria-label={t('uxProgress.chart.ariaLabel')}
      data-testid="speaking-progress-chart"
      className="flex flex-col gap-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {t('uxProgress.chart.title')}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {sharedFilter === undefined && (
            <ProgressLanguageFilter value={localFilter} onChange={setLocalFilter} />
          )}
          <span className="rounded-lg bg-[var(--tint-wait-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--state-waiting)]">
            {t('uxProgress.chart.goalChip', { minutes: goalMinutes })}
          </span>
        </div>
      </div>

      <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-3">
        {kpiCard(
          <Clock className="h-4 w-4" aria-hidden="true" />,
          t('uxProgress.chart.kpiMinutes'),
          t('uxProgress.chart.minutesValue', { value: formatNumber(kpis.minutes.total) }),
          kpis.minutes,
          'kpi-minutes',
        )}
        {kpiCard(
          <CalendarCheck className="h-4 w-4" aria-hidden="true" />,
          t('uxProgress.chart.kpiGoalDays'),
          t('uxProgress.chart.goalDaysValue', { value: kpis.goalDays.total }),
          kpis.goalDays,
          'kpi-goal-days',
        )}
        {kpiCard(
          <ListChecks className="h-4 w-4" aria-hidden="true" />,
          t('uxProgress.chart.kpiSessions'),
          t('uxProgress.chart.sessionsValue', { value: kpis.sessions.total }),
          kpis.sessions,
          'kpi-sessions',
        )}
      </div>

      <div
        data-testid="weekly-goal"
        className="flex flex-col gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            {t('uxProgress.chart.weeklyTitle')}
          </h3>
          <span className="tabular-nums text-sm font-bold text-[var(--text-primary)]">
            {t('uxProgress.chart.weeklySummary', {
              minutes: formatNumber(weekly.minutes),
              target: formatNumber(weekly.targetMinutes),
            })}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={t('uxProgress.chart.weeklyAria', { pct: weekly.pct })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={weekly.pct}
          className="h-2 overflow-hidden rounded-full bg-[var(--bg-recessed)]"
        >
          <div
            className="h-full rounded-full bg-[var(--accent-solid-bg)] transition-[width] motion-reduce:transition-none"
            style={{ width: `${weekly.pct}%` }}
          />
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
          {weekly.pct >= 100
            ? t('uxProgress.chart.weeklyDone')
            : t('uxProgress.chart.weeklyHint', { days: weekly.daysLeft })}
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            {t('uxProgress.chart.dailyTitle')}
          </h3>
          <span
            role="status"
            data-testid="speaking-daily-tooltip"
            className="min-h-6 rounded-md border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-2 py-0.5 tabular-nums text-xs font-medium text-[var(--text-primary)] empty:invisible"
          >
            {activeDay
              ? t(
                  activeDay.activeMinutes >= goalMinutes
                    ? 'uxProgress.chart.tooltipMet'
                    : 'uxProgress.chart.tooltip',
                  {
                    date: dayKeyLabel(activeDay.dateKey),
                    minutes: formatNumber(activeDay.activeMinutes),
                  },
                )
              : ''}
          </span>
        </div>
        <svg
          role="group"
          data-testid="speaking-minutes-14d-svg"
          aria-label={t('uxProgress.chart.dailyAria', { goal: goalMinutes })}
          viewBox={`0 0 ${DAILY_SVG_W} ${DAILY_SVG_H}`}
          onKeyDown={onDailyKey}
          className="h-40 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2"
        >
          <title>{t('uxProgress.chart.dailyTitle')}</title>
          {[0.25, 0.5, 0.75].map((ratio) => {
            const gridY = PAD_T + plotH * (1 - ratio);
            return (
              <line
                key={ratio}
                x1={PAD_L}
                y1={gridY}
                x2={DAILY_SVG_W - PAD_R}
                y2={gridY}
                stroke="var(--border-subtle)"
                strokeOpacity={0.55}
                strokeDasharray="2 3"
                strokeWidth={1}
              />
            );
          })}
          <line
            x1={PAD_L}
            y1={PAD_T + plotH}
            x2={DAILY_SVG_W - PAD_R}
            y2={PAD_T + plotH}
            stroke="var(--border-subtle)"
            strokeWidth={1}
          />
          <line
            x1={PAD_L}
            y1={goalY}
            x2={DAILY_SVG_W - PAD_R}
            y2={goalY}
            stroke="var(--state-waiting)"
            strokeWidth={1.5}
            strokeDasharray="4 3"
          />
          <text x={4} y={goalY + 3} fontSize="10" fill="var(--state-waiting)">
            {goalMinutes}p
          </text>
          {!hideMaxLabel && (
            <text x={4} y={PAD_T + 4} fontSize="10" fill="var(--text-secondary)">
              {maxMinutes}p
            </text>
          )}

          {dailyHistory.map((day, idx) => {
            const barH = (day.activeMinutes / maxMinutes) * plotH;
            const clampedBarH = Math.max(2, barH);
            const x = PAD_L + idx * barStep + (barStep - barW) / 2;
            const y = PAD_T + plotH - clampedBarH;
            const metGoal = day.activeMinutes >= goalMinutes;
            const isActive = activeDayIdx === idx;
            const label = t(
              metGoal ? 'uxProgress.chart.barLabelMet' : 'uxProgress.chart.barLabel',
              {
                date: dayKeyLabel(day.dateKey),
                minutes: formatNumber(day.activeMinutes),
              },
            );
            return (
              <g
                key={day.dateKey}
                role="button"
                tabIndex={0}
                aria-label={label}
                aria-pressed={isActive}
                data-testid={`speaking-day-${idx}`}
                onMouseEnter={() => setActiveDayIdx(idx)}
                onMouseLeave={() => setActiveDayIdx((curr) => (curr === idx ? null : curr))}
                onFocus={() => setActiveDayIdx(idx)}
                onBlur={() => setActiveDayIdx((curr) => (curr === idx ? null : curr))}
                onClick={() => setActiveDayIdx(idx)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setActiveDayIdx(idx);
                  }
                }}
                className={`cursor-pointer ${FOCUS_CLASS}`}
              >
                <path
                  d={`M ${PAD_L + idx * barStep} ${PAD_T} h ${barStep} v ${plotH} h ${-barStep} Z`}
                  fill="transparent"
                />
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={clampedBarH}
                  rx={3}
                  fill={metGoal ? 'var(--state-success)' : 'var(--state-ai-speaking)'}
                  className={`transition-opacity duration-150 ${
                    isActive ? 'opacity-100' : day.activeMinutes > 0 ? 'opacity-90' : 'opacity-25'
                  }`}
                />
                {metGoal && (
                  <text
                    x={x + barW / 2}
                    y={Math.max(PAD_T + 8, y - 3)}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="700"
                    fill="var(--state-success)"
                    aria-hidden="true"
                  >
                    ✓
                  </text>
                )}
                {(idx === 0 || idx === 6 || idx === 13) && (
                  <text
                    x={x + barW / 2}
                    y={DAILY_SVG_H - 6}
                    textAnchor="middle"
                    fontSize="10"
                    fill="var(--text-secondary)"
                    aria-hidden="true"
                  >
                    {day.dateKey.slice(5)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        <p className="text-xs text-[var(--text-secondary)]">{t('uxProgress.chart.dailyLegend')}</p>
        <details data-testid="speaking-minutes-table-details" className="text-xs">
          <summary className="lingo-focusable min-h-11 cursor-pointer py-2.5 font-semibold text-[var(--accent-text)]">
            {t('uxProgress.chart.viewAsTable')}
          </summary>
          <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
            <table data-testid="speaking-minutes-table" className="w-full text-left">
              <caption className="sr-only">{t('uxProgress.chart.dailyTitle')}</caption>
              <thead className="bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    {t('uxProgress.chart.tableDay')}
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    {t('uxProgress.chart.tableMinutes')}
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    {t('uxProgress.chart.tableGoal')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {dailyHistory.map((day) => (
                  <tr key={day.dateKey}>
                    <th scope="row" className="px-3 py-1.5 font-medium text-[var(--text-primary)]">
                      {dayKeyLabel(day.dateKey)}
                    </th>
                    <td className="px-3 py-1.5 tabular-nums">{formatNumber(day.activeMinutes)}</td>
                    <td className="px-3 py-1.5">
                      {day.activeMinutes >= goalMinutes
                        ? t('uxProgress.chart.goalMet')
                        : t('uxProgress.chart.goalNotMet')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
          {t('uxProgress.chart.bandTitle')}
        </h3>
        <BandTrendChart points={bandPoints} />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            {t('uxProgress.chart.speedTitle')}
          </h3>
          <span
            role="status"
            data-testid="speaking-fluency-tooltip"
            className="min-h-6 rounded-md border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-2 py-0.5 tabular-nums text-xs font-medium text-[var(--text-primary)] empty:invisible"
          >
            {activeSpeedPoint
              ? t('uxProgress.chart.speedPoint', {
                  date: activeSpeedPoint.dateLabel,
                  speed: activeSpeedPoint.speed,
                  unit: activeSpeedPoint.unit,
                  minutes: activeSpeedPoint.minutes,
                })
              : ''}
          </span>
        </div>

        {recentSessions.length === 0 ? (
          <div
            data-testid="speaking-progress-empty"
            className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-6 text-center"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--tint-brand-bg)] text-[var(--accent-text)]">
              <TrendingUp className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="flex max-w-sm flex-col gap-1">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {t('uxProgress.chart.emptyTitle')}
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                {t('uxProgress.chart.emptyBody')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveScreen('home')}
              className="lingo-press lingo-focusable min-h-11 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)]"
            >
              {t('uxProgress.chart.goHome')}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {hasMixedSpeedUnits ? (
              <p
                data-testid="speaking-mixed-units-note"
                className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3.5 py-2.5 text-xs text-[var(--text-secondary)]"
              >
                {t('uxProgress.chart.mixedUnits')}
              </p>
            ) : (
              speedPoints.points.length > 0 && (
                <div className="flex flex-col gap-1">
                  <svg
                    role="group"
                    data-testid="speaking-fluency-20s-svg"
                    aria-label={t('uxProgress.chart.speedAria')}
                    viewBox={`0 0 ${DAILY_SVG_W} 92`}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        setHoveredSpeedIdx(null);
                      }
                    }}
                    className="h-24 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2"
                  >
                    <defs>
                      <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--state-ai-speaking)" stopOpacity="0.3" />
                        <stop
                          offset="100%"
                          stopColor="var(--state-ai-speaking)"
                          stopOpacity="0.01"
                        />
                      </linearGradient>
                    </defs>
                    {speedPoints.optimal && (
                      <rect
                        data-testid="speaking-optimal-band"
                        x={PAD_L}
                        y={speedPoints.optimal.y1}
                        width={DAILY_SVG_W - PAD_L - PAD_R}
                        height={speedPoints.optimal.y2 - speedPoints.optimal.y1}
                        fill="var(--state-success)"
                        fillOpacity={0.12}
                      />
                    )}
                    {[22, 49, 76].map((gridY) => (
                      <line
                        key={gridY}
                        x1={PAD_L}
                        y1={gridY}
                        x2={DAILY_SVG_W - PAD_R}
                        y2={gridY}
                        stroke="var(--border-subtle)"
                        strokeOpacity={0.55}
                        strokeDasharray={gridY === 76 ? undefined : '2 3'}
                        strokeWidth={1}
                      />
                    ))}
                    {speedPoints.areaPath && (
                      <path d={speedPoints.areaPath} fill={`url(#${gradientId})`} />
                    )}
                    {speedPoints.points.length >= 2 && (
                      <path
                        d={speedPoints.strokePath}
                        fill="none"
                        stroke="var(--state-ai-speaking)"
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                    {speedPoints.points.map((pt, idx) => {
                      const isActive = hoveredSpeedIdx === idx;
                      return (
                        <circle
                          key={`${idx}-${pt.x.toFixed(1)}`}
                          cx={pt.x}
                          cy={pt.y}
                          r={isActive ? 4.5 : 3}
                          tabIndex={0}
                          role="img"
                          aria-label={t('uxProgress.chart.speedPoint', {
                            date: pt.dateLabel,
                            speed: pt.speed,
                            unit: pt.unit,
                            minutes: pt.minutes,
                          })}
                          fill={isActive ? 'var(--accent-text)' : 'var(--state-ai-speaking)'}
                          stroke={isActive ? 'var(--bg-surface)' : 'transparent'}
                          strokeWidth={isActive ? 1.5 : 20}
                          onMouseEnter={() => setHoveredSpeedIdx(idx)}
                          onMouseLeave={() =>
                            setHoveredSpeedIdx((curr) => (curr === idx ? null : curr))
                          }
                          onFocus={() => setHoveredSpeedIdx(idx)}
                          onBlur={() => setHoveredSpeedIdx((curr) => (curr === idx ? null : curr))}
                          onClick={() => setHoveredSpeedIdx(idx)}
                          className={`cursor-pointer transition-all duration-150 ${FOCUS_CLASS}`}
                        />
                      );
                    })}
                    <text x={4} y={22} fontSize="10" fill="var(--text-secondary)">
                      {speedPoints.maxSpeed}
                    </text>
                    <text x={4} y={80} fontSize="10" fill="var(--text-secondary)">
                      {speedPoints.minSpeed}
                    </text>
                  </svg>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {t('uxProgress.chart.speedUnit', { unit: speedUnit })}
                    {speedPoints.optimal &&
                      ` · ${t('uxProgress.chart.speedOptimal', {
                        cefr: speedPoints.optimal.cefr,
                        min: speedPoints.optimal.min,
                        max: speedPoints.optimal.max,
                        unit: speedUnit,
                      })}`}
                  </p>
                </div>
              )
            )}

            <div className="max-h-72 overflow-x-auto overflow-y-auto rounded-xl border border-[var(--border-subtle)]">
              <table data-testid="speaking-fluency-table" className="w-full text-left text-xs">
                <caption className="sr-only">{t('uxProgress.chart.tableTitle')}</caption>
                <thead className="sticky top-0 bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">
                      {t('uxProgress.chart.colSession')}
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      {t('uxProgress.chart.colSpeed')}
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      {t('uxProgress.chart.colFiller')}
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      {t('uxProgress.chart.colBand')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {recentSessions
                    .slice()
                    .reverse()
                    .map((session) => {
                      const filler =
                        session.evaluationMode === 'text_fallback'
                          ? null
                          : (session.evaluation?.contextualFillerCount ?? session.fillerCount ?? 0);
                      const trustLevel = getEvaluationTrustLevel(session);
                      const band = session.evaluation?.overallBand;
                      const bandText =
                        trustLevel === 'audio' && band
                          ? band
                          : trustLevel === 'estimated' && band
                            ? t('debriefTrust.bandEstimatedShort', { band })
                            : t('debriefTrust.bandUnscored');
                      return (
                        <tr key={session.id}>
                          <td className="px-3 py-2 font-medium text-[var(--text-primary)]">
                            {session.topicTitle.includes('{')
                              ? stripJaRubyAnnotations(session.topicTitle)
                              : session.topicTitle}
                          </td>
                          <td className="px-3 py-2 tabular-nums text-[var(--text-primary)]">
                            {session.speedMetric !== null
                              ? `${session.speedMetric} ${session.speedUnit.toUpperCase()}`
                              : t('uxProgress.chart.noValue')}
                          </td>
                          <td className="px-3 py-2 tabular-nums text-[var(--text-secondary)]">
                            {filler ?? t('uxProgress.chart.noValue')}
                          </td>
                          <td
                            data-trust={trustLevel}
                            className={`px-3 py-2 tabular-nums font-semibold ${
                              trustLevel === 'audio'
                                ? 'text-[var(--state-success)]'
                                : 'text-[var(--text-secondary)]'
                            }`}
                          >
                            {bandText}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export default SpeakingProgressChart;
