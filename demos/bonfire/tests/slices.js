// slices.js — the burner's gas (gas.js) seen inside at a few moments, as an image:
//   bro-headless demos/bonfire demos/bonfire/tests/slices.js -- [out=path.png] [at=1.5,4,4.2] [meter.js's arguments]
import { createGas } from "/lib/fire/gas.js";
import { drawSlice, PANELS } from "/lib/fire/slice.js";
import { parseArgs, burnerSources } from "/lib/fire/burner.js";

const { opts, knobs } = parseArgs(globalThis.scriptArgs, { out: 'demos/bonfire/tests/out/slices.png', at: '1.5,4,4.2' });
const gas = await createGas({ cell: opts.cell, knobs });
const sources = burnerSources(gas, opts);

const times = String(opts.at).split(',').map(Number), scale = 2;
const [NX, NY] = gas.size, rowH = NY * scale + 18;
const canvas = document.createElement('canvas');
canvas.id = 'slices';
canvas.setAttribute('width', String((NX * PANELS.length + PANELS.length) * scale + 50));
canvas.setAttribute('height', String(rowH * times.length + 20));
// Over the page, at its top left: appended below the fire's full-window view
// it would start past the viewport, and a capture of it would have nothing.
canvas.style.cssText = 'display:block;position:fixed;left:0;top:0;z-index:100';
document.body.appendChild(canvas);
flush();
const ctx = canvas.getContext('2d');
ctx.fillStyle = '#222'; ctx.fillRect(0, 0, canvas.width, canvas.height);
ctx.font = '11px sans-serif'; ctx.fillStyle = '#ddd';
PANELS.forEach((p, i) => ctx.fillText(p.name, 4 + i * (NX + 1) * scale, 12));
let t = 0;
for (const [row, until] of times.entries()) {
    while (t < until - 1e-6) { gas.step(1 / 60, sources); t += 1 / 60; }
    drawSlice(ctx, gas, 4, 18 + row * rowH, scale);
    ctx.fillStyle = '#ddd'; ctx.fillText(`${t.toFixed(1)} s`, canvas.width - 40, 30 + row * rowH);
}
flush();
screenshot(opts.out, '#slices');
console.log(`wrote ${opts.out}`);
