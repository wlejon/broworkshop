// lib/strength/picture.js — a solid as it bends, coloured by its stress, and the sheet
// that a study gives.
//
//   paint(ctx, { positions, indices, move }, { x, y, width, height, magnify, right, front, up, turn, tilt, values, colour });

import { along, cross, dot, minus, unit } from './features.js';

/** From pale through orange to dark red: 0 to 1. */
export function heatColour(v) {
    const P = [[226, 232, 240], [253, 224, 140], [244, 140, 55], [190, 30, 35], [90, 0, 30]], q = Math.max(0, Math.min(1, v)) * 4, k = Math.min(3, Math.floor(q)), c = P[k].map((a, i) => Math.round(a + (P[k + 1][i] - a) * (q - k)));
    return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/** Looked at from `turn` radians to the right of its front and `tilt` above it. */
function view(right, front, up, turn, tilt) {
    const flat = along(front.map((v) => v * Math.cos(turn)), right, Math.sin(turn)), eye = along(flat.map((v) => v * Math.cos(tilt)), up, Math.sin(tilt)), across = along(right.map((v) => v * Math.cos(turn)), front, -Math.sin(turn));
    return { eye, across, over: cross(eye, across) };
}
const corner = (P, i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];

/** For each triangle that has one, the sides at which the surface turns sharply. Corners may be shared or not. */
function creases(P, T) {
    let span = 0;
    for (let i = 0; i < P.length; i++) span = Math.max(span, Math.abs(P[i] - P[i % 3]));
    const id = new Map(), at = Int32Array.from({ length: P.length / 3 }, (_, i) => { const k = corner(P, i).map((v) => Math.round(v / (1e-5 * span))).join(); if (!id.has(k)) id.set(k, id.size); return id.get(k); }), seen = new Map(), out = new Map(), normal = [];
    for (let t = 0; t < T.length / 3; t++) {
        const [a, b, c] = [0, 1, 2].map((k) => corner(P, T[3 * t + k]));
        normal.push(unit(cross(minus(b, a), minus(c, a))));
        for (let k = 0; k < 3; k++) {
            const p = T[3 * t + k], q = T[3 * t + ((k + 1) % 3)], u = at[p], v = at[q], key = u < v ? u * id.size + v : v * id.size + u, e = seen.get(key);
            if (!e) { seen.set(key, { t, p, q }); continue; }
            if (dot(normal[t], normal[e.t]) < Math.cos((28 * Math.PI) / 180)) for (const [s, line] of [[t, [p, q]], [e.t, [e.p, e.q]]]) { if (!out.has(s)) out.set(s, []); out.get(s).push(line); }
        }
    }
    return out;
}

/**
 * Draws a surface into a box of a 2D context: { positions, indices, move } with three
 * numbers a corner, `move` how far each goes. Returns { to(point) and moved(corner) -> [x, y], eye }.
 * `colour(value)` has the mean of `values` over a triangle; `mark(triangle)` may give a
 * colour for a dot there, no nearer than 9 px to the next; `edges` draws a line where the
 * surface turns sharply.
 */
export function paint(g, { positions: X, indices: T, move }, { x = 0, y = 0, width, height, magnify = 0, right = [1, 0, 0], front = [0, 0, 1], up = [0, 1, 0], turn = 0.7, tilt = 0.45, values, colour = heatColour, mark = null, edges = false, margin = 0.04 }) {
    const n = X.length / 3, { eye, across, over } = view(right, front, up, turn, tilt), px = new Float64Array(n), py = new Float64Array(n), pz = new Float64Array(n);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    // (A mesh may have corners that its surface does not use.)
    const used = new Uint8Array(n);
    for (const i of T) used[i] = 1;
    for (let i = 0; i < n; i++) if (used[i]) {
        const p = [0, 1, 2].map((k) => X[3 * i + k] + magnify * move[3 * i + k]);
        px[i] = dot(p, across); py[i] = dot(p, over); pz[i] = dot(p, eye);
        x0 = Math.min(x0, px[i]); x1 = Math.max(x1, px[i]); y0 = Math.min(y0, py[i]); y1 = Math.max(y1, py[i]);
    }
    const k = (1 - 2 * margin) * Math.min(width / (x1 - x0), height / (y1 - y0)), sx = (v) => x + width / 2 + k * (v - (x0 + x1) / 2), sy = (v) => y + height / 2 - k * (v - (y0 + y1) / 2);
    const lines = edges ? creases(X, T) : new Map(), facing = [], dots = [];
    for (let t = 0; t < T.length / 3; t++) {
        const p = T[3 * t], q = T[3 * t + 1], r = T[3 * t + 2];
        if ((px[q] - px[p]) * (py[r] - py[p]) - (py[q] - py[p]) * (px[r] - px[p]) > 0) facing.push({ p, q, r, t, z: pz[p] + pz[q] + pz[r] });
    }
    facing.sort((u, v) => u.z - v.z);
    g.lineJoin = 'round';
    for (const { p, q, r, t } of facing) {
        g.fillStyle = g.strokeStyle = colour((values[p] + values[q] + values[r]) / 3);
        g.lineWidth = 0.7;
        g.beginPath(); g.moveTo(sx(px[p]), sy(py[p])); g.lineTo(sx(px[q]), sy(py[q])); g.lineTo(sx(px[r]), sy(py[r])); g.closePath(); g.fill(); g.stroke();
        const dotted = mark && mark(t);
        if (dotted) { const c = [sx((px[p] + px[q] + px[r]) / 3), sy((py[p] + py[q] + py[r]) / 3)]; if (dots.every((d) => Math.hypot(d[0] - c[0], d[1] - c[1]) > 9)) { dots.push(c); g.fillStyle = dotted; g.beginPath(); g.arc(c[0], c[1], 2.2, 0, 2 * Math.PI); g.fill(); } }
        if (lines.has(t)) { g.strokeStyle = 'rgba(40, 45, 60, 0.8)'; g.lineWidth = 1; for (const [a, b] of lines.get(t)) { g.beginPath(); g.moveTo(sx(px[a]), sy(py[a])); g.lineTo(sx(px[b]), sy(py[b])); g.stroke(); } }
    }
    return { eye, to: (p) => [sx(dot(p, across)), sy(dot(p, over))], moved: (i) => [sx(px[i]), sy(py[i])] };
}

/** The view that shows the most of what matters: points, each with a weight. */
function choose(f, points) {
    const { positions: X, indices: T } = f.surface, n = X.length / 3, { right, front, up } = f.way;
    let best = null;
    for (const tilt of [0.42, -0.42]) for (let k = 0; k < 8; k++) {
        const turn = ((k + 0.6) * Math.PI) / 4, { eye, across, over } = view(right, front, up, turn, tilt), P = new Float64Array(3 * n);
        for (let i = 0; i < n; i++) { const p = corner(X, i); P.set([dot(p, across), dot(p, over), dot(p, eye)], 3 * i); }
        // Seen from in front and from above is the usual; other views want a reason.
        let score = (tilt > 0 ? 0.3 : 0) + 0.15 * Math.cos(turn);
        const hidden = [];
        for (const { point, weight } of points) {
            const u = dot(point, across), v = dot(point, over), z = dot(point, eye);
            let covered = false;
            for (let t = 0; t < T.length && !covered; t += 3) {
                const a = 3 * T[t], c = 3 * T[t + 1], d = 3 * T[t + 2], area = (P[c] - P[a]) * (P[d + 1] - P[a + 1]) - (P[c + 1] - P[a + 1]) * (P[d] - P[a]);
                if (!(area > 0)) continue;
                const l1 = ((u - P[a]) * (P[d + 1] - P[a + 1]) - (v - P[a + 1]) * (P[d] - P[a])) / area, l2 = ((P[c] - P[a]) * (v - P[a + 1]) - (P[c + 1] - P[a + 1]) * (u - P[a])) / area;
                if (l1 >= 0 && l2 >= 0 && l1 + l2 <= 1 && P[a + 2] + l1 * (P[c + 2] - P[a + 2]) + l2 * (P[d + 2] - P[a + 2]) > z + 0.004 * f.span) covered = true;
            }
            hidden.push(covered);
            if (!covered) score += weight;
        }
        if (!best || score > best.score) best = { score, turn, tilt, hidden };
    }
    return best;
}

function wrapped(g, text, width) {
    const out = [];
    for (const par of text.split('\n')) { let line = ''; for (const w of par.split(' ')) { const next = line ? `${line} ${w}` : w; if (line && g.measureText(next).width > width) { out.push(line); line = w; } else line = next; } out.push(line, ''); }
    return out;
}

/** The sheet of a Study: the part at the left, what was found at the right. */
export function picture(r, { width = 1400, height = 800 } = {}) {
    const canvas = new OffscreenCanvas(width, height), g = canvas.getContext('2d'), { features: f, surface: s, walls, first, buckling, material } = r, side = Math.min(440, 0.36 * width), w = width - side - 40, h = height - 110;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, width, height);
    const worst = r.spots[0], limit = material.yield || null, forces = r.loads.filter((l) => l.center), at = forces.map((l) => walls.nearest(l.center)), chosen = choose(f, [...(worst ? [{ point: worst.point, weight: 2 }] : []), ...at.map((i) => ({ point: walls.at(i), weight: 1 / forces.length }))]);
    // The scale ends at the strength, or at the greatest that is told if the part passes it or stays far below.
    const greatest = worst ? worst.stress : 1, top = limit && greatest <= limit && greatest > 0.5 * limit ? limit : greatest, magnify = r.displacement.max > 0 ? (0.05 * f.span) / r.displacement.max : 0;
    const held = (t) => r.fixes.some((x) => x.faces.includes(s.faces[t]) && (!x.where || x.where([0, 1, 2].map((k) => (s.positions[3 * s.indices[3 * t] + k] + s.positions[3 * s.indices[3 * t + 1] + k] + s.positions[3 * s.indices[3 * t + 2] + k]) / 3), s.faces[t])));
    const v = paint(g, s, { x: 20, y: 20, width: w, height: h, magnify, ...f.way, turn: chosen.turn, tilt: chosen.tilt, values: walls.asked.map((q) => q / top), edges: true, margin: 0.09, mark: (t) => (held(t) ? '#1d4ed8' : null) });
    g.font = '14px sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left';
    const label = (text, x, y, colour) => { const l = g.measureText(text).width, a = Math.max(6, Math.min(w + 20 - l, x)), c = Math.max(12, Math.min(h + 20, y)); g.fillStyle = 'rgba(255, 255, 255, 0.88)'; g.fillRect(a - 3, c - 10, l + 6, 20); g.fillStyle = colour; g.fillText(text, a, c); };
    // Loads as arrows, their heads at the surface.
    forces.forEach((l, i) => {
        const n = corner(s.normals, at[i]), base = l.kind === 'force' ? l.force : l.kind === 'pressure' ? n.map((q) => -q * Math.sign(l.pressure)) : null, p = v.moved(at[i]);
        if (!base) { g.strokeStyle = '#6d28d9'; g.lineWidth = 3; g.beginPath(); g.arc(p[0], p[1], 20, 0.4, 5.4); g.stroke(); label(l.amount, p[0] + 26, p[1], '#6d28d9'); return; }
        const o = v.to([0, 0, 0]), e = v.to(unit(base)), d = [e[0] - o[0], e[1] - o[1]], len = Math.hypot(...d), into = dot(base, n) <= 1e-9 * Math.hypot(...base);
        g.strokeStyle = g.fillStyle = '#6d28d9'; g.lineWidth = 3;
        const up = v.to(v.eye.map((q, k) => f.way.up[k] - q * dot(f.way.up, v.eye))), scale = Math.hypot(up[0] - o[0], up[1] - o[1]) / Math.sqrt(1 - dot(f.way.up, v.eye) ** 2);
        // Straight at the viewer or away: a ring with a dot.
        if (len < 0.12 * scale) { g.beginPath(); g.arc(p[0], p[1], 10, 0, 2 * Math.PI); g.stroke(); g.beginPath(); g.arc(p[0], p[1], 3, 0, 2 * Math.PI); g.fill(); label(l.amount, p[0] + 16, p[1], '#6d28d9'); return; }
        const q = d.map((c) => c / len), tip = into ? p : [p[0] + 70 * q[0], p[1] + 70 * q[1]], tail = [tip[0] - 70 * q[0], tip[1] - 70 * q[1]];
        g.beginPath(); g.moveTo(...tail); g.lineTo(tip[0] - 10 * q[0], tip[1] - 10 * q[1]); g.stroke();
        g.beginPath(); g.moveTo(...tip); g.lineTo(tip[0] - 15 * q[0] - 6 * q[1], tip[1] - 15 * q[1] + 6 * q[0]); g.lineTo(tip[0] - 15 * q[0] + 6 * q[1], tip[1] - 15 * q[1] - 6 * q[0]); g.closePath(); g.fill();
        label(l.amount, (into ? tail : tip)[0] + 10, (into ? tail : tip)[1], '#6d28d9');
    });
    // Where it gives first.
    if (first && first.how !== 'buckles') {
        const p = v.moved(worst.index), hidden = chosen.hidden[0], out = p[0] < 20 + w / 2 ? -1 : 1;
        g.strokeStyle = '#111827'; g.lineWidth = 2;
        for (let k = 0; k < (hidden ? 8 : 1); k++) { g.beginPath(); g.arc(p[0], p[1], 13, hidden ? (k * Math.PI) / 4 : 0, hidden ? ((k + 0.5) * Math.PI) / 4 : 2 * Math.PI); g.stroke(); }
        g.beginPath(); g.moveTo(p[0] + 9 * out, p[1] + 9); g.lineTo(p[0] + 34 * out, p[1] + 34); g.stroke();
        const text = `${limit ? `${first.how} first` : 'the most'}${hidden ? ' (on the far side)' : ''}: ${+first.stress.toPrecision(3)} N/mm2`;
        label(text, p[0] + 38 * out - (out < 0 ? g.measureText(text).width : 0), p[1] + 40, '#111827');
    }
    // The scale, in the material's own terms.
    const x0 = 40, y0 = height - 52, long = Math.min(420, w - 60);
    for (let k = 0; k < long; k++) { g.fillStyle = heatColour(k / long); g.fillRect(x0 + k, y0, 1.5, 14); }
    g.fillStyle = '#111827'; g.textAlign = 'center';
    for (const q of [0, 0.25, 0.5, 0.75, 1]) { g.fillRect(x0 + q * long - 0.5, y0 + 14, 1, 5); g.fillText(`${+(q * top).toPrecision(3)}`, x0 + q * long, y0 + 29); }
    if (limit && top >= limit) { const x = x0 + (long * limit) / top; g.fillRect(x - 1, y0 - 6, 2, 20); g.textAlign = top > 1.15 * limit ? 'center' : 'right'; g.fillText(material.brittle ? 'breaks' : 'yields', x, y0 - 14); }
    g.textAlign = 'left';
    g.fillText('N/mm2', x0 + long + 24, y0 + 29);
    g.fillStyle = '#1d4ed8'; g.beginPath(); g.arc(x0 + long + 90, y0 + 7, 3, 0, 2 * Math.PI); g.fill(); g.fillText('held', x0 + long + 98, y0 + 7);
    g.fillStyle = '#4b5563'; g.fillText(`bent ${+magnify.toPrecision(2)} times as far as it does`, x0 + long + 142, y0 + 7);
    // What was found.
    const left = width - side - 4, least = Math.min(r.safety === null ? Infinity : r.safety, buckling === null ? Infinity : buckling);
    if (Number.isFinite(least)) {
        const said = least >= 100 ? '100+' : String(+least.toPrecision(2));
        g.fillStyle = r.ok ? '#166534' : '#b91c1c'; g.font = 'bold 40px sans-serif'; g.textBaseline = 'alphabetic';
        g.fillText(said, left, 58);
        const after = g.measureText(said).width;
        g.font = '15px sans-serif'; g.fillText(`times this load until it ${first.how}; ${r.target} wanted`, left + after + 10, 58);
    }
    g.textBaseline = 'alphabetic';
    let size = 15, lines;
    do { g.font = `${size}px sans-serif`; lines = wrapped(g, r.text, side - 16); size--; } while (size > 8 && lines.length * (size + 6) > height - 100);
    g.fillStyle = '#111827';
    lines.forEach((l, i) => g.fillText(l, left, 92 + i * (size + 6)));
    return canvas;
}
