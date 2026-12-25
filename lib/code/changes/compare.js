// compare.js — two versions of some files as facts.js reads them, put side by side: which declaration became which, also
// under another name or in another file, and in what way each is another one now.

import { isType } from './facts.js';

const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const isFn = (d) => d.params !== null;
const base = (d) => `${d.within}\0${d.name}\0${d.mark}`;

// How much two lists of tokens have in common, 0 to 1.
const bags = new WeakMap();
function bagOf(d) {
    let own = bags.get(d);
    if (!own) { const map = new Map(); let size = 0; for (const list of [d.sig, d.code]) for (const v of list) { map.set(v, (map.get(v) || 0) + 1); size++; } bags.set(d, own = { map, size }); }
    return own;
}
function alike(a, b) {
    const x = bagOf(a), y = bagOf(b), most = Math.max(x.size, y.size), least = Math.min(x.size, y.size);
    if (!most) return 0;
    if (least / most < 0.4) return 0;
    let both = 0;
    for (const [v, n] of x.map) both += Math.min(n, y.map.get(v) || 0);
    return 2 * both / (x.size + y.size);
}

/**
 * Which declaration became which: { pairs: [[old, new]], gone, fresh }. `files` are [{ a, b }], the facts of a file before and after, null
 * where it was not or is not there.
 */
export function pair(files) {
    const pairs = [], gone = new Set(), fresh = new Set(), types = new Map();
    const put = (o, n) => { pairs.push([o, n]); gone.delete(o); fresh.delete(n); };
    for (const { a, b } of files) { for (const d of a ? a.decls : []) gone.add(d); for (const d of b ? b.decls : []) fresh.add(d); }
    const homes = new Map(files.filter((f) => f.a).map((f) => [f.a.file, f.b ? f.b.file : '']));

    // Those of one name in one place: with the same parameters first, then in their order.
    const byName = (wanted, where) => {
        const groups = new Map();
        for (const d of fresh) if (wanted(d)) { const k = `${d.file}\n${base(d)}`; if (groups.has(k)) groups.get(k).push(d); else groups.set(k, [d]); }
        const olds = new Map();
        for (const d of gone) if (wanted(d)) { const k = where(d); if (groups.has(k)) { if (olds.has(k)) olds.get(k).push(d); else olds.set(k, [d]); } }
        for (const [k, list] of olds) {
            const news = groups.get(k);
            for (const test of [(o, n) => o.kind === n.kind && same(o.sig, n.sig) && same(o.code, n.code), (o, n) => same(o.sig, n.sig), () => true]) for (const o of list) { if (!gone.has(o)) continue; const n = news.find((x) => fresh.has(x) && test(o, x)); if (n) put(o, n); }
        }
    };
    // Elsewhere, or under another name: the ones most alike first.
    const byCode = (wanted) => {
        const left = [...gone].filter(wanted), right = [...fresh].filter(wanted), all = [];
        if (left.length * right.length > 250000) return;
        for (const o of left) for (const n of right) {
            if (o.how !== n.how || isFn(o) !== isFn(n) || isType(o.kind) !== isType(n.kind) || o.abstract !== n.abstract) continue;
            const named = o.name === n.name && o.mark === n.mark, close = o.file === n.file || homes.get(o.file) === n.file, exact = same(o.sig, n.sig) && same(o.code, n.code), size = bagOf(o).size;
            const much = exact ? 1 : alike(o, n);
            // A name that stayed says a lot; without it a short thing is like many others.
            if (named ? much < 0.4 : exact ? size < (close ? 3 : 10) : size < 20 || much < 0.75) continue;
            if (named && o.within !== n.within && !exact && size < 20 && isFn(o) && o.within && n.within) continue;
            all.push({ o, n, much: much + (named ? 1 : 0) + (close ? 0.1 : 0) + (o.within === n.within ? 0.05 : 0), sure: named });
        }
        all.sort((x, y) => y.much - x.much);
        for (const { o, n, much, sure } of all) {
            if (!gone.has(o) || !fresh.has(n)) continue;
            // Two that fit as well: which one it became is not known.
            if (!sure && bagOf(o).size < 10 && all.some((x) => (x.o === o) !== (x.n === n) && x.much === much && gone.has(x.o) && fresh.has(x.n))) continue;
            put(o, n);
        }
    };

    byName((d) => isType(d.kind), (d) => `${homes.get(d.file)}\n${base(d)}`);
    byCode((d) => isType(d.kind));
    // What is in a class that has another name or place now is looked for there.
    for (const [o, n] of pairs) { const join = o.how === 'cpp' ? '::' : '.', full = (d) => (d.within ? d.within + join : '') + d.name; if (full(o) !== full(n) || homes.get(o.file) !== n.file) types.set(`${o.file}\n${full(o)}`, { file: n.file, within: full(n) }); }
    const other = (d) => !isType(d.kind), anywhere = new Map([...types].map(([k, v]) => [k.slice(k.indexOf('\n') + 1), v]));
    if (types.size) byName((d) => other(d) && !!d.within, (d) => { const to = types.get(`${d.file}\n${d.within}`); return to ? `${to.file}\n${to.within}\0${d.name}\0${d.mark}` : ''; });
    // The methods of a type stand in other files than it, in C++ and Go.
    if (types.size) byName((d) => other(d) && !!d.within, (d) => { const to = anywhere.get(d.within); return to && !types.has(`${d.file}\n${d.within}`) ? `${homes.get(d.file)}\n${to.within}\0${d.name}\0${d.mark}` : ''; });
    byName(other, (d) => `${homes.get(d.file)}\n${base(d)}`);
    byCode((d) => other(d) && !d.within);
    byCode((d) => other(d));
    return { pairs, gone: [...gone], fresh: [...fresh] };
}

