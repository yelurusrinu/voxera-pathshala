const FRAME_SECONDS = 0.04;

export class TimeStretcher {
  private readonly n: number;
  private readonly hop: number;
  private readonly tol: number;
  private readonly window: Float32Array;
  private buf = new Float32Array(0);
  private nominal = 0;
  private prev = -1;
  private tail: Float32Array;

  constructor(
    readonly rate: number,
    sampleRate: number,
  ) {
    this.n = 2 * Math.round((FRAME_SECONDS * sampleRate) / 2);
    this.hop = this.n / 2;
    this.tol = Math.round(this.n / 4);
    this.window = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) this.window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / this.n);
    this.tail = new Float32Array(this.hop);
  }

  process(input: Float32Array): Float32Array {
    const joined = new Float32Array(this.buf.length + input.length);
    joined.set(this.buf);
    joined.set(input, this.buf.length);
    this.buf = joined;

    const out: Float32Array[] = [];
    const ha = this.hop * this.rate;
    while (Math.round(this.nominal) + this.tol + this.n <= this.buf.length) {
      const base = Math.round(this.nominal);
      let start = base;
      if (this.prev >= 0) {
        const target = this.prev + this.hop;
        let best = -Infinity;
        for (let d = -this.tol; d <= this.tol; d += 2) {
          const s = base + d;
          if (s < 0 || target + this.n > this.buf.length) continue;
          let c = 0;
          for (let i = 0; i < this.hop; i += 2) c += this.buf[s + i] * this.buf[target + i];
          if (c > best) {
            best = c;
            start = s;
          }
        }
      }
      start = Math.max(0, start);
      const chunk = new Float32Array(this.hop);
      for (let i = 0; i < this.hop; i++) chunk[i] = this.tail[i] + this.buf[start + i] * this.window[i];
      for (let i = 0; i < this.hop; i++) this.tail[i] = this.buf[start + this.hop + i] * this.window[this.hop + i];
      out.push(chunk);
      this.prev = start;
      this.nominal += ha;
    }

    const keep = Math.max(0, Math.min(this.prev >= 0 ? this.prev + this.hop : 0, Math.round(this.nominal) - this.tol));
    if (keep > 0) {
      this.buf = this.buf.slice(keep);
      this.nominal -= keep;
      if (this.prev >= 0) this.prev -= keep;
    }
    return concat(out);
  }

  flush(): Float32Array {
    const from = this.prev >= 0 ? this.prev + this.n : Math.round(this.nominal);
    const rest = this.buf.slice(Math.min(this.buf.length, Math.max(0, from)));
    const out = concat(this.prev >= 0 ? [this.tail, rest] : [rest]);
    this.reset();
    return out;
  }

  reset() {
    this.buf = new Float32Array(0);
    this.nominal = 0;
    this.prev = -1;
    this.tail = new Float32Array(this.hop);
  }
}

function concat(parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
