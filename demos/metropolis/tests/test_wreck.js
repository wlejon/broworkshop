// The city's buildings struck: real metropolis buildings stood in a world of
// their own, as the destruction worker stands them, and hit by what the app
// throws (F: 2 t at 150 m/s, G: 400 t at 90 m/s) and by a mech (80 t at 20
// and 40 m/s, and five 40 m/s blows on one spot of the ground storey). Each
// line says what of the building is lost (loose or gone), what of its top
// storey still stands, the deepest dent, and where the striker ended. A mech
// hit, however placed, dents a building deep and leaves it standing, losing next to
// nothing (under 5%: a house's small members tear first).
//
//   bro-headless demos/metropolis demos/metropolis/tests/test_wreck.js [-- --only NAME]

import { waitFor } from "/lib/kit/test.js";
import { buildingDesc, KIND, MEMBER_FLOATS } from "/lib/city/structure.js";
import { MASS_FLOATS } from "/lib/city/buildings.js";
import { wreckSites, STRIKERS as SHOTS } from "/app/tests/wreck_sites.js";

waitFor(() => Boolean(globalThis.__metropolis), "mounted", 60000);
const m = globalThis.__metropolis;
let ready = false; m.whenReady().then(() => { ready = true; });
waitFor(() => ready, "ready", 600000);

const city = m.city, D = city.masses.data, blds = city.masses.buildings, groundAt = city.graded;
const argv = bro.app.argv, only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : null;
const BUILDINGS = wreckSites(city, m.site.centers[0]);
// Where on the front: at a height (m over the mass's foot), `n` blows 1 s apart.
const CASES = [
    { name: 'untouched', shot: 'mech20', at: 0.5, n: 0 },
    { name: 'mech20 mid', shot: 'mech20', at: 0.5 },
    { name: 'mech40 mid', shot: 'mech40', at: 0.5 },
    { name: 'mech40 x5 ground', shot: 'mech40', at: 2.5, n: 5 },
    { name: 'F mid', shot: 'F', at: 0.5 },
    { name: 'G mid', shot: 'G', at: 0.5 },
    { name: 'G ground', shot: 'G', at: 3 },
];

