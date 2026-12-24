// engrave.js — a score laid out as a page has it: bars broken into lines and spread, beams, stems,
// and every sign in its place (slurs, loudness and the rest are marks.js).
//
//   import { engrave } from '/lib/score/engrave.js';
//   import { draw } from '/lib/score/draw.js';
//   const page = engrave(score);                 // A4 with a staff space of 1.65 mm
//   draw(ctx, page.pages[0], { scale: 12 });     // 12 px to the space
//   page.pages[0].events[3];                     // { v, i, b, x, y, heads, ... }: where each note stands
//
// All lengths are staff spaces, from the page's top left, y down.
import { glyph, brace } from './glyphs.js';
import { HEAD, STEM, clefs, headOf, headWidth, layBar } from './notes.js';
import { Sky, marks } from './marks.js';

export const A4 = { width: 127.3, height: 180, left: 10, right: 9, top: 8, bottom: 9 };
const BEAM = 0.5, STEPS = 0.75, SHARPS = [38, 35, 39, 36, 33, 37, 34], FLATS = [34, 37, 33, 36, 32, 35, 31];   // where a key's signs stand, on a g clef

const springOf = (ticks) => 3.15 * (ticks / 480) ** 0.56;

// What a bar wants: springs between its beats, and rods they may not be pushed under.
function measure(bar) {
    const { columns: cs, ticks } = bar, clear = (a, c) => {
        let need = 0; for (const s of [0, 1]) for (const p of a.boxes[s]) for (const q of c.boxes[s]) if (p[1] < q[3] + 0.08 && p[3] > q[1] - 0.08) need = Math.max(need, p[2] - q[0] + 0.3);
        return need;
    };
    const left = Math.min(0, ...cs[0].boxes.flat().map((q) => q[0])), last = cs.at(-1), wide = Math.max(...last.boxes.flat().map((q) => q[2]), 0);
    bar.lead = Math.max(1.35, 0.75 - left); bar.springs = cs.map((c, i) => springOf((cs[i + 1]?.t ?? ticks) - c.t)); bar.tail = wide + 0.7;
    bar.rods = cs.map((c, j) => cs.slice(Math.max(0, j - 6), j).map((a, i) => [Math.max(0, j - 6) + i, clear(a, c)]).filter(([, w]) => w > 0));
    if (cs.length === 1 && cs[0].events.every((o) => o.e.rest)) bar.springs[0] = 11;
    bar.wide = PULLS.map((k) => spread(bar, k).width);
    return bar;
}
const PULLS = Array.from({ length: 28 }, (_, i) => 0.2 * 30 ** (i / 27));       // how hard a line may be pulled, 0.2 to 6
function spread(bar, k) {
    const x = []; let at = bar.lead;
    bar.columns.forEach((c, j) => { if (j) { at = x[j - 1] + bar.springs[j - 1] * k; for (const [i, w] of bar.rods[j]) at = Math.max(at, x[i] + w); } x.push(at); });
    return { x, width: Math.max(at + bar.springs.at(-1) * k, at + bar.tail) };
}

const headWide = (key, time) => 0.6 + 2.75 + (key ? Math.abs(key) * (key > 0 ? 1.05 : 0.92) + 0.7 : 0.35) + (time ? 2.5 : 0);

/** Which bars go on which line: the least uneven way. */
function breakLines(bars, score, page) {
    const room = (i) => page.width - page.left - page.right - headWide(score.bars[i].key, i === 0 || score.bars[i].time + '' !== score.bars[i - 1].time + '') - (i === 0 ? page.indent : 0);
    const n = bars.length, best = [{ cost: 0, from: -1 }], rooms = bars.map((_, i) => room(i));
    for (let j = 1; j <= n; j++) {
        best[j] = { cost: Infinity }; const wide = new Float64Array(PULLS.length);
        for (let i = j - 1; i >= 0; i--) {
            for (let q = 0; q < wide.length; q++) wide[q] += bars[i].wide[q];
            const k = pull(wide, rooms[i]), bad = k < 0.62 && j - i > 1; if (bad && k < 0.4) break;
            // A last line may be loose, but a page looks finished when it is not.
            const cost = best[i].cost + Math.log(k) ** 2 * (k < 1 ? 1.6 : 1) + (bad ? 50 : 0) + (k > 2.6 && j - i < 2 && n > 1 ? 1 : 0);
            if (cost < best[j].cost) best[j] = { cost, from: i, k };
            if (score.bars[i].breaks) break;
        }
    }
    const lines = []; for (let j = n; j > 0; j = best[j].from) lines.unshift({ from: best[j].from, to: j, k: best[j].k });
    return lines;
}
function pull(wide, room) {
    if (wide[0] > room) return PULLS[0]; let q = 1; while (q < PULLS.length && wide[q] < room) q++; if (q === PULLS.length) return PULLS[q - 1];
    return PULLS[q - 1] + (PULLS[q] - PULLS[q - 1]) * (room - wide[q - 1]) / (wide[q] - wide[q - 1]);
}
/** The pull, near `k`, that makes bars just as wide as the room. */
function stretch(bars, room, k) {
    const wide = (q) => bars.reduce((s, b) => s + spread(b, q).width, 0); let lo = Math.max(0.2, k * 0.9), hi = Math.min(6, k * 1.1); if (wide(lo) > room) return lo; if (wide(hi) < room) return hi;
    for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (wide(mid) > room) hi = mid; else lo = mid; }
    return lo;
}

