// Files from one person to another. A file is first only offered, by name and
// size; its bytes move once the other person has said where to keep it. They go
// over the `bytes` channel, each piece with the file's number and the number
// of the try, and the receiving end says how much is safely written, which is
// what both progress bars show and what holds a fast sender back.
//
// A file here: { key, id, mine, name, size, state, at }, where `id` is the
// other person and `state` is
//   offered   waiting for the one who gets it
//   moving    `at` bytes are there
//   done
//   stopped   may be fetched again while the other end still has it
//   gone      it can not be fetched any more; `why` is `no` when it was turned down, `back` when it was taken back

const PIECE = 60 * 1024;
const READ = 16 * PIECE;
const HEAD = 8;
const WAITING = 2 * 1024 * 1024;      // in the channel
const AHEAD = 8 * 1024 * 1024;        // sent and not yet written there
const SAY_EVERY = 512 * 1024;
const OPENS_MS = 10000;               // the other end may be connected again a moment before this one

const over = (f) => f.state === 'done' || f.state === 'gone';
const isNumber = (n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;

export class Files {
    /**
     * @param {Object} o
     * @param {function(string, Object): boolean} o.say a small message to a person
     * @param {function(string): RTCDataChannel|null} o.channel their `bytes` channel
     * @param {function(Object)} o.onChange a file came or changed
     */
    constructor({ say, channel, onChange }) {
        Object.assign(this, { say, channel, onChange });
        this.all = new Map();   // key -> file
        this.next = Math.floor(Math.random() * 0x7fffffff);
    }

    static key(id, mine, num) { return `${mine ? 'to' : 'from'}/${id}/${num}`; }

    change(f, state) {
        if (state) f.state = state;
        this.onChange(f);
    }

    // ---- sending -----------------------------------------------------------

    /** Offer a File. Null when the person is not connected just now. */
    offer(id, file) {
        const num = this.next++;
        if (!this.say(id, { t: 'file', f: num, name: file.name, size: file.size })) return null;
        const f = {
            key: Files.key(id, true, num), id, num, mine: true, name: file.name, size: file.size,
            state: 'offered', at: 0, sent: 0, run: 0, file, wake: null,
        };
        this.all.set(f.key, f);
        this.change(f);
        return f;
    }

    /** Waits until something changed for this file, or a moment. */
    pause(f) {
        return new Promise((resolve) => {
            const timer = setTimeout(done, 250);
            function done() {
                clearTimeout(timer);
                f.wake = null;
                resolve();
            }
            f.wake = done;
        });
    }

    async pump(f, run) {
        const live = () => f.state === 'moving' && f.run === run;
        let shut = 0;
        try {
            while (live() && f.sent < f.size) {
                const channel = this.channel(f.id);
                if (!channel) {
                    shut = shut || Date.now();
                    if (Date.now() - shut > OPENS_MS) throw new Error('no connection');
                    await this.pause(f);
                    continue;
                }
                shut = 0;
                if (channel.bufferedAmount > WAITING || f.sent - f.at > AHEAD) { await this.pause(f); continue; }
                const bytes = new Uint8Array(await f.file.slice(f.sent, Math.min(f.size, f.sent + READ)).arrayBuffer());
                if (!live()) return;
                if (!bytes.length) throw new Error('the file is shorter than it was');
                for (let i = 0; i < bytes.length; i += PIECE) {
                    const part = bytes.subarray(i, i + PIECE);
                    const piece = new Uint8Array(HEAD + part.length);
                    const head = new DataView(piece.buffer);
                    head.setUint32(0, f.num);
                    head.setUint32(4, run);
                    piece.set(part, HEAD);
                    channel.send(piece);
                }
                f.sent += bytes.length;
            }
            const channel = live() && this.channel(f.id);
            if (channel) channel.send(JSON.stringify({ f: f.num, run }));
        } catch (_) {
            if (live()) this.halt(f, 'stopped', true);
        }
    }

    // ---- receiving ---------------------------------------------------------

    /**
     * Fetch an offered file into `writer`: write(Uint8Array), close() and
     * abort(), each giving a promise.
     */
    accept(key, writer) {
        const f = this.all.get(key);
        if (!f || f.mine || (f.state !== 'offered' && f.state !== 'stopped')) return false;
        f.run++;
        Object.assign(f, { writer, at: 0, came: 0, told: 0, writes: Promise.resolve() });
        this.change(f, 'moving');
        this.ask(f, f.run);
        return true;
    }

    /** Says yes to a file: at once, or when the person is connected again. */
    async ask(f, run) {
        const from = Date.now();
        while (f.state === 'moving' && f.run === run && !this.say(f.id, { t: 'file-yes', f: f.num, run })) {
            if (Date.now() - from > OPENS_MS) return this.halt(f, 'stopped', false);
            await this.pause(f);
        }
    }

    /** Runs `work` after what is still being written; a disk that is full ends the try. */
    write(f, run, work) {
        f.writes = f.writes.then(async () => {
            if (f.state === 'moving' && f.run === run) await work(f.writer);
        }).catch(() => this.halt(f, 'stopped', true));
    }

    /** Bytes, or the message that ends a file. */
    take(id, data) {
        let num, run, part = null;
        if (typeof data === 'string') {
            try { ({ f: num, run } = JSON.parse(data)); } catch (_) { return; }
        } else {
            if (data.byteLength < HEAD) return;
            const head = new DataView(data);
            num = head.getUint32(0);
            run = head.getUint32(4);
            part = new Uint8Array(data, HEAD);
        }
        const f = this.all.get(Files.key(id, false, num));
        if (!f || f.state !== 'moving' || f.run !== run) return;
        if (part) {
            f.came += part.length;
            if (f.came > f.size) return this.halt(f, 'stopped', true);
            this.write(f, run, async (writer) => {
                await writer.write(part);
                f.at += part.length;
                if (f.at - f.told < SAY_EVERY && f.at < f.size) return;
                f.told = f.at;
                this.say(id, { t: 'file-at', f: num, at: f.at });
                this.change(f);
            });
            return;
        }
        if (f.came !== f.size) return this.halt(f, 'stopped', true);
        this.write(f, run, async (writer) => {
            await writer.close();
            f.writer = null;
            this.say(id, { t: 'file-got', f: num });
            this.change(f, 'done');
        });
    }

    // ---- both --------------------------------------------------------------

    /** Ends a try, and throws away what was written of it. */
    halt(f, state, tell) {
        if (over(f)) return;
        const writer = f.writer;
        f.writer = null;
        if (writer) Promise.resolve(writer.abort()).catch(() => {});
        if (tell) this.say(f.id, { t: 'file-stop', f: f.num, run: f.run });
        this.change(f, state);
        if (f.wake) f.wake();
    }

    /** Turn down, take back or stop a file. */
    stop(key) {
        const f = this.all.get(key);
        if (!f || over(f)) return;
        if (f.mine || f.state === 'offered') {
            this.say(f.id, { t: 'file-stop', f: f.num, gone: true });
            f.why = f.mine ? 'back' : 'no';
            this.halt(f, 'gone', false);
        } else {
            this.halt(f, 'stopped', true);
        }
    }

    /** A `file…` message from a person. */
    heed(id, m) {
        if (!isNumber(m.f)) return;
        if (m.t === 'file') {
            const key = Files.key(id, false, m.f);
            if (this.all.has(key) || !Number.isSafeInteger(m.size) || m.size < 0) return;
            const name = String(m.name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 120) || 'file';
            const f = { key, id, num: m.f, mine: false, name, size: m.size, state: 'offered', at: 0, run: 0, writer: null };
            this.all.set(key, f);
            return this.change(f);
        }
        if (m.t === 'file-stop') {
            for (const mine of [true, false]) {
                const f = this.all.get(Files.key(id, mine, m.f));
                // Of a try before this one: it goes on.
                if (f && m.gone !== true && isNumber(m.run) && m.run !== f.run) continue;
                if (f && !over(f) && m.gone === true) f.why = mine ? 'no' : 'back';
                if (f) this.halt(f, m.gone === true ? 'gone' : 'stopped', false);
            }
            return;
        }
        const f = this.all.get(Files.key(id, true, m.f));
        if (!f || f.state === 'gone') return;
        if (m.t === 'file-yes' && isNumber(m.run)) {
            Object.assign(f, { run: m.run, sent: 0, at: 0 });
            this.change(f, 'moving');
            this.pump(f, m.run);
        } else if (m.t === 'file-at' && f.state === 'moving' && Number.isFinite(m.at)) {
            f.at = Math.max(f.at, Math.min(m.at, f.size));
            this.change(f);
            if (f.wake) f.wake();
        } else if (m.t === 'file-got' && f.state === 'moving') {
            f.at = f.size;
            this.change(f, 'done');
        }
    }

    /** The channel to a person has room again. */
    room(id) {
        for (const f of this.all.values()) if (f.id === id && f.wake) f.wake();
    }

    /** The connection to a person broke; `gone`: so did what they had offered. */
    lost(id, gone) {
        for (const f of this.all.values()) {
            if (f.id !== id) continue;
            if (gone) this.halt(f, 'gone', false);
            else if (f.state === 'moving') this.halt(f, 'stopped', f.mine);
        }
    }
}
