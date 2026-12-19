// host.js — keeps a world: its record (all that is saved of it), the Worker it
// runs in (core.js), and the one way anything in it is changed. A change, be
// it to a rule or to the stream, is the same thing: a second Worker is made
// with it, goes through it on a copy of the world while the first goes on, and
// only if that holds is the world handed over to it. So a rule that does not
// compile, throws, never ends or breaks the world changes nothing.
import { wrongWith } from "/app/world/land.js";

/** ms a Worker is given to come up, to go through a trial, and to answer while the world goes on. */
const UP = 5000, TRIAL = 5000, ANSWER = 5000, LOOK = 100;
/** s of the world to a tick; ms between whole worlds kept, and between saves. */
const TICK = 0.1, WHOLE = 2000, SAVES = 30000;
/** How many changes can be undone. */
const KEPT = 100;

/** What went wrong in a change, for who made it: `rule` and `line` are where, if it was in a rule. */
export class ChangeError extends Error {
    constructor(message, rule = null, line = null) { super(message); Object.assign(this, { name: 'ChangeError', rule, line }); }
}

/** The script of a Worker that runs the world by `sources` ({ name: text }), and where in it each rule's text begins. */
function script(sources) {
    const lines = ['import { start } from "/app/world/core.js";', 'const rules = {};'], starts = [];
    for (const [name, text] of Object.entries(sources)) {
        const from = /^export default\b/m;
        if (!from.test(text)) throw new ChangeError('a rule is written `export default { begin, step, pass }`', name);
        lines.push(`rules[${JSON.stringify(name)}] = (() => {`);
        starts.push({ name, first: lines.length + 1, last: lines.length + text.split('\n').length });
        lines.push(...text.replace(from, 'return').split('\n'), '})();');
    }
    lines.push('start(rules);');
    return { text: lines.join('\n'), starts };
}

/** A Worker that runs the world: ask(what, with, ms) resolves to its answer. */
function createRunner(sources) {
    const { text, starts } = script(sources), url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
    const worker = new Worker(url, { type: 'module' }), waiting = new Map();
    let next = 1, ended = null;
    /** The Worker's own words for what went wrong, as they are of use to who wrote the rule. */
    const told = (says) => {
        const first = says.split('\n')[0];
        for (const [, l] of says.matchAll(/blob-worker-\d+\.js:(\d+)/g)) {
            const at = starts.find((s) => Number(l) >= s.first && Number(l) <= s.last);
            if (at) return new ChangeError(first.replace(/\S*blob-worker-\d+\.js:\d+:\d+: /, '').replace(/^(\w*Error: )(error: )/, '$1'), at.name, Number(l) - at.first + 1);
        }
        return new ChangeError(first.replace(/^Error: /, ''));
    };
    const end = (error) => {
        if (ended) return;
        ended = error;
        worker.terminate();
        URL.revokeObjectURL(url);
        for (const w of waiting.values()) { clearInterval(w.timer); w.no(error); }
        waiting.clear();
    };
    const wait = (id, ms, late) => new Promise((yes, no) => {
        if (ended) { no(ended); return; }
        // (Counted by short looks at the clock, none for more than it was set:
        // a machine put to sleep meanwhile has not kept anyone waiting.)
        let spent = 0, last = Date.now();
        const timer = setInterval(() => {
            const t = Date.now();
            spent += Math.min(2 * LOOK, Math.max(0, t - last));
            last = t;
            if (spent >= ms) end(new ChangeError(late));
        }, LOOK);
        waiting.set(id, { yes, no, timer });
    });
    worker.onmessage = ({ data }) => {
        const w = waiting.get(data.up ? 0 : data.id);
        if (!w) return;
        waiting.delete(data.up ? 0 : data.id);
        clearInterval(w.timer);
        if (data.error) w.no(told(data.error)); else w.yes(data.got);
    };
    worker.onerror = (e) => { e.preventDefault?.(); end(told(String(e.message))); };
    const up = wait(0, UP, 'it never came up');
    up.catch(() => {});
    return {
        async ask(ask, more = {}, ms = ANSWER) {
            await up;
            const id = next++, got = wait(id, ms, 'it never came to an end');
            if (!ended) worker.postMessage({ id, ask, ...more });
            return got;
        },
        end: () => end(new ChangeError('ended')),
    };
}

