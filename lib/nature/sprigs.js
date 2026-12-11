// sprigs.js — the twigs the plants are hung with, drawn once into textures:
// spruce shoots needle by needle, heather bell by bell, bracken leaflet by
// leaflet, willow twigs from scanned leaves. Each
// stands on the middle of its image's foot and reaches its top.
import { random } from "/lib/nature/noise.js";
import { asset } from "/lib/where.js";

export const SPRIGS = 3;     // of each kind, a layer each
const WIDE = 1024, TALL = 1536;

const LEAVES = asset('plants/leaves/LeafSet013/LeafSet013_1K-PNG');
// Where the whole ones of that scan's leaves are: left and width in widths of it, top and height in heights.
const LEAF = [[0.185, 0.08, 0.155, 0.65], [0.325, 0.095, 0.1, 0.765], [0.495, 0.095, 0.11, 0.76], [0.68, 0.095, 0.11, 0.73]];

function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
}

/** A colour that says which way what is drawn in it faces: across the card and up it, -1..1. */
const facing = (x, y) => `rgb(${128 + 127 * x},${128 + 127 * y},0)`;

/**
 * Layers drawn by paint(ctx, lean, rnd), as setShaderTexture takes them:
 * `twigs`, colour and cover, and `leans`, the way each needle or leaf faces.
 * What is empty is `under`'s colour, unseen. With `bare`, as many layers
 * again after those, paint(..., true)'s: the same twigs when their leaves are down.
 */
function draw(seed, under, paint, bare = false) {
    const part = WIDE * TALL * 4, layers = bare ? 2 * SPRIGS : SPRIGS, data = new Uint8Array(part * layers), leans = new Uint8Array(part * layers);
    for (let l = 0; l < layers; l++) {
        const ctx = canvas(WIDE, TALL).getContext('2d'), lean = canvas(WIDE, TALL).getContext('2d');
        lean.fillStyle = facing(0, 0);
        lean.fillRect(0, 0, WIDE, TALL);
        ctx.lineCap = lean.lineCap = 'round';
        paint(ctx, lean, random(seed + 17 * (l % SPRIGS)), l >= SPRIGS);
        leans.set(lean.getImageData(0, 0, WIDE, TALL).data, l * part);
        const px = ctx.getImageData(0, 0, WIDE, TALL).data, [r, g, b] = l < SPRIGS ? under : [74, 48, 38], at = l * part;
        data.set(px, at);
        for (let i = 3; i < part; i += 4) {
            // Toward its rim a thing's colour is its own, not the emptiness's.
            const a = px[i];
            if (a >= 85) continue;
            const k = a / 85, o = at + i;
            data[o - 3] = r + (px[i - 3] - r) * k;
            data[o - 2] = g + (px[i - 2] - g) * k;
            data[o - 1] = b + (px[i - 1] - b) * k;
        }
    }
    const as = { width: WIDE, height: TALL, layers, channels: 4, format: 'unorm8', mipmap: true };
    return { twigs: { ...as, data }, leans: { ...as, data: leans } };
}

