import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SegmentedControl } from '../../src/ui/components/ui/SegmentedControl';

async function seriousViolations(el: Element): Promise<string[]> {
  const result = await axe.run(el, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => v.id);
}

const OPTIONS = [
  { value: 'a', label: 'Một' },
  { value: 'b', label: 'Hai', disabled: true },
  { value: 'c', label: 'Ba' },
] as const;

function Controlled({ semantics }: { semantics?: 'radio' }) {
  const [value, setValue] = useState<'a' | 'b' | 'c'>('a');
  return (
    <SegmentedControl
      ariaLabel="Chọn số"
      options={OPTIONS}
      value={value}
      onChange={setValue}
      semantics={semantics}
    />
  );
}

afterEach(cleanup);

describe('SegmentedControl semantics (WP-1.2, UX-DS-20)', () => {
  it('keeps the legacy group + aria-pressed API by default', () => {
    render(<Controlled />);
    expect(screen.getByRole('group', { name: 'Chọn số' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Một' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('semantics="radio" exposes radiogroup / radio / aria-checked with roving tabindex', () => {
    render(<Controlled semantics="radio" />);
    expect(screen.getByRole('radiogroup', { name: 'Chọn số' })).toBeInTheDocument();
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(3);
    expect(radios[0]).toHaveAttribute('aria-checked', 'true');
    expect(radios[0]).not.toHaveAttribute('aria-pressed');
    expect(radios.map((r) => r.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
  });

  it('ArrowRight/ArrowLeft move selection and focus, skipping disabled options and wrapping', () => {
    render(<Controlled semantics="radio" />);
    const radios = () => screen.getAllByRole('radio');
    radios()[0].focus();
    fireEvent.keyDown(radios()[0], { key: 'ArrowRight' });
    expect(radios()[2]).toHaveAttribute('aria-checked', 'true');
    expect(document.activeElement).toBe(radios()[2]);
    expect(radios()[2]).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(radios()[2], { key: 'ArrowRight' });
    expect(radios()[0]).toHaveAttribute('aria-checked', 'true');
    fireEvent.keyDown(radios()[0], { key: 'ArrowLeft' });
    expect(radios()[2]).toHaveAttribute('aria-checked', 'true');
  });

  it('Home/End jump to the first/last enabled option', () => {
    render(<Controlled semantics="radio" />);
    const radios = () => screen.getAllByRole('radio');
    fireEvent.keyDown(radios()[0], { key: 'End' });
    expect(radios()[2]).toHaveAttribute('aria-checked', 'true');
    fireEvent.keyDown(radios()[2], { key: 'Home' });
    expect(radios()[0]).toHaveAttribute('aria-checked', 'true');
  });

  it('click still selects and calls onChange once', () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl
        ariaLabel="Chọn số"
        options={OPTIONS}
        value="a"
        onChange={onChange}
        semantics="radio"
      />,
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Ba' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('c');
  });

  it.each([undefined, 'radio' as const])(
    'has 0 serious/critical axe violations (%s)',
    async (s) => {
      render(<Controlled semantics={s} />);
      expect(await seriousViolations(document.body)).toEqual([]);
    },
  );
});
