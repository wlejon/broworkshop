// country/country.js: Hallemark, a land that is not there, made in code
// so that there is a map to look at before a file is opened. Its rivers run where its
// heights send them, its towns stand where people would settle, its roads go round
// its hills, and its shires meet along divides and rivers.

import { CELL, dice, distance, DX, DY, H, N, noises, Queue, shapeLand, W } from './land.js';
import { COUNTRY, namer } from './names.js';
import { buildRail, buildRoads } from './roads.js';
import { Gather, relax, round } from './shapes.js';

export { COUNTRY };
const SEED = 41, MIDDLE = [-34, 47];  // in the middle of an ocean
const TALL = H * CELL / 111.195, WIDE = W * CELL / (111.195 * Math.cos(MIDDLE[1] * Math.PI / 180));
/** The sheet it lies on. */
export const SHEET = [MIDDLE[0] - WIDE / 2, MIDDLE[1] - TALL / 2, MIDDLE[0] + WIDE / 2, MIDDLE[1] + TALL / 2];
/** The colour of its open sea, for around the sheet. */
export const SEA = '#c6dfec';
/** Heights to colours, the sea among them. */
export const RELIEF = [[-9000, SEA], [-70, SEA], [-32, '#cfe5ef'], [-14, '#d8eaf2'], [-0.01, '#e0eff4'], [0, '#dbe6c9'], [60, '#e3ebcf'], [200, '#eef0d8'], [420, '#f4eed3'], [750, '#eedfbd'], [1150, '#e0c8a2'], [1600, '#cfb394'], [2000, '#d9ccc0'], [2300, '#f5f2ef']];

// From cells of the grid, whose first cell's middle is at 0.5, to degrees.
const place = (x, y) => [SHEET[0] + x / W * WIDE, SHEET[3] - y / H * TALL];

// Neighbours blended where `near` says so, in place.
function blur(v, w, h, times, near) {
    const was = new Float32Array(v.length);
    for (let t = 0; t < times; t++) {
        was.set(v);
        for (let y = 1; y < h - 1; y++) {
            for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
                if (near(was[i])) v[i] = (4 * was[i] + 2 * (was[i - 1] + was[i + 1] + was[i - w] + was[i + w]) + was[i - w - 1] + was[i - w + 1] + was[i + w - 1] + was[i + w + 1]) / 16;
            }
        }
    }
}

// A feature for each outline with its holes.
function outlines(layer) {
    const { xy, parts, kinds } = layer.arrays(), features = [0];
    for (let p = 1; p < kinds.length; p++) if (kinds[p] === 2) features.push(p);
    features.push(kinds.length);
    return bro.geo.fromArrays({ xy, parts, kinds, features: Uint32Array.from(kinds.length ? features : [0]), crs: layer.crs });
}

// ---- rivers ----------------------------------------------------------------------------

