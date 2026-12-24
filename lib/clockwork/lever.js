// lever.js — the lever escapement: a wheel that wants to run, let go a tooth at a time by what it keeps swinging.
//
//   import { lever } from '/lib/clockwork/lever.js';
//   const L = lever({ radius: 2.2 });
//   L.wheel, L.stones, L.fork      // outlines, each about its own arbor: the teeth, the two stones, and what holds them
//   L.rho, L.jewel                 // how far the balance's jewel is from its arbor, and the jewel's radius
//   const { balance, fork, wheel } = L.at(12.3);   // how far each is turned, radians, after so many beats
//
// The wheel's arbor is the origin, the fork's is [0, L.forkY], the balance's [0, L.balanceY]. All angles are
// clockwise, the way the wheel goes. The balance swings, crossing its middle at each whole beat (the way the fork does not go), and its jewel
// takes the fork along as it passes. The rest is found by touch: at every moment the wheel is as far on as
// its teeth and the stones let it be. So it is drawn back a hair as it is unlocked, pushes the stone aside
// along its slope (which is what keeps the balance going), falls free, and is caught by the other stone,
// all because of the shapes. Shapes that would not do it throw: a wheel that slips by, or that jams.
import { crosses } from './touch.js';
const RAD = Math.PI / 180, TAU = 2 * Math.PI, at = (r, a) => [r * Math.sin(a), r * Math.cos(a)];
/** Clockwise by `a`, then put at `y` up the middle. */
const turn = (line, a, y = 0) => { const c = Math.cos(a), s = Math.sin(a); return line.map(([u, v]) => [u * c + v * s, y + v * c - u * s]); };

/**
 * `teeth` and `radius` of the wheel; `swing` radians the balance goes each way; `bank` degrees the fork does;
 * `lock` degrees a stone holds a tooth by, `lift` that its slope is moved by, `draw` that its face leans;
 * `reach` from the fork's arbor to the balance's, in wheel radii; `takes` degrees each way that the balance has the fork.
 */
export function lever({ teeth = 15, radius: R = 1, swing = 3.9, bank = 6, lock = 2.3, lift = 5.3, draw = 13, wide = 0.1, reach = 1.7, takes = 27 } = {}) {
    const gap = TAU / teeth, span = 1.25 * gap, forkY = R / Math.cos(span), arm = R * Math.tan(span), b = bank * RAD, P = forkY;
    // A tooth leans the way it goes. Its corner is held by the stones, and behind that its end slopes up to a heel, which pushes last.
    const low = R * 0.77, TOOTH = [[low, -12], [R * 0.86, -9.6], [R * 1.034, -5], [R, 0], [R * 0.9, -2.6], [R * 0.82, -2.2], [low, 0.5]].map(([r, a]) => [r, a * RAD]);
    const tooth = (k, w) => TOOTH.map(([r, a]) => at(r, a + k * gap + w)), wheel = Array.from({ length: teeth }, (_, k) => tooth(k, 0)).flat();
    // The stones, one each side (s), as they are when they hold: seen from the fork's arbor, r away from it and c round from straight down.
    const round = (r) => Math.acos((P * P + r * r - R * R) / (2 * P * r));
    const stones = [-1, 1].map((s) => {
        const put = (r, c) => [s * r * Math.sin(c), -r * Math.cos(c)], r1 = arm + s * wide * R, c0 = round(arm) - lock * RAD, c1 = round(r1) - (lock + lift) * RAD, a = put(arm, c0), c = put(r1, c1);
        const lean = s * Math.tan(draw * RAD), out = [s * Math.cos(c0) + lean * s * Math.sin(c0), Math.sin(c0) - lean * Math.cos(c0)], l = Math.hypot(...out), deep = R * 0.36, back = (p) => [p[0] + out[0] / l * deep, p[1] + out[1] / l * deep];
        return turn([a, c, back(c), back(a)], -s * b);
    });
    // The jewel on the balance is in the fork's slot from one bank to the other: how far out it must be for that.
    const D = R * reach, T = takes * RAD, off = (psi, k) => Math.atan2(k * Math.sin(psi), 1 - k * Math.cos(psi)); let k = 0; for (let lo = 0.01, hi = 0.7, i = 0; i < 50; i++) { k = (lo + hi) / 2; if (off(T, k) < b) lo = k; else hi = k; }
    const forkOf = (psi) => (psi >= T ? b : psi <= -T ? -b : off(psi, k)), clear = (w, f) => { const s = stones.map((q) => turn(q, f, P)); for (let j = 0; j < teeth; j++) { const a = ((j * gap + w) % TAU + TAU) % TAU; if (a > 1.3 && a < TAU - 1.3) continue; const t = tooth(j, w); if (crosses(t, s[0]) || crosses(t, s[1])) return false; } return true; };
    // Two beats, there and back, a little of the swing at a time; after them it is as it was, a tooth on.
    const N = 700, far = T * 1.25, FINE = 0.02 * RAD, passes = [[], []]; let w = 0;
    const settle = (f, most) => { if (!clear(w, f)) { let n = 0; while (!clear(w, f)) { w -= FINE; if (++n > 200) throw new Error(`lever: it jams, the fork at ${(f / RAD).toFixed(1)} degrees; less lock, lift or width of stone`); } let step = FINE; for (let i = 0; i < 6; i++) { step /= 2; if (clear(w + step, f)) w += step; } return; } let gone = 0; while (gone < most) { if (!clear(w + FINE, f)) { let step = FINE; for (let i = 0; i < 6; i++) { step /= 2; if (clear(w + step, f)) w += step; } return; } w += FINE; gone += FINE; } };
    while (!clear(w, -b)) { w += FINE; if (w > gap) throw new Error('lever: no room for a tooth between the stones wherever the wheel is; less lock or width of stone'); }
    const free = w; settle(-b, gap); if (w - free > gap * 0.98) throw new Error('lever: the wheel runs through, no stone holds it; more lock'); const w0 = w;
    for (const p of [0, 1]) for (let i = 0; i <= N; i++) { const psi = (i / N * 2 - 1) * far * (p ? -1 : 1); settle(forkOf(psi), 2 * far / N * 0.9); passes[p].push(w - w0); }
    for (let i = 0; i < 400; i++) settle(-b, FINE * 5); if (Math.abs(w - w0 - gap) > 0.2 * RAD) throw new Error(`lever: a tooth is not let by at each two beats but ${((w - w0) / gap).toFixed(2)} of one; the stones do not hold it (more lock, or less lift)`);
    const read = (p, psi) => { const x = clamp((psi / far * (p ? -1 : 1) + 1) / 2, 0, 1) * N, i = Math.min(N - 1, Math.floor(x)); return passes[p][i] + (passes[p][i + 1] - passes[p][i]) * (x - i); };
    const place = (beats) => { const n = Math.round(beats), p = ((n % 2) + 2) % 2, psi = swing * Math.sin(Math.PI * beats); return { balance: -psi, fork: forkOf(psi), wheel: w0 + (n - p) / 2 * gap + read(p, psi) }; };
    const rho = k * D, mouth = Math.sqrt(D * D + rho * rho - 2 * D * rho * Math.cos(T));
    const slot = { from: D - rho - rho * 0.36, to: mouth - rho * 0.2, half: rho * 0.23 };
    return { R, teeth, gap, forkY: P, balanceY: P + D, arm, bank: b, takes: T, swing, wheel, low, stones, rho, jewel: rho * 0.19, slot, fork: forkOutline(R, stones, slot, rho, D), at: place, tooth, clear, passes, turn };
}

