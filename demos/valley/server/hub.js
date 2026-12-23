// hub.js — the pages that have joined the world: what each is told of it, where
// its visitor stands, and the painter's pictures.
import { openDoor } from "/app/server/door.js";
import { createActs } from "/app/world/acts.js";
import { workOf } from "/app/world/levers.js";
import { SPEECH, VERSION, packBytes, packGrass, packSound, unpackBytes, unpackSound } from "/app/net/wire.js";

/** ms between steps of the world (visited, and idle), and that the painter is given for what it is asked. */
const TICK = 100, IDLE = 2000, PAINTS = 60000;
/** s of speech that are listened to at once. */
const LONGEST = 60;

/** A thing as a page is told of it: all but its code. */
const shownOf = ({ text, ...thing }) => thing;

/** How many have come, into any room: each goes by its own number. */
let came = 0;

/**
 * Let pages join the world of `host` (world/host.js) as the `room` of that name behind `door`
 * (door.js), or behind a door of its own at `port` of `address`, and keep it going; `act` is how
 * what is asked by hand is done (world/acts.js), if not as usual. onSay(text, visitor, who) is called when a visitor says something in words,
 * onVoice(pcm, visitor, who) when one says it aloud,
 * greet() is what is told besides to one who has come, if anything,
 * onStop() when one wants whoever works for them to stop, onJoin(role) when one has come,
 * onAct(act, got, who) when one has done something to it themselves (world/acts.js).
 * Returns { port, tell(message), tellOne(who, message), visitor (the one who spoke or came last:
 * { at, yaw, gaze, self, driven } (net/far.js) or null), visitorOf(who), has(who), paint(ask) -> [{ data, width, height }] or null
 * without a painter, hasPainter, close() }.
 */
