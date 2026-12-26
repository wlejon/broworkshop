// Shoal — the page: the water, the pointer, the box and one line of numbers.
// The fish and how they find each other are in shoal.js.

import { boot } from "/lib/kit/app.js";
import { $ } from "/lib/kit/dom.js";
import { toggleButton } from "/lib/kit/ui.js";
import { bindControl } from "/lib/kit/params.js";
import { world, WIDTH, SLAB, setCount, setCell, setDepth, step } from "/app/shoal.js";

boot();

const canvas = $('#view'), ctx = canvas.getContext('2d');
let scale = 1, paused = false, squares = false;

function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    canvas.width = w; canvas.height = h;
    scale = w / WIDTH;
    setDepth(h / scale);
}
window.addEventListener('resize', resize);

// --- pointer ------------------------------------------------------------------

const at = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, z: (e.clientY - r.top) / scale }; };
let dragging = false;
canvas.addEventListener('pointermove', (e) => {
    world.pointer = at(e);
    if (dragging) { world.box.x1 = world.pointer.x; world.box.z1 = world.pointer.z; }
});
canvas.addEventListener('pointerleave', () => { if (!dragging) world.pointer = null; });
canvas.addEventListener('pointerdown', (e) => {
    const p = at(e);
    dragging = true;
    canvas.setPointerCapture(e.pointerId);
    world.box = { x0: p.x, z0: p.z, x1: p.x, z1: p.z };
});
canvas.addEventListener('pointerup', (e) => {
    dragging = false;
    canvas.releasePointerCapture(e.pointerId);
    const b = world.box;
    if (b && Math.abs(b.x1 - b.x0) < 6 && Math.abs(b.z1 - b.z0) < 6) world.box = null;   // a click puts the box away
});

// --- controls -------------------------------------------------------------------

toggleButton('#pause', { labels: ['Pause', 'Go on'], onChange: (on) => { paused = on; } });
bindControl('#count', { out: '#countVal', onChange: setCount });
bindControl('#reach', { onChange: (v) => { world.reach = v; } });
bindControl('#squares', { onChange: (on) => { squares = on; $('#cellRow').hidden = !on; } });
bindControl('#cell', { onChange: setCell });

// --- picture --------------------------------------------------------------------

// Drawn in a few strokes: a colour for each band of depth, deeper ones dimmer.
const BANDS = ['#1f5a78', '#2f7f9a', '#49a7b8', '#7accd0'];
const paths = BANDS.map(() => []);

function strokeFish(ids, color, width) {
    const { px, pz, vx, vz } = world;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let k = 0; k < ids.length; k++) {
        const i = ids[k], x = px[i] * scale, y = pz[i] * scale, len = 0.075 * scale;
        ctx.moveTo(x, y);
        ctx.lineTo(x - vx[i] * len, y - vz[i] * len);
    }
    ctx.stroke();
}

function drawSquares() {
    const s = world.cell * scale;
    ctx.strokeStyle = 'rgba(120, 170, 200, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = s; x < canvas.width; x += s) { ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); }
    for (let y = s; y < canvas.height; y += s) { ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); }
    ctx.stroke();
}

function circle(x, z, r) { ctx.beginPath(); ctx.arc(x * scale, z * scale, r * scale, 0, Math.PI * 2); }

function draw() {
    const w = world;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (squares) drawSquares();

    w.jellies.forEach((j, i) => {
        const near = w.nearJellies.includes(i);
        circle(j.x, j.z, j.r);
        ctx.fillStyle = near ? 'rgba(255, 150, 110, 0.24)' : 'rgba(170, 190, 255, 0.07)';
        ctx.fill();
        ctx.strokeStyle = near ? '#ff966e' : 'rgba(170, 190, 255, 0.28)';
        ctx.lineWidth = near ? 2 : 1;
        ctx.stroke();
    });

    ctx.lineCap = 'round';
    for (const p of paths) p.length = 0;
    for (let i = 0; i < w.count; i++) paths[Math.min(3, ((w.py[i] + SLAB) / (2 * SLAB) * 4) | 0)].push(i);
    paths.forEach((ids, b) => strokeFish(ids, BANDS[b], (1.6 + b * 0.5) * Math.max(0.8, scale)));
    if (w.inBox.length) strokeFish(w.inBox, '#ffd166', 3);
    if (w.near.length) strokeFish(w.near, '#a8ffc8', 3);

    if (w.box) {
        const b = w.box, x = Math.min(b.x0, b.x1) * scale, y = Math.min(b.z0, b.z1) * scale;
        const bw = Math.abs(b.x1 - b.x0) * scale, bh = Math.abs(b.z1 - b.z0) * scale;
        ctx.fillStyle = 'rgba(255, 209, 102, 0.07)';
        ctx.fillRect(x, y, bw, bh);
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x, y, bw, bh);
    }
    if (w.pointer) {
        const p = w.pointer, n = w.nearest;
        ctx.strokeStyle = '#a8ffc8';
        ctx.lineWidth = 1.5;
        circle(p.x, p.z, w.reach);
        ctx.stroke();
        if (n >= 0) {
            ctx.strokeStyle = '#ffffff';
            ctx.beginPath(); ctx.moveTo(p.x * scale, p.z * scale); ctx.lineTo(w.px[n] * scale, w.pz[n] * scale); ctx.stroke();
        }
    }
}

// --- line of numbers --------------------------------------------------------------

function say() {
    const w = world, parts = [];
    if (w.pointer) parts.push(`${w.near.length} near the pointer`);
    if (w.box) parts.push(`${w.inBox.length} in the box`);
    $('#found').textContent = parts.join(' · ') || 'Point at the shoal, or drag a box';
    const times = w.findMs > 0 ? w.bruteMs / w.findMs : 0;
    $('#cost').textContent = times >= 1.5
        ? `Every fish finds its neighbors in ${w.findMs.toFixed(1)} ms, ${times.toFixed(0)}× quicker than asking them all` : '';
}

let last = performance.now(), n = 0;
function frame() {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    step(paused ? 0 : dt);
    draw();
    if (n++ % 12 === 0) say();
    requestAnimationFrame(frame);
}

resize();
setCount(+$('#count').value);
requestAnimationFrame(frame);
