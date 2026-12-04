// PlanetForge Hand-Built Differentiable Physical Geological Organs (Native bro.tensor on GPU0)
// Instead of random Xavier convs, these organs start with explicit analytical geological stencils:
//   1. PlateOrogenyOrgan    : 8-orientation anisotropic ridge/fault-scarp bank (d=1 & d=2) + flat-craton gate
//   2. RadialImpactOrgan    : 3-radius concentric circular crater basis (d=1, 2, 4: bowl/rim/central-peak/ejecta)
//   3. DendriticDrainageOrgan: directional concave V-valley incision & asymmetric gully bank + alluvial floor gate
// All strictly seamless across 'cube', 'torus', and 'reflect', with exact GPU backward & surgical grafting.

const nn = require('./nn.js');
const gpu = nn.gpu;

// Helper: populate (cout, cin, 3, 3) conv weight buffer with analytical 3x3 kernels per (co, ci)
function uploadStencilBank(conv, cin, cout, kernelFn) {
    const arr = new Float32Array(cout * cin * 9);
    for (let co = 0; co < cout; co++) {
        for (let ci = 0; ci < cin; ci++) {
            const k3 = kernelFn(co, ci);
            if (!k3) continue;
            const base = (co * cin + ci) * 9;
            for (let i = 0; i < 9; i++) arr[base + i] = k3[i];
        }
    }
    conv.W.t.upload(arr);
}

// Compute a 3x3 oriented ridge [-1, +2, -1] or fault-scarp [-1, 0, +1] kernel at angle theta (radians)
function orientedRidge3x3(theta) {
    const c = Math.cos(theta), s = Math.sin(theta);
    // Directional second derivative perpendicular to strike direction (-s, c)
    const nx = -s, ny = c;
    const k = new Float32Array(9);
    let mean = 0;
    for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
            const dPerp = i * nx + j * ny;
            const dPar = i * c + j * s;
            const w = Math.exp(-0.45 * dPar * dPar) * (1.0 - 1.65 * dPerp * dPerp) * Math.exp(-0.55 * dPerp * dPerp);
            k[(j + 1) * 3 + (i + 1)] = w;
            mean += w;
        }
    }
    mean /= 9;
    let l2 = 0;
    for (let i = 0; i < 9; i++) { k[i] -= mean; l2 += k[i] * k[i]; }
    const inv = 0.65 / Math.sqrt(l2 + 1e-6);
    for (let i = 0; i < 9; i++) k[i] *= inv;
    return k;
}

function orientedScarp3x3(theta) {
    const c = Math.cos(theta), s = Math.sin(theta);
    const k = new Float32Array(9);
    let l2 = 0;
    for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
            const w = (i * c + j * s) * Math.exp(-0.35 * (i * i + j * j));
            k[(j + 1) * 3 + (i + 1)] = w;
            l2 += w * w;
        }
    }
    const inv = 0.65 / Math.sqrt(l2 + 1e-6);
    for (let i = 0; i < 9; i++) k[i] *= inv;
    return k;
}

// ============================================================================
// 1. PlateOrogenyOrgan: Sharp curving linear mountain belts & subduction trenches
//    while preserving flat continental interiors (cratons) and abyssal plains.
// ============================================================================
class PlateOrogenyOrgan {
    constructor(store, name, C, { organ = 'orogeny_organ', projC = 4, zeroInit = false } = {}) {
        this.name = name;
        this.organ = organ;
        this.C = C;
        this.projC = projC;
        this.bankC = 16; // 8 ridge orientations + 8 fault-scarp orientations per scale

        this.norm = new nn.ChannelRMSNorm2D(store, name + '.norm', C, organ);
        this.projIn = new nn.SeamConv2D(store, name + '.in', C, projC, 1, { organ, initScale: 0.7 });
        this.bank1 = new nn.SeamConv2D(store, name + '.b1', projC, this.bankC, 3, { organ, dil: 1 });
        this.bank2 = new nn.SeamConv2D(store, name + '.b2', projC, this.bankC, 3, { organ, dil: 2 });
        this.gate = new nn.SeamConv2D(store, name + '.gate', C, this.bankC * 2, 1, { organ, initScale: 0.35 });
        this.projOut = new nn.SeamConv2D(store, name + '.out', this.bankC * 2, C, 1, {
            organ,
            zeroInit,
            initScale: 0.12,
        });

        // Hand-initialize the directional tectonic filter banks!
        const initBank = (conv, scale) => {
            uploadStencilBank(conv, projC, this.bankC, (co, ci) => {
                // Each filter listens primarily to its matched geological channel (mod projC)
                if ((co % projC) !== ci) return null;
                const ang = ((co % 8) / 8) * Math.PI;
                const k = co < 8 ? orientedRidge3x3(ang) : orientedScarp3x3(ang);
                for (let i = 0; i < 9; i++) k[i] *= scale;
                return k;
            });
        };
        initBank(this.bank1, 1.0);
        initBank(this.bank2, 0.85);
        this.cache = {};
    }

