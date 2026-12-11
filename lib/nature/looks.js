// looks.js — a place's stills, for its tests/look.js: every view of it at the
// hours asked for, with the GPU time of each, to judge it by.
import { waitFor, shot } from "/lib/kit/test.js";

/** The place `name`, as its main.js left it on globalThis; the views, hours and +seconds asked for are the app's arguments. */
export function looks(name) {
    waitFor(() => Boolean(globalThis[name]), name, 90000);
    const { scene, look, day, VIEWS, HOURS } = globalThis[name], args = bro.app.argv;
    for (const id of ['status', 'bar', 'cover']) { const el = document.getElementById(id); if (el) el.style.display = 'none'; }
    const only = args.filter((a) => VIEWS[a]), hours = args.filter((a) => a[0] !== '+' && (HOURS[a] || Number(a))), later = args.filter((a) => a[0] === '+').map(Number);
    for (const hour of hours.length ? hours : ['morning']) {
        day.apply(HOURS[hour] ?? Number(hour));
        for (const view of only.length ? only : Object.keys(VIEWS)) {
            look(view);
            perf.settle({ maxFrames: 600 });
            runFrames(200, { stepMs: 1000 / 60 });
            for (const s of [0, ...later]) {
                runFrames(Math.round(60 * s), { stepMs: 1000 / 60 });
                const c = scene.cullStats(), file = `${name}-${view}-${hour}${s ? `+${s}` : ''}`;
                console.log(`LOOK ${file} gpu ${c.gpuMs.toFixed(2)} ms ev ${c.exposureEv.toFixed(2)} ${shot(file)}`);
            }
        }
    }
}
