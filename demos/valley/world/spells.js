// spells.js — what can be cast, and what comes of it in the world. A cast is
// plain data in `world.casts`, told to every page, which draws it and has it
// heard (app/spells.js). It harms nothing: whatever it lifts, shoves, stills or
// hides is, when it is over, as it was; what a thing makes of being struck is
// its own to say, in its step(), by me.struck.

/** The casts there can be at once, and that one thing can make in one step. */
const MOST = 40, EACH = 6;
/** s a cast is kept past its end, so that one told late is still seen. */
const KEPT = 1.5;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/**
 * The spells: what each is, for the keeper; how fast it flies from who casts it, m/s, if it does; how
 * long it lasts where it has come to, s; how far round it reaches, m; its colour; and what it does to
 * what it meets: `knock`, `still`, `lift`, `hide`. `about`: it is cast about oneself.
 */
export const SPELLS = {
    bolt: { says: 'a bolt of force that flies there and bursts', flies: 26, lasts: 1.2, size: 1.2, color: [0.35, 0.6, 1], does: 'knock' },
    fire: { says: 'a ball of fire; it lights fires that are out', flies: 17, lasts: 1.6, size: 1.8, color: [1, 0.42, 0.1], does: 'knock' },
    frost: { says: 'ice that holds what it meets still; it puts fires out', flies: 20, lasts: 6, size: 1.5, color: [0.55, 0.85, 1], does: 'still' },
    lightning: { says: 'lightning out of the sky', lasts: 1.2, size: 1.6, color: [0.72, 0.8, 1], does: 'knock' },
    burst: { says: 'a blast there', lasts: 1.6, size: 3, color: [1, 0.6, 0.25], does: 'knock' },
    gust: { says: 'a gust of wind', flies: 15, lasts: 1.2, size: 2.5, color: [0.8, 0.9, 0.95], does: 'knock' },
    lift: { says: 'raises what it meets into the air for a while', lasts: 6, size: 1.2, color: [0.75, 0.5, 1], does: 'lift' },
    vanish: { says: 'what it meets is unseen for a while', lasts: 8, size: 1, color: [0.6, 0.35, 0.9], does: 'hide' },
    shield: { says: 'a dome that no bolt, fire, frost or gust goes through', lasts: 20, size: 2.6, color: [0.3, 0.8, 1], about: true },
    light: { says: 'a light that hangs there', flies: 9, lasts: 60, size: 0.16, color: [1, 0.85, 0.55] },
    stars: { says: 'a firework: it goes up and bursts into stars', flies: 16, lasts: 2.6, size: 5, color: [1, 0.7, 0.3] },
    shot: { says: "a gun's iron ball, in an arc", flies: 40, arcs: true, lasts: 2, size: 2.4, color: [1, 0.6, 0.22], does: 'knock' },
    stone: { says: 'a heavy stone, in an arc', flies: 18, arcs: true, lasts: 1.2, size: 1.8, color: [0.5, 0.46, 0.4], does: 'knock' },
    spear: { says: 'an iron spear, in an arc, that sticks there', flies: 34, arcs: true, lasts: 25, size: 0.6, color: [0.6, 0.6, 0.6], does: 'knock' },
    charm: { says: 'glittering motes that rise about it: healing, blessing, a wish', lasts: 4, size: 1.4, color: [0.5, 1, 0.55] },
};
const NAMES = Object.keys(SPELLS);
/** What can be heard of things (sounds/knocks.js) by world.sound: each, what it is. */
export const NOISES = {
    gong: 'a great gong', toll: 'a cast bell', chime: 'small bells, one after the other', knock: 'wood on wood', clank: 'iron on iron', thud: 'something heavy that falls', drum: 'a drum', click: 'a latch, the tick of a clock',
    creak: 'dry wood under strain', splash: 'something goes into the water', pop: 'a bubble', horn: 'a hunting horn', whistle: 'a steam whistle', toot: 'a motor horn', whoof: 'fire that takes', boom: 'a blast', ice: 'ice that cracks', gust: 'a gust',
};
/** How far up a firework goes, m. */
const UP = 16;

const number = (least, most) => (v) => (Number.isFinite(v) ? null : `a number from ${least} to ${most}`);
/** What can be said of any spell. */
const HAS = { size: [0.1, 12], power: [0.1, 4], lasts: [0.3, 600], takes: [0.05, 14] };
export const isColor = (v) => Array.isArray(v) && v.length === 3 && v.every((c) => Number.isFinite(c) && c >= 0 && c <= 1);
const isPlace = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

