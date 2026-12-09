// heal.js — what is wrong with the view on screen, and what would fix it.
//
// findings(manifest, data, spec) joins three checks:
//   look      bro.eye.audit over the view (truncated text, contrast, overlap)
//   faithful  the manifest against the data: rows / categories left out
//             without saying so, an axis that cuts off data, values rounded
//             together, marks crushed into a sliver, points piled on points
//   pins      a fix that would change what the person chose is not offered
//             as automatic: the finding says which choice blocks it
// Each finding: { id, kind, severity, check, message, fix?, blockedBy? }
// where fix is a patch to the spec. heal() applies fixes and re-renders
// until none apply, and returns every step it took.

export function autoSpec(prof) {
    const by = (kinds) => prof.fields.filter((f) => kinds.includes(f.kind)).sort((a, b) => a.nulls - b.nulls);
    const nums = by(['number']), cats = by(['category']), times = by(['time']);
    if (times.length && nums.length) return { view: 'line', x: times[0].name, y: nums[0].name, agg: 'sum' };
    if (cats.length && nums.length) return { view: 'bar', x: cats[0].name, y: nums[0].name, agg: 'sum' };
    if (nums.length >= 2) return { view: 'scatter', x: nums[0].name, y: nums[1].name };
    if (cats.length) return { view: 'bar', x: cats[0].name, agg: 'count' };
    return { view: 'table' };
}

function lookFindings(manifest, root) {
    if (!bro.eye || typeof bro.eye.audit !== 'function') return [];
    const rep = bro.eye.audit({ selector: root, frame: false, hitTargets: false, offscreen: false });
    const out = [];
    for (const is of rep.issues || []) {
        const f = { kind: is.kind, severity: is.severity, check: 'look', message: is.message, rect: is.rect };
        if (is.kind === 'text-truncated' && manifest.view === 'table' && is.rect) {
            const cx = is.rect.x + is.rect.width / 2;
            const col = (manifest.columns || []).find((c) => cx >= c.left && cx <= c.right);
            if (col) {
                f.field = col.field;
                f.message = `${col.field}: text is cut off (${is.message})`;
                f.fix = { wrap: [col.field] };
            }
        }
        out.push(f);
    }
    return mergeByField(out);
}

// One truncation finding per column, not one per cell.
function mergeByField(list) {
    const seen = new Map(), out = [];
    for (const f of list) {
        const key = f.kind + ':' + (f.field || f.message);
        if (seen.has(key)) { seen.get(key).count++; continue; }
        f.count = 1;
        seen.set(key, f);
        out.push(f);
    }
    return out;
}

