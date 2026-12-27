// rules.js — the festival: fifteen nights on one street, or on two with the same guests.
// By day everybody buys, places and saves for as long as they like; when all are done
// the lanterns are lit and the night goes by. `tick(state)` runs one frame.
import { COLS, PLOTS, STALLS, GUESTS, CHARMS, WALKER, WISP, GLUTTON, VEILED, PICKY, ABBOT, BRIDE, JUDGE } from "./stalls.js";
import { open, walk, throwBun, hunger, HUNGER } from "./street.js";
import { act as partner } from "./partner.js";
import { played } from "/lib/together/still.js";

export const DAY = 0, NIGHT = 1, CHARM = 2, OVER = 3;
export const NIGHTS = 15, /* Seats for people, and with those of computers. */ PEOPLE = 4, SEATS = 8, LANTERNS = 12, BENCH = 6, OFFERS = 5, FRESH = 2, GREAT_EVERY = 5, /* What each stroke of the gong brings everybody when its three guests go home full, and the street in points. */ PARTY_PAYS = [2, 2, 3, 3, 4, 5, 6], PARTY_POINTS = 5, /* How much hungrier it finds them. */ STROKES = [1, 1.4, 1.9, 2.5, 3.2, 4, 5], /* So many coins a night, at most, from guests one has filled together with others. */ SHARED = 3;
/** What the next place costs, by how many one has. */
export const PLACE = [0, 0, 0, 4, 6, 9, 12, 16], FIRST_PLACES = 3;
/** How often a stall of one, two and three coins is offered, by places. */
export const ODDS = { 3: [80, 20, 0], 4: [68, 29, 3], 5: [54, 37, 9], 6: [42, 41, 17], 7: [32, 42, 26], 8: [22, 42, 36] };
export const OPS = { BUY: 1, SELL: 2, MOVE: 3, PLACE: 4, FRESH: 5, HOLD: 6, GONG: 7, DONE: 8, CHARM: 9, BUN: 10, GIVE: 11, RUN: 12, ORDER: 13 };
/** Where a stall is: 0 to 5 on one's bench, from 10 on in one's plots (the upper row first). */
export const ON_STREET = 10;
export const NAMES = ['Ama', 'Oren', 'Sook', 'Bram', 'Lio', 'Tess', 'Umar', 'Wren'];

const chance = (s, n) => { let x = s.seed; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; s.seed = x; return x % n; };
export const say = (s, e) => { s.events.push({ ...e, id: s.nextId++ }); if (s.events.length > 120) s.events.shift(); };
export const present = (s) => s.players.filter((p) => p.on);
export const people = (s) => s.players.filter((p) => p.on && !p.computer);
export const streetOf = (s, p) => s.streets[p.street], mates = (s, k) => present(s).filter((p) => p.street === k);

const player = (i, seat) => ({ i, on: !!seat, name: seat?.name || '', computer: !!seat?.computer, book: seat?.book || null, street: seat?.street || 0, part: 0, coins: 8, bench: Array(BENCH).fill(null), offers: [], hold: false, /* A kind of stall ordered for tomorrow, or -1. */ order: -1, shared: 0, places: FIRST_PLACES, charms: [], choice: [], pick: -1, gong: 0, done: false, buns: 0, free: 0, think: 0, next: null, bore: 0, did: { fed: 0, filled: 0, buns: 0, spent: 0, gave: 0 } });

