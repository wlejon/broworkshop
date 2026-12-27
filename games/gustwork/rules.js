// rules.js — Gustwork. A tower in the wind: everybody builds one tower of the same pieces,
// takes apart what stands, and makes it higher, for seven gusts that one sees coming. There
// is no clock while anybody builds. What stands in the gust counts for its height, what
// falls is gone. (Rules only: plain data, the same everywhere. room.js plays it.)
import { PIECES, kindOf } from '/lib/together/table.js';
import { stir, goWithout } from '/lib/together/still.js';
import { fade, ask, answer, agreed, firstOf } from '/lib/together/again.js';
import { stand, goes } from './tower.js';
import { think } from './partner.js';

export const SEATS = 4, GUSTS = 7, BUILD = 0, BLOWS = 1, OVER = 2;
export const OPS = { PUT: 1, STOREY: 2, DONE: 3, BET: 4, RUN: 5, WISH: 6, WITHOUT: 7, UNDO: 8, SET: 9 };
/** Where a piece may go: back to the ground, or a storey that has its own number from 1 on. */
export const GROUND = 0;
const NAMES = ['Ada', 'Mirre', 'Osk', 'Pell'];
/** How long a gust takes, in frames, and when in it what does not hold goes over. */
export const STORM = 290, BREAKS = 80;
/** So many pieces lie there as a gust begins to be awaited: more people, more pieces. */
export const plenty = (many) => 11 + 2 * many;

const dice = (s, n) => { s.luck = (Math.imul(s.luck, 48271) + 11) >>> 0; return Math.floor(s.luck / 4294967296 * n); };
const people = (s) => s.players.filter((p) => p.on && !p.computer);
export const waited = (s) => people(s).filter((p) => !p.away);
/** The gust that comes: side and strength, both to be seen. */
function weather(s) {
    s.wind = (dice(s, 2) ? 1 : -1) * (2 + s.gust * 2 + dice(s, 3));
}
/** The wind as tower.js takes it: strength 10 moves the middle of what is one high by a twentieth. */
export const push = (s) => s.wind / 200;
export const now = (s, storeys = s.storeys) => stand(storeys.map((o) => o.ids), push(s));
const bring = (s) => { for (let n = plenty(s.players.filter((p) => p.on).length) - s.yard.length; n > 0 && s.bag.length; n--) s.yard.push(s.bag.splice(dice(s, s.bag.length), 1)[0]); };

function run(s, partners) {
    s.runs++; s.phase = BUILD; s.t = 0; s.gust = 1; s.sum = 0; s.best = 0; s.count = 0; s.bet = 0; s.course = []; s.back = []; s.last = null;
    s.bag = Array.from({ length: PIECES }, (_, i) => i); s.yard = []; s.storeys = [];
    s.partners = partners; seat(s);
    for (const p of s.players) { p.done = false; p.laid = 0; p.next = null; p.after = false; p.acts = 0; }
    bring(s);
    weather(s);
}
/** Computers take free places until as many go along as are wanted. */
function seat(s) {
    let free = s.partners;
    s.players.forEach((p, i) => { if (p.on && !p.computer) return; const on = free > 0; if (on) free--; if (on && !p.on) p.acts = 0; Object.assign(p, { on, computer: on, away: false, done: false, name: on ? NAMES[i] : '' }); });
}
const player = (i) => ({ i, on: false, computer: false, name: '', done: false, away: false, still: 0, laid: 0, acts: 0, next: null, after: false });

