import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Search } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Badge } from '../../src/ui/components/ui/Badge';
import { Button } from '../../src/ui/components/ui/Button';
import { Card } from '../../src/ui/components/ui/Card';
import { EmptyState } from '../../src/ui/components/ui/EmptyState';
import { Field, Input, Textarea } from '../../src/ui/components/ui/Field';
import { IconButton } from '../../src/ui/components/ui/IconButton';
import { Skeleton } from '../../src/ui/components/ui/Skeleton';
import { seriousAxeViolations } from './helpers/axeScan';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Button', () => {
  it('invokes onClick synchronously in the same event (ADR-002 user gesture)', () => {
    const order: string[] = [];
    const onClick = vi.fn(() => order.push('handler'));
    render(<Button onClick={onClick}>Bắt đầu</Button>);
    // React's root listener runs before a document-level bubble listener in the same dispatch.
    const onDocument = () => order.push('document-bubble');
    document.addEventListener('click', onDocument, { once: true });
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['handler', 'document-bubble']);
  });

  it('uses the ll-btn class contract and defaults to type=button', () => {
    render(
      <Button variant="danger" size="lg">
        Xóa
      </Button>,
    );
    const btn = screen.getByRole('button', { name: 'Xóa' });
    expect(btn).toHaveClass('ll-btn', 'll-btn--danger', 'll-btn--lg');
    expect(btn).toHaveAttribute('type', 'button');
  });

  it('marks loading as aria-busy and does not fire onClick while loading', () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Lưu
      </Button>,
    );
    const btn = screen.getByRole('button', { name: 'Lưu' });
    expect(btn).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('stays focusable while loading (aria-disabled, not disabled) and runs onClick again afterwards', () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Lưu</Button>);
    const btn = screen.getByRole('button', { name: 'Lưu' });
    btn.focus();
    rerender(
      <Button loading onClick={onClick}>
        Lưu
      </Button>,
    );
    expect(btn).not.toBeDisabled();
    expect(btn).toHaveAttribute('aria-disabled', 'true');
    expect(btn).toHaveFocus();
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
    rerender(<Button onClick={onClick}>Lưu</Button>);
    expect(btn).not.toHaveAttribute('aria-disabled');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('does not submit a form while loading', () => {
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit" loading>
          Gửi
        </Button>
      </form>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('keeps a real disabled attribute for the disabled prop', () => {
    render(<Button disabled>Khóa</Button>);
    expect(screen.getByRole('button', { name: 'Khóa' })).toBeDisabled();
  });
});

describe('IconButton', () => {
  it('requires aria-label at the type level and exposes it as the accessible name', () => {
    // @ts-expect-error aria-label is mandatory for icon-only buttons
    const missing = <IconButton>x</IconButton>;
    expect(missing).toBeTruthy();
    render(
      <IconButton aria-label="Tìm kiếm">
        <Search aria-hidden="true" />
      </IconButton>,
    );
    const btn = screen.getByRole('button', { name: 'Tìm kiếm' });
    expect(btn).toHaveClass('ll-icon-btn');
  });

  it('warns in dev when the label is blank', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    render(<IconButton aria-label="  ">x</IconButton>);
    expect(warn).toHaveBeenCalled();
  });
});

describe('Field / Input / Textarea', () => {
  it('wires aria-describedby (hint + error) and aria-invalid', () => {
    render(
      <Field label="Khóa API" hint="Dán khóa từ AI Studio" error="Khóa không hợp lệ">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText('Khóa API');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    const ids = (input.getAttribute('aria-describedby') ?? '').split(' ');
    expect(ids).toHaveLength(2);
    const text = ids.map((id) => document.getElementById(id)?.textContent);
    expect(text).toEqual(['Dán khóa từ AI Studio', 'Khóa không hợp lệ']);
  });

  it('omits aria-invalid/describedby when there is no hint or error', () => {
    render(
      <Field label="Chủ đề">
        <Textarea />
      </Field>,
    );
    const area = screen.getByLabelText('Chủ đề');
    expect(area.tagName).toBe('TEXTAREA');
    expect(area).not.toHaveAttribute('aria-invalid');
    expect(area).not.toHaveAttribute('aria-describedby');
  });

  it('keeps 16px text on mobile to prevent iOS focus zoom (UX-DS-08)', () => {
    render(<Input aria-label="x" />);
    const cls = screen.getByLabelText('x').className;
    expect(cls).toContain('ll-input');
    expect(cls).toMatch(/\btext-base\b/);
    expect(cls).toMatch(/\bsm:text-sm\b/);
  });
});

describe('Badge / Card / Skeleton / EmptyState', () => {
  it('Badge and Card expose tone/interactive via the ll-* class contract', () => {
    render(
      <>
        <Badge tone="success">Xong</Badge>
        <Card interactive data-testid="card">
          nội dung
        </Card>
      </>,
    );
    expect(screen.getByText('Xong')).toHaveClass('ll-badge', 'll-badge--success');
    expect(screen.getByTestId('card')).toHaveClass('ll-card', 'll-card--interactive');
  });

  it('keeps the exact default classes when no UX-1.5 look is passed (Stage/Debrief stay plain)', () => {
    render(
      <>
        <Button>Nói</Button>
        <Card data-testid="card">x</Card>
        <Badge>Mới</Badge>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Nói' }).className).toBe(
      'll-btn ll-btn--secondary ll-btn--md lingo-press lingo-focusable',
    );
    expect(screen.getByTestId('card').className).toBe('ll-card');
    expect(screen.getByText('Mới').className).toBe('ll-badge ll-badge--neutral');
  });

  it('Skeleton is hidden from assistive tech and reuses lingo-shimmer', () => {
    render(<Skeleton data-testid="sk" />);
    const sk = screen.getByTestId('sk');
    expect(sk).toHaveAttribute('aria-hidden', 'true');
    expect(sk).toHaveClass('lingo-shimmer');
  });

  it('EmptyState renders title, description and a single action', () => {
    render(
      <EmptyState
        icon={<Search aria-hidden="true" />}
        title="Chưa có gì"
        description="Hãy luyện một phiên."
        action={<Button>Luyện ngay</Button>}
      />,
    );
    expect(screen.getByText('Chưa có gì')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Luyện ngay' })).toBeInTheDocument();
  });
});

describe('axe (jsdom)', () => {
  it('has no serious/critical violations for the composed primitives', async () => {
    const { container } = render(
      <main>
        <h1>Thử</h1>
        <Button variant="primary">Lưu</Button>
        <Button loading>Đang lưu</Button>
        <IconButton aria-label="Tìm kiếm">
          <Search aria-hidden="true" />
        </IconButton>
        <Field label="Khóa" hint="Gợi ý" error="Lỗi">
          <Input />
        </Field>
        <Field label="Ghi chú">
          <Textarea />
        </Field>
        <Badge tone="info">Mới</Badge>
        <Card>
          <EmptyState title="Trống" description="Không có dữ liệu" />
        </Card>
        <Skeleton />
      </main>,
    );
    expect(await seriousAxeViolations(container)).toEqual([]);
  });
});
