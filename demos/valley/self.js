// self.js — who one is in the valley, and how one goes about in it: on one's
// own feet, as any thing that is there, or on one and driving it. What one is
// or drives goes here at once as the keys say, and the world has it where one
// has it (hub.js, core.js); what it draws comes after it here too.
import { beastEye } from "/app/make/beast.js";
import { placesOn } from "/app/make/bodies.js";
import { carriedAlong } from "/app/world/aboard.js";
import { DRAUGHTS, comesTo, drunkToo, wornOff } from "/app/world/draughts.js";
import { hoverOn, hoversOn, planesOn } from "/app/world/flight.js";
import { enteredAt, leadsTo } from "/app/world/gates.js";
import { climbed, holdOf, laddersAt } from "/app/world/ladders.js";
import { strides } from "/app/world/limbs.js";
import { ridden, rideFrom, slidesAt } from "/app/world/slides.js";
import { behindOf, hitchOf, tipOf, trails } from "/app/world/roles.js";
import { fullAt, standing, topAt } from "/app/world/solid.js";
import { createWorkings } from "/app/workings.js";
import { bouncerAt, thrownUp } from "/app/world/bounces.js";
import { aimsAt, muzzleIn } from "/app/world/levers.js";
import { turned as about } from "/app/world/turns.js";
import { goesOnWheels, liesOn, placeOn, rollOn, rolls } from "/app/world/wheels.js";
import { spins } from "/app/world/works.js";

const bent = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** One's own: how high one's eyes are, m, and how fast one walks and runs, m/s. */
const EYE = 1.6, WALK = 1.8, RUN = 5;
/** How fast things go that nobody has said it of, by how they go. */
const PACES = { walk: [1.6, 6], roll: [1.5, 5], fly: [7, 16], sail: [2, 6] };
/** m within which one can get on a thing, from its side; how high over the ground one can fly. */
const REACH = 2.2, HIGHEST = 160;
/** m up, at the most, a train is that one can get on: on its trestle it goes by overhead. */
const OVERHEAD = 10;
/** What of its pace a plane leaves the ground at, and goes at the least in the air; and how fast it climbs and dives, m/s. */
const LIFTS = 0.6, SLOWEST = 0.65, CLIMBS = 8, DIVES = 14;
/** How fast one leaps up, m/s; m over what is under one that one falls from; and how fast one falls at the most, m/s. */
const LEAP = 4.4, FALLS = 0.9, FASTEST = 14;
/** s a driver's view stays where it was turned to, before it goes round behind again. */
const LOOKS = 2;
/** How far over where one looks a gun is laid that one sees from behind, and so from above it. */
const AIMS = 0.16;

