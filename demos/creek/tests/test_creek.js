// Creek: it stands up, every view stands over the ground and the water, and
// nothing in a view is blank.
// Run: scripts/validate.sh demos/creek
import { check, test, done, waitFor, frames } from "/lib/kit/test.js";
import { landAt, middle, pastEdge } from "/app/land.js";

waitFor(() => Boolean(globalThis.creek), 'the creek', 120000);
const { scene, look, cam, groundAt, VIEWS } = globalThis.creek;

test('the channel holds water and the banks stand over it', () => {
    for (let z = -12; z <= 12; z += 2) {
        check(landAt(middle(z), z) < -0.15, `the bed at ${z}`);
        for (const side of [-1, 1]) {
            let x = middle(z);
            while (pastEdge(x, z) < 2.5) x += side * 0.1;
            check(landAt(x, z) > 0, `the bank at ${z}, side ${side}: ${landAt(x, z)}`);
        }
    }
});

for (const name of Object.keys(VIEWS)) {
    test(`view ${name}`, () => {
        look(name);
        check(cam.eye[1] > Math.max(0, groundAt(cam.eye[0], cam.eye[2])) + 0.1, 'the eye is over the ground');
        perf.settle({ maxFrames: 400 });
        frames(3);
        const m = bro.eye.measure(scene);
        check(m, 'measured');
        check(scene.cullStats().renderedNodes > 10, 'nodes drawn');
    });
}

done('creek');
