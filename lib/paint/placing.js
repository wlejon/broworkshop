// placing.js — where everyone and everything of a sentence goes in a place, how each is turned, dressed and coloured, in gather()'s own words.
//
//   const { list, looks, hands, unread, crowd, beasts, lead } = placed(readScene('A boy rides a horse, a dog runs beside him'), at, 7);
//   const g = gather(at.cam, list, { hands });                                   // group.js
//
// People are put down first: where a sentence says, or else at the place's own spots. What they push, feed, ride or cook on goes by the numbers of
// its verb (doing.js), and the rest beside, behind or on what it is said to be by. Places are [across, away] in metres.
import { FOUR, ANIMALS, SMALL, animalDoing, animalUnread, creature } from '/lib/paint/creatures.js';
import { DOINGS } from '/lib/paint/doing.js';
import { gate, mending, table } from '/lib/paint/furniture.js';
import { postureOf } from '/lib/paint/posture.js';
import { CHARACTERS, KINDS } from '/lib/paint/sentence.js';
import { object, THINGS } from '/lib/paint/things.js';

export const CLOTH = ['#a8443a', '#3f6f8a', '#c49a3e', '#5f7a5c', '#8a5a7c', '#d8cdb4', '#b0663c', '#47566b'];
const LOW = ['#4a4658', '#5a4c3c', '#3e4a52', '#6a5a48'], SKIN = ['#cf9c7e', '#8d5c3e', '#d5a688', '#b57c58', '#c48e6c'], HAIR = ['#5b3322', '#2b1e1a', '#8f5c30', '#4a332a', '#6d4a30'];
// (What is on a head is never the colour of anyone's hair, nor so bright that it is taken for it.)
const ONHEAD = { cap: ['#4f5648', '#47566b', '#6b6052'], hat: ['#c9ab6c', '#b99a62'] };
const HELD = { cup: '#ece4d2', glass: '#c8d6d4', pen: '#2f3440', stick: '#6b4a30', broom: '#a0763f', handle: '#8a6240', iron: '#5a5f68', spoon: '#a0763f', book: '#7a3530', page: '#ece4d2', bag: '#6b4a30', basket: '#a9793f', umbrella: '#7a3540', stem: '#5f7a4c', flower: '#d0564a', bucket: '#9aa1a6', ball: '#c8483a', flute: '#8a5f3c', violin: '#9a5230', neck: '#3a2a22', bow: '#6b4a30', guitar: '#b5763a', box: '#8a3a34', fold: '#e6dcc6' };
/** Colours a sentence gives an animal or a thing. */
const COLOURS = { black: '#35302f', white: '#ece6da', brown: '#7d5236', grey: '#8e8a86', gray: '#8e8a86', red: '#b0432f', ginger: '#c47a3c', blue: '#3f6f8a', green: '#5f7a4c', yellow: '#d9ae48' };
const MEN = ['man', 'father', 'grandfather', 'farmer', 'fisherman', 'baker', 'boy'], AFLOAT = /^(water|pond|river|sea)s?$/;
const chanceOf = (n) => (Math.sin(n * 12.9898 + 4.1) * 43758.5453) % 1 * 0.5 + 0.5, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), towards = ([x, z], [u, v]) => Math.atan2(u - x, z - v) * 0.7;
/** From a place and the way one faces there: so far ahead, and so far to our right of that. */
const from = ([x, z], face, ahead, side = 0) => [x + Math.sin(face) * ahead + Math.cos(face) * side, z - Math.cos(face) * ahead + Math.sin(face) * side];
const wordOf = (w) => (w.kind ?? w).split(' ').pop(), strolls = (q) => /\b(walk|stroll|run|hurr)/.test(q.does), SITS = /\b(sit|talk|chat|read|eat|drink|writ|sew|knit|wait|play|sleep|asleep)/;
/** How many of a scene's people would sit at a table, were there one. */
export const atTable = (people) => people.filter((q) => SITS.test(q.does)).length;

/**
 * Everyone put in their place: { list, looks, hands } for gather() and paintGroup(); `unread` words; `marks` who sits under a net; `crowd` the people and `beasts`
 * the animals, each { called, main } with `main` the word its colour goes by; and `lead`, who is looked at first.
 */
