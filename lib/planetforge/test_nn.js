const nn = require('./nn.js');
const gpu = nn.gpu;
const backend = nn.initGpu();
console.log('PlanetForge GPU backend:', backend);

const scratch = new nn.ScratchPool();

// 1. Finite-difference gradient check for all core PlanetForge organs on a 6-face cube-map!
const N = 6, C = 8, H = 8, W = 8, condDim = 6;
const store = new nn.ParamStore(123);
const res = new nn.GeoResOrgan(store, 'res0', C, { dil: 1, condDim, zeroInit: false });
const strata = new nn.StrataEscarpmentOrgan(store, 'strata0', C, { bands: 4 });
const stoch = new nn.StochasticDetailOrgan(store, 'stoch0', C, { noiseC: 4 });
// Make zero-init output layers non-zero for grad check
gpu.randn(77, 0, strata.projOut.W.t); gpu.scaleInplace(strata.projOut.W.t, 0.3);
gpu.randn(78, 0, stoch.noiseConv.W.t); gpu.scaleInplace(stoch.noiseConv.W.t, 0.3);

const X = gpu.createTensor(N, C * H * W); gpu.randn(10, 0, X);
const cond = gpu.createTensor(N, condDim); gpu.randn(11, 0, cond);
const noise = gpu.createTensor(N, 4 * H * W); gpu.randn(12, 0, noise);
const tgt = gpu.createTensor(N, C * H * W); gpu.randn(13, 0, tgt);

const y1 = gpu.createTensor(N, C * H * W);
const y2 = gpu.createTensor(N, C * H * W);
const y3 = gpu.createTensor(N, C * H * W);

function forwardLoss(save) {
    res.forward(X, cond, N, H, W, 'cube', y1, scratch, save);
    strata.forward(y1, N, H, W, 'cube', y2, scratch, save);
    stoch.forward(y2, noise, N, H, W, 'cube', y3, scratch, save);
    const dOut = gpu.createTensor(N, C * H * W); dOut.zero();
    const l = nn.addGeoLoss(y3, tgt, dOut, N, C, H, W, 'cube', scratch, { wVal: 1.0, wGrad: 0.5, wLap: 0.5, gradChannels: 2 });
    return { loss: l.total, dOut };
}

store.zeroGrads();
const { loss, dOut } = forwardLoss(true);
const d2 = gpu.createTensor(N, C * H * W);
const d1 = gpu.createTensor(N, C * H * W);
const dX = gpu.createTensor(N, C * H * W);
const dCond = gpu.createTensor(N, condDim); dCond.zero();
stoch.backward(dOut, d2, scratch);
strata.backward(d2, d1, scratch);
res.backward(d1, dX, dCond, scratch);
gpu.sync();

// Compare analytical vs central finite difference on X[0], cond[0], and 6 different organ params
const eps = 1e-3;
function checkTensor(name, tensor, gradTensor, idxList) {
    const base = tensor.download();
    const grad = gradTensor.download();
    let maxRel = 0;
    for (const idx of idxList) {
        const orig = base[idx];
        base[idx] = orig + eps; tensor.upload(base);
        const lp = forwardLoss(false).loss;
        base[idx] = orig - eps; tensor.upload(base);
        const lm = forwardLoss(false).loss;
        base[idx] = orig; tensor.upload(base);
        const fd = (lp - lm) / (2 * eps);
        const an = grad[idx];
        const rel = Math.abs(fd - an) / Math.max(1e-4, Math.abs(fd) + Math.abs(an));
        if (rel > maxRel) maxRel = rel;
    }
    console.log(`  gradcheck ${name.padEnd(22)} maxRelErr=${maxRel.toExponential(2)}`);
    if (maxRel > 0.02) throw new Error('Gradcheck failed for ' + name + ': ' + maxRel);
}

checkTensor('input X', X, dX, [0, 17, 63, 211]);
checkTensor('cond', cond, dCond, [0, 5, 19]);
checkTensor('res.n1.gamma', res.n1.gamma.t, res.n1.gamma.g, [0, 3]);
checkTensor('res.c1.weight', res.c1.W.t, res.c1.W.g, [0, 11, 45]);
checkTensor('res.condW', res.condW.t, res.condW.g, [0, 9]);
checkTensor('strata.in.W', strata.projIn.W.t, strata.projIn.W.g, [0, 7]);
checkTensor('stoch.gate.W', stoch.gateConv.W.t, stoch.gateConv.W.g, [0, 15]);
checkTensor('stoch.noise.W', stoch.noiseConv.W.t, stoch.noiseConv.W.g, [0, 13]);

// 2. Benchmark cube-map GeoResOrgan forward+backward at 6x64x64 C=64 and 6x128x128 C=48
for (const [S, Ch] of [[64, 64], [128, 48]]) {
    const bStore = new nn.ParamStore(99);
    const blk = new nn.GeoResOrgan(bStore, 'b', Ch, { condDim: 16 });
    const bX = gpu.createTensor(6, Ch * S * S); gpu.randn(1, 0, bX);
    const bC = gpu.createTensor(6, 16); gpu.randn(2, 0, bC);
    const bY = gpu.createTensor(6, Ch * S * S);
    const bDX = gpu.createTensor(6, Ch * S * S);
    const bDC = gpu.createTensor(6, 16);
    // Warmup
    blk.forward(bX, bC, 6, S, S, 'cube', bY, scratch, true);
    blk.backward(bY, bDX, bDC, scratch);
    gpu.sync();
    const iters = 10;
    const t0 = Date.now();
    for (let i = 0; i < iters; i++) {
        blk.forward(bX, bC, 6, S, S, 'cube', bY, scratch, false);
    }
    gpu.sync();
    const fwdMs = (Date.now() - t0) / iters;
    const t1 = Date.now();
    for (let i = 0; i < iters; i++) {
        blk.forward(bX, bC, 6, S, S, 'cube', bY, scratch, true);
        blk.backward(bY, bDX, bDC, scratch);
    }
    gpu.sync();
    const fbMs = (Date.now() - t1) / iters;
    console.log(`  bench cube 6x${S}x${S} C=${Ch}: fwd=${fwdMs.toFixed(2)} ms, fwd+bwd=${fbMs.toFixed(2)} ms`);
}
console.log('ALL NN GRADCHECKS & BENCHMARKS PASSED');
