// acts.js — what can be done to the valley at a touch: each act is plain data,
// { do: 'remove', ids: ['cart'] }, whoever it comes from, a visitor who has a
// thing in hand (select.js), a button on a panel that the keeper made, or the
// keeper's own tools (server/tools.js). None of it is thought about by anyone:
// it is done, and can be undone.
import { KINDS, moduleOf, over, roomOf } from "/app/make/kinds.js";
import { scaled } from "/app/make/props.js";
import { broadOf, createLand } from "/app/world/land.js";
import { BUTTS, isRange } from "/app/world/range.js";
import { given, wrongWithDoes } from "/app/world/roles.js";
import { SPELLS, isColor } from "/app/world/spells.js";

const number = (least, most) => (v) => (Number.isFinite(v) && v >= least && v <= most ? null : `a number from ${least} to ${most}`);
const word = (v) => (typeof v === 'string' && v.length > 0 && v.length < 80 ? null : 'a word');
const group = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? null : 'an object');
const words = (v) => (Array.isArray(v) && v.length && v.length < 200 && v.every((w) => !word(w)) ? null : 'a list of ids');
const oneOf = (...all) => (v) => (all.includes(v) ? null : `one of ${all.join(', ')}`);
const X = number(-560, 560), TURN = number(-100, 100);

/**
 * The acts: what each does, for the keeper, what it takes, and what it cannot do without.
 * Of those that a page sees to itself (select.js), `here` is true.
 */
export const ACTS = {
    remove: { says: "take things away: id, or ids: [...]", has: { id: word, ids: words } },
    put: { says: 'put a thing of a kind, or change the one that has that id', has: { id: word, kind: word, name: word, options: group, does: group, x: X, z: X, yaw: TURN } },
    move: { says: 'move a thing', needs: ['id', 'x', 'z'], has: { id: word, x: X, z: X, yaw: TURN } },
    load: { says: 'set a thing on another, at [x, y, z] as that has it, to go where it goes', needs: ['id', 'on', 'at'], has: { id: word, on: word, at: (v) => (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) ? null : '[x, y, z]'), yaw: TURN } },
    turn: { says: 'turn a thing by so many radians', needs: ['id', 'by'], has: { id: word, by: TURN } },
    size: { says: 'make a ready-made thing by times as large', needs: ['id', 'by'], has: { id: word, by: number(0.1, 10) } },
    copy: { says: 'put another like it there', needs: ['id', 'x', 'z'], has: { id: word, x: X, z: X, yaw: TURN } },
    time: { says: 'let it be hour (its next coming), or hours go by', has: { hour: number(0, 24), hours: number(0, 1440) } },
    weather: { says: "fall: 'snow', 'rain', 'clear' or 'natural'", needs: ['fall'], has: { fall: oneOf('snow', 'rain', 'clear', 'natural'), hours: number(0.1, 240) } },
    stream: { says: 'have the stream width m wide (z and along: only so far each way of z), or moved by m to the east there', has: { width: number(1, 18), by: number(-12, 12), z: number(-400, 400), along: number(8, 4000) } },
    hill: { says: 'raise the land at x, z to a hill or a mountain high m, reaching wide m; high 0 takes away the one that is there', needs: ['x', 'z', 'high'], has: { x: X, z: X, high: number(0, 150), wide: number(4, 300) } },
    place: { says: 'put what is in the satchel as item in the valley', needs: ['item'], has: { item: word, x: X, z: X, yaw: TURN } },
    keep: { says: 'put the thing id of the chamber in the satchel, once it has passed its trial', needs: ['id'], has: { id: word } },
    fetch: { says: 'bring the thing id of the valley to the chamber, to be changed there', needs: ['id'], has: { id: word } },
    renew: { says: 'in the chamber: change all that stand in the valley of the thing id to what it is now; in the valley: change the thing id to what it is in the satchel', needs: ['id'], has: { id: word } },
    butts: { says: 'in the chamber: set up a row of things to cast at, or take it away if it is there', has: {} },
    discard: { says: 'take item out of the satchel', needs: ['item'], has: { item: word } },
    cast: { says: `cast spell there, or at the thing on: ${Object.keys(SPELLS).join(', ')}`, needs: ['spell'], has: { spell: oneOf(...Object.keys(SPELLS)), on: word, x: X, z: X, color: (v) => (isColor(v) ? null : '[r, g, b], each 0 to 1'), size: number(0.1, 12), power: number(0.1, 4), lasts: number(0.3, 600) } },
    ready: { here: true, says: "have the visitor's key F cast spell", needs: ['spell'], has: { spell: oneOf(...Object.keys(SPELLS)) } },
    undo: { says: 'undo the last change', has: {} },
    redo: { says: 'do it again', has: {} },
    select: { here: true, says: 'have the visitor take the thing id in hand', needs: ['id'], has: { id: word } },
    room: { here: true, says: "have the visitor go to: 'chamber' or 'valley'", needs: ['to'], has: { to: oneOf('chamber', 'valley') } },
    player: { here: true, says: 'have the visitor be (as) or be on (on) a thing', has: { as: (v) => (v === null ? null : word(v)), on: (v) => (v === null ? null : word(v)) } },
};
/** The ids of those of the valley's `things` that are of `item` in the satchel, or are what it was brought to the chamber `from`. */
export const copiesOf = (things, item, from = null) => Object.keys(things).filter((id) => (things[id].item ?? null) === item || (id === from && !things[id].item));
/** What a place may be left to: the visitor touches it when the act is done. */
export const PICK = 'pick';
/** What stands in an act of a slider for where it is put. */
export const VALUE = '$';

