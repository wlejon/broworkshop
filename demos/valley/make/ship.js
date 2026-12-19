// ship.js — a vessel from its proportions, a rowing boat to a galleon, put
// together of the kit's own pieces (kit.js): strakes bent round its hull, a
// laid deck, a raised one aft with its wheel, masts with their yards, sails and
// rigging. Its bow is +z, and it lies in the water, or on the land, as deep as
// it should.
const KNOWN = ['at', 'yaw', 'long', 'wide', 'high', 'open', 'masts', 'tall', 'sails', 'sailTint', 'of', 'tint', 'band', 'guns', 'flag', 'lantern'];
const SAILS = ['set', 'furled', 'torn'];
/** Where the masts stand, -1 its stern to 1 its bow, and how high each is beside the highest. */
const MASTS = [[], [[0.08, 1]], [[0.36, 0.88], [-0.2, 1]], [[0.5, 0.86], [0, 1], [-0.74, 0.7]], [[0.6, 0.84], [0.2, 1], [-0.22, 0.95], [-0.78, 0.66]]];

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const steps = (n, from, to) => Array.from({ length: n + 1 }, (_, i) => from + (to - from) * i / n);

/** What was asked for, whole and checked. */
function wanted(o, want, say) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`ship: give its proportions in an object, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!KNOWN.includes(k)) throw new TypeError(`ship has no option ${k}; it has ${KNOWN.join(', ')}`);
    const n = (v, or, what, least, most) => want.number(v ?? or, `ship's ${what}`, least, most), at = o.at ?? [0, 0], long = n(o.long, 13, 'long', 2, 40), open = o.open ?? long < 6.5;
    const sails = o.sails ?? 'set', color = (v, what) => { if (v) want.light(v, `ship's ${what}`); return v ? { tint: v } : {}; };
    if (sails !== false && !SAILS.includes(sails)) throw new TypeError(`ship's sails must be ${SAILS.join(', ')} or false, not ${say(sails)}`);
    if (o.flag && o.flag !== 'skull') want.light(o.flag, "ship's flag");
    return {
        x: n(at[0], 0, 'at x'), z: n(at.at(-1), 0, 'at z'), yaw: n(o.yaw, 0, 'yaw', -100, 100), long, open, sails, flag: o.flag || null,
        wide: n(o.wide, open ? Math.max(1.1, 0.32 * long) : 0.29 * long, 'wide', 0.6, 14), high: n(o.high, open ? 0.35 : 0.085 * long, 'high', 0.2, 5),
        masts: Math.round(n(o.masts, open ? 0 : long < 9 ? 1 : long < 12 ? 2 : 3, 'masts', 0, 4)), tall: n(o.tall, 0.85 * long, 'tall', 1.5, 32), guns: open ? 0 : Math.round(n(o.guns, 0, 'guns', 0, 12)),
        of: want.of(o.of, 'ship', 'oak'), hull: color(o.tint, 'tint'), band: color(o.band, 'band'), sail: color(o.sailTint ?? [0.86, 0.82, 0.72], 'sailTint'), lantern: o.lantern ?? !open,
    };
}

/**
 * Make the ship `o` with `kit`, and name the places one can stand in it
 * (kit.spot). Returns { deck, rail, top }: the heights of its deck, of the rail
 * amidships and of its highest mast.
 */
