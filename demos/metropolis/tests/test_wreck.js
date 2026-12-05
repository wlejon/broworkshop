// The city's buildings struck: real metropolis buildings built into a Solid of their own,
// as the app builds them (lib/city/solid_build.js), and hit by what the app throws (F: 2 t
// at 150 m/s, G: 400 t at 90 m/s) and by a mech (80 t at 20 and 40 m/s, and five 40 m/s
// blows on one spot of the ground storey), stepped at 120 Hz; and woken whole with nothing
// thrown, which it stands. Each line says what of the
// building is lost (come more than a metre from where it stood), what of its top storey
// still stands (within 0.3 m), how far the members left in place were pushed in, the joints
// broken, and where the striker ended. A building woken whole loses nothing. A mech hit,
// however placed, dents a building and leaves it standing; one over 20 m loses next to
// nothing (under 5%), and stands five blows on one spot (a house's hole a body across is
// much of the house).
//
//   bro-headless demos/metropolis demos/metropolis/tests/test_wreck.js
//       [-- --only NAME --strength K --substeps N --trace --why]
// (--trace: the striker and the solid as they go; --why: the joints broken, by the kinds of
// member they join, 0.1 s after a woken building wakes, 0.6 s after the blows, and at the end.)

import { waitFor } from "/lib/kit/test.js";
import { KIND } from "/lib/city/structure.js";
import { MASS_FLOATS } from "/lib/city/buildings.js";
import { planBuilding, addPlan, planMember, groundLayer, layGround, STRENGTH, SUBSTEPS } from "/lib/city/solid_build.js";
import { wreckSites, STRIKERS as SHOTS } from "/app/tests/wreck_sites.js";

waitFor(() => Boolean(globalThis.__metropolis), "mounted", 60000);
const m = globalThis.__metropolis;
let ready = false; m.whenReady().then(() => { ready = true; });
waitFor(() => ready, "ready", 600000);

const city = m.city, D = city.masses.data, blds = city.masses.buildings, groundAt = city.graded;
const argv = bro.app.argv, only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : null;
const flag = (f, d) => argv.includes(f) ? +argv[argv.indexOf(f) + 1] : d;
const BUILDINGS = wreckSites(city, m.site.centers[0]);
const HZ = 120;
// Where on the front: at a height (m over the mass's foot), `n` blows 1 s apart.
const CASES = [
    { name: 'untouched', shot: 'mech20', at: 0.5, n: 0 },
    // Every member woken, nothing thrown: it holds itself up.
    { name: 'woken', shot: 'mech20', at: 0.5, n: 0, wake: true },
    { name: 'mech20 mid', shot: 'mech20', at: 0.5 },
    { name: 'mech40 mid', shot: 'mech40', at: 0.5 },
    { name: 'mech40 x5 ground', shot: 'mech40', at: 2.5, n: 5 },
    { name: 'F mid', shot: 'F', at: 0.5 },
    { name: 'G mid', shot: 'G', at: 0.5 },
    { name: 'G ground', shot: 'G', at: 3 },
];

