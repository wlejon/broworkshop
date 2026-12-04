// view.js — drawing: a swatch's colour and its height as images, the
// statistics the fit compares, and the real and generated material as
// displaced slabs in one 3D scene under a low sun.
import { fitCanvas } from "/lib/kit/gauges.js";
import { SKY, daylight } from "/lib/kit/sky.js";
import { srgbOf } from "/lib/match/swatches.js";
import { NH, NS, NC, NR, NJ, SCALES, anisotropy } from "/lib/match/material_fit.js";

/** Planes (4 n²: height, L, a, b) as two images side by side: colour, and height in grey. */
export function drawSwatch(canvas, X, n, caption, heightRange) {
    const { ctx, w, h } = fitCanvas(canvas);
    ctx.fillStyle = '#0d1116';
    ctx.fillRect(0, 0, w, h);
    if (!X) return;
    const nn = n * n;
    const col = new ImageData(n, n), hgt = new ImageData(n, n);
    const [h0, h1] = heightRange;
    for (let i = 0; i < nn; i++) {
        const [r, g, b] = srgbOf(X[nn + i], X[2 * nn + i], X[3 * nn + i]);
        col.data.set([r * 255, g * 255, b * 255, 255], 4 * i);
        const v = Math.min(255, Math.max(0, (255 * (X[i] - h0)) / (h1 - h0)));
        hgt.data.set([v, v, v, 255], 4 * i);
    }
    const size = Math.min((w - 8) / 2, h - 20);
    const ox = (w - 2 * size - 8) / 2;
    [col, hgt].forEach((img, k) => {
        const tmp = document.createElement('canvas');
        tmp.width = n;
        tmp.height = n;
        tmp.getContext('2d').putImageData(img, 0, 0);
        ctx.drawImage(tmp, ox + k * (size + 8), 18, size, size);
    });
    ctx.fillStyle = '#cfd8e3';
    ctx.font = '12px system-ui';
    ctx.fillText(caption, ox, 13);
    ctx.fillStyle = '#6b7785';
    ctx.textAlign = 'right';
    ctx.fillText('colour · height', ox + 2 * size + 8, 13);
    ctx.textAlign = 'left';
}

function panel(ctx, w, y0, ph, label, A, B, color, n) {
    const top = y0 + 13, bot = y0 + ph - 4;
    const max = Math.max(...A, ...(B || [0])) || 1;
    const bw = (w - 16) / n;
    ctx.fillStyle = '#9aa7b4';
    ctx.font = '10px system-ui';
    ctx.fillText(label, 8, y0 + 9);
    ctx.fillStyle = '#3a4656';
    for (let b = 0; b < n; b++) {
        const bh = (A[b] / max) * (bot - top);
        ctx.fillRect(8 + b * bw + 1, bot - bh, Math.max(1, bw - 2), bh);
    }
    if (!B) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let b = 0; b < n; b++) {
        const x = 8 + (b + 0.5) * bw, y = bot - (B[b] / max) * (bot - top);
        if (b) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.stroke();
}

