// sprigs.js — the twigs the plants are hung with, drawn once into textures:
// spruce shoots needle by needle, willow twigs from scanned leaves. Each
// stands on the middle of its image's foot and reaches its top.
import { random } from "/app/land.js";

export const SPRIGS = 3;     // of each kind, a layer each
const WIDE = 1024, TALL = 1536;

const LEAVES = '/../../assets/plants/leaves/LeafSet013/LeafSet013_1K-PNG';
// Where the whole ones of that scan's leaves are: left, width, top, height, in widths of it.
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
            const ux = Math.sin(dir), uy = -Math.cos(dir), n = len / 3.6;
            for (let pass = 0; pass < 2; pass++) {
                for (let i = 0; i < n; i++) {
                    const f = (i + rnd()) / n, side = rnd() < 0.5 ? -1 : 1, off = side * (0.45 + 0.65 * rnd()) * (1 - 0.45 * f), l = (17 + 8 * rnd()) * (1 - 0.35 * f ** 3);
                    const px = x + ux * len * f, py = y + uy * len * f, d = dir + off, bend = 0.25 * -side;
                    const light = ((pass ? 0.65 : 0.25) + 0.6 * rnd()) * (0.55 + 0.6 * f), yellow = young * f;
                    ctx.strokeStyle = `rgb(${light * (66 + 36 * yellow)},${light * (82 + 34 * yellow)},${light * (54 + 2 * yellow)})`;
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
        const shoots = 19;
        for (let k = 0; k < shoots; k++) {
            // Each shoot has its own, off both sides of it.
            const f = 0.03 + 0.86 * (k + 0.5 * rnd()) / shoots, side = k % 2 ? 1 : -1, len = (440 * (1 - f) ** 0.75 + 60) * (0.75 + 0.35 * rnd());
            const dir = side * (0.95 - 0.3 * f + 0.2 * rnd()), [x, y] = at(f), n = Math.floor(len / 34);
            for (let j = 1; j < n; j++) {
                const g = (j + 0.5 * rnd()) / n, l = (0.42 * len * (1 - g) + 26) * (0.6 + 0.5 * rnd());
                needles(x + Math.sin(dir) * len * g, y - Math.cos(dir) * len * g, dir + (j % 2 ? 1 : -1) * (0.65 + 0.25 * rnd()), l, 0.8);
            }
            needles(x, y, dir, len, 0.9);
        }
        needles(foot[0], foot[1] - 8, (top[0] - foot[0]) / TALL, TALL - 48, 0.9);
    });
}

/** A willow twig, its leaves by turns up it. */
export function willowSprigs() {
    const read = (map) => {
        const img = bro.image.decodeU16(`${bro.appDir}${LEAVES}_${map}.png`);
        if (!img) throw new Error(`creek: cannot read the willow's leaves (${map})`);
        return img;
    };
    const color = read('Color'), opacity = read('Opacity'), n = color.width, sheet = canvas(n, n), sctx = sheet.getContext('2d');
    const image = sctx.createImageData(n, n);
    for (let i = 0; i < n * n; i++) {
        for (let c = 0; c < 3; c++) image.data[4 * i + c] = color.pixels[i * color.channels + c] >> 8;
        image.data[4 * i + 3] = opacity.pixels[i * opacity.channels] >> 8;
    }
    sctx.putImageData(image, 0, 0);
    return draw(87, [92, 104, 38], (ctx, lean, rnd) => {
        const sway = 80 * (rnd() - 0.5), at = (f) => [WIDE / 2 + sway * Math.sin(f * 2.6), TALL * (1 - 0.88 * f)];
        const leaves = [];
        for (let k = 0; k < 17; k++) {
            const f = 0.1 + 0.9 * (k + 0.4 * rnd()) / 17, side = k % 2 ? 1 : -1;
            leaves.push({ f, dir: k === 16 ? 0.1 : side * (1.15 - 0.6 * f + 0.35 * (rnd() - 0.5)), len: 410 * (1 - 0.45 * f) * (0.75 + 0.4 * rnd()), of: LEAF[Math.floor(rnd() * LEAF.length)], lit: 0.8 + 0.35 * rnd() });
        }
        const stem = () => {
            for (let i = 0; i < 24; i++) {
                ctx.strokeStyle = 'rgb(92,82,46)';
                ctx.lineWidth = 24 - 13 * i / 24;
                ctx.beginPath(); ctx.moveTo(...at(i / 24)); ctx.lineTo(...at((i + 1) / 24)); ctx.stroke();
            }
        };
        stem();
        leaves.forEach(({ f, dir, len, of: [x, w, y, h], lit }, k) => {
            const [px, py] = at(f), wide = len * (w / h) * (1.1 + 0.35 * rnd());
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
            ctx.filter = `brightness(${lit})`;
            ctx.drawImage(sheet, x * n, y * n, w * n, h * n, -wide / 2, -len, wide, len * 0.96);
            ctx.restore();
            if (k === 8) stem();
        });
    });
}
