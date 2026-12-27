// game.js — Shatterbank as lib/together's room.js wants it: one house together, or two
// houses with the same thieves, each at its own pace, of which the richer wins. Each
// house is a night by itself (rules.js); all that goes from one to the other is half
// of the gold that falls through its floor.

import { createState, tick, order, sit, leave, roll, deal, wager, say, PRIZES, COMES, TURN, people, playing, NAMES, OPS, OVER, PLAY, GIFTS, MATES, RINGS, SEATS, ON_FLOOR } from "./rules.js";
import { stir, goWithout } from "/lib/together/still.js";
import { fade, ask, answer, agreed, firstOf } from "/lib/together/again.js";
import { spread,TOGETHER, ONE, TWO, ALLIES } from "/lib/together/sides.js";

export { TOGETHER, ONE, TWO, ALLIES };
export const MODES = [
    { name: 'All together', says: 'One house, and all of you in it' },
    { name: '1 against 1', says: 'Two houses with the same thieves, and one in each. Half of the gold that falls through one floor rolls into the other house. On each floor you wager on something, such as the tallest pile, and either may raise it. Between floors you meet before the same four gifts, and the poorer house takes first. More gold at dawn wins' },
    { name: '2 against 2', says: 'Two houses with the same thieves, and two in each. People are spread over both' },
    { name: '2 against 2, people in one', says: 'Two houses with the same thieves. All people are in one, computers in the other' },
];
/** Which house seat i belongs to, and who sits there. */
export const houseOf = (g, i) => g.houses[g.at[i]], seatOf = (g, i) => houseOf(g, i).players[i];
export const everybody = (g) => g.houses.flatMap((s, h) => people(s).filter((p) => g.at[p.i] === h));
/** Commands besides those of rules.js: going on without somebody who has not stirred for long, [WITHOUT, seat]; and what one says to somebody's wish for a new night, [ANSWER, YES, AFTER or NO]. */
export const WITHOUT = 7, ANSWER = 8, RAISE = 9;
/** By how much a house raises the wager of a floor, and whether house h may: once on each floor, and not at its last bell, so that the other can still do something about it. */
export const MORE = 10, mayRaise = (g, h) => { const s = g.houses[h]; return g.houses.length > 1 && s.phase === PLAY && !!s.floor.aim && s.bell % ON_FLOOR > 0 && !(g.raised[s.floor.ground] >> h & 1); };
const prizeOf = (g, ground) => PRIZES[ground] + MORE * ((g.raised[ground] & 1) + (g.raised[ground] >> 1));
/** House h is sure of itself: the better one of the two is to get more. (Nobody ever loses anything by it.) */
function raise(g, h, by) {
    if (!mayRaise(g, h)) return;
    const { ground } = g.houses[h].floor; g.raised[ground] |= 1 << h;
    for (const [k, s] of g.houses.entries()) { say(s, { what: 'raised', own: k === h, p: by, ground, prize: prizeOf(g, ground) }); if (s.floor.aim && s.floor.ground === ground) s.floor.aim = { ...s.floor.aim, prize: prizeOf(g, ground) }; }
}
/** Whether the person in seat i has done what their house waits for: rung, pointed at a gift, asked for another night. */
export const ready = (g, i) => { const s = houseOf(g, i), p = seatOf(g, i); return s.phase === PLAY ? p.done : s.phase === GIFTS ? !!s.waits || p.gift >= 0 : s.phase !== OVER || !!p.next; };

function newNight(g, partners, wit, mode) {
    const who = everybody(g).map(({ i, name, book }) => ({ i, name, book })), seed = (g.seed ^ (g.frame + 1) * 2654435761) >>> 0 || 1, houses = spread(who, mode, partners, SEATS);
    // (An empty seat must not stay in a house that is no longer there.)
    g.at.fill(0);
    houses.forEach((h, k) => h.forEach((p, i) => { if (p && p.computer) p.name = (k ? OTHERS : NAMES)[i]; else if (p) g.at[i] = k; }));
    Object.assign(g, { seed, mode, asked: [partners, wit], runs: g.runs + 1, led: -1, counted: false, rung: [0, 0], raised: [0, 0, 0], houses: houses.map((h, k) => Object.assign(createState(seed, h, wit / 100, mode ? houses[1 - k].filter((p) => p && p.computer).length : 0), { runs: g.runs + 1, meets: houses.length > 1 })) });
    g.houses.forEach(wager);
}
const OTHERS = ['Ilse', 'Rook', 'Fenna', 'Joost'];

