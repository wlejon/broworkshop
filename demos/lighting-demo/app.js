// Lighting Lab — bro.scene's PBR lighting on a roughness sweep: two rows of
// spheres (dielectric in front, metal behind, roughness 0.05 -> 0.95 left to
// right) under an HDR sky's image-based light, a shadow-casting sun, three
// orbiting point lights and a sweeping spot. A light rig picks which of them
// burn; any light's icon can be grabbed with bro.gizmo (a directional light
// rotates, a point or spot light moves). Tests drive the page through its
// controls.

import { boot } from "/lib/kit/app.js";
import { segmented } from "/lib/kit/ui.js";
import { bindControl } from "/lib/kit/params.js";
import { sceneViewport, orbitRotation } from "/lib/kit/viewport3d.js";
import { hdriPath } from "/lib/kit/sky.js";

const app = boot();

// Orbit camera around the sphere rows. Right-drag orbits, middle-drag pans,
// wheel zooms; left-click stays free for the light-icon picker below.
const vp = sceneViewport('#stage', {
    orbit:    { target: [0, 0.5, 0], dist: 8.6, fov: 45, near: 0.1, far: 300, rot: orbitRotation(0.3, -0.36) },
    controls: { minDist: 0.5 },
});
const { canvas, scene } = vp;

scene.setAmbient([0.03, 0.03, 0.035]);
scene.setToneMap({ mode: 'aces' });
// The HDR sky is bright against these lights: start 1.5 stops down.
scene.setExposure({ compensation: -1.5 });
scene.setMSAA?.(4);
scene.showLightIcons = true;

// A dark stage: a rough slate floor, so the spheres and their shadows read.
scene.createMesh({
    mesh: 'plane', halfW: 14, halfD: 14, y: 0,
    color: '#26292d', metallic: 0.0, roughness: 0.85, receivesShadow: true,
});

const N = 7, spacing = 1.3, xStart = -((N - 1) * spacing) / 2;
const rows = { dielectric: [], metal: [] };
for (let i = 0; i < N; ++i) {
    const roughness = 0.05 + (i / (N - 1)) * 0.9;
    const common = { mesh: 'sphere', radius: 0.5, segments: 48, rings: 32, x: xStart + i * spacing, y: 0.5, roughness, castsShadow: true, receivesShadow: true };
    rows.dielectric.push(scene.createMesh({ ...common, z: 1.2, color: '#d06050', metallic: 0.0 }));
    // Metal: the base colour tints the reflection (F0 = base colour).
    rows.metal.push(scene.createMesh({ ...common, z: -1.2, color: '#e0c060', metallic: 1.0 }));
}

// A glowing emissive bar behind the spheres: a light the metals mirror.
scene.createMesh({
    mesh: 'box', halfW: 5, halfH: 0.06, halfD: 0.06, x: 0, y: 2.2, z: -3,
    color: '#ffffff', emissive: 3.0, emissiveColor: [0.5, 0.8, 1.0], metallic: 0.0, roughness: 1.0,
});

// --- Lights ----------------------------------------------------------------

const sun = scene.createLight({
    type: 'directional', name: 'sun',
    position: [-4, 4.5, 2],              // the icon's place; a directional light is infinitely far
    direction: [-0.4, -1.0, -0.3],
    color: [1.0, 0.98, 0.92], intensity: 3.0, castsShadow: true,
});
const points = [[1.0, 0.2, 0.2], [0.2, 1.0, 0.3], [0.3, 0.5, 1.0]].map((color, i) => scene.createLight({
    type: 'point', name: ['red', 'green', 'blue'][i], position: [0, 1.5, 0], color, intensity: 12, range: 5,
}));
const spot = scene.createLight({
    type: 'spot', name: 'spot', position: [0, 5, 0], direction: [0, -1, 0],
    color: [1.0, 0.9, 0.6], intensity: 40, range: 10, innerAngle: 0.25, outerAngle: 0.45,
});

// Which lights each rig burns (the sun's own slider sets its strength).
const RIGS = {
    sun:  { label: 'Sun', points: false, spot: false },
    rgb:  { label: 'RGB orbit', points: true, spot: false },
    spot: { label: 'Spot sweep', points: false, spot: true },
    all:  { label: 'Everything', points: true, spot: true },
};
let sunLevel = 3.0;
function applyRig(key) {
    const r = RIGS[key];
    for (const p of points) p.intensity = r.points ? 12 : 0;
    spot.intensity = r.spot ? 40 : 0;
    sun.intensity = sunLevel;
}

// --- Selection + gizmo -----------------------------------------------------

let selected = null;
const selInfo = document.getElementById('selInfo');

