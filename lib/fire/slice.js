// slice.js — a look inside a fire's gas (gas.js): the grid's middle plane,
// standing, drawn as panels side by side: heat, fuel, soot, oxygen spent,
// the pale smoke, and the speed up. For tools and tests, not the scene.

const ramp = (t) => {
    // Black, red, orange, yellow, white: a heat's colours, near enough to read.
    t = Math.max(0, Math.min(1, t));
    return [255 * Math.min(1, 3 * t), 255 * Math.max(0, Math.min(1, 3 * t - 1)), 255 * Math.max(0, 3 * t - 2)];
};
const signed = (t) => (t >= 0 ? [255 * Math.min(1, t), 64 * Math.min(1, t), 0] : [0, 96 * Math.min(1, -t), 255 * Math.min(1, -t)]);

export const PANELS = [
    { name: 'heat 0-2000 K', at: (g) => g[0] / 1.7, color: ramp },
    { name: 'fuel 0-0.3', at: (g) => g[1] / 0.3, color: ramp },
    { name: 'soot sqrt, 0-0.01', at: (g) => Math.sqrt(g[2] / 0.01), color: ramp },
    { name: 'O2 spent', at: (g) => g[3], color: ramp },
    { name: 'pale smoke sqrt 0-0.01', at: (g, v) => Math.sqrt(Math.max(0, v[3]) / 0.01), color: ramp },
    { name: 'up -4..+4 m/s', at: (g, v) => v[1] / 4, color: signed },
];

/** Draw the gas's middle plane into a canvas 2D context at (x0, y0), `scale` px a cell; returns the width drawn. */
export function drawSlice(ctx, gas, x0 = 0, y0 = 0, scale = 3) {
    const [NX, NY, NZ] = gas.size, g = gas.readGas(), v = gas.readVel(), z = NZ >> 1;
    const img = ctx.createImageData(NX * PANELS.length + PANELS.length - 1, NY);
    for (const [p, panel] of PANELS.entries()) {
        for (let y = 0; y < NY; y++) {
            for (let x = 0; x < NX; x++) {
                const i = 4 * (x + NX * (y + NY * z));
                const c = panel.color(panel.at(g.subarray(i, i + 4), v.subarray(i, i + 4)));
                const o = 4 * ((NY - 1 - y) * img.width + p * (NX + 1) + x);
                img.data.set([c[0], c[1], c[2], 255], o);
            }
        }
    }
    // Drawn small, then scaled up without smoothing.
    const small = document.createElement('canvas');
    small.width = img.width; small.height = img.height;
    small.getContext('2d').putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, x0, y0, img.width * scale, img.height * scale);
    return img.width * scale;
}