// The streams joined to rivers, each from its spring by the greater branch, with a name
// for the longer ones. They stay in pieces, so that each is as wide as its water.
function buildRivers(streams, share, names) {
    const { xy, parts } = streams.arrays(), cells = streams.column('cells'), order = streams.column('order'), n = streams.length;
    const key = (i) => `${Math.round(xy[i * 2] * 1e6)},${Math.round(xy[i * 2 + 1] * 1e6)}`;
    const into = new Map();  // the pieces that end at a place
    for (let i = 0; i < n; i++) {
        const end = key(parts[i + 1] - 1);
        if (!into.has(end)) into.set(end, []);
        into.get(end).push(i);
    }
    const out = new Gather(1), done = new Uint8Array(n), moved = new Map(), wet = new Map();
    for (const low of Array.from(cells.keys()).sort((a, b) => cells[b] - cells[a])) {
        if (done[low]) continue;
        const pieces = [];
        for (let i = low; i !== undefined;) {
            done[i] = 1;
            pieces.unshift(i);
            i = (into.get(key(parts[i])) || []).filter((o) => !done[o]).sort((a, b) => cells[b] - cells[a])[0];
        }
        const points = [], keys = [], cuts = [0];
        for (const i of pieces) {
            for (let v = parts[i] + (points.length ? 1 : 0); v < parts[i + 1]; v++) {
                points.push([xy[v * 2], xy[v * 2 + 1]]);
                keys.push(key(v));
            }
            cuts.push(points.length - 1);
        }
        if (!moved.has(keys[keys.length - 1])) {
            // On from the last dry cell into the sea.
            const [a, b] = points.slice(-2);
            points[points.length - 1] = [b[0] * 2 - a[0], b[1] * 2 - a[1]];
        }
        const last = points.length - 1;
        if (moved.has(keys[last])) points[last] = moved.get(keys[last]);  // where the greater river runs now
        const line = relax(points, 3);
        keys.forEach((k, i) => { if (!moved.has(k)) moved.set(k, line[i]); });
        let km = 0;
        for (let i = 1; i <= last; i++) km += bro.geo.distance(line[i - 1], line[i]) / 1000;
        const name = km > 15 ? names.river() : '', full = name && !name.includes(' ') ? `River ${name}` : name;
        pieces.forEach((i, k) => {
            if (cuts[k + 1] > cuts[k]) out.add(round(line.slice(cuts[k], cuts[k + 1] + 1), 1), { name: full, km2: Math.round(cells[i] * share), order: order[i] });
        });
        if (name) for (const p of line) wet.set(Math.floor((SHEET[3] - p[1]) / TALL * H) * W + Math.floor((p[0] - SHEET[0]) / WIDE * W), name);
    }
    return { layer: out.layer('Rivers'), nameAt: wet };
}

// ---- where people live ---------------------------------------------------------------------

function settle({ z, land, depth, flow, shore, seed }, nameAt, names) {
    const roll = dice(seed), { sum } = noises(seed + 1), good = new Float32Array(N).fill(-9), high = new Float32Array(N).fill(-9), water = new Float32Array(N);
    for (let y = 3; y < H - 3; y++) {
        for (let x = 3; x < W - 3; x++) {
            const i = y * W + x;
            if (!land[i] || depth[i] > 0 || shore[i] < 0.7) continue;  // not on the very edge
            let most = 0;
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) most = Math.max(most, flow[i + dy * W + dx]);
            water[i] = most;
            const slope = Math.hypot(z[i + 1] - z[i - 1], z[i + W] - z[i - W]) / (2 * CELL * 1000);
            if (slope > 0.12) continue;
            const river = Math.min(1.2, Math.log10(1 + most / 12)), coast = shore[i] < 1.4 ? 1 : 0, luck = sum(x / 26, y / 26, 3);
            good[i] = 1.3 * Math.exp(-z[i] / 170) - 9 * slope + 0.75 * river + 0.3 * coast + 0.8 * coast * river + 0.7 * luck;
            high[i] = 0.7 * Math.exp(-z[i] / 600) - 6 * slope + 0.5 * river + 0.25 * coast + 0.7 * luck + 0.5 * roll();
        }
    }
    const places = [];
    const found = (score, count, gap, tier) => {
        const cells = [];
        let nth = 0;
        for (let i = 0; i < N; i++) if (score[i] > 0.2) cells.push(i);
        cells.sort((a, b) => score[b] - score[a]);
        for (const i of cells) {
            if (count <= 0) break;
            const x = i % W + 0.5, y = Math.floor(i / W) + 0.5;
            if (places.some((p) => Math.hypot(p.x - x, p.y - y) * CELL < gap)) continue;
            places.push({ x, y, i, tier, nth: ++nth, at: place(x, y) });
            count--;
        }
    };
    found(good, 6, 43, 1);
    found(good, 15, 18, 2);
    found(high, 78, 6.6, 3);
    places.forEach((p) => {
        const { i } = p;
        p.people = Math.round((p.tier === 1 ? 612000 / p.nth ** 1.15 : p.tier === 2 ? 58000 / p.nth ** 0.75 : 300 + 5200 * roll() ** 2.4) * (0.9 + 0.2 * roll()) / 10) * 10;
        let mouth = '';
        if (shore[i] < 2.2 && water[i] > 60) for (let dy = -4; dy <= 4 && !mouth; dy++) for (let dx = -4; dx <= 4 && !mouth; dx++) mouth = nameAt.get(i + dy * W + dx) || '';
        p.name = names.town(shore[i] < 1.4 ? 'coast' : water[i] > 45 ? 'river' : z[i] > 190 ? 'hill' : 'plain', p.tier < 3 ? mouth : '');
    });
    return places;
}

