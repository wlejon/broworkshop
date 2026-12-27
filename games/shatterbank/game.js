// game.js — Shatterbank as lib/together's room.js wants it.
import { createState, tick, order, sit, leave, newRun, people, NAMES, OPS, OVER, SEATS } from "./rules.js";

export const game = {
    id: 'shatterbank', version: 1, seats: SEATS, fps: 60,
    begin: (seed) => createState(seed),
    sit(s, seat, name, kept) { sit(s, seat, { name, book: kept || null }); },
    // The computer goes on for whoever goes, as long as somebody is left.
    leave(s, seat) { if (people(s).length > 1) sit(s, seat, { name: NAMES[seat], computer: true }); else leave(s, seat); },
    step(s, held, commands) {
        commands.forEach((c, i) => {
            if (!c || !s.players[i].on) return;
            if (c[0] !== OPS.RUN) { order(s, s.players[i], c); return; }
            if (!people(s).some((p) => p.next)) s.led = i;
            s.players[i].next = [Math.min(3, c[1]), Math.min(100, c[2])];
        });
        // A new night begins when everybody wants one: as whoever said so first would have it.
        const all = people(s), led = s.players[s.led ?? -1];
        if (all.length && all.every((p) => p.next)) newRun(s, ...(led && !led.computer && led.next || all[0].next));
        // (At an empty table nothing goes on.)
        if (people(s).length) tick(s);
    },
    keep: (s, seat) => s.players[seat].book,
    result: (s) => (s.phase === OVER ? { at: s.runs, gold: s.sum, won: s.won } : null),
};
