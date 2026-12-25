// graph.js: the cells of a notebook and what they need of each other.
//
// A cell gives names and takes names. One runs when its source has changed, or when a
// name it takes has another value than when it last ran; so a slider moves only what
// depends on it, and a cell that comes to the same value again stops the wave there.
// The order is that of the needs, not of the page. Needs that go round in a circle
// are refused, and so is a name that two cells give.
//
// What a kind of cell does is given from outside, as `runners[kind]`:
//     names(cell)            { defines, uses, sets?, problem? }
//     run(cell, scope, say)  { values: Map, outputs }, or a promise of it
// `say.stop(f)` has f called when the run is over for good (the cell runs again, or is
// gone), `say.show(outputs)` shows what there is so far, `say.alive()` is false after that.

const same = (a, b) => Object.is(a, b) || (!!a && typeof a.same === 'function' && a.same(b) === true);
const pause = () => new Promise((done) => setTimeout(done, 0));
const SLICE = 12;   // ms of work between two frames

export class Notebook {
    constructor(runners, { about = {}, cells = [] } = {}) {
        this.runners = runners; this.about = about; this.cells = [...cells];
        this.values = new Map();   // name -> value
        this.stamps = new Map();   // name -> a number that is new when the value is
        this.states = new Map();   // cell id -> what is known of the cell
        this.listeners = new Map(); this.clock = 0; this.loop = null; this.current = null; this.stale = true; this.runs = 0;
    }

    on(name, f) { if (!this.listeners.has(name)) this.listeners.set(name, new Set()); this.listeners.get(name).add(f); return () => this.listeners.get(name).delete(f); }
    emit(name, ...args) { for (const f of [...(this.listeners.get(name) || [])]) f(...args); }

    /**
     * What is known of a cell: `state` is 'idle', 'running', 'done', 'error' or 'waiting'; `outputs`
     * what it last showed, `error` and `why` what is wrong, `defines` and `needs` its names, `ms` how long it took.
     */
    of(cell) {
        let s = this.states.get(cell.id);
        if (!s) this.states.set(cell.id, s = { state: 'idle', outputs: [], error: null, why: '', defines: [], uses: [], needs: [], problem: '', seen: null, stops: [], ms: 0, dirty: true });
        return s;
    }

    // ---- Changing ----

    touch(cell) {
        this.of(cell).dirty = true;
        this.stale = true;
        // What is running on values that are about to change is left where it is.
        const now = this.current;
        if (now && (now.cell === cell || this.after(cell).includes(now.cell))) { this.of(now.cell).dirty = true; now.cancel(); }
    }
    /** Other source, name, kind or folding for a cell. */
    edit(cell, changes) {
        const before = `${cell.kind}\n${cell.name}\n${cell.source}`;
        Object.assign(cell, changes);
        if (`${cell.kind}\n${cell.name}\n${cell.source}` !== before) this.touch(cell);
        this.emit('edit', cell);
        return this.run();
    }
    insert(at, ...cells) { this.cells.splice(at, 0, ...cells); this.stale = true; this.emit('cells'); return this.run(); }
    remove(cell) {
        const at = this.cells.indexOf(cell);
        if (at < 0) return this.run();
        this.cells.splice(at, 1);
        if (this.current && this.current.cell === cell) this.current.cancel();
        this.stop(this.of(cell));
        this.states.delete(cell.id);
        this.stale = true;
        this.emit('cells');
        return this.run();
    }
    /** Other cells, some of which may be there already. */
    replace(cells) {
        const kept = new Set(cells);
        for (const c of this.cells) if (!kept.has(c)) {
            if (this.current && this.current.cell === c) this.current.cancel();
            this.stop(this.of(c));
            this.states.delete(c.id);
        }
        this.cells = [...cells];
        this.stale = true;
        this.emit('cells');
        return this.run();
    }
    move(cell, to) {
        const at = this.cells.indexOf(cell);
        this.cells.splice(at, 1);
        this.cells.splice(Math.max(0, Math.min(this.cells.length, to)), 0, cell);
        this.stale = true;
        this.emit('cells');
        return this.run();
    }
    /** Everything once more, from nothing. */
    runAll() { for (const c of this.cells) this.touch(c); this.values.clear(); this.stamps.clear(); return this.run(); }
    close() { this.closed = true; if (this.current) this.current.cancel(); for (const s of this.states.values()) this.stop(s); }

    stop(s) { for (const f of s.stops.splice(0)) { try { f(); } catch (error) { console.error(error); } } }

    // ---- Who needs whom ----

