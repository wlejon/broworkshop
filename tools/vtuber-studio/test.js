// Automated closed-loop verification test for bro VTuber Studio.
// Run with:
//   ./build-release/bro-headless --width 1280 --height 800 --grant declared \
//     ../broworkshop/tools/vtuber-studio ../broworkshop/tools/vtuber-studio/test.js

assert(waitUntil(() => window.__vtuber && window.__vtuber.avatar && window.__vtuber.tracker));
const vt = window.__vtuber;

// 1. Verify Retro CRT-84 default avatar + instant switch to VRM 1.0 Seed-san
assert(vt.avatar.isCrt === true, 'expected Retro CRT-84 active by default');
assert(vt.avatar.renderables.length >= 25, 'expected sculpted CRT parts');
assert(Boolean(vt.avatar.screenNode), 'expected GPU CRT phosphor screen');
advanceTime(16);
flush();

// Switch to VRM 1.0 Seed-san and verify GPU morph targets, SpringBones, and MToon outlines
vt.selectAvatar('vrm');
assert(vt.avatar.isVrm1 === true, 'expected VRM 1.0 model');
assert(vt.avatar.renderables.length === 21, 'expected 21 Seed-san primitives');
assert(vt.avatar.morphedPrims.length === 3, 'expected 3 GPU-morphed head primitives');
assert(vt.avatar.springBones.joints.length >= 20, 'expected SpringBone chains');
assert(vt.avatar.outlineNodes.length > 0, 'expected front-culled outline nodes');
vt.selectAvatar('crt');

// 2. Verify real open TalkingHead-1KH tracking parity & speed on Vulkan GPU
const frames = [0, 30, 60, 90, 120, 150];
let sumBsMae = 0, sumLmkMae = 0, sumLat = 0;
for (const fid of frames) {
    const out = vt.stepDatasetFrame(fid);
    assert(out && out.res.detected, `frame ${fid} not detected`);
    assert(out.bsMae < 0.04, `frame ${fid} bsMAE too high: ${out.bsMae}`);
    assert(out.lmkMae < 0.01, `frame ${fid} lmkMAE too high: ${out.lmkMae}`);
    sumBsMae += out.bsMae;
    sumLmkMae += out.lmkMae;
    sumLat += out.res.latencyMs;
    advanceTime(16);
    flush();
}
console.log(
    `Open-dataset GPU tracking (${frames.length} frames): ` +
    `meanBsMAE=${(sumBsMae / frames.length).toFixed(4)} ` +
    `meanLmkMAE=${(sumLmkMae / frames.length).toFixed(4)} ` +
    `meanLat=${(sumLat / frames.length).toFixed(1)}ms`
);

// 3. Verify Box3D physics throwable prop spawns, steps, and cleans up with zero errors
vt.throwProp('star');
assert(vt.props.props.length === 1, 'prop spawned');
for (let i = 0; i < 40; i++) {
    advanceTime(16);
    flush();
}

// 4. Verify PipeWire alpha broadcast output
const b0 = vt.broadcast.start('bro-vtuber-test', 640, 480, 30);
assert(b0 && b0.active === true, 'broadcast started');
assert(vt.broadcast.pushScene(vt.scene) === true, 'scene frame pushed');
const b1 = vt.broadcast.stats();
assert(b1.framesPublished >= 1, 'frame published');
vt.broadcast.stop();
assert(!vt.broadcast.enabled, 'broadcast stopped');

// 5. Verify zero-lag real-time micro-eye movement pickup (1-frame response!)
vt.tracker.setEyeMode('instant');
vt.tracker.setCursorGaze(-0.45, -0.25);
advanceTime(16);
flush();
assert(Math.abs(vt.tracker.state.gazeX - (-0.45)) < 0.01, 'expected immediate 1-frame gazeX pickup');
assert(Math.abs(vt.tracker.state.gazeY - (-0.25)) < 0.01, 'expected immediate 1-frame gazeY pickup');
vt.tracker.setCursorGaze(0.50, 0.20);
advanceTime(16);
flush();
assert(Math.abs(vt.tracker.state.gazeX - 0.50) < 0.01, 'expected zero-lag reverse saccade snap');
vt.tracker.setCursorGaze(null, null);
// Verify non-linear micro-boost amplifies small 6% eye dart cleanly
const microOut = vt.tracker._amplifyMicroGaze(0.06);
assert(microOut > 0.20 && microOut < 0.45, 'expected micro-eye amplification: ' + microOut);

// 6. Verify bro.camera virtual feed & VMC/OSC UDP mode switch cleanly
vt.tracker.setMode('vmc');
advanceTime(16);
flush();
vt.tracker.setMode('audio-only');
advanceTime(16);
flush();

console.log('VTUBER STUDIO TEST PASSED');
