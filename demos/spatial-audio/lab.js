// Spatial Audio — procedural 3D audio shaped by environment zones.
//
// Walk (fly) through three rooms joined by bridges, a sky platform and an
// underground pool. Everything you hear is a synth voice placed in the world
// (sound.js); what the WORLD does to it is this file:
//
//   zone crossfade  each room owns a bus with its own effect chain; the three
//                   bus gains follow the listener's x, blending across bridges
//   occlusion       every few frames a ray runs from the listener to each
//                   source; each distinct wall/ceiling it crosses cuts that
//                   voice's gain (1 - 0.6 per occluder, floored at 0.05)
//   footsteps       a noise burst whose filter + bus follow the floor material
//   head model      the listener's ILD / behind / cutoff model, live-tunable
//
// The listener is set by hand from the fly camera every frame
// (setListenerPosition / Orientation). demos/scene-audio is the contrast: it
// binds the listener to the camera and attaches emitters to moving nodes.
//
// main.js only imports this module; tests import it for the `lab` handle.

import { boot } from "/lib/kit/app.js";
import { h, clear } from "/lib/kit/dom.js";
import { frameLoop } from "/lib/kit/ui.js";
import { params } from "/lib/kit/params.js";
import { flyCamera } from "/lib/kit/flycam.js";
import { mixerStrips } from "/lib/kit/audio-ui.js";
import { ZONES, buildWorld } from "/app/world.js";
import { buildSound, oneShots } from "/app/sound.js";
import { SceneAcousticsOrganNet } from "/app/acoustics_net.js";

boot();

const canvas = document.getElementById('stage');
const scene = canvas.getContext('scene');
const world = buildWorld(scene);

const ctx = new AudioContext();
const snd = buildSound(ctx);
const shots = oneShots(ctx, snd);
const acoustics = new SceneAcousticsOrganNet();
try {
    acoustics.load(`${bro.resolvePath('models').replace(/\\/g, '/')}/acoustics_organ.safetensors`);
} catch (e) {
    console.warn(`[spatial-audio] acoustics model not loaded yet: ${e.message}`);
}

// Start at eye height at the south edge of the forest, looking north (-Z).
const fly = flyCamera(canvas, {
    pos: [0, 1.6, 8], yaw: 0, pitch: 0, speed: 3, boost: 3, accel: 14, damping: 8,
    look: 'drag', lookButton: 0, worldUp: true, fov: 75, near: 0.1, far: 200,
});
const BOUNDS = { x: [-29, 29], y: [-3, 12], z: [-9, 9] };

// ── Zones ────────────────────────────────────────────────────────────────

/** 'cave' | 'forest' | 'metal' | 'bridge_cave_forest' | 'bridge_forest_metal'. */
export function zoneAt(x) {
    for (const k in ZONES) if (x >= ZONES[k].minX && x <= ZONES[k].maxX) return k;
    if (x > ZONES.cave.maxX && x < ZONES.forest.minX) return 'bridge_cave_forest';
    if (x > ZONES.forest.maxX && x < ZONES.metal.minX) return 'bridge_forest_metal';
    return 'forest';
}

/** Bus weights {cave, forest, metal} for x: 1 inside a room, linear across a bridge. */
export function zoneWeights(x) {
    const w = { cave: 0, forest: 0, metal: 0 };
    if (x <= -12) w.cave = 1;
    else if (x <= -8) { const t = (x + 12) / 4; w.cave = 1 - t; w.forest = t; }
    else if (x <= 8) w.forest = 1;
    else if (x <= 12) { const t = (x - 8) / 4; w.forest = 1 - t; w.metal = t; }
    else w.metal = 1;
    return w;
}

const MATERIAL = { bridge_cave_forest: 'cave', bridge_forest_metal: 'metal' };
const ZONE_TINT = { bridge_cave_forest: '#7799aa', bridge_forest_metal: '#99bbaa' };

function zoneLabel(zone) {
    return ZONES[zone] ? ZONES[zone].label
        : zone.replace('bridge_', 'Bridge: ').replace('_', ' / ');
}

// ── Occlusion ────────────────────────────────────────────────────────────

const occluderIds = new Set();
for (const n of world.occluders) occluderIds.add(n.id);

/**
 * Distinct occluders between `from` and `to`. scene.raycast returns only the
 * first hit, so walk the segment: step just past each hit and cast again,
 * counting a wall once even when the ray exits through its far face.
 */
export function occludersBetween(from, to) {
    let dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.1) return 0;
    dx /= dist; dy /= dist; dz /= dist;
    const dir = [dx, dy, dz], seen = new Set();
    let o = from.slice(), travelled = 0;
    for (let i = 0; i < 16; i++) {
        const hit = scene.raycast(o, dir);
        if (!hit || travelled + hit.distance >= dist) break;
        if (hit.node && occluderIds.has(hit.node.id)) seen.add(hit.node.id);
        const step = hit.distance + 0.02;
        travelled += step;
        o = [o[0] + dx * step, o[1] + dy * step, o[2] + dz * step];
    }
    return seen.size;
}

