// parts.js — what machines are put together of: wheels that turn as a thing
// goes, seats with a place to sit on, hulls drawn over their sections, wings and
// propellers. Each is made of the kit's own pieces (kit.js).

/** `o`, what the maker `what` was given, checked for what it does not have. */
export function known(o, what, all, say) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`${what}: give its options in an object, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!all.includes(k)) throw new TypeError(`${what} has no option ${k}; it has ${all.join(', ')}`);
    return o;
}
const LAID = Math.PI / 2;
/** What a wheel can be: one with a car's tyre, one with wires in it, one of iron for rails. */
export const WHEELS = ['tyre', 'wire', 'iron'];

/** A wheel with its tyre, its axle along x and its middle at `at`: the part `name`, by which it is known for a wheel. */
export function wheel(kit, o, want, say, { inside, taken, born }) {
    known(o, 'wheel', ['at', 'r', 'broad', 'spokes', 'tint', 'of', 'name', 'kind', 'pin'], say);
    const kind = o.kind ?? 'tyre';
    if (!WHEELS.includes(kind)) throw new TypeError(`wheel's kind must be one of ${WHEELS.join(', ')}, not ${say(kind)}`);
    if (inside) throw new Error(`a wheel is a part of its own, and is not made inside a part (${inside})`);
    const r = want.number(o.r ?? 0.33, "wheel's r", 0.04, 4), b = want.number(o.broad ?? 0.6 * r, "wheel's broad", 0.01, 3), n = want.number(o.spokes ?? 5, "wheel's spokes", 0, 24), at = want.at(o.at ?? [0, r, 0], "wheel's at");
    let name = o.name;
    for (let i = 1; !name; i++) if (!taken(`wheel ${i}`)) name = `wheel ${i}`;
    if (!/^wheel/.test(name)) throw new TypeError(`wheel: its name begins with wheel, not ${say(name)}`);
    const rim = { of: o.of ?? 'steel', ...(o.tint ? { tint: o.tint } : {}) }, h = b / 2, q = 0.68 * r;
    const side = Math.sign(at[0]) || 1, spin = (a, d, x = 0) => [x, d * Math.cos(a), d * Math.sin(a)];
    kit.part(name, { at }, (k) => {
        if (kind === 'wire') {
            // A tyre round a narrow rim, and wires that cross from its hub, from one side and the other.
            const t = h, hub = Math.max(0.018, 0.07 * r), many = r > 0.2 ? 32 : 20;
            k.tube(Array.from({ length: 40 }, (_, i) => spin(2 * Math.PI * i / 40, r - t)), t, { closed: true, of: 'rubber' });
            k.turned([[r - 2.05 * t - 0.012, -0.55 * t - 0.004], [r - 1.6 * t, -0.8 * t - 0.003], [r - 2.1 * t, 0], [r - 1.6 * t, 0.8 * t + 0.003], [r - 2.05 * t - 0.012, 0.55 * t + 0.004]], { roll: LAID, ...rim });
            for (let i = 0; i < many; i++) { const a = 2 * Math.PI * i / many, s = i % 2 ? 1 : -1, d = (i % 4 < 2 ? 1 : -1) * 0.75; k.tube([spin(a + d, hub, s * (0.6 * t + 0.02)), spin(a, r - 2 * t - 0.004, s * 0.2 * t)], 0.0016 + 0.002 * t / 0.06, rim); }
            k.turned([[0, -0.6 * t - 0.028], [hub, -0.6 * t - 0.028], [hub, -0.6 * t - 0.014], [0.6 * hub, -0.5 * t], [0.6 * hub, 0.5 * t], [hub, 0.6 * t + 0.014], [hub, 0.6 * t + 0.028], [0, 0.6 * t + 0.028]], { roll: LAID, ...rim });
            return;
        }
        if (kind === 'iron') {
            // A locomotive's: its tread with the flange inside it, spokes, a weight; and the pin its rods are on.
            const t = 0.1 * r + 0.008, paint = { of: 'enamel', tint: o.tint ?? [0.5, 0.07, 0.05] }, face = (d) => -side * d;
            k.turned([[r - t, face(-h)], [r, face(-h)], [r, face(0.45 * h)], [r + 0.028, face(0.6 * h)], [r + 0.024, face(h)], [r - t, face(h)], [r - t, face(-h)]], { roll: LAID, of: 'steel' });
            k.turned([[r - 2 * t, -0.8 * h], [r - 0.95 * t, -0.8 * h], [r - 0.95 * t, 0.8 * h], [r - 2 * t, 0.8 * h], [r - 2 * t, -0.8 * h]], { roll: LAID, ...paint });
            for (let i = 0; i < n; i++) { const a = 2 * Math.PI * (i + 0.5) / n; k.beam(spin(a, 0.12 * r), spin(a, r - 1.5 * t), { wide: 0.07 * r, thick: h, ...paint }); }
            k.turned([[0, -1.15 * h], [0.19 * r, -1.15 * h], [0.19 * r, 1.15 * h], [0, 1.15 * h]], { roll: LAID, ...paint });
            if (o.pin) {
                const [out, turn] = o.pin, rows = [0, 1].map((e) => Array.from({ length: 9 }, (_, i) => { const a = turn + Math.PI + 0.62 * (i / 4 - 1); return spin(a, e ? r - 1.4 * t : 0.62 * r, side * 0.9 * h); }));
                k.sheet(rows, { ...paint, thick: 0.5 * h, smooth: false });
                k.turned([[0, 0], [0.16 * r, 0], [0.16 * r, 1.1 * h], [0, 1.1 * h]], { at: spin(turn, out, 0), roll: -side * LAID, ...paint });
                k.tube([spin(turn, out, side * 0.5 * h), spin(turn, out, side * (h + 0.26 * r))], 0.055 * r, { of: 'steel' });
            }
            return;
        }
        // The tyre: its tread, its shoulders, its walls; and grooves round it.
        k.turned([[q, -0.8 * h], [0.8 * r, -h], [0.94 * r, -0.94 * h], [r, -0.68 * h], [r, 0.68 * h], [0.94 * r, 0.94 * h], [0.8 * r, h], [q, 0.8 * h]], { roll: LAID, of: 'rubber' });
        for (const x of [-0.36, 0, 0.36]) k.turned([[r * 1.001, x * h - 0.045 * h], [r * 1.004, x * h], [r * 1.001, x * h + 0.045 * h]], { roll: LAID, of: 'rubber', tint: [0.03, 0.03, 0.03] });
        k.turned([[q * 0.9, -0.74 * h], [q * 1.03, -0.84 * h], [q * 0.92, -0.5 * h], [q * 0.92, 0.5 * h], [q * 1.03, 0.84 * h], [q * 0.9, 0.74 * h]], { roll: LAID, ...rim });
        // (What is behind its spokes is dark.)
        k.turned([[0, -0.2 * h], [q * 0.92, -0.2 * h], [q * 0.92, 0.2 * h], [0, 0.2 * h]], { roll: LAID, of: 'rubber' });
        // (Without spokes it is a dished plate, that its hub is on.)
        if (!n) k.turned([[0, -0.68 * h], [0.4 * q, -0.68 * h], [0.62 * q, -0.4 * h], [q * 0.93, -0.46 * h], [q * 0.93, 0.46 * h], [0.62 * q, 0.4 * h], [0.4 * q, 0.68 * h], [0, 0.68 * h]], { roll: LAID, ...rim });
        for (const s of [-1, 1]) {
            for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n, c = Math.cos(a), d = Math.sin(a); k.tube([[s * 0.62 * h, 0.12 * q * c, 0.12 * q * d], [s * 0.66 * h, 0.55 * q * c, 0.55 * q * d], [s * 0.6 * h, 0.94 * q * c, 0.94 * q * d]], [0.15 * q, 0.1 * q, 0.13 * q], { ...rim }); }
            k.turned([[0, 0], [0.24 * q, 0], [0.22 * q, 0.14 * h], [0.1 * q, 0.22 * h], [0, 0.22 * h]].map(([a, y]) => [a, y]), { at: [s * 0.66 * h, 0, 0], roll: -s * LAID, ...rim });
        }
    });
    born(name, { r });
    return name;
}

