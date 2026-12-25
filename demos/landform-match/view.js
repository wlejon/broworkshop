// view.js — drawing: a tile as a shaded relief map, the statistics the fit
// compares (the real tile's against the generator's), and both tiles as
// terrain in one 3D scene.
import { fitCanvas } from "/lib/kit/gauges.js";
import { SKY, daylight } from "/lib/kit/sky.js";
import { NH, NS, NC, NR, SCALES, anisotropy } from "/lib/match/terrain_fit.js";

// Land by height and steepness: low ground, higher ground, bare rock where
// it is steep, snow high and not too steep; water where it lies flat at 0.
export function landColor(h, slope, water) {
    if (water) return [0.09, 0.2, 0.32];
    const t = Math.min(1, Math.max(0, h / 3.5));
    const rock = Math.min(1, Math.max(0, (slope - 0.35) / 0.4));
    const snow = Math.min(1, Math.max(0, (h - 4.6) / 0.6)) * (1 - Math.min(1, Math.max(0, (slope - 0.7) / 0.4)));
    const over = (low, stone) => { const v = low + (stone - low) * rock; return v + (0.93 - v) * snow; };
    return [over(0.3 + 0.25 * t, 0.42), over(0.33 + 0.12 * t, 0.4), over(0.2 + 0.12 * t, 0.38)];
}

export function slopeAt(H, n, cell, x, y) {
    const a = (xx, yy) => H[Math.min(n - 1, Math.max(0, yy)) * n + Math.min(n - 1, Math.max(0, xx))];
    const gx = (a(x + 1, y) - a(x - 1, y)) / (2 * cell), gy = (a(x, y + 1) - a(x, y - 1)) / (2 * cell);
    return [gx, gy];
}

export function isWater(H, n, x, y) {
    const v = H[y * n + x];
    if (Math.abs(v) > 0.003) return false;
    const a = (xx, yy) => H[Math.min(n - 1, Math.max(0, yy)) * n + Math.min(n - 1, Math.max(0, xx))];
    return Math.abs(a(x + 1, y) - v) < 1e-3 && Math.abs(a(x, y + 1) - v) < 1e-3;
}

/** Heights (n * n, km, row 0 north) as a relief map, lit from the north-west, relief exaggerated twice. */
export function drawMap(canvas, H, n, cell, caption) {
    const { ctx, w, h } = fitCanvas(canvas);
    ctx.fillStyle = '#0d1116';
    ctx.fillRect(0, 0, w, h);
    if (!H) return;
    const img = new ImageData(n, n);
    const L = [-0.5, -0.5, 0.7071];
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            let [gx, gy] = slopeAt(H, n, cell, x, y);
            const c = landColor(H[y * n + x], Math.hypot(gx, gy), isWater(H, n, x, y));
            gx *= 2; gy *= 2;
            const lit = (-gx * L[0] - gy * L[1] + L[2]) / Math.sqrt(gx * gx + gy * gy + 1);
            const shade = Math.min(1.3, Math.max(0.25, 0.25 + 0.75 * lit / L[2]));
            const o = 4 * (y * n + x);
            img.data[o] = Math.min(255, 255 * c[0] * shade);
            img.data[o + 1] = Math.min(255, 255 * c[1] * shade);
            img.data[o + 2] = Math.min(255, 255 * c[2] * shade);
            img.data[o + 3] = 255;
        }
    }
    const tmp = document.createElement('canvas');
    tmp.width = n;
    tmp.height = n;
    tmp.getContext('2d').putImageData(img, 0, 0);
    const size = Math.min(w, h - 20);
    const ox = (w - size) / 2;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(tmp, ox, 18, size, size);
    ctx.fillStyle = '#cfd8e3';
    ctx.font = '12px system-ui';
    ctx.fillText(caption, ox, 13);
}