/** A spruce twig: shoots off both sides of it, needled all round. */
export function spruceSprigs() {
    return draw(61, [38, 52, 26], (ctx, lean, rnd) => {
        const needles = (x, y, dir, len, young) => {
            // Along a shoot: the ones under first and darker, then those on top.
            const ux = Math.sin(dir), uy = -Math.cos(dir), n = len / 2.7;
            // (Behind them all, the dark of the needles too thick to see
            // between: without it a bough is glass where its twigs overlap.)
            ctx.strokeStyle = 'rgb(17,25,17)';
            ctx.lineWidth = 27;
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + ux * (len - 4), y + uy * (len - 4)); ctx.stroke();
            for (let pass = 0; pass < 2; pass++) {
                for (let i = 0; i < n; i++) {
                    const f = (i + rnd()) / n, side = rnd() < 0.5 ? -1 : 1, off = side * (0.4 + 0.75 * rnd()) * (1 - 0.35 * f), l = (27 + 11 * rnd()) * (1 - 0.3 * f ** 4);
                    const px = x + ux * len * f, py = y + uy * len * f, d = dir + off, bend = 0.25 * -side;
                    const light = ((pass ? 0.65 : 0.25) + 0.6 * rnd()) * (0.55 + 0.6 * f), yellow = young * f;
                    ctx.strokeStyle = `rgb(${light * (54 + 34 * yellow)},${light * (78 + 34 * yellow)},${light * (58 - 4 * yellow)})`;
                    // (Off a round shoot, it faces the side it stands on.)
                    lean.strokeStyle = facing(0.75 * (Math.sin(d) - 0.6 * ux) + 0.3 * (rnd() - 0.5), 0.75 * (Math.cos(d) + 0.6 * uy) + 0.3 * (rnd() - 0.5));
                    ctx.lineWidth = lean.lineWidth = 2 + 0.8 * rnd();
                    for (const c of [ctx, lean]) {
                        c.beginPath();
                        c.moveTo(px, py);
                        c.quadraticCurveTo(px + Math.sin(d) * l * 0.6, py - Math.cos(d) * l * 0.6, px + Math.sin(d + bend) * l, py - Math.cos(d + bend) * l);
                        c.stroke();
                    }
                }
                if (!pass) {
                    ctx.strokeStyle = 'rgb(96,70,46)';
                    ctx.lineWidth = 3.4;
                    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + ux * len * 0.95, y + uy * len * 0.95); ctx.stroke();
                }
            }
        };
        const foot = [WIDE / 2, TALL], top = [WIDE / 2 + 60 * (rnd() - 0.5), 34], at = (f) => [foot[0] + (top[0] - foot[0]) * f + 10 * Math.sin(f * 5 + rnd() * 0.2), foot[1] + (top[1] - foot[1]) * f];
        ctx.strokeStyle = 'rgb(88,64,44)';
        ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(...foot); ctx.lineTo(...at(0.9)); ctx.stroke();
        // Its shoots grow in years' knots, some lost and no two of a length:
        // evenly set they would make a fern of it.
        const knots = 7;
        for (let k = 0; k < knots; k++) for (let j = 0; j < 4; j++) {
            if (rnd() < 0.2) continue;
            const f = Math.min(0.93, 0.04 + 0.86 * (k + 0.75 * rnd() * (j > 1 ? 1 : 0.3)) / knots), side = j % 2 ? 1 : -1, len = (370 * (1 - f) ** 0.6 + 70) * (0.4 + 0.75 * rnd());
            const dir = side * (0.7 + 0.45 * rnd() - 0.25 * f), [x, y] = at(f), own = Math.floor(len / 95 * (0.4 + rnd()));
            for (let i = 0; i < own; i++) {
                const g = 0.15 + 0.7 * rnd(), l = (0.45 * len * (1 - g) + 40) * (0.6 + 0.6 * rnd());
                needles(x + Math.sin(dir) * len * g, y - Math.cos(dir) * len * g, dir + (rnd() < 0.5 ? 1 : -1) * (0.5 + 0.4 * rnd()), l, 0.4 * rnd());
            }
            needles(x, y, dir, len, 0.5 * rnd());
        }
        needles(foot[0], foot[1] - 8, (top[0] - foot[0]) / TALL, TALL - 48, 0.3);
    });
}

/** A stroke from (x, y) toward `dir`, in both canvases. */
function stroke(ctx, lean, x, y, dir, len, width, tone, face) {
    ctx.strokeStyle = tone;
    lean.strokeStyle = face;
    ctx.lineWidth = lean.lineWidth = width;
    for (const c of [ctx, lean]) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.sin(dir) * len, y - Math.cos(dir) * len); c.stroke(); }
}

