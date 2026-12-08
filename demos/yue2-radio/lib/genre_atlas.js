// YuE2-3B Dual Embedding Atlas — Genres & Musical Instruments.
//
// Projects both known music genres AND musical instruments directly through
// YuE2-3B's own `model.embed_tokens` (`yue.embedTags(label, 12)`), computing
// orthonormal PCA maps via cyclic Jacobi eigendecomposition.
//
// Multi-spot + Dual-Map Slot Fusion:
//   - Any number of spots (1..6) can be placed on the Genre Map and/or Instrument Map.
//   - Each spot compiles its faithful [12, 2048] embedding (exact embedTags if snapped
//     to a landmark, or smooth Gaussian neighborhood blend + PCA offset in open space).
//   - When both Genres and Instruments are active, YuE2's 12 [Tags] token slots are
//     partitioned cleanly (just like YuE2's training "[Tags] genre..., instrument..."
//     sequence!) and RMS-norm-matched so AR & NAR layers attend to both independently
//     without smearing them together.

import { getEmbedBasis, buildTagEmbeds, formatCoords } from "./embed_surface.js";
import { GENRE_FAMILIES, INSTRUMENT_FAMILIES, GENRE_LANDMARKS, INSTRUMENT_LANDMARKS } from "./landmarks.js";

const HIDDEN = 2048;
const SLOTS = 12;
const NUM_PCS = 8;

export const SPOT_PALETTE = Object.freeze([
    '#e6a23c', // 1 amber
    '#4fd1a5', // 2 mint
    '#5ad1ff', // 3 cyan
    '#c084fc', // 4 violet
    '#f2777a', // 5 coral
    '#f6c177', // 6 gold
]);

function landmarksFor(kind) {
    return kind === 'instruments'
        ? { list: INSTRUMENT_LANDMARKS, families: INSTRUMENT_FAMILIES, posFam: 'synths', negFam: 'strings', yPos: 'keys', yNeg: 'drums' }
        : { list: GENRE_LANDMARKS, families: GENRE_FAMILIES, posFam: 'electronic', negFam: 'acoustic', yPos: 'ambient', yNeg: 'rock' };
}

function jacobi(Ain, n) {
    const A = Float64Array.from(Ain);
    const V = new Float64Array(n * n);
    for (let i = 0; i < n; i++) V[i * n + i] = 1;
    for (let sweep = 0; sweep < 90; sweep++) {
        let off = 0;
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i * n + j] * A[i * n + j];
        if (off < 1e-14) break;
        for (let p = 0; p < n; p++) {
            for (let q = p + 1; q < n; q++) {
                const apq = A[p * n + q];
                if (Math.abs(apq) < 1e-15) continue;
                const phi = 0.5 * Math.atan2(2 * apq, A[q * n + q] - A[p * n + p]);
                const c = Math.cos(phi), s = Math.sin(phi);
                for (let r = 0; r < n; r++) { const x = A[r * n + p], y = A[r * n + q]; A[r * n + p] = c * x - s * y; A[r * n + q] = s * x + c * y; }
                for (let r = 0; r < n; r++) { const x = A[p * n + r], y = A[q * n + r]; A[p * n + r] = c * x - s * y; A[q * n + r] = s * x + c * y; }
                for (let r = 0; r < n; r++) { const x = V[r * n + p], y = V[r * n + q]; V[r * n + p] = c * x - s * y; V[r * n + q] = s * x + c * y; }
            }
        }
    }
    return { eig: Array.from({ length: n }, (_, i) => A[i * n + i]), V };
}

function meanPoolEmbed(embed12x2048) {
    const slots = Math.max(1, Math.floor(embed12x2048.length / HIDDEN));
    const m = new Float32Array(HIDDEN);
    const inv = 1 / slots;
    for (let r = 0; r < slots; r++) {
        const off = r * HIDDEN;
        for (let j = 0; j < HIDDEN; j++) m[j] += embed12x2048[off + j] * inv;
    }
    return m;
}

