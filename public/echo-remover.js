/**
 * Takes the live's voices out of a shared screen's sound. Used on VR headsets, whose browser can't leave them out by itself.
 * It knows what each voice sounds like, learns how late and how loud that voice turns up in the shared sound, and subtracts it.
 * A frequency-domain Kalman filter: the movie counts as noise, so it keeps learning while the movie plays. Runs off the main thread.
 */
const N = 512, SIZE = 1024, BINS = N + 1;
/** How far back a voice is looked for, in blocks of N: about a third of a second. */
const PARTS = 32;
/** The shared sound waits this many samples, in case it turns up before the voices do. */
const WAIT = 1024;
/** Voices followed at once. The loudest ones win. */
const AT_ONCE = 3;

const COS = new Float32Array(N), SIN = new Float32Array(N), FLIP = new Uint16Array(SIZE);
for (let i = 0; i < N; i++) { COS[i] = Math.cos((2 * Math.PI * i) / SIZE); SIN[i] = Math.sin((2 * Math.PI * i) / SIZE); }
for (let i = 0; i < SIZE; i++) { let r = 0; for (let b = 0; b < 10; b++) if (i & (1 << b)) r |= 1 << (9 - b); FLIP[i] = r; }
/** In place. `way` is -1 there and 1 back, not scaled. */
function fft(re, im, way) {
  for (let i = 0; i < SIZE; i++) { const j = FLIP[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= SIZE; len <<= 1) {
    const half = len >> 1, step = SIZE / len;
    for (let at = 0; at < SIZE; at += len) for (let k = 0; k < half; k++) {
      const c = COS[k * step], s = way * SIN[k * step], a = at + k, b = a + half, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
}
const re = new Float32Array(SIZE), im = new Float32Array(SIZE), taps = new Float32Array(N), mid = new Float32Array(N);
/** Fills in the mirrored half and goes back to samples, which end up in `re`. */
function back() {
  for (let k = 1; k < N; k++) { re[SIZE - k] = re[k]; im[SIZE - k] = -im[k]; }
  im[0] = 0; im[N] = 0;
  fft(re, im, 1);
  for (let i = 0; i < SIZE; i++) re[i] /= SIZE;
}

const START = 0.1, KEEP = 0.9999;
class Voice {
  constructor() {
    this.last = new Float32Array(N); this.at = 0; this.power = 0; this.quiet = PARTS;
    this.xr = new Float32Array(PARTS * BINS); this.xi = new Float32Array(PARTS * BINS);
    this.wr = new Float32Array(PARTS * BINS); this.wi = new Float32Array(PARTS * BINS);
    this.unsure = new Float32Array(PARTS * BINS).fill(START); this.tidy = 0;
    // What it's sure of. The echo is one short, sharp path, so anything that doesn't stand out is the movie leaking in, and is left out.
    this.sr = new Float32Array(PARTS * BINS); this.si = new Float32Array(PARTS * BINS); this.sure = new Uint8Array(PARTS); this.hum = new Float32Array(PARTS); this.keep = new Uint8Array(N);
  }
  forget() { this.wr.fill(0); this.wi.fill(0); this.unsure.fill(START); this.sure.fill(0); this.hum.fill(0); }
  /** Each part may only be N samples long, so trim one per block. Then pick out what stands far above the usual level. */
  trim() {
    const p = this.tidy, w = p * BINS; this.tidy = (p + 1) % PARTS;
    for (let k = 0; k < BINS; k++) { re[k] = this.wr[w + k]; im[k] = this.wi[w + k]; }
    back();
    let power = 0;
    for (let i = 0; i < N; i++) { taps[i] = re[i]; power += re[i] * re[i]; }
    this.hum[p] = Math.sqrt(power / N);
    re.fill(0, N); im.fill(0);
    fft(re, im, -1);
    for (let k = 0; k < BINS; k++) { this.wr[w + k] = re[k]; this.wi[w + k] = im[k]; }
    const usual = Float32Array.from(this.hum).sort()[PARTS >> 1], line = Math.max(usual * 5, 0.004);
    let any = 0;
    this.keep.fill(0);
    for (let i = 0; i < N; i++) if (Math.abs(taps[i]) > line) { any = 1; this.keep.fill(1, Math.max(0, i - 12), Math.min(N, i + 13)); }
    this.sure[p] = any;
    if (!any) return;
    re.fill(0); im.fill(0);
    for (let i = 0; i < N; i++) if (this.keep[i]) re[i] = taps[i];
    fft(re, im, -1);
    for (let k = 0; k < BINS; k++) { this.sr[w + k] = re[k]; this.si[w + k] = im[k]; }
  }
  hear(block) {
    this.at = (this.at + PARTS - 1) % PARTS;
    let power = 0;
    for (let i = 0; i < N; i++) { re[i] = this.last[i]; re[N + i] = block[i]; this.last[i] = block[i]; power += block[i] * block[i]; }
    im.fill(0);
    this.power = Math.max(power / N, this.power * 0.9);
    this.quiet = power / N > 1e-8 ? 0 : this.quiet + 1;
    const row = this.at * BINS;
    if (this.quiet > 1) { this.xr.fill(0, row, row + BINS); this.xi.fill(0, row, row + BINS); return; }
    fft(re, im, -1);
    for (let k = 0; k < BINS; k++) { this.xr[row + k] = re[k]; this.xi[row + k] = im[k]; }
  }
}

class EchoCanceller {
  constructor(voices) {
    this.voices = Array.from({ length: voices }, () => new Voice());
    this.rest = new Float32Array(BINS).fill(1e-3); this.level = new Float32Array(BINS); this.er = new Float32Array(BINS); this.ei = new Float32Array(BINS);
    // Three ways to clean a block: do nothing, take out everything learned, or only what it's sure of. The quietest result over the last second is the best one, because a wrong guess adds sound.
    this.ways = [new Float32Array(N), new Float32Array(N), new Float32Array(N)]; this.left = new Float64Array(3); this.way = 0; this.bad = 0; this.rested = 0;
  }
  /** What the voices should sound like in there right now. */
  guess(now, sure, into) {
    re.fill(0); im.fill(0);
    let any = false;
    for (const v of now) for (let p = 0; p < PARTS; p++) {
      if (sure && !v.sure[p]) continue;
      any = true;
      const x = ((v.at + p) % PARTS) * BINS, w = p * BINS, wr = sure ? v.sr : v.wr, wi = sure ? v.si : v.wi;
      for (let k = 0; k < BINS; k++) { const a = v.xr[x + k], b = v.xi[x + k], c = wr[w + k], d = wi[w + k]; re[k] += a * c - b * d; im[k] += a * d + b * c; }
    }
    if (!any) { into.fill(0); return; }
    back();
    for (let i = 0; i < N; i++) into[i] = re[N + i];
  }
  learn(now, middle) {
    this.level.fill(0);
    for (const v of now) for (let p = 0; p < PARTS; p++) {
      const x = ((v.at + p) % PARTS) * BINS, w = p * BINS;
      for (let k = 0; k < BINS; k++) this.level[k] += v.unsure[w + k] * (v.xr[x + k] * v.xr[x + k] + v.xi[x + k] * v.xi[x + k]);
    }
    // What's left over is the movie, plus whatever isn't learned yet.
    re.fill(0); im.fill(0);
    for (let i = 0; i < N; i++) re[N + i] = middle[i] - this.ways[1][i];
    fft(re, im, -1);
    for (let k = 0; k < BINS; k++) { this.er[k] = re[k]; this.ei[k] = im[k]; const e = re[k] * re[k] + im[k] * im[k]; this.rest[k] = Math.max(e, 0.9 * this.rest[k] + 0.1 * e); }
    for (const v of now) {
      for (let p = 0; p < PARTS; p++) {
        const x = ((v.at + p) % PARTS) * BINS, w = p * BINS;
        for (let k = 0; k < BINS; k++) {
          const a = v.xr[x + k], b = v.xi[x + k], much = a * a + b * b, u = v.unsure[w + k], step = u / (0.5 * this.level[k] + this.rest[k] + 1e-9), e = this.er[k], f = this.ei[k];
          const c = v.wr[w + k] += step * (a * e + b * f), d = v.wi[w + k] += step * (a * f - b * e);
          v.unsure[w + k] = KEEP * (1 - 0.5 * step * much) * u + (1 - KEEP) * (c * c + d * d) + 1e-10;
        }
      }
      v.trim();
    }
  }
  /** `left` and `right` are one block of the shared sound, changed in place. `heard` is what each voice said in that block. */
  run(left, right, heard) {
    this.voices.forEach((v, i) => v.hear(heard[i]));
    const now = this.voices.filter((v) => v.quiet < PARTS).sort((a, b) => b.power - a.power).slice(0, AT_ONCE);
    if (!now.length) return;
    const middle = mid;
    for (let i = 0; i < N; i++) middle[i] = (left[i] + right[i]) / 2;
    this.guess(now, false, this.ways[1]); this.guess(now, true, this.ways[2]);
    for (let w = 0; w < 3; w++) { let e = 0; const y = this.ways[w]; for (let i = 0; i < N; i++) e += (middle[i] - y[i]) ** 2; this.left[w] = 0.99 * this.left[w] + 0.01 * e; }
    this.learn(now, middle);
    const was = this.ways[this.way];
    for (let w = 0; w < 3; w++) if (this.left[w] < this.left[this.way] * 0.98) this.way = w;
    const next = this.ways[this.way];
    // Slide from one way to the other, so changing over makes no click.
    for (let i = 0; i < N; i++) { const t = (i + 1) / N, y = was[i] * (1 - t) + next[i] * t; left[i] -= y; right[i] -= y; }
    // What it learned makes things louder, so the voices must turn up at another time now. Start over, but not again right away.
    this.rested++;
    this.bad = this.left[1] > this.left[0] * 1.25 + 1e-7 ? this.bad + 1 : 0;
    if (this.bad > 30 && this.rested > 300) { this.voices.forEach((v) => v.forget()); this.bad = 0; this.rested = 0; this.left.fill(0); this.way = 0; }
  }
}
globalThis.WcEchoCanceller = EchoCanceller;

if (typeof registerProcessor === "function") {
  registerProcessor("wc-echo-remover", class extends AudioWorkletProcessor {
    constructor(options) {
      super();
      this.voices = options.processorOptions.voices; this.on = true;
      this.cancel = new EchoCanceller(this.voices);
      this.heard = Array.from({ length: this.voices }, () => new Float32Array(N));
      this.inL = new Float32Array(N); this.inR = new Float32Array(N); this.at = 0;
      this.outL = new Float32Array(N); this.outR = new Float32Array(N);
      this.waitL = new Float32Array(WAIT); this.waitR = new Float32Array(WAIT); this.wait = 0;
      this.port.onmessage = (e) => { this.on = !!e.data.on; };
    }
    process([shared, heard], [out]) {
      const l = shared[0], r = shared[1] ?? shared[0], size = out[0].length;
      for (let i = 0; i < size; i++) {
        out[0][i] = this.outL[this.at]; if (out[1]) out[1][i] = this.outR[this.at];
        this.inL[this.at] = this.waitL[this.wait]; this.inR[this.at] = this.waitR[this.wait];
        this.waitL[this.wait] = l ? l[i] : 0; this.waitR[this.wait] = r ? r[i] : 0; this.wait = (this.wait + 1) % WAIT;
        for (let v = 0; v < this.voices; v++) this.heard[v][this.at] = heard[v] ? heard[v][i] : 0;
        if (++this.at < N) continue;
        this.at = 0;
        this.outL.set(this.inL); this.outR.set(this.inR);
        if (this.on) this.cancel.run(this.outL, this.outR, this.heard);
      }
      return true;
    }
  });
}
