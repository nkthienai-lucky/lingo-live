import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Highlight } from '../../src/ui/components/ui/Highlight';
import { StageTrack, type StageTrackItem } from '../../src/ui/components/ui/StageTrack';
import { XpBar } from '../../src/ui/components/ui/XpBar';
import { seriousAxeViolations } from './helpers/axeScan';

afterEach(() => {
  cleanup();
});

const TRACK: StageTrackItem[] = [
  { id: 'A0', shortLabel: 'A0', srLabel: 'Khởi động, đã qua', state: 'done' },
  { id: 'A1', shortLabel: 'A1', srLabel: 'Làm quen, đang ở đây', state: 'current' },
  { id: 'A2', shortLabel: 'A2', srLabel: 'Tự tin, chưa tới', state: 'upcoming' },
];

describe('Highlight', () => {
  it('Highlight renders children inside mark.ll-highlight without innerHTML', () => {
    render(<Highlight>cà phê</Highlight>);
    const mark = screen.getByText('cà phê');
    expect(mark.tagName).toBe('MARK');
    expect(mark).toHaveClass('ll-highlight');
  });

  it('renders markup-looking text as plain text (no HTML injection)', () => {
    render(<Highlight className="extra">{'<b>x</b>'}</Highlight>);
    const mark = screen.getByText('<b>x</b>');
    expect(mark.querySelector('b')).toBeNull();
    expect(mark).toHaveClass('ll-highlight', 'extra');
  });
});

describe('XpBar', () => {
  it('XpBar exposes progressbar values and clamps the fill', () => {
    render(
      <XpBar
        value={468}
        max={300}
        label="300 / 300 XP"
        overflow={168}
        overflowLabel="Đầy · +168 XP dư"
      />,
    );
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '300');
    expect(bar).toHaveAttribute('aria-valuemax', '300');
    expect(bar).toHaveAttribute('aria-valuetext', '300 / 300 XP');
    expect(screen.getByText('Đầy · +168 XP dư')).toBeVisible();
    expect(bar.querySelector('[data-fill]')!.getAttribute('style')).toContain('100%');
  });

  it('shows a partial fill and the caller label, with no overflow text by default', () => {
    render(<XpBar value={120} max={300} label="120 / 300 XP" />);
    const bar = screen.getByRole('progressbar', { name: '120 / 300 XP' });
    expect(bar).toHaveAttribute('aria-valuenow', '120');
    expect(bar).toHaveAttribute('aria-valuemin', '0');
    expect(bar.querySelector('[data-fill]')!.getAttribute('style')).toContain('40%');
    expect(screen.queryByText(/dư/)).toBeNull();
  });

  it('clamps negative values to an empty fill', () => {
    render(<XpBar value={-20} max={300} label="0 / 300 XP" />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '0');
    expect(bar.querySelector('[data-fill]')!.getAttribute('style')).toContain('width: 0%');
  });

  it('does not produce NaN when max is 0', () => {
    render(<XpBar value={10} max={0} label="—" />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '0');
    expect(bar.querySelector('[data-fill]')!.getAttribute('style')).toContain('width: 0%');
  });

  it('animates width only through a --dur-* token (zeroed under reduced motion)', () => {
    render(<XpBar value={50} max={100} label="50 / 100 XP" />);
    const fill = screen.getByRole('progressbar').querySelector('[data-fill]')!;
    expect(fill.className).toMatch(/var\(--dur-/);
  });
});

describe('StageTrack', () => {
  it('StageTrack marks the current stage for assistive tech, not by colour only', () => {
    render(<StageTrack ariaLabel="Hành trình" items={TRACK.slice(0, 2)} />);
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('A1');
  });

  it('renders an ordered list named by the caller with an SR label per stage', () => {
    render(<StageTrack ariaLabel="Hành trình" items={TRACK} />);
    const list = screen.getByRole('list', { name: 'Hành trình' });
    expect(list.tagName).toBe('OL');
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('Khởi động, đã qua');
    expect(items[2]).toHaveTextContent('Tự tin, chưa tới');
    expect(items[0]).not.toHaveAttribute('aria-current');
    expect(items[2]).not.toHaveAttribute('aria-current');
    expect(items.map((li) => li.getAttribute('data-state'))).toEqual([
      'done',
      'current',
      'upcoming',
    ]);
  });
});

describe('axe (jsdom)', () => {
  it('has no axe violations', async () => {
    const { container } = render(
      <main>
        <h1>
          Nói <Highlight>cà phê</Highlight>
        </h1>
        <XpBar
          value={468}
          max={300}
          label="300 / 300 XP"
          overflow={168}
          overflowLabel="Đầy · +168 XP dư"
        />
        <XpBar value={120} max={300} label="120 / 300 XP" />
        <StageTrack ariaLabel="Hành trình" items={TRACK} />
      </main>,
    );
    expect(await seriousAxeViolations(container)).toEqual([]);
  });
});
