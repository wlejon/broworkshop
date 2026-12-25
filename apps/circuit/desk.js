// apps/circuit/desk.js: the circuit that is there and what was done to it. Each change makes a new state, so that all of
// them can be undone; what runs, and the board, follow the state. main.js shows it, by what `tell(what)` says has changed:
// 'state', 'live' (a knob, a button), 'run' (started, stopped), 'board'.

import { design, isGround, mark, partNamed, schematic, show, value } from '/lib/circuit/index.js';
import { assemble, firmware } from '/lib/circuit/firmware/index.js';
import { free, freshNet, look, mendAll, mendOf, rename } from './mends.js';
import { chipIn, ROOM, Run } from './run.js';

const error = (text) => new Error(text), OWN = /^n\d+$/;
/** What a part is called, in the letters before its number. */
const LETTERS = { R: 'R', C: 'C', L: 'L', D: 'D', Q: 'Q', M: 'M', U: 'U', J: 'J', SW: 'SW', RV: 'RV', Y: 'Y', F: 'F', FB: 'FB', TP: 'TP', V: 'V', I: 'I' };
const START = { R: 1e4, LDR: 1e4, C: 1e-7, CP: 1e-5, L: 1e-5, pot: 1e4, crystal: 16e6, V: 5, I: 1e-3, fuse: 0.5 };

export class Desk {
    constructor(tell) {
        this.tell = tell; this.states = []; this.at = -1; this.run = null; this.wish = false; this.trouble = ''; this.rate = 1;
        /** What the parts were set to by hand, which is no change of the circuit. */
        this.set = { lux: {}, celsius: {}, wiper: {}, volts: {} };
        this.boards = { of: '', made: null, busy: false, error: '' }; this.asked = 0; this.waiting = [];
    }
    get now() { return this.states[this.at] || null; }
    get canUndo() { return this.at > 0; }
    get canRedo() { return this.at < this.states.length - 1; }

    // ---- States ----

    /**
     * A new state from the one that is there: `d` is its design. With `same` only values have changed, and what runs
     * goes on with them.
     */
    push(changes, said, { same = false } = {}) {
        const was = this.now, s = { text: '', places: null, probes: [], program: null, main: null, uses: {}, board: {}, about: '', ...was, ...changes, said };
        // What was worked out of the one before holds no longer, but where only a probe was placed.
        if (Object.keys(changes).some((k) => k !== 'probes')) for (const k of ['sheet', 'faults', 'found', 'code']) delete s[k];
        // What a recipe says of its circuit holds for that one alone.
        if (changes.d && changes.about === undefined) s.about = '';
        s.d = changes.d || (changes.text ? design(s.text) : was.d); s.text = s.d.toText();
        const nets = s.d.nets();
        s.probes = s.probes.filter((n) => nets.has(n));
        this.states.splice(this.at + 1); this.states.push(s); this.at = this.states.length - 1;
        this.follow(same && this.run && this.run.adjust(s.d));
        this.tell('state');
        return s;
    }
    step(by) { if (!this.states[this.at + by]) return false; this.at += by; this.follow(false); this.tell('state'); return true; }
    /** Changes a copy of the design. */
    change(fn, said, more = {}, how) { const d = design(this.now.text), out = fn(d); this.push({ ...more, d }, typeof said === 'function' ? said(out) : said, how); return out; }

    /** A circuit from a recipe, a text or a file. */
    make({ text, program = null, main = null, uses = {}, probes = [], places = null, board = {}, about = '' }, said) {
        // Another circuit, which has a file of its own.
        const d = design(text);
        this.set = { lux: {}, celsius: {}, wiper: {}, volts: {} };
        this.docs = (this.docs || 0) + 1;
        return this.push({ d, places, probes, program, main, uses, board, about, made: null, doc: this.docs }, said || `made ${d.title || 'a circuit'}`);
    }
    clear() { return this.make({ text: 'supply VCC 5V' }, 'an empty sheet'); }

    // ---- What is wrong ----

