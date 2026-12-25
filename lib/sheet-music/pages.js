// pages.js — a part on paper, its pages ending where a hand is free to turn them.
//
//   const pages = paged(partFor(piece, 'Cello'), { paper: 'A4' });
//   pages.turns;                  // [{after (page from 1), bar (as printed), seconds, ok}]
//   printed(pages, { path: 'cello.pdf' });

import { gathered } from './parts.js';
import { strokesOf } from './strokes.js';

const S = bro.score;
/** Width and height in pixels, 96 to an inch. */
export const PAPER = { A4: [794, 1123], letter: [816, 1056], A5: [559, 794] };

/**
 * A part (what `partFor` gives, or a score of one part) laid out: {count, svg(i), turns, rests,
 * findings, engraving}. `facing` (true) has two pages open, the first on the left, so that
 * every other one is turned; false is one at a time, as on a tablet. `turn` is how many
 * seconds a hand wants for it. `space` is between two staff lines, `margin` around, in pixels.
 */
export function paged(part, options) {
    const o = Object.assign({ paper: 'A4', space: 6.4, margin: 52, facing: true, turn: 1.8 }, options), whole = part.score || part, name = part.name || whole.parts[0].name, size = typeof o.paper === 'string' ? PAPER[o.paper] : o.paper;
    if (!size) throw new RangeError(`lib/sheet-music: paper is ${Object.keys(PAPER).join(', ')} or [width, height], not '${o.paper}'`);
    if (whole.parts.length !== 1) throw new RangeError('lib/sheet-music: pages are of one part: `partFor(score, name)`');
    const [width, height] = size, { score, rests, first } = gathered(whole), free = silences(whole), engrave = () => score.engrave({ width, height, space: o.space, margin: o.margin, partNames: false });
    for (const b of score.bars) if (b.break === 'page') b.break = '';
    let made = engrave();
    const turns = [], findings = [];
    for (let last = o.facing ? 1 : 0; last + 1 < made.pages.length; last += o.facing ? 2 : 1) {
        const here = made.bars.filter((b) => b.page === last), systems = [...new Set(here.map((b) => b.system))], next = here[here.length - 1].bar + 1;
        // From every bar line of the page: is a hand free there, and how full is the page then?
        const places = here.slice(1).map((b) => b.bar).concat(next).map((bar) => { const seconds = free(first[bar]), lines = systems.indexOf((here.find((b) => b.bar === bar - 1) || here[0]).system) + 1; return { bar, seconds, worth: (seconds >= o.turn ? 3 : 2 * seconds / o.turn) + 1.2 * lines / systems.length }; }).sort((a, b) => b.worth - a.worth);
        let chosen = null;
        for (const place of places) {
            const was = score.bars[place.bar].break;
            score.bars[place.bar].break = 'page';
            const now = engrave(), at = now.bars.find((b) => b.bar === place.bar);
            // The lines before it are broken anew, and have to stay on their page.
            if (at.page === last + 1) { made = now; chosen = place; break; }
            score.bars[place.bar].break = was;
        }
        if (!chosen) { const at = made.bars.find((b) => b.page === last + 1); chosen = { bar: at.bar, seconds: free(first[at.bar]) }; }
        const bar = score.bars[chosen.bar].number, ok = chosen.seconds >= o.turn;
        turns.push({ after: last + 1, bar, seconds: Math.round(chosen.seconds * 100) / 100, ok });
        if (!ok) findings.push({ rule: 'page-turn', severity: 'warning', bar: first[chosen.bar], at: S.fraction(0), voices: [name], text: `bar ${bar}: page ${last + 1} is turned with ${chosen.seconds.toFixed(1)} seconds to do it`, why: `a hand wants about ${o.turn}`, try: 'a smaller staff, another paper, or a copy of the next page to lay beside it' });
    }
    return { name, title: score.title, composer: score.composer, width, height, paper: o.paper, count: made.pages.length, turns, rests: rests.map((r) => ({ bar: score.bars[r.bar].number, count: r.count })), findings, engraving: made, svg: (i) => pageOf(made, i, { name, rests, turns, space: o.space, margin: o.margin }) };
}

