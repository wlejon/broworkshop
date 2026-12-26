// body.js — paint that lies on the page rather than in its water: oil, gouache, pastel,
// charcoal, pencil, pen, and the tools that move and lift them; and the brush of hairs
// that also lays washes. paper.js makes one with every sheet, over bristle.bk.
import { MOST_HAIRS, cutter, hairsOf, kindOf, loadOf, outfit } from '/lib/paint/brush.js';

const PIECE = 20;

export function createBody(k, { size, scale, corner, paper, under, wash }) {
    const [width, height] = size, cells = width * height, wide = (n = cells) => bro.kernel.createBuffer(n * 16);
    const oa = wide(), ob = wide(), film = wide(), light = bro.kernel.createBuffer(8 * 12 * 8);
    const kinds = bro.kernel.createBuffer(6 * 16), hairs = wide(MOST_HAIRS), la = wide(MOST_HAIRS), lb = wide(MOST_HAIRS), left = bro.kernel.createBuffer(MOST_HAIRS * 4);
    let room = 256, pieces = bro.kernel.createBuffer(room * PIECE * 4), any = false, touched = false;

    // Powder: whether that is what lies open on the page, the sheet's heights as even shares, and room for what a finger moves.
    let dusty = false, spread = null, beside = null;
    /** [middle, steepness] of the heights of this sheet. */
    function heights() {
        if (spread) return spread;
        const all = new Float32Array(cells * 4), some = []; paper.read(all);
        for (let i = 0, step = Math.max(1, Math.floor(cells / 20000)) | 1; i < cells; i += step) some.push(all[i * 4]);
        some.sort((a, b) => a - b); const at = (t) => some[Math.floor(t * (some.length - 1))];
        return (spread = [at(0.5), 3.4 / Math.max(0.01, at(0.85) - at(0.15))]);
    }
    function dust(list, fit, one, seed) {
        const rows = new Float32Array(list.length * PIECE), { m, b } = fit, h = heights(), how = [m.packs, m.hides, Math.max(1.2, m.grit * scale), seed % 97 + 0.37];
        if (list.length > room) { pieces.destroy(); room = list.length * 2; pieces = bro.kernel.createBuffer(room * PIECE * 4); }
        list.forEach((p, i) => rows.set(p, i * PIECE)); pieces.write(rows);
        let all = null;
        for (let from = 0; from < list.length; from += 128) bro.kernel.batch(() => {
            for (let i = from; i < Math.min(from + 128, list.length); i++) {
                const p = list[i], far = Math.max(p[2], p[6]) * 1.15 + 3, x0 = Math.max(0, Math.floor(Math.min(p[0], p[4]) - far)), y0 = Math.max(0, Math.floor(Math.min(p[1], p[5]) - far)), x1 = Math.min(width, Math.ceil(Math.max(p[0], p[4]) + far)), y1 = Math.min(height, Math.ceil(Math.max(p[1], p[5]) + far)), w = x1 - x0;
                if (w <= 0 || y1 <= y0) continue;
                all = all ? [Math.min(all[0], x0), Math.min(all[1], y0), Math.max(all[2], x1), Math.max(all[3], y1)] : [x0, y0, x1, y1];
                if (one) { k.dust.dispatch([w, y1 - y0], pieces, oa, ob, film, paper, one.slice(0, 4), one.slice(4), h, how, b.deep, i, [x0, y0], size); continue; }
                const need = w * (y1 - y0);
                if (!beside || beside.room < need) { const was = beside; beside = { room: need * 2, s: [wide(need * 2), wide(need * 2), wide(need * 2)] }; was?.s.forEach((s) => s.destroy()); }
                k.rub.dispatch([w, y1 - y0], pieces, oa, ob, film, paper, ...beside.s, m.lay * 2, how[3], i, [x0, y0], w, size);
                k.put.dispatch([w, y1 - y0], ...beside.s, oa, ob, film, [x0, y0], w, size);
            }
        });
        if (all) any = touched = dusty = true;
        return all;
    }

    /** Runs a stroke's pieces, in order: each hair takes and spends, then the page is changed. */
    function run(list, fit) {
        if (!list.length) return null;
        dusty = dusty && !!fit.m.clean;
        if (list.length > room) { pieces.destroy(); room = list.length * 2; pieces = bro.kernel.createBuffer(room * PIECE * 4); }
        const rows = new Float32Array(list.length * PIECE), { m, b } = fit, hair = Math.max(0.6, b.hair * fit.size / 2 * scale);
        list.forEach((p, i) => rows.set(p, i * PIECE));
        pieces.write(rows);
        let all = null;
        for (let from = 0; from < list.length; from += 128) bro.kernel.batch(() => {
            for (let i = from; i < Math.min(from + 128, list.length); i++) {
                const p = list[i], far = Math.max(p[2], p[6]) * 1.45 + Math.hypot(p[10], p[11]) + hair * 1.4 + 2;
                const x0 = Math.max(0, Math.floor(Math.min(p[0], p[4]) - far)), y0 = Math.max(0, Math.floor(Math.min(p[1], p[5]) - far));
                const x1 = Math.min(width, Math.ceil(Math.max(p[0], p[4]) + far)), y1 = Math.min(height, Math.ceil(Math.max(p[1], p[5]) + far));
                if (!m.clean) k.take.dispatch(b.hairs, pieces, kinds, hairs, la, lb, left, oa, ob, film, paper, i, size);
                if (x1 <= x0 || y1 <= y0) continue;
                all = all ? [Math.min(all[0], x0), Math.min(all[1], y0), Math.max(all[2], x1), Math.max(all[3], y1)] : [x0, y0, x1, y1];
                if (m.wet) { const { water, a, b: c, da, db } = wash(); k.wet.dispatch([x1 - x0, y1 - y0], pieces, kinds, hairs, la, lb, left, water, a, c, da, db, paper, i, [x0, y0], size); }
                else k.body.dispatch([x1 - x0, y1 - y0], pieces, kinds, hairs, la, lb, left, oa, ob, film, paper, i, [x0, y0], size);
            }
        });
        if (all && !m.wet) any = touched = true;
        return all;
    }

    const body = {
        oa, ob, film, light,
        /** Whether there is body paint that has not set. */
        get open() { return any; },
        /** Whether any was ever laid. */
        get touched() { return touched; },
        /**
         * A stroke begun: `to(points)` draws it on, `end()` lifts the brush. Both give the box of the
         * picture they changed, or null. `one` and `two` are eight pigments' amounts.
         */
        begin(one, two, o, seed) {
            const fit = outfit(o), much = o.load ?? 1;
            kinds.write(kindOf(fit, scale));
            if (!o.again) {
                const h = hairsOf(fit.b, seed), load = loadOf(fit.b, h, fit.m.empty ? new Array(8).fill(0) : one, two, fit.m.empty ? 0 : much, seed);
                hairs.write(h); la.write(load.a); lb.write(load.b); left.write(load.left);
            }
            const cut = cutter(fit, { turn: o.turn ?? null, scale, corner });
            // (A finger on powder moves powder; on wet paint it is a brush.)
            const stick = fit.m.powder && fit.b.face, finger = fit.medium === 'smudge' && dusty;
            if (stick || finger) { const paint = stick ? one.map((v) => v * much) : null; return { fit, to: (points) => dust(cut.add(points), fit, paint, seed), end: () => { const last = cut.end(); return last.length ? dust(last, fit, paint, seed) : null; } }; }
            return { fit, to: (points) => run(cut.add(points), fit), end: () => run(cut.end(), fit) };
        },
        /** One shape of paint laid whole (k_flat): `how` its row of numbers, over the box [x0, y0, x1, y1] of the picture. */
        flat(how, points, tones, [x0, y0, x1, y1]) {
            k.flat.dispatch([x1 - x0, y1 - y0], how, points, tones, oa, ob, film, paper, [x0, y0], size);
            any = touched = true;
        },
        /** Everything laid so far sets: it is not moved again, and keeps its height. */
        set() {
            if (!any) return;
            k.bake.dispatch(size, oa, ob, under, light, width);
            k.firm.dispatch(size, film, width);
            any = dusty = false;
        },
        /** What is powder holds, and `left` of what it filled of the tooth stays filled. */
        fix(left) { body.set(); if (touched) k.fix.dispatch(size, film, width, left); },
        /** It stands a while: `much` (0 to 1) of its ease of being moved goes. */
        tack(much = 0.5) { if (any) k.tack.dispatch(size, film, width, much); },
        blank() {
            if (touched) for (const s of [oa, ob, film]) k.clear.dispatch(size, s, width);
            any = touched = dusty = false;
        },
        keep() {
            const from = [oa, ob, film].filter((_, i) => touched && (any || i === 2)), was = { any, touched, dusty }, held = from.map(() => wide());
            from.forEach((s, i) => k.copy4.dispatch(size, s, held[i], width));
            const brush = [hairs, la, lb].map((s) => { const c = wide(MOST_HAIRS); k.copy4.dispatch([MOST_HAIRS, 1], s, c, MOST_HAIRS); return c; }), rest = bro.kernel.createBuffer(MOST_HAIRS * 4);
            k.copy1.dispatch([MOST_HAIRS, 1], left, rest, MOST_HAIRS);
            return {
                restore() {
                    // (What was empty then is made empty again.)
                    for (const s of [oa, ob, film]) { const i = from.indexOf(s); if (i >= 0) k.copy4.dispatch(size, held[i], s, width); else k.clear.dispatch(size, s, width); }
                    [hairs, la, lb].forEach((s, i) => k.copy4.dispatch([MOST_HAIRS, 1], brush[i], s, MOST_HAIRS));
                    k.copy1.dispatch([MOST_HAIRS, 1], rest, left, MOST_HAIRS);
                    ({ any, touched, dusty } = was);
                },
                destroy() { for (const x of [...held, ...brush, rest]) x.destroy(); },
            };
        },
        destroy() { for (const x of [oa, ob, film, light, kinds, hairs, la, lb, left, pieces, ...(beside?.s ?? [])]) x.destroy(); },
    };
    return body;
}