/** Resample a [srcSlots, H] embedding cleanly into [dstSlots, H] rows (RMS-preserved). */
function resampleSlots(src, dstSlots, targetRms) {
    const srcSlots = Math.max(1, Math.floor(src.length / HIDDEN));
    const out = new Float32Array(dstSlots * HIDDEN);
    for (let r = 0; r < dstSlots; r++) {
        const pos = dstSlots === 1 ? (srcSlots - 1) * 0.5 : (r * (srcSlots - 1)) / (dstSlots - 1);
        const i0 = Math.min(srcSlots - 1, Math.floor(pos));
        const i1 = Math.min(srcSlots - 1, i0 + 1);
        const w1 = pos - i0, w0 = 1 - w1;
        const o0 = i0 * HIDDEN, o1 = i1 * HIDDEN, od = r * HIDDEN;
        let ss = 0;
        for (let j = 0; j < HIDDEN; j++) {
            const v = w0 * src[o0 + j] + w1 * src[o1 + j];
            out[od + j] = v;
            ss += v * v;
        }
        const cur = Math.sqrt(ss);
        if (cur > 1e-8 && targetRms > 0) {
            const sc = targetRms / cur;
            for (let j = 0; j < HIDDEN; j++) out[od + j] *= sc;
        }
    }
    return out;
}

export function createFallbackAtlas(kind = 'genres') {
    const basis = getEmbedBasis();
    const cfg = landmarksFor(kind);
    const K = NUM_PCS;
    const mean = Float32Array.from(basis.mean);
    const comps = basis.pcs.slice(0, K).map((v) => Float32Array.from(v));
    const std = new Array(K).fill(0.55);
    const range = Array.from({ length: K }, () => [-2.0, 2.0]);

    const points = cfg.list.map((g, idx) => {
        const coords = new Float64Array(K);
        coords[0] = g.fx;
        coords[1] = g.fy;
        coords[2] = Math.sin(idx * 1.7) * 1.1;
        coords[3] = Math.cos(idx * 2.3) * 1.1;
        coords[4] = Math.sin(idx * 0.9 + 1.2) * 0.8;
        coords[5] = Math.cos(idx * 1.3 + 0.5) * 0.8;
        const famMeta = cfg.families[g.fam] || Object.values(cfg.families)[0];
        return { name: g.name, fam: g.fam, color: famMeta.hex, rgb: famMeta.rgb, coords, embed: null };
    });

    return {
        kind,
        families: cfg.families,
        liveModel: false,
        dim: HIDDEN,
        slots: SLOTS,
        targetRms: basis.targetRms || 0.85,
        k: K,
        mean, comps, std, range,
        varExplained: [0.24, 0.16, 0.11, 0.09, 0.07, 0.06, 0.05, 0.04],
        points,
    };
}

