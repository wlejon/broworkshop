// dit.js — the DiT families (Sana, PixArt-Σ): render, live re-rendering and
// Sana's identity anchor.
//
// Both ride brodiffusion's model-agnostic Pipeline, so a run is the kit's
// step loop with no per-step decode (a 1024² VAE decode per step would cost
// more than the step). What differs is the seams each family has:
//
//   PixArt  text-to-image only; its T5 branch has no conditioning seam.
//   Sana    word axes in Gemma conditioning space, and the identity anchor:
//           capture a reference portrait's per-step linear-attention
//           summaries once (Capture anchor); every later run adds them back
//           scaled by the strength slider, so the face stays the same person
//           while the prompt and axes change the expression. The summaries
//           are per step, so runs are pinned to the anchor's step count.
//
// "live" re-renders as sliders move: a latest-wins scheduler runs one render
// at a time and coalesces drags to the final value; a drag asks for a fast
// preview (512², and fewer steps when no anchor pins them), the release asks
// for a full render, which always beats a queued preview.

import { ids, fmtMs } from "/lib/kit/dom.js";
import { runGeneration, imageView } from "/lib/kit/imagegen.js";

const PREVIEW_STEPS = 8;     // no-anchor preview: fewer steps is fine
const PREVIEW_SIZE = 512;    // any preview: shrink resolution (summaries are token-count independent)

/**
 * ctx: { lab, rpc, panel, axes, view, strip, bar, status, prefs, setBusy, persist, timing }
 * lab carries loaded / busy / run / family ('sana' | 'pixart') and is shared with lab.js.
 */
