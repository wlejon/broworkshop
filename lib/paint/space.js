// space.js — rooms and streets in right perspective, and people and furniture put down in them, all by one eye.
//
//   const cam = camera({ horizon: 420, center: 560, height: 1.6, focal: 950 });       // plan.js
//   const hall = room(cam, { left: -2, right: 2.4, back: 6, high: 2.7, page: [1200, 900] });
//   blockIn(p, hall.floor, ...);  const w = hall.wall('back').opening(-0.8, 0.9, 1.1, 1.3);
//   const chairThere = placeIn(cam, chair(), { at: [0.6, 4], face: 0.8 });            // furniture.js
//   const s = solid(chairThere.parts);                                               // its places are the page's px
//
// Places are in metres: across from the eye, up from the ground, away from us. A thing's own places are
// [right, down, toward us] from the ground under it, as everywhere in solid.js; a way to a light is too.
import { times, turning } from '/lib/paint/solid.js';
import { sizeOf } from '/lib/paint/form.js';
import { blockIn, grade } from '/lib/paint/passage.js';
import { chance } from '/lib/draw/line.js';

/**
 * A thing (furniture, a person) put down at [across, away], facing `face` radians to our right of straight at us, `up` off
 * the ground. Every place of it is moved to where that eye sees it, so it goes to solid() with no `at` or `scale`.
 * Things that touch go into one solid, and then need one `ref`, a distance from which depth is counted.
 */
export function placeIn(cam, thing, { at: [x, z], face = 0, up = 0, ref = z } = {}) {
    const way = turning([face]), deep = cam.size(ref);
    const world = (q) => [x + way[0][0] * q[0] + way[0][2] * q[2], q[1] - up, way[2][0] * q[0] + way[2][2] * q[2] - z];
    const away = (w) => Math.max(0.2, -w[2]), page = (w) => { const s = cam.size(away(w)); return [cam.center + w[0] * s, cam.horizon + (cam.height + w[1]) * s, (ref - away(w)) * deep]; };
    const moved = (part) => {
        const mid = world(part.at[part.at.length >> 1]), s = cam.size(away(mid));
        return {
            ...part, blend: part.blend * s, ...(part.block !== undefined ? { block: part.block * s } : {}),
            at: part.at.map((q) => { const w = world(q); return q.length > 3 ? [...page(w), q[3] * cam.size(away(w))] : page(w); }),
            // (What is right of the eye shows us more of its left side, and what is below it more of its top.)
            ...(part.r ? { r: part.r.map((v) => v * s), way: times(times(turning([Math.atan2(mid[0], away(mid)), Math.atan2(cam.height + mid[1], away(mid))]), way), part.way) } : {}),
        };
    };
    const seen = (t) => (t ? { ...t, to: (q) => page(world(t.to(q))), size: t.size * cam.size(away(world(t.to([0, 0, 0])))) } : t);
    return { ...seen(thing), parts: thing.parts.map(moved), ...(thing.head ? { head: seen(thing.head) } : {}), ...(thing.hands ? { hands: thing.hands.map(seen) } : {}), away: z, metre: deep };
}

/** An outline cut to a convex one: a wall to the page, a pane to the hole it is seen through. Empty when nothing is left. */
export function clipped(outline, to) {
    const way = Math.sign(sizeOf(to)) || 1;
    return to.reduce((line, a, i) => {
        const b = to[(i + 1) % to.length], side = ([x, y]) => ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) * way, out = [];
        line.forEach((p, k) => { const q = line[(k + 1) % line.length], d = side(p), e = side(q); if (d >= 0) out.push(p); if (d >= 0 !== e >= 0) { const t = d / (d - e); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } });
        return out;
    }, outline);
}
const pageBox = ([w, h], m = 30) => [[-m, -m], [w + m, -m], [w + m, h + m], [-m, h + m]];

