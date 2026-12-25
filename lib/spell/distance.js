// distance.js — how far one word is from another as slips go: a key beside the
// right one, two letters changed about or a letter doubled is less than any
// other letter in its place.

export const KEYBOARDS = {
    qwerty: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
    qwertz: ['qwertzuiopü', 'asdfghjklöä', 'yxcvbnm'],
    azerty: ['azertyuiop', 'qsdfghjklm', 'wxcvbn'],
};

/** For each key those beside it; each row lies about half a key to the right of the one above. */
export function neighbours(rows) {
    const out = new Map(), at = (y, x) => rows[y]?.[x];
    rows.forEach((row, y) => [...row].forEach((key, x) => {
        out.set(key, new Set([at(y, x - 1), at(y, x + 1), at(y - 1, x), at(y - 1, x + 1), at(y + 1, x - 1), at(y + 1, x)].filter(Boolean)));
    }));
    return out;
}

const bases = new Map();

/** A letter without its accent. */
function bare(c) {
    let b = bases.get(c);
    if (b === undefined) bases.set(c, b = c.normalize('NFD')[0]);
    return b;
}

const VOWELS = new Set('aeiouy');

function swapCost(a, b, keys) {
    if (bare(a) === bare(b)) return 0.3;
    if (keys.get(a)?.has(b)) return 0.7;
    return VOWELS.has(bare(a)) && VOWELS.has(bare(b)) ? 0.8 : 1;
}

/** What it costs to make `right` of `wrong`, or Infinity past `limit`. */
export function distance(wrong, right, keys, limit = 2.5) {
    const n = wrong.length, m = right.length;
    if (Math.abs(n - m) * 0.5 > limit) return Infinity;
    let before = null, last = new Float64Array(m + 1), row = new Float64Array(m + 1);
    for (let j = 1; j <= m; j++) last[j] = last[j - 1] + (j > 1 && right[j - 1] === right[j - 2] ? 0.5 : 1);
    for (let i = 1; i <= n; i++) {
        const a = wrong[i - 1], out = i > 1 && a === wrong[i - 2] ? 0.5 : 0.95;
        let least = row[0] = last[0] + out;
        for (let j = 1; j <= m; j++) {
            const b = right[j - 1], put = j > 1 && b === right[j - 2] ? 0.5 : 0.9;
            let cost = Math.min(last[j - 1] + (a === b ? 0 : swapCost(a, b, keys)), last[j] + out, row[j - 1] + put);
            if (before && a === right[j - 2] && b === wrong[i - 2] && a !== b) cost = Math.min(cost, before[j - 2] + 0.6);
            row[j] = cost;
            if (cost < least) least = cost;
        }
        if (least > limit) return Infinity;
        [before, last, row] = [last, row, before || new Float64Array(m + 1)];
    }
    // The first letter is seldom the wrong one.
    const cost = last[m] + (n && m && bare(wrong[0]) !== bare(right[0]) ? 0.4 : 0);
    return cost > limit ? Infinity : cost;
}

/** Every word one slip away: a letter gone, two changed about, another letter, one more. */
export function* edits(word, letters) {
    const abc = [...letters];
    for (let i = 0; i <= word.length; i++) {
        const a = word.slice(0, i), b = word.slice(i);
        if (b) yield a + b.slice(1);
        if (b.length > 1 && b[0] !== b[1]) yield a + b[1] + b[0] + b.slice(2);
        for (const c of abc) {
            if (b && c !== b[0]) yield a + c + b.slice(1);
            yield a + c + b;
        }
    }
}

/** Which letters a word has, as bits: two words of few slips have nearly the same. */
export function maskOf(word) {
    let mask = 0;
    for (let i = 0; i < word.length; i++) mask |= 1 << (word.charCodeAt(i) & 31);
    return mask;
}

export function bits(n) {
    n -= (n >>> 1) & 0x55555555;
    n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
    return Math.imul((n + (n >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}
