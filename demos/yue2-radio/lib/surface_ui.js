// Dual-Atlas Multi-Spot Control Surface UI (Genres + Musical Instruments).
//
// Wires:
//   - Giant Genre Atlas (`#atlas-canvas`) & Musical Instrument Atlas (`#inst-atlas-canvas`)
//   - View switcher: Genres | Instruments | Both Maps (stacked split view)
//   - Multi-spot "+ Add Spot" toggle (plus Shift/Ctrl/Right-click anywhere)
//   - Active Mix dock: live weight faders & removal for every Genre spot, Instrument spot,
//     Genre↔Inst slot balance, and Pinned Audio/Text Anchors (◆)
//   - Live Energy (~1s VAE), Depth (PC3..8), Residual Fine Trim (9 axes), Voice/Score, Text Prompt

import { $, h, clear } from "/lib/kit/dom.js";
import { createAtlasMap } from "./atlas_map.js";
import {
    GENRE_FAMILIES, INSTRUMENT_FAMILIES, SPOT_PALETTE,
    spotLabel, spotsCentroid, projectEmbedToAtlas,
} from "./genre_atlas.js";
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
    let genreMap = null, instMap = null;
    let addSpotMode = false;
    let liveTimer = 0;

    function activePlaneAxes() {
        return (deps.state().mapPlane || 'atlas12') === 'atlas34' ? [2, 3] : [0, 1];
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

    function syncLegacyCoords() {
        const st = deps.state();
        if (st.genreSpots && st.genreSpots.length) {
            const c = spotsCentroid(st.genreSpots);
            st.coords = Array.from(c);
            st.snappedGenre = st.genreSpots.length === 1 ? (st.genreSpots[0].snapped || null) : null;
        }
    }

    function renderLegend() {
        const host = clear($('#atlas-legend'));
        if (!host) return;
        const view = deps.state().mapView || 'genres';
        const fams = view === 'instruments' ? INSTRUMENT_FAMILIES : GENRE_FAMILIES;
        for (const key of Object.keys(fams)) {
            const f = fams[key];
            host.appendChild(h('span.legend-item', null,
                h('span.legend-swatch', { style: 'background:' + f.hex }),
                f.label.split(' / ')[0]));
        }
    }

    function updateMixReadout() {
        const st = deps.state();
        const { genres, instruments } = deps.getAtlases();
        const plane = activePlaneAxes();
        const gSpots = st.genreSpots || [];
        const iSpots = st.instSpots || [];

        const gCnt = $('#cnt-genres'), iCnt = $('#cnt-inst');
        if (gCnt) gCnt.textContent = String(gSpots.length);
        if (iCnt) iCnt.textContent = String(iSpots.length);
        const gm = $('#genre-pane-meta'), im = $('#inst-pane-meta');
        if (gm) gm.textContent = gSpots.length ? (gSpots.length + (gSpots.length === 1 ? ' spot' : ' spots')) : 'none';
        if (im) im.textContent = iSpots.length ? (iSpots.length + (iSpots.length === 1 ? ' spot' : ' spots')) : 'click to add';

        // Slot partition readout + Genre↔Inst balance fader visibility
        const hasBoth = gSpots.length > 0 && iSpots.length > 0;
        const balRow = $('#balance-row');
        if (balRow) balRow.hidden = !hasBoth;
        const bal = st.instBalance != null ? Number(st.instBalance) : 0.45;
        const iSlots = hasBoth ? Math.max(2, Math.min(10, Math.round(12 * bal))) : (iSpots.length ? 12 : 0);
        const gSlots = hasBoth ? (12 - iSlots) : (gSpots.length ? 12 : 0);
        const vb = $('#val-balance');
        if (vb) vb.textContent = `${gSlots}G/${iSlots}I`;
        const mb = $('#mix-slot-badge');
        if (mb) {
            if (hasBoth) mb.textContent = `${gSlots} genre + ${iSlots} inst slots`;
            else if (iSpots.length) mb.textContent = `12 instrument slots`;
            else mb.textContent = `12 genre slots`;
        }

        const el = $('#atlas-mix-readout');
        if (!el) return;
        if (st.mapPlane === 'raw') {
            el.textContent = 'Raw Embed · ' + formatCoords(st.coords);
            return;
        }
        const parts = [];
        if (gSpots.length && genres) {
            parts.push(gSpots.map((s) => spotLabel(genres, s, plane)).join(' + '));
        }
        if (iSpots.length && instruments) {
            parts.push('♪ ' + iSpots.map((s) => spotLabel(instruments, s, plane)).join(' + '));
        }
        const activeAnc = (st.anchors || []).filter((a) => (a.weight || 0) > 0.01);
        if (activeAnc.length) parts.push('◆ ' + activeAnc.map((a) => a.label).join(' · '));
        el.textContent = parts.join('   ·   ') || 'Click any genre or instrument to begin';
    }

    function renderSpotMix() {
        const st = deps.state();
        const { genres, instruments } = deps.getAtlases();
        const plane = activePlaneAxes();
        const host = clear($('#spot-mix-list'));
        if (!host) return;

        const renderGroup = (title, list, atlasObj, onMutate, onClear) => {
            if (!list.length) return;
            const activeList = list.filter((s) => !s.muted);
            let tot = 0;
            for (const s of activeList) tot += Math.max(0.01, s.weight == null ? 1 : s.weight);
            host.appendChild(h('div.spot-group-lbl', null,
                h('span', null, title),
                list.length > 1 || title === 'Instruments'
                    ? h('button.btn.xs.ghost', { onclick: onClear }, 'Clear')
                    : null));
            list.forEach((s, idx) => {
                const w = s.weight == null ? 1 : s.weight;
                const pct = s.muted ? 0 : (tot > 0 ? Math.round((w / tot) * 100) : 0);
                const lbl = atlasObj ? spotLabel(atlasObj, s, plane) : ('Spot #' + (idx + 1));
                const col = s.color || SPOT_PALETTE[idx % SPOT_PALETTE.length];
                const pctEl = h('span.mono.anchor-pct', { 'data-sid': s.id }, s.muted ? 'MUTE' : (pct + '%'));
                const slider = h('input', {
                    type: 'range', min: 0.1, max: 2.0, step: 0.05, value: w, disabled: !!s.muted,
                    oninput: (e) => {
                        s.weight = parseFloat(e.target.value);
                        updateSpotShares(list);
                        onMutate(false);
                    },
                });
                host.appendChild(h('div.anchor-row', { style: s.muted ? 'opacity:0.55' : '' },
                    h('div.anchor-head', null,
                        h('span.spot-num', { style: 'background:' + col }, String(idx + 1)),
                        h('span.anchor-name', { title: lbl }, lbl),
                        s.snapped ? h('span.seam-tag', null, 'exact') : h('span.seam-tag', null, 'blend'),
                        h('div.spacer'),
                        h('button.btn.xs.ghost' + (s.muted ? '.muted-on' : ''), {
                            title: s.muted ? 'Unmute spot' : 'Mute spot (A/B test without removing)',
                            onclick: () => { s.muted = !s.muted; onMutate(true); },
                        }, 'M'),
                        h('button.btn.xs.danger-ghost', {
                            title: 'Remove spot',
                            onclick: () => {
                                const next = list.filter((x) => x.id !== s.id);
                                if (title === 'Genres') st.genreSpots = next;
                                else st.instSpots = next;
                                onMutate(true);
                            },
                        }, '×')),
                    list.length > 1 ? h('div.anchor-slider-row', null, slider, pctEl) : null));
            });
        };

        renderGroup('Genres', st.genreSpots || [], genres, (imm) => {
            syncLegacyCoords();
            if (genreMap) genreMap.setSpots(st.genreSpots);
            renderSpotMix();
            updateMixReadout();
            scheduleLive(imm);
        }, () => {
            st.genreSpots = [];
            if (genreMap) genreMap.setSpots([]);
            renderSpotMix();
            updateMixReadout();
            scheduleLive(true);
        });

        renderGroup('Instruments', st.instSpots || [], instruments, (imm) => {
            if (instMap) instMap.setSpots(st.instSpots);
            renderSpotMix();
            updateMixReadout();
            scheduleLive(imm);
        }, () => {
            st.instSpots = [];
            if (instMap) instMap.setSpots([]);
            renderSpotMix();
            updateMixReadout();
            scheduleLive(true);
        });

        if (!(st.instSpots && st.instSpots.length) && (st.genreSpots && st.genreSpots.length)) {
            host.appendChild(h('div.spot-group-lbl', null,
                h('span', null, 'Instruments (Optional)'),
                h('button.btn.xs.mint', { onclick: () => setMapView('both') }, '+ Layer Instruments')));
        }
        if (!(st.genreSpots && st.genreSpots.length) && !(st.instSpots && st.instSpots.length)) {
            host.appendChild(h('div.empty-hint', null, 'Click anywhere on the Genres or Instruments map to place spots.'));
        }
    }

    function updateSpotShares(list) {
        let tot = 0;
        for (const s of list) if (!s.muted) tot += Math.max(0.01, s.weight == null ? 1 : s.weight);
        for (const s of list) {
            const el = document.querySelector(`.anchor-pct[data-sid="${s.id}"]`);
            if (el) el.textContent = s.muted ? 'MUTE' : (tot > 0 ? Math.round(((s.weight == null ? 1 : s.weight) / tot) * 100) + '%' : '0%');
        }
    }

    function renderAnchors() {
        const st = deps.state();
        const host = clear($('#anchor-list'));
        const list = st.anchors || [];
        if (!list.length) {
            if (genreMap) genreMap.setAnchors([]);
            updateMixReadout();
            return;
        }
        host.appendChild(h('div.spot-group-lbl', null, h('span', null, 'Pinned Sounds & Prompts')));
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
                    if (genreMap) genreMap.setAnchors(st.anchors);
                    scheduleLive(false);
                },
            });
            const pctEl = h('span.mono.anchor-pct', { 'data-aid': a.id }, pct + '%');
            host.appendChild(h('div.anchor-row', null,
                h('div.anchor-head', null,
                    h('span.anchor-name', { title: a.source || a.label }, '◆ ' + a.label),
                    h('span.seam-tag', null, a.kind || 'audio'),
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
        if (genreMap) genreMap.setAnchors(list);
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

    function setMapView(view) {
        const st = deps.state();
        st.mapView = view;
        for (const b of document.querySelectorAll('#map-view-pills button')) {
            b.classList.toggle('on', b.dataset.view === view);
        }
        const vp = $('#atlas-viewport');
        const gp = $('#genre-map-pane'), ip = $('#inst-map-pane');
        if (vp) vp.classList.toggle('split', view === 'both');
        if (gp) gp.hidden = view === 'instruments';
        if (ip) ip.hidden = view === 'genres';
        renderLegend();
        if (genreMap && !gp.hidden) genreMap.redraw();
        if (instMap && !ip.hidden) instMap.redraw();
    }

    function syncMapsFromState() {
        const st = deps.state();
        const plane = activePlaneAxes();
        const isRaw = st.mapPlane === 'raw';
        if (genreMap) {
            genreMap.setPlane(plane, isRaw);
            genreMap.setSpots(st.genreSpots || []);
            genreMap.setAnchors(st.anchors || []);
        }
        if (instMap) {
            instMap.setPlane(plane, isRaw);
            instMap.setSpots(st.instSpots || []);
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
        const fb = $('#fader-balance');
        if (fb) fb.value = String(st.instBalance != null ? st.instBalance : 0.45);
        setMapView(st.mapView || 'genres');
        renderSpotMix();
        updateMixReadout();
    }

    function setCoord(idx, val, immediate) {
        const st = deps.state();
        const v = Math.max(-RANGE_PC, Math.min(RANGE_PC, Math.round(val * 100) / 100));
        st.coords[idx] = v;
        const activeList = (st.mapView === 'instruments' && st.instSpots.length) ? st.instSpots : st.genreSpots;
        if (activeList && activeList.length) {
            activeList[0].coords[idx] = v;
            activeList[0].snapped = null;
        }
        if (pcSliders[idx]) {
            pcSliders[idx].value = String(v);
            pcVals[idx].textContent = (v >= 0 ? '+' : '') + v.toFixed(2);
        }
        if (genreMap) genreMap.setSpots(st.genreSpots);
        if (instMap) instMap.setSpots(st.instSpots);
        updateMixReadout();
        scheduleLive(immediate);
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

    function buildSecondaryPcs() {
        const host = clear($('#secondary-pcs'));
        for (const idx of [2, 3, 4, 5, 6, 7]) {
            const meta = EMBED_AXES[idx] || { label: 'PC' + (idx + 1), hint: '' };
            const inp = h('input#embed-pc-' + idx, { type: 'range', min: -RANGE_PC, max: RANGE_PC, step: 0.05, value: 0 });
            const valEl = h('span.mono.fader-val', null, '+0.00');
            inp.addEventListener('input', () => setCoord(idx, parseFloat(inp.value), false));
            inp.addEventListener('contextmenu', (e) => { e.preventDefault(); setCoord(idx, 0, true); });
            pcSliders[idx] = inp; pcVals[idx] = valEl;
            host.appendChild(h('div.fader-row', { title: `Map PC${idx + 1} depth axis (right-click resets)` },
                h('span.fader-lbl', null, meta.label), inp, valEl));
        }
    }

    function buildTrimAxes() {
        const host = clear($('#fine-axes-list'));
        for (const ax of TRIM_AXES) {
            const r = ranges[ax.key];
            if (!r) continue;
            const inp = h('input#knob-' + ax.key, { type: 'range', min: r.min, max: r.max, step: ax.step, value: 0 });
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
            inp.addEventListener('contextmenu', (e) => { e.preventDefault(); inp.value = '0'; inp.dispatchEvent(new Event('input')); });
            trimSliders[ax.key] = inp; trimVals[ax.key] = valEl;
            host.appendChild(h('div.fine-row', { title: ax.label + ' (' + ax.seam + ', right-click resets)' },
                h('span.fine-lbl', null, ax.label, h('em.seam-tag', null, ax.seam)), inp, valEl));
        }
    }

    function syncFromState() {
        const st = deps.state();
        renderPresets();
        syncMapsFromState();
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
        const { genres } = deps.getAtlases();
        if (!st.anchors) st.anchors = [];
        const coords = anchor.coords
            ? Array.from(anchor.coords)
            : (anchor.embed && genres ? Array.from(projectEmbedToAtlas(genres, anchor.embed)) : st.coords.slice());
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

    function refreshAtlases(nextGenres, nextInsts) {
        const st = deps.state();
        const rebindSpots = (spotsList, atlasObj) => {
            if (!spotsList || !atlasObj) return;
            for (const s of spotsList) {
                if (s.snapped) {
                    const pt = atlasObj.points.find((p) => p.name === s.snapped);
                    if (pt) s.coords = Array.from(pt.coords);
                }
            }
        };
        rebindSpots(st.genreSpots, nextGenres);
        rebindSpots(st.instSpots, nextInsts);
        if (st.anchors && st.anchors.length && nextGenres) {
            for (const a of st.anchors) if (a.embed) a.coords = Array.from(projectEmbedToAtlas(nextGenres, a.embed));
        }
        syncLegacyCoords();
        if (genreMap && nextGenres) {
            genreMap.setAtlas(nextGenres);
            genreMap.setSpots(st.genreSpots);
            genreMap.setAnchors(st.anchors || []);
        }
        if (instMap && nextInsts) {
            instMap.setAtlas(nextInsts);
            instMap.setSpots(st.instSpots);
        }
        renderSpotMix();
        updateMixReadout();
    }

    function bind() {
        const { genres, instruments } = deps.getAtlases();

        genreMap = createAtlasMap($('#atlas-canvas'), {
            emptyHint: 'Click any genre or drag to place a spot · Shift+click adds more',
            onSpotsChange: (spots) => {
                deps.state().genreSpots = spots.map((s) => Object.assign({}, s, { coords: s.coords.slice() }));
                deps.state().soloAnchor = false;
                syncLegacyCoords();
                updateMixReadout();
            },
            onSpotsCommit: (spots) => {
                deps.state().genreSpots = spots.map((s) => Object.assign({}, s, { coords: s.coords.slice() }));
                deps.state().soloAnchor = false;
                syncLegacyCoords();
                renderSpotMix();
                updateMixReadout();
                scheduleLive(false);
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
        genreMap.setAtlas(genres);

        instMap = createAtlasMap($('#inst-atlas-canvas'), {
            emptyHint: 'Click any instrument (e.g. Rhodes piano, cello, 808 drums) to layer it onto your mix',
            onSpotsChange: (spots) => {
                deps.state().instSpots = spots.map((s) => Object.assign({}, s, { coords: s.coords.slice() }));
                deps.state().soloAnchor = false;
                updateMixReadout();
            },
            onSpotsCommit: (spots) => {
                deps.state().instSpots = spots.map((s) => Object.assign({}, s, { coords: s.coords.slice() }));
                deps.state().soloAnchor = false;
                renderSpotMix();
                updateMixReadout();
                scheduleLive(false);
            },
        });
        instMap.setAtlas(instruments);

        // Map View Switcher (Genres | Instruments | Both Maps)
        for (const b of document.querySelectorAll('#map-view-pills button')) {
            b.addEventListener('click', () => setMapView(b.dataset.view));
        }

        // + Add Spot mode toggle
        const addBtn = $('#btn-add-spot');
        addBtn.addEventListener('click', () => {
            addSpotMode = !addSpotMode;
            addBtn.classList.toggle('on', addSpotMode);
            genreMap.setAddSpotMode(addSpotMode);
            instMap.setAddSpotMode(addSpotMode);
            deps.status.ok(addSpotMode ? 'Add Spot ON — each click adds a new spot' : 'Move mode — drag spots or Shift+click to add');
        });

        // Clear per-map buttons (visible in Split View)
        $('#btn-clear-genres').addEventListener('click', () => {
            deps.state().genreSpots = [];
            genreMap.setSpots([]);
            renderSpotMix(); updateMixReadout(); scheduleLive(true);
        });
        $('#btn-clear-insts').addEventListener('click', () => {
            deps.state().instSpots = [];
            instMap.setSpots([]);
            renderSpotMix(); updateMixReadout(); scheduleLive(true);
        });

        // Genre <-> Instrument slot balance fader
        $('#fader-balance').addEventListener('input', (e) => {
            deps.state().instBalance = parseFloat(e.target.value);
            updateMixReadout();
            scheduleLive(false);
        });

        // Plane switcher
        for (const b of document.querySelectorAll('#plane-pills button')) {
            b.addEventListener('click', () => {
                deps.state().mapPlane = b.dataset.plane;
                syncMapsFromState();
                scheduleLive(false);
            });
        }

        // Search / Jump across active map (or both maps in Split View!)
        const filterInp = $('#atlas-filter');
        filterInp.addEventListener('input', () => {
            genreMap.setFilter(filterInp.value);
            instMap.setFilter(filterInp.value);
        });
        filterInp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && filterInp.value.trim()) {
                const q = filterInp.value.trim();
                const v = deps.state().mapView || 'genres';
                const hit = (v === 'instruments')
                    ? (instMap.snapOrAddLandmark(q, true) || genreMap.snapOrAddLandmark(q, true))
                    : (genreMap.snapOrAddLandmark(q, false) || instMap.snapOrAddLandmark(q, true));
                if (hit) {
                    filterInp.value = '';
                    genreMap.setFilter('');
                    instMap.setFilter('');
                }
            } else if (e.key === 'Escape') {
                filterInp.value = '';
                genreMap.setFilter('');
                instMap.setFilter('');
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
        dr.addEventListener('contextmenu', (e) => { e.preventDefault(); deps.state().drift = 0.35; syncFromState(); scheduleLive(true); });

        // Live Energy fader
        const rEn = ranges.energy || { min: -2, max: 1 };
        const fe = $('#fader-energy');
        fe.min = String(rEn.min); fe.max = String(rEn.max);
        fe.addEventListener('input', () => {
            const v = parseFloat(fe.value);
            deps.state().knobs.energy = v;
            $('#val-energy').textContent = (v >= 0 ? '+' : '') + v.toFixed(2);
            if (trimSliders.energy) { trimSliders.energy.value = String(v); trimVals.energy.textContent = v.toFixed(2); }
            deps.onKnob('energy', v);
        });
        fe.addEventListener('contextmenu', (e) => { e.preventDefault(); fe.value = '0'; fe.dispatchEvent(new Event('input')); });

        // Random & Reset
        $('#btn-random-point').addEventListener('click', () => {
            const st = deps.state();
            const rc = randomCoords(Math.random, 1.75);
            if (st.mapView === 'instruments') {
                st.instSpots = [{ id: 'i-' + Date.now(), coords: rc, snapped: null, weight: 1.0, color: SPOT_PALETTE[0] }];
            } else {
                st.genreSpots = [{ id: 'g-' + Date.now(), coords: rc, snapped: null, weight: 1.0, color: SPOT_PALETTE[0] }];
                syncLegacyCoords();
            }
            st.soloAnchor = false;
            syncMapsFromState();
            scheduleLive(true);
        });
        $('#btn-pads-reset').addEventListener('click', () => {
            const st = deps.state();
            if (st.mapView === 'instruments') {
                st.instSpots = [];
            } else if (st.mapView === 'both') {
                st.genreSpots = [{ id: 'g-0', coords: [0, 0, 0, 0, 0, 0, 0, 0], snapped: null, weight: 1.0, color: SPOT_PALETTE[0] }];
                st.instSpots = [];
                syncLegacyCoords();
            } else {
                st.genreSpots = [{ id: 'g-0', coords: [0, 0, 0, 0, 0, 0, 0, 0], snapped: null, weight: 1.0, color: SPOT_PALETTE[0] }];
                syncLegacyCoords();
            }
            st.soloAnchor = false;
            syncMapsFromState();
            scheduleLive(true);
        });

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

        const vs = clear($('#vocalise-style'));
        for (const name of VOCALISE_STYLES) vs.appendChild(h('option', { value: name }, name === 'auto' ? 'auto palette' : name));
        vs.addEventListener('change', () => { deps.state().vocaliseStyle = vs.value; scheduleLive(true); });
        for (const b of document.querySelectorAll('#vocal-mode button')) {
            b.addEventListener('click', () => { deps.state().vocalMode = b.dataset.v; syncFromState(); scheduleLive(true); });
        }
        $('#cot-mode').addEventListener('change', (e) => { deps.state().cot = e.target.value; scheduleLive(true); });

        $('#nl-prompt').addEventListener('input', (e) => {
            deps.state().promptText = e.target.value;
            if (deps.state().promptMode === 'override') scheduleLive(false);
        });
        $('#nl-override-on').addEventListener('change', (e) => { deps.state().promptMode = e.target.checked ? 'override' : 'off'; scheduleLive(true); });
        $('#btn-nl-pin').addEventListener('click', () => {
            const text = $('#nl-prompt').value.trim();
            if (!text) { deps.status.warn('Type any description to project onto the map'); return; }
            deps.onPinTextAnchor(text, 'text');
        });

        $('#preset-select').addEventListener('change', (e) => deps.onSelectPreset(e.target.value));
        $('#btn-preset-save').addEventListener('click', () => {
            const box = $('#preset-save-row');
            box.hidden = !box.hidden;
            if (!box.hidden) $('#preset-save-name').focus();
        });
        $('#btn-preset-cancel').addEventListener('click', () => { $('#preset-save-row').hidden = true; });
        $('#btn-preset-confirm').addEventListener('click', () => {
            const inp = $('#preset-save-name');
            const name = (inp.value || '').trim() || ('Mix ' + new Date().toLocaleTimeString());
            const cur = deps.state();
            cur.name = name;
            const saved = deps.store.saveCustom(cur);
            inp.value = '';
            $('#preset-save-row').hidden = true;
            deps.onSelectPreset(saved.id);
            deps.status.ok('Saved mix "' + saved.name + '"');
        });
        $('#btn-preset-delete').addEventListener('click', () => {
            const cur = deps.state();
            if (cur.builtin) return;
            deps.store.deleteCustom(cur.id);
            deps.onSelectPreset(deps.store.activeId());
            deps.status.ok('Deleted saved mix');
        });
        $('#btn-retune-now').addEventListener('click', () => deps.onSurfaceChanged({ userAction: true, force: true }));

        syncFromState();
    }

    return {
        bind,
        syncFromState,
        addAnchor,
        renderAnchors,
        renderSpotMix,
        refreshAtlases,
        refreshAtlas(nextGenres) { refreshAtlases(nextGenres, deps.getAtlases().instruments); },
        setMapView,
        setOnAir(genreCoords, instCoords) {
            if (genreMap) genreMap.setOnAir(genreCoords);
            if (instMap) instMap.setOnAir(instCoords || null);
        },
        setEta(state) {
            if (genreMap) genreMap.setEta(state);
            if (instMap) instMap.setEta(state);
        },
        snapToGenre(name, asAdd) { return genreMap ? genreMap.snapOrAddLandmark(name, !!asAdd) : false; },
        snapToInstrument(name, asAdd) { return instMap ? instMap.snapOrAddLandmark(name, asAdd !== false) : false; },
        redrawMap() {
            if (genreMap) genreMap.redraw();
            if (instMap) instMap.redraw();
        },
    };
}