/** The fork, its arbor at the origin and the wheel below it: a hub, an arm to hold each stone, and the lever up to a slot with its horns. */
function forkOutline(R, stones, { from: f, to: m, half: h }, rho, D) {
    const u = R / 2.3, on = (p, r, t) => [p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t], out = (p, r, k) => { const d = [p[0] - r[0], p[1] - r[1]], l = Math.hypot(...d); return [p[0] + d[0] / l * k, p[1] + d[1] / l * k]; };
    const side = (s) => { const [a, c, cb, ab] = stones[s > 0 ? 1 : 0], outer = s > 0 ? [c, cb] : [a, ab], inner = s > 0 ? [a, ab] : [c, cb]; return { o0: out(on(...outer, 0.42), on(...inner, 0.42), 0.2 * u), o1: out(outer[1], inner[1], 0.2 * u), i0: out(on(...inner, 0.42), on(...outer, 0.42), 0.16 * u) }; };
    const bend = (p, r, flip) => { const o = [[p[0] + r * (flip ? 0.2 : -0.2), p[1] + r], [p[0], p[1] + r * 0.2]]; return flip ? o : o.reverse(); }, r = side(1), l = side(-1), horn = rho * 0.62, of = (list) => list.map(([x, y]) => [x * u, y * u]);
    const half = [[h, f], [h, m - 0.03 * u], [h + horn * 0.45, m - 0.02 * u], [h + horn, m + 0.05 * u], [h + horn * 1.18, m - 0.06 * u], [h + horn * 0.85, m - 0.42 * u], [h + 0.13 * u, m - 0.75 * u], [0.15 * u, D * 0.32], [0.24 * u, 0.5 * u]], left = half.map(([x, y]) => [-x, y]);
    return [...[...half].reverse(), ...left, ...of([[-0.42, 0.33]]), ...bend(l.o1, 0.12 * u, true), l.o0, l.i0, ...of([[-0.38, -0.32], [0, -0.42], [0.38, -0.32]]), r.i0, r.o0, ...bend(r.o1, 0.12 * u, false), ...of([[0.42, 0.33]])];
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