/** A world as it is written down, and as it is read. */
const written = (world) => ({ ...world, grass: Array.from(world.grass, (g) => Math.round(g * 1000) / 1000) });
const read = (world) => ({ ...world, grass: Float32Array.from(world.grass) });

/**
 * Open the world `store` keeps ({ read() -> text or null, write(text), aside()
 * }, store.js), or begin one there. `shipped` is the text of each rule as it
 * comes with the app; `now()` the time, ms. Resolves to the world's host:
 *
 *  world        the world as last heard of (its `grass` and `tale` up to 2 s old)
 *  course       the stream's moves (land.js)
 *  rule(name)   a rule's text, shipped(name) as it came; `rules` their names; changed(name) whether it is as it came no more
 *  since        { seconds, tale, mended }: how long nobody was here, what came about, what had to be put back
 *  go(visitor)  let the time that has passed go by, the visitor at [x, z] or null
 *  skip(s)      let s seconds more go by
 *  change(what) { rule, text } or { course }: resolves when it is so, rejects with a ChangeError if it cannot be
 *  undo(), redo(), past, ahead      and what each would put back, in words
 *  onChange(what)  called when `course` or a rule has become another; onTrouble(error) when one had to be put back
 *  save(), close()
 */
export async function openWorld({ store, shipped, now, seed = 1 }) {
    const names = Object.keys(shipped);
    let record = null, spoilt = false;
    const text = store.read();
    if (text) {
        try {
            record = JSON.parse(text);
            if (!record.world || wrongWith(record.course) || !Array.isArray(record.past)) throw new Error('no world in it');
        } catch { store.aside(); record = null; spoilt = true; }
    }
    record ??= { course: [], rules: {}, past: [], ahead: [], world: null, at: now() };

    const sources = () => Object.fromEntries(names.map((n) => [n, record.rules[n] ?? shipped[n]]));
    let runner = null, kept = record.world ? read(record.world) : null, keptAt = record.at, gone = record.at, world = kept;
    let asking = null, wholeAt = 0, owed = 0, changing = Promise.resolve(), closed = false, savedAt = now();
    const failed = new Set(), mended = [];

    const host = {
        get world() { return world; },
        get course() { return record.course; },
        rules: names,
        rule: (name) => sources()[name],
        shipped: (name) => shipped[name],
        changed: (name) => record.rules[name] !== undefined,
        get past() { return record.past.map((c) => c.says); },
        get ahead() { return record.ahead.map((c) => c.says); },
        since: null, onChange: null, onTrouble: null,
        /** Whether a change is being tried. */
        trying: false,
    };

    const keep = (whole, at) => { kept = world = whole; keptAt = at; wholeAt = at; };
    const save = () => {
        if (!kept) return;
        const { course, rules, past, ahead } = record;
        store.write(JSON.stringify({ course, rules, past, ahead, at: keptAt, world: written(kept) }));
        savedAt = now();
    };

    /** A rule of the running world has failed it: that rule as it was before, the world as it last was whole. */
    const mend = async (error) => {
        runner?.end();
        for (let e = error; ;) {
            // (It may have failed in a rule that is as it came, by what another did to the world, or never have
            // ended, and then nobody knows where: so if not the one that failed, the last to be changed.)
            const edited = (n) => record.rules[n] !== undefined;
            const name = edited(e.rule) ? e.rule : record.past.findLast((c) => edited(c.rule))?.rule ?? names.find(edited);
            if (!name) throw e;
            const bad = record.rules[name], line = e.line ? `, ${e.rule} line ${e.line}` : '';
            failed.add(bad);
            const was = record.past.filter((c) => c.rule === name).map((c) => c.was ?? shipped[name]).findLast((t) => !failed.has(t)) ?? shipped[name];
            if (was === shipped[name]) delete record.rules[name]; else record.rules[name] = was;
            const says = `the rule ${name} was put back: ${e.message}${line}`;
            record.past.push({ rule: name, was: bad, is: record.rules[name] ?? null, says });
            mended.push(says);
            try {
                runner = createRunner(sources());
                keep(await runner.ask('open', { state: kept, course: record.course, seed }), keptAt);
                gone = keptAt;
                host.onChange?.({ rule: name });
                host.onTrouble?.(new ChangeError(says, name, e.line));
                return;
            } catch (again) { runner.end(); e = again; }
        }
    };

    /** One step of the running world: s seconds of it, up to the time `at`. */
    const step = async (seconds, visitor, whole, at) => {
        try {
            const got = await runner.ask('go', { seconds, visitor, whole });
            gone = at;
            if (whole) keep(got, at); else world = { ...got, grass: world.grass, tale: world.tale };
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

    host.go = (visitor = null) => {
        if (asking || closed) return;
        const at = now();
        // (A clock put back is no time at all.)
        if (at < gone) gone = at;
        const seconds = (at - gone) / 1000 + owed;
        if (seconds < TICK) return;
        owed = 0;
        asking = step(seconds, visitor, at - wholeAt >= WHOLE || seconds > 60, at).then(() => {
            asking = null;
            if (now() - savedAt > SAVES) save();
        });
    };
    host.skip = (s) => { owed += Math.max(0, s); };

    /** Make the world go on by `rules` and `course`, if it can. */
    const turnTo = async (rules, course) => {
        const wrong = wrongWith(course);
        if (wrong) throw new ChangeError(wrong);
        const next = createRunner(Object.fromEntries(names.map((n) => [n, rules[n] ?? shipped[n]])));
        try {
            await next.ask('open', { state: kept, course, seed });
            await next.ask('trial', {}, TRIAL);
            await alone(async () => {
                const at = now(), whole = await runner.ask('go', { seconds: Math.max(0, at - gone) / 1000, visitor: null, whole: true });
                const opened = await next.ask('open', { state: whole, course, seed });
                runner.end();
                runner = next;
                gone = at;
                Object.assign(record, { rules, course });
                keep(opened, at);
            });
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
    /** Put `to` (`was` or `is` of the change c) in its place. */
    const put = async (c, to) => {
        const rules = { ...record.rules };
        if (c.rule) { if (c[to] === null) delete rules[c.rule]; else rules[c.rule] = c[to]; }
        try { await turnTo(rules, c.rule ? record.course : c[to]); }
        catch (e) {
            if (!(e instanceof ChangeError) || !c.rule || e.rule === c.rule) throw e;
            // (What this rule did to the world may only have shown in another.)
            throw new ChangeError(e.rule ? `${e.message} (in the rule ${e.rule}${e.line ? `, line ${e.line}` : ''})` : e.message, c.rule);
        }
        host.onChange?.(c.rule ? { rule: c.rule } : { course: record.course });
        return c;
    };

    host.change = ({ rule, text: is, course, says }) => inTurn(async () => {
        let c;
        if (rule !== undefined) {
            if (!names.includes(rule)) throw new ChangeError(`there is no rule ${rule}`);
            if (is === host.rule(rule)) return null;
            c = { rule, was: record.rules[rule] ?? null, is: is === shipped[rule] ? null : String(is), says: says ?? `the rule ${rule} was changed` };
        } else c = { was: record.course, is: course, says: says ?? 'the stream was moved' };
        await put(c, 'is');
        record.past.push(c);
        if (record.past.length > KEPT) record.past.shift();
        record.ahead = [];
        save();
        return c;
    });
    host.undo = () => inTurn(async () => {
        const c = record.past.at(-1);
        if (!c) return null;
        await put(c, 'was');
        record.past.pop();
        record.ahead.push(c);
        save();
        return c;
    });
    host.redo = () => inTurn(async () => {
        const c = record.ahead.at(-1);
        if (!c) return null;
        await put(c, 'is');
        record.ahead.pop();
        record.past.push(c);
        save();
        return c;
    });
    host.save = save;
    host.close = () => { save(); closed = true; runner.end(); };

    // Take it up where it was left, and let the time since then go by in it.
    const left = kept, away = left ? Math.max(0, (now() - record.at) / 1000) : 0, toldTo = left?.time ?? 0;
    try {
        runner = createRunner(sources());
        keep(await runner.ask('open', { state: left, course: record.course, seed }), record.at);
    } catch (e) { await mend(e); }
    const at = now();
    await step(Math.max(0, at - gone) / 1000, null, true, at);
    // (Had a rule to be put back in it, what was left of the time goes by under the one before.)
    if (gone < at) await step((at - gone) / 1000, null, true, at);
    host.since = { seconds: away, tale: left ? world.tale.filter((t) => t.time > toldTo) : [], mended, spoilt };
    save();
    return host;
}