    _buf(key, r, c) {
        let t = this.cache[key];
        if (!t) { t = gpu.createTensor(r, c); this.cache[key] = t; }
        else if (t.rows !== r || t.cols !== c) t.resize(r, c);
        return t;
    }

    forward(X, N, H, W, mode, Y, scratch, saveForBack = false) {
        const HW = H * W, B2 = this.bankC * 2;
        const xn = saveForBack ? this._buf('xn', N, this.C * HW) : scratch.get('po_xn', N, this.C * HW);
        const pin = saveForBack ? this._buf('pin', N, this.projC * HW) : scratch.get('po_pin', N, this.projC * HW);
        const f1 = scratch.get('po_f1', N, this.bankC * HW);
        const f2 = scratch.get('po_f2', N, this.bankC * HW);
        const fcat = saveForBack ? this._buf('fcat', N, B2 * HW) : scratch.get('po_fcat', N, B2 * HW);
        const fact = saveForBack ? this._buf('fact', N, B2 * HW) : scratch.get('po_fact', N, B2 * HW);
        const gRaw = scratch.get('po_graw', N, B2 * HW);
        const gSig = saveForBack ? this._buf('gsig', N, B2 * HW) : scratch.get('po_gsig', N, B2 * HW);
        const gated = saveForBack ? this._buf('gated', N, B2 * HW) : scratch.get('po_gated', N, B2 * HW);
        const delta = scratch.get('po_del', N, this.C * HW);

        this.norm.forward(X, N, H, W, xn, scratch, saveForBack);
        this.projIn.forward(xn, N, H, W, mode, pin, scratch, saveForBack);
        this.bank1.forward(pin, N, H, W, mode, f1, scratch, saveForBack);
        this.bank2.forward(pin, N, H, W, mode, f2, scratch, saveForBack);
        gpu.concatNchwChannels([f1, f2], N, H, W, [this.bankC, this.bankC], fcat);
        gpu.siluForward(fcat, fact);

        this.gate.forward(xn, N, H, W, mode, gRaw, scratch, saveForBack);
        gpu.sigmoidForward(gRaw, gSig);
        gpu.copyD2D(fact, 0, gated, 0, N * B2 * HW);
        gpu.mulInplace(gated, gSig);
        this.projOut.forward(gated, N, H, W, mode, delta, scratch, saveForBack);

        Y.resize(N, this.C * HW);
        gpu.copyD2D(X, 0, Y, 0, N * this.C * HW);
        gpu.addInplace(Y, delta);
        if (saveForBack) { this.cache.N = N; this.cache.H = H; this.cache.W = W; }
    }

    backward(dY, dX, scratch) {
        const { N, H, W, fcat, fact, gsig } = this.cache;
        const HW = H * W, B2 = this.bankC * 2;
        const dGated = scratch.get('po_dgated', N, B2 * HW);
        const dFact = scratch.get('po_dfact', N, B2 * HW);
        const dGsig = scratch.get('po_dgsig', N, B2 * HW);
        const dGraw = scratch.get('po_dgraw', N, B2 * HW);
        const dFcat = scratch.get('po_dfcat', N, B2 * HW);
        const dF1 = scratch.get('po_df1', N, this.bankC * HW);
        const dF2 = scratch.get('po_df2', N, this.bankC * HW);
        const dPin1 = scratch.get('po_dpin1', N, this.projC * HW);
        const dPin2 = scratch.get('po_dpin2', N, this.projC * HW);
        const dXn1 = scratch.get('po_dxn1', N, this.C * HW);
        const dXn2 = scratch.get('po_dxn2', N, this.C * HW);
        const dBr = scratch.get('po_dbr', N, this.C * HW);

        this.projOut.backward(dY, dGated, scratch);
        gpu.copyD2D(dGated, 0, dFact, 0, N * B2 * HW); gpu.mulInplace(dFact, gsig);
        gpu.copyD2D(dGated, 0, dGsig, 0, N * B2 * HW); gpu.mulInplace(dGsig, fact);

        gpu.sigmoidBackward(gsig, dGsig, dGraw);
        this.gate.backward(dGraw, dXn2, scratch);

        gpu.siluBackward(fcat, dFact, dFcat);
        gpu.concatNchwChannelsBackward(dFcat, N, H, W, [this.bankC, this.bankC], [dF1, dF2]);
        this.bank1.backward(dF1, dPin1, scratch);
        this.bank2.backward(dF2, dPin2, scratch);
        gpu.addInplace(dPin1, dPin2);
        this.projIn.backward(dPin1, dXn1, scratch);

        gpu.addInplace(dXn1, dXn2);
        this.norm.backward(dXn1, dBr, scratch);

        dX.resize(N, this.C * HW);
        gpu.copyD2D(dY, 0, dX, 0, N * this.C * HW);
        gpu.addInplace(dX, dBr);
    }
}

