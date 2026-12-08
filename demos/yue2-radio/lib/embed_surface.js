// Direct YuE2 Embedding-Layer Manifold & Anchor Engine (zero authored prompts).
//
// Operates directly on [K, 2048] continuous tensors injected into YuE2-3B's
// [Tags] slot before Layer 0 (`tagEmbeds`), using:
//   - bro.music.embedBasis: unsupervised mean + PC1..PC8 of model.embed_tokens.weight
//   - Pinned Track / Prompt Anchors: real [12, 2048] embeddings from yue.embedCodecs()
//     or yue.embedTags(), blended smoothly with RMS norm matching
//   - Drift radius: controlled random walk on the 8D embedding manifold per track

import { prefStore } from "/lib/kit/prefs.js";

const HIDDEN = 2048;
const SLOTS = 12;
const PC_STEP = 0.65; // verified clean span in probe_embed_pcs.py (lat_norm 8.1..9.3)

// Empirical probe summaries from yue2-research/tables/embed_pcs.md (observed acoustic behavior, not authored tags)
export const EMBED_AXES = [
    { pc: 0, id: 'pc1', label: 'PC1', span: 0.57, hint: 'Embedding PC1 (CLAP span 0.57 · centroid/percussion shift)' },
    { pc: 1, id: 'pc2', label: 'PC2', span: 0.73, hint: 'Embedding PC2 (CLAP span 0.73 · onset/density shift)' },
    { pc: 2, id: 'pc3', label: 'PC3', span: 0.33, hint: 'Embedding PC3 (CLAP span 0.33 · low-end/loudness shift)' },
    { pc: 3, id: 'pc4', label: 'PC4', span: 0.64, hint: 'Embedding PC4 (CLAP span 0.64 · rhythmic/low-end shift)' },
    { pc: 4, id: 'pc5', label: 'PC5', span: 0.98, hint: 'Embedding PC5 (CLAP span 0.98 · widest dynamic/timbral span)' },
    { pc: 5, id: 'pc6', label: 'PC6', span: 0.62, hint: 'Embedding PC6 (CLAP span 0.62 · bass-weight/brightness shift)' },
    { pc: 6, id: 'pc7', label: 'PC7', span: 0.45, hint: 'Embedding PC7 (CLAP span 0.45)' },
    { pc: 7, id: 'pc8', label: 'PC8', span: 0.40, hint: 'Embedding PC8 (CLAP span 0.40)' },
];

let _fallbackBasis = null;
export function getEmbedBasis() {
    if (typeof bro !== 'undefined' && bro.music && bro.music.embedBasis) {
        return bro.music.embedBasis;
    }
    if (!_fallbackBasis) {
        const mean = new Float32Array(HIDDEN);
        mean[0] = 0.85;
        const pcs = [];
        for (let k = 0; k < 8; k++) {
            const v = new Float32Array(HIDDEN);
            v[k + 1] = 1.0;
            pcs.push(v);
        }
        _fallbackBasis = { hidden: HIDDEN, defaultSlots: SLOTS, targetRms: 0.85, mean, pcs };
    }
    return _fallbackBasis;
}

export const DEFAULT_KNOBS = Object.freeze({
    energy: 0,
    texture: 0,
    percussion: 0,
    arrangement: 0,
    density: 0,
    timbre: 0,
    groove: 0,
    valence: 0,
    electronic: 0,
});

