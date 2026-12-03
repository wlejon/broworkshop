// render_kernel.js — Lumina Stage v3 host controller for Vulkan light transport,
// reference path-tracing, slim full-res compose, and bounding-box 1080p glossy sphere reflection.

import {
    SAMPLE_CHANNELS, COARSE_SPP, RADIANCE_CHANNELS, SCENE_PRESETS, PANEL_SWATCHES, neuralGridFor,
} from "/app/scene_defs.js";
import { LUMINA_INDOOR_BK, LUMINA_METRO_BK } from "/app/lumina_shaders.js";

export {
    SAMPLE_CHANNELS, COARSE_SPP, RADIANCE_CHANNELS, SCENE_PRESETS, PANEL_SWATCHES, neuralGridFor,
};

function projectSphereBbox(state, w, h) {
    const roomId = state.roomId ?? 0;
    const isMetro = roomId >= 3;
    const ro = isMetro ? [0.0, 16.5, 48.0] : [0.0, 1.62, 4.05];
    const tgt = isMetro ? [0.0, 15.0, -45.0] : [0.0, 1.15, -0.8];
    let fx = tgt[0] - ro[0], fy = tgt[1] - ro[1], fz = tgt[2] - ro[2];
    const fl = Math.hypot(fx, fy, fz);
    fx /= fl; fy /= fl; fz /= fl;
    let rx = -fz, ry = 0.0, rz = fx;
    const rl = Math.hypot(rx, ry, rz);
    rx /= rl; rz /= rl;
    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;

    const rawOrbX = state.orbX ?? 0.45;
    const rawOrbZ = state.orbZ ?? -0.45;
    const orbX = isMetro ? rawOrbX * 7.5 : rawOrbX;
    const orbZ = isMetro ? rawOrbZ * 12.0 - 4.0 : rawOrbZ;
    const orbY = isMetro ? 6.48 : ((roomId === 2 && Math.abs(rawOrbX) < 1.25 && rawOrbZ > -1.25 && rawOrbZ < 0.55) ? 0.82 : 0.54);
    const r = isMetro ? 6.75 : 0.57;
    const aspect = w / Math.max(1, h);
    const tanHalf = isMetro ? 0.56 : 0.54;

    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let sx = -1; sx <= 1; sx += 2) {
        for (let sy = -1; sy <= 1; sy += 2) {
            for (let sz = -1; sz <= 1; sz += 2) {
                const dx = (orbX + sx * r) - ro[0];
                const dy = (orbY + sy * r) - ro[1];
                const dz = (orbZ + sz * r) - ro[2];
                const z = dx * fx + dy * fy + dz * fz;
                if (z <= 0.1) continue;
                const px = (dx * rx + dy * ry + dz * rz) / (z * aspect * tanHalf);
                const py = (dx * ux + dy * uy + dz * uz) / (z * tanHalf);
                const u = 0.5 * (px + 1.0) * w;
                const v = 0.5 * (1.0 - py) * h;
                if (u < minX) minX = u;
                if (u > maxX) maxX = u;
                if (v < minY) minY = v;
                if (v > maxY) maxY = v;
            }
        }
    }
    const bx0 = Math.max(0, Math.floor(minX) - 4);
    const by0 = Math.max(0, Math.floor(minY) - 4);
    const bx1 = Math.min(w, Math.ceil(maxX) + 4);
    const by1 = Math.min(h, Math.ceil(maxY) + 4);
    return { bx0, by0, bw: Math.max(0, bx1 - bx0), bh: Math.max(0, by1 - by0) };
}

export class LuminaRenderEngine {
    constructor() {
        const makeKernels = (src, file) => {
            const mod = bro.kernel.compile(src, { file });
            return {
                mod,
                kSamples: mod.kernel('k_samples'),
                kReference: mod.kernel('k_reference'),
                kCompose: mod.kernel('k_compose'),
                kCoarseInto: mod.kernel('k_coarse_into'),
                kSphereSample: mod.kernel('k_sphere_sample'),
                kSphereCompose: mod.kernel('k_sphere_compose'),
            };
        };
        this.indoor = makeKernels(LUMINA_INDOOR_BK, 'lumina_gi_indoor.bk');
        this.metro = null;
        this.mod = this.indoor.mod;
        this.kSamples = this.indoor.kSamples;
        this.kReference = this.indoor.kReference;
        this.kCompose = this.indoor.kCompose;
        this.kCoarseInto = this.indoor.kCoarseInto;
        this.kSphereSample = this.indoor.kSphereSample;
        this.kSphereCompose = this.indoor.kSphereCompose;

        this.coarseBuf = null;
        this.coarseCells = 0;

        this.paramsHost = new Float32Array(24);
        this.paramsBuf = bro.kernel.createBuffer(24 * 4);
        this.sampBuf = null;
        this.radBuf = null;
        this.sampHost = null;
        this.gw = 0;
        this.gh = 0;
        this.regionBuf = null;
        this.regionCells = 0;

        this.accumBuf = null;
        this.outPxBuf = null;
        this.outW = 0;
        this.outH = 0;

        this.sphereAccumBuf = bro.kernel.createBuffer(512 * 512 * 4 * 4);
        this.sphereCap = 512 * 512;
        this.lastSphereKey = '';
    }