/** A seat, its cushion's top `high` over `at`, facing +z; with `name`, a place to sit there by that name. */
export function seat(kit, o, want, say) {
    known(o, 'seat', ['at', 'wide', 'high', 'back', 'of', 'tint', 'name'], say);
    const at = want.at(o.at ?? [0, 0, 0], "seat's at"), w = want.number(o.wide ?? 0.5, "seat's wide", 0.1, 6), high = want.number(o.high ?? 0.3, "seat's high", 0.03, 3), back = want.number(o.back ?? 0.58, "seat's back", 0, 3), skin = { of: o.of ?? 'leather', ...(o.tint ? { tint: o.tint } : {}) };
    const [x, y, z] = at, put = (a, b, c) => [x + a, y + b, z + c], deep = Math.min(0.52, Math.max(0.3, w * 1.05));
    kit.box([w, Math.min(high, 0.15), deep], { at: put(0, high - Math.min(high, 0.15) / 2, 0.02), ease: 0.05, ...skin });
    if (high > 0.17) kit.box([w * 0.8, high - 0.14, deep * 0.8], { at: put(0, (high - 0.14) / 2, 0), of: 'rubber' });
    if (back > 0.05) {
        kit.box([w * 0.96, back, 0.13], { at: put(0, high + back / 2 - 0.02, -deep / 2 - 0.03), tilt: -0.16, ease: 0.05, ...skin });
        for (const s of w > 0.8 ? [-0.28 * w, 0.28 * w] : [0]) if (back > 0.4) kit.box([0.26, 0.15, 0.09], { at: put(s, high + back + 0.08, -deep / 2 - 0.11), tilt: -0.12, ease: 0.035, ...skin });
    }
    if (o.name) kit.spot(o.name, at, { seat: high });
}

