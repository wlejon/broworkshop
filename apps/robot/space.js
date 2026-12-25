// apps/robot/space.js: the robot in space, and what is done to it by hand: its hand by the ring at its tip, things and
// the cart by themselves, all with the left button; elsewhere that turns the view, as the right one always does.

import { h, trackDrag } from '/lib/kit/dom.js';
import { Camera, localPoint, sceneViewport } from '/lib/kit/viewport3d.js';
import { ArmModel, CartModel, GridMap, pose, showBox, showGrid, showTable, studio, TABLE } from '/lib/robot/index.js';
import { apply, invert, placeOf, unturn } from '/lib/robot/common.js';
import { toScene } from '/lib/robot/show.js';
import { standing } from './cell.js';
import { colorOf } from './strips.js';

const fromScene = ([x, y, z]) => [x, -z, y], RAD = Math.PI / 180;
/** Where a ray enters a box { size, pose }: metres along it, or Infinity. */
function enters(at, way, size, T) {
    const o = apply(invert(T), at), d = unturn(T, way);
    let a = 0, b = Infinity;
    for (let k = 0; k < 3; k++) {
        const s = size[k] / 2;
        if (Math.abs(d[k]) < 1e-12) { if (Math.abs(o[k]) > s) return Infinity; continue; }
        const p = (-s - o[k]) / d[k], q = (s - o[k]) / d[k];
        a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q));
    }
    return a <= b ? a : Infinity;
}

export class Space {
    /** `hooks`: grasp(), hand(pose), shift(i, [x, y]), cart([x, y], heading?), settle(words), note(text), frame(dt), clicked(i, event) for a thing that was pressed and not moved. */
    constructor(canvas, box, hooks) {
        this.hooks = hooks; this.canvas = canvas;
        this.vp = sceneViewport(canvas, { orbit: { target: [0.2, 0.25, 0], dist: 2.2, fov: 38, near: 0.05, far: 2000 }, controls: { minDist: 0.3, maxDist: 60 } });
        this.scene = this.vp.scene; this.arm = null; this.arms = null; this.models = []; this.legs = null; this.model = null; this.boxes = []; this.things = null; this.floor = null; this.clear = null; this.walls = null; this.open = null; this.T = null; this.holding = false;
        this.ring = h('button.ring', { type: 'button', title: 'The hand: drag it, or move it with the arrow keys', 'aria-label': 'The hand; arrow keys move it, Page up and Page down lift and lower it' });
        box.append(this.ring);
        this.ring.addEventListener('mousedown', (e) => { if (e.button === 0) { e.preventDefault(); this.ring.focus(); this.takeHand(e); } });
        this.ring.addEventListener('keydown', (e) => this.key(e));
        canvas.addEventListener('mousedown', (e) => { if (e.button === 0) this.down(e); });
        this.vp.onFrame((dt) => { hooks.frame(dt); this.placeRing(); });
    }

    // ---- What is there ----

