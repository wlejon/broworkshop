// apps/circuit/boardview.js: the board as it was made, from above or below on a canvas, and in the round beside it.

import { Picture, stage } from '/lib/circuit/index.js';
import { trackDrag } from '/lib/kit/dom.js';
import { fitCanvas } from '/lib/kit/gauges.js';
import { localPoint } from '/lib/kit/viewport3d.js';

const pictureOf = (p) => new Picture(p.width, p.height, p.shapes, { paper: p.paper, title: p.title });

export class BoardView {
    /** `flat` is a canvas, `box` the element that a canvas for the scene is put into, `note` gets a few words. */
    constructor(flat, box, note) {
        this.flat = flat; this.box = box; this.board = null; this.below = false; this.look = { turn: -60, up: 40, near: 1 };
        box.addEventListener('mousedown', (e) => {
            if (!this.board) return;
            const { turn, up } = this.look, from = [e.clientX, e.clientY];
            trackDrag((m) => { this.look.turn = turn - (m.clientX - from[0]) * 0.4; this.look.up = Math.max(-89, Math.min(89, up + (m.clientY - from[1]) * 0.4)); this.aim(); });
        });
        box.addEventListener('wheel', (e) => { e.preventDefault(); this.look.near = Math.max(0.25, Math.min(2.5, this.look.near * Math.exp(e.deltaY * 0.0012))); this.aim(); }, { passive: false });
        flat.addEventListener('mousemove', (e) => {
            if (!this.board || !this.placed) return;
            const [x, y] = localPoint(flat, e), { k, left, top } = this.placed, [w, h] = this.board.size, u = ((x - left) / k - 6) / 12, v = h - ((y - top) / k - 6) / 12, at = [this.below ? w - u : u, v];
            note(at[0] >= 0 && at[1] >= 0 && at[0] <= w && at[1] <= h ? `${at[0].toFixed(1)}, ${at[1].toFixed(1)} mm` : '');
        });
    }
    /** Shows a board, or nothing. */
    show(board) {
        if (this.board !== board) {
            this.board = board;
            if (this.canvas) this.canvas.remove();
            this.canvas = this.camera = null;
            // A canvas for each board, so that nothing of the one before is left in the scene.
            if (board) { this.canvas = document.createElement('canvas'); this.canvas.setAttribute('aria-label', 'The board in the round: drag to turn it'); this.box.appendChild(this.canvas); this.size(); this.scene = this.canvas.getContext('scene'); this.stood = stage(this.scene, board, { from: [this.look.turn, this.look.up] }); this.camera = this.stood.camera; }
        }
        if (board) { this.size(); this.aim(); }
        this.draw();
    }
    size() { const w = Math.max(2, this.box.clientWidth), h = Math.max(2, this.box.clientHeight); if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; } }
    aim() {
        if (!this.camera) return;
        const { target, fov, far } = this.camera, [w, h] = this.board.size, { turn, up, near } = this.look, [a, b] = [turn, up].map((v) => v * Math.PI / 180), away = near * Math.hypot(w, h) * 0.62 / Math.tan(fov * Math.PI / 360) * Math.max(1, 1.2 * this.box.clientHeight / Math.max(1, this.box.clientWidth));
        this.scene.setCamera({ ...this.camera, position: [target[0] + away * Math.cos(b) * Math.cos(a), target[1] + away * Math.cos(b) * Math.sin(a), target[2] + away * Math.sin(b)], far: Math.max(far, 10 * away), aspect: this.box.clientWidth / Math.max(1, this.box.clientHeight) });
    }
    draw() {
        if (!this.flat.clientWidth) return;
        const { ctx: c, w, h } = fitCanvas(this.flat);
        c.fillStyle = '#0c0e12'; c.fillRect(0, 0, w, h);
        this.placed = null;
        if (!this.board) return;
        const p = pictureOf(this.below ? this.board.bottom : this.board.top), k = Math.min((w - 24) / p.width, (h - 24) / p.height), left = (w - p.width * k) / 2, top = (h - p.height * k) / 2;
        p.paper = '';
        this.placed = { k, left, top };
        c.save(); c.translate(left, top); c.scale(k, k); p.paint(c); c.restore();
    }
    turnOver(below = !this.below) { this.below = below; this.draw(); }
}
export { pictureOf };
