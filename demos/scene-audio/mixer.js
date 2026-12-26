// mixer.js — a bus for each sound: how loud, its level, and "Only", which
// silences the others.
//
// Only is the engine's solo: while any bus is soloed the others render silent
// but keep their effect tails running. The meters read getBusRmsL/R, a level
// AFTER spatial attenuation, so a sound's meter falls as it swings to the far
// side of its orbit though its volume never moved.

import { h } from "/lib/kit/dom.js";
import { levelMeter } from "/lib/kit/gauges.js";

/** The sounds in the order of their rows. `key` is what sources reference. */
const SOUNDS = [
    { key: 'car',     label: 'Car',     color: '#ff8a5c' },
    { key: 'bee',     label: 'Bee',     color: '#ffe066' },
    { key: 'machine', label: 'Machine', color: '#7be0c4' },
    { key: 'bird',    label: 'Bird',    color: '#b8a5ff' },
    { key: 'jet',     label: 'Jet',     color: '#ff5d8f' },
    { key: 'notes',   label: 'Notes',   color: '#e8f4ff' },
    { key: 'music',   label: 'Music',   color: '#7fd0ff' },
];

export const mixerState = {
    /** key -> { id, solo } */
    buses: {},
    order: SOUNDS.map((b) => b.key),
};

let ctxRef = null;
const rows = {};

/** Allocate the buses. Call before any source is routed. */
export function buildMixer(ctx) {
    ctxRef = ctx;
    for (const s of SOUNDS) mixerState.buses[s.key] = { id: ctx.createBus(), solo: false };
    return mixerState;
}

/** Bus id for a key; sources use this with ctx.setPlaybackBus. */
export function busId(key) {
    return mixerState.buses[key].id;
}

/** Route every source's playback to the bus its spec named. */
export function routeSources(ctx, sources) {
    for (const s of sources) ctx.setPlaybackBus(s.playback, busId(s.busKey));
}

/** Solo a bus. The flag is read back from the engine, so the row cannot drift from the mixer. */
export function setBusSolo(key, solo) {
    const b = mixerState.buses[key];
    ctxRef.setBusSolo(b.id, solo);
    b.solo = ctxRef.getBusSolo(b.id);
    if (rows[key]) rows[key].only.classList.toggle('active', b.solo);
    return b.solo;
}

/** True when at least one bus is soloed, the state that silences the rest. */
export function anySoloed() {
    return mixerState.order.some((k) => ctxRef.getBusSolo(mixerState.buses[k].id));
}

export function clearSolo() {
    for (const k of mixerState.order) setBusSolo(k, false);
}

/** Build the rows into #mixer. */
export function bindMixerHud(ctx) {
    const host = document.getElementById('mixer');
    for (const s of SOUNDS) {
        const only = h('button.small', {
            title: 'Hear only this',
            onclick: () => { const on = !mixerState.buses[s.key].solo; clearSolo(); setBusSolo(s.key, on); },
        }, 'Only');
        const volume = h('input', {
            type: 'range', min: '0', max: '1.5', step: '0.05', value: '1', title: 'How loud',
            oninput: () => ctx.setBusGain(busId(s.key), parseFloat(volume.value)),
        });
        const level = h('span.lvl');
        host.appendChild(h('div.sound', { dataset: { bus: s.key } },
            h('span.dot', { style: { background: s.color } }), h('span.nm', null, s.label), volume, level, only));
        rows[s.key] = { only, meter: levelMeter(level, { curve: (t) => Math.sqrt(t) * 1.4 }) };
        rows[s.key].meter.color(s.color);
    }
}

/** Repaint the meters. Cheap enough to call every few frames. */
export function drawMeters() {
    for (const key in rows) {
        const id = busId(key);
        rows[key].meter.set(Math.max(ctxRef.getBusRmsL(id), ctxRef.getBusRmsR(id)));
    }
}
