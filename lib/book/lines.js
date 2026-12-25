// lines.js — a paragraph broken into lines as a whole.
//
//   import { breakLines } from '/lib/book/lines.js';
//   const ways = breakLines(pieces, { widthAt: (line) => ({ x: 0, w: 372 }), space: 3.6 });
//   ways.get(7)     // the best way to make seven lines: { cost, lines: [{ from, to, x, w, gap, scale, hyphen }] }
//
// Line by line, a tight line leaves the next one its trouble. Here every way to break is weighed, and what a
// paragraph pays for is what a reader would see: spaces far from their size, a loose line under a tight one,
// hyphens and hyphens in a row, the same word over itself at an edge, spaces that stand above each other line
// after line and run down the page as a river, and a last line that is a scrap. The answer is the best way for each number of lines
// there may be, so that who makes pages can ask for one line more or fewer and know what it costs.
//
// Pieces are what cannot be parted: { w, text, space, break, hyphen, left, right, end }.
//   w       how wide; the pieces of one word add up to the word
//   space   a word space follows (a line may break there); `fixed` one that may not
//   break   what it costs to break after it where no space is (0 after a dash, more within a word); left out: never
//   hyphen  how wide the hyphen is that such a break sets
//   left, right   how far it may hang out of the line at that end, so that edges look straight
//   end     nothing: the paragraph ends (the last piece always does)
//
// `widthAt(line)` gives each line its place: beside an initial or a figure it is a short one.

const cube = (r) => 100 * Math.abs(r) ** 3;

/**
 * `space` the natural word space; `stretch`, `shrink` how far it goes with ease, as shares of it; `scale` how much letters
 * may be widened or narrowed (0.012: unseen); `linePenalty`, `inRow`, `river`, `stack` prices; `indent` of the first line;
 * `most` how many ways are kept beyond the best number of lines, either side.
 */
