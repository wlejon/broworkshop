// kindle.js — a teepee of sticks over kindling, a match held to the
// kindling, and how the fire grows and dies: every few seconds its power,
// how much of its wood burns, the heat of its surfaces and what is left:
//   bro-headless demos/bonfire demos/bonfire/tests/kindle.js -- [s=120] [every=5] [knobs...]
import { Piece } from "/lib/fire/wood.js";
import { createFires } from "/lib/fire/fires.js";
import { parseArgs } from "/lib/fire/burner.js";
import { teepee } from "/app/pile.js";

const { opts, knobs } = parseArgs(globalThis.scriptArgs, { s: 120, every: 5, dt: 1 / 30 });
const fires = await createFires({ knobs });
const wood = teepee([0, 0, 0]).map(({ length, radius, moisture, pose }) => ({ piece: new Piece({ length, radius, moisture }), pose, carried: false }));
// The match: under the kindling.
wood[0].piece.light(1);
wood[1].piece.light(1);

// (Its wood, and its char, a quarter as dense.)
const mass = () => wood.reduce((a, { piece }) => a + piece.segs.reduce((b, s) => {
    const w = Math.max(s.r - s.char, 0);
    return b + Math.PI * (w * w + 0.25 * (s.r * s.r - w * w)) * piece.length / piece.n;
}, 0), 0) * 500;
const m0 = mass();
console.log(`${wood.length} pieces, ${(m0 * 1000).toFixed(0)} g of wood`);
let t = 0, next = 0;
while (t < opts.s) {
    await fires.step(opts.dt, wood);
    await fires.settled();
    t += opts.dt;
    if (t >= next) {
        next += opts.every;
        const segs = wood.flatMap(({ piece }) => piece.segs.filter((s) => s.r > 0.002));
        const flaming = segs.filter((s) => s.flaming).length, glowing = segs.filter((s) => s.Ts > 800).length;
        const hottest = Math.max(...segs.map((s) => s.Ts), 0), gasHot = Math.max(...segs.map((s) => s.gas?.[0] ?? 0), 0);
        const charred = segs.reduce((a, s) => a + s.char / s.r, 0) / Math.max(segs.length, 1);
        if (opts.pieces) {
            for (const [p, { piece, pose }] of wood.slice(0, Number(opts.pieces)).entries()) {
                console.log(`  piece ${p} at ${pose.slice(0, 3).map((v) => v.toFixed(2)).join(',')}: ` + piece.segs.map((s) => `${s.Ts.toFixed(0)}K${s.flaming ? '*' : ''} ${(s.fuel / piece.area(0) * 1000).toFixed(1)}g`).join('  '));
            }
        }
        console.log(`t ${t.toFixed(0).padStart(4)} s  ${(fires.power / 1000).toFixed(1).padStart(5)} kW  fires ${fires.fires.length}  flaming ${flaming}/${segs.length}  glowing ${glowing}  ` +
                    `hottest surface ${hottest.toFixed(0)} K, gas ${gasHot.toFixed(0)} K  charred ${(100 * charred).toFixed(0)} %  left ${(100 * mass() / m0).toFixed(0)} %`);
    }
}
