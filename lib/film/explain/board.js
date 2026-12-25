// board.js — draws a plan (plan.js) at any second: a board on which a hand draws boxes and arrows and writes on them.
//
//   // my-board.js, a module that a film's clip names, when there are drawings or figures of your own
//   export const board = boardOf({
//       theme: 'slate',
//       drawings: { sky: { size: [1720, 700], draw(ctx, { t, v, ink, theme }) { ... v.sun ... }, places: { sun: (v) => [x, y] } } },
//       figures: { cost: (theme) => figure(rows, { ..., theme, size: { width: 1400, height: 700, text: 36 } }) },
//       key: 'name',                                  // the column by which rows of two figures are the same
//   });
//   export const draw = board.draw;
//
// A drawing is about its own [0, 0] to `size`; `v` are its numbers as they are now, 0 where nothing was said. `places` are where
// things can be put with `at`. This module on its own is a board with neither. `params` of a clip are what
// explain() puts there: { title, begins, acts, words }.

import { chance, fill, handLine, ink } from '../../draw/line.js';
import { transition } from '../../figure/index.js';
import { alongPoly, dist, lengthOf } from '../../diagram/geometry.js';
import { paperOver } from '../animate/texture.js';
import { ease, hex } from '../ease.js';
import { fontAt, once, progress } from '../motion/common.js';
import { TEXT, fitted, widthOf } from './place.js';
import { TIME, planOf } from './plan.js';

/** Grounds, inks, and the fill of each tone. `on` is the ink of what is written on a tone that wants another. */
export const BOARDS = {
    paper: {
        dark: false, ground: '#f6f1e6', ink: '#232a36', quiet: '#6d7078', accent: '#d2452a', onAccent: '#ffffff',
        tones: { plain: '#fffdf8', blue: '#a8cdf0', amber: '#ffd078', green: '#aadcb0', red: '#f8a897', purple: '#cfbcf2', grey: '#dcd8cd', dark: '#232a36' }, on: { dark: '#f6f1e6' },
    },
    slate: {
        dark: true, ground: '#1c2933', ink: '#f3eee1', quiet: '#a7b4bb', accent: '#ffc94d', onAccent: '#1c2933',
        tones: { plain: '#2c3d4a', blue: '#2c679b', amber: '#9a660c', green: '#2a7449', red: '#a9402b', purple: '#694c9f', grey: '#44535e', dark: '#f3eee1' }, on: { dark: '#1c2933' },
    },
};
const PALE = 0.26, W = 1920;

const mixed = (a, b, u) => { if (u >= 1 || a === b) return b; const x = hex(a), y = hex(b); return `rgb(${[0, 1, 2].map((i) => Math.round(x[i] + (y[i] - x[i]) * u)).join(',')})`; };
const lastBy = (list, t) => { for (let i = list.length - 1; i >= 0; i--) if (list[i].at <= t) return i; return -1; };
const lerp = (a, b, u) => a + (b - a) * u;

// ── Shapes, about their middle ──────────────────────────────────────────────

function rounded(w, h, r) {
    const out = [], x = w / 2 - r, y = h / 2 - r;
    for (const [cx, cy, a] of [[x, -y, -90], [x, y, 0], [-x, y, 90], [-x, -y, 180]]) for (let i = 0; i <= 6; i++) { const q = (a + i * 15) * Math.PI / 180; out.push([cx + r * Math.cos(q), cy + r * Math.sin(q)]); }
    return out;
}
const oval = (w, h, from = 0, to = 360, n = 48) => Array.from({ length: n + 1 }, (_, i) => { const a = (from + (to - from) * i / n) * Math.PI / 180; return [w / 2 * Math.cos(a), h / 2 * Math.sin(a)]; });
const LID = 34, roomIn = (shape, w) => (shape === 'diamond' ? w * 0.34 : 18), larger = (k) => Math.max(1, Math.min(1.6, k));

