// houses.js — the longest way: a town of six houses, each with a vault of its own
// and one rule of its own, and three marks to be won in each. A house opens to
// whoever has had the vault of the one before it open.
import { BELLS, ROOMS } from "./locks.js";

/**
 * `down`: the beats run from nine to one. `shut`: benches nobody can use.
 * `groups`: how much more a group pays. `newest`: the warden goes for nothing
 * but the newest circuit. `heavy`: every strike needs both braces, and pays
 * that much more when it is held. `ask`: what its locks ask for, over the first
 * house's, by how many play. `sign`: the rule in signs (signs.js).
 */
export const HOUSES = [
    { name: 'The Counting House', sign: '{bell} 1 {to} 9', says: 'Nothing out of the ordinary' },
    { name: 'The Mirror House', sign: '{bell} 9 {to} 1', says: 'The beats run from nine down to one', down: true },
    { name: 'The Foundry', sign: '{5d}{5b}{5c} \u00d73', says: 'A group pays three times, a run as ever', groups: 3, ask: [1.35, 1.5, 1.3, 1.1] },
    { name: 'The Narrow House', sign: '{shut}{shut}{shut}', says: 'Three of the benches are shut', shut: [1, 5, 8], ask: [0.55, 0.55, 0.55, 0.55] },
    { name: 'The Restless House', sign: '{hammer} {to} {new}', says: 'Every strike goes for the circuit changed last', newest: true, ask: [1.2, 1.1, 1.1, 1] },
    { name: 'The Deep Vault', sign: '{hammer} {b}{b} {to} {coin}\u00d74', says: 'Every strike needs both braces, and pays four times when it is held', heavy: 4, ask: [0.8, 1, 1, 1] },
];
export const MARKS = [
    { name: 'The vault', sign: '{goldvault}', says: 'the vault opens' },
    { name: 'Before dawn', sign: '{goldvault}{bell}{bell}', says: 'it opens with two bells left' },
    { name: 'One stroke', sign: '{_}{swap}{_}', says: 'five pieces moved between benches at one go' },
];
export const houseOf = (state) => HOUSES[state.house];
export const askOf = (house, many) => HOUSES[house].ask?.[Math.max(1, many) - 1] ?? 1;
/** The number that goes off on a beat, and the beat of a number: the same sum both ways. */
export const turned = (state, n) => (houseOf(state).down ? 10 - n : n);

/** Where everybody is drawn: as they stand, but whoever runs on the same spot as another a step beside them, so that both are seen. `me` is drawn exactly where they are. */
export function apart(players, me) {
    const at = players.map((p) => ({ x: p.x, y: p.y })), order = players.filter((p) => p.on).sort((a, b) => (b.i === me) - (a.i === me) || a.i - b.i), WIDE = 0.8;
    order.forEach((p, k) => {
        for (const o of order.slice(0, k)) {
            const a = at[p.i], b = at[o.i], dx = a.x - b.x, dy = a.y - b.y, far = Math.hypot(dx, dy);
            if (far >= WIDE) continue;
            // (Those exactly on one spot go to the side their letter says.)
            const [ux, uy] = far > 0.05 ? [dx / far, dy / far] : [p.i > o.i ? 1 : -1, 0];
            a.x = b.x + ux * WIDE; a.y = b.y + uy * WIDE;
        }
    });
    return at;
}
/** The marks of a night that is over, a bit each. */
export const marksOf = (state) => (state.opened === ROOMS ? 1 + (BELLS - state.round >= 2 ? 2 : 0) : 0) + (state.players.some((p) => p.on && !p.computer && p.did.best >= 5) ? 4 : 0);
/** The last house that somebody's book opens to them: the one after the furthest whose vault they have had open, also where others took them along. */
export const lastOpen = (book) => Math.min(HOUSES.length - 1, 1 + (book?.marks || []).findLastIndex((m) => m & 1));
