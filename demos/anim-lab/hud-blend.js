// hud-blend.js — the direction pad with the mix it makes, and the moves laid
// over parts of the body. The mix bars read the ENGINE (blendState).

import { $, h, clear } from "/lib/kit/dom.js";
import { player } from "/app/lab.js";
import { state, LAYER_ROWS, onSync, setDirection, setLayerEnabled, setLayerWeight, setLayerMask, setLayerClip } from "/app/actions.js";
import { MOVES, PARTS, moveName } from "/app/names.js";

export function bindSteer() {
    // Pointer events with capture, so the drag survives leaving the pad.
    const pad = $('#pad');
    let dragging = false;
    const dragTo = (ev) => {
        const r = pad.getBoundingClientRect();
        const x = ((ev.clientX - r.left) / r.width) * 2 - 1, y = 1 - ((ev.clientY - r.top) / r.height) * 2;   // screen y grows down
        const far = Math.max(1, Math.hypot(x, y));
        setDirection(x / far, y / far);
    };
    pad.addEventListener('pointerdown', (ev) => {
        pad.setPointerCapture(ev.pointerId);
        dragging = true;
        dragTo(ev);
        ev.preventDefault();
    });
    pad.addEventListener('pointermove', (ev) => { if (dragging) dragTo(ev); });
    pad.addEventListener('pointerup', (ev) => { dragging = false; pad.releasePointerCapture(ev.pointerId); });
    const place = () => {
        $('#padDot').style.left = `${(state.dirX + 1) * 50}%`;
        $('#padDot').style.top = `${(1 - state.dirY) * 50}%`;
    };
    onSync((what) => { if (what === 'axis') place(); });
    place();
}

/** What the pose is mixed from. Rows are rebuilt only when the SET of moves changes. */
export function renderMix() {
    const host = $('#baseMix');
    const rows = (player.blendState().clips || []).filter((c) => c.weight > 0.005);
    const key = rows.map((c) => c.name).join('|');
    if (host.dataset.key !== key) {
        clear(host);
        host.dataset.key = key;
        host.append(...rows.map((c) => h('div.mix', null, h('span', null, moveName(c.name)), h('div.mixTrack', null, h('div.mixFill')))));
    }
    rows.forEach((c, i) => { host.children[i].querySelector('.mixFill').style.width = `${Math.round(c.weight * 100)}%`; });
}

export function bindLayers() {
    const options = (list, sel) => list.map(([value, label]) => h('option', { value, selected: value === sel }, label));
    const syncers = LAYER_ROWS.map((row) => {
        const on = h('input', { type: 'checkbox', onchange: () => setLayerEnabled(row.slot, on.checked) });
        const clip = h('select', { title: 'The move', onchange: () => setLayerClip(row.slot, clip.value) }, options(MOVES, row.clip));
        const part = h('select', { title: 'With', onchange: () => setLayerMask(row.slot, part.value) }, options(PARTS, row.mask));
        const much = h('input', { type: 'range', min: '0', max: '1', step: '0.01', value: String(row.weight), title: 'How much',
            oninput: () => setLayerWeight(row.slot, parseFloat(much.value)) });
        const el = h('div.layer', { dataset: { slot: String(row.slot) } }, on, clip, part, much);
        $('#layerRows').append(el);
        return () => {
            on.checked = row.enabled;
            clip.value = row.clip;
            part.value = row.mask;
            much.value = String(row.weight);
            el.classList.toggle('on', row.enabled);
        };
    });
    onSync((what) => { if (what === 'layers') for (const s of syncers) s(); });
}
