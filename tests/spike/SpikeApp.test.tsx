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
    const evalSelect = screen.getByLabelText(/^Eval Model/i) as HTMLSelectElement;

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

  it('disables Connect & Speak and Manual VAD during active session, keeps Idle after async ws.onclose on Disconnect, and cleans up playback on unexpected close', async () => {
    globalThis.WebSocket = MockWebSocket as unknown as typeof WebSocket;
    vi.spyOn(WebAudioEngine.prototype, 'initOnUserGesture').mockResolvedValue(undefined);
    vi.spyOn(WebAudioEngine.prototype, 'startCapture').mockResolvedValue(undefined);
    vi.spyOn(WebAudioEngine.prototype, 'stopCapture').mockResolvedValue(undefined);
    const flushSpy = vi
      .spyOn(WebAudioEngine.prototype, 'flushPlayback')
      .mockImplementation(() => {});
    vi.spyOn(WebAudioEngine.prototype, 'enqueuePlaybackPcm24k').mockImplementation(() => {});

    render(<SpikeApp />);

    const connectBtn = screen.getByRole('button', {
      name: /Connect & Speak/i,
    }) as HTMLButtonElement;
    const manualVadCheckbox = screen.getByLabelText(/Manual VAD \(PTT only\)/i) as HTMLInputElement;

    expect(connectBtn.disabled).toBe(false);
    expect(manualVadCheckbox.disabled).toBe(false);

    fireEvent.change(screen.getByLabelText(/Gemini API Key/i), {
      target: { value: 'AIzaSyTestKey_Cleanup_1234567890ABCD' },
    });
    fireEvent.change(screen.getByLabelText(/Custom Model ID/i), {
      target: { value: 'gemini-2.5-flash-live-preview' },
    });
    fireEvent.click(connectBtn);

    // SetupPending -> both controls disabled immediately
    expect(connectBtn.disabled).toBe(true);
    expect(manualVadCheckbox.disabled).toBe(true);

    await waitFor(() => {
      expect(MockWebSocket.instances).toHaveLength(1);
    });
    const ws1 = MockWebSocket.instances[0];
    act(() => {
      ws1.onopen?.({});
      ws1.onmessage?.({ data: JSON.stringify({ setupComplete: {} }) });
    });

    expect(screen.getByText(/Session State:/i).textContent).toContain('Listening');
    expect(connectBtn.disabled).toBe(true);
    expect(manualVadCheckbox.disabled).toBe(true);

    // Manual Disconnect -> goes Idle, and async ws.onclose arriving later must NOT overwrite to Disconnected
    flushSpy.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /Disconnect/i }));
    expect(screen.getByText(/Session State:/i).textContent).toContain('Idle');
    expect(flushSpy).toHaveBeenCalledTimes(1);
    expect(connectBtn.disabled).toBe(false);
    expect(manualVadCheckbox.disabled).toBe(false);

    act(() => {
      ws1.onclose?.({ code: 1000, reason: 'client_disconnect' });
    });
    expect(screen.getByText(/Session State:/i).textContent).toContain('Idle');

    // Reconnect and verify unexpected ws.onclose flushes playback and transitions to Disconnected
    fireEvent.click(connectBtn);
    await waitFor(() => {
      expect(MockWebSocket.instances).toHaveLength(2);
    });
    const ws2 = MockWebSocket.instances[1];
    act(() => {
      ws2.onopen?.({});
      ws2.onmessage?.({ data: JSON.stringify({ setupComplete: {} }) });
      ws2.onmessage?.({
        data: JSON.stringify({
          serverContent: {
            modelTurn: {
              parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } }],
            },
          },
        }),
      });
    });
    expect(screen.getByText(/Session State:/i).textContent).toContain('AiSpeaking');

    flushSpy.mockClear();
    act(() => {
      ws2.onclose?.({ code: 1006, reason: 'network_drop' });
    });
    expect(flushSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Session State:/i).textContent).toContain('Disconnected');
    expect(connectBtn.disabled).toBe(false);
    expect(manualVadCheckbox.disabled).toBe(false);
  });

  it('handleInterrupt suppresses trailing audio_24k until turn_complete and separates Custom Eval Model ID', async () => {
    globalThis.WebSocket = MockWebSocket as unknown as typeof WebSocket;
    vi.spyOn(WebAudioEngine.prototype, 'initOnUserGesture').mockResolvedValue(undefined);
    vi.spyOn(WebAudioEngine.prototype, 'startCapture').mockResolvedValue(undefined);
    vi.spyOn(WebAudioEngine.prototype, 'stopCapture').mockResolvedValue(undefined);
    vi.spyOn(WebAudioEngine.prototype, 'flushPlayback').mockImplementation(() => {});
    vi.spyOn(WebAudioEngine.prototype, 'isPlaying').mockReturnValue(false);
    const enqueueSpy = vi
      .spyOn(WebAudioEngine.prototype, 'enqueuePlaybackPcm24k')
      .mockImplementation(() => {});

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      overallScore: 7.5,
                      summaryVi: 'Tốt',
                      strengths: ['Trôi chảy'],
                      improvements: ['Phát âm'],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(<SpikeApp />);

    fireEvent.change(screen.getByLabelText(/Gemini API Key/i), {
      target: { value: 'AIzaSyTestKey_Interrupt_1234567890ABCD' },
    });
    fireEvent.change(screen.getByLabelText(/Custom Model ID \(Live override\)/i), {
      target: { value: 'gemini-live-only-model' },
    });
    fireEvent.change(screen.getByLabelText(/Custom Eval Model ID/i), {
      target: { value: 'gemini-eval-only-model' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Connect & Speak/i }));
    await waitFor(() => {
      expect(MockWebSocket.instances).toHaveLength(1);
    });
    const ws = MockWebSocket.instances[0];
    act(() => {
      ws.onopen?.({});
      ws.onmessage?.({ data: JSON.stringify({ setupComplete: {} }) });
      ws.onmessage?.({
        data: JSON.stringify({
          serverContent: {
            modelTurn: {
              parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'CHUNK_1' } }],
            },
          },
        }),
      });
    });

    expect(enqueueSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Session State:/i).textContent).toContain('AiSpeaking');

    // Click Interrupt -> flushes playback and suppresses trailing frames for this turn
    fireEvent.click(screen.getByRole('button', { name: /Interrupt/i }));
    expect(screen.getByText(/Session State:/i).textContent).toContain('Listening');
    enqueueSpy.mockClear();

    // Trailing audio_24k from the interrupted turn must be ignored
    act(() => {
      ws.onmessage?.({
        data: JSON.stringify({
          serverContent: {
            modelTurn: {
              parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'TRAILING_CHUNK' } }],
            },
          },
        }),
      });
    });
    expect(enqueueSpy).not.toHaveBeenCalled();
    expect(screen.getByText(/Session State:/i).textContent).toContain('Listening');

    // turn_complete ends suppression so the next AI turn plays normally
    act(() => {
      ws.onmessage?.({ data: JSON.stringify({ serverContent: { turnComplete: true } }) });
      ws.onmessage?.({
        data: JSON.stringify({
          serverContent: {
            modelTurn: {
              parts: [
                { inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'NEXT_TURN_CHUNK' } },
              ],
            },
          },
        }),
      });
    });
    expect(enqueueSpy).toHaveBeenCalledWith('NEXT_TURN_CHUNK');
    expect(screen.getByText(/Session State:/i).textContent).toContain('AiSpeaking');

    // Verify Evaluator uses Custom Eval Model ID instead of Live model ID
    fireEvent.click(screen.getByRole('button', { name: /Test Evaluator JSON/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    const [evalUrl] = fetchMock.mock.calls[0] as [string];
    expect(evalUrl).toContain('gemini-eval-only-model:generateContent');
    expect(evalUrl).not.toContain('gemini-live-only-model');
  });
});
