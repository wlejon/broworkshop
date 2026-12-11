// A still of every view of the shore, with its GPU time, to judge it by.
//   bro-headless --grant declared demos/shore demos/shore/tests/look.js [-- view ... hour ... [+s ...]]
// An hour is one of HOURS (morning, day, dusk, night) or a number; +s has
// another still taken s seconds on.
import { waitFor, shot } from "/lib/kit/test.js";
waitFor(() => Boolean(globalThis.shore), 'the shore', 60000);
const { scene, look, day, VIEWS, HOURS } = globalThis.shore, args = bro.app.argv;
for (const id of ['status', 'bar', 'cover']) document.getElementById(id).style.display = 'none';
const only = args.filter((a) => VIEWS[a]), hours = args.filter((a) => a[0] !== '+' && (HOURS[a] || Number(a))), later = args.filter((a) => a[0] === '+').map(Number);
for (const hour of hours.length ? hours : ['morning']) {
    day.apply(HOURS[hour] ?? Number(hour));
    for (const name of only.length ? only : Object.keys(VIEWS)) {
        look(name);
        perf.settle({ maxFrames: 600 });
        runFrames(200, { stepMs: 1000 / 60 });
        for (const s of [0, ...later]) {
            runFrames(Math.round(60 * s), { stepMs: 1000 / 60 });
            const c = scene.cullStats(), file = `shore-${name}-${hour}${s ? `+${s}` : ''}`;
            console.log(`LOOK ${file} gpu ${c.gpuMs.toFixed(2)} ms ev ${c.exposureEv.toFixed(2)} ${shot(file)}`);
        }
    }
}