// A beam's slope follows its notes, by less than they move, and lies flat over a dip or a hump.
function beam(G) {
    const { os, up } = G, dir = up ? 1 : -1, near = (o) => (up ? o.heads.at(-1).y : o.heads[0].y), xs = os.map((o) => o.X + o.stemX);
    const a = near(os[0]), z = near(os.at(-1)), span = xs.at(-1) - xs[0], inner = os.slice(1, -1).map((o) => dir * near(o)), levels = Math.max(...os.map((o) => Math.log2(o.e.base) - 2));
    let rise = Math.sign(z - a) * Math.min(1.25, Math.abs(z - a) * 0.42, span * 0.16);
    if (inner.some((y) => y > Math.max(dir * a, dir * z) + 0.01) || inner.length > 1 && inner.every((y) => y >= Math.max(dir * a, dir * z) - 0.01)) rise = 0;
    rise = Math.round(rise * 4) / 4; const m = span ? rise / span : 0;
    let y = -Infinity; const least = 2.75 + (levels - 1) * 0.5;
    os.forEach((o, i) => { const t = m * (xs[i] - xs[0]); y = Math.max(y, dir * (near(o) - t) + least, -dir * t); });
    const ends = (dir * a + dir * (z - rise)) / 2 + 3.35 + (levels - 1) * 0.35; y = Math.max(y, Math.min(ends, y + 0.8));
    y = dir * Math.ceil(y * 4 - 0.01) / 4;
    G.at = (x) => y + m * (x - xs[0]); G.xs = xs; G.levels = levels; G.dir = dir;
    os.forEach((o, i) => { o.y1 = G.at(xs[i]); });
}
function beamShapes(G, put) {
    const { os, xs, dir } = G, bar = (x0, x1, level) => {
        const off = -dir * level * STEPS, [p, q] = [G.at(x0) + off, G.at(x1) + off];
        put({ k: 'poly', pts: [[x0, p], [x1, q], [x1, q - dir * BEAM], [x0, p - dir * BEAM]] });
    };
    for (let level = 0; level < G.levels; level++) {
        const has = os.map((o) => Math.log2(o.e.base) - 2 > level);
        for (let i = 0; i < os.length; i++) {
            if (!has[i]) continue; let j = i; while (has[j + 1]) j++;
            if (j > i) bar(xs[i] - STEM / 2, xs[j] + STEM / 2, level);
            else if (i === 0) bar(xs[0] - STEM / 2, xs[0] + 1.15, level); else bar(xs[i] - 1.15, xs[i] + STEM / 2, level);
            i = j;
        }
    }
}

/**
 * The score on pages: { pages: [{ width, height, items, events, systems }] }. `page` changes some of A4;
 * `measureText` is draw.js's measurer(ctx); `fit: false` keeps the staff's size whatever is left over.
 */
