// game.js — Bellcourt as lib/together's room.js wants it: one run together, or two
// with the same masks and doors, each at its own pace, of which the one with more
// points wins. Each is a run by itself (rules.js); all that goes from one to the other
// is a mask that runs away.
import { say as announce, createState, tick, order, sit, leave, moveSeat, people, present, NAMES, OPS, PLAY, DOORS, OVER, SEATS, COURTS, LOOT, THROUGH } from "./rules.js";
import { stir, goWithout } from "/lib/together/still.js";
import { fade, ask, answer, agreed, firstOf } from "/lib/together/again.js";
import { spread, TOGETHER, ALLIES } from "/lib/together/sides.js";

export const MODES = [
    { name: 'All together', says: 'One court, and all of you in it' },
    { name: '1 against 1', says: 'Two courts with the same masks, and one of you in each. A last mask that runs gets to the other court, or one you choose, and each lantern it puts out there brings you points. More points at the end win' },
    { name: '2 against 2', says: 'Two courts with the same masks, and two in each. People are spread over both' },
    { name: '2 against 2, people in one', says: 'Two courts with the same masks. All people are in one, computers in the other' },
];
/** What a mask that ran to the other court brings those it ran from, for what it does there. */
const BRINGS = { out: LOOT, stays: THROUGH };
const OTHERS = ['Edda', 'Joris', 'Wil', 'Nanna'];
/** Commands besides those of rules.js: going on without somebody who has not stirred for long, [WITHOUT, seat]; and what one says to somebody's wish for a new run, [ANSWER, YES, AFTER or NO]. */
export const WITHOUT = 21, ANSWER = 22;
/** The run seat i belongs to, and who sits there. */
export const runOf = (g, i) => g.runsOf[g.at[i]], seatOf = (g, i) => runOf(g, i).players[i];
export const everybody = (g) => g.runsOf.flatMap((s, h) => people(s).filter((p) => g.at[p.i] === h));
/** Whether the person in seat i has done what everybody waits for: rung, pointed at a door, asked for another run. */
export const ready = (g, i) => { const s = runOf(g, i), p = seatOf(g, i); return s.phase === PLAY ? p.done : s.phase === DOORS ? p.door >= 0 : s.phase !== OVER || !!p.next; };

/** A new run, or two, with the same people. */
function newRun(g, partners, wit, mode, courts) {
    const who = everybody(g).map(({ i, name, role, book }) => ({ i, name, role, book })), seed = (g.seed ^ (g.frame + 1) * 2654435761) >>> 0 || 1;
    const sides = spread(who, mode, partners, SEATS);
    // (An empty seat must not stay in a court that is no longer there.)
    g.runs++; g.at.fill(0);
    g.runsOf = sides.map((side, h) => {
        // (A role nobody on this side has yet.)
        const taken = new Set(side.filter((p) => p && !p.computer).map((p) => p.role));
        side.forEach((p, i) => {
            if (p && p.computer) { p.role = [0, 1, 2, 3].find((r) => !taken.has(r)) ?? i; p.name = (h ? OTHERS : NAMES)[i]; taken.add(p.role); } else if (p) g.at[i] = h;
        });
        return Object.assign(g.runsOf[h] || {}, createState(seed, side, { partners, wit, runs: g.runs, courts }));
    });
    Object.assign(g, { seed, mode, led: -1, counted: false, sent: [0, 0], knew: who.map((p) => p.name) });
}
/** How far a run has come, as a number that grows with every bell. */
const far = (s) => (s.phase === OVER ? 1e6 : s.court * 1000 + s.bell);