function attachGizmoFor(node, kind) {
    selected = node;
    selInfo.textContent = node ? `${node.name || 'light #' + node.id} (${kind}): drag the handles` : 'Click a light icon to grab it.';
    if (!node) { bro.gizmo.detach(); return; }
    if (kind === 'directional') {
        // The direction turned by each rotation delta (q * d * q^-1).
        bro.gizmo.setMode('rotate');
        bro.gizmo.attach({
            position:    () => [node.x, node.y, node.z],
            orientation: () => [0, 0, 0, 1],
            rotate: (qx, qy, qz, qw) => {
                const d = node.direction;
                const ix =  qw * d[0] + qy * d[2] - qz * d[1];
                const iy =  qw * d[1] + qz * d[0] - qx * d[2];
                const iz =  qw * d[2] + qx * d[1] - qy * d[0];
                const iw = -qx * d[0] - qy * d[1] - qz * d[2];
                node.direction = [
                    ix * qw - iw * qx - iy * qz + iz * qy,
                    iy * qw - iw * qy - iz * qx + ix * qz,
                    iz * qw - iw * qz - ix * qy + iy * qx,
                ];
            },
        });
    } else {
        bro.gizmo.setMode('translate');
        bro.gizmo.attach({
            position: () => [node.x, node.y, node.z],
            translate: (dx, dy, dz) => { node.x += dx; node.y += dy; node.z += dz; },
        });
    }
}

function pickLightAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const ray = scene.unprojectLocal(clientX - rect.left, clientY - rect.top);
    const hit = ray && scene.raycast(ray.origin, ray.dir, 100);
    return hit ? hit.node : null;
}

canvas.addEventListener('mousedown', (ev) => {
    if (ev.button !== 0 || bro.gizmo.dragging) return;
    const node = pickLightAt(ev.clientX, ev.clientY);
    if (!node) { if (selected) attachGizmoFor(null); return; }
    if (node.type === 'light') attachGizmoFor(node, node.kind);
});
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') attachGizmoFor(null); });

// --- Panel -----------------------------------------------------------------

segmented('#tonemap', { aces: 'ACES', reinhard: 'Reinhard', linear: 'Linear' },
    { value: 'aces', onChange: (mode) => scene.setToneMap({ mode, gamma: 2.2 }) });
bindControl('#exposure', { out: '#exposureVal', fmt: (v) => (v >= 0 ? '+' : '') + v.toFixed(1) + ' EV',
    onChange: (v) => scene.setExposure({ compensation: v }) });
bindControl('#sun', { out: '#sunVal', fmt: (v) => v.toFixed(1), onChange: (v) => { sunLevel = v; sun.intensity = v; } });
bindControl('#ambient', { out: '#ambientVal', fmt: (v) => v.toFixed(3), onChange: (a) => scene.setAmbient([a, a, a]) });
const hdri = bindControl('#hdri', { onChange: () => applyEnvironment() });
const iblIntensity = bindControl('#iblIntensity', { out: '#iblIntensityVal',
    onChange: (v) => { if (hdri.value) scene.setEnvironment({ intensity: v }); } });
const iblRotation = bindControl('#iblRotation', { out: '#iblRotationVal',
    onChange: (v) => { if (hdri.value) scene.setEnvironment({ rotation: v }); } });
bindControl('#showIcons', { onChange: (on) => { scene.showLightIcons = on; if (!on) attachGizmoFor(null); } });
bindControl('#shadows', { onChange: (on) => { sun.castsShadow = on; } });
const animateLights = bindControl('#animate');
segmented('#rig', Object.fromEntries(Object.entries(RIGS).map(([k, r]) => [k, r.label])),
    { value: 'rgb', onChange: applyRig });
applyRig('rgb');
for (const key of ['dielectric', 'metal']) {
    document.getElementById(key).addEventListener('input', (ev) => {
        for (const n of rows[key]) n.setMaterial({ color: ev.target.value });
    });
}

// The committed 2k panoramas first, then other resolutions the download
// script may have fetched beside them.
const envStatus = document.getElementById('envStatus');
const HDRI_RES_ORDER = ['2k', '4k', '1k', '8k'];
function applyEnvironment() {
    const slug = hdri.value;
    if (!slug) {
        scene.setEnvironment(null);
        envStatus.textContent = '';
        return;
    }
    const opts = { intensity: iblIntensity.value, rotation: iblRotation.value };
    for (const res of HDRI_RES_ORDER) {
        if (scene.setEnvironment({ ...opts, hdr: hdriPath(slug, res) })) {
            envStatus.textContent = `loaded ${res}`;
            envStatus.className = 'help ok';
            return;
        }
    }
    envStatus.textContent = 'HDRI missing: run lib/kit/hdri/download.sh';
    envStatus.className = 'help warn';
}
applyEnvironment();

// --- Animation --------------------------------------------------------------
// The lights hold still while one is grabbed, so the gizmo can move it.
let t = 0;
vp.onFrame((dt) => {
    if (!animateLights.value || selected) return;
    t += dt;
    const r = 2.5;
    points.forEach((p, i) => {
        const a = t * 0.9 + i * Math.PI * 2 / 3;
        p.x = Math.cos(a) * r;
        p.z = Math.sin(a) * r;
    });
    const sx = Math.sin(t * 0.4) * 3.0;
    spot.x = sx;
    spot.direction = [-sx * 0.15, -1, 0];
});

app.status.ok('ready');
