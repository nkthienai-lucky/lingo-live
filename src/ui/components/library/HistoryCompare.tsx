import { X } from 'lucide-react';
import type { SessionRecord } from '../../../core/storage/types';
import { t } from '../../../locales';
import '../../../locales/lazy/progress';
import { formatDate, formatNumber } from '../../utils/format';
import { formatClock } from '../../utils/formatClock';

interface CompareRow {
  id: string;
  label: string;
  a: string;
  b: string;
  /** `b - a` for numeric rows; `null` when the rows are not comparable. */
  delta: number | null;
  /** `true` when a higher value is the better direction (score), `false` for fillers. */
  higherIsBetter: boolean;
}

function numericBand(session: SessionRecord): number | null {
  const parsed = Number.parseFloat(session.evaluation?.overallBand ?? '');
  return Number.isFinite(parsed) ? parsed : null;
}

/** Rows of the "compare two sessions" table (`UX-DBF-45`): only what both sessions measured. */
export function buildCompareRows(a: SessionRecord, b: SessionRecord): CompareRow[] {
  const rows: CompareRow[] = [];
  const bandA = a.evaluation?.overallBand;
  const bandB = b.evaluation?.overallBand;
  if (bandA && bandB) {
    const numA = numericBand(a);
    const numB = numericBand(b);
    rows.push({
      id: 'band',
      label: t('uxProgress.history.compare.band'),
      a: bandA,
      b: bandB,
      delta: numA !== null && numB !== null ? numB - numA : null,
      higherIsBetter: true,
    });
  }
  if (a.speedUnit === b.speedUnit && a.speedMetric != null && b.speedMetric != null) {
    rows.push({
      id: 'speed',
      label: t('uxProgress.history.compare.speed', { unit: a.speedUnit.toUpperCase() }),
      a: formatNumber(a.speedMetric),
      b: formatNumber(b.speedMetric),
      delta: b.speedMetric - a.speedMetric,
      higherIsBetter: true,
    });
  }
  rows.push({
    id: 'filler',
    label: t('uxProgress.history.compare.filler'),
    a: formatNumber(a.fillerCount),
    b: formatNumber(b.fillerCount),
    delta: b.fillerCount - a.fillerCount,
    higherIsBetter: false,
  });
  rows.push({
    id: 'time',
    label: t('uxProgress.history.compare.time'),
    a: formatClock(a.activeSpeakingSec),
    b: formatClock(b.activeSpeakingSec),
    delta: b.activeSpeakingSec - a.activeSpeakingSec,
    higherIsBetter: true,
  });
  const dimsB = new Map((b.evaluation?.dimensions ?? []).map((d) => [d.key, d]));
  for (const dim of a.evaluation?.dimensions ?? []) {
    const other = dimsB.get(dim.key);
    if (other && dim.maxScore > 0 && other.maxScore > 0) {
      rows.push({
        id: `dim-${dim.key}`,
        label: dim.labelVi,
        a: `${formatNumber(dim.score)}/${formatNumber(dim.maxScore)}`,
        b: `${formatNumber(other.score)}/${formatNumber(other.maxScore)}`,
        delta: other.score / other.maxScore - dim.score / dim.maxScore,
        higherIsBetter: true,
      });
    }
  }
  return rows;
}

function deltaText(row: CompareRow): { text: string; aria: string } {
  if (row.delta === null || Math.abs(row.delta) < 1e-9) {
    return { text: '=', aria: t('uxProgress.history.compare.same') };
  }
  const better = row.higherIsBetter ? row.delta > 0 : row.delta < 0;
  const magnitude = Number.isInteger(row.delta)
    ? formatNumber(Math.abs(row.delta))
    : formatNumber(Math.round(Math.abs(row.delta) * 100) / 100);
  return {
    text: `${row.delta > 0 ? '▲ +' : '▼ −'}${magnitude}`,
    aria: t(better ? 'uxProgress.history.compare.better' : 'uxProgress.history.compare.worse'),
  };
}

export interface HistoryCompareProps {
  /** Older first: column A is the earlier session. */
  sessions: readonly [SessionRecord, SessionRecord];
  onClose: () => void;
}

/** Two sessions side by side with a ▲/▼ delta per measure; text and symbol, never colour alone. */
export function HistoryCompare({ sessions, onClose }: HistoryCompareProps) {
  const [a, b] = sessions;
  const rows = buildCompareRows(a, b);
  const heading = (s: SessionRecord) =>
    `${formatDate(s.createdAt, { dateStyle: 'short' })} · ${s.topicTitle.replace(/[{}|]/g, '')}`;
  return (
    <section
      aria-label={t('uxProgress.history.compare.title')}
      data-testid="history-compare"
      className="flex flex-col gap-3 rounded-xl border border-[var(--accent-text)]/40 bg-[var(--bg-elevated)] p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          {t('uxProgress.history.compare.title')}
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('uxProgress.history.compare.close')}
          className="lingo-press lingo-focusable min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg hover:bg-[var(--bg-surface)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-left text-[var(--text-secondary)]">
              <th scope="col" className="py-2 pr-2 font-medium">
                {t('uxProgress.history.compare.measure')}
              </th>
              <th scope="col" className="py-2 pr-2 font-medium">
                {heading(a)}
              </th>
              <th scope="col" className="py-2 pr-2 font-medium">
                {heading(b)}
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                {t('uxProgress.history.compare.change')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const delta = deltaText(row);
              return (
                <tr key={row.id} className="border-b border-[var(--border-subtle)] last:border-0">
                  <th scope="row" className="py-2 pr-2 text-left font-medium">
                    {row.label}
                  </th>
                  <td className="py-2 pr-2 tabular-nums">{row.a}</td>
                  <td className="py-2 pr-2 tabular-nums">{row.b}</td>
                  <td
                    data-testid={`history-compare-${row.id}`}
                    aria-label={delta.aria}
                    className="py-2 text-right font-semibold tabular-nums"
                  >
                    {delta.text}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
