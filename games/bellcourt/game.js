// game.js — Bellcourt as lib/together's room.js wants it.
import { createState, tick, order, sit, leave, newRun, people, awaited, NAME_OF, OPS, PLAY, DOORS, OVER, SEATS } from "./rules.js";
import { stir, goWithout } from "/lib/together/still.js";

/** A command besides those of rules.js: going on without somebody who has not stirred for long, [WITHOUT, seat]. */
export const WITHOUT = 21;
/** Whether p has done what everybody waits for: rung, pointed at a door, asked for another run. */
export const ready = (s, p) => (s.phase === PLAY ? p.done : s.phase === DOORS ? p.door >= 0 : s.phase !== OVER || !!p.next);

export const game = {
    id: 'bellcourt', version: 9, seats: SEATS, fps: 60,
    begin: (seed) => createState(seed),
    sit(s, seat, name, kept) { sit(s, seat, { name, book: kept || null }); },
    // The computer goes on for whoever goes, as long as somebody is left.
    leave(s, seat) { if (people(s).length > 1) sit(s, seat, { name: NAME_OF(seat), computer: true }); else leave(s, seat); },
    step(s, held, commands) {
        stir(s.players, held, commands, (p) => !ready(s, p));
        commands.forEach((c, i) => {
            if (!c || !s.players[i].on) return;
            if (c[0] === WITHOUT) { goWithout(s.players, i, c[1], ready(s, s.players[i])); return; }
            if (c[0] !== OPS.RUN) { order(s, s.players[i], c); return; }
            if (!people(s).some((p) => p.next)) s.led = i;
            s.players[i].next = [Math.min(3, c[1]), Math.min(100, c[2])];
        });
        // A new run begins when everybody wants one: as whoever said so first would have it.
        const all = awaited(s), led = s.players[s.led ?? -1];
        if (all.length && all.every((p) => p.next)) newRun(s, ...(led && !led.computer && led.next || all[0].next));
        tick(s);
    },
    keep: (s, seat) => s.players[seat].book,
    result: (s) => (s.phase === OVER ? { at: s.runs, points: s.points, won: s.won } : null),
};