    /** Reads the names of all cells: `owner` of each name, `needs` of each cell, and the `order` to run them in. */
    analyze() {
        this.stale = false;
        const owner = this.owner = new Map(), cells = this.cells;
        for (const c of cells) {
            const s = this.of(c);
            let n;
            try { n = this.runners[c.kind].names(c); } catch (error) { n = { defines: [], uses: [], problem: error.message, line: error.line }; }
            s.defines = n.defines; s.uses = n.uses; s.sets = n.sets || []; s.problem = n.problem || ''; s.line = n.line || 0;
            const twice = n.defines.find((d) => owner.has(d));
            if (twice !== undefined) s.problem = s.problem || `${twice} already has its value from another cell: use another name`;
            else for (const d of n.defines) owner.set(d, c);
        }
        for (const c of cells) {
            const s = this.of(c);
            s.needs = s.uses.filter((u) => owner.has(u) && owner.get(u) !== c);
            const set = s.sets.find((u) => owner.has(u) && owner.get(u) !== c);
            if (set !== undefined) s.problem = s.problem || `${set} belongs to another cell, and only that cell can change it`;
        }
        // Tarjan's circles; a circle comes out after what it needs, which gives the order as well.
        const index = new Map(), low = new Map(), stack = [], on = new Set(), order = this.order = [];
        const visit = (c) => {
            index.set(c, index.size); low.set(c, index.get(c)); stack.push(c); on.add(c);
            for (const u of this.of(c).needs) {
                const d = owner.get(u);
                if (!index.has(d)) { visit(d); low.set(c, Math.min(low.get(c), low.get(d))); } else if (on.has(d)) low.set(c, Math.min(low.get(c), index.get(d)));
            }
            if (low.get(c) !== index.get(c)) return;
            const ring = [];
            let d;
            do { d = stack.pop(); on.delete(d); ring.push(d); } while (d !== c);
            if (ring.length > 1) for (const r of ring) this.of(r).problem = this.circle(r, new Set(ring));
            order.push(...ring.reverse());
        };
        for (const c of cells) if (!index.has(c)) visit(c);
        for (const name of [...this.values.keys()]) if (!owner.has(name)) { this.values.delete(name); this.stamps.delete(name); }
    }
    /** The way round, in words: the shortest from `c` back to itself. */
    circle(c, ring) {
        const from = new Map([[c, null]]), queue = [c];
        for (const at of queue) for (const u of this.of(at).needs) {
            const d = this.owner.get(u);
            if (d === c) {
                const way = [u];
                for (let k = at; from.get(k); k = from.get(k).cell) way.unshift(from.get(k).name);
                return `this goes in a circle: it needs ${way[0]}${way.slice(1).map((n, i) => `, ${way[i]} needs ${n}`).join('')}, and ${u} is made here`;
            }
            if (ring.has(d) && !from.has(d)) { from.set(d, { cell: at, name: u }); queue.push(d); }
        }
        return 'this goes in a circle';
    }
    /** The cells that would run again if `cell` came to other values. */
    after(cell) {
        const out = new Set([cell]);
        for (const c of this.order) if (this.of(c).needs.some((u) => out.has(this.owner.get(u)))) out.add(c);
        out.delete(cell);
        return [...out];
    }

    // ---- Running ----

    /** The first cell that is to run; those that cannot are marked on the way. */
    next() {
        if (this.stale) this.analyze();
        for (const c of this.order) {
            const s = this.of(c);
            if (s.problem) { this.fail(c, s, 'error', s.problem); continue; }
            const bad = s.needs.find((u) => ['error', 'waiting'].includes(this.of(this.owner.get(u)).state));
            if (bad !== undefined) { this.fail(c, s, 'waiting', `waits for ${bad}`); continue; }
            if (s.dirty || !s.seen || s.seen.size !== s.needs.length || s.needs.some((u) => s.seen.get(u) !== this.stamps.get(u))) return c;
        }
        return null;
    }
    fail(c, s, state, why, error = null) {
        if (s.state === state && s.why === why && !s.dirty && !error) return;
        this.stop(s);
        s.state = state; s.why = why; s.error = error; s.dirty = false;
        if (!error) { s.seen = null; s.outputs = []; }
        for (const d of s.defines) if (this.owner.get(d) === c) { this.values.delete(d); this.stamps.delete(d); }
        this.emit('cell', c, s);
    }

    /** Runs what is stale; the promise is kept when nothing is any more. */
    run() {
        if (this.closed) return Promise.resolve();
        if (!this.loop) this.loop = this.work();
        return this.loop;
    }
    async work() {
        await null;
        let since = performance.now();
        for (;;) {
            const c = this.closed ? null : this.next();
            if (!c) break;
            await this.one(c);
            if (performance.now() - since > SLICE) { await pause(); since = performance.now(); }
        }
        this.loop = null;   // with no turn between, so that an edit after this begins another
        this.emit('idle');
    }
    async one(c) {
        const s = this.of(c), began = performance.now(), scope = new Map(s.needs.map((u) => [u, this.values.get(u)]));
        this.stop(s);
        s.dirty = false; s.seen = new Map(s.needs.map((u) => [u, this.stamps.get(u)]));
        s.state = 'running'; this.runs++;
        this.emit('cell', c, s);
        const stops = [], here = { cell: c, alive: true, cancel: null };
        const gone = new Promise((done) => { here.cancel = () => { here.alive = false; done(null); }; });
        this.current = here;
        const say = { alive: () => here.alive, stop: (f) => { if (here.alive) stops.push(f); else f(); }, show: (outputs) => { if (here.alive && this.current === here) { s.outputs = outputs; this.emit('cell', c, s); } } };
        let r = null, error = null;
        try {
            const work = this.runners[c.kind].run(c, scope, say);
            if (work && typeof work.then === 'function') { work.then(null, () => {}); r = await Promise.race([work, gone]); } else r = work;
        } catch (e) { error = e instanceof Error ? e : new Error(String(e)); }
        this.current = null;
        s.stops = stops;
        if (!here.alive) { this.stop(s); return; }   // the cell has changed meanwhile, or is gone
        s.ms = performance.now() - began;
        if (error) {
            here.alive = false;
            s.outputs = error.items || error.outputs || [];
            this.fail(c, s, 'error', error.message || String(error), error);
            return;
        }
        s.state = 'done'; s.outputs = r.outputs; s.error = null; s.why = '';
        for (const d of s.defines) {
            const v = r.values.get(d);
            if (this.stamps.has(d) && same(this.values.get(d), v)) continue;
            this.values.set(d, v); this.stamps.set(d, ++this.clock);
        }
        s.stops.push(() => { here.alive = false; });
        this.emit('cell', c, s);
    }
}
