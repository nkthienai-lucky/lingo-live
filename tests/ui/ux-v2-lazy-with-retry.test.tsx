import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { Component, Suspense, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lazyWithRetry, resetFailedLazyScreens } from '../../src/ui/utils/lazyWithRetry';

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? (
      <button
        type="button"
        onClick={() => {
          resetFailedLazyScreens();
          this.setState({ failed: false });
        }}
      >
        retry
      </button>
    ) : (
      this.props.children
    );
  }
}

describe('lazyWithRetry (UX-XC-34)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('asks the loader again after the boundary resets, instead of staying rejected', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const loader = vi
      .fn<() => Promise<{ default: (props: { name: string }) => ReactNode }>>()
      .mockRejectedValueOnce(new Error('chunk failed'))
      .mockResolvedValue({ default: ({ name }) => <p>hello {name}</p> });
    const Screen = lazyWithRetry(loader);

    render(
      <Boundary>
        <Suspense fallback={null}>
          <Screen name="Lan" />
        </Suspense>
      </Boundary>,
    );
    const retry = await screen.findByRole('button', { name: 'retry' });
    expect(loader).toHaveBeenCalledTimes(1);

    retry.click();
    await waitFor(() => expect(screen.getByText('hello Lan')).toBeInTheDocument());
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('loads once while it keeps working', async () => {
    const loader = vi.fn(async () => ({ default: () => <p>ok</p> }));
    const Screen = lazyWithRetry(loader);
    const { rerender } = render(
      <Suspense fallback={null}>
        <Screen />
      </Suspense>,
    );
    await screen.findByText('ok');
    rerender(
      <Suspense fallback={null}>
        <Screen />
      </Suspense>,
    );
    expect(loader).toHaveBeenCalledTimes(1);
  });
});
