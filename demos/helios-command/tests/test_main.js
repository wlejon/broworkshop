// Headless cross-modality verification for Helios Command.
// Exercises bro.table, bro.kernel.prove(), zero-copy bro.tensor / 'kernel' canvas,
// bro.scene.captureTensor(), bro.dynamics, bro.ai.game, bro.solve/prove,
// SynthGraph + bro.ear.measure(), and bro.eye.audit().

for (let i = 0; i < 12; i++) advanceTime(16);
flush();

const h = window.__helios;
assert(h && h.getTick() >= 4, 'simulation should advance ticks');

// 1. Table store
assert(h.telemetry.stats().rowCount === 12, 'bro.table holds 12 collectors');

// 2. Kernel formal proof + tensor bridge
assert(h.kernelProof && typeof h.kernelProof === 'object', 'kernel.prove() returned proof report');
const fArr = h.fluxTensor.download();
assert(fArr.length === 128 * 80 * 4, 'flux GpuTensor matches 128x80 RGBA32F');
assert(fArr[3] > 0.99 && fArr[0] >= 0 && fArr[0] <= 1.0, 'flux GpuTensor populated by GPU kernel');

// 3. Scene GPU captureTensor bridge
const cap = h.captureSceneTensor();
assert(cap && cap.tensor && cap.width === 128 && cap.height === 80, 'scene.captureTensor returned 128x80 GpuTensor');

// 4. Symbolic SMT solver + equivalence proof
assert(h.solveResult.sol && h.solveResult.sol.a + h.solveResult.sol.b + h.solveResult.sol.c === 180,
       'bro.solve produced valid 180 MW allocation');
assert(h.solveResult.equiv && h.solveResult.equiv.equivalent === true, 'bro.prove verified equivalence');

// 5. SynthGraph + bro.ear.measure()
const aud = h.renderAudioTelemetry();
assert(aud && aud.metrics && aud.metrics.rmsDb > -40 && aud.metrics.rmsDb < 0,
       'bro.ear.measure() confirmed clean non-silent SynthGraph output: ' + JSON.stringify(aud && aud.metrics));

// 6. Visual & layout audit via bro.eye.audit()
flush();
const eye = bro.eye.audit();
if (!eye || !eye.ok) {
    console.error('helios-command bro.eye.audit() defects:', JSON.stringify(eye && eye.defects ? eye.defects : eye, null, 2));
}
assert(eye && eye.ok === true, 'bro.eye.audit() passed with zero blocking defects');

console.log('helios-command: PASS');
