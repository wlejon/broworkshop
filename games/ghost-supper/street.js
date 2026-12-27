// street.js — one night on one street: guests come along it, stalls serve them, and
// whoever reaches the end hungry blows out lanterns. Plain data, one frame at a time.
import { COLS, STALLS, GUESTS, worth } from "./stalls.js";

/** Columns a second, by how many stretches the street has: a longer one is walked faster, so that no night drags. */
const PACE = [0, 0.4, 0.62, 0.82, 1];
/** Guests need more and more from night to night, and more on a longer street, where they pass more stalls, if faster. (An object, so that tests can try others.) */
export const HUNGER = { base: 4.2, grows: 1.205, great: [0, 0.9, 1.35, 1.5, 1.6], many: [0, 0.95, 1.35, 1.5, 1.6], /* The first, second and third crowded night: so many times as many, and so much closer. */ crowd: [1.8, 1.65, 1.5], close: [2.2, 1.8, 1.4] };
export const hunger = (night) => HUNGER.base * HUNGER.grows ** (night - 1);

/** Opens the street for the night: what each stall does is settled now. `charmsOf(owner)`: a player's charms. */
export function open(st, night, charmsOf) {
    st.guests = []; st.t = 0; st.next = 0; st.full = 0; st.hungry = 0; st.left = []; st.closed = false;
    for (const o of st.stalls) { Object.assign(o, worth(st.stalls, o, charmsOf(o.owner))); o.wait = Math.round(o.every / 2); o.hush = 0; o.fed = 0; o.filled = 0; o.shot = -99; o.at = 0; }
    st.hunger = hunger(night);
}
/** How much guest q still needs. */
export const wants = (q) => q.need - q.fed;
/** Gives `food` of `taste` to guest q (-1: a bun, which nobody craves or refuses). Returns what of it filled. */
function feed(st, q, food, taste, o) {
    const k = GUESTS[q.kind];
    let n = food * (taste >= 0 && (taste === q.craves || (o && o.table)) ? (o ? o.crave : 2) : 1);
    if (taste >= 0 && k.picky && taste !== q.craves && !(o && o.table)) return 0;
    if (k.tires && taste >= 0) { if (taste === q.last) n *= 0.5; q.last = taste; }
    if (q.open > st.t) n *= 1.3;
    n = Math.min(n, wants(q)); q.fed += n; q.hit = st.t;
    if (o && n && !q.by.includes(o.owner)) q.by.push(o.owner);
    return n;
}
const takes = (q, taste, o) => !GUESTS[q.kind].picky || taste === q.craves || o.table;
/** Guest q is full: it goes home. */
function home(st, q, say, o) {
    q.home = st.t; st.full++; st.points += GUESTS[q.kind].great ? 10 : GUESTS[q.kind].out;
    say({ what: 'full', id: q.id, kind: q.kind, x: q.x, stranger: !!q.stranger, party: !!q.party, by: o ? o.owner : -1, all: q.by });
    if (!o) return;
    o.filled++;
    const k = STALLS[o.kind];
    if (k.grows) o.grown = (o.grown || 0) + k.grows * o.level;
    if (k.pays && o.filled <= 3) say({ what: 'coin', owner: o.owner, n: k.pays * o.level, x: o.col, side: o.side });
}
/** Somebody throws a bun to guest `id`. */
export function throwBun(st, id, food, say) {
    const q = st.guests.find((g) => g.id === id && !g.home && !g.gone);
    if (!q) return false;
    feed(st, q, food, -1, null);
    if (wants(q) < 0.01) home(st, q, say, null);
    return true;
}
/** One frame. `say(e)`: what happens. Returns whether the night goes on. */
export function walk(st, say) {
    if (st.closed) return false;
    st.t++;
    const end = st.parts * COLS;
    while (st.next < st.queue.length && st.queue[st.next].at <= st.t) {
        const g = st.queue[st.next++], k = GUESTS[g.kind];
        st.guests.push({ id: st.next, kind: g.kind, craves: g.craves, x: -0.7, /* Whose stalls it has eaten at. */ by: [], fed: 0, need: k.need * st.hunger * (k.great ? HUNGER.great[st.parts] : HUNGER.many[st.parts]), slow: 0, open: 0, last: -1, seen: -1, home: 0, gone: 0, hit: -99, stranger: !!g.stranger, party: !!g.party });
    }
    for (const q of st.guests) {
        if (q.home || q.gone) continue;
        const k = GUESTS[q.kind];
        q.x += PACE[st.parts] / 60 * k.pace * (q.slow > st.t ? 1 - q.sticky : 1);
        const c = Math.floor(q.x + 0.5);
        if (c !== q.seen) { q.seen = c; if (k.changes) q.craves = (q.craves + 1 + (c + 8) % 2) % 4; if (k.hush) for (const o of st.stalls) if (o.col === c) o.hush = st.t + k.hush; }
        if (q.x < end - 0.2) continue;
        q.gone = st.t; st.hungry++; const out = Math.min(k.out, st.lanterns); st.lanterns -= out; st.left.push({ kind: q.kind, craves: q.craves, part: Math.round(100 * q.fed / q.need) });
        say({ what: 'hungry', id: q.id, kind: q.kind, out });
    }
    for (const o of st.stalls) {
        if (o.hush > st.t || --o.wait > 0) continue;
        const k = STALLS[o.kind], near = st.guests.filter((q) => !q.home && !q.gone && q.x > -0.4 && Math.abs(q.x - o.col) <= Math.min(o.reach, GUESTS[q.kind].shy || 9) && takes(q, k.taste, o));
        if (!near.length) { o.wait = 1; continue; }
        o.wait = o.every; o.shot = st.t;
        const to = k.all ? near : [near.reduce((a, q) => ((k.most ? wants(q) > wants(a) : q.x > a.x) ? q : a))];
        o.at = to[0].id;
        for (const q of to) {
            o.fed += feed(st, q, o.food, k.taste, o);
            if (k.slows && !GUESTS[q.kind].great) { q.slow = st.t + 90; q.sticky = k.slows + 0.08 * (o.level - 1); }
            if (k.opens) q.open = st.t + 90 + 40 * o.level;
            if (wants(q) < 0.01) home(st, q, say, o);
            else if (k.back) { q.x = Math.max(-0.4, q.x - (GUESTS[q.kind].great ? 0.4 : k.back)); q.dream = st.t; }
        }
    }
    // (Whoever has gone is seen going for a while.)
    st.guests = st.guests.filter((q) => !(q.home && st.t - q.home > 70) && !(q.gone && st.t - q.gone > 40));
    if (st.next >= st.queue.length && !st.guests.length) st.closed = true;
    return !st.closed;
}
