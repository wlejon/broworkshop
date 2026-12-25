// apps/strength/desk.js: the part, how it is held and loaded, and what was found of it, as states one can go back through.
// All is worked out in a Worker (worker.js, work.js); a task that is overtaken by another is given up.
//
// A state is { key, source, name, view, material, target, holds, loads, said } and, as they come in, { study, settle, ring,
// tries }: what was found of just this state, by lib/strength.

import { materialOf } from '/lib/strength/materials.js';
import { amountIn, G, sayMeasure, sayShape, SHAPES } from './shapes.js';
import { understand } from './words.js';
import * as say from './tell.js';

export class Desk {
    /**
     * `tell(what)` is called with 'state', 'found', 'busy' or 'some' (a line or a row while it works). `quick` is
     * { elements, tries } for fewer elements and fewer cuts than usual: sooner known, and less sure.
     */
    constructor(tell = () => {}) { Object.assign(this, { tell, quick: null, states: [], at: -1, worker: null, waits: null, id: 0, keys: 0, doing: null, some: [], choices: null, offer: null }); }
    get now() { return this.states[this.at] || null; }
    get busy() { return !!this.waits; }
    get canUndo() { return this.at > 0; }
    get canRedo() { return this.at < this.states.length - 1; }

    push(state, said) {
        const { study, settle, ring, tries, ...rest } = state;
        this.states.splice(this.at + 1); this.states.push({ target: 2, ...rest, study: null, settle: null, ring: null, tries: tries || null, said }); this.at = this.states.length - 1;
        this.tell('state');
    }
    step(by) { const to = this.at + by; if (to < 0 || to >= this.states.length) return false; this.giveUp(); this.at = to; this.tell('state'); return true; }

    // ---- The Worker ----

    /** Has a task done; `some` hears what comes in between. */
    ask(task, data, doing, some = () => {}) {
        this.giveUp();
        if (!this.worker) {
            this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
            this.worker.onmessage = ({ data: d }) => this.heard(d);
            this.worker.onerror = (e) => { if (this.waits) this.heard({ id: this.waits.id, error: e.message || 'the Worker failed' }); this.worker = null; };
        }
        const id = ++this.id;
        this.doing = doing; this.some = [];
        const answer = new Promise((resolve, reject) => { this.waits = { id, resolve, reject, some }; });
        this.worker.postMessage({ id, task, quick: this.quick, ...data });
        this.tell('busy');
        return answer;
    }
    heard({ id, some, all, error }) {
        const w = this.waits;
        if (!w || w.id !== id) return;
        if (some) { if (some.line || some.note) this.some.push(some.line || some.note); w.some(some); this.tell('some'); return; }
        this.waits = null; this.doing = null; this.tell('busy');
        if (error) w.reject(new Error(say.cap(error.replace(/^(?:strength|bro\.cad): /, '')))); else w.resolve(all);
    }
    /** Gives up what is being worked out. The Worker goes with it, and makes its parts again from their sources. */
    giveUp(byHand = false) {
        if (!this.waits) return false;
        const w = this.waits;
        this.worker.terminate(); this.worker = null; this.waits = null; this.doing = null;
        this.tell('busy');
        const e = new Error('Given up, as something else was wanted'); e.given = true; e.byHand = byHand;
        w.reject(e);
        return true;
    }

    // ---- Parts ----

    get part() { const { key, source } = this.now; return { key, source }; }
    get how() { const { material, target, holds, loads } = this.now; return { material, target, holds, loads }; }
    /** Sets a part down: its source, its name, and what is to be otherwise than the source says. */
    async open(source, { name, material, said, holds, loads, target } = {}) {
        const key = `part-${++this.keys}`, r = await this.ask('open', { part: { key, source } }, 'Making the part');
        this.push({ key, source, name: name || r.name || 'part', view: r.view, material: material || r.material || 'S235', holds: holds ? this.renewed(holds, r.view) : r.holds, loads: loads ? this.renewed(loads, r.view) : r.loads, target: target || (this.now ? this.now.target : 2) }, said || `${name || r.name || 'a part'} was opened`);
    }
    openShape(p, said) { return this.open({ kind: 'shape', shape: p.shape, params: p.params, load: p.load }, { name: sayShape(p), material: p.material, said }); }
    async openFile(bytes, ending, name) {
        const { parts } = await this.ask('file', { bytes, ending, name }, `Reading ${name}`);
        this.choices = parts.length > 1 ? { of: name, parts } : null;
        await this.choose(0, parts);
        return parts;
    }
    /** One of several parts of a file. */
    choose(i, parts = this.choices && this.choices.parts) { if (!parts || !parts[i]) throw new Error('There is no such part'); return this.open(parts[i].source, { name: parts[i].name, said: `${parts[i].name} was opened` }); }

