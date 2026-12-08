// Embedding-Layer Control Surface UI.
//
// Zero authored genre/world menus. Drives model.embed_tokens directly via:
//   - Pad 1: PC1 (X) x PC2 (Y) of model.embed_tokens.weight
//   - Pad 2: PC5 (X) x PC4 (Y) of model.embed_tokens.weight
//   - Secondary PCs: PC3, PC6, PC7, PC8 faders + Drift radius + Random Point / Origin
//   - Pinned Anchors: pin any playing track (via embedCodecs/tagEmbeds) or text
//     (via embedTags) and blend continuously with RMS-matched linear weights
//   - Live Energy (VAE latent, ~1s on playing track) + optional Residual Trim drawer
//   - Voice (Instrumental / Mix / Wordless) + Score (Off / Full / Melody)
//   - Optional Natural Language drawer (Pin as Anchor OR Raw Text Override)

import { $, h, clear } from "/lib/kit/dom.js";
import { createXYPad } from "./xy_pad.js";
import { EMBED_AXES, DEFAULT_KNOBS, randomCoords, formatCoords } from "./embed_surface.js";
import { VOCALISE_STYLES } from "./vocalise.js";

const RANGE_PC = 2.5; // [-2.5, +2.5] along each unit embed_tokens PC

const TRIM_AXES = [
    { key: 'energy',      label: 'Energy',      seam: 'VAE live', step: 0.05 },
    { key: 'timbre',      label: 'Timbre',      seam: 'AR L24',   step: 0.05 },
    { key: 'density',     label: 'Density',     seam: 'AR L24',   step: 0.05 },
    { key: 'arrangement', label: 'Arrangement', seam: 'AR L21',   step: 0.05 },
    { key: 'texture',     label: 'Texture',     seam: 'NAR L21',  step: 0.05 },
    { key: 'electronic',  label: 'Electronic',  seam: 'AR L21',   step: 0.05 },
    { key: 'groove',      label: 'Groove',      seam: 'AR L21',   step: 0.05 },
    { key: 'percussion',  label: 'Percussion',  seam: 'NAR L9',   step: 0.15 },
    { key: 'valence',     label: 'Valence',     seam: 'AR L24',   step: 0.05 },
];

export function knobRanges() {
    const r = (typeof bro !== 'undefined' && bro.music && bro.music.knobRanges) || null;
    if (r && Object.keys(r).length) return r;
    return {
        energy: { min: -2, max: 1 }, texture: { min: -2, max: 2 }, percussion: { min: -6, max: 6 },
        arrangement: { min: -2, max: 1 }, density: { min: -1.5, max: 1 }, timbre: { min: -1.5, max: 1 },
        groove: { min: -1.5, max: 1 }, valence: { min: -1.5, max: 1 }, electronic: { min: -1.5, max: 1.5 },
    };
}