    /** What lib/circuit finds, each with what can be done about it: [{ level, says, remedy, refs, nets, mend }]. */
    get faults() {
        const s = this.now;
        if (!s.faults) { s.found = look(s.d); s.faults = s.found.faults.map((f) => ({ ...f, ...(f.kind === 'ground' && this.groundWaits ? { kind: 'unwired', says: 'The ground has no wire yet', remedy: 'Draw a wire from it to a pin' } : {}), mend: mendOf(s.d, f) })); }
        return s.faults;
    }
    mend(k) { const f = this.faults[k]; if (!f) throw error(this.faults.length ? `There are ${this.faults.length} things to mend` : 'There is nothing to mend'); if (!f.mend) throw error(`${f.says}. That has to be decided: ${f.remedy}`); this.change((d) => f.mend.do(d), f.mend.says); return `${f.mend.says}: done.`; }
    mendAll() {
        const d = design(this.now.text), done = mendAll(d);
        if (!done.length) return this.faults.length ? `There is nothing that can be mended without a decision. ${this.faults.map((f) => `${f.says}. ${f.remedy}.`).join(' ')}` : 'Nothing is wrong with it.';
        this.push({ d }, done.length === 1 ? done[0] : `${done.length} things were mended`);
        const left = this.faults;
        return `${done.join('. ')}.${left.length ? ` Left to decide: ${left.map((f) => `${f.says}.`).join(' ')}` : ' Nothing is wrong now.'}`;
    }

    // ---- Parts and wires ----

    /** Adds a part by its name or a value, joined to `nets` where they are given, at [x, y] of the sheet: its name. */
    add(what, { ref = null, nets = [], at = null } = {}) {
        const def = partNamed(what), letters = ref ? null : def ? (def.light ? 'LDR' : LETTERS[def.kind] || 'U') : null;
        if (!def && !ref) throw error(`There is no part called "${what}"`);
        const name = ref || free(this.now.d, letters), start = def && def.unit && START[def.name] !== undefined ? START[def.name] : null, places = at ? this.placed((p) => { p.signs[name] = { x: at[0], y: at[1] }; }) : {};
        this.change((d) => (start !== null ? d.add(name, start, nets, { type: def.name }) : d.add(name, what, nets)), `${name} was added`, places);
        return name;
    }
    // What is done on the sheet itself (`byHand`) leaves all else where it stands; after words it is drawn anew.
    remove(ref, { byHand = false } = {}) { this.now.d.part(ref); this.change((d) => d.parts.delete(ref), `${ref} is gone`, byHand ? this.placed() : {}); }
    /** Gives a part another value, or another part in its place with the same number of pins. */
    value(ref, to) {
        const p = this.now.d.part(ref), v = value(to), def = partNamed(to);
        if (def && !(p.def.unit && Number.isFinite(v))) {
            if (def.pins.length !== p.pins.length) throw error(`${def.name} has ${def.pins.length} pins and ${ref} has ${p.pins.length}: take ${ref} out and add the other`);
            // The pins that have the same names keep their nets, else they go by their order.
            const byName = def.pins.every((q) => p.pins.some((o) => o.name === q.name)), nets = Object.fromEntries(def.pins.map((q, i) => { const o = byName ? p.pins.find((k) => k.name === q.name) : p.pins[i]; return [q.n, p.nets.get(o.n) ?? (p.open.has(o.n) ? 'nc' : null)]; }).filter(([, n]) => n !== null));
            this.change((d) => { const all = [...d.parts]; d.parts.delete(ref); d.add(ref, def.unit ? p.value ?? START[def.name] : def.name, nets, def.unit ? { type: def.name } : {}); const fresh = d.parts.get(ref); d.parts = new Map(all.map(([k, o]) => [k, k === ref ? fresh : o])); }, `${ref} is a ${def.name}`);
            return;
        }
        if (!p.def.unit) throw error(`${ref} is a ${p.def.name} and has no value; "${to}" is no part either`);
        if (!Number.isFinite(v) || v < 0) throw error(`"${to}" is no value: write 4k7, 100n, 10u`);
        this.change((d) => { d.part(ref).value = v; }, `${ref} is ${mark(v, p.def.unit)}`, {}, { same: true });
    }
    /** What runs goes on with another value of a part, before that is made a change of the circuit by value(). */
    attempt(ref, v) { if (!this.run) return; const d = design(this.now.text); d.part(ref).value = v; this.run.adjust(d); }
    supply(net, volts) {
        const v = value(volts), { d } = this.now;
        if (!Number.isFinite(v)) throw error(`"${volts}" is no voltage`);
        if (isGround(net)) throw error('The ground is 0 V');
        const same = d.supplies.has(net);
        delete this.set.volts[net];
        this.change((e) => e.supply(net, v), `${net} is ${show(v, 'V')}`, {}, { same });
    }