export function buildAtlasFromModel(yue, kind = 'genres') {
    if (!yue || !yue.loaded || typeof yue.embedTags !== 'function') return createFallbackAtlas(kind);
    const basis = getEmbedBasis();
    const cfg = landmarksFor(kind);
    const N = cfg.list.length;
    const embeds = new Array(N);
    const pooled = new Array(N);
    for (let i = 0; i < N; i++) {
        embeds[i] = Float32Array.from(yue.embedTags(cfg.list[i].name, SLOTS));
        pooled[i] = meanPoolEmbed(embeds[i]);
    }

    const mean = new Float32Array(HIDDEN);
    for (let i = 0; i < N; i++) for (let d = 0; d < HIDDEN; d++) mean[d] += pooled[i][d] / N;
    const X = pooled.map((v) => {
        const r = new Float32Array(HIDDEN);
        for (let d = 0; d < HIDDEN; d++) r[d] = v[d] - mean[d];
        return r;
    });

    const G = new Float64Array(N * N);
    let totalVar = 0;
    for (let i = 0; i < N; i++) {
        for (let j = i; j < N; j++) {
            let s = 0;
            const xi = X[i], xj = X[j];
            for (let d = 0; d < HIDDEN; d++) s += xi[d] * xj[d];
            G[i * N + j] = G[j * N + i] = s;
        }
        totalVar += Math.max(0, G[i * N + i]);
    }

    const { eig, V } = jacobi(G, N);
    const order = Array.from({ length: N }, (_, i) => i).sort((a, b) => eig[b] - eig[a]);
    const K = Math.min(NUM_PCS, N - 1);
    const comps = [], std = [], range = [], varExplained = [];
    const allCoords = Array.from({ length: N }, () => new Float64Array(K));

    for (let a = 0; a < K; a++) {
        const q = order[a];
        const comp = new Float32Array(HIDDEN);
        for (let i = 0; i < N; i++) {
            const u = V[i * N + q], xi = X[i];
            for (let d = 0; d < HIDDEN; d++) comp[d] += u * xi[d];
        }
        let nrm = 0;
        for (let d = 0; d < HIDDEN; d++) nrm += comp[d] * comp[d];
        nrm = Math.sqrt(nrm) || 1;
        for (let d = 0; d < HIDDEN; d++) comp[d] /= nrm;

        const ev = Math.max(0, eig[q]);
        const sd = Math.sqrt(ev / N) || 1e-4;
        varExplained.push(totalVar > 1e-9 ? ev / totalVar : 0);

        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < N; i++) {
            let dot = 0;
            const xi = X[i];
            for (let d = 0; d < HIDDEN; d++) dot += xi[d] * comp[d];
            const c = dot / sd;
            allCoords[i][a] = c;
            if (c < lo) lo = c;
            if (c > hi) hi = c;
        }
        comps.push(comp); std.push(sd); range.push([lo, hi]);
    }

    const orientAxis = (axis, posFam, negFam) => {
        let pSum = 0, pN = 0, nSum = 0, nN = 0;
        for (let i = 0; i < N; i++) {
            if (cfg.list[i].fam === posFam) { pSum += allCoords[i][axis]; pN++; }
            if (cfg.list[i].fam === negFam) { nSum += allCoords[i][axis]; nN++; }
        }
        if (pN && nN && (pSum / pN) < (nSum / nN)) {
            for (let d = 0; d < HIDDEN; d++) comps[axis][d] = -comps[axis][d];
            for (let i = 0; i < N; i++) allCoords[i][axis] = -allCoords[i][axis];
            const [lo, hi] = range[axis];
            range[axis] = [-hi, -lo];
        }
    };
    orientAxis(0, cfg.posFam, cfg.negFam);
    orientAxis(1, cfg.yPos, cfg.yNeg);

    const points = cfg.list.map((g, i) => {
        const famMeta = cfg.families[g.fam] || Object.values(cfg.families)[0];
        return { name: g.name, fam: g.fam, color: famMeta.hex, rgb: famMeta.rgb, coords: allCoords[i], embed: embeds[i] };
    });

    return {
        kind,
        families: cfg.families,
        liveModel: true,
        dim: HIDDEN,
        slots: SLOTS,
        targetRms: basis.targetRms || 0.85,
        k: K,
        mean, comps, std, range, varExplained, points,
    };
}

export function projectEmbedToAtlas(atlas, embed12x2048) {
    if (!atlas || !embed12x2048 || embed12x2048.length < HIDDEN) return new Float64Array(NUM_PCS);
    const pooled = meanPoolEmbed(embed12x2048);
    const out = new Float64Array(atlas.k);
    for (let a = 0; a < atlas.k; a++) {
        const comp = atlas.comps[a];
        let dot = 0;
        for (let d = 0; d < HIDDEN; d++) dot += (pooled[d] - atlas.mean[d]) * comp[d];
        const v = dot / (atlas.std[a] || 1);
        const [lo, hi] = atlas.range[a];
        const lim = Math.max(Math.abs(lo), Math.abs(hi), 2.0) * 1.4;
        out[a] = Math.max(-lim, Math.min(lim, v));
    }
    return out;
}

const pooledCache = new WeakMap();   // landmark point → its mean-pooled embed

function centeredCosine(a, b, center) {
    let dot = 0, na = 0, nb = 0;
    for (let d = 0; d < HIDDEN; d++) {
        const x = a[d] - center[d], y = b[d] - center[d];
        dot += x * y; na += x * x; nb += y * y;
    }
    return dot / (Math.sqrt(na * nb) || 1);
}