/** What is wrong with the act `a`, in words, or null. Its place may be left to be picked, if `pick`, and any number to a slider, if `slides`. */
export function wrongWithAct(a, { pick = false, slides = false } = {}) {
    if (!a || typeof a !== 'object' || Array.isArray(a)) return `an act is { do: ${Object.keys(ACTS).join(' | ')}, ... }`;
    const act = ACTS[a.do];
    if (!act) return `there is no act ${a.do}; there are ${Object.keys(ACTS).join(', ')}`;
    for (const [k, v] of Object.entries(a)) {
        if (k === 'do' || v === undefined) continue;
        if (k === 'at' && pick && v === PICK && act.has.x) continue;
        if (!act.has[k]) return `${a.do} takes no ${k}; it takes ${Object.keys(act.has).join(', ')}${pick && act.has.x ? ", or at: 'pick', for the visitor to touch the place" : ''}`;
        if (slides && v === VALUE) continue;
        const want = act.has[k](v);
        if (want) return `${a.do}'s ${k} must be ${want}`;
    }
    for (const k of act.needs ?? []) if (a[k] === undefined && !(pick && a.at === PICK && (k === 'x' || k === 'z'))) return `${a.do}: say ${k}`;
    if (a.do === 'remove' && !a.id && !a.ids) return 'remove: say id or ids';
    if (a.do === 'put' && !a.id && !a.kind) return 'put: say the kind of what is to be there, or the id of what is to be otherwise';
    if (a.kind !== undefined && !KINDS[a.kind]) return `there is no kind ${a.kind}; there are ${Object.keys(KINDS).join(', ')}`;
    if (a.do === 'cast' && !a.on && (a.x === undefined || a.z === undefined) && !(pick && a.at === PICK)) return 'cast: say where, x and z, or the thing on';
    if (a.do === 'time' && a.hour === undefined && a.hours === undefined) return 'time: say hour or hours';
    if (a.do === 'stream' && a.width === undefined && a.by === undefined) return 'stream: say width or by';
    return null;
}

const round2 = (v) => Math.round(v * 100) / 100;

/** The place in the stream's middle that is nearest to (x, z), and the yaw of what lies across it there: { x, z, yaw }. */
export function streamAt(land, x, z) {
    const bend = (land.middle(z + 1) - land.middle(z - 1)) / 2;
    let z0 = z;
    for (let i = 0; i < 4; i++) z0 += ((x - land.middle(z0)) * bend + (z - z0)) / (1 + bend * bend);
    return { x: land.middle(z0), z: z0, yaw: Math.atan(bend) };
}

/**
 * The yaw, of one at (x, z) that reaches `long` m, with which it goes down the hill the farthest and ends on dry land, by none
 * of `others` ([{ x, z }]); or null on the level. `than`: a yaw that will do if it goes down at least half as far.
 */
