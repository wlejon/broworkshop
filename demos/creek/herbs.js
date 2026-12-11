// herbs.js — what stands among the grass: bent in seed, rushes and ferns by
// the water, and the flowers of a mountain meadow, each kind in drifts of
// its own (lay.bk's k_herbs), stem by stem and petal by petal near by.
import { hook, Soup, unit, cross } from "/lib/nature/build.js";
import { layAbout } from "/app/around.js";
import { seasonal } from "/lib/nature/year.js";
import { random, pastEdge } from "/app/land.js";

const GREEN = [0.045, 0.07, 0.018], STRAW = [0.2, 0.15, 0.085], WHITE = [0.62, 0.62, 0.56], YELLOW = [0.56, 0.33, 0.012];
const tint = (c, k) => c.map((x) => x * k);
const turned = (a) => [Math.cos(a), 0, Math.sin(a)];
const plus = (p, d, k) => p.map((x, j) => x + d[j] * k);

/** A plant under construction: at `fine` 2 as it is, at 1 and 0 for farther off, in fewer and `stout` times broader parts. */
class Herb extends Soup {
    constructor(fine, stout) { super(); this.fine = fine; this.stout = stout; }
    /** The points of a stem from p along d, bending by `bend` over its length. */
    arc(p, d, len, bend, steps) {
        const line = [p];
        let way = unit(d);
        for (let k = 0; k < steps; k++) {
            line.push(plus(line[k], way, len / steps));
            way = unit(way.map((x, j) => x + bend[j] / steps));
        }
        return line;
    }
    /** A stem along `line`, r m thick at its foot. */
    stem(line, r, tone, to = 0.5) {
        const last = line.length - 1, thick = (k) => r * this.stout * (1 - (1 - to) * k / last), c = [...tone, 1];
        if (this.fine === 2) { this.tube(line, line.map((_, k) => thick(k)), 3, 1, () => c); return; }
        const side = unit(cross(unit(line[last].map((x, j) => x - line[0][j])), [0.3, 0.1, 0.95]));
        this.strip(line, () => side, (t) => r * this.stout * (1 - (1 - to) * t) * 1.3, () => tone);
    }
    /** A ribbon along `line`, half(t) m to each side, its tones tone(t); with `lobes`, cut into as many to each side (herb.bk). */
    strip(line, side, half, tone, lobes = 0) {
        const last = line.length - 1;
        for (let k = 0; k <= last; k++) {
            const t = k / last, d = unit(line[Math.min(last, k + 1)].map((x, j) => x - line[Math.max(0, k - 1)][j])), s = side(t), n0 = cross(s, d), n = n0[1] < 0 ? tint(n0, -1) : n0, c = [...tone(t), 1];
            // (uv: across it, -1..1, and along it in lobes, from 1.)
            const u = lobes && 1, along = lobes && 1 + t * lobes;
            const v = this.vertex(plus(line[k], s, -half(t)), n, c, -u, along);
            this.vertex(plus(line[k], s, half(t)), n, c, u, along);
            if (k) this.i.push(v - 2, v - 1, v, v, v - 1, v + 1);
        }
    }
    /** A leaf or a petal from p along d, broadest `at` of the way out. */
    blade(p, d, len, half, droop, tone, { steps = 3, at = 0.4, side = null, tip = tone, lobes = 0 } = {}) {
        const s = side ?? unit(cross(d, [0.02, 1, 0.03])), way = unit(d);
        const line = Array.from({ length: steps + 1 }, (_, k) => { const t = k / steps; return p.map((x, j) => x + way[j] * len * t - (j === 1 ? droop * len * t * t : 0)); });
        this.strip(line, () => s, (t) => half * Math.max(0.02, t < at ? 0.35 + 0.65 * t / at : 1 - ((t - at) / (1 - at)) ** 2), (t) => tone.map((x, j) => x + (tip[j] - x) * t), lobes);
    }
    /** A dome r m across, facing n. */
    boss(p, n, r, high, tone) {
        const a = unit(cross(n, [0.31, 0.2, 0.93])), b = cross(n, a), c = [...tone, 1], top = this.vertex(plus(p, n, high), n, c), sides = this.fine === 2 ? 9 : 5;
        const ring = Array.from({ length: sides }, (_, k) => { const t = k / sides * 6.283, d = a.map((x, j) => x * Math.cos(t) + b[j] * Math.sin(t)); return this.vertex(plus(p, d, r), unit(plus(n, d, 1)), c); });
        ring.forEach((v, k) => this.i.push(v, ring[(k + 1) % sides], top));
    }
    /** A petal from p out along d, its face to n: round at its end, hollowed along its middle, rising by `cup` and levelling. */
    petal(p, d, n, len, half, cup, tone) {
        const s = unit(cross(n, d)), ROWS = 7, COLS = 4, at = (t, u) => {
            const wide = half * (t < 0.62 ? 0.34 + 0.66 * Math.sin(t / 0.62 * 1.571) : Math.sqrt(Math.max(0, 1 - ((t - 0.62) / 0.4) ** 2.4)));
            const high = len * cup * (t - 0.42 * t * t) + half * 0.35 * u * u * (1 - 0.5 * t) - half * 0.12 * Math.cos(u * 9) * t;
            return p.map((x, j) => x + d[j] * len * t + s[j] * wide * u + n[j] * high);
        };
        let first = -1;
        for (let i = 0; i <= ROWS; i++) for (let k = 0; k <= COLS; k++) {
            const t = i / ROWS, u = k / COLS * 2 - 1, e = 0.01, along = at(Math.min(1, t + e), u).map((x, j) => x - at(Math.max(0, t - e), u)[j]), across = at(Math.min(t, 0.97), u + e).map((x, j) => x - at(Math.min(t, 0.97), u - e)[j]);
            // (Deeper toward its foot and in its folds.)
            const v = this.vertex(at(t, u), unit(cross(along, across)), [...tint(tone, (0.62 + 0.38 * Math.min(1, t * 2.2)) * (0.93 + 0.07 * Math.cos(u * 9))), 1]);
            if (first < 0) first = v;
            if (i && k) this.i.push(v - COLS - 2, v - COLS - 1, v - 1, v - 1, v - COLS - 1, v);
        }
    }
    /** A flower at p facing n: `count` petals `len` long, rising by `cup`. */
    flower(p, n, count, len, half, cup, tone, heart, heartR) {
        const a = unit(cross(n, [0.31, 0.2, 0.93])), b = cross(n, a);
        if (this.fine === 2) {
            const on = (t) => a.map((x, j) => x * Math.cos(t) + b[j] * Math.sin(t));
            // (None quite as its neighbours in length, lie and tone, and every other one under those beside it.)
            const own = (k, q) => Math.sin(k * 12.9 + q * 7.7 + p[0] * 900);
            for (let k = 0; k < count; k++) {
                const d = on(k / count * 6.283 + 0.2 + 0.25 * own(k, 1) / count), lie = cup + 0.1 * own(k, 2);
                this.petal(plus(plus(p, d, heartR * 0.45), n, k % 2 ? -0.0004 : 0.0003), d, n, len * (1 + 0.07 * own(k, 3)), half, lie, tint(tone, 0.94 + 0.08 * own(k, 4)));
            }
            // Its heart: for a broad one a dome of florets, for a small one a ring of stamens about it.
            this.boss(plus(p, n, 0.0008), n, heartR * 0.9, heartR * 0.45, tint(heart, 0.6));
            const broad = count > 8;
            for (let k = broad ? 46 : 20; k > 0; k--) {
                const r = broad ? heartR * 0.95 * Math.sqrt(k / 46) : heartR * (0.5 + 0.35 * (k % 3) / 2), d = on(k * 2.4), up = broad ? heartR * 0.48 * (1 - (r / heartR) ** 2) : 0.001, foot = plus(plus(p, d, r), n, up + 0.0006);
                if (broad) this.boss(foot, unit(plus(n, d, r / heartR)), 0.00062, 0.0009, tint(heart, 0.65 + 0.4 * r / heartR));
                else this.blade(foot, unit(plus(n, d, 0.5 + 0.4 * (k % 3))), 0.0032, 0.00042, 0, tint(tone, 0.62), { steps: 2, at: 0.85, tip: tint(tone, 0.9) });
            }
            return;
        }
        if (this.fine === 0) {   // a spot of its colour
            for (const s of [a, b]) this.strip([plus(p, cross(s, n), -len), plus(p, cross(s, n), len)], () => s, () => len * 0.62, () => tone);
            return;
        }
        for (let k = 0; k < count; k++) {
            const t = k / count * 6.283 + 0.2, d = unit(a.map((x, j) => x * Math.cos(t) + b[j] * Math.sin(t) + n[j] * cup)), s = unit(cross(n, d));
            this.blade(plus(p, d, heartR * 0.5), d, len, half, 0.12, tint(tone, 0.8), { steps: this.fine === 2 ? 3 : 1, at: 0.65, side: s, tip: tone });
        }
        this.boss(plus(p, n, 0.001), n, heartR, heartR * 0.55, heart);
    }
}

