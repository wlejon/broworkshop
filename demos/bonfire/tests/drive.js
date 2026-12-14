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
        flush();
        screenshot(`${out}_${shot}.png`, '#stage');
        console.log(`wrote ${out}_${shot}.png at ${app.t.toFixed(0)} s`);
        shot++;
    }
}
