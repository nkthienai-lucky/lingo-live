import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiKeyProfile } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { useOnboardingStore } from '../../src/state/onboardingStore';
import { KeyVaultModal } from '../../src/ui/components/KeyVaultModal';
import { seriousAxeViolations } from './helpers/axeScan';

const VALID_KEY = `AIza${'b'.repeat(35)}`;

function makeKey(): ApiKeyProfile {
  return {
    id: 'key-1',
    label: 'Key',
    apiKey: '',
    isActive: true,
    discoveredLiveModels: ['gemini-4-live'],
    discoveredEvalModels: ['gemini-4-flash'],
    updatedAt: 1,
  };
}

beforeEach(() => {
  resetAppStoreForTesting();
  useOnboardingStore.setState({ pendingIntent: null });
  useAppStore.setState({
    apiKeys: [],
    activeKeyId: null,
    addAndTestApiKey: vi.fn(async () => {
      const profile = makeKey();
      useAppStore.setState({ apiKeys: [profile], activeKeyId: profile.id });
      return { profile, discovered: { liveModels: [], evalModels: [], translateModels: [] } };
    }) as never,
  });
});

afterEach(cleanup);

async function saveKey() {
  fireEvent.change(screen.getByLabelText('Gemini API Key'), { target: { value: VALID_KEY } });
  fireEvent.click(screen.getByRole('button', { name: /Kiểm tra & Lưu Key/ }));
  await screen.findByTestId('key-vault-saved-banner');
}

describe('WP-3.1 KeyVaultModal pendingIntent (UX-NAV-08/12, ADR-002)', () => {
  it('opens with focus in the key field when there is no key yet', () => {
    render(<KeyVaultModal isOpen onClose={vi.fn()} />);
    expect(screen.getByLabelText('Gemini API Key')).toHaveFocus();
  });

  it('keeps focus on Close when a key already exists', () => {
    useAppStore.setState({ apiKeys: [makeKey()], activeKeyId: 'key-1' });
    render(<KeyVaultModal isOpen onClose={vi.fn()} />);
    expect(screen.getByLabelText('Đóng')).toHaveFocus();
  });

  it('saving a key does not run the pending intent; a NEW tap on "Tiếp tục" does', async () => {
    const run = vi.fn();
    const onClose = vi.fn();
    useOnboardingStore.getState().setPendingIntent({ label: 'Gọi cà phê', run });
    render(<KeyVaultModal isOpen onClose={onClose} />);

    await saveKey();
    expect(run).not.toHaveBeenCalled();
    const cont = screen.getByTestId('key-vault-continue-btn');
    expect(cont).toHaveTextContent('Tiếp tục: Gọi cà phê');
    // The old lie "Hoàn tất & Bắt đầu" (which only closed the modal) is gone.
    expect(screen.queryByText(/Hoàn tất & Bắt đầu/)).toBeNull();

    fireEvent.click(cont);
    expect(run).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(useOnboardingStore.getState().pendingIntent).toBeNull();
  });

  it('without an intent the banner offers a plain "Xong" that only closes', async () => {
    const onClose = vi.fn();
    render(<KeyVaultModal isOpen onClose={onClose} />);
    await saveKey();
    expect(screen.queryByTestId('key-vault-continue-btn')).toBeNull();
    fireEvent.click(screen.getByTestId('key-vault-done-btn'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closing without continuing discards the intent', () => {
    useOnboardingStore.getState().setPendingIntent({ label: 'x', run: vi.fn() });
    render(<KeyVaultModal isOpen onClose={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('Đóng'));
    expect(useOnboardingStore.getState().pendingIntent).toBeNull();
  });

  it('shows 3 honest data lines, the Gemini terms link and a cost line; no "100% riêng tư"', async () => {
    render(<KeyVaultModal isOpen onClose={vi.fn()} />);
    const block = screen.getByTestId('data-where-block');
    expect(block.querySelectorAll('li')).toHaveLength(3);
    expect(block).toHaveTextContent(/Google có thể dùng nội dung để cải thiện sản phẩm/);
    expect(block.querySelector('a')?.getAttribute('href')).toBe(
      'https://ai.google.dev/gemini-api/terms',
    );
    expect(screen.getByTestId('key-vault-cost-line')).toHaveTextContent(/15\.000 token/);
    expect(document.body.textContent ?? '').not.toMatch(/100%\s*riêng tư/i);
    await waitFor(async () => expect(await seriousAxeViolations(document.body)).toEqual([]));
  });
});