    /** Puts up what a state has: models are made anew only for what is another one. */
    show(s) {
        const arms = s.arms || (s.arm ? [s.arm] : null);
        if (arms) {
            if (this.floor) { this.floor = null; this.wipe(); }
            if (!this.arms || this.arms[0] !== arms[0]) {
                // Two arms have the colours of their lines; a ring for the hand has only one alone.
                this.wipe(); this.arms = arms; this.arm = s.arm || null; this.models = arms.map((a, k) => new ArmModel(this.scene, a, s.arms ? { color: colorOf(k) } : {})); this.clear = studio(this.scene, { level: -TABLE });
                const k = arms[0].span / 1.3;
                if (s.arms) this.frame([0.5, 0, 0.25], 2.8, -1.25, 0.4); else this.frame([0.25, 0, 0.3 * Math.max(1, k)], 2.3 * Math.max(0.7, k), 0.45, 0.42);
            }
            const looks = s.things.map((t) => `${t.size} ${t.color}`).join('|');
            if (looks !== this.looks) {
                for (const b of this.boxes) b.destroy();
                if (this.legs) this.legs.destroy();
                const table = s.things.find((t) => t.name === 'table');
                this.boxes = s.things.map((t) => showBox(this.scene, t.size, t.color)); this.legs = table ? showTable(this.scene, table, { top: false }) : null; this.looks = looks;
            }
            this.things = s.things;
        } else {
            if (this.arms || this.floor !== s.floor) {
                this.wipe(); this.floor = s.floor;
                const w = s.floor.world, W = w.w * w.cell, H = w.h * w.cell, middle = [w.lo[0] + W / 2, w.lo[1] + H / 2];
                this.clear = studio(this.scene, { middle, floor: '#70757a' });
                // What is really there, low and dark; what the cart knows stands up from it.
                this.true_ = showGrid(this.scene, GridMap.of({ cell: 0.05, lo: w.lo, size: [W, H] }, (p) => w.kind(p) !== 'open'), { height: 0.03, color: '#33383e' });
                this.frame([...middle, 0], 1.25 * Math.max(W, H), -100 * RAD, 1.05);
            }
            const wide = `${s.cart.radius} ${s.cart.track}`;
            if (this.wide !== wide || !this.model) { if (this.model) this.model.destroy(); this.model = new CartModel(this.scene, { radius: s.cart.radius, track: s.cart.track, wheel: 0.04, at: s.at }); this.wide = wide; this.radius = s.cart.radius; }
        }
    }
    wipe() {
        if (this.clear) this.clear();
        if (this.model) this.model.destroy();
        for (const b of [...this.boxes, ...this.models]) b.destroy();
        if (this.legs) this.legs.destroy();
        this.drawMap(null);
        if (this.true_) this.true_.destroy();
        Object.assign(this, { clear: null, model: null, models: [], legs: null, boxes: [], arm: null, arms: null, T: null, things: null, looks: '', wide: '', true_: null });
    }
    /** The camera on a place of the robot's world. */
    frame(target, far, turnTo, up) { this.framed0 = [target, far, turnTo, up]; this.vp.reframe(toScene(target), far, { yaw: turnTo + Math.PI / 2, pitch: -up }); }
    /** From one of the usual sides, all in sight. */
    look(side) { const [target, far, turnTo, up] = this.framed0; const [a, b] = { corner: [turnTo, up], front: [0, 0.05], side: [Math.PI / 2, 0.05], top: [this.floor ? -Math.PI / 2 : 0, 1.5] }[side]; this.vp.reframe(toScene(target), far, { yaw: a + Math.PI / 2, pitch: -b }); }
    /** Stands the arm or arms and their things: joints, one arm's after the other's, and the poses of all things. */
    poseArm(q, poses) { if (!this.arms) return; let from = 0; this.arms.forEach((a, k) => { this.models[k].set(q.slice(from, from + a.n)); from += a.n; }); this.q = q; this.T = this.arm ? this.arm.fk(q) : null; poses.forEach((T, i) => { if (this.boxes[i]) this.boxes[i].place(T); }); this.placeRing(); }
    poseCart(at) { if (this.floor && this.model) this.model.set(at); this.at = at; this.placeRing(); }
    /** The map a cart has, as walls and the floor it knows. */
    drawMap(map) {
        if (this.walls) this.walls.destroy();
        if (this.open) this.open.destroy();
        this.walls = this.open = null;
        if (!map) return;
        this.walls = showGrid(this.scene, map, { height: 0.35, color: '#c3c8cc' });
        const open = new GridMap({ cell: map.cell, lo: map.lo, size: [map.w * map.cell, map.h * map.cell] });
        for (let c = 0; c < open.odds.length; c++) open.odds[c] = map.odds[c] < -0.4 ? 1 : 0;
        this.open = showGrid(this.scene, open, { height: 0.006, color: '#4f86a8' });
    }
    placeRing() {
        const p = this.arm && this.T ? this.vp.toScreen(toScene(placeOf(this.T))) : null, seen = !!p && !p.behind;
        this.ring.hidden = !seen;
        if (seen) { this.ring.style.left = `${p.x.toFixed(1)}px`; this.ring.style.top = `${p.y.toFixed(1)}px`; }
    }

    // ---- By hand ----

