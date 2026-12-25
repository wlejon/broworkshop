// Dual-Atlas Multi-Spot Control Surface UI (Genres + Musical Instruments).
//
// Wires:
//   - Giant Genre Atlas (`#atlas-canvas`) & Musical Instrument Atlas (`#inst-atlas-canvas`)
//   - View switcher: Genres | Instruments | Both Maps (stacked split view)
//   - Multi-spot "+ Add Spot" toggle (plus Shift/Ctrl/Right-click anywhere)
//   - Active Mix dock: live weight faders & removal for every Genre spot, Instrument spot,
//     Genre↔Inst slot balance, and Pinned Audio/Text Anchors (◆)
//   - Live Energy (~1s VAE), Depth (PC3..8), Residual Fine Trim (9 axes), Voice/Score, Text Prompt

import { $, h, clear, asButton } from "/lib/kit/dom.js";
import { createAtlasMap } from "./atlas_map.js";
import { createCornerPad, ensurePad, applyPad, padInSync, padShares } from "./corner_pad.js";
import { SPOT_PALETTE, spotLabel, spotsCentroid, projectEmbedToAtlas, pickAtlasForEmbed } from "./genre_atlas.js";
import { GENRE_FAMILIES, INSTRUMENT_FAMILIES } from "./landmarks.js";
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
    let genreMap = null, instMap = null, cornerPad = null;
    let addSpotMode = false;
    let liveTimer = 0;

    function activePlaneKey() {
        return deps.state().mapPlane || 'atlas12';
    }
    function activePlaneAxes() {
        return activePlaneKey() === 'atlas34' ? [2, 3] : [0, 1];
    }
    function genreListForPlane(st, planeKey) {
        if (planeKey === 'raw') return st.freeSpots || (st.freeSpots = []);
        if (planeKey === 'atlas34') return st.genreDeepSpots || (st.genreDeepSpots = []);
        return st.genreSpots || (st.genreSpots = []);
    }
    function setGenreListForPlane(st, planeKey, list) {
        if (planeKey === 'raw') st.freeSpots = list;
        else if (planeKey === 'atlas34') st.genreDeepSpots = list;
        else st.genreSpots = list;
    }
    function instListForPlane(st, planeKey) {
        if (planeKey === 'atlas34') return st.instDeepSpots || (st.instDeepSpots = []);
        return st.instSpots || (st.instSpots = []);
    }
    function setInstListForPlane(st, planeKey, list) {
        if (planeKey === 'atlas34') st.instDeepSpots = list;
        else st.instSpots = list;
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
        const gMain = st.genreSpots || [];
        const gDeep = st.genreDeepSpots || [];
        const iMain = st.instSpots || [];
        const iDeep = st.instDeepSpots || [];
        const fSpots = st.freeSpots || [];
        const gTot = gMain.length + gDeep.length;
        const iTot = iMain.length + iDeep.length;

        const setCnt = (id, n) => { const e = $(id); if (e) e.textContent = String(n); };
        setCnt('#cnt-genres', gTot);
        setCnt('#cnt-inst', iTot);
        setCnt('#cnt-main', gMain.length + iMain.length);
        setCnt('#cnt-deep', gDeep.length + iDeep.length);
        setCnt('#cnt-free', fSpots.length);

        const gm = $('#genre-pane-meta'), im = $('#inst-pane-meta');
        const pk = activePlaneKey();
        const gShown = genreListForPlane(st, pk).length;
        const iShown = instListForPlane(st, pk).length;
        if (gm) gm.textContent = gShown ? (gShown + (gShown === 1 ? ' spot' : ' spots')) : 'click to add';
        if (im) im.textContent = iShown ? (iShown + (iShown === 1 ? ' spot' : ' spots')) : 'click to add';

        const activeG = [...gMain, ...gDeep].filter((s) => !s.muted);
        const activeI = [...iMain, ...iDeep].filter((s) => !s.muted);
        const activeF = fSpots.filter((s) => !s.muted);
        const hasBoth = activeG.length > 0 && activeI.length > 0;
        const balRow = $('#balance-row');
        if (balRow) balRow.hidden = !hasBoth || padInSync(st);
        const bal = st.instBalance != null ? Number(st.instBalance) : 0.45;
        const iSlots = hasBoth ? Math.max(2, Math.min(10, Math.round(12 * bal))) : (activeI.length ? 12 : 0);
        const gSlots = hasBoth ? (12 - iSlots) : (activeG.length ? 12 : 0);
        const vb = $('#val-balance');
        if (vb) vb.textContent = `${gSlots}G/${iSlots}I`;
        const mb = $('#mix-slot-badge');
        if (mb) {
            const bits = [];
            if (gSlots) bits.push(`${gSlots}G`);
            if (iSlots) bits.push(`${iSlots}I`);
            if (activeF.length) bits.push(`+${activeF.length} Free`);
            mb.textContent = padInSync(st) ? '' : (bits.length ? bits.join(' · ') + ' slots' : '12 open slots');
        }

        const el = $('#atlas-mix-readout');
        if (!el) return;
        const parts = [];
        const padLive = padInSync(st);
        if (padLive) {
            const shares = padShares(st).filter((c) => c.share > 0).sort((a, b) => b.share - a.share);
            parts.push(shares.map((c) => `${Math.round(c.share * 100)}% ${c.name}`).join(' · '));
        }
        if (!padLive && gMain.filter((s) => !s.muted).length && genres) parts.push(gMain.filter((s) => !s.muted).map((s) => spotLabel(genres, s, [0, 1])).join(' + '));
        if (gDeep.filter((s) => !s.muted).length && genres) parts.push('Deep: ' + gDeep.filter((s) => !s.muted).map((s) => spotLabel(genres, s, [2, 3])).join(' + '));
        if (!padLive && iMain.filter((s) => !s.muted).length && instruments) parts.push('♪ ' + iMain.filter((s) => !s.muted).map((s) => spotLabel(instruments, s, [0, 1])).join(' + '));
        if (iDeep.filter((s) => !s.muted).length && instruments) parts.push('♪ Deep: ' + iDeep.filter((s) => !s.muted).map((s) => spotLabel(instruments, s, [2, 3])).join(' + '));
        if (activeF.length) parts.push('✦ Free: ' + (activeF.length === 1 ? formatCoords(activeF[0].coords) : `${activeF.length} pts`));
        const activeAnc = (st.anchors || []).filter((a) => (a.weight || 0) > 0.01);
        if (activeAnc.length) parts.push('◆ ' + activeAnc.map((a) => a.label).join(' · '));
        el.textContent = parts.join('   ·   ') || 'Click any genre, instrument, or Free Space to begin';
    }

    function renderSpotMix() {
        const st = deps.state();
        const { genres, instruments } = deps.getAtlases();
        const host = clear($('#spot-mix-list'));
        if (!host) return;

        const renderGroup = (title, list, atlasObj, planeAxes, isRawGroup, jumpView, jumpPlane, setList) => {
            if (!list.length) return;
            const activeList = list.filter((s) => !s.muted);
            let tot = 0;
            for (const s of activeList) tot += Math.max(0.01, s.weight == null ? 1 : s.weight);
            host.appendChild(h('div.spot-group-lbl', null,
                h('span', {
                    style: 'cursor:pointer',
                    title: 'Click to view this layer on the map',
                    onclick: () => {
                        st.mapPlane = jumpPlane;
                        if (jumpView && jumpPlane !== 'raw') st.mapView = jumpView;
                        syncMapsFromState();
                    },
                }, title),
                h('button.btn.xs.ghost', {
                    onclick: () => {
                        setList([]);
                        syncLegacyCoords();
                        syncMapsFromState();
                        scheduleLive(true);
                    },
                }, 'Clear')));
            list.forEach((s, idx) => {
                const w = s.weight == null ? 1 : s.weight;
                const pct = s.muted ? 0 : (tot > 0 ? Math.round((w / tot) * 100) : 0);
                const lbl = isRawGroup ? formatCoords(s.coords) : (atlasObj ? spotLabel(atlasObj, s, planeAxes) : ('Spot #' + (idx + 1)));
                const col = s.color || SPOT_PALETTE[idx % SPOT_PALETTE.length];
                const pctEl = h('span.mono.anchor-pct', { 'data-sid': s.id }, s.muted ? 'MUTE' : (pct + '%'));
                const slider = h('input', {
                    type: 'range', min: 0.1, max: 2.0, step: 0.05, value: w, disabled: !!s.muted,
                    oninput: (e) => {
                        s.weight = parseFloat(e.target.value);
                        updateSpotShares(list);
                        syncMapsFromState();
                        scheduleLive(false);
                    },
                });
                host.appendChild(h('div.anchor-row', { style: s.muted ? 'opacity:0.55' : '' },
                    h('div.anchor-head', null,
                        h('span.spot-num', { style: 'background:' + col }, String(idx + 1)),
                        h('span.anchor-name', { title: lbl }, lbl),
                        isRawGroup ? h('span.seam-tag', null, 'raw') : (s.snapped ? h('span.seam-tag', null, 'exact') : h('span.seam-tag', null, 'blend')),
                        h('div.spacer'),
                        h('button.btn.xs.ghost' + (s.muted ? '.muted-on' : ''), {
                            title: s.muted ? 'Unmute spot' : 'Mute spot (A/B test)',
                            onclick: () => { s.muted = !s.muted; syncMapsFromState(); scheduleLive(true); },
                        }, 'M'),
                        h('button.btn.xs.danger-ghost', {
                            title: 'Remove spot',
                            onclick: () => {
                                setList(list.filter((x) => x.id !== s.id));
                                syncLegacyCoords();
                                syncMapsFromState();
                                scheduleLive(true);
                            },
                        }, '×')),
                    h('div.anchor-slider-row', null, slider, pctEl)));
            });
        };

        // While the pad holds the mix it is the one control: its corners and
        // their shares of the whole mix, read-only (the puck sets them).
        const padLive = padInSync(st);
        if (padLive) {
            host.appendChild(h('div.spot-group-lbl', null,
                asButton(h('span', { style: 'cursor:pointer', title: 'Show the pad', onclick: () => { st.mapView = 'pad'; syncMapsFromState(); } }, 'Pad')),
                h('span.mono.xs-label.muted-text', null, 'drag the puck')));
            padShares(st).forEach((c, k) => {
                const pct = Math.round(c.share * 100);
                host.appendChild(h('div.anchor-row.pad-row', {
                    style: pct ? '' : 'opacity:0.55',
                    title: 'Double-click: play only ' + c.name,
                    ondblclick: () => { if (cornerPad) cornerPad.moveTo(k === 1 || k === 3 ? 1 : 0, k === 2 || k === 3 ? 1 : 0); },
                },
                    h('div.anchor-head', null,
                        h('span.spot-num', { style: 'background:' + c.color }, String(k + 1)),
                        h('span.anchor-name', { title: c.name }, c.name),
                        h('span.seam-tag', null, c.waiting ? 'waits for YuE2' : (c.map === 'typed' ? 'typed' : (c.map === 'instruments' ? 'instrument' : 'genre'))),
                        h('div.spacer'),
                        h('span.mono.anchor-pct', null, c.waiting ? '—' : pct + '%')),
                    h('div.pad-share-bar', null, h('i', { style: `width:${pct}%;background:${c.color}` }))));
            });
        } else {
            renderGroup('Genres · Main', st.genreSpots || [], genres, [0, 1], false, 'genres', 'atlas12', (v) => { st.genreSpots = v; });
        }
        renderGroup('Genres · Deep (PC3×4)', st.genreDeepSpots || [], genres, [2, 3], false, 'genres', 'atlas34', (v) => { st.genreDeepSpots = v; });
        if (!padLive) renderGroup('Instruments · Main', st.instSpots || [], instruments, [0, 1], false, 'instruments', 'atlas12', (v) => { st.instSpots = v; });
        renderGroup('Instruments · Deep (PC3×4)', st.instDeepSpots || [], instruments, [2, 3], false, 'instruments', 'atlas34', (v) => { st.instDeepSpots = v; });
        renderGroup('Free · Raw Embed', st.freeSpots || [], null, [0, 1], true, null, 'raw', (v) => { st.freeSpots = v; });

        const anyG = (st.genreSpots && st.genreSpots.length) || (st.genreDeepSpots && st.genreDeepSpots.length);
        const anyI = (st.instSpots && st.instSpots.length) || (st.instDeepSpots && st.instDeepSpots.length);
        const anyF = st.freeSpots && st.freeSpots.length;
        if (!anyI && anyG && !padLive) {
            host.appendChild(h('div.spot-group-lbl', null,
                h('span', null, 'Instruments (Optional)'),
                h('button.btn.xs.mint', { onclick: () => { st.mapPlane = 'atlas12'; setMapView('both'); syncMapsFromState(); } }, '+ Layer Instruments')));
        }
        if (!anyG && !anyI && !anyF) {
            host.appendChild(h('div.empty-hint', null, 'Click anywhere on Genres, Instruments, Deep, or Free Space to build a mix.'));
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
            pushAnchorsToMaps();
            updateMixReadout();
            return;
        }
        host.appendChild(h('div.spot-group-lbl', null, h('span', null, 'Typed Sounds')));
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
                    pushAnchorsToMaps();
                    scheduleLive(false);
                },
            });
            const pctEl = h('span.mono.anchor-pct', { 'data-aid': a.id }, pct + '%');
            const off = (a.weight || 0) <= 0.01;
            host.appendChild(h('div.anchor-row', { style: off ? 'opacity:0.55' : '' },
                h('div.anchor-head', null,
                    h('span.spot-num.typed', null, '◆'),
                    h('span.anchor-name', { title: a.source || a.label }, a.label),
                    h('span.seam-tag', null, a.kind === 'audio' ? 'audio' : (a.map === 'instruments' ? 'instrument' : 'genre')),
                    h('div.spacer'),
                    h('button.btn.xs.ghost', {
                        title: 'Solo this sound at 100%',
                        onclick: () => {
                            for (const x of st.anchors) x.weight = x.id === a.id ? 1 : 0;
                            st.soloAnchor = true;
                            renderAnchors();
                            scheduleLive(true);
                        },
                    }, 'S'),
                    h('button.btn.xs.danger-ghost', {
                        title: 'Remove',
                        onclick: () => {
                            st.anchors = st.anchors.filter((x) => x.id !== a.id);
                            st.soloAnchor = false;
                            renderAnchors();
                            scheduleLive(true);
                        },
                    }, '×')),
                h('div.anchor-slider-row', null, slider, pctEl)));
        }
        pushAnchorsToMaps();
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
        const isPad = view === 'pad';
        // The pad plays Main spots; Deep and Free are map layers.
        if (isPad && activePlaneKey() !== 'atlas12') st.mapPlane = 'atlas12';
        const isRaw = activePlaneKey() === 'raw';
        for (const b of document.querySelectorAll('#map-view-pills button')) {
            b.classList.toggle('on', !isRaw && b.dataset.view === view);
        }
        const vp = $('#atlas-viewport');
        const gp = $('#genre-map-pane'), ip = $('#inst-map-pane'), pp = $('#pad-pane');
        if (vp) vp.classList.toggle('split', !isRaw && view === 'both');
        if (gp) gp.hidden = isPad || (!isRaw && view === 'instruments');
        if (ip) ip.hidden = isPad || isRaw || view === 'genres';
        if (pp) pp.hidden = !isPad;
        for (const el of document.querySelectorAll('.help-pad')) el.hidden = !isPad;
        for (const el of document.querySelectorAll('.help-map')) el.hidden = isPad;
        // Layers and + Spot are map tools; the pad has neither.
        const layerGroup = $('#plane-pills') && $('#plane-pills').closest('.tb-group');
        if (layerGroup) layerGroup.hidden = isPad;
        const addBtn = $('#btn-add-spot');
        if (addBtn) addBtn.hidden = isPad;
        const rnd = $('#btn-random-point');
        if (rnd) rnd.title = isPad ? 'Four new corner sounds' : 'Jump to a random point on this layer';
        const rst = $('#btn-pads-reset');
        if (rst) rst.title = isPad ? 'Puck to the centre: 25% of each corner' : 'Reset the spots on this layer';
        const legend = $('#atlas-legend');
        if (legend) legend.hidden = isPad;
        if (isPad) ensurePad(st);
        else if (cornerPad) cornerPad.closePicker();
        renderLegend();
        if (genreMap && !gp.hidden) genreMap.redraw();
        if (instMap && !ip.hidden) instMap.redraw();
        if (cornerPad && isPad) cornerPad.redraw();
    }

    // The pad wrote a new mix into the Main spots.
    function onPadMix() {
        const st = deps.state();
        syncLegacyCoords();
        if (genreMap) genreMap.setSpots(st.genreSpots);
        if (instMap) instMap.setSpots(st.instSpots);
        const fb = $('#fader-balance');
        if (fb) fb.value = String(st.instBalance != null ? st.instBalance : 0.45);
        renderSpotMix();
        updateMixReadout();
        scheduleLive(false);
    }

    function syncMapsFromState() {
        const st = deps.state();
        const pk = activePlaneKey();
        const plane = activePlaneAxes();
        const isRaw = pk === 'raw';
        const gHint = isRaw
            ? 'Free Space (raw embed_tokens) · click anywhere to blend an unconstrained raw layer with Main/Deep'
            : (pk === 'atlas34'
                ? 'Genres · Deep (PC3×PC4) · click to add an independent Deep layer (never moves Main)'
                : 'Click any genre or drag to place a spot · Double-click adds more');
        const iHint = pk === 'atlas34'
            ? 'Instruments · Deep (PC3×PC4) · click to blend independent Deep instruments'
            : 'Click any instrument (e.g. Rhodes piano, cello, 808 drums) to layer it onto your mix';
        if (genreMap) {
            genreMap.setPlane(plane, isRaw, gHint);
            genreMap.setSpots(genreListForPlane(st, pk));
        }
        if (instMap) {
            instMap.setPlane(plane, false, iHint);
            instMap.setSpots(instListForPlane(st, pk));
        }
        pushAnchorsToMaps();
        for (const idx of [2, 3, 4, 5, 6, 7]) {
            if (pcSliders[idx]) {
                pcSliders[idx].value = String(st.coords[idx] || 0);
                pcVals[idx].textContent = ((st.coords[idx] || 0) >= 0 ? '+' : '') + Number(st.coords[idx] || 0).toFixed(2);
            }
        }
        for (const b of document.querySelectorAll('#plane-pills button')) {
            b.classList.toggle('on', b.dataset.plane === pk);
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
        // The built-in mix's spot is placed by name on the current atlas. A
        // saved pad mix is written again, which brings back its typed
        // corners' embeddings (they are not saved).
        if (st.builtin) rebindSpots(st.genreSpots, deps.getAtlases().genres);
        if (padInSync(st)) applyPad(st, deps.getAtlases(), deps.embedText);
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
        if (vs) vs.value = st.vocaliseStyle || 'auto';
        $('#vocalise-row').hidden = st.vocalMode === 'instrumental';
        for (const b of document.querySelectorAll('#cot-mode button')) {
            b.classList.toggle('on', b.dataset.cot === (st.cot || 'full'));
        }
        $('#nl-prompt').value = st.promptText || '';
        $('#nl-override-on').checked = st.promptMode === 'override';
    }

    // A typed sound sits on the map it belongs to (an instrument on the
    // Instruments map); its sound blends the same either way.
    function soloAnchor(anc) {
        const st = deps.state();
        for (const x of (st.anchors || [])) x.weight = x.id === anc.id ? 1 : 0;
        st.soloAnchor = true;
        renderAnchors();
        scheduleLive(true);
        deps.status.ok('Solo ◆ ' + anc.label);
    }

    function pushAnchorsToMaps() {
        const st = deps.state();
        const list = st.anchors || [];
        const isRaw = activePlaneKey() === 'raw';
        if (genreMap) genreMap.setAnchors(isRaw ? [] : list.filter((a) => a.map !== 'instruments'));
        if (instMap) instMap.setAnchors(list.filter((a) => a.map === 'instruments'));
    }

    function addAnchor(anchor) {
        const st = deps.state();
        const { genres, instruments } = deps.getAtlases();
        if (!st.anchors) st.anchors = [];
        // A pinned track is a whole song, so it sits among the genres.
        const map = anchor.map || (anchor.kind === 'audio' ? 'genres' : null) || (anchor.embed ? pickAtlasForEmbed(genres, instruments, anchor.embed, anchor.source) : 'genres');
        const atlas = map === 'instruments' ? instruments : genres;
        const coords = anchor.coords
            ? Array.from(anchor.coords)
            : (anchor.embed && atlas ? Array.from(projectEmbedToAtlas(atlas, anchor.embed)) : st.coords.slice());
        st.anchors.push(Object.assign({
            id: 'a-' + Date.now() + '-' + Math.floor(Math.random() * 999),
            weight: 0.75,
        }, anchor, { coords, map }));
        st.soloAnchor = false;
        while (st.anchors.length > 6) st.anchors.shift();
        // Show the map it landed on.
        const view = st.mapView || 'genres';
        if (map === 'instruments' && view === 'genres') setMapView('both');
        else if (map === 'genres' && view === 'instruments') setMapView('both');
        renderAnchors();
        scheduleLive(true);
        return map;
    }

    // A spot snapped to a named landmark sits where that landmark is on the atlas.
    function rebindSpots(spotsList, atlasObj) {
        if (!spotsList || !atlasObj) return;
        for (const s of spotsList) {
            if (s.snapped) {
                const pt = atlasObj.points.find((p) => p.name === s.snapped);
                if (pt) s.coords = Array.from(pt.coords);
            }
        }
    }

    function refreshAtlases(nextGenres, nextInsts) {
        const st = deps.state();
        rebindSpots(st.genreSpots, nextGenres);
        rebindSpots(st.genreDeepSpots, nextGenres);
        rebindSpots(st.instSpots, nextInsts);
        rebindSpots(st.instDeepSpots, nextInsts);
        for (const a of st.anchors || []) {
            const atlas = a.map === 'instruments' ? nextInsts : nextGenres;
            if (a.embed && atlas) a.coords = Array.from(projectEmbedToAtlas(atlas, a.embed));
        }
        // With the model loaded, typed corners can play: the pad writes them in.
        if (st.pad && padInSync(st) && st.pad.corners.some((c) => c.map === 'typed')) {
            applyPad(st, { genres: nextGenres, instruments: nextInsts }, deps.embedText);
        }
        syncLegacyCoords();
        if (genreMap && nextGenres) genreMap.setAtlas(nextGenres);
        if (instMap && nextInsts) instMap.setAtlas(nextInsts);
        syncMapsFromState();
    }

    function bind() {
        const { genres, instruments } = deps.getAtlases();

        genreMap = createAtlasMap($('#atlas-canvas'), {
            emptyHint: 'Click any genre or drag to place a spot · Double-click adds more',
            onSpotsChange: (spots) => {
                const st = deps.state();
                setGenreListForPlane(st, activePlaneKey(), spots.map((s) => Object.assign({}, s, { coords: s.coords.slice() })));
                st.soloAnchor = false;
                syncLegacyCoords();
                updateMixReadout();
            },
            onSpotsCommit: (spots) => {
                const st = deps.state();
                setGenreListForPlane(st, activePlaneKey(), spots.map((s) => Object.assign({}, s, { coords: s.coords.slice() })));
                st.soloAnchor = false;
                syncLegacyCoords();
                renderSpotMix();
                updateMixReadout();
                scheduleLive(false);
            },
            onClickAnchor: soloAnchor,
        });
        genreMap.setAtlas(genres);

        instMap = createAtlasMap($('#inst-atlas-canvas'), {
            emptyHint: 'Click any instrument (e.g. Rhodes piano, cello, 808 drums) to layer it onto your mix',
            onSpotsChange: (spots) => {
                const st = deps.state();
                setInstListForPlane(st, activePlaneKey(), spots.map((s) => Object.assign({}, s, { coords: s.coords.slice() })));
                st.soloAnchor = false;
                updateMixReadout();
            },
            onSpotsCommit: (spots) => {
                const st = deps.state();
                setInstListForPlane(st, activePlaneKey(), spots.map((s) => Object.assign({}, s, { coords: s.coords.slice() })));
                st.soloAnchor = false;
                renderSpotMix();
                updateMixReadout();
                scheduleLive(false);
            },
            onClickAnchor: soloAnchor,
        });
        instMap.setAtlas(instruments);

        cornerPad = createCornerPad({
            root: $('#pad-pane'),
            getState: deps.state,
            getAtlases: deps.getAtlases,
            embedText: deps.embedText,
            modelReady: deps.modelReady,
            pulse: deps.pulse,
            onMix: onPadMix,
        });

        // Map View Switcher (Genres | Instruments | Both Maps) — exits Free Space back to Main if needed
        for (const b of document.querySelectorAll('#map-view-pills button')) {
            b.addEventListener('click', () => {
                if (activePlaneKey() === 'raw') deps.state().mapPlane = 'atlas12';
                deps.state().mapView = b.dataset.view;
                syncMapsFromState();
            });
        }

        // + Add Spot mode toggle
        const addBtn = $('#btn-add-spot');
        addBtn.addEventListener('click', () => {
            addSpotMode = !addSpotMode;
            addBtn.classList.toggle('on', addSpotMode);
            genreMap.setAddSpotMode(addSpotMode);
            instMap.setAddSpotMode(addSpotMode);
            deps.status.ok(addSpotMode ? 'Add Spot ON — each click adds a new spot' : 'Move mode — drag spots or double-click to add');
        });

        // Clear per-map buttons (clears the currently viewed plane on that map)
        $('#btn-clear-genres').addEventListener('click', () => {
            setGenreListForPlane(deps.state(), activePlaneKey(), []);
            syncMapsFromState(); scheduleLive(true);
        });
        $('#btn-clear-insts').addEventListener('click', () => {
            setInstListForPlane(deps.state(), activePlaneKey(), []);
            syncMapsFromState(); scheduleLive(true);
        });

        // Genre <-> Instrument slot balance fader
        $('#fader-balance').addEventListener('input', (e) => {
            deps.state().instBalance = parseFloat(e.target.value);
            updateMixReadout();
            scheduleLive(false);
        });

        // Plane switcher (Main | Deep | Free) — pure non-destructive view switch, NEVER jumps audio!
        for (const b of document.querySelectorAll('#plane-pills button')) {
            b.addEventListener('click', () => {
                deps.state().mapPlane = b.dataset.plane;
                syncMapsFromState();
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
                // Not on either map: place it as a typed sound.
                const placed = hit || deps.onPinTextAnchor(q, 'text', { fromSearch: true });
                if (placed) {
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

        // Random & Reset (acts on currently viewed layer)
        $('#btn-random-point').addEventListener('click', () => {
            const st = deps.state();
            if (st.mapView === 'pad') { cornerPad.randomCorners(); return; }
            const pk = activePlaneKey();
            const rc = randomCoords(Math.random, 1.75);
            const sp = [{ id: 'rnd-' + Date.now(), coords: rc, snapped: null, weight: 1.0, color: SPOT_PALETTE[0] }];
            if (pk === 'raw') {
                st.freeSpots = sp;
            } else if (st.mapView === 'instruments') {
                setInstListForPlane(st, pk, sp);
            } else {
                setGenreListForPlane(st, pk, sp);
                syncLegacyCoords();
            }
            st.soloAnchor = false;
            syncMapsFromState();
            scheduleLive(true);
        });
        $('#btn-pads-reset').addEventListener('click', () => {
            const st = deps.state();
            if (st.mapView === 'pad') { cornerPad.moveTo(0.5, 0.5); return; }
            const pk = activePlaneKey();
            if (pk === 'raw') {
                st.freeSpots = [];
            } else if (pk === 'atlas34') {
                if (st.mapView === 'instruments') st.instDeepSpots = [];
                else if (st.mapView === 'both') { st.genreDeepSpots = []; st.instDeepSpots = []; }
                else st.genreDeepSpots = [];
            } else if (st.mapView === 'instruments') {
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
        for (const b of document.querySelectorAll('#cot-mode button')) {
            b.addEventListener('click', () => {
                deps.state().cot = b.dataset.cot;
                syncFromState();
                deps.onSurfaceChanged({ userAction: true, songsOnly: true });
            });
        }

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
            if (cornerPad) cornerPad.setOnAir(!!(genreCoords || instCoords));
        },
        setEta(state) {
            if (genreMap) genreMap.setEta(state);
            if (instMap) instMap.setEta(state);
            if (cornerPad) cornerPad.setEta(state);
        },
        snapToGenre(name, asAdd) { return genreMap ? genreMap.snapOrAddLandmark(name, !!asAdd) : false; },
        snapToInstrument(name, asAdd) { return instMap ? instMap.snapOrAddLandmark(name, asAdd !== false) : false; },
        redrawMap() {
            if (genreMap) genreMap.redraw();
            if (instMap) instMap.redraw();
            if (cornerPad && deps.state().mapView === 'pad') cornerPad.redraw();
        },
        redrawMapsIfResized() {
            if (genreMap) genreMap.redrawIfResized();
            if (instMap) instMap.redrawIfResized();
            if (cornerPad && deps.state().mapView === 'pad') cornerPad.redrawIfResized();
        },
        maps() { return { genres: genreMap, instruments: instMap, pad: cornerPad }; },
    };
}
