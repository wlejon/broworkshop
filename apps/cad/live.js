// live.js — a machine that runs in the view, with the effort its drive needs and what runs
// into what; a part under its load; one of sheet as it folds; and one as it is printed.

import { Machine } from '/lib/mechanism/index.js';
import { conj, inverse, place, qmul } from '/lib/mechanism/pose.js';
import { duration, print } from '/lib/print3d/index.js';
import { SheetPart } from '/lib/sheetmetal/index.js';
import { strength } from '/lib/strength/index.js';

const three = (v) => String(+v.toPrecision(3));

export class Live {
    /** `el`: { run, fold, strain, print, motion, 'motion-at', 'motion-says', said }, `app` the App. */
    constructor(app, el) {
        this.app = app;
        this.el = el;
        this.motion = null;
        this.study = null;
        this.folding = null;
        this.printed = null;
        this.playing = false;
        el.run.addEventListener('click', () => (this.motion ? this.stop() : this.start()));
        el.strain.addEventListener('click', () => (this.study ? this.stop() : this.soon('Working out where it bends…', () => this.weigh())));
        el.fold.addEventListener('click', () => (this.folding ? this.stop() : this.bend()));
        el.print.addEventListener('click', () => (this.printed ? this.stop() : this.soon('Laying it out for printing…', () => this.lay())));
        el['motion-at'].addEventListener('input', () => this.slide(Number(el['motion-at'].value)));
        el.play.addEventListener('click', () => this.play(!this.playing));
    }

    /** For what a program gave: which of these there is to do. */
    take(value) {
        this.stop();
        this.machine = value instanceof Machine ? value : null;
        this.sheet = value instanceof SheetPart ? value : null;
        this.asked = value && (value.strain || value.strength) || null;
        this.setting = value && value.print && typeof value.print === 'object' ? value.print : {};
        this.el.run.hidden = !(this.machine && this.machine.mates.some((m) => m.kind === 'drive'));
        this.el.strain.hidden = !(this.asked && this.asked.fix && this.asked.loads);
        this.el.fold.hidden = !this.sheet;
        this.el.print.hidden = !!this.sheet;
    }

    /** Says what takes a while, and does it once that is seen. */
    soon(what, fn) {
        const { working } = this.el;
        working.textContent = what; working.hidden = false;
        requestAnimationFrame(() => setTimeout(() => { try { fn(); } finally { working.hidden = true; } }, 0));
    }

    /** Something else than the part at rest is shown. */
    get busy() { return !!(this.motion || this.study || this.folding || this.printed); }

    stop() {
        const { el, app } = this, was = this.busy;
        this.playing = false;
        clearTimeout(this.looking);
        this.motion = this.study = this.folding = this.printed = null;
        el.motion.hidden = el.said.hidden = true;
        el.play.hidden = false;
        app.mode();
        for (const b of [el.run, el.strain, el.fold, el.print]) b.classList.remove('on');
        if (!was) return;
        app.mode();
        app.panel.pick();
        app.view.pose(null);
        app.view.paint(null);
        app.showDims();
        app.settle();
    }

    // The whole view for one thing, `button` being the one that ends it.
    open(button) {
        const { app, el } = this;
        if (app.axis >= 0) app.section(-1);
        app.view.pick([]);
        app.view.setDims([]);
        button.classList.add('on');
        el.said.hidden = false;
        app.point();
        app.panel.pick();
        app.mode();
    }
    slide(i) {
        this.playing = false;
        this.el.play.textContent = 'Play';
        if (this.folding) this.foldTo(i); else if (this.printed) this.layer(i); else if (this.motion) this.show(i);
    }

    // ── Folding ─────────────────────────────────────────────────────────────

    bend() {
        this.stop();
        const { app, el, sheet } = this;
        try {
            const flat = sheet.flat(), rows = sheet.table(), { problems } = sheet.check();
            this.folding = sheet;
            this.open(el.fold);
            el.motion.hidden = false;
            el.play.hidden = true;
            el['motion-at'].max = '60';
            el.said.classList.toggle('warning', problems.length > 0);
            el.said.textContent = [`Flat ${flat.size.map((v) => +v.toFixed(2)).join(' × ')} mm, ${+sheet.mass.toFixed(1)} g`, ...rows.slice(0, 12).map((r) => `${r.n}  ${r.name}: ${r.way} ${+r.angle.toFixed(1)}°, radius ${+r.radius.toFixed(2)}, ${+r.length.toFixed(1)} mm long${r.force ? `, ${three(r.force)} kN` : ''}`), ...problems].join('\n');
            this.foldTo(0);
        } catch (e) { this.stop(); app.note(e.message, 'error'); }
    }
    /** Folded by so many sixtieths. */
    foldTo(i) {
        this.el['motion-at'].value = String(i);
        this.el['motion-says'].textContent = i >= 60 ? 'folded' : i <= 0 ? 'flat' : `${Math.round(i / 0.6)} %`;
        this.app.view.paint(this.folding.mesh(i / 60));
    }

    // ── Printing ────────────────────────────────────────────────────────────

