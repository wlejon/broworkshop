// houses.js — the longest way: a town of six houses, each with a vault of its own
// and one rule of its own, and three marks to be won in each. A house opens to
// whoever has had the vault of the one before it open.
import { BELLS, ROOMS } from "./locks.js";

/**
 * `down`: the beats run from nine to one. `shut`: benches nobody can use.
 * `groups`: how much more a group pays. `newest`: the warden goes for nothing
 * but the newest circuit. `heavy`: every strike needs both braces, and pays
 * that much more when it is held. `ask`: what its locks ask for, over the first
 * house's, by how many play.
 */
export const HOUSES = [
    { name: 'The Counting House', says: 'Nothing out of the ordinary' },
    { name: 'The Mirror House', says: 'The beats run from nine down to one', down: true },
    { name: 'The Foundry', says: 'A group pays three times, a run as ever', groups: 3, ask: [1.35, 1.5, 1.3, 1.1] },
    { name: 'The Narrow House', says: 'Three of the benches are shut', shut: [1, 5, 8], ask: [0.55, 0.55, 0.55, 0.55] },
    { name: 'The Restless House', says: 'Every strike goes for the circuit changed last', newest: true, ask: [1.3, 1.3, 1.15, 1] },
    { name: 'The Deep Vault', says: 'Every strike needs both braces, and pays four times when it is held', heavy: 4, ask: [0.8, 1, 1, 1] },
];
export const MARKS = [
    { name: 'The vault', says: 'the last lock opens' },
    { name: 'Before dawn', says: 'it opens with two bells left' },
    { name: 'One stroke', says: 'one of you takes circuits apart and has five of their pieces on other benches when all is whole again' },
];
export const houseOf = (state) => HOUSES[state.house];
export const askOf = (house, many) => HOUSES[house].ask?.[Math.max(1, many) - 1] ?? 1;
/** The number that goes off on a beat, and the beat of a number: the same sum both ways. */
export const turned = (state, n) => (houseOf(state).down ? 10 - n : n);

/** The marks of a night that is over, a bit each. */
export const marksOf = (state) => (state.opened === ROOMS ? 1 + (BELLS - state.round >= 2 ? 2 : 0) : 0) + (state.players.some((p) => p.on && !p.computer && p.did.best >= 5) ? 4 : 0);
/** The last house that somebody's book opens to them: the one after the furthest whose vault they have had open, also where others took them along. */
export const lastOpen = (book) => Math.min(HOUSES.length - 1, 1 + (book?.marks || []).findLastIndex((m) => m & 1));
