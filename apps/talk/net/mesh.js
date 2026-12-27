// Everyone at home, and what goes between them. Each machine is connected
// straight to each other one; there is no server and nobody in charge.
//
//   const mesh = new Mesh({ id, name, on: { change, left, track, message, file } });
//   mesh.listen();             // who is there; sends nothing
//   await mesh.join();         // be there
//   mesh.setVoice(track); mesh.talkTo('all');
//
// It has no picture and opens no device: sound and pictures come in as
// tracks, so it runs the same with a microphone and with a tone in a test.

import { networkSignature } from '/lib/voice/addresses.js';
import { Discovery } from './discovery.js';
import { Links } from './links.js';
import { Peer } from '/lib/voice/peer.js';
import { Files } from './files.js';

const TICK = 250;
const LONGEST_TEXT = 4000;
const SIGNALS = new Set(['offer', 'answer', 'candidate', 'again', 'restart']);
const newName = () => crypto.randomUUID();

/** The times things take, in ms; a test may pass shorter ones. */
const TIMES = {
    announce: 2000,     // between two announcements
    quiet: 10000,       // without a sign of a person: away
    forget: 120000,     // away for so long: gone
    asleep: 5000,       // a clock that jumped so far was a machine asleep
    network: 3000,      // between two looks at this machine's addresses
    dial: 2500,         // between two tries to reach a person
    deadLink: 7000,
};

export class Mesh {
    /**
     * @param {Object} o
     * @param {string} o.id this installation's own name for itself, always the same
     * @param {string} o.name what the others see
     * @param {Object} o.on change(person), left(person), track(person, kind, track|null),
     *   message(message), file(file)
     * @param {number} [o.port] the first of the ports announcements go to
     * @param {boolean} [o.alone] this machine only, for tests
     * @param {Object} [o.times] instead of some of TIMES
     */
    constructor({ id, name, on, port, alone, times }) {
        this.id = id;
        this.name = name;
        this.on = on;
        this.times = { ...TIMES, ...times };
        this.boot = newName();       // new each time one joins
        this.joined = false;
        this.people = new Map();
        this.left = new Set();       // the boots of those who said goodbye
        this.target = '';            // '' nobody, 'all', or a person's id
        this.voice = null;
        this.picture = null;
        this.open = true;            // not muted
        this.gate = true;            // there is something to be heard
        this.deaf = false;
        this.gain = 1;               // what our voice should be turned up by, there
        this.outbox = new Map();     // id -> messages not yet acknowledged
        this.seen = new Map();       // id -> the numbers of messages that came
        this.discovery = new Discovery({ onBeacon: (b, address) => this.heard(b, address), port, alone });
        this.links = new Links({
            me: () => ({ id: this.id, boot: this.boot, name: this.name, port: this.links.port }),
            onUp: (who) => this.linked(who),
            onDown: (who) => this.unlinked(who),
            onMessage: (who, m) => this.signalled(who, m),
            onSign: (who) => {
                const p = this.people.get(who);
                if (p) p.heard = Date.now();
            },
            patience: this.times.deadLink,
            alone,
        });
        this.files = new Files({
            say: (who, m) => this.say(who, m),
            channel: (who) => this.bytesTo(who),
            onChange: (file) => this.on.file(file),
        });
        this.timer = 0;
    }

    // ---- coming and going --------------------------------------------------

    /** See who is there. Nothing is sent. */
    listen() {
        if (this.timer) return;
        this.last = Date.now();
        this.looked = 0;
        this.announced = 0;
        this.signature = networkSignature();
        this.discovery.listen();
        this.timer = setInterval(() => this.tick(), TICK);
    }

    async join() {
        this.listen();
        if (this.joined) return;
        this.joined = true;
        this.boot = newName();
        await this.links.open();
        this.announced = 0;
        this.tick();
    }