/** What is wrong with casting `spell` as `o` has it, in words, or null. Numbers out of their range are brought into it. */
export function wrongWithCast(spell, o = {}) {
    if (!Object.hasOwn(SPELLS, spell)) return `there is no spell ${spell}; there are ${NAMES.join(', ')}`;
    if (o === null || typeof o !== 'object' || Array.isArray(o)) return `${spell}'s options must be in an object`;
    for (const [k, [least, most]] of Object.entries(HAS)) if (o[k] !== undefined) { const wrong = number(least, most)(o[k]); if (wrong) return `${spell}'s ${k} must be ${wrong}`; }
    if (o.color !== undefined && !isColor(o.color)) return `${spell}'s color must be [r, g, b], each 0 to 1`;
    for (const k of ['from', 'to']) if (o[k] !== undefined && o[k] !== null && typeof o[k] !== 'string' && !isPlace(o[k]) && !(Number.isFinite(o[k].x) && Number.isFinite(o[k].z))) return `${spell}'s ${k} must be a place, { x, z } or [x, y, z], or a thing's id`;
    return null;
}

/** m/s² at which what is thrown falls. */
export const FALLS = 9.8;
/** m that `c` is over the straight line from where it was cast to where it comes down, `f` of its way there. */
export const arcOf = (c, f) => (SPELLS[c.spell].arcs ? 0.5 * FALLS * c.lands ** 2 * f * (1 - f) : c.spell === 'fire' ? 0.2 * Math.hypot(...c.at.map((v, i) => v - c.from[i])) * f * (1 - f) : 0);
/** s `spell` is on its way from `from` to `at`: none, if it does not fly; `takes`, if that was said of what is thrown. */
export const flightOf = (spell, from, at, takes) => (SPELLS[spell].arcs && takes ? clamp(takes, ...HAS.takes) : SPELLS[spell].flies ? clamp(Math.hypot(...at.map((v, i) => v - from[i])) / SPELLS[spell].flies, 0.05, 6) : 0);
/** Whether `c` is over at `time`. */
export const isOver = (c, time) => time > c.time + c.lands + c.lasts;

/** Where the way from `a` to `b` first meets the ball of `r` m about `c`, 0 to 1 along it, or null: of one that begins within it, never. */
export function meets(a, b, c, r) {
    const d = b.map((v, i) => v - a[i]), f = a.map((v, i) => v - c[i]), A = d.reduce((s, v) => s + v * v, 0), B = d.reduce((s, v, i) => s + v * f[i], 0), C = f.reduce((s, v) => s + v * v, 0) - r * r, h = B * B - A * C;
    if (C < 0 || h < 0 || A < 1e-9) return null;
    const t = (-B - Math.sqrt(h)) / A;
    return t >= 0 && t <= 1 ? t : null;
}

/** How much a thing `size` ([x, y, z], m) heeds a blow: 1, what one could carry; a house next to nothing. */
const heeds = (size) => 1 / (1 + (Math.max(size[0], size[1], size[2]) / 2.2) ** 2);

/**
 * How `c`, that met a thing of `size` at `me` ({ x, y, z, yaw }), has it `t` s after it came to it: what is
 * added to where it is, { x, y, z, yaw, tilt, roll }, or { shown: false }, or null when it does nothing to it.
 */
export function movedBy(c, me, size, t) {
    const { does } = SPELLS[c.spell];
    if (t < 0 || !does || does === 'still') return null;
    if (does === 'hide') return t < c.lasts ? { shown: false } : null;
    if (does === 'lift') {
        const up = smooth(0, 1.4, t) * smooth(c.lasts, c.lasts - 1.6, t);
        return up > 0 ? { x: 0, y: up * (0.5 + 1.3 * c.power + 0.12 * Math.sin(2.1 * t)), z: 0, yaw: 0, tilt: 0.07 * up * Math.sin(1.3 * t), roll: 0.07 * up * Math.sin(1.7 * t + 1) } : null;
    }
    if (t > 1.6) return null;
    // Knocked back at once, it rocks and comes to rest where it was.
    let dx = me.x - c.at[0], dz = me.z - c.at[2];
    if (Math.hypot(dx, dz) < 0.3 || c.lands > 0) { dx = c.at[0] - c.from[0]; dz = c.at[2] - c.from[2]; }
    const l = Math.hypot(dx, dz) || 1, hard = c.power * heeds(size), back = 0.55 * hard * (t / 0.1) * Math.exp(1 - t / 0.1), rocks = 0.5 * hard * Math.sin(13 * t) * Math.exp(-3.4 * t), s = Math.sin(me.yaw), k = Math.cos(me.yaw);
    dx /= l; dz /= l;
    return { x: dx * back, y: 0.25 * hard * (t / 0.12) * Math.exp(1 - t / 0.12), z: dz * back, yaw: 0, tilt: rocks * (dx * s + dz * k), roll: -rocks * (dx * k - dz * s) };
}