/** `k` of the way through `list` of lists of numbers, eased through them. */
function through(list, key, t) {
    let i = 0;
    while (i < list.length - 2 && t > list[i + 1][key]) i++;
    const p = [list[Math.max(0, i - 1)], list[i], list[i + 1], list[Math.min(list.length - 1, i + 2)]], long = p[2][key] - p[1][key] || 1, u = Math.max(0, Math.min(1, (t - p[1][key]) / long));
    // (By slopes that go no farther than what is told: nothing swells between two that are alike.)
    return p[1].map((v, k) => {
        if (k === key) return t;
        const d = p[2][k] - v, slope = (a, b, c) => { const g = (b[k] - a[k]) / (b[key] - a[key] || 1), h = (c[k] - b[k]) / (c[key] - b[key] || 1); return g * h <= 0 ? 0 : 2 * g * h / (g + h); };
        const m0 = (i > 0 ? slope(p[0], p[1], p[2]) : d / long) * long, m1 = (i + 2 < list.length ? slope(p[1], p[2], p[3]) : d / long) * long, u2 = u * u, u3 = u2 * u;
        return v * (2 * u3 - 3 * u2 + 1) + m0 * (u3 - 2 * u2 + u) + p[2][k] * (3 * u2 - 2 * u3) + m1 * (u3 - u2);
    });
}
export { through };

/**
 * A hull along z: a smooth skin over `sections`, each [z, wide, high, y], y being
 * the height of its middle, in order along it; `square` 0 (round) to 1 (boxy);
 * `open` [from z, to z] is left open on top, `gap` of its breadth. Its ends are closed.
 */