    leave() {
        if (!this.joined) return;
        this.talkTo('');
        this.discovery.announce(this.beacon(true));
        for (const p of this.people.values()) {
            if (p.linked) this.links.send(p.id, { t: 'bye' });
            this.part(p);
            this.files.lost(p.id, true);
        }
        this.joined = false;
        this.links.close();
        for (const p of this.people.values()) this.on.change(p);
    }

    /** End for good. */
    close() {
        this.leave();
        clearInterval(this.timer);
        this.timer = 0;
        this.discovery.close();
        for (const p of Array.from(this.people.values())) this.forget(p);
    }

    beacon(bye) {
        const b = { id: this.id, boot: this.boot, name: this.name, port: this.links.port };
        if (bye) b.bye = true;
        return b;
    }

    rename(name) {
        this.name = name;
        this.announced = 0;
        this.tellAll();
    }

    // ---- people ------------------------------------------------------------

    /** Somebody is there: from an announcement or from their own call. */
    meet({ id, boot, name, address, port }) {
        const now = Date.now();
        let p = this.people.get(id);
        if (p && p.boot !== boot) {   // they started anew
            this.part(p);
            this.files.lost(id, true);
            p.boot = boot;
        }
        if (!p) {
            p = {
                id, boot, name, address, port, linked: false, connected: false, away: false, peer: null,
                alone: now, dialled: 0, talk: '', open: true, deaf: false, camera: false, gain: 1, loud: 0,
                voice: null, picture: null,
            };
            this.people.set(id, p);
        }
        const news = p.name !== name || p.away || !p.heard;
        Object.assign(p, { name, address, port: port || p.port, heard: now, away: false });
        if (news) this.on.change(p);
        return p;
    }

    heard(beacon, address) {
        if (beacon.id === this.id || this.left.has(beacon.boot)) return;
        const known = this.people.get(beacon.id);
        if (beacon.bye) {
            this.left.add(beacon.boot);
            if (known && known.boot === beacon.boot) this.forget(known);
            return;
        }
        if (known && known.boot !== beacon.boot) this.links.cut(beacon.id);   // that was to the old one
        const p = this.meet({ ...beacon, address });
        if (this.joined && !p.linked) this.reach(p, Date.now());
    }

    /** End the connection to a person, who may be there still. */
    part(p) {
        const peer = p.peer;
        p.peer = null;
        if (peer) peer.close();
        for (const kind of ['voice', 'picture']) {
            if (p[kind]) p[kind].stop();
            p[kind] = null;
        }
        Object.assign(p, { connected: false, talk: '', open: true, deaf: false, camera: false, loud: 0 });
    }

    forget(p) {
        this.part(p);
        this.people.delete(p.id);
        this.links.cut(p.id);
        this.files.lost(p.id, true);
        if (this.target === p.id) this.talkTo('');
        this.on.left(p);
    }

    // ---- links -------------------------------------------------------------

    /** The lower id dials; the other one only when that does not come. */
    reach(p, now) {
        if (!p.port || now - p.dialled < this.times.dial) return;
        if (this.id > p.id && now - p.alone < this.times.dial) return;
        p.dialled = now;
        this.links.dial(p.id, p.address, p.port);
    }

    linked(who) {
        this.left.delete(who.boot);
        const p = this.meet(who);
        p.linked = true;
        if (!p.peer) p.peer = this.connect(p);
        p.peer.tick(Date.now(), true);
        this.on.change(p);
    }

    unlinked(id) {
        const p = this.people.get(id);
        if (!p) return;
        Object.assign(p, { linked: false, alone: Date.now(), dialled: 0 });
        this.on.change(p);
    }

    signalled(id, m) {
        const p = this.people.get(id);
        if (!p) return;
        if (m.t === 'bye') {
            this.left.add(p.boot);
            this.forget(p);
        } else if (SIGNALS.has(m.t) && p.peer) {
            p.peer.take(m);
        }
    }