export function downFrom(land, x, z, long, than = null, others = []) {
    const by = (yaw) => others.some((o) => { const t = ((o.x - x) * Math.sin(yaw) + (o.z - z) * Math.cos(yaw)) / long; return t > 0.15 && t < 1.15 && Math.hypot(x + t * long * Math.sin(yaw) - o.x, z + t * long * Math.cos(yaw) - o.z) < 4; });
    const down = (yaw) => { const end = land.landAt(x + long * Math.sin(yaw), z + long * Math.cos(yaw)); return end < 0.1 || by(yaw) ? -1 : land.landAt(x, z) - end; };
    const best = Array.from({ length: 36 }, (_, i) => i * Math.PI / 18 - Math.PI).reduce((a, b) => (down(b) > down(a) ? b : a));
    return down(best) < 0.03 * long ? than : than !== null && down(than) > 0.5 * down(best) ? than : best;
}

/** Where a new thing of `kind`, or of none and wanting `room` m, goes that nobody said a place for: what it is drawn by, what `visitor` points at, or before them, no nearer than it has room. */
export function placeFor(host, land, visitor, kind, does = {}, room = roomOf(kind)) {
    const by = does.pulled && host.world.things[does.pulled.by], v = visitor;
    if (by) return { x: by.x - 3 * Math.sin(by.yaw), z: by.z - 3 * Math.cos(by.yaw), yaw: by.yaw };
    const [x, z] = v?.at ?? [0, 20], dx = Math.sin(v?.yaw ?? 0), dz = -Math.cos(v?.yaw ?? 0), g = v?.gaze;
    let far = g ? Math.hypot(g[0] - x, g[2] - z) : 0, at = far > 1 && far < 120 ? [(g[0] - x) / far, (g[2] - z) / far] : [dx, dz];
    far = Math.max(room, far > 1 && far < 120 ? far : 8);
    let [px, pz] = [x + far * at[0], z + far * at[1]];
    for (let k = 1; k < 8 && Object.values(host.world.things).some((t) => Math.hypot(t.x - px, t.z - pz) < 0.5 * room); k++) { const off = room * 0.6 * Math.ceil(k / 2) * (k % 2 ? 1 : -1); [px, pz] = [x + far * at[0] - off * at[1], z + far * at[1] + off * at[0]]; }
    if (KINDS[kind]?.wet) return streamAt(land, px, pz);
    if (KINDS[kind]?.down) return { x: px, z: pz, yaw: downFrom(land, px, pz, KINDS[kind].down, null, Object.values(host.world.things)) ?? Math.atan2(x - px, z - pz) };
    return { x: px, z: pz, yaw: Math.atan2(x - px, z - pz) + (['beast', 'cart', 'car'].includes(KINDS[kind]?.make) ? 1.1 : 0) };
}

/** Let time go by in the world of `host` to `hour`, its next coming, or by `hours`; resolves when it has. */
export async function passTo(host, { hour, hours }) {
    const now = host.world.time / 3600, by = hour !== undefined ? (((hour - now) % 24) + 24) % 24 : Math.min(24 * 60, Math.max(0, hours ?? 1)), to = host.world.time + by * 3600;
    // (The weather that was asked for lasts till then, and as long after as it was to.)
    const { asked } = host.world.sky;
    if (asked && asked.until > host.world.time) await host.weather(asked.fall, asked.until - host.world.time + by * 3600);
    host.skip(by * 3600);
    for (let i = 0; i < 100 && host.world.time < to - 1; i++) await new Promise((yes) => setTimeout(yes, 50));
}

/** An id for another thing that is called as `stem` is. */
export function freeId(host, stem) { const word1 = stem.replace(/\W+/g, '-').replace(/\d+$/, '') || 'thing'; let n = 1, id = word1; while (host.things[id] || host.rules.includes(id)) id = `${word1}${++n}`; return id; }

/** The course of `host`'s stream as `a` (ACTS.stream, ACTS.hill) has it changed, and that in words: { course, says }. */
export function courseWith(course, a) {
    if (a.do === 'hill') {
        const near = course.findLastIndex((m) => m.high !== undefined && Math.hypot(m.x - a.x, m.z - a.z) < 0.6 * m.wide), was = course[near];
        if (!a.high) { if (near < 0) throw new Error('there is no hill there that was raised'); return { course: course.filter((_, i) => i !== near), says: 'the hill was taken away' }; }
        // (One on the same middle takes its place.)
        const rest = was && Math.hypot(was.x - a.x, was.z - a.z) < 6 ? course.filter((_, i) => i !== near) : course;
        return { course: [...rest, { x: round2(a.x), z: round2(a.z), wide: round2(a.wide ?? Math.max(12, 1.5 * a.high)), high: round2(a.high) }], says: a.high > 25 ? 'a mountain was raised' : 'a hill was raised' };
    }
    const whole = a.z === undefined, z = round2(a.z ?? 0);
    let next = course;
    if (a.by) next = [...next, { z, wide: round2(Math.max(a.along ?? 40, 1.9 * Math.abs(a.by), 8)), by: round2(a.by) }];
    if (a.width !== undefined) {
        // (Said of it all, it is so broad all along, whatever was said of any place before.)
        const rest = next.map((m) => (m.broad && (whole || Math.abs(m.z - z) < 4) ? { ...m, broad: 0 } : m)).filter((m) => m.high !== undefined || m.by || m.broad), broad = round2((a.width - 3) / 2 - (whole ? 0 : broadOf(rest, z)));
        next = broad ? [...rest, { z, wide: whole ? 2000 : Math.max(8, a.along ?? 40), by: 0, broad }] : rest;
    }
    return { course: next, says: a.width !== undefined ? `the stream was made ${a.width} m wide${whole ? '' : ' there'}` : 'the stream was moved' };
}