/** `seats[i]`: { name, computer, book, street } or null. `level`: how hungry they are, 0 to 3. */
export function createState(seed, seats = [], { wit = 60, runs = 0, mode = 0, level = 0 } = {}) {
    const s = { seed: (seed >>> 0) || 1, frame: 0, t: 0, phase: DAY, runs, mode, wit, level, night: 0, tonight: [], streets: [], players: Array.from({ length: SEATS }, (_, i) => player(i, seats[i])), events: [], nextId: 1, won: false };
    for (let k = 0; k <= Math.max(0, ...present(s).map((p) => p.street)); k++) s.streets.push({ k, parts: 1, lanterns: LANTERNS, stalls: [], queue: [], guests: [], strangers: [], points: 0, streak: 0, full: 0, hungry: 0, t: 0, next: 0, left: [], closed: true, sums: [], /* The great guests who went home full, and by whom. */ greats: [], /* Those who did not, and how full they were. */ missed: [], /* Nights with nobody hungry. */ clean: 0, /* The gong, all nights together: strokes, those that paid, and the coins each got for them. */ rung: { n: 0, won: 0, coins: 0 } });
    parts(s); day(s);
    return s;
}
/** Everybody's stretch of the street, in the order of their seats: the street is as long as there are people on it. */
function parts(s) {
    for (const st of s.streets) {
        const on = mates(s, st.k), was = new Map(st.stalls.map((o) => [o, o.col - s.players[o.owner].part * COLS]));
        on.forEach((p, n) => { p.part = n; }); st.parts = Math.max(1, on.length);
        for (const [o, c] of was) o.col = s.players[o.owner].part * COLS + c;
    }
}

// --- a day -------------------------------------------------------------------------------------

/** Half way to every great guest comes a crowd: many more than on other nights, and closer together. */
export const crowded = (n) => n % GREAT_EVERY === 3;
/** Who comes on night n,the same on every street: [{ kind, craves }]. */
function guests(s, n, many) {
    const kinds = [WALKER, WALKER, WISP, ...(n > 1 ? [WISP, VEILED] : []), ...(n > 3 ? [GLUTTON, PICKY] : []), ...(n > 7 ? [GLUTTON, VEILED, PICKY] : [])], out = [];
    // (A night has two favourite tastes: it can be prepared for.)
    const first = chance(s, 4), second = (first + 1 + chance(s, 3)) % 4, count = Math.round((5 + 0.75 * n) * (0.45 + 0.55 * many) * (crowded(n) ? HUNGER.crowd[Math.floor(n / GREAT_EVERY)] : 1));
    const craves = () => { const x = chance(s, 10); return x < 4 ? first : x < 7 ? second : chance(s, 4); };
    while (out.length < count) out.push({ kind: kinds[chance(s, kinds.length)], craves: craves() });
    if (n % GREAT_EVERY === 0) out.push({ kind: n === 5 ? ABBOT : n === 10 ? BRIDE : JUDGE, craves: craves() });
    // From both ends, as many from each: whoever stands first for one half of them is the last hope of the other.
    let right = 0; out.forEach((g, k) => { const lead = k - 2 * right; g.from = lead > 1 ? 1 : lead < -1 ? 0 : chance(s, 2); right += g.from; });
    return out;
}
function offer(s, p) {
    const odds = ODDS[Math.min(8, p.places)];
    p.offers = Array.from({ length: OFFERS }, () => { let x = chance(s, 100), cost = 1; while (x >= odds[cost - 1]) x -= odds[cost++ - 1]; const of = STALLS.map((_, k) => k).filter((k) => STALLS[k].cost === cost); return of[chance(s, of.length)]; });
}
export const interest = (p) => Math.min(p.charms.includes('saver') ? 8 : 5, Math.floor(p.coins / 10));
/** What each gets in the morning: { base, saved, streak, patron }. */
export const income = (s, p) => ({ base: 6 + Math.floor(s.night / 4), saved: interest(p), streak: Math.min(3, streetOf(s, p).streak), patron: p.charms.includes('purse') ? 2 : 0 });

function day(s) {
    s.night++; s.phase = DAY; s.t = 0;
    s.tonight = guests(s, s.night, Math.max(1, ...s.streets.map((st) => mates(s, st.k).length)));
    for (const st of s.streets) { st.guests = []; st.extra = st.strangers; st.strangers = []; }
    // (Whoever came while the street was open, with no computer to give way, has a stretch from now on.)
    for (const p of present(s)) p.late = false;
    parts(s);
    for (const p of present(s)) {
        if (s.night > 1) { const c = income(s, p); p.got = { ...c, shared: p.shared }; p.coins += c.base + c.saved + c.streak + c.patron; }
        ready(s, p); if (!p.hold) offer(s, p); p.hold = false;
        // What was ordered is there, whatever chance has brought.
        if (p.order >= 0) { p.offers[p.offers.includes(-1) ? p.offers.indexOf(-1) : 0] = p.order; p.order = -1; }
    }
    say(s, { what: 'day', night: s.night });
}
function ready(s, p) { p.done = false; p.shared = 0; p.gong = 0; p.think = 0; p.free = p.charms.includes('fresh') ? 1 : 0; p.buns = 3 + (p.charms.includes('buns') ? 3 : 0); }
/** How much one bun fills tonight. */
export const bunFills = (s, p) => 7 * hunger(s.night, s.level) * (p.charms.includes('buns') ? 2 : 1);