export function emptySurfaceState(overrides) {
    const o = overrides || {};
    const coords = Array.isArray(o.coords) && o.coords.length === 8
        ? o.coords.slice(0, 8)
        : [0, 0, 0, 0, 0, 0, 0, 0];
    return Object.assign({
        id: 'surface-' + Date.now(),
        name: 'Open Manifold',
        builtin: false,
        mode: 'flow',            // 'flow' (live map continuous morph) | 'songs'
        coords,                  // legacy / centroid 8 floats along active PC1..PC8
        snappedGenre: null,      // legacy single-spot snap (kept in sync with genreSpots[0])
        genreSpots: Array.isArray(o.genreSpots)
            ? o.genreSpots.map((s) => Object.assign({}, s, { coords: (s.coords || [0, 0, 0, 0, 0, 0, 0, 0]).slice(0, 8) }))
            : [{ id: 'g-0', coords: coords.slice(0, 8), snapped: o.snappedGenre || null, weight: 1.0, color: '#e6a23c' }],
        genreDeepSpots: Array.isArray(o.genreDeepSpots)
            ? o.genreDeepSpots.map((s) => Object.assign({}, s, { coords: (s.coords || [0, 0, 0, 0, 0, 0, 0, 0]).slice(0, 8) }))
            : [],
        instSpots: Array.isArray(o.instSpots)
            ? o.instSpots.map((s) => Object.assign({}, s, { coords: (s.coords || [0, 0, 0, 0, 0, 0, 0, 0]).slice(0, 8) }))
            : [],
        instDeepSpots: Array.isArray(o.instDeepSpots)
            ? o.instDeepSpots.map((s) => Object.assign({}, s, { coords: (s.coords || [0, 0, 0, 0, 0, 0, 0, 0]).slice(0, 8) }))
            : [],
        freeSpots: Array.isArray(o.freeSpots)
            ? o.freeSpots.map((s) => Object.assign({}, s, { coords: (s.coords || [0, 0, 0, 0, 0, 0, 0, 0]).slice(0, 8) }))
            : [],
        instBalance: o.instBalance != null ? Number(o.instBalance) : 0.45,
        mapView: o.mapView || 'genres', // 'pad' | 'genres' | 'instruments' | 'both'
        mapPlane: 'atlas12',     // 'atlas12' (Main) | 'atlas34' (Deep) | 'raw' (Free)
        liveAuto: true,          // live updates on map drag / spot click
        soloAnchor: false,
        drift: 0.35,             // 0..1.2 random radius added per track in Song Radio
        anchors: [],             // [{ id, label, kind, source, weight (0..1), embed: Float32Array(12*2048), coords }]
        promptMode: 'off',       // 'off' | 'override'
        promptText: '',          // optional natural-language override
        vocalMode: 'instrumental',
        vocaliseStyle: 'auto',
        cot: 'full',             // Score: the ABC chord & melody plan each Song Radio track is built on
        knobs: Object.assign({}, DEFAULT_KNOBS, o.knobs || {}),
    }, o, {
        coords,
        knobs: Object.assign({}, DEFAULT_KNOBS, o.knobs || {}),
        pad: o.pad ? JSON.parse(JSON.stringify(o.pad)) : null,
    });
}

export const DEFAULT_SURFACE = emptySurfaceState({
    id: 'open-manifold',
    name: 'Starter pad',
    builtin: true,
    coords: [0, 0, 0, 0, 0, 0, 0, 0],
    // Opens on the Genres map with one spot on synthwave; the spot finds its
    // place on the atlas when the station is shown (surface_ui syncFromState).
    snappedGenre: 'synthwave',
    genreSpots: [{ id: 'g-0', coords: [0, 0, 0, 0, 0, 0, 0, 0], snapped: 'synthwave', weight: 1.0, color: '#e6a23c' }],
    mapView: 'genres',
    mapPlane: 'atlas12',
    liveAuto: true,
    drift: 0.35,
    vocalMode: 'instrumental',
    cot: 'full',
});

/** Generate a fresh random coordinate vector on the 8D embed_tokens hypersphere. */
export function randomCoords(rng, radius = 2.0) {
    const rand = rng || Math.random;
    const raw = new Array(8);
    let ss = 0;
    for (let i = 0; i < 8; i++) {
        // Box-Muller approximate normal
        const u1 = Math.max(1e-6, rand()), u2 = rand();
        const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
        raw[i] = z;
        ss += z * z;
    }
    const norm = Math.sqrt(ss) || 1;
    return raw.map((v) => Math.max(-2.5, Math.min(2.5, Math.round((v / norm) * radius * 100) / 100)));
}