export function createHub(host, { port, address, door = null, room = 'valley', act = createActs(host), greet = () => null, onSay, onVoice, onStop, onJoin, onAct } = {}) {
    const own = door ?? openDoor({ port, address }), all = new Map(), paints = new Map();
    let last = null, next = 1, seen = null, grown = null, taleEnd = null, stepAt = 0;
    const send = (socket, m) => { if (socket.readyState === 1) socket.send(typeof m === 'string' || m instanceof Uint8Array ? m : JSON.stringify(m)); };
    const tell = (m) => { const text = JSON.stringify(m); for (const [s, c] of all) if (c.role) send(s, text); };
    const tellVisitors = (m) => { const text = JSON.stringify(m); for (const [s, c] of all) if (c.role === 'visitor') send(s, text); };
    const hasVisitors = () => [...all.values()].some((c) => c.role === 'visitor');
    const recordOf = () => ({ course: host.course, things: Object.fromEntries(Object.entries(host.things).map(([id, t]) => [id, shownOf(t)])), past: host.past.slice(-20), ahead: host.ahead.slice(-20) });
    /** The client that goes by `who`, or if it is gone the one who spoke or came last. */
    const clientOf = (who) => [...all.values()].find((c) => c.who === who) ?? last;
    /** Where visitors have the things they are or drive, by id; only what can be so. */
    const drivenNow = () => {
        const driven = {}, fine = (v, most) => Number.isFinite(v) && Math.abs(v) <= most;
        for (const { here } of all.values()) for (const [id, d] of Object.entries(here?.driven ?? {})) if (host.things[id] && d && fine(d.x, 550) && fine(d.z, 550) && fine(d.y, 390) && d.y > -19 && fine(d.yaw, 1e6)) {
            const { air } = d;
            driven[id] = { x: d.x, y: d.y, z: d.z, yaw: d.yaw, going: fine(d.going, 100) ? d.going : 0, turn: fine(d.turn, 20) ? d.turn : 0, tilt: fine(d.tilt, 2) ? d.tilt : 0, roll: fine(d.roll, 4) ? d.roll : 0, steer: fine(d.steer, 2) ? d.steer : 0, ...(d.work && host.recipes[id]?.levers ? { work: workOf(host.recipes[id], d.work) } : {}), air: air && fine(air.bank, 4) && fine(air.climb, 4) && fine(air.flap, 4) ? { bank: air.bank, climb: air.climb, flap: air.flap } : null };
        }
        return driven;
    };
    const painterEntry = () => [...all].find(([, c]) => c.role === 'painter') ?? null;

    own.room(room, (socket, hello) => {
        const client = { role: hello.hello, old: hello.version !== VERSION, here: null, who: ++came, socket, grown: host.world.grown };
        all.set(socket, client);
        socket.onclose = () => {
            all.delete(socket);
            if (last === client) last = [...all.values()].find((c) => c.here) ?? null;
            if (client.role === 'painter') { for (const p of paints.values()) p.done(null); paints.clear(); }
        };
        socket.onmessage = async ({ data }) => {
            if (typeof data !== 'string') {
                const { head, parts } = unpackBytes(data);
                if (head.voice) { last = client; onVoice?.(unpackSound(parts[0]).subarray(0, LONGEST * SPEECH), client.here, client.who); return; }
                const p = paints.get(head.painted);
                paints.delete(head.painted);
                p?.done(parts.map((d) => ({ data: d, width: head.width, height: head.height })));
                return;
            }
            const m = JSON.parse(data);
            if (m.here) {
                client.here = m.here;
                last ??= client;
                // (Told once it is seen, when the page listens.)
                if (client.old) { client.old = false; send(socket, { says: 'Your copy of the valley is another than the one here: things will stand askew. Pull broworkshop and join again.' }); }
            }
            else if (m.say) { last = client; onSay?.(m.say.slice(0, 2000), client.here, client.who); }
            else if (m.press) host.press(m.press, m.label);
            // (One that is wrong is none.)
            else if (m.cast) { try { host.cast(m.cast); } catch { /* */ } }
            else if (m.act) {
                try { const got = await act(m.act, client.here); onAct?.(m.act, got, client.who); send(socket, { id: m.id, answer: got }); }
                catch (e) { onAct?.(m.act, { refused: e.message }, client.who); send(socket, { id: m.id, answer: null, error: e.message }); }
            }
            else if (m.stop) onStop?.();
            else if (m.skip > 0) host.skip(Math.min(m.skip, 30 * 86400));
            else if (m.undo || m.redo) {
                try { const c = await (m.undo ? host.undo() : host.redo()); send(socket, { id: m.id, answer: c ? { says: c.says } : null }); }
                catch (e) { send(socket, { id: m.id, answer: null, error: e.message }); }
            } else if (m.see) {
                // (A picture for a visitor: as the painter would be asked.)
                const pictures = await hub.paint({ shots: [m.see], width: m.see.width, height: m.see.height });
                if (pictures) send(socket, packBytes({ id: m.id, width: pictures[0].width, height: pictures[0].height }, [pictures[0].data]));
                else send(socket, { id: m.id, answer: null, error: 'there is no painter' });
            }
        };
        onJoin?.(client.role);
        const { grass, tale } = host.world;
        send(socket, { world: { ...host.world, faults: undefined, grass: grass && packGrass(grass), tale: tale.slice(-20) }, record: recordOf(), recipes: host.recipes, since: host.since });
        const more = greet();
        if (more) send(socket, more);
    });

    host.onChange = ({ course, thing }) => tell({
        change: { course, thing, put: thing && host.things[thing] ? shownOf(host.things[thing]) : null, recipe: thing ? host.recipes[thing] : undefined, state: host.world.things, past: host.past.slice(-20), ahead: host.ahead.slice(-20) },
    });

    const timer = setInterval(() => {
        const visited = hasVisitors(), t = Date.now();
        if (!visited && t - stepAt < IDLE) return;
        stepAt = t;
        // (Where one is, if one is among what goes on; the herd minds the one who spoke last.)
        host.go(last?.here?.at ?? null, drivenNow());
        const { world } = host;
        if (!visited || world === seen) return;
        seen = world;
        const { grass, tale, faults, ...go } = world;
        tellVisitors({ go });
        if (grass && world.grown !== grown) { grown = world.grown; tellVisitors({ grass: packGrass(grass), grown }); }
        if (tale.at(-1)?.time !== taleEnd) { taleEnd = tale.at(-1)?.time; tellVisitors({ tale: tale.slice(-20) }); }
    }, TICK);

    const hub = {
        port: own.port,
        tell,
        has: (who) => [...all.values()].some((c) => c.who === who),
        tellOne(who, m) { const c = clientOf(who); if (c) send(c.socket, m); },
        visitorOf: (who) => clientOf(who)?.here ?? null,
        /** Have every visitor hear `samples`, the keeper's voice. */
        sound(samples, rate) { const all1 = packBytes({ spoken: rate }, [packSound(samples)]); for (const [s, c] of all) if (c.role === 'visitor') send(s, all1); },
        get visitor() { return last?.here ?? null; },
        get hasPainter() { return Boolean(painterEntry()); },
        /** Pictures of the world, or of it as `shots` have it: paint.js has what can be asked. */
        paint(ask) {
            const entry = painterEntry();
            if (!entry) return Promise.resolve(null);
            const [socket, client] = entry, { world } = host, { grass, tale, faults, ...go } = world;
            // (The painter rests between pictures; catch it up right before it paints.)
            send(socket, { go });
            if (grass && world.grown !== client.grown) { client.grown = world.grown; send(socket, { grass: packGrass(grass), grown: world.grown }); }
            return new Promise((yes) => {
                const id = next++, timer = setTimeout(() => done(null), PAINTS), done = (got) => { clearTimeout(timer); paints.delete(id); yes(got); };
                paints.set(id, { done });
                send(socket, { paint: { ...ask, id } });
            });
        },
        close() { clearInterval(timer); if (!door) own.close(); },
    };
    return hub;
}
