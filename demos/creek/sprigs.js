// sprigs.js — the twigs the plants are hung with, drawn once into textures:
// spruce shoots needle by needle, willow twigs from scanned leaves. Each
// stands on the middle of its image's foot and reaches its top.
import { random } from "/app/land.js";

export const SPRIGS = 3;     // of each kind, a layer each
const WIDE = 1024, TALL = 1536;

const LEAVES = '/../../assets/plants/leaves/LeafSet013/LeafSet013_1K-PNG';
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
 * What is empty is `under`'s colour, unseen.
 */
function draw(seed, under, paint) {
    const part = WIDE * TALL * 4, data = new Uint8Array(part * SPRIGS), leans = new Uint8Array(part * SPRIGS);
    for (let l = 0; l < SPRIGS; l++) {
        const ctx = canvas(WIDE, TALL).getContext('2d'), lean = canvas(WIDE, TALL).getContext('2d');
        lean.fillStyle = facing(0, 0);
        lean.fillRect(0, 0, WIDE, TALL);
        ctx.lineCap = lean.lineCap = 'round';
        paint(ctx, lean, random(seed + 17 * l));
        leans.set(lean.getImageData(0, 0, WIDE, TALL).data, l * part);
        const px = ctx.getImageData(0, 0, WIDE, TALL).data;
        for (let i = 0; i < part; i += 4) {
            // Toward its rim a thing's colour is its own, not the emptiness's.
            const a = px[i + 3] / 255, k = Math.min(1, a * 3);
            for (let c = 0; c < 3; c++) data[l * part + i + c] = under[c] + (px[i + c] - under[c]) * k;
            data[l * part + i + 3] = px[i + 3];
        }
    }
    const as = { width: WIDE, height: TALL, layers: SPRIGS, channels: 4, format: 'unorm8', mipmap: true };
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

/** A willow twig, its leaves by turns up it. */
export function willowSprigs() {
    const read = (map) => {
        const img = bro.image.decodeU16(`${bro.appDir}${LEAVES}_${map}.png`);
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
    return draw(87, [92, 104, 38], (ctx, lean, rnd) => {
        const sway = 80 * (rnd() - 0.5), at = (f) => [WIDE / 2 + sway * Math.sin(f * 2.6), TALL * (1 - 0.88 * f)];
        const leaves = [];
        for (let k = 0; k < 17; k++) {
            const f = 0.1 + 0.9 * (k + 0.4 * rnd()) / 17, side = k % 2 ? 1 : -1;
            leaves.push({ f, dir: k === 16 ? 0.1 : side * (1.15 - 0.6 * f + 0.35 * (rnd() - 0.5)), len: 400 * (1 - 0.45 * f) * (0.75 + 0.4 * rnd()), of: LEAF[Math.floor(rnd() * LEAF.length)] });
        }
        const stem = () => {
            for (let i = 0; i < 24; i++) {
                ctx.strokeStyle = 'rgb(92,82,46)';
                ctx.lineWidth = 24 - 13 * i / 24;
                ctx.beginPath(); ctx.moveTo(...at(i / 24)); ctx.lineTo(...at((i + 1) / 24)); ctx.stroke();
            }
        };
        stem();
        leaves.forEach(({ f, dir, len, of: [x, w, y, h] }, k) => {
            const [px, py] = at(f), wide = len * (w * n) / (h * m) * (0.85 + 0.3 * rnd());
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
            ctx.restore();
            if (k === 8) stem();
        });
    });
}
