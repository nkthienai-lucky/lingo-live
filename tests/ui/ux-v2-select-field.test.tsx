import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModalShell } from '../../src/ui/components/ModalShell';
import { SelectField } from '../../src/ui/components/ui/SelectField';

async function seriousViolations(el: Element): Promise<string[]> {
  const result = await axe.run(el, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => v.id);
}

function Basic({ onChange = vi.fn() }: { onChange?: (e: unknown) => void }) {
  return (
    <SelectField aria-label="Ngôn ngữ" value="en" onChange={onChange}>
      <option value="en">Tiếng Anh</option>
      <option value="ja" disabled>
        Tiếng Nhật
      </option>
      <option value="zh">Tiếng Trung</option>
    </SelectField>
  );
}

afterEach(cleanup);

describe('SelectField (WP-1.2, UX-DS-02/03, UX-XC-04)', () => {
  it('keeps a real <select> that fireEvent.change / selectOption-style flows can drive', () => {
    const onChange = vi.fn();
    render(<Basic onChange={onChange} />);
    const select = screen.getByRole('combobox', { name: 'Ngôn ngữ' });
    expect(select.tagName).toBe('SELECT');
    fireEvent.change(select, { target: { value: 'zh' } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('shows a focus indicator on the wrapper when the closed select gets keyboard focus', () => {
    render(<Basic />);
    const select = screen.getByRole('combobox', { name: 'Ngôn ngữ' });
    const wrapper = select.parentElement as HTMLElement;
    expect(wrapper).not.toHaveAttribute('data-focus-visible');
    fireEvent.keyDown(document.body, { key: 'Tab' });
    select.focus();
    fireEvent.focus(select);
    expect(wrapper).toHaveAttribute('data-focus-visible', 'true');
    fireEvent.blur(select);
    expect(wrapper).not.toHaveAttribute('data-focus-visible');
  });

  it('exposes aria-expanded / aria-controls / aria-activedescendant that follow ArrowUp/Down', () => {
    render(<Basic />);
    const select = screen.getByRole('combobox', { name: 'Ngôn ngữ' });
    expect(select).toHaveAttribute('aria-expanded', 'false');
    expect(select).not.toHaveAttribute('aria-activedescendant');

    select.focus();
    fireEvent.keyDown(select, { key: 'ArrowDown' });
    expect(select).toHaveAttribute('aria-expanded', 'true');
    const listbox = screen.getByRole('listbox');
    expect(select).toHaveAttribute('aria-controls', listbox.id);

    const options = within(listbox).getAllByRole('option');
    expect(select.getAttribute('aria-activedescendant')).toBe(options[0].id);
    fireEvent.keyDown(select, { key: 'ArrowDown' });
    // Disabled "Tiếng Nhật" is skipped.
    expect(select.getAttribute('aria-activedescendant')).toBe(options[2].id);
    fireEvent.keyDown(select, { key: 'ArrowUp' });
    expect(select.getAttribute('aria-activedescendant')).toBe(options[0].id);
  });

  it('keeps DOM focus on the <select> while the popover is open so Stage single-key shortcuts stay suppressed', () => {
    render(<Basic />);
    const select = screen.getByRole('combobox', { name: 'Ngôn ngữ' });
    select.focus();
    fireEvent.keyDown(select, { key: 'Enter' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(document.activeElement).toBe(select);
    fireEvent.mouseDown(within(screen.getByRole('listbox')).getAllByRole('option')[0]);
    expect(document.activeElement).toBe(select);
  });

  it('Escape closes only the popover, not an enclosing ModalShell', () => {
    const onClose = vi.fn();
    render(
      <ModalShell isOpen onClose={onClose} title="Cấu hình">
        <Basic />
      </ModalShell>,
    );
    const select = screen.getByRole('combobox', { name: 'Ngôn ngữ' });
    select.focus();
    fireEvent.keyDown(select, { key: 'Enter' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.keyDown(select, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(select, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('commits the highlighted option with Enter', () => {
    const onChange = vi.fn();
    render(<Basic onChange={onChange} />);
    const select = screen.getByRole('combobox', { name: 'Ngôn ngữ' });
    select.focus();
    fireEvent.keyDown(select, { key: 'ArrowDown' });
    fireEvent.keyDown(select, { key: 'ArrowDown' });
    fireEvent.keyDown(select, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  describe('typeahead while the popover is open', () => {
    function Fruits({ onChange }: { onChange: (value: string) => void }) {
      return (
        <SelectField
          aria-label="Trái cây"
          value="apple"
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="apple">Apple</option>
          <option value="banana">Banana</option>
          <option value="blueberry">Blueberry</option>
          <option value="cherry">Cherry</option>
        </SelectField>
      );
    }

    it('jumps the highlight to the matching option, keeps the native value and commits it with Enter', () => {
      const onChange = vi.fn();
      render(<Fruits onChange={onChange} />);
      const select = screen.getByRole('combobox', { name: 'Trái cây' }) as HTMLSelectElement;
      select.focus();
      fireEvent.keyDown(select, { key: 'ArrowDown' });
      // Letter keys must not reach the real <select> (it would change its own value behind the popover).
      expect(fireEvent.keyDown(select, { key: 'b' })).toBe(false);
      expect(select.value).toBe('apple');
      expect(select.getAttribute('aria-activedescendant')).toBe(
        within(screen.getByRole('listbox')).getByRole('option', { name: 'Banana' }).id,
      );
      expect(fireEvent.keyDown(select, { key: 'l' })).toBe(false);
      expect(select.getAttribute('aria-activedescendant')).toBe(
        within(screen.getByRole('listbox')).getByRole('option', { name: 'Blueberry' }).id,
      );
      fireEvent.keyDown(select, { key: 'Enter' });
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith('blueberry');
    });

    it('restarts the search after the typing pause', () => {
      vi.useFakeTimers();
      try {
        render(<Fruits onChange={vi.fn()} />);
        const select = screen.getByRole('combobox', { name: 'Trái cây' });
        select.focus();
        fireEvent.keyDown(select, { key: 'ArrowDown' });
        fireEvent.keyDown(select, { key: 'c' });
        vi.advanceTimersByTime(600);
        fireEvent.keyDown(select, { key: 'a' });
        expect(select.getAttribute('aria-activedescendant')).toBe(
          within(screen.getByRole('listbox')).getByRole('option', { name: 'Apple' }).id,
        );
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('gives mobile options and the close button a >= 44px touch target', () => {
    render(<Basic />);
    const select = screen.getByRole('combobox', { name: 'Ngôn ngữ' });
    select.focus();
    fireEvent.keyDown(select, { key: 'Enter' });
    for (const option of within(screen.getByRole('listbox')).getAllByRole('option')) {
      expect(option.className).toContain('min-h-11');
    }
    const close = screen.getByRole('button', { name: 'Đóng danh sách' });
    expect(close.className).toContain('min-h-11');
    expect(close.className).toContain('min-w-11');
  });

  it('has 0 serious/critical axe violations (closed and open)', async () => {
    render(<Basic />);
    expect(await seriousViolations(document.body)).toEqual([]);
    const select = screen.getByRole('combobox', { name: 'Ngôn ngữ' });
    select.focus();
    fireEvent.keyDown(select, { key: 'Enter' });
    expect(await seriousViolations(document.body)).toEqual([]);
  });

  it('keeps the open listbox valid when <optgroup> headings are present', async () => {
    render(
      <SelectField aria-label="Mức độ" value="b">
        <optgroup label="Cơ bản">
          <option value="a">A1</option>
        </optgroup>
        <optgroup label="Nâng cao">
          <option value="b">B1</option>
        </optgroup>
      </SelectField>,
    );
    const select = screen.getByRole('combobox', { name: 'Mức độ' });
    select.focus();
    fireEvent.keyDown(select, { key: 'Enter' });
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(2);
    expect(await seriousViolations(document.body)).toEqual([]);
  });
});
