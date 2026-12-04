import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebAudioEngine } from '../../src/adapters/web/WebAudioEngine';
import { SpikeApp } from '../../src/spike/SpikeApp';

class MockWebSocket {
  static instances: MockWebSocket[] = [];
  binaryType = 'blob';
  readyState = 1;
  sent: string[] = [];
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: string | ArrayBuffer | Blob }) => void) | null = null;
  onclose: ((ev: { code: number; reason?: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;

  constructor(public readonly url: string) {
    MockWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = 3;
  }
}

describe('SpikeApp M0 verification harness', () => {
  const originalIsSecureContext = window.isSecureContext;
  const originalFetch = globalThis.fetch;
  const originalWebSocket = globalThis.WebSocket;

  beforeEach(() => {
    MockWebSocket.instances = [];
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
    globalThis.WebSocket = originalWebSocket;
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

  it('guards PTT Hold before setup and in Auto-VAD mode, and keeps mic gate closed after interrupt in Manual VAD mode', async () => {
    globalThis.WebSocket = MockWebSocket as unknown as typeof WebSocket;
    vi.spyOn(WebAudioEngine.prototype, 'initOnUserGesture').mockResolvedValue(undefined);
    vi.spyOn(WebAudioEngine.prototype, 'startCapture').mockResolvedValue(undefined);
    vi.spyOn(WebAudioEngine.prototype, 'stopCapture').mockResolvedValue(undefined);
    vi.spyOn(WebAudioEngine.prototype, 'flushPlayback').mockImplementation(() => {});
    const setMicGateSpy = vi.spyOn(WebAudioEngine.prototype, 'setMicGate');

    render(<SpikeApp />);

    const pttBtn = screen.getByRole('button', { name: /PTT Hold/i }) as HTMLButtonElement;
    const interruptBtn = screen.getByRole('button', { name: /Interrupt/i }) as HTMLButtonElement;
    const manualVadCheckbox = screen.getByLabelText(/Manual VAD \(PTT only\)/i) as HTMLInputElement;

    // 1. Disconnected: PTT Hold & Interrupt are disabled and inert
    expect(pttBtn.disabled).toBe(true);
    expect(interruptBtn.disabled).toBe(true);
    fireEvent.pointerDown(pttBtn);
    fireEvent.pointerUp(pttBtn);
    fireEvent.click(interruptBtn);
    expect(screen.getByText(/Session State:/i).textContent).toContain('Idle');
    expect(setMicGateSpy).not.toHaveBeenCalled();

    // 2. Connect in Auto-VAD mode first: PTT Hold remains disabled and does not emit activityStart/End
    fireEvent.change(screen.getByLabelText(/Gemini API Key/i), {
      target: { value: 'AIzaSyTestKey_AutoVad_1234567890ABCD' },
    });
    fireEvent.change(screen.getByLabelText(/Custom Model ID/i), {
      target: { value: 'gemini-2.5-flash-live-preview' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Connect & Speak/i }));

    await waitFor(() => {
      expect(MockWebSocket.instances).toHaveLength(1);
    });
    const wsAuto = MockWebSocket.instances[0];
    act(() => {
      wsAuto.onopen?.({});
      wsAuto.onmessage?.({ data: JSON.stringify({ setupComplete: {} }) });
    });
    expect(screen.getByText(/Session State:/i).textContent).toContain('Listening');
    expect(pttBtn.disabled).toBe(true);
    setMicGateSpy.mockClear();
    wsAuto.sent = [];
    fireEvent.pointerDown(pttBtn);
    fireEvent.pointerUp(pttBtn);
    expect(wsAuto.sent).toHaveLength(0);
    expect(setMicGateSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Disconnect/i }));

    // 3. Connect in Manual VAD (PTT only) mode
    fireEvent.click(manualVadCheckbox);
    expect(manualVadCheckbox.checked).toBe(true);
    expect(pttBtn.disabled).toBe(true); // still disabled until setupComplete!

    fireEvent.click(screen.getByRole('button', { name: /Connect & Speak/i }));
    await waitFor(() => {
      expect(MockWebSocket.instances).toHaveLength(2);
    });
    const wsManual = MockWebSocket.instances[1];
    act(() => {
      wsManual.onopen?.({});
      wsManual.onmessage?.({ data: JSON.stringify({ setupComplete: {} }) });
    });

    expect(pttBtn.disabled).toBe(false);
    expect(interruptBtn.disabled).toBe(false);
    expect(setMicGateSpy).toHaveBeenLastCalledWith(false);

    // Hold & release PTT
    wsManual.sent = [];
    fireEvent.pointerDown(pttBtn);
    expect(setMicGateSpy).toHaveBeenLastCalledWith(true);
    expect(screen.getByText(/Session State:/i).textContent).toContain('UserSpeaking');
    expect(wsManual.sent.some((msg) => msg.includes('"activityStart"'))).toBe(true);

    fireEvent.pointerUp(pttBtn);
    expect(setMicGateSpy).toHaveBeenLastCalledWith(false);
    expect(screen.getByText(/Session State:/i).textContent).toContain('Listening');
    expect(wsManual.sent.some((msg) => msg.includes('"activityEnd"'))).toBe(true);

    // Server interrupted event in Manual VAD mode must keep mic gate closed (false)
    setMicGateSpy.mockClear();
    act(() => {
      wsManual.onmessage?.({ data: JSON.stringify({ serverContent: { interrupted: true } }) });
    });
    expect(setMicGateSpy).toHaveBeenLastCalledWith(false);
    expect(screen.getByText(/Session State:/i).textContent).toContain('Listening');

    // Manual Interrupt button in Manual VAD mode must also keep mic gate closed (false)
    setMicGateSpy.mockClear();
    fireEvent.click(interruptBtn);
    expect(setMicGateSpy).toHaveBeenLastCalledWith(false);
    expect(screen.getByText(/Session State:/i).textContent).toContain('Listening');
  });
});
