// shoals.js — the fish of the reef, kind by kind: where each lives, how it
// goes about, and the rounds the great shoals make. They are steered on the
// GPU (shoals.bk); at their hour they come out of the reef, and when it is
// past they go in.
import { hook, kernels } from "/lib/nature/build.js";
import { random } from "/lib/nature/noise.js";
import { fish } from "/app/fish.js";
import { legsOf, onWay } from "/app/round.js";

const HOVER = 0, ROAM = 1, SHOAL = 2, NOWHERE = [0, 999, 0, 1];
const DAY = (day) => day.elevation > -2, NIGHT = (day) => day.elevation < -3;

const DISC = [[0, 0.024], [0.07, 0.065], [0.18, 0.175], [0.42, 0.262], [0.68, 0.215], [0.9, 0.07], [1, 0.045]];
const OVAL = [[0, 0.042], [0.08, 0.085], [0.2, 0.14], [0.4, 0.172], [0.68, 0.122], [0.9, 0.048], [1, 0.035]];
const LONG = [[0, 0.02], [0.08, 0.048], [0.2, 0.08], [0.42, 0.102], [0.72, 0.07], [0.92, 0.026], [1, 0.02]];
const SLIM = [[0, 0.015], [0.1, 0.038], [0.25, 0.062], [0.45, 0.073], [0.75, 0.05], [0.93, 0.02], [1, 0.016]];

/**
 * Each kind: paint, fish.bk's number for it; shape, fish.js's; count, size (m);
 * mode and the rest, shoals.bk's; `about`, the corals it lives among; `when`
 * it is out; `way`, for a shoal, the round it makes: places, and s from each to the next.
 */
