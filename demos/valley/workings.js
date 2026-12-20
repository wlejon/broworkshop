// workings.js — working a machine by its levers (world/levers.js): a crane, and
// what hangs on its hook; a digger's arm, and the earth in its bucket; a fork
// lift, that lifts as it is driven, and what is on its forks. The machine and its load are here as the keys have them, and the world has them
// where they are here; a load set down is put there for good by an act.
import { createGunnery } from "/app/gunnery.js";
import { asOf, topOn } from "/app/world/aboard.js";
import { levered, muzzleIn, placeAt } from "/app/world/levers.js";
import { topAt } from "/app/world/solid.js";
import { placeOn } from "/app/world/wheels.js";
import { spins } from "/app/world/works.js";

/** m from the hook down to the top of what hangs on it; m over a thing, and aside of it, that the hook takes hold of it from; and that it may be under its top. */
const SLING = 1, OVER = 2.4, ASIDE = 0.8, UNDER = 1.2;
/** m a bucket goes into the ground, and how near that it has to be to come up full. */
const DIGS = 0.35, FULL = 0.3;
/** m within which earth is tipped on to the heap that is there; how much wider that is then, and its most. */
const HEAPED = 1.6, MORE = 1.13, WIDEST = 5;
/** How long forks are, m; how near them a thing has to be, and how wide it may be; and how much higher than its foot a thing may be that a load is set down on. */
const TINES = 1.1, NEAR = 0.9, WIDE = 5, LIFTS = 0.25;

