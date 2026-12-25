// lib/tailor/guide.js — how it is sewn: the steps in their order with a drawing for each, what to buy,
// and how long it takes.

import { add, box, cm, dot, left, lengthOf, mul, sub, unit } from './curve.js';
import { counts, escaped, line, svgOf, text } from './paper.js';

const RIGHT = '#a9c3d6', WRONG = '#eef1f3';
const flip = ([x, y]) => [-x, y], down = ([x, y]) => [x, -y];

/** Two pieces as they are pinned: the first on the second, the edges of the seam on each other. Gives where the second's points go. */
export function onto(s) {
    const ends = (r) => { const l = r.of.edge(r.edge).line; return r.back ? [l[l.length - 1], l[0]] : [l[0], l[l.length - 1]]; }, [a0, a1] = ends(s.a), [b0, b1] = ends(s.b);
    // Which side of the seam a piece lies on, as one walks it.
    const side = (r) => (r.of.sign * (r.back ? -1 : 1)), mirror = side(s.a) !== side(s.b), u = unit(sub(a1, a0)), v = unit(sub(b1, b0));
    return (p) => { const d = sub(p, b0), x = dot(d, v), y = dot(d, left(v)) * (mirror ? -1 : 1); return add(a0, add(mul(u, x), mul(left(u), y))); };
}

// One picture within a step's drawing: shapes in cm of the cloth.
function seamPicture(p, s) {
    const a = s.a.of, b = s.b.of, red = (r, to = (v) => v) => line(r.of.edge(r.edge).line.map(to).map(down), 'strong');
    if (s.mirror) {
        // The two halves on each other, the one below drawn a little aside.
        const away = ([x, y]) => [x + 1.2, y + 1.2], ring = a.whole(p.allow);
        return [line(ring.map(away).map(down), 'cut', { close: true, fill: RIGHT }), line(ring.map(down), 'cut', { close: true, fill: WRONG }), red(s.a)];
    }
    const to = onto(s), out = [line(b.whole(p.allow).map(to).map(down), 'cut', { close: true, fill: RIGHT }), line(a.whole(p.allow).map(down), 'cut', { close: true, fill: WRONG, opacity: 0.9 }), red(s.a)];
    if (a.folded && b.folded) out.push(red(s.a, flip));
    return out;
}
function piecePicture(p, q, { hems = [], takes = false } = {}) {
    const out = [line(q.whole(p.allow).map(down), 'cut', { close: true, fill: WRONG })], both = (points, pen, more) => { out.push(line(points.map(down), pen, more)); if (q.folded) out.push(line(points.map(flip).map(down), pen, more)); };
    for (const h of hems) {
        const e = q.edge(h), l = e.line, o = mul(left(unit(sub(l[l.length - 1], l[0]))), q.sign * e.allow);
        // Turned in, its right side shows.
        both([...l, ...l.slice().reverse().map((v) => add(v, o))], 'thin', { close: true, fill: RIGHT });
        both(l, 'fold');
        both(l.map((v) => add(v, mul(o, 0.9))), 'strong');
    }
    if (takes) for (const t of q.takes) both(t.kind === 'dart' ? [t.a, t.tip, t.b] : [t.a, add(t.a, mul(t.axis, t.depth))], 'strong');
    for (const m of q.marks) both(m.line, 'mark');
    return out;
}
/** The drawing for a step, as an SVG; `width` in cm of paper. */
export function stepSvg(p, step, { width = 14, height = 7 } = {}) {
    const views = [], names = [];
    for (const n of step.sews.slice(0, 3)) { const s = p.seams.find((k) => k.name === n); if (!s) continue; views.push(seamPicture(p, s)); names.push(s.mirror ? `${s.a.piece} on its other half` : `${s.a.piece} on ${s.b.piece}`); }
    for (const n of step.takes) if (!views.length || !step.sews.length) { views.push(piecePicture(p, p.get(n), { takes: true })); names.push(n); }
    const hems = new Map();
    for (const h of step.hems) { const i = h.lastIndexOf('.'), q = h.slice(0, i); hems.set(q, [...(hems.get(q) || []), h.slice(i + 1)]); }
    for (const [q, list] of hems) if (views.length < 3) { views.push(piecePicture(p, p.get(q), { hems: list })); names.push(`${q}, wrong side`); }
    if (!views.length) for (const n of step.shows || []) if (p.pieces.has(n)) { views.push(piecePicture(p, p.get(n))); names.push(n); }
    if (!views.length) return svgOf([], { size: [width, 1], title: step.id });
    const each = (width - 0.6 * (views.length - 1)) / views.length, out = [];
    views.slice(0, 3).forEach((shapes, i) => {
        const b = box(shapes.flatMap((s) => s.points)), k = Math.min((each - 0.4) / b.size[0], (height - 1.2) / b.size[1]), x = i * (each + 0.6) + (each - b.size[0] * k) / 2, y = 0.2 + (height - 1.2 - b.size[1] * k) / 2;
        for (const s of shapes) out.push({ ...s, points: s.points.map((v) => [x + (v[0] - b.lo[0]) * k, y + (v[1] - b.lo[1]) * k]), solid: s.pen === 'strong' });
        out.push(text(names[i], [i * (each + 0.6) + each / 2, height - 0.25], 0.36, { middle: true }));
    });
    return svgOf(out, { size: [width, height], title: `${step.id}: ${names.join(', ')}` });
}