export function engrave(score, options = {}) {
    if (score.parts) throw new Error('engrave: a page is for piano, two staves; this score is for ' + score.parts.join(' '));
    // A few lines left for a page of their own are fetched back by a staff up to a tenth smaller.
    const bars = layBars(score), made = compose(score, options, bars); if (made.pages.length < 2 || made.pages.at(-1).systems.length > 2 || options.fit === false) return made;
    for (const k of [1.025, 1.05, 1.075, 1.1]) { const p = { ...A4, ...options.page }, tighter = compose(score, { ...options, page: { ...p, width: p.width * k, height: p.height * k } }, bars); if (tighter.pages.length < made.pages.length) return tighter; }
    return made;
}
function layBars(score) { const clef = clefs(score), state = { last: [new Map(), new Map()], ties: {} }; return score.bars.map((_, b) => measure(layBar(score, b, clef[b], state))); }
function compose(score, { page: sheet = {}, measureText = null } = {}, bars) {
    const page = { ...A4, indent: 0, ...sheet }, clef = clefs(score), lines = breakLines(bars, score, page);
    const systems = lines.map((l, n) => layLine(score, bars, clef, l, n, page, measureText)), pages = [];
    // Down the page: as many lines as go on it, and what is left over shared between them.
    // A line comes as near the one before as their ink lets it, not as their tallest signs would.
    const top = page.top + (score.title ? 12.5 : score.tempo.words ? 5 : 2), floor = page.height - page.bottom, after = (a, c) => Math.max(9.5, c.sky[0].over(a.sky[1]) + 1.1);
    let run = [], y = top;                       // y: the upper staff's middle line, once a line is in the run
    const flush = (full) => {
        if (!run.length) return; const start = (pages.length ? page.top + 2 : top) + run[0].up + 2, P = { width: page.width, height: page.height, items: [], events: [], systems: [] };
        const last = run.reduce((at, q, i) => at + (i ? after(run[i - 1], q) + run[i - 1].gap + 4 : 0), start), spare = floor - last - run.at(-1).gap - 6 - run.at(-1).down;
        const each = run.length > 1 ? Math.min(full ? 99 : 5, Math.max(0, spare / (run.length - 1))) : 0; let at = start;
        run.forEach((q, i) => { if (i) at += after(run[i - 1], q) + run[i - 1].gap + 4 + each; place(P, q, at); });
        if (!pages.length) heading(P, score, page); pages.push(P); run = [];
    };
    for (const q of systems) {
        let at = run.length ? y + run.at(-1).gap + 4 + after(run.at(-1), q) : (pages.length ? page.top + 2 : top) + q.up + 2;
        if (run.length && at + q.gap + 6 + q.down > floor) { flush(true); at = page.top + 4 + q.up; } run.push(q); y = at;
    }
    flush(y > floor * 0.7); return { pages, score };
}

function layLine(score, bars, clef, line, n, page, measureText) {
    const S = { pickup: !!score.bars[0].pickup, from: line.from, to: line.to, staves: [[], []], sky: [new Sky(), new Sky()], events: [], bars: [], left: page.left + (n === 0 ? page.indent : 0), right: page.width - page.right, n };
    const put = (staff) => (it) => { S.staves[staff].push(it); return it; }, first = score.bars[line.from], timed = line.from === 0 || first.time + '' !== score.bars[line.from - 1].time + '';
    let x = S.left; const width = S.right - S.left; S.width = width;
    for (const s of [0, 1]) {
        const c = clef[line.from].start[s], p = put(s); p({ k: 'staff', x0: S.left, x1: S.right });
        const sign = (name, gx, y, k = 1) => { const g = glyph(name).box; S.sky[s].box(gx + g[0] * k, y + g[1] * k, gx + g[2] * k, y + g[3] * k); return p({ k: 'glyph', name, x: gx, y, s: k }); };
        let gx = S.left + 0.6; sign('clef.' + c, gx, c === 'g' ? -1 : 1); gx += 3.35;
        for (let i = 0; i < Math.abs(first.key); i++) { const at = (first.key > 0 ? SHARPS : FLATS)[i]; sign('acc.' + (first.key > 0 ? 1 : -1), gx, (at - 34) / 2 - (c === 'f' ? 1 : 0)); gx += first.key > 0 ? 1.05 : 0.92; }
        if (first.key) gx += 0.35;
        if (timed) [String(first.time[0]), String(first.time[1])].forEach((t, i) => { const w = [...t].reduce((a, d) => a + glyph('time.' + d).box[2] + 0.1, -0.1); let dx = gx + (1.7 - Math.min(w, 1.7)) / 2; for (const d of t) { sign('time.' + d, dx, i ? -1 : 1); dx += glyph('time.' + d).box[2] + 0.1; } });
    }
    x += headWide(first.key, timed);
    const some = bars.slice(line.from, line.to); const k = stretch(some, S.right - x, line.k), wide = some.reduce((s, b) => s + spread(b, k).width, 0), squeeze = Math.min(1, (S.right - x) / wide);
    some.forEach((bar, i) => {
        const at = spread(bar, k), b = line.from + i, info = score.bars[b]; const X0 = x; S.bars.push({ b, x0: X0, x1: X0 + at.width * squeeze, ticks: bar.ticks, columns: bar.columns.map((c, j) => [c.t, X0 + at.x[j] * squeeze]) });
        bar.columns.forEach((c, j) => { c.x = X0 + at.x[j] * squeeze; for (const o of c.events) { o.X = c.x; if (o.wholeBar) o.X = X0 + at.width * squeeze / 2 - 0.56 + (info.repeat ? 0.6 : 0); S.events.push(o); } });
        for (const G of bar.groups) beam(G);
        for (const c of bar.columns) notes(c, S, put);
        for (const G of bar.groups) { const s = G.os[0].staff; beamShapes(G, put(s)); for (let q = 0; q + 1 < G.xs.length; q++) S.sky[s].line(G.xs[q], G.at(G.xs[q]), G.xs[q + 1], G.at(G.xs[q + 1])); }
        x += at.width * squeeze; S.bars.at(-1).end = info.end; S.bars.at(-1).repeat = info.repeat;
    });
    marks(S, score, put, measureText);
    return S;
}