export function breakLines(pieces, { widthAt, space, stretch = 0.5, shrink = 0.28, scale = 0.012, indent = 0, linePenalty = 10, inRow = 6000, river = 1500, stack = 2500, uneven = 3000, most = 2, justify = true } = {}) {
    const n = pieces.length, W = new Float64Array(n + 1), S = new Int32Array(n + 1);
    pieces.forEach((p, i) => { W[i + 1] = W[i] + p.w; S[i + 1] = S[i] + (p.space ? 1 : 0); });
    const st = space * stretch, sh = space * shrink;
    /** The line of pieces from..to (without `to`), set at its place. */
    const setLine = (from, to, line) => {
        const { x, w } = widthAt(line), last = to === n, first = pieces[from], tail = pieces[to - 1], hyphen = !last && !tail.space && tail.hyphen ? tail.hyphen : 0;
        const inn = line === 0 ? indent : 0, left = first.left ?? 0, right = hyphen ? tail.hangs ?? hyphen * 0.6 : tail.right ?? 0;
        const letters = W[to] - W[from], gaps = S[to - 1] - S[from], free = w - inn + left + right - letters - hyphen - gaps * space;
        const soft = free > 0 ? gaps * st + scale * letters : gaps * sh + scale * letters, r = soft > 0 ? free / soft : free > 0.01 ? 50 : free < -0.01 ? -50 : 0;
        return { from, to, x: x + inn - left, w: w - inn + left + right, left, gaps, letters, r, free, hyphen, last };
    };
    /** Where its spaces stand, and how many lines each has been part of a river for. */
    const gapsOf = (l, above) => {
        const out = [], far = space * 0.75, wide = l.last && l.r > 0 ? space : space * (1 + (l.r > 0 ? stretch : shrink) * l.r); let x = l.x;
        for (let i = l.from; i < l.to - 1; i++) { x += pieces[i].w; if (pieces[i].space) { const c = x + wide / 2; let run = 1; for (const [g, k] of above) if (Math.abs(g - c) < far && k + 1 > run) run = k + 1; out.push([c, run]); x += wide; } }
        return out;
    };
    const wordAt = (i, step) => { let s = '', k = i; while (k >= 0 && k < n) { s = step > 0 ? s + pieces[k].text : pieces[k].text + s; if (step > 0 ? pieces[k].space : k && pieces[k - 1].space) break; k += step; } return s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); };

    const root = { at: 0, line: 0, cost: 0, fit: 1, above: [], prev: null, hyphens: 0 };
    let active = [root]; const ends = new Map();
    for (let to = 1; to <= n; to++) {
        const p = pieces[to - 1], end = to === n;
        if (!end && !p.space && p.break === undefined) continue;
        const best = new Map(), still = []; let rescue = null;
        for (const a of active) {
            const l = setLine(a.at, to, a.line), over = l.r < -1;
            if (over) { if (!rescue || a.cost < rescue.a.cost) rescue = { a, l }; continue; }
            still.push(a);
            const loose = l.last ? 0 : justify ? Math.max(0, l.r) : 0;
            // Far too loose is not weighed: a better place to break comes.
            if (!l.last && loose > 6 && a.line + 1 < 400 && l.free > l.w * 0.5) continue;
            add(a, l, false);
        }
        // Nothing fits and nothing else is left: a line that is too full is taken, and dear.
        if (!still.length && !best.size && rescue) add(rescue.a, rescue.l, true);
        active = still.concat([...best.values()]);

        function add(a, l, forced) {
            const r = l.last ? Math.min(0, l.r) : justify ? l.r : Math.min(0, l.r) + Math.max(0, l.free) / l.w, fit = r < -0.5 ? 0 : r <= 0.5 ? 1 : r <= 1.2 ? 2 : 3;
            const hyphen = !l.last && l.hyphen > 0, penalty = !l.last && !p.space ? p.break : 0;
            let cost = (linePenalty + cube(r)) ** 2 + penalty * penalty + (forced ? 1e8 : 0);
            if (Math.abs(fit - a.fit) > 1) cost += uneven;
            if (hyphen && a.hyphens) cost += inRow * a.hyphens;
            if (l.last) { const natural = l.letters + l.gaps * space, short = Math.max(l.w * 0.2, space * 9), left = l.w - natural; if (a.hyphens) cost += l.gaps ? inRow : inRow * 8; if (natural < short && a.line) cost += 26000 * (1 - natural / short) ** 2 + 2000; else if (left > 0 && left < space * 3) cost += 600; }
            const above = gapsOf(l, a.above); for (const [, k] of above) if (k > 2) cost += river * (k - 2) ** 2;
            if (a.prev) { if (wordAt(l.from, 1) === wordAt(a.at0, 1)) cost += stack; if (wordAt(to - 1, -1) === wordAt(l.from - 1, -1)) cost += stack; }
            const node = { at: to, at0: l.from, line: a.line + 1, cost: a.cost + cost, fit, above, prev: a, hyphens: hyphen ? a.hyphens + 1 : 0, l, own: cost };
            if (l.last) { const was = ends.get(node.line); if (!was || node.cost < was.cost) ends.set(node.line, node); } else { const key = node.line * 4 + fit, was = best.get(key); if (!was || node.cost < was.cost) best.set(key, node); }
        }
    }

    let ideal = null; for (const [k, v] of ends) if (ideal === null || v.cost < ends.get(ideal).cost) ideal = k;
    const out = new Map();
    for (const [k, node] of [...ends].sort((a, b) => a[0] - b[0])) {
        if (Math.abs(k - ideal) > most) continue;
        const lines = []; for (let a = node; a.prev; a = a.prev) lines.unshift(finish(a));
        out.set(k, { cost: node.cost, lines });
    }
    out.ideal = ideal;
    return out;

    /** What to do to a line so that it is as wide as its place. */
    function finish({ l, own }) {
        const loose = l.r > 0, ends = l.last && loose, r = ends || !justify ? 0 : l.r, letters = scale * Math.max(-1, Math.min(1.5, r)), left = l.free - letters * l.letters;
        return { from: l.from, to: l.to, x: l.x, w: l.w, r: l.r, hyphen: l.hyphen > 0, last: l.last, own, natural: l.last || !justify, scale: 1 + letters, gap: ends || !justify || !l.gaps ? space : space + left / l.gaps };
    }
}
