// lib/survey/ask/design.js: who compares what. A question of pairs, of best and
// worst, or of cards is asked in several versions, so that over all people every
// item is seen about equally often, beside every other, and in every place. Each
// person gets one version; the answers say which.

import { Random } from '/lib/frame/random.js';

export const VERSIONS = 12;

const grid = (n) => Array.from({ length: n }, () => new Array(n).fill(0));

/** Pairs: a version is a list of `[left, right]`, items by their place. */
export function pairDesign(n, times, seed) {
    const dice = new Random(seed), all = [], left = new Array(n).fill(0);
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) all.push({ a, b, used: 0 });
    return Array.from({ length: VERSIONS }, () => {
        const seen = new Array(n).fill(0), version = [];
        while (version.length < Math.min(times, all.length)) {
            const free = dice.shuffle(all.filter((p) => !version.includes(p)));
            // The least used pair first; among those, the items this person has seen least.
            const best = free.reduce((x, y) => (y.used - x.used || (seen[y.a] + seen[y.b]) - (seen[x.a] + seen[x.b])) < 0 ? y : x);
            best.used++; seen[best.a]++; seen[best.b]++;
            version.push(best);
        }
        return dice.shuffle(version.slice()).map(({ a, b }) => { const flip = left[a] > left[b] || (left[a] === left[b] && dice.uniform() < 0.5), pair = flip ? [b, a] : [a, b]; left[pair[0]]++; return pair; });
    });
}

/** Best and worst: a version is a list of sets, each `size` items by their place. */
export function bestDesign(n, size, times, seed) {
    const dice = new Random(seed), used = new Array(n).fill(0), beside = grid(n), place = Array.from({ length: n }, () => new Array(size).fill(0));
    return Array.from({ length: VERSIONS }, () => {
        const seen = new Array(n).fill(0);
        return Array.from({ length: times }, () => {
            const set = [];
            while (set.length < size) {
                const free = dice.shuffle(Array.from({ length: n }, (_, i) => i).filter((i) => !set.includes(i))), cost = (i) => seen[i] * 1e6 + used[i] * 1e3 + set.reduce((s, j) => s + beside[i][j], 0);
                set.push(free.reduce((x, y) => (cost(y) < cost(x) ? y : x)));
            }
            set.forEach((i, k) => { used[i]++; seen[i]++; set.forEach((j, l) => { if (l !== k) beside[i][j]++; }); });
            // Each to the place where it has been least.
            const out = new Array(size), open = new Set(out.keys());
            for (const i of dice.shuffle(set.slice())) { const at = [...open].reduce((x, y) => (place[i][y] < place[i][x] ? y : x)); out[at] = i; open.delete(at); place[i][at]++; }
            return out;
        });
    });
}

/** Cards: a version is a list of sets, a set a list of cards, a card the place of its level in each attribute. */
export function cardDesign(levels, size, times, seed) {
    const dice = new Random(seed), used = levels.map((n) => new Array(n).fill(0));
    const together = levels.map((n, a) => levels.map((m, b) => (b > a ? Array.from({ length: n }, () => new Array(m).fill(0)) : null)));
    const set = () => {
        const cards = Array.from({ length: size }, () => []);
        levels.forEach((n, a) => {
            // Different levels on the cards of a set as far as there are any, the least used first.
            const order = dice.shuffle(Array.from({ length: n }, (_, l) => l)).sort((x, y) => used[a][x] - used[a][y]), some = Array.from({ length: size }, (_, k) => order[k % n]);
            dice.shuffle(some).forEach((l, k) => cards[k].push(l));
        });
        return cards;
    };
    const cost = (cards) => {
        let c = 0;
        for (let k = 0; k < size; k++) {
            for (let j = 0; j < k; j++) if (cards[k].every((l, a) => l === cards[j][a])) c += 1e9;
            for (let a = 0; a < levels.length; a++) for (let b = a + 1; b < levels.length; b++) c += together[a][b][cards[k][a]][cards[k][b]] * levels[a] * levels[b];
        }
        return c;
    };
    return Array.from({ length: VERSIONS }, () => Array.from({ length: times }, () => {
        let best = null, least = Infinity;
        for (let i = 0; i < 24; i++) { const s = set(), c = cost(s); if (c < least) { least = c; best = s; } }
        for (const card of best) card.forEach((l, a) => { used[a][l]++; for (let b = a + 1; b < levels.length; b++) together[a][b][l][card[b]]++; });
        return best;
    }));
}
