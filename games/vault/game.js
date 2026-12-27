// game.js — the Vault as lib/together's room.js wants it: one night together, or two
// in the same house with the same bells, each at its own pace, of which the one that
// banks more wins. Each is a night by itself (rules.js), and nothing done in one
// reaches the other.
import { createState, tick, order, join, leave, moveSeat, bank, QUIET, SWEEP, DOORS, OVER, SEATS } from "./rules.js";
import { stir, goWithout } from "/lib/together/still.js";
import { fade, ask, answer, agreed, firstOf } from "/lib/together/again.js";
import { spread, TOGETHER, ALLIES } from "/lib/together/sides.js";
import { think } from "./partner.js";
import { lastOpen, marksOf } from "./houses.js";

/** A command besides those of rules.js: a new night, [NIGHT, partners, their wit in hundredths, the house, one of MODES]. */
export const NIGHT = 20;
/** And going on without somebody who has not stirred for long, [WITHOUT, seat]; and what one says to somebody's wish for a new night, [ANSWER, YES, AFTER or NO]. */
export const WITHOUT = 21, ANSWER = 22;
export const MODES = [
    { name: 'All together', says: 'One vault, and all of you in it' },
    { name: '1 against 1', says: 'The same house twice, and one of you in each. More gold banked at the end wins' },
    { name: '2 against 2', says: 'The same house twice, and two in each. People are spread over both' },
    { name: '2 against 2, people in one', says: 'The same house twice. All people are in one, computers in the other' },
];
const NAMES = ['Osk', 'Mirre', 'Tavi', 'Brann'], OTHERS = ['Edda', 'Joris', 'Wil', 'Nanna'];

const people = (state) => state.players.filter((p) => p.on && !p.computer), present = (state) => state.players.filter((p) => p.on);
/** The night seat i belongs to, and who sits there. */
export const nightOf = (g, i) => g.vaults[g.at[i]], seatOf = (g, i) => nightOf(g, i).players[i];
export const everybody = (g) => g.vaults.flatMap((s, h) => people(s).filter((p) => g.at[p.i] === h));
/** Whether the person in seat i has done what everybody waits for: said done, pointed at a door, asked for another night. */
export const ready = (g, i) => { const s = nightOf(g, i), p = seatOf(g, i); return s.phase === QUIET ? p.done : s.phase === DOORS ? p.door >= 0 : s.phase !== OVER || !!p.next; };
/** The last house open to these people: whoever has got furthest takes the others along. */
export const reach = (g) => Math.max(0, ...everybody(g).map((p) => lastOpen(p.book)));

/** A new night, or two, with the same people. */
function newNight(g, { partners, wit, house, mode }) {
    const who = everybody(g).map(({ i, name, book }) => ({ i, name, book })), seed = (g.seed ^ (g.frame + 1) * 2654435761) >>> 0 || 1;
    // (An empty seat must not stay in a vault that is no longer there.)
    g.nights++; g.at.fill(0);
    g.vaults = spread(who, mode, partners, SEATS).map((side, h) => {
        side.forEach((p, i) => { if (p && p.computer) p.name = (h ? OTHERS : NAMES)[i]; else if (p) g.at[i] = h; });
        const was = g.vaults[h] || {}, state = Object.assign(was, createState(seed, side, house), { nights: g.nights, partners, wit, /* What the night before brought. */ last: was.sum || 0 });
        side.forEach((p, i) => { if (p) state.players[i].book = p.book || null; });
        return state;
    });
    Object.assign(g, { seed, mode, counted: false });
}

/** What a night adds to somebody's book. */
function enter(state) {
    const all = state.players.reduce((a, p) => a + (p.on ? p.bank : 0), 0), many = present(state).length, { house } = state, key = house ? `${house}:${many}` : many;
    for (const p of people(state)) {
        const b = p.book ??= { nights: 0, best: {}, bank: 0, once: 0, moved: 0, clean: 0 };
        b.nights++;
        // (What the best was before is kept for the page that shows it.)
        p.before = b.best[key] || 0;
        b.best[key] = Math.max(p.before, all);
        // The marks of each house, a bit each; `had`: those from before tonight.
        b.marks ??= [0, 0, 0, 0, 0, 0];
        p.had = b.marks[house];
        b.marks[house] |= marksOf(state);
        b.bank = Math.max(b.bank, p.bank); b.once = Math.max(b.once, p.did.banked); b.moved = Math.max(b.moved, p.did.best);
        if (!p.did.hit) b.clean++;
    }
    state.sum = all;
}
/** How far a night has come, as a number that grows with every bell. */
const far = (s) => (s.phase === OVER ? 1e6 : s.round);
/** One frame of one night. */
function go(state, held, g, h) {
    const hold = state.players.map((p, i) => (p.on && p.computer ? think(state, p, state.wit) : g.at[i] === h ? held[i] || 0 : 0)), was = state.phase;
    tick(state, hold);
    if (state.phase === OVER && was !== OVER) enter(state);
}

