import { TrendingUp } from 'lucide-react';
import { useMemo } from 'react';
import {
  computeDailyMinutesHistory,
  DEFAULT_DAILY_SPEAKING_GOAL_MINUTES,
} from '../../../core/scoring/SpeakingStreakCalculator';
import { useAppStore } from '../../../state/appStore';

const DAILY_SVG_W = 420;
const DAILY_SVG_H = 140;
const PAD_L = 32;
const PAD_R = 12;
const PAD_T = 14;
const PAD_B = 24;

/**
 * Pure-SVG lazy progress chart (`<= 300` lines, zero external chart libs) mounted inside `LibraryScreen`:
 * 1) 14-day Active Speaking Minutes bar chart vs dashed `dailySpeakingGoalMinutes` line.
 * 2) 20-session Speaking Fluency & Quality trend (speed sparkline + table).
 */
export function SpeakingProgressChart() {
  const sessions = useAppStore((s) => s.sessions);
  const settings = useAppStore((s) => s.settings);
  const goalMinutes = settings.dailySpeakingGoalMinutes ?? DEFAULT_DAILY_SPEAKING_GOAL_MINUTES;

  const dailyHistory = useMemo(() => computeDailyMinutesHistory(sessions, 14), [sessions]);

  const recentSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.deletedAt == null)
        .slice()
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(-20),
    [sessions],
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

  const speedPoints = useMemo(() => {
    const valid = recentSessions
      .map((s, idx) => ({ idx, speed: s.speedMetric }))
      .filter((p): p is { idx: number; speed: number } => typeof p.speed === 'number');
    if (valid.length === 0) {
      return {
        polyline: '',
        points: [] as Array<{ x: number; y: number; speed: number }>,
        minSpeed: 0,
        maxSpeed: 0,
      };
    }
    const minSpeed = Math.min(...valid.map((v) => v.speed));
    const maxSpeed = Math.max(...valid.map((v) => v.speed), minSpeed + 1);
    const total = Math.max(1, recentSessions.length - 1);
    const points = valid.map((pt) => {
      const x = PAD_L + (pt.idx / total) * (DAILY_SVG_W - PAD_L - PAD_R);
      const norm = (pt.speed - minSpeed) / (maxSpeed - minSpeed);
      const y = 76 - norm * 54;
      return { x, y, speed: pt.speed };
    });
    const polyline = points.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
    return { polyline, points, minSpeed, maxSpeed };
  }, [recentSessions]);

  return (
    <section
      aria-label="Biểu đồ tiến độ luyện nói"
      data-testid="speaking-progress-chart"
      className="flex flex-col gap-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-[var(--state-ai-speaking)]" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            Xu hướng Luyện nói (14 ngày &amp; 20 phiên)
          </h2>
        </div>
        <span className="rounded-md bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]">
          Mục tiêu: {goalMinutes} phút/ngày
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
          Phút nói thực tế 14 ngày gần nhất
        </h3>
        <svg
          role="img"
          data-testid="speaking-minutes-14d-svg"
          aria-label={`Biểu đồ cột phút nói 14 ngày gần nhất với mục tiêu ${goalMinutes} phút/ngày`}
          viewBox={`0 0 ${DAILY_SVG_W} ${DAILY_SVG_H}`}
          className="h-40 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2"
        >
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
          <text x={4} y={goalY + 3} fontSize="9" fill="var(--state-waiting)">
            {goalMinutes}p
          </text>
          <text x={4} y={PAD_T + 4} fontSize="9" fill="var(--text-secondary)">
            {maxMinutes}p
          </text>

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
                  opacity={day.activeMinutes > 0 ? 0.9 : 0.25}
                />
                {(idx === 0 || idx === 6 || idx === 13) && (
                  <text
                    x={x + barW / 2}
                    y={DAILY_SVG_H - 6}
                    textAnchor="middle"
                    fontSize="9"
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
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
          Độ trôi chảy &amp; chất lượng (20 phiên gần nhất)
        </h3>

        {recentSessions.length === 0 ? (
          <p
            data-testid="speaking-progress-empty"
            className="rounded-xl border border-dashed border-[var(--border-subtle)] p-5 text-center text-sm text-[var(--text-secondary)]"
          >
            Chưa có phiên luyện nói nào để vẽ xu hướng WPM và từ đệm.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {speedPoints.points.length > 0 && (
              <svg
                role="img"
                data-testid="speaking-fluency-20s-svg"
                aria-label="Biểu đồ đường tốc độ nói qua 20 phiên gần nhất"
                viewBox={`0 0 ${DAILY_SVG_W} 92`}
                className="h-24 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2"
              >
                <polyline
                  fill="none"
                  stroke="var(--state-ai-speaking)"
                  strokeWidth={2}
                  points={speedPoints.polyline}
                />
                {speedPoints.points.map((pt, idx) => (
                  <circle
                    key={`${idx}-${pt.x.toFixed(1)}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={3}
                    fill="var(--state-ai-speaking)"
                  />
                ))}
                <text x={4} y={22} fontSize="9" fill="var(--text-secondary)">
                  {speedPoints.maxSpeed}
                </text>
                <text x={4} y={80} fontSize="9" fill="var(--text-secondary)">
                  {speedPoints.minSpeed}
                </text>
              </svg>
            )}

            <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
              <table data-testid="speaking-fluency-table" className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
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
                      const band = session.evaluation?.overallBand ?? session.targetBand;
                      return (
                        <tr key={session.id}>
                          <td className="px-3 py-2 font-medium text-[var(--text-primary)]">
                            {session.topicTitle}
                          </td>
                          <td className="px-3 py-2 tabular-nums text-[var(--text-primary)]">
                            {session.speedMetric !== null
                              ? `${session.speedMetric} ${session.speedUnit.toUpperCase()}`
                              : '—'}
                          </td>
                          <td className="px-3 py-2 tabular-nums text-[var(--text-secondary)]">
                            {filler}
                          </td>
                          <td className="px-3 py-2 tabular-nums font-semibold text-[var(--state-success)]">
                            {band}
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