export function placed(said, at, seed) {
    const list = [], looks = {}, hands = [], unread = new Set(), marks = [], beasts = [], free = [...at.spots], seats = [...(at.table?.seats ?? [])], { cast } = said, cam = at.cam;
    const cold = !at.indoors && (said.snow || said.season === 'winter'), wet = !at.indoors && said.weather === 'rain' && !cold;
    const crowd = said.people.map((q, i) => ({ ...q, i, called: q.name ?? `${q.noun}${i + 1}` })), mates = (q) => crowd.filter((r) => r.group === q.group);
    // What each does, first of all: a place depends on it.
    for (const q of crowd) {
        const old = /\bold\b/.test(q.like), leans = /\bgate|\bfence/.test(q.does), plain = q.does.replace(/\b((net|sail|shirt|cloth|dress|jumper)s?|stand(s|ing)?)\b/g, ' ');
        q.said = `standing ${old && !strolls(q) ? '' : q.like.replace(/\b(old|young|little|small|tall|stout)\b/g, '')} ${plain}`;
        const posture = postureOf(q.said);
        Object.assign(q, { posture, leans, act: posture.acts.map((n) => DOINGS[n]).find((d) => d.pair || d.needs || d.ahead || d.behind || d.beside || d.under || d.feeds || d.climbs || d.up) ?? null });
        for (const w of posture.unread) unread.add(w);
    }

    // ── where ──
    // (On the page: no nearer than the ground can be seen, and in from its sides.)
    const nearest = Math.max(2.9, cam.height * cam.size(1) / Math.max(1, at.page[1] * 0.96 - cam.horizon)), keep = ([x, z]) => { const away = Math.max(nearest, z), m = cam.size(away), W = at.page[0]; return [Math.min((W * 0.92 - cam.center) / m, Math.max((W * 0.08 - cam.center) / m, x)), away]; };
    const done = new Map(), busy = new Set(), where = [], partOf = (word) => at.near?.[word] ?? at.near?.[word.replace(/s$/, '')] ?? null;
    /** The place, the room and the height of a unit of the cast: worked out when it is first asked for. */
    const unitAt = (id) => {
        if (done.has(id)) return done.get(id);
        const u = cast[id];
        if (busy.has(id)) return { at: at.spots[0], wide: 0.5 };
        busy.add(id);
        if (u.type === 'person') { standing(u.group); const own = crowd.filter((q) => q.unit === id).map((q) => where[q.i]?.at ?? at.spots[0]), n = own.length; done.set(id, { at: [own.reduce((s, q) => s + q[0], 0) / n, own.reduce((s, q) => s + q[1], 0) / n], wide: 0.5 + Math.max(...own.map((q) => q[0])) - Math.min(...own.map((q) => q[0])) }); } else if (u.type === 'animal') done.set(id, animalAt(u)); else { const it = thingAt(u); done.set(id, { ...it, face: it.face ?? (it.at[0] > 0 ? -0.35 : 0.35) }); }
        busy.delete(id);
        return done.get(id);
    };
    /** What a relation names: { at, wide, seat, surface, part }, or null with its word told as unknown. */
    const landmark = ({ to, word }, own) => {
        if (to === 'them') { const before = cast.filter((u) => u.type === 'person' && u.id !== own.id), last = before.filter((u) => u.id < own.id), all = (last.length ? last : before).map((u) => unitAt(u.id)); if (!all.length) return null; const xs = all.flatMap((q) => [q.at[0] - q.wide / 2, q.at[0] + q.wide / 2]), a = Math.min(...xs), b = Math.max(...xs); return { at: [(a + b) / 2, Math.min(...all.map((q) => q.at[1]))], wide: b - a }; }
        const u = Number.isInteger(to) ? cast[to] : null, part = partOf(u ? u.noun : to) ?? partOf(u?.word ?? word ?? to);
        // (A tree or a bench the place has already is that one: no other is put there.)
        if (part && (!u || u.type === 'thing') && !(u && u.rels.length)) { if (u) u.there = true; return { at: part, wide: 0, part: true, seat: /bench|pew/.test(u?.noun ?? to) ? 0.45 : 0 }; }
        if (u) return unitAt(to);
        unread.add(word ?? to);
        return null;
    };
    /** The water, clear of whoever rows on it. */
    const open = () => (crowd.some((q) => q.act === DOINGS.row) ? [at.afloat[0] + 2.8, at.afloat[1] - 0.2] : at.afloat);
    /** Where a relation puts something `wide`: { at, up, on }, or null. */
    const related = (u, wide) => {
        const far = u.rels.find((r) => r.how === 'far'), rels = u.rels.filter((r) => r.to !== null && !(Number.isInteger(r.to) && motherOf(cast[r.to]) === u)), ends = rels.filter((r) => r.how === 'between').map((r) => landmark(r, u)).filter(Boolean);
        if (ends.length > 1) return { at: [(ends[0].at[0] + ends[1].at[0]) / 2, (ends[0].at[1] + ends[1].at[1]) / 2] };
        for (const r of rels) {
            if (r.how !== 'between' && ['in', 'on'].includes(r.how) && AFLOAT.test(r.to) && at.afloat) return { at: open(), afloat: true };
            const it = landmark(r, u);
            if (!it) continue;
            const [x, z] = it.at, side = x > 0.35 ? -1 : x < -0.35 ? 1 : u.id % 2 ? 1 : -1, off = (it.wide + wide) / 2 + 0.22;
            if (it.part && r.how === 'on' && at.table && x === at.table.at[0] && z === at.table.at[1]) return { at: [x + 0.26, z - 0.08], up: 0.755, set: 'table' };
            if (it.part) return { at: { behind: [x + 0.4, z + 1.1], before: [x - 0.2, z - 0.9], far: [-x || 1.5, Math.max(3.6, z - 3)] }[r.how] ?? [x, z], seat: r.how === 'on' ? it.seat : 0 };
            if (r.how === 'on' && (it.surface || it.seat)) return { at: [x, z], up: it.surface ?? it.seat, seat: it.seat, on: r.to, face: it.face };
            if (r.how === 'in') return { at: [x, z], up: 0.12, on: r.to };
            if (r.how === 'over') return { at: [x, z], up: 2.2 };
            if (r.how === 'far') return { at: [x + side * 3.4, z + 2.5] };
            return { at: r.how === 'behind' ? [x + side * 0.55, z + off * 0.8 + 0.3] : r.how === 'before' ? [x - side * 0.4, z - off * 0.7 - 0.2] : [x + side * off, z - 0.12] };
        }
        return far ? { at: [u.id % 2 ? 2.6 : -2.6, 11] } : null;
    };
    /** One group of people: side by side, or as their verb puts two of them, or each at a seat or a spot of the place. */
    const settledGroups = new Set();
    function standing(group) {
        if (settledGroups.has(group)) return;
        settledGroups.add(group);
        const own = crowd.filter((q) => q.group === group), lead = own[0], pair = own.length === 2 ? lead.act?.pair : null, unit = own.map((q) => cast[q.unit]).find((u) => u.rels.length) ?? cast[lead.unit], dines = at.table && unit.rels.find((r) => ['at', 'beside', 'around'].includes(r.how) && ['table', 'desk'].includes(cast[r.to]?.noun)), put = dines ? null : related(unit, 0.5 * own.length), anchor = put?.at;
        if (dines) cast[dines.to].there = true;                // (At the room's own table: they have its seats.)
        const afloat = !anchor && lead.act === DOINGS.row && at.afloat;
        if (pair) {
            if (pair === 'board' && at.table && seats.length > 1 && !anchor) { for (const q of own) { const [x, z, face] = seats.shift(); where[q.i] = { at: [x, z], face, table: true, pair }; } return; }
            const [x, z] = keep(anchor ?? (free.length > 1 ? free.splice(0, 2)[0] : free.shift() ?? [0, 5])), [half, turn] = { board: [0.62, 1.05], shake: [0.4, 1.15], dance: [0.33, 1.2], hug: [0.17, 1.3] }[pair];
            own.forEach((q, k) => { where[q.i] = { at: [x + (k ? half : -half), z + (k ? 0.06 : 0)], face: k ? -turn : turn, pair, middle: [x, z + 0.03], set: `pair${group}` }; });
            return;
        }
        if (!anchor && !afloat && own.length === 2 && own.every((q) => strolls(q) && !/\brun/.test(q.does))) { free.splice(0, 1); own.forEach((q, k) => { where[q.i] = { at: keep(at.walk[k]), face: k ? -0.12 : 0.1, walk: k }; }); return; }
        own.forEach((q, k) => {
            if (anchor || afloat) { const [x, z] = anchor ?? afloat; where[q.i] = { at: keep([x + (k - (own.length - 1) / 2) * 0.72, z + (k % 2) * 0.3]), seat: put?.seat, on: put?.on, face: put?.on !== undefined ? put.face : undefined }; } else if (seats.length && !strolls(q) && !q.act?.ahead && (dines || SITS.test(q.does))) { const [x, z, face] = seats.shift(); where[q.i] = { at: [x, z], face, table: true }; } else where[q.i] = { at: keep(free.shift() ?? [2.2 + 0.8 * chanceOf(q.i), 6.6]) };
        });
    }
    const sizeOf = (u) => { const kind = FOUR[ANIMALS[u.noun]]; return kind ? kind.long * 0.75 : 0.35; };
    /** Which way someone is turned: to what they are at, so that it is seen from the side, or to whom they look at. */
    const watched = (q) => { const other = mates(q).find((r) => r !== q) ?? crowd.find((r) => r !== q); return /\bwatch|\blook/.test(q.does) ? (q.i ? crowd[0] : other) : /\b(talk|chat|speak|wav|listen)/.test(q.does) ? other : null; };
    /** The grown one that young animals belong to: its unit, or null. */
    const motherOf = (u) => (SMALL[u.noun] && u.noun !== 'pony' ? cast.find((v) => v.type === 'animal' && v !== u && !SMALL[v.noun] && ANIMALS[v.noun] === ANIMALS[u.noun]) ?? null : null);
    /** Several animals that whoever watches someone watches with them: their place, or null. */
    const herdBy = (q) => { const u = /\bwatch|\blook|\bkneel|\bcrouch/.test(q.does) ? cast.find((v) => v.type === 'animal' && v.n > 1 && v.by !== q.unit) : null; return u && !busy.has(u.id) ? unitAt(u.id).at : null; };
    const faceOf = (q) => {
        const spot = where[q.i], x = spot.at[0], seen = watched(q), herd = spot.turned === undefined && spot.face === undefined && !q.leans && seen ? herdBy(q) : null;
        // (Turned a little to them and the rest of the way to us: his eyes and his head do what is left.)
        if (herd) { spot.herd = herd; spot.turned ??= towards(spot.at, herd) * 0.7; }
        if (spot.turned === undefined) spot.turned = spot.face ?? (q.leans ? (x > 0 ? -0.35 : 0.35) : seen ? (standing(seen.group), towards(spot.at, where[seen.i].at)) : q.act?.climbs ? 2.5 * (x > 0 ? 1 : -1) : q.act?.under ? (x > 0 ? -0.95 : 0.95) : q.act?.ahead || q.act?.behind || q.act?.feeds || q.act?.beside ? (x > 0 ? -0.9 : 0.9) : /\brun/.test(q.does) ? (at.mirror ? -1 : 1) * (0.85 + 0.12 * (q.i % 3)) : strolls(q) ? (x > 0 ? -1.05 : 1.05) : x > 0 ? -0.45 : 0.5);
        return spot.turned;
    };
    const doer = (u) => (u.by !== null && cast[u.by].type === 'person' ? crowd.find((q) => q.unit === u.by) : null);
    /** Out of the way of everyone's feet and skirts: moved across until it is `room` metres from each. */
    const clearOf = ([x, z], room) => { for (const w of where) { const d = w ? [x - w.at[0], z - w.at[1]] : null; if (d && Math.hypot(...d) < room) x = w.at[0] + (d[0] < 0 ? -1 : 1) * Math.sqrt(room * room - d[1] * d[1]); } return [x, z]; };
    /** Round a mother's feet, before her and at her far side from whoever is nearest: the `k`th of her young. */
    const atFeet = ({ at: [x, z], room }, k) => { const near = where.filter(Boolean).sort((a, b) => Math.hypot(a.at[0] - x, a.at[1] - z) - Math.hypot(b.at[0] - x, b.at[1] - z))[0], side = near && near.at[0] > x ? -1 : 1, [a, b] = [[0.24, -0.5], [0.62, -0.26], [-0.16, -0.4], [0.8, 0.22], [0.46, -0.46], [1.05, -0.1]][k % 6]; return clearOf(keep([x + side * a * room, z + b * room]), 0.5); };
    /** An animal's place: at what someone does to it, or where it is said to be, or a spot of its own near the front. */
    function animalAt(u) {
        const it = animalPlace(u), brood = cast.some((v) => motherOf(v) === u);
        // (A mother stands a little back, for there to be ground before her for her young.)
        return brood && !it.ridden && !it.afloat && !it.set ? { ...it, at: [it.at[0], Math.max(it.at[1], nearest + 0.5)] } : it;
    }
    function animalPlace(u) {
        const mother = motherOf(u);
        if (mother && !busy.has(mother.id)) { const it = unitAt(mother.id); if (!it.ridden && !it.afloat) return { at: it.at, wide: 0.2, brood: { at: it.at, room: Math.max(1, (FOUR[ANIMALS[mother.noun]]?.long ?? 0) * 1.2) } }; }
        const wide = sizeOf(u) * (u.n > 1 ? 1.6 : 1), q = doer(u), rel = u.rels.length ? related(u, wide) : null, kind = ANIMALS[u.noun];
        if (rel) return { wide, ...rel, at: rel.afloat ? rel.at : keep(rel.at) };
        if (q) {
            unitAt(q.unit);
            const face = faceOf(q), act = q.act, spot = where[q.i].at;
            if (act?.under) return { at: spot, wide, face, ridden: q, set: `with ${q.called}` };
            if (act?.feeds) return { at: keep(from(spot, face, 0.75 + wide * 0.6)), wide, to: spot, doing: 'eat' };
            if (act?.beside) return { at: keep(from(spot, face, act === DOINGS.stroke ? 0.65 + wide * 0.2 : 0.25, act === DOINGS.stroke ? 0 : (spot[0] > 0 ? -1 : 1) * act.beside)), wide, face: act === DOINGS.stroke ? face - Math.sign(face) * 1.7 : face, doing: act === DOINGS.stroke ? 'stand' : 'walk' };
            if (act?.behind) return { at: keep(from(spot, face, -act.behind - wide * 0.4)), wide, face, doing: 'walk' };
            const chase = /\b(run|chas)/.test(q.does), go = chase ? 'run' : strolls(q) ? 'walk' : null;
            return { at: keep(u.along || go === 'walk' ? from(spot, face, 0.35, spot[0] > 0 ? -0.75 : 0.75) : from(spot, face, 0.95 + wide * 0.6)), wide, ...(go ? { face, doing: go } : { to: spot }) };
        }
        if (u.by !== null) { const other = unitAt(u.by); return { at: keep(from(other.at, other.face ?? 0.8, 0.8 + wide)), wide, face: other.face ?? 0.8, doing: 'run' }; }
        // Someone and an animal that are named in one breath are together.
        const mate = u.and && cast[u.id - 1]?.type === 'person' ? unitAt(u.id - 1) : null;
        if (mate) return { at: keep([mate.at[0] + (mate.at[0] > 0 ? -1 : 1) * (mate.wide / 2 + wide / 2 + 0.2), mate.at[1] - 0.15]), wide };
        if (['duck', 'goose'].includes(kind) && at.afloat && animalDoing(u.does, 'swim') === 'swim') return { at: open(), wide, doing: 'swim' };
        const spot = free.shift() ?? [chanceOf(u.id) * 3 - 1.5, 6.2];
        return { at: keep(crowd.length ? [spot[0], spot[1] - 0.5] : spot), wide };
    }
    function thingAt(u) {
        const own = object(u.noun), q = doer(u), act = q?.act, more = { wide: own.wide, seat: own.seat, surface: own.surface, own };
        if (q && act && !u.along && !u.rels.length) { unitAt(q.unit); return { ...more, ...worked(q, own), set: `with ${q.called}` }; }
        const rel = u.rels.length ? related(u, own.wide) : null;
        if (rel) return { ...more, ...rel, at: rel.on !== undefined || rel.afloat ? rel.at : keep(rel.at), up: rel.up ?? own.hangs ?? 0, ...(rel.set ? { at: rel.at } : {}) };
        if (own.up && at.table) return { ...more, at: [at.table.at[0] + 0.28, at.table.at[1] + 0.1], up: 0.755, set: 'table' };
        if (q) { unitAt(q.unit); return { ...more, at: keep(from(where[q.i].at, 0, 0.1, (where[q.i].at[0] > 0 ? -1 : 1) * (own.wide / 2 + 0.45))) }; }
        return { ...more, at: keep(free.shift() ?? [chanceOf(u.id) * 3 - 1.5, 6.4]), up: own.hangs ?? 0 };
    }
    /** Where the thing is that someone works at, by the numbers of the verb. */
    function worked(q, own) {
        const { act } = q, face = faceOf(q), spot = where[q.i].at, back = wrap(face + Math.PI);
        if (act.under) return { at: spot, face, under: q };
        if (act.climbs) return { at: from(spot, face, 0.42), face: back };
        if (act.behind) return { at: from(spot, face, -act.behind), face };
        if (act.beside) return { at: from(spot, face, 0.6, 0), face: back };
        // (What is pushed goes the same way; what is worked at has its front to whoever works.)
        return { at: from(spot, face, (act.ahead ?? 0.8) + (act.needs ? 0 : Math.max(0, own.wide - 0.9) * 0.5)), face: act.needs ? back : face, up: act.high ?? 0 };
    }

    for (const q of crowd) standing(q.group);

    // ── the people ──
    crowd.forEach((q, i) => {
        // (Whoever has a name is as they always are: only the sky and the hour change how they look.)
        const me = CHARACTERS.get(q.name) ?? {}, base = KINDS[q.noun], old = /\bold\b/.test(q.like), man = MEN.includes(q.noun) || (['friend', 'neighbour'].includes(q.noun) && i % 2 === 1), child = base.age < 14, age = me.age ? me.age : old ? Math.max(76, base.age) : /\byoung\b/.test(q.like) && !child ? 22 : base.age + (child ? (i * 2) % 5 - 1 : 0), grey = age > 68;
        const spot = where[i], x = spot.at[0], one = ['friend', 'neighbour'].includes(q.noun) && !man, thing = /\b(net|sail|shirt|cloth|dress|jumper)s?\b/.exec(q.does)?.[1], { act } = q, face = faceOf(q), set = spot.table ? 'table' : spot.set ?? (spot.on !== undefined ? `on ${spot.on}` : `with ${q.called}`);
        const herd = herdBy(q), dines = spot.table && !spot.pair, say = dines ? q.said.replace(/\bsit(s|ting)?\b/g, ' ').replace('standing', 'standing sitting') : q.said, looksAt = watched(q);
        const posture = dines ? postureOf(say) : q.posture, moved = /\b(sad|unhappy|lonely|angry|angrily|cross with|tired|weary|sleepy|cold|shivering|surprised|startled|shy|cry|cries|crying|a?sleep|sleeps|sleeping)\b/.test(q.said), main = CLOTH[(seed + i * 3) % CLOTH.length], wear = me.wear ? ((cold || wet) && me.out) || me.wear : cold ? ['coat', 'trousers', i % 2 ? 'scarf' : 'woolly hat', ...(i % 2 ? ['woolly hat'] : ['scarf'])] : wet ? ['coat', 'trousers', ...(man ? ['cap'] : ['scarf'])] : old && man ? ['jacket', 'trousers', 'cap'] : one ? ['jumper', 'skirt'] : (old || base.age > 68) && !man ? base.wear.map((w) => (w === 'skirt' ? { kind: 'skirt', long: 0.85 } : w)) : base.wear;
        const hair = cold ? (man ? 'short' : 'bob') : old && man ? 'receding' : one ? 'bob' : base.hair;
        // A bag or a basket is in the hand that is nearer to us. Of several who run, no two are at the same point of a stride, and one looks back.
        const { holds, right } = posture.pose, pose = {}, runs = /\brun/.test(q.does), nth = mates(q).indexOf(q);
        if (holds.right && right === 'carry' && face < -0.3) Object.assign(pose, { holds: { left: holds.right, right: undefined }, left: 'carry', right: 'side' });
        // In the rain whoever has a hand free has an umbrella in it; two who go hand in hand have one between them.
        if (wet && !(spot.walk === 1 && nth === 1) && !Object.keys(holds).length && !runs && !spot.pair && !act && !posture.pose.seat && posture.pose.right === 'side') Object.assign(pose, { holds: { right: 'umbrella' }, right: 'umbrella' });
        // A child's face says at once how it is: it wonders at what it watches, hears, looks for or finds, and is glad of the rest, unless a word says how it feels.
        if (age < 14 && !moved) { const { smile, lift, speak } = posture.pose; Object.assign(pose, /\b(watch|look|listen|wait|find|found|point|call|search|see|stare)/.test(q.said) ? { smile: Math.min(smile, 0.15), lift: Math.max(lift, 0.65), speak: Math.max(speak, 0.25) } : { smile: Math.max(smile, 0.5), lift: Math.max(lift, 0.2) }); }
        if (runs) Object.assign(pose, { lead: nth % 2 ? -1 : 1, stride: [2.6, 1.7, 2.9, 2.1][nth % 4], kick: [0.8, 1.25, 0.45, 1][nth % 4], lean: [0.22, 0.12, 0.3, 0.18][nth % 4], ...(nth === 1 ? { left: 'wave', tilt: 0.1 } : {}) });
        else if (strolls(q)) pose.lead = nth % 2 ? -1 : 1;
        // Astride or in something, as high as it is; on a bench or a rock, seated on that.
        let up = act?.up ?? (act?.climbs ? 0.85 : 0);
        if (act?.under) {
            const u = cast.find((v) => v.by === q.unit && v.type !== 'person'), kind = u?.type === 'animal' ? ANIMALS[u.noun] : null, what = u?.type === 'thing' ? object(u.noun) : kind ? null : act.needs === 'horse' ? null : object(act.needs), high = kind || !what ? FOUR[kind ?? 'horse']?.high ?? 1.5 : what.seat ?? 0.45;
            up = Math.max(0, high - posture.pose.seat);
            if (posture.pose.astride) pose.astride = kind || !what ? (FOUR[kind ?? 'horse']?.thick ?? 0.29) * 1.02 : 0.07;
        } else if (spot.on !== undefined && spot.seat) Object.assign(pose, { seat: spot.seat, ...(posture.pose.right === 'side' ? { right: 'lap', left: 'lap' } : {}), weight: 0 });
        else if (spot.seat && !posture.pose.seat && !posture.pose.stride) Object.assign(pose, { seat: spot.seat, ...(posture.pose.right === 'side' ? { right: 'lap', left: 'lap' } : {}), weight: 0 });
        const sits = pose.seat ?? posture.pose.seat;
        list.push({ called: q.called, age, at: spot.at, face, set, say, wear, pose, up, ...(runs && nth === 1 ? { look: [-1.15 * Math.sign(face), 0] } : {}), feet: cold ? 'boot' : 'shoe', stout: me.stout ?? (/\bstout\b/.test(q.like) ? 1.15 : 1), head: { hair, ...(base.beard ? { beard: base.beard } : {}), part: i % 2 ? -0.4 : 0.4, nose: 0.96 + 0.1 * chanceOf(i + seed), jaw: man && !child ? 1.05 : 0.97, neck: man && !child ? 1.12 : 1, ...me.head }, ...(looksAt && !spot.pair ? { looks: spot.herd ? [spot.herd[0], 0.5, spot.herd[1]] : looksAt.called } : !looksAt && herd ? { looks: [herd[0], 0.2, herd[1]] } : {}) });
        looks[q.called] = { ...HELD, skin: SKIN[(seed + i * 2) % SKIN.length], hair: grey ? '#c6c1b6' : HAIR[(seed + i * 3) % HAIR.length], shoe: '#33282a', apron: '#e2d9c4' };
        wear.forEach((w, k) => { const n = wordOf(w); looks[q.called][n] = k === 0 ? main : n === 'apron' ? '#e2d9c4' : ONHEAD[n] && !cold ? ONHEAD[n][(seed + i) % ONHEAD[n].length] : n === 'trousers' || n === 'skirt' || n === 'shorts' ? LOW[(seed + i) % LOW.length] : n === 'scarf' ? CLOTH[(seed + i * 3 + 5) % CLOTH.length] : CLOTH[(seed + i * 3 + 3) % CLOTH.length]; });
        Object.assign(looks[q.called], me.colours);
        q.main = wordOf(wear[0]);
        const add = (called, make, more, at2 = spot.at, own = set, turn = face, rise = 0) => { list.push({ called, thing: make, at: at2, face: turn, set: own, up: rise }); looks[called] = more; };
        if (sits && !act?.under && !(spot.on !== undefined && spot.seat)) { const s = spot.pair === 'board' && !at.table ? { make: object('chair').thing, looks: THINGS.chair.looks } : at.seat(); add(`seat${i + 1}`, s.make, s.looks); }
        // What the verb wants and the sentence does not name.
        if (act?.needs && !cast.some((u) => u.by === q.unit && u.type !== 'person' && !u.along)) {
            if (act.needs === 'horse') { const it = creature('horse', { doing: 'walk', seed: seed + i }); add(`horse${i + 1}`, it.thing, it.looks); beasts.push({ called: `horse${i + 1}`, main: 'coat', at: spot.at }); } else { const it = object(act.needs), w = worked(q, it); add(`${act.needs}${i + 1}`, it.thing, it.looks, w.at, set, w.face, w.up ?? 0); }
        }
        if (/\b(mend|sew|knit)/.test(q.does)) {
            // (A net is a solid of its own, at the same distance: whoever sits under it is painted whole, and seen through it. It goes off to the side where nobody is.)
            const net = thing === 'net', work = `work${i + 1}`;
            add(work, mending({ name: 'net', side: x > 0 ? 1 : -1, trails: net }), { net: net ? '#c4bd9e' : CLOTH[(seed + 4) % CLOTH.length] }, spot.at, net ? work : set);
            if (net) marks.push([work, q.called]);
        }
        if (q.leans) add(`gate${i + 1}`, gate(), { gate: '#8a7a64' }, [x + Math.sin(face) * 0.5, spot.at[1] - Math.cos(face) * 0.5]);
        // Two who do one thing: a board on a table between them, or hand in hand; and a grown person and a child who walk together hold hands.
        const [a, b] = mates(q);
        if (q !== a || !b || mates(q).length !== 2) return;
        if (spot.pair === 'board') { const board = object('chessboard'), [u, v] = spot.table ? at.table.at : spot.middle; if (!spot.table) add(`table${i + 1}`, table({ wide: 0.62, deep: 0.62 }), THINGS.table.looks, [u, v], set, 0); add(`board${i + 1}`, board.thing, board.looks, [u, v], set, 1.57, 0.75); }
        if (spot.pair === 'shake') hands.push([a.called, 'right', b.called, 'right', 1.02]);
        if (spot.pair === 'dance') hands.push([a.called, 'left', b.called, 'right', 1.3], [a.called, 'right', b.called, 'left', 1.15]);
        if (where[b.i].walk === 1 && (KINDS[a.noun].age < 14) !== (KINDS[b.noun].age < 14)) hands.push([a.called, 'left', b.called, 'right']);
    });

    // ── the animals and the things ──
    // (First where everything is that says where: only then is it known which trees and benches are the place's own.)
    for (const u of cast) if (u.type === 'animal' || u.rels.length) unitAt(u.id);
    for (const u of cast) {
        if (u.type === 'person' || u.there) continue;
        const by = doer(u), held = by && u.type === 'thing' ? Object.values(by.posture.pose.holds) : [];
        // (What the verb has put in the hands already is not there twice.)
        if (u.type === 'thing' && held.includes(u.noun)) continue;
        const spot = unitAt(u.id), colour = COLOURS[u.looks.split(' ').find((w) => COLOURS[w])], wide = spot.wide / (u.n > 1 && u.type === 'animal' ? 1.6 : 1);
        if (by &&/\b(carr|hold)/.test(by.does) && !by.act) unread.add(`carrying a ${u.word}`);
        for (let k = 0; k < u.n; k++) {
            // Several are in a loose bunch: never a row, nor evenly apart.
            const off = u.n > 1 ? [(k - (u.n - 1) / 2) * wide * 1.35 + (chanceOf(k + u.id * 7) - 0.5) * wide * 0.7, (chanceOf(k * 3 + u.id) - 0.35) * (0.5 + wide)] : [0, 0], loose = [spot.at[0] + off[0], spot.at[1] + off[1]], place = spot.brood ? atFeet(spot.brood, k) : u.n < 2 ? spot.at : u.type === 'animal' && !spot.afloat ? clearOf(keep(loose), 0.45) : keep(loose), called = u.name ?? `${u.noun}${u.id}${u.n > 1 ? 'abcdefgh'[k] : 'x'}`;
            if (u.type === 'animal') {
                const { coat, scarf, scale, seed: always } = CHARACTERS.get(u.name) ?? {}, own = animalDoing(u.does, spot.doing ?? (spot.afloat ? 'swim' : 'stand')), doing = u.n > 2 && own === 'eat' && k % 3 === 2 ? 'walk' : own, it = creature(u.noun, { doing, seed: always ?? (u.name ? 1 : seed + u.id * 5 + k), coat: colour ?? coat, scarf, scale }), low = ['sleep', 'lie'].includes(doing);
                const face = spot.brood ? [0.9, -0.7, 1.4, -1.2][k % 4] : spot.face ?? (spot.to ? towards(place, spot.to) / 0.7 + (k % 2 ? 0.5 : -0.4) : (place[0] > 0 ? -1 : 1) * (low ? 1.15 : 0.8) + (u.n > 1 ? (chanceOf(k + 11) - 0.5) * 2.4 : 0));
                list.push({ called, thing: it.thing, at: place, face, up: doing === 'fly' ? 2.1 + 0.5 * chanceOf(k) : spot.up ?? 0, set: spot.set ?? (spot.on !== undefined ? `on ${spot.on}` : called) });
                looks[called] = it.looks;
                beasts.push({ called, main: 'coat', noun: u.noun, name: u.name, does: doing, at: place });
            } else {
                const { own } = spot, at2 = u.n > 1 ? keep([spot.at[0] + (k - (u.n - 1) / 2) * own.wide * 1.15, spot.at[1] + (k % 2) * own.wide * 0.4]) : spot.at;
                list.push({ called, thing: own.thing, at: at2, face: spot.face, up: spot.up ?? 0, set: spot.set ?? `on ${spot.on ?? u.id}` });
                looks[called] = colour ? { ...own.looks, [Object.keys(own.looks)[0]]: colour } : own.looks;
            }
        }
        if (u.type === 'animal') for (const w of animalUnread(u.does)) unread.add(w);
        else for (const w of u.does.split(' ')) if (w && !/^(stand|l(ie|ying)|lean|hang|is|are|full|empty|on|in|at|by|with|and|the|a|an|of)/.test(w)) unread.add(w);
    }
    // At a board the cups are cleared away.
    const boards = where.some((w) => w?.table && w.pair);
    // (Nor is a thing of the place's own there, out of doors, where the edge of the page would cut it and nobody is by it.)
    const cutOff = ({ thing, at: [x, z] }) => { if (at.indoors || where.some((w) => w && Math.hypot(w.at[0] - x, w.at[1] - z) < 1.2)) return false; const m = cam.size(z), u = cam.at([x, 0, z])[0], half = m * Math.max(...thing.parts.flatMap((q) => q.at.map((v) => Math.hypot(v[0], v[2]) + (v[3] ?? 0) + (q.r ? Math.max(...q.r) : 0)))); return u - half < 0 || u + half > at.page[0]; };
    for (const { looks: own, ...thing } of at.things) if (!(boards && /^(cup|plate)/.test(thing.called)) && !cutOff(thing)) { list.push(thing); looks[thing.called] = own; }
    const people = crowd.map((q, i) => ({ ...q, coming: strolls(q) && Math.abs(where[i].turned) < 0.5, stands: !where[i].table && !q.act?.under })), first = people[0] ?? beasts[0];
    return { list, looks, hands, unread: [...unread], marks, crowd: people, beasts, lead: first };
}