/** The stall at `at` of player p: { kind, level, grown }, or null. */
export function lies(s, p, at) {
    if (at < BENCH) return p.bench[at] || null;
    const n = at - ON_STREET, col = p.part * COLS + n % COLS, side = Math.floor(n / COLS);
    return streetOf(s, p).stalls.find((o) => o.owner === p.i && o.col === col && o.side === side) || null;
}
export const placed = (s, p) => streetOf(s, p).stalls.filter((o) => o.owner === p.i);
/** The place of stall o of player p, as a number. */
export const spotOf = (p, o) => (p.bench.includes(o) ? p.bench.indexOf(o) : ON_STREET + o.side * COLS + o.col - p.part * COLS);
function put(s, p, at, o) {
    const st = streetOf(s, p);
    if (at < BENCH) { p.bench[at] = o && { kind: o.kind, level: o.level, grown: o.grown || 0 }; return; }
    const n = at - ON_STREET, old = lies(s, p, at);
    if (old) st.stalls.splice(st.stalls.indexOf(old), 1);
    if (o) st.stalls.push({ kind: o.kind, level: o.level, grown: o.grown || 0, owner: p.i, col: p.part * COLS + n % COLS, side: Math.floor(n / COLS), fed: o.fed || 0, filled: o.filled || 0 });
}
const everywhere = [...Array(BENCH).keys(), ...Array(PLOTS).keys().map((n) => n + ON_STREET)];
/** All of p's stalls with where they are: [{ at, o }]. */
export const owned = (s, p) => everywhere.map((at) => ({ at, o: lies(s, p, at) })).filter((x) => x.o);
export const copies = (level) => 3 ** (level - 1);
export const price = (o) => STALLS[o.kind].cost * copies(o.level);
/** Three of one kind and level become one of the next, where one of them stands on the street if any does. */
function join(s, p) {
    for (let more = true; more;) {
        more = false;
        const all = owned(s, p);
        for (const { o } of all) {
            const same = all.filter((x) => x.o.kind === o.kind && x.o.level === o.level);
            if (o.level > 2 || same.length < 3) continue;
            const three = same.sort((a, b) => b.at - a.at).slice(0, 3), to = three[0].at, grown = Math.max(...three.map((x) => x.o.grown || 0));
            for (const x of three) put(s, p, x.at, null);
            put(s, p, to, { kind: o.kind, level: o.level + 1, grown });
            say(s, { what: 'joined', p: p.i, kind: o.kind, level: o.level + 1, at: to }); more = true; break;
        }
    }
}
/** Whether p could buy offer k now: '' or why not. */
export function whyNot(s, p, kind) {
    if (p.coins < STALLS[kind].cost) return 'Not enough coins';
    if (p.bench.includes(null) || owned(s, p).filter((x) => x.o.kind === kind && x.o.level === 1).length >= 2) return '';
    return 'Your bench is full: place one, or sell one';
}
function gain(s, p, kind) { const free = p.bench.indexOf(null); if (free < 0) { const two = owned(s, p).filter((x) => x.o.kind === kind && x.o.level === 1).slice(0, 2); if (two.length < 2) return false; for (const x of two) put(s, p, x.at, null); put(s, p, Math.max(...two.map((x) => x.at)), { kind, level: 2, grown: 0 }); say(s, { what: 'joined', p: p.i, kind, level: 2, at: Math.max(...two.map((x) => x.at)) }); } else p.bench[free] = { kind, level: 1, grown: 0 }; join(s, p); return true; }

