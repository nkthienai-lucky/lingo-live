import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PhaseAnnouncer } from '../../src/ui/components/mode/PhaseAnnouncer';
import { PhaseBar, type PhaseStep } from '../../src/ui/components/mode/PhaseBar';
import { useTimerAnnouncer } from '../../src/ui/hooks/useTimerAnnouncer';
import { seriousAxeViolations } from './helpers/axeScan';

afterEach(cleanup);

const STEPS: PhaseStep[] = [
  { id: 'prep', label: 'Chuẩn bị', state: 'done' },
  { id: 'speak', label: 'Nói', state: 'active' },
  { id: 'qa', label: 'Hỏi đáp', state: 'todo' },
  { id: 'extra', label: 'Thêm', state: 'skipped' },
];

describe('PhaseBar', () => {
  it('renders steps with state, marks the active one and reports done/skipped to SR', () => {
    render(<PhaseBar title="TOEIC Speaking" steps={STEPS} />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(items[1]).toHaveAttribute('aria-current', 'step');
    expect(items[0]).toHaveAttribute('data-state', 'done');
    expect(items[0]).toHaveTextContent('đã xong');
    expect(items[3]).toHaveTextContent('đã bỏ qua');
    expect(items[2]).not.toHaveAttribute('aria-current');
  });

  it('shows countdown, count-up and no timer according to kind', () => {
    const { rerender } = render(
      <PhaseBar title="m" steps={[]} timer={{ kind: 'down', seconds: 65 }} />,
    );
    expect(screen.getByRole('timer')).toHaveTextContent('01:05');
    rerender(
      <PhaseBar title="m" steps={[]} timer={{ kind: 'up', seconds: 5, softLimitSec: 90 }} />,
    );
    expect(screen.getByRole('timer')).toHaveTextContent('00:05');
    rerender(<PhaseBar title="m" steps={[]} timer={{ kind: 'none', seconds: 0 }} />);
    expect(screen.queryByRole('timer')).toBeNull();
  });

  it('flags the up-timer once the soft limit is passed', () => {
    render(<PhaseBar title="m" steps={[]} timer={{ kind: 'up', seconds: 91, softLimitSec: 90 }} />);
    expect(screen.getByRole('timer')).toHaveAttribute('data-over', 'true');
  });

  it('shows a pause badge and a reconnecting badge', () => {
    const { rerender } = render(<PhaseBar title="m" steps={[]} status="paused" />);
    expect(screen.getByText('Tạm dừng')).toBeInTheDocument();
    rerender(<PhaseBar title="m" steps={[]} status="reconnecting" />);
    expect(screen.getByText(/Đang nối lại/)).toBeInTheDocument();
  });

  it('renders progress and exactly one primary action', () => {
    const onPrimary = vi.fn();
    const onSecondary = vi.fn();
    render(
      <PhaseBar
        title="m"
        steps={STEPS}
        progress={{ label: 'Câu', current: 3, total: 11 }}
        primaryAction={{ label: 'Nộp bài', onClick: onPrimary }}
        secondaryActions={[{ label: 'Bỏ qua', onClick: onSecondary }]}
      />,
    );
    expect(screen.getByText('Câu 3/11')).toBeInTheDocument();
    const primaries = document.querySelectorAll('.ll-btn--primary');
    expect(primaries).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Nộp bài' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua' }));
    expect(onPrimary).toHaveBeenCalledTimes(1);
    expect(onSecondary).toHaveBeenCalledTimes(1);
  });

  it('has no serious/critical axe violations', async () => {
    const { container } = render(
      <main>
        <PhaseBar
          title="TOEIC Speaking"
          topic="Mô tả tranh"
          steps={STEPS}
          timer={{ kind: 'down', seconds: 30 }}
          status="paused"
          progress={{ label: 'Câu', current: 1, total: 3 }}
          primaryAction={{ label: 'Nộp bài', onClick: () => undefined }}
        />
      </main>,
    );
    expect(await seriousAxeViolations(container)).toEqual([]);
  });
});

describe('PhaseAnnouncer', () => {
  it('renders an always-mounted sr-only live region (assertive by default)', () => {
    const { rerender } = render(<PhaseAnnouncer message="" testId="ann" />);
    const region = screen.getByTestId('ann');
    expect(region).toHaveAttribute('aria-live', 'assertive');
    expect(region).toHaveClass('sr-only');
    rerender(<PhaseAnnouncer message="Còn 30 giây" testId="ann" politeness="polite" />);
    expect(screen.getByTestId('ann')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByTestId('ann')).toHaveTextContent('Còn 30 giây');
  });
});

describe('useTimerAnnouncer', () => {
  function setup(initial: { phaseKey: string; remainingSec: number; phaseLabel?: string }) {
    return renderHook((props) => useTimerAnnouncer(props), { initialProps: initial });
  }

  it('is silent on mount and on ordinary ticks', () => {
    const { result, rerender } = setup({ phaseKey: 'speak', remainingSec: 60 });
    expect(result.current).toBe('');
    for (const s of [59, 58, 45, 31]) {
      rerender({ phaseKey: 'speak', remainingSec: s });
      expect(result.current).toBe('');
    }
  });

  it('announces only at 30, 10 and 0 seconds', () => {
    const { result, rerender } = setup({ phaseKey: 'speak', remainingSec: 32 });
    const seen: string[] = [];
    for (const s of [31, 30, 29, 11, 10, 9, 1, 0]) {
      rerender({ phaseKey: 'speak', remainingSec: s });
      if (result.current && seen.at(-1) !== result.current) seen.push(result.current);
    }
    expect(seen).toHaveLength(3);
  });

  it('does not repeat a milestone when the same second re-renders', () => {
    const { result, rerender } = setup({ phaseKey: 'speak', remainingSec: 31 });
    rerender({ phaseKey: 'speak', remainingSec: 30 });
    const first = result.current;
    expect(first).not.toBe('');
    rerender({ phaseKey: 'speak', remainingSec: 30 });
    expect(result.current).toBe(first);
  });

  it('announces the phase label on phase change', () => {
    const { result, rerender } = setup({ phaseKey: 'prep', remainingSec: 60 });
    act(() => rerender({ phaseKey: 'speak', remainingSec: 45, phaseLabel: 'Bắt đầu nói' }));
    expect(result.current).toBe('Bắt đầu nói');
  });

  it('stays silent when disabled', () => {
    const { result, rerender } = renderHook((p) => useTimerAnnouncer(p), {
      initialProps: { phaseKey: 'a', remainingSec: 31, enabled: false },
    });
    rerender({ phaseKey: 'a', remainingSec: 30, enabled: false });
    expect(result.current).toBe('');
  });
});
