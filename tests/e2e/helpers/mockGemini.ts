import { expect, type Page, type WebSocketRoute } from '@playwright/test';
import type { LingoAppError } from '../../../src/core/errors/AppError';

export interface MockWsMessage {
  raw: string;
  json: Record<string, unknown>;
}

export interface MockWsSession {
  url: string;
  ws: WebSocketRoute;
  sent: MockWsMessage[];
  waitForSent(
    predicate: (msg: Record<string, unknown>) => boolean,
    timeoutMs?: number,
  ): Promise<Record<string, unknown>>;
  sendJson(payload: Record<string, unknown>): void;
}

export interface MockAudioAdapterOptions {
  chunkIntervalMs?: number;
  rmsEnergy?: number;
  amplitude?: number;
}

export function makePcm24kBase64(durationSec: number, amplitude = 4000): string {
  const sampleCount = Math.max(240, Math.floor(24000 * durationSec));
  const bytes = new Uint8Array(sampleCount * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < sampleCount; i += 1) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / 24000) * amplitude);
    view.setInt16(i * 2, sample, true);
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export async function installMockAudioAdapter(
  page: Page,
  options: MockAudioAdapterOptions = {},
): Promise<void> {
  const chunkIntervalMs = options.chunkIntervalMs ?? 100;
  const rmsEnergy = options.rmsEnergy ?? 0.001;
  const amplitude = options.amplitude ?? 3000;

  await page.addInitScript(
    ({ intervalMs, rms, amp }) => {
      let micGateOpen = false;
      let playing = false;
      let playbackRate: 0.85 | 1.0 = 1.0;
      let captureTimer: ReturnType<typeof setInterval> | null = null;
      let drainTimer: ReturnType<typeof setTimeout> | null = null;

      const drainedListeners = new Set<() => void>();
      const interruptionListeners = new Set<(type: 'began' | 'ended') => void>();
      const routeListeners = new Set<(route: 'speaker') => void>();
      const errorListeners = new Set<(err: LingoAppError) => void>();

      const pcmSamples = new Int16Array(1600);
      for (let i = 0; i < pcmSamples.length; i += 1) {
        pcmSamples[i] = Math.round(Math.sin((2 * Math.PI * 300 * i) / 16000) * amp);
      }
      const bytes = new Uint8Array(pcmSamples.buffer);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 1) {
        binary += String.fromCharCode(bytes[i]);
      }
      const pcmBase64 = btoa(binary);

      globalThis.__LINGO_TEST_ADAPTERS__ = {
        audio: {
          async requestPermission() {
            return true;
          },
          async initOnUserGesture() {
            return undefined;
          },
          async startCapture(onChunk) {
            if (captureTimer !== null) {
              clearInterval(captureTimer);
            }
            captureTimer = setInterval(() => {
              if (micGateOpen) {
                onChunk({
                  pcm16kBase64: pcmBase64,
                  pcm16k: pcmSamples.slice(),
                  rmsEnergy: rms,
                });
              }
            }, intervalMs);
          },
          async stopCapture() {
            if (captureTimer !== null) {
              clearInterval(captureTimer);
              captureTimer = null;
            }
          },
          setMicGate(open) {
            micGateOpen = open;
          },
          isMicGateOpen() {
            return micGateOpen;
          },
          getSampleRate() {
            return 16000;
          },
          setPlaybackRate(rate) {
            playbackRate = rate;
          },
          enqueuePlaybackPcm24k(base64Pcm) {
            if (!base64Pcm) {
              return;
            }
            playing = true;
            if (drainTimer !== null) {
              clearTimeout(drainTimer);
            }
            const decodedBytes = Math.floor((base64Pcm.length * 3) / 4);
            const durationMs = Math.max(
              80,
              Math.round((decodedBytes / 2 / 24000 / playbackRate) * 1000),
            );
            drainTimer = setTimeout(() => {
              playing = false;
              drainTimer = null;
              for (const cb of [...drainedListeners]) {
                cb();
              }
            }, durationMs);
          },
          async playStaticAudioUrl(url) {
            playing = true;
            try {
              const res = await fetch(url);
              if (!res.ok) {
                throw new Error(`Static audio fetch failed: ${res.status}`);
              }
              await res.arrayBuffer();
            } finally {
              await new Promise((r) => setTimeout(r, 120));
              playing = false;
              for (const cb of [...drainedListeners]) {
                cb();
              }
            }
          },
          async playWavBytes() {
            playing = true;
            await new Promise((r) => setTimeout(r, 40));
            playing = false;
            for (const cb of [...drainedListeners]) {
              cb();
            }
          },
          async playPcm24kChunks(chunks) {
            if (!chunks || chunks.length === 0) return;
            playing = true;
            await new Promise((r) => setTimeout(r, 40));
            playing = false;
            for (const cb of [...drainedListeners]) {
              cb();
            }
          },
          flushPlayback() {
            if (drainTimer !== null) {
              clearTimeout(drainTimer);
              drainTimer = null;
            }
            playing = false;
          },
          isPlaying() {
            return playing;
          },
          onPlaybackDrained(cb) {
            drainedListeners.add(cb);
            return () => drainedListeners.delete(cb);
          },
          onInterruption(cb) {
            interruptionListeners.add(cb);
            return () => interruptionListeners.delete(cb);
          },
          onRouteChange(cb) {
            routeListeners.add(cb);
            return () => routeListeners.delete(cb);
          },
          onError(cb) {
            errorListeners.add(cb);
            return () => errorListeners.delete(cb);
          },
          async dispose() {
            await this.stopCapture();
            this.flushPlayback();
          },
        },
      };
    },
    { intervalMs: chunkIntervalMs, rms: rmsEnergy, amp: amplitude },
  );
}

