// The socket to the service, opened again whenever it is lost.

const AGAIN = 3000;

export class Link {
    /** @param {Object} on up(), down(), message(Object), sound(id, Float32Array) */
    constructor(on) { this.on = on; this.ws = null; this.to = ''; this.timer = 0; }

    /** @param {string} server host or host:port, the service's own port */
    open(server) {
        this.close();
        this.to = server;
        const [host, port] = server.split(':');
        if (!host) return;
        let ws;
        try { ws = new WebSocket('ws://' + host + ':' + ((Number(port) || 8775) + 1) + '/'); } catch { this.later(); return; }
        this.ws = ws;
        ws.binaryType = 'arraybuffer';
        ws.onopen = () => { if (this.ws === ws) this.on.up(); };
        ws.onclose = () => { if (this.ws === ws) { this.ws = null; this.on.down(); this.later(); } };
        ws.onerror = () => {};
        ws.onmessage = (ev) => {
            if (this.ws !== ws) return;
            if (typeof ev.data === 'string') return this.on.message(JSON.parse(ev.data));
            const id = new Uint32Array(ev.data, 0, 1)[0], from = new Int16Array(ev.data, 4), x = new Float32Array(from.length);
            for (let i = 0; i < x.length; i++) x[i] = from[i] / 32767;
            this.on.sound(id, x);
        };
    }

    later() { clearTimeout(this.timer); this.timer = setTimeout(() => this.open(this.to), AGAIN); }
    send(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
    close() { clearTimeout(this.timer); const ws = this.ws; this.ws = null; if (ws) ws.close(); }
}