export const game = {
    id: 'vault', version: 21, seats: SEATS, fps: 60,
    begin(seed) { return { seed, frame: 0, nights: 1, mode: TOGETHER, led: -1, counted: false, at: Array(SEATS).fill(0), vaults: [Object.assign(createState(seed, []), { partners: 0, wit: 0.5, nights: 1 })] }; },
    sit(g, i, name, kept) {
        g.at[i] = 0;
        if (g.vaults.length > 1) {
            // Where fewer people are, in the computer's place, so that both sides stay as many.
            const h = g.mode === ALLIES || people(g.vaults[0]).length <= people(g.vaults[1]).length ? 0 : 1, s = g.vaults[h], mate = s.players[i].on ? s.players[i] : s.players.find((p) => p.on && p.computer);
            g.at[i] = h;
            if (mate) moveSeat(s, mate.i, i);
            // With no computer to give way they are one more, and so is a computer on the other side.
            else { const o = g.vaults[1 - h], free = o.players.find((p) => !p.on); if (free && present(o).length <= present(s).length) join(o, free.i, { name: (h ? NAMES : OTHERS)[free.i], computer: true }); }
        }
        const s = nightOf(g, i);
        join(s, i, { name });
        s.players[i].book = kept || null; s.players[i].next = null;
    },
    leave(g, i) {
        const s = nightOf(g, i), p = seatOf(g, i);
        // The computer goes on for whoever goes, so that nobody is worse off for it.
        if (everybody(g).length > 1) { bank(s, p); join(s, i, { name: (g.at[i] ? OTHERS : NAMES)[i], computer: true }); p.plan = []; p.next = null; p.book = null; } else leave(s, i);
    },
    step(g, held, commands) {
        g.frame++;
        // (A night is over when it is for all people.)
        const over = g.vaults.every((s) => s.phase === OVER || !people(s).length), seats = g.at.map((_, i) => seatOf(g, i));
        fade(g, everybody(g), over);
        commands.forEach((c, i) => {
            const p = seats[i], s = nightOf(g, i);
            if (!c || !p.on || p.computer) return;
            if (c[0] === WITHOUT) { goWithout(seats, i, c[1], ready(g, i)); return; }
            if (c[0] === ANSWER) { answer(g, everybody(g), p, c[1]); return; }
            if (c[0] !== NIGHT) { order(s, p, c); return; }
            ask(g, everybody(g), p, s.phase === OVER, { partners: Math.min(3, c[1]), wit: Math.min(100, c[2]) / 100, house: Math.min(c[3] || 0, reach(g)), mode: Math.min(3, c[4] || 0) });
        });
        stir(seats, held, commands, (p) => nightOf(g, p.i).phase !== SWEEP && !ready(g, p.i));
        // A new night begins when everybody wants one: as whoever said so first would have it.
        if (agreed(everybody(g), over)) { const first = firstOf(g, everybody(g).filter((p) => !p.away)); newNight(g, first.next); g.led = first.i; }
        // A side of computers alone does not hurry ahead of the people; once those are done, nobody waits long for it.
        const theirs = g.vaults.filter((s) => people(s).length), most = theirs.length ? Math.max(...theirs.map(far)) : 1e6;
        g.vaults.forEach((s, h) => {
            if (g.vaults.length < 2 || people(s).length) go(s, held, g, h);
            else for (let k = most === 1e6 ? 6 : 1; k > 0 && s.phase !== OVER; k--) if (s.phase !== QUIET || far(s) <= most) go(s, held, g, h);
        });
        if (g.vaults.length > 1 && !g.counted && g.vaults.every((s) => s.phase === OVER)) {
            g.counted = true;
            const [a, b] = g.vaults.map((s) => s.sum);
            for (const p of everybody(g)) { const d = p.book.duels ??= { nights: 0, won: 0 }; d.nights++; if (a !== b && (a > b ? 0 : 1) === g.at[p.i]) d.won++; }
        }
    },
    keep: (g, i) => seatOf(g, i).book,
    result: (g) => (g.vaults.every((s) => s.phase === OVER) ? { at: g.nights, sum: g.vaults[0].sum, sums: g.vaults.map((s) => s.sum) } : null),
};
/** What is to be told of the other side to somebody on side h: how it stood when it was as far as one is oneself, never more. */
export function others(g, h) {
    const mine = g.vaults[h], s = g.vaults[1 - h];
    if (!s) return null;
    const last = mine.sums.at(-1), then = last && s.sums.findLast((o) => o.round <= last.round), over = s.phase === OVER;
    return { names: present(s).map((p) => p.name), round: s.round, over, then: then || null, mine: last || null, ended: over && mine.phase === OVER, sum: s.sum };
}
