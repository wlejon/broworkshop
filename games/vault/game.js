// game.js — the Vault as lib/together's room.js wants it: people who sit down and
// go, and the computer in the other seats.
import { createState, tick, order, join, leave, bank, QUIET, SWEEP, DOORS, OVER, SEATS } from "./rules.js";
import { stir, goWithout } from "/lib/together/still.js";
import { fade, wish, agreed } from "/lib/together/again.js";
import { think } from "./partner.js";
import { lastOpen, marksOf } from "./houses.js";

/** A command besides those of rules.js: a new night, [NIGHT, partners, their wit in hundredths, the house]. */
export const NIGHT = 20;
/** And going on without somebody who has not stirred for long, [WITHOUT, seat]. */
export const WITHOUT = 21;
/** Whether p has done what everybody waits for: said done, pointed at a door, asked for another night. */
export const ready = (state, p) => (state.phase === QUIET ? p.done : state.phase === DOORS ? p.door >= 0 : state.phase !== OVER || !!p.next);
const people = (state) => state.players.filter((p) => p.on && !p.computer);
const NAMES = ['Osk', 'Mirre', 'Tavi', 'Brann'];

/** The last house open to these people: whoever has got furthest takes the others along. */
export const reach = (state) => Math.max(0, ...people(state).map((p) => lastOpen(p.book)));

function night(state, seed, house) {
    const seats = state.players.map((p) => (p.on && !p.computer ? { name: p.name } : null)), books = state.players.map((p) => p.book), { nights = 0, partners = 0, wit = 0.5 } = state;
    for (let i = 0, left = Math.min(partners, seats.filter((s) => !s).length); i < SEATS && left; i++) if (!seats[i]) { seats[i] = { name: NAMES[i], computer: true }; left--; }
    Object.assign(state, createState(seed, seats, house), { nights: nights + 1, partners, wit, /* What the night before brought. */ last: state.sum || 0 });
    state.players.forEach((p, i) => { p.book = books[i]; });
}

/** What a night adds to somebody's book. */
function enter(state) {
    const all = state.players.reduce((a, p) => a + (p.on ? p.bank : 0), 0), many = state.players.filter((p) => p.on).length, { house } = state, key = house ? `${house}:${many}` : many;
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

export const game = {
    id: 'vault', version: 10, seats: SEATS, fps: 60,
    begin(seed) { const s = createState(seed, []); s.partners = 0; s.wit = 0.5; s.nights = 1; return s; },
    sit(state, seat, name, kept) {
        join(state, seat, { name });
        state.players[seat].book = kept || null;
    },
    leave(state, seat) {
        const p = state.players[seat], others = people(state).length > 1;
        // The computer goes on for whoever goes, so that nobody is worse off for it.
        if (others) { bank(state, p); join(state, seat, { name: NAMES[seat], computer: true }); p.plan = []; p.next = null; p.book = null; } else leave(state, seat);
    },
    step(state, held, commands) {
        const over = state.phase === OVER;
        fade(state, people(state), over ? '' : state.round);
        commands.forEach((c, i) => {
            const p = state.players[i];
            if (!c || !p.on) return;
            if (c[0] === WITHOUT) { goWithout(state.players, i, c[1], ready(state, p)); return; }
            if (c[0] === NIGHT) { p.next = wish(p, over, { partners: Math.min(3, c[1]), wit: Math.min(100, c[2]) / 100, house: Math.min(c[3] || 0, reach(state)) }); if (!people(state).some((o) => o !== p && o.next)) state.led = i; } else order(state, p, c);
        });
        // A new night begins when everybody wants one: as whoever said so first would have it.
        stir(state.players, held, commands, (p) => state.phase !== SWEEP && !ready(state, p));
        const all = people(state).filter((p) => !p.away), led = state.players[state.led ?? -1];
        if (agreed(people(state), over)) { const { next, i } = led && led.next && !led.computer ? led : all[0]; Object.assign(state, { partners: next.partners, wit: next.wit }); night(state, state.seed ^ state.frame * 2654435761, next.house); state.led = i; }
        const hold = state.players.map((p, i) => (p.on && p.computer ? think(state, p, state.wit) : held[i] || 0)), was = state.phase;
        tick(state, hold);
        if (state.phase === OVER && was !== OVER) enter(state);
    },
    keep(state, seat) { return state.players[seat].book; },
    result(state) { return state.phase === OVER ? { at: state.nights, sum: state.sum } : null; },
};
