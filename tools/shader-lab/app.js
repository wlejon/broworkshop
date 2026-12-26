// tools/shader-lab/app.js — live brokernel editor: the source's main_image
// kernel drawn over the canvas every frame (kernel-runtime.js).
import { KernelRuntime } from './kernel-runtime.js';
import { ShaderEditor } from './editor.js';
import { SLIDERS } from './presets.js';
import { boot } from "/lib/kit/app.js";
import { $, clear, ids } from "/lib/kit/dom.js";
import { fpsMeter, toggleButton } from "/lib/kit/ui.js";
import { params, bindControl } from "/lib/kit/params.js";

boot();

const dom = ids('viewCanvas', 'presetSelect', 'compileBtn', 'formatBtn', 'shaderCode',
                'logOutput', 'playBtn', 'resetTimeBtn', 'badgeFps', 'badgeRes');

// The kernel's param.x .. param.w, edited in the panel under the viewport:
// a slider for each the source reads, named by the example it came from.
const uniforms = { param1: 1.0, param2: 0, param3: 0.5, param4: 1.0 };
const RANGES = {
    x: ['param1', { min: 0, max: 5,  step: 0.05 }],
    y: ['param2', { min: 0, max: 10, step: 0.1 }],
    z: ['param3', { min: 0, max: 1,  step: 0.01 }],
    w: ['param4', { min: 0, max: 2,  step: 0.05 }],
};
let shown = '', from = '';
function showSliders(code, example) {
    if (example !== from) uniforms.param2 = example === 'raymarch' ? 0 : 3;
    from = example;
    const source = code.replace(/\/\/.*/g, '');
    const used = [...'xyzw'].filter((c) => new RegExp('\\bparam\\.' + c + '\\b').test(source));
    if (example + used === shown) return;
    shown = example + used;
    const spec = {};
    for (const c of used) spec[RANGES[c][0]] = { ...RANGES[c][1], label: SLIDERS[example][c] || 'param.' + c, fmt: (v) => v.toFixed(2) };
    params(clear($('#uniforms')), uniforms, spec);
    $('#uniforms').hidden = !used.length;
    resize();
}

let elapsedTime = 0;
let lastFrameTime = performance.now();
let resolutionScale = 1.0;
const mouse = [0, 0, 0, 0];   // [currX, currY, clickX, clickY]
let mouseDown = false;
const fps = fpsMeter();

let runtime;
try {
    runtime = new KernelRuntime(dom.viewCanvas);
} catch (err) {
    console.error('Failed to start the kernel runtime:', err);
}

if (runtime) {
    new ShaderEditor(dom, (code, example) => {
        const res = runtime.setSource(code);
        if (res.success) showSliders(code, example);
        return res;
    });

    const playing = toggleButton(dom.playBtn, { on: true, labels: ['▶ Go on', '⏸ Pause'] });
    dom.resetTimeBtn.addEventListener('click', () => { elapsedTime = 0; });
    bindControl('#scaleSelect', { onChange: (v) => { resolutionScale = parseFloat(v) || 1.0; resize(); } });

    // Mouse tracking for `mouse` (origin bottom-left, like `frag`).
    const toCanvas = (e) => {
        const rect = dom.viewCanvas.getBoundingClientRect();
        return [e.clientX - rect.left, rect.height - (e.clientY - rect.top)];
    };
    dom.viewCanvas.addEventListener('mousedown', (e) => {
        mouseDown = true;
        const [x, y] = toCanvas(e);
        mouse[0] = mouse[2] = x;
        mouse[1] = mouse[3] = y;
    });
    window.addEventListener('mousemove', (e) => {
        if (!mouseDown) return;
        [mouse[0], mouse[1]] = toCanvas(e);
    });
    window.addEventListener('mouseup', () => { mouseDown = false; mouse[2] = mouse[3] = 0; });
    window.addEventListener('resize', resize);
    resize();

    const loop = (now) => {
        const dt = Math.min(0.1, (now - lastFrameTime) * 0.001);
        lastFrameTime = now;
        if (playing.on) elapsedTime += dt;
        dom.badgeFps.textContent = Math.round(fps.tick()) + ' fps';
        runtime.render({ time: elapsedTime, mouse, ...uniforms });
        requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
}

function resize() {
    const dpr = window.devicePixelRatio || 1;
    const rect = dom.viewCanvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
        const w = Math.round(rect.width * dpr * resolutionScale);
        const h = Math.round(rect.height * dpr * resolutionScale);
        dom.viewCanvas.width = w;
        dom.viewCanvas.height = h;
        dom.badgeRes.textContent = `${w} × ${h}`;
    }
}
