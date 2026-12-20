// worlds.js — worlds for the tests: each kept in memory, its clock going only
// when it is told to.
import { openWorld } from "/app/world/host.js";
import { shippedRules } from "/app/world/store.js";

export const DAY = 86400, shipped = await shippedRules();

/** A store in memory, holding `text`, and a clock. */
export function made(text = null, patience = 4000) {
    const store = { text, put: null, read: () => store.text, write: (t) => { store.text = t; }, aside: () => { store.put = store.text; store.text = null; } };
    const clock = { ms: 1e12 };
    return { store, clock, open: () => openWorld({ store, shipped, now: () => clock.ms, seed: 7, patience }) };
}

export const soon = (ms = 1) => new Promise((r) => setTimeout(r, ms));

/** Let `s` seconds go by, `by` at a time, the visitor at visitor(world). */
export async function live({ clock }, host, s, visitor = () => null, by = 2) {
    for (let t = 0; t < s; t += by) {
        clock.ms += by * 1000;
        const want = host.world.time + by;
        // (Asked again each time, as a page's frames do: one step may be going on yet.)
        for (let i = 0; i < 300 && host.world.time < want - 0.11; i++) { host.go(visitor(host.world)); await soon(); }
    }
}

/** The error `done` is refused with. */
export const refused = async (done) => { try { await done; } catch (e) { return e; } throw new Error('it was taken'); };
export const names = (host) => host.world.herd.each.map((d) => d.name).join();
