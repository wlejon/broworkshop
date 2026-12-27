// game.js — Ghost Supper as lib/together's room.js wants it: one festival (rules.js),
// with all people on one street, or on two streets to which the same guests come.
import { createState, tick, order, sit, leave, people, score, streetOf, NAMES, OPS, DAY, CHARM, OVER, PEOPLE, SEATS } from "./rules.js";
import { stir, goWithout } from "/lib/together/still.js";
import { fade, ask, answer, agreed, firstOf } from "/lib/together/again.js";
import { spread, TOGETHER, ONE, TWO, ALLIES } from "/lib/together/sides.js";

export { TOGETHER, ONE, TWO, ALLIES };
export const MODES = [
    { name: 'All together', says: 'One street, and all of you on it. The longer it is, the more guests come' },
    { name: '1 against 1', says: 'Two streets with the same guests. Whoever leaves one hungry goes to the other the night after, and pays a coin there for being filled' },
    { name: '2 against 2', says: 'Two streets with the same guests, two people or partners on each. People are spread over both' },
    { name: '2 against 2, people on one', says: 'Two streets with the same guests. All people are on one, computers on the other' },
];
/** How hungry the guests of a festival are: they need more and more from night to night. */
export const LEVELS = ['hungry', 'starving', 'ravenous', 'bottomless'];
/** Commands besides those of rules.js: going on without somebody who has not stirred for long, [WITHOUT, seat]; and what one says to somebody's wish for a new festival, [ANSWER, YES, AFTER or NO]. */
export const WITHOUT = 20, ANSWER = 21;
/** Whether p has done what the others wait for. */
export const ready = (s, p) => (s.phase === DAY ? p.done : s.phase === CHARM ? p.pick >= 0 || !p.choice.length : s.phase !== OVER || !!p.next);

function begin(g, partners, wit, mode, level = 0) {
    const who = people(g.s).map(({ i, name, book }) => ({ i, name, book })), sides = spread(who, mode, partners, PEOPLE), seats = Array(SEATS).fill(null);
    // (Computers sit from the fifth seat on: the first four are for people, who come and go.)
    let free = PEOPLE;
    sides.forEach((side, street) => side.forEach((p) => { if (p && p.computer) { seats[free] = { computer: true, name: NAMES[free - PEOPLE], street }; free++; } else if (p) seats[p.i] = { ...p, street }; }));
    g.seed = (g.seed ^ (g.frame + 1) * 2654435761) >>> 0 || 1;
    g.s = createState(g.seed, seats, { wit, runs: g.s.runs + 1, mode, level }); g.led = -1;
}

export const game = {
    id: 'ghost-supper', version: 5, seats: PEOPLE, fps: 60,
    begin: (seed) => ({ seed, frame: 0, led: -1, s: createState(seed) }),
    sit(g, i, name, kept) { sit(g.s, i, { name, book: kept || null }); },
    // The computer goes on for whoever goes, as long as somebody is left.
    leave(g, i) { if (people(g.s).length > 1) sit(g.s, i, { name: NAMES[i], computer: true }); else leave(g.s, i); },
    step(g, held, commands) {
        g.frame++;
        const s = g.s, all = people(s), over = s.phase === OVER;
        fade(g, all, over);
        const seats = s.players.slice(0, PEOPLE);
        stir(seats, held, commands, (p) => !ready(s, p));
        commands.forEach((c, i) => {
            const p = seats[i];
            if (!c || !p.on || p.computer) return;
            if (c[0] === WITHOUT) goWithout(seats, i, c[1], ready(s, p));
            else if (c[0] === ANSWER) answer(g, all, p, c[1]);
            // (The last byte: which sides, and four times how hungry.)
            else if (c[0] === OPS.RUN) ask(g, all, p, over, [Math.min(3, c[1]), Math.min(100, c[2]), (c[3] || 0) & 3, (c[3] >> 2) & 3]);
            else order(s, p, c);
        });
        // A new festival begins when everybody wants one: as whoever said so first would have it.
        if (agreed(all, over)) { begin(g, ...firstOf(g, all.filter((p) => !p.away)).next); return; }
        // (At an empty table nothing goes on.)
        if (all.length) tick(s);
    },
    keep: (g, i) => g.s.players[i].book,
    result: (g) => (g.s.phase === OVER && people(g.s).length ? { at: g.s.runs, nights: g.s.night, points: g.s.streets.map(score) } : null),
};
export { streetOf };
