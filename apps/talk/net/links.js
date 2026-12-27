// One WebSocket between every two machines, straight from one to the other. It
// carries what the two need to set up their sound (offers, answers, addresses)
// and tells at once when the other end is gone.
//
// Either side may dial. When both did, the socket dialled by the lower id
// stays, which both ends work out alike.

import { isHomeAddress, plainAddress } from '/lib/voice/addresses.js';

const PING_EVERY = 2000;
const LONGEST = 512 * 1024;
const text = (v, most) => typeof v === 'string' && v.length > 0 && v.length <= most;

export class Links {
    /**
     * @param {Object} o
     * @param {function(): {id, boot, name, port}} o.me who this end is
     * @param {function(string)} o.onSign something came from this id, if only that it is there
     * @param {function(Object)} o.onUp { id, boot, name, address, port }: a link is ready
     * @param {function(string)} o.onDown the link to this id is gone
     * @param {function(string, Object)} o.onMessage
     * @param {number} [o.patience] ms without a word before a link counts as dead
     * @param {boolean} [o.alone] this machine only, for tests
     */
    constructor({ me, onUp, onDown, onMessage, onSign, patience = 7000, alone = false }) {
        Object.assign(this, { me, onUp, onDown, onMessage, onSign, patience, alone });
        this.server = null;
        this.port = 0;
        this.all = new Set();    // every socket, those without a name yet too
        this.up = new Map();     // id -> the socket in use
        this.wanted = false;
        this.whenOpen = null;
    }

    /** Resolves with the port the others can dial. */
    open() {
        this.wanted = true;
        return new Promise((resolve) => {
            this.whenOpen = resolve;
            this.serve();
        });
    }

    serve() {
        if (this.server || !this.wanted) return;
        let server;
        try {
            server = new WebSocketServer({ port: 0, host: this.alone ? '127.0.0.1' : '0.0.0.0' });
        } catch (_) { return; }   // tried again by tick()
        this.server = server;
        const gone = () => {
            if (this.server === server) { this.server = null; this.port = 0; }
        };
        server.on('listening', () => {
            if (this.server !== server) return;
            this.port = server.address().port;
            if (this.whenOpen) this.whenOpen(this.port);
            this.whenOpen = null;
        });
        server.on('error', gone);
        server.on('close', gone);
        server.on('connection', (socket) => {
            if (!this.wanted || !isHomeAddress(socket.remoteAddress)) return socket.close();
            this.adopt(socket, plainAddress(socket.remoteAddress), null);
        });
    }

    dialling(id) {
        for (const c of this.all) if (c.dialled === id && !c.id) return true;
        return false;
    }

    dial(id, address, port) {
        if (!this.wanted || !isHomeAddress(address) || this.dialling(id)) return;
        let socket;
        try { socket = new WebSocket(`ws://${address}:${port}/`); } catch (_) { return; }
        this.adopt(socket, address, id);
    }

    adopt(socket, address, dialled) {
        const c = { socket, address, dialled, id: null, spare: 0, heard: Date.now(), pinged: 0 };
        this.all.add(c);
        const hello = () => {
            const { id, boot, name, port } = this.me();
            this.write(c, { t: 'hello', id, boot, name, port });
        };
        socket.onmessage = (e) => this.take(c, e.data);
        socket.onclose = () => this.drop(c);
        socket.onerror = () => this.drop(c);
        if (dialled) socket.onopen = hello;
        else hello();
    }

    write(c, message) {
        if (c.socket.readyState !== 1) return false;
        try { c.socket.send(JSON.stringify(message)); } catch (_) { return false; }
        return true;
    }

    take(c, data) {
        if (!this.all.has(c) || typeof data !== 'string' || data.length > LONGEST) return;
        let m;
        try { m = JSON.parse(data); } catch (_) { return; }
        if (!m || typeof m !== 'object') return;
        c.heard = Date.now();
        if (c.id) this.onSign(c.id);
        if (m.t === 'ping') return;
        if (c.id) return this.onMessage(c.id, m);
        if (m.t !== 'hello' || !text(m.id, 64) || !text(m.boot, 64) || !text(m.name, 60)) return this.drop(c);
        const mine = this.me().id;
        if (m.id === mine || (c.dialled && c.dialled !== m.id)) return this.drop(c);
        c.id = m.id;
        c.boot = m.boot;
        c.dialler = c.dialled ? mine : m.id;
        const other = this.up.get(c.id);
        const first = mine < c.id ? mine : c.id;
        const same = other && other.boot === c.boot;
        // The one not kept stays open a moment: something may be under way on it.
        if (same && other.dialler === first && c.dialler !== first) { c.spare = c.heard; return; }
        this.up.set(c.id, c);
        if (same) other.spare = c.heard;
        else if (other) this.drop(other);
        this.onUp({ id: m.id, boot: m.boot, name: m.name, address: c.address, port: Number(m.port) || 0 });
    }

    drop(c) {
        if (!this.all.delete(c)) return;
        try { c.socket.close(); } catch (_) { /* it is closed */ }
        if (c.id && this.up.get(c.id) === c) {
            this.up.delete(c.id);
            this.onDown(c.id);
        }
    }

    has(id) { return this.up.has(id); }

    send(id, message) {
        const c = this.up.get(id);
        return !!c && this.write(c, message);
    }

    /** Closes every link to one machine. */
    cut(id) {
        for (const c of Array.from(this.all)) if (c.id === id) this.drop(c);
    }

    cutAll() {
        for (const c of Array.from(this.all)) this.drop(c);
    }

    tick(now) {
        this.serve();
        for (const c of Array.from(this.all)) {
            if (now - c.heard > this.patience || (c.spare && now - c.spare > 3000)) { this.drop(c); continue; }
            if (c.id && now - c.pinged > PING_EVERY) {
                c.pinged = now;
                this.write(c, { t: 'ping' });
            }
        }
    }

    close() {
        this.wanted = false;
        this.cutAll();
        if (this.server) this.server.close();
        this.server = null;
        this.port = 0;
    }
}
