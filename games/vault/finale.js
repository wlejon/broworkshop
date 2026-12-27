// finale.js — how a night is seen once it is over: everybody about the bank, before
// the gold of the vault if it is open, and of each the thing they did best.
/** Where they stand, in the room's own measure: before the bank and behind it, where no bench is. */
const PLACES = [[6.85, 6.15], [9.3, 6.15], [6.85, 2.8], [9.35, 2.8]];
/** What somebody can have been best at: how much of it, from how much on it counts, and how it is said. The rarer come first. */
const FEATS = [
    [(d) => d.best, 4, (n) => `remade ${n} pieces at one go`],
    [(d) => d.moved, 6, (n) => `remade ${n} pieces in all`],
    [(d) => d.banked, 60, (n) => `banked ${n} at one time`],
    [(d) => d.laid, 5, (n) => `laid ${n} pieces`],
    [(d) => (d.hit ? 0 : 1), 1, () => 'was never hit'],
    [(d) => d.grabbed, 1, (n) => `picked up ${n} gold`],
];

/** By seat, what each did best. Nobody is told the same as somebody else, as long as there is something else to tell. */
export function feats(players) {
    const left = players.filter((p) => p.on), out = new Map();
    for (const [of, least, say] of FEATS) {
        const p = left.reduce((a, o) => (!a || of(o.did) > of(a.did) ? o : a), null);
        if (!p || of(p.did) < least) continue;
        out.set(p.i, say(of(p.did))); left.splice(left.indexOf(p), 1);
    }
    for (const p of left) out.set(p.i, p.did.grabbed ? `picked up ${p.did.grabbed} gold` : 'came along');
    return out;
}

/** Shows the end of a night. `at(state)` gives the state as the room is to be drawn: people on their way to their places. */
export function createFinale() {
    const now = new Map(); let night = -1, since = 0;
    return {
        at(state) {
            if (night !== state.nights) { night = state.nights; since = 0; now.clear(); }
            since++;
            const players = state.players.map((p) => {
                if (!p.on) return p;
                const [x, y] = PLACES[state.players.filter((o) => o.on).indexOf(p)], o = now.get(p.i) || { x: p.x, y: p.y }, dx = x - o.x, dy = y - o.y, far = Math.hypot(dx, dy), k = far > 0.07 ? 0.07 / far : 1;
                now.set(p.i, { x: o.x + dx * k, y: o.y + dy * k });
                return { ...p, ...now.get(p.i), haul: 0, stun: 0, banking: false };
            });
            return { ...state, players, coins: [], strikes: [], flood: 0, warden: { ...state.warden, x: 8, y: 0.4 }, hoard: state.lock.open ? since : 0 };
        },
        /** Whether they have got to where they stand. */
        get there() { return since > 60; },
    };
}
