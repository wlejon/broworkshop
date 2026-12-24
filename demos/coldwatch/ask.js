// What was typed, as a list of boxes. Words are looked for in every name a box
// goes by; `to:hal` in one; `off>2`, `now<-10`, `eta<24` measure.

import { COUNT, CARGOES, PORTS, SHIPS, STATES, fleet as f } from './fleet.js';

const NAMES = { cargo: [f.cargo, CARGOES.map((c) => c.name)], from: [f.from, PORTS], to: [f.to, PORTS], ship: [f.ship, SHIPS], state: [f.state, STATES] };
for (const k in NAMES) NAMES[k][1] = NAMES[k][1].map((s) => s.toLowerCase());
const NUMBERS = { off: f.off, now: f.now, set: f.set, eta: f.eta };

/** `{ words, tests }` of a line of text. */
export function read(text) {
    const words = [], tests = [];
    for (const w of text.toLowerCase().match(/(?:[^\s"]|"[^"]*"?)+/g) ?? []) {
        let m = /^(off|now|set|eta)([<>]=?|=)(-?[\d.]+)$/.exec(w);
        if (m) { tests.push({ col: NUMBERS[m[1]], op: m[2][0], v: +m[3] }); continue; }
        if (/^(off|now|set|eta)[<>=]/.test(w)) continue;           // half typed
        m = /^(cargo|from|to|ship|state|box):(.*)$/.exec(w);
        const word = (m ? m[2] : w).replaceAll('"', '');
        if (word) words.push({ word, only: m?.[1] });
    }
    return { words, tests };
}

const mark = new Uint8Array(COUNT), hit = new Uint8Array(COUNT);
const named = (col, yes) => { for (let i = 0; i < COUNT; i++) hit[i] |= yes[col[i]]; };
const numbered = (id) => { for (let i = 0; i < COUNT; i++) if (mark[i] && !hit[i] && f.id[i].includes(id)) hit[i] = 1; };
/** The boxes a question means, into `out`; how many. `mark` has a 1 for each. */
export function find({ words, tests }, out) {
    mark.fill(1);
    for (const { word, only } of words) {
        hit.fill(0);
        for (const k in NAMES) if (!only || only === k) {
            const yes = Uint8Array.from(NAMES[k][1], (s) => +s.includes(word));
            if (yes.includes(1)) named(NAMES[k][0], yes);
        }
        // One or two letters are in most boxes' numbers, and mean none of them.
        const id = only === 'box' || (!only && (word.length > 2 || /\d/.test(word))) ? word.toUpperCase() : null;
        if (id) numbered(id);
        for (let i = 0; i < COUNT; i++) mark[i] &= hit[i];
    }
    for (const { col, op, v } of tests) {
        if (op === '>') for (let i = 0; i < COUNT; i++) mark[i] &= +(col[i] > v);
        else if (op === '<') for (let i = 0; i < COUNT; i++) mark[i] &= +(col[i] < v);
        else for (let i = 0; i < COUNT; i++) mark[i] &= +(Math.abs(col[i] - v) < 0.05);
    }
    let n = 0;
    for (let i = 0; i < COUNT; i++) if (mark[i]) out[n++] = i;
    return n;
}
export { mark };

const rank = (names) => { const order = names.map((_, i) => i).sort((a, b) => (names[a] < names[b] ? -1 : 1)); const r = new Float64Array(names.length); order.forEach((k, i) => { r[k] = i; }); return r; };
const ranks = Object.fromEntries(Object.entries(NAMES).map(([k, [, names]]) => [k, rank(names)]));
let idRank;
// Every key is a whole number under STEPS: how many have each, then each to its place.
const STEPS = 200001, starts = new Uint32Array(STEPS + 1), keys = new Uint32Array(COUNT), sorted = new Uint32Array(COUNT);
/** Sorts the first `n` of `list` by a column. Equal ones keep the order they had. */
export function sort(list, n, by, down) {
    if (by === 'box') idRank ??= rank(f.id);
    if (by === 'box') for (let k = 0; k < n; k++) keys[k] = idRank[list[k]];
    else if (ranks[by]) { const col = NAMES[by][0], r = ranks[by]; for (let k = 0; k < n; k++) keys[k] = r[col[list[k]]]; }
    else { const col = NUMBERS[by]; for (let k = 0; k < n; k++) keys[k] = Math.round(col[list[k]] * 100) + 100000; }
    if (down) for (let k = 0; k < n; k++) keys[k] = STEPS - 1 - keys[k];
    starts.fill(0);
    for (let k = 0; k < n; k++) starts[keys[k] + 1]++;
    for (let s = 1; s <= STEPS; s++) starts[s] += starts[s - 1];
    for (let k = 0; k < n; k++) sorted[starts[keys[k]]++] = list[k];
    list.set(sorted.subarray(0, n));
}
