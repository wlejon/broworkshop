// game.js — Shatterbank as lib/together's room.js wants it: one house together, or two
// houses with the same thieves, each at its own pace, of which the richer wins. Each
// house is a night by itself (rules.js), and nothing done in one reaches the other.
import { createState, tick, order, sit, leave, people, playing, NAMES, OPS, OVER, PLAY, GIFTS, MATES, SEATS } from "./rules.js";
import { stir, goWithout } from "/lib/together/still.js";

/** Ways to play: how many are in a house at least, and whether the people share one. */
export const TOGETHER = 0, ONE = 1, TWO = 2, ALLIES = 3;
export const MODES = [
    { name: 'All together', says: 'One house, and all of you in it' },
    { name: '1 against 1', says: 'Two houses with the same thieves, and one in each. More gold at dawn wins' },
    { name: '2 against 2', says: 'Two houses with the same thieves, and two in each. People are spread over both' },
    { name: '2 against 2, people in one', says: 'Two houses with the same thieves. All people are in one, computers in the other' },
];
/** Which house seat i belongs to, and who sits there. */
export const houseOf = (g, i) => g.houses[g.at[i]], seatOf = (g, i) => houseOf(g, i).players[i];
export const everybody = (g) => g.houses.flatMap((s, h) => people(s).filter((p) => g.at[p.i] === h));
/** A command besides those of rules.js: going on without somebody who has not stirred for long, [WITHOUT, seat]. */
export const WITHOUT = 7;
/** Whether the person in seat i has done what their house waits for: rung, pointed at a gift, asked for another night. */
export const ready = (g, i) => { const s = houseOf(g, i), p = seatOf(g, i); return s.phase === PLAY ? p.done : s.phase === GIFTS ? p.gift >= 0 : s.phase !== OVER || !!p.next; };

function newNight(g, partners, wit, mode) {
    const who = everybody(g).map(({ i, name, book }) => ({ i, name, book })), seed = (g.seed ^ (g.frame + 1) * 2654435761) >>> 0 || 1, houses = [[], []];
    who.forEach((p, k) => { const h = mode === ONE || mode === TWO ? k % 2 : 0; g.at[p.i] = h; houses[h][p.i] = { name: p.name, book: p.book }; });
    const count = (h) => h.filter(Boolean).length, size = mode ? Math.max(mode === ONE ? 1 : 2, count(houses[0]), count(houses[1])) : Math.min(SEATS, count(houses[0]) + partners);
    for (const h of houses) for (let i = 0; i < SEATS && count(h) < size; i++) if (!h[i]) h[i] = { name: h === houses[1] ? OTHERS[i] : NAMES[i], computer: true };
    Object.assign(g, { seed, mode, runs: g.runs + 1, led: -1, counted: false, houses: houses.slice(0, mode ? 2 : 1).map((h, k) => Object.assign(createState(seed, h, wit / 100, mode ? houses[1 - k].filter((p) => p && p.computer).length : 0), { runs: g.runs + 1 })) });
}
const OTHERS = ['Ilse', 'Rook', 'Fenna', 'Joost'];

