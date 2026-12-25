// viewer.js — the picture, and moving what is chosen in it by hand: drag it, drag a
// corner to size it, a bar at an edge to crop it, the knob over it to turn it. Near the middle
// it holds on.

import { trackDrag } from '/lib/kit/dom.js';
import { cropClip, evaluate, findClip, fitted, layoutText, setAt } from '/lib/film/index.js';

const MARGIN = 14, KNOB = 22;
// The bars that crop, left, top, right and bottom: which way each is from the middle.
const BARS = [[-1, 0], [0, -1], [1, 0], [0, 1]];

export class Viewer {
    constructor(app, host, picture, handles) {
        this.app = app;
        this.host = host;
        this.picture = picture;
        this.handles = handles;
        this.ctx = handles.getContext('2d');
        handles.addEventListener('mousedown', (e) => this.press(e));
        handles.addEventListener('mousemove', (e) => { if (!this.dragging) handles.style.cursor = { move: 'move', size: 'nwse-resize', turn: 'grab', crop0: 'ew-resize', crop1: 'ns-resize', crop2: 'ew-resize', crop3: 'ns-resize' }[this.hit(e)] || 'default'; });
    }

    layout() {
        const { film } = this.app, W = this.host.clientWidth, H = this.host.clientHeight, k = Math.min((W - 2 * MARGIN) / film.width, (H - 2 * MARGIN) / film.height);
        const w = Math.max(16, Math.round(film.width * k)), h = Math.max(9, Math.round(film.height * k)), dpr = window.devicePixelRatio || 1;
        this.shape = film.width / film.height;
        this.at = { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h };
        Object.assign(this.picture.style, { left: this.at.x + 'px', top: this.at.y + 'px', width: w + 'px', height: h + 'px' });
        // As many pixels as are seen, and no more than the film has.
        this.app.stage.resize(Math.min(film.width, Math.round(w * dpr)));
        this.handles.width = Math.round(W * dpr);
        this.handles.height = Math.round(H * dpr);
        this.handles.style.width = W + 'px';
        this.handles.style.height = H + 'px';
        this.dpr = dpr;
        this.draw();
    }

    /** What can be moved by hand: the one chosen clip, when it is seen now: { clip, layer, x, y, w, h, turn } in the page's pixels. */
    subject() {
        const { app, at } = this, id = app.selection.size === 1 ? [...app.selection][0] : null, found = id && at && findClip(app.film, id);
        if (!found || found.track.kind !== 'picture' || app.player.playing) return null;
        const all = evaluate(app.film, app.player.frame).layers.flatMap((l) => (l.mix ? [l.a, l.b] : [l])), l = all.find((x) => x && x.clip === id);
        if (!l) return null;
        let w, h;
        if (l.kind === 'text') { const t = layoutText(l.text, l.style, at.w, at.h); w = Math.max(20, t.width); h = t.height; }
        else if (l.kind === 'colour') { w = at.w * (l.width === undefined ? 1 : l.width); h = at.h * (l.height === undefined ? 1 : l.height); }
        else {
            const m = app.film.media[l.media], [cl, ct, cr, cb] = l.crop || [0, 0, 0, 0], mw = m.width || 1280, mh = m.height || 720;
            ({ w, h } = fitted(l.fit, mw * (1 - cl - cr), mh * (1 - ct - cb), at.w, at.h, at.w / app.film.width));
        }
        return { id, layer: l, x: at.x + at.w * (0.5 + l.x), y: at.y + at.h * (0.5 + l.y), w: w * l.scale, h: h * l.scale, turn: l.rotate * Math.PI / 180 };
    }

    // A point of the page as it is from the subject's middle, unturned.
    local(s, e) {
        const at = this.handles.getBoundingClientRect(), x = e.clientX - at.left - s.x, y = e.clientY - at.top - s.y, c = Math.cos(-s.turn), n = Math.sin(-s.turn);
        return [x * c - y * n, x * n + y * c];
    }

    // A picture large enough for its bars not to be all there is to take hold of.
    crops(s) { return s.layer.media !== undefined && s.w > 60 && s.h > 60; }

    hit(e, s = this.subject()) {
        if (!s) return null;
        const [x, y] = this.local(s, e), corner = Math.abs(Math.abs(x) - s.w / 2) < 9 && Math.abs(Math.abs(y) - s.h / 2) < 9;
        if (Math.hypot(x, y + s.h / 2 + KNOB) < 9) return 'turn';
        const bar = corner || !this.crops(s) ? -1 : BARS.findIndex(([i, j]) => Math.abs(x - i * s.w / 2) < (i ? 6 : 14) && Math.abs(y - j * s.h / 2) < (j ? 6 : 14));
        if (bar >= 0) return 'crop' + bar;
        return corner ? 'size' : Math.abs(x) <= s.w / 2 && Math.abs(y) <= s.h / 2 ? 'move' : null;
    }

