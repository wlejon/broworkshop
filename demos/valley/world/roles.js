// roles.js — what a thing can be given to do, or to be for others, in a word:
// `does`, { role: options }, kept with the thing. The world sees to it, after
// the thing's own step() if it has one, so that nothing of it need be written
// as code. Options left out are as they are here.
import { KINDS } from "/app/make/kinds.js";
import { wrongWithAct } from "/app/world/acts.js";
import { DRAUGHTS } from "/app/world/draughts.js";
import { NOISES, SPELLS, isColor } from "/app/world/spells.js";
import { nearestOn, putOn } from "/app/world/track.js";
import { rolls, wheelsOf } from "/app/world/wheels.js";

const bent = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const number = (least, most) => (v) => (Number.isFinite(v) && v >= least && v <= most ? null : `a number from ${least} to ${most}`);
const word = (v) => (typeof v === 'string' && v.length > 0 && v.length < 80 ? null : 'a word');
const oneOf = (...all) => (v) => (all.includes(v) ? null : `one of ${all.join(', ')}`);
const place = (v) => (Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) ? null : 'a place [x, z]');

/** What can play (sounds/tunes.js). */
export const PLAYED = ['organ', 'band', 'piano', 'musicbox', 'lute', 'fiddle', 'drum'];
/** How one goes who is driven. */
export const WAYS = ['walk', 'fly', 'roll', 'sail', 'work'];
/** What a panel of the valley's own can show. */
export const SHOWS = ['map', 'compass', 'clock', 'weather', 'deer', 'things', 'tale', 'daytime', 'skies', 'water', 'build', 'select'];
/** The ones `what` names: one word, several ('clock, compass') or a list. */
const shownBy = (what) => String(what).toLowerCase().split(/[^a-z]+/).filter((w) => w && w !== 'and');
const showable = (what) => { const all = shownBy(what); return all.length && all.every((w) => SHOWS.includes(w)) ? null : `one of ${SHOWS.join(', ')}`; };