/**
 * A flat wall: `side` 'back' stands across at `at` metres away, and along it is measured across; 'left' and 'right' run away
 * from us at `at` metres across, and along them is measured away. Everything it gives is cut to `page` [width, height].
 */
export function wall(cam, { side = 'back', at, page }) {
    const back = side === 'back', edge = pageBox(page), put = (u, up, deeper = 0) => cam.at(back ? [u, up, at + deeper] : [at + deeper * (side === 'left' ? -1 : 1), up, u]);
    const me = {
        side, at,
        /** A place on it: [along, up], or behind it by `deeper`. */
        on: put,
        rect: (u, up, w, h, deeper = 0) => clipped([put(u, up + h, deeper), put(u + w, up + h, deeper), put(u + w, up, deeper), put(u, up, deeper)], edge),
        /** A line on it through [along, up]. */
        line: (...places) => places.map(([u, up]) => put(u, up)),
        /**
         * A window or a door from [along, up], `w` by `h`: { outline, glass, reveal, bars, sun }. The glass stands `deep` back in
         * the wall, and `reveal` are the thicknesses of the wall that are seen; `panes` [across, down]. `sun(light)` is where
         * the light through it falls on the floor, or null; `light` as model() has it.
         */
        opening(u, up, w, h, { deep = 0.16, panes = [2, 3] } = {}) {
            const hole = [put(u, up + h), put(u + w, up + h), put(u + w, up), put(u, up)], far = [put(u, up + h, deep), put(u + w, up + h, deep), put(u + w, up, deep), put(u, up, deep)];
            const inside = (o) => clipped(clipped(o, hole), edge), kinds = ['head', 'far side', 'sill', 'near side'], reveal = hole.map((a, i) => ({ kind: kinds[i], outline: inside([a, hole[(i + 1) % 4], far[(i + 1) % 4], far[i]]) })).filter((r) => r.outline.length > 2 && Math.abs(sizeOf(r.outline)) > 6);
            const cutLine = (l) => { const thin = clipped([l[0], l[1], l[1], l[0]], hole); return thin.length > 1 ? [thin[0], thin.reduce((m, q) => (Math.hypot(q[0] - thin[0][0], q[1] - thin[0][1]) > Math.hypot(m[0] - thin[0][0], m[1] - thin[0][1]) ? q : m), thin[0])] : null; };
            const bars = [...Array.from({ length: panes[0] - 1 }, (_, i) => { const v = u + w * (i + 1) / panes[0]; return [put(v, up + h, deep), put(v, up, deep)]; }), ...Array.from({ length: panes[1] - 1 }, (_, i) => { const v = up + h * (i + 1) / panes[1]; return [put(u, v, deep), put(u + w, v, deep)]; })].map(cutLine).filter(Boolean);
            return {
                outline: clipped(hole, edge), glass: inside(far), reveal, bars, at: [u, up, w, h],
                sun(light) {
                    if (!(light[1] < -0.05)) return null;
                    const fall = (a, b) => { const s = b / -light[1], [x, z] = back ? [a, at] : [at, a]; return [x - light[0] * s, 0, z + light[2] * s]; }, foot = [fall(u, up + h), fall(u + w, up + h), fall(u + w, up), fall(u, up)];
                    const inward = back ? foot.every((q) => q[2] < at) : foot.every((q) => (side === 'left' ? q[0] > at : q[0] < at));
                    if (!inward || foot.some((q) => q[2] < 0.3)) return null;
                    const o = clipped(foot.map((q) => cam.at(q)), edge);
                    return o.length > 2 ? o : null;
                },
            };
        },
        /** Windows in rows for a house front, from `from` to `to` along it: none quite alike in what is behind them. [{ ..., row, lit }]. */
        windows({ from, to, floors = 3, first = 1, high = 2.9, every = 2.2, size = [1, 1.5], lit = 0.3, seed = 1, ...o }) {
            const n = Math.max(1, Math.floor((to - from) / every)), gap = (to - from) / n;
            return Array.from({ length: floors }, (_, r) => Array.from({ length: n }, (_, i) => ({ ...me.opening(from + gap * (i + 0.5) - size[0] / 2, first + r * high, size[0], size[1], o), row: r, lit: chance(seed, r, i) < lit }))).flat().filter((q) => q.outline.length > 2);
        },
    };
    return me;
}