function run(bname, c) {
    const g = BUILDINGS[bname], b = blds[g], o = b.first * MASS_FLOATS;
    const s = bro.dynamics.createSolid({ ground: -1000, substeps: flag('--substeps', SUBSTEPS) });
    const B = addPlan(s, planBuilding(D, b, groundAt, { strength: flag('--strength', STRENGTH) }));
    layGround(groundLayer(s, groundAt), B.bounds, D, b);
    const ids = B.ids, n = ids.length;
    const members = Array.from({ length: n }, (_, i) => planMember(B.plan, i));
    const JP = B.plan.jointPairs, joints = Array.from({ length: B.plan.nj }, (_, k) => ({ a: JP[3 * k], b: JP[3 * k + 1], type: JP[3 * k + 2] }));
    const rest = s.poses();
    let live = 0, topY = -Infinity;
    for (let i = 0; i < n; i++) {
        if (members[i].kind !== KIND.foundation) live++;
        topY = Math.max(topY, rest[7 * ids[i] + 1]);
    }
    const top = [];
    for (let i = 0; i < n; i++) if (rest[7 * ids[i] + 1] > topY - 4) top.push(i);

    const shot = SHOTS[c.shot], yaw = D[o + 3], nx = Math.sin(yaw), nz = Math.cos(yaw);
    const y = D[o + 1] + (c.at < 1 ? c.at * D[o + 5] : c.at);
    const dist = D[o + 6] + 25;
    const half = shot.shape === 'box' ? shot.half : [shot.radius * 0.8, shot.radius * 0.8, shot.radius * 0.8];
    const fire = () => s.addBox({ half, mass: shot.mass, position: [D[o] + nx * dist, y, D[o + 2] + nz * dist],
        velocity: [-nx * shot.speed, 0, -nz * shot.speed], friction: 0.6 });
    const blows = c.n ?? 1;
    let body = -1, ms = 0, steps = 0;
    const step = () => { s.step(1 / HZ); ms += s.counts.stepMs; steps++; };
    for (let k = 0; k < blows; k++) {
        body = fire();
        for (let i = 0; i < HZ; i++) {
            step();
            if (argv.includes('--trace') && i % 10 === 0) {
                const q = s.pose(body), v = s.velocity(body), cc = s.counts;
                console.log(`SHOT ${i} into ${(D[o + 6] - ((q[0] - D[o]) * nx + (q[2] - D[o + 2]) * nz)).toFixed(2)} y ${q[1].toFixed(1)} v ${[...v].slice(0, 3).map((x) => x.toFixed(1))} awake ${cc.awake} broken ${cc.broken}`);
            }
        }
    }
    if (c.wake) for (let i = 0; i < n; i++) s.wake(ids[i]);
    // (--why: after 0.1 s and at the end, the joints broken by the kinds they join and the way
    // they were joined.)
    const why = (when) => {
        const K = ['foundation', 'slab', 'column', 'wall', 'roof'], by = new Map();
        joints.forEach((J, k) => {
            const st = s.joint(B.jointIds[k]);
            const key = `${K[members[J.a].kind]}-${K[members[J.b].kind]} ${['V', 'H'][J.type] ?? 'in'}`;
            const e = by.get(key) ?? { n: 0, broken: 0, slip: 0, turn: 0 };
            e.n++; if (st.broken) e.broken++; e.slip = Math.max(e.slip, st.slip); e.turn = Math.max(e.turn, st.turn);
            by.set(key, e);
        });
        for (const [k, e] of by) if (e.broken || e.slip > 0.05 || e.turn > 0.05) console.log(`WHY ${when} ${k.padEnd(22)} ${e.broken} of ${e.n} broken; slip up to ${e.slip.toFixed(3)} m, turn ${e.turn.toFixed(3)}`);
    };
    if (argv.includes('--why')) { for (let i = 0; i < HZ / 10; i++) s.step(1 / HZ); why('0.1 s'); }
    for (let i = 0; i < 5 * HZ; i++) {
        step();
        if (argv.includes('--why') && i === Math.round(0.6 * HZ)) why('0.6 s');
        if (argv.includes('--trace') && i % (i < HZ ? 6 : 30) === 0) {
            const cc = s.counts, P = s.poses();
            let sag = 0;
            for (let k = 0; k < n; k++) sag = Math.min(sag, P[7 * ids[k] + 1] - rest[7 * ids[k] + 1]);
            const q = body >= 0 ? s.pose(body) : [0, 0, 0];
            const sv = body >= 0 ? s.velocity(body) : [0, 0, 0];
            // (The awake members' speeds: the fastest, and how many are over 0.1 m/s, the
            // speed under which a member is still.)
            let fast = 0, moving = 0;
            for (const a of s.awakeBodies()) {
                const v = s.velocity(a), sp = Math.hypot(v[0], v[1], v[2]);
                fast = Math.max(fast, sp); if (sp > 0.1) moving++;
            }
            console.log(`TRACE ${(i / HZ).toFixed(2)} s striker ${[...q].slice(0, 3).map((x) => x.toFixed(1))} v ${[...sv].slice(0, 3).map((x) => x.toFixed(2))} awake ${cc.awake} (${moving} over 0.1 m/s, fastest ${fast.toFixed(2)}) broken ${cc.broken} contacts ${cc.contacts} lowest sag ${sag.toFixed(2)} m`);
        }
    }
    if (argv.includes('--why')) why('end');
    const now = s.poses();
    let lost = 0, topUp = 0, dent = 0;
    for (let i = 0; i < n; i++) {
        if (members[i].kind === KIND.foundation) continue;
        const k = 7 * ids[i], d = Math.hypot(now[k] - rest[k], now[k + 1] - rest[k + 1], now[k + 2] - rest[k + 2]);
        if (d > 1) lost++;
        else dent = Math.max(dent, d);
    }
    for (const i of top) {
        const k = 7 * ids[i];
        if (Math.hypot(now[k] - rest[k], now[k + 1] - rest[k + 1], now[k + 2] - rest[k + 2]) < 0.3) topUp++;
    }
    const cc = s.counts;
    const p = body >= 0 ? s.pose(body) : [D[o] + nx * dist, 0, D[o + 2] + nz * dist];
    // Into the building: how far past the front face the striker's centre is.
    const into = D[o + 6] - ((p[0] - D[o]) * nx + (p[2] - D[o + 2]) * nz);
    const line = `${bname.padEnd(8)} ${c.name.padEnd(18)} lost ${(100 * lost / live).toFixed(1).padStart(5)}%  top ${(100 * topUp / top.length).toFixed(0).padStart(3)}% standing  ` +
        `dent ${dent.toFixed(2)} m  broken ${cc.broken} of ${cc.joints}  striker ${into.toFixed(1)} m in  (${live} members, ${(D[o + 5]).toFixed(0)} m; ${(ms / steps).toFixed(2)} ms a step)`;
    console.log('WRECK ' + line);
    s.destroy();
    return { lost: lost / live, top: topUp / top.length };
}

const failed = [];
for (const bname of Object.keys(BUILDINGS)) {
    if (BUILDINGS[bname] < 0) { console.log(`WRECK no ${bname} found`); continue; }
    for (const c of CASES) {
        if (only && !c.name.startsWith(only) && only !== bname) continue;
        const r = run(bname, c);
        const g = BUILDINGS[bname], tall = D[blds[g].first * MASS_FLOATS + 5] >= 20;
        // Woken whole, nothing lost; one mech hit leaves it standing (its top storey 80% in
        // place) and, a building over 20 m, losing under 5% (a house's hole a body across is
        // much of it); five blows on one spot leave a building over 20 m standing.
        const ok = c.wake ? r.lost === 0 && r.top === 1
            : !c.shot.startsWith('mech') ? true
            : (c.n ?? 1) > 1 ? !tall || r.top >= 0.95
            : r.top >= 0.8 && (!tall || r.lost < 0.05);
        if (!ok) failed.push(`${bname} ${c.name}`);
    }
}
if (failed.length) throw new Error('these did not stand as they should: ' + failed.join(', '));
console.log('test_wreck: every building stood woken, and stood its mech hits');
