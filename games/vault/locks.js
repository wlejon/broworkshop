// locks.js — the longer way through a night: four rooms of two bells, each with
// a lock that opens for the gold everybody together picks up in it. An open lock
// pays all, and gives a choice of three gifts for the rest of the night.

/** Bells in each room, and rooms in a night. The last lock is the vault itself. */
export const BELLS = 2, ROOMS = 4;
export const roomOf = (round) => Math.ceil(round / BELLS);
/** The gold each room's lock asks for, by how many play. */
const NEED = [[], [50, 110, 160, 200], [80, 170, 280, 390], [110, 260, 420, 550], [140, 350, 560, 720]];

export const GIFTS = [
    { id: 'sharp', name: 'Sharp drills', says: 'every drill throws two gold more' },
    { id: 'arms', name: 'Long arms', says: 'runners reach much further for gold' },
    { id: 'boots', name: 'Light boots', says: 'everybody runs a quarter faster' },
    { id: 'pockets', name: 'Deep pockets', says: 'everybody gets one piece more at every bell' },
    { id: 'braces', name: 'Golden braces', says: 'a strike that is held throws out twice the gold' },
    { id: 'small', name: 'Small blows', says: 'the warden\'s blows are a quarter smaller' },
];
export const has = (state, gift) => state.gifts.includes(gift);

/** `ask`: how much more than the first house's locks this one asks for. */
export function openRoom(state, many, bold = false, ask = 1) {
    const need = Math.floor(NEED[many || 1][roomOf(state.round) - 1] * ask * (bold ? 1.4 : 1));
    state.lock = { need, got: 0, open: false, bold, pays: Math.floor(need / 2 * (bold ? 3 : 1) / (many || 1)) };
}
/** Three gifts nobody has yet; the third comes with a harder lock that pays three times as much. */
export function offer(state, chance) {
    const left = GIFTS.filter((o) => !has(state, o.id)).map((o) => o.id);
    state.doors = [0, 1, 2].map((k) => ({ gift: left.splice(chance(left.length), 1)[0], bold: k === 2 }));
}
/** The door most people point at; of several, one by chance. Null while somebody has not chosen. */
export function chosen(state, people, chance) {
    if (people.some((p) => p.door < 0)) return null;
    const votes = state.doors.map((_, k) => people.filter((p) => p.door === k).length), most = Math.max(...votes), tied = [0, 1, 2].filter((k) => votes[k] === most);
    return state.doors[tied[chance(tied.length)]];
}