/** What one works in `place` (place.js): `own` is what one has with one, by id; others() what is in its way; boxOf(id) how wide, high and deep a thing is. */
export function createWorkings(place, { own, others, boxOf }) {
    const { host, land } = place, guns = createGunnery(place, { others });
    /** What hangs on the hook: { id, yaw (over the crane's), off: how far it is yet from where it is to hang, fall }; and whether the bucket was shut. */
    let load = null, shut = null, seen = null;
    const run = (a) => Promise.resolve(place.hands.hand.run(a, true)).catch(() => {}), groundAt = (x, z) => Math.max(0, topAt(others(), x, z, land.landAt(x, z)));
    const names = (id) => host.things[id]?.name ?? 'it', stateOf = (id) => own.get(id) ?? host.world.things[id];
    /** What is under the load `id` at `it`, no higher than it is: { y, on: the thing it would lie on, or null for the ground }. */
    const floorOf = (id, it) => {
        const [w, , d] = boxOf(id), most = it.y + LIFTS, c = Math.cos(it.yaw), s = Math.sin(it.yaw), free = !host.things[id]?.does?.drives;
        let best = { y: Math.max(0, land.landAt(it.x, it.z)), on: null };
        for (const [other, { body }] of place.things.shown) {
            const to = stateOf(other), recipe = host.recipes[other];
            // (What lifts it is not what it is set on.)
            if (other === id || other === seen?.id || !body?.solid || !to || to.shown === false || recipe?.beast || recipe?.bird || host.things[other]?.does?.sits?.on === id) continue;
            if (Math.hypot(to.x - it.x, to.z - it.z) > 0.5 * Math.hypot(...body.box.map((v, i) => (i < 3 ? body.box[i + 3] - v : 0)).filter((_, i) => i === 0 || i === 2)) + Math.max(w, d) + 1) continue;
            for (const [u, v] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]]) {
                const a = 0.4 * u * w, b = 0.4 * v * d, y = topOn(body.solid, body.home, to, [it.x + a * c + b * s, it.z + b * c - a * s], most);
                // (What is itself driven lies on nothing: it goes off by itself.)
                if (y !== null && y > best.y + 0.03) best = { y, on: free ? other : null };
            }
        }
        return best;
    };
    /** The thing before the forks of `me` (which is `id`), whose place is `at`: { id }. */
    const before = (id, me, at) => {
        const [x, y, z] = placeOn(me, [at[0], at[1], at[2] + TINES / 2]);
        let best = null;
        for (const [other, t] of Object.entries(host.things)) {
            const it = stateOf(other), recipe = host.recipes[other];
            if (other === id || !it || it.shown === false || !recipe || recipe.track || recipe.levers || (it.riding && !t.does?.sits?.at) || t.does?.drives?.how === 'work') continue;
            const [w, h, d] = boxOf(other), c = Math.cos(it.yaw), s = Math.sin(it.yaw), dx = x - it.x, dz = z - it.z, far = Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - w / 2), Math.max(0, Math.abs(dx * s + dz * c) - d / 2));
            if (Math.max(w, d) > WIDE || far > NEAR || y > it.y + h || y < it.y - 0.6) continue;
            if (!best || far < best.far) best = { id: other, far };
        }
        return best;
    };
    /** The thing that is under the hook at [x, y, z], the nearest to it: { id, gap: m down to its top }. */
    const under = (me, [x, y, z]) => {
        let best = null;
        for (const [id, t] of Object.entries(host.things)) {
            const it = own.get(id) ?? host.world.things[id], recipe = host.recipes[id];
            if (id === me || !it || it.shown === false || !recipe || recipe.track || recipe.levers || it.riding || t.does?.drives?.how === 'work') continue;
            const [w, h, d] = boxOf(id), c = Math.cos(it.yaw), s = Math.sin(it.yaw), dx = x - it.x, dz = z - it.z, a = Math.abs(dx * c - dz * s), b = Math.abs(dx * s + dz * c), gap = y - it.y - h;
            if (a < w / 2 + ASIDE && b < d / 2 + ASIDE && gap > -UNDER && (!best || gap < best.gap)) best = { id, gap };
        }
        return best;
    };
    const workings = {
        /** What hangs on the hook, its id, or null. */
        get load() { return load?.id ?? null; },
        /** The machine `id`, which is at `me`, is worked for dt s: turn, reach and raise as `moves` have them. */
        go(id, me, dt, moves, driven = false) {
            const recipe = host.recipes[id], { hook, scoop, forks } = recipe.spots ?? {}, tall = load ? boxOf(load.id)[1] + SLING : 0.15;
            const at = (work, name) => placeOn(me, placeAt(recipe, { ...work, swing: null }, name));
            const deep = (work) => Math.max(0, ...[['hook', hook, tall], ['scoop', scoop, -DIGS]].map(([name, there, under]) => { if (!there) return 0; const [x, y, z] = at(work, name); return groundAt(x, z) - (y - under); }));
            (me.work ??= {}).held = load ? 1 : 0;
            const busy = levered(me, recipe, dt, moves, deep);
            if (recipe.works && !driven) spins(recipe.works, me.run ??= {}, dt, 0.06 + 0.8 * busy);
            if (muzzleIn(recipe)) guns.go(id, recipe, me, dt);
            if (scoop) {
                const [x, y, z] = at(me.work, 'scoop'), now = (me.work.grip ?? 0) > 0.6;
                // (It comes up full if it was shut in the ground, and is tipped out when it opens.)
                if (shut === false && now && !me.work.load && y < groundAt(x, z) + FULL) me.work.load = 1;
                if (shut && !now && me.work.load) { me.work.load = 0; tip(x, z); }
                shut = now;
            }
            if (load && !host.things[load.id]) { own.delete(load.id); load = null; }
            if (load && forks) {
                // (It comes square on to the forks, and leans as they do.)
                const [w, , d] = boxOf(load.id), deep = 0.5 * (Math.abs(d * Math.cos(load.yaw)) + Math.abs(w * Math.sin(load.yaw))), [a, b, c] = placeAt(recipe, me.work, 'forks'), to = placeOn(me, [a, b, c + deep + 0.03]), { tilt = 0, roll = 0 } = me, [s, k] = [Math.sin(load.yaw), Math.cos(load.yaw)];
                load.off = load.off.map((v) => v * Math.exp(-5 * dt));
                load.yaw += (Math.round(load.yaw / (Math.PI / 2)) * Math.PI / 2 - load.yaw) * Math.min(1, 4 * dt);
                own.set(load.id, { ...host.world.things[load.id], x: to[0] + load.off[0], y: to[1] + load.off[1], z: to[2] + load.off[2], yaw: load.yaw + me.yaw, tilt: tilt * k - roll * s, roll: tilt * s + roll * k, going: 0, turn: 0, air: null, riding: null, shown: true, now: true });
            } else if (load) {
                const [x, y, z] = placeOn(me, placeAt(recipe, me.work, 'hook')), [, h] = boxOf(load.id), to = [x, y - SLING - h, z];
                load.off = load.off.map((v) => v * Math.exp(-3 * dt));
                own.set(load.id, { ...host.world.things[load.id], x: to[0] + load.off[0], y: to[1] + load.off[1], z: to[2] + load.off[2], yaw: load.yaw + me.yaw + (me.work.turn ?? 0), tilt: 0, roll: 0, going: 0, turn: 0, air: null, riding: null, shown: true, now: true });
            }
            seen = forks ? { id, at: placeOn(me, placeAt(recipe, me.work, 'forks')), forks: true } : hook ? { id, at: placeOn(me, placeAt(recipe, me.work, 'hook')) } : null;
        },
        /** F on the machine `id` at `me`: its hook takes hold of what is under it or lets that go, its bucket shuts or opens. What came of it in words, or null. */
        grip(id, me) {
            const recipe = host.recipes[id];
            if (muzzleIn(recipe)) return guns.fire(id, recipe, me);
            if (recipe.levers.grip) (me.work ??= {}).shut = !(me.work.shut ?? (me.work.grip ?? recipe.levers.grip.start) > 0.5);
            if (!seen) return null;
            if (load) { const { id: was } = load; workings.drop(); return `${names(was)} is ${seen.forks ? 'set down' : 'let go'}`; }
            if (seen.forks) {
                const it = before(id, me, placeAt(recipe, me.work, 'forks'));
                if (!it) return 'there is nothing before the forks';
                const now = stateOf(it.id), yaw = now.yaw - me.yaw, [w, , d] = boxOf(it.id), deep = 0.5 * (Math.abs(d * Math.cos(yaw)) + Math.abs(w * Math.sin(yaw))), [a, b, c] = placeAt(recipe, me.work, 'forks'), to = placeOn(me, [a, b, c + deep + 0.03]);
                load = { id: it.id, yaw, off: [now.x - to[0], now.y - to[1], now.z - to[2]] };
                return `${names(it.id)} is on the forks`;
            }
            const it = under(id, seen.at);
            if (!it) return 'there is nothing under the hook';
            if (it.gap > OVER) return `the hook is ${Math.round(it.gap)} m over ${names(it.id)}: X lowers it`;
            const now = own.get(it.id) ?? host.world.things[it.id], [, h] = boxOf(it.id), [x, y, z] = seen.at;
            load = { id: it.id, yaw: now.yaw - me.yaw - (me.work?.turn ?? 0), off: [now.x - x, now.y - (y - SLING - h), now.z - z] };
            return `${names(it.id)} hangs on the hook`;
        },
        /** What hangs is let go, and falls. */
        drop() { const it = load && own.get(load.id); load = null; if (it) Object.assign(it, { falls: 0 }); },
        /** One is on it no more. */
        leave() { workings.drop(); guns.leave(); shut = seen = null; },
        /** What falls, falls for dt s; and where it comes down it is put. */
        fall(dt) {
            for (const [id, it] of own) {
                if (it.falls === undefined) continue;
                const { y: low, on } = floorOf(id, it);
                it.falls += 9.8 * dt;
                it.y = Math.max(low, it.y - it.falls * dt);
                if (it.y > low) continue;
                delete it.falls;
                it.until = 5;
                // (On another thing it lies as that does, and goes with it.)
                if (on) { const { at, yaw } = asOf(stateOf(on), [it.x, it.y, it.z], it.yaw); Object.assign(it, { tilt: 0, roll: 0 }); run({ do: 'load', id, on, at, yaw }).then(() => { it.until = Math.min(it.until, 0.4); }); continue; }
                Object.assign(it, { tilt: 0, roll: 0 });
                run({ do: 'move', id, x: Math.round(it.x * 100) / 100, z: Math.round(it.z * 100) / 100, yaw: Math.round(Math.atan2(Math.sin(it.yaw), Math.cos(it.yaw)) * 100) / 100 }).then(() => { it.until = Math.min(it.until, 0.6); });
            }
        },
        /** Its hook: { over: m it is, or what hangs on it, over what is under it; holds: what that is called, or '' }, or null. */
        get hook() { if (!seen) return null; const [x, y, z] = seen.at; if (seen.forks) return { over: Math.max(0, y - groundAt(x, z)), holds: load ? names(load.id) : '' }; return { over: Math.max(0, y - (load ? SLING + boxOf(load.id)[1] : 0) - groundAt(x, z)), holds: load ? names(load.id) : '' }; },
        /** How the gun one works is laid (gunnery.js), or null. */
        get laid() { return guns.laid; },
        /** What F does now, in words. */
        hint(id, me) {
            const recipe = host.recipes[id];
            if (seen?.forks) { const it = !load && me && before(id, me, placeAt(recipe, me.work, 'forks')); return load ? `F to set ${names(load.id)} down` : it ? `F to take up ${names(it.id)}` : 'F takes up what is before the forks'; }
            if (muzzleIn(recipe)) return 'F to fire: the ring shows where it comes down';
            if (recipe.spots?.scoop) return 'F to dig with the bucket, and to tip it out';
            if (!recipe.spots?.hook || !seen) return recipe.levers.grip ? 'F to shut it and open it' : '';
            if (load) return `F to let ${names(load.id)} go`;
            const it = under(id, seen.at);
            return it ? (it.gap > OVER ? `${names(it.id)} is ${Math.round(it.gap)} m under the hook` : `F to take hold of ${names(it.id)}`) : 'F takes hold of what is under the hook';
        },
    };
    /** What was in the bucket lies in a heap at x, z, or on the one that is there. */
    function tip(x, z) {
        const near = Object.entries(host.things).find(([, t]) => t.kind === 'earth heap' && Math.hypot(t.x - x, t.z - z) < HEAPED);
        if (!near) { run({ do: 'put', kind: 'earth heap', x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, yaw: 0 }); return; }
        const [id, t] = near, wide = Math.min(WIDEST, (t.options?.wide ?? 1.3) * MORE);
        if (wide < WIDEST) run({ do: 'put', id, options: { wide: Math.round(wide * 100) / 100, high: Math.round(45 * wide) / 100 } });
    }
    return workings;
}