/** A shape's outline, and lines within it. */
export function outlineFor(shape, w, h) {
    if (shape === 'pill') return [rounded(w, h, h / 2 - 0.5)];
    if (shape === 'circle') return [oval(w, h, -90, 268)];
    if (shape === 'diamond') return [[[0, -h / 2], [w / 2, 0], [0, h / 2], [-w / 2, 0]]];
    if (shape === 'cylinder') {
        const at = (list, y) => list.map(([x, q]) => [x, q + y]), y = h / 2 - LID / 2;
        return [[...at(oval(w, LID, 180, 360, 24), -y), ...at(oval(w, LID, 0, 180, 24), y)], at(oval(w, LID, 180, 0, 24), -y)];
    }
    return [rounded(w, h, Math.min(14, h / 2 - 0.5))];
}

/** The first part of a line, `u` of its length, closed first when it is a shape's. */
function part(points, u, closed = false) {
    const p = closed ? [...points, points[0], points[1]] : points;
    if (u >= 1) return p;
    let left = lengthOf(p) * u;
    const out = [p[0]];
    for (let i = 1; i < p.length; i++) {
        const l = dist(p[i - 1], p[i]);
        if (l >= left) { const q = l ? left / l : 0; out.push([lerp(p[i - 1][0], p[i][0], q), lerp(p[i - 1][1], p[i][1], q)]); return out; }
        left -= l; out.push(p[i]);
    }
    return out;
}

// ── The board ───────────────────────────────────────────────────────────────