    _kernelsFor(state) {
        if ((state.roomId ?? 0) >= 3) {
            if (!this.metro) {
                const mod = bro.kernel.compile(LUMINA_METRO_BK, { file: 'lumina_gi_metro.bk' });
                this.metro = {
                    mod,
                    kSamples: mod.kernel('k_samples'),
                    kReference: mod.kernel('k_reference'),
                    kCompose: mod.kernel('k_compose'),
                    kCoarseInto: mod.kernel('k_coarse_into'),
                    kSphereSample: mod.kernel('k_sphere_sample'),
                    kSphereCompose: mod.kernel('k_sphere_compose'),
                };
            }
            return this.metro;
        }
        return this.indoor;
    }

    syncParams(state, w, h, { spp = 4, frameIdx = 1 } = {}) {
        const p = this.paramsHost;
        const swatch = state.panelColor;
        p[0] = state.roomId ?? 0;
        p[1] = state.lightX ?? 0.25;
        p[2] = 2.86;
        p[3] = state.lightZ ?? -0.25;
        p[4] = state.panelX ?? -1.05;
        p[5] = state.panelZ ?? -0.55;
        p[6] = swatch[0];
        p[7] = swatch[1];
        p[8] = swatch[2];
        p[9] = state.orbX ?? 0.45;
        p[10] = state.orbZ ?? -0.45;
        p[11] = state.orbRough ?? 0.12;
        const sunEl = state.sunEl ?? 1.05;
        const sunAz = state.sunAz ?? 0.38;
        p[12] = Math.cos(sunEl) * Math.sin(sunAz);
        p[13] = Math.sin(sunEl);
        p[14] = Math.cos(sunEl) * Math.cos(sunAz);
        p[15] = 1.75;
        p[16] = w;
        p[17] = h;
        p[18] = state.viewMode ?? 0;
        p[19] = state.wipeX ?? 0.5;
        p[20] = frameIdx;
        p[21] = spp;
        this.paramsBuf.write(p);
    }

    ensureGrid(gw, gh) {
        if (this.gw === gw && this.gh === gh) return;
        this.gw = gw;
        this.gh = gh;
        this.sampBuf = bro.kernel.createBuffer(SAMPLE_CHANNELS * gw * gh * 4);
        this.radBuf = bro.kernel.createBuffer(RADIANCE_CHANNELS * gw * gh * 4);
        this.sampHost = new Float32Array(SAMPLE_CHANNELS * gw * gh);
    }

    ensureSphereBuf(cells) {
        if (cells <= this.sphereCap) return;
        this.sphereCap = Math.max(cells, this.sphereCap * 2);
        this.sphereAccumBuf = bro.kernel.createBuffer(this.sphereCap * 4 * 4);
        this.lastSphereKey = '';
    }

    _sampleCoarse(ks, gw, gh, seed) {
        const cgw = gw / 4, cgh = gh / 4;
        const cells = cgw * cgh;
        if (this.coarseCells !== cells) {
            this.coarseBuf = bro.kernel.createBuffer(SAMPLE_CHANNELS * cells * 4);
            this.coarseCells = cells;
        }
        ks.kSamples.dispatch([cgw, cgh], this.paramsBuf, this.coarseBuf, cgw, cgh, 0, 0, cgw, cgh, COARSE_SPP, seed ^ 0x5a5a5, 1);
    }

    sampleGridGpu(state, w, h, gw, gh, { spp = 4, seed = 1 } = {}) {
        const ks = this._kernelsFor(state);
        this.ensureGrid(gw, gh);
        this.syncParams(state, w, h, { spp });
        this._sampleCoarse(ks, gw, gh, seed);
        ks.kSamples.dispatch([gw, gh], this.paramsBuf, this.sampBuf, gw, gh, 0, 0, gw, gh, spp, seed, 1);
        ks.kCoarseInto.dispatch([gw, gh], this.coarseBuf, this.sampBuf, gw, gh, 0, 0, gw, gh);
        return this.sampBuf;
    }

