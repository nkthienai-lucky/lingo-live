import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmEndExamModal } from '../../src/ui/components/ConfirmEndExamModal';
import { ModalShell } from '../../src/ui/components/ModalShell';
import { ToastRegion } from '../../src/ui/components/ui/ToastRegion';
import { resetToastStoreForTesting, useToastStore } from '../../src/state/toastStore';
import { closeTopDialog } from '../../src/ui/hooks/useDialogFocus';

async function seriousViolations(el: Element): Promise<string[]> {
  const result = await axe.run(el, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => v.id);
}

function backdropOf(dialog: HTMLElement): HTMLElement {
  return dialog.parentElement as HTMLElement;
}

afterEach(() => {
  cleanup();
  document.documentElement.style.overflow = '';
});

describe('ModalShell (WP-1.2, UX-DS-06/07/29, UX-XC-12)', () => {
  it('portals the dialog under document.body, outside the render container', () => {
    const { container } = render(
      <ModalShell isOpen onClose={vi.fn()} title="Hộp thoại">
        <p>Nội dung</p>
      </ModalShell>,
    );
    const dialog = screen.getByRole('dialog');
    expect(container.contains(dialog)).toBe(false);
    expect(backdropOf(dialog).parentElement).toBe(document.body);
  });

  it('locks page scroll while open and restores the previous value on close', () => {
    document.documentElement.style.overflow = 'scroll';
    const { rerender } = render(
      <ModalShell isOpen onClose={vi.fn()} title="Hộp thoại">
        <p>Nội dung</p>
      </ModalShell>,
    );
    expect(document.documentElement.style.overflow).toBe('hidden');
    rerender(
      <ModalShell isOpen={false} onClose={vi.fn()} title="Hộp thoại">
        <p>Nội dung</p>
      </ModalShell>,
    );
    expect(document.documentElement.style.overflow).toBe('scroll');
  });

  it('does not close when a drag starts inside the panel and ends on the backdrop', () => {
    const onClose = vi.fn();
    render(
      <ModalShell isOpen onClose={onClose} title="Hộp thoại">
        <p>Nội dung</p>
      </ModalShell>,
    );
    const dialog = screen.getByRole('dialog');
    const backdrop = backdropOf(dialog);
    fireEvent.pointerDown(screen.getByText('Nội dung'));
    fireEvent.pointerUp(backdrop);
    fireEvent.click(backdrop);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes when both pointerdown and click land on the backdrop', () => {
    const onClose = vi.fn();
    render(
      <ModalShell isOpen onClose={onClose} title="Hộp thoại">
        <p>Nội dung</p>
      </ModalShell>,
    );
    const backdrop = backdropOf(screen.getByRole('dialog'));
    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes only the topmost dialog on Escape when dialogs are nested', () => {
    const closeOuter = vi.fn();
    const closeInner = vi.fn();
    render(
      <>
        <ModalShell isOpen onClose={closeOuter} title="Ngoài" dialogTestId="outer">
          <p>Ngoài</p>
        </ModalShell>
        <ModalShell isOpen onClose={closeInner} title="Trong" dialogTestId="inner">
          <p>Trong</p>
        </ModalShell>
      </>,
    );
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(closeInner).toHaveBeenCalledTimes(1);
    expect(closeOuter).not.toHaveBeenCalled();
  });

  it('exposes closeTopDialog() for back-navigation (returns false when nothing is open)', () => {
    expect(closeTopDialog()).toBe(false);
    const onClose = vi.fn();
    render(
      <ModalShell isOpen onClose={onClose} title="Hộp thoại">
        <p>Nội dung</p>
      </ModalShell>,
    );
    expect(closeTopDialog()).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('marks everything outside the open dialog inert and restores prior state on close', () => {
    const preInert = document.createElement('div');
    preInert.setAttribute('inert', '');
    document.body.appendChild(preInert);
    const { container, rerender } = render(
      <ModalShell isOpen onClose={vi.fn()} title="Hộp thoại">
        <p>Nội dung</p>
      </ModalShell>,
    );
    const dialog = screen.getByRole('dialog');
    expect(container).toHaveAttribute('inert');
    expect(backdropOf(dialog)).not.toHaveAttribute('inert');
    rerender(
      <ModalShell isOpen={false} onClose={vi.fn()} title="Hộp thoại">
        <p>Nội dung</p>
      </ModalShell>,
    );
    expect(container).not.toHaveAttribute('inert');
    expect(preInert).toHaveAttribute('inert');
    preInert.remove();
  });

  it('keeps the lower dialog inert while a nested one is open', () => {
    render(
      <>
        <ModalShell isOpen onClose={vi.fn()} title="Ngoài" dialogTestId="outer">
          <p>Ngoài</p>
        </ModalShell>
        <ModalShell isOpen onClose={vi.fn()} title="Trong" dialogTestId="inner">
          <p>Trong</p>
        </ModalShell>
      </>,
    );
    expect(backdropOf(screen.getByTestId('outer'))).toHaveAttribute('inert');
    expect(backdropOf(screen.getByTestId('inner'))).not.toHaveAttribute('inert');
  });

  it('wraps Tab focus across elements the old selector missed (summary)', () => {
    render(
      <ModalShell isOpen onClose={vi.fn()} title="Hộp thoại">
        <details>
          <summary>Mở rộng</summary>
          <p>Chi tiết</p>
        </details>
      </ModalShell>,
    );
    const summary = screen.getByText('Mở rộng');
    summary.focus();
    expect(document.activeElement).toBe(summary);
    fireEvent.keyDown(document.activeElement as Element, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Đóng' }));
  });

  it('wires aria-describedby to descriptionId and labels the dialog by its title', () => {
    render(
      <ModalShell isOpen onClose={vi.fn()} title="Tiêu đề" descriptionId="desc-1">
        <p id="desc-1">Mô tả</p>
      </ModalShell>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Tiêu đề' });
    expect(dialog).toHaveAttribute('aria-describedby', 'desc-1');
  });

  it('uses a viewport-safe max height (dvh, not vh)', () => {
    render(
      <ModalShell isOpen onClose={vi.fn()} title="Hộp thoại">
        <p>Nội dung</p>
      </ModalShell>,
    );
    const cls = screen.getByRole('dialog').className;
    expect(cls).toContain('dvh');
    expect(cls).not.toMatch(/\[\d+vh\]/);
  });

  it('has 0 serious/critical axe violations', async () => {
    render(
      <ModalShell
        isOpen
        onClose={vi.fn()}
        title="Hộp thoại"
        footer={<button type="button">OK</button>}
      >
        <p>Nội dung</p>
      </ModalShell>,
    );
    expect(await seriousViolations(document.body)).toEqual([]);
  });
});

describe('ConfirmEndExamModal on ModalShell (WP-1.2, UX-DS-06)', () => {
  function Harness({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
    const ref = useRef(null);
    void ref;
    return (
      <ConfirmEndExamModal
        isOpen
        completedCount={1}
        totalCount={3}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />
    );
  }

  it('is an alertdialog with a description, focused on the safe (cancel) action', () => {
    render(<Harness onCancel={vi.fn()} onConfirm={vi.fn()} />);
    const dialog = screen.getByRole('alertdialog', { name: /Xác nhận nộp bài thi sớm/i });
    expect(dialog).toHaveAttribute('aria-describedby');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Tiếp tục làm bài/i }));
  });

  it('cancels on Escape but not on backdrop click, and confirms via the destructive button', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(<Harness onCancel={onCancel} onConfirm={onConfirm} />);
    const backdrop = backdropOf(screen.getByRole('alertdialog'));
    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);
    expect(onCancel).not.toHaveBeenCalled();
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận chấm phần đã làm/i }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('has 0 serious/critical axe violations', async () => {
    render(<Harness onCancel={vi.fn()} onConfirm={vi.fn()} />);
    expect(await seriousViolations(document.body)).toEqual([]);
  });
});

describe('live region while a modal masks the page (UX-DS-22, UX-XC-12)', () => {
  afterEach(() => {
    resetToastStoreForTesting();
  });

  function Harness({ open }: { open: boolean }) {
    return (
      <>
        <main>Nội dung nền</main>
        <ToastRegion />
        <ModalShell isOpen={open} onClose={vi.fn()} title="Hộp thoại">
          <p>Nội dung</p>
        </ModalShell>
      </>
    );
  }

  it('keeps the toast region mounted outside the render container, empty before any toast', () => {
    const { container } = render(<Harness open={false} />);
    const region = screen.getByTestId('toast-region');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(container.contains(region)).toBe(false);
    expect(region.closest('[data-ll-live]')?.parentElement).toBe(document.body);
    expect(screen.queryAllByTestId('toast-item')).toHaveLength(0);
  });

  it('shows toasts outside every [inert] subtree while a modal is open, and leaves no inert after close', () => {
    const { rerender } = render(<Harness open />);
    expect(document.querySelectorAll('[inert]').length).toBeGreaterThan(0);
    act(() => {
      useToastStore.getState().push({ tone: 'success', message: 'Đã lưu', ttlMs: 0 });
    });
    const region = screen.getByTestId('toast-region');
    expect(region).toHaveTextContent('Đã lưu');
    expect(region.closest('[inert]')).toBeNull();
    expect(screen.getByRole('button', { name: /Đóng thông báo/ }).closest('[inert]')).toBeNull();

    rerender(<Harness open={false} />);
    expect(document.querySelectorAll('[inert]')).toHaveLength(0);
  });
});
