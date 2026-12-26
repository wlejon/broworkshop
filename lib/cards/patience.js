// patience.js — the patience with seven columns, its rules and nothing of its looks.
//
//   import { createPatience } from '/lib/cards/patience.js';
//   const p = createPatience({ seed: 7 });            // a deal that can be won, found by winning it
//   p.state                                            // { stock, waste, home: [4 lists], columns: [7 lists of { id, up }] }; the last of a list is on top. id: 0..51, suit * 13 + rank, rank 0 the ace
//   p.turn(); p.where('column', 3, 2);                 // the next from the stock (or all of the waste back); where that card, with those on it, may go: ['home 1', 'column 5']
//   p.move('column', 3, 2, 'column 5'); p.best('waste'); p.undo(); p.won
//
// One card at a time from the stock, as often as one likes. Suits 0 and 2 are dark, 1 and 3 are red (spades, hearts, clubs, diamonds).
const dark = (id) => Math.floor(id / 13) % 2 === 0, rankOf = (id) => id % 13, suitOf = (id) => Math.floor(id / 13);
export const shuffled = (seed) => { let s = (Math.imul(seed + 1, 2654435761) ^ 0x5bd1e995) >>> 0 || 1; const next = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }, a = Array.from({ length: 52 }, (_, i) => i); for (let i = 0; i < 8; i++) next(); for (let i = 51; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function dealt(seed) { const a = shuffled(seed), columns = Array.from({ length: 7 }, (_, c) => Array.from({ length: c + 1 }, (_, i) => ({ id: a.pop(), up: i === c }))); return { stock: a, waste: [], home: [[], [], [], []], columns }; }
const copy = (s) => ({ stock: [...s.stock], waste: [...s.waste], home: s.home.map((h) => [...h]), columns: s.columns.map((c) => c.map((q) => ({ ...q }))) });
const goesHome = (s, id) => s.home[suitOf(id)].length === rankOf(id), goesOn = (col, id) => (col.length ? col.at(-1).up && dark(col.at(-1).id) !== dark(id) && rankOf(col.at(-1).id) === rankOf(id) + 1 : rankOf(id) === 12);
/** The cards that go together from there, or null if they may not be taken. */
function taken(s, from, i, at) { if (from === 'waste') return s.waste.length ? [s.waste.at(-1)] : null; if (from === 'home') return s.home[i].length ? [s.home[i].at(-1)] : null; const c = s.columns[i], k = at ?? c.length - 1; return c[k]?.up ? c.slice(k).map((q) => q.id) : null; }
function places(s, from, i, at) { const ids = taken(s, from, i, at); if (!ids) return []; const out = []; if (ids.length === 1 && from !== 'home' && goesHome(s, ids[0])) out.push(`home ${suitOf(ids[0])}`); s.columns.forEach((c, k) => { if ((from !== 'column' || k !== i) && goesOn(c, ids[0])) out.push(`column ${k}`); }); return out; }
function go(s, from, i, at, to) { const ids = taken(s, from, i, at), [kind, k] = to.split(' '); if (from === 'waste') s.waste.pop(); else if (from === 'home') s.home[i].pop(); else { s.columns[i].length -= ids.length; const top = s.columns[i].at(-1); if (top) top.up = true; } if (kind === 'home') s.home[+k].push(ids[0]); else s.columns[+k].push(...ids.map((id) => ({ id, up: true }))); }

/** Whether a deal can be won, by trying: true, or null if it was not found within `limit` positions. */
export function winnable(state, limit = 6000) {
    const seen = new Set(), name = (s) => s.columns.map((c) => c.map((q) => (q.up ? q.id : -1 - q.id)).join()).sort().join('|') + '#' + s.home.map((h) => h.length).join() + '#' + s.waste.length; let n = 0; const stack = [copy(state)];
    while (stack.length && n++ < limit) {
        const s = stack.pop(); if (s.home.every((h) => h.length === 13) || (!s.stock.length && !s.waste.length && s.columns.every((c) => c.every((q) => q.up)))) return true; const key = name(s); if (seen.has(key)) continue; seen.add(key); const next = [], low = Math.min(...s.home.map((h) => h.length));
        const add = (from, i, at, to, worth) => { const t = copy(s); go(t, from, i, at, to); next.push([worth, t]); };
        s.columns.forEach((c, i) => { const first = c.findIndex((q) => q.up); for (let at = first; at >= 0 && at < c.length; at++) for (const to of places(s, 'column', i, at)) { const home = to[0] === 'h', opens = at === first && first > 0, empties = at === 0; if (home) add('column', i, at, to, rankOf(c[at].id) <= low + 1 ? 100 : opens ? 60 : 30); else if (opens) add('column', i, at, to, 50 + c.length); else if (empties && !(rankOf(c[0].id) === 12)) add('column', i, at, to, 20); else if (at > first && goesHome(s, c[at - 1].id)) add('column', i, at, to, 15); } });
        // Every card of the stock can be come at sooner or later: turned to it, and taken.
        const ring = [...s.waste, ...[...s.stock].reverse()]; ring.forEach((id, j) => { const t = copy(s); t.waste = ring.slice(0, j + 1); t.stock = ring.slice(j + 1).reverse(); for (const to of places(t, 'waste')) { const u = copy(t); go(u, 'waste', 0, null, to); next.push([to[0] === 'h' ? (rankOf(id) <= low + 1 ? 90 : 25) : 10 + rankOf(id) / 13, u]); } });
        next.sort((a, b) => a[0] - b[0]); for (const [, t] of next) stack.push(t);
    }
    return null;
}

export function createPatience({ seed = 1, sure = true, state = null } = {}) {
    let s = state ? copy(state) : dealt(seed), used = seed; if (sure && !state) while (!winnable(s)) s = dealt(used += 1000003); const past = [], keep = () => { past.push(copy(s)); };
    return {
        get state() { return s; }, get seed() { return used; }, get won() { return s.home.every((h) => h.length === 13); }, get moves() { return past.length; },
        turn() { if (!s.stock.length && !s.waste.length) return false; keep(); if (s.stock.length) s.waste.push(s.stock.pop()); else { s.stock = s.waste.reverse(); s.waste = []; } return true; },
        taken: (from, i, at) => taken(s, from, i, at), where: (from, i, at) => places(s, from, i, at),
        move(from, i, at, to) { if (!places(s, from, i, at).includes(to)) return false; keep(); go(s, from, i, at, to); return true; },
        /** Where a card would go if one only tapped it: home, or onto a column with cards in it, or an empty one if that helps. */
        best(from, i, at) { const w = places(s, from, i, at); return w.find((q) => q[0] === 'h') ?? w.find((q) => s.columns[+q.split(' ')[1]].length) ?? (from === 'column' && (at ?? s.columns[i].length - 1) === 0 ? null : w[0] ?? null); },
        undo() { if (!past.length) return false; s = past.pop(); return true; },
        /** Every card lies open: the rest is only carrying. */
        get open() { return !s.stock.length && s.waste.length < 2 && s.columns.every((c) => c.every((q) => q.up)); },
    };
}