/** A board with drawings and figures: { draw, plan(params), places, theme, small(params) }. See the head of this file. */
export function boardOf({ drawings = {}, figures = {}, key = null, theme = 'paper' } = {}) {
    const look = typeof theme === 'string' ? BOARDS[theme] : { ...BOARDS[theme.base || 'paper'], ...theme };
    if (!look) throw new Error(`explain: no board "${theme}"; there are ${Object.keys(BOARDS).join(', ')}, or an object`);
    const own = (list, name, what) => list[name] || (() => { throw new Error(`there is no ${what} "${name}"; there is ${Object.keys(list).join(', ') || 'none'}`); })();
    const made = new Map(), stills = new Map(), changes = new Map();
    // What lib/figure is to draw with, for a figure to lie on the board as if drawn there.
    const inks = { base: look.dark ? 'dark' : 'light', bg: look.ground, ink: look.ink, muted: look.ink };
    const figureOf = (name) => { if (!made.has(name)) made.set(name, own(figures, name, 'figure')(inks)); return made.get(name); };
    const places = {
        sizeOfDraw: (name) => own(drawings, name, 'drawing').size || [1720, 700],
        sizeOfFigure: (name) => { const { width, height } = figureOf(name).drawn; return [width, height]; },
        anchor: (name, point, values) => { const p = (own(drawings, name, 'drawing').places || {})[point]; return p ? p(numbers(values)) : null; },
    };
    const plan = once((params) => planOf(params, places), 4);
    const toneOf = (say) => look.tones[say.tone || 'plain'], onOf = (say) => look.on[say.tone] || look.ink;
    return { draw: (ctx, info) => paint(ctx, info, plan(info.params)), plan, places, theme: look, small };

    /**
     * What is written smaller than `least` px of a picture 1080 high, on things and in figures: [{ at, text, px }], the smallest first.
     * (What a drawing of your own writes is seen by checkFilm.)
     */
    function small(params, least = 28) {
        const p = plan(params), found = new Map(), say = (at, text, px) => { const had = found.get(text); if (px < least - 0.01 && (!had || px < had.px)) found.set(text, { at, text, px }); };
        const scan = (list, f) => { for (const i of list) if (i.k === 'group') scan(i.items, f); else if (i.k === 'text') f(i); };
        for (const item of p.items.values()) {
            // Each size it has had, with what it said while it had that.
            const sizes = [{ at: item.enter, g: item.moves.length ? item.moves[0].from : item.at }, ...item.moves.map((m) => ({ at: m.at + m.long, g: m.to }))], until = (list, i) => (list[i + 1] ? list[i + 1].at : item.leave);
            sizes.forEach(({ at, g }, i) => {
                if (item.kind === 'draw') return;
                if (item.kind === 'figure') for (const name of new Set([item.morphs.length ? item.morphs[0].from : item.name, ...item.morphs.map((m) => m.to)])) { const { items, width } = figureOf(name).drawn; scan(items, (q) => say(at, q.text, q.size * g.w / width)); }
                else item.says.forEach((s, j) => {
                    if (s.at >= until(sizes, i) || until(item.says, j) <= at) return;
                    if (item.kind === 'number') say(at, s.label, TEXT.number * g.k);
                    else if (item.kind === 'edge') say(at, s.label, TEXT.label * g.k);
                    else { const { rows, q } = fitted(s, g, item.kind === 'node' ? roomIn(s.shape, g.w) : 20); for (const [text, px] of rows) say(Math.max(at, s.at), text, px * q); }
                });
            });
        }
        return [...found.values()].sort((a, b) => a.px - b.px);
    }

    function paint(ctx, { t, width, height }, p) {
        ctx.save();
        ctx.fillStyle = look.ground;
        ctx.fillRect(0, 0, width, height);
        ctx.scale(width / W, width / W);
        ctx.lineJoin = 'round';
        heading(ctx, p, t);
        const m = lastBy(p.marks, t), now = { p, t, mark: p.marks[m] || null, before: p.marks[m - 1] || null };
        const seen = [...p.items.values()].filter((i) => t >= i.enter && t < i.leave + TIME.leave), order = { draw: 0, figure: 0, cell: 1, number: 1, edge: 2, node: 3 };
        // What moves goes over what stands still.
        const moving = (i) => { const q = i.moves[lastBy(i.moves, t)]; return q && t < q.at + q.long ? 0.5 : 0; };
        for (const item of seen.map((i) => [order[i.kind] + moving(i), i]).sort((a, b) => a[0] - b[0]).map((x) => x[1])) {
            ctx.save();
            ctx.globalAlpha = (1 - progress(t, item.leave, TIME.leave, 'inOut')) * litOf(item, now);
            ({ draw: drawing, figure: chart, cell, number, edge, node })[item.kind](ctx, item, now);
            ctx.restore();
        }
        for (const s of p.sends) if (t >= s.at && t < s.at + s.long) sent(ctx, s, now);
        ctx.restore();
        paperOver(ctx, width, height, { strong: look.dark ? 0.14 : 0.26, size: width / W });
    }

    // Large while nothing else is there, then over the board.
    function heading(ctx, { title, begins }, t) {
        if (!title) return;
        const big = Math.min(150, 150 * 1640 / widthOf(title, 150, 800)), wide = widthOf(title, big, 800), u = progress(t, begins - 0.75, 0.7, 'inOutCubic'), k = lerp(1, 54 / big, u);
        ctx.save();
        ctx.translate(lerp(W / 2 - wide / 2, 100, u), lerp(480, 88, u));
        ctx.scale(k, k);
        ctx.fillStyle = look.ink;
        write(ctx, title, 0, 0, { px: big, weight: 800, shown: (t - 0.15) / 0.035 });
        ctx.restore();
        const line = progress(t, 0.3 + title.length * 0.035, 0.4, 'inOut') * (1 - progress(t, begins - 0.8, 0.25));
        if (line > 0.02) ink(ctx, [[W / 2 - wide / 2, 590], [W / 2 - wide / 2 + wide * line, 582]], { width: 12, color: look.accent, seed: 4, wander: 3, taper: 0.1 });
    }

    // Pale while others are marked; what came after a mark is not pale.
    function litOf(item, { t, mark, before }) {
        const pale = item.kind === 'draw' || item.kind === 'figure' ? 0.42 : PALE, of = (m) => (!m || !m.keys || item.enter >= m.at || m.keys.includes(item.key) ? 1 : pale);
        return mark ? lerp(of(before), of(mark), progress(t, mark.at, TIME.mark, 'inOut')) : 1;
    }

    /** Where a thing is now. */
    function placeOf(item, now) {
        const i = lastBy(item.moves, now.t), m = item.moves[i];
        const pinned = (g) => (g.pin ? { ...g, ...pinAt(g.pin, now, g) } : g);
        if (!m) return pinned(item.moves.length ? item.moves[0].from : item.at);
        const u = progress(now.t, m.at, m.long, 'inOutCubic');
        if (u >= 1) return pinned(m.to);
        const a = pinned(m.from), b = pinned(m.to), out = { ...b, k: lerp(a.k, b.k, u), x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) - m.arc * Math.sin(Math.PI * u) };
        if (b.w !== undefined) { out.w = lerp(a.w, b.w, u); out.h = lerp(a.h, b.h, u); }
        if (b.pts) out.pts = b.pts.map(([x, y], j) => [lerp(a.pts[j][0], x, u), lerp(a.pts[j][1], y, u)]);
        return out;
    }
    function pinAt({ key: k, point }, now, otherwise) {
        const d = now.p.items.get(k);
        if (!d) return otherwise;
        const g = placeOf(d, now), at = places.anchor(d.name, point, valuesOf(d, now.t)), [w, h] = places.sizeOfDraw(d.name);
        return at ? { x: g.x + (at[0] - w / 2) * g.w / w, y: g.y + (at[1] - h / 2) * g.h / h } : otherwise;
    }

    // ── Things ──────────────────────────────────────────────────────────────

    /** A line of text from its left end, as far as `shown` letters; the last of them is coming. */
    function write(ctx, text, x, y, { px, weight = TEXT.weight, shown = Infinity }) {
        const n = Math.floor(shown), alpha = ctx.globalAlpha;
        if (shown <= 0) return;
        ctx.font = fontAt(px, { weight });
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        if (n > 0) ctx.fillText(text.slice(0, n), x, y);
        if (n < text.length && text[n] !== ' ') { ctx.globalAlpha = alpha * (shown - n); ctx.fillText(text[n], x + (n ? ctx.measureText(text.slice(0, n)).width : 0), y); ctx.globalAlpha = alpha; }
    }

    // What a thing says and how it looks: now, and before that.
    function saysOf(item, t) {
        const i = Math.max(0, lastBy(item.says, t)), say = item.says[i], old = i ? item.says[i - 1] : null, same = !!old && old.label === say.label && old.detail === say.detail;
        return { say, old, same, shown: same || !say.long ? Infinity : (t - say.at) / TIME.letter, u: old ? progress(t, say.at, TIME.look, 'inOut') : 1 };
    }

    function words(ctx, say, { w, h, k }, { shown = Infinity, color, room = 20, lift = 0 }) {
        if (!say.label && !say.detail) return;
        const { rows, q } = fitted(say, { w, h, k }, room);
        let y = -rows.reduce((s, r) => s + r[1] * 1.18, 0) * q / 2 + lift, before = 0;
        ctx.fillStyle = color;
        for (const [s, px, weight] of rows) { y += px * 1.18 * q / 2; write(ctx, s, -widthOf(s, px, weight) * q / 2, y, { px: px * q, weight, shown: shown - before }); y += px * 1.18 * q / 2; before += s.length; }
    }

    function node(ctx, item, now) {
        const g = placeOf(item, now), { say, old, same, shown, u } = saysOf(item, now.t), come = progress(now.t, item.enter, TIME.box, 'inOut'), seed = seedOf(item.key), shape = say.shape || 'box';
        ctx.translate(g.x, g.y);
        if (shape !== 'text') {
            const [edge, ...more] = outlineFor(shape, g.w, g.h), alpha = ctx.globalAlpha;
            ctx.globalAlpha = alpha * smoothed(come * 1.6 - 0.6);
            fill(ctx, edge, old ? mixed(toneOf(old), toneOf(say), u) : toneOf(say), { seed, loose: 2.4 });
            ctx.globalAlpha = alpha;
            handLine(ctx, part(edge, come, true), { width: 5, color: look.ink, seed, wander: 1.5 });
            if (come >= 1) for (const l of more) handLine(ctx, l, { width: 4, color: look.ink, seed: seed + 1, wander: 1 });
        }
        const lift = shape === 'cylinder' ? LID / 2 : 0, room = roomIn(shape, g.w);
        if (old && !same && u < 1) { ctx.save(); ctx.globalAlpha *= 1 - u; words(ctx, old, g, { color: onOf(old), lift, room }); ctx.restore(); }
        words(ctx, say, g, { shown, color: old ? mixed(onOf(old), onOf(say), u) : onOf(say), lift, room });
    }

    function cell(ctx, item, now) {
        const g = placeOf(item, now), { say, old, same, shown, u } = saysOf(item, now.t), come = progress(now.t, item.enter, 0.3, 'inOut'), seed = seedOf(item.key);
        ctx.translate(g.x, g.y);
        const edge = rounded(g.w - 8, g.h, 8);
        ctx.save();
        ctx.globalAlpha *= come * (look.dark ? 0.45 : 0.6);
        fill(ctx, edge, look.tones.plain, { seed, loose: 1.5 });
        ctx.restore();
        handLine(ctx, part(edge, come, true), { width: 3.4, color: look.quiet, seed, wander: 1.2 });
        if (old && !same && u < 1) { ctx.save(); ctx.globalAlpha *= 1 - u; words(ctx, old, g, { color: look.ink }); ctx.restore(); }
        words(ctx, say, g, { shown, color: look.ink });
    }

    function number(ctx, item, now) {
        const g = placeOf(item, now), px = TEXT.number * g.k;
        ctx.globalAlpha *= progress(now.t, item.enter, 0.3);
        ctx.fillStyle = look.ink;
        write(ctx, item.at.text, g.x - widthOf(item.at.text, px) / 2, g.y, { px });
    }

    function edge(ctx, item, now) {
        const g = placeOf(item, now), come = progress(now.t, item.enter, TIME.edge, 'inOut'), pts = part(g.pts, come), seed = seedOf(item.key), long = lengthOf(pts);
        if (long < 4) return;
        const head = item.line === '--' ? 0 : Math.min(26 * larger(g.k), long * 0.6);
        if (item.line === '-->') for (let at = 0; at < long - head * 0.7; at += 26) ink(ctx, [0, 5, 10, 15].map((q) => alongPoly(pts, Math.min(long, at + q)).slice(0, 2)), { width: 5, color: look.ink, seed: seed + at, wander: 0, taper: 0.1 });
        else handLine(ctx, head ? part(pts, Math.max(0.05, 1 - head * 0.6 / long)) : pts, { width: 5, color: look.ink, seed, wander: 1.6, reach: 420 });
        if (head) {
            const [x, y] = pts[pts.length - 1], [bx, by] = alongPoly(pts, long - head), l = Math.hypot(x - bx, y - by) || 1, ux = (x - bx) / l, uy = (y - by) / l, side = head * 0.5;
            fill(ctx, [[x, y], [x - ux * head - uy * side, y - uy * head + ux * side], [x - ux * head * 0.78, y - uy * head * 0.78], [x - ux * head + uy * side, y - uy * head - ux * side]], look.ink, { seed, loose: 1 });
        }
        if (!item.says.length || now.t < item.says[0].at) return;
        const { say, shown } = saysOf(item, now.t), px = TEXT.label * g.k, wide = widthOf(say.label, px, 550), n = Math.min(1, shown / Math.max(1, say.label.length));
        ctx.fillStyle = look.ground;
        ctx.fillRect(g.x - wide / 2 - 8, g.y - px * 0.6, (wide + 16) * n, px * 1.2);
        ctx.fillStyle = look.ink;
        write(ctx, say.label, g.x - wide / 2, g.y, { px, weight: 550, shown });
    }

    // What runs along an arrow: a slip with something on it, or a drop.
    function sent(ctx, s, now) {
        const item = now.p.items.get(s.key), g = placeOf(item, now), u = ease('inOut', (now.t - s.at) / s.long), long = lengthOf(g.pts), [x, y] = alongPoly(g.pts, long * (s.back ? 1 - u : u)), size = Math.min(1, 6 * u, 6 * (1 - u) + 0.3) * larger(g.k);
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(size, size);
        if (s.text) {
            const w = widthOf(s.text, 40) + 44, box = rounded(w, 66, 16);
            fill(ctx, box, look.accent, { seed: 3, loose: 1.5 });
            ctx.fillStyle = look.onAccent;
            write(ctx, s.text, -(w - 44) / 2, 0, { px: 40 });
        } else fill(ctx, oval(34, 34), look.accent, { seed: 3, loose: 1 });
        ctx.restore();
    }

    function drawing(ctx, item, now) {
        const d = own(drawings, item.name, 'drawing'), [w, h] = places.sizeOfDraw(item.name), g = placeOf(item, now);
        ctx.globalAlpha *= progress(now.t, item.enter, 0.5, 'inOut');
        ctx.translate(g.x - g.w / 2, g.y - g.h / 2);
        ctx.scale(g.w / w, g.h / h);
        d.draw(ctx, { t: now.t, since: now.t - item.enter, v: valuesOf(item, now.t), width: w, height: h, theme: look });
    }

    // At the size it is seen, and once for each: only a change from one to another is drawn anew.
    function chart(ctx, item, now) {
        const g = placeOf(item, now), i = lastBy(item.morphs, now.t), m = item.morphs[i], name = m ? m.to : (item.morphs[0] || {}).from || item.name, u = m ? progress(now.t, m.at, m.long, 'linear') : 1, scale = Math.min(2, Math.max(0.25, Math.round(g.w / figureOf(name).drawn.width * 20) / 20));
        let image;
        if (u < 1) {
            const id = `${m.from} ${m.to}`;
            if (!changes.has(id)) changes.set(id, transition(figureOf(m.from), figureOf(m.to), key ? { key } : {}));
            image = changes.get(id).canvas(u, scale);
        } else {
            const id = `${name} ${scale}`;
            if (!stills.has(id)) stills.set(id, figureOf(name).canvas(scale));
            image = stills.get(id);
        }
        const come = progress(now.t, item.enter, TIME.morph, 'inOut');
        ctx.beginPath();
        ctx.rect(g.x - g.w / 2, g.y - g.h / 2, g.w * come, g.h);
        ctx.clip();
        ctx.drawImage(image, g.x - g.w / 2, g.y - g.h / 2, g.w, g.h);
    }
}

const smoothed = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
const seedOf = (k) => 1 + Math.floor(500 * chance(...[...k].map((c) => c.charCodeAt(0))));
// What was never said is 0.
const numbers = (values) => new Proxy(values, { get: (o, k) => (k in o ? o[k] : 0) });

/** A drawing's numbers at a time. */
export function valuesOf(item, t) {
    return numbers(Object.fromEntries(Object.entries(item.values).map(([name, list]) => { const s = list[Math.max(0, lastBy(list, t))]; return [name, lerp(s.from, s.to, progress(t, s.at, s.long, 'inOutCubic'))]; })));
}

const plain = boardOf();
export const draw = plain.draw;
