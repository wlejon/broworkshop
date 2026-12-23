// host.js — keeps a world: its record (all that is saved of it), the Worker it
// runs in (runner.js, core.js), and the one way anything in it is changed. A
// change, be it to a rule or to a thing, is the same: a second Worker is made
// with it, goes through it on a copy of the world while the first goes on, and
// only if that holds is the world handed over to it. So code that does not
// compile, throws, never ends or breaks the world changes nothing.
import { loadHills } from "/app/world/hills.js";
import { REACH, wrongWith } from "/app/world/land.js";
import { ChangeError, createMason, createRunner } from "/app/world/runner.js";
import { wrongWithCast } from "/app/world/spells.js";

export { ChangeError };

/** ms a Worker is given to answer while the world goes on. */
const ANSWER = 10000;
/** s of the world to a tick; ms between whole worlds kept, and between saves (visited and idle). */
const TICK = 0.1, WHOLE = 2000, SAVES = 30000, IDLE_SAVES = 600000;
/** How many changes can be undone. */
const KEPT = 100;

/** A world as it is written down, and as it is read. */
const written = ({ faults, ...world }) => ({ ...world, ...(world.grass ? { grass: Array.from(world.grass, (g) => Math.round(g * 1000) / 1000) } : {}) });
const read = (world) => ({ ...world, ...(world.grass ? { grass: Float32Array.from(world.grass) } : {}) });
const placesOf = (things) => Object.fromEntries(Object.entries(things).map(([id, { text, ...at }]) => [id, at]));

/**
 * Open the world `store` keeps ({ read() -> text or null, write(text), aside()
 * }, store.js), or begin one there. `shipped` is the text of each rule as it
 * comes with the app; `now()` the time, ms; `patience` the ms a Worker is given
 * to go through a trial or a long time; `course` is the land's that one begun here has. Resolves to the world's host:
 *
 *  world        the world as last heard of (its `grass` and `tale` up to 2 s old)
 *  things       { id: { name, text, x, z, yaw, seed, made, does, kind, options } }: what has been put in it, what it `does` (roles.js), and the `kind` it is and with what `options`, if it is a ready-made one (make/kinds.js); recipes: what each is made of, by id
 *  course       the stream's moves (land.js)
 *  rule(name)   a rule's text, shipped(name) as it came; `rules` their names; changed(name) whether it is as it came no more
 *  since        { seconds, tale, mended }: how long nobody was here, what came about, what had to be put back
 *  go(visitor, driven)  let the time that has passed go by, the visitor at [x, z] or null, and the things that visitors are or drive where they have them, { id: { x, y, z, yaw, going, turn, air } }: whether it does, and not only once the step before is done
 *  press(id, label)  a button on the panel of the thing `id` was pressed: its step() finds it in me.pressed
 *  cast(c)      a visitor casts { spell, to, from, by, key, color, size, power, lasts } (spells.js): it is in world.casts from the next step on. It is no change, and nothing to undo
 *  skip(s)      let s seconds more go by
 *  try(what, from, { brief })  what a change would come to (seen by one who stands at `from`, [x, z], if it is asked for by one; `brief`: only its first moments and an hour are lived through, for what is made of nothing new), nothing changed: { report (trial.js), recipe, keep(), drop() }, or rejects with a ChangeError
 *  change(what) { rule, text }, { thing: id, put: { name, text, x, z, yaw } or null }, { things: { id: put or null, ... } }, all at once and undone at once, or { course }: tried, and resolves when it is so; with { known: true } besides, not lived through first: for what is made of nothing but what is known to hold
 *  weather(fall, s) the weather that is wanted for s seconds: 'snow', 'rain', 'clear', or null for the sky's own
 *  undo(), redo(), past, ahead      and what each would put back, in words
 *  onChange(what)  called when `course`, a rule or a thing has become another; onTrouble(error) when one had to be put back, or stands still for a fault in it
 *  save(), close()
 */