/** Everything lies as it did before, for one step back. */
const keep = (s, by) => { s.back.push({ by, yard: [...s.yard], storeys: s.storeys.map((o) => ({ n: o.n, ids: [...o.ids] })) }); if (s.back.length > 30) s.back.shift(); };
const lift = (s, id) => { s.yard = s.yard.filter((o) => o !== id); for (const o of s.storeys) o.ids = o.ids.filter((k) => k !== id); };
const sweep = (s) => { s.storeys = s.storeys.filter((o) => o.ids.length); };
const place = (s, over) => (over === GROUND ? 0 : s.storeys.findIndex((o) => o.n === over) + 1);
const fresh = (s) => { do s.count = s.count % 250 + 1; while (s.storeys.some((o) => o.n === s.count)); return s.count; };
/** Pieces go into a storey, onto one as a new storey (`above`), or to the ground. */
export function put(s, p, ids, to, above) {
    const all = [...s.yard, ...s.storeys.flatMap((o) => o.ids)], goal = s.storeys.find((o) => o.n === to);
    if (!ids.length || new Set(ids).size !== ids.length || ids.some((id) => !all.includes(id)) || (to !== GROUND && !goal)) return false;
    if (goal && !above) { let have = goal.ids.filter((id) => !ids.includes(id)); for (const id of ids) { if (!goes(have, id)) return false; have = [...have, id]; } }
    keep(s, p.i);
    const at = above ? place(s, to) : 0;
    const under = above && at ? s.storeys[at - 1] : null;
    for (const id of ids) lift(s, id);
    if (above) s.storeys.splice(under ? s.storeys.indexOf(under) + 1 : 0, 0, { n: fresh(s), ids: [...ids] });
    else if (goal) goal.ids.push(...ids); else s.yard.push(...ids);
    sweep(s);
    if (to !== GROUND || above) p.laid += ids.length;
    p.done = false;
    s.news = { who: p.i, ids: [...ids], at: s.frame };
    return true;
}
/** A whole storey goes above another one, or, over 0, to the very bottom. */
function shift(s, p, n, over) {
    const from = s.storeys.findIndex((o) => o.n === n);
    if (from < 0 || n === over || (over !== GROUND && !s.storeys.some((o) => o.n === over))) return;
    keep(s, p.i);
    const [o] = s.storeys.splice(from, 1);
    s.storeys.splice(place(s, over), 0, o);
    p.done = false; s.news = { who: p.i, ids: [...o.ids], at: s.frame };
}
/** The gust: it takes along what lies loose or is no set, and what does not hold falls. */
function blow(s) {
    const loose = s.storeys.filter((o) => !kindOf(o.ids));
    const light = [...s.yard, ...loose.flatMap((o) => o.ids)];
    s.storeys = s.storeys.filter((o) => kindOf(o.ids));
    const got = now(s), bet = s.bet, won = got.falls.length && bet ? 0 : got.high * (bet ? 2 : 1);
    s.last = { wind: s.wind, light, side: got.side, high: got.high, won, bet, falls: got.falls.map((i) => s.storeys[i].n), before: s.storeys.map((o) => ({ n: o.n, ids: [...o.ids] })) };
    s.sum += won; s.best = Math.max(s.best, got.high); s.course.push({ high: got.high, won, bet });
    const down = got.falls.map((i) => s.storeys[i]);
    s.storeys = s.storeys.filter((o) => !down.includes(o));
    s.yard = []; s.bag.push(...light, ...down.flatMap((o) => o.ids));
    s.phase = BLOWS; s.t = 0; s.back = [];
}
function onwards(s) {
    s.t = 0; s.bet = 0; for (const p of s.players) { p.done = false; p.acts = 0; }
    if (s.gust >= GUSTS) { s.phase = OVER; return; }
    s.gust++; s.phase = BUILD; seat(s);
    bring(s);
    weather(s);
}

export const game = {
    id: 'gustwork', version: 1, seats: SEATS, fps: 60,
    begin(seed) {
        const s = { frame: 0, luck: (seed || 1) >>> 0, runs: 0, partners: 1, players: Array.from({ length: SEATS }, (_, i) => player(i)), news: null };
        run(s, 1);
        return s;
    },
    sit(s, i, name) {
        const alone = !people(s).length;
        Object.assign(s.players[i], player(i), { on: true, name: name || 'Somebody' });
        if (alone) run(s, s.partners); else if (s.partners > 0) { s.partners--; seat(s); }
    },
    leave(s, i) {
        // What they have built stays, and a computer goes on for them.
        Object.assign(s.players[i], { on: false, computer: false, name: '' });
        s.partners = Math.min(SEATS, s.partners + 1); seat(s);
    },
    step(s, held, commands) {
        s.frame++; s.t++;
        const all = people(s), over = s.phase === OVER;
        stir(s.players, held, commands, (p) => (s.phase === BUILD && !p.done) || (over && !p.next));
        fade(s, all, over);
        commands.forEach((c, i) => {
            const p = s.players[i];
            if (!c || !p.on || p.computer) return;
            const [op, a, b] = c;
            if (op === OPS.WITHOUT) goWithout(s.players, i, a, p.done || !!p.next);
            if (op === OPS.WISH) answer(s, all, p, a);
            if (op === OPS.RUN && a < SEATS) ask(s, all, p, over, [a]);
            if (s.phase !== BUILD) return;
            if (op === OPS.PUT) { if (put(s, p, c.slice(3), a, !!b)) s.stirred = s.t; }
            if (op === OPS.STOREY) { shift(s, p, a, b); s.stirred = s.t; }
            if (op === OPS.DONE) p.done = !!a;
            if (op === OPS.BET) { s.bet = a ? 1 : 0; p.done = false; }
            if (op === OPS.UNDO && s.back.length && s.back.at(-1).by === i) { const was = s.back.pop(); s.yard = was.yard; s.storeys = was.storeys; p.done = false; s.stirred = s.t; }
        });
        if (agreed(all, over)) { const [n] = firstOf(s, all).next; run(s, Math.min(n, SEATS - all.length)); return; }
        const there = waited(s);
        if (s.phase === BUILD) {
            if (s.t === 1) s.stirred = 0;
            // The computers leave time to the people, and each does two things a gust at the most.
            const mate = s.t - (s.stirred || 0) > 150 && s.players.find((p) => p.computer && p.acts < 2);
            if (mate) { s.stirred = s.t; const does = think(s, () => dice(s, 1000) / 1000); if (does) { mate.acts++; put(s, mate, does.ids, does.to, does.above); } else mate.acts = 9; }
            if (there.length && there.every((p) => p.done)) blow(s);
        } else if (s.phase === BLOWS && s.t > STORM) onwards(s);
    },
    result: (s) => (s.phase === OVER ? { at: s.runs, sum: s.sum, best: s.best } : null),
};
