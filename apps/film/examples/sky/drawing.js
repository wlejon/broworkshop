// drawing.js — the drawing of "Why the sky is blue": the round earth with its air, the sun, and what becomes of its light; and with
// `zoom`, two waves in the air among molecules. All by its numbers, 0 to 1:
//
//   sun, split      it shines; its light is seen as its colours
//   zoom            into the air: then red, blue (the waves), air (molecules), scatter (what a wave does at one)
//   through         red goes straight on
//   bounce, fill    blue goes about in the air; the sky takes its colour
//   low, dusk       the sun goes down, and what is left of its light colours the sky
//
// The earth and its air go on past its sides and its foot, to the edges of the film.

import { chance, fill, handLine, ink, waver } from '/lib/draw/line.js';
import { BLUE, COLOURS, RED, left, scattered } from './light.js';
import { mix } from './mix.js';

export const SIZE = [1720, 700];
export const EARTH = { x: 1080, y: 2200, r: 1580 }, AIR = 210, EYE = [1103, 548];
const INK = '#232a36', TAU = Math.PI * 2, clamp = (u) => Math.max(0, Math.min(1, u)), smooth = (u) => { u = clamp(u); return u * u * (3 - 2 * u); }, lerp = (a, b, u) => a + (b - a) * u;

/** Where the sun is: high, or by a curve down to the edge of the earth. */
export const sunAt = (low) => { const a = low * Math.PI / 2; return [EYE[0] - lerp(400, 995, Math.sin(a)), lerp(110, 612, 1 - Math.cos(a))]; };
export const heightAt = (x, y) => Math.hypot(x - EARTH.x, y - EARTH.y) - EARTH.r;
const above = (x, h) => EARTH.y - Math.sqrt((EARTH.r + h) ** 2 - (x - EARTH.x) ** 2), arc = (h) => Array.from({ length: 41 }, (_, i) => { const x = -110 + i * 1940 / 40; return [x, above(x, h)]; });
const GROUND = arc(0), TOP = arc(AIR), ring = (x, y, r, n = 36) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(i / n * TAU), y + r * Math.sin(i / n * TAU)]);

/** The part of the sun's way to the eye at which the air begins, 0 to 1. */
export function entry([x, y]) {
    let a = 0, b = 1;
    if (heightAt(x, y) < AIR) return 0;
    for (let i = 0; i < 20; i++) { const m = (a + b) / 2; if (heightAt(lerp(x, EYE[0], m), lerp(y, EYE[1], m)) > AIR) a = m; else b = m; }
    return b;
}

function area(ctx, points, paint) {
    ctx.fillStyle = paint;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
}

// ── From outside ────────────────────────────────────────────────────────────

function outside(ctx, t, v) {
    const sun = sunAt(v.low), [sx, sy] = sun, blue = smooth(v.fill), dusk = smooth(v.dusk);
    // The air: hardly to be seen, then blue; at evening warm on the sun's side.
    const g = ctx.createLinearGradient(100, 0, 1820, 0), pale = '#e2eaee';
    g.addColorStop(0, mix(mix(pale, '#5fa8ee', blue), '#ee6636', dusk));
    g.addColorStop(0.5, mix(mix(pale, '#74b6f2', blue), '#f6a25e', dusk));
    g.addColorStop(1, mix(mix(pale, '#5fa8ee', blue), '#8f86b8', dusk));
    area(ctx, [...TOP, ...[...GROUND].reverse()], g);
    if (v.sun > 0.01) beams(ctx, t, v, sun);
    if (v.bounce > 0.01) wander(ctx, t, v, sun);

    // The sun, over its beams.
    const r = 62 * smooth(v.sun);
    if (r > 2) {
        for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + t * 0.08, q = r + 16, l = r + 34 + 6 * waver(t * 1.3 + i, 3); ink(ctx, [[sx + q * Math.cos(a), sy + q * Math.sin(a)], [sx + l * Math.cos(a), sy + l * Math.sin(a)]], { width: 6, color: mix('#f2b51f', '#e4552b', dusk), seed: i, wander: 0.5 }); }
        const disc = ring(sx, sy, r);
        fill(ctx, disc, mix('#ffd34e', '#f0603a', dusk), { seed: 2, loose: 2 });
        handLine(ctx, disc, { closed: true, width: 4.5, color: INK, seed: 7, wander: 1.2 });
    }
    area(ctx, [...GROUND, [1830, 1000], [-110, 1000]], mix('#b9cf9a', '#8b8f78', dusk));
    handLine(ctx, GROUND, { width: 5, color: INK, seed: 5, wander: 1.5, reach: 500 });
    watcher(ctx, v);
}