/**
 * Compile surface state (8D PC coordinates + active pinned anchors + optional
 * per-track drift) into an RMS-norm-matched [12, 2048] Float32Array for `tagEmbeds`.
 */
export function buildTagEmbeds(state, rng, opts) {
    const basis = getEmbedBasis();
    const H = basis.hidden || HIDDEN;
    const K = basis.defaultSlots || SLOTS;
    const rms = basis.targetRms || 0.85;
    const useDrift = !(opts && opts.noDrift);
    const driftAmt = useDrift ? Math.max(0, Number(state.drift) || 0) : 0;

    // Effective 8D PC coordinates (surface position + optional Gaussian drift)
    const effCoords = new Array(8);
    const rand = rng || Math.random;
    for (let k = 0; k < 8; k++) {
        let v = Number(state.coords && state.coords[k]) || 0;
        if (driftAmt > 0.001) {
            const u1 = Math.max(1e-6, rand()), u2 = rand();
            const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
            v += z * driftAmt;
        }
        effCoords[k] = Math.max(-3.0, Math.min(3.0, v));
    }

    // Check active pinned anchors with positive weight
    const activeAnchors = (state.anchors || []).filter((a) => a && a.embed && a.embed.length === K * H && (a.weight || 0) > 0.005);
    const out = new Float32Array(K * H);

    if (activeAnchors.length > 0) {
        let totalW = 0;
        for (const a of activeAnchors) totalW += a.weight;
        // Blend anchors proportionally, then apply the 8D PCA surface as a live offset!
        for (let r = 0; r < K; r++) {
            const off = r * H;
            let wantNorm = 0;
            for (const a of activeAnchors) {
                const w = a.weight / totalW;
                let aSs = 0;
                for (let j = 0; j < H; j++) {
                    const val = a.embed[off + j];
                    out[off + j] += w * val;
                    aSs += val * val;
                }
                wantNorm += w * Math.sqrt(aSs);
            }
            // Add 8D PCA manifold delta on top of anchor blend
            for (let k = 0; k < 8; k++) {
                const c = effCoords[k];
                if (Math.abs(c) < 1e-4 || !basis.pcs[k]) continue;
                const pc = basis.pcs[k];
                const scale = c * PC_STEP * rms * 0.65;
                for (let j = 0; j < H; j++) out[off + j] += scale * pc[j];
            }
            // RMS-norm-match each slot row to stay squarely on YuE2's embed_tokens manifold
            let ss = 0;
            for (let j = 0; j < H; j++) ss += out[off + j] * out[off + j];
            const cur = Math.sqrt(ss);
            const target = wantNorm > 0.05 ? wantNorm : rms;
            if (cur > 1e-8) {
                const sc = target / cur;
                for (let j = 0; j < H; j++) out[off + j] *= sc;
            }
        }
    } else {
        // Pure 8D embedding manifold point (zero anchors, zero authored text!)
        const row = new Float32Array(H);
        for (let j = 0; j < H; j++) row[j] = basis.mean[j];
        for (let k = 0; k < 8; k++) {
            const c = effCoords[k];
            if (Math.abs(c) < 1e-4 || !basis.pcs[k]) continue;
            const pc = basis.pcs[k];
            const scale = c * PC_STEP * rms;
            for (let j = 0; j < H; j++) row[j] += scale * pc[j];
        }
        let ss = 0;
        for (let j = 0; j < H; j++) ss += row[j] * row[j];
        const cur = Math.sqrt(ss);
        if (cur > 1e-8) {
            const sc = rms / cur;
            for (let j = 0; j < H; j++) row[j] *= sc;
        }
        for (let r = 0; r < K; r++) out.set(row, r * H);
    }

    return { tagEmbeds: out, coords: effCoords, anchorCount: activeAnchors.length };
}