    /** All that is asked of the part that stands there, as a file's text, and back from one. */
    written() { const { source, name, material, target, holds, loads } = this.now, { positions, indices } = source; return JSON.stringify({ strength: 1, name, material, target, holds, loads, source: source.kind === 'mesh' ? { ...source, positions: Array.from(positions), indices: Array.from(indices) } : source }); }
    reopen(text) {
        let j = null;
        try { j = JSON.parse(text); } catch { /* told below */ }
        if (!j || j.strength !== 1 || !j.source || !Array.isArray(j.holds) || !Array.isArray(j.loads)) throw new Error('This is no saved strength check');
        const { source, name, material, target, holds, loads } = j;
        this.choices = null;
        return this.open(source.kind === 'mesh' ? { ...source, positions: Float64Array.from(source.positions), indices: Uint32Array.from(source.indices) } : source, { name, material, target, holds, loads });
    }

    // ---- What is found of it ----

    get ready() { const s = this.now; return !!(s && s.holds.length && s.loads.length); }
    /** Studies the state that is shown, unless that was done. */
    async study() {
        const s = this.now;
        if (!s) throw new Error('There is no part yet');
        if (s.study && !s.study.waits) return s.study;
        const r = await this.ask('look', { part: this.part, how: this.how }, 'Working out where it bends and gives', ({ study }) => { if (study) { s.study = study; if (this.now === s) this.tell('found'); } });
        s.study = r.study; this.tell('found');
        return s.study;
    }
    async settle() {
        const s = this.now, rows = [];
        await this.study();
        const r = await this.ask('settle', { part: this.part, how: this.how }, 'Checking with smaller pieces', ({ row }) => { if (row) { rows.push(row); s.settle = { rows: rows.slice(), settled: false, why: 'It is still being refined.' }; this.tell('found'); } }).catch((e) => { s.settle = null; this.tell('found'); throw e; });
        s.settle = r; this.tell('found');
        return r;
    }
    async ring() {
        const s = this.now;
        if (!s.ring) { s.ring = await this.ask('ring', { part: this.part, how: this.how }, 'Finding how it vibrates'); this.tell('found'); }
        return s.ring;
    }

    // ---- Changes ----

