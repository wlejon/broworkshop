// lib/place/water.js: where heavy rain runs over the ground and where it stands, from the
// heights alone: each drop goes the steepest way down, and hollows fill until they run over.

import { Answer, capital, counted, listed } from './words.js';

const HECTARE = 10000;

/** The ground as cells no finer than the heights are, with what drains where. Kept, as it is asked for by several. */
function runOff(here) {
    if (here.runs) return here.runs;
    if (!here.heights) throw new RangeError('place: where water runs is told by heights; give the place a raster of them');
    const { surface } = here, cell = Math.max(surface.cell, Math.min(here.fine / 2, 15), Math.sqrt(surface.wide * surface.high / 1e6)), width = Math.max(3, Math.round(surface.wide / cell)), height = Math.max(3, Math.round(surface.high / cell));
    const ground = bro.geo.warp(here.heights, { crs: 4326, bounds: surface.box, width, height, resampling: 'cubic' }), z = ground.band(0);
    const drains = bro.geo.drainage(ground), w = surface.wide / width, h = surface.high / height;
    return here.runs = { width, height, w, h, z, ground, drains, flow: drains.flow.band(0), filled: drains.filled.band(0), size: w * h, streams: null };
}
const metresAt = (runs, here, i) => [(i % runs.width + 0.5) * runs.w, here.surface.high - (Math.floor(i / runs.width) + 0.5) * runs.h];
const cellAt = (runs, here, x, y) => Math.min(runs.height - 1, Math.max(0, Math.floor((here.surface.high - y) / runs.h))) * runs.width + Math.min(runs.width - 1, Math.max(0, Math.floor(x / runs.w)));

/**
 * Results: `streams` lines with the `hectares` that drain through them, `pools` with `depth`,
 * `full`, `volume` (m3), `x`, `y`, `depthAt(x, y)` in metres of standing water, and the
 * `wet` buildings.
 */