    connect(p) {
        const peer = new Peer({
            lead: this.id < p.id,
            signal: (m) => this.links.send(p.id, m),
            on: {
                state: (connected) => {
                    p.connected = connected;
                    if (!connected) p.loud = 0;
                    else Object.assign(p, { heard: Date.now(), away: false });
                    if (this.people.has(p.id)) this.on.change(p);
                },
                track: (kind, track) => this.on.track(p, kind, track),
                words: (m) => { if (p.peer === peer) this.heed(p, m); },
                wordsOpen: () => {
                    this.tell(p);
                    for (const { packet } of this.outbox.get(p.id) || []) peer.say(packet);
                },
                bytes: (data) => this.files.take(p.id, data),
                bytesLow: () => this.files.room(p.id),
                bytesClosed: () => this.files.lost(p.id, false),
            },
        });
        this.route(p, peer);
        return peer;
    }

    // ---- time --------------------------------------------------------------

    tick() {
        const now = Date.now(), t = this.times;
        const slept = now - this.last > t.asleep;
        this.last = now;
        if (now - this.looked > t.network || slept) {
            this.looked = now;
            const signature = networkSignature();
            if (slept || signature !== this.signature) this.renew(now);
            this.signature = signature;
        }
        this.discovery.tick();
        if (this.joined) {
            this.links.tick(now);
            if (this.links.port && now - this.announced > t.announce) {
                this.announced = now;
                this.discovery.announce(this.beacon(false));
            }
        }
        for (const p of Array.from(this.people.values())) {
            // A connection is seen to break seconds after the last sign over it, and
            // the wait for another goes from that sign, not from when it was seen.
            if (p.connected) p.heard = Math.max(p.heard, now - t.quiet);
            const quiet = now - p.heard;
            if (quiet > (this.joined ? t.forget : t.quiet)) { this.forget(p); continue; }
            if (quiet > t.quiet && !p.away) {
                p.away = true;
                this.on.change(p);
            }
            if (!this.joined) continue;
            if (!p.linked) this.reach(p, now);
            if (p.peer) p.peer.tick(now, p.linked);
        }
    }

    /** The machine slept, or has another address: begin every way anew. */
    renew(now = Date.now()) {
        this.discovery.renew();
        this.announced = 0;
        for (const p of this.people.values()) {
            p.heard = now;
            if (p.peer) p.peer.refresh();
        }
        this.links.cutAll();
    }

    // ---- sound and picture ---------------------------------------------------

    /** Whether what we say goes to this person. */
    reaches(p) { return this.joined && !!this.target && (this.target === 'all' || this.target === p.id); }

    /** Every person who hears us, as things stand. */
    listeners() {
        return Array.from(this.people.values()).filter((p) => this.voice && this.reaches(p) && p.connected && !p.away);
    }

    /** Give a person their own copy of our tracks, or take it back. */
    route(p, peer = p.peer) {
        for (const [kind, name] of [['audio', 'voice'], ['video', 'picture']]) {
            const from = this[name];
            const wanted = !!peer && !!from && this.reaches(p);
            const had = p[name];
            if (wanted && !had) p[name] = from.clone();
            if (!wanted) p[name] = null;
            if (p.voice) p.voice.enabled = this.open && this.gate;
            if (peer) peer.send(kind, p[name]);
            if (!wanted && had) had.stop();
        }
    }

    routeAll() {
        for (const p of this.people.values()) this.route(p);
        this.tellAll();
    }

    replace(name, track) {
        if (this[name] === track) return;
        this[name] = null;
        for (const p of this.people.values()) this.route(p);
        this[name] = track;
        this.routeAll();
    }

    /** The track that is our voice, or null: then nobody hears anything. */
    setVoice(track) { this.replace('voice', track); }

    /** The track that is our picture. It goes to those our voice goes to. */
    setPicture(track) { this.replace('picture', track); }

    /** '' for nobody, 'all', or a person's id. */
    talkTo(target) {
        if (this.target === target) return;
        this.target = target;
        this.routeAll();
    }

    setOpen(open) {
        if (this.open === open) return;
        this.open = open;
        this.applyOpen();
        this.tellAll();
    }

    setGate(gate) {
        if (this.gate === gate) return;
        this.gate = gate;
        this.applyOpen();
    }

