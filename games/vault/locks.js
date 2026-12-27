// locks.js — the longer way through a night: four locks, one behind the other,
// and so many bells until dawn. A lock opens for the gold everybody together
// picks up, however many bells that takes: what it has it keeps, and what is over
// goes to the next, but not into the vault. An open lock pays all, and gives a choice of three gifts for
// the rest of the night. The night ends with the last lock, or at dawn.

import { tally } from "/lib/together/votes.js";

/** Bells in a night, and its locks. The last lock is the vault itself. */
export const BELLS = 9, ROOMS = 4;
/** How far on the night is, 0 to 7: by the locks that are open, never by the bells it took. */
export const level = (state) => 2 * (state.room - 1) + Math.min(1, state.tries);
/** The gold each room's lock asks for, by how many play. */
const NEED = [[], [50, 110, 170, 240], [80, 180, 370, 640], [110, 270, 480, 760], [140, 350, 600, 860]];

export const GIFTS = [
    { id: 'sharp', name: 'Sharp drills', sign: '{d}+2{coin}', says: 'every drill throws two gold more' },
    { id: 'arms', name: 'Long arms', sign: '{magnet}{coin}', says: 'runners reach much further for gold' },
    { id: 'boots', name: 'Light boots', sign: '{boot}+\u00bc', says: 'everybody runs a quarter faster' },
    { id: 'pockets', name: 'Deep pockets', sign: '{hand}+1', says: 'everybody gets one piece more at every bell' },
    { id: 'braces', name: 'Golden braces', sign: '{b}{coin}\u00d72', says: 'a strike that is held throws out twice the gold' },
    { id: 'small', name: 'Small blows', sign: '{hammer}\u2212\u00bc', says: 'the warden\'s blows are a quarter smaller' },
];
export const has = (state, gift) => state.gifts.includes(gift);

/** The gold lock `room` asks for. */
export const needOf = (room, many, bold = false, ask = 1) => Math.floor(NEED[many || 1][room - 1] * ask * (bold ? 1.4 : 1));
/** `ask`: how much more than the first house's locks this one asks for. What the last lock had too much is in this one already; only the vault itself begins with nothing. */
export function openRoom(state, many, bold = false, ask = 1) {
    const need = needOf(state.room, many, bold, ask), over = state.lock && state.room < ROOMS ? Math.max(0, state.lock.got - state.lock.need) : 0;
    state.lock = { need, got: Math.min(over, need - 1), open: false, bold, pays: Math.floor(need / 2 * (bold ? 3 : 1) / (many || 1)) };
}
/** The bell by which a lock is open in good time: nights that were won had mostly done so. */
export const BY = [3, 5, 7, 9];
/** How much of what one carries is one's own if it is dawn now, 0 to 1: as much as the lock before them is full. */
export const kept = (state) => (state.lock.open ? 1 : Math.min(1, state.lock.got / state.lock.need));
/** What each gets for every bell that is left when the vault opens. */
export const early = (state) => Math.floor(state.lock.pays / 2);
/** Three gifts nobody has yet; the third comes with a harder lock that pays three times as much. */
export function offer(state, chance) {
    const left = GIFTS.filter((o) => !has(state, o.id)).map((o) => o.id);
    state.doors = [0, 1, 2].map((k) => ({ gift: left.splice(chance(left.length), 1)[0], bold: k === 2 }));
}
/** { door, tie }: the door most people point at; of several, one by chance if somebody has asked for that (`toss`), and `tie` says so. Null as long as nothing is settled. The computer alone takes any. */
export function chosen(state, people, chance) {
    if (!people.length) return { door: state.doors[chance(state.doors.length)], tie: false };
    const vote = tally(people.map((p) => p.door));
    if (!vote || (vote.tied && !state.toss)) return null;
    return { door: state.doors[vote.tied ? vote.tied[chance(vote.tied.length)] : vote.k], tie: !!vote.tied };
}
