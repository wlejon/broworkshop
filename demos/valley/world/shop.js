// shop.js — what goes between the chamber and the valley: the satchel, which
// holds what was made in the chamber and has passed its trial there, and how a
// thing in it is put in the valley, tried once more, in short, where it is to
// stand. Nothing written by anyone comes into the valley another way.
import { CANAL } from "/app/world/range.js";
import { createLand } from "/app/world/land.js";
import { ChangeError } from "/app/world/runner.js";
import { placeFor } from "/app/world/acts.js";

/** How many things the satchel holds. */
export const HOLDS = 200;
/** Where things are made, in turn: in the middle, then round it; and what is to stand in water or over it, along the canal. */
const DRY = [[0, 0], [-9, -13], [0, -22], [-9, 13], [0, 24], [0, -40], [0, 42]], WET = [[CANAL.x, 0], [CANAL.x, -16], [CANAL.x, -34], [CANAL.x, 12]];

const round2 = (v) => Math.round(v * 100) / 100;
/** What of a trial's notes is against the thing wherever it stands; those that are only of its place are `site`. */
const wrongs = (report, here) => (report?.notes ?? []).filter((n) => n.wrong && (here || !n.site)).map((n) => n.wrong);

/**
 * The shop between `valley` and `chamber`, two worlds (host.js). `store` keeps the satchel (store.js's fileStore, or
 * null); onChange(items) is called when it is another.
 */
export function createShop({ valley, chamber, store = null, onChange = () => {} }) {
    let items = {}, turn = 0;
    try { items = JSON.parse(store?.read() ?? '{}'); } catch { store.aside(); }
    const save = () => { store?.write(JSON.stringify(items)); shop.onChange(shop.list); };
    const landNow = (() => { let land = null, course = null; return () => { if (course !== valley.course) land = createLand(course = valley.course); return land; }; })();

    const shop = {
        valley, chamber, onChange,
        item: (id) => items[id] ?? null,
        /** What is in the satchel as a page is told of it, the newest first: all but the code. */
        get list() { return Object.values(items).sort((a, b) => b.since - a.since).map(({ text, ...item }) => item); },
        /** Where in the chamber the next thing is made: where the one of that `id` stands, if it does. `wet`: in the water or over it. */
        spot(id, wet = false) {
            const was = chamber.things[id];
            if (was) return { x: was.x, z: was.z, yaw: was.yaw };
            const all = wet ? WET : DRY, free = all.find(([x, z]) => !Object.values(chamber.world.things).some((t) => Math.hypot(t.x - x, t.z - z) < 5)), [x, z] = free ?? all[turn++ % all.length];
            return { x, z, yaw: 0 };
        },
        /** Try the thing `id` in the chamber as `put` has it, where it has room there: host.try's, but that what only its place there is to blame for is not held against it. */
        async test(id, put, wet = false) {
            const spot = shop.spot(id, wet), crowd = Object.entries(chamber.things).filter(([other, t]) => other !== id && Math.hypot(t.x - spot.x, t.z - spot.z) < 2).map(([other]) => other);
            if (crowd.length) await chamber.change({ things: Object.fromEntries(crowd.map((other) => [other, null])), says: 'room was made on the bench' });
            const t = await chamber.try({ thing: id, put: { ...put, ...spot } });
            return { ...t, wrong: wrongs(t.report, false) };
        },
        /** Put the chamber's thing `id` in the satchel; `report` is that of its trial, which it is put through now if there is none. */
        async keep(id, report = null) {
            const thing = chamber.things[id];
            if (!thing) throw new ChangeError(`there is no ${id} in the chamber`);
            if (!report) {
                const t = await chamber.try({ thing: id, put: {} }), wrong = wrongs(t.report, false);
                t.drop();
                if (wrong.length) throw new ChangeError(wrong.join('; '), { thing: id });
                ({ report } = t);
            }
            const { name, text, kind, options, does, seed } = thing, was = items[id];
            if (!was && Object.keys(items).length >= HOLDS) {
                // (What stands in the valley is not lost with it: the oldest of that makes room.)
                const stands = new Set(Object.entries(valley.things).map(([own, t]) => t.item ?? own)), old = Object.values(items).filter((i) => stands.has(i.id)).sort((a, b) => a.since - b.since)[0];
                if (!old) throw new ChangeError(`the satchel is full: it holds ${HOLDS} things`);
                items = { ...items };
                delete items[old.id];
            }
            items = { ...items, [id]: { id, name, text, kind, options, does, seed, version: (was?.version ?? 0) + 1, size: report.size, triangles: report.triangles, since: Date.now() } };
            save();
            return items[id];
        },
        discard(id) {
            if (!items[id]) throw new ChangeError(`there is no ${id} in the satchel`);
            const { name } = items[id];
            items = { ...items };
            delete items[id];
            save();
            return { says: `${name} was taken out of the satchel`, ids: [] };
        },
        /**
         * Put what is in the satchel as `item` in the valley at { x, z, yaw }, or where `visitor` would have it: tried
         * there in short, or at length if it has to do with others. Rejects with what is wrong with it there. Resolves to { id, report }.
         */
        async place(item, { id = null, x, z, yaw } = {}, visitor = null) {
            const it = items[item];
            if (!it) throw new ChangeError(`there is no ${item} in the satchel`);
            const { name, text, kind, options, does, seed, version, size } = it, at = placeFor(valley, landNow(), x === undefined || z === undefined ? visitor : { ...visitor, gaze: [x, 0, z] }, kind, does ?? {}, size ? 0.6 * Math.max(size[0], size[2]) + 2 : 4);
            const own = id ?? freeIn(valley, item), t = await valley.try({ thing: own, put: { name, text, kind, options, does, seed, item, version, x: round2(x ?? at.x), z: round2(z ?? at.z), yaw: round2(yaw ?? at.yaw) } }, visitor?.at ?? null, { brief: !minds(text) }), wrong = wrongs(t.report, true);
            if (wrong.length) { t.drop(); throw new ChangeError(wrong.join('; '), { thing: own }); }
            await t.keep();
            return { id: own, report: t.report };
        },
        /** Bring the valley's thing `id` to the chamber, as it is there, to be changed. */
        async fetch(id) {
            const thing = valley.things[id];
            if (!thing) throw new ChangeError(`there is no ${id} in the valley`);
            const { name, text, kind, options, does, item } = thing, own = item ?? id;
            const land = landNow(), t = await shop.test(own, { name, text, kind, options, does }, land.pastEdge(thing.x, thing.z) < 1);
            if (t.wrong.length) { t.drop(); throw new ChangeError(t.wrong.join('; '), { thing: own }); }
            await t.keep();
            return { id: own, report: t.report };
        },
    };
    return shop;
}

/** Whether what `text` writes has to do with others than itself, and is to be lived with at length where they are. */
export const minds = (text) => /\bworld\s*\.\s*(things?|deer|callDeer|ride|round|stream|water)\b/.test(text);
/** An id for another of `item` in `host`. */
const freeIn = (host, item) => { let id = item; for (let n = 2; host.things[id] || host.rules.includes(id); n++) id = `${item.replace(/\d+$/, '')}${n}`; return id; };
