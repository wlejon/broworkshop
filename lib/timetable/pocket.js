// pocket.js — the sheet on the wall as it is on a telephone: the same colours, wave, weight and figures, only what is left until your train, and one word to somebody on the way.
//
//   import { createPocket } from '/lib/timetable/pocket.js';
//   const pocket = createPocket(service);
//   pocket.draw(ctx, { width: 390, height: 844, now: service.when(new Date()), walk: { city: 3, sea: 4 } });          // px; walk: minutes on foot to each platform; gives what it said
//   pocket.draw(ctx, { ..., only: 'sea', much: 1 })          // one way fills it, the other is a band to press; `much` 0 to 1 on the way there
//   pocket.at(x, y)                                          // whose half that is
//
// Where one has to run, that half is filled with its colour: seen before it is read. A day with a ground of its own on the wall has it here too.
import { COLOURS, INK, PAPER, SUNDAY, box, outline, trace, wave, words } from '/lib/timetable/sheet.js';
import { clock, createAdvice } from '/lib/timetable/service.js';

export function createPocket(service, { colours = null, grounds = null } = {}) {
    const advice = Object.fromEntries(service.ways.map((w) => [w.key, createAdvice(service, w.key)])), colour = Object.fromEntries(service.ways.map((w, i) => [w.key, colours?.[w.key] ?? COLOURS[i]])); let halves = [];
    const wide = (t, size, weight) => words(t, { size }, weight).width, fit = (t, room, size, weight) => Math.min(size, size * room / wide(t, size, weight));
    /** One line of words, or two if it must be. */
    function lines(text, room, size, weight) { if (wide(text, size, weight) <= room) return [text]; const w = text.split(' '); let best = null; for (let i = 1; i < w.length; i++) { const p = [w.slice(0, i).join(' '), w.slice(i).join(' ')], m = Math.max(...p.map((s) => wide(s, size, weight))), end = p[0].endsWith('.') ? 0.8 : 1; if (!best || m * end < best.m) best = { p, m: m * end }; } return best.p; }
    function half(g, w, said, y, W, H, walk, ground) {
        const list = [], put = (fill, ...contours) => list.push({ fill, contours }), c = colour[w.key], u = W / 390, m = 18 * u, bar = 50 * u, loud = said.word === 'run', back = loud ? c : ground, ink = loud ? PAPER : c, quiet = loud ? PAPER : INK;
        put(back, box(0, y, W, y + H)); put(c, box(0, y, W, y + bar)); const to = `to ${w.name}`; put(PAPER, ...outline(to, { size: 38 * u, x: m, y: y + bar / 2 + 10.6 * u }, 145)); const far = Math.round(walk), note = far ? `${far} min on foot` : w.note ?? `platform ${w.platform}`; put(PAPER, ...outline(note, { size: 20 * u, x: W - m, y: y + bar / 2 + 7 * u, align: 'end' }, 125)); if (loud) put(PAPER, box(0, y + bar - 2 * u, W, y + bar));
        const room = H - bar; if (room < 120 * u) return trace(g, list);
        const text = lines(said.line, W - 2 * m, 21.5 * u, 122), base = y + H - (24 + text.length * 27) * u, tall = Math.min(46 * u, room * 0.15), fig = tall / 0.7, big = fit(said.word, W - 2 * m, Math.min(190 * u, (base - tall - 26 * u - y - bar) / 0.98), 150);
        const hangs = /[gypqj]/.test(said.word), rises = /[bdfhklt]/.test(said.word) ? 0.74 : 0.6, free = base - tall - 14 * u - (y + bar), high = (rises + (hangs ? 0.2 : 0)) * big; put(ink, ...outline(said.word, { size: big, x: m - big * 0.02, y: y + bar + 8 * u + (free - high) / 2 + rises * big }, 150));
        // What is left until the train: the wave of the wall. Above some eleven minutes it is drawn closer, so that the train is always in the picture.
        const when = clock(said.train.at), fw = wide(when, fig, 150), space = W - m - fw - 6 * u, per = Math.min(22 * u, space / said.left), X = (t) => t * per, reach = walk < 0.05 ? 0.15 : walk * 0.45, x1 = Math.min(W * 0.5, Math.max(7 * u, X(reach)));
        // (What is left of it beside the figures must never be taken for one: a stub as narrow as a 1 is left out.)
        if (X(said.left) - x1 > 34 * u) put(ink, wave(0, Math.max(0.01, said.left - 4 * u / per), said.left, X, base, tall)); put(ink, ...outline(when, { size: fig, x: Math.max(X(said.left) + 2 * u, x1 + 13 * u), y: base }, 150));
        put(back, box(0, base - tall - 7 * u, x1 + 4 * u, base + 7 * u)); put(quiet, box(0, base - tall - 4 * u, x1, base + 4 * u));
        const p = said.through; if (p && p.wait < said.left) { const x = X(p.wait); if (x > x1 + 12 * u) put(back, [[x - 6 * u, base + u], [x + 2 * u, base - tall - u], [x + 11 * u, base - tall - u], [x + 3 * u, base + u]]); }
        // What there is to know of that time stands beside it in black: the last, yours (when another goes through before it), tomorrow.
        if (said.tag) { const s = said.tag, size = 26 * u, l = wide(s, size, 145), x = X(said.left) + fw + 14 * u; const right = x + l + 16 * u <= W ? x : W - l - 20 * u - m + 4 * u, up = right === x ? base : base - tall - 14 * u; put(quiet, box(right, up - 26 * u, right + l + 16 * u, up + 4 * u)); put(back, ...outline(s, { size, x: right + 8 * u, y: up - 4.5 * u }, 145)); }
        text.forEach((s, i) => put(quiet, ...outline(s, { size: 21.5 * u, x: m, y: base + (32 + i * 27) * u }, 122))); trace(g, list);
    }
    function draw(g, { width: W, height: H, now, walk = {}, only = null, much = only ? 1 : 0 }) {
        const at = service.days.findIndex((d) => d.key === now.day), ground = grounds?.[now.day] ?? (at ? SUNDAY : PAPER), u = W / 390, top = 58 * u, ways = service.ways, each = (H - top) / ways.length, least = 50 * u, says = {}, list = [{ fill: INK, contours: [box(0, 0, W, top)] }]; halves = [];
        const day = now.date.toLocaleDateString('en-GB', { weekday: 'long' }).toLowerCase(), kind = service.dayOf(now.day).on.includes(now.date.getDay()) ? day : `${day}: like ${service.dayOf(now.day).name}`; list.push({ fill: ground, contours: outline(`${kind} ${clock(Math.floor(now.minute))}`, { size: fit(`${kind} 00:00`, W * 0.92, 27 * u, 145), x: 18 * u, y: top - 17 * u }, 145) }); trace(g, list);
        let y = top; for (const w of ways) { const full = only === w.key ? H - top - (ways.length - 1) * least : least, h = only ? each + (full - each) * much : each, on = walk[w.key] ?? 3; says[w.key] = { ...advice[w.key].look(now, { walk: on }), through: service.next(w.key, now).through }; g.save(); g.beginPath(); g.rect(0, y, W, h); g.clip(); half(g, w, says[w.key], y, W, h, on, ground); g.restore(); halves.push({ key: w.key, y0: y, y1: y + h }); y += h; } return says;
    }
    return { draw, at: (x, y) => halves.find((h) => y >= h.y0 && y < h.y1)?.key ?? null, colour };
}
