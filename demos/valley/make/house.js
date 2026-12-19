// house.js — a house from its proportions, put together of the kit's own
// pieces (kit.js): walls with openings cut through them, gables, a roof laid
// as its matter is laid, a door on its hinge, windows, a chimney that smokes,
// and steps from the door down to the ground. It finds its own footing.
const SIDES = { front: 0, right: Math.PI / 2, back: Math.PI, left: -Math.PI / 2 };
const LAID = ['stone', 'sandstone', 'slate'], PLANKED = ['oak', 'pine', 'paint', 'bark'];
const KNOWN = ['at', 'yaw', 'wide', 'deep', 'high', 'pitch', 'thick', 'walls', 'roof', 'over', 'tint', 'roofTint', 'door', 'windows', 'chimney'];

/** What was asked for, whole and checked. */
function wanted(o, want, say) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`house: give its proportions in an object, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!KNOWN.includes(k)) throw new TypeError(`house has no option ${k}; it has ${KNOWN.join(', ')}`);
    const side = (v, what, or) => { const s = v ?? or; if (!(s in SIDES)) throw new TypeError(`${what} must be front, back, left or right, not ${say(v)}`); return s; };
    const group = (v, what, known) => { if (typeof v !== 'object' || Array.isArray(v)) throw new TypeError(`${what} must be { ${known.join(', ')} }, not ${say(v)}`); for (const k of Object.keys(v)) if (!known.includes(k)) throw new TypeError(`${what} has no ${k}; it has ${known.join(', ')}`); return v; };
    const wide = want.number(o.wide ?? 5, "house's wide", 1.6, 24), deep = want.number(o.deep ?? 4, "house's deep", 1.6, 24), high = want.number(o.high ?? 2.4, "house's high", 1.2, 14);
    const walls = want.of(o.walls, 'house', 'stone'), at = o.at ?? [0, 0];
    const h = {
        x: want.number(at[0], "house's at x"), z: want.number(at.at(-1), "house's at z"), yaw: want.number(o.yaw ?? 0, "house's yaw", -100, 100), wide, deep, high, walls,
        pitch: want.number(o.pitch ?? 0.8, "house's pitch", 0.1, 1.25), thick: want.number(o.thick ?? (LAID.includes(walls) ? 0.42 : 0.2), "house's thick", 0.05, 1.2),
        roof: want.of(o.roof, 'house', 'slate'), over: want.number(o.over ?? 0.35, "house's over", 0, 2), tint: o.tint, roofTint: o.roofTint, door: null, windows: [], chimney: null,
    };
    if (o.door !== false && o.door !== null) {
        const d = group(o.door ?? {}, "house's door", ['side', 'along', 'wide', 'high', 'of', 'tint']);
        h.door = { side: side(d.side, "house's door's side", 'front'), along: want.number(d.along ?? 0, "house's door's along", -12, 12), wide: want.number(d.wide ?? 0.95, "house's door's wide", 0.4, 5), high: want.number(d.high ?? Math.min(2, high - 0.15), "house's door's high", 0.6, 8), of: want.of(d.of, "house's door", 'oak'), tint: d.tint };
    }
    const along = wide / 2 - h.thick - 0.75, small = Math.min(0.75, high * 0.36);
    const windows = o.windows ?? (along > 0.75 + (h.door?.side === 'front' ? h.door.wide / 2 : 0) ? [{ along: -along }, { along }] : []);
    if (!Array.isArray(windows) || windows.length > 24) throw new TypeError(`house's windows must be a list of at most 24 { side, along, up, wide, high }, not ${say(windows)}`);
    h.windows = windows.map((v, i) => {
        const w = group(v, `house's window ${i}`, ['side', 'along', 'up', 'wide', 'high']);
        return { side: side(w.side, `house's window ${i}'s side`, 'front'), along: want.number(w.along ?? 0, `house's window ${i}'s along`, -12, 12), up: want.number(w.up ?? 0.95, `house's window ${i}'s up`, 0.1, 18), wide: want.number(w.wide ?? small, `house's window ${i}'s wide`, 0.2, 4), high: want.number(w.high ?? small, `house's window ${i}'s high`, 0.2, 4) };
    });
    if (o.chimney !== false && o.chimney !== null) {
        const c = group(o.chimney ?? {}, "house's chimney", ['side', 'smoke']);
        h.chimney = { side: side(c.side, "house's chimney's side", 'right'), smoke: c.smoke !== false };
        if (h.chimney.side !== 'left' && h.chimney.side !== 'right') throw new TypeError("house's chimney stands at its left or its right end");
    }
    return h;
}