/** An opening of a wall painted: the wall's thickness, the head and near side `dark`, the sill and far side `light`; then its glass, a colour or (x, y) => one; then its bars. */
export function paintOpening(p, q, { glass = '#cfdde0', frame = '#e6dfcc', light = '#d8ccb0', dark = '#6d6454', size = 9, bar = 5, seed = 1, ...o } = {}) {
    return p.passage('an opening', () => {
        for (const r of q.reveal) slab(p, r.outline, r.kind === 'sill' || r.kind === 'far side' ? light : dark, { most: Math.max(size, 14), seed, ...o });
        if (q.glass.length > 2) grade(p, q.glass, typeof glass === 'function' ? glass : () => glass, { size, angle: 1.4, long: 3, broken: 0.025, seed, name: 'glass', ...o });
        for (const l of q.bars) p.brush(l, frame, { ...o, brush: 'round', size: bar, manner: 'draw evenly' });
    });
}

/** Something flat with four corners laid whole, so that nothing shows through it: one straight stroke as wide as it is when it is thin (a step, a shutter, a sign), blocked in when it is not. */
export function slab(p, o, paint, { most = 26, over = 1, ...more } = {}) {
    if (o.length < 3) return null;
    if (o.length !== 4) {
        // (Cut by something: strokes go along its longest side and are no broader than it is, or they are a row of dots.)
        const sides = o.map((q, i) => { const r = o[(i + 1) % o.length]; return [Math.hypot(r[0] - q[0], r[1] - q[1]), Math.atan2(r[1] - q[1], r[0] - q[0])]; }), [, angle] = sides.reduce((m, q) => (q[0] > m[0] ? q : m)), area = Math.abs(sizeOf(o));
        return blockIn(p, o, paint, { size: Math.max(2.5, Math.min(Math.sqrt(area) / 4, 1.2 * area / sides.reduce((s, q) => s + q[0], 0))), angle, ...more });
    }
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [t, r, f, l] = [mid(o[0], o[1]), mid(o[1], o[2]), mid(o[2], o[3]), mid(o[3], o[0])], wide = Math.hypot(r[0] - l[0], r[1] - l[1]), high = Math.hypot(f[0] - t[0], f[1] - t[1]), thin = Math.min(wide, high);
    if (thin > most) return blockIn(p, o, paint, { size: Math.min(most, thin / 2.5), angle: high > wide ? 1.5 : 0.02, ...more });
    return p.brush(high > wide ? [t, f] : [l, r], paint, { brush: 'flat', ...more, size: Math.max(1.5, thin + over), manner: 'draw evenly' });
}

/** Stairs painted closed: each step's side, tread and riser, the farthest first, and the light along the edge of each tread. */
export function paintStairs(p, st, { tread = '#c09a6a', riser = '#7d5c42', side = '#94765a', edge = '#dcbc8c', ...o } = {}) {
    return p.passage('stairs', () => {
        for (const f of st.faces) {
            const q = f.outline;
            if (q.length !== 4) { slab(p, q, f.kind === 'tread' ? tread : f.kind === 'riser' ? riser : side, o); continue; }
            // (A tread, a riser and a side are given from the foot of one edge: turned about so that the first two corners are the upper ones.)
            slab(p, [q[1], q[2], q[3], q[0]], f.kind === 'tread' ? tread : f.kind === 'riser' ? riser : side, { over: 2.5, ...o });
            if (f.kind === 'riser') p.brush([q[1], q[2]], edge, { brush: 'round', ...o, size: Math.max(1.5, Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) * 0.12), manner: 'draw evenly' });
        }
    });
}