/** A heather sprig: wiry shoots close up one stem, scaled with tiny leaves, the upper part of each hung with bells. */
export function heatherSprigs() {
    return draw(133, [44, 38, 26], (ctx, lean, rnd) => {
        const shoot = (x, y, dir, len, bend) => {
            const line = (f) => [x + Math.sin(dir + bend * f) * len * f, y - Math.cos(dir + bend * f) * len * f], from = 0.45 + 0.2 * rnd(), n = Math.round(len / 5);
            for (let i = 0; i < 12; i++) stroke(ctx, lean, ...line(i / 12), dir + bend * (2 * i + 1) / 12, len / 11, 13 - 7 * i / 12, 'rgb(36,32,20)', facing(0, 0));
            for (let i = 0; i < n; i++) {
                const f = i / n, [px, py] = line(f), side = rnd() < 0.5 ? -1 : 1, on = dir + bend * 2 * f, d = on + side * (0.45 + 0.5 * rnd()), light = 0.6 + 0.6 * rnd(), face = facing(0.6 * Math.sin(d), 0.5 * Math.cos(d));
                if (f < from || rnd() < 0.25) {
                    stroke(ctx, lean, px, py, d, 13 + 7 * rnd(), 4, `rgb(${light * 66},${light * 72},${light * 40})`, face);
                    continue;
                }
                // A bell nods from its stalk, paler at its mouth.
                const bx = px + Math.sin(d) * (8 + 9 * rnd()), by = py - Math.cos(d) * 8 + 4, r = (7.5 + 2.5 * rnd()) * (1.1 - 0.5 * (f - from) / (1 - from)), pale = rnd();
                ctx.fillStyle = `rgb(${light * (148 + 30 * pale)},${light * (84 + 34 * pale)},${light * (120 + 24 * pale)})`;
                lean.fillStyle = face;
                for (const c of [ctx, lean]) { c.beginPath(); c.ellipse(bx, by, r * 0.8, r * 1.25, side * -0.5, 0, 6.283); c.fill(); }
                ctx.fillStyle = `rgba(40,16,28,0.45)`;
                ctx.beginPath(); ctx.ellipse(bx - r * 0.3, by - r * 0.5, r * 0.45, r * 0.6, side * -0.5, 0, 6.283); ctx.fill();
            }
        };
        shoot(WIDE / 2, TALL, 0.06 * (rnd() - 0.5), TALL - 70, 0.05);
        for (let k = 0; k < 15; k++) {
            const f = 0.06 + 0.6 * (k + rnd()) / 15, side = k % 2 ? 1 : -1, len = (TALL - 60) * (1 - f) * (0.55 + 0.4 * rnd());
            shoot(WIDE / 2 + 6 * side, TALL * (1 - f), side * (0.35 + 0.3 * rnd()), Math.min(len, 820), -side * (0.15 + 0.15 * rnd()));
        }
    });
}

/** A bracken frond gone over: leaflets in ranks off ribs in ranks off its stalk, curled and torn here and there. */
export function brackenSprigs() {
    return draw(171, [120, 78, 40], (ctx, lean, rnd) => {
        const PAIRS = 15, sway = 50 * (rnd() - 0.5), at = (f) => [WIDE / 2 + sway * Math.sin(f * 3), TALL * (1 - 0.97 * f)];
        const ribs = [];
        for (let k = 0; k < PAIRS; k++) for (const side of [-1, 1]) {
            if (rnd() < 0.05) continue;
            const f = 0.03 + 0.92 * ((k + 0.35 * rnd()) / PAIRS) ** 0.9;
            ribs.push({ f, dir: side * (1.3 - 0.55 * f + 0.22 * (rnd() - 0.5)), len: 480 * (1 - f) ** 0.8 * (0.8 + 0.25 * rnd()) + 24, curl: -side * 0.3 * rnd(), tone: rnd() });
        }
        for (const { f, dir, len, curl, tone } of ribs) {
            const [x, y] = at(f), n = Math.max(5, Math.round(len / 11.5)), point = (g) => [x + Math.sin(dir + curl * g) * len * g, y - Math.cos(dir + curl * g) * len * g];
            for (let i = 0; i < n; i++) for (const side of [-1, 1]) {
                if (rnd() < 0.04) continue;
                const g = (i + 0.5) / n, [px, py] = point(g), on = dir + curl * 2 * g, d = on + side * (1.15 + 0.25 * (rnd() - 0.5)), l = (54 * (1 - g) ** 0.6 + 9) * (0.6 + 0.4 * (1 - f)) * (0.85 + 0.3 * rnd());
                const light = (0.72 + 0.4 * rnd()) * (0.85 + 0.3 * tone), red = 0.5 + 0.5 * rnd();
                ctx.fillStyle = `rgb(${light * 168},${light * (112 - 18 * red)},${light * (60 - 12 * red)})`;
                lean.fillStyle = facing(0.45 * Math.sin(d) * side * (rnd() < 0.5 ? -1 : 1), 0.45 * Math.cos(d));
                for (const c of [ctx, lean]) { c.beginPath(); c.ellipse(px + Math.sin(d) * l * 0.5, py - Math.cos(d) * l * 0.5, 4.6, l * 0.56, d, 0, 6.283); c.fill(); }
                stroke(ctx, lean, px, py, d, l * 0.8, 1.6, `rgba(84,50,24,0.7)`, facing(0, 0));
            }
            for (let i = 0; i < 6; i++) stroke(ctx, lean, ...point(i / 6), dir + curl * (2 * i + 1) / 6, len / 5.6, 5.5 - 3.5 * i / 6, 'rgb(122,80,42)', facing(0, 0));
        }
        for (let i = 0; i < 20; i++) { const [x, y] = at(i / 20), [u, v] = at((i + 1) / 20); stroke(ctx, lean, x, y, Math.atan2(u - x, y - v), Math.hypot(u - x, v - y), 15 - 11 * i / 20, 'rgb(140,96,54)', facing(0, 0)); }
    });
}

