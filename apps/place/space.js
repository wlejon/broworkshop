// space.js: the place in 3D (lib/terrain3d), with the sun of a day and hour, and the answer
// on its ground.

import { clear, h } from '/lib/kit/dom.js';
import { clock, dateText, dayStart } from '/lib/sky/time.js';
import { facing, Heights, Landscape, roadRules } from '/lib/terrain3d/index.js';
import { changeLayers, entryOf } from './looks.js';

const FOV = 45, AROUND = 8000, STEP = 16, FADE = 1500;   // metres of land around the place, between its heights, and in which it becomes level
const street = (highway, metres, stroke, edge) => ({ where: { highway: highway.flatMap((k) => [k, `${k}_link`]) }, metres, least: 0.6, stroke, edge });
const STREETS = [
    street(['footway', 'path', 'cycleway', 'pedestrian', 'steps', 'bridleway', 'track'], 2.4, '#b5a98f'), street(['service', 'living_street', 'road'], 4.5, '#96928a', [0.5, '#b3ad9e']), street(['residential', 'unclassified', 'busway'], 6.5, '#8b8881', [1.7, '#b8b2a5']),
    street(['tertiary'], 7.5, '#8a8780', [1.3, '#b8b1a0']), street(['secondary'], 9, '#888580', [1.3, '#bab3a2']), street(['primary'], 11, '#85837e', [1.5, '#bcb6a7']), street(['trunk', 'motorway'], 15, '#82807c', [1.6, '#beb8aa']),
];

const lands = new WeakMap();
/** The place's heights with land around them that goes on from its rim and becomes level. */
export function heightsAbout(here) {
    if (lands.has(here)) return lands.get(here);
    const s = here.surface, width = Math.ceil((s.wide + 2 * AROUND) / STEP), height = Math.ceil((s.high + 2 * AROUND) / STEP), values = new Float32Array(width * height), top = s.high + AROUND;
    let mean = 0;
    for (let k = 0; k < 40; k++) mean += (s.height(s.wide * k / 40, 0) + s.height(s.wide * k / 40, s.high) + s.height(0, s.high * k / 40) + s.height(s.wide, s.high * k / 40)) / 160;
    for (let j = 0; j < height; j++) {
        const y = top - (j + 0.5) * STEP, cy = Math.max(0, Math.min(s.high, y));
        for (let i = 0; i < width; i++) {
            const x = (i + 0.5) * STEP - AROUND, cx = Math.max(0, Math.min(s.wide, x)), away = Math.hypot(x - cx, y - cy), h0 = s.height(cx, cy);
            values[j * width + i] = away > 0 ? mean + (h0 - mean) * Math.exp(-away / FADE) : h0;
        }
    }
    const bounds = [...s.place(-AROUND, top - height * STEP), ...s.place(width * STEP - AROUND, top)], made = new Heights(bro.geo.raster({ width, height, bounds, crs: 4326, values }), { sea: false });
    lands.set(here, made);
    return made;
}

export class Space {
    constructor(app) {
        this.app = app;
        this.on = false;
        this.land = null;
        this.side = 'now';
        this.eye = { at: [0, 0], heading: 0, pitch: -35, far: 900 };
        this.wire();
    }

    get here() { const { desk } = this.app; return this.side === 'before' ? desk.before : desk.here; }
    get when() { const { desk } = this.app; return new Date(dayStart(this.here.sky, desk.day) + desk.hour * 3600000); }

    // ---- what is there ------------------------------------------------------------------------------

    // The answer on the ground. Of shade there is nothing to draw: the sun does it.
    overOf(here) {
        const { desk } = this.app, lat = here.middle[1], { parks, streets } = here.base, over = [], names = [], { asked } = desk;
        if (parks) over.push({ layer: parks, rules: [{ fill: '#86a35c', opacity: 0.5 }] });
        over.push({ layer: streets, rules: roadRules(lat, STREETS) });
        const answer = asked && (this.side === 'before' ? asked.was : asked.answer), kind = asked && asked.hearing.kind, metres = (w) => w * 1.6;
        if (answer && kind !== 'shade') {
            const { under, layers } = answer.drawing(asked.hearing.draw);
            if (kind !== 'coolWay') over.push(...under.map((l) => entryOf(l)));
            for (const l of layers) {
                over.push(entryOf(l, { lat, metres }));
                if (l.label) for (let i = 0; i < l.data.length; i++) names.push({ at: l.data.labelPoint(i), text: String(l.data.get(i, l.label)), kind: 'town', rank: 5 });
            }
        }
        // New houses and trees stand there; paths and closed streets are drawn.
        if (this.side === 'now') over.push(...changeLayers(desk.changes.filter((c) => ['path', 'close', 'slow', 'thing'].includes(c.kind))).map((l) => entryOf(l, { lat, metres })));
        const said = new Set(names.map((n) => n.text));
        for (const t of [...here.things, ...here.buildings]) if (t.name && t.at && !said.has(t.name)) { said.add(t.name); names.push({ at: t.at, text: t.name.charAt(0).toUpperCase() + t.name.slice(1), kind: 'village', rank: 1 }); }
        return { over, names };
    }

    /** Makes what is not there yet: a landscape for another place, else only what is drawn on it. */
    refresh() {
        if (!this.on) return;
        const { here } = this, { asked, changes } = this.app.desk, laid = [asked && asked.answer, changes, this.side];
        // The ground is only drawn anew when something else lies on it.
        if (this.made === here && this.laid.every((v, k) => v === laid[k])) return;
        const { over, names } = this.overOf(here);
        this.laid = laid;
        if (this.made === here) {
            this.land.setOver({ over });
            this.land.labels.setList(names);
        } else {
            if (this.land) this.land.close();
            this.land = this.made = null;
            this.scene = this.scene || this.app.el.land.getContext('scene');
            if (!this.scene) throw new Error('there is no 3D here');
            const { woods, waters, houses } = here.base;
            this.land = new Landscape(this.scene, {
                heights: heightsAbout(here), center: here.middle, when: this.when, over, buildings: houses, trees: here.trees, labels: names,
                cover: { wood: woods ? [{ layer: woods }] : [], water: waters ? [{ layer: waters }] : [], built: houses ? [{ layer: bro.geo.buffer(houses, 16, { steps: 2 }) }] : [] },
            });
            this.made = here;
        }
        this.render();
    }

