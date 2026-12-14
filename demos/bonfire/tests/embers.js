// embers.js — how long a bed of coals glows: `count` coals (wood.js), each
// charred to its heart, `r` m round and 8 cm long, laid in a heap `layers`
// deep, `gap` m between their middles, starting at `heat` K, at night (no
// gas grid: each lit by the others as fires.js lights them, the air drawn
// through the heap `bed` of the way from the night's heat to theirs), and
// every minute how hot they are, how many still glow, what is left.
//   bro-headless --no-gpu demos/bonfire demos/bonfire/tests/embers.js -- [count=12] [r=0.01] [gap=0.022] [layers=3] [heat=1000] [bed=0.8] [minutes=30]
import { Piece, embersLight } from "/lib/fire/wood.js";

const args = Object.fromEntries((globalThis.scriptArgs ?? []).map((a) => a.split('=')));
const count = Number(args.count ?? 12), r = Number(args.r ?? 0.01), gap = Number(args.gap ?? 0.022), layers = Number(args.layers ?? 3);
const heat = Number(args.heat ?? 1000), minutes = Number(args.minutes ?? 30), bed = Number(args.bed ?? 0.8);

const coals = [], places = [];
const perLayer = Math.ceil(count / layers);
for (let k = 0; k < count; k++) {
    const layer = Math.floor(k / perLayer), j = k % perLayer;
    const p = new Piece({ length: 0.08, radius: r, moisture: 0 });
    for (const s of p.segs) { s.Ts = heat; s.Tc = heat; s.char = s.r; }
    coals.push(p);
    // (Each layer across the one under it.)
    places.push([[layer % 2 ? 0 : (j - perLayer / 2) * gap, r + layer * gap * 0.8, layer % 2 ? (j - perLayer / 2) * gap : 0]]);
}
const left0 = coals.reduce((a, p) => a + p.segs[0].r ** 2, 0);
const dt = 0.05;
for (let t = 0; t <= minutes * 60 + 1e-6; t += dt) {
    if (Math.abs(t / 60 - Math.round(t / 60)) < dt / 120) {
        const Ts = coals.map((p) => p.segs[0]).filter((s) => s.r > 0.002).map((s) => s.Ts).sort((a, b) => a - b);
        const glowing = Ts.filter((T) => T > 800).length, left = coals.reduce((a, p) => a + p.segs[0].r ** 2, 0) / left0;
        const ash = coals.reduce((a, p) => a + p.segs[0].ash, 0) / count;
        console.log(`${Math.round(t / 60).toString().padStart(3)} min: ${glowing}/${Ts.length} glowing, heat ${Ts.length ? `${Ts[0].toFixed(0)} / ${Ts[Ts.length >> 1].toFixed(0)} / ${Ts.at(-1).toFixed(0)}` : '-'} K, ash ${(ash * 100).toFixed(0)} %, left ${(left * 100).toFixed(0)} %`);
    }
    const lit = embersLight(coals, places);
    // (The air drawn up through the heap comes out near as hot as its
    // coals, at a few tens of cm/s.)
    const live = coals.map((p) => p.segs[0]).filter((s) => s.r > 0.002);
    const Tbed = live.length ? live.reduce((a, s) => a + s.Ts, 0) / live.length : 290;
    for (const p of coals) p.segs[0].gas = [290 + bed * (Tbed - 290), 0, 1, 0.3 * bed];
    coals.forEach((p, k) => p.step(dt, (i) => lit[k][i]));
}