export async function installWebKitAudioMockIfNeeded(
  page: Page,
  browserName: string,
  options: MockAudioAdapterOptions = {},
): Promise<void> {
  if (browserName !== 'webkit') {
    return;
  }
  await installMockAudioAdapter(page, options);
}

export async function setupMockLiveWs(page: Page): Promise<{
  sessions: MockWsSession[];
  waitForSession(index: number, timeoutMs?: number): Promise<MockWsSession>;
}> {
  const sessions: MockWsSession[] = [];
  const waiters: Array<{
    index: number;
    resolve: (session: MockWsSession) => void;
  }> = [];

  await page.routeWebSocket(/generativelanguage\.googleapis\.com/, (ws) => {
    const sent: MockWsMessage[] = [];
    const sentWaiters: Array<{
      predicate: (msg: Record<string, unknown>) => boolean;
      resolve: (msg: Record<string, unknown>) => void;
    }> = [];

    const session: MockWsSession = {
      url: ws.url(),
      ws,
      sent,
      waitForSent(predicate, timeoutMs = 8000) {
        const existing = sent.find((item) => predicate(item.json));
        if (existing) {
          return Promise.resolve(existing.json);
        }
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            reject(new Error('Timed out waiting for outbound WebSocket frame'));
          }, timeoutMs);
          sentWaiters.push({
            predicate,
            resolve(msg) {
              clearTimeout(timer);
              resolve(msg);
            },
          });
        });
      },
      sendJson(payload) {
        ws.send(JSON.stringify(payload));
      },
    };

    ws.onMessage((raw) => {
      const text =
        typeof raw === 'string' ? raw : new TextDecoder().decode(raw as unknown as Uint8Array);
      try {
        const json = JSON.parse(text) as Record<string, unknown>;
        sent.push({ raw: text, json });
        for (let i = sentWaiters.length - 1; i >= 0; i -= 1) {
          if (sentWaiters[i].predicate(json)) {
            const waiter = sentWaiters[i];
            sentWaiters.splice(i, 1);
            waiter.resolve(json);
          }
        }
      } catch {
        // Ignore malformed frame
      }
    });

    sessions.push(session);
    const idx = sessions.length - 1;
    for (let i = waiters.length - 1; i >= 0; i -= 1) {
      if (waiters[i].index === idx) {
        const w = waiters[i];
        waiters.splice(i, 1);
        w.resolve(session);
      }
    }
  });

  return {
    sessions,
    waitForSession(index, timeoutMs = 8000) {
      if (sessions[index]) {
        return Promise.resolve(sessions[index]);
      }
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error(`Timed out waiting for WebSocket session #${index}`));
        }, timeoutMs);
        waiters.push({
          index,
          resolve(session) {
            clearTimeout(timer);
            resolve(session);
          },
        });
      });
    },
  };
}

export async function seedActiveKeyViaUi(
  page: Page,
  label = 'E2E Primary',
  rawKey = 'AIzaSyTEST_MOCK_KEY_E2E_PRIMARY_1111',
): Promise<void> {
  const emptyCta = page.getByTestId('empty-key-vault-cta');
  if (await emptyCta.isVisible()) {
    await emptyCta.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Tên gợi nhớ').fill(label);
    await dialog.getByRole('textbox', { name: 'Gemini API Key', exact: true }).fill(rawKey);
    await dialog.getByRole('button', { name: 'Kiểm tra & Lưu Key' }).click();
    await expect(dialog.getByText('Đang dùng', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Đóng' }).click();
    await expect(dialog).toBeHidden();
    return;
  }

  // On a slow WebKit run the first tap can land before the nav is interactive: repeat it until the
  // Settings screen (key form) is really there instead of waiting out the whole test timeout.
  await expect(async () => {
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await expect(page.getByLabel('Tên gợi nhớ')).toBeVisible({ timeout: 4_000 });
  }).toPass({ timeout: 45_000 });
  await page.getByLabel('Tên gợi nhớ').fill(label);
  await page.getByRole('textbox', { name: 'Gemini API Key', exact: true }).fill(rawKey);
  await page.getByRole('button', { name: 'Kiểm tra & Lưu Key' }).click();
  await expect(page.getByText('Đang dùng', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Nói', exact: true }).click();
}
