// far.js — a world that goes on at a server (server/main.js), as a page has it:
// the same to the page as a world of its own (world/host.js), but that every
// change is asked for, and comes when the server has made it.
import { VERSION, packBytes, packSound, unpackBytes, unpackGrass, unpackSound } from "/app/net/wire.js";

/** ms between tries to come back to a server that is gone, and between tellings of where one is. */
const AGAIN = 1500, TELLS = 95;

/**
 * Join the world at `url`, a ws:// address, as a 'visitor' or its 'painter'
 * (paint.js); its `room` is the valley, or the 'chamber'. Resolves to a host with, over world/host.js's:
 *
 *  far               true
 *  say(text)         say something in the valley; stop() whoever is at work on it
 *  here({ at, yaw, gaze, on, hand, self, driven })  where one stands, [x, z], the place one points at, [x, y, z], and the thing that is there, what one has in hand, what one is or is on, and where one has what one drives (self.js)
 *  press(id, label)  press a button on the panel of the thing `id`
 *  cast(c)          cast a spell (world/spells.js)
 *  act(a)           do `a` to the valley oneself (world/acts.js): resolves to { says, ids }, or rejects with why not
 *  onSelf(self)     called when one is to be something, or go, otherwise (self.js)
 *  onHear(what)     what is said and done there: { heard }, { says, done }, { doing }, { leaves } (what it was making, for something else), { idle }
 *  onVoice(pcm, rate)  the keeper's voice, saying what it says
 *  onAsk(message)   for the painter: what it is asked; send(message) its answer
 */
export function joinWorld(url, { role = 'visitor', room = 'valley' } = {}) {
    let socket = null, world = null, record = { course: [], things: {}, past: [], ahead: [] }, recipes = {}, me = null, toldAt = -Infinity, opened = null, failed = null;
    // (What the painter is asked before its page is there waits for it.)
    const asked = new Map(), early = [];
    let next = 1, onAsk = null;
    const ready = new Promise((yes, no) => { opened = yes; failed = no; });
    const send = (m) => { if (socket?.readyState === 1) socket.send(m instanceof Uint8Array ? m : JSON.stringify(m)); };
    /** Ask the server for something: resolves with its answer. */
    const ask = (m) => new Promise((yes, no) => { const id = next++; asked.set(id, { yes, no }); send({ ...m, id }); });

    const host = {
        far: true, rules: [], since: { seconds: 0, tale: [], mended: [], spoilt: false },
        get world() { return world; },
        get course() { return record.course; },
        get things() { return record.things; },
        get recipes() { return recipes; },
        get past() { return record.past; },
        get ahead() { return record.ahead; },
        /** Whether the server is there. */
        get joined() { return socket?.readyState === 1; },
        /** What one carries (world/shop.js's list). */
        satchel: [],
        onChange: null, onTrouble: null, onHear: null, onVoice: null, onSelf: null,
        get onAsk() { return onAsk; },
        set onAsk(fn) { onAsk = fn; for (const ask of early.splice(0)) fn(ask); },
        send, ask,
        go() {},
        here(now) { me = now; const t = performance.now(); if (t - toldAt > TELLS) { toldAt = t; send({ here: me }); } },
        say: (text) => send({ say: String(text) }),
        press: (id, label) => send({ press: id, label }),
        cast: (c) => send({ cast: c }),
        act: (a) => ask({ act: a }),
        /** Say it aloud: `pcm` is the sound of it, floats at wire.js's SPEECH. */
        speak: (pcm) => send(packBytes({ voice: true }, [packSound(pcm)])),
        stop: () => send({ stop: true }),
        skip: (seconds) => send({ skip: seconds }),
        undo: () => ask({ undo: true }),
        redo: () => ask({ redo: true }),
        close() { closed = true; socket?.close(); },
    };
    let closed = false;

    const hear = (m) => {
        if (m.world) {
            const first = !world;
            record = m.record;
            recipes = m.recipes;
            world = { ...m.world, ...(m.world.grass ? { grass: unpackGrass(m.world.grass) } : {}) };
            host.since = m.since ?? host.since;
            if (first) opened(host); else { host.onHear?.({ idle: true }); host.onChange?.({ course: record.course }); }
        } else if (!world) return;
        else if (m.go) world = { ...world, ...m.go };
        else if (m.grass) world = { ...world, grass: unpackGrass(m.grass), grown: m.grown };
        else if (m.tale) world = { ...world, tale: m.tale };
        else if (m.change) {
            const { course, thing, put, recipe, past, ahead } = m.change, things = { ...record.things };
            if (thing) { if (put) { things[thing] = put; recipes = { ...recipes, [thing]: recipe }; } else delete things[thing]; }
            record = { course: course ?? record.course, things, past, ahead };
            if (m.change.state) world = { ...world, things: m.change.state };
            host.onChange?.({ course, thing });
        } else if (m.satchel) host.satchel = m.satchel;
        else if (m.self) host.onSelf?.(m.self);
        else if (m.trouble) host.onTrouble?.(new Error(m.trouble));
        else if (m.answer !== undefined) {
            const w = asked.get(m.id);
            asked.delete(m.id);
            if (m.error) w?.no(new Error(m.error)); else w?.yes(m.answer);
        } else if (m.paint) { if (onAsk) onAsk(m.paint); else early.push(m.paint); }
        else host.onHear?.(m);
    };
    const join = () => {
        const mine = socket = new WebSocket(url);
        socket.binaryType = 'arraybuffer';
        socket.onopen = () => { send({ hello: role, version: VERSION, room }); if (me) send({ here: me }); };
        socket.onmessage = ({ data }) => { if (typeof data === 'string') hear(JSON.parse(data)); else { const { head, parts } = unpackBytes(data); if (head.spoken) { host.onVoice?.(unpackSound(parts[0]), head.spoken); return; } asked.get(head.id)?.yes({ ...head, parts }); asked.delete(head.id); } };
        socket.onclose = () => {
            // (Each is come back from once, however often it says it has closed.)
            if (socket !== mine) return;
            socket = null;
            for (const w of asked.values()) w.no(new Error('the valley is out of reach'));
            asked.clear();
            if (closed) return;
            if (!world && role === 'visitor') { failed(new Error(`there is no valley at ${url}`)); return; }
            host.onHear?.({ lost: true });
            setTimeout(join, AGAIN);
        };
        socket.onerror = () => {};
    };
    join();
    return ready;
}