const KINDS = {
    fusilier: { paint: 0, shape: { deep: LONG, tail: [0.22, 0.15, 0.66], dorsal: [0.3, 0.86, 0.05, 0.018], anal: [0.58, 0.88, 0.04, 0.018] }, silver: 0.45, stiff: 0.6,
        count: 420, size: 0.21, mode: SHOAL, parties: 2, cruise: 0.75, dash: 2.6, turn: 2.2, room: 0.24, sense: 1.0, with_: 1.0, ranges: 1.7, keeps: 0.5, when: DAY,
        way: [[6, -2.2, 8], [0, -4.6, 5], [1, -5.2, -13], [-6, -4.2, -20], [-3, -3, -30], [8, -3.4, -26], [12, -2.0, -10], [13, -2.0, 4], [2, -3.0, 14], [-10, -1.9, 10], [-12, -1.8, -4], [-5, -3.2, -15], [5, -2.6, -12]] },
    silverside: { paint: 2, shape: { deep: SLIM, tail: [0.18, 0.11, 0.6], dorsal: [0.55, 0.72, 0.05, 0.02], pec: 0.09 }, silver: 1, stiff: 0.4,
        count: 6000, size: 0.085, mode: SHOAL, parties: 1, cruise: 0.3, dash: 2.2, turn: 4, room: 0.095, sense: 0.26, with_: 1.3, ranges: 1.35, keeps: 0.4, crowd: 1, when: DAY,
        way: [[-2.4, -2.6, 3], [-1, -3.4, -1], [1.5, -3, -10], [-2, -2.6, -13], [-3.5, -3.6, -7], [0.5, -4.2, 2], [2, -3, 7]] },
    chromis: { paint: 9, shape: { deep: OVAL, tail: [0.22, 0.14, 0.6] }, silver: 0.4, stiff: 0.5,
        count: 620, size: 0.085, mode: HOVER, parties: 31, cruise: 0.14, dash: 1.4, turn: 5, room: 0.12, sense: 0.6, with_: 0.25, ranges: 0.85, keeps: 0.24, stays: 1, about: ['staghorn', 'table'], homes: 34, when: DAY },
    anthias: { paint: 1, shape: { deep: OVAL.map(([t, v]) => [t, v * 0.86]), tail: [0.26, 0.17, 0.75], dorsal: [0.24, 0.9, 0.075, 0.06] }, silver: 0.2, stiff: 0.45,
        count: 560, size: 0.1, mode: HOVER, parties: 28, cruise: 0.2, dash: 1.4, turn: 5, room: 0.15, sense: 0.6, with_: 0.2, ranges: 1.15, keeps: 0.25, stays: 1, about: ['fan', 'plates', 'tubes'], homes: 30, when: DAY },
    sergeant: { paint: 3, shape: { deep: OVAL.map(([t, v]) => [t, v * 1.25]), tail: [0.2, 0.15, 0.5] }, silver: 0.4, stiff: 0.5,
        count: 60, size: 0.15, mode: ROAM, parties: 5, cruise: 0.3, dash: 1.8, turn: 3.5, room: 0.28, sense: 1.4, with_: 0.5, ranges: 1.2, keeps: 0.35, stays: 26, about: ['boulder', 'lumps'], homes: 40, when: DAY },
    butterfly: { paint: 4, shape: { deep: DISC, tail: [0.15, 0.1, 0.05], dorsal: [0.25, 0.97, 0.05, 0.085], anal: [0.5, 0.97, 0.06, 0.085], wide: 0.2 }, silver: 0.1, stiff: 0.8,
        count: 22, size: 0.15, mode: ROAM, parties: 11, cruise: 0.22, dash: 1.4, turn: 3.2, room: 0.2, sense: 2.4, with_: 0.6, ranges: 0.7, keeps: 0.18, stays: 18, about: ['staghorn', 'bush', 'table'], homes: 60, when: DAY },
    tang: { paint: 5, shape: { deep: DISC.map(([t, v]) => [t, v * 0.82]), tail: [0.19, 0.16, 0.45], dorsal: [0.2, 0.96, 0.05, 0.055], anal: [0.45, 0.96, 0.045, 0.055], wide: 0.24 }, silver: 0.1, stiff: 0.85,
        count: 26, size: 0.22, mode: ROAM, parties: 4, cruise: 0.42, dash: 2, turn: 2.8, room: 0.4, sense: 2, with_: 0.7, ranges: 1.3, keeps: 0.3, stays: 22, about: ['table', 'staghorn'], homes: 40, when: DAY },
    parrot: { paint: 6, shape: { deep: OVAL.map(([t, v]) => [t, v * 0.88 + (t < 0.15 ? 0.022 : 0)]), tail: [0.18, 0.15, 0.3], dorsal: [0.24, 0.92, 0.05, 0.05], wide: 0.5 }, silver: 0.1, stiff: 0.9,
        count: 11, size: 0.46, mode: ROAM, parties: 6, cruise: 0.45, dash: 2.2, turn: 1.8, room: 0.8, sense: 3, with_: 0.3, ranges: 0.9, keeps: 0.28, stays: 15, about: ['boulder', 'lumps'], homes: 40, when: DAY },
    angel: { paint: 8, shape: { deep: DISC.map(([t, v]) => [t, v * 0.9]), tail: [0.16, 0.12, 0.02], dorsal: [0.24, 0.98, 0.05, 0.09], anal: [0.5, 0.98, 0.06, 0.08], wide: 0.24 }, silver: 0.05, stiff: 0.85,
        count: 6, size: 0.32, mode: ROAM, parties: 3, cruise: 0.3, dash: 1.8, turn: 2, room: 0.6, sense: 3, with_: 0.5, ranges: 0.8, keeps: 0.3, stays: 20, about: ['barrel', 'plates', 'tubes'], homes: 24, when: DAY },
    clown: { paint: 7, shape: { deep: OVAL.map(([t, v]) => [t, v * 0.95]), tail: [0.17, 0.11, -0.2], dorsal: [0.24, 0.92, 0.06, 0.07], wide: 0.5 }, silver: 0, stiff: 0.2,
        count: 48, size: 0.085, mode: HOVER, parties: 16, cruise: 0.12, dash: 0.8, turn: 6, room: 0.08, sense: 0.4, with_: 0.1, ranges: 0.2, keeps: 0.06, stays: 1, about: ['anemone'], homes: 16, over: 0.1, wary: 0.3, when: () => true },
    trevally: { paint: 10, shape: { deep: OVAL.map(([t, v]) => [t, v * (t > 0.9 ? 0.5 : 0.95)]), tail: [0.24, 0.21, 0.78], dorsal: [0.42, 0.95, 0.12, 0.012], anal: [0.55, 0.95, 0.1, 0.012], pec: 0.2, wide: 0.4 }, silver: 0.85, stiff: 0.85,
        count: 14, size: 0.62, mode: SHOAL, parties: 1, cruise: 1.0, dash: 4, turn: 1.2, room: 0.9, sense: 3.5, with_: 1, ranges: 2.2, keeps: 1, when: (day) => day.elevation > -8,
        way: [[4, -4, -30], [-9, -4.5, -27], [-17, -4, -18], [-8, -3.4, -14], [6, -3.4, -14], [17, -4, -17], [13, -5, -29]] },
    // (Long and slow, round the reef's edges where the sand begins; it keeps well off one who swims.)
    shark: { paint: 12, shape: { deep: [[0, 0.03], [0.06, 0.05], [0.2, 0.068], [0.38, 0.072], [0.6, 0.05], [0.85, 0.026], [1, 0.018]], wide: 0.85, tail: [0.2, 0.11, 0.25], dorsal: [0.31, 0.43, 0.11, 0.012], anal: [0.7, 0.76, 0.03, 0.01], pec: 0.2, stem: 0.85 },
        silver: 0.05, stiff: 0.45, count: 2, size: 1.45, mode: ROAM, parties: 2, cruise: 0.5, dash: 1.4, turn: 0.7, room: 2, sense: 4, with_: 0, ranges: 2.4, keeps: 0.7, stays: 30, wary: 4,
        about: ['boulder', 'lumps', 'clam'], homes: 26, over: 0.2, when: () => true },
    soldier: { paint: 11, shape: { deep: OVAL.map(([t, v]) => [t, v * 1.1]), tail: [0.2, 0.16, 0.62], dorsal: [0.26, 0.86, 0.08, 0.07] }, silver: 0.15, stiff: 0.6,
        count: 110, size: 0.17, mode: HOVER, parties: 14, cruise: 0.16, dash: 1.5, turn: 4, room: 0.24, sense: 0.9, with_: 0.2, ranges: 0.9, keeps: 0.3, stays: 1, about: ['plates', 'boulder', 'fan'], homes: 22, when: NIGHT },
};