// One who looks up.
function watcher(ctx, v) {
    const line = (pts, width) => ink(ctx, pts, { width, color: INK, seed: 3, wander: 0.6, taper: 0.08 });
    ctx.save();
    ctx.translate(1120, 623);
    ctx.scale(1.6, 1.6);
    line([[-2, -34], [1, -10]], 13);
    line([[1, -12], [-6, 3]], 6);
    line([[1, -12], [8, 3]], 6);
    // The arm that shades the eyes, when the sky is there to look at.
    line([[-1, -31], [-13 - 3 * v.fill, -28 - 8 * v.fill], [lerp(-7, -11, v.fill), lerp(-16, -48, v.fill)]], 5);
    fill(ctx, ring(-1, -46, 10.5, 18), INK, { seed: 1, loose: 0.4 });
    ctx.restore();
}

// Six strands from the sun to the eye. In the air each loses what Rayleigh's law takes, once `bounce` shows it.
function beams(ctx, t, v, [sx, sy]) {
    const dx = EYE[0] - sx, dy = EYE[1] - sy, l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l, reach = smooth(v.sun * 1.4 - 0.4), split = smooth(v.split), from = entry([sx, sy]), N = 28;
    // How much air a noon and an evening way cross in truth; the drawing's is far too thick to tell. The eye gets used to
    // less light, so that most of what red loses is given back to all.
    const air = Math.exp(lerp(Math.log(1.2), Math.log(38), smooth(v.low)));
    COLOURS.forEach(([nm, colour], i) => {
        const off = (i - 2.5) * lerp(3, 13, split), paint = mix('#ffdf7a', colour, split), marked = nm === RED ? 1 + 0.7 * v.through : 1 - 0.35 * v.through;
        const at = (u) => { const o = off * (1 - 0.55 * smooth((u - 0.75) / 0.25)); return [sx + dx * u - uy * o, sy + dy * u + ux * o]; };
        ctx.save();
        const alpha = ctx.globalAlpha;
        ctx.strokeStyle = paint;
        ctx.lineWidth = lerp(4, 7, split) * marked;
        for (let k = 0; k < N && k / N <= reach; k++) {
            const way = air * clamp(((k + 0.5) / N - from) / (1 - from)), keep = lerp(1, Math.min(1, left(nm, way) / left(RED, way) ** 0.7), v.bounce);
            if (keep < 0.02) break;
            ctx.globalAlpha = alpha * keep;
            ctx.beginPath();
            ctx.moveTo(...at(k / N));
            // (A little over the next piece, for no seam to show.)
            ctx.lineTo(...at(Math.min(1, (k + 1.05) / N)));
            ctx.stroke();
        }
        // It runs: a lighter piece goes along.
        const run = (t * 0.55 + i * 0.13) % 1.2;
        if (split > 0.5 && run < reach * 0.96 && (nm > 600 || v.bounce < 0.5)) { ctx.globalAlpha = alpha * 0.8; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(...at(run)); ctx.lineTo(...at(run + 0.04)); ctx.stroke(); }
        ctx.restore();
    });
}

// Where a piece of blue light goes: out of the beam, a few turns in the air, and to the eye from somewhere.
const WAYS = Array.from({ length: 26 }, (_, i) => [...[0, 1, 2].map((k) => { const x = lerp(540, 1660, chance(i, k, 5)); return [x, above(x, lerp(55, AIR - 22, chance(i, k, 9)))]; }), EYE]);

