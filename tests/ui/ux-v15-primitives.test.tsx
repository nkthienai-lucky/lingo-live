import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppError } from '../../src/core/errors/AppError';
import { t } from '../../src/locales';
import { resetSessionStoreForTesting } from '../../src/state/sessionStore';
import { CatalogLevelTabs } from '../../src/ui/components/m4/CatalogFilters';
import { Badge } from '../../src/ui/components/ui/Badge';
import { Button } from '../../src/ui/components/ui/Button';
import { Card } from '../../src/ui/components/ui/Card';
import { EmptyState } from '../../src/ui/components/ui/EmptyState';
import { ErrorSurface } from '../../src/ui/components/ui/ErrorSurface';
import { Highlight } from '../../src/ui/components/ui/Highlight';
import { SegmentedControl } from '../../src/ui/components/ui/SegmentedControl';
import { StageTrack, type StageTrackItem } from '../../src/ui/components/ui/StageTrack';
import { XpBar } from '../../src/ui/components/ui/XpBar';
import { seriousAxeViolations } from './helpers/axeScan';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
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

  it('describes the progressbar by the overflow text only when it is shown', () => {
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
    const describedBy = bar.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)).toHaveTextContent('Đầy · +168 XP dư');
    expect(bar).toHaveAccessibleDescription('Đầy · +168 XP dư');
    cleanup();
    render(<XpBar value={120} max={300} label="120 / 300 XP" />);
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-describedby');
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

  it('shows done with a check glyph and upcoming with a dashed border (not colour only)', () => {
    render(<StageTrack ariaLabel="Hành trình" items={TRACK} />);
    const [done, current, upcoming] = screen.getAllByRole('listitem');
    expect(done.querySelector('svg')).not.toBeNull();
    expect(done.querySelector('svg')!.getAttribute('class')).toMatch(/lucide-check\b/);
    expect(current.querySelector('svg')).toBeNull();
    expect(upcoming.querySelector('svg')).toBeNull();
    const upcomingDot = upcoming.querySelector('[aria-hidden="true"]')!;
    expect(upcomingDot).toHaveClass('border-dashed');
    expect(current.querySelector('[aria-hidden="true"]')).not.toHaveClass('border-dashed');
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
        <Button variant="primary" sticker>
          Nói ngay
        </Button>
        <Card look="ink">
          <Badge family="talk">Nhập vai</Badge>
        </Card>
        <Card look="sticker">
          <EmptyState illustration={<svg aria-hidden="true" />} title="Trống" />
        </Card>
      </main>,
    );
    expect(await seriousAxeViolations(container)).toEqual([]);
  });
});

