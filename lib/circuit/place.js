// lib/circuit/place.js — where parts go on a board: by annealing the length of the connections, with
// capacitors by the pins they serve, plugs at the edge, and no part on another. The same seed gives the same board.

const mulberry = (a) => () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** A place of a footprint on the board: turned by quarters against the clock, mirrored first on the lower side. */
export function onBoard({ x, y, turn = 0, side = 'top' }, px, py) {
    const u = side === 'bottom' ? -px : px;
    switch (turn) { case 90: return [x - py, y + u]; case 180: return [x - u, y - py]; case 270: return [x + py, y - u]; default: return [x + u, y + py]; }
}
/** The room of a part where it lies. */
export function courtOf(item, more = 0) {
    const [x0, y0, x1, y1] = item.fp.court, a = onBoard(item, x0, y0), b = onBoard(item, x1, y1);
    return [Math.min(a[0], b[0]) - more, Math.min(a[1], b[1]) - more, Math.max(a[0], b[0]) + more, Math.max(a[1], b[1]) + more];
}
/** How far apart the parts can be all over a board, so that none of it stays empty: 0.5 to 2 mm. */
function spare(items, [w, h], keep) {
    const room = 0.7 * (w * h - keep.reduce((s, k) => s + (k[2] - k[0]) * (k[3] - k[1]), 0)), takes = (r) => items.reduce((s, { fp: { court: c } }) => s + (c[2] - c[0] + r) * (c[3] - c[1] + r), 0);
    let r = 2;
    while (r > 0.5 && takes(r) > room) r -= 0.1;
    return Math.max(0.5, r);
}
const shared = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

/**
 * Places `items` [{ ref, fp, part, fixed, x, y, turn, side, edge }] in a board of `size`, those that are fixed staying.
 * `nets` are [{ weight, pins: [[item, pad], ...] }], `pulls` [{ from: [item, pad], to: [item, pad], weight }] and
 * `keep` boxes that stay free. The parts are kept `room` apart, by what the board has unless said; an item and its
 * `mate` may be closer, and for one that is to be `near` its mate others make way. Gives the overlaps that are left.
 */