export function createDit(ctx) {
    const { lab, rpc, panel, axes, view, strip, bar, status } = ctx;
    const el = ids('anchor-prompt', 'capture', 'identity-weight', 'identity-weight-val', 'clear-anchor',
                   'identity-hint', 'identity', 'ref-pane', 'gen-sub', 'live');
    const refView = imageView('#ref-view');
    const st = {
        live: !!ctx.prefs.data.live,
        pending: null,                      // queued render quality: 'preview' | 'full'
        anchor: { armed: false, steps: 0, bitmap: null },
        loose: null,                        // shown bitmap the gallery does not own (a preview)
        renders: 0,
    };
    const sana = () => lab.family === 'sana';

    function show(bitmap, loose) {
        if (st.loose && st.loose !== bitmap) { try { st.loose.close(); } catch (_) {} }
        st.loose = loose ? bitmap : null;
        view.setImage(bitmap);
    }

    // GenerateOptions for a quality. With an anchor armed every render keeps the
    // anchor's step schedule (t-alignment), so a preview only shrinks resolution.
    function genOpts(quality) {
        const o = panel.opts();
        const preview = quality === 'preview';
        if (preview) { o.width = Math.min(o.width, PREVIEW_SIZE); o.height = Math.min(o.height, PREVIEW_SIZE); }
        o.steps = st.anchor.armed ? st.anchor.steps : preview ? Math.min(o.steps, PREVIEW_STEPS) : o.steps;
        return o;
    }

    const identityWeight = () => (st.anchor.armed ? +el.identityWeight.value : 0);

    /** Ask for a render; the latest request wins and 'full' beats a queued 'preview'. */
    function schedule(quality) {
        if (!lab.loaded) return;
        if (quality === 'full' || st.pending !== 'full') st.pending = quality;
        pump();
    }

    function pump() {
        if (lab.busy || lab.loading || !lab.loaded || !st.pending) return;
        const q = st.pending;
        st.pending = null;
        render(q);
    }

    async function render(quality) {
        const controls = sana() ? axes.controls() : {};
        const iw = identityWeight();
        const opts = genOpts(quality);
        const prompt = panel.prompt;
        ctx.persist();
        el.genSub.textContent = opts.width + '×' + opts.height + ' · ' + opts.steps + ' steps' + (iw ? ' · held' : '');
        const bits = [];
        if (iw) bits.push('identity ' + iw.toFixed(1));
        const n = Object.keys(controls).length;
        if (n) bits.push(n + ' axis' + (n > 1 ? 'es' : ''));
        const label = quality === 'preview' ? 'preview' : 'generating';
        status.busy(label + (bits.length ? ' · ' + bits.join(' · ') : '') + '…');
        ctx.timing.textContent = '';
        bar.set(0, 'encoding prompt…');
        lab.run = runGeneration(rpc, {
            prompt, opts, controls, identityWeight: sana() ? iw : undefined,
            onStep: (m) => bar.step(m.stepIndex, m.numSteps),
        });
        ctx.setBusy(true);
        try {
            const r = await lab.run.promise;
            if (r.cancelled) { status.warn('cancelled'); bar.idle('cancelled'); return; }
            const f = r.final;
            st.renders++;
            if (quality === 'full') {
                show(f.bitmap, false);
                strip.add(f.bitmap, {
                    label: 'seed ' + opts.seed + (iw ? ' · held' : ''),
                    file: lab.family + '-seed' + opts.seed,
                    title: prompt + '\nseed ' + opts.seed + ' · ' + opts.steps + ' steps · cfg ' + opts.guidanceScale +
                           ' · ' + f.width + '×' + f.height + (bits.length ? ' · ' + bits.join(' · ') : '') + ' · ' + fmtMs(r.ms),
                });
            } else {
                show(f.bitmap, true);
            }
            status.ok(quality === 'preview' ? 'preview' : 'done');
            bar.set(1, (quality === 'preview' ? 'preview · ' : 'done · ') + f.numSteps + ' steps');
            ctx.timing.textContent = fmtMs(r.ms) + (quality === 'preview' ? ' · preview' : '');
        } catch (e) {
            status.error(e);
            bar.idle('failed');
        } finally {
            lab.run = null;
            ctx.setBusy(false);
            pump();                             // whatever was asked for meanwhile
        }
    }

    function cancel() {
        st.pending = null;
        if (lab.run) lab.run.cancel();
    }

    // ---- identity anchor (Sana) ------------------------------------------------------

    async function captureAnchor() {
        if (!lab.loaded || lab.busy || !sana()) return;
        const prompt = el.anchorPrompt.value.trim();
        if (!prompt) { status.error('enter an anchor prompt first'); return; }
        ctx.persist();
        const steps = panel.get('steps');
        const opts = panel.opts();
        ctx.setBusy(true);
        status.busy('capturing identity anchor — one full render…');
        bar.set(0, 'capturing anchor…');
        try {
            const msg = await rpc.request({ type: 'anchor', prompt, opts });
            if (st.anchor.bitmap) { try { st.anchor.bitmap.close(); } catch (_) {} }
            st.anchor = { armed: true, steps, bitmap: msg.bitmap };
            refView.setImage(msg.bitmap);
            panel.set('steps', steps);
            panel.lock('steps', 'locked');
            el.clearAnchor.disabled = false;
            el.identity.classList.add('armed');
            el.refPane.hidden = false;
            refreshHint();
            bar.set(1, 'anchor captured');
            status.ok('identity anchor captured · ' + fmtMs(msg.ms || 0));
        } catch (e) {
            status.error(e);
            bar.idle('failed');
        } finally {
            ctx.setBusy(false);
            pump();
        }
    }

    /** Drop the anchor on the page side (a load, a family change, Clear). */
    function resetAnchor() {
        if (st.anchor.bitmap) { try { st.anchor.bitmap.close(); } catch (_) {} }
        st.anchor = { armed: false, steps: 0, bitmap: null };
        refView.clear();
        panel.lock('steps', false);
        el.clearAnchor.disabled = true;
        el.identity.classList.remove('armed');
        el.refPane.hidden = true;
        refreshHint();
    }

    async function clearAnchor() {
        if (lab.busy) return;
        resetAnchor();
        ctx.persist();
        try { await rpc.request({ type: 'clearAnchor' }); status.ok('identity anchor cleared'); }
        catch (e) { status.error(e); }
    }

    function refreshHint() {
        el.identityHint.textContent = st.anchor.armed
            ? 'strength = identity pull · push an expression axis and the face holds'
            : 'Capture a neutral portrait to hold its identity across edits.';
    }

    // ---- wiring --------------------------------------------------------------------

    const p = ctx.prefs.data;
    if (p.anchorPrompt) el.anchorPrompt.value = p.anchorPrompt;
    if (p.identityWeight != null) el.identityWeight.value = String(p.identityWeight);
    const paintWeight = () => { el.identityWeightVal.textContent = (+el.identityWeight.value).toFixed(1); };
    paintWeight();
    refreshHint();
    el.live.checked = st.live;
    el.identityWeight.addEventListener('input', () => {
        paintWeight(); ctx.persist();
        if (st.live && st.anchor.armed) schedule('preview');
    });
    el.identityWeight.addEventListener('change', () => { if (st.live && st.anchor.armed) schedule('full'); });
    el.anchorPrompt.addEventListener('change', ctx.persist);
    el.capture.addEventListener('click', captureAnchor);
    el.clearAnchor.addEventListener('click', clearAnchor);
    el.live.addEventListener('change', () => {
        st.live = el.live.checked;
        ctx.persist();
        if (st.live) schedule('full');          // catch up to the current sliders
    });

    return {
        el, refView, schedule, pump, cancel, captureAnchor, clearAnchor, resetAnchor,
        get live() { return st.live; },
        get pending() { return st.pending; },
        get armed() { return st.anchor.armed; },
        get anchorSteps() { return st.anchor.steps; },
        get renders() { return st.renders; },
        /** Axis slider hooks: preview while dragging, full on release (live mode only). */
        axisInput() { if (st.live && lab.loaded && lab.family !== 'sd') schedule('preview'); },
        axisCommit() { if (st.live && lab.loaded && lab.family !== 'sd') schedule('full'); },
        setEnabled(on) { el.capture.disabled = !on || !sana(); },
        prefs: () => ({ live: st.live, anchorPrompt: el.anchorPrompt.value, identityWeight: +el.identityWeight.value }),
    };
}
