import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Tabs, type TabItem } from '../../src/ui/components/ui/Tabs';
import { seriousAxeViolations } from './helpers/axeScan';

const ITEMS: TabItem<'a' | 'b' | 'c'>[] = [
  { id: 'a', label: 'Lỗi sai', badgeCount: 3 },
  { id: 'b', label: 'Cụm từ', badgeCount: 0 },
  { id: 'c', label: 'Lịch sử' },
];

function Harness() {
  const [value, setValue] = useState<'a' | 'b' | 'c'>('a');
  return (
    <>
      <Tabs idPrefix="lib" ariaLabel="Thư viện" tabs={ITEMS} value={value} onChange={setValue} />
      <div role="tabpanel" id={`lib-panel-${value}`} aria-labelledby={`lib-tab-${value}`}>
        panel {value}
      </div>
    </>
  );
}

afterEach(cleanup);

describe('Tabs', () => {
  it('uses roving tabindex and id/aria-controls derived from idPrefix', () => {
    render(<Harness />);
    const [a, b, c] = screen.getAllByRole('tab');
    expect(a).toHaveAttribute('tabindex', '0');
    expect(b).toHaveAttribute('tabindex', '-1');
    expect(c).toHaveAttribute('tabindex', '-1');
    expect(a).toHaveAttribute('id', 'lib-tab-a');
    expect(a).toHaveAttribute('aria-controls', 'lib-panel-a');
    expect(a).toHaveAttribute('aria-selected', 'true');
  });

  it('moves focus and selection with arrows (wrapping), Home and End', () => {
    render(<Harness />);
    const tabs = screen.getAllByRole('tab');
    tabs[0]!.focus();
    fireEvent.keyDown(tabs[0]!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tabs[1]);
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tabs[1]!, { key: 'End' });
    expect(document.activeElement).toBe(tabs[2]);
    fireEvent.keyDown(tabs[2]!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tabs[0]);
    fireEvent.keyDown(tabs[0]!, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(tabs[2]);
    fireEvent.keyDown(tabs[2]!, { key: 'Home' });
    expect(document.activeElement).toBe(tabs[0]);
  });

  it('exposes the badge count to screen readers and hides zero badges', () => {
    render(<Harness />);
    const [a, b] = screen.getAllByRole('tab');
    expect(a).toHaveTextContent('3 mục');
    expect(a!.querySelector('.sr-only')).toHaveTextContent('3 mục');
    expect(b!.querySelector('.sr-only')).toBeNull();
  });

  it('has no serious/critical axe violations', async () => {
    const { container } = render(<Harness />);
    expect(await seriousAxeViolations(container)).toEqual([]);
  });
});