    /** The part that is picked, or the first, made ready to print, with what the program's `print` says. */
    sliced() {
        const { app } = this, [one] = app.view.picked, part = (one && app.run.parts.find((p) => p.name === one.part.name)) || app.run.parts[0];
        return { part, made: print(part.solid, this.setting) };
    }
    lay() {
        const { app, el } = this;
        try {
            const { part, made } = this.sliced();
            this.stop();
            this.printed = made;
            this.open(el.print);
            el.motion.hidden = false;
            el.play.hidden = true;
            el['motion-at'].max = String(made.layers - 1);
            el.said.classList.toggle('warning', made.sliced.warnings.length > 0);
            el.said.textContent = `${app.run.parts.length > 1 ? `${part.name}: ` : ''}${made.describe()}`;
            // Turned another way up, it stands where the part is.
            const { min, max } = part.solid.bounds, own = made.solid.bounds;
            this.stands = { p: [0, 1, 2].map((k) => (k === 2 ? min[2] - own.min[2] : (min[k] + max[k] - own.min[k] - own.max[k]) / 2)), q: [0, 0, 0, 1] };
            this.layer(made.layers - 1);
        } catch (e) { this.stop(); app.note(e.message, 'error'); }
    }
    /** The beads up to a layer, from 0. */
    layer(i) {
        this.el['motion-at'].value = String(i);
        this.el['motion-says'].textContent = `${i + 1}   ${duration(this.printed.until(i))}`;
        this.app.view.paint(this.printed.mesh(i), this.stands);
    }

    // ── Running ─────────────────────────────────────────────────────────────

    start() {
        this.stop();
        const { el, app, machine } = this;
        try {
            const motion = machine.motion(), drive = machine.mates.find((m) => m.kind === 'drive').out;
            this.drive = drive;
            this.effort = motion.effort(drive.name);
            this.motion = motion;
        } catch (e) { app.note(e.message, 'error'); return; }
        this.open(el.run);
        el.motion.hidden = false;
        el['motion-at'].max = String(this.motion.frames.length - 1);
        this.hits = null;
        this.say();
        this.play(true);
        this.look();
    }

    play(on) {
        this.playing = on;
        this.el.play.textContent = on ? 'Pause' : 'Play';
        if (!on) return;
        const last = this.motion.frames.length - 1, long = Math.max(2, this.machine.span) * 1000, from = performance.now() - (this.frame || 0) % last / last * long;
        const step = () => {
            if (!this.playing || !this.motion) return;
            this.show(Math.floor((performance.now() - from) % long / long * last));
            requestAnimationFrame(step);
        };
        step();
    }

    /** The machine at a frame. */
    show(i) {
        const { el, drive, motion } = this, turn = drive.kind === 'turn', { state } = motion.frame(i), first = motion.frame(0).state.poses, moves = {};
        this.frame = i;
        el['motion-at'].value = String(i);
        for (const [name, b] of Object.entries(state.poses)) moves[name] = { q: qmul(b.q, conj(first[name].q)), p: place(b, inverse(first[name]).p) };
        this.app.view.pose(moves);
        el['motion-says'].textContent = `${(state.values[drive.name] * (turn ? 180 / Math.PI : 1)).toFixed(0)}${turn ? '°' : ' mm'}   ${this.force(this.effort.effort[i])}`;
    }
    force(v) { return this.drive.kind === 'turn' ? `${(v / 1000).toFixed(2)} N m` : `${v.toFixed(1)} N`; }

    say() {
        const { peak } = this.effort, turn = this.drive.kind === 'turn', { stuck } = this.motion;
        const out = [`${this.drive.name}: ${this.force(peak.effort)} at most, at ${three(peak.value)}${turn ? '°' : ' mm'}`];
        if (stuck !== null) out.push(`It cannot go on after ${three(stuck)} s`);
        if (this.hits === null) out.push('Looking for what touches');
        else if (!this.hits.length) out.push('Nothing runs into anything');
        else for (const h of this.hits.slice(0, 4)) out.push(`${h.a} runs into ${h.b} from ${three(h.from)} to ${three(h.to)} s`);
        this.el.said.textContent = out.join('\n');
        this.el.said.classList.toggle('warning', stuck !== null || !!(this.hits && this.hits.length));
    }

    // Pair by pair, so that the machine goes on running meanwhile.
    look() {
        const { motion } = this, pairs = motion.pairs(), hits = [];
        const step = () => {
            if (this.motion !== motion) return;
            const pair = pairs.shift();
            if (!pair) { this.hits = hits.sort((a, b) => b.worst.volume - a.worst.volume); this.say(); return; }
            // Surfaces that rest on each other share a little by their facets.
            try { hits.push(...motion.clashes({ only: [pair], volume: 1 })); } catch (e) { this.app.note(`${pair.join(' and ')}: ${e.message}`, 'warning'); }
            this.looking = setTimeout(step, 0);
        };
        this.looking = setTimeout(step, 50);
    }

    // ── Under load ──────────────────────────────────────────────────────────

    weigh() {
        this.stop();
        const { app, asked, el } = this, { part, ...rest } = asked;
        try {
            const solid = this.machine ? this.machine.get(part).solid : app.run.parts[0].solid;
            this.study = strength(solid, rest);
            this.open(el.strain);
            const mesh = this.study.mesh(), at = this.machine ? this.machine.state.poses[part] : null;
            app.view.paint(mesh, at);
            el.said.classList.toggle('warning', this.study.safety !== null && this.study.safety < 1);
            el.said.textContent = `${part ? `${part}: ` : ''}${this.study.describe()}\nDrawn bent ${three(mesh.exaggerated)} times as far; red is ${three(mesh.most)} N/mm2.`;
        } catch (e) { this.study = null; app.note(e.message, 'error'); }
    }
}