// Each kind grows one plant of itself into `h`.
const GROW = {
    // Bent in seed: hair-fine culms with an open panicle, gone to straw.
    bent(h, rnd) {
        for (let i = 0; i < 8; i++) {
            const a = rnd() * 6.283, d = turned(a), len = 0.36 + 0.26 * rnd(), line = h.arc(tint(turned(rnd() * 6.283), 0.03 * rnd()), [d[0] * 0.18, 1, d[2] * 0.18], len, [d[0] * 0.4, -0.1, d[2] * 0.4], h.fine ? 8 : 4);
            const tone = STRAW.map((x, j) => x * (0.75 + 0.5 * rnd()) * [1, 0.95, 0.9][j]), seed = [0.17 + 0.06 * rnd(), 0.115, 0.085];
            h.stem(line, 0.0007, tone, 0.35);
            // Whorls of hairs up its top third, each forking, a spikelet at every end.
            const last = line.length - 1, whorls = [4, 5, 6][h.fine], spread = 0.6 + 0.5 * rnd();
            for (let w = 0; w < whorls; w++) {
                const t = 0.64 + 0.36 * ((w + 0.25 * rnd()) / whorls) ** 0.8, f = t * last, j = Math.min(last - 1, Math.floor(f)), p = line[j].map((x, q) => x + (line[j + 1][q] - x) * (f - j));
                const hairs = h.fine ? Math.max(1, Math.round(3.6 - 2.8 * w / whorls)) : 1, turn = rnd() * 6.283;
                for (let k = 0; k < hairs; k++) {
                    const b = turn + k * 6.283 / hairs + 0.7 * rnd(), reach = (0.014 + 0.06 * (1 - t) / 0.36) * (0.65 + 0.6 * rnd());
                    const hair = h.arc(p, [Math.cos(b) * spread, 0.9, Math.sin(b) * spread], reach, [Math.cos(b) * 0.5, -0.35 - 0.4 * rnd(), Math.sin(b) * 0.5], 3), ends = [[hair[3], hair[2]]];
                    if (h.fine === 2) h.tube(hair, [0.00028, 0.00024, 0.0002, 0.00016], 3, 1, () => [...tone, 1]);
                    else if (h.fine === 1) h.strip(hair, () => unit([Math.sin(b), 0.2, -Math.cos(b)]), () => 0.00028 * h.stout, () => tone);
                    for (let m = h.fine === 2 ? 5 : 2 * h.fine; m > 0; m--) {
                        const from = hair[1 + (m & 1)], out = b + (rnd() - 0.5) * 2.6, to = plus(from, unit([Math.cos(out), 0.5 + 0.7 * rnd(), Math.sin(out)]), reach * (0.18 + 0.24 * rnd()) + 0.003);
                        if (h.fine === 2) h.tube([from, to], [0.0002, 0.00014], 3, 1, () => [...tone, 1]);
                        ends.push([to, from]);
                    }
                    for (const [end, from] of ends) h.blade(end, unit(end.map((x, q) => x - from[q])), 0.0034 * (h.fine === 2 ? 1 : h.stout), 0.00062 * h.stout ** 1.5, 0.25, seed, { steps: 2 });
                }
            }
        }
    },
    // A rush: a sheaf of round stems, each with its brown tassel below the tip.
    rush(h, rnd) {
        for (let i = 0; i < [18, 40, 85][h.fine]; i++) {
            const a = rnd() * 6.283, off = 0.07 * Math.sqrt(rnd()), d = turned(a), len = 0.3 + 0.32 * rnd(), lean = 0.1 + 0.35 * rnd();
            const line = h.arc(tint(d, off), [d[0] * lean, 1, d[2] * lean], len, [d[0] * 0.25, 0, d[2] * 0.25], [2, 3, 6][h.fine]), dead = rnd() < 0.14;
            h.stem(line, 0.0016, dead ? tint(STRAW, 0.7) : [0.024 + 0.014 * rnd(), 0.037 + 0.012 * rnd(), 0.015], 0.25);
            if (h.fine && !dead && rnd() < 0.5) {
                const p = line[Math.max(1, Math.round(0.78 * (line.length - 1)))], s = turned(rnd() * 6.283);
                for (let k = 0; k < (h.fine === 2 ? 7 : 2); k++) h.blade(p, [s[0] + rnd() - 0.5, 0.5 + rnd(), s[2] + rnd() - 0.5], 0.016 + 0.01 * rnd(), 0.0016 * h.stout, 0.2, [0.11, 0.062, 0.03], { steps: 1 });
            }
        }
    },
    daisy(h, rnd) {
        for (let i = 0; i < 4; i++) {
            const a = rnd() * 6.283, d = turned(a), line = h.arc(tint(d, 0.03), [d[0] * 0.3, 1, d[2] * 0.3], 0.2 + 0.16 * rnd(), [0, 0.3, 0], h.fine ? 6 : 2), top = line.at(-1);
            h.stem(line, 0.0011, GREEN, 0.7);
            h.flower(top, unit([1.3 * (rnd() - 0.5) + 0.25, 1, 1.3 * (rnd() - 0.5)]), 17, 0.0125 + 0.004 * rnd(), 0.0024, 0.3 * rnd() - 0.12, WHITE, YELLOW, 0.0065);
            for (let k = 0; h.fine && k < 4; k++) h.blade(line[k], [Math.cos(k * 2.4), 0.8, Math.sin(k * 2.4)], 0.035, 0.0035, 0.4, GREEN);
        }
        if (h.fine) for (let k = 0; k < 9; k++) h.blade([0, 0, 0], [Math.cos(k * 2.4), 0.55, Math.sin(k * 2.4)], 0.06, 0.007, 0.5, tint(GREEN, 0.8), { at: 0.75 });
    },
    buttercup(h, rnd) {
        for (let i = 0; i < 3; i++) {
            const d = turned(rnd() * 6.283), line = h.arc([0, 0, 0], [d[0] * 0.35, 1, d[2] * 0.35], 0.16 + 0.1 * rnd(), [0, 0.2, 0], h.fine ? 5 : 2);
            h.stem(line, 0.0009, GREEN, 0.7);
            for (let k = 0; k < 2; k++) {
                const e = turned(rnd() * 6.283), twig = h.arc(line.at(k ? -1 : -2), [e[0] * 0.5, 1, e[2] * 0.5], 0.05 + 0.05 * rnd(), [0, 0.4, 0], h.fine ? 3 : 1);
                h.stem(twig, 0.0006, GREEN, 0.8);
                h.flower(twig.at(-1), unit([0.5 * (rnd() - 0.5), 1, 0.5 * (rnd() - 0.5)]), 5, 0.0105, 0.0062, 0.95, tint(YELLOW, 0.85), [0.34, 0.3, 0.02], 0.0032);
            }
        }
        for (let k = 0; h.fine && k < 12; k++) {
            const s = Math.floor(k / 3) * 1.7, b = s + (k % 3 - 1) * 0.6, foot = [Math.cos(s) * 0.035, 0.035, Math.sin(s) * 0.035];
            if (k % 3 === 1) h.stem([[0, 0, 0], foot], 0.0006, GREEN);
            h.blade(foot, [Math.cos(b), 0.2, Math.sin(b)], 0.028, 0.006, 0.3, GREEN, { at: 0.7 });
        }
    },
    harebell(h, rnd) {
        const blue = [0.16, 0.15, 0.5];
        for (let i = 0; i < 4; i++) {
            const d = turned(rnd() * 6.283), line = h.arc([0, 0, 0], [d[0] * 0.3, 1, d[2] * 0.3], 0.18 + 0.1 * rnd(), [d[0] * 0.5, 0, d[2] * 0.5], h.fine ? 6 : 2);
            h.stem(line, 0.0005, tint(GREEN, 1.2), 0.7);
            for (let k = 0; k < 2; k++) {
                const e = turned(rnd() * 6.283), hang = h.arc(line.at(k ? -1 : -2), [e[0], 0.5, e[2]], 0.022, [0, -2.6, 0], h.fine === 2 ? 4 : 1), p = hang.at(-1), n = unit([e[0] * 0.5, -1, e[2] * 0.5]);
                if (h.fine === 2) h.stem(hang, 0.0003, GREEN, 1);
                if (!h.fine) { h.flower(p, n, 5, 0.01, 0.006, 0.5, blue, blue, 0.003); continue; }
                // Five lobes of one bell, flared at its mouth.
                const a = unit(cross(n, [0.31, 0.2, 0.93])), b = cross(n, a);
                for (let q = 0; q < 5; q++) {
                    const t = q / 5 * 6.283, o = a.map((x, j) => x * Math.cos(t) + b[j] * Math.sin(t)), s = cross(n, o), rim = (x, r) => plus(plus(p, n, x), o, r);
                    h.strip([p, rim(0.0035, 0.0052), rim(0.011, 0.0062), rim(0.0165, 0.0105)], () => s, (x) => [0.0012, 0.004, 0.0046, 0.0012][Math.round(x * 3)], (x) => tint(blue, 0.75 + 0.5 * x));
                }
            }
        }
    },
    // An umbel: spokes, each with a spray of white at the end of it.
    umbel(h, rnd) {
        for (let i = 0; i < 2; i++) {
            const d = turned(rnd() * 6.283), line = h.arc([0, 0, 0], [d[0] * 0.22, 1, d[2] * 0.22], 0.34 + 0.2 * rnd(), [0, 0.2, 0], h.fine ? 6 : 2), top = line.at(-1), spokes = h.fine ? 11 : 5;
            h.stem(line, 0.0017, [0.07, 0.085, 0.03], 0.5);
            for (let k = 0; k < spokes; k++) {
                const t = k * 2.4, out = Math.sqrt((k + 0.5) / spokes), o = [Math.cos(t) * out * 0.85, 1, Math.sin(t) * out * 0.85], end = plus(top, unit(o), 0.042);
                if (h.fine) h.strip([top, end], () => unit(cross(o, [0.1, 1, 0.2])), () => 0.0004 * h.stout, () => GREEN);
                if (!h.fine) { h.flower(end, [0, 1, 0], 4, 0.016, 0.01, 0, tint(WHITE, 0.85), WHITE, 0.003); continue; }
                const florets = h.fine === 2 ? 17 : 6;
                for (let q = 0; q < florets; q++) {
                    const u = q * 2.4, r = 0.0125 * Math.sqrt(q / florets), p = [end[0] + Math.cos(u) * r, end[1] + 0.005 - 22 * r * r, end[2] + Math.sin(u) * r], big = h.fine === 2 ? 0.0058 : 0.0115;
                    h.blade(plus(p, [Math.cos(u), 0, Math.sin(u)], -0.4 * big), [Math.cos(u), 0.1, Math.sin(u)], big, 0.42 * big, 0, tint(WHITE, 0.75 + 0.35 * rnd()), { steps: 2, at: 0.6 });
                }
            }
            // Leaves as cut as a fern's.
            for (let k = 0; h.fine && k < 4; k++) this.frond(h, line[k], turned(rnd() * 6.283), 0.12 - 0.015 * k, 6, 0.36, tint(GREEN, 0.9), 0.7);
        }
    },
    fern(h, rnd) {
        const n = [6, 9, 11][h.fine];
        for (let i = 0; i < n; i++) {
            const a = i * 2.4 + 0.5 * rnd(), old = rnd() < 0.12, tone = old ? [0.14, 0.075, 0.03] : [0.027 + 0.02 * rnd(), 0.046 + 0.016 * rnd(), 0.012];
            this.frond(h, tint(turned(a), 0.015), turned(a), 0.34 + 0.2 * rnd(), [7, 13, 20][h.fine], 0.3, tone, 1.5 - 0.5 * rnd());
        }
    },
    /** A frond `len` long toward `d`, rising by `rise` and arching over, with `pairs` of leaflets. */
    frond(h, p, d, len, pairs, wide, tone, rise) {
        const steps = h.fine ? 9 : 4, line = h.arc(p, [d[0], rise, d[2]], len, [d[0] * 0.5, -1.25 * rise, d[2] * 0.5], steps);
        h.stem(line, 0.0011, tint(tone, 0.8), 0.3);
        for (let k = 0; k < pairs; k++) {
            const t = 0.14 + 0.86 * k / pairs, f = t * steps, j = Math.min(steps - 1, Math.floor(f)), q = line[j].map((x, m) => x + (line[j + 1][m] - x) * (f - j)), on = unit(line[j + 1].map((x, m) => x - line[j][m]));
            const reach = len * wide * Math.min(1, 0.45 + 1.8 * (t - 0.14)) * (1 - t ** 2.2) + 0.004, across = unit(cross(on, [0, 1, 0]));
            for (const s of [-1, 1]) {
                // (None quite as its neighbours in lie, droop and colour.)
                const own = (a) => Math.sin(k * 12.9 + s * 4.1 + a * 7.7 + d[0] * 50);
                const o = unit(across.map((x, m) => x * s + on[m] * (0.32 + 0.1 * own(0)) + (m === 1 ? 0.12 * own(1) : 0))), shade = tint(tone, 0.9 + 0.18 * own(2));
                h.blade(q, o, reach * (0.94 + 0.08 * own(3)), (h.fine ? 0.5 : 0.42) * len * 0.86 / pairs, 0.28 + 0.14 * own(4), shade, {
                    steps: h.fine === 2 ? 4 : 1, at: 0.2, side: unit(on.map((x, m) => x - o[m] * 0.3)), tip: tint(shade, 1.2), lobes: h.fine && Math.max(3, Math.round(reach / 0.009)),
                });
            }
        }
    },
};