/** The fish over `garden` (garden.js's colonies) and `shape` (shape.js). update(dt, eye, day). */
export async function createShoals(scene, { garden, shape, net }) {
    const m = await kernels('shoals'), begin = m.kernel('k_begin'), swim = m.kernel('k_swim'), empty = m.kernel('k_empty'), sort = m.kernel('k_sort');
    const { CELLS, HELD } = m.consts, filled = bro.kernel.createBuffer(4 * CELLS), held = bro.kernel.createBuffer(4 * CELLS * HELD), rnd = random(3344), made = {};
    const { buffer: reef, ...grid } = shape.field;
    for (const [name, kind] of Object.entries(KINDS)) {
        const homes = kind.way ?? dwellings(garden.colonies.filter((c) => kind.about.includes(c.kind)), shape, kind, rnd);
        if (!homes.length) continue;
        const { count, size, mode, parties, cruise, dash, turn, room, sense, with_, ranges, keeps, stays = 1, crowd = 0, wary = 0.7 + 1.6 * kind.size } = kind;
        // (Any more than a hundred look only in the cells about them: all to all, three such kinds cost the frame most of a ms.)
        const told = { count, homes: homes.length, mode, parties, size, cruise, dash, turn, room, sense, with_, ranges, keeps, stays, wary, crowd: crowd ? 2 : count > 100 ? 1 : 0, out: 1 };
        const homesAt = bro.kernel.createBuffer(new Float32Array(homes.flatMap((h) => [...h, 0]))), boundAt = bro.kernel.createBuffer(16 * parties);
        const state = [0, 1].map(() => bro.kernel.createBuffer(64 * count)), rows = [0, 1].map(() => bro.kernel.createBuffer(64 * count)), spheres = bro.kernel.createBuffer(16 * count), social = bro.kernel.createBuffer(64 * count);
        begin.dispatch(count, homesAt, state[0], told);
        const lods = [0, 1, 2].map((l) => ({ mesh: fish(kind.shape, l), minDistance: [0, 14 * size, 45 * size][l], maxDistance: [14 * size, 45 * size, 60][l], fade: 0.1, castsShadow: crowd ? l === 2 : l === 1 && size > 0.1 }));
        const node = scene.createInstancedMesh({ name, mesh: lods[0].mesh, lods, capacity: count, followInstances: true });
        await hook(node, 'fish', { ...net.uniforms, kind: kind.paint, silver: kind.silver, stiff: kind.stiff }, net.textures);
        node.doubleSided = true;
        node.cullMargin = 0.4;
        made[name] = { kind, node, homes, homesAt, way: kind.way, legs: kind.way && legsOf(kind.way), boundAt, state, rows, spheres, social, told, turn: 0 };
    }
    let time = 0, asked = 0, sharks = [];
    // (Where the sharks are, read back twice a second without waiting on it: what keeps from them, keeps from where they were.)
    const findSharks = () => {
        if (!made.shark || time < asked) return;
        asked = time + 0.5;
        made.shark.spheres.readAsync(Float32Array).then((a) => { sharks = Array.from({ length: made.shark.told.count }, (_, i) => [a[4 * i], a[4 * i + 1], a[4 * i + 2], 2.6]); });
    };
    const shoals = {
        kinds: made,
        update(dt, eye, day, large = NOWHERE) {
            if (dt <= 0) return;
            time += dt;
            findSharks();
            // What small fish keep from: the hunters, when they are out, and whatever `large` goes by.
            // (Of the large and the sharks, the one by the eye, where it is seen.)
            const hunts = made.trevally, near = [large, ...sharks].sort((a, b) => Math.hypot(a[0] - eye[0], a[1] - eye[1], a[2] - eye[2]) - Math.hypot(b[0] - eye[0], b[1] - eye[1], b[2] - eye[2]))[0];
            const foes = [hunts.told.out ? [...boundNow(hunts, time, 0).slice(0, 3), 2.2] : NOWHERE, near];
            for (const s of Object.values(made)) {
                s.told.out = s.kind.when(day) ? 1 : 0;
                if (s.way) s.boundAt.write(new Float32Array(Array.from({ length: s.told.parties }, (_, i) => boundNow(s, time, i)).flat()));
                const a = s.turn, b = s.turn ^= 1;
                if (s.told.crowd) { empty.dispatch(CELLS, filled); sort.dispatch(s.told.count, s.state[a], filled, held, s.told.sense); }
                swim.dispatch(s.told.count, s.state[a], s.state[b], s.rows[b], s.spheres, s.homesAt, s.boundAt, reef, filled, held, s.social, grid, s.told, eye, foes[0], foes[1], time, Math.min(dt, 0.05), a);
                s.node.setInstanceRows(s.rows[b], s.told.count);
                s.node.setInstanceCullSpheres(s.spheres);
                s.node.setCullBounds([-60, -20, -60], [60, 0, 60]);
            }
        },
        /** Let them find their places before they are seen. */
        async settle(s, eye, day) {
            for (let k = 1; k <= 20 * s; k++) {
                shoals.update(0.05, eye, day);
                // (Not all in one go: the GPU has the screen to keep.)
                if (k % 8 === 0) await made.angel.spheres.readAsync(Float32Array);
            }
        },
    };
    return shoals;
}

/** As many of the colonies as the kind has homes, well apart, `over` their size off the rock: the places it lives by. */
function dwellings(colonies, shape, { homes: count, keeps, over = 0.25 }, rnd) {
    const left = [...colonies], homes = [];
    while (homes.length < count && left.length) {
        const c = left.splice(Math.floor(rnd() * left.length), 1)[0], p = c.p.map((v, i) => v + over * c.size * c.n[i]);
        // (In a crack no fish of the kind could turn about.)
        if (shape.clear(...p) < 0.5 * keeps || shape.clear(p[0], p[1] + keeps, p[2]) < 0.8 * keeps) continue;
        if (homes.some((h) => Math.hypot(h[0] - p[0], h[1] - p[1], h[2] - p[2]) < 1.2)) continue;
        homes.push(p);
    }
    return homes;
}

/** Where party i of a shoal is bound at `time`: on round its way, as fast as it cruises; and that pace. */
function boundNow({ way, legs, told: { cruise, parties } }, time, i) {
    const round = legs.reduce((a, b) => a + b, 0);
    let far = (time * cruise + round * i / parties) % round, k = 0;
    while (k < legs.length - 1 && far > legs[k]) far -= legs[k++];
    return [...onWay(way, k, far / legs[k]), cruise];
}
