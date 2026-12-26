/** Enough for speech. A 30-second recording is then under 1 MB. */
export const SAMPLE_RATE = 16_000;

const FRAME = SAMPLE_RATE / 20;
/** Loudness from 0 to 1. Quiet speech is well above this, and a quiet room is below it. */
const QUIET = 0.008;
/** Speech lasts. A click or a bump doesn't. */
const MIN_LOUD_FRAMES = 4;

/** Whether nobody spoke. Given silence, the models invent an order instead of saying so. */
export function isSilent(samples: Float32Array) {
  let loud = 0;
  for (let start = 0; start + FRAME <= samples.length; start += FRAME) {
    let sum = 0;
    for (let i = start; i < start + FRAME; i += 1) sum += samples[i] ** 2;
    if (Math.sqrt(sum / FRAME) >= QUIET) loud += 1;
  }
  return loud < MIN_LOUD_FRAMES;
}

/** A one-channel, 16-bit WAV file. Browsers record in different formats, and Gemini takes this one. */
export function toWav(samples: Float32Array, rate = SAMPLE_RATE): Blob {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const write = (at: number, text: string) =>
    [...text].forEach((letter, i) => view.setUint8(at + i, letter.charCodeAt(0)));
  write(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) =>
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sample)) * 0x7fff, true),
  );
  return new Blob([view.buffer as ArrayBuffer], { type: "audio/wav" });
}