// ============================================================================
// 2. RadialImpactOrgan: Multi-Radius Concentric Circular Crater Basis (d=1, 2, 4)
//    Explicit radial stencils for depressed crater bowls, sharp raised circular rims,
//    central rebound peaks, and radial ejecta skirts.
// ============================================================================
const RADIAL_BASIS = [
    // 0: Depressed bowl + raised circular rim (positive when center is lower than circular ring)
    [0.18, 0.32, 0.18, 0.32, -2.0, 0.32, 0.18, 0.32, 0.18],
    // 1: Sharp circular rim crest (inverted Mexican hat)
    [-0.18, -0.32, -0.18, -0.32, 2.0, -0.32, -0.18, -0.32, -0.18],
    // 2: Central peak inside moat (center +, cardinal -, diagonal +)
    [0.25, -0.50, 0.25, -0.50, 1.0, -0.50, 0.25, -0.50, 0.25],
    // 3: Radial ejecta ring average (outer ring positive, center neutral)
    [0.10, 0.15, 0.10, 0.15, 0.0, 0.15, 0.10, 0.15, 0.10],
];

class RadialImpactOrgan {
    constructor(store, name, C, { organ = 'impact_organ', projC = 4, zeroInit = false } = {}) {
        this.name = name;
        this.organ = organ;
        this.C = C;
        this.projC = projC;
        this.perScale = 8; // 4 radial stencils x 2 channel pairings per radius
        this.totalB = this.perScale * 3; // d=1, d=2, d=4

        this.norm = new nn.ChannelRMSNorm2D(store, name + '.norm', C, organ);
        this.projIn = new nn.SeamConv2D(store, name + '.in', C, projC, 1, { organ, initScale: 0.7 });
        this.rad1 = new nn.SeamConv2D(store, name + '.r1', projC, this.perScale, 3, { organ, dil: 1 });
        this.rad2 = new nn.SeamConv2D(store, name + '.r2', projC, this.perScale, 3, { organ, dil: 2 });
        this.rad4 = new nn.SeamConv2D(store, name + '.r4', projC, this.perScale, 3, { organ, dil: 4 });
        this.gate = new nn.SeamConv2D(store, name + '.gate', C, this.totalB, 1, { organ, initScale: 0.35 });
        this.projOut = new nn.SeamConv2D(store, name + '.out', this.totalB, C, 1, {
            organ,
            zeroInit,
            initScale: 0.10,
        });

        const initRad = (conv, gain) => {
            uploadStencilBank(conv, projC, this.perScale, (co, ci) => {
                if ((co % projC) !== ci) return null;
                const baseK = RADIAL_BASIS[co % 4];
                const k = new Float32Array(9);
                for (let i = 0; i < 9; i++) k[i] = baseK[i] * gain;
                return k;
            });
        };
        initRad(this.rad1, 0.45);
        initRad(this.rad2, 0.45);
        initRad(this.rad4, 0.40);
        this.cache = {};
    }

    _buf(key, r, c) {
        let t = this.cache[key];
        if (!t) { t = gpu.createTensor(r, c); this.cache[key] = t; }
        else if (t.rows !== r || t.cols !== c) t.resize(r, c);
        return t;
    }