/** The roles: what each is, for the keeper; its options, each with its check; and whether the thing goes about by it. */
export const ROLES = {
    grazes: { says: 'goes about where it was put, and eats', goes: true, has: { range: number(1, 200), speed: number(0.1, 10) } },
    wanders: { says: 'walks about, and stops now and then', goes: true, has: { range: number(1, 300), speed: number(0.1, 10) } },
    follows: { says: "goes after who: 'visitor', or a thing's id", goes: true, has: { who: word, near: number(0.5, 50), speed: number(0.1, 20) } },
    patrols: { says: 'walks from one place to the next, round and round', goes: true, has: { way: (v) => (Array.isArray(v) && v.length > 1 && v.length < 40 && v.every((p) => !place(p)) ? null : 'a list of places [[x, z], ...]'), speed: number(0.1, 20) } },
    circles: { says: 'flies round over where it was put', goes: true, has: { wide: number(3, 200), up: number(1, 150), speed: number(1, 40) } },
    pulled: { says: 'is drawn along behind by, the id of what it is hitched to', goes: true, has: { by: word, back: number(0, 10), shaft: number(0.2, 20) } },
    runs: { says: 'a train: goes along the rails on, the id of a thing made with kit.rails, at speed; round and round, or to their end and back, where it waits s', goes: true, has: { on: word, speed: number(0.3, 20), waits: number(0, 600) } },
    sits: { says: "is on a place of on, another thing's id, and goes where it goes", goes: true, has: { on: word, place: word, at: (v) => (Array.isArray(v) && v.length === 3 && v.every((c) => Number.isFinite(c) && Math.abs(c) < 100) ? null : '[x, y, z] on it'), yaw: number(-100, 100) } },
    opens: { says: 'its doors, gates and lid open for whoever comes near', has: { near: number(0.5, 20) } },
    turns: { says: "its part goes round by itself, rate times a minute (below 0 the other way), about 'y' (or x, z); with wind, as the wind blows: sails, a mill wheel, a carousel", has: { part: word, rate: number(-200, 200), about: oneOf('x', 'y', 'z'), wind: (v) => (typeof v === 'boolean' ? null : 'true or false') } },
    sways: { says: "its part (and 'part 2'...) goes to and fro by itself, far radians to each side (a swing 0.6, a pendulum 0.1 to 0.4), about 'x' (or y, z), as fast as what hangs so long does, or rate times a minute; with ridden, only once somebody sits on it; with near, only while the visitor is so near, m: a swing, a pendulum, a cradle, an arm that waves", has: { near: number(1, 100), part: word, far: number(0.01, 3), rate: number(0.5, 200), about: oneOf('x', 'y', 'z'), ridden: (v) => (typeof v === 'boolean' ? null : 'true or false') } },
    tells: { says: "a clock: its parts 'hour' and 'minute', made pointing up and facing +z, show the valley's hour; with strikes, it strikes it", has: { strikes: (v) => (typeof v === 'boolean' ? null : 'true or false') } },
    drives: { says: 'can be ridden or driven by the visitor (E gets on and off)', has: { how: oneOf(...WAYS), speed: number(0.1, 60), run: number(0.1, 80), seat: word } },
    seats: { says: 'the visitor can sit down on it, at the nearest of its places (kit.spot), with E: a bench, a swing, a carousel', has: {} },
    plays: { says: `music is heard from it: tune, one of ${PLAYED.join(', ')}; a music box, a jukebox, a fairground; near: only while someone is so near, m. Touched with E it stops and starts, and what turns on it; quiet: true, it waits for the first touch`, has: { quiet: (v) => (typeof v === 'boolean' ? null : 'true or false'), tune: oneOf(...PLAYED), loud: number(0.1, 3), near: number(1, 100) } },
    dances: { says: "dances where it stands, whatever it is, rate beats a minute (110); to: only while that thing, a jukebox, a lute player, is heard; near: only while someone is so near, m. With follows or patrols it dances whenever it has stopped", has: { rate: number(30, 240), to: word, near: number(1, 100) } },
    takes: { says: "a portal: who goes through it is at to, [x, z] or a thing's id; left out, at the nearest other portal, so that two are a pair", has: { to: (v) => (Array.isArray(v) ? place(v) : word(v)) } },
    bounces: { says: 'throws the visitor up who leaps on it, higher each time they hold Space, up to high m: a trampoline, a giant mushroom, a bouncy castle. Its top is flat and no higher than 0.5 m, or there is a step to it', has: { high: number(0.5, 60) } },
    carried: { says: 'can be taken up and carried by the visitor (E takes it up and puts it down)', has: {} },
    drunk: { says: `a potion: the visitor who carries it drinks of it with F, and gives, one of ${Object.keys(DRAUGHTS).join(', ')}, comes over them for lasts s`, has: { gives: oneOf(...Object.keys(DRAUGHTS)), lasts: number(3, 3600) } },
    casts: { says: `casts spell, one of ${Object.keys(SPELLS).join(', ')}: the visitor who carries it or is it, with F; or by itself every so many s, at to, 'visitor' or a thing's id, or with nothing said before it, if it is within near m; or with touched: true there on itself when the visitor touches it`, has: { touched: (v) => (typeof v === 'boolean' ? null : 'true or false'), spell: oneOf(...Object.keys(SPELLS)), every: number(0.2, 3600), to: word, near: number(1, 100), color: (v) => (isColor(v) ? null : '[r, g, b], each 0 to 1'), size: number(0.1, 12), power: number(0.1, 4), lasts: number(0.3, 600) } },
    answers: { says: `when a visitor touches it with E (at its place 'button', if it has one) or a spell strikes it: how 'falls' (its part goes over and stands up again), 'swings', 'spins', 'opens' (its lid or door, for a while), 'lights' (it flares and dims) or 'launches' (its part, a rocket with a fire blown down, flies off and comes back down); sound: what is heard then, one of ${Object.keys(NOISES).join(', ')}, or 'none'`, has: { how: oneOf('falls', 'swings', 'spins', 'opens', 'lights', 'launches'), part: word, sound: oneOf('none', ...Object.keys(NOISES)) } },
    shows: { says: `is a panel on the visitor's screen: what is ${SHOWS.join(', ')}, or several of these ('clock, compass'). With daytime they set the hour themselves, with skies the weather, with water the stream's width, with build they put things where they touch, with select they choose things and take them away`, has: { what: showable, of: word, title: word, side: oneOf('left', 'right') } },
};

