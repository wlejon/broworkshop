// The city's people (scenery/ped_paths.js, ped_walk.js) against what the
// street level asks of them, without rendering: they keep to the sidewalks
// (off every carriageway but at a junction's crosswalk), clear of the
// buildings and the street furniture; they walk at a person's pace, both ways;
// downtown holds more than the houses do; where they are is a function of the
// time and their street alone (a street made again, in another order, holds
// the same people in the same places); and a strike takes those in what it
// wrecks, sends those about it running, and the street fills again later.
//
//   bro-headless --grant files demos/metropolis tests/test_peds.js

import { loadOrGenerateCity } from "/lib/city/cache.js";
import { gradedHeight } from "/lib/city/ground.js";
import { terrainHeight } from "/app/world/terrain_field.js";
import { makeSite, chosenSeed } from "/app/world/site.js";
import { placeProps, nearestRoad } from "/app/scenery/street_props.js";
import { createPedNetwork } from "/app/scenery/ped_paths.js";
import { walkersOf, standersOf, personAt, walkAt } from "/app/scenery/ped_walk.js";

let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) failed++; };

const SITE = makeSite(chosenSeed());
const { city } = loadOrGenerateCity(SITE, { sources: ['/app/world'] });
const groundBatch = (xz, out) => { for (let i = 0; i < out.length; i++) out[i] = gradedHeight(city.ground, terrainHeight, xz[2 * i], xz[2 * i + 1]); };
const placed = placeProps(city);
const shelters = placed.shelter.map((p) => ({ x: p.x, z: p.z }));
const poles = placed.lamp.flatMap((p) => [p.x, p.z]);
const net = createPedNetwork(city, { groundBatch, shelters, poles });
const G = city.graph, deg = G.nodes.map((n) => n.edges.length);
const c = SITE.centers[0];

// The people of the areas within R of downtown's centre, and of a stretch of houses.
function peopleOf(N, ids) {
    const L = [];
    for (const id of ids) {
        const A = N.build(N.areas[id]);
        A.loops.forEach((_, li) => L.push(...walkersOf(A, li)));
        L.push(...standersOf(A));
    }
    return L;
}
const ids = net.near(c.x, c.z, 400);
const P = peopleOf(net, ids);
const walkers = P.filter((X) => !X.stand), standers = P.filter((X) => X.stand);
console.log(`${ids.length} streets and parks within 400 m of downtown: ${walkers.length} walkers, ${standers.length} standing`);
check(walkers.length > 300 && standers.length > 30, `downtown is peopled (${walkers.length} walking, ${standers.length} standing)`);

// Where they are over a few minutes: on a sidewalk or a crosswalk, clear of the masses and props.
// (Each prop a circle about its pole, or a box in its own frame: +x toward the road, +z along
// it, prop_meshes.js; a person 0.22 m about their middle.)
const props = [];
const BOX = { shelter: [0.95, 1.95], bench: [0.27, 0.95] };
for (const [k, list] of Object.entries(placed)) for (const p of list) props.push({ k, x: p.x, z: p.z, yaw: p.yaw, r: { lamp: 0.25, signal: 0.3, signalSt: 0.3, hydrant: 0.3, bin: 0.35, nameSign: 0.2, stop: 0.2, bollard: 0.2 }[k] ?? 0.3 });
const pc = new Map();
for (const p of props) { const k = Math.floor(p.x / 8) * 100003 + Math.floor(p.z / 8); (pc.get(k) ?? pc.set(k, []).get(k)).push(p); }
const hitKinds = {};
const nearProp = (x, z) => {
    for (let a = Math.floor(x / 8) - 1; a <= Math.floor(x / 8) + 1; a++) for (let b = Math.floor(z / 8) - 1; b <= Math.floor(z / 8) + 1; b++)
        for (const p of pc.get(a * 100003 + b) ?? []) {
            const dx = x - p.x, dz = z - p.z, B = BOX[p.k];
            let hit;
            if (B) { const c = Math.cos(p.yaw), s = Math.sin(p.yaw); hit = Math.abs(dx * c - dz * s) < B[0] + 0.22 && Math.abs(dx * s + dz * c) < B[1] + 0.22; }
            else hit = Math.hypot(dx, dz) < p.r + 0.22;
            if (hit) { hitKinds[p.k] = (hitKinds[p.k] ?? 0) + 1; return true; }
        }
    return false;
};
const nearJunction = (x, z) => G.nodes.some((n, i) => (deg[i] >= 3 || deg[i] === 1) && Math.hypot(n.x - x, n.z - z) < 30);
let samples = 0, onRoad = 0, offCrossing = 0, inMass = 0, byProp = 0, badY = 0;
const o = {};
for (const t of [0, 37, 95, 211, 600]) {
    for (const X of P) {
        if (!personAt(X, t, [], o)) continue;
        samples++;
        const k = nearestRoad(city.ground, o.x, o.z).kerb;
        if (k < 0.2) { onRoad++; if (!nearJunction(o.x, o.z)) offCrossing++; }
        if (net.inMass(o.x, o.z, 0.15)) inMass++;
        // (Those waiting in a bus shelter are in it by design.)
        if (k > 0.2 && X.face !== 'road' && nearProp(o.x, o.z)) byProp++;
        if (Math.abs(o.y - gradedHeight(city.ground, terrainHeight, o.x, o.z)) > 0.35) badY++;
    }
}
check(offCrossing === 0, `no one on a carriageway but at a junction's crossing (${offCrossing} of ${samples}; ${onRoad} crossing)`);
check(onRoad < samples * 0.08, `most are on the sidewalks (${(100 * onRoad / samples).toFixed(1)} % crossing)`);
check(inMass === 0, `no one inside a building (${inMass})`);
check(byProp < samples * 0.002, `clear of the street furniture (${byProp} of ${samples} within reach of one: ${JSON.stringify(hitKinds)})`);
check(badY < samples * 0.002, `feet on the ground (${badY} more than 0.35 m off it)`);