// ── In what way ─────────────────────────────────────────────────────────────

// Tokens with some names as others: a parameter by its place, a thing by the name that it has now.
function seen(list, places, names = null) {
    return list.map((v, i) => { const member = /^(?:\.|\?\.|->|::)$/.test(list[i - 1] || ''); return !member && places.has(v) ? places.get(v) : names && names.has(v) ? names.get(v) : v; });
}
const placesOf = (d) => new Map((d.params || []).map((p, i) => [p.name, `\x03${i}`]).filter(([name], i) => name && d.params[i].plain));

// The tokens without what some functions are given.
function without(list, names) {
    const out = [];
    for (let i = 0; i < list.length; i++) {
        out.push(list[i]);
        if (!names.has(list[i]) || list[i + 1] !== '(') continue;
        let depth = 0;
        for (i++; i < list.length; i++) { if (/^[([{]$|\$\{$/.test(list[i])) depth++; else if (/^[)\]}]/.test(list[i]) && !--depth) break; }
        out.push('(', ')');
    }
    return out;
}

// In Python a type that was not written before asks nothing new of anybody.
const otherType = (d, a, b) => a.replace(/\s/g, '') !== b.replace(/\s/g, '') && (d.how !== 'python' || (!!a && !!b));

/** What somebody who calls it has to know: the parameters, by their types where a language has them, in their order. */
function asks(o, n) {
    const typed = /^(?:go|cpp)$/.test(o.how), a = o.params, b = n.params;
    if (a.length !== b.length) return true;
    if (a.some((p, i) => otherType(o, p.type, b[i].type) ||p.value !== b[i].value || p.rest !== b[i].rest || p.plain !== b[i].plain || (!p.plain && p.text !== b[i].text))) return true;
    const x = a.map((p) => p.name), y = b.map((p) => p.name);
    if (same(x, y)) return false;
    // Python's can be given by name; the same ones in another order are others.
    if (o.how === 'python' || (x.every(Boolean) && same(x.slice().sort(), y.slice().sort()))) return true;
    return !typed && !same(seen(o.code, placesOf(o)), seen(n.code, placesOf(n)));
}

const MODS = /^(?:async|static|get|set|const|constexpr|noexcept|virtual|override|final|inline|explicit|\*|let|var)$/;
// What stands before and after the list of parameters.
function modsOf(d) { const out = []; let depth = 0; for (const v of d.sig) { if (v === '(') depth++; else if (v === ')') depth--; else if (!depth && MODS.test(v)) out.push(v); } return out; }

const NOT_CALLS = /^(?:if|for|while|switch|catch|return|function|await|typeof|sizeof|and|or|not|in|is|elif|assert|with|print|func|async|new|throw|delete|case|else|yield|lambda|except|raise|super)$/;
const callsOf = (list) => { const out = new Map(); list.forEach((v, i) => { if (list[i + 1] === '(' && /^[\p{L}_$#\x01][\w$]*$/u.test(v) && !NOT_CALLS.test(v) && list[i - 1] !== 'function' && list[i - 1] !== 'def' && list[i - 1] !== 'func') out.set(v, (out.get(v) || 0) + 1); }); return out; };
const count = (list, re) => list.reduce((n, v) => n + (re.test(v) ? 1 : 0), 0);

/** What a body does that it did not, in words, by what can be seen in its tokens. */
export function said(a, b, own = '') {
    const out = [], x = callsOf(a), y = callsOf(b), show = (v) => (v === '\x01' ? own : v), names = (from, not) => [...from.keys()].filter((v) => !not.has(v)).map(show), some = (list) => (list.length > 4 ? `${list.slice(0, 3).join(', ')} and ${list.length - 3} more` : list.join(', '));
    const more = names(y, x), less = names(x, y);
    if (more.length) out.push(`calls ${some(more)}`);
    if (less.length) out.push(`no longer calls ${some(less)}`);
    for (const [re, now, not] of [[/^(?:throw|raise|panic)$/, 'can fail by itself', 'no longer fails by itself'], [/^(?:await|co_await)$/, 'waits', 'no longer waits'], [/^(?:catch|except|recover)$/, 'catches errors', 'no longer catches errors']]) { const p = count(a, re), q = count(b, re); if (!p && q) out.push(now); else if (p && !q) out.push(not); }
    const p = count(a, /^(?:if|elif|case|\?|&&|\|\||and|or)$/), q = count(b, /^(?:if|elif|case|\?|&&|\|\||and|or)$/);
    if (q > p) out.push(`asks ${q - p === 1 ? 'one condition' : `${q - p} conditions`} more`); else if (q < p) out.push(`asks ${p - q === 1 ? 'one condition' : `${p - q} conditions`} less`);
    const r = count(a, /^return$/), s = count(b, /^return$/);
    if (r !== s && !out.length) out.push(s > r ? 'returns in more places' : 'returns in fewer places');
    return out;
}

/**
 * What became of each pair: [{ old, now, renamed, moved, asks, mods, how }]. `asks` is whether its callers have to know, `mods` the words
 * before its name that differ, [gone, new], `how` its body: 'same', 'comment', 'names' (only what it calls its own parameters), 'follows' (only names that
 * changed elsewhere), 'adapts' (only what it gives to functions that ask for something else now) or 'changed'.
 */
export function judge(pairs) {
    const out = pairs.map(([old, now]) => {
        const a = modsOf(old), b = modsOf(now), gone = a.filter((v) => !b.includes(v)), more = b.filter((v) => !a.includes(v));
        return { old, now, renamed: old.name !== now.name, moved: false, asks: isFn(old) && isFn(now) ? asks(old, now) || otherType(old, old.returns, now.returns) : false, mods: isFn(old) && (gone.length || more.length) ? [gone, more] : null, how: 'same' };
    });
    const names = new Map(), asked = new Set();
    for (const j of out) { if (j.renamed) names.set(j.old.name, j.now.name); if (j.asks) { asked.add(j.now.name); asked.add('\x01'); } }
    // A name that something else still has says nothing.
    for (const j of out) if (!j.renamed) names.delete(j.now.name);
    // The classes by their names in full: in one file, and those of another name now anywhere.
    const types = new Map();
    for (const j of out) if (isType(j.old.kind)) { const full = j.old.within + (j.old.within ? (j.old.how === 'cpp' ? '::' : '.') : '') + j.old.name; types.set(`${j.old.file}\n${full}`, j); if (j.renamed) types.set(full, j); }
    for (const j of out) {
        const { old, now } = j, join = old.how === 'cpp' ? '::' : '.', parent = old.within ? types.get(`${old.file}\n${old.within}`) || types.get(old.within) : null;
        // What went along with its class did not move by itself.
        j.moved = parent ? parent.now.within + (parent.now.within ? join : '') + parent.now.name !== now.within : old.file !== now.file || old.within !== now.within;
        j.with = parent || null;
        const x = isFn(old) ? old.code : [...old.sig, ...old.code], y = isFn(now) ? now.code : [...now.sig, ...now.code];
        if (same(x, y)) {
            // The text of a class has that of its members in it, which speak for themselves.
            const quiet = old.text === now.text || isType(old.kind) || j.renamed || j.asks || j.mods;
            j.how = quiet ? 'same' : isFn(old) && !same(old.sig, now.sig) ? 'names' : 'comment';
            continue;
        }
        const p = placesOf(old), q = placesOf(now), u = seen(x, p), v = seen(y, q);
        if (same(u, v)) { j.how = 'names'; continue; }
        const f = seen(x, p, names);
        if (same(f, v)) { j.how = 'follows'; continue; }
        // By their names where the places are others.
        if (same(seen(x, new Map(), names), y)) { j.how = 'follows'; continue; }
        if (asked.size && (same(without(f, asked), without(v, asked)) || same(without(seen(x, new Map(), names), asked), without(y, asked)))) { j.how = 'adapts'; continue; }
        j.how = 'changed';
        j.what = said(seen(x, new Map(), names), y, now.name);
    }
    return out;
}