/** What is wrong with `does`, in words, or null. `there(id)` is whether there is such a thing. */
export function wrongWithDoes(does, there = () => true) {
    if (does === null || typeof does !== 'object' || Array.isArray(does)) return 'does must be { role: { options } }';
    for (const [role, o] of Object.entries(does)) {
        const r = ROLES[role];
        if (!r) return `there is no role ${role}; there are ${Object.keys(ROLES).join(', ')}`;
        if (o === null || typeof o !== 'object' || Array.isArray(o)) return `${role} must have its options in an object, {} for the usual ones`;
        for (const [k, v] of Object.entries(o)) {
            if (!r.has[k]) return `${role} has no option ${k}; it has ${Object.keys(r.has).join(', ')}`;
            const want = r.has[k](v);
            if (want) return `${role}'s ${k} must be ${want}`;
        }
    }
    const moves = Object.keys(does).filter((role) => ROLES[role].goes);
    if (moves.length > 1) return `it cannot go about in two ways at once: ${moves.join(' and ')}`;
    for (const [role, key] of [['pulled', 'by'], ['sits', 'on'], ['runs', 'on']]) if (does[role] && (!does[role][key] || !there(does[role][key]))) return `${role}: say ${key}, the id of a thing that is there`;
    if (does.patrols && !does.patrols.way) return 'patrols: say its way, [[x, z], ...]';
    if (does.casts && !does.casts.spell) return `casts: say spell: ${Object.keys(SPELLS).join(', ')}`;
    if (does.drunk && !does.drunk.gives) return `drunk: say what it gives: ${Object.keys(DRAUGHTS).join(', ')}`;
    if (does.answers && !does.answers.how) return "answers: say how: falls, swings, spins, opens, lights or launches";
    if (does.shows && !does.shows.what) return `shows: say what: ${SHOWS.join(', ')}`;
    return null;
}

/** What does `was` and is given `more` besides: null takes a role away, and a new way to go about comes in place of the old. */
export function given(was, more) {
    const all = { ...was }, goes = Object.keys(more ?? {}).some((role) => more[role] && ROLES[role]?.goes);
    for (const role of Object.keys(all)) if (goes && ROLES[role]?.goes && !more[role]) delete all[role];
    for (const [role, o] of Object.entries(more ?? {})) if (o) all[role] = typeof o === 'object' && !Array.isArray(o) ? { ...all[role], ...o } : o; else delete all[role];
    return all;
}

/**
 * `me` is drawn along behind `by`: its shaft, `shaft` m before it, is fast to
 * `by` `back` m behind its middle. `ground(x, z)` is how high the ground is.
 */
export function trails(me, by, { back = 0.9, shaft = 2.2 }, ground) {
    const hx = by.x - back * Math.sin(by.yaw), hz = by.z - back * Math.cos(by.yaw), far = Math.hypot(hx - me.x, hz - me.z);
    // (Come upon from afar, it is put straight behind; and it never folds up against what draws it.)
    const toward = far > shaft + 3 || far < 1e-3 ? by.yaw : by.yaw + Math.max(-1.2, Math.min(1.2, bent(Math.atan2(hx - me.x, hz - me.z) - by.yaw)));
    const x = hx - shaft * Math.sin(toward), z = hz - shaft * Math.cos(toward), s = Math.sin(toward), c = Math.cos(toward), on = (x - me.x) * s + (z - me.z) * c;
    me.stride = (me.stride ?? 0) + (Math.abs(on) < 3 ? on : 0);
    Object.assign(me, { x, z, y: ground(x, z), yaw: toward, tilt: -Math.atan2(ground(x + 0.8 * s, z + 0.8 * c) - ground(x - 0.8 * s, z - 0.8 * c), 1.6) });
}

/** `me` is `s` m along the rails `track`, which are the thing `on`; its wheels have turned as far as it has come. */
function railed(me, world, track, on, s, recipe) {
    const was = me.rail?.on === on ? me.rail : { v: 0, way: 1, waits: 0 }, { long, ring } = track, at = ring ? ((s % long) + long) % long : s, gone = was.s === undefined ? 0 : at - was.s, on1 = ring && Math.abs(gone) > long / 2 ? gone - Math.sign(gone) * long : gone, yaw = me.yaw;
    putOn(me, track, at, apartOf(recipe));
    if (Math.abs(on1) < 10) me.stride = (me.stride ?? 0) + on1;
    me.turn = bent(me.yaw - yaw);
    me.rail = { ...was, on, s: at, x: me.x, z: me.z };
}

/** Go about near home: for a while to a place, and for a while there. */
function about(me, world, dt, { range, speed, rests, then }) {
    me.home ??= { x: me.x, z: me.z };
    me.wait ??= 2 + 6 * world.chance();
    if ((me.wait -= dt) > 0) { world.stand(dt); then?.(true); return; }
    then?.(false);
    me.to ??= { x: me.home.x + 2 * range * (world.chance() - 0.5), z: me.home.z + 2 * range * (world.chance() - 0.5), till: 60 };
    if (world.walk(me.to, speed, dt) || (me.to.till -= dt) < 0) { me.to = null; me.wait = rests * (0.5 + world.chance()); }
}