    applyOpen() {
        for (const p of this.people.values()) if (p.voice) p.voice.enabled = this.open && this.gate;
    }

    setDeaf(deaf) {
        this.deaf = deaf;
        this.tellAll();
    }

    setGain(gain) {
        this.gain = gain;
        this.tellAll();
    }

    /** Ask how loud those who talk to us are; `person.loud` has it after. */
    async measure() {
        await Promise.all(Array.from(this.people.values(), async (p) => {
            if (!p.peer || !p.connected || !p.talk || p.talk === 'other') { p.loud = 0; return; }
            try { p.loud = await p.peer.loudness(); } catch (_) { p.loud = 0; }
        }));
    }

    // ---- words -------------------------------------------------------------

    say(id, message) {
        const p = this.people.get(id);
        return !!p && !!p.peer && p.peer.say(message);
    }

    bytesTo(id) {
        const p = this.people.get(id);
        const channel = p && p.peer && p.peer.bytes;
        return channel && channel.readyState === 'open' ? channel : null;
    }

    tell(p) {
        if (!p.peer) return;
        const talking = this.voice ? this.target : '';
        p.peer.say({
            t: 'state', name: this.name, open: this.open, deaf: this.deaf, gain: this.gain,
            talk: talking === 'all' ? 'all' : talking === p.id ? 'you' : talking ? 'other' : '',
            camera: !!this.picture && this.reaches(p),
        });
    }

    tellAll() { for (const p of this.people.values()) this.tell(p); }

    heed(p, m) {
        if (m.t === 'state') {
            if (typeof m.name === 'string' && m.name) p.name = m.name.slice(0, 60);
            p.talk = ['you', 'all', 'other'].includes(m.talk) ? m.talk : '';
            p.open = m.open !== false;
            p.deaf = m.deaf === true;
            p.camera = m.camera === true;
            p.gain = Number.isFinite(m.gain) ? Math.min(8, Math.max(0.25, m.gain)) : 1;
            this.on.change(p);
        } else if (m.t === 'text' && typeof m.n === 'string' && typeof m.text === 'string') {
            p.peer.say({ t: 'got', n: m.n });
            const seen = this.seen.get(p.id) || this.seen.set(p.id, new Set()).get(p.id);
            if (seen.has(m.n)) return;
            seen.add(m.n);
            if (seen.size > 500) seen.delete(seen.values().next().value);
            this.on.message({
                key: `${p.id}/${m.n}`, mine: false, from: p.id, name: p.name, all: m.all === true,
                text: m.text.slice(0, LONGEST_TEXT), at: Date.now(), waiting: [],
            });
        } else if (m.t === 'got') {
            const box = this.outbox.get(p.id) || [];
            const i = box.findIndex(({ packet }) => packet.n === m.n);
            if (i < 0) return;
            const [{ message }] = box.splice(i, 1);
            message.waiting = message.waiting.filter((id) => id !== p.id);
            this.on.message(message);
        } else if (typeof m.t === 'string' && m.t.startsWith('file')) {
            this.files.heed(p.id, m);
        }
    }

    /**
     * Write to a person or to 'all'. Kept until it has arrived: `waiting` of
     * the message has the ids of those who have not got it yet.
     */
    write(to, text) {
        const words = String(text).trim().slice(0, LONGEST_TEXT);
        const ids = to === 'all' ? Array.from(this.people.keys()) : this.people.has(to) ? [to] : [];
        if (!words || !ids.length) return null;
        const n = newName();
        const message = {
            key: `${this.id}/${n}`, mine: true, to, all: to === 'all', text: words, at: Date.now(), waiting: ids.slice(),
        };
        const packet = { t: 'text', n, text: words, all: message.all };
        for (const id of ids) {
            if (!this.outbox.has(id)) this.outbox.set(id, []);
            this.outbox.get(id).push({ packet, message });
            this.say(id, packet);
        }
        this.on.message(message);
        return message;
    }
}