/** A thorn's twig: short spurs off a crooked shoot, and on them small leaves cut into lobes, coloured as in autumn; and bare. */
export function thornSprigs() {
    return draw(331, [112, 84, 40], (ctx, lean, rnd, bare) => {
        const leaves = [], shoot = (x, y, dir, len, thick) => {
            const n = Math.max(2, Math.round(len / 58));
            let px = x, py = y, d = dir;
            for (let i = 0; i < n; i++) {
                // (It turns a little at each leaf.)
                d += (i % 2 ? 1 : -1) * 0.16 + 0.18 * (rnd() - 0.5) + 0.12 * (dir - d);
                const l = len / n;
                stroke(ctx, lean, px, py, d, l + 1, thick * (1 - 0.65 * i / n), 'rgb(78,58,44)', facing(0, 0));
                px += Math.sin(d) * l; py -= Math.cos(d) * l;
                const side = i === n - 1 ? 0 : i % 2 ? 1 : -1;
                for (let k = 0; k < (i === n - 1 ? 1 : 2); k++) leaves.push({ x: px, y: py, dir: d + side * (0.5 + 0.9 * rnd()) * (k ? -0.8 : 1), len: 92 + 62 * rnd(), tone: rnd(), shade: rnd(), slim: 0.45 + 0.55 * rnd() ** 0.5 });
            }
            return [px, py];
        };
        const sway = 0.2 * (rnd() - 0.5);
        shoot(WIDE / 2, TALL, sway, TALL - 170, 11);
        for (let k = 0; k < 10; k++) {
            const f = 0.06 + 0.76 * (k + 0.6 * rnd()) / 10, side = k % 2 ? 1 : -1;
            shoot(WIDE / 2 + Math.sin(sway) * (TALL - 170) * f, TALL - Math.cos(sway) * (TALL - 170) * f, sway + side * (0.65 + 0.5 * rnd()), (520 * (1 - f) + 110) * (0.6 + 0.5 * rnd()), 6);
        }
        if (bare) {
            for (const { x, y, dir } of leaves) stroke(ctx, lean, x, y, dir, 16 + 14 * rnd(), 5, 'rgb(84,60,46)', facing(0, 0));
            return;
        }
        leaves.sort((a, b) => a.shade - b.shade);
        for (const { x, y, dir, len, tone, shade, slim } of leaves) {
            const half = len * 0.42 * slim, light = 0.55 + 0.5 * shade, [r, g, b] = tone < 0.25 ? [132, 62, 34] : tone < 0.6 ? [158, 108, 44] : [128, 116, 46];
            for (const c of [ctx, lean]) { c.save(); c.translate(x, y); c.rotate(dir); }
            stroke(ctx, lean, 0, 0, 0, len * 0.25, 3.4, 'rgb(120,92,52)', facing(0, 0));
            for (const part of [-1, 1]) {
                ctx.fillStyle = `rgb(${r * light * (1 + 0.08 * part)},${g * light * (1 + 0.08 * part)},${b * light})`;
                lean.fillStyle = facing(0.42 * part * Math.cos(dir) + 0.25 * Math.sin(dir), 0.25 * Math.cos(dir) - 0.42 * part * Math.sin(dir));
                for (const c of [ctx, lean]) {
                    // Out and in round three lobes to its tip.
                    c.beginPath();
                    c.moveTo(0, -len * 0.18);
                    c.quadraticCurveTo(part * half * 0.5, -len * 0.2, part * half * 0.98, -len * 0.4);
                    c.quadraticCurveTo(part * half * 0.9, -len * 0.5, part * half * 0.46, -len * 0.5);
                    c.quadraticCurveTo(part * half * 0.8, -len * 0.58, part * half * 0.86, -len * 0.74);
                    c.quadraticCurveTo(part * half * 0.6, -len * 0.78, part * half * 0.36, -len * 0.76);
                    c.quadraticCurveTo(part * half * 0.4, -len * 0.95, 0, -len * 1.08);
                    c.closePath();
                    c.fill();
                }
            }
            ctx.strokeStyle = 'rgba(70,52,26,0.45)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(0, -len * 0.18); ctx.lineTo(0, -len);
            for (const part of [-1, 1]) { ctx.moveTo(0, -len * 0.26); ctx.lineTo(part * half * 0.8, -len * 0.42); ctx.moveTo(0, -len * 0.52); ctx.lineTo(part * half * 0.7, -len * 0.72); }
            ctx.stroke();
            for (const c of [ctx, lean]) c.restore();
        }
    }, true);
}

