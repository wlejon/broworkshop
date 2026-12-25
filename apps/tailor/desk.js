// apps/tailor/desk.js: the garment as it is, all it was before, and what each change made of it. Every change, said,
// dragged, typed or by an agent, comes through here and can be undone. How it hangs is worked out in worker.js.

import { BLOCKS, body, Garment, tailor } from '/lib/tailor/index.js';
import { cm } from '/lib/tailor/curve.js';
import { outOf } from '/lib/tailor/hand.js';
import { Lost, told } from '/lib/kit/plainly.js';
import { clothOf, CLOTHS, COLOURS, lookOf, mix } from './prints.js';
import { asked, wish } from './wishes.js';
import { answer, bodyFor, EXAMPLES, understand } from './words.js';

/** The words a spelling is mended by. */
const KNOWN = [...EXAMPLES.make, ...EXAMPLES.change, ...EXAMPLES.ask, ...CLOTHS, ...Object.keys(COLOURS), ...Object.keys(BLOCKS), 'shorter tighter wider narrower bigger smaller darker lighter sleeves pockets neckline collar elastic trousers curtains stripes dots checks plain gathered straight waist hips chest chinos jeans round boat neck'];

const metres = (g) => `${(g.lay.buy / 100).toFixed(1)} m of ${g.pattern.fabric.name}`;
/** A plan as plain data, for the worker and for a file. */
export const plainOf = ({ plan, body: b }) => { const { alter, ...rest } = plan; return JSON.parse(JSON.stringify({ ...rest, body: b ? { kind: b.kind, name: b.name, ...b.given } : null })); };
export const garmentOf = (plan) => { if (!plan || !BLOCKS[plan.block]) throw new Error('That is no pattern of this app'); return new Garment({ ...plan, fabric: lookOf(plan.fabric) }); };
/** What a change made different, in short sentences. */
export function difference(before, after) {
    const out = [], by = after.lay.buy - before.lay.buy, fresh = after.problems.filter((s) => !before.problems.includes(s)), gone = before.problems.filter((s) => !after.problems.includes(s));
    if (Math.abs(by) >= 10 && !after.lay.missing.length && !before.lay.missing.length) out.push(`It takes ${metres(after)}, ${cm(Math.abs(by))} cm ${by > 0 ? 'more' : 'less'}.`);
    // A sentence with other numbers in it is still the same fault.
    const bare = (s) => s.replace(/[\d.,]+/g, '#'), old = new Set(gone.map(bare));
    out.push(...fresh.filter((s) => !old.has(bare(s))).map((s) => `${s}.`));
    if (after.lost.length > before.lost.length) out.push('What was moved by hand is no longer on it and is left out.');
    return out;
}

export class Desk {
    /** `tell(what)` is called with 'state', 'follow' (while something is dragged), 'busy' or 'hung' when that has changed. */
    constructor(tell = () => {}) { Object.assign(this, { tell, states: [], at: -1, person: null, worker: null, running: null, waiting: null, id: 0, hung: null, trouble: null }); }
    get now() { return this.states[this.at] || { garment: null, said: '' }; }
    get garment() { return this.now.garment; }
    get canUndo() { return this.at > 0; }
    get canRedo() { return this.at < this.states.length - 1; }
    /** Whether what is on the figure is still another garment than the one on the table. */
    get busy() { return !!(this.running || this.waiting); }

    take(garment, said) {
        const before = this.garment;
        this.states.splice(this.at + 1);
        this.states.push({ garment, said });
        this.at = this.states.length - 1;
        this.shown();
        return { said, more: before && before.plan.block === garment.plan.block ? difference(before, garment) : [] };
    }
    step(by) {
        const to = this.at + by;
        if (to < 0 || to >= this.states.length) return false;
        this.at = to;
        this.shown();
        return true;
    }
    // Who wears a baby's hat is not who the next skirt is for.
    shown() { if (this.garment.body && this.garment.plan.block !== 'baby hat') this.person = this.garment.body; this.tell('state'); this.hang(this.garment); }
    need() { if (!this.garment) throw new Error('There is no garment yet'); return this.garment; }

