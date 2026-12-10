import { describe, it, expect } from 'vitest';
import {
  bytesToBase64,
  decodeWavPcm16,
  encodePcm16kToWav,
  pcm16ToWavBlob,
  pcm16ToBase64,
  base64ToPcm16,
  getBase64DecodedByteLength,
} from '../../../src/core/audio/wavEncoder';

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.slice(start, start + length));
}

function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error('Expected ArrayBuffer from FileReader'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
    reader.readAsArrayBuffer(blob);
  });
}

describe('wavEncoder', () => {
  it('writes a valid 44-byte RIFF/WAVE header and little-endian PCM data at 16kHz mono 16-bit', () => {
    const pcm = new Int16Array([-32768, -1, 0, 1234, 32767]);
    const wav = encodePcm16kToWav(pcm);

    expect(wav).toBeInstanceOf(Uint8Array);
    expect(wav.byteLength).toBe(44 + pcm.length * 2);

    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    expect(readAscii(wav, 0, 4)).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(36 + pcm.length * 2);
    expect(readAscii(wav, 8, 4)).toBe('WAVE');
    expect(readAscii(wav, 12, 4)).toBe('fmt ');
    expect(view.getUint32(16, true)).toBe(16); // PCM subchunk size
    expect(view.getUint16(20, true)).toBe(1); // PCM format
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint32(24, true)).toBe(16000); // sampleRate
    expect(view.getUint32(28, true)).toBe(32000); // byteRate = 16000 * 1 * 2
    expect(view.getUint16(32, true)).toBe(2); // blockAlign
    expect(view.getUint16(34, true)).toBe(16); // bitsPerSample
    expect(readAscii(wav, 36, 4)).toBe('data');
    expect(view.getUint32(40, true)).toBe(pcm.length * 2);

    for (let i = 0; i < pcm.length; i += 1) {
      expect(view.getInt16(44 + i * 2, true)).toBe(pcm[i]);
    }
  });

  it('supports custom sample rates, subarrays with non-zero byteOffset, and empty PCM', () => {
    const backing = new Int16Array([11, 22, -33, 44, 55]);
    const slice = backing.subarray(1, 4); // [22, -33, 44]
    const wav = encodePcm16kToWav(slice, 24000);
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);

    expect(wav.byteLength).toBe(44 + 6);
    expect(view.getUint32(24, true)).toBe(24000);
    expect(view.getUint32(28, true)).toBe(48000);
    expect(view.getInt16(44, true)).toBe(22);
    expect(view.getInt16(46, true)).toBe(-33);
    expect(view.getInt16(48, true)).toBe(44);

    const emptyWav = encodePcm16kToWav(new Int16Array(0));
    expect(emptyWav.byteLength).toBe(44);
    const emptyView = new DataView(emptyWav.buffer, emptyWav.byteOffset, emptyWav.byteLength);
    expect(emptyView.getUint32(40, true)).toBe(0);
  });

  it('creates an audio/wav Blob matching encodePcm16kToWav output', async () => {
    const pcm = new Int16Array([100, -200, 300, -400]);
    const blob = pcm16ToWavBlob(pcm);

    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('audio/wav');
    expect(blob.size).toBe(44 + pcm.length * 2);

    const blobBytes = await readBlobBytes(blob);
    expect(blobBytes).toEqual(encodePcm16kToWav(pcm));
  });

  it('roundtrips pcm16ToBase64 and base64ToPcm16 byte-exactly, including large buffers', () => {
    const edgeSamples = new Int16Array([-32768, -12345, -1, 0, 1, 255, 256, 32767]);
    const edgeB64 = pcm16ToBase64(edgeSamples);
    expect(base64ToPcm16(edgeB64)).toEqual(edgeSamples);

    // Empty roundtrip
    expect(pcm16ToBase64(new Int16Array(0))).toBe('');
    expect(base64ToPcm16('')).toEqual(new Int16Array(0));

    // Large buffer (320,000 samples = 640,000 bytes) must not hit call-stack spread limits
    const large = new Int16Array(320_000);
    for (let i = 0; i < large.length; i += 1) {
      large[i] = ((i * 137) % 65536) - 32768;
    }
    const largeB64 = pcm16ToBase64(large);
    const decodedLarge = base64ToPcm16(largeB64);
    expect(decodedLarge.length).toBe(large.length);
    // Byte-exact check with a plain loop: `toEqual` on 320k elements took ~1 s here and exceeded the 5 s
    // test budget on a loaded CI runner, although encode/decode themselves take < 30 ms.
    let mismatches = 0;
    for (let i = 0; i < large.length; i += 1) {
      if (decodedLarge[i] !== large[i]) {
        mismatches += 1;
      }
    }
    expect(mismatches).toBe(0);
  });

  it('computes decoded byte length of base64 strings accurately', () => {
    expect(getBase64DecodedByteLength('')).toBe(0);
    expect(getBase64DecodedByteLength(btoa('a'))).toBe(1); // 4 chars, ==
    expect(getBase64DecodedByteLength(btoa('ab'))).toBe(2); // 4 chars, =
    expect(getBase64DecodedByteLength(btoa('abc'))).toBe(3); // 4 chars, no padding
    expect(getBase64DecodedByteLength(pcm16ToBase64(new Int16Array(1600)))).toBe(3200);
    expect(getBase64DecodedByteLength(pcm16ToBase64(new Int16Array(2400)))).toBe(4800);
  });

  it('throws RangeError for non-positive, sub-0.5Hz, or non-finite WAV sampleRate', () => {
    const pcm = new Int16Array([10, 20]);
    expect(() => encodePcm16kToWav(pcm, 0.2)).toThrow(RangeError);
    expect(() => encodePcm16kToWav(pcm, 0.49)).toThrow(RangeError);
    expect(() => encodePcm16kToWav(pcm, 0)).toThrow(RangeError);
    expect(() => encodePcm16kToWav(pcm, -1)).toThrow(RangeError);
    expect(() => encodePcm16kToWav(pcm, Number.NaN)).toThrow(RangeError);
    expect(() => encodePcm16kToWav(pcm, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it('encodes raw Uint8Array via bytesToBase64 including empty and >8KB chunked inputs', () => {
    expect(bytesToBase64(new Uint8Array(0))).toBe('');
    const sample = new Uint8Array([72, 101, 108, 108, 111]);
    expect(bytesToBase64(sample)).toBe(btoa('Hello'));

    const large = new Uint8Array(20_000);
    for (let i = 0; i < large.length; i += 1) {
      large[i] = i & 0xff;
    }
    const b64 = bytesToBase64(large);
    expect(getBase64DecodedByteLength(b64)).toBe(large.length);
  });

  it('decodes RIFF/WAVE PCM16 bytes via decodeWavPcm16 and rejects malformed/short buffers', () => {
    const pcm = new Int16Array([-32768, -500, 0, 500, 32767]);
    const wav = encodePcm16kToWav(pcm, 16000);
    expect(decodeWavPcm16(wav)).toEqual(pcm);
    expect(decodeWavPcm16(new Uint8Array(20))).toEqual(new Int16Array(0));
    expect(decodeWavPcm16(new Uint8Array(64))).toEqual(new Int16Array(0));
  });
});