    open() {
        const { app } = this, { el, board } = app;
        if (this.on) return;
        this.on = true;
        board.use('look');
        el.stage.classList.add('space');
        el.land.hidden = false;
        el.terrain.classList.add('on');
        try {
            this.refresh();
            this.render();
            this.setWhen();
        } catch (e) {
            this.close();
            app.note(`It cannot be shown in 3D: ${e.message}`, 'bad');
            return;
        }
        // From the south, about as much of it as the map had.
        const [w, , e] = board.view.bounds, [, lat] = board.view.center;
        this.eye = { at: this.land.frame.xz(board.view.center), heading: 0, pitch: -35, far: Math.max(150, Math.min(4000, bro.geo.distance([w, lat], [e, lat]) * 0.75)) };
        this.last = performance.now();
        const turn = this.turn = (this.turn || 0) + 1, frame = () => {
            if (!this.on || turn !== this.turn) return;
            const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000);
            this.last = now;
            this.step(dt);
            requestAnimationFrame(frame);
        };
        this.step(0);
        requestAnimationFrame(frame);
        app.renderWhen();
        // After the note that it is being built is gone.
        setTimeout(() => { if (this.on && !this.shown) { this.shown = true; app.note('Drag to turn, right-drag to move, the wheel goes nearer'); } }, 50);
    }
    close() {
        if (!this.on) return;
        const { el } = this.app;
        this.on = false;
        el.stage.classList.remove('space');
        el.land.hidden = el.space.hidden = true;
        el.terrain.classList.remove('on');
        if (this.app.stale) this.app.refresh();
        else this.app.renderWhen();
    }
    setWhen() { if (this.land) this.land.setWhen(this.when); }
    /** 'now' with the changes, or 'before' them. */
    show(side) {
        this.side = side;
        this.refresh();
    }

    // ---- the eye ----------------------------------------------------------------------------------------

    get camera() {
        const { at: [x, z], heading, pitch, far } = this.eye, d = facing(heading, pitch), target = [x, this.land.ground(x, z) + 2, z], position = target.map((v, k) => v - d[k] * far);
        position[1] = Math.max(position[1], this.land.ground(position[0], position[2]) + 2);
        return { position, target, fov: FOV };
    }
    step(dt) {
        const { clientWidth: w, clientHeight: tall } = this.app.el.land;
        this.land.update({ ...this.camera, aspect: w / Math.max(1, tall) }, dt, tall);
    }
    /** Turns by degrees, moves by pixels of the picture, goes nearer by a factor. */
    move({ turn = 0, tilt = 0, x = 0, y = 0, near = 1 }) {
        const e = this.eye, a = e.heading * Math.PI / 180, k = 2 * e.far * Math.tan(FOV * Math.PI / 360) / Math.max(1, this.app.el.land.clientHeight), { wide, high } = this.here.surface, most = Math.max(wide, high);
        e.heading = (e.heading + turn + 360) % 360;
        e.pitch = Math.max(-88, Math.min(-2, e.pitch + tilt));
        e.far = Math.max(20, Math.min(7000, e.far * near));
        e.at = [e.at[0] - Math.cos(a) * x * k + Math.sin(a) * y * k, e.at[1] - Math.sin(a) * x * k - Math.cos(a) * y * k].map((v) => Math.max(-most, Math.min(most, v)));
    }
    wire() {
        const { land } = this.app.el;
        let last = null;
        land.addEventListener('mousedown', (e) => {
            e.preventDefault();
            last = { x: e.clientX, y: e.clientY, moves: e.button !== 0 || e.shiftKey };
        });
        document.addEventListener('mousemove', (e) => {
            if (!last || !this.on) return;
            const dx = e.clientX - last.x, dy = e.clientY - last.y;
            Object.assign(last, { x: e.clientX, y: e.clientY });
            this.move(last.moves ? { x: dx, y: dy } : { turn: dx * 0.3, tilt: -dy * 0.25 });
        });
        document.addEventListener('mouseup', () => { last = null; });
        land.addEventListener('contextmenu', (e) => e.preventDefault());
        land.addEventListener('wheel', (e) => {
            e.preventDefault();
            this.move({ near: Math.exp(Math.max(-300, Math.min(300, e.deltaY)) * 0.0014) });
        }, { passive: false });
    }

    // ---- the card ------------------------------------------------------------------------------------------

    render() {
        const { app, side } = this, el = clear(app.el.space);
        el.hidden = !app.desk.changes.length;
        if (!el.hidden) el.append(h('div.choice', { role: 'group', 'aria-label': 'Which' }, [['before', 'Before'], ['now', 'After']].map(([k, words]) => h('button', { dataset: { side: k }, class: side === k ? 'on' : '', 'aria-pressed': String(side === k), onclick: () => app.busy('Building it…', () => this.show(k)) }, words))));
    }
    /** What is seen now, in a file; a .pdf is a sheet with a title. */
    picture(file, options) {
        const { here, when } = this;
        return this.land.save(file, this.camera, { paper: 'A4', title: here.name, words: [`${dateText(here.sky, when)}, ${clock(here.sky, when)}`, here.source].filter(Boolean).join('  ·  '), ...options });
    }
}
