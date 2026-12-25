// pads.js — a colour wheel and a curve to take hold of.

import { h, trackDrag } from '/lib/kit/dom.js';
import { curve } from '/lib/film/index.js';

const ANGLES = [90, 210, 330].map((a) => a * Math.PI / 180);

/**
 * A wheel for three numbers about `middle`: the way from its centre is the colour, the
 * bar beside it all three at once. `set(list, live)`; twice on it puts it back.
 */
export function wheel({ value, middle, reach, set }) {
    const S = 64, R = 24, c = h('canvas', { width: S + 10, height: S }), ctx = c.getContext('2d');
    const read = () => { const v = value(); return Array.isArray(v) ? v : [v, v, v].map((x) => (typeof x === 'number' ? x : middle)); };
    // Three numbers as a point and a height, and back.
    const split = (v) => { const m = (v[0] + v[1] + v[2]) / 3, d = v.map((x) => (x - m) / reach); return [d.reduce((s, x, i) => s + x * Math.cos(ANGLES[i]), 0) * 2 / 3, -d.reduce((s, x, i) => s + x * Math.sin(ANGLES[i]), 0) * 2 / 3, (m - middle) / reach]; };
    const join = (x, y, up) => ANGLES.map((a) => +(middle + reach * (x * Math.cos(a) - y * Math.sin(a) + up)).toFixed(4));
    const draw = (v = read()) => {
        const [x, y, up] = split(v);
        ctx.clearRect(0, 0, S + 10, S);
        for (let i = 0; i < 36; i++) {
            ctx.beginPath();
            ctx.arc(S / 2, S / 2, R + 3, i * Math.PI / 18, (i + 1.2) * Math.PI / 18);
            // Red is up, as the angles above have it.
            ctx.strokeStyle = `hsl(${(((-i * 10 - 90) % 360) + 360) % 360}, 70%, 55%)`;
            ctx.lineWidth = 3;
            ctx.stroke();
        }
        ctx.fillStyle = '#e4e7ee';
        ctx.beginPath();
        ctx.arc(S / 2 + x * R, S / 2 + y * R, 4, 0, 2 * Math.PI);
        ctx.fill();
        ctx.fillStyle = '#30343e';
        ctx.fillRect(S + 3, 4, 4, S - 8);
        ctx.fillStyle = '#e4e7ee';
        ctx.fillRect(S + 1, S / 2 - up * (S / 2 - 4) - 1.5, 8, 3);
    };
    c.addEventListener('mousedown', (e) => {
        const at = c.getBoundingClientRect(), bar = e.clientX - at.left > S - 2, from = split(read()), x0 = e.clientX, y0 = e.clientY;
        let v = null;
        e.preventDefault();
        trackDrag((m) => {
            let [x, y, up] = from;
            if (bar) up = Math.max(-1, Math.min(1, up - (m.clientY - y0) / (S / 2)));
            else {
                x += (m.clientX - x0) / R / 2;
                y += (m.clientY - y0) / R / 2;
                const far = Math.hypot(x, y);
                if (far > 1) { x /= far; y /= far; }
            }
            v = join(x, y, up);
            draw(v);
            set(v, true);
        }, () => { if (v) set(v, false); });
    });
    c.addEventListener('dblclick', () => { set([middle, middle, middle], false); draw(); });
    draw();
    return c;
}

/** A curve through points, 0..1 both ways: press to add one, drag it, drag it off to take it away. `others`: curves to show faintly behind, [{ points, colour }]. */
export function curvePad({ points, set, colour = '#e4e7ee', others = [] }) {
    const W = 242, H = 110, c = h('canvas', { width: W, height: H, 'aria-label': 'Curve' }), ctx = c.getContext('2d'), read = () => (points() || [[0, 0], [1, 1]]).map((p) => [...p]);
    const line = (p, stroke, width) => {
        const f = curve(p);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = width;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 2) ctx.lineTo(x, H - f(x / W) * H);
        ctx.stroke();
    };
    const draw = (p = read()) => {
        ctx.fillStyle = '#121317';
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = '#30343e';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (const k of [0.25, 0.5, 0.75]) { ctx.moveTo(k * W, 0); ctx.lineTo(k * W, H); ctx.moveTo(0, k * H); ctx.lineTo(W, k * H); }
        ctx.stroke();
        ctx.globalAlpha = 0.45;
        for (const o of others) line(o.points, o.colour, 1);
        ctx.globalAlpha = 1;
        line(p, colour, 1.5);
        ctx.fillStyle = '#6fb7ff';
        for (const [x, y] of p) ctx.fillRect(x * W - 3, H - y * H - 3, 6, 6);
    };
    c.addEventListener('mousedown', (e) => {
        const at = c.getBoundingClientRect(), place = (m) => [(m.clientX - at.left) / W, 1 - (m.clientY - at.top) / H], all = read(), [x, y] = place(e);
        let i = all.findIndex((p) => Math.hypot((p[0] - x) * W, (p[1] - y) * H) < 9), now = all;
        e.preventDefault();
        if (i < 0) { all.push([x, y]); all.sort((a, b) => a[0] - b[0]); i = all.findIndex((p) => p[0] === x && p[1] === y); }
        const ends = i === 0 || i === all.length - 1, lo = i ? all[i - 1][0] + 0.02 : 0, hi = i < all.length - 1 ? all[i + 1][0] - 0.02 : 1;
        const go = (m) => {
            const [px, py] = place(m), off = !ends && (py < -0.25 || py > 1.25);
            now = off ? all.filter((_, k) => k !== i) : all.map((p, k) => (k === i ? [+Math.max(lo, Math.min(hi, px)).toFixed(4), +Math.max(0, Math.min(1, py)).toFixed(4)] : p));
            draw(now);
            set(now, true);
        };
        trackDrag(go, () => { if (now !== all || all.length !== read().length) set(now, false); });
    });
    c.addEventListener('dblclick', () => { set([[0, 0], [1, 1]], false); draw(); });
    draw();
    return c;
}
