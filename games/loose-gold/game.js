// game.js — Loose Gold as lib/together's room.js wants it: one run after another, with
// computers in the places nobody has taken. (The run itself is in rules.js.)
import { createState, tick, sit, leave, present, OVER, SEATS, LEVELS, NAMES } from "./rules.js";
import { fade, ask, answer, agreed, firstOf } from "/lib/together/again.js";

/** Commands: another run, [RUN, how many play, how fast the wardens are]; and what one says to somebody's wish for one, [ANSWER, YES, AFTER or NO]. */
export const RUN = 1, ANSWER = 2;
export const everybody = (g) => g.s.players.filter((p) => p.on && !p.computer);
/** Whoever does nothing for so many frames is played by the computer until they are back; and when nobody does anything the run waits. */
const IDLE = 1200, WAITS = 480;

function newRun(g, many, level) {
    const who = Array.from({ length: SEATS }, () => null), seed = (g.seed ^ (g.frame + 1) * 2654435761) >>> 0 || 1;
    for (const p of everybody(g)) who[p.i] = { name: p.name, book: p.book };
    for (let i = 0; i < SEATS && who.filter(Boolean).length < Math.max(2, many); i++) who[i] ??= { name: NAMES[i], computer: true };
    g.s = Object.assign(createState(seed, who, level), { runs: g.s.runs + 1 }); g.asked = [many, level];
}
export const game = {
    id: 'loose-gold', version: 2, seats: SEATS, fps: 60,
    begin: (seed) => ({ seed, frame: 0, led: -1, asked: [3, 1], held: Array(SEATS).fill(0), s: createState(seed || 1) }),
    sit(g, i, name, kept) { sit(g.s, i, { name, book: kept || null }); },
    leave(g, i) { if (everybody(g).length > 1) sit(g.s, i, { name: NAMES[i], computer: true }); else leave(g.s, i); },
    step(g, held, commands) {
        g.frame++;
        const { s } = g, all = everybody(g), over = s.phase === OVER;
        fade(g, all, over);
        commands.forEach((c, i) => {
            const p = s.players[i]; if (!c || !p.on || p.computer) return;
            if (c[0] === ANSWER) answer(g, all, p, c[1]);
            if (c[0] === RUN) ask(g, all, p, over, [Math.max(2, Math.min(SEATS, c[1] || 3)), Math.min(LEVELS - 1, c[2] || 0)]);
        });
        if (agreed(all, over)) { newRun(g, ...firstOf(g, all.filter((p) => !p.away)).next); return; }
        for (const p of all) { const h = held[p.i] || 0; p.idle = h & 192 || h !== g.held[p.i] ? 0 : p.idle + 1; g.held[p.i] = h; p.away = false; }
        if (!all.length || all.every((p) => p.idle > WAITS)) return;
        if (all.some((p) => p.idle < WAITS)) for (const p of all) p.away = p.idle > IDLE;
        tick(s, held);
    },
    keep: (g, i) => g.s.players[i].book,
    result: (g) => (g.s.phase === OVER ? { at: g.s.runs, sum: g.s.sum } : null),
};
export { present };