    ray(x, y) { const r = this.vp.ray(x, y); return r && { at: fromScene(r.origin), way: fromScene(r.dir) }; }
    /** Where the ray through a pixel meets the plane through `p` with normal `n`, or null. */
    on(x, y, p, n) { const r = this.ray(x, y); if (!r) return null; const d = r.way.reduce((s, v, i) => s + v * n[i], 0), t = d ? p.reduce((s, v, i) => s + (v - r.at[i]) * n[i], 0) / d : -1; return t > 0 ? r.at.map((v, i) => v + t * r.way[i]) : null; }
    takeHand(e) {
        this.hooks.grasp();
        if (!this.T) return;
        const start = this.T, p = placeOf(start), n = fromScene(Camera.quatRotVec(this.vp.cam.rot, [0, 0, -1])), from = this.on(...localPoint(this.canvas, e), p, n);
        if (!from) return;
        let moved = false;
        this.ring.classList.add('held');
        trackDrag((m) => { const to = this.on(...localPoint(this.canvas, m), p, n); if (to) { moved = true; this.hooks.note(this.hooks.hand(pose(p.map((v, i) => v + to[i] - from[i]), start)) || ''); } }, () => { this.ring.classList.remove('held'); if (moved) this.hooks.settle('the hand was moved'); });
    }
    key(e) {
        const by = { ArrowLeft: [0, 1, 0], ArrowRight: [0, -1, 0], ArrowUp: [1, 0, 0], ArrowDown: [-1, 0, 0], PageUp: [0, 0, 1], PageDown: [0, 0, -1] }[e.key];
        if (!by) return;
        e.preventDefault();
        this.hooks.grasp();
        const k = e.shiftKey ? 0.05 : 0.01;
        this.hooks.note(this.hooks.hand(pose(placeOf(this.T).map((v, i) => v + k * by[i]), this.T)) || '');
        this.hooks.settle('the hand was moved');
    }
    /** What a pixel shows: the number of a loose thing, 'cart', or null. */
    under(x, y) {
        const r = this.ray(x, y);
        if (!r) return null;
        if (this.arms) { let best = null, least = Infinity; this.things.forEach((t, i) => { const d = enters(r.at, r.way, t.size, standing(t)); if (d < least) { least = d; best = t.loose ? i : null; } }); return best; }
        const p = this.floor && this.on(x, y, [0, 0, 0.1], [0, 0, 1]);
        return p && this.at && Math.hypot(p[0] - this.at[0], p[1] - this.at[1]) < this.radius ? 'cart' : null;
    }
    down(e) {
        const [x, y] = localPoint(this.canvas, e), what = this.under(x, y);
        e.preventDefault();
        if (what === null) { let a = e.clientX, b = e.clientY; trackDrag((m) => { Camera.orbitLook(this.vp.cam, m.clientX - a, m.clientY - b); a = m.clientX; b = m.clientY; }); return; }
        this.hooks.grasp();
        const cart = what === 'cart', t = cart ? null : this.things[what], z = cart ? 0.1 : t.at[2] + t.size[2] / 2, first = cart ? this.at : t.at, from = this.on(x, y, [0, 0, z], [0, 0, 1]);
        if (!from) return;
        let moved = false, last = [e.clientX, e.clientY];
        trackDrag((m) => {
            last = [m.clientX, m.clientY];
            if (!moved && Math.hypot(last[0] - e.clientX, last[1] - e.clientY) < 4) return;
            const to = this.on(...localPoint(this.canvas, m), [0, 0, z], [0, 0, 1]);
            if (!to) return;
            const at = [first[0] + to[0] - from[0], first[1] + to[1] - from[1]], stops = cart ? this.hooks.cart(at) : this.hooks.shift(what, at);
            if (!stops) moved = true;
            this.hooks.note(stops || '');
        }, () => { if (!moved && !cart && Math.hypot(last[0] - e.clientX, last[1] - e.clientY) < 4) this.hooks.clicked(what, e); if (moved) this.hooks.settle(cart ? 'the cart was set down elsewhere' : `${t.name} was moved`); });
    }

    /** What is seen, as ImageData. */
    picture({ width = 1280, height = 800, settle = 12 } = {}) { let image = null; this.scene.setCamera({ ...Camera.orbitViewOpts(this.vp.cam, this.canvas), aspect: width / height }); for (let i = 0; i < Math.max(1, settle); i++) image = this.scene.captureFrame(width, height); return image; }
    /** The page's pixel of a place in the robot's world, for the tests. */
    pixel(p) { const s = this.vp.toScreen(toScene(p)), r = this.canvas.getBoundingClientRect(); return [r.left + s.x, r.top + s.y]; }
}
