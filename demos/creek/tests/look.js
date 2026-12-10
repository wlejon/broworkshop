// A still of every view of the creek, with its GPU time, to judge it by.
//   bro-headless --grant declared demos/creek demos/creek/tests/look.js [-- view ... hour ...]
// An hour is one of HOURS (morning, day, dusk, night) or a number.
import { waitFor, shot } from "/lib/kit/test.js";
waitFor(() => Boolean(globalThis.creek), 'the creek', 120000);
const { scene, look, day, VIEWS, HOURS } = globalThis.creek;
const only = bro.app.argv.filter((a) => VIEWS[a]), hours = bro.app.argv.filter((a) => HOURS[a] || Number(a));
for (const hour of hours.length ? hours : ['morning']) {
    day.apply(HOURS[hour] ?? Number(hour));
    for (const name of only.length ? only : Object.keys(VIEWS)) {
        look(name);
        perf.settle({ maxFrames: 600 });
        runFrames(300, { stepMs: 1000 / 60 });
        const s = scene.cullStats(), file = hours.length ? `${name}-${hour}` : name;
        console.log(`LOOK ${file} gpu ${s.gpuMs.toFixed(2)} ms ev ${s.exposureEv.toFixed(2)} ${shot(file)}`);
    }
}