/** Somebody comes: in place of a computer, or as one more with as much as the others have on average. */
export function sit(s, i, { name = '', computer = false, book = null } = {}) {
    // (Where fewer people are, if there are two streets; with allies against computers on the people's.)
    const p = s.players[i], many = (k) => people(s).filter((o) => o.street === k).length, mate = s.players.filter((o) => o.on && o.computer && !(s.mode === 3 && o.street)).sort((a, b) => many(a.street) - many(b.street))[0];
    if (!p.on && !computer && mate) {
        // (The computer's whole seat changes over to the one who comes.)
        s.players[i] = { ...mate, i }; s.players[mate.i] = player(mate.i, null);
        for (const st of s.streets) for (const o of st.stalls) if (o.owner === mate.i) o.owner = i;
        parts(s);
    } else if (!p.on) {
        const k = s.streets.length > 1 && mates(s, 1).length < mates(s, 0).length ? 1 : 0, others = mates(s, k), value = (o) => o.coins + owned(s, o).reduce((a, x) => a + price(x.o), 0);
        s.players[i] = { ...player(i, { street: k }), on: true };
        const q = s.players[i];
        if (others.length) { q.coins = Math.round(others.reduce((a, o) => a + value(o), 0) / others.length); q.places = Math.round(others.reduce((a, o) => a + o.places, 0) / others.length); }
        // (While the night goes by the street stays as long as it is.)
        if (s.phase === DAY) { parts(s); ready(s, q); offer(s, q); } else q.late = true;
    }
    Object.assign(s.players[i], { on: true, name, computer, book: book || null, done: s.phase === NIGHT || (s.phase === CHARM && !s.players[i].choice.length), next: null, away: false, still: 0 });
}
export function leave(s, i) {
    const p = s.players[i];
    for (const st of s.streets) st.stalls = st.stalls.filter((o) => o.owner !== i);
    p.on = false; if (s.phase !== NIGHT) parts(s);
}