    // ---- Changes ----

    /** A new one: `words` as lib/tailor takes them. */
    make(block, { who = null, look = null, options = null, rest = '' } = {}) {
        const k = BLOCKS[block], needs = k.needs !== false, had = this.person && (block !== 'baby hat' || this.person.height < 100) ? this.person : null;
        const b = needs ? body(bodyFor(who, had) || had || (block === 'baby hat' ? { kind: 'child', height: 68 } : bodyFor({ size: 40 }))) : null, fabric = clothOf((look && look.cloth) || k.fabric, look || {});
        const g = tailor(block, b, { ...(options || {}), fabric, words: rest });
        return this.take(g, `${block === 'trousers' ? '' : /^[aeiou]/i.test(block) ? 'an ' : 'a '}${block}${b ? ` for ${b.name || { woman: 'a woman', man: 'a man', child: 'a child' }[b.kind]}` : ''}, ${metres(g)}`);
    }
    /** Cloth, colour, print or how wide it lies, in cm (null: as it is usually sold); what is not named stays, but a colour that only came with the cloth, and its width. */
    look({ cloth, color, print, width } = {}) {
        if (width && !(width >= 30 && width <= 400)) throw new RangeError('Cloth is from 30 to 400 cm wide');
        const g = this.need(), had = lookOf(g.plan.fabric), to = cloth || had.name, own = /striped|gingham/.test(had.name) || /striped|gingham/.test(to);
        return this.take(g.change('', { fabric: this.dressed(g, { cloth, color, print, width, own }) }), [cloth && `it is made of ${cloth}`, width !== undefined && (width ? `the cloth is ${cm(width)} cm wide` : 'the cloth is as wide as usual'), color && 'it has another colour', print && (print === 'plain' ? 'it has no print' : `it has ${print}`)].filter(Boolean).join(', '));
    }
    dressed(g, { cloth, color, print, width, own = false }) { const had = lookOf(g.plan.fabric), to = cloth || had.name; return clothOf(to, { width: width !== undefined ? width : to === had.name ? had.width : null, color: color || (had.chosen || to === had.name ? had.color : null), chosen: !!color || !!had.chosen, print: print || (cloth && cloth !== had.name && own ? null : had.print) }); }
    /** Measures by name, in cm; null for one that is to be worked out again. */
    measure(what) {
        const g = this.need();
        if (!g.body) throw new Error(`A ${g.plan.block} is made for no body`);
        const all = { ...g.body.given, ...what };
        for (const k of Object.keys(all)) if (all[k] === null) delete all[k];
        return this.take(g.for({ kind: g.body.kind, name: '', ...all }), Object.entries(what).map(([n, v]) => (v === null ? `${n} is worked out` : `${n} is ${cm(v)} cm`)).join(', '));
    }
    wear(who) { const g = this.need(), b = body(who); return this.take(g.for(b), `for ${b.name || `a ${b.kind}`}`); }
    /** Options of the pattern in numbers or names, or its fit. */
    set(options) { return this.take(this.need().change('', options), Object.entries(options).map(([n, v]) => `${n} ${typeof v === 'number' ? `${cm(v)} cm` : v}`).join(', ')); }
    /** Changes it by functions of a garment, tried before it is shown: what cannot be cut throws. */
    pull(grip, by) { const r = this.need().pull(grip, by); return this.take(r.garment, r.said); }

