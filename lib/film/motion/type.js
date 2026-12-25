// type.js — moving type: words that come one by one, at times of their own.
//
//   params: {
//     words: [{ text, at, colour, weight }],   // `at` in seconds of the clip; or `text`, with `start` and `every`
//     layout: 'poster',    // each line as wide as the box, so that short lines are large; or 'flow', a paragraph
//     lines: 3,            // of a poster; as many as fill the box best when not given
//     move: 'rise', time: 0.35, ease: 'outBack',     // how a word comes: a name of MOVES (text.js)
//     size: 0.09,          // of 'flow': a part of the picture's height
//     quiet: 0.2,          // of 'flow': how much of a word is seen before its time
//     now: '#e4572e',      // the colour of the word being said
//     font, weight, colour, align, box, ground,
//     leave: 3.2,          // when all of it goes, in seconds; it takes 0.3
//   }
//
// Words marked with stars in `text`, like *this*, have the colour `accent`.

import { MOVES } from '../text.js';
import { SANS, boxIn, fontAt, ground, measurer, once, progress } from './common.js';

const LEADING = 0.94;

function wordsIn({ words, text = '', start = 0.1, every = 0.12, accent, colour = '#17181c' }) {
    const list = words || text.split(/\s+/).filter(Boolean).map((w, i) => ({ text: w, at: start + i * every }));
    return list.map((w) => {
        const marked = /^\*(.+?)\*([.,;:!?…]*)$/.exec(w.text);
        return { ...w, text: marked ? marked[1] + marked[2] : w.text, colour: w.colour || (marked && accent) || colour };
    });
}

/** Words shared out over `n` lines so that the widest is as narrow as can be: where each line begins. */
export function breakEvenly(widths, gap, n) {
    const count = widths.length, sum = [0];
    widths.forEach((w, i) => sum.push(sum[i] + w + gap));
    const width = (a, b) => sum[b] - sum[a] - gap;
    // best[k][i]: the widest line when the words from i on are put on k lines.
    const best = [Array(count + 1).fill(Infinity)], next = [[]];
    best[0][count] = 0;
    for (let k = 1; k <= n; k++) {
        best.push(Array(count + 1).fill(Infinity));
        next.push([]);
        for (let i = 0; i < count; i++) for (let j = i + 1; j <= count; j++) {
            const w = Math.max(width(i, j), best[k - 1][j]);
            if (w < best[k][i]) { best[k][i] = w; next[k][i] = j; }
        }
    }
    const out = [];
    for (let k = n, i = 0; k > 0; k--) { out.push(i); i = next[k][i]; }
    return out;
}

const REF = 100;

function measured(p) {
    const ctx = measurer(), words = wordsIn(p), { font = SANS, weight = 800 } = p;
    for (const w of words) { ctx.font = fontAt(REF, { font, weight: w.weight || weight }); w.width = ctx.measureText(w.text).width; }
    ctx.font = fontAt(REF, { font, weight });
    const m = ctx.measureText('H');
    return { words, gap: ctx.measureText(' ').width, cap: m.actualBoundingBoxAscent };
}

// Each line is made as wide as the box; how many there are is what covers most of it.
function poster(p, box) {
    const { words, gap, cap } = measured(p);
    if (!words.length) return [];
    let best = null;
    const from = p.lines ? Math.min(p.lines, words.length) : 1, to = p.lines ? from : Math.min(words.length, 8);
    for (let n = from; n <= to; n++) {
        const starts = breakEvenly(words.map((w) => w.width), gap, n), lines = starts.map((a, i) => words.slice(a, starts[i + 1]));
        const wide = lines.map((l) => l.reduce((s, w) => s + w.width + gap, -gap));
        // A line of one short word is not let grow over half the box.
        const sizes = wide.map((w) => Math.min(box.w / w * REF, box.h * 0.5 / cap * REF));
        const space = REF / cap * 0.3, high = sizes.reduce((s, z, i) => s + z * cap / REF * (i ? 1 + space * LEADING * 0.9 : 1), 0), k = Math.min(1, box.h / high);
        const covers = k * k * sizes.reduce((s, z, i) => s + z * z / REF * wide[i], 0);
        if (!best || covers > best.covers) best = { covers, k, lines, sizes, space, high, wide };
    }
    const { k, lines, sizes, space, high, wide } = best, out = [];
    let y = box.y + (box.h - high * k) / 2;
    lines.forEach((line, i) => {
        const size = sizes[i] * k, tall = size * cap / REF;
        y += (i ? tall * space * LEADING * 0.9 : 0) + tall;
        const rest = box.w - wide[i] * size / REF;
        let x = box.x + (p.align === 'left' ? 0 : p.align === 'right' ? rest : rest / 2);
        for (const w of line) { out.push({ ...w, x, y, size, cap: tall, wide: w.width * size / REF }); x += (w.width + gap) * size / REF; }
    });
    return out;
}