/** Whether p giving stall o to player `to` is giving back what that one gave today. */
export const returns = (s, p, to, o) => !!p.owes && p.owes.to === to && p.owes.night === s.night && p.owes.kind === o.kind && p.owes.level === o.level;
/** Whether q has room for stall o as a present. */
export const takesIn = (s, q, o) => q.bench.includes(null) || (o.level < 3 && owned(s, q).filter((x) => x.o.kind === o.kind && x.o.level === o.level).length === 2);
/** What p says: [op, ...]. */
export function order(s, p, [op, a = 0, b = 0]) {
    if (!p.on || p.late) return;
    if (op === OPS.BUN && s.phase === NIGHT) { if (p.buns > 0 && throwBun(streetOf(s, p), a, bunFills(s, p), (e) => told(s, streetOf(s, p), e))) { p.buns--; p.did.buns++; say(s, { what: 'bun', p: p.i, to: a, street: p.street }); } return; }
    if (op === OPS.CHARM && s.phase === CHARM) { if (a < p.choice.length) p.pick = p.pick === a ? -1 : a; return; }
    if (s.phase !== DAY) return;
    if (op === OPS.DONE) { p.done = !p.done; return; }
    if (op === OPS.GONG) {
        // More guests, for everybody: so the others are asked again.
        // (`b`: how many one saw, and one more: of two who strike at once only one does.)
        if (a ? !p.gong : strokes(s, p.street) >= most(s, p.street) || (b && b !== strokes(s, p.street) + 1)) return;
        const woke = []; p.gong += a ? -1 : 1; for (const o of mates(s, p.street)) if (o !== p && !o.computer) { if (o.done) woke.push(o.i); o.done = false; }
        say(s, { what: 'gong', p: p.i, on: !a, n: strokes(s, p.street), woke }); return;
    }
    if (op === OPS.BUY) {
        const kind = p.offers[a];
        if (kind === undefined || kind < 0 || whyNot(s, p, kind)) return;
        p.offers[a] = -1; p.coins -= STALLS[kind].cost; p.did.spent += STALLS[kind].cost; gain(s, p, kind); say(s, { what: 'bought', p: p.i, kind });
    }
    if (op === OPS.SELL) { const o = lies(s, p, a); if (!o) return; put(s, p, a, null); p.coins += price(o); say(s, { what: 'sold', p: p.i, kind: o.kind }); }
    if (op === OPS.FRESH) { if (p.free) p.free--; else if (p.coins >= FRESH) p.coins -= FRESH; else return; offer(s, p); p.hold = false; say(s, { what: 'fresh', p: p.i }); }
    if (op === OPS.HOLD) p.hold = !p.hold;
    // One stall like one of one's own may be ordered for tomorrow: an unlucky day costs a day, not the festival.
    if (op === OPS.ORDER && owned(s, p).some((x) => x.o.kind === a)) p.order = p.order === a ? -1 : a;
    if (op === OPS.PLACE) { const cost = PLACE[p.places]; if (!cost || p.coins < cost) return; p.coins -= cost; p.did.spent += cost; p.places++; say(s, { what: 'place', p: p.i, n: p.places }); }
    if (op === OPS.MOVE) {
        const o = lies(s, p, a), there = lies(s, p, b);
        if (!o || a === b || !everywhere.includes(b)) return;
        // (Two change places; only one that comes from the bench to a free plot needs a place.)
        if (a < BENCH && b >= ON_STREET && !there && placed(s, p).length >= p.places) { say(s, { what: 'full-street', p: p.i }); return; }
        const one = { ...o }, two = there && { ...there };
        put(s, p, a, two); put(s, p, b, one); say(s, { what: 'moved', p: p.i, at: b });
    }
    // A present, to somebody on the same street: it lands on their bench, once a day.
    if (op === OPS.GIVE) {
        const o = lies(s, p, b), q = s.players[a];
        if (!o || !q?.on || q === p || q.street !== p.street || (p.gave === s.night && !returns(s, p, q.i, o)) || !takesIn(s, q, o)) return;
        // (What somebody has just given one may give back: then neither has given anything.)
        const back = returns(s, p, q.i, o);
        // (On a full bench there is room only for what makes three: it goes where one of the two lies.)
        const gift = { kind: o.kind, level: o.level, grown: o.grown || 0 }; put(s, p, b, null);
        if (q.bench.includes(null)) q.bench[q.bench.indexOf(null)] = gift; else { const two = owned(s, q).filter((x) => x.o.kind === o.kind && x.o.level === o.level).slice(0, 2), to = Math.max(...two.map((x) => x.at)), grown = Math.max(gift.grown, ...two.map((x) => x.o.grown || 0)); for (const x of two) put(s, q, x.at, null); put(s, q, to, { kind: o.kind, level: o.level + 1, grown }); say(s, { what: 'joined', p: q.i, kind: o.kind, level: o.level + 1, at: to }); }
        if (back) { p.owes = null; q.gave = 0; q.did.gave--; } else { p.gave = s.night; p.did.gave++; q.owes = { to: p.i, night: s.night, kind: o.kind, level: o.level }; }
        say(s, { what: 'gave', back, p: p.i, to: q.i, kind: o.kind, level: o.level, woke: q.done && !q.computer });
        q.done = q.computer && q.done; join(s, q);
    }
}

// --- a night -----------------------------------------------------------------------------------