    /** The same part, held or loaded otherwise. */
    change(what, said) { this.giveUp(); this.push({ ...this.now, tries: null, ...what }, said); }
    /** Its whole load as an amount: the one force or torque that there is, or all forces together in their proportion. */
    scaled({ force, torque }) {
        const { loads } = this.now, own = loads.filter((l) => (force ? l.force : l.torque !== undefined));
        if (!own.length) throw new Error(loads.length ? `It bears ${say.listed(loads.map(say.sayLoad))}, which ${force ? 'is no weight or force' : 'does not turn it'}; load a face of it first` : 'Nothing loads it yet: click a face, or say where, as "40 kg down on the top"');
        const whole = force ? Math.hypot(...[0, 1, 2].map((k) => own.reduce((a, l) => a + l.force[k], 0))) : own.reduce((a, l) => a + l.torque, 0), by = (force || torque) / whole;
        if (!(whole > 0)) throw new Error('Its forces pull against each other, so it is not clear which is to grow; set each');
        return loads.map((l) => (!own.includes(l) ? l : force ? { ...l, force: l.force.map((v) => v * by) } : { ...l, torque: l.torque * by }));
    }
    load(amount, said) { const loads = this.scaled(amount); this.change({ loads, ...this.kept(loads) }, said || `it bears ${amount.text}`); }
    // A part in words keeps its load in its source, so that it is made with it again.
    kept(loads) { const { source } = this.now, [l] = loads; return source.kind === 'shape' && loads.length === 1 && l.faces ? { source: { ...source, load: l.force ? Math.hypot(...l.force) : l.torque } } : {}; }
    /** Other measures for a part in words, held and loaded as it was. */
    async measures(params, material) {
        const s = this.now, source = { ...s.source, params: { ...s.source.params, ...params } }, name = sayShape(source), key = `part-${++this.keys}`, r = await this.ask('open', { part: { key, source } }, 'Making the part');
        // Faces are named, so those that were picked are found again by the Worker when it studies it.
        this.push({ ...s, tries: null, key, source, name, view: r.view, holds: this.renewed(s.holds, r.view), loads: this.renewed(s.loads, r.view), ...(material ? { material } : {}) }, `it was made ${name.split(', ').slice(1).join(', ')}`);
    }
    renewed(list, view) {
        const like = (g) => { const same = view.faces.filter((f) => f.kind === g.kind && f.tags.join('|') === g.tags.join('|')), near = (f) => Math.hypot(...f.center.map((v, k) => v - g.center[k])); return same.reduce((a, f) => (!a || near(f) < near(a) ? f : a), null) || g; };
        return list.map((e) => (e.faces ? { ...e, faces: [...new Set(e.faces.map(like))] } : e));
    }
    /** Tries what makes it hold, `amount` or its load as it is, and takes the best. */
    async hold(amount) {
        const s = this.now;
        if (amount) this.load(amount, `it is to hold ${amount.text}`);
        const { key, source } = this.part, how = this.how, as = `part-${++this.keys}`, r = await this.ask('hold', { part: { key, source }, how, as }, 'Trying ways to make it hold');
        const { source: next, view, holds, loads, material, ...tries } = r, own = { kind: 'hold', target: how.target, amount: amount ? amount.text : null, before: s.name, ...tries };
        if (material) this.push({ ...this.now, material, tries: own }, `it is made of ${material}`);
        else if (next) this.push({ ...this.now, key: as, source: next, name: next.kind === 'shape' ? sayShape(next) : `${s.name}, thickened`, view, holds, loads, tries: own }, `it was made ${r.ways[r.best].say}`);
        else { this.now.tries = own; this.tell('found'); }
        return own;
    }
    /** How thick, wide or big it should be to hold what it bears: tried, and only told. A "yes" after it does it. */
    async advise(of) {
        const s = this.now, { source } = s;
        if (source.kind !== 'shape') throw new Error('Only a part that was said in words has measures to try; "make it hold" thickens this one where it is weakest');
        const known = SHAPES[source.shape], name = of === 'any' ? null : of in source.params ? of : known.called[of], r = await this.ask('hold', { part: this.part, how: this.how, as: `part-${++this.keys}` }, 'Trying how much it needs'), least = (w) => Math.min(w.safety ?? Infinity, w.buckling ?? Infinity);
        if (name && source.params[name] && r.now.ok) return { text: `${say.cap(sayMeasure(name, source.params[name]))} is enough: it holds ${say.times(least(r.now))} times over.`, see: 'stress' };
        if (r.now.ok) return { text: `As it is: it holds ${say.times(least(r.now))} times over.`, see: 'stress' };
        const ways = r.ways.filter((w) => w.params && (!name || w.params[name] !== source.params[name])), good = ways.filter((w) => w.ok).sort((a, b) => a.mass - b.mass), [w] = good.length ? good : ways.sort((a, b) => least(b) - least(a));
        if (!w) throw new Error(`Another ${name} does not make it hold more; say "make it hold"`);
        const said = say.cap(Object.entries(w.params).filter(([k, v]) => v !== source.params[k] && !(k === 'deep' && source.shape === 'square post')).map(([k, v]) => `${sayMeasure(k, v)}, not ${source.params[k]}`).join(' and '));
        if (!w.ok) return { text: `${said}, it would still hold only ${say.times(least(w))} times over. It wants another shape or material.`, see: 'stress' };
        this.offer = `make it ${Object.entries(w.params).filter(([k, v]) => v !== source.params[k]).map(([k, v]) => (k === 'wall' ? `walls of ${v} mm` : k === 'rib' ? `with a rib of ${v} mm` : `${v} mm ${k}`)).join(', ')}`;
        return { text: `${said}: then it holds ${say.times(least(w))} times over. Say "yes" to have it so.`, see: 'stress' };
    }
    /** What it would be of another material, only told. */
    async compare(material) {
        const s = this.now, f = await this.study(), least = (q) => Math.min(q.safety ?? Infinity, q.buckling ?? Infinity);
        if (s.material === material) return { text: `It is ${say.madeOf(material)}. ${say.brief(f, s.source)}`, see: 'stress' };
        const { study: g } = await this.ask('look', { part: this.part, how: { ...this.how, material } }, `Trying ${material}`), each = (q, name) => `${say.madeOf(name)} it holds ${say.times(least(q))} times over, bends ${say.sayMove(say.inYears(q))} and weighs ${say.sayMass(q.mass)}`;
        this.offer = `make it of ${material}`;
        return { text: `${say.cap(each(g, material))}; ${each(f, s.material)}. Say "yes" to have it ${say.madeOf(material)}.`, see: 'stress' };
    }
    async lighter() {
        const s = this.now, as = `part-${++this.keys}`, r = await this.ask('lighter', { part: this.part, how: this.how, as }, 'Trying cuts'), { source, view, holds, loads, ...rest } = r, tries = { kind: 'lighter', target: s.target, ...rest };
        if (source) this.push({ ...s, key: as, source, name: `${s.name}, lightened`, view, holds, loads, tries }, `it was made ${Math.round(100 * r.saved)} % lighter`); else { s.tries = tries; this.tell('found'); }
        return tries;
    }
    async words(text, add) {
        const s = this.now, loaded = !!amountIn(text) || /weight|gravity|\d ?(?:pa|kpa|mpa|bar|psi|n\/mm2)\b/.test(text), r = await this.ask('words', { part: this.part, text }, 'Reading');
        if (!r.holds.length && !r.loads.length && !r.material) throw new Error('That says neither how it is held nor what loads it');
        const next = { ...(r.holds.length ? { holds: add ? [...s.holds, ...r.holds] : r.holds } : {}), ...(r.loads.length ? { loads: add ? [...s.loads, ...r.loads] : r.loads } : {}), ...(r.material ? { material: r.material } : {}) };
        this.change({ ...next, ...(next.loads ? this.kept(next.loads) : {}) }, [...(r.holds.length ? r.holds.map(say.sayHold) : []), ...(loaded ? r.loads.map((l) => `loaded by ${say.sayLoad(l)}`) : []), ...(r.material ? [`made of ${r.material}`] : [])].join('; '));
        return r.ignored;
    }

