// Fitted World: fit planet + rock + soil on GPU, verify orbital-to-low-altitude
// views, then descend to the living 3D ground site (zero-copy 96x96 SWE oasis,
// 3 GPU-skinned boneHeat quadrupeds, zero-copy 28x20 XPBD banner + two-way
// box3d coupling, spatial HRTF footfall audio) and pass a live bro.eye.world 4D audit.
import { check, test, done, frames } from "/lib/kit/test.js";
import { app, scene, make, setAltitude, groundAt, enterGroundSite, stepSite } from "/app/main.js";

test('make', () => {
    const t0 = Date.now();
    const [place = 'grand_canyon', rock = 'Rock051', soil = 'Ground054'] = globalThis.scriptArgs || [];
    make(place, rock, soil);
    console.log(`made in ${Date.now() - t0} ms: ${document.getElementById('fits').textContent}`);
    check(app.world !== null, 'world');
    check(Number.isFinite(groundAt(0, 0)), 'ground');
});

for (const alt of [15000, 3000, 300]) {
    test(`at ${alt} m`, () => {
        setAltitude(alt);
        frames(20);
        check(!app.site?.visible, `site paused/hidden at ${alt} m`);
    });
}

await test('living ground site + 4D audit', async () => {
    const site = await enterGroundSite();
    for (let i = 0; i < 45; i++) {
        stepSite(1 / 30);
        advanceTime(33);
        if ((i & 3) === 0) flush();
    }
    advanceTime(250);
    flush();

    const st = site.stats();
    console.log('living site stats:', JSON.stringify({
        ready: st.ready,
        visible: st.visible,
        faunaCount: st.faunaCount,
        allSkinnedGpu: st.allSkinnedGpu,
        sweVertexReadbackBytes: st.sweVertexReadbackBytes,
        xpbdReadbackBytes: st.xpbdReadbackBytes,
        touchdowns: st.touchdowns,
        mudThuds: st.mudThuds,
        waterSplashes: st.waterSplashes,
        swe: st.swe && {
            waterVolume: Number(st.swe.waterVolume.toFixed(3)),
            minH: Number(st.swe.minH.toFixed(6)),
            minDeltaBed: Number(st.swe.minDeltaBed.toFixed(5)),
            maxDeltaBed: Number(st.swe.maxDeltaBed.toFixed(5)),
        },
    }));

    check(st.ready === true && st.visible === true, 'site ready and visible');
    check(st.faunaCount === 3 && st.allSkinnedGpu === true, `3 GPU-skinned fauna: count=${st.faunaCount}`);
    check(st.sweVertexReadbackBytes === 0, `zero-copy SWE vertex readback=${st.sweVertexReadbackBytes} === 0`);
    check(st.xpbdReadbackBytes >= 0 && st.xpbdReadbackBytes <= 32, `zero-copy XPBD readback=${st.xpbdReadbackBytes} <= 32`);
    check(st.swe && st.swe.minDeltaBed < -0.005, `mud tracks carved: minDeltaBed=${st.swe?.minDeltaBed}`);
    check(st.swe && st.swe.waterVolume > 0.5 && st.swe.minH >= -1e-5, `positive conserved oasis pool: vol=${st.swe?.waterVolume}, minH=${st.swe?.minH}`);
    check(st.touchdowns >= 3, `footfall touchdowns=${st.touchdowns} >= 3`);

    const audit = bro.eye.world(scene, {
        frames: 6,
        audio: true,
        step() {
            stepSite(1 / 30);
        },
    });
    console.log('fitted-world bro.eye.world 4D audit:', JSON.stringify({
        ok: audit.ok,
        score: audit.score,
        issues: audit.issues.map((i) => ({ kind: i.kind, severity: i.severity, message: i.message })),
        temporal: audit.temporal,
        audiovisual: audit.audiovisual,
    }));
    check(audit.ok === true, `bro.eye.world ok=${audit.ok}, issues=${JSON.stringify(audit.issues)}`);
    check(audit.score >= 85, `bro.eye.world score=${audit.score} >= 85`);

    site.destroy();
});

done('fitted-world');
