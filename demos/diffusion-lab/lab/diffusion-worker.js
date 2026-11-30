// Diffusion Lab worker — owns the one native pipeline, whatever its family.
//
//   load        {spec}          -> loaded {config, numXAttnBlocks, lorasApplied, backend}   SD1.5
//   load        {modelDir}      -> loaded {config, backend}                                 Sana / PixArt
//   anchor      {prompt, opts}  -> anchorSet {bitmap, width, height, ms}                    Sana
//   clearAnchor {}              -> anchorCleared {}                                         Sana
//   + the kit's prime / step / reset / search / remove (lib/kit/imagegen-worker.js)
//
// SD1.5: `spec` comes from lab/profiles.js buildSpec() plus the lab's adapter
// lists: { kind: 'createPipeline', pipeline, weights: {text, unet, vae},
// loras: [{path, scale}], controlnets: [{path}] }. The page sends each step's
// `ctrl` ({ trace: true } to capture cross-attention, { attnBias } to steer
// it) and asks for a decoded preview every step, which is what makes the
// trajectory scrubbable.
//
// Sana and PixArt-Σ are DiTs brodiffusion recognises from the diffusers
// directory itself (bro.diffusion.loadModel). Word axes on Sana are Gemma-
// conditioned, so they zero Gemma's "massive activation" channels, a handful
// of huge-norm attention-sink dims an injection along which destabilises the
// run; CLIP (SD1.5) has no such channels. PixArt's T5 branch has no control
// seam at all. The identity anchor is Sana's training-free reference-attention
// seam: setIdentityAnchor renders the anchor prompt once while recording
// per-step linear-attention summaries; prime() then adds them back scaled by
// the identityWeight the page sends.

import { serveWorker } from "/lib/kit/worker-rpc.js";
import { stepHandlers, requireDiffusion, loadFamily, backendName, applyControls, imageReply }
    from "/lib/kit/imagegen-worker.js";

const SANA_MASSIVE = [334, 976, 1173, 593, 1304, 1535, 833, 1142, 184];
const DIT_FAMILIES = ['Sana', 'PixArt'];

let pipeline = null;
const axisOpts = { zeroDims: [] };          // read by the kit's search handler per call
const need = () => { if (!pipeline) throw new Error('no model loaded'); return pipeline; };

function drop() {
    if (pipeline) { try { pipeline.dispose(); } catch (_) {} pipeline = null; }
}

function loadSpec(spec) {
    const diffusion = requireDiffusion();
    if (spec.kind !== 'createPipeline') throw new Error('unknown pipeline spec: ' + spec.kind);
    diffusion.init();
    const p = diffusion.createPipeline(spec.pipeline);
    const w = spec.weights;
    p.loadWeights(w.text, w.unet, w.vae);
    // LoRA merges into the loaded weights and cannot be undone, so a
    // changed adapter set always means a reload from the base weights.
    const loras = spec.loras || [];
    for (const l of loras) p.applyLora(l.path, l.scale);
    // ControlNets register in list order: index i is opts.controls[i] at prime.
    for (const cn of spec.controlnets || []) p.addControlNet(cn.path);
    pipeline = p;
    axisOpts.zeroDims = [];
    return { type: 'loaded', config: p.config(), numXAttnBlocks: p.numXAttnBlocks(),
             lorasApplied: loras.length, backend: backendName() };
}

function loadDir(modelDir) {
    const p = loadFamily(modelDir);
    const cls = p.config().modelClass;
    if (!DIT_FAMILIES.includes(cls)) {
        try { p.dispose(); } catch (_) {}
        throw new Error('expected Sana or PixArt, got ' + cls + ' — an SD1.5 directory needs unet/, vae/, tokenizer/');
    }
    pipeline = p;
    axisOpts.zeroDims = cls === 'Sana' ? SANA_MASSIVE : [];
    return { type: 'loaded', config: p.config(), backend: backendName() };
}

serveWorker(Object.assign(stepHandlers(() => pipeline, axisOpts), {
    load(msg) {
        drop();
        return msg.spec ? loadSpec(msg.spec) : loadDir(msg.modelDir);
    },
    anchor(msg) {
        const p = need();
        applyControls(p, {});               // capture the clean identity, unsteered
        p.setIdentityWeight(0);             // the anchor renders itself, no injection
        const t0 = Date.now();
        const img = p.setIdentityAnchor(msg.prompt, msg.opts || {});
        return imageReply('anchorSet', img, { ms: Date.now() - t0 });
    },
    clearAnchor() {
        if (pipeline && pipeline.clearIdentityAnchor) pipeline.clearIdentityAnchor();
        return { type: 'anchorCleared' };
    },
}));
