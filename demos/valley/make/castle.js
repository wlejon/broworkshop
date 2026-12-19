// castle.js — a castle from its proportions, or the ruin of one, put together
// of the kit's own pieces (kit.js): towers (tower.js) at the corners and by the
// gate, curtain walls with their battlements and wall walk between them, gates
// that open and a keep behind. The tops of its walls are level however the
// ground under them falls.
import { floorAt } from "/app/make/tower.js";

const KNOWN = ['at', 'yaw', 'wide', 'deep', 'high', 'walls', 'tint', 'towers', 'keep', 'gate', 'roof', 'roofTint', 'banners', 'ruin'];
const THICK = 0.8, LAID = ['stone', 'sandstone', 'slate'];

/** What was asked for, whole and checked. */
function wanted(o, want, say) {
    const known = (v, what, all) => {
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new TypeError(`${what} must be { ${all.join(', ')} }, not ${say(v)}`);
        for (const k of Object.keys(v)) if (!all.includes(k)) throw new TypeError(`${what} has no ${k}; it has ${all.join(', ')}`);
        return v;
    };
    known(o, 'castle', KNOWN);
    const n = (v, or, what, least, most) => want.number(v ?? or, `castle's ${what}`, least, most), at = o.at ?? [0, 0], wide = n(o.wide, 18, 'wide', 10, 44), high = n(o.high, 4.6, 'high', 2.5, 12);
    const t = known(o.towers ?? {}, "castle's towers", ['wide', 'high', 'top']), g = known(o.gate ?? {}, "castle's gate", ['wide', 'high']), k = o.keep === false ? null : known(o.keep ?? {}, "castle's keep", ['wide', 'high', 'top']);
    const walls = want.of(o.walls, 'castle', 'stone'), tops = ['battlements', 'roof', 'flat'];
    if (!LAID.includes(walls)) throw new TypeError(`castle's walls must be ${LAID.join(', ')}, not ${say(walls)}`);
    for (const top of [t.top, k?.top]) if (top && !tops.includes(top)) throw new TypeError(`a castle's top must be ${tops.join(', ')}, not ${say(top)}`);
    if (o.tint) want.light(o.tint, "castle's tint");
    if (o.banners) want.light(o.banners, "castle's banners");
    const deep = n(o.deep, 0.85 * wide, 'deep', 9, 44);
    return {
        x: n(at[0], 0, 'at x'), z: n(at.at(-1), 0, 'at z'), yaw: n(o.yaw, 0, 'yaw', -100, 100), wide, deep, high, ruin: n(o.ruin, 0, 'ruin', 0, 1), banners: o.banners ?? null,
        towers: { wide: n(t.wide, Math.max(2.8, 0.2 * wide), "towers' wide", 2.4, 8), high: n(t.high, high + 2.4, "towers' high", 2.5, 24), top: t.top ?? 'battlements' },
        gate: { wide: n(g.wide, 2.4, "gate's wide", 1, 4), high: n(g.high, Math.min(3.1, high - 1.1), "gate's high", 1.4, high - 0.9) },
        keep: k && { wide: n(k.wide, Math.max(4, 0.3 * wide), "keep's wide", 3, 12), high: n(k.high, high + 8, "keep's high", 3, 34), top: k.top ?? t.top ?? 'battlements' },
        how: { walls, ...(o.tint ? { tint: o.tint } : {}) }, roofs: { ...(o.roof ? { roof: o.roof } : {}), ...(o.roofTint ? { roofTint: o.roofTint } : {}) },
    };
}

