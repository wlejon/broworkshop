// drawer.js — somebody who draws what is seen: what they look at and what they leave out, in what order, how patiently, and when they are called away.
//
//   import { drawn, lay } from '/lib/still/drawer.js';
//   const strokes = drawn(look(solids, { ... }), { haste: 0.7, care: { cup: 1, table: 0.4, '*': 0.6 }, order: ['cup', 'table'], patience: 22000,
//       tones: [{ from: 0.4, every: 9, turn: -0.8, zigzag: true, press: 0.4 }] });
//   lay(page, strokes, { sepia: 0.9 }, { medium: 'pencil', size: 3 });       // paper.js
//
// It gives strokes and puts nothing on a page: [{ thing, kind, tone, points: [[x, y, pressure, speed], ...] }], in the order they are made.
import { chance, even, waver } from '/lib/draw/line.js';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), long = (p) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);

/** The numbers a person is, when nothing else is said of them. */
export const PERSON = {
    haste: 0.3,      // 0 to 1: corners are cut, ends fly past or fall short, the pressure goes. Less of it, down to 0.4, on what is cared for
    tremor: 0.4,     // px a hand shakes, from one mm to the next
    wander: 1.2,     // px it strays over the length of a finger
    reach: 320,      // px drawn in one go; then it is lifted and set down again
    again: 0.1,      // how often a line is gone over a second time, beside the first
    press: 0.6,      // how hard
    drift: 3,        // px that a thing comes to stand from where it stands
    grow: 0,         // how much larger what is cared for comes out, and what is not smaller
    care: { '*': 1 },    // by thing, 0 to 1. Under a half a line is broken off, the sooner the less; 0 is not seen at all
    kinds: { mark: 0.8, shadow: 0 },    // the same by kind of line (seen.js)
    order: [],       // the things looked at first; then the rest, the most cared for first
    least: 10,       // px of the shortest line worth making; down to 0.3 of it on what is cared for
    patience: Infinity,  // px of line, all told, before they are called away. The last tenth of it is in a hurry, and the last stroke is broken off
    tones: [],       // goings over with lines where it is dark: { from, to, every, turn, or planes: [turn on what lies, on what faces us, on sides], form, zigzag, press, things, least }
    where: null,     // (x, y) => 0 to 1: how much of the page is of interest
};

/** Cuts a line where it turns sharply. */
function corners(p, sharp = 0.85) {
    const out = []; let from = 0; const turn = (i) => { const a = p[Math.max(0, i - 3)], b = p[i], c = p[Math.min(p.length - 1, i + 3)], t = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]); return Math.abs(Math.atan2(Math.sin(t), Math.cos(t))); };
    for (let i = 3; i < p.length - 3; i++) { const t = turn(i); if (t > sharp && t >= turn(i - 1) && t > turn(i + 1) && i - from > 2) { out.push(p.slice(from, i + 1)); from = i; } }
    out.push(p.slice(from)); return out;
}
/** Cuts a line into goes of about `reach` px. */
function goes(p, reach, seed) { const l = long(p), n = Math.max(1, Math.round(l / (reach * (0.75 + 0.5 * chance(seed, 1))))), out = []; for (let i = 0; i < n; i++) out.push(p.slice(Math.floor(i * (p.length - 1) / n), Math.floor((i + 1) * (p.length - 1) / n) + 1)); return out.filter((q) => q.length > 1); }

