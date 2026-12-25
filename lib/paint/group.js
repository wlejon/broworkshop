// group.js — several people and the things they are at, in one place under one light: who looks at whom, who stands before
// whom, whose hand is in whose, and what is wrong with it before any of it is painted.
//
//   const g = gather(cam, [
//       { called: 'ana', age: 34, at: [-0.6, 3.4], say: 'sitting at the table, laughing', looks: 'ben', set: 'table' },
//       { called: 'ben', age: 40, at: [0.7, 3.6], say: 'standing, holding a cup', looks: 'ana' },
//       { called: 'table', thing: table({ round: true, wide: 0.8 }), at: [0, 3.2], set: 'table' },
//   ], { light: LIGHT, page: [1200, 900] });
//   console.log(g.said);   g.outline('ana');   paintGroup(p, g, { looks: { ana: {...}, ben: {...}, table: { table: '#7a5a3c' } } });
//
// Those of one `set` touch, and are worked out as one solid. `looks` is a name, 'us', or a place [across, up, away].
import { paintParts, solid } from '/lib/paint/solid.js';
import { form, sizeOf } from '/lib/paint/form.js';
import { boxOf } from '/lib/paint/painting.js';
import { glaze } from '/lib/paint/passage.js';
import { HAND } from '/lib/paint/arms.js';
import { person, paintPerson } from '/lib/paint/person.js';
import { clipped, placeIn } from '/lib/paint/space.js';
import { tonesOf } from '/lib/paint/palette.js';