describe('opt-in sticker looks on existing primitives (WP-1.5a3, spec §5.3)', () => {
  it('Button has no sticker class unless asked (Stage stays plain)', () => {
    render(<Button variant="primary">Nói</Button>);
    expect(screen.getByRole('button')).not.toHaveClass('ll-btn--sticker');
    render(
      <Button variant="primary" sticker>
        Nói ngay
      </Button>,
    );
    expect(screen.getByRole('button', { name: 'Nói ngay' })).toHaveClass(
      'll-btn',
      'll-btn--primary',
      'll-btn--sticker',
    );
  });

  it('Button sticker keeps the variant class next to it (E2E selects button.ll-btn--primary)', () => {
    render(
      <Button variant="secondary" size="lg" sticker className="w-full">
        Tiếp
      </Button>,
    );
    expect(screen.getByRole('button', { name: 'Tiếp' }).className).toBe(
      'll-btn ll-btn--secondary ll-btn--lg ll-btn--sticker lingo-press lingo-focusable w-full',
    );
  });

  it('Card look maps to classes', () => {
    render(
      <>
        <Card data-testid="plain">a</Card>
        <Card look="default" data-testid="default">
          b
        </Card>
        <Card look="sticker" interactive data-testid="sticker">
          c
        </Card>
        <Card look="ink" as="section" data-testid="ink">
          d
        </Card>
      </>,
    );
    expect(screen.getByTestId('plain').className).toBe('ll-card');
    expect(screen.getByTestId('default').className).toBe('ll-card');
    expect(screen.getByTestId('sticker')).toHaveClass(
      'll-card',
      'll-card--interactive',
      'll-card--sticker',
    );
    expect(screen.getByTestId('sticker')).not.toHaveClass('ll-card--ink');
    const ink = screen.getByTestId('ink');
    expect(ink.tagName).toBe('SECTION');
    expect(ink).toHaveClass('ll-card', 'll-card--ink');
    expect(ink).not.toHaveClass('ll-card--sticker');
  });

  it('Badge family maps to ll-badge--family-*', () => {
    render(
      <>
        <Badge>none</Badge>
        {(['talk', 'sound', 'exam', 'reflex'] as const).map((family) => (
          <Badge key={family} family={family}>
            {family}
          </Badge>
        ))}
      </>,
    );
    expect(screen.getByText('none').className).toBe('ll-badge ll-badge--neutral');
    for (const family of ['talk', 'sound', 'exam', 'reflex']) {
      expect(screen.getByText(family)).toHaveClass('ll-badge', `ll-badge--family-${family}`);
    }
  });

  it('EmptyState renders the illustration slot', () => {
    render(
      <EmptyState
        illustration={<svg data-testid="art" aria-hidden="true" />}
        icon={<span data-testid="icon" />}
        title="Chưa có gì"
      />,
    );
    const art = screen.getByTestId('art');
    const icon = screen.getByTestId('icon');
    // Illustration comes first (above the icon) in document order.
    expect(art.compareDocumentPosition(icon) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();
    const { container } = render(<EmptyState title="Trống" />);
    expect(container.firstElementChild!.children).toHaveLength(1);
  });
});

describe('components/ui accent colours (same rule as WP-1.5a2)', () => {
  const OPTIONS = [
    { value: 'a', label: 'Một' },
    { value: 'b', label: 'Hai' },
  ] as const;

  it('SegmentedControl active thumb uses on-accent text', () => {
    render(
      <SegmentedControl
        ariaLabel="Chọn"
        variant="accent"
        options={OPTIONS}
        value="a"
        onChange={() => undefined}
      />,
    );
    // jsdom has no layout, so the active button carries the fallback fill.
    const active = screen.getByRole('button', { name: 'Một' });
    expect(active.className).toContain('text-[var(--on-accent)]');
    expect(active.className).toContain('bg-[var(--accent-solid-bg)]');
    expect(active.className).not.toMatch(/\btext-white\b/);
    // The selected fill is also a non-text indicator: its edge uses --accent-strong (≥ 3:1).
    expect(active.className).toContain('var(--accent-strong)');
  });

  it('SegmentedControl measured thumb draws an --accent-strong edge under on-accent text', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(80);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(36);
    const { container } = render(
      <SegmentedControl
        ariaLabel="Chọn"
        variant="accent"
        options={OPTIONS}
        value="a"
        onChange={() => undefined}
      />,
    );
    const thumb = container.querySelector('span[aria-hidden="true"]')!;
    expect(thumb.className).toContain('bg-[var(--accent-solid-bg)]');
    expect(thumb.className).toContain('var(--accent-strong)');
    const active = screen.getByRole('button', { name: 'Một' });
    expect(active.className).toContain('text-[var(--on-accent)]');
    expect(active.className).not.toMatch(/\btext-white\b/);
  });

  it('CatalogLevelTabs marks the selected level with an --accent-strong edge, not the fill alone', () => {
    render(
      <CatalogLevelTabs
        levelSpecs={[
          { key: 'a1', label: 'A1' },
          { key: 'b1', label: 'B1' },
        ]}
        selectedLevelKey="b1"
        onSelect={() => undefined}
      />,
    );
    const selected = screen.getByRole('button', { name: 'B1' });
    expect(selected).toHaveAttribute('aria-pressed', 'true');
    expect(selected.className).toContain('bg-accent-solid');
    // --accent-solid-bg is ~2.3:1 on the surface (WCAG 1.4.11 needs 3:1 for the indicator).
    expect(selected.className).toContain('var(--accent-strong)');
    expect(screen.getByRole('button', { name: 'A1' }).className).not.toContain('accent-strong');
  });

  it('SegmentedControl surface variant stays as today (no accent edge, no sticker shadow)', () => {
    render(
      <SegmentedControl ariaLabel="Chọn" options={OPTIONS} value="a" onChange={() => undefined} />,
    );
    const active = screen.getByRole('button', { name: 'Một' });
    expect(active.className).not.toContain('accent-strong');
    expect(active.className).not.toContain('sticker');
  });

  it('ErrorSurface CTA puts on-accent text on the accent fill, never white', () => {
    resetSessionStoreForTesting();
    render(<ErrorSurface error={createAppError('LL-AUTH-102')} onAction={() => undefined} />);
    const cta = screen.getByRole('button', { name: t('uxShell.errorCta.switchKey') });
    expect(cta.className).toContain('bg-[var(--accent-solid-bg)]');
    expect(cta.className).toContain('text-[var(--on-accent)]');
    expect(cta.className).not.toMatch(/\btext-white\b/);
  });
});