export const game = {
    id: 'bellcourt', version: 19, seats: SEATS, fps: 60,
    begin: (seed) => ({ seed, frame: 0, runs: 0, mode: TOGETHER, led: -1, counted: false, /* How many masks have run from each court to the other. */ sent: [0, 0], /* The names of all who have sat in this run. */ knew: [], at: Array(SEATS).fill(0), runsOf: [createState(seed)] }),
    sit(g, i, name, kept) {
        g.at[i] = 0;
        if (g.runsOf.length > 1) {
            // Where fewer people are, in the computer's place, so that both sides stay as many.
            const h = g.mode === ALLIES || people(g.runsOf[0]).length <= people(g.runsOf[1]).length ? 0 : 1, s = g.runsOf[h], mate = s.players[i].on ? s.players[i] : s.players.find((p) => p.on && p.computer);
            g.at[i] = h;
            if (mate) moveSeat(s, mate.i, i);
            // With no computer to give way they are one more, and so is a computer on the other side.
            else { const o = g.runsOf[1 - h], free = o.players.find((p) => !p.on); if (free && present(o).length <= present(s).length) sit(o, free.i, { name: (h ? NAMES : OTHERS)[free.i], computer: true }); }
        }
        sit(runOf(g, i), i, { name, book: kept || null });
        // Somebody new against somebody who is still in the first court: both begin again, together.
        // (Not for one who only comes back, nor for a third, who would change who is with whom.)
        const { runsOf, knew } = g, [a, b] = runsOf;
        if (b && !knew.includes(name) && everybody(g).length === 2 && a.court === 1 && b.court === 1 && a.phase !== OVER && people(a).length && people(b).length) {
            newRun(g, a.partners, a.wit, g.mode, a.courts);
            for (const s of g.runsOf) announce(s, 'together', { name });
        }
        if (!g.knew.includes(name)) g.knew.push(name);
    },
    // The computer goes on for whoever goes, as long as somebody is left.
    leave(g, i) { if (everybody(g).length > 1) sit(runOf(g, i), i, { name: (g.at[i] ? OTHERS : NAMES)[i], computer: true }); else leave(runOf(g, i), i); },
    step(g, held, commands) {
        g.frame++;
        // (A run is over when it is for all people.)
        const over = g.runsOf.every((s) => s.phase === OVER || !people(s).length);
        fade(g, everybody(g), over);
        const seats = g.at.map((_, i) => seatOf(g, i));
        stir(seats, held, commands, (p) => !ready(g, p.i));
        commands.forEach((c, i) => {
            const p = seats[i];
            if (!c || !p.on || p.computer) return;
            if (c[0] === WITHOUT) { goWithout(seats, i, c[1], ready(g, i)); return; }
            if (c[0] === ANSWER) { answer(g, everybody(g), p, c[1]); return; }
            if (c[0] !== OPS.RUN) { order(runOf(g, i), p, c); return; }
            ask(g, everybody(g), p, runOf(g, i).phase === OVER, [Math.min(3, c[1]), Math.min(100, c[2]), Math.min(3, c[3] || 0), c[4] >= 3 && c[4] < COURTS ? c[4] : COURTS]);
        });
        // A new run begins when everybody wants one: as whoever said so first would have it.
        if (agreed(everybody(g), over)) newRun(g, ...firstOf(g, everybody(g).filter((p) => !p.away)).next);
        // (At an empty table nothing goes on.)
        if (!everybody(g).length) return;
        // A side of computers alone does not hurry ahead of the people; once those are done, nobody waits long for it.
        // A mask that runs from one court gets to the other, as long as that is played, and none does a
        // second time before one has come back: it is a gain to have one, and whoever is slower would get them all.
        g.runsOf.forEach((s, h) => {
            const o = g.runsOf[1 - h];
            if (o) { o.guests.push(...s.ran); g.sent[h] += s.ran.length; }
            s.ran = []; s.beside = !!o && o.phase !== OVER && g.sent[h] <= g.sent[1 - h];
        });
        const most = Math.max(...g.runsOf.filter((s) => people(s).length).map(far));
        for (const s of g.runsOf) {
            if (people(s).length) tick(s);
            else for (let k = most === 1e6 ? 4 : 1; k > 0; k--) if (s.phase !== PLAY || far(s) <= most) tick(s);
        }
        // (A lantern it puts out there brings points to those it ran from, and so does it when it is never felled; also when they are at the end already.)
        g.runsOf.forEach((s, h) => {
            const o = g.runsOf[1 - h];
            while (o && s.paid < s.told.length) { const n = BRINGS[s.told[s.paid++].what] || 0; o.points += n; if (n && o.phase === OVER) o.sums.at(-1).points += n; }
        });
        if (g.runsOf.length > 1 && !g.counted && g.runsOf.every((s) => s.phase === OVER)) {
            g.counted = true;
            const [a, b] = g.runsOf.map((s) => s.points);
            for (const p of everybody(g)) { const d = p.book.duels ??= { runs: 0, won: 0 }; d.runs++; if (a !== b && (a > b ? 0 : 1) === g.at[p.i]) d.won++; }
        }
    },
    keep: (g, i) => seatOf(g, i).book,
    result: (g) => (g.runsOf.every((s) => s.phase === OVER) ? { at: g.runs, courts: g.runsOf[0].courts, points: g.runsOf.map((s) => s.points), won: g.runsOf.map((s) => s.won) } : null),
};
/** What each court of a run that is over has brought, for the last page; at the end, apart, the lanterns that burn after a won run. */
export function byCourt(s) {
    const at = Array.from({ length: s.courts }, (_, k) => s.sums.findLast((n) => n.court === k + 1)?.points);
    return [...at.map((v, k) => (v === undefined ? '-' : v - (at[k - 1] || 0) - (k + 1 === s.court ? s.last : 0))), s.last];
}
/**
 * What is to be told of the other side to somebody on side h: `then` and `mine` are both
 * as they stood at the last moment that both have come to, so that nobody seems ahead who
 * is only quicker. `told`: what masks that ran from here have done there.
 */
