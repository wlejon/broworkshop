// street.js — one night on one street: guests come along it, stalls serve them, and
// whoever reaches the end hungry blows out lanterns. Plain data, one frame at a time.
import { COLS, STALLS, GUESTS, TABLE, worth } from "./stalls.js";

/** Columns a second, by how many stretches the street has: a longer one is walked faster, so that no night drags. */
const PACE = [0, 0.4, 0.62, 0.82, 1];
/** Guests need more and more from night to night, the faster the hungrier a festival one has asked for, and more on a longer street, where they pass more stalls, if faster. (An object, so that tests can try others.) */
export const HUNGER = { /* The hungrier a festival, the more its guests need from the first night on, so that the early nights of a hard one are no rest before a wall. */ base: [4.2, 4.6, 5.1, 6], grows: [1.21, 1.22, 1.23, 1.235], /* From the sixth night on, nights without a crowd or a great guest are hungrier in themselves. */ plain: [1.25, 1.27, 1.36, 1.35], /* And once more on nights eleven and twelve, when a good street has all it can build. */ last: [[1, 1], [1.05, 1.1], [1.1, 1.22], [1.1, 1.22]], /* And so is the Judge. */ judge: [1, 1.15, 1.4, 1.55], /* A crowd is many already: at the harder festivals each of it needs less. */ throng: [1, 0.95, 0.88, 0.8], /* Steeper up to the tenth night, and gentler after it, so that the way up is not a plain with a wall at its end. */ early: 1.035, late: 0.94, great: [0, 0.7, 1.35, 1.5, 1.6], many: [0, 0.77, 1.35, 1.5, 1.6], /* The first, second and third crowded night: so many times as many, and so much closer. */ crowd: [1.8, 1.65, 1.5], close: [2.2, 1.8, 1.4] };
export const hunger = (night, level = 0) => HUNGER.base[level] * HUNGER.grows[level] ** (night - 1) * HUNGER.early ** Math.min(9, night - 1) * HUNGER.late ** Math.max(0, night - 10) * (night % 5 === 3 ? HUNGER.throng[level] : 1) * (night > 5 && night % 5 && night % 5 !== 3 ? HUNGER.plain[level] : 1) * (HUNGER.last[level][night - 11] || 1);
/** Guests come from both ends (`from` 1: the right one). How far q has come along the street, from whichever end. */
export const along = (st, q) => (q.dir < 0 ? st.parts * COLS - 1 - q.x : q.x);

