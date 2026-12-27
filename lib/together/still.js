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

/** For a page: gives a function that says whether its person has moved within the last second. */
export function watchMoves() {
    let moved = -1e9;
    for (const what of ['pointermove', 'pointerdown', 'keydown']) addEventListener(what, () => { moved = performance.now(); }, true);
    return () => performance.now() - moved < 1000;
}

/** `held[i]`: anything but 0 when person i has just moved; `waits(p)`: whether the game waits for p. */
export function stir(players, held, commands, waits) {
    players.forEach((p, i) => {
        if (!p.on || p.computer || held[i] || commands[i]) { p.still = 0; p.away = false; } else if (!p.away) p.still = waits(p) ? (p.still || 0) + 1 : 0;
    });
    // (Nobody is gone on without when nobody is left who goes on.)
    if (!players.some((p) => p.on && !p.computer && !p.away)) for (const p of players) p.away = false;
}
/** Whether the computer acts for p: always, or in games where it does so for whoever is away. */
export const played = (p) => p.computer || !!p.away;
export const isStill =(p) => p.on && !p.computer && !p.away && p.still >= STILL;
/** `by`, who is ready themselves, goes on without `seat`. */
export function goWithout(players, by, seat, ready) {
    const p = players[seat];
    if (ready && by !== seat && p && isStill(p)) { p.away = true; p.still = 0; }
}
