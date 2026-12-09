import { Clock, Flame, Gauge, TrendingUp } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { stripJaRubyAnnotations } from '../../../core/languages/JaRubyParser';
import {
  computeDailyMinutesHistory,
  DEFAULT_DAILY_SPEAKING_GOAL_MINUTES,
} from '../../../core/scoring/SpeakingStreakCalculator';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { getEvaluationTrustLevel } from '../../../state/evaluationHelpers';
import { SegmentedControl } from '../ui/SegmentedControl';

const DAILY_SVG_W = 420;
const DAILY_SVG_H = 140;
const PAD_L = 40;
const PAD_R = 12;
const PAD_T = 14;
const PAD_B = 24;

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

/**
 * Pure-SVG lazy progress chart (`<= 300` lines, zero external chart libs) mounted inside `LibraryScreen`:
 * 1) 3-KPI strip (14-day total minutes, goal days achieved, latest speaking pace)
 * 2) 14-day Active Speaking Minutes bar chart vs dashed `dailySpeakingGoalMinutes` line
 * 3) 20-session Speaking Fluency & Quality trend (speed sparkline + scrollable table)
 */
export function SpeakingProgressChart() {
  const sessions = useAppStore((s) => s.sessions);
  const settings = useAppStore((s) => s.settings);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const gradientId = useId();
  const goalMinutes = settings.dailySpeakingGoalMinutes ?? DEFAULT_DAILY_SPEAKING_GOAL_MINUTES;

  const [languageFilter, setLanguageFilter] = useState<string>(
    () => settings.preferredLanguage || 'all',
  );
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);
  const [hoveredSpeedIdx, setHoveredSpeedIdx] = useState<number | null>(null);

  const availableLanguages = useMemo(() => {
    const langs = new Set<string>();
    for (const p of languageRegistry.listProfiles()) {
      langs.add(p.code);
    }
    for (const s of sessions) {
      if (s.deletedAt == null) {
        langs.add(s.language);
      }
    }
    return Array.from(langs);
  }, [languageRegistry, sessions]);

  const languageOptions = useMemo(
    () => [
      { value: 'all', label: 'Tất cả' },
      ...availableLanguages.map((code) => ({
        value: code,
        label: code.toUpperCase(),
      })),
    ],
    [availableLanguages],
  );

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

  const recentSessions = useMemo(
    () =>
      filteredSessions
        .slice()
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(-20),
    [filteredSessions],
  );

  const kpiStats = useMemo(() => {
    const totalMinutes14d = dailyHistory.reduce((acc, day) => acc + day.activeMinutes, 0);
    const goalDaysMet = dailyHistory.filter((day) => day.activeMinutes >= goalMinutes).length;
    return {
      totalMinutes14d: Math.round(totalMinutes14d * 10) / 10,
      goalDaysMet,
      sessionCount20: recentSessions.length,
    };
  }, [dailyHistory, goalMinutes, recentSessions]);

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
    if (hasMixedSpeedUnits) {
      return {
        strokePath: '',
        areaPath: '',
        points: [] as SpeedTrendPoint[],
        minSpeed: 0,
        maxSpeed: 0,
      };
    }
    const valid = recentSessions
      .map((s, idx) => ({ idx, session: s, speed: s.speedMetric }))
      .filter(
        (p): p is { idx: number; session: (typeof recentSessions)[number]; speed: number } =>
          typeof p.speed === 'number',
      );
    if (valid.length === 0) {
      return {
        strokePath: '',
        areaPath: '',
        points: [] as SpeedTrendPoint[],
        minSpeed: 0,
        maxSpeed: 0,
      };
    }
    const minSpeed = Math.min(...valid.map((v) => v.speed));
    const maxSpeed = Math.max(...valid.map((v) => v.speed), minSpeed + 1);
    const total = Math.max(1, recentSessions.length - 1);
    const points: SpeedTrendPoint[] = valid.map((pt) => {
      const x =
        valid.length === 1
          ? PAD_L + plotW / 2
          : PAD_L + (pt.idx / total) * (DAILY_SVG_W - PAD_L - PAD_R);
      const norm = valid.length === 1 ? 0.5 : (pt.speed - minSpeed) / (maxSpeed - minSpeed);
      const y = 76 - norm * 54;
      const dateLabel = new Date(pt.session.createdAt).toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
      });
      const minutes = Math.round((pt.session.activeSpeakingSec / 60) * 10) / 10;
      const topic = pt.session.topicTitle.includes('{')
        ? stripJaRubyAnnotations(pt.session.topicTitle)
        : pt.session.topicTitle;
      return {
        x,
        y,
        speed: pt.speed,
        unit: pt.session.speedUnit.toUpperCase(),
        dateLabel,
        minutes,
        topic,
      };
    });
    const { strokePath, areaPath } = buildSmoothCurvePaths(points, 76, 22);
    return { strokePath, areaPath, points, minSpeed, maxSpeed };
  }, [hasMixedSpeedUnits, plotW, recentSessions]);

  const activeDay = hoveredDayIdx !== null ? (dailyHistory[hoveredDayIdx] ?? null) : null;
  const activeSpeedPoint =
    hoveredSpeedIdx !== null ? (speedPoints.points[hoveredSpeedIdx] ?? null) : null;

  return (
    <section
      aria-label="Biểu đồ tiến độ luyện nói"
      data-testid="speaking-progress-chart"
      className="flex flex-col gap-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            Xu hướng Luyện nói (14 ngày &amp; 20 phiên)
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedControl
            testId="speaking-progress-lang-filter"
            ariaLabel="Lọc ngôn ngữ biểu đồ tiến độ"
            scrollable
            size="sm"
            value={languageFilter}
            onChange={setLanguageFilter}
            options={languageOptions}
          />
          <span className="rounded-lg bg-[var(--tint-wait-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--state-waiting)]">
            Mục tiêu: {goalMinutes} phút/ngày
          </span>
        </div>
      </div>

      <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="lingo-card-hover flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--tint-ai-bg)] text-[var(--state-ai-speaking)]">
            <Clock className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="flex flex-col">
            <span className="text-xs text-[var(--text-secondary)]">Tổng nói 14 ngày</span>
            <span className="tabular-nums text-base font-bold text-[var(--text-primary)]">
              {kpiStats.totalMinutes14d} phút
            </span>
          </div>
        </div>

        <div className="lingo-card-hover flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--tint-success-bg)] text-[var(--state-success)]">
            <Flame className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="flex flex-col">
            <span className="text-xs text-[var(--text-secondary)]">Ngày đạt mục tiêu</span>
            <span className="tabular-nums text-base font-bold text-[var(--text-primary)]">
              {kpiStats.goalDaysMet} / 14 ngày
            </span>
          </div>
        </div>

        <div className="lingo-card-hover flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--tint-brand-bg)] text-[var(--accent-text)]">
            <Gauge className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="flex flex-col">
            <span className="text-xs text-[var(--text-secondary)]">Phiên đã ghi nhận</span>
            <span className="tabular-nums text-base font-bold text-[var(--text-primary)]">
              {kpiStats.sessionCount20} phiên
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            Phút nói thực tế 14 ngày gần nhất
          </h3>
          {activeDay && (
            <span
              data-testid="speaking-daily-tooltip"
              className="rounded-md border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-2 py-0.5 tabular-nums text-[11px] font-medium text-[var(--text-primary)]"
            >
              {activeDay.dateKey.slice(5)} · {Math.round(activeDay.activeMinutes * 10) / 10} phút
            </span>
          )}
        </div>
        <svg
          role="img"
          data-testid="speaking-minutes-14d-svg"
          aria-label={`Biểu đồ cột phút nói 14 ngày gần nhất với mục tiêu ${goalMinutes} phút/ngày`}
          viewBox={`0 0 ${DAILY_SVG_W} ${DAILY_SVG_H}`}
          className="h-40 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2"
        >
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
            return (
              <g key={day.dateKey}>
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={clampedBarH}
                  rx={3}
                  fill={metGoal ? 'var(--state-success)' : 'var(--state-ai-speaking)'}
                  onMouseEnter={() => setHoveredDayIdx(idx)}
                  onMouseLeave={() => setHoveredDayIdx((curr) => (curr === idx ? null : curr))}
                  className={`cursor-pointer transition-opacity duration-150 ${
                    day.activeMinutes > 0
                      ? 'opacity-90 hover:opacity-100'
                      : 'opacity-25 hover:opacity-55'
                  }`}
                />
                {(idx === 0 || idx === 6 || idx === 13) && (
                  <text
                    x={x + barW / 2}
                    y={DAILY_SVG_H - 6}
                    textAnchor="middle"
                    fontSize="10"
                    fill="var(--text-secondary)"
                  >
                    {day.dateKey.slice(5)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            Độ trôi chảy &amp; chất lượng (20 phiên gần nhất)
          </h3>
          {activeSpeedPoint && (
            <span
              data-testid="speaking-fluency-tooltip"
              className="rounded-md border border-[var(--state-ai-speaking)]/40 bg-[var(--tint-ai-bg)] px-2 py-0.5 tabular-nums text-[11px] font-medium text-[var(--state-ai-speaking)]"
            >
              {activeSpeedPoint.dateLabel} · {activeSpeedPoint.speed} {activeSpeedPoint.unit} ·{' '}
              {activeSpeedPoint.minutes} phút
            </span>
          )}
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
                Chưa có dữ liệu xu hướng tốc độ nói
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Hoàn thành buổi luyện đầu tiên để theo dõi biểu đồ WPM/SPM/CPM, từ đệm và tiến bộ
                qua từng phiên.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveScreen('home')}
              className="lingo-press lingo-focusable min-h-10 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)]"
            >
              Về trang chủ để luyện
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {hasMixedSpeedUnits ? (
              <p
                data-testid="speaking-mixed-units-note"
                className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3.5 py-2.5 text-xs text-[var(--text-secondary)]"
              >
                Đang xem tất cả ngôn ngữ (WPM / SPM / CPM dùng đơn vị khác nhau nên không gộp trên 1
                trục). Chọn từng ngôn ngữ ở bộ lọc trên để xem biểu đồ đường tốc độ.
              </p>
            ) : (
              speedPoints.points.length > 0 && (
                <svg
                  role="img"
                  data-testid="speaking-fluency-20s-svg"
                  aria-label="Biểu đồ đường tốc độ nói qua 20 phiên gần nhất"
                  viewBox={`0 0 ${DAILY_SVG_W} 92`}
                  className="h-24 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2"
                >
                  <defs>
                    <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--state-ai-speaking)" stopOpacity="0.3" />
                      <stop offset="100%" stopColor="var(--state-ai-speaking)" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>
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
                        aria-label={`${pt.dateLabel}: ${pt.speed} ${pt.unit}, ${pt.minutes} phút`}
                        fill={isActive ? 'var(--accent-text)' : 'var(--state-ai-speaking)'}
                        stroke="var(--bg-surface)"
                        strokeWidth={isActive ? 1.5 : 0}
                        onMouseEnter={() => setHoveredSpeedIdx(idx)}
                        onMouseLeave={() =>
                          setHoveredSpeedIdx((curr) => (curr === idx ? null : curr))
                        }
                        onFocus={() => setHoveredSpeedIdx(idx)}
                        onBlur={() => setHoveredSpeedIdx((curr) => (curr === idx ? null : curr))}
                        className="cursor-pointer opacity-90 outline-none transition-all duration-150 hover:opacity-100"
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
              )
            )}

            <div className="max-h-72 overflow-x-auto overflow-y-auto rounded-xl border border-[var(--border-subtle)]">
              <table data-testid="speaking-fluency-table" className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-3 py-2 font-medium">Buổi nói</th>
                    <th className="px-3 py-2 font-medium">Tốc độ</th>
                    <th className="px-3 py-2 font-medium">Từ đệm</th>
                    <th className="px-3 py-2 font-medium">Band</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {recentSessions
                    .slice()
                    .reverse()
                    .map((session) => {
                      const filler =
                        session.evaluation?.contextualFillerCount ?? session.fillerCount ?? 0;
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
                              : '—'}
                          </td>
                          <td className="px-3 py-2 tabular-nums text-[var(--text-secondary)]">
                            {filler}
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
