// still.js — somebody everybody waits for has not stirred for a long while: the
// others may go on without them until they are back. Nobody is made to, no clock is
// shown, and whoever is away loses nothing: with their first movement they are
// asked again like everybody else.
//
// In a game's step, once a frame, with the state's own players { on, computer, ... }:
//
//   stir(state.players, held, commands, (p) => state.phase === QUIET && !p.done);
//   if (c[0] === WITHOUT) goWithout(state.players, i, c[1], players[i].done);
//
// and wherever the game waits for people it leaves out those with `p.away`.

/** So many frames without a movement, while the others wait. */
export const STILL = 75 * 60;

/** `held[i]`: anything but 0 when person i has just moved; `waits(p)`: whether the game waits for p. */
export function stir(players, held, commands, waits) {
    players.forEach((p, i) => {
        if (!p.on || p.computer || held[i] || commands[i]) { p.still = 0; p.away = false; } else if (!p.away) p.still = waits(p) ? (p.still || 0) + 1 : 0;
    });
}
export const isStill = (p) => p.on && !p.computer && !p.away && p.still >= STILL;
/** `by`, who is ready themselves, goes on without `seat`. */
export function goWithout(players, by, seat, ready) {
    const p = players[seat];
    if (ready && by !== seat && p && isStill(p)) { p.away = true; p.still = 0; }
}
