// ask.js — the three questions about a function of whole numbers, and their
// answers. No page here. bro proves (docs/solve-api.js: bro.prove, bro.fuzz,
// bro.superoptimize, bro.rewriteSource); whatever it says that can be run is
// run before it is believed.

export const LOW = -2147483648, HIGH = 2147483647;
export const TRIES = 500_000;
const EDGES = [0, 1, -1, 2, -2, 255, 256, -256, 65535, 65536, HIGH, HIGH - 1, LOW, LOW + 1, 1 << 30, -(1 << 30)];
export const GRID = 64;

const same = Object.is;

/** `function name(…) {…}` as something to call. */
export function compile(src) {
    let f;
    try { f = new Function(`"use strict"; return (${src.trim()}\n);`)(); } catch (e) { throw new Error(`It cannot be read: ${e.message}`); }
    if (typeof f !== 'function') throw new Error('Write it as a function: function f(x) { … }');
    if (f.length < 1) throw new Error('It needs a number to work on: function f(x) { … }');
    return f;
}

export function namesOf(src) {
    const m = /\(([^)]*)\)/.exec(src);
    return m ? m[1].split(',').map((s) => s.trim()).filter(Boolean) : [];
}

// The same numbers every time (xorshift).
function numbers(seed) {
    let s = seed | 0;
    return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s | 0; };
}

function attempt(f, args) { try { return f(...args); } catch (e) { return `error: ${e.message}`; } }
function prover(run) { try { return run(); } catch (e) { return { unable: e.message.replace(/^bro\.\w+: /, '') }; } }

/**
 * Do two functions give the same for every number? With `undo`, does the
 * second take back what the first did?
 * → { answer: 'same' | 'differ' | 'unsure', at, a, b, missed, near, points | plane }
 */
export function compare(first, second, undo = false) {
    const f = compile(first), g = compile(second), count = undo ? 1 : Math.max(f.length, g.length);
    const left = undo ? (x) => x : f, right = undo ? (x) => g(f(x)) : g;
    const r = prover(() => (undo ? bro.prove(first, { roundTripWith: second }) : bro.prove(second, { equivTo: first, domainMin: LOW, domainMax: HIGH })));
    const proven = !r.unable && !r.counterexample && (undo ? r.roundTripProven : r.equivalent) === true && r.verified === true;
    const differs = (args) => !same(attempt(left, args), attempt(right, args));

    const named = r.counterexample && r.counterexample.args ? r.counterexample.args.slice(0, count).map((v) => v | 0) : null;
    let at = named && named.length === count && differs(named) ? named : null;
    const byProof = !!at, tried = tryMany(differs, count);
    at ||= tried.first;
    const answer = at ? 'differ' : proven ? 'same' : 'unsure', out = { answer, count, at, byProof, missed: tried.differ, tries: tried.tries, names: namesOf(first) };
    if (at) Object.assign(out, { a: attempt(left, at), b: attempt(right, at) });
    out.near = near(left, right, at || new Array(count).fill(0), undo ? f : null);
    if (count === 1) out.points = points(left, right, at); else out.plane = tried.plane;
    return out;
}

function tryMany(differs, count) {
    const next = numbers(0xC0FFEE), plane = count > 1 ? { all: new Uint32Array(GRID * GRID), bad: new Uint32Array(GRID * GRID) } : null;
    const cell = (v) => Math.min(GRID - 1, Math.floor(((v - LOW) / 4294967296) * GRID));
    let differ = 0, first = null, tries = 0;
    const one = (args) => {
        tries++;
        const bad = differs(args), k = plane ? cell(args[1]) * GRID + cell(args[0]) : 0;
        if (plane) plane.all[k]++;
        if (!bad) return;
        differ++;
        if (plane) plane.bad[k]++;
        first ||= args.slice();
    };
    for (const a of EDGES) if (count === 1) one([a]); else for (const b of EDGES) one([a, b, ...new Array(count - 2).fill(0)]);
    const args = new Array(count).fill(0);
    for (let i = 0; i < TRIES; i++) { for (let k = 0; k < count; k++) args[k] = next(); one(args); }
    return { differ, first, tries, plane };
}

function near(left, right, at, between) {
    const rows = [];
    for (let d = -3; d <= 3; d++) {
        const x = at[0] + d;
        if (x < LOW || x > HIGH) continue;
        const args = [x, ...at.slice(1)], a = attempt(left, args), b = attempt(right, args);
        rows.push({ args, a: between ? attempt(between, args) : a, b, same: same(a, b), here: d === 0 });
    }
    return rows;
}

