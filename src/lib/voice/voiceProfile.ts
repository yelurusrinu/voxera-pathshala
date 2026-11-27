import { scoped } from "@/lib/profile";

export interface VoiceProfile {
  low: number;
  high: number;
  median: number;
  speechLevel: number;
  timbre: number[];
  timbreLimit: number;
}

export interface FrameFeatures {
  rms: number;
  f0: number | null;
  bands?: number[];
}

const MIN_F0 = 70;
const MAX_F0 = 400;
const VOICED_CORRELATION = 0.55;
const OCTAVE_TOLERANCE = 0.9;
const MIN_VOICED_FRAMES = 20;
const BAND_COUNT = 16;
const FFT_SIZE = 1024;
const TIMBRE_WINDOW = 5;
const TIMBRE_MIN_FRAMES = 3;
const TIMBRE_GAP_MS = 600;
// Measured on synthetic voices: own speech p90 distance 1.34, another male 1.44 median, a female 1.70 median.
const OWN_TIMBRE_QUANTILE = 0.85;
const KEY = "voxera:voice-profile";

export function analyzeFrame(pcm: Int16Array, rate = 16000): FrameFeatures {
  const n = pcm.length;
  if (n === 0) return { rms: 0, f0: null };
  const x = new Float32Array(n);
  let energy = 0;
  for (let i = 0; i < n; i++) {
    x[i] = pcm[i] / 0x8000;
    energy += x[i] * x[i];
  }
  const rms = Math.sqrt(energy / n);
  if (rms < 0.004) return { rms, f0: null };

  const minLag = Math.floor(rate / MAX_F0);
  const maxLag = Math.min(Math.floor(rate / MIN_F0), n - 1);
  const correlation = new Float32Array(maxLag + 1);
  let best = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    let a = 0;
    let b = 0;
    for (let i = 0; i + lag < n; i++) {
      sum += x[i] * x[i + lag];
      a += x[i] * x[i];
      b += x[i + lag] * x[i + lag];
    }
    correlation[lag] = sum / Math.sqrt(a * b || 1);
    best = Math.max(best, correlation[lag]);
  }
  if (best < VOICED_CORRELATION) return { rms, f0: null };
  const bands = n >= FFT_SIZE ? bandEnergies(x) : undefined;
  // Multiples of the true period correlate almost as well; taking the strongest peak read 220 Hz as 73 Hz.
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    const peak = correlation[lag] >= correlation[lag - 1] && correlation[lag] >= correlation[lag + 1];
    if (peak && correlation[lag] >= best * OCTAVE_TOLERANCE) return { rms, f0: rate / lag, bands };
  }
  return { rms, f0: null };
}

function bandEnergies(x: Float32Array): number[] {
  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
  for (let i = 1, j = 0; i < FFT_SIZE; i++) {
    let bit = FFT_SIZE >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= FFT_SIZE; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    for (let i = 0; i < FFT_SIZE; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(angle * k);
        const sn = Math.sin(angle * k);
        const a = i + k;
        const b = a + len / 2;
        const xr = re[b] * c - im[b] * sn;
        const xi = re[b] * sn + im[b] * c;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
    }
  }
  const binHz = 16000 / FFT_SIZE;
  const out: number[] = [];
  for (let band = 0; band < BAND_COUNT; band++) {
    const from = 100 * Math.pow(40, band / BAND_COUNT);
    const to = 100 * Math.pow(40, (band + 1) / BAND_COUNT);
    let energy = 1e-9;
    for (let k = Math.floor(from / binHz); k < Math.ceil(to / binHz); k++) energy += re[k] * re[k] + im[k] * im[k];
    out.push(Math.log(energy));
  }
  const mean = out.reduce((a, b) => a + b, 0) / BAND_COUNT;
  return out.map((v) => v - mean);
}

function average(vectors: number[][]): number[] {
  return vectors[0].map((_, i) => vectors.reduce((sum, v) => sum + v[i], 0) / vectors.length);
}

export function timbreDistance(a: number[], b: number[]): number {
  return Math.sqrt(a.reduce((sum, v, i) => sum + (v - b[i]) ** 2, 0) / a.length);
}

export class TimbreTracker {
  private recent: { bands: number[]; at: number }[] = [];

  push(bands: number[] | undefined, nowMs: number) {
    this.recent = this.recent.filter((r) => nowMs - r.at <= TIMBRE_GAP_MS);
    if (bands) {
      this.recent.push({ bands, at: nowMs });
      if (this.recent.length > TIMBRE_WINDOW) this.recent.shift();
    }
  }

  distanceTo(timbre: number[]): number | null {
    if (this.recent.length < TIMBRE_MIN_FRAMES) return null;
    return timbreDistance(average(this.recent.map((r) => r.bands)), timbre);
  }
}

function quantile(sorted: number[], q: number): number {
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))));
  return sorted[i];
}

export function buildProfile(frames: FrameFeatures[]): VoiceProfile | null {
  const voiced = frames.filter((f) => f.f0 !== null);
  if (voiced.length < MIN_VOICED_FRAMES) return null;
  const pitches = voiced.map((f) => f.f0!).sort((a, b) => a - b);
  const levels = voiced.map((f) => f.rms).sort((a, b) => a - b);
  const spectra = voiced.map((f) => f.bands).filter((b): b is number[] => Array.isArray(b));
  if (spectra.length < MIN_VOICED_FRAMES) return null;
  const timbre = average(spectra);
  const own: number[] = [];
  for (let i = TIMBRE_WINDOW - 1; i < spectra.length; i++) {
    own.push(timbreDistance(average(spectra.slice(i - TIMBRE_WINDOW + 1, i + 1)), timbre));
  }
  own.sort((a, b) => a - b);
  return {
    low: quantile(pitches, 0.1) * 0.85,
    high: quantile(pitches, 0.9) * 1.12,
    median: quantile(pitches, 0.5),
    speechLevel: quantile(levels, 0.5),
    timbre,
    timbreLimit: Math.max(0.6, quantile(own, OWN_TIMBRE_QUANTILE)),
  };
}

export function matchesProfile(profile: VoiceProfile, f0: number | null, timbre: number | null = null): boolean | null {
  if (f0 === null) return null;
  if (f0 < profile.low || f0 > profile.high) return false;
  if (timbre === null) return null;
  return timbre <= profile.timbreLimit;
}

export function loadProfile(): VoiceProfile | null {
  try {
    const raw = localStorage.getItem(scoped(KEY));
    if (!raw) return null;
    const p = JSON.parse(raw) as VoiceProfile;
    return p.low > 0 && p.high > p.low && Array.isArray(p.timbre) && p.timbre.length === BAND_COUNT ? p : null;
  } catch {
    return null;
  }
}

export function saveProfile(profile: VoiceProfile | null) {
  try {
    if (profile) localStorage.setItem(scoped(KEY), JSON.stringify(profile));
    else localStorage.removeItem(scoped(KEY));
  } catch {}
}