/**
 * The acts over the world of `host` (world/host.js): act(a, visitor) does `a`, as one who is at `visitor`
 * ({ at, yaw, gaze }) asks it, and resolves to { says, ids }, in words and the ids of what is new or other;
 * null when there was nothing to do. It rejects with what is wrong, the world being as it was. `shop` (shop.js) is what
 * goes between this world and the other, if there is another.
 */
export function createActs(host, { shop = null } = {}) {
    const shopOf = (here, where) => { if (!shop) throw new Error('there is no chamber here'); if (here !== host) throw new Error(`that is done in the ${where}`); return shop; };
    let land = null, course = null;
    const landNow = () => { if (course !== host.course) land = createLand(course = host.course); return land; };
    const there = (id) => { const t = host.things[id]; if (!t) throw new Error(`there is no ${id} in the valley`); return t; };
    const change = async (what) => { const c = await host.change(what, { known: true }); return c && { says: c.says, ids: Object.keys(c.things ?? (c.thing ? { [c.thing]: 1 } : {})) }; };
    const DO = {
        remove({ id, ids = [id] }) {
            const all = [...new Set(ids)].filter((i) => host.things[i]);
            if (!all.length) throw new Error(`there is no ${ids[0]} in the valley`);
            return change({ things: Object.fromEntries(all.map((i) => [i, null])), says: all.length === 1 ? `${host.things[all[0]].name} was taken away` : `${all.length} things were taken away` });
        },
        put({ id, kind, name, options, does, x, z, yaw }, visitor) {
            const was = id ? host.things[id] : null, of = kind ?? was?.kind;
            if (!was && !kind) throw new Error(`there is no ${id} in the valley`);
            if (options && !of) throw new Error(`${was.name} was written by hand and has no measures to change`);
            const same = was && of === was.kind, all = same ? over(was.options ?? {}, options) : options ?? {}, doing = given(same ? was.does : KINDS[of].does, does), wrong = wrongWithDoes(doing, (other) => other !== id && Boolean(host.things[other]));
            if (wrong && does) throw new Error(wrong);
            const at = was ?? placeFor(host, landNow(), x === undefined || z === undefined ? visitor : { ...visitor, gaze: [x, 0, z] }, of, doing);
            let to = { x: x ?? at.x, z: z ?? at.z, yaw: yaw ?? at.yaw };
            if (!was && KINDS[of].wet) to = streamAt(landNow(), to.x, to.z);
            id ??= freeId(host, kind);
            return change({ thing: id, put: { name: name ?? (same ? was.name : KINDS[of].name), ...(of ? { text: moduleOf(of, all), kind: of, options: all } : {}), does: doing, x: round2(to.x), z: round2(to.z), yaw: round2(to.yaw) } });
        },
        // (What lay on another is taken off it.)
        move({ id, x, z, yaw }) { const t = there(id); return change({ thing: id, put: { x: round2(x), z: round2(z), yaw: round2(yaw ?? t.yaw), ...(t.does?.sits?.at ? { does: given(t.does, { sits: null }) } : {}) }, says: `${t.name} was moved` }); },
        load({ id, on, at, yaw = 0 }) {
            const t = there(id), to = there(on), its = host.world.things[on] ?? to;
            for (let o = on, n = 0; o && n < 20; o = host.things[o]?.does?.sits?.on, n++) if (o === id) throw new Error(`${to.name} is on ${t.name} itself`);
            return change({ thing: id, put: { x: round2(its.x), z: round2(its.z), does: given(t.does, { sits: { on, at: at.map(round2), yaw: round2(yaw) } }) }, says: `${t.name} was set on ${to.name}` });
        },
        turn({ id, by }) {
            const t = there(id), now = host.world.things[id];
            // (What has gone off since it was put is turned where it is.)
            return change({ thing: id, put: { x: round2(now?.x ?? t.x), z: round2(now?.z ?? t.z), yaw: round2((now?.yaw ?? t.yaw) + by) }, says: `${t.name} was turned` });
        },
        size({ id, by }, visitor) { const t = there(id); if (!t.kind) throw new Error(`${t.name} was written by hand and cannot be had larger or smaller so`); return DO.put({ id, options: scaled(t.kind, t.options, by) }, visitor); },
        copy({ id, x, z, yaw }) { const { name, text, kind, options, does, yaw: own } = there(id); return change({ thing: freeId(host, id), put: { name, text, kind, options, does, x: round2(x), z: round2(z), yaw: round2(yaw ?? own) } }); },
        async time({ hour, hours }) { await passTo(host, { hour, hours }); return { says: 'time went by', ids: [] }; },
        async weather({ fall, hours = 3 }) { await host.weather(fall === 'natural' ? null : fall, hours * 3600); return { says: 'the sky was told', ids: [] }; },
        stream: (a) => change(courseWith(host.course, a)),
        hill: (a) => change(courseWith(host.course, a)),
        async place({ item, x, z, yaw }, visitor) { const { id } = await shopOf(shop?.valley, 'valley').place(item, { x, z, yaw }, visitor); return { says: `${host.things[id].name} was put there`, ids: [id] }; },
        async keep({ id }) { const it = await shopOf(shop?.chamber, 'chamber').keep(id); return { says: `${it.name} passed its trial, and is in the satchel`, ids: [] }; },
        async fetch({ id }) { const { name } = there(id), got = await shopOf(shop?.valley, 'valley').fetch(id); return { says: `${name} is in the chamber`, ids: [], fetched: got.id }; },
        async renew({ id }) {
            const t = there(id), inside = shop?.chamber === host;
            if (!shop || (!inside && !t.item)) throw new Error(`${t.name} did not come out of the satchel`);
            const { name, ids, left } = await (inside ? shop.renew(id) : shop.renew(t.item, [id]));
            const says = `${name} was changed ${!inside ? 'to what it is in the satchel' : ids.length === 1 ? 'where it stands in the valley' : `in ${ids.length} places in the valley`}${left.length ? `, and ${left.length} stayed as ${left.length === 1 ? 'it was' : 'they were'}: ${left[0][1]}` : ''}`;
            return { says, ids: inside ? [] : ids };
        },
        butts() {
            if (!isRange(host.course)) throw new Error('that is done in the chamber');
            const ids = BUTTS.all.map((_, i) => `butt-${i + 1}`), stand = ids.filter((id) => host.things[id]);
            if (stand.length) return change({ things: Object.fromEntries(stand.map((id) => [id, null])), says: 'the things to cast at were taken away' });
            return change({ things: Object.fromEntries(BUTTS.all.map(([kind, z], i) => [ids[i], { name: KINDS[kind].name, text: moduleOf(kind, {}), kind, options: {}, does: KINDS[kind].does, x: BUTTS.x, z, yaw: round2(Math.PI / 2) }])), says: 'things to cast at were set up' });
        },
        async discard({ item }) { if (!shop) throw new Error('there is no satchel here'); return shop.discard(item); },
        async cast({ do: _, spell, on, x, z, ...how }, visitor) {
            if (on) there(on);
            const from = visitor?.at && SPELLS[spell].flies ? { from: [visitor.at[0], Math.max(0, landNow().landAt(...visitor.at)) + 1.4, visitor.at[1]] } : {};
            host.cast({ ...how, spell, ...from, to: on ?? { x, z } });
            return { says: `${spell} was cast`, ids: [], quiet: true };
        },
        async undo() { const c = await host.undo(); return c && { says: c.says, ids: [], undone: true }; },
        async redo() { const c = await host.redo(); return c && { says: c.says, ids: [], again: true }; },
    };
    return async (a, visitor = null) => {
        const wrong = wrongWithAct(a) ?? (ACTS[a.do].here ? `${a.do} is for the one who does it alone` : null);
        if (wrong) throw new Error(wrong);
        return DO[a.do](a, visitor);
    };
}
