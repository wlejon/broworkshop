// painting.js — a painting as the list of what was done to make it, so that any stroke can be
// taken back, any layer hidden, any part looked at larger, and the whole painted again.
//
//   const p = await createPainting({ width: 1200, height: 900, surface: 'canvas', palette: ['ochre', 'ultramarine', 'vermilion', 'white'] });
//   p.use({ medium: 'oil', brush: 'flat', size: 60, layer: 'block-in' });
//   p.brush([[100, 300], [500, 260]], '#8a7a50', { manner: 'sweep' });     // a colour is mixed from the palette
//   p.brush([[100, 380], [500, 330]], { ochre: 0.6, white: 0.5 });
//   p.undo();
//   const near = await p.study([80, 200, 300, 220], { scale: 3 });         // the same place, three times as large
//   near.brush([[200, 280], [240, 276]], '#f0e0c0', { size: 5 });
//   p.adopt(near);
//   const text = p.save();  const again = await openPainting(text);
//
// `p.page` is the sheet itself (paper.js). Marks go through the painting, or it does not know of them.
import { createPaper } from '/lib/paint/paper.js';
import { outfit } from '/lib/paint/brush.js';
import { gesture, lengthOf } from '/lib/paint/hand.js';
import { mixer } from '/lib/paint/palette.js';

const HOW = ['manner', 'press', 'tremor', 'tilt', 'corners'], NOT_ASKED = [...HOW, 'layer', 'keep'];
const round = (v) => Math.round(v * 100) / 100, tidy = (line) => line.map((p) => p.map(round));

/** What an outline covers, [x, y, width, height]. */
export function boxOf(points, more = 0) {
    const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]), x = Math.min(...xs) - more, y = Math.min(...ys) - more;
    return [x, y, Math.max(...xs) + more - x, Math.max(...ys) + more - y];
}

/** A tone given as a function, as the grid of numbers a mark keeps. */
function written(tone, outline) {
    if (typeof tone !== 'function') return tone;
    const [x, y, w, h] = boxOf(outline, 12), step = Math.max(4, Math.sqrt(w * h / 16000)), wide = Math.ceil(w / step) + 1, tall = Math.ceil(h / step) + 1, values = new Array(wide * tall);
    for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) values[j * wide + i] = Math.round(Math.min(1, Math.max(0, tone(x + (i + 0.5) * step, y + (j + 0.5) * step) || 0)) * 100) / 100;
    return { at: [round(x), round(y)], step, wide, values };
}

/** Has the pigments of these paints on the palette, putting others away (and letting all dry) only when there is no room. */
function reach(page, ...paints) {
    const want = [...new Set(paints.flatMap((p) => Object.keys(p ?? {})))], have = page.names, more = want.filter((n) => !have.includes(n));
    if (!more.length) return;
    if (have.length + more.length <= 8) page.add(...more); else page.load(...want);
}

/** One thing done, done on a page. Gives the box it changed, in the painting's px, if it can say. */
function apply(page, op) {
    const { line, paint = {}, o = {} } = op;
    switch (op.do) {
        case 'draw': {
            reach(page, paint, o.two);
            if (op.live) {
                const hand = page.begin(paint, o), boxes = [hand.to(line), hand.end()].filter(Boolean);
                return boxes.length ? joined(boxes) : null;
            }
            return page.draw(op.how ? gesture(line, op.how.manner, { ...op.how, seed: o.seed, size: o.size ?? outfit(o).size }) : line, paint, o);
        }
        case 'area': case 'stroke': reach(page, paint, o.to); page[op.do](line, paint, o); return boxOf(line, op.do === 'area' ? 12 : Math.max(...line.map((p) => p[2] ?? 6)) + 6);
        case 'flat': reach(page, paint); page.flat(line, paint, o); return boxOf(line, 12);
        case 'lift': page.lift(line, op.much, o); return boxOf(line, 12);
        case 'mask': page.mask(line, o); return null;
        case 'unmask': page.unmask(line, o); return null;
        case 'flow': page.flow(op.much, o); return null;
        case 'dry': page.dry(); return null;
        case 'tack': page.tack(op.much); return null;
        case 'load': page.load(...op.names); return null;
        default: throw new TypeError(`a painting has no '${op.do}'`);
    }
}
const joined = (boxes) => { const x = Math.min(...boxes.map((b) => b[0])), y = Math.min(...boxes.map((b) => b[1])); return [x, y, Math.max(...boxes.map((b) => b[0] + b[2])) - x, Math.max(...boxes.map((b) => b[1] + b[3])) - y]; };