const occlusion = {};   // key -> { hits, factor, cutoffHz, occMuffle, wetSend }
const _hitsBuf = new Int32Array(snd.sources.length);
function updateOcclusion(listener) {
    for (let i = 0; i < snd.sources.length; i++) {
        _hitsBuf[i] = occludersBetween(listener, snd.sources[i].pos);
    }
    const preds = acoustics.loaded ? acoustics.predictBatch(listener, snd.sources, _hitsBuf) : null;
    for (let i = 0; i < snd.sources.length; i++) {
        const src = snd.sources[i];
        const hits = _hitsBuf[i];
        const factor = hits ? Math.max(0.05, 1 - hits * 0.6) : 1;
        const p = preds ? preds[i] : null;
        occlusion[src.key] = {
            hits, factor,
            cutoffHz: p ? p.cutoffHz : (hits ? 1200 : 18000),
            occMuffle: p ? p.occMuffle : (hits ? 0.6 : 0.0),
            wetSend: p ? p.wetSend : 0.15,
        };
        ctx.setVoiceGain(src.voice, src.baseGain * factor);
        if (p) {
            ctx.setVoiceSpatialOcclusion(src.voice, p.occMuffle);
            if (snd.reverbReturnBus != null) {
                ctx.setVoiceSend(src.voice, snd.reverbReturnBus, p.wetSend);
            }
        }
    }
}

// ── Head model panel ─────────────────────────────────────────────────────

const head = {
    enabled: true, ild: 0.85, behind: 0.45, nearFront: 18000, nearBehind: 2000,
    farRatio: 0.95, elevNear: 5000, elevFar: 2000, minCut: 200, maxCut: 20000,
};
const hz = (v) => Math.round(v) + ' Hz';
function applyHead(key) {
    const all = key == null;
    if (all || key === 'enabled') ctx.setHeadModelEnabled(head.enabled);
    if (all || key === 'ild') ctx.setHeadModelIldStrength(head.ild);
    if (all || key === 'behind') ctx.setHeadModelBehindAttenuation(head.behind);
    if (all || key === 'nearFront' || key === 'nearBehind') ctx.setHeadModelNearCutoff(head.nearFront, head.nearBehind);
    if (all || key === 'farRatio') ctx.setHeadModelFarCutoffRatio(head.farRatio);
    if (all || key === 'elevNear' || key === 'elevFar') ctx.setHeadModelElevation(head.elevNear, head.elevFar);
    if (all || key === 'minCut' || key === 'maxCut') ctx.setHeadModelCutoffRange(head.minCut, head.maxCut);
}
const headPanel = params('#headParams', head, {
    enabled:    { label: 'enabled' },
    ild:        { label: 'ILD strength', min: 0, max: 1, step: 0.01, hint: 'interaural level difference' },
    behind:     { label: 'behind atten', min: 0, max: 1, step: 0.01 },
    nearFront:  { label: 'near front', min: 500, max: 20000, step: 100, fmt: hz, hint: 'near-ear cutoff, source in front' },
    nearBehind: { label: 'near behind', min: 200, max: 10000, step: 100, fmt: hz, hint: 'near-ear cutoff, source behind' },
    farRatio:   { label: 'far shadow', min: 0, max: 1, step: 0.01, hint: 'far-ear cutoff ratio' },
    elevNear:   { label: 'elev near', min: 0, max: 10000, step: 100, fmt: hz },
    elevFar:    { label: 'elev far', min: 0, max: 10000, step: 100, fmt: hz },
    minCut:     { label: 'min cutoff', min: 50, max: 2000, step: 50, fmt: hz },
    maxCut:     { label: 'max cutoff', min: 5000, max: 22000, step: 100, fmt: hz },
}, { onChange: (key) => applyHead(key) });
applyHead();

const panel = document.getElementById('panel');
const panelToggle = document.getElementById('panelToggle');
let panelVisible = true;
function showPanel(on) {
    panelVisible = on;
    panel.style.display = on ? '' : 'none';
    panelToggle.style.display = on ? 'none' : 'block';
}
document.addEventListener('keydown', (e) => {
    if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (e.key === 'h' || e.key === 'H') showPanel(!panelVisible);
});
panelToggle.addEventListener('click', () => showPanel(true));

// ── HUD: zone, position, bus mix, occlusion list ─────────────────────────