export async function openWorld({ store, shipped, now, seed = 1, patience: TRIAL = 10000, course: first = [] }) {
    await loadHills(REACH);
    const names = Object.keys(shipped);
    let record = null, spoilt = false;
    const text = store.read();
    if (text) {
        try {
            record = JSON.parse(text);
            if (!record.world || wrongWith(record.course) || !Array.isArray(record.past)) throw new Error('no world in it');
        } catch { store.aside(); record = null; spoilt = true; }
    }
    record ??= { course: first, rules: {}, past: [], ahead: [], world: null, at: now() };
    record.things ??= {};
    record.made ??= 0;

    const sources = (rules = record.rules) => Object.fromEntries(names.map((n) => [n, rules[n] ?? shipped[n]]));
    let runner = null, kept = record.world ? read(record.world) : null, keptAt = record.at, gone = record.at, world = kept, recipes = {}, known = {};
    let asking = null, wholeAt = 0, owed = 0, changing = Promise.resolve(), closed = false, savedAt = now();
    const failed = new Set(), mended = [], faulty = new Map();

    const host = {
        get world() { return world; },
        get course() { return record.course; },
        get things() { return record.things; },
        get recipes() { return recipes; },
        rules: names,
        rule: (name) => sources()[name],
        shipped: (name) => shipped[name],
        changed: (name) => record.rules[name] !== undefined,
        /** The number that the chances in the looks of the thing `id` go by, or would if it were put there now. */
        seedOf: (id) => record.things[id]?.seed ?? (record.made + 1) % 9973,
        get past() { return record.past.map((c) => c.says); },
        get ahead() { return record.ahead.map((c) => c.says); },
        since: null, onChange: null, onTrouble: null,
        /** Whether a change is being tried. */
        trying: false,
    };

    /** What a thing's fault is, told once for each way it is made. */
    const hear = (faults = []) => {
        for (const { id, error } of faults) {
            const made = record.things[id]?.made;
            if (made === undefined || faulty.get(id) === made) continue;
            faulty.set(id, made);
            host.onTrouble?.(runner.told(error, { thing: id }));
        }
    };
    const keep = (whole, at) => { hear(whole.faults); kept = world = whole; keptAt = at; wholeAt = at; };
    const save = () => {
        if (!kept) return;
        const { course, rules, things, past, ahead, made } = record;
        store.write(JSON.stringify({ course, rules, things, past, ahead, made, at: keptAt, world: written(kept) }));
        savedAt = now();
    };
    const mason = createMason();
    /** What the meadow can bear on the course it was last worked out for. */
    let meadow = {};
    /**
     * Have the world `state` go on in the runner `r`. First its things are asked
     * what is seen of them; what is new of that the mason works out, and what
     * is not is as it was.
     */
    const open = async (r, state, { course, things }) => {
        const places = placesOf(things);
        if (!r.known) {
            const looks = await r.ask('looks', { course, places }, TRIAL);
            r.known = {};
            for (const [id, { made, place }] of Object.entries(looks)) {
                const key = JSON.stringify([made, place, course]);
                // (It is off to one side and holds nothing up: it may take longer.)
                r.known[id] = known[id]?.key === key ? known[id] : { key, body: await mason.measure({ recipe: made, place, course }, id, 3 * TRIAL) };
            }
        }
        const bodies = r.opened ? {} : Object.fromEntries(Object.entries(r.known).map(([id, { body }]) => [id, body]));
        r.opened = true;
        const bed = JSON.stringify(course), got = await r.ask('open', { state, course, seed, places, bodies, bears: meadow.bed === bed ? meadow.bears : undefined }, TRIAL);
        meadow = { bed, bears: got.bears };
        return { ...got, known: r.known };
    };

    /** Something in the running world has failed it, or never ended: that is put back or taken out, and the world as it last was whole. */
    const mend = async (error) => {
        runner?.end();
        for (let e = error; ;) {
            // (What failed, if it is known and not as it came; else the last that was made or changed.)
            const edited = (n) => record.rules[n] !== undefined;
            const last = record.past.findLast((c) => (c.thing ? record.things[c.thing] && c.is : edited(c.rule)));
            const thing = e.thing && record.things[e.thing] ? e.thing : !edited(e.rule) && last?.thing ? last.thing : null;
            const line = e.line ? `, ${e.rule ?? 'its'} line ${e.line}` : '';
            let says, what;
            if (thing) {
                const bad = record.things[thing];
                says = `${bad.name} was taken away: ${e.message}${line}`;
                record.things = { ...record.things };
                delete record.things[thing];
                record.past.push({ thing, was: bad, is: null, says });
                what = { thing };
            } else {
                const name = edited(e.rule) ? e.rule : last?.rule ?? names.find(edited);
                if (!name) throw e;
                const bad = record.rules[name];
                failed.add(bad);
                const was = record.past.filter((c) => c.rule === name).map((c) => c.was ?? shipped[name]).findLast((t) => !failed.has(t)) ?? shipped[name];
                if (was === shipped[name]) delete record.rules[name]; else record.rules[name] = was;
                says = `the rule ${name} was put back: ${e.message}${line}`;
                record.past.push({ rule: name, was: bad, is: record.rules[name] ?? null, says });
                what = { rule: name };
            }
            mended.push(says);
            try {
                runner = createRunner(sources(), record.things);
                const got = await open(runner, kept, record);
                ({ recipes, known } = got);
                keep(got.world, keptAt);
                gone = keptAt;
                host.onChange?.(what);
                host.onTrouble?.(new ChangeError(says, { ...what, line: e.line }));
                return;
            } catch (again) { runner?.end(); e = again; }
        }
    };

    /** One step of the running world: s seconds of it, up to the time `at`. */
    const step = async (seconds, visitor, all, at, more = {}) => {
        try {
            const got = await runner.ask('go', { seconds, visitor, all, ...more },seconds > 60 ? TRIAL : ANSWER);
            gone = at;
            if (all) keep(got, at); else { hear(got.faults); world = { ...got, grass: world.grass, tale: world.tale }; }
        } catch (e) {
            if (closed) return;
            // (With the app's own rules failing too there is no world to go on with: what was saved stays as it is.)
            try { await mend(e); } catch (last) { closed = true; runner.end(); host.onTrouble?.(last); if (!host.since) throw last; }
        }
    };

    /** Let nothing else go on in the world while `fn` does. */
    const alone = async (fn) => {
        while (asking) await asking;
        const done = fn();
        asking = done.then(() => {}, () => {}).then(() => { asking = null; });
        return done;
    };

    let pressed = [];
    host.press = (id, label) => { if (record.things[id] && pressed.length < 20) pressed.push([id, String(label).slice(0, 80)]); };
    let casts = [];
    host.cast = (c) => { const wrong = wrongWithCast(c?.spell, c); if (wrong) throw new TypeError(wrong); if (!c.to) throw new TypeError(`${c.spell}: say where to`); if (casts.length < 20) casts.push(c); };
    host.go = (visitor = null, driven = {}) => {
        if (asking || closed) return false;
        const at = now();
        // (A clock put back is no time at all.)
        if (at < gone) gone = at;
        const seconds = (at - gone) / 1000 + owed;
        if (seconds < TICK) return false;
        const active = Boolean(visitor) || Object.keys(driven).length > 0 || pressed.length > 0 || casts.length > 0;
        owed = 0;
        asking = step(seconds, visitor, at - wholeAt >= WHOLE || seconds > 60, at, { driven, pressed: pressed.splice(0), casts: casts.splice(0) }).then(() => {
            asking = null;
            if (now() - savedAt > (active ? SAVES : IDLE_SAVES)) save();
        });
        return true;
    };
    host.skip = (s) => { owed += Math.max(0, s); };
    host.weather = (fall, seconds = 3600) => alone(async () => {
        const at = now();
        await step(Math.max(0, at - gone) / 1000, null, true, at);
        const sky = { ...world.sky, asked: fall ? { fall, until: world.time + seconds } : null };
        if (!fall) sky.until = 0;
        keep((await open(runner, { ...world, sky }, record)).world, at);
        save();
    });

    /** `state` without where the things are that `to` puts elsewhere than they were put: they begin there. */
    const putIn = (state, to) => {
        if (!state?.things) return state;
        const moved = ([id, t]) => { const was = record.things[id]; return was && ['x', 'z', 'yaw'].some((k) => was[k] !== t[k]); };
        const gone = new Set(Object.entries(to.things).filter(moved).map(([id]) => id));
        return gone.size ? { ...state, things: Object.fromEntries(Object.entries(state.things).filter(([id]) => !gone.has(id))) } : state;
    };
    /** What the world would be by `to` ({ rules, course, things }): tried on a copy, in short if `brief`, or only begun if `known` (it is made of what has been tried), and how to make it so. */
    const tried = async (to, id = null, from = null, brief = false, known1 = false) => {
        const wrong = wrongWith(to.course);
        if (wrong) throw new ChangeError(wrong);
        const next = createRunner(sources(to.rules), to.things);
        try {
            const { recipes: made } = await open(next, putIn(kept, to), to), report = known1 ? null : await next.ask('trial', { of: id, from, brief }, TRIAL);
            return {
                report, recipes: made,
                drop: () => next.end(),
                keep: () => alone(async () => {
                    const at = now(), whole = await runner.ask('go', { seconds: Math.max(0, at - gone) / 1000, visitor: null, all: true }, TRIAL);
                    const got = await open(next, putIn(whole, to), to);
                    runner.end();
                    runner = next;
                    gone = at;
                    Object.assign(record, to);
                    ({ recipes, known } = got);
                    keep(got.world, at);
                }),
            };
        } catch (e) { next.end(); throw e; }
    };
    /** One change after another, each when the last is done. */
    const inTurn = (fn) => {
        const done = changing.then(async () => {
            if (closed) throw new ChangeError('the world is closed');
            host.trying = true;
            try { return await fn(); } finally { host.trying = false; }
        });
        changing = done.catch(() => {});
        return done;
    };
    /** What the record would be with the change `c` as it `to` (`was` or `is`) has it. */
    const withIt = (c, to) => {
        const next = { rules: { ...record.rules }, course: record.course, things: { ...record.things } };
        if (c.things) { for (const [id, t] of Object.entries(c.things)) if (t[to] === null) delete next.things[id]; else next.things[id] = t[to]; return next; }
        const [all, key] = c.rule ? [next.rules, c.rule] : c.thing ? [next.things, c.thing] : [next, 'course'];
        if (c[to] === null) delete all[key]; else all[key] = c[to];
        return next;
    };
    /** Try the change `c` as `to` has it. What it did to the world may only have shown in another: then that is told too. */
    const trying = async (c, to, from = null, brief = false, known1 = false) => {
        try { return await tried(withIt(c, to), c[to] ? c.thing ?? null : null, from, brief, known1); }
        catch (e) {
            if (!(e instanceof ChangeError) || (!c.rule && !c.thing) || (c.rule ? e.rule === c.rule : e.thing === c.thing)) throw e;
            const other = e.rule ? `the rule ${e.rule}` : e.thing ? `the thing ${e.thing}` : null;
            throw new ChangeError(other ? `${e.message} (in ${other}${e.line ? `, line ${e.line}` : ''})` : e.message, { rule: c.rule, thing: c.thing });
        }
    };
    /** How many changes there have been: what was tried before the last of them was tried on another world. */
    let count = 0;
    const tell = (c) => {
        count++;
        if (c.things) for (const id of Object.keys(c.things)) host.onChange?.({ thing: id }); else host.onChange?.(c.rule ? { rule: c.rule } : c.thing ? { thing: c.thing } : { course: record.course });
    };
    /** Make the change `c` as `to` has it, without more ado than it needs: what is only taken away is taken out of the world as it goes on. */
    const put = async (c, to, known1 = false) => {
        const all = c.things ?? (c.thing ? { [c.thing]: c } : null), ids = all && Object.keys(all);
        if (ids && ids.every((id) => all[id][to] === null)) await alone(async () => {
            const left = await runner.ask('without', { ids }, ANSWER);
            record.things = withIt(c, to).things;
            for (const set of [recipes, known]) for (const id of ids) delete set[id];
            keep(left, gone);
        });
        else await (await trying(c, to, null, false, known1)).keep();
        tell(c);
    };
    const enter = (c) => {
        record.past.push(c);
        if (record.past.length > KEPT) record.past.shift();
        record.ahead = [];
        save();
        return c;
    };
    /** The change `what` asks for, as the record has changes; null for none. */
    const changeOf = ({ rule, text: is, thing, put: as, things, course, says }) => {
        if (things !== undefined) {
            const all = Object.entries(things).map(([id, to]) => [id, changeOf({ thing: id, put: to })]).filter(([, c]) => c);
            return all.length ? { things: Object.fromEntries(all.map(([id, { was, is: now1 }]) => [id, { was, is: now1 }])), says: says ?? (all.length === 1 ? all[0][1].says : `${all.length} things were changed`) } : null;
        }
        if (rule !== undefined) {
            if (!names.includes(rule)) throw new ChangeError(`there is no rule ${rule}`);
            if (is === host.rule(rule)) return null;
            return { rule, was: record.rules[rule] ?? null, is: is === shipped[rule] ? null : String(is), says: says ?? `the rule ${rule} was changed` };
        }
        if (thing !== undefined) {
            const was = record.things[thing] ?? null;
            if (!as) return was && { thing, was, is: null, says: says ?? `${was.name} was taken away` };
            const made = ++record.made, now1 = { name: thing, x: 0, z: 0, yaw: 0, seed: made % 9973, ...was, ...as, made };
            return { thing, was, is: now1, says: says ?? (was ? `${now1.name} was changed` : `${now1.name} was made`) };
        }
        return { was: record.course, is: course, says: says ?? 'the stream was moved' };
    };

    host.try = (what, from = null, { brief = false } = {}) => inTurn(async () => {
        const c = changeOf(what);
        if (!c) return null;
        const t = await trying(c, 'is', from, brief), then = count;
        return {
            report: t.report, change: c, recipe: c.thing ? t.recipes[c.thing] : null, drop: t.drop,
            /** Make it so. (Has anything else been changed meanwhile, it is begun anew in the world as that has it; and a thing that was taken away meanwhile does not come back.) */
            keep: () => inTurn(async () => {
                if (then === count) { await t.keep(); tell(c); return enter(c); }
                t.drop();
                if (c.thing && c.was && !record.things[c.thing]) throw new ChangeError(`${c.was.name} was taken away meanwhile`, { thing: c.thing });
                if (c.thing) c.was = record.things[c.thing] ?? null;
                await put(c, 'is', true);
                return enter(c);
            }),
        };
    });
    host.change = (what, { known: known1 = false } = {}) => inTurn(async () => {
        const c = changeOf(what);
        if (!c) return null;
        await put(c, 'is', known1);
        return enter(c);
    });
    host.undo = () => inTurn(async () => {
        const c = record.past.at(-1);
        if (!c) return null;
        await put(c, 'was', !c.rule);
        record.past.pop();
        record.ahead.push(c);
        save();
        return c;
    });
    host.redo = () => inTurn(async () => {
        const c = record.ahead.at(-1);
        if (!c) return null;
        await put(c, 'is', !c.rule);
        record.ahead.pop();
        record.past.push(c);
        save();
        return c;
    });
    host.save = save;
    host.close = () => { save(); closed = true; runner.end(); mason.end(); };

    // Take it up where it was left, and let the time since then go by in it.
    const left = kept, away = left ? Math.max(0, (now() - record.at) / 1000) : 0, toldTo = left?.time ?? 0;
    try {
        runner = createRunner(sources(), record.things);
        const got = await open(runner, left, record);
        ({ recipes, known } = got);
        keep(got.world, record.at);
    } catch (e) { await mend(e); }
    const at = now();
    await step(Math.max(0, at - gone) / 1000, null, true, at);
    // (Had a rule to be put back in it, what was left of the time goes by under the one before.)
    if (gone < at) await step((at - gone) / 1000, null, true, at);
    host.since = { seconds: away, tale: left ? world.tale.filter((t) => t.time > toldTo) : [], mended, spoilt };
    save();
    return host;
}