/** What to buy: cloth by its length, interfacing, notions, thread by the length of the seams. */
export function shopping(g) {
    const p = g.pattern, out = [], lay = g.lay, f = p.fabric;
    out.push(lay.missing.length ? `${f.name}, wider than ${cm(f.width)} cm: not all of it can be cut from that` : `${lay.buy} cm of ${f.name}, ${cm(f.width)} cm wide${f.repeat ? ', its pattern matched' : ''}${f.shrink > 1 ? ` (it shrinks some ${f.shrink} %: wash it before cutting; that is counted in)` : ''}`);
    for (const [n, l] of Object.entries(g.lays)) if (n !== 'main' && l.buy) out.push(`${l.buy} cm of ${n}${n === 'interfacing' ? ' to iron on' : ''}, ${l.width} cm wide`);
    out.push(...p.notions.map((n) => (n.count > 1 ? `${n.count} ${n.what}` : /^\d|^an? |^elastic|tape|bias/.test(n.what) ? n.what : `1 ${n.what}`)));
    // Two threads and the way through the cloth: some three times the seam; hems and neatened edges the same again.
    const run = p.seams.reduce((n, s) => n + p.lengths(s)[0] * (s.mirror ? 1 : 2), 0) + p.real.flatMap((q) => [...q.edges.values()].filter((e) => e.hem).map((e) => lengthOf(e.line) * 2)).reduce((a, b) => a + b, 0);
    out.push(`thread, some ${Math.ceil(run * 6 / 1000) * 10} m`, `needles: ${f.needle}`);
    return out;
}
/** Minutes: cutting out, and sewing; `practice` 1 for one who sews often, 1.7 for a first time. */
export function time(p, practice = 1.3) {
    const cut = 20 + p.real.reduce((n, q) => n + 4 + 2 * q.count, 0), sew = p.steps.reduce((n, s) => n + s.minutes, 0);
    return { cutting: Math.round(cut * practice / 5) * 5, sewing: Math.round(sew * practice / 5) * 5 };
}
export const hours = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);

/** The booklet: a page of HTML with all of it, for the screen or bro.pdf.print. */
export function booklet(g, { lays = [] } = {}) {
    const p = g.pattern, t = g.time, li = (list) => list.map((s) => `<li>${escaped(s)}</li>`).join('');
    const css = 'body,.tailor{font:10.5pt/1.45 "Segoe UI",system-ui,sans-serif;color:#222}.tailor h1{font-size:20pt;margin:0 0 2mm}.tailor h2{font-size:13pt;margin:7mm 0 2mm;break-after:avoid}.tailor .step{break-inside:avoid;margin:0 0 5mm;display:block}.tailor .step svg,.tailor .lay svg{display:block;margin:2mm 0;max-width:100%;height:auto}.tailor table{border-collapse:collapse}.tailor td,.tailor th{padding:1mm 4mm 1mm 0;text-align:left;border-bottom:0.2mm solid #ddd;vertical-align:top}.tailor .key span{display:inline-block;width:4mm;height:3mm;border:0.2mm solid #888;margin:0 1mm 0 4mm}';
    const found = g.problems;
    return `<style>${css}</style><article class="tailor"><h1>${escaped(p.name)}</h1><p>${escaped(g.summary)}</p>
<h2>To buy</h2><ul>${li(g.shopping)}</ul>
<h2>Pieces</h2><table><tr><th></th><th>piece</th><th>cut</th></tr>${p.real.map((q, i) => `<tr><td>${i + 1}</td><td>${escaped(q.name)}</td><td>${escaped(counts(q))}</td></tr>`).join('')}</table>
<h2>On the cloth</h2><div class="lay">${lays.join('')}</div>
<h2>Sewing</h2><p>Cutting out takes about ${hours(t.cutting)}, sewing ${hours(t.sewing)}. Seams are ${cm(p.allow)} cm from the edge unless something else is said. Press each seam before it is crossed by another.</p><p class="key"><span style="background:${RIGHT}"></span>right side of the cloth<span style="background:${WRONG}"></span>wrong side<span style="background:#c5281c"></span>sewn in this step</p>
${p.steps.map((s, i) => `<div class="step"><b>${i + 1}. ${escaped(s.id[0].toUpperCase() + s.id.slice(1))}</b> (${hours(s.minutes)})<br>${escaped(s.text)}${stepSvg(p, s)}</div>`).join('')}
${p.notes.length ? `<h2>Good to know</h2><ul>${li(p.notes)}</ul>` : ''}
<h2>Checked</h2>${found.length ? `<p>To be put right:</p><ul>${li(found)}</ul>` : '<p>The seams match, there is room to move, it goes on over what it must, the pieces fit on the cloth, and every step can be reached.</p>'}</article>`;
}
