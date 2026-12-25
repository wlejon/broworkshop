// breaks.js — circles of imports, and for each the fewest and lightest imports
// without which there is none.

import { circles } from '/lib/diagram/from-code/clip.js';

/** More links than this in one circle are not all tried: the lightest are. */
const TRIED = 300;

/** The shortest way from one thing to another along links, as a list of them, or null. */
export function wayTo(from, to, links) {
    const next = new Map(), came = new Map([[from, null]]);
    for (const l of links) { if (!next.has(l.from)) next.set(l.from, []); next.get(l.from).push(l.to); }
    for (let edge = [from]; edge.length;) {
        const more = [];
        for (const a of edge) for (const b of next.get(a) || []) {
            if (came.has(b)) continue;
            came.set(b, a); more.push(b);
            if (b !== to) continue;
            const out = [b];
            for (let u = a; u !== null; u = came.get(u)) out.unshift(u);
            return out;
        }
        edge = more;
    }
    return null;
}

/** How many things are still in circles. */
const left = (ids, links) => circles(ids, links).reduce((a, c) => a + c.length, 0);

/**
 * What to take out of one circle: `[{ link, way }]`, `way` the shortest round through that link. One link
 * that ends all of it if there is such a one, else one after another, each the one that frees most;
 * `weight(link)` says how much hangs on it, and of two that do the same the lighter goes.
 */
export function cutsOf(ids, links, weight = () => 1) {
    const inside = new Set(ids), out = [];
    let own = links.filter((l) => inside.has(l.from) && inside.has(l.to)), now = ids;
    while (now.length && out.length < 12) {
        const in2 = new Set(now), all = own.filter((l) => in2.has(l.from) && in2.has(l.to)).sort((a, b) => weight(a) - weight(b));
        let best = null, least = Infinity;
        for (const l of all.slice(0, TRIED)) { const n = left(now, all.filter((q) => q !== l)); if (n < least) { least = n; best = l; } if (!n) break; }
        if (!best) break;
        const back = wayTo(best.to, best.from, all);
        out.push({ link: best, way: back ? [best.from, ...back] : [best.from, best.to] });
        own = own.filter((l) => l !== best);
        now = circles(now, own).flat();
    }
    return { cuts: out, rest: now.length };
}

/**
 * The circles of a project's files, the largest first: `[{ files, links, cuts: [{ from, to, line, names, way }], rest }]`.
 * `names` are what the import brings in, `rest` how many files are still in circles after the cuts listed.
 */
export function breaksOf(atlas) {
    const { circles: rounds, links } = atlas.graph, hard = links.filter((l) => !l.soft), names = (l) => atlas.namesOf(l);
    return rounds.map((files) => {
        const inside = new Set(files), own = hard.filter((l) => inside.has(l.from) && inside.has(l.to)), weigh = new Map(own.map((l) => { const n = names(l); return [l, n.includes('*') ? 6 : n.length || 3]; })), { cuts, rest } = cutsOf(files, own, (l) => weigh.get(l));
        return { files: files.slice().sort(), links: own.length, cuts: cuts.map(({ link, way }) => ({ from: link.from, to: link.to, line: link.line, names: names(link), way })), rest };
    }).sort((a, b) => b.files.length - a.files.length || (a.files[0] < b.files[0] ? -1 : 1));
}
