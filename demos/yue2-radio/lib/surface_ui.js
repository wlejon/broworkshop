// Hero Genre Embedding Atlas & Live Control Surface UI.
//
// Wires the giant interactive cartographic Genre Atlas canvas, plane switcher
// (Atlas 1·2 / Atlas 3·4 / Raw Embed), genre search/jump, Pinned Anchors on
// the map, Live Energy (~1s VAE), Depth (PC3..8), Residual Fine Trim (9 axes),
// Voice/Score controls, and optional Natural Language projection.

import { $, h, clear } from "/lib/kit/dom.js";
import { createAtlasMap } from "./atlas_map.js";
import { FAMILY_COLORS, formatAtlasMix, projectEmbedToAtlas } from "./genre_atlas.js";
import { EMBED_AXES, randomCoords, formatCoords } from "./embed_surface.js";
import { VOCALISE_STYLES } from "./vocalise.js";

const RANGE_PC = 2.5;
const LIVE_DEBOUNCE_MS = 180;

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
    let map = null;
    let liveTimer = 0;

    function activePlaneAxes() {
        const p = deps.state().mapPlane || 'atlas12';
        return p === 'atlas34' ? [2, 3] : [0, 1];
    }

    function scheduleLive(immediate) {
        if (liveTimer) { clearTimeout(liveTimer); liveTimer = 0; }
        if (immediate) {
            deps.onSurfaceChanged({ userAction: true });
            return;
        }
        liveTimer = setTimeout(() => {
            liveTimer = 0;
            deps.onSurfaceChanged({ userAction: true });
        }, LIVE_DEBOUNCE_MS);
    }

    function updateMixReadout() {
        const st = deps.state();
        const atlas = deps.getAtlas();
        const el = $('#atlas-mix-readout');
        if (!el) return;
        const plane = activePlaneAxes();
        const base = st.mapPlane === 'raw'
            ? ('Raw Embed · ' + formatCoords(st.coords))
            : formatAtlasMix(atlas, st.coords, st.snappedGenre, plane);
        const activeAnc = (st.anchors || []).filter((a) => (a.weight || 0) > 0.01);
        el.textContent = activeAnc.length
            ? `${base}  +  ◆ ${activeAnc.map((a) => a.label).join(' · ')}`
            : base;
    }

    function setCoord(idx, val, immediate) {
        const st = deps.state();
        const v = Math.max(-RANGE_PC, Math.min(RANGE_PC, Math.round(val * 100) / 100));
        st.coords[idx] = v;
        st.snappedGenre = null;
        if (pcSliders[idx]) {
            pcSliders[idx].value = String(v);
            pcVals[idx].textContent = (v >= 0 ? '+' : '') + v.toFixed(2);
        }
        if (map) map.setTarget(st.coords, null);
        updateMixReadout();
        scheduleLive(immediate);
    }

    function syncMapFromState() {
        const st = deps.state();
        if (map) {
            map.setPlane(activePlaneAxes());
            map.setTarget(st.coords, st.snappedGenre);
            map.setAnchors(st.anchors || []);
        }
        for (const idx of [2, 3, 4, 5, 6, 7]) {
            if (pcSliders[idx]) {
                pcSliders[idx].value = String(st.coords[idx] || 0);
                pcVals[idx].textContent = ((st.coords[idx] || 0) >= 0 ? '+' : '') + Number(st.coords[idx] || 0).toFixed(2);
            }
        }
        for (const b of document.querySelectorAll('#plane-pills button')) {
            b.classList.toggle('on', b.dataset.plane === (st.mapPlane || 'atlas12'));
        }
        updateMixReadout();
    }

    function renderLegend() {
        const host = clear($('#atlas-legend'));
        if (!host) return;
        for (const key of Object.keys(FAMILY_COLORS)) {
            const f = FAMILY_COLORS[key];
            host.appendChild(h('span.legend-item', null,
                h('span.legend-swatch', { style: 'background:' + f.hex }),
                f.label.split(' / ')[0]));
        }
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
                'Shift+click any genre dot, or click "⊕ Pin Sound" while listening to place a ◆ beacon on the map and morph with it.'));
            if (map) map.setAnchors([]);
            updateMixReadout();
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
                    st.soloAnchor = false;
                    renderAnchorShares();
                    if (map) map.setAnchors(st.anchors);
                    scheduleLive(false);
                },
            });
            const pctEl = h('span.mono.anchor-pct', { 'data-aid': a.id }, pct + '%');
            host.appendChild(h('div.anchor-row', null,
                h('div.anchor-head', null,
                    h('span.anchor-name', { title: a.source || a.label }, '◆ ' + a.label),
                    h('span.seam-tag', null, a.kind || 'sound'),
                    h('div.spacer'),
                    h('button.btn.xs.ghost', {
                        title: 'Solo this anchor at 100%',
                        onclick: () => {
                            for (const x of st.anchors) x.weight = x.id === a.id ? 1 : 0;
                            st.soloAnchor = true;
                            renderAnchors();
                            scheduleLive(true);
                        },
                    }, 'Solo'),
                    h('button.btn.xs.danger-ghost', {
                        title: 'Remove anchor',
                        onclick: () => {
                            st.anchors = st.anchors.filter((x) => x.id !== a.id);
                            st.soloAnchor = false;
                            renderAnchors();
                            scheduleLive(true);
                        },
                    }, '×')),
                h('div.anchor-slider-row', null, slider, pctEl)));
        }
        if (map) map.setAnchors(list);
        updateMixReadout();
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
        for (const idx of [2, 3, 4, 5, 6, 7]) {
            const meta = EMBED_AXES[idx] || { label: 'PC' + (idx + 1), hint: '' };
            const inp = h('input#embed-pc-' + idx, {
                type: 'range', min: -RANGE_PC, max: RANGE_PC, step: 0.05, value: 0,
            });
            const valEl = h('span.mono.fader-val', null, '+0.00');
            inp.addEventListener('input', () => setCoord(idx, parseFloat(inp.value), false));
            inp.addEventListener('contextmenu', (e) => { e.preventDefault(); setCoord(idx, 0, true); });
            pcSliders[idx] = inp;
            pcVals[idx] = valEl;
            host.appendChild(h('div.fader-row', { title: `Map PC${idx + 1} depth axis (right-click resets)` },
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
        syncMapFromState();
        renderAnchors();

        const liveBtn = $('#btn-live-auto');
        if (liveBtn) liveBtn.classList.toggle('on', st.liveAuto !== false);

        const dr = $('#fader-drift'), drVal = $('#val-drift');
        if (dr) dr.value = String(st.drift != null ? st.drift : 0.35);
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
        const atlas = deps.getAtlas();
        if (!st.anchors) st.anchors = [];
        const coords = anchor.coords
            ? Array.from(anchor.coords)
            : (anchor.embed && atlas ? Array.from(projectEmbedToAtlas(atlas, anchor.embed)) : st.coords.slice());
        st.anchors.push(Object.assign({
            id: 'a-' + Date.now() + '-' + Math.floor(Math.random() * 999),
            weight: 0.75,
            coords,
        }, anchor, { coords }));
        st.soloAnchor = false;
        while (st.anchors.length > 6) st.anchors.shift();
        renderAnchors();
        scheduleLive(true);
    }

    function refreshAtlas(nextAtlas) {
        const st = deps.state();
        if (st.anchors && st.anchors.length) {
            for (const a of st.anchors) {
                if (a.embed) a.coords = Array.from(projectEmbedToAtlas(nextAtlas, a.embed));
            }
        }
        if (st.snappedGenre) {
            const pt = nextAtlas.points.find((p) => p.name === st.snappedGenre);
            if (pt) st.coords = Array.from(pt.coords);
        }
        if (map) {
            map.setAtlas(nextAtlas);
            map.setTarget(st.coords, st.snappedGenre);
            map.setAnchors(st.anchors || []);
        }
        updateMixReadout();
    }

    function bind() {
        renderLegend();

        map = createAtlasMap($('#atlas-canvas'), {
            onChange: ({ coords, snappedGenre }) => {
                const st = deps.state();
                st.coords = coords.slice(0, 8);
                st.snappedGenre = snappedGenre || null;
                st.soloAnchor = false;
                updateMixReadout();
            },
            onCommit: ({ coords, snappedGenre }) => {
                const st = deps.state();
                st.coords = coords.slice(0, 8);
                st.snappedGenre = snappedGenre || null;
                st.soloAnchor = false;
                syncMapFromState();
                scheduleLive(false);
            },
            onPinGenre: (pt) => {
                if (pt.embed) {
                    addAnchor({ label: pt.name, kind: 'genre', source: pt.name, embed: Float32Array.from(pt.embed), coords: pt.coords });
                    deps.status.ok('Pinned genre "' + pt.name + '" onto the map');
                } else {
                    deps.onPinTextAnchor(pt.name, 'genre');
                }
            },
            onClickAnchor: (anc) => {
                const st = deps.state();
                for (const x of (st.anchors || [])) x.weight = x.id === anc.id ? 1 : 0;
                st.soloAnchor = true;
                renderAnchors();
                scheduleLive(true);
                deps.status.ok('Focused anchor ◆ ' + anc.label);
            },
        });
        map.setAtlas(deps.getAtlas());

        // Plane switcher (Atlas 1·2 / Atlas 3·4 / Raw Embed)
        for (const b of document.querySelectorAll('#plane-pills button')) {
            b.addEventListener('click', () => {
                deps.state().mapPlane = b.dataset.plane;
                syncMapFromState();
                scheduleLive(false);
            });
        }

        // Genre filter & Enter-to-snap
        const filterInp = $('#atlas-filter');
        filterInp.addEventListener('input', () => map.setFilter(filterInp.value));
        filterInp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && filterInp.value.trim()) {
                if (map.snapToGenre(filterInp.value.trim())) {
                    filterInp.value = '';
                    map.setFilter('');
                }
            } else if (e.key === 'Escape') {
                filterInp.value = '';
                map.setFilter('');
            }
        });

        // Live Updates toggle
        $('#btn-live-auto').addEventListener('click', () => {
            const st = deps.state();
            st.liveAuto = st.liveAuto === false ? true : false;
            $('#btn-live-auto').classList.toggle('on', st.liveAuto);
            deps.status.ok(st.liveAuto ? 'Live Updates ON — map changes stream automatically' : 'Live Updates paused — click Apply Now when ready');
        });

        buildSecondaryPcs();
        buildTrimAxes();

        // Drift radius
        const dr = $('#fader-drift');
        dr.addEventListener('input', () => {
            const v = parseFloat(dr.value);
            deps.state().drift = v;
            $('#val-drift').textContent = v.toFixed(2);
            scheduleLive(false);
        });
        dr.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            deps.state().drift = 0.35;
            syncFromState();
            scheduleLive(true);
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
            const st = deps.state();
            st.coords = randomCoords(Math.random, 1.85);
            st.snappedGenre = null;
            st.soloAnchor = false;
            syncMapFromState();
            scheduleLive(true);
        });
        $('#btn-pads-reset').addEventListener('click', () => {
            const st = deps.state();
            st.coords = [0, 0, 0, 0, 0, 0, 0, 0];
            st.snappedGenre = null;
            st.soloAnchor = false;
            syncMapFromState();
            scheduleLive(true);
        });

        // Collapsible drawers
        const toggleDrawer = (btnId, boxId) => {
            $(btnId).addEventListener('click', () => {
                const box = $(boxId);
                box.hidden = !box.hidden;
                $(btnId).classList.toggle('on', !box.hidden);
            });
        };
        toggleDrawer('#btn-more-pcs', '#secondary-pcs-box');
        toggleDrawer('#btn-trim-toggle', '#fine-axes-box');
        toggleDrawer('#btn-nl-toggle', '#nl-drawer');

        // Voice & Score
        const vs = clear($('#vocalise-style'));
        for (const name of VOCALISE_STYLES) {
            vs.appendChild(h('option', { value: name }, name === 'auto' ? 'auto palette' : name));
        }
        vs.addEventListener('change', () => { deps.state().vocaliseStyle = vs.value; scheduleLive(true); });
        for (const b of document.querySelectorAll('#vocal-mode button')) {
            b.addEventListener('click', () => {
                deps.state().vocalMode = b.dataset.v;
                syncFromState();
                scheduleLive(true);
            });
        }
        $('#cot-mode').addEventListener('change', (e) => { deps.state().cot = e.target.value; scheduleLive(true); });

        // Natural Language
        $('#nl-prompt').addEventListener('input', (e) => {
            deps.state().promptText = e.target.value;
            if (deps.state().promptMode === 'override') scheduleLive(false);
        });
        $('#nl-override-on').addEventListener('change', (e) => {
            deps.state().promptMode = e.target.checked ? 'override' : 'off';
            scheduleLive(true);
        });
        $('#btn-nl-pin').addEventListener('click', () => {
            const text = $('#nl-prompt').value.trim();
            if (!text) { deps.status.warn('Type any description to project onto the map'); return; }
            deps.onPinTextAnchor(text, 'text');
        });

        // Presets
        $('#preset-select').addEventListener('change', (e) => deps.onSelectPreset(e.target.value));
        $('#btn-preset-save').addEventListener('click', () => {
            const box = $('#preset-save-row');
            box.hidden = !box.hidden;
            if (!box.hidden) $('#preset-save-name').focus();
        });
        $('#btn-preset-cancel').addEventListener('click', () => { $('#preset-save-row').hidden = true; });
        $('#btn-preset-confirm').addEventListener('click', () => {
            const inp = $('#preset-save-name');
            const name = (inp.value || '').trim() || ('Spot ' + new Date().toLocaleTimeString());
            const cur = deps.state();
            cur.name = name;
            const saved = deps.store.saveCustom(cur);
            inp.value = '';
            $('#preset-save-row').hidden = true;
            deps.onSelectPreset(saved.id);
            deps.status.ok('Saved spot "' + saved.name + '"');
        });
        $('#btn-preset-delete').addEventListener('click', () => {
            const cur = deps.state();
            if (cur.builtin) return;
            deps.store.deleteCustom(cur.id);
            deps.onSelectPreset(deps.store.activeId());
            deps.status.ok('Deleted saved spot');
        });
        $('#btn-retune-now').addEventListener('click', () => deps.onSurfaceChanged({ userAction: true, force: true }));

        syncFromState();
    }

    return {
        bind,
        syncFromState,
        addAnchor,
        renderAnchors,
        refreshAtlas,
        setOnAir(coords) { if (map) map.setOnAir(coords); },
        setEta(state) { if (map) map.setEta(state); },
        snapToGenre(name) { return map ? map.snapToGenre(name) : false; },
        redrawMap() { if (map) map.redraw(); },
    };
}
