// The least game there is: everybody has a sum that their commands add to, and a
// place that their held keys move. Used to try room.js.
export const game = {
    id: 'tiny', version: 1, seats: 3, fps: 60,
    begin: (seed) => ({ seed, frame: 0, sums: [0, 0, 0], at: [0, 0, 0], who: ['', '', ''], went: [] }),
    sit(s, seat, name, kept) { s.who[seat] = name; s.sums[seat] = kept ? kept.sum : 0; s.at[seat] = 0; },
    leave(s, seat) { s.went.push(s.who[seat] + ':' + s.sums[seat]); s.who[seat] = ''; },
    step(s, held, commands) {
        if (commands.some((c) => c && c[0] === 255)) throw new Error('a fault in the rules');
        s.frame++;
        commands.forEach((c, i) => { if (c) for (const b of c) s.sums[i] += b; });
        held.forEach((h, i) => { s.at[i] += h & 1; });
    },
    keep: (s, seat) => ({ sum: s.sums[seat] }),
};