export const game = {
    id: 'shatterbank', version: 7, seats: SEATS, fps: 60,
    begin: (seed) => ({ seed, frame: 0, runs: 0, mode: TOGETHER, led: -1, counted: false, at: [0, 0, 0, 0], houses: [createState(seed)] }),
    sit(g, i, name, kept) {
        if (g.houses.length > 1) {
            // Where fewer people are, in the computer's place, so that the houses stay of one size.
            const h = people(g.houses[0]).length <= people(g.houses[1]).length || g.mode === ALLIES ? 0 : 1, s = g.houses[h], mate = s.players.find((p) => p.on && p.computer);
            g.at[i] = h;
            if (mate && mate.i !== i && !s.players[i].on) { Object.assign(s.players[i], { on: true, computer: true, hands: mate.hands, did: { ...mate.did } }); leave(s, mate.i); }
            // With no computer to give way they are one more, and so is a computer in the other house.
            else if (!mate) { const o = g.houses[1 - h], free = o.players.find((p) => !p.on); if (free && playing(o) <= playing(s)) sit(o, free.i, { name: h ? NAMES[free.i] : OTHERS[free.i], computer: true }); }
        } else g.at[i] = 0;
        sit(houseOf(g, i), i, { name, book: kept || null });
    },
    // The computer goes on for whoever goes, as long as somebody is left.
    leave(g, i) { if (everybody(g).length > 1) sit(houseOf(g, i), i, { name: g.at[i] ? OTHERS[i] : NAMES[i], computer: true }); else leave(houseOf(g, i), i); },
    step(g, held, commands) {
        g.frame++;
        const seats = g.at.map((_, i) => seatOf(g, i));
        stir(seats, held, commands, (p) => !ready(g, p.i));
        commands.forEach((c, i) => {
            const p = seats[i];
            if (!c || !p.on || p.computer) return;
            if (c[0] === WITHOUT) { goWithout(seats, i, c[1], ready(g, i)); return; }
            if (c[0] !== OPS.RUN) { order(houseOf(g, i), p, c); return; }
            if (!everybody(g).some((o) => o.next)) g.led = i;
            p.next = [Math.min(3, c[1]), Math.min(100, c[2]), Math.min(3, c[3] || 0)];
        });
        // A new night begins when everybody wants one: as whoever said so first would have it.
        const all = everybody(g).filter((p) => !p.away), led = all.find((p) => p.i === g.led);
        if (all.length && all.every((p) => p.next)) newNight(g, ...(led || all[0]).next);
        // (At an empty table nothing goes on.)
        if (!everybody(g).length) return;
        // A house of computers alone does not hurry ahead of the people.
        const far = Math.max(...g.houses.filter((s) => people(s).length).map((s) => (s.phase === OVER ? 99 : s.bell)));
        for (const [h, s] of g.houses.entries()) {
            // (Whoever has come or gone since counts from the next bell on.)
            if (g.houses.length > 1) s.fewer = g.houses[1 - h].players.filter((p) => p.on && p.computer).length;
            if (people(s).length) tick(s);
            // (And once all people are done with their night, nobody waits long for it.)
            else for (let k = far === 99 ? 8 : 1; k > 0; k--) if ((s.phase !== PLAY && s.phase !== MATES) || s.bell <= far) tick(s);
        }
        if (g.houses.length > 1 && !g.counted && g.houses.every((s) => s.phase === OVER)) {
            g.counted = true;
            const [a, b] = g.houses.map((s) => s.sum);
            for (const p of everybody(g)) { const d = (p.book ??= { nights: 0, best: {} }).duels ??= { nights: 0, won: 0 }; d.nights++; if (a !== b && (a > b ? 0 : 1) === g.at[p.i]) d.won++; }
        }
    },
    keep: (g, i) => seatOf(g, i).book,
    result: (g) => (g.houses.every((s) => s.phase === OVER) ? { at: g.runs, gold: g.houses.map((s) => s.sum) } : null),
};
/** What is to be told of the other house to somebody in house h: never more than they have come to themselves. */
export function others(g, h) {
    const mine = g.houses[h], s = g.houses[1 - h];
    if (!s) return null;
    const rung = Math.min(mine.sums.length, s.sums.length), ended = s.phase === OVER && mine.phase === OVER;
    return { names: s.players.filter((p) => p.on).map((p) => p.name), many: playing(s), bell: s.bell, over: s.phase === OVER, rung, gold: rung ? s.sums[rung - 1] : 0, mine: rung ? mine.sums[rung - 1] : 0, grown: rung ? [s.grown[rung - 1], mine.grown[rung - 1]] : [0, 0], ended, sum: s.sum };
}