    /** The net at one end of a wire that is drawn: a pin { ref, pin } or a wire { net }. */
    netAt(end) { if (end.net) return end.net; const p = this.now.d.part(end.ref), [q] = p.find(end.pin); if (!q) p.net(end.pin); return p.nets.get(q.n) ?? null; }
    /** Joins two pins, or a pin and a net, by hand with the `link` of a wire or a sign to be led to. What they are on becomes one net. */
    join(a, b, { byHand = false } = {}) {
        const { d } = this.now, [na, nb] = [this.netAt(a), this.netAt(b)], volts = d.volts(), held = (n) => volts.has(n) || isGround(n);
        const wired = (a.link || b.link) && [a, b].find((x) => x.ref && this.linkOf(x) !== (a.link || b.link));
        if (na !== null && na === nb && !wired) throw error(`They are both on ${na} already`);
        if (na && nb && na !== nb && held(na) && held(nb)) throw error(`That would short ${na} to ${nb}`);
        // The name of a supply stays, and one that somebody gave before one that was made up.
        const keep = na && nb ? (held(na) || (!held(nb) && !OWN.test(na)) ? na : nb) : na || nb || freshNet(d);
        this.change((e) => { if (na && nb && na !== nb) rename(e, keep === na ? nb : na, keep); for (const end of [a, b]) if (end.ref) e.join(end.ref, { [e.part(end.ref).find(end.pin)[0].n]: keep }); }, `joined on ${keep}`, { ...(byHand ? this.led([a, b], keep, keep === na ? nb : na) : {}), probes: this.now.probes.map((n) => (n === na || n === nb ? keep : n)).filter((n, i, l) => l.indexOf(n) === i) });
        return keep;
    }
    /**
     * What a sign touches after `fn` put it there is joined to it, with that in one step: `which` finds the sign. Two that
     * are on nets already are left alone, as they may only stand close.
     */
    touching(fn, which) {
        const from = this.at, out = fn(), { said } = this.now, ends = (s) => (s.unit.shape === 'flag' ? [{ at: [s.x, s.y], net: s.net, link: s.wire, bare: s.bare }] : s.sign.pins.map((p) => ({ at: [s.x + p.x, s.y + p.y], ref: s.part.ref, pin: p.n, net: s.nets.get(p.n) })));
        for (let k = 0; k < 40; k++) {
            const { signs } = this.drawing, own = signs.filter(which), there = signs.filter((s) => !own.includes(s) && (s.unit.shape !== 'flag' || s.free)).flatMap(ends);
            const pair = own.flatMap(ends).flatMap((a) => there.filter((b) => a.at[0] === b.at[0] && a.at[1] === b.at[1] && (a.ref || b.ref) && ((a.ref && !a.net) || (b.ref && !b.net) || (a.net === b.net && (a.bare || b.bare)))).map((b) => [a, b]))[0];
            if (!pair) break;
            this.join(...pair, { byHand: true });
        }
        if (this.at > from + 1) { this.now.said = said; this.states.splice(from + 1, this.at - from - 1); this.at = from + 1; }
        return out;
    }
    /** The wire that a pin is on, or null. */
    linkOf({ ref, pin }) { const [q] = this.now.d.part(ref).find(pin); for (const s of this.drawing.signs) if (s.unit.shape !== 'flag' && s.part.ref === ref && s.nets.has(q.n)) return s.link(q.n); return null; }
    /** The places with the ends of a new wire, and all that was on the net that is `gone`, led to the wire or the sign it was drawn to. */
    led(ends, keep, gone) {
        const link = ends.map((e) => e.link).find((l) => l && l.split(' ')[0] === keep);
        return this.placed(link ? (p) => {
            for (const s of this.drawing.signs) {
                if (s.unit.shape === 'flag') continue;
                for (const [n, net] of s.nets) if ((gone && gone !== keep && net === gone) || ends.some((e) => e.ref === s.part.ref && s.part.find(e.pin)[0].n === n)) { p.signs[s.name].links[n] = link; delete p.signs[s.name].named[n]; }
            }
        } : null);
    }
    /** Takes a pin off its net. */
    unjoin(ref, pin, { byHand = false } = {}) { const p = this.now.d.part(ref), [q] = p.find(pin), net = p.net(pin); if (!net) throw error(`${q.name} of ${ref} is joined to nothing`); this.change((d) => d.part(ref).nets.delete(q.n), `${ref} ${q.name} was taken off ${net}`, byHand ? this.placed() : {}); }
    name(from, to) { const { d } = this.now; if (!d.nets().has(from)) throw error(`There is no net ${from}`); if (d.nets().has(to)) throw error(`There is a net ${to} already; join them with a wire`); if (!/^[^\s,=#]+$/.test(to)) throw error(`"${to}" is no name for a net`); const probes = this.now.probes.map((n) => (n === from ? to : n)); this.change((e) => rename(e, from, to), `${from} is called ${to}`, { probes, ...this.signsNamed(from, to) }); }
    /** The signs that were put on the sheet, under another name of their net. */
    signsNamed(from, to) {
        if (!this.now.places?.flags?.some((f) => f.free && f.net === from)) return {};
        const other = (link) => (link.split(' ')[0] === from ? to + link.slice(from.length) : link);
        return this.placed((p) => { for (const f of p.flags) if (f.net === from) { f.net = to; f.link = other(f.link); } for (const s of Object.values(p.signs)) for (const [n, l] of Object.entries(s.links)) s.links[n] = other(l); });
    }

    // ---- The sheet ----

    /** The schematic of a state, drawn once. */
    get drawing() { const s = this.now; return (s.sheet ||= this.draw({ title: '', paper: '' })); }
    /** Drawn for the shape of the page, which is about twice as wide as high. */
    draw(options = {}) { return schematic(this.now.d, { places: this.now.places, aspect: 2, ...options }); }
    /** The places as they are, so that what stands there stays when something is added by hand; `fn` changes them. */
    placed(fn) { const some = this.now.d.parts.size || this.now.places?.flags?.length; if (!some && !fn) return {}; const places = some ? JSON.parse(JSON.stringify(this.drawing.places)) : { signs: {}, flags: [] }; if (fn) fn(places); return { places }; }
    /** Moves or turns a sign, or a flag as { flag: k }. */
    move(name, to) {
        const { places } = this.placed(), s = typeof name === 'object' ? places.flags[name.flag] : places.signs[name];
        if (!s) throw error(`There is no ${name} on the sheet`);
        Object.assign(s, to);
        this.push({ places }, `${typeof name === 'object' ? s.net : name} was ${to.turn !== undefined || to.mirror !== undefined ? 'turned' : 'moved'}`, { same: true });
    }
    tidy() {
        const bare = this.drawing.places.flags.filter((f) => f.free && this.isBare(f.link));
        if (!bare.length) { this.push({ places: null }, 'drawn anew', { same: true }); return; }
        // Signs that nothing is joined to yet stand in a row below.
        const s = schematic(this.now.d, { aspect: 2 }), { places } = s, low = Math.max(0, ...s.signs.map((g) => g.y + g.box[3])) + 5;
        bare.forEach((f, i) => places.flags.push({ ...f, x: 4 * i, y: Math.ceil(low) }));
        this.push({ places }, 'drawn anew', { same: true });
    }

    // ---- Signs of a supply and of the ground, put on the sheet by hand ----

    /** Whether the sign of the ground lies on the sheet and no wire comes to it. */
    get groundWaits() { return (this.drawing.flags || []).some((s) => s.free && s.bare && isGround(s.net)); }
    /** Whether nothing is joined to the sign with that link. */
    isBare(link) { return !Object.values(this.drawing.places.signs).some((s) => Object.values(s.links).includes(link)); }
    /** Puts the sign of a net at [x, y] of the sheet, where it waits for a wire: its link. */
    sign(net, volts, at) {
        const used = new Set((this.now.places?.flags || []).map((f) => f.link));
        let k = 1;
        while (used.has(`${net} s${k}`)) k++;
        const link = `${net} s${k}`, places = this.placed((p) => p.flags.push({ net, link, way: [0, volts > 0 ? 1 : -1], volts, x: at[0], y: at[1], free: true }));
        this.change((d) => { if (!isGround(net) && !d.supplies.has(net)) d.supply(net, volts); }, `the sign of ${net} was added`, places);
        return link;
    }
    /** Takes such a sign away, and with it what its wires joined to the net. */
    unsign(link) {
        const net = link.split(' ')[0], ends = [], places = this.placed((p) => { p.flags = p.flags.filter((f) => f.link !== link); });
        for (const s of this.drawing.signs) { const o = places.places.signs[s.name]; for (const [n, l] of Object.entries(o?.links || {})) if (l === link) { ends.push([s.part.ref, n]); delete o.links[n]; } }
        this.change((d) => {
            for (const [ref, n] of ends) d.part(ref).nets.delete(n);
            // Pins that were wired to each other by it still are.
            if (ends.length > 1) { const to = freshNet(d); for (const [ref, n] of ends) d.join(ref, { [n]: to }); }
        }, `the sign of ${net} is gone`, places);
    }
    probe(net, on = !this.now.probes.includes(net)) {
        if (!this.now.d.nets().has(net)) throw error(`There is no net ${net}; there are ${[...this.now.d.nets().keys()].slice(0, 20).join(', ')}`);
        const { probes } = this.now;
        if (on === probes.includes(net)) return;
        if (on && probes.length >= 6) throw error('Six curves are the most; take a probe off first');
        this.push({ probes: on ? [...probes, net] : probes.filter((n) => n !== net) }, on ? `the voltage of ${net} is shown` : `the voltage of ${net} is hidden`, { same: true });
    }

    // ---- What runs ----

    /** After a change: goes on with it, or begins anew where something else is joined. */
    follow(kept) {
        if (kept) return;
        this.run = null; this.trouble = '';
        if (this.wish) this.start();
    }
    start() {
        this.wish = true; this.trouble = '';
        const { d, program } = this.now;
        try {
            this.run = new Run(d, { program, ...this.set });
            for (const [n, v] of Object.entries(this.set.volts)) if (d.supplies.has(n)) this.run.feed(n, v);
        } catch (e) { this.run = null; this.trouble = `It cannot run yet. ${sentence(e)}`; }
        this.tell('run');
        return this.run;
    }
    stop() { this.wish = false; this.tell('run'); }
    /** On by dt seconds of the clock, at the rate that is chosen: seconds of the circuit. */
    go(dt, budget) { return this.wish && this.run && !this.run.fault ? this.run.go(dt * this.rate, budget) : 0; }
    /** What runs, to be asked or worked on: put together where it is not yet, but not let go. */
    get live() {
        // With its supplies up, which takes them a millisecond.
        if (!this.run) { const { wish } = this; this.start(); this.wish = wish; if (this.run?.rising) this.run.step(2e-3); this.tell('run'); }
        if (!this.run) throw error(this.trouble);
        return this.run;
    }

    kindOf(ref, test, what) { const p = this.now.d.part(ref); if (!test(p)) throw error(`${ref} is no ${what}`); return p; }
    press(ref, down = true) { this.kindOf(ref, (p) => p.kind === 'SW', 'button'); this.live.press(ref, down); this.tell('live'); }
    turn(ref, share) { this.kindOf(ref, (p) => p.kind === 'RV', 'knob'); this.set.wiper[ref] = Math.max(0, Math.min(1, share)); this.run?.turn(ref, this.set.wiper[ref]); this.tell('live'); }
    light(ref, lux) { this.kindOf(ref, (p) => p.def.light, 'light sensor'); this.set.lux[ref] = Math.max(0.1, Math.min(1e5, lux)); this.run?.light(ref, this.set.lux[ref]); this.tell('live'); }
    warm(ref, celsius) { this.kindOf(ref, (p) => p.def.name === 'DS18B20', 'thermometer'); this.set.celsius[ref] = Math.max(-55, Math.min(125, celsius)); this.run?.warm(ref, this.set.celsius[ref]); this.tell('live'); }
    feed(net, volts) { if (!this.now.d.supplies.has(net)) throw error(`${net} is no supply`); this.set.volts[net] = volts; this.run?.feed(net, volts); this.tell('live'); }
    /** What a sensor, a knob or a supply stands at. */
    stands(ref) { const { set, now: { d } } = this, p = d.parts.get(ref); return !p ? set.volts[ref] ?? d.supplies.get(ref) : p.def.light ? set.lux[ref] ?? ROOM : p.kind === 'RV' ? set.wiper[ref] ?? p.options.wiper ?? 0.5 : set.celsius[ref] ?? 21; }

    // ---- The program ----

    get chip() { return chipIn(this.now.d); }
    /** The C that lib/circuit writes for the chip as it is wired: { files, says }, or null without one. */
    get code() {
        const s = this.now;
        if (s.code !== undefined) return s.code;
        const chip = this.chip;
        if (!chip) return (s.code = null);
        const nets = s.d.nets(), uses = Object.fromEntries(Object.entries(s.uses).filter(([n]) => nets.has(n)));
        try { const f = firmware(s.d, { ref: chip.ref, uses, main: s.main }); return (s.code = { files: f.files, says: f.describe(), made: f }); } catch (e) { return (s.code = { files: {}, says: sentence(e), made: null }); }
    }
    program(text) {
        const { chip } = this, some = !!(text && text.trim());
        if (!chip) throw error('There is no chip here that a program runs in: an ATtiny85 or an ATmega328P');
        // One that is not right is refused by its line, and what was there stays.
        if (some && !/^\s*:/.test(text)) assemble(text, { chip: chip.kind.name });
        this.push({ program: some ? text : null }, some ? 'another program' : 'no program');
    }
    /** Compiles the C and runs that instead of the assembly, where there is an avr-gcc. */
    build(folder, main = null) {
        const { code } = this;
        if (!code || !code.made) throw error(code ? code.says : 'There is no chip here to write a program for');
        const made = main === null ? code.made : firmware(this.now.d, { ref: this.chip.ref, uses: this.now.uses, main }), r = made.build(folder);
        if (!r.hex) throw error(r.missing ? `${r.says}, so the C cannot be compiled on this machine. The assembly runs without one` : `The compiler says: ${r.says.split('\n').filter((l) => /error/.test(l)).slice(0, 3).join(' ') || r.says}`);
        this.push({ program: r.hex, ...(main === null ? {} : { main }) }, 'the compiled C');
    }

    // ---- The board ----

    get boardKey() { return `${JSON.stringify(this.now.board)}\n${this.now.text}`; }
    /** The board as it was made of this very circuit, or null. */
    get board() { return this.boards.made && this.boards.of === this.boardKey ? this.boards.made : null; }
    /** Lays out the board in a Worker: a promise of it. */
    lay() {
        const key = this.boardKey, b = this.boards;
        if (b.of === key && (b.made || b.busy)) return b.busy ? new Promise((yes, no) => this.waiting.push([yes, no])) : Promise.resolve(b.made);
        if (![...this.now.d.parts.values()].some((p) => !p.virtual)) return Promise.reject(error('There is nothing to put on a board yet'));
        // One that was begun for another circuit is of no use any more.
        if (b.busy) { this.worker.terminate(); this.worker = null; }
        this.waiting.splice(0).forEach(([, no]) => no(error('The circuit was changed meanwhile')));
        Object.assign(b, { of: key, made: null, busy: true, error: '' });
        if (!this.worker) { this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); this.worker.onmessage = ({ data }) => this.laid(data); this.worker.onerror = (e) => this.laid({ id: this.asked, error: e.message || 'The board could not be laid out' }); }
        this.worker.postMessage({ id: ++this.asked, text: this.now.text, options: this.now.board, name: this.fileName });
        this.tell('board');
        return new Promise((yes, no) => this.waiting.push([yes, no]));
    }
    laid({ id, board, error: what }) {
        if (id !== this.asked) return;
        Object.assign(this.boards, { made: board || null, busy: false, error: what ? sentence(what) : '' });
        this.tell('board');
        this.waiting.splice(0).forEach(([yes, no]) => (board ? yes(board) : no(error(this.boards.error))));
    }
    get fileName() { return (this.now.d.title || 'circuit').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'circuit'; }

    /** As it stands, in sentences. */
    describe() {
        const { d, about } = this.now, faults = this.faults;
        return [`${d.title || 'A circuit'}: ${d.parts.size} parts, ${d.nets().size} nets.`, about, faults.length ? `${faults.filter((f) => f.level === 'wrong').length ? 'Something is wrong' : 'There are doubts'}: ${faults.map((f) => `${f.says}.`).join(' ')}` : d.parts.size ? 'Nothing is wrong with it.' : ''].filter(Boolean).join(' ');
    }
}

/** An error as a sentence: without the name of the library that it came from. */
export function sentence(e) { const t = String((e && e.message) || e).replace(/^(?:Error: )?(?:circuit|firmware|input): /, ''); return t ? t[0].toUpperCase() + t.slice(1) : 'Something went wrong'; }