    press(e) {
        const { app } = this, s = this.subject(), what = this.hit(e, s);
        if (e.button !== 0) return;
        if (!what) { this.choose(e); return; }
        e.preventDefault();
        const { film } = app, { clip } = findClip(film, s.id), local = app.player.frame - clip.at, x0 = e.clientX, y0 = e.clientY, r0 = Math.hypot(...this.local(s, e)), { layer: l, id } = s;
        const set = (f, path, v) => setAt(f, id, path, v, { local });
        let last = film, moved = false;
        this.dragging = true;
        trackDrag((m) => {
            if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 3) return;
            moved = true;
            this.guides = [];
            if (what === 'move') {
                let x = l.x + (m.clientX - x0) / this.at.w, y = l.y + (m.clientY - y0) / this.at.h;
                if (m.shiftKey) { if (Math.abs(x - l.x) * this.at.w > Math.abs(y - l.y) * this.at.h) y = l.y; else x = l.x; }
                if (Math.abs(x) * this.at.w < 6) { x = 0; this.guides.push('x'); }
                if (Math.abs(y) * this.at.h < 6) { y = 0; this.guides.push('y'); }
                last = set(set(film, 'x', round(x)), 'y', round(y));
            } else if (what === 'size') last = set(film, 'scale', Math.max(0.01, round(l.scale * Math.hypot(...this.local(s, m)) / r0)));
            else if (what.startsWith('crop')) {
                const side = Number(what[4]), old = l.crop || [0, 0, 0, 0], axis = side % 2, [i, j] = BARS[side];
                // How far in the bar has come, as a part of the whole picture's width or height.
                const whole = (axis ? s.h : s.w) / Math.max(0.001, 1 - old[axis] - old[axis + 2]), by = -(this.local(s, m)[axis] - this.local(s, e)[axis]) * (i + j) / whole;
                last = cropClip(film, id, local, old.map((v, k) => (k === side ? Math.max(0, Math.min(0.98 - old[(side + 2) % 4], v + by)) : v)));
            } else {
                const at = this.handles.getBoundingClientRect();
                let a = Math.atan2(m.clientY - at.top - s.y, m.clientX - at.left - s.x) * 180 / Math.PI + 90;
                if (a > 180) a -= 360;
                const to = Math.round(a / 45) * 45;
                last = set(film, 'rotate', m.shiftKey || Math.abs(a - to) < 2 ? to : Math.round(a * 10) / 10);
            }
            app.preview(last);
        }, () => {
            this.dragging = false;
            this.guides = [];
            if (moved) app.edit(last); else this.choose(e);
        });
    }

    // The topmost clip under the pointer, or with none, nothing.
    choose(e) {
        const { app } = this, before = [...app.selection], layers = evaluate(app.film, app.player.frame).layers.flatMap((l) => (l.mix ? [l.a, l.b] : [l])).filter(Boolean).reverse();
        for (const l of layers) {
            app.selection = new Set([l.clip]);
            const on = this.hit(e);
            if (on && on !== 'turn') { app.redraw(); return; }
        }
        app.selection = new Set(before);
        app.select([]);
    }

    draw() {
        const { ctx, app } = this;
        if (!this.at) return;
        if (Math.abs(this.shape - app.film.width / app.film.height) > 1e-6) { this.layout(); app.player.draw(); return; }
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.clearRect(0, 0, this.handles.width, this.handles.height);
        const s = this.subject();
        ctx.strokeStyle = '#ffcf5c';
        ctx.lineWidth = 1;
        for (const g of this.guides || []) {
            ctx.beginPath();
            if (g === 'x') { ctx.moveTo(this.at.x + this.at.w / 2, this.at.y); ctx.lineTo(this.at.x + this.at.w / 2, this.at.y + this.at.h); } else { ctx.moveTo(this.at.x, this.at.y + this.at.h / 2); ctx.lineTo(this.at.x + this.at.w, this.at.y + this.at.h / 2); }
            ctx.stroke();
        }
        if (!s) return;
        ctx.translate(s.x, s.y);
        ctx.rotate(s.turn);
        ctx.strokeStyle = '#6fb7ff';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-s.w / 2, -s.h / 2, s.w, s.h);
        ctx.beginPath();
        ctx.moveTo(0, -s.h / 2);
        ctx.lineTo(0, -s.h / 2 - KNOB);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) ctx.fillRect(x * s.w / 2 - 4, y * s.h / 2 - 4, 8, 8);
        if (this.crops(s)) for (const [i, j] of BARS) ctx.fillRect(i * s.w / 2 - (i ? 2 : 11), j * s.h / 2 - (j ? 2 : 11), i ? 4 : 22, j ? 4 : 22);
        ctx.beginPath();
        ctx.arc(0, -s.h / 2 - KNOB, 5, 0, 2 * Math.PI);
        ctx.fill();
    }
}

const round = (x) => Math.round(x * 10000) / 10000;