/** The ground between places [across, away], cut to the page. */
export const ground = (cam, places, page, up = 0) => clipped(places.map(([x, z]) => cam.at([x, up, z])), pageBox(page));

/** A room seen from inside it, its walls `left` and `right` across and `back` away: { floor, ceiling, left, right, back } outlines, `wall(name)`, `boards()` lines. */
export function room(cam, { left = -2, right = 2, back = 5, high = 2.6, near = 0.3, page }) {
    const at = { left, right, back }, walls = Object.fromEntries(Object.entries(at).map(([side, v]) => [side, wall(cam, { side, at: v, page })])), across = [[left, near], [left, back], [right, back], [right, near]];
    return {
        ...at, high,
        wall(name) { if (!walls[name]) throw new TypeError(`no wall '${name}'; there are left, right, back`); return walls[name]; },
        outlines: { ceiling: ground(cam, across, page, high), floor: ground(cam, across, page), back: walls.back.rect(left, 0, right - left, high), left: walls.left.rect(near, 0, back - near, high), right: walls.right.rect(near, 0, back - near, high) },
        /** The joints of the floor's boards, `wide` metres each, running away from us, or `across`. They close up as they go, as they should. */
        boards({ wide = 0.16, over = false } = {}) {
            const out = [], edge = pageBox(page, 0), keep = (a, b) => { const l = clipped([a, b, b, a], edge); if (l.length > 1) out.push([l[0], l[1]]); };
            if (over) for (let z = near + wide; z < back; z += wide) keep(cam.at([left, 0, z]), cam.at([right, 0, z])); else for (let x = left + wide; x < right; x += wide) keep(cam.at([x, 0, back]), cam.at([x, 0, near]));
            return out;
        },
    };
}

/**
 * Stairs from [across, away] at the middle of their foot, going up 'away' from us, or to our 'left' or 'right': the faces that
 * are seen, in the order to paint them, { kind: 'riser' | 'tread' | 'side', step, outline }, with `top` the place they come to, [across, up, away].
 */
export function stairs(cam, { at: [x, z], wide = 1, steps = 12, rise = 0.17, go = 0.28, way = 'away', page }) {
    const edge = pageBox(page), out = [], face = (kind, step, places) => { const o = clipped(places.map((q) => cam.at(q)), edge); if (o.length > 2 && Math.abs(sizeOf(o)) > 4) out.push({ kind, step, outline: o }); };
    if (way === 'away') {
        const l = x - wide / 2, r = x + wide / 2, side = l > 0 ? l : r < 0 ? r : null;
        for (let i = steps - 1; i >= 0; i--) {
            const a = z + i * go, b = a + go, y = (i + 1) * rise;
            if (side !== null) face('side', i, [[side, 0, a], [side, y, a], [side, y, b], [side, 0, b]]);
            if (y < cam.height) face('tread', i, [[l, y, a], [l, y, b], [r, y, b], [r, y, a]]);
            face('riser', i, [[l, y - rise, a], [l, y, a], [r, y, a], [r, y - rise, a]]);
        }
        return { faces: out, top: [x, steps * rise, z + steps * go] };
    }
    if (way !== 'left' && way !== 'right') throw new TypeError(`stairs go away, left or right, not '${way}'`);
    const s = way === 'right' ? 1 : -1, n = z - wide / 2, f = z + wide / 2;
    for (let i = 0; i < steps; i++) {
        const a = x + s * i * go, b = a + s * go, y = (i + 1) * rise;
        if (a * s > 0) face('riser', i, [[a, y - rise, n], [a, y, n], [a, y, f], [a, y - rise, f]]);
        if (y < cam.height) face('tread', i, [[a, y, n], [b, y, n], [b, y, f], [a, y, f]]);
        face('side', i, [[a, 0, n], [a, y, n], [b, y, n], [b, 0, n]]);
    }
    return { faces: out, top: [x + s * steps * go, steps * rise, z] };
}
