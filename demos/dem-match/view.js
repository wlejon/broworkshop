// view.js — drawing: a field as a shaded relief map (equirectangular, north
// up), and the histograms the fit compares, the real body's against the
// generator's.
import { fitCanvas } from "/lib/kit/gauges.js";
import { NX, NY, NH, NS, NC, FS, SCALES } from "/app/calibrate.js";

// Elevation colours: sea floor blues (when the body has sea), then land from
// low green-grey through tan to pale high ground.
const LAND = [[0, [70, 96, 70]], [0.25, [120, 128, 88]], [0.5, [164, 146, 104]], [0.75, [190, 172, 150]], [1, [236, 232, 226]]];
const SEA = [[0, [14, 30, 66]], [0.7, [34, 74, 128]], [1, [78, 132, 178]]];
const BARE = [[0, [52, 50, 52]], [0.5, [128, 120, 112]], [1, [222, 214, 204]]];

function ramp(stops, t) {
    t = Math.min(1, Math.max(0, t));
    for (let i = 1; i < stops.length; i++) {
        if (t <= stops[i][0]) {
            const [t0, a] = stops[i - 1], [t1, b] = stops[i];
            const u = (t - t0) / (t1 - t0);
            return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
        }
    }
    return stops[stops.length - 1][1];
}

/**
 * A field (FS features per cell, height first, row 0 south) as a relief map
 * on `canvas`: coloured by height over the bins' range, hill-shaded from the
 * north-west with the relief exaggerated `exaggerate` times.
 */
export function drawMap(canvas, field, bins, { sea = false, caption = '', radius = 6371, exaggerate = 40 } = {}) {
    const { ctx, w, h } = fitCanvas(canvas);
    ctx.fillStyle = '#0d1116';
    ctx.fillRect(0, 0, w, h);
    if (!field) return;
    const img = new ImageData(NX, NY);
    const lo = bins.h0, hi = bins.h0 + NH * bins.dh;
    const H = (x, y) => field[FS * (Math.min(NY - 1, Math.max(0, y)) * NX + ((x + NX) % NX))];
    const cellY = (radius * Math.PI) / NY;
    const L = [-0.5, 0.5, 0.7071];
    for (let y = 0; y < NY; y++) {
        const lat = ((y + 0.5) / NY) * Math.PI - Math.PI / 2;
        const cellX = Math.max(0.05, Math.cos(lat)) * (radius * 2 * Math.PI) / NX;
        for (let x = 0; x < NX; x++) {
            const v = H(x, y);
            let c;
            if (sea) c = v < 0 ? ramp(SEA, (v - lo) / (0 - lo)) : ramp(LAND, v / Math.max(1e-3, hi));
            else c = ramp(BARE, (v - lo) / (hi - lo));
            const gx = exaggerate * (H(x + 1, y) - H(x - 1, y)) / (2 * cellX);
            const gy = exaggerate * (H(x, y + 1) - H(x, y - 1)) / (2 * cellY);
            const n = 1 / Math.sqrt(gx * gx + gy * gy + 1);
            const lit = (-gx * L[0] - gy * L[1] + L[2]) * n;
            const shade = Math.min(1.25, Math.max(0.3, 0.3 + 0.7 * lit / L[2]));
            const o = 4 * ((NY - 1 - y) * NX + x);
            img.data[o] = Math.min(255, c[0] * shade);
            img.data[o + 1] = Math.min(255, c[1] * shade);
            img.data[o + 2] = Math.min(255, c[2] * shade);
            img.data[o + 3] = 255;
        }
    }
    const tmp = document.createElement('canvas');
    tmp.width = NX;
    tmp.height = NY;
    tmp.getContext('2d').putImageData(img, 0, 0);
    const scale = Math.min(w / NX, (h - 22) / NY);
    const dw = NX * scale, dh = NY * scale, ox = (w - dw) / 2, oy = 20;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(tmp, ox, oy, dw, dh);
    ctx.fillStyle = '#cfd8e3';
    ctx.font = '12px system-ui';
    ctx.fillText(caption, ox, 14);
}

/** Target histograms as grey bars, the generator's as a coloured line, per panel. */
export function drawHistograms(canvas, target, gen, bins, color = '#6ec3ff') {
    const { ctx, w, h } = fitCanvas(canvas);
    ctx.fillStyle = '#10151b';
    ctx.fillRect(0, 0, w, h);
    const panels = [
        ['heights', target.H, gen && gen.H, (b) => (bins.h0 + b * bins.dh).toFixed(1) + ' km', NH],
        ...SCALES.map((s, k) => [`slope over ${s} cell${s > 1 ? 's' : ''}`, target.S[k], gen && gen.S[k],
                                  (b) => '10^' + (bins.l0 + b * bins.dl).toFixed(1), NS]),
        ...target.C.map((_, k) => [`curvature over ${SCALES[k]} cell${k ? 's' : ''} : rims left, bowls right`, target.C[k], gen && gen.C[k],
                                   (b) => (bins.c0 + b * bins.dc).toFixed(1), NC]),
    ];
    const ph = (h - 6) / panels.length;
    panels.forEach(([label, T, G, fmt, n], p) => {
        const y0 = 4 + p * ph, top = y0 + 14, bot = y0 + ph - 16;
        const max = Math.max(...T, ...(G || [0])) || 1;
        const bw = (w - 16) / n;
        ctx.fillStyle = '#9aa7b4';
        ctx.font = '11px system-ui';
        ctx.fillText(label, 8, y0 + 10);
        for (let b = 0; b < n; b++) {
            const bh = (T[b] / max) * (bot - top);
            ctx.fillStyle = '#3a4656';
            ctx.fillRect(8 + b * bw + 1, bot - bh, bw - 2, bh);
        }
        if (G) {
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let b = 0; b < n; b++) {
                const x = 8 + (b + 0.5) * bw, y = bot - (G[b] / max) * (bot - top);
                if (b) ctx.lineTo(x, y); else ctx.moveTo(x, y);
            }
            ctx.stroke();
        }
        ctx.fillStyle = '#6b7785';
        ctx.fillText(fmt(0), 8, bot + 12);
        ctx.textAlign = 'right';
        ctx.fillText(fmt(n), w - 8, bot + 12);
        ctx.textAlign = 'left';
    });
}