    sampleGrid(state, w, h, gw, gh, { spp = 4, seed = 1 } = {}) {
        this.sampleGridGpu(state, w, h, gw, gh, { spp, seed });
        this.sampBuf.read(this.sampHost);
        return this.sampHost;
    }

    sampleRegionGpu(state, w, h, gw, gh, offX, offY, cw, ch, spp, seed, logOut = true) {
        const ks = this._kernelsFor(state);
        const cells = cw * ch;
        if (this.regionCells !== cells) {
            this.regionBuf = bro.kernel.createBuffer(SAMPLE_CHANNELS * cells * 4);
            this.regionCells = cells;
        }
        this.syncParams(state, w, h, { spp });
        if (logOut) this._sampleCoarse(ks, gw, gh, seed);
        ks.kSamples.dispatch([cw, ch], this.paramsBuf, this.regionBuf, gw, gh, offX, offY, cw, ch, spp, seed, logOut ? 1 : 0);
        if (logOut) ks.kCoarseInto.dispatch([cw, ch], this.coarseBuf, this.regionBuf, gw, gh, offX, offY, cw, ch);
        return this.regionBuf;
    }

    sampleRegion(state, w, h, gw, gh, offX, offY, cw, ch, spp, seed, out, logOut = true) {
        this.sampleRegionGpu(state, w, h, gw, gh, offX, offY, cw, ch, spp, seed, logOut);
        this.regionBuf.read(out);
        return out;
    }

    ensureFrameBuffers(w, h) {
        if (!this.outPxBuf || this.outW !== w || this.outH !== h) {
            this.outPxBuf = bro.kernel.createBuffer(w * h * 4);
            this.accumBuf = bro.kernel.createBuffer(w * h * 3 * 4);
            this.outW = w;
            this.outH = h;
            this.lastSphereKey = '';
        }
    }

    // Compose a frame directly from GPU-resident radBuf + bounding-box 1080p glossy sphere reflection.
    composeFromGpuRad(canvas, ctx, state, refFrame, useRaw = false, { specSeed = 1, resetSpec = false, updateSpec = true } = {}) {
        const ks = this._kernelsFor(state);
        const w = canvas.width;
        const h = canvas.height;
        this.ensureFrameBuffers(w, h);
        this.syncParams(state, w, h, { frameIdx: refFrame });
        if (refFrame > 0) {
            ks.kReference.dispatch([w, h], this.paramsBuf, this.accumBuf);
        }
        const rad = useRaw ? this.sampBuf : this.radBuf;
        ks.kCompose.dispatch([w, h], this.paramsBuf, rad, this.sampBuf, this.accumBuf, this.outPxBuf, this.gw, this.gh);

        const viewMode = state.viewMode ?? 0;
        if (!useRaw && viewMode !== 2 && viewMode !== 3) {
            const bb = projectSphereBbox(state, w, h);
            if (bb.bw > 0 && bb.bh > 0) {
                this.ensureSphereBuf(bb.bw * bb.bh);
                const key = `${state.roomId ?? 0},${bb.bx0},${bb.by0},${bb.bw},${bb.bh}`;
                const forceReset = resetSpec || key !== this.lastSphereKey;
                this.lastSphereKey = key;
                if (updateSpec || forceReset) {
                    ks.kSphereSample.dispatch(
                        [bb.bw, bb.bh], this.paramsBuf, this.radBuf, this.sampBuf, this.sphereAccumBuf,
                        bb.bx0, bb.by0, bb.bw, bb.bh, this.gw, this.gh, specSeed, forceReset ? 1 : 0,
                    );
                }
                ks.kSphereCompose.dispatch(
                    [bb.bw, bb.bh], this.paramsBuf, this.sphereAccumBuf, this.outPxBuf,
                    bb.bx0, bb.by0, bb.bw, bb.bh,
                );
            }
        }
        ctx.present(this.outPxBuf);
    }

    composeToCanvas(canvas, ctx, state, radiance, refFrame) {
        if (radiance) this.radBuf.write(radiance);
        this.composeFromGpuRad(canvas, ctx, state, refFrame, !radiance);
    }

    accumulateReference(state, w, h, frameIdx) {
        const ks = this._kernelsFor(state);
        this.ensureFrameBuffers(w, h);
        this.syncParams(state, w, h, { frameIdx });
        ks.kReference.dispatch([w, h], this.paramsBuf, this.accumBuf);
    }

    readOutputRgba(out = new Uint8Array(this.outW * this.outH * 4)) {
        if (!this.outPxBuf) return out;
        this.outPxBuf.read(out);
        return out;
    }
}