/**
 * The casts of `world`, among the things `placed` (core.js); `top(x, z)` is how high what stands
 * there is. Nothing here throws but cast(), at who cast it wrongly.
 */
export function createCasting({ world, placed, top }) {
    world.casts = Array.isArray(world.casts) ? world.casts.filter((c) => c?.spell === 'sound' || Object.hasOwn(SPELLS, c?.spell)) : [];
    world.casted ??= 0;
    const spent = new Map();
    const middle = ({ me, size }) => [me.x, me.y + 0.5 * size[1], me.z];
    const thing = (name, but) => { if (placed.has(name)) return name; const n = String(name).toLowerCase(); return [...placed].find(([id, p]) => id !== but && (id.includes(n) || p.name.toLowerCase().includes(n)))?.[0] ?? null; };
    const whole = ([x, y, z]) => [clamp(x, -560, 560), clamp(y, -20, 400), clamp(z, -560, 560)];
    /** [x, y, z] of `v`, a place or { x, z }, that is on what stands there if it has no y. */
    const placeOf = (v) => (Array.isArray(v) ? v : [v.x, Number.isFinite(v.y) ? v.y : top(v.x, v.z), v.z]);
    /** The ids of what is within `r` m of `at`, but for `but`. */
    const within = (at, r, but) => [...placed].filter(([id, p]) => {
        if (id === but || p.me.shown === false || !(p.size[0] + p.size[1] + p.size[2] > 0)) return false;
        const half = p.recipe.beast ? [0.4 * p.size[0], 0, 0.4 * p.size[0]] : [0.5 * p.size[0], 0, 0.5 * p.size[2]], box = p.solid?.box, moved = box && !p.recipe.beast && Number.isFinite(box[0]) ? [p.me.x - p.home.x, p.me.y - p.home.y, p.me.z - p.home.z] : null;
        const [lo, hi] = moved ? [[0, 1, 2].map((i) => box[i] + moved[i]), [0, 1, 2].map((i) => box[i + 3] + moved[i])] : [[p.me.x - half[0], p.me.y, p.me.z - half[2]], [p.me.x + half[0], p.me.y + p.size[1], p.me.z + half[2]]];
        return Math.hypot(...at.map((v, i) => Math.max(0, lo[i] - v, v - hi[i]))) <= r;
    }).map(([id]) => id);

    /** Of too many the first goes, and what was only heard before any spell. */
    const crowded = () => { if (world.casts.length > MOST) world.casts.splice(Math.max(0, world.casts.findIndex((c) => c.spell === 'sound')), 1); };

    const casting = {
        /**
         * `by` (a thing's id, or 'visitor') casts `spell`: `to` a place or a thing, `from` where it is, or
         * who casts it; `key`, what who cast it knows it by. It throws what is wrong with it, in words.
         */
        cast(spell, { from, to, color, size, power = 1, lasts, takes, key } = {}, by = null) {
            const wrong = wrongWithCast(spell, { from, to, color, size, power, lasts, takes });
            if (wrong) throw new TypeError(`cast: ${wrong}`);
            const made = spent.get(by) ?? 0;
            spent.set(by, made + 1);
            if (made >= EACH) return null;
            const is = SPELLS[spell], who = placed.get(by), self = who && middle(who);
            let on = typeof to === 'string' ? thing(to, by) : null;
            if (typeof to === 'string' && !on) throw new Error(`cast: there is no ${to} to cast it at`);
            // (Cast at nothing it is about who casts it, or before them.)
            let at = on ? middle(placed.get(on)) : to ? placeOf(to) : is.about && who ? [who.me.x, who.me.y, who.me.z] : who ? [who.me.x + 8 * Math.sin(who.me.yaw), self[1], who.me.z + 8 * Math.cos(who.me.yaw)] : null;
            if (!to && is.about && who) on = by;
            if (!at) throw new Error('cast: say where to');
            at = whole(at);
            if (spell === 'stars') at = whole([at[0], Math.max(at[1], top(at[0], at[2])) + UP, at[2]]);
            let start = typeof from === 'string' ? middle(placed.get(thing(from)) ?? who ?? { me: { x: at[0], y: at[1], z: at[2] }, size: [0, 0, 0] }) : from ? placeOf(from) : self ?? at;
            if (spell === 'stars' && !from) start = [at[0], at[1] - UP, at[2]];
            const c = { id: typeof key === 'string' && key.length < 40 ? key : `c${world.casted = (world.casted + 1) % 1e9}`, spell, from: whole(start), at, on, by, time: world.time, lands: 0, lasts: clamp(lasts ?? is.lasts, ...HAS.lasts), size: clamp(size ?? is.size, ...HAS.size), power: clamp(power, ...HAS.power), color: color ?? is.color, met: is.about ? [] : null };
            // (What flies is stopped by a shield that stands between.)
            if (is.flies && spell !== 'light' && spell !== 'stars') for (const s of world.casts) if (s.spell === 'shield' && !isOver(s, world.time)) {
                const t = meets(c.from, c.at, s.on && placed.has(s.on) ? middle(placed.get(s.on)) : s.at, s.size);
                if (t !== null) Object.assign(c, { at: c.from.map((v, i) => v + t * (c.at[i] - v)), on: null, met: [], stopped: s.id });
            }
            c.lands = flightOf(spell, c.from, c.at, c.stopped ? undefined : takes);
            if (world.casts.some((o) => o.id === c.id)) return null;
            world.casts.push(c);
            if (who) (who.cast ??= {})[spell] = (who.cast[spell] ?? 0) + 1;
            crowded();
            return c;
        },
        /** The thing `by` is heard: `what` of NOISES, `loud` times as loud and `pitch` times as high as is usual, from its middle or `at`. It is a cast of no spell. */
        sound(what, { at, loud = 1, pitch = 1 } = {}, by = null) {
            if (!Object.hasOwn(NOISES, what)) throw new TypeError(`sound: there is no ${what} to be heard; there are ${Object.keys(NOISES).join(', ')}`);
            if (!Number.isFinite(loud) || !Number.isFinite(pitch)) throw new TypeError(`sound: ${what}'s loud and pitch must be numbers, 1 as it is`);
            const made = spent.get(by) ?? 0, who = placed.get(by);
            if (at !== undefined && !(Number.isFinite(at?.x) && Number.isFinite(at?.z)) && !isPlace(at)) throw new TypeError(`sound: ${what}'s at must be { x, z } or [x, y, z]`);
            spent.set(by, made + 1);
            if (made >= EACH || (!at && !who)) return false;
            const from = whole(at ? placeOf(at) : middle(who));
            world.casts.push({ id: `c${world.casted = (world.casted + 1) % 1e9}`, spell: 'sound', what, from, at: from, on: null, by, time: world.time, lands: 0, lasts: 0.4, size: 1, power: clamp(loud, 0.05, 3), pitch: clamp(pitch, 0.3, 3), color: [1, 1, 1], met: [] });
            if (who) (who.heard ??= {})[what] = (who.heard[what] ?? 0) + 1;
            crowded();
            return true;
        },
        /** A moment has gone by: what has come to where it was cast does what it does. */
        go() {
            spent.clear();
            for (const c of world.casts) {
                if (c.met || world.time < c.time + c.lands) continue;
                const { does } = SPELLS[c.spell], one = c.on && placed.has(c.on) ? c.on : null;
                // (What was aimed at is met wherever it has got to.)
                if (one) c.at = whole(middle(placed.get(one)));
                // (A charm is felt by the one it is cast on, and by none near it.)
                c.met = !does ? (one && c.spell === 'charm' ? [one] : []) : [...new Set([...(one ? [one] : []), ...within(c.at, does === 'knock' ? c.size : 0.3, c.by)])].filter((id) => placed.has(id)).slice(0, does === 'lift' || does === 'hide' ? 1 : 20);
                for (const id of c.met) {
                    const { me, recipe, code } = placed.get(id);
                    if (code.minds) me.struck = { spell: c.spell, power: c.power, by: c.by };
                    if (recipe.airs?.some((a) => a.kind === 'fire') && (c.spell === 'fire' || c.spell === 'frost')) me.fire = me.light = c.spell === 'fire' ? 1 : 0;
                }
            }
            if (world.casts.some((c) => world.time > c.time + c.lands + c.lasts + KEPT)) world.casts = world.casts.filter((c) => world.time <= c.time + c.lands + c.lasts + KEPT);
        },
        /** Whether the thing `id` is held still. */
        still: (id) => world.casts.some((c) => c.spell === 'frost' && c.met?.includes(id) && !isOver(c, world.time)),
    };
    return casting;
}
