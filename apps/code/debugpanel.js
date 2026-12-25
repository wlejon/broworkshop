// debugpanel.js — the panel for a program under a debugger: the buttons that run and
// step it, what its variables are, expressions that are watched, the stack, the
// breakpoints, and the console, which evaluates what is typed under it.

import { clear, h } from '/lib/kit/dom.js';
import { nameOf } from './disk.js';

const MOST = 500, LINES = 2000;

/** Values as a tree that is unfolded as it is asked for. What is open stays open when they are shown anew. */
export class Values {
    /** `children(ref)` gives a value's own; `change(value, parent)`, when given, is what a double click calls. */
    constructor(el, { children, change = null }) {
        Object.assign(this, { el, children, change, nodes: [], open: new Set(), rows: [] });
        el.addEventListener('click', (e) => { const n = this.nodeOf(e); if (n && n.v.ref) this.press(n); });
        el.addEventListener('dblclick', (e) => { const n = this.nodeOf(e); if (n && n.parent && change) change(n.v, n.parent.v); });
    }

    nodeOf(e) { const row = e.target.closest('.row'); return row ? this.rows[Number(row.dataset.at)] : null; }

    node(v, parent) { return { v, parent, kids: null, path: (parent ? parent.path + '\0' : '') + v.name }; }

    /** Show these: [{ name, value, type, ref, open }]; one that says `open` is unfolded the first time. */
    async show(values) {
        const mine = this.showing = {};
        const nodes = values.map((v) => this.node(v, null));
        for (const n of nodes) if (n.v.open && !this.open.has('!' + n.path)) this.open.add(n.path);
        await this.fill(nodes, 0);
        if (mine !== this.showing) return;
        this.nodes = nodes;
        this.draw();
    }

    // Read what is under each that is open.
    async fill(nodes, depth) {
        await Promise.all(nodes.filter((n) => n.v.ref && this.open.has(n.path)).map(async (n) => {
            try { n.kids = (await this.children(n.v.ref)).map((v) => this.node(v, n)); } catch (e) { n.kids = [this.node({ name: '', value: e.message, type: '', ref: 0 }, n)]; }
            if (depth < 8) await this.fill(n.kids, depth + 1);
        }));
    }

    async press(n) {
        // A name with ! before it: it was folded by hand, and is not opened again by itself.
        if (this.open.has(n.path)) { this.open.delete(n.path); this.open.add('!' + n.path); } else {
            this.open.delete('!' + n.path);
            this.open.add(n.path);
            if (!n.kids) await this.fill([n], 0);
        }
        this.draw();
    }

    draw() {
        clear(this.el);
        this.rows = [];
        const add = (nodes, depth) => {
            for (const n of nodes.slice(0, MOST)) {
                const { name, value, type, ref } = n.v, open = ref && this.open.has(n.path);
                this.rows.push(n);
                this.el.append(h('div.row.code', { dataset: { at: String(this.rows.length - 1) }, title: `${name}${type ? `: ${type}` : ''}\n${String(value).slice(0, 2000)}`, style: `padding-left:${2 + depth * 11}px` },
                    h('span.arrow', null, ref ? (open ? '▾' : '▸') : ''), h('span.key', null, name), h('span.more', null, String(value).split('\n')[0].slice(0, 300))));
                if (open && n.kids) add(n.kids, depth + 1);
            }
            if (nodes.length > MOST) this.el.append(h('div.quiet', null, `${nodes.length - MOST} more are not listed.`));
        };
        add(this.nodes, 0);
    }
}

