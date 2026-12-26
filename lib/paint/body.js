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

    /** Runs a stroke's pieces, in order: each hair takes and spends, then the page is changed. */
    function run(list, fit) {
        if (!list.length) return null;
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
            any = false;
        },
        /** It stands a while: `much` (0 to 1) of its ease of being moved goes. */
        tack(much = 0.5) { if (any) k.tack.dispatch(size, film, width, much); },
        blank() {
            if (touched) for (const s of [oa, ob, film]) k.clear.dispatch(size, s, width);
            any = touched = false;
        },
        keep() {
            const from = [oa, ob, film].filter((_, i) => touched && (any || i === 2)), was = { any, touched }, held = from.map(() => wide());
            from.forEach((s, i) => k.copy4.dispatch(size, s, held[i], width));
            const brush = [hairs, la, lb].map((s) => { const c = wide(MOST_HAIRS); k.copy4.dispatch([MOST_HAIRS, 1], s, c, MOST_HAIRS); return c; }), rest = bro.kernel.createBuffer(MOST_HAIRS * 4);
            k.copy1.dispatch([MOST_HAIRS, 1], left, rest, MOST_HAIRS);
            return {
                restore() {
                    // (What was empty then is made empty again.)
                    for (const s of [oa, ob, film]) { const i = from.indexOf(s); if (i >= 0) k.copy4.dispatch(size, held[i], s, width); else k.clear.dispatch(size, s, width); }
                    [hairs, la, lb].forEach((s, i) => k.copy4.dispatch([MOST_HAIRS, 1], brush[i], s, MOST_HAIRS));
                    k.copy1.dispatch([MOST_HAIRS, 1], rest, left, MOST_HAIRS);
                    ({ any, touched } = was);
                },
                destroy() { for (const x of [...held, ...brush, rest]) x.destroy(); },
            };
        },
        destroy() { for (const x of [oa, ob, film, light, kinds, hairs, la, lb, left, pieces]) x.destroy(); },
    };
    return body;
}