function points(left, right, at) {
    const next = numbers(0x5EED), xs = [...EDGES, ...(at || [])];
    for (let i = 0; i < 1200; i++) xs.push(next());
    return [...new Set(xs)].sort((p, q) => p - q).map((x) => { const a = attempt(left, [x]), b = attempt(right, [x]); return { x, a, b, same: same(a, b) }; });
}

// What a division by zero or a read past a list's end looks like when run.
const wrong = (v) => v === undefined || (typeof v === 'number' && !Number.isFinite(v)) || (typeof v === 'string' && v.startsWith('error: '));
const KINDS = { 'div-by-zero': 'divides by zero', 'out-of-bounds': 'reads past the end of a list' };

/**
 * What makes a function go wrong, and a number for every way through it.
 * → { troubles: [{ args, what, gives }], ways: [{ args, gives, wrong, rare }], hits, tries }
 */
export function breaks(src) {
    const f = compile(src), count = f.length, r = prover(() => bro.fuzz(src, { maxPaths: 16 }));
    if (r.unable) throw new Error(`This one is too much for it: ${r.unable}`);
    const next = numbers(0xF022), args = new Array(count).fill(0), seen = new Set();
    let hits = 0, found = null;
    for (let i = 0; i < TRIES; i++) {
        for (let k = 0; k < count; k++) args[k] = next();
        const v = attempt(f, args);
        if (wrong(v)) { hits++; found ||= args.slice(); }
        if (seen.size < 4096) seen.add(String(v));
    }
    const troubles = [], add = (a, what) => {
        const gives = attempt(f, a);
        if (a.length === count && wrong(gives) && !troubles.some((t) => t.what === what || t.args.join() === a.join())) troubles.push({ args: a, what, gives });
    };
    for (const z of r.hazards || []) if (Array.isArray(z.witnessArgs)) add(z.witnessArgs, KINDS[z.kind] || 'goes wrong');
    if (!troubles.length && found) add(found, 'goes wrong');
    const known = new Set(), ways = [];
    for (const t of r.testVectors || []) {
        if (!Array.isArray(t.args) || t.args.length !== count || known.has(t.args.join())) continue;
        known.add(t.args.join());
        const gives = attempt(f, t.args);
        ways.push({ args: t.args, gives, wrong: wrong(gives), rare: seen.size < 4096 && !seen.has(String(gives)) });
    }
    return { troubles, ways, hits, tries: TRIES };
}

const RUNS = 2_000_000;

/**
 * The same in fewer steps.
 * → { source: null | the new one, steps: [from, to], changes: [[from, to]], differ, tries, ms: [from, to] }
 */
export function simpler(src) {
    const f = compile(src), count = f.length, out = { source: null, steps: null, changes: [], differ: 0, tries: 0, ms: null };
    const whole = prover(() => bro.superoptimize(src, { maxCandidates: 2048 }));
    if (whole.optimized && whole.verified) Object.assign(out, { source: whole.optimizedSource, steps: [whole.stats.costBefore, whole.stats.costAfter] });
    else {
        const parts = prover(() => bro.rewriteSource(src, { requireFormalProof: true })), good = (parts.rewrites || []).filter((w) => w.provenEquivalent);
        if (whole.unable && parts.unable) throw new Error(`This one is too much for it: ${parts.unable}`);
        if (good.length && good.length === parts.rewrites.length) Object.assign(out, { source: parts.rewrittenSource, steps: [parts.estimatedOpsBefore, parts.estimatedOpsAfter], changes: good.map((w) => [w.beforeSnippet, w.afterSnippet]) });
    }
    const bare = (s) => s.replace(/[\s();]/g, '');
    if (!out.source || out.steps[1] >= out.steps[0] || bare(out.source) === bare(src)) return { ...out, source: null };
    const g = compile(out.source), tried = tryMany((args) => !same(attempt(f, args), attempt(g, args)), count);
    const time = (h) => { let sum = 0; const t = Date.now(); for (let i = 0; i < RUNS; i++) sum = (sum + h((i * 2654435761) | 0, (i * 40503) | 0)) | 0; return [Date.now() - t, sum][0]; };
    time(f); time(g);
    return Object.assign(out, { differ: tried.differ, tries: tried.tries, ms: [time(f), time(g)] });
}

/** Which lines of `a` went and which of `b` came. */
export function changedLines(a, b) {
    const n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1)), gone = new Set(), come = new Set();
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    let i = 0, j = 0;
    while (i < n || j < m) { if (i < n && j < m && a[i] === b[j]) { i++; j++; } else if (j >= m || (i < n && L[i + 1][j] >= L[i][j + 1])) gone.add(i++); else come.add(j++); }
    return { gone, come };
}
