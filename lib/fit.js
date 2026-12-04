// fit.js — fitting a kernel's @knobs to data with Adam, through the knob
// gradients brokernel compiles (mod.knobGradGrid). The module is compiled
// with { runtimeKnobs: true } and has a grid function `loss(g: grid<1>,
// ...data) -> f32` giving one cell's loss; the fitter averages its gradient
// over the cells, on the GPU when the data are KernelBuffers.
//
//   const mod = bro.kernel.compile(src, { file: 'rule.bk', runtimeKnobs: true });
//   const fit = knobFitter(mod, 'cell_loss', {
//       PUSH: { value: 1, log: true },           // fitted as log(value): positive, scale-free
//       HIGH: { value: 0.5, min: 0, max: 1 },
//       W:    { value: 0.3, fixed: true },        // set by the caller (an annealed width)
//   });
//   for (let i = 0; i < 300; i++) fit.step(N, xsBuf, ysBuf);
//   fit.values;                                  // { PUSH, HIGH, W }
//
// Rules written with std::fuzzy have gradients through their thresholds;
// at width 0 they are the hard program, so a rule fitted soft is shipped hard
// by setting its widths to 0.

/**
 * @param {object} mod a KernelModule compiled with runtimeKnobs
 * @param {string} lossFn the grid function giving a cell's loss
 * @param {Object<string, {value: number, log?: boolean, min?: number, max?: number, lr?: number, fixed?: boolean}>} spec
 * @param {{lr?: number, beta1?: number, beta2?: number}} [opts]
 */
export function knobFitter(mod, lossFn, spec, opts = {}) {
    const names = Object.keys(spec);
    const free = names.filter((n) => !spec[n].fixed);
    // Every knob is the gradient kernel's (a fixed one's gradient is not
    // used), so each can be set on it.
    const grad = mod.knobGradGrid(lossFn, names, 1);
    const lr = opts.lr ?? 0.03, b1 = opts.beta1 ?? 0.9, b2 = opts.beta2 ?? 0.999;
    const values = {};
    for (const n of names) values[n] = spec[n].value;
    const m = new Float64Array(free.length), v = new Float64Array(free.length);
    const out = new Float32Array(names.length);
    let outBuf = null, t = 0;

    const apply = () => grad.setKnobs(values);

    return {
        values,
        names,
        free,
        /** The gradient of the mean cell loss over `n` cells, per free knob (in its own units). */
        gradient(n, ...data) {
            apply();
            const gpu = data.some((d) => d && typeof d.read === 'function' && !ArrayBuffer.isView(d));
            if (gpu) {
                if (!outBuf) outBuf = bro.kernel.createBuffer(4 * names.length);
                outBuf.write(new Float32Array(names.length));
                grad.dispatch(n, ...data, outBuf);
                outBuf.read(out);
            } else {
                out.fill(0);
                grad.run(n, ...data, out);
            }
            const g = {};
            free.forEach((k) => { g[k] = out[names.indexOf(k)] / n; });
            return g;
        },
        /** One Adam step over `n` cells of data; returns the gradient it took. */
        step(n, ...data) {
            const g = this.gradient(n, ...data);
            t++;
            const c1 = 1 - Math.pow(b1, t), c2 = 1 - Math.pow(b2, t);
            free.forEach((k, i) => {
                const s = spec[k];
                // A log knob moves in log(value): d/du = d/dvalue * value.
                let gi = g[k] * (s.log ? values[k] : 1);
                if (!Number.isFinite(gi)) gi = 0;
                m[i] = b1 * m[i] + (1 - b1) * gi;
                v[i] = b2 * v[i] + (1 - b2) * gi * gi;
                const d = (s.lr ?? lr) * (m[i] / c1) / (Math.sqrt(v[i] / c2) + 1e-8);
                let x = s.log ? values[k] * Math.exp(-d) : values[k] - d;
                if (s.min !== undefined) x = Math.max(s.min, x);
                if (s.max !== undefined) x = Math.min(s.max, x);
                values[k] = x;
            });
            return g;
        },
        /** Sets knob values (fixed ones such as an annealed width, or a restart). */
        set(vals) { Object.assign(values, vals); },
        /** Clears Adam's moments (after a restart). */
        reset() { m.fill(0); v.fill(0); t = 0; },
    };
}

/**
 * Scouting: a fit from several starts, each given `scoutSteps`, the best
 * then going on `steps` more with its optimiser's state. Gradients settle
 * into whatever structure they start nearest; a generator with several
 * (stones or ridges, terraces or gullies) is given a start leaning on each.
 *
 * makeFit(start) → a fitter (knobFitter's). The caller loops: measure
 * s.fit.values, then s.advance(loss): 'step' (step s.fit), 'switch' (s.fit is
 * another fitter now: measure again before stepping) or 'done'. s.scouts:
 * name → the best loss each start reached; s.from: the start going on, once
 * chosen; s.total: every step, scouts' and the rest.
 *
 * A structure that wins in the end can trail early (craters take longer to
 * settle than warped noise), so the best `finalists` scouts each go on
 * `finalSteps` more (a third of `steps` by default) before one is chosen;
 * s.finals: name → the best loss each finalist reached.
 *
 * @param {Object<string, object>} starts name → knob values
 */
export function scouting(starts, makeFit, { scoutSteps = 60, steps = 300, finalists = 2, finalSteps = Math.round(steps / 3) } = {}) {
    const entries = Object.entries(starts);
    const nFinal = entries.length > 1 ? Math.min(finalists, entries.length) : 0;
    let queue = entries.map(([name, s]) => ({ name, fit: makeFit(s), best: Infinity, left: scoutSteps }));
    const fits = Object.fromEntries(queue.map((q) => [q.name, q.fit]));
    let round = 'scout', left = nFinal ? steps - finalSteps : steps;
    const s = {
        fit: queue[0].fit, scouts: {}, finals: {}, from: null, total: queue.length * scoutSteps + nFinal * finalSteps + left,
        advance(loss) {
            if (queue.length) {
                const q = queue[0];
                q.best = Math.min(q.best, loss);
                if (--q.left > 0) return 'step';
                (round === 'scout' ? s.scouts : s.finals)[q.name] = q.best;
                queue.shift();
                if (!queue.length && round === 'scout' && nFinal) {
                    round = 'final';
                    queue = Object.entries(s.scouts).sort((a, b) => a[1] - b[1]).slice(0, nFinal)
                        .map(([name, best]) => ({ name, fit: fits[name], best, left: finalSteps }));
                }
                if (queue.length) {
                    s.fit = queue[0].fit;
                } else {
                    s.from = Object.entries(nFinal ? s.finals : s.scouts).sort((a, b) => a[1] - b[1])[0][0];
                    s.fit = fits[s.from];
                }
                return 'switch';
            }
            return left-- > 0 ? 'step' : 'done';
        },
    };
    return s;
}

/** Geometric anneal from `from` to `to` over `steps`: the value at `step`. */
export function anneal(from, to, step, steps) {
    const f = Math.min(1, Math.max(0, step / Math.max(1, steps)));
    return from * Math.pow(to / from, f);
}