function notes(col, S, put) {
    for (const a of col.accs ?? []) { put(a.staff)({ k: 'glyph', name: 'acc.' + a.alter, x: col.x + a.x, y: a.y, s: 1, o: a.o }); const g = glyph('acc.' + a.alter).box; S.sky[a.staff].box(col.x + a.x, a.y + g[1], col.x + a.x + g[2], a.y + g[3]); }
    for (const c of col.clefs ?? []) put(c.staff)({ k: 'glyph', name: 'clef.' + c.clef, x: col.x + c.x, y: c.clef === 'g' ? -1 : 1, s: 0.72 });
    for (const o of col.events) {
        const p = put(o.staff), sky = S.sky[o.staff], { e } = o; if (e.hidden) continue;
        for (const d of o.dots) p({ k: 'glyph', name: 'dot', x: o.X + d.x, y: d.y, s: 1, o }), sky.box(o.X + d.x, d.y - 0.25, o.X + d.x + 0.45, d.y + 0.25);
        if (e.rest) { const g = glyph(o.sign).box; p({ k: 'glyph', name: o.sign, x: o.X, y: o.y, s: 1, o }); sky.box(o.X, o.y + g[1], o.X + g[2], o.y + g[3]); continue; }
        const w = headWidth(e);
        for (const h of o.heads) {
            for (let y = 3; y <= Math.abs(h.y) + 0.01; y++) p({ k: 'line', x0: o.X + h.x - 0.32, x1: o.X + h.x + w + 0.32, y0: Math.sign(h.y) * y, y1: Math.sign(h.y) * y, w: 0.16 });
            p({ k: 'glyph', name: headOf(e), x: o.X + h.x, y: h.y, s: 1, o, h }); sky.box(o.X + h.x, h.y - 0.5, o.X + h.x + w, h.y + 0.5);
        }
        if (e.base > 1) {
            const x = o.X + o.stemX, dir = o.up ? 1 : -1; p({ k: 'line', x0: x, x1: x, y0: o.y0 + dir * 0.12, y1: o.y1 - (o.group ? dir * 0.1 : 0), w: STEM, o }); sky.box(x - 0.06, Math.min(o.y0, o.y1), x + 0.06, Math.max(o.y0, o.y1));
            if (o.flag) { p({ k: 'glyph', name: o.flag, x: x - STEM / 2, y: o.y1, s: 1, o }); const g = glyph(o.flag).box; sky.box(x, o.y1 + g[1], x + g[2], o.y1 + g[3]); }
        }
        if (o.arp !== undefined) {
            // Up through both hands when both roll.
            const lo = o.heads[0].y - 0.5, hi = o.heads.at(-1).y + 0.5; for (let y = lo; y < hi - 0.3; y += 1) p({ k: 'glyph', name: 'wave', x: o.X + o.arp, y, s: 1, o });
        }
        const k = 0.62, gs = o.grace;
        gs.forEach((g, i) => {
            const x = o.X + g.x, sx = x + HEAD * k - 0.05; p({ k: 'glyph', name: 'head.black', x, y: g.y, s: k, o });
            if (g.acc !== null) p({ k: 'glyph', name: 'acc.' + g.acc, x: o.X + g.ax, y: g.y, s: k, o });
            for (let y = 3; y <= Math.abs(g.y) + 0.01; y++) p({ k: 'line', x0: x - 0.22, x1: x + HEAD * k + 0.22, y0: Math.sign(g.y) * y, y1: Math.sign(g.y) * y, w: 0.13 });
            const top = Math.max(...gs.map((q) => q.y)) + 2.3; p({ k: 'line', x0: sx, x1: sx, y0: g.y + 0.1, y1: top, w: 0.09, o }); sky.box(x, g.y - 0.3, sx, top);
            if (gs.length === 1) { p({ k: 'glyph', name: 'flag.8', x: sx - 0.04, y: top, s: k, o }); p({ k: 'line', x0: sx - 0.42, y0: top - 1.25, x1: sx + 0.62, y1: top - 0.45, w: 0.1 }); }
            else if (i === 0) { const x1 = o.X + gs.at(-1).x + HEAD * k; for (const q of [0, 0.5]) p({ k: 'poly', pts: [[sx - 0.05, top - q], [x1, top - q], [x1, top - q - 0.32], [sx - 0.05, top - q - 0.32]] }); }
        });
    }
}

