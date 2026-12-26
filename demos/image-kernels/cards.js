// cards.js — the effects at the side: a tick for each, and its settings once
// it is ticked. Controls write straight into the stage's cfg.

import { h } from "/lib/kit/dom.js";
import { params } from "/lib/kit/params.js";
import { FILTERS, SOURCES } from "/app/kernels.js";

const whole = (v) => v.toFixed(0);
const EFFECTS = {
    mix: { title: 'Mix in a pattern', rows: {
        src2: { label: 'Pattern', options: SOURCES },
        op: { label: 'How', options: { lerp: 'Blend', min: 'Darker of both', max: 'Lighter of both', add: 'Add', sub: 'Take away', mul: 'Multiply' } },
        t: { label: 'Amount', min: 0, max: 1, step: 0.02, fmt: (v) => Math.round(v * 100) + '%', only: (c) => c.op === 'lerp' },
    } },
    folds: { title: 'Bands', rows: { times: { label: 'Doubled', min: 1, max: 5, step: 1, fmt: (v) => v.toFixed(0) + '×' } } },
    filter: { title: 'Filter', rows: {
        kernel: { label: 'Kind', options: FILTERS },
        times: { label: 'Strength', min: 1, max: 40, step: 1, fmt: whole, only: (c) => c.kernel === 'blur' },
    } },
    blocks: { title: 'Blocks', rows: {
        size: { label: 'Size', min: 2, max: 64, step: 1, fmt: whole },
        smooth: { label: 'Soft', type: 'bool' },
    } },
    even: { title: 'Even out light and dark', rows: {} },
};

/** Build the cards into `host`; onChange after any of them changes. */
export function buildCards(host, stages, onChange) {
    for (const s of stages) {
        const { title, rows } = EFFECTS[s.id];
        const box = h('div.body'), tick = h('input', { type: 'checkbox', checked: s.on });
        const built = params(box, s.cfg, rows, { onChange: () => { show(); onChange(); } });
        const show = () => {
            box.hidden = !s.on || !Object.keys(rows).length;
            for (const k in rows) if (rows[k].only) built.rows[k].hidden = !rows[k].only(s.cfg);
        };
        for (const k in rows) built.rows[k].dataset.k = k;
        tick.addEventListener('change', () => { s.on = tick.checked; show(); onChange(); });
        host.append(h('div.k-panel.effect', { dataset: { id: s.id } }, h('label.k-field', null, tick, ' ' + title), box));
        show();
    }
}
