import { describe, expect, it } from "vitest";
import { isSilent, SAMPLE_RATE, toWav } from "@/web/recording";

/** A tone of this loudness, for this part of a two-second recording. */
const sound = (level: number, seconds = 1) =>
  Float32Array.from({ length: SAMPLE_RATE * 2 }, (_, i) =>
    i < SAMPLE_RATE * seconds ? level * Math.sin(i / 5) : 0,
  );

describe("isSilent", () => {
  it.each([
    ["nothing", sound(0), true],
    ["a quiet room", sound(0.004), true],
    ["a click", sound(0.9, 0.05), true],
    ["an empty recording", new Float32Array(), true],
    ["quiet speech", sound(0.03), false],
    ["a short yes", sound(0.2, 0.3), false],
  ])("judges %s", (_, samples, silent) => expect(isSilent(samples)).toBe(silent));
});

describe("toWav", () => {
  it("writes a one-channel 16-bit file and clips what is too loud", async () => {
    const file = toWav(Float32Array.from([0, 1, -1, 5]));
    expect(file.type).toBe("audio/wav");
    const view = new DataView(await file.arrayBuffer());
    expect(view.byteLength).toBe(52);
    expect([view.getUint16(22, true), view.getUint32(24, true)]).toEqual([1, SAMPLE_RATE]);
    expect([44, 46, 48, 50].map((at) => view.getInt16(at, true))).toEqual([
      0, 32767, -32767, 32767,
    ]);
  });
});
