const PROTO_DURATION_RE = /^(\d+(?:\.\d+)?|\.\d+)s$/;

/**
 * Parses a Google Protobuf JSON Duration string (e.g. "60s", "12.5s", "0.250s")
 * into non-negative milliseconds, returning 0 on invalid or empty input.
 */
export function parseProtoDurationMs(duration: string | undefined): number {
  if (!duration) {
    return 0;
  }

  const trimmed = duration.trim();
  const match = PROTO_DURATION_RE.exec(trimmed);
  if (!match) {
    return 0;
  }

  const seconds = Number(match[1]);
  if (!Number.isFinite(seconds) || seconds < 0) {
    return 0;
  }

  return Math.round(seconds * 1000);
}