const zoneEl = document.getElementById('zoneLabel');
const posEl = document.getElementById('posLabel');
const busKeys = ['cave', 'forest', 'metal'];
const mix = { muted: {}, solo: null };
const strips = mixerStrips('#busStrips', busKeys.map((k) => ({ key: k, label: k })), {
    onMute: (k) => { mix.muted[k] = !mix.muted[k]; strips.paint(k, { muted: mix.muted[k] }); },
    onSolo: (k) => {
        mix.solo = mix.solo === k ? null : k;
        for (const b of busKeys) strips.paint(b, { solo: mix.solo === b });
    },
    level: (k) => Math.max(ctx.getBusRmsL(snd.buses[k]), ctx.getBusRmsR(snd.buses[k])),
});
const gainRow = h('div', null, h('span', null, 'gains'), h('b'));
document.getElementById('busStrips').appendChild(h('div.k-kv', null, gainRow));

const occEl = document.getElementById('occList');
const occRows = {};
for (const src of snd.sources) {
    const b = h('b', null, '—');
    occRows[src.key] = { row: h('div', null, h('span', null, src.key), b), b };
    occEl.appendChild(occRows[src.key].row);
}

const radarCanvas = document.getElementById('acousticsRadar');
const radarCtx = radarCanvas ? radarCanvas.getContext('2d') : null;

function drawAcousticsRadar(pos) {
    if (!radarCtx || !radarCanvas) return;
    const w = radarCanvas.width, h = radarCanvas.height;
    const cx = w * 0.5, cy = h * 0.54;
    const scaleX = w * 0.0145, scaleY = h * 0.019;
    const fwd = fly.forward();
    let fx = fwd[0], fz = fwd[2];
    const fl = Math.hypot(fx, fz);
    if (fl > 1e-4) { fx /= fl; fz /= fl; } else { fx = 0; fz = -1; }
    const rx = -fz, rz = fx;

    radarCtx.clearRect(0, 0, w, h);
    radarCtx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    radarCtx.lineWidth = 1;
    for (const r of [12, 26]) {
        radarCtx.beginPath();
        radarCtx.ellipse(cx, cy, r * scaleX, r * scaleY, 0, 0, Math.PI * 2);
        radarCtx.stroke();
    }
    const st = acoustics.lastStencil;
    if (st && st.axisDist) {
        const [dPx, dNx, , , dPz, dNz] = st.axisDist;
        const corners = [
            [ dPx,  dPz], [-dNx,  dPz], [-dNx, -dNz], [ dPx, -dNz],
        ];
        radarCtx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
        radarCtx.fillStyle = 'rgba(56, 189, 248, 0.09)';
        radarCtx.beginPath();
        for (let k = 0; k < 4; k++) {
            const dx = Math.max(-30, Math.min(30, corners[k][0]));
            const dz = Math.max(-30, Math.min(30, corners[k][1]));
            const px = cx + (dx * rx + dz * rz) * scaleX;
            const py = cy - (dx * fx + dz * fz) * scaleY;
            if (k === 0) radarCtx.moveTo(px, py); else radarCtx.lineTo(px, py);
        }
        radarCtx.closePath();
        radarCtx.fill();
        radarCtx.stroke();
    }
    for (const src of snd.sources) {
        const o = occlusion[src.key];
        const dx = src.pos[0] - pos[0], dz = src.pos[2] - pos[2];
        const sx = cx + Math.max(-w * 0.46, Math.min(w * 0.46, (dx * rx + dz * rz) * scaleX));
        const sy = cy - Math.max(-h * 0.44, Math.min(h * 0.44, (dx * fx + dz * fz) * scaleY));
        const cut = o ? o.cutoffHz : 18000;
        const wet = o ? o.wetSend : 0.15;
        const col = cut > 8000 ? '#34d399' : (cut > 1500 ? '#fbbf24' : '#f472b6');

        radarCtx.strokeStyle = o && o.hits > 0 ? 'rgba(244, 114, 182, 0.36)' : 'rgba(52, 211, 153, 0.30)';
        radarCtx.beginPath();
        radarCtx.moveTo(cx, cy);
        radarCtx.lineTo(sx, sy);
        radarCtx.stroke();

        radarCtx.fillStyle = cut > 8000 ? 'rgba(52, 211, 153, 0.22)' : (cut > 1500 ? 'rgba(251, 191, 36, 0.25)' : 'rgba(244, 114, 182, 0.25)');
        radarCtx.beginPath();
        radarCtx.arc(sx, sy, 3.2 + 12.0 * wet, 0, Math.PI * 2);
        radarCtx.fill();

        radarCtx.fillStyle = col;
        radarCtx.beginPath();
        radarCtx.arc(sx, sy, 2.5, 0, Math.PI * 2);
        radarCtx.fill();
    }
    radarCtx.fillStyle = '#e2e8f0';
    radarCtx.beginPath();
    radarCtx.moveTo(cx, cy - 4.5);
    radarCtx.lineTo(cx - 3.2, cy + 3.0);
    radarCtx.lineTo(cx + 3.2, cy + 3.0);
    radarCtx.closePath();
    radarCtx.fill();
}

