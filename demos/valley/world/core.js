// core.js — the world as it goes on, in a confined Worker of its own (host.js
// makes it, with the rules and the things written into the Worker's script).
// It holds the world's state and the land, has each rule and each thing go on
// with its part of it, and answers the host. It reads no clock and keeps no
// file: the time that has gone by is told it.
import { createLand, cellAt, cellUnder, MEADOW } from "/app/world/land.js";
import { darkAt } from "/app/world/hours.js";
import { wrongIn, wrongWithMe } from "/app/world/check.js";
import { createKit } from "/app/make/kit.js";
import { kindOf, placesOn } from "/app/make/bodies.js";
import { POSES } from "/app/make/figure.js";
import { CELL, builtAt, coveredAt, standing, topAt } from "/app/world/solid.js";
import { setHills } from "/app/world/hills.js";
import { ROLES, behindOf, stepWith, wrongWithDoes, wrongWithPanel } from "/app/world/roles.js";
import { laidAt, trackOf } from "/app/world/track.js";
import { createCasting } from "/app/world/spells.js";
import { workOf } from "/app/world/levers.js";
import { strides } from "/app/world/limbs.js";
import { goesOnWheels, liesOn, rolls } from "/app/world/wheels.js";
import { planesOn } from "/app/world/flight.js";
import { aboard } from "/app/world/aboard.js";
import { report } from "/app/world/trial.js";

/** s a moment is, and the longest time gone through moment by moment: more is passed over in slices. */
const MOMENT = 0.1, LIVED = 60, SLICE = 3600, SLICES = 720;
/** s lived through at the end of a longer time, so that each is where it would be. */
const SETTLES = 20;
/** How high over the ground a table is at the most, less a step (solid.js), that what is carried is set on. */
const ONTO = 0.8;
/** How steeply what flies leans in its turns, at the most: the tangent of it. */
const LEAN = 0.9;
/** The hour a world begins at, and how much of its tale it keeps. */
const FIRST = 8 * 3600, TALE = 200;

const bent = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/**
 * Run the world by `rules`, { name: { begin, step, pass } }, and `things`,
 * { id: () => { look, start, step, pass } }, as the host asks.
 */
