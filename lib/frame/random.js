// lib/frame/random.js — random numbers that a seed gives again (sfc32): what
// samples, bootstraps, shuffles and clusterings start from.

export class Random {
    constructor(seed = 1) {
        const s = Math.floor(Math.abs(Number(seed) || 0));
        this.a = 0x9e3779b9 ^ (s >>> 0); this.b = 0x243f6a88 ^ Math.floor(s / 4294967296); this.c = 0xb7e15162; this.d = 1; this._spare = NaN;
        for (let i = 0; i < 15; i++) this.next();
    }
    /** 32 bits, as a whole number from 0. */
    next() {
        const t = (((this.a + this.b) | 0) + this.d) | 0;
        this.d = (this.d + 1) | 0; this.a = this.b ^ (this.b >>> 9); this.b = (this.c + (this.c << 3)) | 0;
        this.c = ((this.c << 21) | (this.c >>> 11)) + t | 0;
        return t >>> 0;
    }
    /** From 0 up to 1, with 53 bits. */
    uniform() { return ((this.next() >>> 5) * 67108864 + (this.next() >>> 6)) / 9007199254740992; }
    /** A whole number from 0 up to n. */
    int(n) { return Math.floor(this.uniform() * n); }
    /** A standard normal (Marsaglia's polar method). */
    normal() {
        if (this._spare === this._spare) { const s = this._spare; this._spare = NaN; return s; }
        let u, v, s;
        do { u = 2 * this.uniform() - 1; v = 2 * this.uniform() - 1; s = u * u + v * v; } while (s >= 1 || s === 0);
        const f = Math.sqrt((-2 * Math.log(s)) / s);
        this._spare = v * f;
        return u * f;
    }
    shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = this.int(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
}