function paintHud(zone, pos, gains) {
    const label = zoneLabel(zone);
    if (zoneEl.textContent !== label) {
        zoneEl.textContent = label;
        zoneEl.style.color = ZONES[zone] ? ZONES[zone].tint : (ZONE_TINT[zone] || '#fff');
    }
    posEl.textContent = pos.map((v) => v.toFixed(1)).join(', ');
    gainRow.lastChild.textContent = busKeys.map((k) => gains[k].toFixed(2)).join(' / ');
    for (const key in occRows) {
        const o = occlusion[key];
        if (!o) continue;
        occRows[key].b.textContent = o.hits ? o.hits + ' wall' + (o.hits > 1 ? 's' : '') + ' ×' + o.factor.toFixed(2) : 'clear';
        occRows[key].row.classList.toggle('hit', o.hits > 0);
    }
    const acEl = document.getElementById('acousticsStats');
    if (acEl && acoustics.loaded) {
        const vals = Object.values(occlusion);
        let wet = 0, cut = 0;
        for (const o of vals) { wet += o.wetSend || 0; cut += o.cutoffHz || 18000; }
        const n = Math.max(1, vals.length);
        const msStr = acoustics.lastInferMs > 0.01 ? `${acoustics.lastInferMs.toFixed(2)} ms` : '< 0.15 ms';
        acEl.textContent = `${(cut / n / 1000).toFixed(1)} kHz · wet ${Math.round(100 * wet / n)}% · ${msStr}`;
    }
    drawAcousticsRadar(pos);
    strips.update();
}

// ── Frame loop ───────────────────────────────────────────────────────────

const clamp = (v, r) => Math.max(r[0], Math.min(r[1], v));
const state = { frame: 0, t: 0, zone: 'forest', gains: zoneWeights(0), moving: false, autoTick: true };

function tick(dt) {
    state.frame++;
    state.t += dt;
    const t = state.t;
    const view = fly.update(dt);
    const p = fly.cam.pos;
    p[0] = clamp(p[0], BOUNDS.x); p[1] = clamp(p[1], BOUNDS.y); p[2] = clamp(p[2], BOUNDS.z);
    view.position = p.slice();   // the view was taken before the clamp
    scene.setCamera(view);

    const zone = zoneAt(p[0]);
    const w = zoneWeights(p[0]);
    for (const k of busKeys) {
        const audible = !mix.muted[k] && (!mix.solo || mix.solo === k);
        w[k] = audible ? w[k] : 0;
        ctx.setBusGain(snd.buses[k], w[k]);
    }
    state.zone = zone; state.gains = w;

    const f = fly.forward();
    ctx.setListenerPosition(p[0], p[1], p[2]);
    ctx.setListenerOrientation(f[0], f[1], f[2], 0, 1, 0);

    const v = fly.cam.vel;
    state.moving = Math.hypot(v[0], v[1], v[2]) > 0.3;
    if (state.moving) shots.footstep(MATERIAL[zone] || zone);
    shots.drip();
    shots.bubble();

    // Wind: sweep the lowpass for an organic gusting feel.
    const wp = t * 1.2;
    ctx.setVoiceFilterFrequency(snd.wind, 600 + Math.sin(wp) * 300 + Math.sin(wp * 0.3) * 200);

    if (state.frame % 3 === 0) updateOcclusion(p);

    // Pulse the emitter markers, flicker the torch, breathe the sky light,
    // wobble the water.
    const s = 0.8 + Math.sin(t * 3) * 0.2;
    for (const m of world.markers) m.setScale(s, s, s);
    world.caveTorch.intensity = 2.5 + Math.sin(t * 7.8) * 0.8 + Math.sin(t * 22.2) * 0.5;
    world.skyLight.intensity = 2.5 + Math.sin(t * 1.8) * 0.8;
    world.water.y = -2 + Math.sin(t * 1.2) * 0.05;

    if (state.frame % 5 === 0) paintHud(zone, p, w);
}

const loop = frameLoop((dt) => { if (state.autoTick) tick(dt); });
updateOcclusion(fly.cam.pos);
paintHud(state.zone, fly.cam.pos, state.gains);

/** Test seam: the live pieces, plus a manual step for deterministic runs. */
export const lab = {
    scene, ctx, snd, shots, fly, world, state, occlusion, acoustics, head, headPanel, mix, strips, loop,
    tick, updateOcclusion, paintHud: () => paintHud(state.zone, fly.cam.pos, state.gains),
    get panelVisible() { return panelVisible; }, showPanel,
};