/** Opens the street for the night: what each stall does is settled now. `charmsOf(owner)`: a player's charms. */
export function open(st, night, charmsOf, level = 0) {
    st.guests = []; st.t = 0; st.next = 0; st.full = 0; st.hungry = 0; st.left = []; st.closed = false;
    for (const o of st.stalls) { Object.assign(o, worth(st.stalls, o, charmsOf(o.owner))); o.wait = Math.round(o.every / 2); o.hush = 0; o.fed = 0; o.filled = 0; o.shot = -99; o.at = 0; }
    st.hunger = hunger(night, level); st.level = level;
}
/** How much guest q still needs. */
export const wants = (q) => q.need - q.fed;
/** How much it can take now: one that has yet to walk back eats its fill, and stays. */
const room = (q) => (q.turns ? q.most : q.need) - q.fed;
/** Gives `food` of `taste` to guest q (-1: a bun, which nobody craves or refuses). Returns what of it filled. */
function feed(st, q, food, taste, o) {
    const k = GUESTS[q.kind];
    let n = food * (taste < 0 ? 1 : taste === q.craves ? (o ? o.crave : 2) : o && o.table ? TABLE : 1);
    if (taste >= 0 && k.picky && taste !== q.craves && !(o && o.table)) return 0;
    if (k.tires && taste >= 0) { if (taste === q.last) n *= 0.5; q.last = taste; }
    if (q.open > st.t) n *= 1.3;
    n = Math.min(n, room(q)); q.fed += n; q.hit = st.t;
    if (o && n && !q.by.includes(o.owner)) q.by.push(o.owner);
    return n;
}
const takes = (q, taste, o) => !GUESTS[q.kind].picky || taste === q.craves || o.table;
/** Guest q is full: it goes home. */
function home(st, q, say, o) {
    q.home = st.t; st.full++; st.points += GUESTS[q.kind].great ? 10 : GUESTS[q.kind].out;
    say({ what: 'full', id: q.id, kind: q.kind, x: q.x, stranger: !!q.stranger, party: q.party || 0, by: o ? o.owner : -1, all: q.by });
    if (!o) return;
    o.filled++;
    const k = STALLS[o.kind];
    if (k.grows && o.filled === 1) o.grown = Math.min(1, (o.grown || 0) + k.grows * o.level);
    if (k.pays && o.filled <= 3) say({ what: 'coin', owner: o.owner, n: k.pays * o.level, x: o.col, side: o.side });
}
/** For so many frames every stall in reach serves whoever has caught a bun before all others. */
export const CALLED = 240;
/** Somebody throws a bun to guest `id`. */
export function throwBun(st, id, food, say) {
    const q = st.guests.find((g) => g.id === id && !g.home && !g.gone);
    if (!q) return false;
    feed(st, q, food, -1, null); q.called = st.t + CALLED;
    if (wants(q) < 0.01 && !q.turns) home(st, q, say, null);
    return true;
}
/** Guest `kind`, who could eat no end, craving `craves`, on night `night` behind the guests `line` ([{ kind, craves, from, at }]), on a copy of this street as it stands: for `reckon`. */
export function behind(st, night, line, kind, craves, charmsOf, level = 0) {
    const last = line.at(-1)?.at || 0;
    return rehearse(st, night, [...line, { kind, craves, from: 0, at: last + 60, endless: true }], charmsOf, level);
}
/** Walks on so many frames of that. How full (1: just so) the last guest is at the end of the street, or -1 as long as that is not known. */
export function reckon(t, frames = 1e9) {
    for (let k = 0; k < frames; k++) {
        const q = t.guests.find((o) => o.need === 1e9), gone = t.left.find((o) => o.endless);
        if (gone) return gone.fed / gone.most;
        // (Moon tea sets a guest back again and again: whoever can eat no end would never leave. Three times full is enough to know.)
        if (q && (q.fed >= 3 * q.most || t.t > 16000)) return q.fed / q.most;
        walk(t, () => {});
    }
    return -1;
}
/** A night to be walked through beforehand, without a bun, on a copy of the street. `more`: so many times as hungry as they will be. */
export function rehearse(st, night, queue, charmsOf, level = 0, more = 1) {
    const t = { parts: st.parts, lanterns: 999, points: 0, stalls: st.stalls.map((o) => ({ ...o })), queue };
    open(t, night, charmsOf, level); t.hunger *= more;
    return t;
}
/** One frame. `say(e)`: what happens. Returns whether the night goes on. */
export function walk(st, say) {
    if (st.closed) return false;
    st.t++;
    const end = st.parts * COLS;
    while (st.next < st.queue.length && st.queue[st.next].at <= st.t) {
        const g = st.queue[st.next++], k = GUESTS[g.kind], most = k.need * st.hunger * (k.great ? HUNGER.great[st.parts] : HUNGER.many[st.parts]) * (k.turns ? HUNGER.judge[st.level] : 1) * (g.more || 1);
        st.guests.push({ most, id: st.next, kind: g.kind, craves: g.craves, dir: g.from ? -1 : 1, /* The way back still before it. */ turns: !!k.turns, x: g.from ? end - 0.3 : -0.7, /* Whose stalls it has eaten at. */ by: [], fed: 0, need: g.endless ? 1e9 : most, called: 0, slow: 0, open: 0, last: -1, seen: -1, home: 0, gone: 0, hit: -99, stranger: !!g.stranger, party: g.party || 0 });
    }
    for (const q of st.guests) {
        if (q.home || q.gone) continue;
        const k = GUESTS[q.kind];
        q.x += q.dir * PACE[st.parts] / 60 * k.pace * (q.slow > st.t ? 1 - q.sticky : 1);
        const c = Math.floor(q.x + 0.5);
        if (c !== q.seen) { q.seen = c; if (k.changes) q.craves = (q.craves + 1 + (c + 8) % 2) % 4; if (k.hush) for (const o of st.stalls) if (o.col === c) o.hush = st.t + k.hush; }
        if (along(st, q) < end - 0.2) continue;
        // (The Judge comes back with half of what it has eaten: the way back counts as much as the way there.)
        if (q.turns) { q.turns = false; q.dir = -q.dir; q.fed *= 0.5; say({ what: 'turns', id: q.id, kind: q.kind }); continue; }
        q.gone = st.t; st.hungry++; const out = Math.min(k.out, st.lanterns); st.lanterns -= out; st.left.push({ kind: q.kind, craves: q.craves, part: Math.round(100 * q.fed / q.most), called: !!q.party, ...(q.need === 1e9 ? { endless: true, fed: q.fed, most: q.most } : {}) });
        say({ what: 'hungry', id: q.id, kind: q.kind, out, right: q.dir > 0 });
    }
    // (How far it still is to where a guest puts out lanterns.)
    const left = (q) => end - along(st, q) + (q.turns ? end : 0);
    for (const o of st.stalls) {
        if (o.hush > st.t || --o.wait > 0) continue;
        const k = STALLS[o.kind], near = st.guests.filter((q) => !q.home && !q.gone && along(st, q) > -0.4 && Math.abs(q.x - o.col) <= Math.min(o.reach, GUESTS[q.kind].shy || 9) && takes(q, k.taste, o) && room(q) > 0.01);
        if (!near.length) { o.wait = 1; continue; }
        o.wait = o.every; o.shot = st.t;
        const called = near.filter((q) => q.called > st.t), to = k.all ? near : [(called.length ? called : near).reduce((a, q) => ((k.most ? wants(q) > wants(a) : left(q) < left(a)) ? q : a))];
        o.at = to[0].id;
        for (const q of to) {
            o.fed += feed(st, q, o.food, k.taste, o);
            if (k.slows && !GUESTS[q.kind].great) { q.slow = st.t + 90; q.sticky = k.slows + 0.08 * (o.level - 1); }
            if (k.opens) q.open = st.t + 90 + 40 * o.level;
            if (wants(q) < 0.01 && !q.turns) home(st, q, say, o);
            else if (k.back) { q.x -= q.dir * Math.max(0, Math.min(along(st, q) + 0.4, GUESTS[q.kind].great ? 0.4 : k.back)); q.dream = st.t; }
        }
    }
    // (Whoever has gone is seen going for a while.)
    st.guests = st.guests.filter((q) => !(q.home && st.t - q.home > 70) && !(q.gone && st.t - q.gone > 40));
    if (st.next >= st.queue.length && !st.guests.length) st.closed = true;
    return !st.closed;
}