// The built-up ground of a place and, in the larger ones, its streets.
function build(places, { land, depth, seed }, names) {
    const areas = new Gather(2), streets = new Gather(1), { noise } = noises(seed), roll = dice(seed);
    const dry = (x, y) => {
        const i = Math.floor(y) * W + Math.floor(x);
        return land[i] === 1 && depth[i] <= 0;
    };
    places.forEach((p, k) => {
        if (p.people < 900) return;
        const size = 1.5 * (p.people / 50000) ** 0.5 / CELL;  // in cells
        const reach = (a) => size * (1 + 0.42 * noise(Math.cos(a) * 1.7 + k * 9, Math.sin(a) * 1.7) + 0.16 * noise(Math.cos(a) * 5 + k * 9, Math.sin(a) * 5));
        const ring = [];
        for (let i = 0; i < 56; i++) {
            const a = -i / 56 * Math.PI * 2;  // counterclockwise, as y is to the south
            ring.push(place(p.x + Math.cos(a) * reach(a), p.y + Math.sin(a) * reach(a)));
        }
        areas.add(ring, { name: p.name });
        if (p.people < 3500) return;
        // A grid, turned and bent, through the middle where the roads come in.
        const gap = (p.people > 150000 ? 0.42 : 0.26) / CELL, turn = roll() * Math.PI / 2, n = Math.ceil(size * 1.4 / gap);
        const node = (i, j) => {
            if (!i && !j) return p.at;
            const u = i * gap, v = j * gap, x = p.x + u * Math.cos(turn) - v * Math.sin(turn), y = p.y + u * Math.sin(turn) + v * Math.cos(turn);
            if (Math.hypot(u, v) > reach(Math.atan2(y - p.y, x - p.x)) * 0.94 || !dry(x, y)) return null;
            return place(x + noise(x / 3, y / 3 + 7) * gap * 0.5, y + noise(x / 3 + 40, y / 3) * gap * 0.5);
        };
        for (const across of [true, false]) {
            for (let i = -n; i <= n; i++) {
                let run = [];
                for (let j = -n; j <= n + 1; j++) {
                    const q = j <= n ? (across ? node(j, i) : node(i, j)) : null;
                    if (q) run.push(q);
                    else {
                        if (run.length > 1) streets.add(run, { highway: i ? 'residential' : 'tertiary', name: i ? names.street(i * 3 + (across ? 0 : 11) + k * 5) : across ? 'High Street' : 'King Street', speed: i ? 30 : 45 });
                        run = [];
                    }
                }
            }
        }
    });
    return { built: areas.layer('Towns, built up'), streets: streets.layer('Streets') };
}

// ---- shires -----------------------------------------------------------------------------------