function wander(ctx, t, v, sun) {
    const from = entry(sun);
    ctx.save();
    ctx.globalAlpha *= smooth(v.bounce) * (1 - 0.85 * smooth(v.low));
    WAYS.forEach((way, i) => {
        const at = lerp(from + 0.04, 0.9, chance(i, 1)), pts = [[lerp(sun[0], EYE[0], at), lerp(sun[1], EYE[1], at)], ...way];
        const u = ((t * 0.3 + chance(i, 77)) % 1) * (pts.length - 1), k = Math.min(pts.length - 2, Math.floor(u)), on = (f) => [lerp(pts[k][0], pts[k + 1][0], f), lerp(pts[k][1], pts[k + 1][1], f)], p = on(u - k);
        ink(ctx, [on(Math.max(0, u - k - 0.22)), p], { width: 6, color: '#2467c4', seed: i, wander: 0, taper: [0.8, 0] });
        area(ctx, ring(...p, 6.5, 14), '#2467c4');
        // What it has just turned at.
        if (k) area(ctx, ring(...pts[k], 4, 10), INK);
    });
    ctx.restore();
}

// ── In the air ──────────────────────────────────────────────────────────────

// Lengths in the ratio of the waves' own. A molecule is some thousand times smaller than either, and drawn far too large.
const LONG = 330, AT = 980, WAVES = [{ nm: RED, y: 215, colour: '#d9402b', name: 'red' }, { nm: BLUE, y: 485, colour: '#2f78d2', name: 'blue' }];

function inside(ctx, t, v) {
    const alpha = ctx.globalAlpha, pair = (x, y, r) => { area(ctx, ring(x - r * 0.75, y, r, 14), INK); area(ctx, ring(x + r * 0.75, y + r * 0.25, r, 14), INK); };
    if (v.air > 0.01) {
        ctx.globalAlpha = alpha * 0.5;
        for (let i = 0; i < 36; i++) { const show = clamp(v.air * 2 - chance(i, 4)); if (show > 0.05) pair(60 + 1600 * chance(i, 3) + 9 * waver(t * 0.5, i), 40 + 620 * chance(i, 8) + 9 * waver(t * 0.5, i + 50), 11 * show); }
        ctx.globalAlpha = alpha;
    }
    for (const w of WAVES) {
        const show = smooth(v[w.name]), long = LONG * w.nm / RED, power = scattered(w.nm), loses = v.scatter * 0.105 * power, pts = [];
        if (show < 0.01) continue;
        for (let x = 30; x <= 30 + 1660 * show; x += 8) pts.push([x, w.y + 66 * (1 - loses * smooth((x - AT) / 60)) * Math.sin((x - t * 260) / long * TAU)]);
        if (pts.length > 2) ink(ctx, pts, { width: 9, color: w.colour, seed: 4, wander: 0, taper: 0.03 });
        // Rings from the molecule, as strong as that colour is scattered.
        if (v.scatter > 0.01) for (let k = 0; k < 5; k++) {
            const u = ((t * 260 / long + k) % 5) / 5, r = u * long * 1.8;
            if (r < 24) continue;
            ctx.globalAlpha = alpha * v.scatter * 0.17 * power * (1 - u);
            ctx.strokeStyle = w.colour;
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.arc(AT, w.y, r, 0, TAU);
            ctx.stroke();
        }
        ctx.globalAlpha = alpha;
        if (v.air > 0.05) pair(AT, w.y, 21 * v.air);
    }
}

export function draw(ctx, { t, v }) {
    const zoom = smooth(v.zoom), [cx, cy] = [760, 480];
    if (zoom < 1) {
        const k = 1 + 9 * zoom * zoom;
        ctx.save();
        ctx.globalAlpha *= 1 - smooth(zoom * 1.5 - 0.5);
        ctx.translate(lerp(cx, SIZE[0] / 2, zoom), lerp(cy, SIZE[1] / 2, zoom));
        ctx.scale(k, k);
        ctx.translate(-cx, -cy);
        outside(ctx, t, v);
        ctx.restore();
    }
    if (zoom > 0) { ctx.save(); ctx.globalAlpha *= smooth(zoom * 2 - 1); inside(ctx, t, v); ctx.restore(); }
}

/** Where labels go. */
export const places = { red: () => [140, 88], blue: () => [140, 372], scattered: () => [AT + 330, 350], note: () => [1330, 190], path: () => [560, 410] };
