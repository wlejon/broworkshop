// voice.js — the people at a table hear each other.
//
//   const voice = new Voice(room);           // from now on the others are heard
//   voice.setMic(true)                       // and hear us: only ever by the person's own press
//   voice.place(seat, { far: 0.3, side: -0.5 });   // every frame, in a game where people stand somewhere
//   voice.close();
//
// Who is near is heard as they are, from the side they stand on; who is far, over a
// thin line, softer but always to be understood. A game without places leaves
// place() out, and all sit near. The sound goes from computer to computer and only
// at home; the table carries nothing but the words that set it up.
import { Peer } from '/lib/voice/peer.js';
import { Mic } from '/lib/voice/mic.js';
import { Listen } from '/lib/voice/listen.js';

const TICK = 500, GLIDE = 0.12;       // ms; seconds in which a voice moves
const LINE = 0.6;                     // how loud the thin line is

/** What a voice goes through: as it is and from its side, or over the line. */
function wayOf(context) {
    const way = context.createGain(), near = context.createGain(), side = context.createStereoPanner();
    const line = context.createGain(), low = context.createBiquadFilter(), high = context.createBiquadFilter();
    low.type = 'highpass'; low.frequency.value = 380;
    high.type = 'lowpass'; high.frequency.value = 2800;
    line.gain.value = 0;
    way.connect(near).connect(side).connect(context.destination);
    way.connect(low).connect(high).connect(line).connect(context.destination);
    return Object.assign(way, { near, side, line });
}

export class Voice {
    /**
     * @param {Object} room from join(). A Room at one computer alone has nobody to talk to: `with` is false.
     * @param {{ change?: () => void, trouble?: (words: string) => void }} on who speaks or can has changed; something to be told
     */
    constructor(room, { change = () => {}, trouble = () => {} } = {}) {
        Object.assign(this, { room, change, trouble, on: false, speaking: false, gain: 1, closed: false });
        this.with = !!room.pass;
        this.people = new Map();      // seat -> { peer, on, speaking }
        this.ways = new Map();
        this.listen = null;
        this.mic = null;
        if (!this.with) return;
        room.onpass = (seat, m) => { if (m && m.voice) this.heard(seat, m.voice); };
        room.ongone = (seat) => this.forget(seat);
        room.pass(null, { voice: { t: 'hello' } });
        this.timer = setInterval(() => { const now = Date.now(); for (const p of this.people.values()) p.peer.tick(now, true); }, TICK);
    }

    // ---- the others --------------------------------------------------------

    heard(seat, m) {
        if (this.closed) return;
        if (m.t === 'hello' || m.t === 'here') {
            // Two greetings may cross: the answer to ours is then no news. Who greets again has begun anew.
            if (m.t === 'here' && this.people.has(seat)) return;
            this.forget(seat);
            this.meet(seat);
            if (m.t === 'hello') this.room.pass(seat, { voice: { t: 'here' } });
            return;
        }
        const p = this.people.get(seat);
        if (p) p.peer.take(m);
    }

    meet(seat) {
        const p = { on: false, speaking: false, peer: null };
        p.peer = new Peer({
            lead: this.room.seat < seat,
            signal: (m) => { this.room.pass(seat, { voice: m }); return true; },
            on: {
                state: (connected) => { if (!connected) { p.on = p.speaking = false; } this.change(); },
                track: (kind, track) => { if (kind === 'audio') this.hear(seat, track); },
                words: (m) => {
                    p.on = !!m.on; p.speaking = p.on && !!m.speaking;
                    if (this.listen && Number.isFinite(m.gain)) this.listen.setNeed(seat, Math.min(8, Math.max(0.25, m.gain)));
                    this.change();
                },
                wordsOpen: () => this.tell(p),
                bytes() {}, bytesLow() {}, bytesClosed() {},
            },
        });
        this.people.set(seat, p);
        if (this.mic && this.mic.track) p.peer.send('audio', this.mic.track);
        this.change();
    }

