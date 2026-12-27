// ground.js — the sheet's ground on a canvas, at any scale: heights by tint, light and contour, woods, fields, the sea.
//
//   import { ground } from '/lib/atlas/ground.js';
//   const G = await ground(L);                   // L from land.js, wild as yet
//   whole(G.settle(places));                     // farmland round the places, woods elsewhere (lib/kit/steps.js whole: or in steps)
//   G.draw(canvas, { x, y, per });               // x, y km of the canvas's top left, `per` css px to a km
//
//   G.draw(canvas, view, { tilled: 0.5 });       // the fields half cleared
//
// Every pixel is worked out for its scale (ground.bk), so a map drawn nearer gains detail and nothing jumps.
let made = null;
const kernel = () => made ??= (async () => (await bro.kernel.compileAsync(await (await fetch('/lib/atlas/ground.bk')).text(), { file: 'ground.bk' })).kernel('k_ground'))();

export async function ground(L) {
    if (!bro.kernel.gpu) throw new Error('ground.js draws on the GPU, and this page has none');
    const k = await kernel(), { nx, ny, cell } = L, tamed = new Float32Array(nx * ny), some = new Float32Array(nx * ny);
    const z = bro.kernel.createBuffer(L.z), t = bro.kernel.createBuffer(some), view = bro.kernel.createBuffer(32), now = new Float32Array(8);
    let pixels = null, room = 0, shown = 0;
    return {
        tamed,
        /** How farmed the ground is: near a place, and where it is flat and low. */
        *settle(places) {
            for (const p of places) {
                const r = 2.2 + 3.2 * (p.size ?? 0.3), m = Math.ceil(2.4 * r / cell), cx = Math.round(p.x / cell), cy = Math.round(p.y / cell);
                for (let y = Math.max(0, cy - m); y <= Math.min(ny - 1, cy + m); y++) for (let x = Math.max(0, cx - m); x <= Math.min(nx - 1, cx + m); x++) { const d = Math.hypot(x * cell - p.x, y * cell - p.y), c = y * nx + x; tamed[c] = Math.max(tamed[c], Math.exp(-((d / r) ** 2)) * 1.25); }
            }
            for (let y = 0, c = 0; y < ny; y++) for (let x = 0; x < nx; x++, c++) { if (!x) yield; const s = L.slope(x * cell, y * cell), low = Math.exp(-Math.max(0, L.z[c] - 80) / 420); tamed[c] = Math.min(1, Math.max(tamed[c], 0.62 * low + 0.25 * L.noise(x * cell / 13, y * cell / 13, 2))) * Math.exp(-((s / 0.10) ** 2)); }
            shown = -1;
        },
        draw(canvas, { x, y, per }, { tilled = 1, dpr = canvas.width / (canvas.clientWidth || canvas.width) } = {}) {
            if (tilled !== shown) { for (let c = 0; c < some.length; c++) some[c] = tamed[c] * tilled; t.write(some); shown = tilled; }
            const n = canvas.width * canvas.height; if (n !== room) { pixels?.destroy(); pixels = bro.kernel.createBuffer(n * 4); room = n; }
            now.set([x, y, per, cell, dpr, 0, L.wide, L.high]); view.write(now);
            k.dispatch([canvas.width, canvas.height], z, t, pixels, view, [nx, ny]); canvas.getContext('kernel').present(pixels);
        },
        destroy() { for (const b of [z, t, view, pixels]) b?.destroy(); },
    };
}