/**
 * Make the house `o` with `kit`. Its front is +z, its ridge runs along x.
 * Returns heights to go on from, as the thing measures: { floor, eaves, ridge,
 * chimney: [x, y, z] of its top, or null }.
 */
export function house(kit, o, want, say) {
    const h = wanted(o, want, say), { wide: W, deep: D, thick: t, pitch, over } = h, cos = Math.cos(h.yaw), sin = Math.sin(h.yaw);
    /** A place of the house's own as the thing has it, and one of a side's own: along it to the right as seen from outside, up, and out from the middle of the house. */
    const P = (x, y, z) => [h.x + x * cos + z * sin, y, h.z + z * cos - x * sin];
    const S = (side, u, y, out) => { const a = SIDES[side]; return P(u * Math.cos(a) + out * Math.sin(a), y, out * Math.cos(a) - u * Math.sin(a)); };
    const outerHalf = (side) => (side === 'front' || side === 'back' ? W : D) / 2;
    const turn = (side) => h.yaw + SIDES[side], outer = (side) => (side === 'front' || side === 'back' ? D : W) / 2;
    const ground = (x, z) => { const p = P(x, 0, z); return kit.ground(p[0], p[2]); };

    // Its footing: the floor over the highest ground under it, if the door is not left too high for that.
    const under = [];
    for (let i = 0; i <= 4; i++) for (let k = 0; k <= 4; k++) under.push(ground((i / 4 - 0.5) * W, (k / 4 - 0.5) * D));
    const step = h.door && S(h.door.side, h.door.along, 0, outer(h.door.side) + 0.4), sill = step ? kit.ground(step[0], step[2]) : Math.min(...under);
    const floor = Math.min(Math.max(...under, sill), sill + 1.1) + 0.06, foot = Math.min(...under) - 0.45, eaves = floor + h.high, rise = Math.tan(pitch), ridge = eaves + D / 2 * rise;

    const openings = [...(h.door ? [{ ...h.door, from: floor, to: floor + h.door.high, door: true }] : []), ...h.windows.map((w) => ({ ...w, from: floor + w.up, to: floor + w.up + w.high }))];
    const laid = LAID.includes(h.walls), tint = h.tint ? { tint: h.tint } : {}, timber = h.walls === 'oak' ? 'pine' : 'oak';
    for (const side of Object.keys(SIDES)) {
        const end = side === 'left' || side === 'right', a = end ? D / 2 - t : W / 2, top = end ? eaves + t * rise - 0.03 : eaves + 0.03;
        const outline = [[-a, foot], [a, foot], [a, top], ...(end ? [[0, ridge - 0.04]] : []), [-a, top]];
        const holes = openings.filter((w) => w.side === side).map((w) => {
            const l = w.along - w.wide / 2, r = w.along + w.wide / 2;
            if (l < -a + 0.1 || r > a - 0.1) throw new RangeError(`house's ${w.door ? 'door' : 'window'} goes past the end of its ${side} wall, which is ${(2 * a).toFixed(1)} m long: along goes from ${(w.wide / 2 + 0.1 - a).toFixed(2)} to ${(a - 0.1 - w.wide / 2).toFixed(2)} there`);
            const least = top + (end ? (a - Math.max(Math.abs(l), Math.abs(r))) * rise : 0) - 0.08;
            if (w.to > least) throw new RangeError(`house's ${w.door ? 'door' : 'window'} reaches ${(w.to - floor).toFixed(2)} m over the floor, higher than its ${side} wall there (${(least - floor).toFixed(2)} m)`);
            return [[l, w.from], [r, w.from], [r, w.to], [l, w.to]];
        });
        const where = { at: S(side, 0, 0, outer(side) - t / 2), yaw: turn(side), thick: t, of: h.walls, ...tint, holes };
        if (laid) kit.wall(outline, where); else kit.plate(outline, where);
        if (!PLANKED.includes(h.walls)) continue;
        // Boarded upright, each board from the foot to the eaves but for what is open.
        for (let n = Math.round(2 * outerHalf(side) / 0.24), i = 0; i < n; i++) {
            const each = 2 * outerHalf(side) / n, u = (i + 0.5) * each - outerHalf(side), head = end ? eaves + (D / 2 - Math.abs(u) - each / 2) * rise : top;
            let from = foot;
            for (const [lo, hi] of [...holes.filter(([a1, b1]) => u + each / 2 > a1[0] && u - each / 2 < b1[0]).map((q) => [q[0][1], q[2][1]]).sort((p, q) => p[0] - q[0]), [head, head]]) {
                if (lo - from > 0.05) kit.box([each - 0.012, lo - from, 0.026 + 0.012 * (i % 2)], { at: S(side, u, (lo + from) / 2, outer(side) + 0.01), yaw: turn(side), of: h.walls, ...tint });
                from = Math.max(from, hi);
            }
        }
    }
    // Timbers show in a wall that is not laid.
    if (!laid && h.walls !== 'oak' && h.walls !== 'bark') for (const side of ['front', 'back']) for (const u of [-W / 2 + 0.08, W / 2 - 0.08]) kit.box([0.18, eaves - foot, 0.18], { at: S(side, u, (eaves + foot) / 2, D / 2 - 0.07), yaw: h.yaw, of: 'oak' });
    kit.box([W - 2 * t + 0.02, 0.08, D - 2 * t + 0.02], { at: P(0, floor - 0.04, 0), yaw: h.yaw, of: 'oak' });

    for (const w of openings) {
        const out = outer(w.side), yaw = turn(w.side), deep = Math.min(0.12, t * 0.6), z = out - Math.min(0.1, t * 0.3) - deep / 2, mid = (w.from + w.to) / 2, high = w.to - w.from, bar = 0.07;
        for (const s of [-1, 1]) kit.box([bar, high, deep], { at: S(w.side, w.along + s * (w.wide / 2 - bar / 2), mid, z), yaw, of: timber });
        kit.box([w.wide, bar, deep], { at: S(w.side, w.along, w.to - bar / 2, z), yaw, of: timber });
        if (laid) kit.box([w.wide + 0.44, 0.2, 0.3], { at: S(w.side, w.along, w.to + 0.1, out - 0.12), yaw, of: h.walls, ease: 0.02, ...tint });
        if (w.door) continue;
        kit.box([w.wide + 0.16, 0.06, 0.24], { at: S(w.side, w.along, w.from + 0.01, out - 0.05), yaw, of: laid ? h.walls : timber, ease: 0.01 });
        kit.box([w.wide - bar, high - bar, 0.012], { at: S(w.side, w.along, mid, z - deep / 2), yaw, of: 'glow', tint: [1, 0.72, 0.4] });
        for (const s of w.wide > 0.6 ? [-1 / 6, 1 / 6] : [0]) kit.box([0.028, high - bar, 0.035], { at: S(w.side, w.along + s * w.wide, mid, z), yaw, of: timber });
        for (const s of high > 0.9 ? [-1 / 6, 1 / 6] : [0]) kit.box([w.wide - bar, 0.028, 0.035], { at: S(w.side, w.along, mid + s * high, z), yaw, of: timber });
    }
    if (h.door) {
        const d = h.door, out = outer(d.side), yaw = turn(d.side), wide = d.wide - 0.15, high = d.high - 0.09, n = Math.max(2, Math.round(wide / 0.19)), c = Math.cos(yaw), s = Math.sin(yaw);
        const own = (u, y, z) => [u * c + z * s, y, z * c - u * s], look = { yaw, of: d.of, ...(d.tint ? { tint: d.tint } : {}) };
        kit.part('door', { at: S(d.side, d.along - wide / 2, floor + 0.015, out - Math.min(0.1, t * 0.3) - 0.05) }, (k) => {
            for (let i = 0; i < n; i++) k.box([wide / n - 0.005, high, 0.045], { at: own((i + 0.5) * wide / n, high / 2, 0), ...look });
            for (const y of [0.16 * high, 0.84 * high]) k.box([wide * 0.86, 0.055, 0.014], { at: own(wide * 0.44, y, 0.028), yaw, of: 'iron' });
            k.tube(Array.from({ length: 10 }, (_, i) => own(wide - 0.11 + 0.045 * Math.sin(i * 0.628), high * 0.48 + 0.045 * Math.cos(i * 0.628), 0.036)), 0.007, { closed: true, of: 'iron' });
        });
        // Steps, each solid down to the ground, as many as it takes.
        for (let i = 0; i < 12; i++) {
            const at = S(d.side, d.along, 0, out + 0.2 + 0.34 * i), low = kit.ground(at[0], at[2]), y = floor - 0.02 - 0.18 * i;
            if (i && y < low + 0.04) break;
            const bottom = Math.min(low, y - 0.1) - 0.3;
            kit.box([d.wide + 0.5, y - bottom, 0.44], { at: [at[0], (y + bottom) / 2, at[2]], yaw, of: laid ? h.walls : 'stone', ease: 0.025 });
        }
    }

    // The roof: its under side goes from the ridge out over each eave.
    const long = (D / 2 + over) / Math.cos(pitch), wide = W + 2 * over, colour = h.roofTint ? { tint: h.roofTint } : {}, of = { of: h.roof, ...colour };
    const deck = LAID.includes(h.roof) || h.roof === 'thatch' || h.roof === 'turf';
    for (const side of ['front', 'back']) {
        /** A piece [wide, thick, long] `down` the slope from the ridge and `up` off it, turned `less` than the slope. */
        const on = (size, u, down, up, o2, less = 0) => kit.box(size, { at: S(side, u, ridge - down * Math.sin(pitch) + up * Math.cos(pitch), down * Math.cos(pitch) + up * Math.sin(pitch)), yaw: turn(side), tilt: pitch - less, ...o2 });
        for (let n = Math.max(2, Math.round(wide / 0.75)), i = 0; i <= n; i++) on([0.08, 0.11, long - 0.04], (i / n - 0.5) * (wide - 0.08), long / 2, -0.05, { of: 'oak' });
        if (deck) on([wide, 0.03, long], 0, long / 2, 0.015, { of: 'oak' });
        if (LAID.includes(h.roof)) {
            const gauge = Math.max(0.24, Math.sqrt(wide * long / 420)), rows = Math.ceil(long / gauge), each = long / rows;
            for (let r = 0; r < rows; r++) for (let n = Math.ceil(wide / gauge) + r % 2, i = 0, x = -wide / 2; i < n; i++) {
                const w = r % 2 && (i === 0 || i === n - 1) ? wide / (n - 1) / 2 : wide / (r % 2 ? n - 1 : n);
                on([w - 0.006, 0.016, each * 1.22], x + w / 2, (r + 0.5) * each, 0.048 + 0.006 * kit.chance(), { ...of, ease: 0.004 }, 0.05 + 0.012 * kit.chance());
                x += w;
            }
        } else if (h.roof === 'thatch') {
            // One thick coat, its eave cut round; over its ridge another, cut in scallops and pegged down with split hazel.
            on([wide + 0.1, 0.3, long + 0.1], 0, long / 2 + 0.04, 0.17, { ...of, ease: 0.1 });
            const n = Math.max(3, Math.round(wide / 0.7)), w = (wide + 0.12) / n, high = Math.min(0.62, 0.3 * long), drop = 0.16;
            const edge = Array.from({ length: n * 6 + 1 }, (_, i) => [(i / 6 - n / 2) * w, -high - drop * Math.abs(Math.sin(i / 6 * Math.PI))]);
            const on3 = (u, down, up) => S(side, u, ridge - down * Math.sin(pitch) + up * Math.cos(pitch), down * Math.cos(pitch) + up * Math.sin(pitch));
            kit.plate([...edge, [n * w / 2, 0], [-n * w / 2, 0]], { thick: 0.09, at: on3(0, 0, 0.345), yaw: turn(side), tilt: pitch - Math.PI / 2, ...of });
            const rod = (a, b) => kit.beam(a, b, { wide: 0.022, round: true, of: 'oak' });
            for (const down of [0.3 * high, 0.92 * high]) rod(on3(-n * w / 2 + 0.03, down, 0.395), on3(n * w / 2 - 0.03, down, 0.395));
            for (let i = 0; i < n; i++) for (const s of [-1, 1]) rod(on3((i + 0.5 - 0.5 * s - n / 2) * w + 0.03 * s, 0.3 * high, 0.4), on3((i + 0.5 + 0.5 * s - n / 2) * w - 0.03 * s, 0.92 * high, 0.4));
        } else if (PLANKED.includes(h.roof)) {
            for (let n = Math.ceil(wide / 0.24), i = 0; i < n; i++) on([wide / n + (i % 2 ? 0.05 : -0.03), 0.028, long], (i + 0.5) * wide / n - wide / 2, long / 2, i % 2 ? 0.042 : 0.014, of);
        } else on([wide, h.roof === 'turf' ? 0.2 : 0.08, long], 0, long / 2, h.roof === 'turf' ? 0.12 : 0.04, { ...of, ease: 0.03 });
    }
    const cap = h.roof === 'thatch' ? [0.42, 0.24] : h.roof === 'turf' ? [0.5, 0.2] : [0.26, 0.07], lift = { thatch: 0.27, turf: 0.2 }[h.roof] ?? 0.07;
    kit.box([wide + 0.04, cap[1], cap[0]], { at: P(0, ridge + lift / Math.cos(pitch) - 0.02, 0), yaw: h.yaw, ...of, ease: cap[1] * 0.4 });

    let chimney = null;
    if (h.chimney) {
        const out = W / 2 + 0.12, top = ridge + 0.85, of2 = laid ? h.walls : 'stone', { side } = h.chimney, at = S(side, 0, 0, out);
        kit.wall([[-0.42, foot], [0.42, foot], [0.42, eaves], [0.31, eaves + 0.35], [0.31, top], [-0.31, top], [-0.31, eaves + 0.35], [-0.42, eaves]], { at, yaw: turn(side), thick: 0.56, of: of2, course: 0.2 });
        kit.box([0.78, 0.08, 0.72], { at: [at[0], top + 0.04, at[2]], yaw: turn(side), of: of2, ease: 0.02 });
        kit.turned([[0.13, 0], [0.105, 0.3], [0.125, 0.33], [0.125, 0.37], [0.09, 0.37], [0.085, 0.1]], { at: [at[0], top + 0.07, at[2]], of: 'plaster', tint: [0.62, 0.36, 0.25] });
        chimney = [at[0], top + 0.44, at[2]];
        if (h.chimney.smoke) kit.smoke({ at: chimney, wide: 0.2, tall: 5 });
    }
    return { floor, eaves, ridge, chimney };
}
