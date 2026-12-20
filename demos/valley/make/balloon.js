// balloon.js — a hot air balloon from its proportions, put together of the
// kit's own pieces (kit.js): gores of cloth sewn into an envelope open at its
// foot, ropes, a burner with its flame and a woven basket, whose floor is at
// the thing's own foot.
const KNOWN = ['at', 'high', 'wide', 'tints', 'basket', 'lanterns'];
const GORES = 24;
const steps = (n, from, to) => Array.from({ length: n + 1 }, (_, i) => from + (to - from) * i / n);

/**
 * Make the balloon `o` with `kit`; its basket is a place to stand (kit.spot).
 * Returns { top, mouth: the height of the envelope's foot, rim: of the basket's }.
 */
export function balloon(kit, o, want, say) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`balloon: give its proportions in an object, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!KNOWN.includes(k)) throw new TypeError(`balloon has no option ${k}; it has ${KNOWN.join(', ')}`);
    const at = o.at ?? [0, 0, 0], X = want.number(at[0], "balloon's at x"), Z = want.number(at.at(-1), "balloon's at z"), Y = at.length === 3 ? want.number(at[1], "balloon's at y") : kit.ground(X, Z);
    const high = want.number(o.high ?? 12, "balloon's high", 4, 40), wide = want.number(o.wide ?? 0.62 * high, "balloon's wide", 2, 30), side = want.number(o.basket ?? Math.max(1.1, 0.115 * high), "balloon's basket", 0.6, 4) / 2;
    const tints = o.tints ?? [[0.75, 0.12, 0.1], [0.93, 0.88, 0.76]];
    if (!Array.isArray(tints) || !tints.length || tints.length > 12) throw new TypeError(`balloon's tints must be a list of 1 to 12 colours, [[r, g, b], ...], not ${say(tints)}`);
    for (const [i, t] of tints.entries()) want.light(t, `balloon's tint ${i}`);
    const rim = Y + 1.1, mouth = rim + Math.max(1.5, 0.16 * high), top = Y + high, R = wide / 2, neck = Math.max(0.6 * side, 0.2 * R), P = (r, a, y) => [X + r * Math.sin(a), y, Z + r * Math.cos(a)];

    // Round above, and drawn in to its mouth: v from its crown, 0, to its foot, 1.
    const cut = 0.56, crown = Math.min(R, 0.5 * (top - mouth)), line = (v) => {
        if (v < cut) { const a = v / cut * (Math.PI / 2 + 0.25); return [R * Math.sin(a), top - crown * (1 - Math.cos(a))]; }
        const [r, y] = [R * Math.cos(0.25), top - crown * (1 + Math.sin(0.25))], t = (v - cut) / (1 - cut);
        return [r + (neck - r) * (t * (0.72 + 0.28 * t)), y + (mouth - y) * t];
    };
    const each = 2 * Math.PI / GORES, rows = steps(18, 0.002, 1);
    for (let g = 0; g < GORES; g++) {
        const tint = tints[Math.floor(g * tints.length * Math.max(1, Math.round(GORES / tints.length / 3)) / GORES) % tints.length];
        // (Each swells a little between its seams.)
        kit.sheet(rows.map((v) => { const [r, y] = line(v); return steps(4, 0, 1).map((u) => P(r * (1 + 0.022 * Math.sin(Math.PI * u)), (g + u) * each, y)); }), { thick: 0.015, smooth: false, of: 'silk', tint });
    }
    const ring = (r, y, n = 16) => steps(n - 1, 0, 2 * Math.PI * (n - 1) / n).map((a) => P(r, a, y));
    kit.tube(ring(neck, mouth), 0.03, { closed: true, of: 'cloth', tint: [0.25, 0.2, 0.16] });
    kit.ball([0.12 * R, 0.04 * R, 0.12 * R], { at: [X, top, Z], of: 'cloth', tint: tints[0] });

    // The basket, woven round its corners.
    const weave = 0.056, square = (h, y) => [[-1, -0.7], [-1, 0.7], [-0.7, 1], [0.7, 1], [1, 0.7], [1, -0.7], [0.7, -1], [-0.7, -1]].map(([x, z]) => [X + x * h, y, Z + z * h]);
    for (let y = Y + 0.04, k = 0; y < rim - 0.04; y += weave, k++) kit.tube(square(side * (1 + (k % 2 ? 0.008 : -0.008)), y), 0.033, { closed: true, of: 'pine', tint: k % 2 ? [0.62, 0.44, 0.24] : [0.54, 0.37, 0.2] });
    kit.tube(square(side * 1.01, rim), 0.055, { closed: true, of: 'leather' });
    kit.box([2 * side - 0.04, 0.06, 2 * side - 0.04], { at: [X, Y + 0.05, Z], of: 'oak' });
    const frame = rim + 1.0, corners = [0.785, 2.356, 3.927, 5.498];
    for (const a of corners) {
        kit.beam(P(side * 1.2, a, rim - 0.1), P(side * 0.75, a, frame), { wide: 0.045, round: true, of: 'iron' });
        for (const d of [-0.39, 0.39]) kit.tube([P(side * 0.75, a, frame), P(neck, a + d, mouth)], 0.012, { of: 'cloth', tint: [0.3, 0.25, 0.18] });
        kit.ball([0.12, 0.2, 0.12], { at: P(side * 1.38, a + 0.5, rim - 0.4), of: 'cloth', tint: [0.6, 0.52, 0.36] });
        kit.tube([P(side * 1.38, a + 0.5, rim - 0.22), P(side * 1.16, a + 0.5, rim)], 0.01, { of: 'leather' });
    }
    kit.tube(ring(side * 0.75, frame, 12), 0.03, { closed: true, of: 'iron' });
    for (const a of corners.slice(0, 2)) kit.beam(P(side * 0.75, a, frame), P(-side * 0.75, a, frame), { wide: 0.04, of: 'iron' });
    kit.turned([[0.07, 0], [0.1, 0.02], [0.12, 0.2], [0.1, 0.2], [0.05, 0.04], [0, 0.04]], { at: [X, frame, Z], of: 'bronze' });
    kit.fire({ at: [X, frame + 0.14, Z], wide: 0.16, tall: Math.min(1.6, 0.6 + 0.5 * (mouth - frame)) });
    // Lanterns hung out from the basket's rim.
    const lit = Math.round(want.number(o.lanterns ?? 0, "balloon's lanterns", 0, 5));
    for (let i = 0; i < lit; i++) {
        const a = (i + 0.5) * 2 * Math.PI / lit, out = side * 1.3 + 0.2;
        kit.tube([P(side * 0.95, a, rim), P(side * 1.15, a, rim + 0.12), P(out, a, rim + 0.1)], 0.014, { of: 'iron' });
        kit.lantern({ on: 'hang', at: P(out - 0.01, a, rim + 0.09), size: 0.3, reach: 8 });
    }
    kit.spot('basket', [X, Y + 0.08, Z]);
    return { top, mouth, rim };
}