/** Concise human-readable coordinate readout for track subtitles. */
export function formatCoords(coords) {
    if (!coords || !coords.length) return 'origin';
    const fmt = (v) => (v >= 0 ? '+' : '') + Number(v || 0).toFixed(1);
    return `PC1 ${fmt(coords[0])} · PC2 ${fmt(coords[1])} · PC5 ${fmt(coords[4])} · PC4 ${fmt(coords[3])}`;
}

export function surfaceStore() {
    const prefs = prefStore('yue2-radio.surface.v3', { active: 'open-manifold', custom: [] });
    if (!Array.isArray(prefs.data.custom)) prefs.data.custom = [];

    const hydrate = (s) => {
        // Note: anchors with large Float32Arrays are session-live; serialized presets store coords/drift/knobs/prompt.
        const st = emptySurfaceState(s);
        st.anchors = [];
        return st;
    };

    const all = () => [emptySurfaceState(DEFAULT_SURFACE), ...prefs.data.custom.map(hydrate)];
    const get = (id) => {
        const hit = all().find((s) => s.id === id) || emptySurfaceState(DEFAULT_SURFACE);
        return emptySurfaceState(hit);
    };

    return {
        all,
        get,
        activeId: () => prefs.data.active || 'open-manifold',
        setActive(id) { prefs.set({ active: id }); },
        saveCustom(state) {
            const serialized = {
                id: (!state.id || state.id === 'open-manifold') ? ('surface-' + Date.now()) : state.id,
                name: state.name || 'Saved Point',
                builtin: false,
                mode: state.mode || 'flow',
                coords: (state.coords || [0, 0, 0, 0, 0, 0, 0, 0]).slice(0, 8),
                snappedGenre: state.snappedGenre || null,
                genreSpots: (state.genreSpots || []).map((s) => ({ id: s.id, coords: s.coords.slice(0, 8), snapped: s.snapped || null, weight: s.weight, color: s.color, muted: !!s.muted })),
                genreDeepSpots: (state.genreDeepSpots || []).map((s) => ({ id: s.id, coords: s.coords.slice(0, 8), snapped: s.snapped || null, weight: s.weight, color: s.color, muted: !!s.muted })),
                instSpots: (state.instSpots || []).map((s) => ({ id: s.id, coords: s.coords.slice(0, 8), snapped: s.snapped || null, weight: s.weight, color: s.color, muted: !!s.muted })),
                instDeepSpots: (state.instDeepSpots || []).map((s) => ({ id: s.id, coords: s.coords.slice(0, 8), snapped: s.snapped || null, weight: s.weight, color: s.color, muted: !!s.muted })),
                freeSpots: (state.freeSpots || []).map((s) => ({ id: s.id, coords: s.coords.slice(0, 8), snapped: null, weight: s.weight, color: s.color, muted: !!s.muted })),
                instBalance: state.instBalance != null ? state.instBalance : 0.45,
                mapView: state.mapView || 'genres',
                mapPlane: state.mapPlane || 'atlas12',
                pad: state.pad ? JSON.parse(JSON.stringify(state.pad)) : null,
                liveAuto: state.liveAuto !== false,
                drift: state.drift,
                promptMode: state.promptMode || 'off',
                promptText: state.promptText || '',
                vocalMode: state.vocalMode || 'instrumental',
                vocaliseStyle: state.vocaliseStyle || 'auto',
                cot: state.cot || 'full',
                knobs: Object.assign({}, DEFAULT_KNOBS, state.knobs || {}),
            };
            const list = prefs.data.custom.filter((x) => x.id !== serialized.id);
            list.push(serialized);
            prefs.set({ custom: list, active: serialized.id });
            return emptySurfaceState(Object.assign({}, serialized, { anchors: (state.anchors || []).slice() }));
        },
        deleteCustom(id) {
            const list = prefs.data.custom.filter((x) => x.id !== id);
            const active = prefs.data.active === id ? 'open-manifold' : prefs.data.active;
            prefs.set({ custom: list, active });
        },
    };
}
