/**
 * What writing sounds like, made from the way of the pen: the grain it runs over, as fast as it goes and as hard as it presses, and its
 * small knock on the table each time it comes down.
 *
 *   const x = scratch(w, { of: 'steel', from: 10, to: 22 });       // Float32Array at 48000; quiet: a pen is
 */
const NIBS = {
    // [Hz, how sharply, how much] of what rings; `up`: how much rougher against the lie of the nib; `grain` bumps to a mm; `knock` how hard it comes down.
    steel: { rings: [[1500, 1.2, 0.5], [3400, 2.4, 1], [6300, 2.2, 0.7]], up: 1.5, grain: 5, knock: 0.35 },
    pencil: { rings: [[620, 1, 0.9], [1700, 1.1, 1], [4200, 0.9, 0.35]], up: 0.9, grain: 3, knock: 0.8 },
};
const dice = (s) => { s = (s * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };

export function scratch(w, { of = 'steel', from = 0, to = w.seconds, rate = 48000, seed = 1 } = {}) {
    const k = NIBS[of]; if (!k) throw new Error(`scratch: no pen of '${of}': ${Object.keys(NIBS).join(', ')}`);
    const n = Math.max(0, Math.round((to - from) * rate)), out = new Float32Array(n), rnd = dice(seed * 13 + 7), bumps = Float32Array.from({ length: 4096 }, () => rnd()), at = (i) => clampI(i, w.x.length - 1), clampI = (i, m) => Math.max(0, Math.min(m, i));
    const bands = k.rings.map(([hz, q, g]) => { const f = 2 * Math.sin(Math.PI * Math.min(hz, rate / 6.5) / rate); return { f, d: 1 / q, g, a: 0, b: 0 }; }); let gone = 0, soft = 0, on = false; const table = [[185, 0.03, 1], [410, 0.018, 0.7], [1150, 0.007, 0.5]].map(([hz, s, g]) => ({ c: 2 * Math.cos(2 * Math.PI * hz / rate) * Math.exp(-1 / (s * rate)), d: -Math.exp(-2 / (s * rate)), g: g * Math.sin(2 * Math.PI * hz / rate), a: 0, b: 0 }));
    for (let i = 0; i < n; i++) {
        const t = (from + i / rate) / w.step, j = Math.floor(t), f = t - j, a = at(j), b = at(j + 1), dx = w.x[b] - w.x[a], dy = w.y[b] - w.y[a], fast = Math.hypot(dx, dy) / w.step, p = w.press[a] * (1 - f) + w.press[b] * f; let hit = 0;
        if (p > 0 && !on) { on = true; hit = k.knock * (0.5 + 0.5 * rnd()); } else if (p <= 0) on = false;
        gone += fast / rate * k.grain; const g0 = Math.floor(gone), u = gone - g0, bump = bumps[g0 & 4095] * (1 - u) + bumps[g0 + 1 & 4095] * u, rough = dy < 0 ? k.up : 1;
        const want = p > 0 ? (fast / 45) ** 1.25 * (0.35 + 0.9 * p) * (0.35 + 1.1 * bump * bump) * rough : 0; soft += (want - soft) * 0.012; const x = (rnd() * 2 - 1) * soft; let s = 0;
        for (const q of bands) { q.a += q.f * q.b; const h = x - q.a - q.d * q.b; q.b += q.f * h; s += q.b * q.g; }
        for (const q of table) { const y = q.c * q.a + q.d * q.b + hit * q.g; q.b = q.a; q.a = y; s += y * 0.5; }
        out[i] = s * 0.12;
    }
    return out;
}