/** Make the castle `o` with `kit`. Returns { wall: how high one stands on its walls, gate: the ground in its gate, top: of its keep }. */
export function castle(kit, o, want, say) {
    const C = wanted(o, want, say), c = Math.cos(C.yaw), s = Math.sin(C.yaw), P = (x, y, z) => [C.x + x * c + z * s, y, C.z + z * c - x * s], ground = (x, z) => { const [a, , b] = P(x, 0, z); return kit.ground(a, b); };
    const X = C.wide / 2, Z = C.deep / 2, R = C.towers.wide / 2, sill = Math.max(ground(0, Z + 0.4), ground(0, Z - 0.4)) + 0.04, { ruin } = C, whole = ruin < 0.05, stone = { of: C.how.walls, ...(C.how.tint ? { tint: C.how.tint } : {}) };
    // The walls' tops: as high as was asked over the gate, and over the highest ground by as much as keeps anyone out.
    const round = Array.from({ length: 40 }, (_, k) => { const a = k / 10 % 1 * 2 - 1; return [[a * X, Z], [X, a * Z], [a * X, -Z], [-X, a * Z]][Math.floor(k / 10)]; }), walk = Math.max(sill + C.high, Math.max(...round.map(([x, z]) => ground(x, z))) + 0.45 * C.high);
    // (The more wall there is, the larger its stones.)
    const laid = 4 * (X + Z) * (C.high + 3) + 12.6 * C.towers.wide * (C.towers.high + 3) + (C.keep ? 4 * C.keep.wide * C.keep.high : 0), course = Math.max(0.46, Math.sqrt(laid / 6000));

    const tower = (x, z, wide, up, { lit, ...more }) => {
        const [a, , b] = P(x, 0, z), square = !!more.square, floor = floorAt(kit, a, b, wide / 2, C.yaw);
        return kit.tower({ at: [a, b], yaw: C.yaw, wide, high: Math.max(2.5, walk + up - floor), course: 0.78 * course, ...C.how, ...C.roofs, ...(whole ? {} : { ruin: Math.min(1, ruin * (0.6 + 0.7 * kit.chance())), fallen: 6.28 * kit.chance() }), door: false, windows: lit.filter(([, y]) => y - floor > 0.3).map(([turn, y]) => ({ turn, up: y - floor })), ...more, square });
    };
    for (const [gx, gz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) tower(gx * X, gz * Z, C.towers.wide, C.towers.high - C.high, { top: C.towers.top, lit: [[gx * 0.5, walk + 0.3], [gx * 0.9, walk - 2.2], [Math.atan2(gx, gz) + 0.6, walk - 0.6]] });
    const beside = C.gate.wide / 2 + 1.25;
    if (2 * (X - R) > 2 * beside + 3.4) for (const g of [-1, 1]) tower(g * beside, Z, 2.4, 1.3, { top: 'battlements', lit: [[0, walk - 0.7]] });

    // A wall from end to end of `half`, about (x, z), facing `way`; its top breaks off as it is ruined.
    const curtain = (x, z, way, half, gated) => {
        const a = C.yaw + way, at = P(x, 0, z), on = (u) => kit.ground(at[0] + u * Math.cos(a), at[2] - u * Math.sin(a)), n = Math.max(4, Math.round(2 * half / 1.4)), each = 2 * half / n, line = [];
        const foot = Array.from({ length: 2 * n + 1 }, (_, k) => { const u = -half + k * half / n; return [u, on(u) - 0.5]; });
        // (Its foot goes as the ground does; but level, all of it, under a gate.)
        if (gated) { const low = Math.min(...foot.map(([, y]) => y)); line.push([-half, low], [half, low]); } else line.push(...foot);
        const turn = 6.28 * kit.chance(), worn = (u) => (whole ? 0 : ruin * C.high * (0.25 + 0.55 * (0.5 + 0.5 * Math.sin(u * 0.55 + turn)) + 0.3 * kit.chance()) * (gated ? smooth(beside, beside + 3, Math.abs(u)) : 1));
        for (let k = n - 1; k >= 0; k--) {
            const u0 = -half + k * each, drop = worn(u0 + each / 2);
            for (const [from, to, up] of [[0.8, 1, 0.55], [0.2, 0.8, 1.2], [0, 0.2, 0.55]]) { const y = Math.max(walk + (drop > 0.4 ? 0 : up) - drop, on(u0 + from * each) + 0.35); line.push([u0 + to * each, y], [u0 + from * each, y]); }
        }
        const rise = Math.min(C.gate.wide / 2, 0.45 * C.gate.high), spring = sill + C.gate.high - rise, half2 = C.gate.wide / 2;
        const holes = gated ? [[[-half2, sill], [half2, sill], [half2, spring], ...kit.curve(C.gate.wide, rise).slice(1, -1).reverse().map(([u, y]) => [u, spring + y]), [-half2, spring]]] : [];
        kit.wall(line, { thick: THICK, course, at, yaw: a, holes, ...stone });
        if (gated) kit.arch({ span: C.gate.wide, rise, ring: 0.36, deep: THICK + 0.22, at: P(x, spring, z), yaw: a, ...stone });
        // (What one walks on, behind the battlements.)
        if (ruin < 0.3) kit.box([2 * half, 0.2, 0.95], { at: [at[0] - 0.8 * Math.sin(a), walk - 0.1, at[2] - 0.8 * Math.cos(a)], yaw: a, of: 'oak' });
    };
    const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    curtain(0, Z, 0, X - R + 0.35, true);
    curtain(0, -Z, Math.PI, X - R + 0.35, false);
    curtain(X, 0, Math.PI / 2, Z - R + 0.35, false);
    curtain(-X, 0, -Math.PI / 2, Z - R + 0.35, false);

    if (ruin < 0.6) for (const g of [-1, 1]) {
        const w = C.gate.wide / 2 - 0.03, rise = Math.min(C.gate.wide / 2, 0.45 * C.gate.high), n = Math.max(3, Math.round(w / 0.24));
        kit.part(g < 0 ? 'left gate' : 'right gate', { at: P(g * C.gate.wide / 2, sill + 0.03, Z - 0.1) }, (k) => {
            const L = (u, y, z) => [-g * u * c + z * s, y, z * c + g * u * s];
            for (let i = 0; i < n; i++) { const u = (i + 0.5) * w / n, high = C.gate.high - rise - 0.08 + rise * Math.sqrt(Math.max(0, 1 - ((w - u + w / n / 2) / (C.gate.wide / 2)) ** 2)); k.box([w / n - 0.008, high, 0.09], { at: L(u, high / 2, 0), yaw: C.yaw, of: 'oak', tint: [0.36, 0.26, 0.17] }); }
            for (const y of [0.2, 0.58]) k.box([w * 0.95, 0.1, 0.03], { at: L(w / 2, y * C.gate.high, 0.055), yaw: C.yaw, of: 'iron' });
            k.tube(Array.from({ length: 8 }, (_, i) => L(w - 0.2 + 0.08 * Math.sin(i * 0.785), 0.42 * C.gate.high + 0.08 * Math.cos(i * 0.785), 0.09)), 0.013, { closed: true, of: 'iron' });
        });
    }
    let top = walk;
    if (C.keep) {
        const z = -Z + C.keep.wide / 2 + Math.max(1, 0.12 * C.deep), [a, , b] = P(0, 0, z), floor = floorAt(kit, a, b, C.keep.wide / 2, C.yaw);
        ({ top } = kit.tower({ at: [a, b], yaw: C.yaw, square: true, wide: C.keep.wide, high: Math.max(4, walk + C.keep.high - C.high - floor), course: 0.78 * course, top: C.keep.top, ...C.how, ...C.roofs, ...(whole ? {} : { ruin: 0.75 * ruin, fallen: 6.28 * kit.chance() }) }));
        if (whole) kit.spot('keep', P(0, C.keep.top === 'roof' ? floor : top, z), { yaw: C.yaw });
        if (C.banners && whole) {
            const y = top + (C.keep.top === 'roof' ? -0.4 : 0), pole = 2.6;
            kit.beam(P(0, y, z), P(0, y + pole, z), { wide: 0.07, round: true, of: 'oak' });
            kit.part('flag', { at: P(0, y + pole - 0.05, z) }, (k) => k.sheet([0, 0.5, 1].map((v) => Array.from({ length: 9 }, (_, i) => { const u = i / 8, x = u * 1.5, q = 0.09 * Math.sin(6 * u + v) * u; return [x * c + q * s, -v * 0.85 * (1 - 0.25 * u), q * c - x * s]; })), { tint: C.banners }));
        }
    }
    if (C.banners && ruin < 0.5) for (const g of [-1, 1]) {
        const x = g * (beside + (2 * (X - R) > 2 * beside + 3.4 ? 0 : 0.6)), out = Z + (2 * (X - R) > 2 * beside + 3.4 ? 1.2 : THICK / 2) + 0.09, y = sill + C.high * 0.92, long = 0.52 * C.high;
        kit.beam(P(x - 0.5, y, out), P(x + 0.5, y, out), { wide: 0.06, round: true, of: 'iron' });
        kit.sheet([0, 0.3, 0.6, 1].map((v) => Array.from({ length: 5 }, (_, i) => { const u = i / 4 * 2 - 1; return P(x + 0.4 * u, y - v * long + (v === 1 ? 0.3 * Math.abs(u) - 0.3 : 0), out + 0.03 * Math.sin(3 * u + 5 * v) * v + 0.03); })), { tint: C.banners });
    }
    kit.spot('gate', P(0, sill, Z + 1), { yaw: C.yaw });
    kit.spot('yard', P(0, ground(0, 0.35 * Z), 0.35 * Z), { yaw: C.yaw });
    if (ruin < 0.3) kit.spot('wall', P(0, walk, Z - 0.85), { yaw: C.yaw });
    return { wall: walk, gate: sill, top };
}