/** The swatch's statistics as grey bars, the generator's as a line; the joint histograms as two small heat maps. */
export function drawStats(canvas, T, G, color = '#6ec3ff') {
    const { ctx, w, h } = fitCanvas(canvas);
    ctx.fillStyle = '#10151b';
    ctx.fillRect(0, 0, w, h);
    const rows = [];
    for (const [name, f] of [['height', 'height'], ['lightness', 'light']]) {
        rows.push([`${name}`, T[f].V, G && G[f].V, NH]);
        SCALES.forEach((s, k) => rows.push([`${name}: slope over ${s} px`, T[f].S[k], G && G[f].S[k], NS]));
        [0, 1].forEach((k) => rows.push([`${name}: curvature over ${SCALES[k]} px`, T[f].C[k], G && G[f].C[k], NC]));
        [0, 1].forEach((k) => rows.push([`${name}: slope ${SCALES[k]} / ${SCALES[k + 1]} px`, T[f].R[k], G && G[f].R[k], NR]));
    }
    rows.push(['a (green - red)', T.A, G && G.A, NH]);
    rows.push(['b (blue - yellow)', T.B, G && G.B, NH]);
    const jointH = 92;
    const ph = (h - jointH - 4) / rows.length;
    rows.forEach(([label, A, B, n], i) => panel(ctx, w, 2 + i * ph, ph, label, A, B, color, n));
    // Joint: height across, lightness up.
    const y0 = h - jointH + 4, cell = (jointH - 20) / NJ;
    ctx.fillStyle = '#9aa7b4';
    ctx.fillText('height (across) by lightness (up): real · generator', 8, y0 + 8);
    const heat = (J, x0) => {
        const max = Math.max(...J) || 1;
        for (let u = 0; u < NJ; u++) {
            for (let v = 0; v < NJ; v++) {
                const t = Math.sqrt(J[u * NJ + v] / max);
                ctx.fillStyle = `rgb(${20 + 220 * t}, ${24 + 190 * t}, ${30 + 120 * t})`;
                ctx.fillRect(x0 + u * cell, y0 + 14 + (NJ - 1 - v) * cell, cell - 1, cell - 1);
            }
        }
    };
    heat(T.joint, 8);
    if (G) heat(G.joint, 8 + NJ * cell + 16);
    const gx = 8 + 2 * (NJ * cell + 16) + 10, gy = y0 + 14 + (NJ * cell) / 2;
    const axis = (J, cx, stroke) => {
        const [a0, a1] = anisotropy(J);
        const m = Math.hypot(a0, a1), th = Math.atan2(a1, a0) / 2, r = 22 * Math.max(0.08, m);
        ctx.strokeStyle = '#2a3440';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, gy, 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx - r * Math.cos(th), gy - r * Math.sin(th));
        ctx.lineTo(cx + r * Math.cos(th), gy + r * Math.sin(th));
        ctx.stroke();
    };
    ctx.fillStyle = '#9aa7b4';
    ctx.fillText('grain', gx, y0 + 8);
    axis(T.J, gx + 24, '#9aa7b4');
    if (G) axis(G.J, gx + 74, color);
}

/** A slab of the planes: a heightmap `size` across, its relief `depth` per unit of height, coloured by the planes. */
function slab(X, n, size, depth) {
    const nn = n * n;
    const hs = new Float32Array(nn);
    for (let i = 0; i < nn; i++) hs[i] = X[i] * depth;
    const mesh = bro.mesh.Mesh.heightmapGrid(hs, n, n, size / (n - 1));
    const colors = new Float32Array(nn * 4);
    for (let i = 0; i < nn; i++) {
        const [r, g, b] = srgbOf(X[nn + i], X[2 * nn + i], X[3 * nn + i]);
        colors.set([r * r, g * g, b * b, 1], 4 * i);
    }
    mesh.colors = colors;
    return mesh;
}

/**
 * The 3D view: the photoscan on the left, the generator's material on the
 * right, displaced slabs under a low raking sun. set(real, gen) replaces them
 * ({n, X} each, X as render writes it).
 */
export function createSlabView(canvas, { size = 1, depth = 0.025 } = {}) {
    const scene = canvas.getContext('scene');
    const sky = daylight(scene, { presets: { day: { ...SKY.afternoon, sun: { elevation: 38, heading: 300 } } }, pcf: 3 });
    sky.apply('day');
    let nodes = [];
    const gap = 0.06 * size;
    const view = {
        scene,
        clear() {
            for (const nd of nodes) nd.destroy();
            nodes = [];
        },
        set(real, gen) {
            for (const nd of nodes) nd.destroy();
            nodes = [];
            const place = (p, x) => nodes.push(scene.createMesh({ mesh: slab(p.X, p.n, size, depth), position: [x, 0, 0], roughness: 0.9, castsShadow: true, receivesShadow: true }));
            place(real, -(size + gap) / 2);
            place(gen, (size + gap) / 2);
            const aspect = canvas.width / canvas.height, fov = 30;
            const half = Math.atan(Math.tan((fov / 2) * Math.PI / 180) * aspect);
            const d = (size + gap / 2) / Math.tan(half) * 0.95 + size / 2;
            scene.setCamera({ fov, near: 0.01, far: 50, position: [0, 0.55 * d, 0.85 * d], target: [0, 0, -0.04 * size], up: [0, 1, 0] });
        },
    };
    return view;
}