// A line's staves put on the page, and what goes through both: bar lines, the brace.
function place(P, S, y) {
    const Y = [y, y + S.gap + 4], out = P.items; S.Y = Y;
    for (const s of [0, 1]) for (const it of S.staves[s]) {
        const y = Y[s], m = { ...it };
        if (it.k === 'staff') { for (let i = -2; i <= 2; i++) out.push({ k: 'line', x0: it.x0, x1: it.x1, y0: y + i, y1: y + i, w: 0.1, staff: true }); continue; }
        if (it.k === 'glyph' || it.k === 'text') m.y = y - it.y; else if (it.k === 'line') { m.y0 = y - it.y0; m.y1 = y - it.y1; } else m.pts = it.pts.map(([a, b]) => [a, y - b]);
        out.push(m);
    }
    const [a, z] = [Y[0] - 2.05, Y[1] + 2.05], bar = (x, w) => out.push({ k: 'line', x0: x, x1: x, y0: a, y1: z, w }), dots = (x) => { for (const y of Y) for (const d of [-0.5, 0.5]) out.push({ k: 'glyph', name: 'dot', x, y: y + d, s: 1 }); };
    bar(S.left, 0.16); const b = brace(z - a, 1.15); out.push({ k: 'path', d: b.d, x: S.left - 1.45, y: a, s: 1 });
    S.bars.forEach((q, i) => {
        const x = q.x1, next = S.bars[i + 1]?.repeat;
        if (q.repeat) { if (!i) { bar(q.x0 - 0.1, 0.16); } bar(q.x0 + 0.3, 0.5); dots(q.x0 + 0.95); }
        if (q.end === '||') { bar(x - 0.55, 0.16); bar(x - 0.08, 0.16); } else if (q.end === '|]' || q.end === ':|') { bar(x - 0.85, 0.16); bar(x - 0.25, 0.5); if (q.end === ':|') dots(x - 1.6); } else if (!next) bar(x - 0.08, 0.16);
        const number = P.items && q === S.bars[0] && q.b > 0 ? q.b + (S.pickup ? 0 : 1) : 0; if (number) out.push({ k: 'text', text: String(number), x: S.left + 0.1, y: Y[0] - 5.1 - Math.max(0, S.sky[0].top(S.left, S.left + 2.2) - 4.6), size: 1.75, font: 'italic' });
    });
    P.systems.push(S); for (const o of S.events) { o.system = P.systems.length - 1; o.Y = Y[o.staff]; P.events.push(o); }
}
function heading(P, score, page) {
    const mid = page.width / 2, out = P.items, S = P.systems[0];
    if (score.title) out.push({ k: 'text', text: score.title, x: mid, y: page.top + 4, size: 5.4, font: 'title', align: 'center' });
    if (score.subtitle) out.push({ k: 'text', text: score.subtitle, x: mid, y: page.top + 7, size: 2.2, font: 'italic', align: 'center' });
    if (score.by) out.push({ k: 'text', text: score.by, x: page.width - page.right, y: page.top + 9.2, size: 2.1, font: 'roman', align: 'right' });
    if (S.tempo) for (const t of S.tempo) out.push({ ...t, y: S.Y[0] - t.y });
}