// Each piece of ground goes with the town it is reached from the soonest, so that they
// meet on ridges and at rivers.
function buildShires({ z, flow }, places, names) {
    const w = W / 2, h = H / 2, of = new Float32Array(w * h).fill(NaN), far = new Float64Array(w * h).fill(Infinity), queue = new Queue(w * h * 8), seats = [];
    for (const p of places) if (seats.length < 8 && !seats.some((s) => Math.hypot(s.x - p.x, s.y - p.y) * CELL < 36)) seats.push(p);
    const at = (c, v) => v[Math.floor(c / w) * 2 * W + (c % w) * 2];
    seats.forEach((p, k) => {
        const c = Math.floor(p.y / 2) * w + Math.floor(p.x / 2);
        far[c] = 0;
        of[c] = k + 1;
        queue.push(0, c);
    });
    while (queue.size) {
        const c = queue.pop(), x = c % w, y = (c - x) / w;
        if (queue.key > far[c]) continue;
        for (let k = 0; k < 8; k++) {
            const cx = x + DX[k], cy = y + DY[k], o = cy * w + cx;
            if (cx < 0 || cy < 0 || cx >= w || cy >= h) continue;
            const long = k & 1 ? 1.414 : 1, d = far[c] + long * (at(o, z) <= 0 ? 2 : 1 + at(o, z) / 500) + Math.abs(at(o, z) - at(c, z)) / 60 + (at(o, flow) > 90 && at(c, flow) <= 90 ? 4 : 0);
            if (d >= far[o]) continue;
            far[o] = d;
            of[o] = of[c];
            queue.push(d, o);
        }
    }
    const grid = bro.geo.raster({ width: w, height: h, bounds: SHEET, crs: 4326, values: of });
    const shires = bro.geo.simplify(bro.geo.vectorize(grid, { least: 30 }), { tolerance: 1300 });
    const title = seats.map((_, i) => names.region() || `Shire ${i + 1}`);
    shires.setColumn('name', Array.from(shires.column('value'), (v) => title[Math.round(v) - 1] || ''));
    shires.setColumn('seat', Array.from(shires.column('value'), (v) => (seats[Math.round(v) - 1] || { name: '' }).name));
    return shires;
}

// ---- all of it -----------------------------------------------------------------------------------

/**
 * Makes the country a layer at a time, the lowest first, giving the page a frame
 * between them: { id, name, as, layer or raster }.
 */
