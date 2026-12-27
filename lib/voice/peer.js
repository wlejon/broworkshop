// The connection to one other person: their sound and picture, ours, and two
// data channels (words: small JSON messages; bytes: files).
//
// Only one of the two ends, the lead, ever makes offers, so two offers cannot
// cross. Every connection has a session name that goes with each signal; an
// offer of a new session replaces the connection, and signals of an old one
// are passed over. An end whose connection broke says of which session that
// was (`again`), and the lead begins a new one at once. Sound and picture have their places in the first offer, so
// starting and stopping to talk is a change of track and needs no new offer.

import { homeDescription, isHomeCandidate } from './addresses.js';

const WAIT_BEFORE_RESTART = 1500;   // 'disconnected' often ends by itself
const BETWEEN_RESTARTS = 4000;
const LONGEST_SETUP = 10000;
const newName = () => crypto.randomUUID();

export class Peer {
    /**
     * @param {Object} o
     * @param {boolean} o.lead this end makes the offers
     * @param {function(Object): boolean} o.signal carries a message to the other end
     * @param {Object} o.on state(connected), track(kind, track), words(object), wordsOpen(),
     *   bytes(ArrayBuffer|string), bytesLow(), bytesClosed()
     */
    constructor({ lead, signal, on }) {
        Object.assign(this, { lead, signal, on });
        this.pc = null;
        this.session = '';
        this.words = null;
        this.bytes = null;
        this.wanted = { audio: null, video: null };   // our tracks
        this.senders = { audio: null, video: null };
        this.since = Date.now();   // when this connection was begun, or first waited for
        this.badSince = 0;
        this.restarted = 0;
        this.asked = 0;
        this.askedOf = '';      // the session that was given up when asking last
        this.offered = '';      // the session of the newest offer that came
        this.stale = false;     // the network changed: look for a way anew
        this.queue = Promise.resolve();
        this.sum = null;
        this.closed = false;
    }

    get connected() { return !!this.pc && this.pc.connectionState === 'connected'; }

    // ---- making ------------------------------------------------------------

    make(session) {
        this.unmake();
        const pc = new RTCPeerConnection({ iceServers: [] });
        this.pc = pc;
        this.session = session;
        this.since = Date.now();
        this.badSince = 0;
        this.stale = false;
        pc.onicecandidate = ({ candidate }) => {
            if (!candidate || pc !== this.pc || !isHomeCandidate(candidate.candidate)) return;
            this.signal({ t: 'candidate', s: session, c: candidate.toJSON() });
        };
        pc.onconnectionstatechange = () => {
            if (pc !== this.pc) return;
            const s = pc.connectionState;
            if (s === 'connected') this.badSince = 0;
            else if (s === 'disconnected' || s === 'failed') this.badSince = this.badSince || Date.now();
            this.on.state(s === 'connected');
        };
        pc.ontrack = ({ track }) => { if (pc === this.pc) this.on.track(track.kind, track); };

        const channel = (label, id) => pc.createDataChannel(label, { negotiated: true, id });
        const words = this.words = channel('words', 1);
        words.onopen = () => { if (pc === this.pc) this.on.wordsOpen(); };
        words.onmessage = ({ data }) => {
            if (pc !== this.pc || typeof data !== 'string') return;
            let m = null;
            try { m = JSON.parse(data); } catch (_) { return; }
            if (m && typeof m === 'object') this.on.words(m);
        };
        const bytes = this.bytes = channel('bytes', 2);
        bytes.binaryType = 'arraybuffer';
        bytes.bufferedAmountLowThreshold = 512 * 1024;
        bytes.onbufferedamountlow = () => { if (pc === this.pc) this.on.bytesLow(); };
        bytes.onmessage = ({ data }) => { if (pc === this.pc) this.on.bytes(data); };
        bytes.onclose = () => { if (pc === this.pc) this.on.bytesClosed(); };
        return pc;
    }

    unmake() {
        const pc = this.pc;
        if (!pc) return;
        this.pc = this.words = this.bytes = null;
        this.senders = { audio: null, video: null };
        this.sum = null;
        pc.close();
        this.on.track('audio', null);
        this.on.track('video', null);
        this.on.bytesClosed();
        this.on.state(false);
    }

    begin() {
        const pc = this.make(newName());
        this.queue = Promise.resolve();
        for (const kind of ['audio', 'video']) {
            this.senders[kind] = pc.addTransceiver(kind, { direction: 'sendrecv' }).sender;
            this.put(kind);
        }
        this.offer();
    }

    /**
     * Offers and answers of a session one after another, in the order they came.
     * A new session waits for nothing: what the old one had under way may never end.
     */
    then(work) {
        this.queue = this.queue.then(work).catch((e) => {
            console.warn('voice: connection setup: ' + ((e && e.message) || e));
        });
    }

