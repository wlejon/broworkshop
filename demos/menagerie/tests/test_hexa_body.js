// The hexa with weight: its six legs on bro.creature's motor blocks (makeBody with `motor`), the same blocks a fox
// stands and walks on, nothing of its own. It stands a shove, walks and runs on its tripods, no hand holding it up.
// Run: bro-headless demos/menagerie demos/menagerie/tests/test_hexa_body.js
import { check, test, done } from "/lib/kit/test.js";
import { HEXA, hexaParts } from "/lib/nature/hexa.js";
import { rigOf } from "/lib/nature/beast.js";

const DT = 1 / 120;
const canvas = document.createElement('canvas'); canvas.setAttribute('width', '64'); canvas.setAttribute('height', '64'); document.body.appendChild(canvas); flush();
const scene = canvas.getContext('scene');
const rig = rigOf(HEXA), B = rig.bones.length, names = rig.bones.map(([n]) => n), loin = names.indexOf('loin');
const inverse = new Float32Array(16 * B); for (let i = 0; i < B; i++) for (const d of [0, 5, 10, 15]) inverse[16 * i + d] = 1;
const mesh = new Mesh({ positions: Float32Array.of(0, 0, 0, 0.001, 0, 0, 0, 0.001, 0), normals: Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1), indices: Uint32Array.of(0, 1, 2) });
const skin = new SkinData({ boneWeights: Float32Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0), boneIndices: new Uint32Array(12), inverseBindMatrices: inverse, boneCount: B });
const parts = hexaParts().filter((p) => !p.cut);

/** `count` hexas side by side on flat ground, going `going` m/s, for `secs`; a shove of `push` N s at its loin every 5 s. */
function herdOf(count, going, secs, push = 0) {
    const w = bro.dynamics.createWorld({ workers: 4 });
    w.contactHertz = 120;
    w.addBox({ position: [0, -0.5, 0], half: [200, 0.5, 200], mass: 0, friction: 1 });
    const beasts = [];
    for (let i = 0; i < count; i++) {
        const b = scene.createCreature({ ...rig, mesh, skin, at: [i * 2, 0], yaw: 0, step: 'manual', castsShadow: false, name: `hexa${i}` });
        b.makeBody(w, { parts, mass: 30, assist: 0, motor: { pace: 0.5 }, ride: ['ear+', 'ear-'] });
        b.going = going;
        beasts.push(b);
    }
    const h0 = beasts[0].boneWorld(loin)[13];
    let lowest = Infinity;
    for (let k = 0; k * DT < secs; k++) {
        if (push && k > 0 && k % 600 === 0) {
            const J = push * ((k / 600) % 2 ? 1 : -1);
            for (const b of beasts) { const m = b.boneWorld(loin); w.applyImpulse(b.body.bodies[loin], [J, 0, 0], [m[12], m[13], m[14]]); }
        }
        for (const b of beasts) b.move(DT);
        w.step(DT, 8);
        for (const b of beasts) b.follow();
        for (const b of beasts) lowest = Math.min(lowest, b.boneWorld(loin)[13]);
    }
    const far = Math.min(...beasts.map((b) => b.boneWorld(loin)[14]));
    for (const b of beasts) b.destroy?.();
    return { h0, lowest, far, fallen: beasts.filter((b) => b.body.fallen).length };
}

test('standing, it takes a shove (4.5 N s at its loin, each way)', () => {
    const r = herdOf(4, 0, 12, 4.5);
    check(r.fallen === 0 && r.lowest > 0.6 * r.h0, `fallen ${r.fallen} of 4, its loin as low as ${r.lowest.toFixed(2)} m of ${r.h0.toFixed(2)}`);
});

test('it walks (0.5 m/s), its legs in a ripple', () => {
    const r = herdOf(4, 0.5, 12);
    check(r.fallen === 0 && r.lowest > 0.6 * r.h0, `fallen ${r.fallen} of 4, its loin as low as ${r.lowest.toFixed(2)} m`);
    // (It keeps its pace, at least 0.6 of it over the time from standing: with weight it walked 0.16 m/s of 0.5, its rig
    // following it along; with `pace` its rig is asked its shortfall and it strides on, 0.48 m/s once under way.)
    check(r.far > 0.6 * 0.5 * 12, `the hindmost went ${r.far.toFixed(1)} m`);
});

test('it runs on its tripods (2.5 m/s)', () => {
    const r = herdOf(4, 2.5, 10);
    check(r.fallen === 0 && r.lowest > 0.6 * r.h0, `fallen ${r.fallen} of 4, its loin as low as ${r.lowest.toFixed(2)} m`);
    check(r.far > 0.5 * 2.5 * 10, `the hindmost went ${r.far.toFixed(1)} m`);
});

done();