// Their pace, and both ways along a sidewalk.
const v = walkers.map((W) => W.v).sort((a, b) => a - b);
check(v[Math.floor(v.length * 0.1)] >= 0.85 && v[Math.floor(v.length * 0.5)] > 1.2 && v[Math.floor(v.length * 0.5)] < 1.5 && v[v.length - 1] <= 1.6,
    `walking at a person's pace (10th ${v[Math.floor(v.length * 0.1)].toFixed(2)}, median ${v[Math.floor(v.length * 0.5)].toFixed(2)}, fastest ${v[v.length - 1].toFixed(2)} m/s)`);
{
    // Moving over one second: their speed between, and the way they go along their side.
    let fast = 0, n = 0, plus = 0, minus = 0;
    const a = {}, b = {};
    for (const W of walkers) {
        walkAt(W, 300, a); walkAt(W, 300.5, b);
        if (a.gait < 1 || b.gait < 1) continue;
        const sp = Math.hypot(b.x - a.x, b.z - a.z) / 0.5;
        n++; if (sp > 1.75) fast++;
        const l = W.legs.find((q) => q.t === 'side');
        if (l) { if (l.dir > 0) plus++; else minus++; }
    }
    check(fast < n * 0.01, `no one darts (${fast} of ${n} over 1.75 m/s)`);
    check(plus > walkers.length * 0.25 && minus > walkers.length * 0.25, `both ways along the sidewalks (${plus} / ${minus})`);
}

// Downtown against the houses: people a km of sidewalk.
{
    const per = (ids) => {
        let len = 0, n = 0;
        for (const id of ids) {
            const A = net.build(net.areas[id]);
            if (A.kind !== 'chain') continue;
            len += 2 * A.L;
            A.loops.forEach((_, li) => { n += walkersOf(A, li).length; });
        }
        return len ? 1000 * n / len : 0;
    };
    const down = per(net.near(c.x, c.z, 300));
    // The houses: the lots of the house zone farthest from every centre.
    let far = null, fd = 0;
    for (const L of city.lots) if (L.zone === 'house') { const d = Math.min(...SITE.centers.map((q) => Math.hypot(L.x - q.x, L.z - q.z))); if (d > fd) { fd = d; far = L; } }
    const subs = far ? per(net.near(far.x, far.z, 300)) : 0;
    check(down > 4 * subs && down > 40, `busier downtown than among the houses (${down.toFixed(0)} against ${subs.toFixed(0)} walkers a km of sidewalk)`);
}

// The same street made again (another network, its streets made in the other order): the same people where they were.
{
    const net2 = createPedNetwork(city, { groundBatch, shelters, poles });
    const P2 = peopleOf(net2, [...ids].reverse());
    const at = new Map();
    for (const X of P) if (personAt(X, 123.4, [], o)) at.set(X.key, [o.x, o.y, o.z, o.yaw]);
    let same = 0, diff = 0;
    for (const X of P2) {
        if (!personAt(X, 123.4, [], o)) continue;
        const q = at.get(X.key);
        if (q && Math.abs(q[0] - o.x) < 1e-6 && Math.abs(q[1] - o.y) < 1e-6 && Math.abs(q[2] - o.z) < 1e-6 && Math.abs(q[3] - o.yaw) < 1e-9) same++; else diff++;
    }
    check(diff === 0 && same === at.size, `a street made again holds the same people in the same places (${same} same, ${diff} differ, of ${at.size})`);
}

// A strike downtown: none left in what it wrecked, those about it running, the street empty a
// minute on, and filling again some minutes later where it was not wrecked.
{
    const S = { id: 0, x: c.x, z: c.z, wrecked: 180, t0: 50, front: 500 };
    const list = [S];
    let inside = 0, running = 0, nearBefore = 0, nearAfter = 0, back = 0;
    const r1 = 2.5 * S.wrecked;
    for (const X of P) {
        if (personAt(X, 55, list, o) && Math.hypot(o.x - S.x, o.z - S.z) < S.wrecked) inside++;
        if (personAt(X, 52.5, list, o) && o.gait > 1.5) running++;
        if (personAt(X, 49, list, o) && Math.hypot(o.x - S.x, o.z - S.z) < r1) nearBefore++;
        if (personAt(X, 110, list, o) && Math.hypot(o.x - S.x, o.z - S.z) < r1 * 0.9) nearAfter++;
        if (personAt(X, 50 + 600, list, o) && Math.hypot(o.x - S.x, o.z - S.z) < r1) back++;
    }
    check(inside === 0, `none left in what the strike wrecked (${inside})`);
    check(running > nearBefore * 0.3, `those about it run (${running} running of ${nearBefore})`);
    check(nearAfter < nearBefore * 0.1, `the street empties about it (${nearAfter} a minute on, of ${nearBefore})`);
    check(back > 0 && back < nearBefore, `and fills again later, but for what it wrecked (${back} ten minutes on)`);
}

console.log(failed ? `${failed} FAILED` : 'ALL PASS');