/** A birch's twig, half a metre of it: thin shoots, and on them small leaves, broad at the foot and drawn to a point, coloured as in autumn; and bare, with its buds. */
export function birchSprigs() {
    return draw(209, [150, 112, 34], (ctx, lean, rnd, bare) => {
        const leaves = [], shoot = (x, y, dir, len, bend, thick) => {
            const at = (f) => [x + Math.sin(dir + bend * f) * len * f, y - Math.cos(dir + bend * f) * len * f];
            for (let i = 0; i < 12; i++) { const [a, b] = at(i / 12), [c, d] = at((i + 1) / 12); stroke(ctx, lean, a, b, Math.atan2(c - a, b - d), Math.hypot(c - a, d - b) + 1, thick * (1 - 0.6 * i / 12), 'rgb(74,48,38)', facing(0, 0)); }
            const n = Math.round(len / 62);
            for (let i = 0; i <= n; i++) {
                if (i < n && rnd() < 0.12) continue;
                const f = (i + 0.4) / (n + 0.4), [px, py] = at(f), side = i === n ? 0 : i % 2 ? 1 : -1;
                leaves.push({ x: px, y: py, dir: dir + 2 * bend * f + side * (0.6 + 0.7 * rnd()), len: 118 + 62 * rnd(), slim: 0.35 + 0.65 * rnd() ** 0.5, tone: rnd(), shade: rnd() });
            }
        };
        const sway = 0.12 * (rnd() - 0.5);
        shoot(WIDE / 2, TALL, sway, TALL - 190, 0.1 * (rnd() - 0.5), 9);
        for (let k = 0; k < 8; k++) {
            const f = 0.1 + 0.68 * (k + 0.6 * rnd()) / 8, side = k % 2 ? 1 : -1;
            shoot(WIDE / 2 + Math.sin(sway) * (TALL - 190) * f, TALL - Math.cos(sway) * (TALL - 190) * f, sway + side * (0.5 + 0.3 * rnd()), (560 * (1 - f) + 130) * (0.7 + 0.4 * rnd()), -side * 0.2 * rnd(), 5);
        }
        if (bare) {
            for (const { x, y, dir } of leaves) stroke(ctx, lean, x, y, dir, 15, 7, 'rgb(88,50,34)', facing(0, 0));
            return;
        }
        // (The shaded ones first, behind.)
        leaves.sort((a, b) => a.shade - b.shade);
        for (const { x, y, dir, len, slim, tone, shade } of leaves) {
            const half = len * 0.4 * slim, light = 0.6 + 0.45 * shade;
            // From gold to a green not yet gone, and here and there brown.
            const [r, g, b] = tone < 0.16 ? [150, 92, 38] : tone < 0.4 ? [176, 158, 48] : [214, 164, 40];
            for (const c of [ctx, lean]) { c.save(); c.translate(x, y); c.rotate(dir); }
            stroke(ctx, lean, 0, 0, 0, len * 0.22, 3, 'rgb(150,112,48)', facing(0, 0));
            for (const part of [-1, 1]) {
                ctx.fillStyle = `rgb(${r * light * (1 + 0.07 * part)},${g * light * (1 + 0.07 * part)},${b * light})`;
                lean.fillStyle = facing(0.4 * part * Math.cos(dir) + 0.25 * Math.sin(dir), 0.25 * Math.cos(dir) - 0.4 * part * Math.sin(dir));
                for (const c of [ctx, lean]) {
                    c.beginPath();
                    c.moveTo(0, -len * 0.2);
                    c.quadraticCurveTo(part * half * 1.15, -len * 0.24, part * half, -len * 0.48);
                    c.quadraticCurveTo(part * half * 0.62, -len * 0.82, 0, -len * 1.16);
                    c.closePath();
                    c.fill();
                }
            }
            ctx.strokeStyle = `rgba(110,74,22,0.5)`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(0, -len * 0.2); ctx.lineTo(0, -len * 1.08);
            for (let i = 0; i < 4; i++) for (const part of [-1, 1]) { ctx.moveTo(0, -len * (0.28 + 0.16 * i)); ctx.lineTo(part * half * (0.85 - 0.17 * i), -len * (0.42 + 0.17 * i)); }
            ctx.stroke();
            for (const c of [ctx, lean]) c.restore();
        }
    }, true);
}