export class DebugPanel {
    constructor(el, app) {
        Object.assign(this, { el, app, debug: app.debug, watched: app.prefs.data.watched || [], past: [], back: 0 });
        const { debug } = this, button = (name, title, fn) => h('button', { title, 'aria-label': title, onclick: fn }, name);
        this.go = button('▶', 'Run, or go on (F5)', () => debug.run());
        this.halt = button('❚❚', 'Pause (F6)', () => debug.pause());
        this.steps = [button('↷', 'Over (F10)', () => debug.step('next')), button('↓', 'Into (F11)', () => debug.step('stepIn')), button('↑', 'Out (Shift+F11)', () => debug.step('stepOut'))];
        this.again = button('↻', 'Start again (Ctrl+Shift+F5)', () => debug.restart());
        this.end = button('■', 'End (Shift+F5)', () => debug.stop());
        this.state = h('div.quiet', { 'aria-live': 'polite' });
        el.append(h('div.tools', null, this.go, this.halt, ...this.steps, this.again, this.end, h('span', { style: 'flex:1' }), h('button.link', { title: 'Choose what to run', onclick: () => debug.choose() }, 'Run…')), this.state);

        const section = (name, ...more) => { const body = h('div.part'); el.append(h('div.head', null, h('span', null, name), ...more), body); return body; };
        this.variables = new Values(section('Variables'), {
            children: (ref) => debug.session.children(ref),
            change: (v, parent) => this.set(v, parent),
        });
        this.watches = new Values(section('Watch', h('button.link', { title: 'Watch an expression', onclick: () => this.watch() }, 'Add')), { children: (ref) => debug.session.children(ref) });
        this.watches.el.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            let n = this.watches.nodeOf(e);
            while (n && n.parent) n = n.parent;
            if (n) this.unwatch(n.v.name);
        });
        this.stack = section('Stack');
        this.stack.addEventListener('click', (e) => {
            const row = e.target.closest('.row');
            if (!row) return;
            if (row.dataset.thread !== undefined) debug.session.pick(Number(row.dataset.thread)); else debug.look(debug.session.frames[Number(row.dataset.frame)]);
        });
        this.breaks = section('Breakpoints', h('button.link', { title: 'Take all away', onclick: () => { if (debug.breaks.size && confirm('Take all breakpoints away?')) debug.clear(); } }, 'Clear'));
        this.breaks.addEventListener('click', (e) => {
            const row = e.target.closest('.row'), one = row && debug.all()[Number(row.dataset.at)];
            if (!one) return;
            if (e.target.closest('input')) debug.flip(one.file, one.b); else app.openFile(one.file, { line: one.b.line });
        });
        this.breaks.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            const row = e.target.closest('.row'), one = row && debug.all()[Number(row.dataset.at)];
            if (one) debug.menu(e.clientX, e.clientY, one.file, one.b.line);
        });
        el.append(h('div.head', null, h('span', null, 'Console'), h('button.link', { title: 'Empty the console', onclick: () => this.empty() }, 'Clear')));
        this.lines = h('div#debug-console', { role: 'log' });
        this.field = h('input#debug-input', { placeholder: 'Evaluate', 'aria-label': 'Evaluate an expression' });
        el.append(this.lines, this.field);
        this.field.addEventListener('keydown', (e) => this.key(e));

        app.on('debug', (e) => this.changed(e));
        app.on('breakpoints', () => this.drawBreaks());
        app.on('output', (e) => this.print(e));
        this.changed({});
        this.drawBreaks();
    }

    // ── How it is ───────────────────────────────────────────────────────────

    changed({ starting = '', failed = '' }) {
        const { session, live } = this.debug, state = live ? session.state : '', can = live ? session.can : {};
        if (starting) this.empty();
        this.state.textContent = starting ? `Starting ${starting}` : failed || (!live ? (session && session.why) || 'Nothing is running. F9 puts a breakpoint at the caret.' : state === 'stopped' ? session.why : `${session.name}: ${state}`);
        this.go.disabled = state === 'running' || state === 'starting';
        this.halt.disabled = state !== 'running' || !can.pause;
        for (const b of this.steps) b.disabled = state !== 'stopped';
        this.end.disabled = !live && !starting;
        this.again.disabled = !live && !this.debug.last;
        this.field.disabled = !live;
        if (failed) this.print({ text: failed + '\n', kind: 'error' });
        this.drawStack();
        this.look();
    }

    // The values of the frame that is looked at.
    async look() {
        const { session, live, frame } = this.debug;
        this.drawWatches();
        if (!live || session.state !== 'stopped' || !frame) { this.variables.show([]); return; }
        const scopes = await session.scopes(frame).catch((e) => [{ name: 'Not read', value: e.message, type: '', ref: 0 }]);
        if (frame !== this.debug.frame) return;
        await this.variables.show(scopes.map((s) => ({ ...s, open: !s.slow })));
    }

    async set(v, parent) {
        const { session, frame } = this.debug;
        if (!this.debug.live || !session.can.set) return;
        const text = await this.app.palette.ask(`A new value for ${v.name}`, v.value);
        if (!text) return;
        try { await session.setValue(parent.ref, v.name, text, frame); } catch (e) { this.app.note(e.message, 'error'); }
        this.look();
    }

    drawStack() {
        const { session, live, frame } = this.debug;
        clear(this.stack);
        if (!live || session.state !== 'stopped') return;
        const frames = () => session.frames.forEach((f, i) => this.stack.append(h('div.row' + (f === frame ? '.on' : '') + (f.dim ? '.dim' : ''), { dataset: { frame: String(i) }, title: f.path ? `${f.path}:${f.line}` : f.name, style: 'padding-left:8px' }, h('span.name', null, f.name), h('span.more', null, this.debug.where(f)))));
        if (session.threads.length < 2) { frames(); return; }
        for (const t of session.threads) {
            this.stack.append(h('div.row', { dataset: { thread: String(t.id) } }, h('span.arrow', null, t.id === session.thread ? '▾' : '▸'), h('span.name', null, t.name)));
            if (t.id === session.thread) frames();
        }
    }

    drawBreaks() {
        clear(this.breaks);
        this.debug.all().forEach(({ file, b }, i) => this.breaks.append(h('div.row', { dataset: { at: String(i) }, title: [`${file}:${b.line}`, b.message].filter(Boolean).join('\n') },
            h('input', { type: 'checkbox', checked: !b.off, 'aria-label': 'On' }), h('span.name', null, `${nameOf(file)}:${b.line}`), h('span.more', null, b.logMessage ? `prints ${b.logMessage}` : b.condition ? `when ${b.condition}` : ''))));
    }

    // ── Watching ────────────────────────────────────────────────────────────

    async watch(text = '') {
        const { editor } = this.app, a = Math.min(editor.main.anchor, editor.main.head), b = Math.max(editor.main.anchor, editor.main.head), chosen = b - a < 200 ? editor.doc.slice(a, b) : '';
        text = text || await this.app.palette.ask('What to watch', chosen.includes('\n') ? '' : chosen);
        if (!text || this.watched.includes(text)) return;
        this.watched = [...this.watched, text];
        this.app.prefs.set({ watched: this.watched });
        this.drawWatches();
    }

    unwatch(text) {
        this.watched = this.watched.filter((w) => w !== text);
        this.app.prefs.set({ watched: this.watched });
        this.drawWatches();
    }

    async drawWatches() {
        const { session, live, frame } = this.debug, stopped = live && session.state === 'stopped';
        // A program that has no way to stop is asked while it runs.
        const ask = stopped || (live && session.state === 'running' && session.can.reload);
        const values = await Promise.all(this.watched.map((w) => (ask ? session.evaluate(w, frame, { quiet: true }).then((v) => ({ ...v, name: w }), (e) => ({ name: w, value: e.message, type: '', ref: 0 })) : { name: w, value: '', type: '', ref: 0 })));
        await this.watches.show(values);
    }

    // ── The console ─────────────────────────────────────────────────────────

    empty() { clear(this.lines); this.tail = null; }

    /** Add what was printed: { text, kind, value }. A text that has no line end yet goes on in the next. */
    print({ text, kind = 'text', value = null }) {
        const { lines } = this, low = lines.scrollTop + lines.clientHeight >= lines.scrollHeight - 24;
        const parts = text.split('\n'), last = parts.pop();
        const add = (t, ended) => {
            if (this.tail && this.tail.kind === kind) this.tail.el.textContent += t;
            else { const el = h('div.' + kind, null, t); lines.append(el); this.tail = { el, kind }; }
            if (ended) this.tail = null;
        };
        if (value) {
            const { session } = this.debug, el = h('div.' + kind), tree = new Values(el, { children: (ref) => session.children(ref) });
            lines.append(el);
            this.tail = null;
            tree.show([{ ...value, value: text.trimEnd() }]);
        } else {
            for (const p of parts) add(p, true);
            if (last) add(last, false);
        }
        while (lines.children.length > LINES) lines.firstChild.remove();
        if (low) lines.scrollTop = lines.scrollHeight;
    }

    async key(e) {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            this.back = Math.max(0, Math.min(this.past.length, this.back + (e.key === 'ArrowUp' ? 1 : -1)));
            this.field.value = this.back ? this.past[this.past.length - this.back] : '';
            e.preventDefault();
            return;
        }
        const text = this.field.value.trim();
        if (e.key !== 'Enter' || !text) return;
        e.preventDefault();
        this.field.value = '';
        await this.evaluate(text);
    }

    async evaluate(text) {
        const { session, frame, live } = this.debug;
        if (!live) return null;
        this.past.push(text);
        this.back = 0;
        this.print({ text: `> ${text}\n`, kind: 'log' });
        try {
            const v = await session.evaluate(text, frame);
            // Some debuggers print what it is as output, and answer nothing.
            if (v.value !== '') this.print({ text: `${v.value}\n`, kind: 'text', value: v.ref ? { ...v, name: '' } : null });
            // It may have changed something.
            if (session.state === 'stopped') this.look();
            return v;
        } catch (e) { this.print({ text: `${e.message}\n`, kind: 'error' }); return null; }
    }
}
