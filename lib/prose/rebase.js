// rebase.js — steps made at the same time by several people, brought into one order.
//
// An `Authority` holds the one order: a numbered list of steps. A `Client` ties
// a session to it. What the client has made and not yet had confirmed is
// `pending`; when steps of others come first, the pending ones are moved over
// them and made again on top. Every client ends at the document the authority's
// list makes, whatever the timing. A step that cannot be made any more is given
// up: what it changed is gone, or it would leave a table with a hole, as a row
// does that was added while another person added a column.
//
//     const authority = new Authority(doc);                    // on one machine
//     const client = new Client(session, { id, version, send }); // on each
//     send = (message) => …    client.receive(messages)

import { tearsTable } from '/lib/prose/grid.js';
import { Mapping, stepFromJSON } from '/lib/prose/steps.js';

/**
 * `step`, made on a document that `carry` (steps, in order) was also made on:
 * the step as it is after them, and them as they are after it. The step is null
 * when what it changes is gone.
 */
export function transpose(step, carry) {
    const after = [];
    let s = step;
    for (const c of carry) {
        // Where both put something in, that of `carry` comes first.
        const next = s ? c.over(s.map, -1) : c;
        if (s) s = s.over(c.map);
        if (next) after.push(next);
    }
    return { step: s, carry: after };
}

/** The one order of steps, for a document that several edit. */
export class Authority {
    constructor(doc) {
        this.doc = doc;
        this.start = doc;
        /** `{ step, client }` each, `version` of them. */
        this.steps = [];
        this.listeners = new Set();
    }

    get version() { return this.steps.length; }

    /** Take steps made at `version`; false when others came first, and the client is to take those and send again. */
    receive({ version, client, steps }) {
        if (version !== this.version) return false;
        const made = steps.map((s) => stepFromJSON(s));
        let { doc } = this;
        for (const s of made) doc = s.apply(doc);
        this.doc = doc;
        this.steps.push(...made.map((step) => ({ step, client })));
        for (const fn of this.listeners) fn(this.version);
        return true;
    }

    /** What came after `version`, to send to a client. */
    since(version) { return { version, steps: this.steps.slice(version).map(({ step, client }) => ({ step: step.toJSON(), client })) }; }

    onSteps(fn) {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    }
}

export class Client {
    /**
     * `id` is this client's own, `version` that of the session's document as it
     * is now, and `send({ version, client, steps })` gives the authority what is
     * pending; it is called again after each `receive` while something is.
     */
    constructor(session, { id, version = 0, send = () => {} }) {
        this.session = session;
        this.id = id;
        this.version = version;
        this.send = send;
        this.base = session.doc;
        this.pending = [];
        this.off = session.on('change', (e) => {
            if (e.origin === 'remote') return;
            e.steps.forEach((step, i) => this.pending.push({ step, doc: e.docs[i] }));
            this.push();
        });
    }

    push() {
        if (this.pending.length) this.send({ version: this.version, client: this.id, steps: this.pending.map((p) => p.step.toJSON()) });
    }

    /** Take what `Authority.since(version)` gave. Steps of this client's own are its pending ones, confirmed. */
    receive({ version, steps }) {
        const news = steps.slice(Math.max(0, this.version - version));
        if (!news.length) return;
        let carry = [], { base } = this, pending = this.pending;
        for (const { step: json, client } of news) {
            const step = stepFromJSON(json);
            if (client === this.id && pending.length) {
                // The first of the pending ones, just as it was sent.
                base = pending[0].step.apply(base);
                pending = pending.slice(1);
                continue;
            }
            const before = base;
            base = step.apply(before);
            const moved = this.over(pending, [step], base);
            pending = moved.pending;
            carry.push(...moved.carry);
        }
        this.version = version + steps.length;
        this.base = base;
        this.pending = pending;
        const doc = pending.length ? pending[pending.length - 1].step.apply(pending[pending.length - 1].doc) : base;
        if (carry.length || !doc.equals(this.session.doc)) this.session.rebased(doc, carry);
        this.push();
    }

    /** The pending steps after `carry`, which made `doc`; and `carry` after them. */
    over(pending, carry, doc) {
        const out = [];
        for (const { step, doc: old } of pending) {
            const moved = transpose(step, carry);
            let next = null;
            if (moved.step) {
                try { next = moved.step.apply(doc); } catch (e) { if (!(e instanceof RangeError)) throw e; }
                if (next && tearsTable(next, doc)) next = null;
            }
            if (next) {
                out.push({ step: moved.step, doc });
                doc = next;
                carry = moved.carry;
            } else {
                // It cannot be made any more; those after it were made with it there.
                carry = [step.invert(old), ...carry];
            }
        }
        return { pending: out, carry };
    }

    close() { this.off(); }
}

/** Move steps to be undone, the latest last, over `carry`, which was made after them all. */
export function moveUndo(items, carry) {
    const out = [];
    for (let i = items.length - 1; i >= 0; i--) {
        if (!carry.length) {
            out.push(...items.slice(0, i + 1).reverse());
            break;
        }
        const item = items[i], moved = transpose(item.step, carry);
        const mapping = new Mapping(carry.map((c) => c.map));
        out.push({ ...item, step: moved.step, selection: item.selection && { ...item.selection, anchor: mapping.map(item.selection.anchor), head: mapping.map(item.selection.head) } });
        carry = moved.carry;
    }
    return out.reverse();
}