    forward(X, N, H, W, mode, Y, scratch, saveForBack = false) {
        const HW = H * W, TB = this.totalB, PS = this.perScale;
        const xn = saveForBack ? this._buf('xn', N, this.C * HW) : scratch.get('ri_xn', N, this.C * HW);
        const pin = saveForBack ? this._buf('pin', N, this.projC * HW) : scratch.get('ri_pin', N, this.projC * HW);
        const r1 = scratch.get('ri_r1', N, PS * HW);
        const r2 = scratch.get('ri_r2', N, PS * HW);
        const r4 = scratch.get('ri_r4', N, PS * HW);
        const cat = saveForBack ? this._buf('cat', N, TB * HW) : scratch.get('ri_cat', N, TB * HW);
        const act = saveForBack ? this._buf('act', N, TB * HW) : scratch.get('ri_act', N, TB * HW);
        const gRaw = scratch.get('ri_graw', N, TB * HW);
        const gSig = saveForBack ? this._buf('gsig', N, TB * HW) : scratch.get('ri_gsig', N, TB * HW);
        const gated = saveForBack ? this._buf('gated', N, TB * HW) : scratch.get('ri_gated', N, TB * HW);
        const delta = scratch.get('ri_del', N, this.C * HW);

        this.norm.forward(X, N, H, W, xn, scratch, saveForBack);
        this.projIn.forward(xn, N, H, W, mode, pin, scratch, saveForBack);
        this.rad1.forward(pin, N, H, W, mode, r1, scratch, saveForBack);
        this.rad2.forward(pin, N, H, W, mode, r2, scratch, saveForBack);
        this.rad4.forward(pin, N, H, W, mode, r4, scratch, saveForBack);
        gpu.concatNchwChannels([r1, r2, r4], N, H, W, [PS, PS, PS], cat);
        gpu.siluForward(cat, act);

        this.gate.forward(xn, N, H, W, mode, gRaw, scratch, saveForBack);
        gpu.sigmoidForward(gRaw, gSig);
        gpu.copyD2D(act, 0, gated, 0, N * TB * HW);
        gpu.mulInplace(gated, gSig);
        this.projOut.forward(gated, N, H, W, mode, delta, scratch, saveForBack);

        Y.resize(N, this.C * HW);
        gpu.copyD2D(X, 0, Y, 0, N * this.C * HW);
        gpu.addInplace(Y, delta);
        if (saveForBack) { this.cache.N = N; this.cache.H = H; this.cache.W = W; }
    }

    backward(dY, dX, scratch) {
        const { N, H, W, cat, act, gsig } = this.cache;
        const HW = H * W, TB = this.totalB, PS = this.perScale;
        const dGated = scratch.get('ri_dgated', N, TB * HW);
        const dAct = scratch.get('ri_dact', N, TB * HW);
        const dGsig = scratch.get('ri_dgsig', N, TB * HW);
        const dGraw = scratch.get('ri_dgraw', N, TB * HW);
        const dCat = scratch.get('ri_dcat', N, TB * HW);
        const dR1 = scratch.get('ri_dr1', N, PS * HW);
        const dR2 = scratch.get('ri_dr2', N, PS * HW);
        const dR4 = scratch.get('ri_dr4', N, PS * HW);
        const dPin1 = scratch.get('ri_dp1', N, this.projC * HW);
        const dPin2 = scratch.get('ri_dp2', N, this.projC * HW);
        const dPin4 = scratch.get('ri_dp4', N, this.projC * HW);
        const dXn1 = scratch.get('ri_dxn1', N, this.C * HW);
        const dXn2 = scratch.get('ri_dxn2', N, this.C * HW);
        const dBr = scratch.get('ri_dbr', N, this.C * HW);

        this.projOut.backward(dY, dGated, scratch);
        gpu.copyD2D(dGated, 0, dAct, 0, N * TB * HW); gpu.mulInplace(dAct, gsig);
        gpu.copyD2D(dGated, 0, dGsig, 0, N * TB * HW); gpu.mulInplace(dGsig, act);

        gpu.sigmoidBackward(gsig, dGsig, dGraw);
        this.gate.backward(dGraw, dXn2, scratch);

        gpu.siluBackward(cat, dAct, dCat);
        gpu.concatNchwChannelsBackward(dCat, N, H, W, [PS, PS, PS], [dR1, dR2, dR4]);
        this.rad1.backward(dR1, dPin1, scratch);
        this.rad2.backward(dR2, dPin2, scratch);
        this.rad4.backward(dR4, dPin4, scratch);
        gpu.addInplace(dPin1, dPin2);
        gpu.addInplace(dPin1, dPin4);
        this.projIn.backward(dPin1, dXn1, scratch);

        gpu.addInplace(dXn1, dXn2);
        this.norm.backward(dXn1, dBr, scratch);

        dX.resize(N, this.C * HW);
        gpu.copyD2D(dY, 0, dX, 0, N * this.C * HW);
        gpu.addInplace(dX, dBr);
    }
}

