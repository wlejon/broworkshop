// A still of every view of the creek, with its GPU time, to judge it by.
//   bro-headless --grant declared demos/creek demos/creek/tests/look.js [-- view ...]
import { waitFor, shot } from "/lib/kit/test.js";
waitFor(() => Boolean(globalThis.creek), 'the creek', 120000);
const { scene, look, VIEWS } = globalThis.creek;
const only = bro.app.argv.filter((a) => VIEWS[a]);
for (const name of only.length ? only : Object.keys(VIEWS)) {
    look(name);
    perf.settle({ maxFrames: 600 });
    runFrames(120, { stepMs: 1000 / 60 });
    const s = scene.cullStats();
    console.log(`LOOK ${name} gpu ${s.gpuMs.toFixed(2)} ms ev ${s.exposureEv.toFixed(2)} ${shot(name)}`);
}
