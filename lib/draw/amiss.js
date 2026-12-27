// amiss.js — what is wrong with a figure in a pose, that a person sees at once and its maker does not.
//
//   import { amiss } from '/lib/draw/amiss.js';
//   amiss(bear.shapes(pose, { x: 900, y: 1100, scale: 0.9 }))      // [] or [{ part, what }, ...]
//
// It goes by what is seen of each part when all are laid over one another:
//   a pair (names that end in L and R, or -1 and 1) of which one shows and the other is covered, though what it is on
//   shows: one ear with its pink and one without;
//   a limb whose shoulder or hip lies over what is worn round the body (a part with `around: true`: a scarf, a collar, a belt):
//   give the limb a `root` (figure.js), so that only its far half is in front.
const PAIR = /^(.*?)(L|R|-?1)$/, OTHER = { L: 'R', R: 'L', 1: '-1', '-1': '1' };

/** For each shape its cells, and which shape is seen at each. */
function laid(shapes, cells) {
    const every = shapes.flatMap((s) => s.outline), xs = every.map((p) => p[0]), ys = every.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), step = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0) / cells || 1;
    const wide = Math.ceil((Math.max(...xs) - x0) / step) + 1, tall = Math.ceil((Math.max(...ys) - y0) / step) + 1, seen = new Int16Array(wide * tall).fill(-1);
    const own = shapes.map((s, n) => {
        const mine = []; if (!s.fill) return mine;
        for (let j = 0; j < tall; j++) {
            const y = y0 + (j + 0.5) * step, cuts = [];
            s.outline.forEach(([ax, ay], k) => { const [bx, by] = s.outline[(k + 1) % s.outline.length]; if ((ay > y) !== (by > y)) cuts.push(ax + (y - ay) / (by - ay) * (bx - ax)); });
            cuts.sort((a, b) => a - b);
            for (let k = 0; k + 1 < cuts.length; k += 2) for (let i = Math.max(0, Math.ceil((cuts[k] - x0) / step - 0.5)); i < wide && x0 + (i + 0.5) * step < cuts[k + 1]; i++) { mine.push(j * wide + i); seen[j * wide + i] = n; }
        }
        return mine;
    });
    return { own, seen, at: (x, y) => { const i = Math.floor((x - x0) / step), j = Math.floor((y - y0) / step); return i < 0 || j < 0 || i >= wide || j >= tall ? -1 : j * wide + i; }, place: (c) => [x0 + (c % wide + 0.5) * step, y0 + (Math.floor(c / wide) + 0.5) * step] };
}

export function amiss(shapes, { cells = 400 } = {}) {
    const { own, seen, place } = laid(shapes, cells), out = [], shown = own.map((mine, n) => mine.filter((c) => seen[c] === n).length / (mine.length || 1));
    shapes.forEach((s, n) => {
        const pair = PAIR.exec(s.name), twin = pair ? shapes.findIndex((o) => o.name === pair[1] + OTHER[pair[2]]) : -1;
        if (twin >= 0 && own[n].length > 8 && shown[n] < 0.12 && shown[twin] > 0.4) {
            // What it is on: the smallest part of the same side that holds nearly all of it.
            const mine = new Set(own[n]), on = shapes.map((o, k) => k).filter((k) => k !== n && PAIR.exec(shapes[k].name)?.[2] === pair[2] && own[k].filter((c) => mine.has(c)).length > 0.6 * mine.size).sort((a, b) => own[a].length - own[b].length)[0];
            if (on !== undefined && shown[on] > 0.35) out.push({ part: s.name, what: `it is covered, though ${shapes[on].name} shows and so does ${shapes[twin].name}` });
        }
        if (s.part?.around) shapes.forEach((o, k) => {
            if (k <= n || !o.root || !own[k].length) return;
            const [x, y, r] = o.root, over = own[k].filter((c) => { const [u, v] = place(c); return seen[c] === k && Math.hypot(u - x, v - y) < r; }), worn = new Set(own[n]);
            if (over.filter((c) => worn.has(c)).length > 0.02 * own[n].length) out.push({ part: o.name, what: `where it begins it lies over ${s.name}, which goes round the body` });
        });
    });
    return out;
}
