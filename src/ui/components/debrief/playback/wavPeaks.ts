export const WAVEFORM_BAR_COUNT = 32;

/** Neutral bar heights shown while a clip loads or when it is silent/unreadable. */
export const FALLBACK_WAVEFORM_BARS: ReadonlyArray<number> = Array.from(
  { length: WAVEFORM_BAR_COUNT },
  (_, idx) => {
    const wave = 0.28 + 0.34 * Math.abs(Math.sin(idx * 0.55 + 0.4));
    return Math.round(wave * 100) / 100;
  },
);

function findWavDataOffset(bytes: Uint8Array): number {
  if (bytes.byteLength < 12) {
    return 0;
  }
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
    let offset = 12;
    while (offset + 8 <= bytes.byteLength) {
      const isData =
        bytes[offset] === 0x64 &&
        bytes[offset + 1] === 0x61 &&
        bytes[offset + 2] === 0x74 &&
        bytes[offset + 3] === 0x61;
      if (isData) {
        return offset + 8;
      }
      const chunkSize =
        bytes[offset + 4]! |
        (bytes[offset + 5]! << 8) |
        (bytes[offset + 6]! << 16) |
        (bytes[offset + 7]! << 24);
      if (chunkSize <= 0) {
        break;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
    return Math.min(44, bytes.byteLength);
  }
  return 0;
}

/** Peak amplitude (0.14..1) per bar from 16-bit PCM WAV bytes (pure; no AudioContext). */
export function computeWaveformPeaks(buffer: ArrayBuffer): number[] {
  const bytes = new Uint8Array(buffer);
  const dataStart = findWavDataOffset(bytes);
  const totalSamples = Math.floor((bytes.byteLength - dataStart) / 2);
  if (totalSamples < WAVEFORM_BAR_COUNT) {
    return [...FALLBACK_WAVEFORM_BARS];
  }
  const view = new DataView(buffer, dataStart, totalSamples * 2);
  const samplesPerBar = Math.max(1, Math.floor(totalSamples / WAVEFORM_BAR_COUNT));
  const rawPeaks: number[] = [];
  let maxPeak = 0;
  for (let b = 0; b < WAVEFORM_BAR_COUNT; b += 1) {
    const start = b * samplesPerBar;
    const end =
      b === WAVEFORM_BAR_COUNT - 1 ? totalSamples : Math.min(totalSamples, start + samplesPerBar);
    const step = Math.max(1, Math.floor((end - start) / 48));
    let peak = 0;
    for (let s = start; s < end; s += step) {
      peak = Math.max(peak, Math.abs(view.getInt16(s * 2, true)) / 32768);
    }
    rawPeaks.push(peak);
    maxPeak = Math.max(maxPeak, peak);
  }
  if (maxPeak < 0.005) {
    return [...FALLBACK_WAVEFORM_BARS];
  }
  return rawPeaks.map((peak) => Math.max(0.14, Math.min(1, Math.pow(peak / maxPeak, 0.75))));
}