export function place(items, { size, nets, pulls = [], keep = [], seed = 1, room = spare(items, size, keep), effort = 1 }) {
    const free = items.filter((i) => !i.fixed), random = mulberry(seed), [W, H] = size, both = (i) => i.fp.through;
    if (!free.length) return overlap(items, size, keep);
    const step = 0.5, snap = (v) => Math.round(v / step) * step, of = new Map(items.map((i) => [i, []]));
    const links = [...nets.map((n) => ({ weight: n.weight, pins: n.pins })), ...pulls.map((p) => ({ weight: p.weight, pins: [p.from, p.to] }))];
    for (const l of links) for (const i of new Set(l.pins.map((p) => p[0]))) of.get(i).push(l);
    const length = (l) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [i, p] of l.pins) { const [x, y] = onBoard(i, p.x, p.y); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return l.weight * (x1 - x0 + y1 - y0); };
    let hard = 2;
    const crowd = (i) => {
        const b = courtOf(i, room / 2), close = courtOf(i, 0.1);
        let s = 0;
        for (const o of items) if (o !== i && (o.side === i.side || both(o) || both(i))) s += o.mate === i || i.mate === o ? shared(close, courtOf(o, 0.1)) : shared(b, courtOf(o, room / 2));
        for (const k of keep) s += shared(b, k);
        const out = Math.max(0, 0.5 - b[0]) + Math.max(0, 0.5 - b[1]) + Math.max(0, b[2] - W + 0.5) + Math.max(0, b[3] - H + 0.5);
        return hard * (s + 4 * out);
    };
    // A plug belongs at the edge, and its first side looks out over it.
    const rim = (i) => { if (!i.edge) return 0; const b = courtOf(i); return 2.5 * Math.min(b[0] + (i.turn === 0 ? 0 : 3), H - b[3] + (i.turn === 270 ? 0 : 3), W - b[2] + (i.turn === 180 ? 0 : 3), b[1] + (i.turn === 90 ? 0 : 3)); };
    const cost = (list) => { const seen = new Set(); let s = 0; for (const i of list) { s += crowd(i) + rim(i); for (const l of of.get(i)) if (!seen.has(l)) { seen.add(l); s += length(l); } } return s; };

    // To begin with in rows, the largest first.
    let x = 1, y = 1, high = 0;
    for (const i of [...free].sort((a, b) => (b.fp.court[3] - b.fp.court[1]) - (a.fp.court[3] - a.fp.court[1]))) {
        const w = i.fp.court[2] - i.fp.court[0], h = i.fp.court[3] - i.fp.court[1];
        if (x + w > W && x > 1) { x = 1; y += high + 0.5; high = 0; }
        i.turn = i.turnFixed ? i.turn : 0; i.x = snap(Math.min(W - w / 2, x + w / 2)); i.y = snap(Math.min(H - h / 2, y + h / 2)); x += w + 0.5; high = Math.max(high, h);
    }
    const rounds = 90, moves = Math.round(effort * Math.min(900, 60 + 18 * free.length)), start = Math.max(W, H) * 0.8;
    for (let r = 0; r < rounds; r++) {
        const heat = start * 0.92 ** r, reach = Math.max(1, Math.max(W, H) * 0.6 * 0.95 ** r);
        hard = 1.5 + 60 * (r / rounds) ** 2;
        for (let m = 0; m < moves; m++) {
            const i = free[Math.floor(random() * free.length)], kind = random(), was = [i.x, i.y, i.turn], o = kind > 0.85 && free.length > 1 ? free[Math.floor(random() * free.length)] : null, list = o && o !== i ? [i, o] : [i], also = o && [o.x, o.y], before = cost(list);
            if (o) { i.x = also[0]; i.y = also[1]; o.x = was[0]; o.y = was[1]; } else if (kind < 0.2 && !i.turnFixed) i.turn = (i.turn + 90 * (1 + Math.floor(random() * 3))) % 360; else { i.x = snap(i.x + (random() * 2 - 1) * reach); i.y = snap(i.y + (random() * 2 - 1) * reach); }
            const more = cost(list) - before;
            if (more > 0 && random() >= Math.exp(-more / Math.max(1e-3, heat * 0.2))) { [i.x, i.y, i.turn] = was; if (o) [o.x, o.y] = also; if (o === i) [i.x, i.y] = was; }
        }
    }
    // What still lies on another goes to the nearest place that is free.
    const clear = (i) => { const b = courtOf(i); return b[0] >= 0.3 && b[1] >= 0.3 && b[2] <= W - 0.3 && b[3] <= H - 0.3 && !items.some((o) => o !== i && (o.side === i.side || both(o) || both(i)) && shared(b, courtOf(o)) > 0) && !keep.some((k) => shared(b, k) > 0); };
    for (let pass = 0; pass < 2; pass++) for (const i of [...free].sort((a, b) => a.fp.pads.length - b.fp.pads.length)) {
        if (clear(i)) continue;
        const [x0, y0, t0] = [i.x, i.y, i.turn];
        let best = null;
        for (let u = 0; u <= W; u += step) for (let v = 0; v <= H; v += step) { const d = Math.abs(u - x0) + Math.abs(v - y0); if (best && d + 1 >= best.d) continue; for (const t of i.turnFixed ? [t0] : [t0, (t0 + 90) % 360]) { i.x = u; i.y = v; i.turn = t; const e = d + (t === t0 ? 0 : 1); if ((!best || e < best.d) && clear(i)) best = { d: e, x: u, y: v, t }; } }
        [i.x, i.y, i.turn] = best ? [best.x, best.y, best.t] : [x0, y0, t0];
    }
    // Last of all, what serves a chip looks at every free place round it, for where its connections are shortest.
    const settle = (i, b) => {
        let best = { c: clear(i) ? cost([i]) : Infinity, x: i.x, y: i.y, t: i.turn };
        for (const t of i.turnFixed ? [i.turn] : [0, 90, 180, 270]) for (let u = snap(b[0]); u <= b[2]; u += step) for (let v = snap(b[1]); v <= b[3]; v += step) { i.x = u; i.y = v; i.turn = t; if (!clear(i)) continue; const c = cost([i]); if (c < best.c - 1e-9) best = { c, x: u, y: v, t }; }
        [i.x, i.y, i.turn] = [best.x, best.y, best.t];
        return best.c < Infinity;
    };
    for (let pass = 0; pass < 2; pass++) for (const i of free) if (i.mate) settle(i, courtOf(i.mate, 5));

    // What is still far from its pins may have another part make way, where both together then lie better. Room between
    // the parts is a wish here, and weighs less than the way of the current.
    const away = (i) => pulls.reduce((s, p) => s + (p.from[0] === i ? length({ weight: 1, pins: [p.from, p.to] }) : 0), 0), own = (i) => of.get(i).reduce((s, l) => s + length(l), 0);
    const inside = (i) => { const b = courtOf(i); return b[0] >= 0.3 && b[1] >= 0.3 && b[2] <= W - 0.3 && b[3] <= H - 0.3 && !keep.some((k) => shared(b, k) > 0); };
    const under = (i) => { const b = courtOf(i); return items.filter((o) => o !== i && (o.side === i.side || both(o) || both(i)) && shared(b, courtOf(o)) > 0); };
    const wish = hard;
    for (let pass = 0; pass < 2; pass++) for (const i of free) {
        if (!i.near || away(i) <= 11) continue;
        hard = 4;
        const b = courtOf(i.mate, 5), home = [i.x, i.y, i.turn], now = own(i), tries = [];
        for (const t of i.turnFixed ? [i.turn] : [0, 90, 180, 270]) for (let u = snap(b[0]); u <= b[2]; u += step) for (let v = snap(b[1]); v <= b[3]; v += step) {
            i.x = u; i.y = v; i.turn = t;
            if (!inside(i)) continue;
            const w = own(i);
            if (w > now - 5) continue;
            const on = under(i);
            if (on.length <= 2 && !on.some((o) => o.fixed || o === i.mate)) tries.push({ w, x: u, y: v, t, on });
        }
        [i.x, i.y, i.turn] = home;
        // Of the places that ask the same parts to go only the best few.
        const count = new Map();
        for (const k of tries.sort((p, q) => p.w - q.w)) {
            const who = k.on.map((o) => o.ref).join(), n = count.get(who) || 0;
            if (n >= 3 || count.size > 6) continue;
            count.set(who, n + 1);
            const all = [i, ...k.on], were = all.map((o) => [o.x, o.y, o.turn]), before = cost(all), round = k.on.map((o) => courtOf(o, 6));
            [i.x, i.y, i.turn] = [k.x, k.y, k.t];
            for (const o of k.on) o.x = -1e3 - o.x;
            if (k.on.every((o, j) => settle(o, round[j])) && cost(all) < before - 1) break;
            all.forEach((o, j) => { [o.x, o.y, o.turn] = were[j]; });
        }
        hard = wish;
    }
    return overlap(items, size, keep);
}

/** Pairs of parts that share room, and what is over the edge or in a place that is kept free: [{ refs, area }]. */
export function overlap(items, [W, H], keep = []) {
    const out = [];
    items.forEach((a, i) => {
        const b = courtOf(a);
        for (const o of items.slice(0, i)) { const s = o.side === a.side || o.fp.through || a.fp.through ? shared(b, courtOf(o)) : 0; if (s > 1e-6) out.push({ refs: [o.ref, a.ref], area: s }); }
        for (const k of keep) { const s = shared(b, k); if (s > 1e-6) out.push({ refs: [a.ref], area: s, what: 'hole' }); }
        if (!a.edge && (b[0] < 0 || b[1] < 0 || b[2] > W || b[3] > H)) out.push({ refs: [a.ref], area: 0, what: 'edge' });
    });
    return out;
}
