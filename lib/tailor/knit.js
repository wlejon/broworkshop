// lib/tailor/knit.js — a knitted jumper to a body's measures and a knitter's own gauge: raglan, in four
// pieces from the hem up. It is worked out row by row, so that its instructions are what was counted,
// and pieces that are sewn to each other have the same number of rows.

import { cm } from './curve.js';
import { body, FITS } from './measures.js';
import { line, svgOf, text } from './paper.js';

const EASE = { close: 3, easy: 8, loose: 15 };
/** Yarns by name: how many metres a ball has and its grams, and the gauge most get. From memory: the band round the ball counts. */
export const YARNS = {
    fingering: { metres: 210, grams: 50, stitches: 28, rows: 38, needles: 3 }, dk: { metres: 120, grams: 50, stitches: 22, rows: 30, needles: 4 }, worsted: { metres: 100, grams: 50, stitches: 19, rows: 26, needles: 4.5 }, chunky: { metres: 65, grams: 50, stitches: 14, rows: 20, needles: 6.5 },
};
const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`), th = (n) => `${n}${n % 100 > 3 && n % 100 < 21 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'}`;
const even = (v) => 2 * Math.round(v / 2), rib = (v) => 4 * Math.round((v - 2) / 4) + 2;

/** `n` shapings spread over `rows` rows, on right side rows alone: [[every, times]], the longer steps first. */
export function spread(n, rows) {
    if (!n) return [];
    const slots = Math.floor(rows / 2), step = Math.floor(slots / n), more = slots - step * n;
    if (step < 1) throw new RangeError(`tailor: ${n} shapings do not go into ${rows} rows`);
    return [[2 * (step + 1), more], [2 * step, n - more]].filter(([, k]) => k > 0);
}
const said = (groups) => groups.map(([every, n]) => `every ${th(every)} row ${times(n)}`).join(', then ');

/** One piece as it grows: `rows` has [stitches on the needles, stitches missing in the middle] after each row. */
class Knitting {
    constructor(name, count, on) { Object.assign(this, { name, count, castOn: on, now: on, gap: 0, rows: [], text: [`Cast on ${on} stitches.`] }); }
    say(s) { this.text.push(s); return this; }
    /** `n` rows as they are. */
    plain(n) { for (let i = 0; i < n; i++) this.rows.push([this.now, this.gap]); return this; }
    /** Shaped rows: `by` stitches more or less at the places in `groups`, the shaping in the first row of each step. `also(k)`: what else happens in the k-th row. */
    shaped(groups, by, rows, also = () => {}) {
        const at = new Set();
        let row = 0;
        for (const [every, n] of groups) for (let i = 0; i < n; i++) { at.add(row); row += every; }
        for (let k = 0; k < rows; k++) { if (at.has(k)) this.now += by; also(k); this.rows.push([this.now, this.gap]); }
        return this;
    }
}

export class Jumper {
    constructor(of, { gauge = null, yarn = 'dk', fit = 'easy', length = null, sleeve = null, rib: deep = null, name = 'Jumper', colour = '#8a9a7b' } = {}) {
        const b = body(of), y = typeof yarn === 'string' ? YARNS[yarn] : { ...YARNS.dk, ...yarn }, small = b.kind === 'child', k = small ? 0.75 : 1;
        if (!y) throw new RangeError(`tailor: there is no yarn '${yarn}'; there are ${Object.keys(YARNS).join(', ')}, or { metres, grams, stitches, rows, needles }`);
        if (!FITS.includes(fit)) throw new RangeError(`tailor: a fit is ${FITS.join(', ')}, not '${fit}'`);
        const g = gauge || { stitches: y.stitches, rows: y.rows };
        if (!(g.stitches > 4 && g.rows > 4)) throw new RangeError('tailor: a gauge is { stitches, rows } counted over 10 cm of your own knitting');
        Object.assign(this, { name, body: b, yarn: y, gauge: g, given: !!gauge, fit, colour, notes: [], problems: [...b.doubts] });
        const st = (v) => v * g.stitches / 10, ro = (v) => v * g.rows / 10, edge = deep ?? (small ? 4 : 6), L = length ?? b.back + b.hipDepth * 0.85, under = sleeve ?? b.arm * 0.76, room = EASE[fit] * k;
        // Stitches: half of the body, half of the neck, the sleeve below and above, what is cast off under the arm.
        const B = rib(st((b.chest + room) / 2)), u = Math.max(2, Math.round(st(2.4 * k))), Nb = even(st(b.neck * 0.4 + 1.6 * k)), S = even(st(b.upperArm + room * 0.6)), Ns = Math.max(4, even(st(3.2 * k))), W = Math.min(S, rib(st(b.wrist + 4.5 * k)));
        const dB = (B - 2 * u - Nb) / 2, dS = (S - 2 * u - Ns) / 2, wanted = even(ro(b.scye + room * 0.1)), R = Math.max(wanted, 2 * Math.max(dB, dS) + 2);
        if (dB < 1 || dS < 1) throw new RangeError('tailor: with this gauge there are too few stitches to shape; take a thinner yarn');
        if (R > wanted + ro(3)) this.problems.push(`The slope of the sleeve needs ${R} rows (${cm(R / g.rows * 10)} cm) for its decreases, and ${cm(b.scye)} cm are there: take a closer fit, or a gauge with more rows`);
        const ribRows = even(ro(edge)), bodyRows = even(ro(L - R / g.rows * 10 - edge)), sleeveRows = even(ro(under - edge));
        if (bodyRows < 4) throw new RangeError(`tailor: ${cm(L)} cm from the nape end above the armpit; make it ${cm(R / g.rows * 10 + edge + 3)} cm at the least`);
        // The front's neckline: some stitches are cast off in the middle, the others go one by one.
        const nr = Math.min(R - 4, even(ro(small ? 4 : 6.5))), gone = Nb - 4, c = Math.max(even(gone * 0.45), gone - 2 * (nr / 2 - 1)), e = (gone - c) / 2, neck = spread(e, nr - 2);
        const start = (n, count, on, rows) => { const q = new Knitting(n, count, on); q.say(`Rib for ${ribRows} rows (${cm(ribRows / g.rows * 10)} cm): 2 plain, 2 purl, ending with 2 plain.`).plain(ribRows); return rows ? q.say(`Go on in stocking stitch for ${rows} rows (${cm(rows / g.rows * 10)} cm).`).plain(rows) : q; };
        const slope = (q, n, what) => { const gs = spread(n, R - 2), last = q.now; q.now -= 2 * u; q.say(`Cast off ${u} stitches at the beginning of the next 2 rows: ${last - 2 * u} stitches. Mark this row.`).plain(2).say(`Decrease 1 stitch at both ends, 2 stitches in from the edge, on ${said(gs)}${what}.`); return gs; };
        const back = start('back', 1, B, bodyRows), gb = slope(back, dB, `: ${Nb} stitches are left`);
        back.shaped(gb, -2, R - 2).say(`Work to ${R} rows from the mark, and leave the ${Nb} stitches on a holder.`);
        const front = start('front', 1, B, bodyRows), gf = slope(front, dB, ', as on the back');
        const neckRows = new Set(); { let row = 2; for (const [every, n] of neck) for (let i = 0; i < n; i++) { neckRows.add(row); row += every; } }
        const from = R - 2 - nr;
        front.shaped(gf, -2, R - 2, (i) => { if (i === from) { front.gap = c; front.now -= c; } else if (i > from && neckRows.has(i - from)) { front.now -= 2; front.gap += 2; } });
        front.say(`At the same time, ${from + 2} rows after the mark, put the ${c} stitches in the middle on a holder and work the two sides on their own. At the neck decrease 1 stitch on ${said(neck)}.`).say(`Cast off the 2 stitches that are left on each side, ${R} rows after the mark.`);
        const more = (S - W) / 2, arm = start('sleeve', 2, W, 0);
        if (more) { let gs; try { gs = spread(more, sleeveRows); } catch { throw new RangeError(`tailor: a sleeve of ${cm(under)} cm is too short to widen by ${2 * more} stitches`); } arm.say(`Go on in stocking stitch and increase 1 stitch at both ends on ${said(gs)}: ${S} stitches, ${sleeveRows} rows (${cm(sleeveRows / g.rows * 10)} cm) above the rib.`).shaped(gs, 2, sleeveRows); } else arm.say(`Go on in stocking stitch for ${sleeveRows} rows.`).plain(sleeveRows);
        const ga = slope(arm, dS, `: ${Ns} stitches are left`);
        arm.shaped(ga, -2, R - 2).say(`Work to ${R} rows from the mark, and leave the ${Ns} stitches on a holder.`);
        this.pieces = [back, front, arm];
        this.numbers = { B, u, Nb, S, Ns, W, R, ribRows, bodyRows, sleeveRows, nr, c };
        // Round the neck: what waits on holders, and three stitches for every four rows of the sides.
        const picked = 4 * Math.round((Nb + 2 * Ns + c + 2 * Math.round(nr * 0.75)) / 4), wide = picked / g.stitches * 10, bandRows = even(ro(small ? 2 : 2.5));
        this.neck = { stitches: picked, wide, rows: bandRows };
        if (wide * 1.6 < b.head) this.problems.push(`The neckband (${cm(wide)} cm, ${cm(wide * 1.6)} cm pulled) does not go over the head of ${cm(b.head)} cm: cast it off with larger needles, or take a looser fit`);
        this.wide = { chest: 2 * (B - 2) / g.stitches * 10, arm: (S - 2) / g.stitches * 10, wrist: (W - 2) / g.stitches * 10 };
        if (!gauge) this.notes.push('The gauge is the one the yarn usually has. Knit a square of 12 cm, wash it, count 10 cm of it, and give your own: one stitch off makes the jumper 4 cm wider or closer.');
        // A stitch takes some three and a half times its width in yarn.
        this.stitches = this.pieces.reduce((n, q) => n + q.count * q.rows.reduce((s, [v]) => s + v, 0), 0) + picked * bandRows;
        this.metres = Math.ceil(this.stitches * 3.5 / g.stitches * 10 / 100 * 1.1 / 10) * 10;
        this.balls = Math.ceil(this.metres / y.metres);
    }
    /** Edges that are sewn to each other: [{ name, rows: [one, other] }]. */
    get seams() { const { ribRows: r, bodyRows: n, sleeveRows: s, R } = this.numbers, len = Object.fromEntries(this.pieces.map((q) => [q.name, q.rows.length])); return [{ name: 'side seam', rows: [len.back - R, len.front - R] }, { name: 'raglan, back', rows: [len.back - r - n, len.sleeve - r - s] }, { name: 'raglan, front', rows: [len.front - r - n, len.sleeve - r - s] }]; }
    get checks() { return [...this.problems, ...this.seams.filter((s) => s.rows[0] !== s.rows[1]).map((s) => `${s.name}: ${s.rows[0]} rows are sewn to ${s.rows[1]}`)]; }
    describe() {
        const { gauge: g, yarn: y, body: b, wide: w } = this;
        return [`${this.name} for ${b.name || { woman: 'a woman', man: 'a man', child: 'a child' }[b.kind]}, ${this.fit}: raglan, knitted in four pieces from the hem up.`,
            `Finished: ${cm(w.chest)} cm round the chest (the body has ${cm(b.chest)}), ${cm(w.arm)} cm round the arm, ${cm(this.pieces[0].rows.length / g.rows * 10)} cm long.`,
            `Yarn: ${this.balls} balls of ${y.grams} g with ${y.metres} m each, some ${this.metres} m. Needles of ${y.needles} mm, and ${cm(y.needles - 0.5)} mm for the ribs; a short round needle, holders, a marker.`,
            `Gauge: ${g.stitches} stitches and ${g.rows} rows to 10 cm in stocking stitch${this.given ? '' : ' (not measured)'}. The first and last stitch of every row go into the seams.`,
            ...this.pieces.flatMap((q) => ['', `${q.name[0].toUpperCase()}${q.name.slice(1)}${q.count > 1 ? ` (knit ${q.count})` : ''}`, ...q.text.map((s, i) => `  ${i + 1}. ${s}`)]),
            '', 'Making up', '  1. Pin the pieces to their measures, damp them and let them dry.', `  2. Sew the four slopes, ${this.numbers.R} rows against ${this.numbers.R} rows, a sleeve between front and back on each side.`, `  3. Take up ${this.neck.stitches} stitches round the neck, from the holders and along its edges, rib 2 plain, 2 purl for ${this.neck.rows} rows, and cast off loosely: it has to go over the head.`, '  4. Sew each side and the sleeve above it in one go, then the stitches cast off under the arms to each other.',
            ...(this.notes.length ? ['', ...this.notes] : []), ...(this.checks.length ? ['', 'To be put right:', ...this.checks.map((s) => `  - ${s}`)] : [])].join('\n');
    }
    /** The pieces as they come off the needles, with their measures: an SVG. */
    svg() {
        const g = this.gauge, X = (n) => n / g.stitches * 10, Y = (n) => n / g.rows * 10, out = [], tall = Math.max(...this.pieces.map((q) => Y(q.rows.length)));
        let x = 6;
        for (const q of this.pieces) {
            const wide = X(Math.max(...q.rows.map(([n, gap]) => n + gap))), mid = x + wide / 2, at = (n, r) => [mid + X(n) / 2, tall - Y(r)], side = [at(q.castOn, 0), ...q.rows.map(([n, gap], i) => at(n + gap, i + 1))], ring = [...side];
            // Down along one side of the neck and up along the other.
            const open = q.rows.map(([, gap], i) => [gap, i + 1]).filter(([gap]) => gap > 0);
            if (open.length) { for (const [gap, r] of open.slice().reverse()) ring.push(at(gap, r)); for (const [gap, r] of open) ring.push(at(-gap, r)); }
            ring.push(...side.slice().reverse().map(([a, b]) => [2 * mid - a, b]));
            out.push(line(ring, 'cut', { close: true, fill: this.colour }));
            const r = this.numbers.ribRows, base = q.castOn, half = X(base) / 2;
            out.push(line([[mid - half, tall - Y(r)], [mid + half, tall - Y(r)]], 'fold'), text(`${q.name}${q.count > 1 ? ` × ${q.count}` : ''}`, [mid, tall * 0.55], 2.2, { middle: true, bold: true, fill: '#fff' }), text(`${base} stitches, ${cm(X(base))} cm`, [mid, tall + 2.4], 1.5, { middle: true }), text(`${q.rows.length} rows, ${cm(Y(q.rows.length))} cm`, [x - 1, tall - Y(q.rows.length) / 2], 1.5, { middle: true, way: [0, -1] }));
            x += wide + 9;
        }
        return svgOf(out, { from: [0, -3], size: [x, tall + 8], title: this.name, scale: Math.min(1, 26 / x), thick: 3 });
    }
}
/** `jumper({ kind: 'woman', chest: 92 }, { gauge: { stitches: 21, rows: 29 }, yarn: 'dk', fit, length, sleeve, rib })`. */
export const jumper = (of, options) => new Jumper(of, options);