/** A willow twig, its leaves by turns up it. */
export function willowSprigs() {
    const read = (map) => {
        const img = bro.image.decodeU16(`${LEAVES}_${map}.png`);
        if (!img) throw new Error(`creek: cannot read the willow's leaves (${map})`);
        return img;
    };
    const color = read('Color'), opacity = read('Opacity'), n = color.width, m = color.height, sheet = canvas(n, m), sctx = sheet.getContext('2d');
    const image = sctx.createImageData(n, m);
    for (let i = 0; i < n * m; i++) {
        for (let c = 0; c < 3; c++) image.data[4 * i + c] = color.pixels[i * color.channels + c] >> 8;
        image.data[4 * i + 3] = opacity.pixels[i * opacity.channels] >> 8;
    }
    sctx.putImageData(image, 0, 0);
    return draw(87, [92, 104, 38], (ctx, lean, rnd, bare) => {
        const sway = 80 * (rnd() - 0.5), at = (f) => [WIDE / 2 + sway * Math.sin(f * 2.6), TALL * (1 - 0.88 * f)];
        const leaves = [];
        // Narrow, and swept toward the tip. They stand all round the twig, so
        // some come at the eye or go from it, and are seen short or edge on.
        const COUNT = 27;
        for (let k = 0; k < COUNT; k++) {
            const last = k === COUNT - 1, f = 0.06 + 0.94 * (k + 0.5 * rnd()) / COUNT, round = k * 2.4 + 0.6 * rnd(), out = last ? 0 : Math.sin(round), toward = last ? 0.2 : Math.cos(round);
            const sweep = 0.95 - 0.5 * f + 0.4 * (rnd() - 0.5);
            leaves.push({
                f, toward, dir: last ? 0.08 : Math.atan2(Math.sin(sweep) * out, Math.cos(sweep)), len: 430 * (1 - 0.4 * f) * (0.7 + 0.4 * rnd()) * (1 - 0.35 * Math.abs(toward)),
                slim: 0.62 * (0.55 + 0.45 * Math.abs(Math.cos(round * 1.7 + 4 * rnd()))), of: LEAF[Math.floor(rnd() * LEAF.length)],
            });
        }
        leaves.sort((a, b) => a.toward - b.toward);   // (those behind the twig first)
        const stem = () => {
            for (let i = 0; i < 24; i++) {
                ctx.strokeStyle = bare ? 'rgb(124,78,36)' : 'rgb(92,82,46)';
                ctx.lineWidth = 17 - 10 * i / 24;
                ctx.beginPath(); ctx.moveTo(...at(i / 24)); ctx.lineTo(...at((i + 1) / 24)); ctx.stroke();
            }
        };
        if (bare) {
            stem();
            for (const { f, dir } of leaves) stroke(ctx, lean, ...at(f), 0.45 * dir, 34, 12, 'rgb(128,62,34)', facing(0, 0));
            return;
        }
        leaves.forEach(({ f, dir, len, slim, toward, of: [x, w, y, h] }, k) => {
            if (toward >= 0 && (k === 0 || leaves[k - 1].toward < 0)) stem();
            const [px, py] = at(f), wide = len * (w * n) / (h * m) * slim;
            // Each half of it faces a little away from its midrib.
            lean.save();
            lean.translate(px, py);
            lean.rotate(dir);
            for (const half of [-1, 1]) {
                lean.fillStyle = facing(0.4 * half * Math.cos(dir) + 0.25 * Math.sin(dir), 0.25 * Math.cos(dir) - 0.4 * half * Math.sin(dir));
                lean.beginPath(); lean.ellipse(0, -len / 2, wide / 2, len / 2, 0, -Math.PI / 2, Math.PI / 2, half < 0); lean.fill();
            }
            lean.restore();
            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(dir);
            // Its stalk, then its blade, the scan's foot over the stalk's end.
            ctx.strokeStyle = 'rgb(132,122,52)';
            ctx.lineWidth = 11;
            ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -0.14 * len); ctx.stroke();
            ctx.drawImage(sheet, x * n, y * m, w * n, h * m, -wide / 2, -len, wide, len * 0.94);
            // Behind, in the shade of the rest.
            if (toward < 0) {
                ctx.globalCompositeOperation = 'source-atop';
                ctx.fillStyle = `rgba(20,30,12,${-0.45 * toward})`;
                ctx.fillRect(-wide / 2, -len, wide, len);
            }
            ctx.restore();
        });
    }, true);
}