function run(bname, c) {
    const g = BUILDINGS[bname], b = blds[g], o = b.first * MASS_FLOATS;
    const world = bro.dynamics.createWorld({ workers: 6 });
    const gy = groundAt(D[o], D[o + 2]);
    world.addBox({ half: [400, 1, 400], position: [D[o], gy - 1, D[o + 2]], mass: 0, friction: 0.8 });
    const mg = new Float32Array(b.count);
    for (let k = 0; k < b.count; k++) mg[k] = groundAt(D[(b.first + k) * MASS_FLOATS], D[(b.first + k) * MASS_FLOATS + 2]);
    const { S, desc } = buildingDesc(D, b, (x, z) => {
        let best = 1e9, h = 0;
        for (let k = 0; k < b.count; k++) {
            const q = (b.first + k) * MASS_FLOATS, d2 = (D[q] - x) ** 2 + (D[q + 2] - z) ** 2;
            if (d2 < best) { best = d2; h = mg[k]; }
        }
        return h;
    });
    // (--crushK K, --sigmaK K: what each member holds, overridden, to see what gives.)
    const flag = (f, d) => argv.includes(f) ? +argv[argv.indexOf(f) + 1] : d;
    for (let i = 0; i < desc.members.length; i += MEMBER_FLOATS) {
        desc.members[i + 9] *= flag('--crushK', 1);
        desc.members[i + 8] *= flag('--sigmaK', 1);
    }
    const st = world.addStructure({ ...desc, chunk: 3, maxPieces: flag('--maxPieces', 180), safety: flag('--safety', 2) });
    const cells = st.cells, n = cells.length / 12;
    let live = 0, topY = -Infinity;
    for (let i = 0; i < n; i++) {
        if (S.members[cells[12 * i]].kind !== KIND.foundation) live++;
        topY = Math.max(topY, cells[12 * i + 2]);
    }
    const top = [];
    for (let i = 0; i < n; i++) if (cells[12 * i + 2] > topY - 4) top.push(i);

    const shot = SHOTS[c.shot], yaw = D[o + 3], nx = Math.sin(yaw), nz = Math.cos(yaw);
    const y = D[o + 1] + (c.at < 1 ? c.at * D[o + 5] : c.at);
    const dist = D[o + 6] + 25;
    const fire = () => world[shot.shape === 'box' ? 'addBox' : 'addSphere']({
        ...(shot.shape === 'box' ? { half: shot.half } : { radius: shot.radius }), mass: shot.mass,
        position: [D[o] + nx * dist, y, D[o + 2] + nz * dist], velocity: [-nx * shot.speed, 0, -nz * shot.speed],
        friction: 0.6, bullet: true,
    });
    const blows = c.n ?? 1;
    let body = -1, ms = 0, steps = 0;
    for (let k = 0; k < blows; k++) {
        body = fire();
        for (let i = 0; i < 60; i++) {
            const t = Date.now(); world.step(1 / 60, 2); ms += Date.now() - t; steps++;
            if (argv.includes('--trace') && i % 5 === 0) {
                const q = world.pose(body), v = world.velocity(body), cc = st.counts;
                console.log(`SHOT ${i} into ${(D[o + 6] - ((q[0] - D[o]) * nx + (q[2] - D[o + 2]) * nz)).toFixed(2)} y ${q[1].toFixed(1)} v ${v.map((x) => x.toFixed(1))} dented ${cc.dented.toFixed(2)} bent ${cc.bent} held ${cc.held}`);
            }
        }
    }
    let crushedN = 0;
    for (let i = 0; i < 360; i++) {
        const t = Date.now(); world.step(1 / 60, 2); ms += Date.now() - t; steps++;
        crushedN += st.crushed().length;
        if (argv.includes('--trace') && i % 6 === 0) {
            const cc = st.counts;
            console.log(`TRACE ${(i / 60).toFixed(1)} s standing ${cc.standing} pieces ${cc.pieces} joints ${cc.joints} crushed ${crushedN} bent ${cc.bent} dented ${cc.dented.toFixed(2)} sunk ${cc.sunk.toFixed(2)} yielding ${cc.yielding}`);
        }
    }
    const cc = st.counts;
    const state = st.state();
    let lost = 0, topUp = 0;
    for (let i = 0; i < n; i++) if (state[i] !== -1 && S.members[cells[12 * i]].kind !== KIND.foundation) lost++;
    for (const i of top) if (state[i] === -1) topUp++;
    const p = body >= 0 ? world.pose(body) : [D[o] + nx * dist, 0, D[o + 2] + nz * dist];
    // Into the building: how far past the front face the striker's centre is.
    const into = D[o + 6] - ((p[0] - D[o]) * nx + (p[2] - D[o + 2]) * nz);
    const line = `${bname.padEnd(8)} ${c.name.padEnd(18)} lost ${(100 * lost / live).toFixed(1).padStart(5)}%  top ${(100 * topUp / top.length).toFixed(0).padStart(3)}% standing  ` +
        `dent ${cc.dented.toFixed(2)} m (${cc.dents})  sunk ${cc.sunk.toFixed(2)} m  bent ${cc.bent}  striker ${into.toFixed(1)} m in  (${live} cells, ${(D[o + 5]).toFixed(0)} m; ${(ms / steps).toFixed(2)} ms a step)`;
    console.log('WRECK ' + line);
    st.destroy();
    world.destroy();
    return { lost: lost / live, top: topUp / top.length };
}

const failed = [];
for (const bname of Object.keys(BUILDINGS)) {
    if (BUILDINGS[bname] < 0) { console.log(`WRECK no ${bname} found`); continue; }
    for (const c of CASES) {
        if (only && !c.name.startsWith(only) && only !== bname) continue;
        const r = run(bname, c);
        if (c.shot.startsWith('mech') && !(r.top >= 0.95 && r.lost < 0.05)) failed.push(`${bname} ${c.name}`);
    }
}
if (failed.length) throw new Error('mech hits left these down: ' + failed.join(', '));
console.log('test_wreck: every building stood its mech hits');