    offer() {
        const pc = this.pc;
        this.then(async () => {
            if (pc !== this.pc) return;
            await pc.setLocalDescription();
            if (pc !== this.pc) return;
            this.signal({ t: 'offer', s: this.session, d: homeDescription(pc.localDescription) });
        });
    }

    // ---- signals -----------------------------------------------------------

    /** A message the other end's `signal` was given. */
    take(m) {
        if (this.closed) return;
        if (this.lead) {
            if (m.t === 'again') {
                if (m.s === this.session || Date.now() - this.since > 3000) this.begin();
                return;
            }
            if (m.t === 'restart') this.restart();
        }
        if (typeof m.s !== 'string') return;
        if (m.t === 'offer' && !this.lead && m.s !== this.offered) {
            this.offered = m.s;
            this.queue = Promise.resolve();
        }
        this.then(async () => {
            if (this.closed || (!this.lead && m.s !== this.offered)) return;
            if (m.t === 'offer' && !this.lead) return this.answer(m);
            const pc = this.pc;
            if (!pc || m.s !== this.session) return;
            if (m.t === 'answer' && this.lead && pc.signalingState === 'have-local-offer') {
                await pc.setRemoteDescription(homeDescription(m.d));
            } else if (m.t === 'candidate' && m.c && isHomeCandidate(m.c.candidate) && pc.remoteDescription) {
                await pc.addIceCandidate(m.c);
            }
        });
    }

    async answer(m) {
        const fresh = m.s !== this.session || !this.pc;
        // Nothing more comes of a connection that is closed: tick() asks for a new one.
        if (!fresh && this.pc.connectionState === 'closed') return;
        const pc = fresh ? this.make(m.s) : this.pc;
        await pc.setRemoteDescription(homeDescription(m.d));
        if (pc !== this.pc) return;
        if (fresh) {
            for (const t of pc.getTransceivers()) {
                const kind = t.receiver.track.kind;
                t.direction = 'sendrecv';
                this.senders[kind] = t.sender;
                this.put(kind);
            }
        }
        await pc.setLocalDescription();
        if (pc !== this.pc) return;
        this.signal({ t: 'answer', s: this.session, d: homeDescription(pc.localDescription) });
    }

    // ---- staying connected -------------------------------------------------

    restart() {
        if (!this.pc || Date.now() - this.restarted < BETWEEN_RESTARTS) return;
        this.restarted = Date.now();
        this.pc.restartIce();
        this.offer();
    }

    /** Called about once a second; `linked`: signals reach the other end. */
    tick(now, linked) {
        if (this.closed || !linked) return;
        const state = this.pc ? this.pc.connectionState : 'none';
        if (state === 'connected' && !this.stale) return;
        const overdue = state === 'failed' || state === 'closed' ||
            (state !== 'connected' && now - Math.max(this.since, this.badSince) > LONGEST_SETUP);
        if (this.lead) {
            if (!this.pc || overdue) return this.begin();
            if (this.stale || (this.badSince && now - this.badSince > WAIT_BEFORE_RESTART)) {
                this.stale = false;
                this.restart();
            }
            return;
        }
        const again = now - this.asked >= BETWEEN_RESTARTS;
        if (overdue && (again || (this.pc && this.askedOf !== this.session))) {
            this.asked = now;
            this.askedOf = this.session;
            this.signal({ t: 'again', s: this.session });
            return;
        }
        if (!again) return;
        if (this.stale && this.pc) {
            this.stale = false;
            this.asked = now;
            this.signal({ t: 'restart' });
        }
    }

    /** This machine's address changed, or it slept. */
    refresh() { this.stale = true; }

    // ---- what goes out -----------------------------------------------------

    /** Send a track of `kind`, or null for none. */
    send(kind, track) {
        if (this.wanted[kind] === track) return;
        this.wanted[kind] = track;
        this.put(kind);
    }

    put(kind) {
        const sender = this.senders[kind];
        if (!sender || sender.track === this.wanted[kind]) return;
        sender.replaceTrack(this.wanted[kind]).catch((e) => {
            if (this.senders[kind] === sender) console.warn('voice: ' + kind + ': ' + e.message);
        });
    }

    say(message) {
        if (!this.words || this.words.readyState !== 'open') return false;
        try { this.words.send(JSON.stringify(message)); } catch (_) { return false; }
        return true;
    }

    /** How loud their sound was since the last call: 0..1, root mean square. */
    async loudness() {
        const pc = this.pc;
        if (!this.connected) return 0;
        let row = null;
        for (const r of (await pc.getStats()).values()) if (r.type === 'inbound-rtp' && r.kind === 'audio') row = r;
        if (!row || pc !== this.pc) return 0;
        const last = this.sum;
        this.sum = { energy: row.totalAudioEnergy || 0, seconds: row.totalSamplesDuration || 0 };
        const seconds = last ? this.sum.seconds - last.seconds : 0;
        return seconds > 0 ? Math.sqrt(Math.max(0, this.sum.energy - last.energy) / seconds) : 0;
    }

    close() {
        this.closed = true;
        this.unmake();
    }
}
