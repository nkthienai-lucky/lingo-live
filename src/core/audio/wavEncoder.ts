const DEFAULT_SAMPLE_RATE = 16000;
const WAV_HEADER_SIZE = 44;
const BASE64_CHUNK_BYTES = 8192;

const IS_LITTLE_ENDIAN = new Uint16Array(new Uint8Array([1, 0]).buffer)[0] === 1;

function writeAscii(bytes: Uint8Array, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    bytes[offset + i] = text.charCodeAt(i);
  }
}

/** Wraps pre-encoded WAV bytes into a standard audio/wav Blob. */
export function wavBytesToBlob(wavBytes: Uint8Array): Blob {
  if (
    wavBytes.buffer instanceof ArrayBuffer &&
    wavBytes.byteOffset === 0 &&
    wavBytes.byteLength === wavBytes.buffer.byteLength
  ) {
    return new Blob([wavBytes as Uint8Array<ArrayBuffer>], { type: 'audio/wav' });
  }
  return new Blob([new Uint8Array(wavBytes)], { type: 'audio/wav' });
}

/** Encodes mono 16-bit signed PCM samples into a 44-byte RIFF WAV byte array. */
export function encodePcm16kToWav(pcm: Int16Array, sampleRate = DEFAULT_SAMPLE_RATE): Uint8Array {
  const normalizedRate = Math.round(sampleRate);
  if (!Number.isFinite(normalizedRate) || normalizedRate <= 0) {
    throw new RangeError(`Invalid WAV sampleRate: ${sampleRate}`);
  }

  const numChannels = 1;
  const bitsPerSample = 16;
  const blockAlign = numChannels * (bitsPerSample / 8);
  const byteRate = normalizedRate * blockAlign;
  const dataByteLength = pcm.length * 2;

  const buffer = new ArrayBuffer(WAV_HEADER_SIZE + dataByteLength);
  const out = new Uint8Array(buffer);
  const view = new DataView(buffer);

  writeAscii(out, 0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(out, 8, 'WAVE');
  writeAscii(out, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM Subchunk1Size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, normalizedRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(out, 36, 'data');
  view.setUint32(40, dataByteLength, true);

  if (dataByteLength > 0) {
    if (IS_LITTLE_ENDIAN) {
      out.set(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength), WAV_HEADER_SIZE);
    } else {
      for (let i = 0; i < pcm.length; i += 1) {
        view.setInt16(WAV_HEADER_SIZE + i * 2, pcm[i], true);
      }
    }
  }

  return out;
}

/** Decodes a 16-bit PCM RIFF/WAVE byte array back into an Int16Array of PCM samples. */
export function decodeWavPcm16(wavBytes: Uint8Array): Int16Array {
  if (wavBytes.byteLength < WAV_HEADER_SIZE) {
    return new Int16Array(0);
  }

  const riff = String.fromCharCode(wavBytes[0], wavBytes[1], wavBytes[2], wavBytes[3]);
  const wave = String.fromCharCode(wavBytes[8], wavBytes[9], wavBytes[10], wavBytes[11]);
  if (riff !== 'RIFF' || wave !== 'WAVE') {
    return new Int16Array(0);
  }

  const view = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);
  let offset = 12;
  let dataOffset = -1;
  let dataByteLength = 0;

  while (offset + 8 <= wavBytes.byteLength) {
    const chunkId = String.fromCharCode(
      wavBytes[offset],
      wavBytes[offset + 1],
      wavBytes[offset + 2],
      wavBytes[offset + 3],
    );
    const chunkSize = view.getUint32(offset + 4, true);
    const payloadStart = offset + 8;
    if (chunkId === 'data') {
      dataOffset = payloadStart;
      dataByteLength = Math.min(chunkSize, wavBytes.byteLength - payloadStart);
      break;
    }
    offset = payloadStart + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || dataByteLength < 2) {
    return new Int16Array(0);
  }

  const sampleCount = Math.floor(dataByteLength / 2);
  const pcm = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    pcm[i] = view.getInt16(dataOffset + i * 2, true);
  }
  return pcm;
}

/** Encodes mono 16-bit signed PCM samples directly into an audio/wav Blob. */
export function pcm16ToWavBlob(pcm: Int16Array, sampleRate = DEFAULT_SAMPLE_RATE): Blob {
  return wavBytesToBlob(encodePcm16kToWav(pcm, sampleRate));
}

/** Converts raw bytes into Base64 using chunked encoding to avoid call-stack overflow. */
export function bytesToBase64(bytes: Uint8Array): string {
  if (bytes.length === 0) {
    return '';
  }

  const segments: string[] = [];
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK_BYTES) {
    const end = Math.min(i + BASE64_CHUNK_BYTES, bytes.length);
    segments.push(String.fromCharCode(...bytes.subarray(i, end)));
  }

  return btoa(segments.join(''));
}

/** Decodes a Base64 string into a raw Uint8Array. */
export function base64ToBytes(base64: string): Uint8Array {
  if (base64.length === 0) {
    return new Uint8Array(0);
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/** Converts 16-bit PCM samples to Base64 using chunked encoding to avoid stack overflow. */
export function pcm16ToBase64(pcm: Int16Array): string {
  if (pcm.length === 0) {
    return '';
  }

  let bytes: Uint8Array;
  if (IS_LITTLE_ENDIAN) {
    bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  } else {
    const leBuffer = new ArrayBuffer(pcm.length * 2);
    const view = new DataView(leBuffer);
    for (let i = 0; i < pcm.length; i += 1) {
      view.setInt16(i * 2, pcm[i], true);
    }
    bytes = new Uint8Array(leBuffer);
  }

  return bytesToBase64(bytes);
}

/** Decodes a Base64-encoded little-endian 16-bit PCM string into an Int16Array. */
export function base64ToPcm16(base64: string): Int16Array {
  if (base64.length === 0) {
    return new Int16Array(0);
  }

  const binary = atob(base64);
  const sampleCount = Math.floor(binary.length / 2);
  const pcm = new Int16Array(sampleCount);

  for (let i = 0; i < sampleCount; i += 1) {
    const lo = binary.charCodeAt(i * 2);
    const hi = binary.charCodeAt(i * 2 + 1);
    pcm[i] = lo | (hi << 8);
  }

  return pcm;
}

/** Computes the exact decoded raw byte length of a Base64 string in O(1) without allocating. */
export function getBase64DecodedByteLength(base64: string): number {
  const trimmed = base64.trim();
  if (trimmed.length === 0) {
    return 0;
  }

  let unpaddedLen = trimmed.length;
  if (trimmed.endsWith('==')) {
    unpaddedLen -= 2;
  } else if (trimmed.endsWith('=')) {
    unpaddedLen -= 1;
  }

  return unpaddedLen <= 0 ? 0 : Math.floor((unpaddedLen * 3) / 4);
}