export function others(g, h) {
    const mine = g.runsOf[h], s = g.runsOf[1 - h];
    if (!s) return null;
    const when = (o) => o.court * 1000 + o.bell, upTo = (list, o) => o && list.findLast((n) => when(n) <= when(o)), then = upTo(s.sums, mine.sums.at(-1)), at = upTo(mine.sums, then), over = s.phase === OVER, ended = over && mine.phase === OVER;
    return { by: ended ? [byCourt(s), byCourt(mine)] : null, names: present(s).map((p) => p.name), computer: !people(s).length, court: s.court, bell: s.bell, over, then: at ? then : null, mine: at || null, told: s.told, ended, points: s.points, /* Whether masks of theirs that are still here can bring them more. */ more: over && !ended && (mine.guests.length > 0 || [...mine.masks, ...mine.coming].some((m) => m.stray)), taken: s.taken, sent: sentOf(g, h) };
}
/** What has become of the masks that ran from side h, one after another: { kind, what: 'way' until it is there, then as rules.js tells it; out: lanterns it has put out; brought: points for h; cost: points for whoever felled it }. */
export function sentOf(g, h) {
    const s = g.runsOf[1 - h], all = [];
    for (const e of s.told) {
        if (e.what === 'came') { all.push({ kind: e.kind, what: 'came', out: 0, brought: 0, cost: 0 }); continue; }
        // (One that had not come in yet when the run there ended is told of only then.)
        let o = all.findLast((q) => q.what === 'came' && q.kind === e.kind);
        if (!o) all.push(o = { kind: e.kind, what: 'came', out: 0, brought: 0, cost: 0 });
        o.brought += BRINGS[e.what] || 0; o.cost += e.got || 0;
        if (e.what === 'out') o.out++; else o.what = e.what;
    }
    if (all.length < g.sent[h]) all.push({ kind: g.runsOf[h].ranKind, what: 'way', out: 0, brought: 0, cost: 0 });
    return all;
}