/**
 * Which map a typed sound belongs on: 'instruments' or 'genres'. A name that
 * matches landmarks on one map only decides it; otherwise the side of the two
 * clouds the embedding falls on: its mean cosine to every landmark of each map,
 * centred on both maps' shared mean. (Measured on 28 typed words, that misses
 * only folk genres beside world instruments: sea shanty, polka, mariachi.)
 */
export function pickAtlasForEmbed(genres, instruments, embed12x2048, text) {
    const norm = (s) => s.toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    const t = norm(text || '');
    const named = (atlas) => !!(atlas && t && atlas.points.some((p) => {
        const n = norm(p.name);
        return n === t || (t.length >= 3 && (n.includes(t) || t.includes(n)));
    }));
    const inInst = named(instruments), inGenre = named(genres);
    if (inInst !== inGenre) return inInst ? 'instruments' : 'genres';
    if (!genres || !instruments || !genres.liveModel || !instruments.liveModel || !embed12x2048) return 'genres';
    const q = meanPoolEmbed(embed12x2048);
    const center = new Float32Array(HIDDEN);
    for (let d = 0; d < HIDDEN; d++) center[d] = 0.5 * (genres.mean[d] + instruments.mean[d]);
    const score = (atlas) => {
        let sum = 0, n = 0;
        for (const p of atlas.points) {
            if (!p.embed) continue;
            let pooled = pooledCache.get(p);
            if (!pooled) { pooled = meanPoolEmbed(p.embed); pooledCache.set(p, pooled); }
            sum += centeredCosine(q, pooled, center);
            n++;
        }
        return n ? sum / n : 0;
    };
    return score(instruments) > score(genres) ? 'instruments' : 'genres';
}

export function atlasNeighborhood(atlas, coords, planeAxes = [0, 1], maxItems = 6) {
    if (!atlas || !atlas.points.length) return [];
    const [ax, ay] = planeAxes;
    const [x0, x1] = atlas.range[ax] || [-2, 2];
    const [y0, y1] = atlas.range[ay] || [-2, 2];
    const span = Math.hypot(x1 - x0, y1 - y0) || 4;
    const sigma = span * 0.15;
    const twoSig2 = 2 * sigma * sigma;

    const scored = [];
    for (let i = 0; i < atlas.points.length; i++) {
        const p = atlas.points[i];
        const dx = (coords[ax] || 0) - p.coords[ax];
        const dy = (coords[ay] || 0) - p.coords[ay];
        const d2 = dx * dx + dy * dy;
        let extra = 0;
        for (let k = 0; k < atlas.k; k++) {
            if (k === ax || k === ay) continue;
            const dk = (coords[k] || 0) - p.coords[k];
            extra += dk * dk * 0.06;
        }
        scored.push({ index: i, point: p, dist2D: Math.sqrt(d2), weight: Math.exp(-(d2 + extra) / twoSig2) });
    }
    scored.sort((a, b) => a.dist2D - b.dist2D);
    const top = scored.slice(0, maxItems);
    let sumW = 0;
    for (const t of top) sumW += t.weight;
    if (sumW < 1e-9) { top[0].weight = 1; sumW = 1; }
    for (const t of top) { t.share = t.weight / sumW; t.pct = Math.round(t.share * 100); }
    return top;
}

export function formatAtlasMix(atlas, coords, snappedName, planeAxes = [0, 1]) {
    if (snappedName) return snappedName;
    const nb = atlasNeighborhood(atlas, coords, planeAxes, 3).filter((x) => x.pct >= 14);
    if (!nb.length) return 'open manifold';
    if (nb.length === 1 || nb[0].pct >= 84) return nb[0].point.name;
    return nb.map((x) => `${x.pct}% ${x.point.name}`).join(' · ');
}

