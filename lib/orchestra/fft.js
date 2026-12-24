// fft.js — the Fourier transform of `n` complex numbers (a power of two), in place.
//
//   const f = fft(4096);  f(re, im);  f(im, re);     // there, and back again (times n)
export function fft(n) {
    if (n < 2 || n & (n - 1)) throw new Error(`fft(${n}): the length must be a power of two`);
    const cs = new Float64Array(n / 2), sn = new Float64Array(n / 2), turn = new Uint32Array(n), bits = Math.log2(n);
    for (let i = 0; i < n / 2; i++) { cs[i] = Math.cos(2 * Math.PI * i / n); sn[i] = -Math.sin(2 * Math.PI * i / n); }
    for (let i = 0; i < n; i++) turn[i] = (turn[i >> 1] >> 1) | ((i & 1) << (bits - 1));
    return (re, im) => {
        swap(re, im, turn, n); first(re, im, n);
        for (let half = 2; half < n; half *= 2) for (let from = 0; from < n; from += 2 * half) wing(re, im, from, half, cs, sn, n / 2 / half);
    };
}
function swap(re, im, turn, n) { for (let i = 0; i < n; i++) { const j = turn[i]; if (j > i) { const a = re[i], b = im[i]; re[i] = re[j]; im[i] = im[j]; re[j] = a; im[j] = b; } } }
function first(re, im, n) { for (let i = 0; i < n; i += 2) { const a = re[i + 1], b = im[i + 1]; re[i + 1] = re[i] - a; im[i + 1] = im[i] - b; re[i] += a; im[i] += b; } }
function wing(re, im, from, half, cs, sn, step) {
    for (let i = from, j = from + half, k = 0; k < half; i++, j++, k++) { const c = cs[k * step], s = sn[k * step], a = re[j] * c - im[j] * s, b = re[j] * s + im[j] * c; re[j] = re[i] - a; im[j] = im[i] - b; re[i] += a; im[i] += b; }
}
