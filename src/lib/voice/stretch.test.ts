import { describe, expect, it } from "vitest";
import { TimeStretcher } from "./stretch";

const RATE = 24000;

function tone(seconds: number, hz: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  for (let i = 0; i < out.length; i++) out[i] = 0.5 * Math.sin((2 * Math.PI * hz * i) / RATE);
  return out;
}

function stretch(rate: number, input: Float32Array, piece = 960): Float32Array {
  const s = new TimeStretcher(rate, RATE);
  const parts: Float32Array[] = [];
  for (let i = 0; i < input.length; i += piece) parts.push(s.process(input.subarray(i, i + piece)));
  parts.push(s.flush());
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function zeroCrossingsPerSecond(x: Float32Array): number {
  let n = 0;
  for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 !== x[i] < 0) n++;
  return n / (x.length / RATE);
}

describe("time stretcher", () => {
  it("shortens audio by the speed factor when streamed in small pieces", () => {
    const out = stretch(1.25, tone(4, 220));
    expect(out.length / RATE).toBeGreaterThan(3.1);
    expect(out.length / RATE).toBeLessThan(3.3);
  });

  it("lengthens audio when slower", () => {
    const out = stretch(0.8, tone(2, 220));
    expect(out.length / RATE).toBeGreaterThan(2.4);
    expect(out.length / RATE).toBeLessThan(2.6);
  });

  it("keeps the pitch", () => {
    const input = tone(3, 220);
    const out = stretch(1.25, input);
    const middle = out.subarray(RATE * 0.5, RATE * 2);
    expect(zeroCrossingsPerSecond(middle)).toBeGreaterThan(zeroCrossingsPerSecond(input) * 0.95);
    expect(zeroCrossingsPerSecond(middle)).toBeLessThan(zeroCrossingsPerSecond(input) * 1.05);
  });

  it("stays within the input's loudness", () => {
    const out = stretch(1.5, tone(2, 300));
    expect(Math.max(...out.subarray(2000, out.length - 2000).map(Math.abs))).toBeLessThan(0.56);
  });
});