/** Seconds of silence about the beginning of a bar, for the hand that has most of it. */
function silences(score) {
    const played = score.perform({ human: 0, phrasing: 0, repeats: false }), all = strokesOf(score, 0), staves = Array.from({ length: score.parts[0].staves }, (_, s) => all.filter((x) => x.staff === s));
    return (bar) => {
        const q = score.bars[bar].start.valueOf() * 4;
        return Math.max(...staves.map((list) => {
            let from = 0, to = played.quarters;
            for (const x of list) { if (x.from < q - 1e-6) { if (x.to > q + 1e-6) return 0; from = Math.max(from, x.to); } else to = Math.min(to, x.from); }
            return played.timeAt(to) - played.timeAt(from);
        }));
    };
}

const escape = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), f = (v) => Math.round(v * 100) / 100;
/** A page as SVG: what bro.score engraves, and the rests of many bars, the player's name, the number, and V.S. where a turn is quick. */
function pageOf(made, i, { name, rests, turns, space, margin }) {
    const out = [], { width, height } = made.pages[i], text = (t, x, y, size, anchor, style) => out.push(`<text x="${f(x)}" y="${f(y)}" font-family="Georgia, &quot;Times New Roman&quot;, serif" font-size="${f(size)}" text-anchor="${anchor}"${style || ''}>${escape(t)}</text>`);
    for (const r of rests) {
        const b = made.bars.find((x) => x.bar === r.bar);
        if (b.page !== i) continue;
        const x0 = made.locate(r.bar, 0).x + space * 0.4, x1 = b.x + b.width - space * 1.2;
        for (const s of made.staves) if (s.page === i && s.system === b.system) {
            const box = (x, y, w, h) => out.push(`<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"/>`);
            box(x0, s.y + space * 1.55, x1 - x0, space * 0.9);
            for (const x of [x0, x1]) box(x - space * 0.08, s.y + space, space * 0.16, space * 2);
            // How many, in the figures of a time signature.
            const signs = String(r.count).split('').map((c) => S.glyph(`timeSig${c}`, space)), wide = signs.reduce((a, g) => a + g.box[2] - g.box[0] + space * 0.12, 0);
            let x = (x0 + x1 - wide) / 2;
            for (const g of signs) { out.push(`<path transform="translate(${f(x - g.box[0])} ${f(s.y - space * 1.5)})" d="${g.path}"/>`); x += g.box[2] - g.box[0] + space * 0.12; }
        }
    }
    if (i) { text(name, margin, margin * 0.7, space * 1.9, 'start', ' font-style="italic"'); text(i + 1, width - margin, margin * 0.7, space * 1.9, 'end'); } else text(name, margin, margin, space * 2.4, 'start');
    const turn = turns.find((t) => t.after === i + 1);
    if (turn && !turn.ok) text('V.S.', width - margin, height - margin * 0.45, space * 2.2, 'end', ' font-style="italic"');
    return made.svg(i).replace(/<\/svg>\s*$/, `${out.join('')}</svg>`);
}

/** Pages of `paged` as a PDF: to `path`, or as bytes. Several, as an array, go into one file. */
export function printed(pages, options) {
    const list = [].concat(pages), [{ width, height, paper, title, name, composer }] = list, box = document.createElement('div'), sheets = list.flatMap((p) => Array.from({ length: p.count }, (_, i) => p.svg(i)));
    if (list.some((p) => p.width !== width || p.height !== height)) throw new RangeError('lib/sheet-music: one file has one size of paper');
    box.innerHTML = sheets.map((svg, i) => `<div style="width:${width}px;height:${height}px;overflow:hidden${i + 1 < sheets.length ? ';break-after:page' : ''}">${svg}</div>`).join('');
    document.body.append(box);
    try {
        return bro.pdf.print(box, Object.assign({ size: typeof paper === 'string' ? paper : { width, height }, margins: 0, title: [title, list.length > 1 ? '' : name].filter(Boolean).join(', ') }, composer ? { author: composer } : null, options));
    } finally { box.remove(); }
}