export function spotLabel(atlas, spot, planeAxes = [0, 1]) {
    if (!spot) return '';
    if (spot.snapped) return spot.snapped;
    const nb = atlasNeighborhood(atlas, spot.coords || [0, 0, 0, 0, 0, 0, 0, 0], planeAxes, 2);
    if (!nb.length) return 'open point';
    if (nb.length === 1 || nb[0].pct >= 72) return nb[0].point.name;
    return `${nb[0].point.name} × ${nb[1].point.name}`;
}

export function spotsCentroid(spots) {
    const active = (spots || []).filter((s) => s && !s.muted && (s.weight == null || s.weight > 0.005));
    const out = new Float64Array(NUM_PCS);
    if (!active.length) return out;
    let tot = 0;
    for (const s of active) tot += (s.weight != null ? s.weight : 1);
    for (const s of active) {
        const w = (s.weight != null ? s.weight : 1) / (tot || 1);
        for (let k = 0; k < NUM_PCS; k++) out[k] += w * ((s.coords && s.coords[k]) || 0);
    }
    return out;
}

/** Compile ONE map spot into an RMS-matched [12, 2048] Float32Array. */
export function compileSpotEmbed(atlas, spot, rng, opts) {
    const o = opts || {};
    const plane = o.planeAxes || [0, 1];
    const rand = rng || Math.random;
    const K = atlas.slots || SLOTS;
    const H = atlas.dim || HIDDEN;
    const rms = atlas.targetRms || 0.85;
    const driftAmt = !o.noDrift && o.drift > 0.005 ? o.drift : 0;

    const eff = new Float64Array(atlas.k);
    for (let k = 0; k < atlas.k; k++) {
        let v = Number(spot.coords && spot.coords[k]) || 0;
        if (driftAmt > 0.001) {
            const u1 = Math.max(1e-6, rand()), u2 = rand();
            v += Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2) * driftAmt * 0.45;
        }
        eff[k] = v;
    }

    const snapped = driftAmt < 0.001 && spot.snapped
        ? atlas.points.find((p) => p.name === spot.snapped)
        : null;

    const out = new Float32Array(K * H);
    if (spot.embed && spot.embed.length === K * H) {
        // A typed sound (corner_pad.js): the model's own embedding of its words.
        out.set(spot.embed);
    } else if (atlas.liveModel && snapped && snapped.embed) {
        out.set(snapped.embed);
    } else if (atlas.liveModel) {
        const nb = atlasNeighborhood(atlas, eff, plane, 6);
        const centroidCoords = new Float64Array(atlas.k);
        for (const item of nb) {
            const w = item.share, e = item.point.embed;
            if (!e) continue;
            for (let i = 0; i < K * H; i++) out[i] += w * e[i];
            for (let a = 0; a < atlas.k; a++) centroidCoords[a] += w * item.point.coords[a];
        }
        for (let a = 0; a < atlas.k; a++) {
            const delta = (eff[a] - centroidCoords[a]) * (atlas.std[a] || 0.5) * 0.72;
            if (Math.abs(delta) < 1e-5) continue;
            const comp = atlas.comps[a];
            for (let r = 0; r < K; r++) {
                const off = r * H;
                for (let j = 0; j < H; j++) out[off + j] += delta * comp[j];
            }
        }
    } else {
        const row = new Float32Array(H);
        for (let j = 0; j < H; j++) row[j] = atlas.mean[j];
        for (let a = 0; a < atlas.k; a++) {
            const s = eff[a] * 0.55 * rms;
            if (Math.abs(s) < 1e-5) continue;
            const comp = atlas.comps[a];
            for (let j = 0; j < H; j++) row[j] += s * comp[j];
        }
        for (let r = 0; r < K; r++) out.set(row, r * H);
    }

    for (let r = 0; r < K; r++) {
        const off = r * H;
        let ss = 0;
        for (let j = 0; j < H; j++) ss += out[off + j] * out[off + j];
        const cur = Math.sqrt(ss);
        if (cur > 1e-8) {
            const sc = rms / cur;
            for (let j = 0; j < H; j++) out[off + j] *= sc;
        }
    }
    return { embed: out, effCoords: Array.from(eff), label: spotLabel(atlas, Object.assign({}, spot, { coords: eff }), plane) };
}