/**
 * A painting on a new sheet. `palette` is the pigments its colours are mixed from; the rest is
 * createPaper's. `keeps` is how many places it remembers to go back to quickly (each about 100
 * bytes a px on the GPU, one every `every` strokes); with 0 taking a stroke back paints all of it again.
 * `ops` is what has been done already; `waits` leaves the page blank until seek().
 */
export async function createPainting({ width, height, palette = ['lemon', 'ochre', 'vermilion', 'crimson', 'ultramarine', 'phthalo', 'white'], keeps = 3, every = 60, seed = 1, ops = [], hidden = [], waits = false, ...sheet }) {
    const page = await createPaper({ width, height, seed, ...sheet });
    let list = [...ops], gone = [], at = 0, kept = [], now = {}, pass = null, passes = list.reduce((m, op) => Math.max(m, op.pass ?? 0), 0), next = list.reduce((m, op) => Math.max(m, op.id), 0) + 1, colors = [...palette], mixers = {}, seen = null, last = null, later = false;
    const away = new Set(hidden);
    let half = null;   // finishes the stroke that watch() is in the middle of

    const forget = (from) => { kept = kept.filter((c) => { if (c.at <= from) return true; c.page.destroy(); return false; }); };
    /** The page as it is after the first `n` things done. */
    function seek(n) {
        half?.();
        n = Math.min(list.length, Math.max(0, n));
        if (n < at) {
            const from = kept.filter((c) => c.at <= n).pop();
            if (from) from.page.restore(); else page.blank();
            at = from ? from.at : 0;
        }
        while (at < n) {
            if (!away.has(list[at].layer)) apply(page, list[at]);
            at++;
            // (Places kept evenly through a long painting, so that going back in it is quick too.)
            remember(Math.max(every, Math.ceil(list.length / (me.keeps + 1))));
        }
        return n;
    }
    /** The page kept as it is now, if it is `apart` strokes past the last one kept. */
    function remember(apart) {
        if (!(me.keeps > 0) || at - (kept[kept.length - 1]?.at ?? 0) < apart) return;
        kept.push({ at, page: page.keep() });
        while (kept.length > me.keeps) kept.shift().page.destroy();
    }
    function record(op) {
        if (!later) seek(list.length);
        const whole = { id: next++, layer: now.layer ?? 'painting', ...(pass ? { pass: pass.id } : {}), ...op };
        if (whole.o && whole.do !== 'flow') whole.o = { ...whole.o, seed: whole.o.seed ?? whole.id * 7919 % 9973 + 1 };
        if (later) { list.push(whole); gone = []; return me; }
        const box = whole.done ?? (away.has(whole.layer) ? null : apply(page, whole));
        delete whole.done;
        list.push(whole);
        at = list.length;
        gone = [];
        if (box) last = pass ? (pass.box = pass.box ? joined([pass.box, box]) : box) : box;
        remember(every);
        return me;
    }
    const paintOf = (paint, o) => (typeof paint === 'string' || Array.isArray(paint) ? me.mix(paint, { body: !outfit(o).m.wet }).paint : paint ?? {});
    /** Another medium is another brush: only the layer goes over to it. */
    const inHandFor = (o) => (o.medium && o.medium !== now.medium ? { layer: now.layer } : now);
    /** What is in hand, changed by what is asked for this once; and a mark's own share of it. */
    const asked = (o) => {
        const all = { ...inHandFor(o), ...o }, how = Object.fromEntries(HOW.filter((k) => all[k] !== undefined && all[k] !== null).map((k) => [k, all[k]])), rest = Object.fromEntries(Object.entries(all).filter(([k, v]) => !NOT_ASKED.includes(k) && v !== undefined));
        return { how, rest, layer: all.layer ?? 'painting' };
    };
    // (A wash's marks have their own options: nothing of the brush in hand goes with them.)
    const washing = (o) => ({ layer: o.layer ?? now.layer ?? 'painting', o: Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'layer')) });

    const me = {
        page, width, height, keeps, sheet: { ...sheet, seed },
        /** Every thing done, in order: { id, layer, pass, do, ... }. */
        get ops() { return list; },
        /** The box the last mark, or the passage so far, changed. */
        get last() { return last; },
        get at() { return at; },
        get inHand() { return { ...now }; },

        /** What the marks to come are made with, until it is changed: medium, brush, size, manner, layer, and any of brush.js's numbers. */
        use(o) { const all = { ...inHandFor(o), ...o }; outfit(all); now = all; return me; },
        /** The pigments colours are mixed from. Nothing on the page changes. */
        palette(...names) { if (!names.length) return [...colors]; mixer(names); colors = names; mixers = {}; return me; },
        /** The nearest the palette comes to a colour: { paint, recipe, color, off }. */
        mix(color, { body = true } = {}) {
            const key = `${body}${color}`;
            return mixers[key] ??= (mixers[body] ??= mixer(colors, { body, warmth: sheet.warmth })).near(seen ? seen(color) : color);
        },
        /**
         * How colours are seen before they are mixed, from now on: a function of a colour (seenIn() of moods.js), or null for as they
         * are. Mixtures given by their pigments stay what they are. Gives what it was before.
         */
        tune(how = null) { const was = seen; seen = how; mixers = { true: mixers.true, false: mixers.false }; return was; },
        /** A stroke through [x, y] or [x, y, how hard], as a hand makes it (hand.js); `paint` a mixture or a colour to mix. */
        brush(points, paint, o = {}) {
            const { how, rest, layer } = asked(o);
            return record({ do: 'draw', layer, line: tidy(points), how: { manner: 'stroke', ...how }, paint: paintOf(paint, rest), o: { ...rest, ...(rest.two ? { two: paintOf(rest.two, rest) } : {}) } });
        },
        /** A stroke whose every point says its own pressure, speed and tilt, drawn as it is. */
        trace(points, paint, o = {}) { const { rest, layer } = asked(o); return record({ do: 'draw', layer, line: tidy(points), paint: paintOf(paint, rest), o: rest }); },
        /** A stroke drawn as it is made, from a pointer: `add(points)` as they come, `end()` to finish it. */
        live(paint, o = {}) {
            seek(list.length);
            const { rest, layer } = asked(o), mix = paintOf(paint, rest), how = { ...rest, seed: rest.seed ?? next * 7919 % 9973 + 1 };
            if (away.has(layer)) me.hide(layer, false);
            reach(page, mix);
            const hand = page.begin(mix, how), line = [], boxes = [];
            let a = null, b = null, over = false;
            const draw = (points) => { const p = tidy(points); line.push(...p); const box = hand.to(p); if (box) boxes.push(box); return box; };
            const mid = (p, q) => p.map((v, i) => (v + q[i]) / 2);
            return {
                // Each point pulls the line toward it, from half way to half way.
                add(points) {
                    const out = [];
                    for (const c of points) {
                        if (!a) { a = c; out.push(c); continue; }
                        if (!b) { b = c; continue; }
                        const from = mid(a, b), to = mid(b, c), n = Math.max(1, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / Math.max(3, outfit(how).size * 0.2)));
                        for (let k = 0; k < n; k++) { const t = k / n; out.push(from.map((v, i) => v * (1 - t) ** 2 + 2 * b[i] * t * (1 - t) + to[i] * t * t)); }
                        a = b; b = c;
                    }
                    return out.length ? draw(out) : null;
                },
                end() {
                    if (over || !a) return me;
                    over = true;
                    if (b) draw([b]);
                    const box = hand.end();
                    if (box) boxes.push(box);
                    return record({ do: 'draw', live: true, layer, line, paint: mix, o: how, done: boxes.length ? joined(boxes) : [0, 0, 0, 0] });
                },
            };
        },
        /** paper.js's own marks, kept in the list: washes, a round brush of water, lifting, masking fluid. */
        area(outline, paint, o = {}) { const w = washing(o); return record({ do: 'area', layer: w.layer, line: tidy(outline), paint: paintOf(paint, { medium: 'watercolour' }), o: { ...w.o, ...(o.to ? { to: paintOf(o.to, { medium: 'watercolour' }) } : {}), ...(o.tone ? { tone: written(o.tone, outline) } : {}) } }); },
        /** A shape of gouache laid whole, once (paper.js's `flat`), in a mixture or a colour. */
        flat(outline, paint, o = {}) { const w = washing(o); return record({ do: 'flat', layer: w.layer, line: tidy(outline), paint: paintOf(paint, { medium: 'gouache' }), o: { ...w.o, ...(o.tone ? { tone: written(o.tone, outline) } : {}) } }); },
        stroke(line, paint, o = {}) { const w = washing(o); return record({ do: 'stroke', layer: w.layer, line: tidy(line), paint: paintOf(paint, { medium: 'watercolour' }), o: w.o }); },
        lift(outline, much = 0.8, o = {}) { const w = washing(o); return record({ do: 'lift', layer: w.layer, line: tidy(outline), much, o: w.o }); },
        mask(outline, o = {}) { const w = washing(o); return record({ do: 'mask', layer: w.layer, line: tidy(outline), o: { ...w.o, ...(o.tone ? { tone: written(o.tone, outline) } : {}) } }); },
        unmask(outline, o = {}) { const w = washing(o); return record({ do: 'unmask', layer: w.layer, ...(outline ? { line: tidy(outline) } : {}), o: w.o }); },
        /** The water goes on by itself, a little at a time as frames pass: many calls are one thing in the list. */
        seep(steps = 6) {
            half?.();
            const end = list[at - 1];
            if (later || at < list.length || end?.do !== 'flow' || Object.keys(end.o).length || kept[kept.length - 1]?.at === at) return me.flow(steps);
            page.flow(steps); end.much += steps;
            return me;
        },
        flow(steps = 60, o = {}) { return record({ do: 'flow', much: steps, o }); },
        dry() { return record({ do: 'dry' }); },
        tack(much = 0.5) { return record({ do: 'tack', much }); },
        /** Other pigments put out for the marks themselves (eight at a time); what is wet dries. It is done by itself when it must be. */
        load(...names) { return record({ do: 'load', names }); },

        /** What `make` does, as one: taken back together, its box in `last`. Gives what `make` gives. */
        passage(name, make) {
            if (pass) return make(me);
            pass = { id: ++passes, name, box: null };
            const from = list.length;
            try { return make(me); } finally { if (list.length > from) list[from].name = name; last = pass.box ?? last; pass = null; }
        },
        /** What `make` does, put in the list and not painted yet: seek() paints it, as slowly as is wanted. */
        plan(make) { later = true; try { make(me); } finally { later = false; } return me; },
        /** The passages done: [{ name, id, from, strokes, layer }]. */
        passages() {
            const out = [];
            list.forEach((op, i) => { if (!op.pass) return; const p = out[out.length - 1]; if (p?.id === op.pass) p.strokes++; else out.push({ name: op.name ?? '', id: op.pass, from: i, strokes: 1, layer: op.layer }); });
            return out;
        },
        /** The last `n` strokes taken back, or with 'passage' all of the last passage. */
        undo(n = 1) {
            if (n === 'passage') { const id = list[list.length - 1]?.pass; for (n = 0; n < list.length && list[list.length - 1 - n].pass === id;) { n++; if (id === undefined) break; } }
            n = Math.min(n, list.length);
            if (!n) return 0;
            const to = list.length - n;
            seek(Math.min(at, to));
            gone.push(...list.splice(to).reverse());
            forget(to);
            return n;
        },
        /** What redo() would put back, or undefined. */
        get next() { return gone[gone.length - 1]; },
        /** And put back again, as many as were taken. */
        redo(n = 1) {
            let done = 0;
            for (; done < n && gone.length; done++) list.push(gone.pop());
            seek(list.length);
            return done;
        },
        /** The page after the first `n` things: to watch it made. The next mark goes on from the end. */
        seek,
        /**
         * The painting watched as it was drawn, from the first `from` things on: `on(px)` goes that much of the way, in px of line, through
         * the middle of a stroke that was drawn live, and gives where the brush is, [x, y], null between strokes, or false when all is done.
         * What is between two strokes takes `lift` px. Any other call finishes the stroke that is begun.
         */
        watch(from = 0, { lift = 40 } = {}) {
            seek(from);
            let hand = null, i = 0, owed = 0;
            const over = () => { hand?.to(op().line.slice(i)); hand?.end(); hand = half = null; i = 0; at++; remember(Math.max(every, Math.ceil(list.length / (me.keeps + 1)))); }, op = () => list[at];
            return {
                on(px) {
                    owed += px;
                    let where = null;
                    while (owed > 0) {
                        if (at >= list.length) return false;
                        const o = op();
                        if (away.has(o.layer)) { at++; continue; }
                        if (o.do === 'flow') {
                            const n = Math.min(o.much - i, 8), done = () => { half = null; i = 0; at++; };
                            page.flow(n, o.o); i += n; owed -= 5;
                            half = () => { page.flow(o.much - i, o.o); done(); };
                            if (i >= o.much) done();
                            continue;
                        }
                        if (!o.live) { seek(at + 1); owed -= lift + (o.line ? lengthOf(o.line) : 0); where = o.line?.[o.line.length - 1].slice(0, 2) ?? null; continue; }
                        if (!hand) { reach(page, o.paint, o.o.two); hand = page.begin(o.paint, o.o); half = over; i = 0; }
                        const was = i;
                        while (i < o.line.length && owed > 0) { if (i) owed -= Math.hypot(o.line[i][0] - o.line[i - 1][0], o.line[i][1] - o.line[i - 1][1]); i++; }
                        if (i > was) hand.to(o.line.slice(was, i));
                        where = o.line[Math.max(0, i - 1)].slice(0, 2);
                        if (i >= o.line.length) { over(); owed -= lift; }
                    }
                    return where;
                },
                /** How far it is to the end, px. */
                get left() { return list.slice(at).reduce((s, o) => s + lift + (o.line ? lengthOf(o.line) : 0), 0); },
            };
        },
        /** [{ name, strokes, hidden }], in the order they were begun. */
        layers() {
            const out = new Map();
            for (const op of list) out.set(op.layer, (out.get(op.layer) ?? 0) + 1);
            return [...out].map(([name, strokes]) => ({ name, strokes, hidden: away.has(name) }));
        },
        /** A layer left out, or put in again: the rest is painted as if it had never been, or had. */
        hide(name, is = true) {
            const from = list.findIndex((op) => op.layer === name);
            if (is === away.has(name)) return me;
            if (from >= 0) { seek(Math.min(at, from)); forget(from); }
            if (is) away.add(name); else away.delete(name);
            seek(list.length);
            return me;
        },
        /** Everything on a layer gone for good. */
        drop(name) {
            const from = list.findIndex((op) => op.layer === name);
            if (from < 0) return me;
            seek(Math.min(at, from)); forget(from);
            list = list.filter((op) => op.layer !== name);
            away.delete(name);
            gone = [];
            seek(list.length);
            return me;
        },

        /** The picture as it is, ImageData. */
        image: () => page.image(),
        show: (canvas) => page.show(canvas),
        /**
         * A part of the painting, [x, y, width, height], as a painting of its own, `scale` times as large:
         * the same strokes painted finer. Marks on it are in this painting's px still.
         */
        async study([x, y, w, h], { scale = 3 } = {}) {
            const it = await createPainting({ ...sheet, width: w, height: h, seed, corner: [x, y], scale, palette: colors, keeps: 0, ops: list, hidden: [...away] });
            it.seek(list.length);
            it.begun = list.length;
            it.use({ ...now });
            return it;
        },
        /** What was added in a study, painted here too. */
        adopt(study) {
            for (const op of study.ops.slice(study.begun)) { const { id, pass: was, ...rest } = op; record(structuredClone(rest)); }
            study.begun = study.ops.length;
            return me;
        },

        /** All of it as text, small enough to keep: openPainting() paints it again. */
        save(more = {}) { return JSON.stringify({ kind: 'painting', version: 1, width, height, seed, ...sheet, palette: colors, hidden: [...away], ...more, ops: list }); },
        destroy() { forget(-1); page.destroy(); },
    };
    if (!waits) seek(list.length);
    return me;
}

/** A painting from what save() gave, or that already parsed. `more` may change its scale, or `keeps`. `blank` leaves it to be watched by seek(). */
export async function openPainting(text, { blank = false, ...more } = {}) {
    const all = typeof text === 'string' ? JSON.parse(text) : text;
    if (all?.kind !== 'painting' || all.version !== 1 || !Array.isArray(all.ops)) throw new TypeError('not a painting that painting.js saved');
    const { kind, version, title, ...how } = all;
    return createPainting({ ...how, ...more, waits: blank });
}
