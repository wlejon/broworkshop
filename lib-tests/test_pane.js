// Rain on a pane: small drops stay, heavy ones run down, clear the glass and stop or leave; the end goes over into the beginning; and what is behind stands on its head in each.
import { check, done, near, test } from '/lib/kit/test.js';
import { FPS, KEEP, createPane, seeThrough } from '/lib/draw/pane.js';

const still = { wide: 400, high: 600, seconds: 20, rain: 0, over: 5 }, one = (r) => createPane({ ...still, falls: [{ at: 1, x: 200, y: 60, r }] }), list = (s) => Array.from({ length: s.length / KEEP }, (_, i) => Array.from(s.subarray(i * KEEP, (i + 1) * KEEP)));

test('a small drop stays where it fell, a heavy one runs', () => {
    const small = one(5), heavy = one(18); check(small.runs.length === 0); const d = list(small.at(3).drops).find((q) => q[2] > 4); near(d[0], 200, 0.5); near(d[1], 60, 0.5);
    check(heavy.runs.length >= 1); const r = heavy.runs[0]; near(r.at, 1, 0.1); check(r.end[1] > 160, `to ${r.end}`); check(r.path.every((p, i) => !i || p[1] >= r.path[i - 1][1]));
});

test('it gets lighter as it goes, leaves beads, and clears the glass behind it', () => {
    const p = one(18), r = p.runs[0], end = r.path.at(-1); check(end[2] < 18); const t = r.at + 1.2, now = p.at(t), up = list(now.drops).filter((d) => d[2] < 8 && d[1] < r.path[Math.min(r.path.length - 1, 24)][1]); check(up.length > 2, `${up.length} beads`);
    const cell = (x, y) => now.clear[Math.floor(y / 8) * p.GW + Math.floor(x / 8)], mid = r.path[8]; check(cell(mid[0], mid[1]) > 180); check(cell(60, 300) === 0);
});

test('two that touch are one, with the water of both', () => {
    const p = createPane({ ...still, grip: 40, falls: [{ at: 1, x: 200, y: 60, r: 6 },{ at: 2, x: 205, y: 60, r: 6 }] }); const great = (t) => list(p.at(t).drops).filter((d) => d[2] > 4), a = great(1.8), b = great(2.3); check(a.length === 1 && b.length === 1, `${a.length} ${b.length}`); near(b[0][2] ** 3 - a[0][2] ** 3, 6 ** 3, 12);
});

const P = { wide: 700, high: 500, seconds: 24, rain: 40, size: [1.8, 13], grip: 13, dries: 16, over: 10, seed: 3 };
test('the last picture goes on into the first', () => {
    // Water that was there and is nowhere near the next moment, or the other way about.
    const p = createPane(P), lost = (f) => { const a = list(p.at(f / FPS).drops), b = list(p.at((f + 1) / FPS).drops); let s = 0; for (const [u, v] of [[a, b], [b, a]]) for (const d of u) if (d[2] > 2.5 && !v.some((q) => Math.hypot(q[0] - d[0], q[1] - d[1]) < 32 && q[2] > d[2] * 0.5)) s += d[2] ** 2; return s; };
    const all = Array.from({ length: p.frames }, (_, f) => lost(f)), seam = all.pop(), own = all.slice(0, p.frames - 10 * FPS - 1), over = all.slice(p.frames - 10 * FPS); check(seam <= Math.max(...own), `${seam} at the seam, up to ${Math.max(...own)} elsewhere`); check(Math.max(...over) <= 2 * Math.max(...own), `${Math.max(...over)} going over`);
    check(p.changed.same > 100); const a = p.at(P.seconds - 1 / FPS), b = p.at(0); let most = 0; a.clear.forEach((v, i) => { most = Math.max(most, Math.abs(v - b.clear[i])); }); check(a.clear.filter((v, i) => Math.abs(v - b.clear[i]) > 40).length < a.clear.length * 0.02, `${most}`);
});

test('the same for the same seed, and round again', () => {
    const p = createPane(P), q = createPane(P); check(p.at(7).drops.join() === q.at(7).drops.join()); check(p.at(7).drops === p.at(7 + P.seconds).drops && p.at(-1).drops === p.at(P.seconds - 1).drops);
});

test('in a drop the street stands on its head', () => {
    const W = 200, H = 200, pic = (w, h, at) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(at(x / w, y / h), (y * w + x) * 4); return { width: w, height: h, data: d }; }, view = (u, v) => [u < 0.5 ? 250 : 0, 0, v < 0.5 ? 250 : 0, 255], pane = { wide: W, high: H, GW: 25, GH: 25 }, out = pic(W, H, () => [0, 0, 0, 255]), clear = new Uint8Array(625); clear.fill(255, 0, 300);
    seeThrough(out, { sharp: pic(50, 50, view), soft: pic(W, H, () => [10, 200, 10, 255]), dull: pic(W, H, () => [90, 90, 90, 255]), drops: Float32Array.of(100, 100, 30, 0, 0, 0, 0, 5), clear, pane, view: [200, 200] }); const at = (x, y) => Array.from(out.data.subarray((y * W + x) * 4, (y * W + x) * 4 + 3));
    check(at(5, 5)[1] === 200); check(at(5, 195)[0] === 90); check(at(114, 114)[0] > 180 && at(114, 114)[2] > 180, `${at(114, 114)}`); check(at(114, 86)[2] < 40 && at(86, 114)[0] < 40);
});

done('pane');