export function loft(kit, sections, o, want, say) {
    const { square = 0.15, open, gap = 0.7, thick = 0.02, ...rest } = known(o, 'loft', ['square', 'open', 'gap', 'thick', 'of', 'tint', 'at', 'yaw', 'tilt', 'roll'], say);
    if (!Array.isArray(sections) || sections.length < 2 || sections.length > 40 || sections.some((s) => !Array.isArray(s) || s.length !== 4)) throw new TypeError(`loft: give 2 to 40 sections, each [z, wide, high, y of its middle], not ${say(sections)}`);
    const s = sections.map((q, i) => q.map((v, k) => want.number(v, `loft's section ${i}'s ${['z', 'wide', 'high', 'y'][k]}`, k === 1 || k === 2 ? 0 : -60, 60))).sort((a, b) => a[0] - b[0]), from = s[0][0], to = s.at(-1)[0];
    if (to - from < 0.01) throw new RangeError('loft: its sections are all at the same z');
    const e = 2 / (2 + 6 * want.number(square, "loft's square", 0, 1)), pow = (v) => Math.sign(v) * Math.abs(v) ** e, skin = { of: 'enamel', ...rest, thick: want.number(thick, "loft's thick", 0.001, 1), smooth: false };
    /** Its side from below (u 0) over its flank to its top (1); `side` is 1 or -1. */
    const point = (z, u, side) => { const [, w, h, y] = through(s, 0, z), a = Math.PI * (u - 0.5); return [side * Math.max(1e-4, w / 2 * pow(Math.cos(a))), y + h / 2 * pow(Math.sin(a)), z]; };
    const along = (a, b) => { const n = Math.max(3, Math.min(60, Math.ceil(50 * (b - a) / (to - from)))); return Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n); };
    const skinOf = (a, b, most) => { for (const side of [-1, 1]) kit.sheet(along(a, b).map((z) => Array.from({ length: 19 }, (_, j) => point(z, most * j / 18, side))), skin); };
    const hole = open ? [want.number(open[0], "loft's open from", -60, 60), want.number(open[1], "loft's open to", -60, 60)].sort((a, b) => a - b).map((z) => Math.max(from, Math.min(to, z))) : null, most = 1 - 0.5 * want.number(gap, "loft's gap", 0.05, 1);
    if (!hole || hole[1] - hole[0] < 0.01) skinOf(from, to, 1); else { if (hole[0] > from + 0.02) skinOf(from, hole[0], 1); skinOf(...hole, most); if (hole[1] < to - 0.02) skinOf(hole[1], to, 1); }
    for (const [z, way] of [[from, -1], [to, 1]]) {
        const [, w, h, y] = through(s, 0, z);
        if (w < 0.03 && h < 0.03) continue;
        for (const side of [-1, 1]) kit.sheet([1, 0.95, 0.8, 0.5, 0.01].map((t) => Array.from({ length: 19 }, (_, j) => { const [a, b] = point(z, j / 18, side); return [a * t, y + (b - y) * t, z + way * 0.12 * Math.min(w, h) * Math.sqrt(1 - t * t)]; })), skin);
    }
    return { point: (z, u, side = 1) => point(z, u, side).map((v) => Math.round(v * 1e4) / 1e4) };
}

/**
 * A wing, its middle at `at`, `span` m from tip to tip along x and `chord` m
 * along z: `taper` how much of its chord its tips have, `sweep` m they lie back,
 * `rise` m they are higher. `up`: a fin instead, standing `span` m high on `at`.
 */