// The kinds: how many a square metre where they stand thickest, how broad
// their drifts are (m) and how much of the ground those cover (0..1), how far
// from the water they grow (m), and to what distance they are drawn; and in
// spring, summer, autumn and winter how tall they stand and how many there are.
const KINDS = {
    bent: { thick: 7, drift: 7, cover: 0.55, within: 60, reach: 46, tall: [0.45, 1, 1, 0.75], many: [0.5, 1, 0.9, 0.45] },
    rush: { thick: 1.6, drift: 5, cover: 0.3, within: 7, reach: 80, tall: [0.8, 1, 1, 0.9], many: [1, 1, 1, 0.9] },
    daisy: { thick: 4, drift: 5, cover: 0.15, within: 40, reach: 44, tall: [0.85, 1, 0.9, 0], many: [0.8, 1, 0.5, 0] },
    buttercup: { thick: 6, drift: 4, cover: 0.26, within: 16, reach: 40, tall: [0.7, 1, 0.9, 0], many: [0.6, 1, 0.3, 0] },
    harebell: { thick: 5, drift: 3, cover: 0.2, within: 50, reach: 26, tall: [0, 1, 1, 0], many: [0, 1, 0.6, 0] },
    umbel: { thick: 1.3, drift: 8, cover: 0.24, within: 30, reach: 60, tall: [0.4, 1, 1, 0.85], many: [0.8, 1, 0.8, 0.35] },
    fern: { thick: 1.5, drift: 4, cover: 0.2, within: 9, reach: 80, tall: [0.6, 1, 1, 0.55], many: [0.9, 1, 1, 0.6] },
};

