// box.js — a wooden board, and what anything fastened to it sounds like: a comb, a clock, a knuckle, a lid that shuts.
//
//   import { board, WOODS } from '/lib/musicbox/box.js';
//   const b = board({ wide: 0.30, deep: 0.17, thick: 0.007, of: 'spruce', bed: 0.45 });
//   b.answer([0.1, 0.08])            // the pressure 1 m off, Pa, that follows 1 N for one sample, there
//   b.gives([0.1, 0.08], 440)        // how fast it moves for 1 N at 440 Hz, m/s: [real, imaginary]
//
// The board is held at its edges and bends more easily across its grain than along it. Every way it can bend (some hundreds) moves the
// air over all of its face, and those ways that cancel themselves are not heard: so it is weak in the bass, uneven, and wood.
import { fft } from '/lib/orchestra/fft.js';
import { RATE } from '/lib/sing/voice.js';

const TAU = 2 * Math.PI, RHO = 1.2, C = 343;
/** Stiffness along and across the grain (Pa), weight (kg/m3), what is lost in each swing. */
export const WOODS = {
    spruce: { along: 1.1e10, across: 0.8e9, rho: 430, loss: 0.02 }, walnut: { along: 1.1e10, across: 1.1e9, rho: 610, loss: 0.022 },
    maple: { along: 1.2e10, across: 1.4e9, rho: 700, loss: 0.018 }, oak: { along: 1.1e10, across: 1.6e9, rho: 700, loss: 0.025 }, pine: { along: 1.0e10, across: 0.6e9, rho: 500, loss: 0.025 },
};

/**
 * A board `wide` by `deep` by `thick` m, the grain along its width. `bed` kg of metal lies between it and what shakes it: a heavy bed keeps the
 * treble to itself. `joints` is what the glue, the felt and all that is screwed to it lose in each swing beside the wood: 0 a bare plank,
 * where one note shouts and the next is dumb. `from` is where it is heard from: [right, up, before] of its middle. `upTo` Hz.
 */
export function board({ wide = 0.3, deep = 0.17, thick = 0.007, of = 'spruce', bed = 0, joints = 0.12, from = [0, 0.5, 0.6], upTo = 16000 } = {}) {
    const w = typeof of === 'string' ? WOODS[of] : of; if (!w) throw new Error(`no wood '${of}': ${Object.keys(WOODS).join(', ')}`);
    const Dx = w.along * thick ** 3 / 11.5, Dy = w.across * thick ** 3 / 11.5, H = Math.sqrt(Dx * Dy) * 0.85, m2 = w.rho * thick, M = m2 * wide * deep / 4, l = Math.hypot(...from), nx = from[0] / l, ny = from[2] / l, ways = [];
    for (let i = 1; i < 400; i++) { let any = false; for (let j = 1; j < 400; j++) { const a = i * Math.PI / wide, b = j * Math.PI / deep, hz = Math.sqrt((Dx * a ** 4 + 2 * H * a * a * b * b + Dy * b ** 4) / m2) / TAU; if (hz > upTo) break; ways.push({ i, j, hz }); any = true; } if (!any) break; }
    const at = (q, [x, y]) => Math.sin(q.i * Math.PI * x / wide) * Math.sin(q.j * Math.PI * y / deep);
    const swing = (q, hz) => { const a = q.hz * q.hz - hz * hz, b = q.hz * q.hz * (w.loss + joints), k = 1 / (TAU * TAU * M * (a * a + b * b)); return [a * k, -b * k]; };
    const gives = (p, hz) => { let r = 0, s = 0; for (const q of ways) { const g = at(q, p) ** 2, [a, b] = swing(q, hz); r += g * a; s += g * b; } const o = TAU * hz; return [-o * s, o * r]; };
    // How a sine across the board is summed, with the lag each place of it has to the listener: the whole of its sound in that direction.
    const face = (n, long, lag) => {
        const a = n * Math.PI / long, g = (u) => { const z = u * long; return Math.abs(z) < 1e-6 ? [long, 0] : [Math.sin(z) / u, (1 - Math.cos(z)) / u]; }, [r1, i1] = g(lag + a), [r2, i2] = g(lag - a);
        return [(i1 - i2) / 2, -(r1 - r2) / 2];
    };
    /** The pressure 1 m off after 1 N for one sample at `p` ([right, back] m from its near left corner), as long as `long` samples (a power of two). `leaves` (hz) is what something round it lets through: shutIn. */
    function answer(p, { long = 8192, leaves = null } = {}) {
        if (p[0] <= 0 || p[0] >= wide || p[1] <= 0 || p[1] >= deep) throw new Error(`board: [${p}] is not on a board of ${wide} by ${deep} m`);
        const N = long * 2, re = new Float32Array(N), im = new Float32Array(N), part = ways.map((q) => at(q, p));
        for (let k = 2; k < N / 2; k++) {
            const hz = k * RATE / N; if (hz > upTo * 1.2) break; const o = TAU * hz, lx = o / C * nx, ly = o / C * ny, X = [], Y = []; let r = 0, s = 0, yr = 0, yi = 0;
            for (let n = 0; n < ways.length; n++) {
                const q = ways[n]; const [a, b] = swing(q, hz), g = part[n], X1 = X[q.i] ??= face(q.i, wide, lx), Y1 = Y[q.j] ??= face(q.j, deep, ly), fr = X1[0] * Y1[0] - X1[1] * Y1[1], fi = X1[0] * Y1[1] + X1[1] * Y1[0];
                yr += g * g * a; yi += g * g * b; r += g * (a * fr - b * fi); s += g * (a * fi + b * fr);
            }
            // The bed takes its share: what reaches the wood is Z / (Z + i o bed), Z the board's own.
            const gr = -o * yi, gi = o * yr, dr = 1 - o * bed * gi, di = o * bed * gr, d = dr * dr + di * di, tr = dr / d, ti = -di / d, up = -RHO * o * o / TAU * (leaves ? leaves(hz) : 1) * Math.min(1, (upTo * 1.2 - hz) / (upTo * 0.2)), ar = up * (r * tr - s * ti), ai = up * (r * ti + s * tr);
            re[k] = ar; im[k] = ai; re[N - k] = ar; im[N - k] = -ai;
        }
        fft(N)(im, re); const out = new Float32Array(long); for (let i = 0; i < long; i++) out[i] = re[i] / N * (i > long * 0.8 ? (long - i) / (long * 0.2) : 1);
        return out;
    }
    return { wide, deep, thick, bed, ways, gives, answer };
}

/** What a shut lid leaves of each tone: the sides still sing, the air inside is boxed. A factor. */
export const shutIn = (hz) => 10 ** (-(3 + 2.6 * Math.max(0, Math.log2(hz / 400)) - 5 * Math.exp(-((Math.log2(hz / 620) / 0.35) ** 2))) / 20);