function faithfulFindings(m, data, spec) {
    const out = [];
    const add = (kind, severity, message, fix) => out.push({ kind, severity, check: 'faithful', message, fix });
    if (m.empty) add('nothing-drawn', 'error', `no rows have both ${spec.x} and ${spec.y}`, { view: 'table' });
    if (m.view === 'table') {
        if (m.rowsShown < m.rowsTotal && !m.notice) add('rows-hidden', 'error', `${m.rowsTotal - m.rowsShown} rows are not shown and the page does not say so`);
        for (const [field, p] of Object.entries(m.precision || {})) {
            if (p.shown < p.raw && p.decimals < 6) {
                add('rounded-together', 'error',
                    `${field}: ${p.raw} distinct values show as ${p.shown}: ${p.decimals} decimals round some together`,
                    { decimals: Object.assign({}, spec.decimals || {}, { [field]: p.decimals + 1 }) });
            }
        }
        return out;
    }
    if (m.clipped > 0) {
        add('axis-cuts-data', 'error',
            `${m.clipped} of ${m.marks} values fall outside the axis ${fmt(m.yDomain)}` + (m.scale === 'log' ? ' (or are ≤ 0 on a log scale)' : ''),
            m.scale === 'log' && !m.allPositive ? { scale: 'linear' } : { yDomain: 'zero' });
    }
    if (m.categoriesShown != null && m.categoriesShown < m.categoriesTotal && !m.otherBucket) {
        add('categories-dropped', 'warning',
            `${m.categoriesTotal - m.categoriesShown} of ${m.categoriesTotal} ${spec.x} values are left out of the picture`,
            { other: true });
    }
    if (m.labelCollisions > 0 && m.categoriesShown != null) {
        const fix = !spec.labelAngle ? { labelAngle: 45 }
            : spec.labelAngle < 90 ? { labelAngle: 90 }
            : { topN: Math.max(5, Math.floor(m.categoriesShown / 2)), other: true };
        add('labels-collide', 'error', `${m.labelCollisions} category labels overlap their neighbours`, fix);
    }
    if (m.invisible && m.invisible.length) {
        const names = m.invisible.slice(0, 4).join(', ') + (m.invisible.length > 4 ? ` and ${m.invisible.length - 4} more` : '');
        add('marks-invisible', 'error',
            `${m.invisible.length} bar${m.invisible.length > 1 ? 's are' : ' is'} under 1.5 px tall and look${m.invisible.length > 1 ? '' : 's'} empty: ${names}`,
            m.allPositive && m.scale !== 'log' ? { scale: 'log' } : null);
    }
    if (m.squashed < 0.04 && m.marks >= 4 && m.scale !== 'log') {
        add('marks-squashed', 'warning',
            `three quarters of the marks use under ${(m.squashed * 100).toFixed(1)}% of the plot's height: a few large values set the scale`,
            m.allPositive ? { scale: 'log' } : null);
    }
    if (m.overplot > 0.3) {
        add('points-pile-up', 'warning', `${Math.round(m.overplot * 100)}% of points land on another point`,
            (spec.opacity == null || spec.opacity > 0.25) ? { opacity: 0.2, pointSize: 1.5 } : null);
    }
    return out;
}

function fmt(d) { return '[' + d.map((v) => +Number(v).toPrecision(4)).join(', ') + ']'; }

/** The keys a fix patch would change. */
function keysOf(fix) { return fix ? Object.keys(fix) : []; }

export function findings(manifest, data, spec, pins, root) {
    const list = faithfulFindings(manifest, data, spec).concat(lookFindings(manifest, root));
    list.forEach((f, i) => {
        f.id = i + 1;
        if (!f.fix) return;
        const pinned = keysOf(f.fix).filter((k) => pins.has(k));
        if (pinned.length) {
            f.blockedBy = pinned.map((k) => 'pin:' + k);
        }
    });
    return list;
}

/** Merge a fix into a spec: arrays of fields union, objects merge, the rest replace. */
export function applyFix(spec, fix) {
    const out = Object.assign({}, spec);
    for (const [k, v] of Object.entries(fix)) {
        if (Array.isArray(v) && Array.isArray(out[k]) && k === 'wrap') out[k] = Array.from(new Set(out[k].concat(v)));
        else out[k] = v;
    }
    return out;
}

/**
 * Render, check, apply every unblocked fix, repeat. `render(spec)` returns a
 * manifest; `check(manifest, spec)` the findings. Stops when no fix applies
 * or after maxSteps. Returns { spec, steps: [{ applied: [finding], left }], findings }.
 */
export function heal(spec, render, check, maxSteps) {
    const steps = [];
    let cur = spec;
    let list = check(render(cur), cur);
    for (let i = 0; i < (maxSteps || 6); i++) {
        const fixable = list.filter((f) => f.fix && !f.blockedBy);
        if (!fixable.length) break;
        const before = JSON.stringify(cur);
        for (const f of fixable) cur = applyFix(cur, f.fix);
        if (JSON.stringify(cur) === before) break;
        list = check(render(cur), cur);
        steps.push({ applied: fixable.map((f) => ({ kind: f.kind, fix: f.fix })), left: list.length });
    }
    return { spec: cur, steps, findings: list };
}
