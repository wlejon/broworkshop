// Finding the others: small announcements broadcast over UDP. Listening and
// announcing are apart, so a machine can see who is there while sending
// nothing at all.
//
//   const d = new Discovery({ onBeacon: (beacon, address) => ... });
//   d.listen();
//   d.announce({ id, boot, name, port });   // now and then, once joined
//   d.close();

import { everyoneAtHome, isHomeAddress, plainAddress } from '/lib/voice/addresses.js';

const dgram = require('dgram');

export const PORT = 47810;
export const SPAN = 4;   // copies of the app that one machine can run at once
const MARK = 'bro-talk-1';
const text = (v, most) => (typeof v === 'string' && v.length > 0 && v.length <= most ? v : null);

/** The announcement in a datagram, or null when it is not one of ours. */
export function readBeacon(bytes) {
    if (bytes.length > 1000) return null;
    let b;
    try { b = JSON.parse(new TextDecoder().decode(bytes)); } catch (_) { return null; }
    if (!b || b.mark !== MARK) return null;
    const id = text(b.id, 64), boot = text(b.boot, 64), name = text(b.name, 60);
    const port = Number(b.port);
    if (!id || !boot || !name || !Number.isInteger(port) || port < 1 || port > 65535) return null;
    return { id, boot, name, port, bye: b.bye === true };
}

export class Discovery {
    /**
     * @param {Object} o
     * @param {function(Object, string)} o.onBeacon an announcement, and where it came from
     * @param {number} [o.port] the first of the ports listened on
     * @param {number} [o.span] how many ports are tried
     * @param {boolean} [o.alone] this machine only, for tests
     */
    constructor({ onBeacon, port = PORT, span = SPAN, alone = false }) {
        Object.assign(this, { onBeacon, port, span, alone });
        this.ear = null;
        this.mouth = null;
        this.wanted = false;
    }

    get listening() { return !!this.ear; }

    listen() {
        this.wanted = true;
        this.tick();
    }

    /** Opens again what the system closed. */
    tick() {
        if (!this.wanted || this.ear) return;
        this.hear(0);
    }

    /** Listens on the first of the ports that no other copy has. */
    hear(i) {
        if (!this.wanted || i >= this.span) return;
        this.ear = this.open(this.port + i, 'ear', () => this.hear(i + 1));
        if (!this.ear) return;
        this.ear.on('message', (bytes, from) => {
            if (!isHomeAddress(from.address)) return;
            const beacon = readBeacon(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
            if (beacon) this.onBeacon(beacon, plainAddress(from.address));
        });
    }

    open(port, role, taken) {
        const socket = dgram.createSocket('udp4');
        const gone = () => { if (this[role] === socket) this[role] = null; };
        socket.on('error', (e) => { gone(); socket.close(); if (taken && e.syscall === 'bind') taken(); });
        socket.on('close', gone);
        try {
            socket.bind(port, this.alone ? '127.0.0.1' : '0.0.0.0');
            return socket;
        } catch (_) {   // the network may not be used
            socket.close();
            return null;
        }
    }

    /** Sent from a socket of its own: a network that is away ends that one, not the listening. */
    announce(beacon) {
        const bytes = new TextEncoder().encode(JSON.stringify({ mark: MARK, ...beacon }));
        for (const host of this.alone ? ['127.0.0.1'] : everyoneAtHome()) {
            for (let i = 0; i < this.span; i++) {
                if (!this.mouth) {
                    this.mouth = this.open(0, 'mouth');
                    if (!this.mouth) return;
                    this.mouth.setBroadcast(true);
                }
                try { this.mouth.send(bytes, this.port + i, host); } catch (_) { this.shut('mouth'); }
            }
        }
    }

    shut(role) {
        const socket = this[role];
        this[role] = null;
        if (socket) socket.close();
    }

    /** After sleep, or on another network: fresh sockets. */
    renew() {
        this.shut('ear');
        this.shut('mouth');
        this.tick();
    }

    close() {
        this.wanted = false;
        this.shut('ear');
        this.shut('mouth');
    }
}
