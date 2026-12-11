// dials.js — clock faces, drawn as their painters did, and hands.
import { plate, ring } from "/lib/nature/made.js";

const ROMAN = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];

/** A picture `size` px square (or w x h), drawn by paint(g, size), as a mesh node takes it. */
export function picture(size, paint, high = size) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = high;
    const g = canvas.getContext('2d');
    paint(g, size, high);
    const { data } = g.getImageData(0, 0, size, high);
    return { width: size, height: high, data: new Uint8Array(data.buffer.slice(0)) };
}

/** A disc facing +z, `r` in radius, swelling by `dome` in its middle, with the picture over it; a square with corners if `square`. */
export function disc(r, { dome = 0, square = false, sides = 64, rings = dome ? 6 : 1, hole = 0 } = {}) {
    const p = [], n = [], uv = [], i = [];
    for (let k = 0; k <= rings; k++) for (let j = 0; j <= sides; j++) {
        const t = j / sides * 2 * Math.PI, f = hole + (1 - hole) * k / rings, c = Math.cos(t), s = Math.sin(t), out = square ? 1 / Math.max(Math.abs(c), Math.abs(s)) : 1, x = f * c * out, y = f * s * out;
        p.push(r * x, r * y, dome * (1 - f * f));
        const l = Math.hypot(2 * dome * f / r, 1);
        n.push(2 * dome * f / r * c / l, 2 * dome * f / r * s / l, 1 / l);
        uv.push(0.5 + 0.5 * x, 0.5 - 0.5 * y);
        if (k && j < sides) { const a = (k - 1) * (sides + 1) + j, b = a + sides + 1; i.push(a, b, a + 1, a + 1, b, b + 1); }
    }
    return new Mesh({ positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array(uv), indices: new Uint32Array(i) });
}