/** One in `place` (place.js). */
export function createSelf(place) {
    const { host, cam, land, things } = place, all = new Map();
    /** What one is: the thing `as`, or on the thing `on` at `seat`; and how one goes, if otherwise than is usual. */
    const self = { as: null, on: null, seat: null, how: null, speed: null, run: null, eye: null };
    /** How far one swings what one sits on and swings, 1 as it does by itself. */
    let push = 1;
    const swings = (id) => { const sways = id && self.seat && host.world.things[id]?.sways, on = sways && placesOn(host.recipes[id])[self.seat]?.part; return on && (on === sways.part || on.startsWith(`${sways.part} `)) ? on : null; };
    let behind = false, off = 0, turned = null, leant = null, view = null, rested = 0;
    /** What one carries, and what one has just put down, by id, each where one has it; and how far one's hand is thrust out, 0 to 1. */
    const own = new Map();
    let carries = null, thrust = 0;
    /** What one has drunk, { gives: s left } (world/draughts.js); how big one is by it, times as big; and how fast one goes up in a leap, m/s, or null. */
    let drunk = {}, size = 1, leaps = null;
    /** s till a portal takes one again. */
    let gated = 0;
    /** The ladder one is on (world/ladders.js), or null. */
    let climbs = null;
    /** What one slides down on (world/slides.js), or null. */
    let slid = null;

    const there = (id) => Boolean(id && host.things[id] && host.recipes[id]);
    const winged = (id) => Boolean(host.recipes[id]?.bird || host.recipes[id]?.beast?.wings);
    /** What goes when one drives `id`: what draws it, if something does. */
    const leads = (id) => { for (let k = 0, by; k < 4 && (by = host.things[id]?.does?.pulled?.by) && there(by); k++) id = by; return id; };
    const held = () => self.as ?? self.on;
    /** The thing one has in hand, or null: none, if one is only carried. */
    const driven = () => (held() && self.how !== 'ride' ? leads(held()) : null);
    const wayOf = (id) => { const d = host.things[id]?.does?.drives, how = self.how ?? d?.how ?? (winged(id) ? 'fly' : 'walk'), [walk, run] = PACES[how] ?? PACES.walk; return { how, speed: self.speed ?? d?.speed ?? walk, run: self.run ?? d?.run ?? run }; };
    /** Whether `id` flies on wings by an engine, and only as fast as it must; or hangs from a rotor. */
    const planes = (id) => !winged(id) && planesOn(host.recipes[id]), hovers = (id) => hoversOn(host.recipes[id]);
    const motors = (id) => wayOf(id).how === 'roll' && goesOnWheels(host.recipes[id]) || planes(id) || hovers(id);
    /** How wide, high and deep the thing `id` is by itself. */
    const boxOf = (id) => { const b = things.shown.get(id)?.body?.box; return b ? [b[3] - b[0], b[4] - b[1], b[5] - b[2]] : [1.8, 1.4, 4]; };
    /** One's view goes round with what one drives, and back behind it when one has not looked about for a while. */
    const follow = (me, yaw, dt) => {
        if (view !== null && Math.abs(bent(cam.yaw - view)) > 1e-4) rested = 0; else rested += dt;
        cam.yaw -= bent(me.yaw - yaw);
        if (rested > LOOKS && Math.abs(me.going) > 1) cam.yaw += bent(Math.PI - me.yaw - cam.yaw) * Math.min(1, 1.6 * dt);
        view = cam.yaw;
    };
    /** How long and high the thing `id` is, as it was put there. */
    const sizeOf = (id) => {
        const b = host.recipes[id]?.beast, box = things.shown.get(id)?.body?.solid?.box, home = things.shown.get(id)?.body?.home;
        if (b) return { long: b.upright ? 0.4 * b.high : b.long ?? 1.25 * b.high, high: b.high };
        return box && Number.isFinite(box[0]) && box[3] > box[0] ? { long: Math.max(box[3] - box[0], box[5] - box[2]), high: Math.max(0.1, box[4] - home.y) } : { long: 1, high: 1 };
    };
    const mine = (id) => id === self.as || id === self.on || all.has(id) || own.has(id);
    /** What is in one's way: all that stands but what one has with one. */
    const others = () => things.solidsBut(mine);
    const rises = (keys) => (keys.has(' ') ? 1 : 0) - (keys.has('x') ? 1 : 0);
    const workings = createWorkings(place, { own, others, boxOf: (id) => bulkOf(id) });
    /** How wide, high and deep the thing `id` is, whatever it is. */
    const bulkOf = (id) => { const { long, high } = sizeOf(id), { beast, bird } = host.recipes[id]; return beast || bird ? [0.4 * long, high, long] : boxOf(id); };
    /** Whether the keys work the arm of what one drives, that goes too, and whether one saw it from behind before; and whether they work the levers of `id` now. */
    let arm = false, was = false;
    /** Whether `id` lifts as it is driven, with the same keys: a fork lift. */
    const lifts = (id) => Boolean(id && host.recipes[id]?.spots?.forks && host.recipes[id].levers?.raise && wayOf(id).how === 'roll');
    const laidBy = (id) => Boolean(muzzleIn(host.recipes[id]));
    /** Whether `id` is a gun that is driven, and laid by looking meanwhile: a tank. */
    const armed = (id) => Boolean(id && host.recipes[id]?.levers && laidBy(id) && wayOf(id).how === 'roll');
    const worksNow = (id) => Boolean(id && host.recipes[id]?.levers) && (arm || wayOf(id).how === 'work');
    /** What one does who touches the thing `t` with E, in a word, or null if it heeds no touch: by its roles, or by its own code. */
    const touched = (t) => (t.does?.answers ? { falls: 'push over', swings: 'strike', spins: 'spin', opens: 'open', lights: 'touch', launches: 'launch' }[t.does.answers.how] : t.does?.plays ? 'start or stop' : t.does?.casts?.touched ? 'touch' :/\bpressed\s*===?\s*['"`]touch['"`]/.test(t.text ?? '') ? 'touch' : null);

    /** What one carries goes with one's right hand, dt s on: held by its middle if it is long, and by its foot if it is not. */
    const carry = (dt) => {
        thrust *= Math.exp(-7 * dt);
        workings.fall(dt);
        // (What one let go of is kept till the world has gone a step with it there, however long that takes.)
        for (const [id, it] of own) if (id !== carries && (it.until -= dt) < 0 && (!it.left || host.far || !there(id) || (it.told && it.told !== host.world))) own.delete(id);
        if (carries && !there(carries)) { own.delete(carries); carries = null; }
        if (!carries) return;
        const [, high] = boxOf(carries), { grip: hilt, tip } = host.recipes[carries].spots ?? {}, long = high > 0.8, grip = hilt ? hilt.at[1] : long ? Math.min(0.55 * high, 1) : 0.22 * high, yaw = Math.PI - cam.yaw;
        // (What has a hilt is swung by it, and what stands on its point is held the other way up.)
        const tilt = hilt ? clamp(0.75 - 0.5 * cam.pitch + 0.9 * thrust, -1, 2) + (tip && tip.at[1] < hilt.at[1] ? Math.PI : 0) : clamp((long ? 0.1 : 0.55) - 0.7 * cam.pitch * (long ? 0.3 : 1) + 0.55 * thrust, -1.2, 1.5);
        const fx = Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), out = 0.52 + 0.16 * thrust, side = long ? 0.36 : 0.27, hand = [cam.eye[0] + out * fx - side * fz, cam.eye[1] - (long ? 0.4 : 0.3) + 0.3 * Math.sin(cam.pitch), cam.eye[2] + out * fz + side * fx];
        own.set(carries, { ...host.world.things[carries], x: hand[0] - grip * Math.sin(tilt) * fx, y: hand[1] - grip * Math.cos(tilt), z: hand[2] - grip * Math.sin(tilt) * fz, yaw, tilt, roll: 0, going: 0, turn: 0, air: null, shown: true, now: true });
    };
    /** Put down what one carries, before one's feet, where it stays till the world has it there. */
    const lay = () => {
        const id = carries;
        carries = null;
        if (!id || !there(id)) return;
        const x = cam.eye[0] + 0.8 * Math.sin(cam.yaw), z = cam.eye[2] - 0.8 * Math.cos(cam.yaw);
        own.set(id, { ...host.world.things[id], x, y: Math.max(0, topAt(others(), x, z, land.landAt(x, z))), z, yaw: Math.PI - cam.yaw, tilt: 0, roll: 0, going: 0, turn: 0, air: null, now: true, until: 0.6, left: true });
    };
    /** Let go of what one drove, and of all it draws, where one has it: from there it goes on by itself, once the world has it there. */
    const letGo = () => {
        for (const [id, it] of all) own.set(id, { ...it, until: host.far ? 0.6 : 0, left: true, told: null });
        all.clear();
    };
    /** Take in hand again what one has only just let go of. */
    const takeBack = () => {
        const id = driven();
        for (const [other, it] of own) if (id && it.left && leads(other) === id) { own.delete(other); all.set(other, it); }
    };

    /** On to what comes after the thing `id`, all that it draws. */
    const draw = (id, me, depth = 0) => {
        for (const [other, t] of Object.entries(host.things)) if (t.does?.pulled?.by === id && depth < 5 && there(other)) {
            const it = all.get(other) ?? { ...host.world.things[other], now: true }, at = { ...me, wide: Math.max(sizeOf(id).long, 0.1), behind: behindOf(host.recipes[id]) };
            all.set(other, it);
            trails(it, at, { ...hitchOf(host.recipes[other], at), ...t.does.pulled }, (x, z) => Math.max(0, land.landAt(x, z)));
            rolls(it, host.recipes[other]);
            draw(other, it, depth + 1);
        }
    };

    /** The thing in hand goes on dt s as the keys say. */
    const drive = (id, dt, keys, f, r, tread) => {
        const { how, speed, run } = wayOf(id), me = all.get(id) ?? { ...host.world.things[id], going: 0, turn: 0, now: true }, { high } = sizeOf(id), solids = others(), tall = clamp(high, 0.3, 1.9);
        all.set(id, me);
        Object.assign(me, { riding: null, seat: null, pose: null, head: 0, look: 0, lie: false, shown: true });
        const fast = keys.has('shift') ? run : speed, way = f || r ? Math.atan2(Math.sin(cam.yaw) * f + Math.cos(cam.yaw) * r, -Math.cos(cam.yaw) * f + Math.sin(cam.yaw) * r) : me.yaw, bend = bent(way - me.yaw);
        const floor = (x, z) => { const s = standing(solids, x, z, me.y, tread(x, z), tall); return { ...s, y: Math.max(s.y, host.recipes[id].works?.skims ? 0 : -0.55 * high) }; };
        const climbs = rises(keys) + f * Math.sin(cam.pitch) * (Math.abs(cam.pitch) > 0.12 ? 1 : 0);
        const plane = how === 'fly' && planes(id), hangs = how === 'fly' && hovers(id), yaw0 = me.yaw;
        if (how === 'fly' && !hangs && !me.air &&(plane ? me.going > LIFTS * speed && (climbs > 0.1 || me.going > 0.95 * speed) : climbs > 0.1 || !winged(id))) Object.assign(me, { air: { bank: 0, climb: 0, flap: 1 }, up: plane ? 1.5 : me.up, steer: 0 });
        if (worksNow(id)) {
            const was = me.work?.turn ?? 0;
            Object.assign(me, { going: 0, turn: 0, air: null });
            // (One that has nothing to let out is raised by W and S too.)
            workings.go(id, me, dt, { turn: r, reach: f, raise: rises(keys) || (host.recipes[id].levers.reach ? 0 : f) });
            // (One sits on what goes round.)
            if (host.recipes[id].levers.turn) { cam.yaw -= (me.work.turn ?? 0) - was; view = cam.yaw; }
        } else if (how === 'roll' || (plane && !me.air)) {
            // (Its forks go in under a thing, and over it: only what is behind them is stopped by it.)
            const size = lifts(id) ? [...boxOf(id).slice(0, 2), 2 * placesOn(host.recipes[id]).forks.at[2] - 0.2] : boxOf(id);
            rollOn(me, dt, { gas: f, turn: r, brake: keys.has(' ') && !plane && !lifts(id), speed: plane ? run : fast, fastest: run, recipe: host.recipes[id], size, floor, wet: host.world.sky?.wet ?? 0 });
            // (A gun is laid to where one looks, whichever way what bears it goes.)
            if (armed(id)) workings.go(id, me, dt, aimsAt(host.recipes[id], me.work, bent(Math.PI - cam.yaw - me.yaw), cam.pitch + (behind ? AIMS : 0)), true); else follow(me, yaw0, dt);
            if (lifts(id)) workings.go(id, me, dt, { raise: rises(keys) }, true);
        } else if (hangs) {
            const lowAt = (x, z) => Math.max(0, standing(solids, x, z, me.y, land.landAt(x, z), tall).y), low = lowAt(me.x, me.z);
            const [dx, dz] = hoverOn(me, dt, { f, r, rise: rises(keys), look: Math.PI - cam.yaw, fast, works: host.recipes[id].works, low });
            if (!fullAt(solids, me.x + dx, me.z + dz, me.y + 0.3, me.y + tall)) { me.x += dx; me.z += dz; } else me.drift = [0, 0];
            if (me.air) me.y = Math.min(me.y + me.up * dt, Math.max(0, land.landAt(me.x, me.z)) + HIGHEST);
            // (Down, it stands on its skids as the ground lies; they may be lower than that is under its middle as it leaves it.)
            if (!me.air || (me.up <= 0 && me.y <= lowAt(me.x, me.z)))Object.assign(me, { up: 0, air: null, drift: [0, 0], going: 0, turn: 0, ...liesOn(host.recipes[id], boxOf(id), me, lowAt) });
        } else if (plane) {
            // (It goes where one looks, or round as it is leant; and never so slowly that it would fall.)
            const most = Math.min(1.1, 11 / Math.max(5, me.going)), low = Math.max(0, standing(solids, me.x, me.z, me.y, land.landAt(me.x, me.z), tall).y);
            me.going += ((f > 0 ? fast : f < 0 ? SLOWEST * speed : 0.85 * speed) - me.going) * Math.min(1, 0.7 * dt);
            if (host.recipes[id].works) spins(host.recipes[id].works, me.run ??= {}, dt, clamp((f > 0 ? (keys.has('shift') ? 1 : 0.8) : f < 0 ? 0.15 : 0.6) + 0.02 * me.up, 0.1, 1));
            me.turn += ((r ? -0.8 * r * most : clamp(1.6 * bent(Math.PI - cam.yaw - me.yaw), -most, most)) - me.turn) * Math.min(1, 3 * dt);
            me.yaw = bent(me.yaw + me.turn * dt);
            if (r) { cam.yaw -= bent(me.yaw - yaw0); view = cam.yaw; }
            const rise = rises(keys) + (Math.abs(cam.pitch) > 0.1 ? 1.3 * Math.sin(cam.pitch) : 0);
            me.up += (clamp(rise * CLIMBS * (rise < 0 ? 1.6 : 1), -DIVES, CLIMBS) - (f < 0 ? 2 : 0) - me.up) * Math.min(1, 1.8 * dt);
            const x = me.x + me.going * dt * Math.sin(me.yaw), z = me.z + me.going * dt * Math.cos(me.yaw);
            if (!fullAt(solids, x, z, me.y + 0.3, me.y + tall)) { me.x = x; me.z = z; } else me.going *= 0.2;
            me.y = Math.min(me.y + me.up * dt, Math.max(0, land.landAt(me.x, me.z)) + HIGHEST);
            me.air = { bank: Math.atan(me.going * me.turn / 9.8), climb: Math.atan2(me.up, Math.max(1, me.going)), flap: 0 };
            // (Down on the ground it rolls on.)
            if (me.y <= low) Object.assign(me, { y: low, up: 0, air: null, lies: 0, banks: 0, bows: 0, leans: 0, fall: 0, off: false, tilt: 0, roll: 0 });
        } else if (how === 'fly' && me.air) {
            const most = Math.min(2.2, 16 / Math.max(5, me.going)), to = f || r ? fast * Math.cos(cam.pitch * (f ? 1 : 0)) : 0;
            me.going += (to - me.going) * Math.min(1, 1.6 * dt);
            me.turn = f || r ? clamp(3 * bend, -most, most) : 0;
            me.yaw = bent(me.yaw + me.turn * dt);
            const climb = climbs * (f ? fast : Math.max(2.5, 0.5 * fast)), x = me.x + me.going * dt * Math.sin(me.yaw), z = me.z + me.going * dt * Math.cos(me.yaw);
            me.up = (me.up ?? 0) + (climb - (me.up ?? 0)) * Math.min(1, 2.5 * dt);
            if (!fullAt(solids, x, z, me.y + 0.3, me.y + tall)) { me.x = x; me.z = z; } else me.going = 0;
            const low = Math.max(0, standing(solids, me.x, me.z, me.y, land.landAt(me.x, me.z), tall).y);
            me.y = Math.min(me.y + me.up * dt, Math.max(0, land.landAt(me.x, me.z)) + HIGHEST);
            if (me.y <= low) { me.y = low; me.up = 0; if (winged(id) && climbs <= 0.1) me.air = null; }
            if (me.air) me.air = { bank: Math.atan(me.going * me.turn / 9.8), climb: Math.atan2(me.up, Math.max(1, me.going)), flap: clamp(0.25 + (me.going < 4 ? 0.7 : 0) + 0.12 * me.up + (keys.has('shift') ? 0.35 : 0), 0, 1) };
        } else {
            // (What flies goes on its feet when it is down; a ship is slow to go and to turn.)
            const down = how === 'fly', most = how === 'sail' ? 0.5 : host.recipes[id].beast && !host.recipes[id].beast.upright ? 2.6 : 7, pace = down ? Math.min(fast, keys.has('shift') ? 4 : 1.4) : fast;
            const to = f || r ? pace * clamp(1.25 * Math.cos(bend), how === 'walk' ? 0.05 : 0.3, 1) : 0;
            me.going += (to - me.going) * Math.min(1, (how === 'sail' ? 0.7 : 3) * dt);
            if (me.going < 0.02 && !to) me.going = 0;
            me.turn = f || r ? clamp(4 * bend, -most, most) : 0;
            me.yaw = bent(me.yaw + me.turn * dt);
            const dx = me.going * dt * Math.sin(me.yaw), dz = me.going * dt * Math.cos(me.yaw), stuck = floor(me.x, me.z).blocked, free = (x, z) => (how === 'sail' ? land.landAt(x, z) < -0.12 && !fullAt(solids, x, z, me.y + 0.5, me.y + 2) : stuck || !floor(x, z).blocked);
            const at = me.going ? [[dx, dz], [dx, 0], [0, dz]].find(([a, b]) => free(me.x + a, me.z + b)) : [0, 0];
            if (at) { me.x += at[0]; me.z += at[1]; } else me.going = 0;
            if (how !== 'sail') me.y += (floor(me.x, me.z).y - me.y) * Math.min(1, 12 * dt);
            me.air = null;
        }
        me.x = clamp(me.x, -500, 500);
        me.z = clamp(me.z, -500, 500);
        me.stride = (me.stride ?? 0) + me.going * dt;
        rolls(me, host.recipes[id]);
        strides(me, host.recipes[id]);
        draw(id, me);
    };

    /** Where the thing `id` is now as it is drawn: { x, y, z, yaw }. */
    const seen = (id) => {
        const me = all.get(id) ?? host.world.things[id], body = things.shown.get(id)?.body, beast = body?.beast;
        if (beast?.node.visible && !me.air) return { x: beast.x, y: me.y, z: beast.z, yaw: beast.yaw };
        return all.has(id) || !body ? me : { x: body.at[0], y: body.at[1], z: body.at[2], yaw: body.yaw ?? me.yaw };
    };
    /** The place `name` on `id`, where the part it is on has taken what is `up` over it by now; null for one that is on no part. */
    const carried = (id, name, up = 0) => {
        const recipe = host.recipes[id], spot = recipe && placesOn(recipe)[name], part = spot?.part && things.shown.get(id)?.body?.parts.get(spot.part);
        if (!part) return null;
        const o = recipe.parts[spot.part].at, now = part.now ?? { yaw: 0, x: 0, y: 0, z: 0 }, [x, y, z] = about(part.turn ?? [0, 0, 0, 1], [spot.at[0] - o[0], spot.at[1] + up - o[1], spot.at[2] - o[2]]);
        return { ...spot, at: [o[0] + now.x + x, o[1] + now.y + y - up, o[2] + now.z + z], yaw: spot.yaw + now.yaw };
    };
    /** Which of the places on `id` one would sit down at: the nearest to one that is a seat, or any. */
    const nearestSeat = (id) => {
        const recipe = host.recipes[id], it = seen(id), [x, z] = [cam.eye[0], cam.eye[2]], all = Object.entries(placesOn(recipe)), seats = all.filter(([, p]) => p.seat !== undefined);
        const far = ([name, p]) => { const [a, y, b] = placeOn(it, (carried(id, name) ?? p).at); return Math.hypot(a - x, y - cam.feet, b - z); };
        return (seats.length ? seats : all).map((e) => [far(e), e[0]]).sort((a, b) => a[0] - b[0])[0]?.[1] ?? null;
    };
    const eyeOf = () => {
        const id = held(), recipe = host.recipes[id], onIt = placeOn, it = { ...seen(id), tilt: 0, roll: 0, ...(recipe.beast || recipe.bird ? {} : things.shown.get(id)?.body?.leans) };
        if (self.as) {
            const b = recipe.beast, at = b ? (b.upright ? [0, 0.93 * b.high, 0.06 * b.high] : beastEye(b)) : [0, recipe.bird ? recipe.bird.eye : Math.max(0.15, 0.85 * sizeOf(id).high), 0];
            return onIt(it, self.eye ? [0, self.eye, 0] : at);
        }
        const places = placesOn(recipe), name = [self.seat, host.things[id].does?.drives?.seat, Object.keys(places)[0]].find((n) => n && places[n]), own = places[name] ?? { at: [0, sizeOf(id).high, 0], seat: 0 };
        const up = self.eye ?? (own.seat === undefined ? EYE : own.seat + 0.75), spot = (name ? carried(id, name, up) : null) ?? own;
        return onIt(it, [spot.at[0], spot.at[1] + up, spot.at[2]]);
    };

    /** On one's own feet: over what is built, and not through it, with a leap if one likes; or through the air, if one can. */
    const walk = (dt, keys, f, r, tread) => {
        const is = comesTo(drunk), big = size > 1 ? size ** 0.75 : size ** 0.45;
        const [x0, , z0] = cam.eye, solids = things.solids, under = (x, z) => standing(solids, x, z, cam.feet + 0.4 * Math.max(0, size - 1), tread(x, z), clamp(1.5 * size, 0.2, 12)), flies = self.how === 'fly' || is.flies;
        if (slid && (flies || keys.has(' ') || !host.recipes[slid.id])) { slid = null; leaps = flies ? null : 0; }
        if (slid) {
            // (One looks round as one likes, and is turned as it turns.)
            const to = ridden(slid, dt), up = to.sits ? 0.85 : self.eye ?? cam.up, k = Math.min(1, 12 * dt);
            if (slid.way !== undefined) cam.yaw -= Math.atan2(Math.sin(to.way - slid.way), Math.cos(to.way - slid.way));
            slid.way = to.way;
            cam.feet = to.feet;
            cam.eye = [to.x, cam.eye[1] + (to.feet + up * size - cam.eye[1]) * (to.off ? 1 : Math.max(k, 0.3)), to.z];
            if (to.off) { const s = Math.sin(to.way), c = Math.cos(to.way); slid = null; leaps = Math.max(0, to.up); cam.eye = [to.x + 0.6 * s, cam.feet + (self.eye ?? cam.up) * size, to.z + 0.6 * c]; }
            return;
        }
        if (climbs && (flies || keys.has(' '))) climbs = null;
        if (climbs) {
            // (Looking at it W goes up, and looking away from it down.)
            const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw), on = f * (s * climbs.into[0] - c * climbs.into[1] >= 0 ? 1 : -1) * (keys.has('shift') ? 1.8 : 1), to = climbed(climbs, cam.feet, on, dt), k = to.off ? 1 : Math.min(1, 10 * dt);
            cam.feet = to.feet;
            cam.eye = [x0 + (to.x - x0) * k, cam.feet + (self.eye ?? cam.up) * size, z0 + (to.z - z0) * k];
            if (to.off) { climbs = null; leaps = null; }
            return;
        }
        if (f || r) {
            const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw), go = [s * f + c * r, s * r - c * f], l = Math.hypot(...go), near = flies ? [] : laddersAt(host, [x0, z0]);
            climbs = near.length ? holdOf(near, cam.eye, cam.feet, go.map((v) => v / l), (x, z) => under(x, z).y) : null;
            if (climbs) { leaps = null; return; }
            slid = flies || leaps !== null ? null : rideFrom(slidesAt(host, [x0, z0]), cam.eye, cam.feet, go.map((v) => v / l));
            if (slid) return;
        }
        if (f || r) {
            const step =(keys.has('shift') ? self.run ?? RUN * (flies ? 3 : 1) : self.speed ?? WALK * (flies ? 3 : 1)) * is.pace * big * dt, s = Math.sin(cam.yaw), c = Math.cos(cam.yaw), dx = step * (s * f + c * r), dz = step * (-c * f + s * r), stuck = under(x0, z0).blocked;
            // (Along what is in the way, if not through it; and out of it, if one is in it already.)
            for (const [x, z] of [[x0 + dx, z0 + dz], [x0 + dx, z0], [x0, z0 + dz]]) if (stuck || !under(x, z).blocked) { cam.eye = [x, cam.eye[1], z]; break; }
        }
        const { y } = under(cam.eye[0], cam.eye[2]);
        if (flies) { leaps = null; cam.feet = clamp(cam.feet + dt * (keys.has('shift') ? 10 : 4) * (rises(keys) + f * Math.sin(cam.pitch)), y, y + HIGHEST); }
        else {
            // (Off an edge, or when a flight is over, one falls.)
            if (leaps === null && cam.feet - y > FALLS * Math.max(0.3, size)) leaps = 0;
            if (leaps === null && keys.has(' ') && cam.feet - y < 0.15) leaps = LEAP * is.leap * Math.sqrt(size);
            if (leaps === null) cam.feet += (y - cam.feet) * Math.min(1, dt * 12);
            else {
                cam.feet += leaps * dt - 4.9 * dt * dt;
                leaps = Math.max(-FASTEST, leaps - 9.8 * dt);
                if (leaps <= 0 && cam.feet <= y) {
                    const id = bouncerAt(host, [cam.eye[0], y, cam.eye[2]], sizeOf), up = id && thrownUp(-leaps, host.things[id].does.bounces.high, keys.has(' ') ? LEAP * is.leap * Math.sqrt(size) : 0);
                    cam.feet = y;
                    leaps = up || null;
                    if (up) host.press(id, 'bounce');
                }
            }
        }
        cam.eye = [cam.eye[0], cam.feet + (self.eye ?? cam.up) * size, cam.eye[2]];
    };

    const me = {
        self,
        /** Whether one is something else, or on something. */
        get other() { return Boolean(held()); },
        /** Where one is, [x, z], whatever one sees from. */
        get at() { const id = held(); if (!id) return [cam.eye[0], cam.eye[2]]; const { x, z } = all.get(id) ?? host.world.things[id]; return [x, z]; },
        /** What is in the way of what one looks at: not what one is. */
        get solids() { return others(); },
        /** How the engine one drives runs, or null without one; of a gun, { laid } (gunnery.js): { going, run (world/works.js), works, over: how high it is over the ground }. */
        get engine() {
            const id = driven(), it = id && all.get(id), works = it && there(id) && host.recipes[id].works, laid = it && there(id) && worksNow(id) && workings.laid;
            return laid ? { laid } : works && it.run ? { hook: worksNow(id) ? workings.hook : null, forks: lifts(id) ? workings.hook : null, aim: armed(id) ? workings.laid : null, going: it.going, run: it.run, works, over: Math.max(0, it.y - Math.max(0, land.landAt(it.x, it.z))) } : null;
        },
        /** How fast one slides, m/s, and on what, { id, fast, wire }; or null. */
        get slides() { return slid && { id: slid.id, fast: slid.fast, wire: Boolean(slid.wire) }; },
        /** For the server: where one has what one drives, and what that draws. */
        get driven() { return Object.fromEntries([...all, ...own].map(([id, { x, y, z, yaw, going = 0, turn = 0, tilt = 0, roll = 0, steer, air = null, work }]) => [id, { x, y, z, yaw, going, turn, tilt, roll, ...(steer === undefined ? {} : { steer }), ...(work ? { work } : {}), air }])); },
        /** The world goes a step with `driven` as it is now: what one has let go of is with that step where one left it. */
        told() { for (const it of own.values()) if (it.left) it.told ??= host.world; },
        /** Be, ride or go otherwise:what `to` has of self, null for what is usual; at: [x, z], be there. */
        become({ at, ...to }) {
            const was = held(), from = was && there(was) ? me.at : null;
            Object.assign(self, to);
            climbs = slid = null;
            if (held() && carries) lay();
            if (held() !== was) {
                workings.leave();
                arm = false;
                letGo();
                takeBack();
                // (What has an engine is driven from behind it, till one says otherwise; but forks are only seen from the seat.)
                behind = Boolean(driven() && there(driven()) && motors(driven()) && !lifts(driven()));
                turned = leant = view = null;
                if (!held()) off = 0;
                const it = held() && host.world.things[held()];
                if (it) { const on = self.seat && (carried(held(), self.seat) ?? placesOn(host.recipes[held()])[self.seat]); cam.yaw = Math.PI - it.yaw - (self.how === 'ride' && on?.yaw || 0) - (it.work?.turn ?? 0); cam.pitch = wayOf(held()).how !== 'work' ? 0 : laidBy(held()) ? -0.1 : -0.42; }
                // (One gets off at its side; what one only sat on, to its outside, on the side one was.)
                else if (from) {
                    const sat = host.things[was].does?.seats && !host.things[was].does?.drives, out = Math.hypot(cam.eye[0] - from[0], cam.eye[2] - from[1]), s = sat ? 0.5 * sizeOf(was).long + 0.7 : REACH - 0.6;
                    const [wx, wz] = sat && out > 0.1 ? [(cam.eye[0] - from[0]) / out, (cam.eye[2] - from[1]) / out] : [Math.cos(cam.yaw), Math.sin(cam.yaw)], x = from[0] + s * wx, z = from[1] + s * wz; cam.feet = Math.max(0, topAt(things.solids, x, z, land.landAt(x, z))); cam.eye = [x, cam.feet + cam.up, z]; }
            }
            if (at) {
                const id = driven(), y = Math.max(0, topAt(others(), ...at, land.landAt(...at)));
                if (id) all.set(id, Object.assign(all.get(id) ?? { ...host.world.things[id], going: 0, turn: 0, now: true }, { x: at[0], y, z: at[1] }));
                else { cam.feet = y; cam.eye = [at[0], y + cam.up, at[1]]; }
            }
        },
        /** The id of what one carries, or null. */
        get carries() { return carries; },
        /** What casts for one, and from where: { id, casts (its role), from: [x, y, z] }, id null if it is one's own hand. */
        get caster() {
            const id = held() ?? carries, casts = id && there(id) ? host.things[id].does?.casts : null;
            if (casts) return { id, casts, from: tipOf(all.get(id) ?? own.get(id) ?? host.world.things[id], host.recipes[id], boxOf(id)) };
            const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw), k = Math.cos(cam.pitch);
            return { id: held(), casts: null, from: [cam.eye[0] + 0.6 * k * s + 0.24 * c, cam.eye[1] - 0.22 + 0.6 * Math.sin(cam.pitch), cam.eye[2] - 0.6 * k * c + 0.24 * s] };
        },
        /** What one carries to drink of: { id, gives, lasts }, or null. */
        get draught() { const d = carries && there(carries) && host.things[carries].does?.drunk; return d ? { id: carries, lasts: DRAUGHTS[d.gives].lasts, ...d } : null; },
        /** What one has drunk and how long it lasts yet, s: { gives: s }. */
        get drunk() { return drunk; },
        /** Drink of it: what it gives, in words, or null with nothing to drink. */
        drink() { const d = me.draught; if (!d) return null; drunk = drunkToo(drunk, d.gives, d.lasts); thrust = 1; return DRAUGHTS[d.gives].says; },
        /** One's hand goes out, as something is cast. */
        thrust() { thrust = 1; },
        /** What one could get on or take up from here, or null: { id, name, takes: whether it is to be taken up }. */
        get near() {
            if (held() || carries) return null;
            const [x, z] = me.at;
            let best = null;
            for (const [id, t] of Object.entries(host.things)) if (there(id)) {
                const goes = t.does?.drives || t.does?.carried || t.does?.seats, touch = touched(t), it = own.get(id) ?? host.world.things[id];
                if ((!goes && !touch) || !it || it.shown === false) continue;
                const far = Math.hypot(it.x - x, it.z - z) - 0.4 * sizeOf(id).long, high = Math.abs(it.y - cam.feet) < (it.rail ? OVERHEAD : 4), button = host.recipes[id].spots?.button;
                if (goes && far < REACH && high && far < (best?.far ?? 99)) best = { id, name: t.name, far, takes: !t.does.drives && !t.does.seats, sits: !t.does.drives && Boolean(t.does.seats) };
                // (What has a button is touched there.)
                const [bx, , bz] = button ? placeOn(it, button.at) : [], by = button ? Math.hypot(bx - x, bz - z) : far + 0.2;
                if (touch && by < (button ? 1.6 : 1.2) && high && by < (best?.far ?? 99)) best = { id, name: t.name, far: by, touch };
            }
            return best;
        },
        /** Get on what is near or take it up, or off what one is on; put down what one carries; or be oneself again. */
        mount() {
            const { near } = me, usual = { as: null, on: null, seat: null, how: null, speed: null, run: null, eye: null };
            if (near?.touch) { host.press(near.id, 'touch'); thrust = 1; return near; }
            if (carries) lay(); else if (near?.takes) { carries = near.id; own.delete(near.id); } else if (held()) me.become(usual); else if (near?.sits) me.become({ ...usual, on: near.id, seat: nearestSeat(near.id), how: 'ride' }); else if (near) me.become({ ...usual, on: near.id, ...(host.things[leads(near.id)]?.does?.runs ? { how: 'ride' } : {}) });
            return near;
        },
        /** Whether F is for the levers of what one works. */
        get works() { return worksNow(driven()) || lifts(driven()) || armed(driven()); },
        /** F on them: what came of it in words, or null. */
        grip() { const id = driven(); return all.get(id) ? workings.grip(id, all.get(id)) : null; },
        /** The keys work the arm of what one drives, or drive it again: whether it has one. */
        handle() { const id = driven(); if (!id || !there(id) || !host.recipes[id].levers || wayOf(id).how === 'work' || lifts(id) || armed(id)) return false; arm = !arm; if (arm) { was = behind; behind = false; cam.yaw = Math.PI - all.get(id).yaw - (all.get(id).work?.turn ?? 0); cam.pitch = -0.2; } else behind = was; return true; },
        /** See oneself from behind, or out of one's own eyes. */
        turnAbout() { if (held()) behind = !behind; },
        /** dt s go by, `keys` being held down: one goes, and sees from where one has got to. If that was through a portal, { from, to, color }, or { says } of one that leads nowhere; else null. */
        go(dt, keys, tread) {
            const was = me.at;
            me.onward(dt, keys, tread);
            gated = Math.max(0, gated - dt);
            // (Who is only carried goes where that goes.)
            const goes = driven(), feet = goes ? all.get(goes)?.y ?? cam.feet : cam.feet, id = gated || (held() && !goes) ? null : enteredAt(host, was, me.at, feet, (i) => sizeOf(i).long);
            if (!id || id === goes) return null;
            const out = leadsTo(host, id, goes ? sizeOf(goes).long : 0), from = [was[0], cam.eye[1] - 0.4, was[1]];
            gated = 1;
            if (!out) return { says: `${host.things[id].name} leads nowhere until there is another portal.` };
            me.become({ at: out.at });
            if (out.yaw !== null) { const it = goes && all.get(goes); if (it) it.yaw = out.yaw; cam.yaw = Math.PI - out.yaw; turned = null; }
            const color = host.recipes[id].airs?.find((a) => a.kind === 'veil')?.color;
            return { from, to: [out.at[0], cam.feet + 1.2, out.at[1]], color };
        },
        /** The same, but for the portals. */
        onward(dt, keys, tread) {
            const f = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0), r = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0), id = held();
            drunk = wornOff(drunk, dt);
            // (One grows and shrinks while one looks on.)
            size *= (comesTo(drunk).size / size) ** Math.min(1, 2.5 * dt);
            if (Math.abs(size - 1) < 0.002 && !Object.keys(drunk).length) size = 1;
            if (id) leaps = null;
            // (One walks with wide eyes, whatever was looked at from afar.)
            if (f || r || id) cam.fov += ((id ? 58 : 46) - cam.fov) * Math.min(1, 3 * dt);
            if (id && !there(id)) { const at = cam.eye; me.become({ as: null, on: null, seat: null, how: null, speed: null, run: null, eye: null }); cam.eye = at; cam.feet = at[1] - cam.up; }
            if (!held()) { walk(dt, keys, f, r, tread); carry(dt); return; }
            carry(dt);
            const goes = driven();
            if (goes) drive(goes, dt, keys, f, r, tread); else { all.clear(); const yaw = seen(id).yaw + (self.seat && carried(id, self.seat)?.yaw || 0); if (turned !== null) cam.yaw -= bent(yaw - turned); turned = yaw; }
            // (It is drawn as far to and fro as one swings it: things.js.)
            const swung = !goes && swings(id), drawn = swung && things.shown.get(id)?.body;
            if (drawn) { push = clamp(push + 0.4 * f * dt, 0.2, 1.6); drawn.ridden = { part: swung, push, at: performance.now() }; } else push = 1;
            const eye = eyeOf();
            off += ((behind ? 1.6 + (motors(goes ?? id) ? 1.25 : 1.7) * Math.max(sizeOf(id).long, sizeOf(id).high) : 0) - off) * Math.min(1, 6 * dt);
            if (off < 0.05) off = 0;
            // (Seen from within, the view goes up hill and down with it.)
            const lean = goes && !off && all.get(goes)?.lies !== undefined && !all.get(goes).air ? all.get(goes).tilt : null;
            if (lean !== null && leant !== null) cam.pitch = clamp(cam.pitch - (lean - leant), -1.5, 1.5);
            leant = lean;
            const c = Math.cos(cam.pitch), back = [Math.sin(cam.yaw) * c, Math.sin(cam.pitch), -Math.cos(cam.yaw) * c], at = eye.map((v, i) => v - off * back[i]);
            if (off) at[1] += 0.12 * off;
            cam.eye = [at[0], Math.max(at[1], Math.max(0, land.landAt(at[0], at[2])) + 0.12), at[2]];
            cam.feet = cam.eye[1] - cam.up;
        },
        /** `states`, of the things of the world, with those one has in hand where one has them; what one is is not seen from its own eyes. */
        among(states) {
            const hide = self.as && !off && states[self.as];
            let out = all.size || own.size ? { ...states } : states;
            for (const [id, it] of [...all, ...own]) if (states[id]) out[id] = it;
            // (What is on it goes with it.)
            if (out !== states) out = carriedAlong(out, [...all.keys(), ...own.keys()]);
            if (self.on && !off && out[self.on]) return { ...out, [self.on]: { ...out[self.on], inside: true } };
            return hide ? { ...out, [self.as]: { ...out[self.as], shown: false } } : out;
        },
        /** What the keys do now, in a line, or ''. */
        get hint() {
            const id = held(), { near } = me, goes = id && driven();
            if (goes && there(goes) && hovers(goes)) return `E to get off   C to see ${behind ? 'from its seat' : 'it from behind'}   Space to rise, X to sink, W and S on and back, A and D aside, the mouse to turn`;
            if (goes && there(goes) && worksNow(goes)) { const { turn, reach, raise } = host.recipes[goes].levers; return ['E to get off', arm && 'R to drive on', turn && 'A and D turn it', reach && (laidBy(goes) ? 'W and S farther and nearer' : 'W and S out and in'), raise && (reach ? 'Space up, X down' : 'W and S up and down'), workings.hint(goes)].filter(Boolean).join('   '); }
            if (goes && there(goes) && lifts(goes)) return ['E to get off', `C to see ${behind ? 'from its seat' : 'it from behind'}`, 'W and S on and back', 'A and D to steer', 'Space lifts, X lowers', workings.hint(goes, all.get(goes))].join('   ');
            if (goes && armed(goes)) return `E to get off   C to see ${behind ? 'from its seat' : 'it from behind'}   W to go, S to brake, A and D to steer   Look where the gun is to point, F to fire`;
            if (goes && there(goes) && motors(goes)) return `E to get off${host.recipes[goes].levers ? '   R to work its arm' : ''}   C to see ${behind ? 'from its seat' : 'it from behind'}   W to go, S to brake, A and D to steer${planes(goes) ? all.get(goes)?.air ? ', Space up, X down' : ', Space to take off at speed' : ', Space its hand brake, Shift faster'}`;
            if (carries && there(carries)) return `E to put down ${host.things[carries].name}`;
            if (near?.takes) return `E to take up ${near.name}`;
            if (near?.touch) return `E to ${near.touch} ${near.name}`;
            if (climbs) return 'W up, S down, Space to let go';
            if (slid) return 'Space to let go';
            const flies = id ? wayOf(driven() ?? id).how === 'fly' && self.how !== 'ride' : self.how === 'fly'; return id ? `E ${self.as ? 'to be yourself again' : 'to get off'}   C to see ${behind ? 'with its eyes' : 'it from behind'}${flies ? '   Space up, X down' : swings(id) ? '   W to swing higher, S lower' : ''}` : near ? `E to ${near.sits ? 'sit down on' : 'get on'} ${near.name}` : flies ? 'Space up, X down' : '';
        },
    };
    host.onSelf = (to) => { if (Object.keys(to).every((k) => k === 'at' || k in self)) me.become(to); };
    return me;
}