// ============================================================================
// 3. DendriticDrainageOrgan: Branching V-Valley Incision & Sharp Alpine Arêtes
//    Concave valley-carving stencils (4 directions x 2 scales) + alluvial flat gate.
// ============================================================================
const DRAINAGE_STENCILS = [
    // 0..3: Concave V-valley incision along E-W, N-S, NE-SW, NW-SE
    [0, 0, 0, 0.5, -1.0, 0.5, 0, 0, 0],
    [0, 0.5, 0, 0, -1.0, 0, 0, 0.5, 0],
    [0.5, 0, 0, 0, -1.0, 0, 0, 0, 0.5],
    [0, 0, 0.5, 0, -1.0, 0, 0.5, 0, 0],
    // 4..7: Asymmetric downhill headward erosion scarps
    [0, 0, 0, -0.6, 0.2, 0.4, 0, 0, 0],
    [0, -0.6, 0, 0, 0.2, 0, 0, 0.4, 0],
    [0, 0, 0, 0.4, 0.2, -0.6, 0, 0, 0],
    [0, 0.4, 0, 0, 0.2, 0, 0, -0.6, 0],
    // 8..11: Sharp alpine arête / crest-ridge enhancers
    [0, -0.25, 0, -0.25, 1.0, -0.25, 0, -0.25, 0],
    [-0.25, 0, -0.25, 0, 1.0, 0, -0.25, 0, -0.25],
    [0.06, 0.12, 0.06, 0.12, 0.28, 0.12, 0.06, 0.12, 0.06], // alluvial valley floor
    [0.0, 0.25, 0.0, 0.25, -1.0, 0.25, 0.0, 0.25, 0.0],     // isotropic basin sink
];

class DendriticDrainageOrgan {
    constructor(store, name, C, { organ = 'drainage_organ', projC = 4, zeroInit = false } = {}) {
        this.name = name;
        this.organ = organ;
        this.C = C;
        this.projC = projC;
        this.bankC = 12;

        this.norm = new nn.ChannelRMSNorm2D(store, name + '.norm', C, organ);
        this.projIn = new nn.SeamConv2D(store, name + '.in', C, projC, 1, { organ, initScale: 0.7 });
        this.gully1 = new nn.SeamConv2D(store, name + '.g1', projC, this.bankC, 3, { organ, dil: 1 });
        this.gully2 = new nn.SeamConv2D(store, name + '.g2', projC, this.bankC, 3, { organ, dil: 2 });
        this.gate = new nn.SeamConv2D(store, name + '.gate', C, this.bankC * 2, 1, { organ, initScale: 0.35 });
        this.projOut = new nn.SeamConv2D(store, name + '.out', this.bankC * 2, C, 1, {
            organ,
            zeroInit,
            initScale: 0.10,
        });

        const initGully = (conv, gain) => {
            uploadStencilBank(conv, projC, this.bankC, (co, ci) => {
                if ((co % projC) !== ci) return null;
                const baseK = DRAINAGE_STENCILS[co];
                const k = new Float32Array(9);
                for (let i = 0; i < 9; i++) k[i] = baseK[i] * gain;
                return k;
            });
        };
        initGully(this.gully1, 0.75);
        initGully(this.gully2, 0.65);
        this.cache = {};
    }

    _buf(key, r, c) {
        let t = this.cache[key];
        if (!t) { t = gpu.createTensor(r, c); this.cache[key] = t; }
        else if (t.rows !== r || t.cols !== c) t.resize(r, c);
        return t;
    }