    /** Does what a sentence says. Gives the reply, or throws what was not understood or cannot be. */
    say(sentence) {
        const g = this.garment, { got, took } = wish(sentence, g, (text, shade) => {
            if (shade) { const f = lookOf(this.need().plan.fabric), { said, more } = this.look({ color: mix(f.color, shade > 0 ? '#f6f2ea' : '#15171c', 0.3) }); return [`${said.replace('another', shade > 0 ? 'a lighter' : 'a darker').replace(/^i/, 'I')}.`, ...more].join('\n'); }
            try { return this.heeds(text); } catch (e) {
                // The library names all there is; here one line is enough.
                const m = /^tailor: '(.+)' is not understood/s.exec(e.message);
                throw m ? new Lost(m[1], 'What can be changed are lengths, sleeves, neckline, pockets, the fit, the size and the cloth') : e;
            }
        }, KNOWN);
        return told(took, got);
    }
    /** One sentence in the words of words.js. */
    heeds(sentence) {
        const g = this.garment, u = understand(sentence, g && g.plan.block), done = ({ said, more }) => [`${said[0].toUpperCase()}${said.slice(1)}.`, ...more].join('\n');
        switch (u.do) {
            case 'undo': return this.step(-1) ? `Back to: ${this.now.said}.` : 'There is nothing to undo.';
            case 'redo': return this.step(1) ? `Again: ${this.now.said}.` : 'There is nothing to do again.';
            case 'ask': return this.ask(sentence);
            case 'drafted': return done(this.take(garmentOf({ ...this.need().plan, moves: [] }), 'it is as it was drafted'));
            case 'pull': { const q = this.need().pattern.get(u.piece); return done(this.pull({ piece: u.piece, edge: u.edge }, outOf(q, u.edge).map((v) => v * u.by))); }
            case 'make': return done(this.make(u.block, u));
            default: {
                let next = this.need();
                const said = [];
                if (u.who) {
                    if (!next.body) throw new Error(`A ${next.plan.block} is made for no body`);
                    const b = body(bodyFor(u.who, next.body));
                    next = next.for(b);
                    said.push(`for ${b.name || { woman: 'a woman', man: 'a man', child: 'a child' }[b.kind]}, ${['chest', 'waist', 'hip', 'height'].filter((n) => b.from[n] === 'given').map((n) => `${n} ${cm(b[n])}`).join(', ')}`);
                }
                if (u.look) { next = next.change('', { fabric: this.dressed(next, { ...u.look, own: /striped|gingham/.test(`${lookOf(next.plan.fabric).name} ${u.look.cloth || ''}`) }) }); const f = next.plan.fabric; said.push(`in ${u.look.called ? `${u.look.called} ` : ''}${f.name}${f.print === 'plain' ? '' : `, ${f.print}`}`); }
                if (u.options) next = next.change('', u.options);
                if (u.rest) { next = next.change(u.rest); said.push(u.rest); }
                if (!said.length && !u.options) throw new Error('Nothing in that changes it');
                return done(this.take(next, said.join(', ') || 'changed'));
            }
        }
    }
    ask(question) { return (this.garment && asked(question, this.garment)) || answer(question, this.garment, this.hung && this.hung.garment === this.garment ? this.hung.report : null); }

    // ---- On the figure ----

    /** Hangs a garment, the newest that was asked for; `quick` while it is dragged. What comes back is `hung`. */
    hang(garment, quick = false) {
        const job = { id: ++this.id, garment, quick, kind: JSON.stringify([garment.plan.block, garment.plan.options.shape, garment.plan.options.skirt, garment.body && garment.body.given]) };
        // Another garment altogether is not waited for.
        if (this.running && this.running.kind !== job.kind) { this.worker.terminate(); this.worker = this.running = null; }
        if (this.running) { this.waiting = job; this.tell('busy'); return; }
        this.send(job);
    }
    send(job) {
        if (!this.worker) {
            this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
            const mine = this.worker;
            mine.onmessage = ({ data }) => { if (mine === this.worker) this.back(data); };
            mine.onerror = (e) => { if (mine === this.worker) this.back({ id: this.running?.id, error: e.message || 'it stopped' }); };
        }
        this.running = job;
        this.waiting = null;
        this.worker.postMessage({ id: job.id, plan: plainOf(job.garment), quick: job.quick });
        this.tell('busy');
    }
    back(data) {
        const job = this.running;
        if (!job || data.id !== job.id) return;
        this.running = null;
        this.trouble = data.error || null;
        if (!data.error) this.hung = { garment: job.garment, solid: data.solid, report: data.report || (this.hung && this.hung.report), seconds: data.seconds, anew: data.anew };
        if (this.waiting) this.send(this.waiting);
        this.tell(data.error ? 'busy' : 'hung');
    }
}