    // ---- What is said ----

    /** Does what a sentence says; gives the reply and, as `see`, what is worth looking at. */
    async say(sentence) {
        const t = understand(sentence, this.now), { offer } = this;
        this.offer = null;
        if (t.do === 'yes') { if (!offer) throw new Error('Nothing was offered; say what is to be done'); return this.say(offer); }
        const { text, see } = await this.act(t);
        return { text: t.took ? `${t.took} ${text}` : text, see };
    }
    async act(t) {
        const found = async (before = '') => ({ text: [before, this.ready ? say.brief(await this.study(), this.now.source) : this.missing()].filter(Boolean).join('\n'), see: 'stress' });
        if (t.do === 'undo' || t.do === 'redo') { const by = t.do === 'undo' ? -1 : 1, was = this.now && this.now.said; if (!this.step(by)) throw new Error(by < 0 ? 'There is nothing to undo' : 'There is nothing to do again'); return { text: by < 0 ? `Undone: ${was}.` : `Done again: ${this.now.said}.`, see: null }; }
        if (t.do === 'stop') return { text: this.giveUp() ? 'Given up.' : 'Nothing is being worked out.', see: null };
        if (t.do === 'part') {
            const { part } = t; this.choices = null;
            await this.openShape(part, `a ${sayShape(part)} was made`);
            if (t.then) { const r = await this.act(t.then); return { ...r, text: `${say.cap(this.now.name)}, ${say.madeOf(this.now.material)}. ${r.text}` }; }
            return found(`${say.cap(SHAPES[part.shape].about)}.${part.guessed.length ? ` Taken for granted: ${say.listed(part.guessed)}.` : ''}`);
        }
        if (t.do === 'measures') { await this.measures(t.params, t.material); return found(`${say.cap(this.now.name)}${t.solid ? `, ${say.madeOf(t.material)} and solid` : ''}.`); }
        if (t.do === 'advise') { this.need(); return this.advise(t.of); }
        if (t.do === 'compare') { this.need(); return this.compare(t.material); }
        if (t.do === 'material') { this.change({ material: t.material }, `it is made of ${t.material}`); return found(`It is made of ${t.material} now.`); }
        if (t.do === 'target') { this.change({ target: t.target }, `it is to hold ${t.target} times over`); return found(); }
        if (t.do === 'load' || t.do === 'try') { this.load(t.amount); return found(`${say.cap(say.listed(this.now.loads.map(say.sayLoad)))}.`); }
        if (t.do === 'how') { const passed = await this.words(t.text, t.add); return found(`${say.cap(this.now.said)}.${passed.length ? ` Passed over: ${passed.join(', ')}.` : ''}`); }
        if (t.do === 'unit') { const s = this.now, source = { ...s.source, scale: t.scale }; await this.open(source, { name: s.name, material: s.material, said: t.said, holds: [], loads: [] }); return { text: `It is ${this.size()} now. Its faces are to be held and loaded again.`, see: 'part' }; }
        if (t.do === 'hold') { this.need(); const r = await this.hold(t.amount); await this.study(); return { text: say.sayHeld(r, r.target), see: 'tries' }; }
        if (t.do === 'lighter') { this.need(); const r = await this.lighter(), f = await this.study(); return { text: say.sayLighter(r, f), see: 'tries' }; }
        if (t.do === 'settle') { this.need(); const r = await this.settle(); return { text: `${r.why}\nWhat stays unsure is what was put in: the material's strength, how it is really held, and that loads come slowly.`, see: 'sure' }; }
        if (t.do === 'ring') return { text: this.rings(await this.ring()), see: 'ring' };
        return this.answer(t.about);
    }
    need() { if (!this.ready) throw new Error(this.missing()); }
    missing() { const s = this.now; return !s ? 'There is no part yet.' : !s.holds.length ? 'Nothing holds it yet. Click a face where it is fixed.' : !s.loads.length ? 'Nothing loads it yet. Click a face and add a load.' : ''; }
    size() { const { min, max } = this.now.view.bounds; return `${max.map((v, k) => say.three(v - min[k])).join(' by ')} mm`; }
    /** All that was found, for who does not see the page; the talk says the first of it, the rest stands at the right. */
    found(s) { return [say.verdict(s), say.weakest(s), `${say.movement(s)} ${say.buckling(s)}`, s.ok ? '' : say.mending(s, this.now.source), s.settled && !s.settled.ok ? s.settled.why : '']; }
    rings(r) {
        const free = r.modes.filter((m) => m.rigid).length, own = r.modes.filter((m) => !m.rigid);
        return `It swings by itself at ${say.listed(own.slice(0, 4).map((m) => say.sayHz(m.frequency)))}. ${free ? `${free} more ways are the part moving as a whole, as nothing holds it there. ` : ''}Keep motors and footsteps away from these.`;
    }
    async answer(about) {
        const s = this.now, how = `It is ${this.size()}, of ${typeof s.material === 'string' ? s.material : s.material.name}. ${s.holds.length ? `${say.cap(say.listed(s.holds.map(say.sayHold)))}.` : ''} ${s.loads.length ? `It bears ${say.listed(s.loads.map(say.sayLoad))}.` : ''}`.trim();
        if (about === 'how') return { text: how, see: 'part' };
        if (about === 'mass') return { text: `It weighs ${say.sayMass((s.view.volume * materialOf(s.material).density) * 1e-9)}.`, see: null };
        if (about === 'material') return { text: `It is made ${say.madeOf(s.material)}.`, see: null };
        if (about === 'cost') return { text: `Prices are not known here. It takes ${say.sayMass((s.view.volume * materialOf(s.material).density) * 1e-9)} ${say.madeOf(s.material)}.`, see: null };
        if (about === 'size') return { text: `It is ${s.source.kind === 'shape' ? s.name.split(', ').slice(1).join(', ') : this.size()}.`, see: null };
        this.need();
        const f = await this.study();
        if (about === 'holds') return { text: say.brief(f, s.source), see: 'stress' };
        if (about === 'buckling') return { text: say.buckling(f), see: f.buckle ? 'buckle' : 'stress' };
        if (about === 'movement') return { text: say.movement(f), see: 'movement' };
        if (about === 'weakest') return { text: say.givesFirst(f), see: 'stress' };
        if (about === 'safety') { const own = s.loads.filter((l) => l.force), least = Math.min(f.safety ?? Infinity, f.buckling ?? Infinity), n = own.length === 1 && s.loads.length === 1 ? Math.hypot(...own[0].force) : 0; return { text: n && Number.isFinite(least) ? `It gives at ${say.weight(n * least)}.${f.target > 1 ? ` To hold ${say.three(f.target)} times over, load it with ${say.weight((n * least) / f.target)} at most.` : ''}` : say.verdict(f), see: 'stress' }; }
        return { text: [how, ...this.found(f)].filter(Boolean).join('\n'), see: 'stress' };
    }
}