/**
 * Compile multiple spots on ONE atlas into `slotCount` RMS-matched rows:
 *   - 1 spot: resamples its faithful [12, H] tensor into `slotCount` rows.
 *   - 2..6 spots: allocates dedicated slot chunks proportionally to spot weights when
 *     possible (so distinct instruments/genres stay razor-crisp in self-attention!) AND
 *     blends remaining fractional weight smoothly across all slots.
 */
function compileMultiSpotSlots(atlas, entries, slotCount, rng, opts) {
    // entries: [{ spot, planeAxes }] — allows Main ([0,1]) and Deep ([2,3]) spots to blend together!
    const active = (entries || []).filter((e) => e && e.spot && !e.spot.muted && (e.spot.weight == null ? 1 : e.spot.weight) > 0.005);
    if (!active.length || slotCount <= 0) return null;
    const rms = atlas.targetRms || 0.85;

    let totW = 0;
    const compiled = active.map((e) => {
        const s = e.spot;
        const w = s.weight == null ? 1 : s.weight;
        totW += w;
        const c = compileSpotEmbed(atlas, s, rng, Object.assign({}, opts, { planeAxes: e.planeAxes || [0, 1] }));
        return { spot: s, w, embed: c.embed, label: c.label, coords: c.effCoords };
    });

    // Weighted blended [12, H] average (smooth continuous response for every weight change!)
    const blended12 = new Float32Array(SLOTS * HIDDEN);
    for (const item of compiled) {
        const share = item.w / (totW || 1);
        for (let i = 0; i < SLOTS * HIDDEN; i++) blended12[i] += share * item.embed[i];
    }

    const out = new Float32Array(slotCount * HIDDEN);
    if (compiled.length === 1 || slotCount < compiled.length) {
        out.set(resampleSlots(blended12, slotCount, rms));
    } else {
        // Hybrid slot-partitioning: each spot gets its own proportional slice of slots
        // mixed 75% pure spot + 25% group blend so every distinct instrument/genre stays
        // sharply audible while weight faders still sweep smoothly and continuously!
        let remaining = slotCount;
        const counts = compiled.map((item, idx) => {
            if (idx === compiled.length - 1) return Math.max(1, remaining);
            const n = Math.max(1, Math.min(remaining - (compiled.length - 1 - idx), Math.round((item.w / (totW || 1)) * slotCount)));
            remaining -= n;
            return n;
        });
        const blendResampled = resampleSlots(blended12, slotCount, rms);
        let cursor = 0;
        for (let i = 0; i < compiled.length; i++) {
            const n = counts[i];
            const pure = resampleSlots(compiled[i].embed, n, rms);
            const share = compiled[i].w / (totW || 1);
            // Higher weight spots stay purer; low-weight spots fade smoothly into the blend
            const purity = Math.min(0.85, 0.35 + share * 0.9);
            for (let r = 0; r < n; r++) {
                const od = (cursor + r) * HIDDEN;
                const op = r * HIDDEN;
                let ss = 0;
                for (let j = 0; j < HIDDEN; j++) {
                    const v = purity * pure[op + j] + (1 - purity) * blendResampled[od + j];
                    out[od + j] = v;
                    ss += v * v;
                }
                const cur = Math.sqrt(ss);
                if (cur > 1e-8) {
                    const sc = rms / cur;
                    for (let j = 0; j < HIDDEN; j++) out[od + j] *= sc;
                }
            }
            cursor += n;
        }
    }

    const parts = compiled.map((x) => {
        const pct = Math.round((x.w / (totW || 1)) * 100);
        return compiled.length === 1 ? x.label : `${x.label} ${pct}%`;
    });
    return {
        slots: out,
        label: parts.join(' + '),
        shortNames: compiled.map((x) => x.label),
        centroid: Array.from(spotsCentroid(active.map((e) => e.spot))),
        count: compiled.length,
        totalWeight: totW,
    };
}

/**
 * Compile independent Main (PC1xPC2), Deep (PC3xPC4), Instrument (Main+Deep),
 * Free Space (raw embed_tokens), and Pinned Anchors simultaneously into a single
 * RMS-matched [12, 2048] `tagEmbeds` tensor! Switching views never alters the sound.
 */