export const game = {
    id: 'shatterbank', version: 21, seats: SEATS, fps: 60,
    begin: (seed) => ({ /* Who has sat here before, and with how many partners and what wit the night was asked for. */ knew: [], asked: [0, 60], seed, frame: 0, runs: 0, mode: TOGETHER, led: -1, counted: false, /* How many bells of each house have been told to the other. */ rung: [0, 0], /* Which houses have raised the wager of each floor, a bit for each. */ raised: [0, 0, 0], at: [0, 0, 0, 0], houses: [createState(seed)] }),
    sit(g, i, name, kept) {
        if (g.houses.length > 1) {
            // Where fewer people are, in the computer's place, so that the houses stay of one size.
            const h = people(g.houses[0]).length <= people(g.houses[1]).length || g.mode === ALLIES ? 0 : 1, s = g.houses[h], mate = s.players.find((p) => p.on && p.computer);
            g.at[i] = h;
            if (mate && mate.i !== i && !s.players[i].on) { Object.assign(s.players[i], { on: true, computer: true, name: mate.name, hands: mate.hands, did: { ...mate.did } }); leave(s, mate.i); }
            // With no computer to give way they are one more, and so is a computer in the other house.
            else if (!mate) { const o = g.houses[1 - h], free = o.players.find((p) => !p.on); if (free && playing(o) <= playing(s)) sit(o, free.i, { name: h ? NAMES[free.i] : OTHERS[free.i], computer: true }); }
        } else g.at[i] = 0;
        sit(houseOf(g, i), i, { name, book: kept || null });
        // Somebody new against somebody who is still at the first bell: both begin again, together.
        // (Not for one who only comes back, nor for a third, who would change who is with whom. A house of computers may have rung once already.)
        const [a, b] = g.houses;
        if (b && !g.knew.includes(name) && everybody(g).length === 2 && people(a).length && people(b).length && Math.min(a.bell, b.bell) === 1 && Math.max(a.bell, b.bell) <= 2 && a.phase !== OVER) {
            newNight(g, ...g.asked, g.mode);
            for (const s of g.houses) say(s, { what: 'together', name });
        }
        if (!g.knew.includes(name)) g.knew.push(name);
    },
    // The computer goes on for whoever goes, as long as somebody is left.
    leave(g, i) { if (everybody(g).length > 1) sit(houseOf(g, i), i, { name: g.at[i] ? OTHERS[i] : NAMES[i], computer: true }); else leave(houseOf(g, i), i); },
    step(g, held, commands) {
        g.frame++;
        // (A night is over when it is for all people.)
        const over = g.houses.every((s) => s.phase === OVER || !people(s).length);
        fade(g, everybody(g), over);
        const seats = g.at.map((_, i) => seatOf(g, i));
        stir(seats, held, commands, (p) => !ready(g, p.i));
        commands.forEach((c, i) => {
            const p = seats[i];
            if (!c || !p.on || p.computer) return;
            if (c[0] === WITHOUT) { goWithout(seats, i, c[1], ready(g, i)); return; }
            if (c[0] === ANSWER) { answer(g, everybody(g), p, c[1]); return; }
            if (c[0] === RAISE) { raise(g, g.at[i], i); return; }
            if (c[0] !== OPS.RUN) { order(houseOf(g, i), p, c); return; }
            ask(g, everybody(g), p, houseOf(g, i).phase === OVER, [Math.min(3, c[1]), Math.min(100, c[2]), Math.min(3, c[3] || 0)]);
        });
        // A new night begins when everybody wants one: as whoever said so first would have it.
        if (agreed(everybody(g), over)) newNight(g, ...firstOf(g, everybody(g).filter((p) => !p.away)).next);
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
        if (g.houses.length > 1) {
            meet(g);
            // (How the wager stands with the other, for the computer's thoughts: no more than people read at the right, that is up to the last bell both have rung.)
            const k = Math.min(...g.houses.map((s) => s.marks.length));
            g.houses.forEach((s, h) => { const { aim, ground } = s.floor, rival = k && Math.ceil(k / ON_FLOOR) === ground + 1 ? g.houses[1 - h].marks[k - 1] : null; if (!aim) return;
                // (One who comes to a floor late finds the wager as it has been raised there.)
                const prize = prizeOf(g, ground); if (aim.rival !== rival || aim.prize !== prize) s.floor.aim = { ...aim, rival, prize };
                // A house of computers raises it on the third bell, if it is the better one.
                if (!people(s).length && s.bell % ON_FLOOR === 3 && rival !== null && s.marks.at(-1) > rival) raise(g, h, s.players.findIndex((p) => p.on));
            });
        }
        // Half of what falls through the floor of one house rolls into the other.
        if (g.houses.length > 1) g.houses.forEach((s, h) => {
            if (s.sums.length === g.rung[h]) return;
            g.rung[h] = s.sums.length;
            const n = Math.floor(s.last.lost / 2);
            if (n) roll(g.houses[1 - h], n, s.sums.length);
        });
        if (g.houses.length > 1 && !g.counted && g.houses.every((s) => s.phase === OVER)) {
            g.counted = true;
            // (The last floor's wager is settled here: its prize is counted with the gold.)
            const [x, y] = g.houses; settle(x, y); settle(y, x);
            for (const s of g.houses) { if (!s.won && s.wagered) s.prize = s.wagered.prize = 0; s.sum += s.prize; s.prize = 0; }
            const [a, b] = g.houses.map((s) => s.sum);
            for (const p of everybody(g)) { const d = (p.book ??= { nights: 0, best: {} }).duels ??= { nights: 0, won: 0 }; d.nights++; if (a !== b && (a > b ? 0 : 1) === g.at[p.i]) d.won++; }
        }
    },
    keep: (g, i) => seatOf(g, i).book,
    result: (g) => (g.houses.every((s) => s.phase === OVER) ? { at: g.runs, gold: g.houses.map((s) => s.sum) } : null),
};
/**
 * When a floor is behind both houses they meet before the same four gifts. The poorer one takes first,
 * the other one of the three that are left. Nobody waits for a house that is over, or whose people are all away.
 */