function flow(p, box, height) {
    const { words, gap, cap } = measured(p), size = (p.size || 0.09) * height, k = size / REF, step = size * 1.32, rows = [[]], out = [];
    let x = 0;
    for (const w of words) {
        if (x > 0 && x + w.width * k > box.w) { rows.push([]); x = 0; }
        rows[rows.length - 1].push({ ...w, x, size, cap: cap * k, wide: w.width * k });
        x += (w.width + gap) * k;
    }
    const fits = Math.max(1, Math.floor(box.h / step)), high = Math.min(rows.length, fits) * step;
    rows.forEach((row, i) => {
        const last = row[row.length - 1], rest = last ? box.w - last.x - last.wide : 0, off = p.align === 'center' ? rest / 2 : p.align === 'right' ? rest : 0;
        for (const w of row) out.push({ ...w, row: i, x: box.x + off + w.x, y: box.y + (box.h - high) / 2 + step * i + (step + w.cap) / 2 });
    });
    // It goes up a line when words are said below the middle, as far as there is more.
    out.scroll = [];
    if (rows.length > fits) rows.forEach((row, i) => {
        const top = Math.min(rows.length - fits, Math.max(0, i - (fits >> 1))), was = out.scroll.length ? out.scroll[out.scroll.length - 1].top : 0;
        if (row.length && top !== was) out.scroll.push({ at: row[0].at - 0.2, top });
    });
    out.step = step;
    return out;
}

const laid = once(({ p, box, height }) => (p.layout === 'flow' ? flow(p, box, height) : poster(p, box)));

export function draw(ctx, { t, width, height, params }) {
    ground(ctx, params, width, height);
    const { leave = Infinity, ...p } = params, box = boxIn(p, width, height), list = laid({ p, box, height });
    const { font = SANS, weight = 800, move = 'rise', time = 0.35, quiet = 0.2, now = null } = p, how = p.ease || 'outCubic', gone = progress(t, leave, 0.3, 'inCubic');
    if (gone >= 1) return;
    ctx.save();
    ctx.globalAlpha *= 1 - gone;
    ctx.textBaseline = 'alphabetic';
    if (p.layout === 'flow') {
        ctx.beginPath();
        ctx.rect(box.x - box.w, box.y, box.w * 3, box.h);
        ctx.clip();
        let top = 0;
        for (const s of list.scroll) top += (s.top - top) * progress(t, s.at, 0.45, 'inOutCubic');
        ctx.translate(0, -top * list.step);
    }
    const base = ctx.globalAlpha;
    list.forEach((w, i) => {
        const u = Math.max(0, Math.min(1, time > 0 ? (t - w.at) / time : t >= w.at ? 1 : 0)), saying = now && t >= w.at && t < (list[i + 1] ? list[i + 1].at : w.at + 0.6);
        ctx.font = fontAt(w.size, { font, weight: w.weight || weight });
        ctx.fillStyle = saying ? now : w.colour;
        if (p.layout === 'flow') {
            ctx.globalAlpha = base * (quiet + (1 - quiet) * progress(t, w.at, Math.min(time, 0.2)));
            ctx.fillText(w.text, w.x, w.y);
            return;
        }
        if (u <= 0) return;
        const m = u < 1 ? (MOVES[move] || MOVES.fade)(1 - progress(t, w.at, time, how)) : {};
        ctx.save();
        ctx.globalAlpha = base * (m.snap ? 1 : Math.min(1, u * 1.8));
        // It turns and grows about its own middle.
        ctx.translate(w.x + w.wide / 2 + (m.x || 0) * w.size, w.y - w.cap / 2 + (m.y || 0) * w.size);
        if (m.rotate) ctx.rotate(m.rotate * Math.PI / 180);
        if (m.scale !== undefined) ctx.scale(m.scale, m.scale);
        if (m.blur > 0.002) ctx.filter = `blur(${(m.blur * w.size).toFixed(2)}px)`;
        ctx.fillText(w.text, -w.wide / 2, w.cap / 2);
        ctx.restore();
    });
    ctx.restore();
}