export function wing(kit, o, want, say) {
    known(o, 'wing', ['at', 'span', 'chord', 'thick', 'taper', 'sweep', 'rise', 'up', 'of', 'tint'], say);
    const n = (k, or, least, most) => want.number(o[k] ?? or, `wing's ${k}`, least, most), at = want.at(o.at ?? [0, 0, 0], "wing's at"), span = n('span', 8, 0.05, 60), chord = n('chord', span / 6, 0.02, 20), thick = n('thick', 0.11, 0.01, 0.5) * chord, taper = n('taper', 0.8, 0.05, 1), sweep = n('sweep', 0, -20, 20), rise = n('rise', 0, -10, 20);
    // (Round a section: from its trailing edge over its back to its nose, and home under it.)
    const M = 10, round = Array.from({ length: 2 * M + 1 }, (_, j) => { const a = Math.PI * j / M, z = 0.5 * (1 - Math.cos(a)), x = 1 - z, high = 1.48 * Math.sqrt(x) - 0.63 * x - 1.76 * x * x + 1.42 * x ** 3 - 0.51 * x ** 4; return [z - 0.65, (j <= M ? high : -0.45 * high)]; });
    const half = 13, rows = Array.from({ length: o.up ? half + 1 : 2 * half + 1 }, (_, i) => (o.up ? i / half : i / half - 1)).map((s0) => {
        const s = Math.sign(s0) * Math.sin(Math.abs(s0) * Math.PI / 2), a = Math.abs(s), tip = Math.sqrt(Math.max(0.0004, 1 - Math.max(0, (a - 0.82) / 0.18) ** 2)), c = chord * (1 - (1 - taper) * a) * (0.35 + 0.65 * tip), t = thick * (1 - (1 - taper) * a) * tip;
        return round.map(([z, h]) => (o.up ? [at[0] + h * t, at[1] + s * span, at[2] + z * c - a * sweep] : [at[0] + s * span / 2, at[1] + h * t + a * rise, at[2] + z * c - a * sweep]));
    });
    kit.sheet(rows, { of: o.of ?? 'enamel', ...(o.tint ? { tint: o.tint } : {}), thick: 0.004, smooth: false });
}

/** A propeller about z, its hub at `at`: the part 'prop', which spins as the thing goes. */
export function propeller(kit, o, want, say, { inside, taken, born }) {
    known(o, 'propeller', ['at', 'r', 'blades', 'of', 'tint', 'name'], say);
    if (inside) throw new Error(`a propeller is a part of its own, and is not made inside a part (${inside})`);
    const r = want.number(o.r ?? 1, "propeller's r", 0.05, 12), n = Math.round(want.number(o.blades ?? 2, "propeller's blades", 2, 8)), blade = { of: o.of ?? 'pine', tint: o.tint ?? [0.35, 0.2, 0.1] };
    let name = o.name ?? 'prop';
    for (let i = 2; taken(name); i++) name = `prop ${i}`;
    if (!/^prop/.test(name)) throw new TypeError(`propeller: its name begins with prop, not ${say(name)}`);
    born({ flies: true, prop: { r, blades: n } });
    kit.part(name, { at: want.at(o.at ?? [0, 1, 0], "propeller's at") }, (k) => {
        for (let i = 0; i < n; i++) {
            const a = 2 * Math.PI * i / n, c = Math.cos(a), s = Math.sin(a);
            // (Each turned the less to the air the farther out.)
            k.sheet([0.06, 0.2, 0.4, 0.6, 0.8, 0.93, 1].map((t, j) => { const w = r * [0.045, 0.07, 0.1, 0.1, 0.085, 0.06, 0.01][j], twist = 1.1 - 0.85 * t; return [-1, 0, 1].map((e) => { const x = e * w * Math.cos(twist), z = e * w * Math.sin(twist); return [x * c - t * r * s, x * s + t * r * c, z + 0.02 * r]; }); }), { ...blade, thick: Math.max(0.004, 0.02 * r) });
        }
        k.turned([[0, -0.05 * r], [0.13 * r, -0.05 * r], [0.13 * r, 0.04 * r], [0.09 * r, 0.14 * r], [0, 0.2 * r]], { tilt: LAID, of: 'steel' });
    });
    return name;
}
