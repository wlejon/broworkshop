// drive.js — the bonfire played: a match struck under the teepee's
// kindling, the fire watched as it takes, a log carried from the heap and
// laid on it, and a frame shot at each moment asked for:
//   bro-headless demos/bonfire demos/bonfire/tests/drive.js -- [at=20,60,120] [carry=90] [out=demos/bonfire/tests/out/drive]
const args = Object.fromEntries((globalThis.scriptArgs ?? []).map((a) => a.split('=')));
const at = (args.at ?? '20,60,120').split(',').map(Number), carryAt = Number(args.carry ?? 90), out = args.out ?? 'demos/bonfire/tests/out/drive';

while (!globalThis.bonfire) await sleep(50);
const app = globalThis.bonfire;
const kindling = app.wood.slice(0, 4);
for (const w of kindling.slice(0, 2)) app.strike(w, null);
const report = () => {
    const segs = app.wood.flatMap((w) => w.piece.segs.filter((s) => s.r > 0.002));
    console.log(`t ${app.t.toFixed(0).padStart(4)} s  ${(app.fires.power / 1000).toFixed(1)} kW  fires ${app.fires.fires.length}  flaming ${segs.filter((s) => s.flaming).length}/${segs.length}  pieces ${app.wood.length}`);
    // Each fire's flame as its grid has it: the heat its gas gives, the
    // height under which 99 % of it is given, where its glow ends, against
    // Heskestad's height for that heat over what burns under it.
    const allSegs = app.wood.flatMap((w) => w.piece.segs);
    console.log(`   the wood gives ${(allSegs.reduce((a, s) => a + s.fuel, 0) * 1000).toFixed(2)} g/s of fuel, ${(allSegs.reduce((a, s) => a + s.steam, 0) * 1000).toFixed(2)} g/s of steam`);
    for (const f of app.fires.fires) {
        const m = f.gas.meter(), cell = f.gas.cell, total = m.heat.reduce((a, b) => a + b, 0);
        let sum = 0, L99 = 0, tip = 0;
        for (let y = 0; y < m.heat.length; y++) { sum += m.heat[y]; if (sum < 0.99 * total) L99 = (y + 1) * cell; }
        const peak = Math.max(...m.seen);
        for (let y = 0; y < m.seen.length; y++) if (m.seen[y] > 0.02 * peak) tip = (y + 1) * cell;
        const D = 0.3, hesk = Math.max(0.235 * (total / 1000) ** 0.4 - 1.02 * D, 0);
        console.log(`   fire at ${f.foot[0].toFixed(2)},${f.foot[2].toFixed(2)}: shines ${(f.shines ?? [0, 0, 0]).map((c) => c.toFixed(0)).join('/')} cd; its gas gives ${(total / 1000).toFixed(1)} kW (its wood ${(f.power / 1000).toFixed(1)}), 99 % below ${L99.toFixed(2)} m, glow to ${tip.toFixed(2)} m, Heskestad ${hesk.toFixed(2)} m`);
        // Up its middle: the heat there, the soot and the glow in each height's row.
        const rows = [0.1, 0.3, 0.5, 0.8, 1.1, 1.5, 2.0].map((z) => Math.min(Math.round(z / cell), m.centre.length - 1));
        console.log('     ' + rows.map((y) => `${(y * cell).toFixed(1)}m soot ${(m.soot[y] * 1e6).toFixed(1)} pale ${(m.pale[y] * 1e6).toFixed(1)} fuel ${(m.fuel[y] * 1e6).toFixed(1)} mg, smoke up ${(m.paleUp[y] * 1000).toFixed(3)} g/s, glow ${(m.seen[y] / peak * 100).toFixed(1)}%`).join(' | '));
        const fuelIn = app.wood.flatMap((w) => w.piece.segs).reduce((a, s) => a + s.fuel, 0), up = m.paleUp[Math.round(1.0 / cell)];
        console.log(`     smoke yield at 1 m: ${(up / Math.max(fuelIn, 1e-9) * 100).toFixed(1)} % of the fuel (wood flaming: ~1 %)`);
    }
};
let shot = 0, carried = false;
const frames = (s) => { for (let i = 0; i < Math.round(s * 60); i++) advanceTime(1000 / 60); };
while (shot < at.length) {
    frames(1);
    await app.fires.settled();
    if (!carried && app.t >= carryAt) {
        // A log from the heap, onto the fire.
        const log = app.wood.find((w) => Math.hypot(w.pose[0] - 1.6, w.pose[2] - 0.9) < 0.5);
        if (log) {
            app.carry(log);
            app.holdAt = [0.05, 0.45, 0.0];
            frames(2.5);
            app.carry(null);
            app.holdAt = null;
            console.log(`carried a log ${log.piece.length.toFixed(2)} m long, ${(2 * log.piece.radius * 100).toFixed(0)} cm thick, to the fire`);
        }
        carried = true;
    }
    if (Math.round(app.t) % 10 === 0) report();
    if (app.t >= at[shot]) {
        // (dark=1: the smoke unlit, to see what is the smoke's and what the flame's.)
        if (args.dark) for (const f of app.fires.fires) if (f.flames) { f.flames.update(app.t, { fire: [0, 0, 0] }); }
        flush();
        screenshot(`${out}_${shot}.png`, '#stage');
        const cs = app.scene.cullStats();
        for (const w of app.wood.filter((w) => Math.hypot(w.pose[0], w.pose[2]) < 0.8)) {
            console.log(`   piece ${w.piece.length.toFixed(2)} m at ${w.pose.slice(0, 3).map((v) => v.toFixed(2)).join(',')} r ${(w.piece.radius * 1000).toFixed(0)} mm, left ${(w.piece.left * 100).toFixed(0)} %`);
        }
        console.log(`wrote ${out}_${shot}.png at ${app.t.toFixed(0)} s, exposure EV ${cs.exposureEv?.toFixed(2)} (metered ${cs.meteredEv?.toFixed(2)})`);
        shot++;
    }
}