export function water(here, { rain = 50, share: runs = 0.6, least = 1 } = {}) {
    if (!(rain > 0) || !(runs > 0 && runs <= 1)) throw new RangeError('place: rain is in mm, and its share that runs off from 0 to 1');
    const g = runOff(here), { width, height, z, filled, flow, size } = g, n = width * height, falls = rain / 1000 * runs, depth = new Float32Array(n), pools = [], seen = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
        if (seen[i] || !(filled[i] - z[i] > 0.02)) continue;
        // One hollow: cells that lie together under the same water.
        const cells = [i], top = filled[i];
        let volume = 0, catches = 0, low = i;
        seen[i] = 1;
        for (let k = 0; k < cells.length; k++) {
            const c = cells[k], col = c % width, row = Math.floor(c / width);
            volume += (filled[c] - z[c]) * size;
            catches = Math.max(catches, flow[c]);
            if (z[c] < z[low]) low = c;
            for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
                const q = (row + dr) * width + col + dc;
                if (row + dr < 0 || row + dr >= height || col + dc < 0 || col + dc >= width || seen[q] || !(filled[q] - z[q] > 0.02) || Math.abs(filled[q] - top) > 0.01) continue;
                seen[q] = 1;
                cells.push(q);
            }
        }
        const comes = Math.max(catches, cells.length) * size * falls, full = Math.min(1, comes / volume);
        // As high as so much water stands in it.
        let a = z[low], b = top;
        if (full >= 1) a = b;
        for (let k = 0; k < 30 && full < 1; k++) {
            const level = (a + b) / 2, holds = cells.reduce((v, c) => v + Math.max(0, level - z[c]) * size, 0);
            if (holds > comes) b = level;
            else a = level;
        }
        for (const c of cells) depth[c] = Math.max(0, a - z[c]);
        const [x, y] = metresAt(g, here, low);
        if (a - z[low] > 0.1) pools.push({ x, y, depth: a - z[low], full, volume, comes, area: cells.filter((c) => depth[c] > 0.05).length * size });
    }
    pools.sort((p, q) => q.depth * q.area - p.depth * p.area);

    const streams = g.drains.streams(Math.max(2, Math.round(least * HECTARE / size)));
    if (streams.length) streams.setColumn('hectares', Array.from({ length: streams.length }, (_, i) => streams.get(i, 'cells') * size / HECTARE));
    // Houses in the water, or in the way of what comes from a larger area.
    const path = streams.length ? streams : null, wet = [];
    for (const house of here.buildings) {
        if (!house.at) continue;
        const r = Math.sqrt(house.area) / 2 + g.w, stands = Math.max(...[[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([dx, dy]) => depth[cellAt(g, here, house.x + dx, house.y + dy)]));
        if (stands > 0.1) { wet.push({ ...house, depth: stands, why: 'pool' }); continue; }
        const [hit] = path ? bro.geo.nearest(path, house.at, { count: 1, within: Math.sqrt(house.area) / 2 + 4 }) : [];
        if (hit && path.get(hit.index, 'hectares') >= 3) wet.push({ ...house, depth: 0, why: 'path', hectares: path.get(hit.index, 'hectares') });
    }
    // Streets that a stream goes along or over.
    const over = new Map();
    if (path) for (const s of here.ways.pieces) {
        if (!s.name) continue;
        const [hit] = bro.geo.nearest(path, here.surface.place(s.x, s.y), { count: 1, within: s.metres / 2 + 3 });
        if (hit) over.set(s.name, Math.max(over.get(s.name) || 0, path.get(hit.index, 'hectares')));
    }
    const crossed = [...over].sort((a, b) => b[1] - a[1]), sentences = [], pooled = wet.filter((h) => h.why === 'pool'), hit = wet.filter((h) => h.why === 'path');
    sentences.push(pools.length ? `After ${rain} mm of rain, water stands deeper than 10 cm in ${counted(pools.length, 'hollow')}; the worst is at ${here.spot(pools[0].x, pools[0].y)}, ${pools[0].depth.toFixed(1)} m deep.` : `After ${rain} mm of rain there is no hollow in which water stands deeper than 10 cm.`);
    if (pools.length && pools[0].full >= 1) sentences.push('That one is full then, and runs over.');
    if (crossed.length) sentences.push(`On its way down, water crosses or follows ${listed(crossed.slice(0, 3).map(([name, ha]) => `${name} (from ${ha < 10 ? ha.toFixed(1) : Math.round(ha)} hectares)`))}.`);
    if (pooled.length) sentences.push(`${capital(counted(pooled.length, 'building'))} ${pooled.length === 1 ? 'stands' : 'stand'} in such water, the deepest in ${pooled.reduce((a, b) => (b.depth > a.depth ? b : a)).depth.toFixed(1)} m of it.`);
    if (hit.length) sentences.push(`${capital(counted(hit.length, 'building'))} ${hit.length === 1 ? 'lies' : 'lie'} in the path of water from more than 3 hectares.`);
    if (!wet.length && here.buildings.length) sentences.push('No building lies in its way.');
    const raster = bro.geo.raster({ width, height, bounds: here.surface.box, crs: 4326, values: Float32Array.from(depth, (d) => (d > 0.05 ? d : NaN)) });
    return new Answer(here, {
        sentences, streams, pools, wet, raster, rain,
        depthAt: (x, y) => depth[cellAt(g, here, x, y)],
        assumed: [`Of the rain ${Math.round(runs * 100)}% runs off, all at once. Drains, culverts, kerbs and walls are not in it, and houses do not turn the water.`, 'What flows in from beyond the edge of the map is missing.'],
        draw: () => ({
            title: `Where ${rain} mm of rain goes`,
            under: pools.length ? [{ raster, ramp: ['#9ecbe8', '#3f86c0', '#123f78'], range: [0, Math.max(0.5, pools[0].depth)], title: 'Standing water', unit: 'm', opacity: 0.9 }] : [],
            layers: [
                ...(path ? [{ data: path, as: 'river', label: false, stroke: '#3f86c0', width: (p) => Math.min(6, 0.8 + Math.sqrt(p.hectares) * 0.7), title: 'Path of the water', detail: 0 }] : []),
                ...(wet.length ? [{ data: here.points(wet, (h) => ({ why: h.why })), as: 'place', fill: '#b3402a', radius: 3.4, width: 0.8, title: 'Building in its way' }] : []),
            ],
        }),
    });
}
