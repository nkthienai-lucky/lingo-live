import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SpikeApp } from '../../src/spike/SpikeApp';

describe('SpikeApp M0 verification harness', () => {
  const originalIsSecureContext = window.isSecureContext;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    Object.defineProperty(window, 'isSecureContext', {
      configurable: true,
      value: true,
    });
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(window, 'isSecureContext', {
      configurable: true,
      value: originalIsSecureContext,
    });
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('renders HTTPS/secure-context indicator for both secure and insecure contexts', () => {
    const { unmount } = render(<SpikeApp />);
    const secureBadge = screen.getByTestId('secure-context-indicator');
    expect(secureBadge.textContent).toMatch(/HTTPS|Secure Context/i);
    expect(secureBadge.textContent).toMatch(/OK|Secure/i);
    unmount();

    Object.defineProperty(window, 'isSecureContext', {
      configurable: true,
      value: false,
    });
    render(<SpikeApp />);
    const insecureBadge = screen.getByTestId('secure-context-indicator');
    expect(insecureBadge.textContent).toMatch(/LL-AUD-301|Insecure|HTTP/i);
  });

  it('discovers Live/Eval models via x-goog-api-key header without ?key= in URL and never leaks key in Diagnostic Preview', async () => {
    const testApiKey = 'AIzaSyTestSecretKey_1234567890ABCDEF';

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          models: [
            {
              name: 'models/gemini-2.5-flash-live-preview',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            {
              name: 'models/gemini-2.5-flash',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-2.5-pro',
              supportedGenerationMethods: ['generateContent'],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(<SpikeApp />);

    const keyInput = screen.getByLabelText(/Gemini API Key/i) as HTMLInputElement;
    fireEvent.change(keyInput, { target: { value: testApiKey } });
    expect(keyInput.type).toBe('password');

    const discoverBtn = screen.getByRole('button', { name: /Discover Models/i });
    fireEvent.click(discoverBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toContain('/v1beta/models?pageSize=1000');
    expect(calledUrl).not.toContain('?key=');
    expect(calledUrl).not.toContain('&key=');
    expect(calledUrl).not.toContain(testApiKey);

    const headers = calledInit.headers as Record<string, string>;
    expect(headers['x-goog-api-key']).toBe(testApiKey);

    const liveSelect = screen.getByLabelText(/Live Model/i) as HTMLSelectElement;
    const evalSelect = screen.getByLabelText(/Eval Model/i) as HTMLSelectElement;

    await waitFor(() => {
      expect(liveSelect.options.length).toBeGreaterThan(0);
      expect(evalSelect.options.length).toBeGreaterThan(0);
    });

    expect(Array.from(liveSelect.options).map((o) => o.value)).toContain(
      'gemini-2.5-flash-live-preview',
    );
    expect(Array.from(evalSelect.options).map((o) => o.value)).toContain('gemini-2.5-flash');
    expect(screen.getByLabelText(/Custom Model ID/i)).toBeTruthy();

    const diagPreview = screen.getByTestId('diagnostic-preview');
    expect(diagPreview.textContent).toContain('"events"');
    expect(diagPreview.textContent).not.toContain(testApiKey);
    expect(diagPreview.textContent).not.toContain('?key=');
  });

  it('keeps core controls accessible and never exposes raw API key in diagnostic bundle on error', async () => {
    const testApiKey = 'AIzaSyAnotherSecretKey_9876543210XYZ';
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'Unauthorized' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(<SpikeApp />);

    fireEvent.change(screen.getByLabelText(/Gemini API Key/i), {
      target: { value: testApiKey },
    });
    fireEvent.click(screen.getByRole('button', { name: /Discover Models/i }));

    await waitFor(() => {
      expect(screen.getByTestId('status-error').textContent).toContain('LL-AUTH-102');
    });

    const diagPreview = screen.getByTestId('diagnostic-preview');
    expect(diagPreview.textContent).toContain('LL-AUTH-102');
    expect(diagPreview.textContent).not.toContain(testApiKey);

    expect(screen.getByRole('button', { name: /Connect & Speak/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Disconnect/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /PTT Hold/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Interrupt/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Test Evaluator JSON/i })).toBeTruthy();
  });
});