export function start(rules, things) {
    let world = null, about = null, casting = null, placed = new Map();
    /** The deer, where there are any. */
    const deer = () => world.herd?.each ?? [];

    /** What a rule is given beside the world: the land, the visitors, the chance and the tale. */
    const aboutOf = (course, bears) => {
        const land = createLand(course), n = land.range ? 0 : MEADOW.across * MEADOW.along;
        // What each cell of the meadow can bear, by this course.
        const meadow = { ...MEADOW, ...(bears ?? { can: new Float32Array(n), edge: new Float32Array(n) }), cellAt, cellUnder };
        if (!bears && n) for (let j = 0, q = 0; j < MEADOW.along; j++) for (let i = 0; i < MEADOW.across; i++, q++) {
            const [x, z] = cellAt(i, j);
            meadow.edge[q] = land.pastEdge(x, z);
            meadow.can[q] = meadow.edge[q] < 0 ? 0 : land.grassAt(x, z);
        }
        const solids = [];
        return {
            land, meadow, solids,
            /** Where a visitor is, [x, z], or null while none is there. */
            visitor: null,
            /** Where visitors have the things that they are or drive, by id: { x, y, z, yaw, going, turn, air, stride }. */
            driven: {},
            /** The next of the world's chances, 0 to 1: the same world goes on the same way. */
            chance() {
                let t = world.chance = (world.chance + 0x6D2B79F5) >>> 0;
                t = Math.imul(t ^ (t >>> 15), t | 1);
                t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
                return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
            },
            /** Say in the world's tale what has come about. */
            tell(says) {
                world.tale.push({ time: world.time, says: String(says).slice(0, 200) });
                if (world.tale.length > TALE) world.tale.splice(0, world.tale.length - TALE);
            },
            /** Whether something built stands in the way at (x, z). */
            blocked(x, z) { if (!builtAt(solids, x, z)) return false; const y = Math.max(0, land.landAt(x, z)); return standing(solids, x, z, y, y).blocked; },
            /** Whether something built is over (x, z), to shelter under. */
            covered(x, z) { return builtAt(solids, x, z) && coveredAt(solids, x, z, land.landAt(x, z)); },
            /** The things of the world: [{ id, name, x, y, z, yaw, wide, high, shown }]. */
            get things() { return [...placed].map(([id, p]) => seen(id, p)); },
        };
    };
    const seen = (id, { name, me, size, recipe }) => ({ id, name, x: me.x, y: me.y, z: me.z, yaw: me.yaw, wide: Math.max(size[0], size[2]), high: size[1], shown: me.shown !== false, going: me.going ?? 0, plays: Boolean(me.plays) || me.pose === 'play', ...(me.rail ? { rail: { on: me.rail.on, s: me.rail.s } } : {}), behind: behindOf(recipe) });

    /** The world as a thing sees it: it changes nothing in it but itself. */
    const viewOf = (id) => {
        const { land, solids } = about, me = () => placed.get(id).me;
        /**
         * Where `m` comes down when it is sent to (x, z): if something stands there, one of the high places of
         * it, its own and no other's; it keeps to it until it is sent elsewhere.
         */
        const perch = (m, x, z) => {
            if (m.perch && Math.hypot(m.perch.for[0] - x, m.perch.for[1] - z) < 0.5) return m.perch.at;
            let at = [x, z];
            const on = solids.filter((s) => s !== placed.get(id).solid && x > s.box[0] && x < s.box[3] && z > s.box[2] && z < s.box[5] && s.box[4] - land.landAt(x, z) > 1).sort((a, b) => b.box[4] - a.box[4])[0];
            if (on) {
                const taken = [...placed].filter(([other, p]) => other !== id && p.me.perch).map(([, p]) => p.me.perch.at), all = [];
                for (const [key, { tops }] of on.cells) if (tops.length) { const [i, k] = key.split(','); all.push([(+i + 0.5) * CELL, (+k + 0.5) * CELL, Math.max(...tops)]); }
                const high = all.reduce((h, p) => Math.max(h, p[2]), -1e9), low = land.landAt(x, z);
                const free = all.filter((p) => p[2] > low + 0.55 * (high - low) && taken.every((t) => Math.hypot(t[0] - p[0], t[1] - p[1]) > 0.6));
                const from = free.length ? free : all;
                if (from.length) at = from[Math.floor(about.chance() * from.length) % from.length].slice(0, 2);
            }
            m.perch = { for: [x, z], at };
            return at;
        };
        /** `m` flies dt s toward (tx, tz), `up` m over what is there, or over `level`; how far off it is, level. */
        const wing = (m, tx, tz, speed, up, dt, level = null) => {
            const far = Math.hypot(tx - m.x, tz - m.z), slow = speed < 3, most = slow ? 2.5 : 9.8 * LEAN / speed, bend = far > 0.05 ? bent(Math.atan2(tx - m.x, tz - m.z) - m.yaw) : 0;
            m.turn = clamp(2 * bend, -most, most);
            m.yaw = bent(m.yaw + m.turn * dt);
            m.going = Math.min(slow ? speed * Math.max(0, Math.cos(bend)) : speed, far / dt);
            m.x += m.going * dt * Math.sin(m.yaw);
            m.z += m.going * dt * Math.cos(m.yaw);
            // (It looks ahead, so as to be over what comes before it is there; and it never goes into it.)
            const ahead = Math.max(0, ...[0, 0.8, 1.6].map((s) => stand(m.x + s * m.going * Math.sin(m.yaw), m.z + s * m.going * Math.cos(m.yaw)))), want = level === null ? ahead + up : Math.max(level + up, far > 1.5 ? ahead + 0.3 : 0);
            const climb = clamp(0.8 * (want - m.y), -Math.max(1.2, 0.45 * speed), Math.max(1.2, 0.35 * speed));
            m.y = Math.max(m.y + climb * dt, level ?? stand(m.x, m.z) + 0.3);
            const rise = Math.atan2(climb, Math.max(speed, 1));
            m.air = { bank: slow ? 0 : Math.atan(speed * m.turn / 9.8), climb: rise, flap: clamp(0.22 + 2.6 * rise + (speed < 5 ? 0.7 : 0) + 0.4 * Math.max(0, Math.sin(world.time * 0.7 + placed.get(id).home.x)), 0, 1) };
            return far;
        };
        const stand = (x, z, y = 1e3) => (y > 900 ? topAt(solids, x, z, land.landAt(x, z)) : standing(solids, x, z, y, land.landAt(x, z)).y);
        return {
            get time() { return world.time; },
            get tale() { return world.tale; },
            get hour() { return world.time / 3600 % 24; },
            /** 0 by day to 1 by night. */
            get night() { return darkAt(world.time / 3600 % 24); },
            get sky() { return { grey: 0, rain: 0, snow: 0, wet: 0, cold: 0, lying: 0, ...world.sky }; },
            /** The nearest visitor, { x, z, away }, or null. */
            get visitor() { if (!about.visitor) return null; const [x, z] = about.visitor; return { x, z, away: Math.hypot(x - me().x, z - me().z) }; },
            get deer() { return deer().map(({ name, x, z, stag }) => ({ name, x, z, stag, away: Math.hypot(x - me().x, z - me().z) })); },
            get things() { return about.things.filter((t) => t.id !== id); },
            /** The thing whose id or name has `name` in it, or null. */
            thing(name) { const n = String(name).toLowerCase(); return about.things.find((t) => t.id !== id && (t.id === n || t.name.toLowerCase().includes(n) || t.id.includes(n))) ?? null; },
            /** The rails of the thing whose id or name has `name` in it, as they lie (track.js), with its `id`; or null. */
            track(name) {
                const to = placed.has(name) ? name : this.thing(name)?.id, p = placed.get(to);
                if (!p?.recipe.track) return null;
                return p.track ??= { id: to, ...laidAt(trackOf(p.recipe.track), p.me) };
            },
            ground: (x, z) => land.landAt(x, z),
            /** The top of whatever stands there, or the ground. */
            top: (x, z) => stand(x, z),
            /** How deep the stream is there, m; 0 off it. */
            water: (x, z) => Math.max(0, -land.landAt(x, z)),
            stream: (z) => ({ x: land.middle(z), half: land.halfWidth(z) }),
            covered: (x, z) => about.covered(x, z),
            blocked: (x, z) => about.blocked(x, z),
            chance: () => about.chance(),
            /** The deer come to `to` ({ x, z }) and stay by it for `seconds`, under cover if there is room; call again to keep them. */
            callDeer(to, seconds = 60) {
                const x = to?.x ?? to?.[0], z = to?.z ?? to?.[1];
                if (!Number.isFinite(x) || !Number.isFinite(z)) throw new TypeError('callDeer: say where to, { x, z }');
                if (world.herd) world.herd.called = { x, z, until: world.time + clamp(seconds, 1, 7200) };
            },
            tell: (says) => about.tell(says),
            /** Cast `spell` (spells.js) as `how` has it, { to, from, color, size, power, lasts }; whether it was. */
            cast: (spell, how = {}) => Boolean(casting.cast(spell, { ...how, key: undefined }, id)),
            /** Be heard: `what` (spells.js, NOISES), as `how` has it, { at, loud, pitch }. */
            sound: (what, how = {}) => casting.sound(what, how, id),
            distance: (a, b) => Math.hypot((a.x ?? a[0]) - (b.x ?? b[0]), (a.z ?? a[1]) - (b.z ?? b[1])),
            /**
             * Walk toward `to` ({ x, z } or [x, z]) at `speed` m/s, round what is in the way, for dt s:
             * true once there (within `near` m). It wades no deeper than `wades` m; `through`, nothing built stops it.
             */
            walk(to, speed, dt, { near = 0.4, wades = 0.5, through = false } = {}) {
                const m = me(), tx = to.x ?? to[0], tz = to.z ?? to[1], far = Math.hypot(tx - m.x, tz - m.z);
                if (m.air) m.air = null;
                if (!(far > near)) { m.going = 0; m.turn = 0; return true; }
                const way = Math.atan2(tx - m.x, tz - m.z), ok = (a, r) => { const x = m.x + r * Math.sin(a), z = m.z + r * Math.cos(a), s = standing(solids, x, z, m.y, land.landAt(x, z), Math.min(1.4, placed.get(id).tall)); return !s.blocked && land.landAt(x, z) > -wades && s.y - m.y < 0.9 && Math.abs(s.y - m.y) < 1.6; };
                let a = way;
                // (One that is shut in something, as if put there, goes straight out of it.)
                const within = through || standing(solids, m.x, m.z, m.y, land.landAt(m.x, m.z), Math.min(1.4, placed.get(id).tall)).blocked;
                // (Once it has set off round something it keeps to that side of it.)
                const side = m.side ?? 1;
                for (let k = within ? 11 : 0; k <= 10; k++) { const off = k * 0.28; if (ok(way + side * off, Math.min(0.9, far))) { a = way + side * off; break; } if (ok(way - side * off, Math.min(0.9, far))) { a = way - side * off; m.side = -side; break; } if (k === 10) { m.going = 0; m.turn = 0; return false; } }
                const bend = bent(a - m.yaw), most = speed > 2 ? 3 : 1.8;
                m.turn = clamp(3 * bend, -most, most);
                m.yaw = bent(m.yaw + m.turn * dt);
                m.going = speed * smooth(1.9, 0.5, Math.abs(bend)) * Math.min(1, 0.3 + far);
                const x = m.x + m.going * dt * Math.sin(m.yaw), z = m.z + m.going * dt * Math.cos(m.yaw), s = standing(solids, x, z, m.y, land.landAt(x, z), Math.min(1.4, placed.get(id).tall));
                if ((within || !s.blocked) && land.landAt(x, z) > -wades) { m.x = x; m.z = z; m.y = s.y; m.stride = (m.stride ?? 0) + m.going * dt; } else m.going = 0;
                return false;
            },
            /**
             * Walk round `on` (a thing, a word of its name, or { x, z }) at `speed` m/s for dt s, `off` m
             * outside it, for as long as it is called.
             */
            round(on, speed, dt, { off = 1 } = {}) {
                const m = me(), to = typeof on === 'string' ? this.thing(on) : on?.id ? this.thing(on.id) : on;
                placed.get(id).lost = to ? null : `there is no ${JSON.stringify(on)} to walk round`;
                if (!to) return false;
                if (![to.x, to.z, speed, off].every(Number.isFinite) || typeof dt !== 'number') throw new TypeError("round: say round what, a thing's name or { x, z }, how fast, m/s, dt, and { off: m outside it }");
                const p = placed.get(to.id), [wide, , deep] = p?.size ?? [0, 0, 0], X = wide / 2 + off, Z = deep / 2 + off, cut = 0.45 * Math.min(X, Z), yaw = to.yaw ?? 0, c = Math.cos(yaw), s = Math.sin(yaw);
                // (Eight corners: those of a box about it, each cut off.)
                const way = [[X, Z - cut], [X - cut, Z], [cut - X, Z], [-X, Z - cut], [-X, cut - Z], [cut - X, -Z], [X - cut, -Z], [X, cut - Z]].map(([x, z]) => [to.x + x * c + z * s, to.z + z * c - x * s]);
                if (!(m.corner >= 0 && m.corner < 8)) m.corner = way.map((at, k) => [Math.hypot(at[0] - m.x, at[1] - m.z), k]).sort((a, b) => a[0] - b[0])[0][1];
                // (One that begins inside it, between a table and its bench, comes straight out.)
                const dx = m.x - to.x, dz = m.z - to.z, inside = Math.abs(dx * c - dz * s) < X - 0.6 * off && Math.abs(dz * c + dx * s) < Z - 0.6 * off;
                // (What stands in one corner is gone past to the next.)
                if (this.walk(way[m.corner], speed, dt, { near: 0.5, through: inside }) || about.blocked(...way[m.corner])) m.corner = (m.corner + 1) % 8;
                return true;
            },
            /**
             * Fly toward `to` at `speed` m/s for dt s, `up` m over what is under it, in curves as wide as
             * one so fast must take: true once as near as they let it come. me.air is how it lies in the air.
             */
            fly(to, speed, dt, { up = 10 } = {}) {
                const m = me(), tx = to?.x ?? to?.[0], tz = to?.z ?? to?.[1];
                if (![tx, tz, speed, up].every(Number.isFinite) || speed <= 0) throw new TypeError('fly: say where to, { x, z }, how fast, m/s, dt, and { up: m over the ground }');
                return wing(m, tx, tz, Math.min(speed, 40), clamp(up, 0.3, 200), dt) < Math.max(1, 1.3 * speed * speed / (9.8 * LEAN));
            },
            /** Go round over `to` in a ring `wide` m from it, rising and falling a little about `up` m over the ground. */
            circle(to, { wide = 20, up = 15, speed = 8 } = {}, dt = MOMENT) {
                const m = me(), cx = to?.x ?? to?.[0], cz = to?.z ?? to?.[1];
                if (![cx, cz, wide, up, speed].every(Number.isFinite) || speed <= 0 || typeof dt !== 'number') throw new TypeError('circle: say round what, { x, z }, then { wide, up, speed }, then dt');
                m.round ??= about.chance() < 0.5 ? -1 : 1;
                const r = Math.max(wide, 1.1 * speed * speed / (9.8 * LEAN)), a = Math.atan2(m.x - cx, m.z - cz) + m.round * Math.min(0.9, 1.6 * speed / r);
                wing(m, cx + r * Math.sin(a), cz + r * Math.cos(a), speed, up * (1 + 0.15 * Math.sin(world.time * 0.13 + cx + m.round)), dt);
            },
            /** Come down on `to`, on the ground there or the top of what stands there: true once it stands. */
            alight(to, speed, dt) {
                const m = me(), ax = to?.x ?? to?.[0], az = to?.z ?? to?.[1];
                if (![ax, az, speed].every(Number.isFinite) || speed <= 0) throw new TypeError('alight: say where, { x, z }, how fast, m/s, and dt');
                const [tx, tz] = perch(m, ax, az), far = Math.hypot(tx - m.x, tz - m.z), top = Math.max(0, stand(tx, tz)), over = m.y - top;
                if (far < 0.25 && Math.abs(over) < 0.25) { Object.assign(m, { x: tx, y: top, z: tz, going: 0, turn: 0, air: null }); return true; }
                // (It slows as it comes, and sinks the last of the way.)
                const pace = Math.min(speed, 0.5 + 0.7 * far);
                wing(m, tx, tz, pace, clamp(0.35 * far - 0.4, 0, 30), dt, top);
                return false;
            },
            /**
             * Be on `on` (a thing, or a word of its name) at `place`, the name of one of its places (bodies.js)
             * or [x, y, z] as it measures, and go where it goes, turned as it is and by `yaw` more: false, and
             * it is where it was, if there is no such thing. To be called each step. A seat that is taken is
             * no one else's: they have the next that is free ('seat': any), or none.
             */
            ride(on, place, how) {
                // (Told only of the place, it is the nearest thing with such a place that is meant.)
                if (place && typeof place === 'object' && !Array.isArray(place)) { how = place; place = undefined; }
                const { yaw = 0, lies = false } = how ?? {}, m = me(), mine = placed.get(id), n = String(on?.id ?? on).toLowerCase();
                let to = about.things.find((t) => t.id === n && t.id !== id) ?? (on && this.thing(on.id ?? on));
                if (!to && place === undefined) {
                    const has = (t) => Object.keys(placesOn(placed.get(t.id).recipe)).some((name) => name === n || (/^seat/.test(n) && /^seat/.test(name)));
                    to = about.things.filter((t) => t.id !== id && has(t)).sort((a, b) => this.distance(a, m) - this.distance(b, m))[0];
                    place = n;
                }
                mine.lost = to ? null : `there is no ${JSON.stringify(on?.id ?? on)}: first the name of the thing, then the place on it, as world.ride('table', 'seat')`;
                if (!to) return false;
                const { me: its, recipe } = placed.get(to.id), places = placesOn(recipe), names = Object.keys(places), seats = names.filter((name) => /^seat/.test(name));
                if (typeof place === 'string' && /^seat/.test(place) && seats.length) {
                    const taken = new Set([...placed].filter(([other, p]) => other !== id && p.me.riding?.on === to.id).map(([, p]) => p.me.riding.place));
                    const own = m.seatOf?.on === to.id && m.seatOf.asked === place ? m.seatOf.place : place, free = [own, ...seats].find((name) => seats.includes(name) && !taken.has(name));
                    if (!free) { mine.lost = `every seat on ${to.name} (${to.id}) is taken: it has ${seats.length}`; return false; }
                    m.seatOf = { on: to.id, asked: place, place: free };
                    place = free;
                }
                const spot = Array.isArray(place) ? { at: place } : places[place ?? names[0]], at = spot?.at;
                if (!at || at.length !== 3 || !at.every(Number.isFinite)) throw new Error(`ride: ${to.name} (${to.id}) has no place ${JSON.stringify(place)}; ${names.length ? `it has ${names.join(', ')}, or` : 'say'} where on it, [x, y, z] as it measures`);
                if (!Number.isFinite(yaw)) throw new TypeError('ride: its yaw is a number, radians round from the way what it rides faces');
                m.riding = { on: to.id, at: [...at], yaw: yaw + (spot.yaw ?? 0), ...(typeof place === 'string' ? { place } : {}), ...(lies ? { lies } : {}) };
                // (It sits where one sits, and gets up when it leaves.)
                if (spot.seat !== undefined && placed.get(id).recipe.beast?.upright) m.seat = m.riding.seat = spot.seat;
                Object.assign(m, { going: 0, turn: 0, air: null });
                aboard(m, its);
                return true;
            },
            /** Stand still, turning to face `to` if it is given. In the air, it hangs there. */
            stand(dt, to = null) {
                const m = me();
                if (m.air) m.air = { bank: 0, climb: 0, flap: 1 };
                m.going = 0;
                m.turn = to ? clamp(3 * bent(Math.atan2((to.x ?? to[0]) - m.x, (to.z ?? to[1]) - m.z) - m.yaw), -1.8, 1.8) : 0;
                m.yaw = bent(m.yaw + m.turn * dt);
            },
        };
    };

    /** What is seen of each thing and where it stands, { made, place }, and what the mason (mason.js) has worked out of it. */
    const looks = new Map(), measured = new Map();

    /** `kit`, a call of which that goes wrong makes nothing and is let be. */
    const forgiving = (kit) => new Proxy(kit, {
        get: (k, name) => (name in k && typeof k[name] !== 'function' ? k[name] : (...given) => {
            try { return k[name](...given.map((v) => (typeof v === 'function' ? (inner, ...more) => v(inner === k || typeof inner?.box === 'function' ? forgiving(inner) : inner, ...more) : v))); } catch { return undefined; }
        }),
    });

    /** The thing `id` begun anew as `at` has it: { code, made: its recipe, place }; `rough`, as much of it as goes right. */
    const begun = (land, id, { x, y, z, yaw, seed, does }, rough = false) => {
        const code = things[id](), roles = Object.keys(does ?? {});
        // (One that nothing has go about is where it was put; and one that only has doors to open is always there.)
        code.stands = !code.step && !roles.some((r) => ROLES[r]?.goes);
        code.stays = code.stands && !roles.includes('drives') && !roles.includes('carried');
        if (roles.length) {
            // (What it has to do with may have been taken away since: then it does nothing about it.)
            const wrong = wrongWithDoes(does);
            if (wrong) throw new Error(wrong);
            code.step = stepWith(does, code.step, () => placed.get(id));
            if (does.answers) code.minds = true;
        }
        const c = Math.cos(yaw), s = Math.sin(yaw), base = y ?? Math.max(0, land.landAt(x, z));
        const { kit, recipe } = createKit({ seed, water: -base, ground: (lx, lz) => land.landAt(x + lx * c + lz * s, z + lz * c - lx * s) - base });
        // (What only makes something happen has nothing to be seen.)
        if (typeof code.look !== 'function' && !code.step) throw new Error('there is no look(kit): every thing that does nothing has one, that makes what is seen of it');
        if (rough) { try { code.look?.(forgiving(kit)); } catch { /* (As far as it came.) */ } } else code.look?.(kit);
        const made = recipe();
        if (!made.makes.length && !made.beast && !made.airs && !code.step) throw new Error('look(kit) made nothing: call the kit\'s makers in it');
        return { code, made, place: { x, y: base, z, yaw } };
    };

    /** Take up the thing `id` as `at` has it: its code, its looks, where it is solid. */
    const take = (id, at) => {
        const { land, solids } = about, { code } = begun(land, id, at), { made, place } = looks.get(id), { solid, feet, triangles, hangs, shut, strays, size: wide } = measured.get(id), was = world.things[id];
        const size = made.beast ? kindOf(made.beast).size(made.beast) : wide;
        const me = world.things[id] = was ?? { ...place };
        // (One that stands is where it was put; one that goes about is where it has got to.)
        if (code.stays) Object.assign(me, place);
        // (What can be carried is set down on the table or the shelf that is there.)
        if (!was && at.does?.carried) { const ground = Math.max(0, land.landAt(me.x, me.z)); me.y = Math.max(me.y, standing(solids, me.x, me.z, ground + ONTO, ground, 0.1).y); }
        const p = { name: at.name, me, code, recipe: made, solid, feet, size, triangles, hangs, shut, strays, does: at.does, home: place, tall: Math.min(2, Math.max(0.4, size[1])), view: null, fault: null, spent: 0, steps: 0 };
        placed.set(id, p);
        // (What rolls lies on its wheels; and what was flying when it was last seen comes down.)
        if (!made.beast && at.does?.drives && !at.does.pulled && !at.does.runs && (at.does.drives.how === 'roll' || goesOnWheels(made)) && !me.air) Object.assign(me, liesOn(made, size, me, floorBut(solid)));
        if (me.air && at.does?.drives && !at.does.circles) p.flown = true;
        if (!made.beast) solids.push(solid);
        p.view = viewOf(id);
        if (!was && code.start) code.start(me, p.view);
        const wrong = wrongWithMe(me);
        if (wrong) throw new Error(`after start(), ${wrong}`);
    };

    /** What the thing whose solid is `own` would stand on: the ground, or what else is there. */
    const floorBut = (own) => { const others = about.solids.filter((s) => s !== own); return (x, z) => Math.max(0, topAt(others, x, z, about.land.landAt(x, z))); };
    /** What `p` flew is left in the air: s on it is lower, going round as what has wings must, till it stands: then true. */
    const settles = (p, s) => {
        const { me } = p, floorAt = floorBut(p.solid), winged = planesOn(p.recipe);
        for (let dt = MOMENT; s > 1e-6; s -= dt) {
            dt = Math.min(dt, s);
            const low = floorAt(me.x, me.z), over = me.y - low, speed = winged ? clamp(6 + 0.4 * over, 6, 16) : 0;
            me.yaw = bent(me.yaw + (winged ? 0.35 * dt : 0));
            me.x = clamp(me.x + speed * dt * Math.sin(me.yaw), -500, 500);
            me.z = clamp(me.z + speed * dt * Math.cos(me.yaw), -500, 500);
            me.going = speed;
            me.turn = winged ? 0.35 : 0;
            const sinks = clamp(0.5 * over, 0.6, 5) * dt;
            if (over <= sinks) { Object.assign(me, liesAt(p), { going: 0, turn: 0, air: null }); return true; }
            me.y -= sinks;
            me.air = { bank: winged ? Math.atan(speed * 0.35 / 9.8) : 0, climb: winged ? -0.12 : 0, flap: 0 };
        }
        return false;
    };
    /** How `p`, that goes on wheels, lies where it is. */
    const liesAt = (p) => liesOn(p.recipe, p.size, p.me, floorBut(p.solid));

    /** A thing's own turn: one that fails stands still from then on, and is told of. */
    const turn = (id, p, seconds, how) => {
        const by = about.driven[id], inWay = about.solids.indexOf(p.solid);
        if (by) {
            // (It goes as its driver has it, and from there goes on by itself when it is let go.)
            const { x, y, z, yaw, going = 0, turn = 0, tilt = 0, roll = 0, steer, air = null, work } = by, home = p.me.home && { home: { ...p.me.home, x, z } };
            if (p.me.riding?.seat !== undefined) delete p.me.seat;
            delete p.me.riding;
            Object.assign(p.me, { x, y, z, yaw: bent(yaw), going, turn, air, ...(tilt || roll || p.me.tilt || p.me.roll ? { tilt, roll } : {}), ...(steer === undefined ? {} : { steer }), ...(work && p.recipe.levers ? { work: workOf(p.recipe, work) } : {}), stride: (p.me.stride ?? 0) + going * seconds, head: 0, look: 0, pose: null, lie: false, shown: true, to: null, ...home });
            p.flown = !!air;
            p.led = true;
            rolls(p.me, p.recipe);
            strides(p.me, p.recipe);
            // (What is worked where it stands stays in the way.)
            if (inWay >= 0 && p.does?.drives?.how !== 'work') about.solids.splice(inWay, 1);
            return;
        }
        // (Let go in the air, it comes down first: on its wings, or gliding round till it is on the ground.)
        if (p.flown && !p.fault) {
            const beats = p.recipe.bird || p.recipe.beast?.wings;
            if (beats && how === 'step' && !p.does?.circles && !p.view.alight(p.me, 7, seconds)) return;
            if (!beats && !settles(p, Math.min(seconds, 60))) return;
            p.flown = false;
        }
        // (Left on the ground, what has wheels stands on them there.)
        if (p.led) {
            p.led = false;
            if (!p.recipe.beast && !p.recipe.bird && !p.does?.pulled) Object.assign(p.me, { going: 0, turn: 0 }, goesOnWheels(p.recipe) && !p.me.air ? { ...liesAt(p), steer: 0 } : {});
        }
        if (p.fault || !p.code[how]) return;
        if (casting.still(id)) { p.me.going = p.me.turn = 0; return; }
        try {
            const t = Date.now();
            if (p.me.riding?.seat !== undefined) delete p.me.seat;
            delete p.me.riding;
            // (It may ask after its parts before it has moved any.)
            p.me.parts ??= {};
            p.code[how](p.me, p.view, seconds);
            if (p.me.parts && !Object.keys(p.me.parts).length) delete p.me.parts;
            delete p.me.pressed;
            delete p.me.struck;
            p.spent += Date.now() - t;
            p.steps++;
            const { pose } = p.me, wrong = wrongWithMe(p.me) ?? (pose && p.recipe.beast?.upright && !POSES.includes(pose) ? `a figure has no pose ${pose}; it has ${POSES.join(', ')}` : null) ?? wrongWithPanel(p.me.panel);
            if (wrong) throw new Error(`after ${how}(), ${wrong}`);
            // (No button does nothing: one its own code does not heed says its label to the keeper.)
            if (p.me.panel?.buttons && !p.code.heeds) p.me.panel.buttons = p.me.panel.buttons.map(([label, says]) => [label, says || label]);
            // (What goes about is in nobody's way: only what stands where it was put is.)
            const at = about.solids.indexOf(p.solid);
            if (at >= 0 && Math.hypot(p.me.x - p.home.x, p.me.y - p.home.y, p.me.z - p.home.z) > 0.2) about.solids.splice(at, 1);
        } catch (e) {
            p.fault = String(e?.stack || e);
            // (What it spoilt of itself is as it was put there.)
            if (wrongWithMe(p.me)) { for (const k of Object.keys(p.me)) delete p.me[k]; Object.assign(p.me, p.home); }
            p.me.going = 0;
        }
    };

    const moment = (dt) => {
        world.time += dt;
        for (const rule of Object.values(rules)) rule.step(world, dt, about);
        for (const [id, p] of placed) turn(id, p, dt, 'step');
        casting.go();
        // (Whatever rides is where what it rides has got to, and so is what rides on that.)
        for (let k = 0; k < 2; k++) for (const { me } of placed.values()) { const on = me.riding && placed.get(me.riding.on); if (on) aboard(me, on.me); }
    };
    /** Let s seconds go by: lived through, or if they are many passed over, all but the last of them. */
    const go = (s) => {
        if (s <= LIVED) { for (let left = s; left > 1e-6; left -= MOMENT) moment(Math.min(MOMENT, left)); return; }
        const visitor = about.visitor;
        about.visitor = null;
        const slice = Math.max(SLICE, s / SLICES);
        for (let left = s - SETTLES; left > 1e-6; left -= slice) {
            const dt = Math.min(slice, left);
            world.time += dt;
            for (const rule of Object.values(rules)) rule.pass(world, dt, about);
            for (const [id, p] of placed) turn(id, p, dt, 'pass');
            casting.go();
        }
        about.visitor = visitor;
        for (let k = 0; k < SETTLES / MOMENT; k++) moment(MOMENT);
    };

    const sound = () => { const wrong = wrongIn(world, about.meadow); if (wrong) throw new Error(wrong); };
    const faults = () => [...placed].filter(([, p]) => p.fault).map(([id, p]) => ({ id, error: p.fault }));
    const moving = () => { const { grass, tale, ...rest } = world; return { ...rest, faults: faults() }; };
    const whole = () => ({ ...world, faults: faults() });

    /** fn(id, at) of each thing in `places`; an error in one tells which it was. */
    const each = (places, fn) => {
        for (const [id, at] of Object.entries(places)) {
            try { fn(id, at); }
            catch (e) { const error = new Error(String(e?.stack || e)); error.thing = id; throw error; }
        }
    };

    const asked = {
        /** What is seen of each thing at its place, for the mason: { id: { made, place } }. Asked once, before the first open(). */
        looks({ course, places, rough }) {
            const land = createLand(course);
            each(places, (id, at) => { const { made, place } = begun(land, id, at, rough); looks.set(id, { made, place }); });
            return Object.fromEntries(looks);
        },
        /** Take up a world (null: begin one, by `seed`) on the land its course makes, with the things at their places and `bodies`, what the mason made of each (those it has been told it keeps). `bears` is what its meadow can bear, as an open() on the same course told. */
        open({ state, course, seed, places, bodies, bears }) {
            for (const [id, b] of Object.entries(bodies)) measured.set(id, b);
            world = state ?? { time: FIRST, chance: seed >>> 0, tale: [] };
            delete world.faults;
            world.things ??= {};
            about = aboutOf(course, bears);
            placed = new Map();
            casting = about.casting = createCasting({ world, placed, top: (x, z) => Math.max(0, topAt(about.solids, x, z, about.land.landAt(x, z))) });
            for (const id of Object.keys(world.things)) if (!places[id]) delete world.things[id];
            each(places, take);
            for (const rule of Object.values(rules)) rule.begin(world, about);
            sound();
            return { world: whole(), bears: { can: about.meadow.can, edge: about.meadow.edge }, recipes: Object.fromEntries([...placed].map(([id, p]) => [id, p.recipe])) };
        },
        /**
         * Go on s seconds with the visitor at `visitor`, and what visitors are or drive where they have it, `driven`;
         * `pressed` is what was pressed on panels, [[id, label]], and `casts` what visitors have cast, [{ spell, from, to, key, ... }].
         * `all` asks for all of the world, not only what moves.
         */
        go({ seconds, visitor, driven = {}, pressed = [], casts = [], all }) {
            about.visitor = visitor;
            about.driven = driven;
            for (const [id, label] of pressed) if (world.things[id]) world.things[id].pressed = label;
            // (One that cannot be cast is none: what it was cast at may be gone.)
            for (const { spell, by, ...how } of casts) try { casting.cast(spell, how, placed.has(by) ? by : 'visitor'); } catch { /* */ }
            go(seconds);
            sound();
            return all ? whole() : moving();
        },
        /** The things `ids` are there no more; the rest goes on as it was. */
        without({ ids }) {
            for (const id of ids) {
                const at = about.solids.indexOf(placed.get(id)?.solid);
                if (at >= 0) about.solids.splice(at, 1);
                placed.delete(id);
                delete world.things[id];
                delete about.driven[id];
            }
            return whole();
        },
        /**
         * Try it on this world, which is spoilt by it: a day and a night of it,
         * someone come close, and a week with nobody there. `of` is the thing
         * the trial is for, if it is for one: what it did is told (trial.js).
         */
        trial({ of: id, from = null, brief = false }) {
            const names = deer().map((d) => d.name).join(), on = (says) => {
                sound();
                if (deer().map((d) => d.name).join() !== names) throw new Error(`${says}, the deer were not the same deer`);
                for (const { id: of, error } of faults()) { const e = new Error(error); e.thing = of; e.when = says; throw e; }
            };
            return report({ id, world, about, placed, go, on, from, brief });
        },
    };

    onmessage = ({ data: { id, ask, ...more } }) => {
        // (The hills come first of all, before anything is asked.)
        if (ask === 'hills') { setHills(more.heights, more.over); return; }
        try { postMessage({ id, got: asked[ask](more) }); }
        catch (e) { postMessage({ id, error: String(e?.stack || e), thing: e?.thing ?? null, when: e?.when ?? null }); }
    };
    for (const [name, rule] of Object.entries(rules)) for (const part of ['begin', 'step', 'pass']) {
        if (typeof rule?.[part] !== 'function') throw new Error(`the rule ${name} has no ${part}(world, ...)`);
    }
    postMessage({ up: true });
}