/** Frames between two guests. */
const GAP = 66;
/** How often the gong has been struck on street k today, by all, and how often it can be: every stroke calls three guests more, hungrier than those of the one before. */
export const strokes = (s, k) => mates(s, k).reduce((a, p) => a + p.gong, 0), most = (s, k) => 3 + mates(s, k).length;
/** What guest k of those the gong calls on street st craves: settled when the street opens, and before that nobody can know. */
const secret = (s, st, k) => { let x = Math.imul(s.seed ^ Math.imul(k + 1 + 40 * st.k, 2654435761), 1540483477) >>> 0; x ^= x >>> 15; return (x >>> 0) % 4; };
/** Who comes along street `st` tonight, in their order, as things stand: [{ kind, craves, from, stranger, party }]. What those called by the gong crave is -1, unless `known`. */
export function lineUp(s, st, known = false) {
    const line = s.tonight.map((g) => ({ ...g })), gongs = strokes(s, st.k);
    // Hungry ones from the other street come among the others; whoever was called by the gong comes at the end.
    (st.extra || []).forEach((g, k) => line.splice(Math.min(line.length, 2 + 3 * k), 0, { ...g, from: k % 2, stranger: true }));
    for (let k = 0; k < (s.tonight.length ? gongs * 3 : 0); k++) line.push({ kind: called(s, k), craves: known ? secret(s, st, k) : -1, from: k % 2, party: 1 + Math.floor(k / 3), more: STROKES[Math.floor(k / 3)] });
    return line;
}
// (One that eats only what it craves would not be a bet but a toss.)
const called = (s, k) => { const { kind } = s.tonight[k % Math.min(5, s.tonight.length)]; return kind === PICKY ? WALKER : kind; };
/** The same, each with the frame they come at. */
export function queueOf(s, st, known = false) {
    const many = Math.max(1, mates(s, st.k).length), gap = Math.round(GAP / (0.55 + 0.45 * many) / (crowded(s.night) ? HUNGER.close[Math.floor(s.night / GREAT_EVERY)] : 1));
    let at = 20; return lineUp(s, st, known).map((g) => { const o = { ...g, at }; at += GUESTS[g.kind].great ? gap * 2 : g.kind === WISP ? Math.round(gap * 0.7) : gap; return o; });
}
function dusk(s) {
    s.phase = NIGHT; s.t = 0;
    for (const st of s.streets) {
        const gongs = strokes(s, st.k); st.queue = queueOf(s, st, true);
        st.gongs = gongs; st.before = st.lanterns; st.fine = Array(gongs).fill(0); st.paid = 0;
        open(st, s.night, (i) => s.players[i].charms, s.level);
    }
    for (const p of present(s)) p.done = false;
    say(s, { what: 'night', night: s.night });
}
/** What happens on a street is told, and coins go where they belong. */
function told(s, st, e) {
    if (e.what === 'coin') { s.players[e.owner].coins += e.n; st.paid += e.n; }
    if (e.what === 'full' && e.stranger) { for (const p of mates(s, st.k)) p.coins++; }
    // A guest two or more of them have fed pays each of those: the longer the street, the more there are.
    if (e.what === 'full' && e.all.length > 1) for (const i of e.all) if (s.players[i].shared < SHARED) { s.players[i].shared++; s.players[i].coins++; }
    if (e.what === 'full' && GUESTS[e.kind].great) st.greats.push({ kind: e.kind, night: s.night, by: e.by, all: e.all, bun: e.by < 0 });
    if (e.what === 'full' && e.party) st.fine[e.party - 1]++;
    if (e.what === 'full' && e.by >= 0) s.players[e.by].did.filled++;
    say(s, { ...e, guest: e.id, street: st.k });
}
function dawn(s) {
    for (const st of s.streets) {
        // Each stroke of the gong is a bet by itself.
        st.won = (st.fine || []).filter((n) => n === 3).length; st.pays = (st.fine || []).reduce((a, n, k) => a + (n === 3 ? PARTY_PAYS[k] : 0), 0); st.points += PARTY_POINTS * st.won;
        st.rung.n += st.gongs; st.rung.won += st.won; st.rung.coins += st.pays;
        if (st.gongs) { for (const p of mates(s, st.k)) p.coins += st.pays; say(s, { what: 'party', street: st.k, won: st.won, of: st.gongs, pays: st.pays }); }
        st.streak = st.hungry ? 0 : st.streak + 1; if (!st.hungry) st.clean++;
        for (const g of st.left) if (GUESTS[g.kind].great) st.missed.push({ kind: g.kind, part: g.part });
        // A great guest who goes home full lights two lanterns again.
        if (s.night % GREAT_EVERY === 0 && !st.left.some((g) => GUESTS[g.kind].great)) { st.relit = Math.min(LANTERNS, st.lanterns + 2) - st.lanterns; st.lanterns += st.relit; if (st.relit) say(s, { what: 'lit', street: st.k, n: st.relit }); }
        // And a crowd of which nobody stays hungry, one.
        if (crowded(s.night) && !st.hungry && st.lanterns < LANTERNS) { st.lanterns++; say(s, { what: 'lit', street: st.k, n: 1 }); }
        for (const o of st.stalls) s.players[o.owner].did.fed += Math.round(o.fed);
        st.sums.push(st.lanterns);
        if (s.streets.length > 1) s.streets[1 - st.k].strangers = st.left.filter((g) => !GUESTS[g.kind].great).slice(0, 6);
        st.last = { full: st.full, hungry: st.hungry, gongs: st.gongs, out: st.before - st.lanterns, left: st.left };
    }
    // Together it is over with the last lantern; against each other all nights are played.
    if (s.night >= NIGHTS || (s.streets.length < 2 && !s.streets[0].lanterns)) { end(s); return; }
    if (s.night % GREAT_EVERY) { day(s); return; }
    s.phase = CHARM; s.t = 0;
    for (const p of present(s)) { const left = CHARMS.map((_, k) => k).filter((k) => !p.charms.includes(CHARMS[k].id) && (CHARMS[k].id !== 'place' || p.places < PLOTS)); p.choice = [0, 1, 2].map(() => left.splice(chance(s, left.length), 1)[0]); p.pick = -1; p.done = false; }
    say(s, { what: 'charms' });
}
function charm(s) {
    for (const p of present(s)) {
        if (!p.choice.length) continue;
        const c = CHARMS[p.choice[Math.max(0, p.pick)]]; p.charms.push(c.id); p.choice = []; p.pick = -1;
        if (c.id === 'place') p.places = Math.min(PLOTS, p.places + 1);
        if (c.id === 'lamp') { const st = streetOf(s, p); st.lanterns = Math.min(LANTERNS, st.lanterns + 2); }
        if (c.id === 'twins') { const best = owned(s, p).sort((x, y) => price(y.o) - price(x.o))[0]; if (best) for (let k = 0; k < 2; k++) if (!gain(s, p, best.o.kind)) p.coins += STALLS[best.o.kind].cost; }
    }
    day(s);
}
/** Marks of a festival together: to the end, with half of the lanterns, with all. */
export const marks = (st, won) => (!won ? 0 : st.lanterns >= LANTERNS ? 3 : st.lanterns >= LANTERNS / 2 ? 2 : 1);
export const score = (st) => st.points + 5 * st.lanterns;
function end(s) {
    s.phase = OVER; s.t = 0; s.won = s.streets.some((st) => st.lanterns > 0) && s.night >= NIGHTS;
    const [a, b] = s.streets.map(score); s.first = s.streets.length < 2 || a === b ? -1 : a > b ? 0 : 1;
    for (const p of people(s)) {
        const b = p.book ??= { nights: 0, best: {}, duels: { played: 0, won: 0 } }, st = streetOf(s, p), key = s.streets.length > 1 ? 'against' : `with ${mates(s, 0).length}${s.level ? ` ${s.level}` : ''}`;
        // (The best marks for each degree of hunger, with however many.)
        if (s.streets.length < 2) { b.marks ??= [0, 0, 0, 0]; b.marks[s.level] = Math.max(b.marks[s.level], marks(st, s.won)); }
        b.nights++; p.before = b.best[key] || 0; b.best[key] = Math.max(p.before, score(st));
        if (s.streets.length > 1) { b.duels.played++; if (s.first === p.street) b.duels.won++; }
    }
    say(s, { what: 'over' });
}

export function tick(s) {
    s.frame++; s.t++;
    const awaited = people(s).filter((p) => !p.away), on = present(s);
    if (s.phase === DAY) {
        for (const p of on) if (played(p) && !p.done) partner(s, p);
        if (on.length && s.t > 20 && on.every((p) => p.done)) dusk(s);
    } else if (s.phase === NIGHT) {
        let goes = false;
        for (const p of on) if (played(p)) partner(s, p);
        for (const st of s.streets) if (walk(st, (e) => told(s, st, e))) goes = true;
        if (!goes) dawn(s);
    } else if (s.phase === CHARM) {
        for (const p of on) if (played(p) && p.pick < 0 && s.t > 30) partner(s, p);
        if (s.t > 40 && on.every((p) => p.pick >= 0 || !p.choice.length) && (awaited.length || !people(s).length)) charm(s);
    }
}