/** A little of everything a face gathers in a hundred years. */
function age(g, S, rnd, much) {
    for (let k = 0; k < 90 * much; k++) {
        const x = S * rnd(), y = S * rnd(), r = S * (0.02 + 0.1 * rnd()), f = g.createRadialGradient(x, y, 0, x, y, r);
        f.addColorStop(0, `rgba(96, 66, 30, ${0.035 * rnd()})`);
        f.addColorStop(1, 'rgba(96, 66, 30, 0)');
        g.fillStyle = f;
        g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
}
/** Hair cracks in enamel. */
function cracks(g, S, rnd, n) {
    g.strokeStyle = 'rgba(70, 55, 40, 0.35)';
    g.lineWidth = S / 1400;
    for (let k = 0; k < n; k++) {
        let x = S * (0.3 + 0.4 * rnd()), y = S * (0.3 + 0.4 * rnd()), a = 6.28 * rnd();
        g.beginPath();
        g.moveTo(x, y);
        for (let j = 0; j < 26; j++) { a += 0.5 * (rnd() - 0.5); x += S * 0.02 * Math.cos(a); y += S * 0.02 * Math.sin(a); g.lineTo(x, y); }
        g.stroke();
    }
}

/**
 * A round face of S px: `ground` its colour, `ink`, the hours `roman` or not
 * at `at` (of the radius) and `big`, the minutes' ring at `track`, `name` and
 * `town` of who made it, `seconds` a small ring of its own [x, y, r], `blank`
 * the share from the middle that is left out.
 */
export function face({ S = 1024, ground = '#ece5d2', ink = '#15120e', roman = true, at = 0.73, big = 0.2, track = 0.92, name, town, seconds, rnd = Math.random, old = 1, crazed = 0, rail = true, font = 'Georgia, "Times New Roman", serif', upright = !roman }) {
    return picture(S, (g) => {
        const C = S / 2, R = S / 2;
        g.fillStyle = ground;
        g.fillRect(0, 0, S, S);
        age(g, S, rnd, old);
        const ringAt = (x, y, r, w) => { g.lineWidth = w; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.stroke(); };
        g.strokeStyle = g.fillStyle = ink;
        const bar = (a, r0, r1, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(C + r0 * Math.sin(a), C - r0 * Math.cos(a)); g.lineTo(C + r1 * Math.sin(a), C - r1 * Math.cos(a)); g.stroke(); };
        const t0 = (track - 0.028) * R, t1 = track * R;
        if (rail) { ringAt(C, C, t0, S / 700); ringAt(C, C, t1, S / 700); }
        for (let m = 0; m < 60; m++) bar(m * Math.PI / 30, m % 5 ? t0 : t0 - 0.012 * R, t1, S / (m % 5 ? 700 : 190));
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        for (let h = 0; h < 12; h++) {
            const a = h * Math.PI / 6, says = roman ? ROMAN[h] : String(h || 12);
            g.save();
            g.translate(C + at * R * Math.sin(a), C - at * R * Math.cos(a));
            if (!upright) g.rotate(a);
            g.font = `${roman ? 'bold ' : ''}${Math.round(big * R)}px ${font}`;
            // (Painters' figures are tall and narrow.)
            g.scale(roman ? 0.78 : 0.92, 1.12);
            g.fillText(says, 0, 0);
            g.restore();
        }
        if (name) { g.font = `italic ${Math.round(0.083 * R)}px ${font}`; g.fillText(name, C, C - 0.33 * R); }
        if (town) { g.font = `${Math.round(0.052 * R)}px ${font}`; g.fillText(town.toUpperCase().split('').join(' '), C, C - 0.235 * R); }
        if (seconds) {
            const [x, y, r] = [C + seconds[0] * R, C - seconds[1] * R, seconds[2] * R];
            ringAt(x, y, r, S / 800); ringAt(x, y, r * 0.88, S / 900);
            for (let m = 0; m < 60; m++) { const a = m * Math.PI / 30; g.lineWidth = S / (m % 5 ? 1100 : 500); g.beginPath(); g.moveTo(x + r * 0.88 * Math.sin(a), y - r * 0.88 * Math.cos(a)); g.lineTo(x + r * Math.sin(a), y - r * Math.cos(a)); g.stroke(); }
            g.font = `${Math.round(r * 0.26)}px ${font}`;
            for (const [k, says] of [[0, '60'], [1, '15'], [2, '30'], [3, '45']]) g.fillText(says, x + 0.68 * r * Math.sin(k * Math.PI / 2), y - 0.68 * r * Math.cos(k * Math.PI / 2));
        }
        if (crazed) cracks(g, S, rnd, crazed);
    });
}

/** Hands `long` from their arbor to the tip, pointing up y, cut from sheet: [outline, ...holes] of plate(). */
export const HANDS = {
    /** Breguet's: a fine taper with an open moon. */
    moon(long, hour) {
        const w = long * (hour ? 0.03 : 0.018), r = long * (hour ? 0.085 : 0.056), c = long * (hour ? 0.68 : 0.74), o = long * 0.05;
        return [plate([[...ring(o, 20, [0, 0], -Math.PI / 2 - 2.6, -Math.PI / 2 + 2.6).map(([x, y]) => [x, y]), [w, c - r * 0.96], ...ring(r, 22, [0, c], -Math.PI / 2 + 0.25, Math.PI / 2 - 0.12), [w * 0.3, long], [-w * 0.3, long], ...ring(r, 22, [0, c], Math.PI / 2 + 0.12, 1.5 * Math.PI - 0.25), [-w, c - r * 0.96]], ring(r * 0.62, 20, [r * 0.12, c])], 0.0006, { ease: 0.0001 })];
    },
    /** A spade. */
    spade(long, hour) {
        const w = long * (hour ? 0.034 : 0.02), o = long * 0.06;
        const side = (s) => (hour ? [[w, long * 0.5], [w * 1.2, long * 0.6], [long * 0.1, long * 0.68], [long * 0.115, long * 0.755], [long * 0.07, long * 0.83], [w * 0.8, long * 0.9], [w * 0.2, long]] : [[w * 1.1, long * 0.6], [w * 1.9, long * 0.78], [w * 0.9, long * 0.9], [w * 0.2, long]]).map(([x, y]) => [s * x, y]);
        return [plate([[...ring(o, 20, [0, 0], -Math.PI / 2 - 2.5, -Math.PI / 2 + 2.5), ...side(1), ...side(-1).reverse()]], 0.0007, { ease: 0.0001 })];
    },
    /** A plain baton with its tail. */
    baton(long, hour) {
        const w = long * (hour ? 0.045 : 0.026), o = long * 0.07, t = long * 0.22;
        return [plate([[[-w * 0.7, -t], [w * 0.7, -t], [w * 0.5, -o * 0.8], ...ring(o, 10, [0, 0], -1.1, 1.1), [w, o], [w * 0.25, long], [-w * 0.25, long], [-w, o], ...ring(o, 10, [0, 0], Math.PI - 1.1, Math.PI + 1.1), [-w * 0.5, -o * 0.8]]], 0.0008, { ease: 0.0001 })];
    },
    /** A needle, for seconds. */
    needle(long) {
        const o = long * 0.09;
        return [plate([[[-long * 0.028, -long * 0.3], [long * 0.028, -long * 0.3], ...ring(o, 10, [0, 0], -1.3, 1.3), [long * 0.008, long], [-long * 0.008, long], ...ring(o, 10, [0, 0], Math.PI - 1.3, Math.PI + 1.3)]], 0.0004, { ease: 0.00008 })];
    },
};