export function buildDualAtlasTagEmbeds(genreAtlas, instAtlas, state, rng, opts) {
    const o = opts || {};
    const drift = !o.noDrift ? (Number(state.drift) || 0) : 0;
    const rms = (genreAtlas && genreAtlas.targetRms) || 0.85;

    const gMainRaw = Array.isArray(state.genreSpots)
        ? state.genreSpots
        : (state.coords ? [{ id: 'g0', coords: state.coords, snapped: state.snappedGenre || null, weight: 1 }] : []);
    const gDeepRaw = Array.isArray(state.genreDeepSpots) ? state.genreDeepSpots : [];
    const iMainRaw = Array.isArray(state.instSpots) ? state.instSpots : [];
    const iDeepRaw = Array.isArray(state.instDeepSpots) ? state.instDeepSpots : [];
    const freeRaw = (Array.isArray(state.freeSpots) ? state.freeSpots : [])
        .filter((s) => s && !s.muted && (s.weight == null ? 1 : s.weight) > 0.005);

    const gEntries = [
        ...gMainRaw.map((spot) => ({ spot, planeAxes: [0, 1] })),
        ...gDeepRaw.map((spot) => ({ spot, planeAxes: [2, 3] })),
    ].filter((e) => e.spot && !e.spot.muted && (e.spot.weight == null ? 1 : e.spot.weight) > 0.005);

    const iEntries = [
        ...iMainRaw.map((spot) => ({ spot, planeAxes: [0, 1] })),
        ...iDeepRaw.map((spot) => ({ spot, planeAxes: [2, 3] })),
    ].filter((e) => e.spot && !e.spot.muted && (e.spot.weight == null ? 1 : e.spot.weight) > 0.005);

    const hasG = gEntries.length > 0 && !!genreAtlas;
    const hasI = iEntries.length > 0 && !!instAtlas;
    const hasFree = freeRaw.length > 0;

    // Partition YuE2's 12 [Tags] slots cleanly between Genre (Main+Deep) & Instrument (Main+Deep)!
    let gSlots = 0, iSlots = 0;
    if (hasG && hasI) {
        const bal = Math.max(0.15, Math.min(0.85, state.instBalance != null ? Number(state.instBalance) : 0.45));
        iSlots = Math.max(2, Math.min(SLOTS - 2, Math.round(SLOTS * bal)));
        gSlots = SLOTS - iSlots;
    } else if (hasG) {
        gSlots = SLOTS;
    } else if (hasI) {
        iSlots = SLOTS;
    }

    const gRes = hasG ? compileMultiSpotSlots(genreAtlas, gEntries, gSlots, rng, { drift, noDrift: o.noDrift }) : null;
    const iRes = hasI ? compileMultiSpotSlots(instAtlas, iEntries, iSlots, rng, { drift: drift * 0.4, noDrift: o.noDrift }) : null;

    const mapBase = new Float32Array(SLOTS * HIDDEN);
    let offset = 0;
    if (gRes) { mapBase.set(gRes.slots, offset * HIDDEN); offset += gSlots; }
    if (iRes) { mapBase.set(iRes.slots, offset * HIDDEN); offset += iSlots; }

    // Compile independent Free Space (raw unsupervised embed_tokens) layer and blend smoothly!
    let freeLabel = '';
    if (hasFree) {
        const freeSum = new Float32Array(SLOTS * HIDDEN);
        let freeW = 0;
        for (const fs of freeRaw) {
            const w = fs.weight == null ? 1 : fs.weight;
            freeW += w;
            const builtF = buildTagEmbeds({ coords: fs.coords, drift: 0, anchors: [] }, rng, { noDrift: true });
            for (let i = 0; i < SLOTS * HIDDEN; i++) freeSum[i] += w * builtF.tagEmbeds[i];
        }
        if (freeW > 0) for (let i = 0; i < SLOTS * HIDDEN; i++) freeSum[i] /= freeW;
        freeLabel = freeRaw.length === 1 ? formatCoords(freeRaw[0].coords) : `${freeRaw.length} raw pts`;

        if (offset === 0) {
            mapBase.set(freeSum);
            offset = SLOTS;
        } else {
            const atlasW = (gRes ? gRes.totalWeight : 0) + (iRes ? iRes.totalWeight : 0);
            const share = Math.max(0.15, Math.min(0.65, freeW / (freeW + Math.max(1, atlasW))));
            for (let i = 0; i < SLOTS * HIDDEN; i++) {
                mapBase[i] = (1 - share) * mapBase[i] + share * freeSum[i];
            }
        }
    }

    if (offset === 0 && genreAtlas) {
        const fb = compileSpotEmbed(genreAtlas, { coords: [0, 0, 0, 0, 0, 0, 0, 0], snapped: null }, rng, { planeAxes: [0, 1], noDrift: true });
        mapBase.set(fb.embed);
    }

    // Mix with any Pinned Audio/Text Anchors
    const activeAnchors = (state.anchors || []).filter(
        (a) => a && a.embed && a.embed.length === SLOTS * HIDDEN && (a.weight || 0) > 0.005
    );
    const out = new Float32Array(SLOTS * HIDDEN);
    if (activeAnchors.length > 0) {
        let anchorW = 0;
        for (const a of activeAnchors) anchorW += a.weight;
        const mapWeight = state.soloAnchor ? 0 : Math.max(0.25, 1.0 - Math.min(0.75, anchorW * 0.45));
        const total = anchorW + mapWeight;
        for (let i = 0; i < SLOTS * HIDDEN; i++) {
            let v = (mapWeight / total) * mapBase[i];
            for (const a of activeAnchors) v += (a.weight / total) * a.embed[i];
            out[i] = v;
        }
    } else {
        out.set(mapBase);
    }

    // Final per-slot RMS norm lock onto YuE2's embed_tokens manifold
    for (let r = 0; r < SLOTS; r++) {
        const off = r * HIDDEN;
        let ss = 0;
        for (let j = 0; j < HIDDEN; j++) ss += out[off + j] * out[off + j];
        const cur = Math.sqrt(ss);
        if (cur > 1e-8) {
            const sc = rms / cur;
            for (let j = 0; j < HIDDEN; j++) out[off + j] *= sc;
        }
    }

    const parts = [];
    // The corner pad's spots (corner_pad.js) read as shares of the whole mix,
    // the way the pad shows them.
    const padSpots = [...gEntries, ...iEntries].map((e) => e.spot);
    if (padSpots.length && padSpots.every((s) => /^pad-\d$/.test(s.id || ''))) {
        let tot = 0;
        for (const s of padSpots) tot += s.weight == null ? 1 : s.weight;
        parts.push(padSpots.slice()
            .sort((a, b) => b.weight - a.weight)
            .map((s) => padSpots.length === 1 ? s.snapped : `${Math.round((s.weight / (tot || 1)) * 100)}% ${s.snapped}`)
            .join(' · '));
    } else {
        if (gRes) parts.push(gRes.label);
        if (iRes) parts.push('♪ ' + iRes.label);
    }
    if (freeLabel) parts.push('✦ ' + freeLabel);
    const label = parts.join('  ·  ') || 'open manifold';

    return {
        tagEmbeds: out,
        coords: gRes ? gRes.centroid : (iRes ? iRes.centroid : [0, 0, 0, 0, 0, 0, 0, 0]),
        instCoords: iRes ? iRes.centroid : null,
        label,
        genreLabel: gRes ? gRes.label : '',
        instLabel: iRes ? iRes.label : '',
        freeLabel,
        genreNames: gRes ? gRes.shortNames : [],
        instNames: iRes ? iRes.shortNames : [],
        genreSlots: gSlots,
        instSlots: iSlots,
        anchorCount: activeAnchors.length,
    };
}

/** Backward-compatible single-atlas wrapper. */
export function buildAtlasTagEmbeds(atlas, state, rng, opts) {
    return buildDualAtlasTagEmbeds(atlas, null, state, rng, opts);
}
