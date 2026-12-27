// partner.js — how a computer partner runs: it gathers, throws its bag on when it is
// full or a warden is close, and stands where a bag can be thrown to it. It decides
// from the state alone, a frame at a time, and presses the same keys as a person.
import { U, ROOMS, WAYS, DIRS, far, way, clear, steps, towards, fits } from "./rooms.js";
import { FULL, LITTLE, THROW, BODY, NEAR, between, catcher, gains } from "./rules.js";

const GO = 64, TOSS = 128;
const danger = (s, o) => Math.min(...s.wardens.map((w) => far(w, o)));
/** The way to a goal that keeps clear of wardens. */
function wary(s, p, to) {
    const straight = way(s.room, p, to, BODY), near = danger(s, p);
    if (near > 3.2 * U) return straight;
    let best = straight, least = Infinity;
    for (let k = 0; k < DIRS; k += 4) {
        const at = { x: p.x + WAYS[k][0], y: p.y + WAYS[k][1] }; if (!fits(s.room, at.x, at.y, BODY) || !clear(s.room, p, at, BODY)) continue;
        const v = steps(s.room, at, to) + far(at, to) / U * 0.3 + s.wardens.reduce((a, w) => a + 9 / Math.max(0.3, far(w, at) / U) ** 2, 0);
        if (v < least) { least = v; best = k; }
    }
    return best;
}
/** Whom p would throw to: hands that have not held it, in reach, with no warden in the way or near them. */
function mate(s, p, fresh) {
    let best = null, most = -Infinity; const { hatch } = ROOMS[s.room];
    for (const o of s.players) {
        if (!o.on || o === p || o.dazed || (fresh && !gains(s, p, o)) || (o.bag && (p.jewel || o.bag + p.bag > FULL))) continue;
        if (far(p, o) > THROW * 0.95 || between(s, p, o)) continue;
        const safe = danger(s, o); if (safe < 2 * U) continue;
        const v = Math.min(safe, 6 * U) / U - steps(s.room, o, hatch) * 0.35; if (v > most) { most = v; best = o; }
    }
    return best;
}
function nearest(s, p) {
    let best = null, least = Infinity;
    for (const c of s.coins) {
        if (c.wait > 20) continue;
        // (One that another with room in the bag is nearer to is theirs.)
        const d = far(p, c), theirs = s.players.some((o) => o.on && o !== p && !o.dazed && o.bag < FULL && far(o, c) < d * 0.8), v = d + (theirs ? 4 * U : 0) + Math.max(0, 3 * U - danger(s, c)) * (p.bag >= LITTLE ? 3 : 0.5);
        if (v < least) { least = v; best = c; }
    }
    return best;
}
/** Where one stands best to be thrown to from `o`: in reach, away from wardens, nearer to the hatch. */
function post(s, p, o) {
    const { hatch } = ROOMS[s.room]; let best = null, least = Infinity;
    for (let k = 0; k < DIRS; k += 4) for (const r of [4, 6]) {
        const at = { x: o.x + WAYS[k][0] * r, y: o.y + WAYS[k][1] * r }; if (!fits(s.room, at.x, at.y, BODY)) continue;
        const v = steps(s.room, at, hatch) * 0.5 + (far(at, hatch) < NEAR * 1.1 ? 12 : 0) + far(at, p) / U * 0.6 + Math.max(0, 5 - danger(s, at) / U) * 2.5 + s.players.reduce((a, q) => a + (q.on && q !== p && q !== o && far(q, at) < 2.5 * U ? 3 : 0), 0);
        if (v < least) { least = v; best = at; }
    }
    return best;
}
export function think(s, p) {
    if (p.dazed) return 0;
    const { hatch } = ROOMS[s.room], run = (to) => (far(p, to) < 0.2 * U ? p.face : (p.bag > LITTLE ? wary(s, p, to) : way(s.room, p, to, BODY)) | GO);
    if (p.bag) {
        const near = danger(s, p), most = s.coins.some((c) => !c.wait), full = p.jewel || p.bag >= 10 || !most, home = steps(s.room, p, hatch);
        if (p.since > 24 && !p.press && (full || (near < 2.3 * U && p.bag > LITTLE))) {
            const o = mate(s, p, true) || (near < 1.5 * U && p.bag > 4 ? mate(s, p, false) : null);
            if (o && !(near > 2.3 * U && home < 2)) { const face = towards(o.x - p.x, o.y - p.y); if (catcher(s, { ...p, face }) === o) return face | TOSS; }
        }
        const c = !full && nearest(s, p);
        return run(c || hatch);
    }
    if (s.jewel) {
        // The nearest one lifts it; the others stand where it can be thrown to.
        const first = s.players.filter((o) => o.on && !o.dazed).sort((a, b) => steps(s.room, a, s.jewel) - steps(s.room, b, s.jewel) || a.i - b.i)[0];
        return run(first === p ? s.jewel : post(s, p, s.jewel) || s.jewel);
    }
    // Somebody with a full bag these hands have not held: one goes where it can be thrown to.
    const o = s.players.filter((q) => q.on && q !== p && q.bag > 7 && !(q.hands >> p.i & 1)).sort((a, b) => b.bag - a.bag || a.i - b.i)[0];
    if (o) { const best = s.players.filter((q) => q.on && q !== o && !q.bag && !(o.hands >> q.i & 1)).sort((a, b) => far(a, o) - far(b, o) || a.i - b.i)[0], at = (best === p || o.jewel || !s.coins.length) && post(s, p, o); if (at) return run(at); }
    const c = nearest(s, p);
    return c ? run(c) : run(hatch);
}