function meet(g) {
    const [a, b] = g.houses;
    if (a.phase === GIFTS && b.phase === GIFTS && a.bell === b.bell && a.waits === COMES && b.waits === COMES) {
        settle(a, b); settle(b, a); deal(a, 4); const [first, second] = b.last.sum < a.last.sum ? [b, a] : [a, b];
        b.gifts = [...a.gifts]; first.waits = 0; first.t = 0; second.waits = TURN;
    }
    g.houses.forEach((s, h) => {
        const o = g.houses[1 - h], who = people(o);
        if (s.phase !== GIFTS || !s.waits) return;
        if (s.waits === TURN && o.took[0] === s.bell) { [, s.taken] = o.took; s.gifts = s.gifts.filter((k) => k !== s.taken); s.waits = 0; s.t = 0; } else if (o.phase === OVER || o.bell > s.bell || (who.length && who.every((p) => p.away))) { settle(s, o); deal(s); }
    });
    // (Whoever chose first is told what the other took.)
    g.houses.forEach((s, h) => { const o = g.houses[1 - h]; if (o.taken >= 0 && o.took[0] > (s.heard || 0) && o.took[0] === s.took[0]) { s.heard = o.took[0]; say(s, { what: 'theirs', k: o.took[1] }); } });
}
/** The wager of the floor behind s: the better house has the prize, even ones share it, and a house whose night was over before has lost it. */
function settle(s, o) {
    const { aim } = s.floor; if (!aim) return;
    const { kind, prize } = aim, mine = s.marks.at(-1), theirs = o.marks[s.bell - 1] ?? null;
    s.prize = theirs === null ? (o.phase === OVER ? prize : 0) : mine > theirs ? prize : mine === theirs ? prize / 2 : 0;
    s.wagered = { kind, mine, theirs, prize: s.prize }; if (theirs !== null) s.wagers.push(s.wagered);
}
/**
 * At the last bell of a floor the shutters of both houses are down until one has rung oneself: what
 * the other does for the wager is known only once it is settled, whoever rings first.
 */
export const shutters = (g, h) => { const s = g.houses[h], o = g.houses[1 - h]; return !!o && s.phase !== GIFTS && s.phase !== OVER && s.bell % ON_FLOOR === 0 && o.bell === s.bell; };
const rolledTo = (s) => s.got.reduce((a, [, n]) => a + n, 0);
/** What is to be told of the other house to somebody in house h: never more than they have come to themselves. */
export function others(g, h) {
    const mine = g.houses[h], s = g.houses[1 - h];
    if (!s) return null;
    // (What a bell brings is known as it begins, and told only when it is over.)
    const told = (o) => o.sums.length - (o.phase === RINGS ? 1 : 0), rung = Math.min(told(mine), told(s)), ended = s.phase === OVER && mine.phase === OVER;
    return { names: s.players.filter((p) => p.on).map((p) => p.name), many: playing(s), bell: s.bell, over: s.phase === OVER, rung, gold: rung ? s.sums[rung - 1] : 0, mine: rung ? mine.sums[rung - 1] : 0, grown: rung ? [s.grown[rung - 1], mine.grown[rung - 1]] : [0, 0], earned: rung ? [s.earned[rung - 1], mine.earned[rung - 1]] : [0, 0], /* The gold that has rolled over up to now, from here to them and from them to here. */ gave: rolledTo(s), got: rolledTo(mine), /* How the wager of the floor one is on stands with them, or null as long as they have not rung on it. */ mark: mine.floor.aim && rung && Math.ceil(rung / ON_FLOOR) === mine.floor.ground + 1 ? s.marks[rung - 1] : null, ended, sum: s.sum, late: s.late };
}