/** The edges of a block between its corners, as solid.js counts them. */
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * People and things put down together. Each has `called`, `at` [across, away] and `face` (radians to our right of facing us); a person
 * has person()'s options besides, a thing its `thing` (whose `strokes` { word: { fine, length, ... } } say how that part is painted, as paintParts() takes it, and `lengthwise` that strokes lie along its limbs). With no `face` a person turns most of the way to what they look at.
 * `deepest` is how far away the ground ends (a room's back wall): no shadow goes past it.
 * `hands` [['ana', 'left', 'mia', 'right'], ...] are held, hanging, or so many metres high when a fifth says so. Gives { members, solids, outline(name), shadows, notes, said }.
 */
export function gather(cam, list, { light = [-0.55, -0.6, 0.6], hands = [], page = [1200, 900], cells = 320, deepest = Infinity } = {}) {
    const names = list.map((m) => m.called);
    if (names.some((n, i) => !n || names.indexOf(n) !== i)) throw new TypeError('everyone in a group is called something, and no two the same');
    const find = (n) => list.find((m) => m.called === n) ?? (() => { throw new Error(`nobody here is called '${n}'; there are ${names.join(', ')}`); })();
    const first = new Map(list.filter((m) => !m.thing).map((m) => [m.called, person(m)]));
    const turns = new Map(list.map((m) => {
        if (m.thing || !m.looks) return [m.called, { face: m.face ?? 0, look: m.look ?? [0, 0] }];
        const [x, z] = m.at, up = first.get(m.called).eyes, seen = first.get(m.looks), to = Array.isArray(m.looks) ? m.looks : m.looks === 'us' ? [0, cam.height, 0] : [find(m.looks).at[0], seen ? seen.eyes : 0.9, find(m.looks).at[1]];
        const yaw = Math.atan2(to[0] - x, z - to[2]), face = m.face ?? yaw * 0.7, far = Math.hypot(to[0] - x, to[2] - z);
        return [m.called, { face, look: [clamp(wrap(yaw - face), -1.25, 1.25), clamp(Math.atan2(up - to[1], far), -0.5, 0.6) * 0.85], wanted: wrap(yaw - face) }];
    }));
    // Hands that are held meet half way between the two shoulders, as low as the shorter arm lets them.
    const given = new Map(names.map((n) => [n, {}]));
    for (const [a, sa, b, sb, high = 0] of hands) {
        const place = (n, side) => { const w = first.get(n), m = find(n), q = w.joints[side].shoulder.map((v) => v * w.hm), f = turns.get(n).face; return { w, m, f, at: [m.at[0] + Math.cos(f) * q[0] + Math.sin(f) * q[2], -q[1], m.at[1] + Math.sin(f) * q[0] - Math.cos(f) * q[2]], arm: 2.36 * w.joints.K * w.hm }; };
        const p = place(a, sa), q = place(b, sb), meet = [(p.at[0] + q.at[0]) / 2, Math.max(p.at[1] - p.arm * 0.93, q.at[1] - q.arm * 0.93, 0.3, Math.min(high, p.at[1] + 0.1, q.at[1] + 0.1)), (p.at[2] + q.at[2]) / 2];
        for (const [one, n, side, other] of [[p, a, sa, q], [q, b, sb, p]]) {
            const back = 0.5 * HAND * one.w.hm, l = Math.hypot(other.at[0] - one.at[0], other.at[2] - one.at[2]) || 1, w = [meet[0] - (other.at[0] - one.at[0]) / l * back, meet[1] + (high ? 0 : back * 0.7), meet[2] - (other.at[2] - one.at[2]) / l * back], d = [w[0] - one.m.at[0], one.m.at[1] - w[2]], e = side === 'right' ? -1 : 1;
            // (Held high, hands reach straight for each other, thumbs up; hanging, they go down to where they meet.)
            const dx = (other.at[0] - one.at[0]) / l, dz = (other.at[2] - one.at[2]) / l, u = Math.cos(one.f) * dx + Math.sin(one.f) * dz, v = Math.sin(one.f) * dx - Math.cos(one.f) * dz;
            given.get(n)[side] = { at: [(Math.cos(one.f) * d[0] - Math.sin(one.f) * d[1]) / one.w.hm, -w[1] / one.w.hm, (Math.sin(one.f) * d[0] + Math.cos(one.f) * d[1]) / one.w.hm], ...(high ? { along: [u, -0.05, v], back: [e * v, -0.1, -e * u], bend: [e * 0.6, 1, -0.3] } : { along: [e * 0.6, 0.8, 0.05], back: [e * 0.3, -0.2, one === p ? 1 : -1], bend: [e * 0.4, 0, -1] }), hand: 'hold' };
        }
    }
    const refs = new Map(), sets = new Map();
    for (const m of list) { const k = m.set ?? m.called; sets.set(k, [...(sets.get(k) ?? []), m]); }
    for (const [k, ms] of sets) refs.set(k, ms.reduce((s, m) => s + m.at[1], 0) / ms.length);
    const members = list.map((m) => {
        const { face, look, wanted = 0 } = turns.get(m.called), k = m.set ?? m.called, thing = m.thing ? { ...m.thing, parts: m.thing.parts.map((q) => ({ ...q, name: `${q.name} ${m.called}` })) } : person({ ...m, look, pose: { ...m.pose, ...given.get(m.called) } });
        return { called: m.called, set: k, at: m.at, up: m.up ?? 0, face, wanted, isThing: !!m.thing, looks: m.looks, plain: thing, placed: placeIn(cam, thing, { at: m.at, face, up: m.up ?? 0, ref: refs.get(k) }) };
    });
    const solids = [...sets].map(([k, ms]) => ({ set: k, away: refs.get(k), names: ms.map((m) => m.called), s: solid(members.filter((m) => m.set === k).flatMap((m) => m.placed.parts), { cells, within: [-20, -20, page[0] + 40, page[1] + 40] }) })).sort((a, b) => b.away - a.away);
    const solidOf = (n) => solids.find((q) => q.names.includes(n)), who = (n) => members.find((m) => m.called === n), of = (n) => (name) => name !== null && name.split(' ')[1] === n;

    /** How much of someone is hidden, and their face, by those nearer or in the same solid: tried on places of their own. */
    const hidden = (m) => {
        const own = solidOf(m.called), nearer = solids.slice(solids.indexOf(own) + 1), clear = ([x, y, z]) => { const n = own.s.on(x, y); return (n === null || of(m.called)(n) || own.s.depth(x, y) <= z + 8) && nearer.every((q) => q.s.on(x, y) === null); };
        const h = m.placed.head, j = m.plain.joints, body = [j.pelvis, j.waist, j.neck, ...['right', 'left'].flatMap((s) => [j[s].shoulder, j[s].elbow, j[s].wrist, j[s].knee, j[s].ankle])].map((q) => m.placed.to(q)), face = [[0, 0.05], [-0.13, 0.03], [0.13, 0.03], [0, 0.25], [0, -0.2]].map(([x, y]) => h.to(h.on(x, y)));
        return { body: body.filter((q) => !clear(q)).length / body.length, face: face.filter((q) => !clear([q[0], q[1], q[2] + 4])).length / face.length };
    };
    const people = members.filter((m) => !m.isThing), notes = [], put = (kind, said) => notes.push({ kind, said });
    for (const m of people) {
        const h = hidden(m), [x, y] = m.placed.head.to([0, 0, 0]);
        m.hidden = h;
        if (h.face > 0.4 && Math.abs(wrap(m.face + (m.wanted || 0))) < 1.6) put('hidden', `${m.called}'s face is hidden: move them, or whoever is before them`);
        else if (h.body > 0.85) put('hidden', `${m.called} can hardly be seen`);
        if (Math.abs(m.wanted) > 1.3) put('look', `${m.called} cannot turn far enough to look at ${m.looks}: turn \`face\` by ${(m.wanted - Math.sign(m.wanted) * 0.9).toFixed(1)}`);
        if (x < 0 || y < 0 || x > page[0] || y > page[1]) put('page', `${m.called}'s head is off the page`);
    }
    if (people.length > 2) {
        const heads = people.map((m) => m.placed.head.to([0, 0, 0])), size = people.reduce((s, m) => s + m.placed.head.size, 0) / people.length, xs = heads.map((q) => q[0]).sort((a, b) => a - b), gaps = xs.slice(1).map((v, i) => v - xs[i]), mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
        if (Math.max(...heads.map((q) => q[1])) - Math.min(...heads.map((q) => q[1])) < size * 0.35) put('level', 'every head is at one height: sit someone down, or bring one nearer');
        if (gaps.every((g) => Math.abs(g - mean) < mean * 0.15)) put('spacing', `the heads are evenly spaced (${gaps.map(Math.round).join(', ')} px): draw two together`);
        if (people.every((m) => m.hidden.body < 0.05)) put('row', 'nobody overlaps anybody: let one stand partly behind another');
        if (people.every((m) => m.looks === 'us')) put('look', 'everyone looks at us, as for a photograph');
    }
    /** What someone throws on the ground, away from the light: an outline, or null where there is none on the page. */
    const shadowOf = (m) => {
        const down = -light[1];
        // (What stands on a table throws none on the ground.)
        if (down < 0.12 || (m.isThing && m.up > 0)) return null;
        const c = Math.cos(m.face), t = Math.sin(m.face), fall = ([x, y, z], r) => { const w = [m.at[0] + c * x + t * z, Math.max(0, -y), m.at[1] + t * x - c * z], k = Math.min(w[1] / down, 3), at = [w[0] - light[0] * k, Math.min(deepest, w[2] + light[2] * k)]; if (at[1] < 0.4) return null; const [u, v] = cam.at([at[0], 0, at[1]]); return [u, v, Math.max(2, r * cam.size(at[1]) * 0.62)]; };
        // (A thing or an animal throws that of each of its parts: a limb through its places, a ball as long as it is, a block by its twelve edges.)
        const j = m.plain.joints, hm = m.plain.hm, run = (l) => l.map(([q, r]) => fall(q.map((v) => v * hm), r * hm)).filter(Boolean), partsOf = () => m.plain.parts.filter((q) => !q.cut).flatMap((q) => {
            if (q.block !== undefined) return EDGES.map(([a, b]) => [q.at[a], q.at[b]].map((v) => fall(v, 0.03)).filter(Boolean));
            if (!q.r) return [q.at.map((v) => fall(v, v[3] ?? 0.02)).filter(Boolean)];
            const [c0] = q.at, long = q.r.indexOf(Math.max(...q.r)), thin = [...q.r].sort((a, b) => a - b)[1], ends = [-1, 1].map((e) => c0.map((v, i) => v + e * q.way[i][long] * Math.max(0, q.r[long] - thin)));
            return [ends.map((v) => fall(v, thin)).filter(Boolean)];
        }), limbs = m.isThing ? partsOf() : [...['right', 'left'].map((s) => run([[j[s].ankle, 0.2], [j[s].knee, 0.25], [j[s].hip, 0.35]])), run([[j.pelvis, 0.55], [j.waist, 0.5], [j.neck, 0.5], [j.head, 0.42]])];
        const box = (l) => boxOf(l.flat().length ? l.flat() : [[0, 0]]), good = limbs.filter((l) => l.length > 1);
        if (!good.length) return null;
        const [, , w, h] = box(good), o = clipped(form(good, { round: m.isThing ? 2 : 10, step: Math.max(4, Math.max(w, h) / 90) }), [[-20, -20], [page[0] + 20, -20], [page[0] + 20, page[1] + 20], [-20, page[1] + 20]]);
        return o.length > 5 && Math.abs(sizeOf(o)) > 40 ? o : null;
    };
    return {
        light, members, solids, notes, who,
        /** Someone's outline as it is seen, the largest piece of each of their parts' together: for a plan. */
        outline(n, part = null) {
            const { s } = solidOf(n) ?? find(n), mine = s.names.filter((q) => of(n)(q) && (!part || q.split(' ')[0] === part));
            if (!mine.length) throw new Error(`${n} has no '${part}'; there are ${[...new Set(s.names.filter(of(n)).map((q) => q.split(' ')[0]))].join(', ')}`);
            return s.outlineOf((q) => mine.includes(q))[0] ?? [];
        },
        shadows: () => members.map((m) => ({ called: m.called, away: m.at[1], outline: shadowOf(m) })).filter((q) => q.outline),
        said: notes.map((q) => q.said).join('\n') || 'everyone can be seen, and nothing is in a row',
    };
}

/** The way strokes go that lie along the limbs of `parts`, already placed on the page: (x, y, facing) => radians, by the nearest limb; round the form where that one points at us. */
function alongLimbs(parts) {
    const bones = parts.filter((q) => !q.cut && !q.r && q.block === undefined).flatMap((q) => q.at.slice(1).map((b, i) => [q.at[i], b]));
    return (x, y, n) => {
        let best = Infinity, way = null;
        for (const [a, b] of bones) {
            const u = b[0] - a[0], v = b[1] - a[1], l = Math.hypot(u, v), t = clamp(((x - a[0]) * u + (y - a[1]) * v) / Math.max(1e-6, l * l), 0, 1), r = a[3] + (b[3] - a[3]) * t, d = Math.hypot(x - a[0] - u * t, y - a[1] - v * t) / Math.max(1, r);
            if (d < best) { best = d; way = l > r * 0.4 ? Math.atan2(v, u) : null; }
        }
        return way ?? Math.atan2(n[1], n[0]) + Math.PI / 2;
    };
}

/**
 * All of them painted, far to near: shadows on the ground first, then each solid's things and people. `looks` { name: { word: colour } }, or for a thing that is
 * not painted as solids are (a net) a function (p, solid, member). `each` { name: { lost: 2, broad: 1.3, ... } } are options for one of them alone, `broad` how many times their usual brush.
 */
export function paintGroup(p, g, { looks, light = g.light, shade = { ultramarine: 0.7, burntSienna: 0.6 }, much = 0.32, dark = '#241c22', warm = '#fff0d6', seed = 1, each = {}, ...o } = {}) {
    if (much) for (const q of g.shadows()) glaze(p, q.outline, shade, { much, soft: 5, ...(o.layer ? { layer: o.layer } : {}) });
    for (const [i, { s, names }] of g.solids.entries()) for (const n of names.map(g.who).sort((a, b) => Number(b.isThing) - Number(a.isThing) || b.at[1] - a.at[1])) {
        const own = looks[n.called];
        if (!own) throw new Error(`looks says nothing of '${n.called}'`);
        if (typeof own === 'function') { own(p, s, n); continue; }
        const { broad = 1, ...more } = { ...o, ...each[n.called] };
        if (n.isThing) paintParts(p, s, Object.fromEntries([...new Set(n.plain.parts.map((q) => q.name))].map((name) => { const word = name.split(' ')[0], c = own[word], { lengthwise = false, fine = 1, ...how } = n.plain.strokes?.[word] ?? {}; if (!c) throw new Error(`looks gives '${n.called}' no colour for its ${word}`); return [name, { tones: Array.isArray(c) ? c : tonesOf(c, { dark, light: warm }), ...how, ...(lengthwise ? { along: alongLimbs(n.placed.parts.filter((q) => q.name === name)) } : {}), fine: fine * broad }]; })), { light, seed: seed + i, name: n.called, ...more });
        else paintPerson(p, s, n.placed, { looks: own, light, dark, warm, seed: seed + i * 7, broad, ...more });
    }
}
