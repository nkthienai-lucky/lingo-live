import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sheet } from '../../src/ui/components/ui/Sheet';

async function seriousViolations(el: Element): Promise<string[]> {
  const result = await axe.run(el, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => v.id);
}

afterEach(() => {
  cleanup();
  document.documentElement.style.overflow = '';
});

describe('Sheet (WP-1.2, UX-DS-06 / UX-XC-12 / UX-XC-43)', () => {
  it('renders a labelled modal dialog portaled to body and anchored to the bottom on mobile', () => {
    const { container } = render(
      <Sheet isOpen onClose={vi.fn()} title="Gợi ý">
        <p>Nội dung</p>
      </Sheet>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Gợi ý' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(container.contains(dialog)).toBe(false);
    const backdrop = dialog.parentElement as HTMLElement;
    expect(backdrop.parentElement).toBe(document.body);
    expect(backdrop.className).toContain('items-end');
    expect(dialog.className).toContain('dvh');
  });

  it('closes on Escape, close button and a genuine backdrop tap; locks scroll while open', () => {
    const onClose = vi.fn();
    render(
      <Sheet isOpen onClose={onClose} title="Gợi ý">
        <p>Nội dung</p>
      </Sheet>,
    );
    expect(document.documentElement.style.overflow).toBe('hidden');
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(onClose).toHaveBeenCalledTimes(2);
    const backdrop = screen.getByRole('dialog').parentElement as HTMLElement;
    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('scrolls a focused text field into view inside the sheet (virtual keyboard)', () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    render(
      <Sheet isOpen onClose={vi.fn()} title="Gợi ý">
        <label>
          Ghi chú
          <input type="text" />
        </label>
      </Sheet>,
    );
    fireEvent.focusIn(screen.getByLabelText('Ghi chú'));
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    // @ts-expect-error cleanup of the jsdom stub
    delete Element.prototype.scrollIntoView;
  });

  it('renders nothing when closed', () => {
    render(
      <Sheet isOpen={false} onClose={vi.fn()} title="Gợi ý">
        <p>Nội dung</p>
      </Sheet>,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('has 0 serious/critical axe violations', async () => {
    render(
      <Sheet isOpen onClose={vi.fn()} title="Gợi ý" footer={<button type="button">Xong</button>}>
        <p>Nội dung</p>
      </Sheet>,
    );
    expect(await seriousViolations(document.body)).toEqual([]);
  });
});