    forward(X, N, H, W, mode, Y, scratch, saveForBack = false) {
        const HW = H * W, B2 = this.bankC * 2;
        const xn = saveForBack ? this._buf('xn', N, this.C * HW) : scratch.get('dd_xn', N, this.C * HW);
        const pin = saveForBack ? this._buf('pin', N, this.projC * HW) : scratch.get('dd_pin', N, this.projC * HW);
        const g1 = scratch.get('dd_g1', N, this.bankC * HW);
        const g2 = scratch.get('dd_g2', N, this.bankC * HW);
        const cat = saveForBack ? this._buf('cat', N, B2 * HW) : scratch.get('dd_cat', N, B2 * HW);
        const act = saveForBack ? this._buf('act', N, B2 * HW) : scratch.get('dd_act', N, B2 * HW);
        const gRaw = scratch.get('dd_graw', N, B2 * HW);
        const gSig = saveForBack ? this._buf('gsig', N, B2 * HW) : scratch.get('dd_gsig', N, B2 * HW);
        const gated = saveForBack ? this._buf('gated', N, B2 * HW) : scratch.get('dd_gated', N, B2 * HW);
        const delta = scratch.get('dd_del', N, this.C * HW);

        this.norm.forward(X, N, H, W, xn, scratch, saveForBack);
        this.projIn.forward(xn, N, H, W, mode, pin, scratch, saveForBack);
        this.gully1.forward(pin, N, H, W, mode, g1, scratch, saveForBack);
        this.gully2.forward(pin, N, H, W, mode, g2, scratch, saveForBack);
        gpu.concatNchwChannels([g1, g2], N, H, W, [this.bankC, this.bankC], cat);
        gpu.siluForward(cat, act);

        this.gate.forward(xn, N, H, W, mode, gRaw, scratch, saveForBack);
        gpu.sigmoidForward(gRaw, gSig);
        gpu.copyD2D(act, 0, gated, 0, N * B2 * HW);
        gpu.mulInplace(gated, gSig);
        this.projOut.forward(gated, N, H, W, mode, delta, scratch, saveForBack);

        Y.resize(N, this.C * HW);
        gpu.copyD2D(X, 0, Y, 0, N * this.C * HW);
        gpu.addInplace(Y, delta);
        if (saveForBack) { this.cache.N = N; this.cache.H = H; this.cache.W = W; }
    }

    backward(dY, dX, scratch) {
        const { N, H, W, cat, act, gsig } = this.cache;
        const HW = H * W, B2 = this.bankC * 2;
        const dGated = scratch.get('dd_dgated', N, B2 * HW);
        const dAct = scratch.get('dd_dact', N, B2 * HW);
        const dGsig = scratch.get('dd_dgsig', N, B2 * HW);
        const dGraw = scratch.get('dd_dgraw', N, B2 * HW);
        const dCat = scratch.get('dd_dcat', N, B2 * HW);
        const dG1 = scratch.get('dd_dg1', N, this.bankC * HW);
        const dG2 = scratch.get('dd_dg2', N, this.bankC * HW);
        const dPin1 = scratch.get('dd_dp1', N, this.projC * HW);
        const dPin2 = scratch.get('dd_dp2', N, this.projC * HW);
        const dXn1 = scratch.get('dd_dxn1', N, this.C * HW);
        const dXn2 = scratch.get('dd_dxn2', N, this.C * HW);
        const dBr = scratch.get('dd_dbr', N, this.C * HW);

        this.projOut.backward(dY, dGated, scratch);
        gpu.copyD2D(dGated, 0, dAct, 0, N * B2 * HW); gpu.mulInplace(dAct, gsig);
        gpu.copyD2D(dGated, 0, dGsig, 0, N * B2 * HW); gpu.mulInplace(dGsig, act);

        gpu.sigmoidBackward(gsig, dGsig, dGraw);
        this.gate.backward(dGraw, dXn2, scratch);

        gpu.siluBackward(cat, dAct, dCat);
        gpu.concatNchwChannelsBackward(dCat, N, H, W, [this.bankC, this.bankC], [dG1, dG2]);
        this.gully1.backward(dG1, dPin1, scratch);
        this.gully2.backward(dG2, dPin2, scratch);
        gpu.addInplace(dPin1, dPin2);
        this.projIn.backward(dPin1, dXn1, scratch);

        gpu.addInplace(dXn1, dXn2);
        this.norm.backward(dXn1, dBr, scratch);

        dX.resize(N, this.C * HW);
        gpu.copyD2D(dY, 0, dX, 0, N * this.C * HW);
        gpu.addInplace(dX, dBr);
    }
}

module.exports = {
    PlateOrogenyOrgan,
    RadialImpactOrgan,
    DendriticDrainageOrgan,
};