export function buildControlSurface(deps) {
    const ranges = knobRanges();
    const trimSliders = {}, trimVals = {};
    const pcSliders = {}, pcVals = {};
    let padA = null, padB = null;
    let retuneTimer = 0;

    function scheduleAutoRetune() {
        if (retuneTimer) clearTimeout(retuneTimer);
        retuneTimer = setTimeout(() => {
            retuneTimer = 0;
            deps.onSurfaceChanged();
        }, 220);
    }

    function setCoord(idx, val, immediate) {
        const st = deps.state();
        const v = Math.max(-RANGE_PC, Math.min(RANGE_PC, Math.round(val * 100) / 100));
        st.coords[idx] = v;
        if (pcSliders[idx]) {
            pcSliders[idx].value = String(v);
            pcVals[idx].textContent = (v >= 0 ? '+' : '') + v.toFixed(2);
        }
        updateCoordReadout();
        if (immediate) deps.onSurfaceChanged();
        else scheduleAutoRetune();
    }

    function updateCoordReadout() {
        const st = deps.state();
        const el = $('#coord-readout');
        if (el) el.textContent = formatCoords(st.coords);
    }

    function syncPads() {
        const c = deps.state().coords;
        if (padA) padA.set(c[0] / RANGE_PC, c[1] / RANGE_PC);
        if (padB) padB.set(c[4] / RANGE_PC, c[3] / RANGE_PC);
        for (const idx of [2, 5, 6, 7]) {
            if (pcSliders[idx]) {
                pcSliders[idx].value = String(c[idx] || 0);
                pcVals[idx].textContent = ((c[idx] || 0) >= 0 ? '+' : '') + Number(c[idx] || 0).toFixed(2);
            }
        }
        updateCoordReadout();
    }

    function renderPresets() {
        const sel = clear($('#preset-select'));
        const activeId = deps.state().id;
        for (const p of deps.store.all()) {
            sel.appendChild(h('option', { value: p.id, selected: p.id === activeId }, p.name));
        }
        sel.value = activeId;
        const del = $('#btn-preset-delete');
        if (del) del.hidden = !!deps.state().builtin;
    }

    function renderAnchors() {
        const st = deps.state();
        const host = clear($('#anchor-list'));
        const list = st.anchors || [];
        if (!list.length) {
            host.appendChild(h('div.empty-hint', null,
                'No pinned anchors — drag the pads to explore, then click "⊕ Pin Track" on anything you like (or pin text below) to morph between real model states.'));
            return;
        }
        let tot = 0;
        for (const a of list) tot += Math.max(0, a.weight || 0);
        for (const a of list) {
            const pct = tot > 0 ? Math.round(((a.weight || 0) / tot) * 100) : 0;
            const slider = h('input', {
                type: 'range', min: 0, max: 1, step: 0.05, value: a.weight,
                oninput: (e) => {
                    a.weight = parseFloat(e.target.value);
                    renderAnchorShares();
                    scheduleAutoRetune();
                },
            });
            const pctEl = h('span.mono.anchor-pct', { 'data-aid': a.id }, pct + '%');
            host.appendChild(h('div.anchor-row', null,
                h('div.anchor-head', null,
                    h('span.anchor-name', { title: a.source || a.label }, a.label),
                    h('span.seam-tag', null, a.kind || 'track'),
                    h('div.spacer'),
                    h('button.btn.xs.ghost', {
                        title: 'Solo this anchor at 100%',
                        onclick: () => {
                            for (const x of st.anchors) x.weight = x.id === a.id ? 1 : 0;
                            renderAnchors();
                            deps.onSurfaceChanged();
                        },
                    }, 'Solo'),
                    h('button.btn.xs.danger-ghost', {
                        title: 'Remove anchor',
                        onclick: () => {
                            st.anchors = st.anchors.filter((x) => x.id !== a.id);
                            renderAnchors();
                            deps.onSurfaceChanged();
                        },
                    }, '×')),
                h('div.anchor-slider-row', null, slider, pctEl)));
        }
    }

    function renderAnchorShares() {
        const list = deps.state().anchors || [];
        let tot = 0;
        for (const a of list) tot += Math.max(0, a.weight || 0);
        for (const a of list) {
            const el = document.querySelector(`.anchor-pct[data-aid="${a.id}"]`);
            if (el) el.textContent = (tot > 0 ? Math.round(((a.weight || 0) / tot) * 100) : 0) + '%';
        }
    }

    function buildSecondaryPcs() {
        const host = clear($('#secondary-pcs'));
        for (const idx of [2, 5, 6, 7]) {
            const meta = EMBED_AXES[idx];
            const inp = h('input#embed-pc-' + idx, {
                type: 'range', min: -RANGE_PC, max: RANGE_PC, step: 0.05, value: 0,
            });
            const valEl = h('span.mono.fader-val', null, '+0.00');
            inp.addEventListener('input', () => setCoord(idx, parseFloat(inp.value), false));
            inp.addEventListener('contextmenu', (e) => { e.preventDefault(); setCoord(idx, 0, true); });
            pcSliders[idx] = inp;
            pcVals[idx] = valEl;
            host.appendChild(h('div.fader-row', { title: meta.hint + ' (right-click resets)' },
                h('span.fader-lbl', null, meta.label),
                inp,
                valEl));
        }
    }

    function buildTrimAxes() {
        const host = clear($('#fine-axes-list'));
        for (const ax of TRIM_AXES) {
            const r = ranges[ax.key];
            if (!r) continue;
            const inp = h('input#knob-' + ax.key, {
                type: 'range', min: r.min, max: r.max, step: ax.step, value: 0,
            });
            const valEl = h('span.mono.fine-val', null, '0.00');
            inp.addEventListener('input', () => {
                const v = parseFloat(inp.value);
                deps.state().knobs[ax.key] = v;
                valEl.textContent = v.toFixed(2);
                if (ax.key === 'energy') {
                    const fe = $('#fader-energy'), ve = $('#val-energy');
                    if (fe) fe.value = String(v);
                    if (ve) ve.textContent = (v >= 0 ? '+' : '') + v.toFixed(2);
                }
                deps.onKnob(ax.key, v);
            });
            inp.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                inp.value = '0';
                inp.dispatchEvent(new Event('input'));
            });
            trimSliders[ax.key] = inp;
            trimVals[ax.key] = valEl;
            host.appendChild(h('div.fine-row', { title: ax.label + ' (' + ax.seam + ', right-click resets)' },
                h('span.fine-lbl', null, ax.label, h('em.seam-tag', null, ax.seam)),
                inp,
                valEl));
        }
    }

    function syncFromState() {
        const st = deps.state();
        renderPresets();
        syncPads();
        renderAnchors();

        const dr = $('#fader-drift'), drVal = $('#val-drift');
        if (dr) dr.value = String(st.drift != null ? st.drift : 0.45);
        if (drVal) drVal.textContent = Number(st.drift || 0).toFixed(2);

        const en = (st.knobs && st.knobs.energy) || 0;
        const fe = $('#fader-energy'), ve = $('#val-energy');
        if (fe) fe.value = String(en);
        if (ve) ve.textContent = (en >= 0 ? '+' : '') + Number(en).toFixed(2);

        for (const k in trimSliders) {
            const v = (st.knobs && st.knobs[k]) || 0;
            trimSliders[k].value = String(v);
            trimVals[k].textContent = Number(v).toFixed(2);
        }

        for (const b of document.querySelectorAll('#vocal-mode button')) {
            b.classList.toggle('on', b.dataset.v === st.vocalMode);
        }
        const vs = $('#vocalise-style');
        if (vs) {
            vs.value = st.vocaliseStyle || 'auto';
            vs.disabled = st.vocalMode === 'instrumental';
        }
        $('#cot-mode').value = st.cot || 'off';
        $('#nl-prompt').value = st.promptText || '';
        $('#nl-override-on').checked = st.promptMode === 'override';
    }

    function addAnchor(anchor) {
        const st = deps.state();
        if (!st.anchors) st.anchors = [];
        st.anchors.push(Object.assign({ id: 'a-' + Date.now() + '-' + Math.floor(Math.random() * 999), weight: 0.7 }, anchor));
        while (st.anchors.length > 6) st.anchors.shift();
        renderAnchors();
        deps.onSurfaceChanged();
    }

    function bind() {
        padA = createXYPad($('#pad-embed-a'), {
            north: 'PC2 +',
            south: 'PC2 −',
            west: 'PC1 −',
            east: 'PC1 +',
            accent: '#e6a23c',
            accentRgb: '230, 162, 60',
            onChange: (x, y) => {
                const st = deps.state();
                st.coords[0] = Math.round(x * RANGE_PC * 100) / 100;
                st.coords[1] = Math.round(y * RANGE_PC * 100) / 100;
                updateCoordReadout();
            },
            onCommit: () => deps.onSurfaceChanged(),
        });

        padB = createXYPad($('#pad-embed-b'), {
            north: 'PC4 +',
            south: 'PC4 −',
            west: 'PC5 −',
            east: 'PC5 +',
            accent: '#4fd1a5',
            accentRgb: '79, 209, 165',
            onChange: (x, y) => {
                const st = deps.state();
                st.coords[4] = Math.round(x * RANGE_PC * 100) / 100;
                st.coords[3] = Math.round(y * RANGE_PC * 100) / 100;
                updateCoordReadout();
            },
            onCommit: () => deps.onSurfaceChanged(),
        });

        buildSecondaryPcs();
        buildTrimAxes();

        // Drift radius
        const dr = $('#fader-drift');
        dr.addEventListener('input', () => {
            const v = parseFloat(dr.value);
            deps.state().drift = v;
            $('#val-drift').textContent = v.toFixed(2);
            scheduleAutoRetune();
        });
        dr.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            deps.state().drift = 0.45;
            syncFromState();
            deps.onSurfaceChanged();
        });

        // Live Energy fader (VAE latent, ~1s live!)
        const rEn = ranges.energy || { min: -2, max: 1 };
        const fe = $('#fader-energy');
        fe.min = String(rEn.min);
        fe.max = String(rEn.max);
        fe.addEventListener('input', () => {
            const v = parseFloat(fe.value);
            deps.state().knobs.energy = v;
            $('#val-energy').textContent = (v >= 0 ? '+' : '') + v.toFixed(2);
            if (trimSliders.energy) { trimSliders.energy.value = String(v); trimVals.energy.textContent = v.toFixed(2); }
            deps.onKnob('energy', v);
        });
        fe.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            fe.value = '0';
            fe.dispatchEvent(new Event('input'));
        });

        // Random Point & Origin
        $('#btn-random-point').addEventListener('click', () => {
            deps.state().coords = randomCoords(Math.random, 2.1);
            syncPads();
            deps.onSurfaceChanged();
            deps.status.ok('Jumped to new embedding point');
        });
        $('#btn-pads-reset').addEventListener('click', () => {
            deps.state().coords = [0, 0, 0, 0, 0, 0, 0, 0];
            syncPads();
            deps.onSurfaceChanged();
        });

        // Expandable PC3/6/7/8 & Residual Trim drawers
        $('#btn-more-pcs').addEventListener('click', () => {
            const box = $('#secondary-pcs-box');
            box.hidden = !box.hidden;
            $('#btn-more-pcs').classList.toggle('on', !box.hidden);
        });
        $('#btn-trim-toggle').addEventListener('click', () => {
            const box = $('#fine-axes-box');
            box.hidden = !box.hidden;
            $('#btn-trim-toggle').classList.toggle('on', !box.hidden);
        });

        // Voice & Score
        const vs = clear($('#vocalise-style'));
        for (const name of VOCALISE_STYLES) {
            vs.appendChild(h('option', { value: name }, name === 'auto' ? 'auto palette' : name));
        }
        vs.addEventListener('change', () => { deps.state().vocaliseStyle = vs.value; deps.onSurfaceChanged(); });
        for (const b of document.querySelectorAll('#vocal-mode button')) {
            b.addEventListener('click', () => {
                deps.state().vocalMode = b.dataset.v;
                syncFromState();
                deps.onSurfaceChanged();
            });
        }
        $('#cot-mode').addEventListener('change', (e) => { deps.state().cot = e.target.value; deps.onSurfaceChanged(); });

        // Natural Language (optional: Pin as Anchor OR Raw Override)
        $('#btn-nl-toggle').addEventListener('click', () => {
            const box = $('#nl-drawer');
            box.hidden = !box.hidden;
            $('#btn-nl-toggle').classList.toggle('on', !box.hidden);
        });
        $('#nl-prompt').addEventListener('input', (e) => {
            deps.state().promptText = e.target.value;
            if (deps.state().promptMode === 'override') scheduleAutoRetune();
        });
        $('#nl-override-on').addEventListener('change', (e) => {
            deps.state().promptMode = e.target.checked ? 'override' : 'off';
            deps.onSurfaceChanged();
        });
        $('#btn-nl-pin').addEventListener('click', () => {
            const text = $('#nl-prompt').value.trim();
            if (!text) { deps.status.warn('Type any description to project into embed_tokens'); return; }
            deps.onPinTextAnchor(text);
        });

        // Presets
        $('#preset-select').addEventListener('change', (e) => deps.onSelectPreset(e.target.value));
        $('#btn-preset-save').addEventListener('click', () => {
            const box = $('#preset-save-row');
            box.hidden = !box.hidden;
            if (!box.hidden) $('#preset-save-name').focus();
        });
        $('#btn-preset-confirm').addEventListener('click', () => {
            const inp = $('#preset-save-name');
            const name = (inp.value || '').trim() || ('Surface ' + new Date().toLocaleTimeString());
            const cur = deps.state();
            cur.name = name;
            const saved = deps.store.saveCustom(cur);
            inp.value = '';
            $('#preset-save-row').hidden = true;
            deps.onSelectPreset(saved.id);
            deps.status.ok('Saved surface "' + saved.name + '"');
        });
        $('#btn-preset-delete').addEventListener('click', () => {
            const cur = deps.state();
            if (cur.builtin) return;
            deps.store.deleteCustom(cur.id);
            deps.onSelectPreset(deps.store.activeId());
            deps.status.ok('Deleted saved surface');
        });
        $('#btn-retune-now').addEventListener('click', () => deps.onSurfaceChanged());

        syncFromState();
    }

    return {
        bind,
        syncFromState,
        addAnchor,
        renderAnchors,
        redrawPads() {
            if (padA) padA.redraw();
            if (padB) padB.redraw();
        },
    };
}