export async function* makeCountry(seed = SEED) {
    const geo = bro.geo, names = namer(dice(seed + 20)), frame = () => new Promise((r) => { requestAnimationFrame(() => r()); });
    await frame();
    const { z, land, lakes, depth } = shapeLand(seed);

    // Twice as fine, with the shores eased and some roughness on the hills.
    const w = W * 2, h = H * 2, finer = (values, resampling) => geo.warp(geo.raster({ width: W, height: H, bounds: SHEET, crs: 4326, values }), { width: w, height: h, resampling });
    const heights = finer(z, 'cubic'), v = heights.band(0), { sum } = noises(seed + 30);
    blur(v, w, h, 2, (a) => a > -20 && a < 25);
    for (let i = 0; i < v.length; i++) if (v[i] > 20) v[i] += Math.min(16, v[i] * 0.02) * sum((i % w) / 5, Math.floor(i / w) / 5, 2);
    heights.setBand(0, v);
    heights.name = 'Heights';
    yield { id: 'heights', name: 'Heights', as: 'relief', raster: heights };
    await frame();

    const ground = geo.contours(heights, { levels: [0, 9000], bands: true });
    const deep = finer(depth.map((d) => Math.max(-4, Math.min(4, d))), 'bilinear'), inLake = deep.band(0);
    blur(inLake, w, h, 2, () => true);
    deep.setBand(0, inLake);
    let water = lakes.length ? outlines(geo.contours(deep, { levels: [0, 9], bands: true })) : null;
    if (water) {
        const size = water.area();
        water = water.take(Array.from(size.keys()).filter((i) => size[i] > 6e5).sort((a, b) => size[b] - size[a]));
        water.setColumn('name', Array.from({ length: water.length }, () => names.lake()));
        water.setColumn('km2', Array.from(water.area(), (a) => Math.round(a / 1e5) / 10));
        water.name = 'Lakes';
    }

    // Forest on the lower slopes.
    const wood = noises(seed + 31), trees = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        const x = i % W, y = Math.floor(i / W), climb = Math.min(1, z[i] / 260) * Math.min(1, Math.max(0, (1250 - z[i]) / 350));
        trees[i] = 0.85 * wood.sum(x / 17, y / 17, 4) + 0.36 * climb - 0.33;
    }
    const forest = geo.clip(outlines(geo.contours(geo.raster({ width: W, height: H, bounds: SHEET, crs: 4326, values: trees }), { levels: [0, 9], bands: true })), ground);
    const large = forest.area();
    const woods = forest.take(Array.from(large.keys()).filter((i) => large[i] > 1.2e6));
    woods.name = 'Forest';
    yield { id: 'forest', name: 'Forest', as: 'park', layer: woods };
    await frame();

    // Rivers, from the ground as it is drawn.
    const dry = geo.raster({ like: heights, values: v.map((a) => (a > 0 ? a : NaN)) }), drains = geo.drainage(dry), share = (CELL / 2) ** 2;
    const rivers = buildRivers(drains.streams(26 / share), share, names), through = drains.flow.band(0), flow = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        const c = Math.floor(i / W) * 2 * w + (i % W) * 2;
        for (const o of [c, c + 1, c + w, c + w + 1]) if (through[o] * share > flow[i]) flow[i] = through[o] * share;
    }
    const sea = new Uint8Array(N);
    for (let i = 0; i < N; i++) sea[i] = land[i] ? 0 : 1;
    const base = { z, land, depth, flow, shore: distance(sea, W, H, CELL), place, seed: seed + 40 };
    const places = settle(base, rivers.nameAt, names), { built, streets } = build(places, base, names);
    const towns = geo.clip(built, ground);
    towns.name = built.name;
    yield { id: 'built', name: towns.name, as: 'built', layer: towns };
    yield { id: 'rivers', name: 'Rivers', as: 'river', layer: rivers.layer };
    if (water) yield { id: 'lakes', name: 'Lakes', as: 'water', layer: water };
    const coast = geo.borders(ground);
    coast.name = 'Coast';
    yield { id: 'coast', name: 'Coast', as: 'coast', layer: coast };
    await frame();

    const shires = buildShires(base, places, names), whole = geo.clip(shires, ground), lines = geo.clip(geo.borders(shires, 'inner'), ground);
    lines.name = 'Shire borders';
    yield { id: 'borders', name: lines.name, as: 'border', layer: lines };
    const rail = buildRail(base, places).layer('Railway');
    yield { id: 'rail', name: 'Railway', as: 'rail', layer: rail };
    await frame();

    const roads = geo.merge([buildRoads(base, places).layer('Roads'), streets]);
    roads.name = 'Roads';
    yield { id: 'roads', name: 'Roads', as: 'road', layer: roads };

    whole.name = 'Shires';
    yield { id: 'shires', name: 'Shires', as: 'region', layer: whole };
    const tops = new Gather(0), chosen = [];
    for (const i of Array.from(z.keys()).filter((c) => z[c] > 480).sort((a, b) => z[b] - z[a])) {
        const x = i % W + 0.5, y = Math.floor(i / W) + 0.5;
        if (chosen.length >= 18) break;
        if (chosen.some((p) => Math.hypot(p[0] - x, p[1] - y) * CELL < 8.5) || [1, -1, W, -W].some((d) => z[i + d] > z[i])) continue;
        chosen.push([x, y]);
        tops.add([place(x, y)], { name: names.peak(), metres: Math.round(z[i]) });
    }
    yield { id: 'peaks', name: 'Peaks', as: 'peak', layer: tops.layer('Peaks') };

    const seas = new Gather(0), spots = [['The Long Sea', 0.12, 0.42], ['Hallow Bay', 0.5, 0.93], ['Eastern Deeps', 0.93, 0.62], ['North Water', 0.32, 0.07]];
    for (const [name, x, y] of spots) if (!land[Math.floor(y * H) * W + Math.floor(x * W)]) seas.add([place(x * W, y * H)], { name });
    yield { id: 'seas', name: 'Seas', as: 'sea', layer: seas.layer('Seas') };

    const points = new Gather(0);
    for (const p of places) points.add([p.at], { name: p.name, people: p.people, rank: p.tier, metres: Math.round(z[p.i]), capital: p === places[0] });
    yield { id: 'places', name: 'Towns', as: 'city', layer: points.layer('Towns') };
}
