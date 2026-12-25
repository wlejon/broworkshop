// apps/house/space.js: the house in space: from outside, opened over a floor, from within a room, or on a
// walk through all of it. Dragging turns, the wheel goes nearer.

import { trackDrag } from '/lib/kit/dom.js';
import { localTime, Stage } from '/lib/building/index.js';

const RAD = Math.PI / 180, clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const GATHERS = 1500;     // ms the light and the edges take to settle after a change

export class Space {
    /** `tell(what)` is called with 'mode' when what is looked at changes, and 'walk' as the walk goes on. */
    constructor(canvas, tell = () => {}) {
        Object.assign(this, { canvas, tell, scene: canvas.getContext('scene'), building: null, stage: null, tour: null, mode: { kind: 'outside' }, yaw: 0, pitch: 0, zoom: 1, t: 0, playing: false, until: 0, time: { day: '2026-06-21', hour: 16 }, season: { year: 5, month: 6 } });
        canvas.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            let x = e.clientX, y = e.clientY;
            trackDrag((m) => {
                const k = this.within ? 0.18 : 0.35;
                this.yaw += (m.clientX - x) * k;
                this.pitch = clamp(this.pitch + (m.clientY - y) * k, -75, 75);
                x = m.clientX; y = m.clientY;
                this.aim();
            });
        });
        canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (this.mode.kind === 'walk') this.seek(this.t - e.deltaY * 0.01); else { this.zoom = clamp(this.zoom * Math.exp(e.deltaY * 0.001), 0.35, 3); this.aim(); } }, { passive: false });
        new ResizeObserver(() => this.aim()).observe(canvas);
    }
    get within() { return this.mode.kind === 'room' || this.mode.kind === 'walk'; }

    /** Another building, or the same one changed; seen from where one looked before. */
    show(building) {
        this.building = building;
        clearTimeout(this.later);
        this.later = setTimeout(() => this.build(), 90);
    }
    build() {
        clearTimeout(this.later);
        this.later = 0;
        if (this.stage) { this.stage.close(); this.stage = null; }
        this.tour = null;
        if (!this.building || !this.building.storeys.length || !this.building.plan(0).outline) return;
        this.stage = new Stage(this.scene, this.building, { when: this.when, ...this.season });
        this.enter();
    }
    /** The garden after `year` years in a `month`, and the sun of that month's 21st. */
    setSeason(season) {
        Object.assign(this.season, season);
        this.time.day = `2026-${String(this.season.month).padStart(2, '0')}-21`;
        if (this.later || !this.stage) return;
        this.stage.setSeason(this.season).setWhen(this.when);
        this.aim();
    }
    get when() { const { day, hour } = this.time; return localTime(day, hour, this.building.site.place[0]); }
    setTime(time) { Object.assign(this.time, time); if (this.stage) { this.stage.setWhen(this.when); this.aim(); } }

    /** What is looked at: { kind: 'outside' }, { kind: 'open', floor }, { kind: 'room', id } or { kind: 'walk', t }. */
    look(mode) {
        this.mode = { ...mode };
        this.yaw = this.pitch = 0;
        this.zoom = 1;
        this.playing = false;
        if (mode.t !== undefined) this.t = mode.t; else if (mode.kind === 'walk') this.t = 0;
        if (this.later) this.build(); else if (this.stage) this.enter();
        this.tell('mode');
    }
    // The stage as the mode needs it; what is not there any more is looked at from outside.
    enter() {
        const { stage, building } = this;
        if (this.mode.kind === 'room' && !building.rooms.some((r) => r.id === this.mode.id)) { this.mode = { kind: 'outside' }; this.tell('mode'); }
        if (this.mode.kind === 'open') { this.mode.floor = Math.min(this.mode.floor || 0, building.storeys.length - 1); stage.cutAt(this.mode.floor); } else if (stage.open !== null) stage.showAll();
        if (this.mode.kind === 'walk') {
            try { this.tour = this.tour || stage.walk(); } catch (_) { this.mode = { kind: 'outside' }; this.tell('mode'); }
            if (this.tour) this.t = clamp(this.t, 0, this.tour.seconds);
        }
        this.base = this.mode.kind === 'outside' ? (building.grounds ? stage.outside(225, 27, { far: 1.4 }) : stage.outside(225, 16)) : this.mode.kind === 'open' ? stage.above(this.mode.floor) : this.mode.kind === 'room' ? stage.inRoom(this.mode.id) : null;
        this.aim();
    }
    /** The camera as it stands, its eye turned by the hand. */
    get camera() {
        const base = this.mode.kind === 'walk' && this.tour ? this.tour.pose(this.t) : this.base;
        if (!base) return null;
        const d = base.target.map((v, i) => v - base.eye[i]), l = Math.hypot(...d), yaw = Math.atan2(d[2], d[0]) - (this.within ? 1 : -1) * this.yaw * RAD, pitch = clamp(Math.asin(d[1] / l) + (this.within ? 1 : -1) * this.pitch * RAD, -88 * RAD, this.within ? 80 * RAD : -1 * RAD);
        const way = [Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw)];
        if (this.within) return { ...base, fov: clamp(base.fov * (this.mode.kind === 'room' ? this.zoom : 1), 20, 85), target: base.eye.map((v, i) => v + way[i]) };
        const eye = base.target.map((v, i) => v - way[i] * l * this.zoom);
        return { ...base, eye: [eye[0], Math.max(0.4, eye[1]), eye[2]] };
    }
    /** Where the eye is on the plan: { at, way, wide, floor }, or null from outside. */
    get eye() {
        const c = this.within && this.stage ? this.camera : null;
        if (!c || (this.mode.kind === 'walk' && !c.inside)) return null;
        let floor = this.building.storeys.length - 1;
        while (floor > 0 && this.building.level(floor) > c.eye[1] - 1) floor--;
        const d = [c.target[0] - c.eye[0], c.eye[2] - c.target[2]], l = Math.hypot(...d) || 1;
        return { at: [c.eye[0], -c.eye[2]], way: [d[0] / l, d[1] / l], wide: c.fov * 1.25, floor };
    }
    get aspect() { return Math.max(0.2, this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight)); }
    aim() {
        this.until = performance.now() + GATHERS;
        if (!this.running) { this.running = true; this.last = performance.now(); requestAnimationFrame(() => this.frame()); }
    }
    frame() {
        const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000);
        this.last = now;
        if (this.playing && this.tour) { this.t += dt; if (this.t >= this.tour.seconds) { this.t = this.tour.seconds; this.playing = false; } this.until = now + GATHERS; }
        const c = this.stage && this.camera;
        if (c) { this.scene.setCamera({ ...c, aspect: this.aspect }); this.tell('walk'); }
        // It goes on for a while after the last change, for the light to gather.
        if (now < this.until && this.stage) requestAnimationFrame(() => this.frame()); else this.running = false;
    }

    // ---- The walk ----

    play(on = !this.playing) {
        if (this.mode.kind !== 'walk') this.look({ kind: 'walk' });
        if (on && this.tour && this.t >= this.tour.seconds) this.t = 0;
        this.playing = on && !!this.tour;
        this.yaw = this.pitch = 0;
        this.aim();
        this.tell('walk');
    }
    seek(t) { this.t = clamp(t, 0, this.tour ? this.tour.seconds : 0); this.aim(); }
    /** The room the walk is in, or was in last. */
    get stop() { return this.tour ? this.tour.stops.filter((s) => s.t <= this.t + 0.5).pop() || null : null; }

    /** What is seen, as ImageData, its light settled. */
    picture({ width = 1280, height = 800, settle } = {}) {
        if (this.later) this.build();
        if (!this.stage) throw new Error('There is no house yet');
        const data = this.stage.picture(this.camera, { width, height, ...(settle !== undefined ? { settle } : {}) });
        this.aim();
        return data;
    }
}