/** A line as this hand makes it. `hurry` adds to haste. */
export function made(line, h, seed, { hurry = 0, press = h.press, tone = false } = {}) {
    const haste = clamp(h.haste + hurry), l = long(line), step = Math.min(4, Math.max(1.5, l / 12)); let p = even(line, { step, smooth: Math.round(1 + haste * (tone ? 1 : 7) * (step / 4) * Math.min(1, l / 120)) }); if (p.length < 2) return null;
    // A quick hand does not stop where the thing does.
    if (!tone && l > 24) { const past = (haste * 13 * (chance(seed, 2) - 0.25)), end = (a, b) => { const d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; return [a[0] + (a[0] - b[0]) / d * past, a[1] + (a[1] - b[1]) / d * past]; }; if (past > 1) p.push(end(p.at(-1), p.at(-2))); else if (past < -1 && p.length > 8) p = p.slice(0, -1); }
    const n = p.length - 1; return p.map(([x, y], i) => { const t = i / n, a = p[Math.max(0, i - 1)], b = p[Math.min(n, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, room = Math.min(1, l / 60), off = room * (h.wander * waver(i / 16, seed) + (1 - haste * 0.6) * h.tremor * waver(i / 1.9, seed + 7)), ease = haste * 0.75, land = Math.min(1, 0.75 + t * n / 5), leave = 1 - ease * clamp((t - 0.55) / 0.45) ** 2;
        return [x - (b[1] - a[1]) / d * off, y + (b[0] - a[0]) / d * off, clamp(press * land * leave * (1 + 0.16 * waver(i / 11, seed + 3)), 0.04, 1.1), 0.5 + 2 * haste]; });
}

export function drawn(seen, person = {}, { seed = 1 } = {}) {
    const h = { ...PERSON, ...person, care: { '*': 1, ...person.care }, kinds: { ...PERSON.kinds, ...person.kinds } }, care = (thing) => h.care[thing] ?? h.care['*'], interest = h.where ?? (() => 1), out = [];
    const known = Object.keys(h.care).filter((k) => k !== '*' && k !== 'light' && !seen.things.includes(k)); if (known.length) throw new TypeError(`nothing called '${known[0]}' is seen; there are ${seen.things.join(', ')}`);
    // Where things come to stand on the page: each by itself, as they are drawn by eye and not measured.
    const stands = new Map(seen.things.map((name, i) => { const [x, y, w, k] = seen.box(name), big = clamp(1 - Math.max(w, k) / (seen.page[0] * 0.6)), c = [x + w / 2, y + k * 0.8], s = 1 + h.grow * (care(name) - 0.5) * big, a = h.drift * 0.004 * waver(i * 3.7, seed + 5) * big, dx = h.drift * waver(i * 5.1, seed) * 1.6 * big, dy = h.drift * waver(i * 4.3, seed + 2) * big; return [name, ([u, v]) => [c[0] + dx + s * ((u - c[0]) - a * (v - c[1])), c[1] + dy + s * ((v - c[1]) + a * (u - c[0]))]]; })), put = (name, p) => { const f = stands.get(name); return f ? p.map(f) : p; };
    const rank = (name) => { const i = h.order.indexOf(name); return i < 0 ? h.order.length + 1 - care(name) : i; }, things = [...new Set([...seen.things, 'light'])].filter((n) => care(n) > 0).sort((a, b) => rank(a) - rank(b)), KIND = { outline: 0, edge: 0, rim: 1, mark: 2, shadow: 3 };
    let spent = 0, n = 0; const left = () => 1 - spent / h.patience, add = (line, how) => { if (!line || left() <= 0) return; const l = long(line); if (spent + l > h.patience) { const keep = Math.max(2, Math.round(line.length * (h.patience - spent) / l)); line = line.slice(0, keep).map((p, i) => [p[0], p[1], p[2] * (1 - 0.7 * (i / keep) ** 3), p[3]]); spent = h.patience; } else spent += l; out.push({ ...how, points: line }); }, hurry = (thing) => (Number.isFinite(h.patience) ? clamp(1 - left() / 0.1) * 0.5 : 0) - h.haste * 0.6 * clamp(2 * care(thing) - 1);
    /** The stretches of a line that are of interest; and of what is cared for less, its beginning: a line is begun and let go, not dashed. */
    const kept = (p, share, id, step) => { const runs = []; let now = []; p.forEach((q, i) => { const w = clamp(interest(q[0], q[1])); if (w >= 1 || waver(i * step / 70, seed + id) * 0.5 + 0.5 < w) now.push(q); else { if (now.length > 2) runs.push(now); now = []; } }); if (now.length > 2) runs.push(now); if (share >= 0.5) return runs; return runs.map((r) => { const from = chance(seed, id, 8) < 0.5 ? r : [...r].reverse(); return from.slice(0, Math.round(r.length * clamp(share * 2 * (0.7 + 0.6 * chance(seed, id, 9))))); }).filter((r) => r.length > 2); };
    for (const thing of things) {
        const mine = seen.lines.filter((l) => l.thing === thing).map((l, i) => [l, i]).sort(([a, i], [b, j]) => KIND[a.kind] - KIND[b.kind] || b.long - a.long || i - j);
        for (const [l] of mine) { const w = care(thing) * (h.kinds[l.kind] ?? 1); const least = h.least * (1 - 0.7 * clamp(2 * care(thing) - 1)); if (w <= 0 || l.long < least) continue; const step = l.kind === 'outline' ? 4 : clamp(l.long / 60, 1, 2); for (const run of kept(even(l.points, { step, smooth: step < 4 ? 0 : 1 }), w, ++n * 13, step)) for (const side of corners(run)) for (const go of goes(side, h.reach, seed + n)) { if (long(go) < least) continue; n++; const press = h.press * (l.kind === 'mark' || l.kind === 'shadow' ? 0.6 : 1) * (0.7 + 0.3 * w), how = { thing, kind: l.kind, tone: false }; add(made(put(thing, go), h, seed + n, { hurry: hurry(thing), press }), how); if (chance(seed, n, 4) < h.again) add(made(put(thing, go).map(([x, y]) => [x + 1.6 * (chance(seed, n, 5) - 0.5) * (1 + 3 * h.haste), y + 1.6 * (chance(seed, n, 6) - 0.5) * (1 + 3 * h.haste)]), h, seed + n + 500, { hurry: hurry(thing), press: press * 0.8 }), how); } }
        for (const t of h.tones) if (!t.things || t.things.includes(thing)) for (const p of shading(seen, thing, t, seed, (x, y) => interest(x, y) * Math.min(1, care(thing) * 2))) add(made(put(thing, p), h, seed + ++n, { hurry: hurry(thing), press: (t.press ?? 0.4), tone: true }), { thing, kind: 'tone', tone: true });
    }
    return out;
}

/** Lines beside one another where a thing is darker than `from`: one by one, or run together without lifting (`zigzag`). `form` 0 to 1: how much they bend round it. */
function shading(seen, thing, { from = 0.4, to = 2, every = 8, turn = -0.8, planes = null, plane = null, form = 0, zigzag = false, least = 10, longest = 160 }, seed, interest) {
    if (planes) return planes.flatMap((turn, plane) => shading(seen, thing, { from, to, every, turn, plane, form, zigzag, least, longest }, seed + plane, interest));
    const faces = (x, y) => { const n = seen.normal(x, y); return n[1] > 0.7 ? 0 : Math.abs(n[2]) > Math.abs(n[0]) ? 1 : 2; }, b = seen.box(thing); if (!b) return []; const [x0, y0, w, h] = b, c = [x0 + w / 2, y0 + h / 2], R = Math.hypot(w, h) / 2 + every, dx = Math.cos(turn), dy = Math.sin(turn), out = [], rows = Math.ceil(R / every), STEP = 3, on = (x, y) => { if (seen.whose(x, y) !== thing || (plane !== null && faces(x, y) !== plane)) return false; const d = seen.dark(x, y); return d >= from && d < to && interest(x, y) > 0.35; }; let before = [];
    for (let j = -rows; j <= rows; j++) { const o = (j + 0.35 * (chance(seed, j, 9) - 0.5)) * every, now = []; let run = [], limit = longest * (0.7 + 0.6 * chance(seed, j, 3)); const end = () => { if (run.length * STEP >= least) now.push(run); run = []; }; for (let s = -R; s <= R; s += STEP) { const lean = form ? form * every * 1.2 * Math.sin(Math.PI * clamp((s + R) / (2 * R))) : 0, x = c[0] + dx * s - dy * (o + lean), y = c[1] + dy * s + dx * (o + lean); if (!on(x, y)) end(); else { run.push([x, y]); if (!zigzag && run.length * STEP > limit) { end(); s += every * 0.7; limit = longest * (0.7 + 0.6 * chance(seed, j, s)); } } } end();
        if (!zigzag) { out.push(...now); continue; }
        // Taken up from the line before when it lies beside it.
        const next = []; for (const r of now) { const near = before.find((q) => !q.used && Math.hypot(q.end[0] - (q.back ? r[0][0] : r.at(-1)[0]), q.end[1] - (q.back ? r[0][1] : r.at(-1)[1])) < every * 3.2), z = near ?? { points: [], back: true }; if (near) near.used = true; const line = z.back ? r : [...r].reverse(); const loose = (p, k) => p.map((v, e) => v + every * 0.9 * (chance(seed, out.length, z.points.length, k + e) - 0.5)); z.points.push(loose(line[0], 1), loose(line.at(-1), 3)); const q = { points: z.points, back: !z.back, end: line.at(-1) }; if (!near) out.push(z.points); next.push(q); } before = next; }
    return out.filter((p) => p.length > 1);
}

/**
 * A field (x, y) => 0 to 1 as a brush fills it: up to `stray` px over a border or short of it, by turns, and `soft` px from none to full.
 * For the `tone` of a wash (paper.js), so that colour does not end where the drawn line does.
 */
export function loosely(field, { stray = 5, soft = 2, long = 130, seed = 1 } = {}) { const ring = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]; return (x, y) => { const u = x + stray * (0.6 * waver(y / long + 0.31 * x / long, seed) + 0.4 * waver(y / long * 2.7, seed + 1)), v = y + stray * (0.6 * waver(x / long - 0.27 * y / long, seed + 2) + 0.4 * waver(x / long * 2.7, seed + 3)); let s = 0; for (const [a, b] of ring) s += field(u + a * soft, v + b * soft); return s / ring.length; }; }

/** The strokes on a page (paper.js), all with one paint and one point, or (stroke) => { paint, ...options } for each, null to leave it. Gives how many. */
export function lay(page, strokes, paint, o = {}) { let n = 0; for (const s of strokes) { const own = typeof paint === 'function' ? paint(s) : { paint }; if (!own) continue; const { paint: mix, ...more } = own; page.draw(s.points, mix, { straight: s.tone && s.points.length > 2, ...o, ...more, seed: ++n }); } return n; }
