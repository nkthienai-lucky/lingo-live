import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { RubyText } from '../../src/ui/components/RubyText';

afterEach(cleanup);

describe('RubyText (UX-DS-15, UX-DBF-44, BR-10/11, TC-24)', () => {
  it('wraps each annotation in <rp> fallbacks for engines/SR without ruby support', () => {
    const { container } = render(<RubyText text="{会議|かいぎ}は十時" />);
    const ruby = container.querySelector('ruby');
    expect(ruby).not.toBeNull();
    const kids = Array.from(ruby!.childNodes).map((n) => n.nodeName.toLowerCase());
    expect(kids).toEqual(['#text', 'rp', 'rt', 'rp']);
    expect(ruby!.querySelectorAll('rp')[0]).toHaveTextContent('(');
    expect(ruby!.querySelectorAll('rp')[1]).toHaveTextContent(')');
    expect(ruby!.querySelector('rt')).toHaveTextContent('かいぎ');
  });

  it('leaves rt sizing to the stylesheet (no inline text-[0.7em] class)', () => {
    const { container } = render(<RubyText text="{会議|かいぎ}" />);
    expect(container.querySelector('rt')!.className).not.toContain('0.7em');
  });

  it('renders ruby text as React text nodes, never as parsed HTML', () => {
    const { container } = render(<RubyText text="{会議|<img src=x onerror=alert(1)>}" />);
    expect(container.querySelector('img')).toBeNull();
    const src = readFileSync(resolve(__dirname, '../../src/ui/components/RubyText.tsx'), 'utf8');
    expect(src).not.toMatch(/dangerouslySetInnerHTML\s*=/);
  });

  it('strips annotations (no rp/rt) when showRuby is false', () => {
    const { container } = render(<RubyText text="{会議|かいぎ}" showRuby={false} />);
    expect(container.querySelector('ruby, rt, rp')).toBeNull();
    expect(container).toHaveTextContent('会議');
  });
});