const hour = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`;
/** The panels of the valley's own, by what they show: what me.panel is to be. */
const PANELS = {
    map: (world, { of }) => ({ map: { wide: 160, marks: [...(of === 'deer' ? [] : world.things.filter((t) => t.shown && t.wide + t.high > 0 && (!of || `${t.id} ${t.name}`.includes(of))).map((t) => ({ x: t.x, z: t.z, name: t.name }))), ...(!of || of === 'deer' ? world.deer.map((d) => ({ x: d.x, z: d.z, color: '#e0a868' })) : [])].slice(0, 60) } }),
    compass: () => ({ compass: true }),
    clock: (world) => ({ text: hour(world.hour) }),
    weather: (world) => { const { grey, rain, snow, lying } = world.sky; return { rows: [['Cloud', `${Math.round(100 * grey)}%`], ['Rain', `${Math.round(100 * rain)}%`], ['Snow', `${Math.round(100 * snow)}%`], ['Snow lying', `${Math.round(100 * lying)}%`]] }; },
    deer: (world) => ({ rows: world.deer.map((d) => ({ d, away: world.visitor ? Math.hypot(d.x - world.visitor.x, d.z - world.visitor.z) : d.away })).sort((a, b) => a.away - b.away).map(({ d, away }) => [d.name, `${Math.round(away)} m`]) }),
    things: (world, { of }) => ({ rows: world.things.filter((t) => t.wide + t.high > 0 && (!of || `${t.id} ${t.name}`.includes(of))).map((t) => ({ t, away: world.visitor ? Math.hypot(t.x - world.visitor.x, t.z - world.visitor.z) : 0 })).sort((a, b) => a.away - b.away).slice(0, 10).map(({ t, away }) => [t.name, `${Math.round(away)} m`]) }),
    tale: (world) => ({ rows: world.tale.slice(-6).map((t) => [hour(t.time / 3600 % 24), t.says]) }),
    // (Those that do something: each touch is an act, acts.js, done as it is made.)
    daytime: (world) => ({ text: hour(world.hour), buttons: [['Dawn', 6.5], ['Noon', 12], ['Dusk', 20], ['Night', 0]].map(([name, h]) => [name, { do: 'time', hour: h }]), sliders: [['Hour', Math.round(world.hour * 4) / 4, 0, 24, { do: 'time', hour: '$' }]] }),
    skies: () => ({ buttons: [['Clear', 'clear'], ['Rain', 'rain'], ['Snow', 'snow'], ['As it likes', 'natural']].map(([name, fall]) => [name, { do: 'weather', fall }]) }),
    water: (world) => ({ sliders: [['Stream, m wide', Math.round(2 * world.stream(world.visitor?.z ?? 0).half), 1, 18, { do: 'stream', width: '$' }]] }),
    build: (world, { of }) => ({ text: 'Choose one, then touch the place for it.', buttons: (of ? String(of).split(/\s*,\s*/) : ['tree', 'flowers', 'lantern', 'house', 'tower', 'castle', 'bridge', 'horse', 'car', 'plane', 'villager', 'dragon']).filter((k) => KINDS[k]).slice(0, 24).map((kind) => [KINDS[kind].name.replace(/^the /, ''), { do: 'put', kind, at: 'pick' }]) }),
    select: (world, { of }) => ({ text: 'Touch a thing here or in the valley to take it in hand; hold shift for several.', buttons: [...world.things.filter((t) => t.wide + t.high > 0 && (!of || `${t.id} ${t.name}`.includes(of))).map((t) => ({ t, away: world.visitor ? Math.hypot(t.x - world.visitor.x, t.z - world.visitor.z) : 0 })).sort((a, b) => a.away - b.away).slice(0, 12).map(({ t }) => [t.name.replace(/^the /, ''), { do: 'select', id: t.id }]), ['Take away what is in hand', { do: 'remove', ids: ['in hand'] }], ['Undo', { do: 'undo' }]] }),
};

/** s what a spell has opened stays so. */
const OPEN = 15;
/** s from when a rocket is lit: till it goes, till it is out of sight, how long it is away, and how long it comes down; and how high it goes, m. */
const BURNS = 1.6, UP = 9, AWAY = 5, DOWN = 11, SPACE = 400;
/** What of `me` can open comes open, or shuts: its lid back, its doors and gates aside, or its part `only`. What shines in it under a lid is seen as that opens. */
function opened(me, dt, wide, recipe, only) {
    const to = wide ? 1 : 0, u = me.open = dt > 1 ? to : Math.max(0, Math.min(1, (me.open ?? 0) + Math.sign(to - (me.open ?? 0)) * Math.min(Math.abs(to - (me.open ?? 0)), 1.3 * dt))), far = u * u * (3 - 2 * u);
    for (const name of Object.keys(recipe.parts)) {
        if (only ? name !== only : !/door|gate|lid|hatch/.test(name)) continue;
        const back = /lid|hatch/.test(name);
        me.parts = { ...me.parts, [name]: { ...me.parts?.[name], ...(back ? { tilt: -1.85 * far } : { yaw: (/^right/.test(name) ? -1.4 : 1.4) * far }) } };
        if (back && recipe.lights.length) me.light = far;
    }
}

const DO = {
    grazes: (me, world, dt, { range = 14, speed = 0.8 }) => about(me, world, dt, { range, speed, rests: 14, then: (still) => { me.head = still ? (world.night > 0.6 ? 0.3 : 1) : 0; } }),
    wanders: (me, world, dt, { range = 20, speed = 1.1 }) => about(me, world, dt, { range, speed, rests: 7 }),
    follows(me, world, dt, { who = 'visitor', near = 2.5, speed = 4 }) {
        const to = who === 'visitor' ? world.visitor : world.thing(who), away = to ? Math.hypot(to.x - me.x, to.z - me.z) : 0;
        // (It sets off when one is some way off, and goes the faster the farther.)
        if (!to || away > 150) { me.after = false; world.stand(dt); return; }
        if (me.after ? away < near : away < near + 1.5) { me.after = false; world.stand(dt, to); return; }
        me.after = true;
        world.walk(to, Math.min(speed, 0.8 + 0.5 * away), dt, { near });
    },
    patrols(me, world, dt, { way, speed = 1.2 }) { me.next = (me.next ?? 0) % way.length; if (world.walk(way[me.next], speed, dt)) me.next = (me.next + 1) % way.length; },
    circles(me, world, dt, { wide = 20, up = 15, speed = 8 }) { me.home ??= { x: me.x, z: me.z }; world.circle(me.home, { wide, up, speed }, dt); },
    pulled(me, world, dt, o, p) {
        const by = world.thing(o.by), track = by?.rail && world.track(by.rail.on);
        if (!by) return;
        const { back = 0.9, shaft = 2.2 } = { ...hitchOf(p.recipe, by), ...o };
        if (track) { railed(me, world, track, by.rail.on, by.rail.s - back - shaft, p.recipe); me.going = by.going; } else { me.rail = null; trails(me, by, { back, shaft }, (x, z) => Math.max(0, world.ground(x, z))); }
        rolls(me, p.recipe);
    },
    runs(me, world, dt, { on, speed = 6, waits = 6 }, p) {
        const track = world.track(on);
        if (!track) { me.going = 0; return; }
        const { long, ring } = track, near = (a) => nearestOn(track, a.x, a.z);
        // (Set down or driven somewhere else, it goes on from where the rails are nearest.)
        if (me.rail?.on !== track.id || Math.hypot(me.x - me.rail.x, me.z - me.rail.z) > 1.5) me.rail = { on: track.id, s: near(me), v: 0, way: 1, waits: 1 };
        // Off and up to its speed; and, on rails that end, to a stand before the end of them, with all it draws, and back again.
        const r = me.rail, tail = ring ? 0 : Math.max(0.5 * p.size[2], ...world.things.filter((t) => t.rail?.on === track.id).map((t) => r.s - t.rail.s + 0.5 * t.wide));
        const from = Math.min(tail, 0.8 * long), to = Math.max(from, long - 0.5 * p.size[2]), left = ring ? Infinity : r.way > 0 ? to - r.s : r.s - from;
        if ((r.waits = Math.max(0, r.waits - dt)) > 0) r.v = 0;
        else if (left <= 0.05) { r.way = -r.way; r.waits = waits; r.v = 0; }
        else { if (r.v === 0 && dt < 1) world.sound('whistle', { loud: 1.2 }); r.v = Math.min(speed, r.v + 0.5 * dt, Math.max(0.3, Math.sqrt(2 * 0.7 * Math.max(0, left)))); }
        // (Of hours gone by only where it might be by now is wanted.)
        const s = r.s + r.way * r.v * Math.min(dt, 60);
        railed(me, world, track, track.id, ring ? s : Math.max(from, Math.min(to, s)), p.recipe);
        me.going = r.way * r.v;
        rolls(me, p.recipe);
    },
    sits(me, world, dt, { on, place = 'seat', at, yaw = 0 }) {
        if (!at) { world.ride(on, place); return; }
        // (A load whose truck or table is gone lies on the ground.)
        if (!world.ride({ id: on }, at, { yaw, lies: true })) Object.assign(me, { y: Math.max(0, world.ground(me.x, me.z)), tilt: 0, roll: 0 });
    },
    opens(me, world, dt, { near = 3.5 }, p) { opened(me, dt, Boolean(world.visitor && world.visitor.away < near + 0.5 * Math.max(p.size[0], p.size[2])), p.recipe); },
    // (Only how it turns is told: where it is drawn it goes by the time there, things.js.)
    turns(me, world, dt, { part, rate = 8, about = 'y', wind = false }, p) {
        const names = Object.keys(p.recipe.parts), name = names.includes(part) ? part : names.find((n) => /sail|wheel|turn|carousel|vane/.test(n)) ?? names[0];
        // (A music box's dancer stands while it is silent: see plays.)
        me.turns = name && !me.hushed ? { part: name, rate, about, wind } : null;
    },
    sways(me, world, dt, { part, far = 0.4, rate, about = 'x', ridden = false, near }, p) {
        // (An arm that waves, waves to somebody.)
        if (near && !(world.visitor && world.visitor.away < near)) { me.sways = null; return; }
        // (A part it has not got does not sway, and nothing else does in its stead.)
        const names = Object.keys(p.recipe.parts), name = part ? names.find((n) => n === part) : names.find((n) => /swing|sway|pendul|rock|boat|cradle/.test(n)) ?? names[0];
        me.sways = name ? { part: name, far, ...(rate ? { rate } : {}), about, ridden } : null;
    },
    tells(me, world, dt, { strikes = false }, p) {
        const h = world.hour, whole = Math.floor(h), round = 2 * Math.PI;
        // (Each face is turned a quarter from the one before; its hands go round as seen from before it.)
        for (const name of Object.keys(p.recipe.parts)) {
            const [, hand, face = 1] = name.match(/^(hour|minute)(?: (\d))?$/) ?? [];
            if (hand) me.parts = { ...me.parts, [name]: { yaw: (face - 1) * Math.PI / 2, roll: -Math.round((hand === 'hour' ? h / 12 % 1 : h % 1) * round * 1e4) / 1e4 } };
        }
        // (Hours that were passed over are not struck, nor the one it was made in.)
        const t = me.tolls ??= { hour: whole, left: 0, wait: 0 };
        if (t.hour !== whole) { t.left = strikes && dt <= 1 && (t.hour + 1) % 24 === whole && h % 1 < 0.02 ? whole % 12 || 12 : 0; t.hour = whole; t.wait = 0; }
        if (t.left > 0 && (t.wait -= dt) <= 0) { world.sound('toll', { loud: Math.min(1.5, 0.35 + 0.08 * p.size[1]), pitch: Math.max(0.6, Math.min(1.6, 2.2 / Math.sqrt(Math.max(1, p.size[1])))) }); t.left--; t.wait = 2; }
    },
    drives(me, world, dt, o, p) { rolls(me, p.recipe); },
    // (One sits down where one is, self.js; and music is heard there, sounds/sound.js.)
    seats() {},
    plays(me, world, dt, { tune = 'organ', loud = 1, near, quiet = false }) {
        me.hushed ??= quiet;
        if (me.pressed === 'touch') { me.hushed = !me.hushed; world.sound('click'); }
        const on = !me.hushed && (!near || Boolean(world.visitor && world.visitor.away < near));
        me.plays = !on ? null : me.plays?.tune === tune && me.plays.loud === loud ? me.plays : { tune, loud };
    },
    // (How it hops and sways is drawn by the time there, limbs.js; a figure or a beast, which has a body, turns about and takes one pose after another.)
    dances(me, world, dt, { rate = 110, to, near }, p) {
        const on = (!to || world.thing(to)?.plays) && (!near || Boolean(world.visitor && world.visitor.away < near)) && Math.abs(me.going ?? 0) < 0.05 && !me.air && !me.riding, { beast } = p.recipe;
        if (!on) { if (me.dances && beast?.upright) me.pose = null; me.dances = null; return; }
        me.dances ??= { rate, size: Math.max(0.3, Math.min(3, p.size[1] / 1.6)) };
        me.dances.rate = rate;
        if (!beast || dt > 1) return;
        const bar = (me.bars = ((me.bars ?? 0) + dt * rate / 240) % 8), n = Math.floor(bar);
        me.turn = n % 2 ? 1.5 : -1.5;
        me.yaw = bent(me.yaw + me.turn * dt);
        if (beast.upright) me.pose = ['cheer', 'wave', 'cheer', 'fold', 'cheer', 'wave', 'cheer', 'bow'][n]; else me.head = 0.25 + 0.25 * Math.sin(2 * Math.PI * bar * 2);
    },
    // (Who leaps on it is thrown where they are, self.js: it is only heard here.)
    bounces(me, world) { if (me.pressed === 'bounce') world.sound('drum', { loud: 0.7, pitch: 0.7 }); },
    carried() {},
    // (Who drinks it is changed where they are, self.js.)
    drunk() {},
    takes() {},
    answers(me, world, dt, { how, part, sound }, p) {
        const a = me.answer ??= { t: null, turn: 0, quick: 0 }, hit = how === 'launches' && a.t !== null && a.t < UP + AWAY + DOWN ? null : me.struck ?? (me.pressed === 'touch' ? { power: 1 } : null), names = Object.keys(p.recipe.parts), name = part && names.includes(part) ? part : names.find((n) => /gong|target|bell|sign|vane|wheel|rocket/.test(n)) ?? names[0];
        if (hit) { a.t = 0; const what = sound ?? { falls: 'thud', swings: 'gong', spins: 'creak', opens: 'creak', lights: 'chime', launches: 'boom' }[how]; if (what !== 'none') world.sound(what, { loud: Math.min(1.6, 0.6 + 0.4 * hit.power) }); }
        // (Hours gone by, it is at rest.)
        if (dt > 1) Object.assign(a, { t: null, turn: 0, quick: 0 }); else if (a.t !== null) a.t += dt;
        if (how === 'lights') { me.light = 0.7 + (a.t === null ? 0 : 3.2 *Math.exp(-0.45 * a.t)); return; }
        if (how === 'launches') {
            // (It burns a while before it goes, flies off ever faster, and comes back down on its fire, the slower the lower.)
            const t = a.t ?? 99, back = (t - UP - AWAY) / DOWN, y = t < BURNS ? 0 : t < UP ? SPACE * ((t - BURNS) / (UP - BURNS)) ** 2 : back < 0 ? SPACE : back < 1 ? SPACE * (1 - back) ** 2 : 0;
            me.fire = t < UP || (back > 0.45 && back < 1) ? 1 : 0;
            me.smoke = t < BURNS + 2.5 || (back > 0.85 && back < 1.05) ? 1 : 0;
            if (name) me.parts = { ...me.parts, [name]: { ...me.parts?.[name], y: Math.round(y * 100) / 100 } };
            return;
        }
        if (how === 'opens') { opened(me, dt, a.t !== null && a.t < OPEN, p.recipe, part); return; }
        if (how === 'falls') {
            const t = a.t ?? 99, up = t < 4.5 ? 0 : Math.min(1, (t - 4.5) / 1.5);
            a.turn = t < 0.45 ? -1.42 * (t / 0.45) ** 2 : -1.42 * (1 - up * up * (3 - 2 * up));
        } else {
            if (hit) a.quick += (how === 'spins' ? 9 : 2.2) * Math.min(2, hit.power);
            // (A swing by small steps of its own, so that it neither grows nor jumps.)
            for (let k = 0; k < 5 && dt <= 1; k++) { const h = dt / 5; if (how === 'swings') a.quick -= 9.8 * Math.sin(a.turn) * h; a.quick *= Math.exp(-(how === 'spins' ? 0.5 : 0.35) * h); a.turn += a.quick * h; }
        }
        if (name) me.parts = { ...me.parts, [name]: { ...me.parts?.[name], [how === 'spins' ? 'yaw' : 'tilt']: Math.round(a.turn * 1e4) / 1e4 } };
    },
    casts(me, world, dt, { spell, every, to, near = 30, touched = false, ...how }, p) {
        if (touched && me.pressed === 'touch') { const at = tipOf(me, p.recipe, p.size); world.cast(spell, { ...how, from: at, to: at }); }
        // (Of hours passed over none is cast.)
        if (!every || dt > 1 || (me.casts = (me.casts ?? every) - dt) > 0) return;
        me.casts = every;
        const at = to === 'visitor' ? world.visitor : to ? world.thing(to) : null;
        if (to && (!at || Math.hypot(at.x - me.x, at.z - me.z) > near)) return;
        world.cast(spell, { ...how, from: tipOf(me, p.recipe, p.size), ...(at ? { to: to === 'visitor' ? [at.x, Math.max(0, world.ground(at.x, at.z)) + 1.2, at.z] : at.id } : {}) });
    },
    shows(me, world, dt, { what, of, title, side = 'right' }) {
        const all = shownBy(what), parts = all.map((w) => PANELS[w](world, { of })), text = parts.map((p) => p.text).filter(Boolean).join('\n'), rows = parts.flatMap((p) => p.rows ?? []);
        me.panel = Object.assign({ title: title ?? all.join(', '), side }, ...parts, text ? { text } : {}, rows.length ? { rows: rows.slice(0, 40) } : {});
        for (const k of ['buttons', 'sliders']) { const of1 = parts.flatMap((p) => p[k] ?? []); if (of1.length) me.panel[k] = of1.slice(0, 40); }
    },
};

/** Where what the thing at `me` casts comes from, [x, y, z]: its place 'tip' (kit.spot), or the top of it. */
export function tipOf(me, recipe, size) {
    const [x, y, z] = recipe.spots?.tip?.at ?? [0, 0.92 * size[1], 0], t = me.tilt ?? 0, up = y * Math.cos(t) - z * Math.sin(t), on = z * Math.cos(t) + y * Math.sin(t), c = Math.cos(me.yaw), s = Math.sin(me.yaw);
    return [me.x + x * c + on * s, me.y + up, me.z + on * c - x * s];
}

/** Where a thing of `recipe` is hitched: how far before its middle; and `by`, how far behind its own. */
export const hitchOf = (recipe, by) => ({ ...(recipe.spots?.hitch ? { shaft: recipe.spots.hitch.at[2] } : {}), ...(by?.behind ? { back: by.behind } : by?.wide ? { back: 0.12 * by.wide } : {}) });
/** How far behind its middle what `recipe` draws is coupled to it, m, if it has a place for that. */
export const behindOf = (recipe) => (recipe.spots?.coupling ? -recipe.spots.coupling.at[2] : null);
/** m between the middles of what `recipe` stands on before and behind. */
const apartOf = (recipe) => { const zs = wheelsOf(recipe).map((w) => w.z); return zs.length ? Math.max(0.6, 0.72 * (Math.max(...zs) - Math.min(...zs))) : 1.5; };

/** The step of a thing that has `does`: its own, `step`, and then its roles. `p` is it as core.js has it. */
export const stepWith = (does, step, p) => (me, world, dt) => {
    step?.(me, world, dt);
    for (const [role, o] of Object.entries(does)) DO[role](me, world, dt, o, p());
};

/** Whether `panel` is one that can be drawn: what is wrong with it, or null. */
export function wrongWithPanel(panel) {
    if (panel === null || panel === undefined) return null;
    if (typeof panel !== 'object' || Array.isArray(panel)) return 'me.panel must be { title, text, rows, bars, buttons, sliders, map }';
    const known = ['title', 'side', 'text', 'rows', 'bars', 'buttons', 'sliders', 'map', 'compass'];
    for (const k of Object.keys(panel)) if (!known.includes(k)) return `me.panel has no ${k}; it has ${known.join(', ')}`;
    for (const k of ['rows', 'bars', 'buttons']) if (panel[k] && (!Array.isArray(panel[k]) || panel[k].length > 40 || !panel[k].every((r) => Array.isArray(r) && r.length === 2))) return `me.panel.${k} must be a list of pairs, 40 at most: ${{ rows: '[label, value]', bars: '[label, 0 to 1]', buttons: "[label, the act it does, { do: 'remove', id: 'cart' }]" }[k]}`;
    for (const [label, does] of panel.buttons ?? []) if (does && typeof does === 'object') { const wrong = wrongWithAct(does, { pick: true }); if (wrong) return `the button "${label}": ${wrong}`; }
    if (panel.sliders && (!Array.isArray(panel.sliders) || panel.sliders.length > 12 || !panel.sliders.every((s) => Array.isArray(s) && s.length === 5 && s.slice(1, 4).every(Number.isFinite) && s[3] > s[2]))) return "me.panel.sliders must be a list, 12 at most, of [label, value, least, most, the act it does, with '$' where the value goes]";
    for (const [label, , , , does] of panel.sliders ?? []) { const wrong = wrongWithAct(does, { slides: true }); if (wrong) return `the slider "${label}": ${wrong}`; }
    if (panel.map && (!Array.isArray(panel.map.marks) || !panel.map.marks.every((m) => Number.isFinite(m?.x) && Number.isFinite(m?.z)))) return 'me.panel.map must be { wide: m across, marks: [{ x, z, name, color }] }';
    return null;
}