    hear(seat, track) {
        if (!track && !this.listen) return;
        this.listen = this.listen || new Listen(() => 1, (context, id) => { const way = wayOf(context); this.ways.set(id, way); return way; });
        this.listen.hear(seat, track);
    }

    forget(seat) {
        const p = this.people.get(seat);
        if (!p) return;
        this.people.delete(seat);
        p.peer.close();
        if (this.listen) this.listen.forget(seat);
        const way = this.ways.get(seat);
        if (way) for (const node of [way, way.side, way.line]) node.disconnect();
        this.ways.delete(seat);
        this.change();
    }

    /**
     * Where somebody is, for the one who listens.
     * @param {number} seat
     * @param {{ far?: number, side?: number }} at 0 beside us to 1 far off; -1 left to 1 right
     */
    place(seat, { far = 0, side = 0 } = {}) {
        const way = this.ways.get(seat);
        if (!way) return;
        const f = Math.max(0, Math.min(1, far)), now = this.listen.context.currentTime;
        way.near.gain.setTargetAtTime(Math.cos(f * Math.PI / 2), now, GLIDE);
        way.line.gain.setTargetAtTime(LINE * Math.sin(f * Math.PI / 2), now, GLIDE);
        way.side.pan.setTargetAtTime(Math.max(-0.8, Math.min(0.8, side)), now, GLIDE);
    }

    /** How loud somebody is made here, 0 to 2. */
    setVolume(seat, volume) { if (this.listen) this.listen.setVolume(seat, volume); }

    /** Whether somebody, this person too, is speaking just now and is heard. */
    speaks(seat) {
        if (seat === this.room.seat) return this.on && this.speaking;
        const p = this.people.get(seat);
        return !!p && p.speaking;
    }
    /** Whether somebody's microphone is on. */
    open(seat) { return seat === this.room.seat ? this.on : !!(this.people.get(seat) || {}).on; }

    // ---- this person -------------------------------------------------------

    tell(p) { p.peer.say({ on: this.on, speaking: this.speaking, gain: this.gain }); }
    tellAll() { for (const p of this.people.values()) this.tell(p); this.change(); }

    make() {
        return new Mic({
            level() {}, change() {},
            voice: (speaking) => { this.speaking = speaking; if (this.mic.track) this.mic.track.enabled = speaking; this.tellAll(); },
            gain: (gain) => { this.gain = gain; this.tellAll(); },
            track: (track) => this.send(track),
            lost: (words) => { this.setMic(false); this.trouble(words); },
            trouble: (words) => this.trouble(words),
        });
    }
    send(track) {
        if (track) track.enabled = this.speaking;
        for (const p of this.people.values()) p.peer.send('audio', track);
    }

    /** Opens or closes the microphone. Resolves with whether it is open. */
    async setMic(on) {
        if (!this.with || this.closed) return false;
        this.on = on;
        if (on) {
            this.mic = this.mic || this.make();
            this.mic.others = () => [...this.people.values()].some((p) => p.speaking);
            try {
                await this.mic.open();
            } catch (e) {
                if (!this.on) return false;     // switched off again meanwhile
                this.on = false;
                this.trouble(e.name === 'NotAllowedError' ? 'The microphone is not allowed here' : this.mic.all.length ? 'The microphone could not be opened' : 'No microphone is connected');
            }
            if (this.closed) { this.mic.close(); return false; }
            this.speaking = this.on && this.mic.voice;
        }
        if (!this.on) { this.speaking = false; if (this.mic) this.mic.close(); }
        this.send(this.on ? this.mic.track : null);
        this.tellAll();
        return this.on;
    }

    close() {
        if (this.closed) return;
        if (this.mic) this.mic.close();
        for (const seat of [...this.people.keys()]) this.forget(seat);
        this.closed = true;
        this.on = this.speaking = false;
        clearInterval(this.timer);
        if (this.listen) this.listen.context.close();
        if (this.with) { this.room.onpass = this.room.ongone = () => {}; }
    }
}