/** The real tile's statistics as grey bars, the generator's as a line; then the grain of each. */
export function drawStats(canvas, target, gen, bins, color = '#6ec3ff') {
    const { ctx, w, h } = fitCanvas(canvas);
    ctx.fillStyle = '#10151b';
    ctx.fillRect(0, 0, w, h);
    const T = target.stats, G = gen && gen.stats;
    const panels = [
        ['heights', T.H, G && G.H, (b) => (bins.h0 + b * bins.dh).toFixed(1) + ' km', NH],
        ...SCALES.map((s, k) => [`slope over ${s} cell${s > 1 ? 's' : ''}`, T.S[k], G && G.S[k], (b) => '10^' + (bins.l0 + b * bins.dl).toFixed(1), NS]),
        ...[0, 1].map((k) => [`curvature over ${SCALES[k]} cell${k ? 's' : ''}: ridges left, hollows right`, T.C[k], G && G.C[k], (b) => (bins.c0 + b * bins.dc).toFixed(1), NC]),
        ...[0, 1].map((k) => [`slope over ${SCALES[k]} / over ${SCALES[k + 1]}: wide where the land steps`, T.R[k], G && G.R[k], (b) => '10^' + (bins.r0 + b * bins.dr).toFixed(1), NR]),
    ];
    const gh = 70;
    const ph = (h - gh - 6) / panels.length;
    panels.forEach(([label, A, B, fmt, n], p) => {
        const y0 = 4 + p * ph, top = y0 + 14, bot = y0 + ph - 14;
        const max = Math.max(...A, ...(B || [0])) || 1;
        const bw = (w - 16) / n;
        ctx.fillStyle = '#9aa7b4';
        ctx.font = '11px system-ui';
        ctx.fillText(label, 8, y0 + 10);
        ctx.fillStyle = '#3a4656';
        for (let b = 0; b < n; b++) {
            const bh = (A[b] / max) * (bot - top);
            ctx.fillRect(8 + b * bw + 1, bot - bh, bw - 2, bh);
        }
        if (B) {
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let b = 0; b < n; b++) {
                const x = 8 + (b + 0.5) * bw, y = bot - (B[b] / max) * (bot - top);
                if (b) ctx.lineTo(x, y); else ctx.moveTo(x, y);
            }
            ctx.stroke();
        }
        ctx.fillStyle = '#6b7785';
        ctx.fillText(fmt(0), 8, bot + 11);
        ctx.textAlign = 'right';
        ctx.fillText(fmt(n), w - 8, bot + 11);
        ctx.textAlign = 'left';
    });
    // Grain: the slopes' structure tensor as an axis, its length how much the land runs one way.
    const y0 = h - gh;
    ctx.fillStyle = '#9aa7b4';
    ctx.fillText('grain: which way the slopes face, and how strongly', 8, y0 + 10);
    const drawAxis = (J, cx, stroke, label) => {
        const [a0, a1] = anisotropy(J);
        const m = Math.hypot(a0, a1), th = Math.atan2(a1, a0) / 2;
        const r = 26 * Math.max(0.08, m);
        const cy = y0 + 40;
        ctx.strokeStyle = '#2a3440';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, 26, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx - r * Math.cos(th), cy - r * Math.sin(th));
        ctx.lineTo(cx + r * Math.cos(th), cy + r * Math.sin(th));
        ctx.stroke();
        ctx.fillStyle = '#9aa7b4';
        ctx.fillText(`${label} ${m.toFixed(2)}`, cx + 32, cy + 4);
    };
    drawAxis(T.J, 40, '#9aa7b4', 'real');
    if (G) drawAxis(G.J, 40 + w / 2, color, 'generator');
}

/** A terrain mesh of heights (n * n, km, row 0 north) `size` km across, coloured as the maps are. */
function terrainMesh(H, n, size, exaggerate) {
    const cell = size / (n - 1);
    const hs = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) hs[i] = H[i] * exaggerate;
    const mesh = bro.mesh.Mesh.heightmapGrid(hs, n, n, cell);
    const colors = new Float32Array(n * n * 4);
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            const [gx, gy] = slopeAt(H, n, cell, x, y);
            const c = landColor(H[y * n + x], Math.hypot(gx, gy), isWater(H, n, x, y));
            colors.set([c[0] * c[0], c[1] * c[1], c[2] * c[2], 1], 4 * (y * n + x));
        }
    }
    mesh.colors = colors;
    return mesh;
}

/**
 * The 3D view: the real tile on the left, the generator's on the right, in
 * one scene under one sun, a world unit a km. set(real, gen) replaces the
 * terrain ({n, cell, heights} each) and frames it.
 */
export function createTerrainView(canvas, { exaggerate = 2 } = {}) {
    const scene = canvas.getContext('scene');
    const sky = daylight(scene, { presets: { day: { ...SKY.afternoon, sun: { elevation: 22, heading: 235 } } }, pcf: 3 });
    sky.apply('day');
    let nodes = [];
    let size = 100, gap = 6;
    const view = {
        scene, sky,
        set(real, gen) {
            for (const nd of nodes) nd.destroy();
            nodes = [];
            size = real.n * real.cell;
            gap = 0.06 * size;
            view.look(canvas.width / canvas.height);
            // heightmapGrid centres the grid on its origin.
            const place = (t, x) => {
                if (!t) return;
                const mesh = terrainMesh(t.heights, t.n, size, exaggerate);
                nodes.push(scene.createMesh({ mesh, position: [x, 0, 0], roughness: 0.95, castsShadow: true, receivesShadow: true }));
            };
            place(real, -(size + gap) / 2);
            place(gen, (size + gap) / 2);
        },
        clear() {
            for (const nd of nodes) nd.destroy();
            nodes = [];
        },
        // From the south, far enough back that both tiles fit the width at this aspect.
        look(aspect = 2) {
            const fov = 32, half = Math.atan(Math.tan((fov / 2) * Math.PI / 180) * aspect);
            const d = (size + gap / 2) / Math.tan(half) * 0.92 + size / 2;
            scene.setCamera({ fov, near: 0.5, far: 4000, position: [0, 0.36 * d, d], target: [0, 0, -0.12 * size], up: [0, 1, 0] });
        },
    };
    return view;
}