export function ship(kit, o, want, say) {
    const S = wanted(o, want, say), { long: L, open, of } = S, B = S.wide / 2, c = Math.cos(S.yaw), s = Math.sin(S.yaw);
    const P = (x, y, z) => [S.x + x * c + z * s, y, S.z + z * c - x * s], place = (x, y, z) => ({ at: P(x, y, z), yaw: S.yaw });
    const draft = open ? 0.06 * L : 0.065 * L, line = Math.max(kit.water, kit.ground(S.x, S.z) + 0.25 * draft), floor = line + (open ? -0.3 * draft : S.high);
    const aft = !open && L > 8 ? Math.min(1.5, 0.085 * L) : 0, wall = open ? line + S.high - floor : Math.max(0.3, Math.min(0.75, 0.05 * L)), EDGE = -0.42;

    // Its lines: t goes from -1, the stern, to 1, the bow; v from 0, the keel, to 1, the rail.
    const broad = (t) => Math.max(0.02, B * (t > 0.1 ? (1 - ((t - 0.1) / 0.9) ** 2.3) ** 0.8 : 1 - 0.34 * Math.max(0, (-0.3 - t) / 0.7) ** 2));
    const sheer = (t) => floor + wall + 0.055 * L * Math.max(0, t) ** 2.2 + aft * smooth(-0.26, -0.5, t) + 0.03 * L * Math.min(0, t) ** 2;
    const keel = (t) => line - draft * (1 - 0.6 * smooth(0.7, 1, t) - 0.35 * smooth(-0.7, -1, t));
    const fore = (t, v) => L / 2 * 0.9 * t + 0.1 * L * v ** 1.3 * smooth(0.55, 1, t) - 0.035 * L * v * smooth(-0.8, -1, t);
    const side = (t, v) => {
        const b = broad(t) * (1 - 0.6 * smooth(0.3, 1, t) * (1 - v)), low = keel(t), tall = sheer(t) - low, a = Math.min(1, v / 0.5) * Math.PI / 2;
        return [v < 0.5 ? b * Math.sin(a) ** 0.75 : b * (1 - 0.14 * (v - 0.5) * smooth(0.5, 0, t)), low + tall * (v < 0.5 ? 0.45 * (1 - Math.cos(a)) : 0.45 + 1.1 * (v - 0.5)), fore(t, v)];
    };
    /** How far in from its middle the hull is at height y, and where that is along it. */
    const inside = (t, y) => { let v = 0.5; for (let k = 0; k < 24; k++) { const [, h] = side(t, v); v = Math.max(0.02, Math.min(1, v + (y - h) / (sheer(t) - keel(t)) * 0.8)); } const [x, , z] = side(t, v); return [Math.max(0.01, x - 0.02), z]; };

    const N = Math.max(5, Math.min(15, Math.round((B + S.high + draft + wall) / 0.24))), along = steps(30, -1, 1), hull = { of, ...S.hull };
    for (const g of [-1, 1]) for (let k = 0; k < N; k++) {
        const row = (v, out) => along.map((t) => { const [x, y, z] = side(t, v); return P(g * (x + out), y, z); });
        kit.sheet([row(k / N, 0.014), row((k + 1) / N, 0)], { thick: 0.045, smooth: false, ...hull, ...(k === Math.round(0.8 * N) && S.band.tint ? S.band : {}) });
    }
    const spine = [...steps(10, -1, 1).map((t) => P(0, keel(t), fore(t, 0))), ...steps(6, 0.15, 1).map((v) => { const [, y, z] = side(1, v); return P(0, y, z); })];
    kit.tube(spine, 0.035 + 0.005 * L, { of });
    kit.sheet(steps(12, 0.04, 1).map((v) => { const [x, y, z] = side(-1, v); return [P(-x, y, z), P(x, y, z)]; }), { thick: 0.06, smooth: false, ...hull });
    const cap = [...steps(14, 0.995, -1).map((t) => [1, t]), ...steps(14, -1, 0.995).map((t) => [-1, t])].map(([g, t]) => { const [x, y, z] = side(t, 1); return P(g * x, y, z); });
    kit.tube(cap, 0.03 + 0.0025 * L, { of });

    /** A deck of planks at height y, from t to t. */
    const deck = (y, from, to) => {
        const ts = steps(40, from, to), edge = ts.map((t) => inside(t, y)), wide = open ? 0.16 : 0.22;
        kit.sheet([edge.map(([x, z]) => P(-x, y - 0.035, z)), edge.map(([x, z]) => P(x, y - 0.035, z))], { thick: 0.03, smooth: false, of, tint: [0.2, 0.16, 0.12] });
        for (let x = wide / 2; x < B; x += wide) for (const g of [-1, 1]) {
            const room = edge.filter(([b]) => b > x + wide / 2);
            if (room.length > 2) { const a = room[0][1], b = room.at(-1)[1]; kit.box([wide - 0.01, 0.04, b - a], { ...place(g * x, y - 0.02, (a + b) / 2), of }); }
        }
    };
    const spot = (name, x, y, z, more) => kit.spot(name, P(x, y, z), { yaw: S.yaw, ...more });
    if (open) {
        deck(floor, -0.96, 0.9);
        // (Who sits in it, on a thwart, faces its bow.)
        for (const [name, t] of L > 3.2 ? [['stern', -0.72], ['middle', -0.1], ['bow', 0.45]] : [['stern', -0.6], ['bow', 0.15]]) {
            const up = Math.min(0.4, 0.75 * wall + 0.06), [x, z] = inside(t, floor + up);
            kit.box([2 * x, 0.045, 0.26], { ...place(0, floor + up, z), of });
            spot(name, 0, floor, z, { seat: up + 0.02 });
        }
        spot('deck', 0, floor, fore(0.15, 0.5));
    } else {
        const back = aft ? EDGE : -0.97, poop = floor + aft;
        deck(floor, back, 0.97);
        spot('deck', 0.35 * B, floor, fore(0.22, 0.5)); spot('bow', 0, floor, fore(0.72, 0.5));
        if (aft) {
            deck(poop, -0.97, EDGE);
            const [x, z] = inside(EDGE, floor + aft / 2), n = Math.max(3, Math.ceil(aft / 0.22)), way = 0.55 * B;
            kit.box([2 * x, aft, 0.07], { ...place(0, floor + aft / 2 - 0.04, z), ...hull });
            for (const h of [0.02, 0.5, 0.98]) kit.box([0.62 - 0.02, 0.05, 0.03], { ...place(-0.35 * B, floor + 0.05 + h * (aft - 0.25), z + 0.05), of: 'iron' });
            for (let i = 0; i < n; i++) { const h = aft * (n - i) / (n + 1); kit.box([0.7, h, 0.24], { ...place(way, floor + h / 2, z + 0.15 + 0.24 * i), of }); }
            // (A rail along its edge, open where the steps come up.)
            const end = way - 0.42, start = -x + 0.05;
            kit.beam(P(start, poop + 0.85, z), P(end, poop + 0.85, z), { wide: 0.09, thick: 0.07, of });
            for (const u of steps(Math.max(3, Math.round((end - start) / 0.4)), start, end)) kit.box([0.06, 0.85, 0.06], { ...place(u, poop + 0.42, z), of });
        }
        // The wheel, and whoever steers behind it.
        const z = fore(aft ? -0.54 : -0.7, 0.8), y = poop + 1.02, R = 0.4;
        kit.box([0.16, 0.95, 0.2], { ...place(0, poop + 0.47, z + 0.17), of });
        kit.tube(steps(15, 0, 2 * Math.PI * 15 / 16).map((a) => P(R * Math.sin(a), y + R * Math.cos(a), z)), 0.026, { closed: true, of });
        for (const a of steps(7, 0, 7 * Math.PI / 4)) kit.beam(P(0, y, z), P(1.32 * R * Math.sin(a), y + 1.32 * R * Math.cos(a), z), { wide: 0.034, round: true, of });
        kit.beam(P(0, y, z - 0.06), P(0, y, z + 0.2), { wide: 0.13, round: true, of: 'bronze' });
        spot('helm', 0, poop, z - 0.62);
        // Lit windows in the stern.
        if (aft) for (const g of [-1, 0, 1]) {
            const h = Math.min(0.55, 0.5 * aft), [x, yy, zz] = side(-1, 0.76), u = g * x * 0.55;
            kit.box([x * 0.36, h, 0.05], { ...place(u, yy, zz - 0.03), of: 'glow', tint: [1, 0.72, 0.4] });
            for (const [w, t, du, dv] of [[x * 0.42, 0.05, 0, h / 2], [x * 0.42, 0.05, 0, -h / 2], [0.05, h, x * 0.19, 0], [0.05, h, -x * 0.19, 0], [0.025, h, 0, 0]]) kit.box([w, t, 0.05], { ...place(u + du, yy + dv, zz - 0.06), of });
        }
        for (let k = 0; k < S.guns; k++) for (const g of [-1, 1]) {
            const t = S.guns > 1 ? -0.3 + 0.75 * k / (S.guns - 1) : 0.1, h = floor + 0.55 * wall, [x, zz] = inside(t, h);
            kit.box([0.1, 0.36, 0.42], { ...place(g * (x + 0.04), h, zz), of, tint: [0.1, 0.08, 0.07] });
            kit.beam(P(g * (x - 0.75), h, zz), P(g * (x + 0.42), h + 0.02, zz), { wide: 0.19, round: true, of: 'iron' });
            kit.box([0.6, Math.max(0.08, h - floor - 0.04), 0.3], { ...place(g * (x - 0.5), (h + floor) / 2 - 0.04, zz), of });
        }
        if (S.lantern) {
            const [, top, zz] = side(-1, 1);
            kit.beam(P(0, top - 0.3, zz), P(0, top + 1.0, zz), { wide: 0.08, yaw: S.yaw, of }); kit.beam(P(0, top + 0.98, zz + 0.1), P(0, top + 0.98, zz - 0.42), { wide: 0.06, of });
            kit.lantern({ on: 'hang', at: P(0, top + 0.95, zz - 0.34), size: 0.5, name: 'stern lantern' });
        }
    }

    const rope = { of: 'cloth', tint: [0.32, 0.27, 0.2] }, stand = MASTS[S.masts], tops = [];
    const [, prow, stem] = side(1, 1), sprit = stand.length && !open ? P(0, prow + 0.075 * L, stem + 0.17 * L) : null;
    if (sprit) { kit.tube([P(0, prow - 0.12, stem - 0.12 * L), sprit], [0.016 * L * 0.8, 0.03], { of }); }
    for (const [k, [t, share]] of stand.entries()) {
        const z = fore(t, 0.5), raised = aft && t < EDGE ? aft : 0, foot = floor + raised, high = S.tall * share, top = floor + high, r = 0.03 + 0.011 * high, highest = share === 1;
        tops.push(P(0, top, z));
        kit.tube([P(0, foot - 0.1, z), P(0, foot + 0.6 * (top - foot), z), P(0, top, z)], [r, r * 0.8, r * 0.4], { of });
        // Its sails hang from their yards before it, the wind behind them.
        const count = high > 7 ? 2 : 1, low = foot + (open ? 0.6 : 2.0), room = top - 0.1 * high - low, full = Math.min(2.7 * B, 0.8 * high) * (0.75 + 0.25 * share);
        let under = null;
        for (let j = 0; j < count; j++) {
            const h = room * (count === 1 ? 1 : j ? 0.42 : 0.54), y = count === 1 ? low + room : j ? low + room : low + h, w = full * (j ? 0.72 : 1), zz = z + r + 0.07, yard = 0.035 + 0.011 * w;
            kit.tube([P(-w * 0.54, y, zz), P(0, y, zz), P(w * 0.54, y, zz)], [yard * 0.5, yard, yard * 0.5], { of });
            const row = (v) => steps(8, -1, 1).map((u) => P(u * w / 2 * (1 + 0.07 * v), y - h * v * (1 - 0.05 * (1 - u * u)), zz + h * (0.05 * v + 0.2 * Math.sin(Math.PI * v ** 0.85 * 0.92)) * (1 - 0.75 * u * u)));
            if (S.sails === 'furled') kit.tube(steps(10, -0.5, 0.5).map((u) => P(u * w, y - yard - 0.05, zz)), steps(10, 0, 1).map((u) => (0.05 + 0.012 * w) * (0.75 + 0.35 * kit.chance()) * (u === 0 || u === 1 ? 0.6 : 1)), { of: 'cloth', ...S.sail });
            else if (S.sails) {
                kit.sheet(steps(7, 0, 1).map(row), { thick: 0.012, of: 'cloth', ...S.sail, ...(S.sails === 'torn' ? { torn: 0.35 + 0.25 * kit.chance() } : {}) });
                const ends = S.sails === 'set' ? [row(1)[0], row(1).at(-1)] : [];
                for (const [i, e] of ends.entries()) kit.tube([e, under?.[i] ?? (([x, yy, q]) => P((i * 2 - 1) * x, yy, q))(side(Math.max(-0.95, t - 0.06), 1))], 0.009, rope);
            }
            // (The upper sail's corners are made fast to the lower's yard.)
            if (!j) under = [P(-w * 0.5, y, zz), P(w * 0.5, y, zz)];
        }
        for (const g of [-1, 1]) {
            const head = P(0, floor + 0.86 * high, z), feet = [-0.02, -0.075, -0.13].map((d) => { const [x, y, q] = side(Math.max(-0.97, t + d), 1); return P(g * x, y, q); });
            for (const f of feet) kit.tube([f, head], 0.011, rope);
            if (!open) for (let h = 0.06; h < 0.7; h += 0.42 / high) { const at = (f) => f.map((v, i) => v + (head[i] - v) * h); kit.tube([at(feet[0]), at(feet[2])], 0.007, rope); }
        }
        if (highest && !open && high > 6) {
            const y = top - 0.085 * high;
            kit.turned([[0, 0], [0.3, 0], [0.42, 0.7], [0.39, 0.7], [0.28, 0.05], [0, 0.05]], { ...place(0, y, z), of });
            spot('lookout', 0, y + 0.05, z);
        }
        if (highest && S.flag) {
            const w = 0.09 * high + 0.25, h = 0.62 * w, skull = S.flag === 'skull';
            kit.part('flag', { at: P(0, top - 0.02, z) }, (k2) => {
                const at = (u, v) => { const x = 0.02 + u * w, y = -v * h, q = 0.07 * w * Math.sin(u * 7 + 0.6 * v) * u; return [x * c + q * s, y, q * c - x * s]; };
                k2.beam([0, -h - 0.1, 0], [0, 0.12, 0], { wide: 0.03, round: true, of });
                k2.sheet(steps(3, 0, 1).map((v) => steps(10, 0, 1).map((u) => at(u, v))), { thick: 0.012, of: 'cloth', tint: skull ? [0.06, 0.06, 0.07] : S.flag });
                if (skull) {
                    const white = { of: 'bone', yaw: S.yaw };
                    k2.ball([0.13 * h, 0.15 * h, 0.035], { at: at(0.5, 0.36), ...white }); k2.ball([0.085 * h, 0.06 * h, 0.035], { at: at(0.5, 0.52), ...white });
                    for (const [a, b] of [[0.6, 0.86], [0.86, 0.6]]) k2.beam(at(0.3, a), at(0.7, b), { wide: 0.05 * h, thick: 0.05, of: 'bone' });
                    for (const u of [0.47, 0.53]) k2.ball([0.035 * h, 0.04 * h, 0.042], { at: at(u, 0.36), of: 'cloth', tint: [0.04, 0.04, 0.05], yaw: S.yaw });
                }
            });
        }
        // (A stay to what is before it.)
        const ahead = k ? tops[k - 1] : sprit;
        if (ahead) kit.tube([P(0, floor + 0.93 * high, z), ahead], 0.012, rope);
        if (!k && sprit && S.sails === 'set') {
            const head = P(0, floor + 0.8 * high, z + r), tack = sprit.map((v, i) => v + (head[i] - v) * 0.06), clew = P(0.28 * B, prow + 0.35, z + 0.35 * (stem - z));
            kit.sheet(steps(6, 0, 1).map((v) => steps(4, 0, 1).map((u) => { const a = head.map((p, i) => p + (tack[i] - p) * v), b = head.map((p, i) => p + (clew[i] - p) * v), q = 0.35 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v); return a.map((p, i) => p + (b[i] - p) * u + q * [c, 0, -s][i]); })), { thick: 0.012, of: 'cloth', ...S.sail });
        }
    }
    return { deck: floor, rail: sheer(0), top: stand.length ? floor + S.tall : sheer(1) };
}