// Those with lobed leaves, cut out of their blades by the hook.
const CUT = new Set(['umbel', 'fern']);

/** The herbs; what follows the eye is added to `about`, functions of where it is. */
export async function createHerbs(scene, about) {
    const nodes = [];
    for (const [s, [name, { thick, drift, cover, within, reach, tall, many }]] of Object.entries(KINDS).entries()) {
        const lods = [[2, 1, 0, 3], [1, 1.7, 3, 11], [0, 3.4, 11, reach]].map(([fine, stout, from, to]) => {
            const h = new Herb(fine, stout);
            GROW[name](h, random(300 + s));
            return { mesh: h.mesh(), minDistance: from, maxDistance: to, fade: 0.2, castsShadow: fine === 1 };
        });
        const node = scene.createInstancedMesh({ name, mesh: lods[0].mesh, capacity: 1, lods, doubleSided: true, castsShadow: true, ...(CUT.has(name) && { alphaCutoff: 0.5, alphaToCoverage: true }) });
        node.cullMargin = 0.12;
        await hook(node, 'herb', { grow: [1, 1] });
        node.yearly = ({ at }) => ({ grow: [seasonal(tall, at), seasonal(many, at)] });
        node.hookStill = true;
        nodes.push(node);
        const cell = reach > 50 ? 8 : 5;
        about.push(layAbout(node, {
            kernel: 'k_herbs', cell, per: Math.round(thick * cell * cell), reach,
            settings: { seed: 700 + s, drift, cover, within }, wants: (x, z, side) => { const e = pastEdge(x + side / 2, z + side / 2); return e > -side && e < within + side; },
        }));
    }
    return nodes;
}
