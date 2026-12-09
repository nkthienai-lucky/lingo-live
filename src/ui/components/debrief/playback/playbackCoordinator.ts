/**
 * Single active player (`UX-DBF-22`): whichever player starts claims the slot and the previous
 * owner is stopped, so recordings, A/B compare and system TTS never overlap.
 */
interface Claim {
  token: symbol;
  stop: () => void;
}

let current: Claim | null = null;

/** Claims the slot (stopping the previous owner); the returned function releases it if still held. */
export function claimPlayback(stop: () => void): () => void {
  const previous = current;
  const token = Symbol('playback');
  current = { token, stop };
  if (previous) {
    try {
      previous.stop();
    } catch {
      // A failing stop of the previous player must not block the new one.
    }
  }
  return () => {
    if (current?.token === token) {
      current = null;
    }
  };
}

/** Stops whoever is playing (used on unmount of the Debrief). */
export function stopAllPlayback(): void {
  const previous = current;
  current = null;
  previous?.stop();
}
