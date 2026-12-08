// YuE2-3B Genre Embedding Atlas — Model-Native Musical Cartography.
//
// Projects known musical genres directly through YuE2-3B's own `model.embed_tokens`
// (`yue.embedTags(label, 12)`), then computes an orthonormal musical PCA basis via
// cyclic Jacobi eigendecomposition (inspired by qwen-tts-lab/accent.js, upgraded
// for 2048-D multi-slot music embeddings):
//
//   - Clicking any genre dot uses its exact faithful [12, 2048] embedding (no lossy collapse)
//   - Dragging anywhere smoothly blends nearby real [12, 2048] genre embeddings with a
//     Gaussian kernel + optional PC3..PC8 depth + outer-hull PCA extrapolation + pinned anchors
//   - Every slot row is RMS-norm-matched to YuE2's embed_tokens manifold (targetRms)
//   - Any playing track (`embedCodecs`) or custom text (`embedTags`) projects back onto the
//     exact same musical PCA plane so pinned anchors appear as beacons on the map

import { getEmbedBasis } from "./embed_surface.js";

const HIDDEN = 2048;
const SLOTS = 12;
const NUM_PCS = 8;

// Visual family palette (used only for readable cartographic tinting, never injected as text)
export const FAMILY_COLORS = Object.freeze({
    electronic: { hex: '#e6a23c', rgb: '230, 162, 60',  label: 'Electronic' },
    ambient:    { hex: '#5ad1ff', rgb: '90, 209, 255',  label: 'Ambient / Cinema' },
    groove:     { hex: '#4fd1a5', rgb: '79, 209, 165',  label: 'Jazz / Soul / Groove' },
    hiphop:     { hex: '#c084fc', rgb: '192, 132, 252', label: 'Hip-Hop / Dub' },
    acoustic:   { hex: '#f6c177', rgb: '246, 193, 119', label: 'Acoustic / Classical' },
    rock:       { hex: '#f2777a', rgb: '242, 119, 122', label: 'Rock / Guitar' },
});

// Pure musical genre landmarks — passed verbatim to yue.embedTags(name, 12) when YuE2 loads.
// Fallback (fx, fy) coordinates are used only before YuE2 loads (or in no-model smoke tests).
export const GENRE_LANDMARKS = Object.freeze([
    // Electronic / Club
    { name: 'techno',           fam: 'electronic', fx:  1.45, fy:  1.15 },
    { name: 'dub techno',       fam: 'electronic', fx:  0.85, fy:  0.55 },
    { name: 'house',            fam: 'electronic', fx:  1.35, fy:  0.40 },
    { name: 'deep house',       fam: 'electronic', fx:  0.90, fy:  0.10 },
    { name: 'trance',           fam: 'electronic', fx:  1.70, fy:  0.80 },
    { name: 'synthwave',        fam: 'electronic', fx:  1.10, fy:  0.95 },
    { name: 'electro',          fam: 'electronic', fx:  1.50, fy:  0.05 },
    { name: 'idm',              fam: 'electronic', fx:  0.65, fy:  1.25 },
    { name: 'drum and bass',    fam: 'electronic', fx:  1.65, fy: -0.45 },
    { name: 'breakbeat',        fam: 'electronic', fx:  1.25, fy: -0.55 },

    // Ambient / Cinema
    { name: 'ambient',          fam: 'ambient',    fx: -0.25, fy:  1.55 },
    { name: 'drone',            fam: 'ambient',    fx: -0.65, fy:  1.70 },
    { name: 'downtempo',        fam: 'ambient',    fx:  0.25, fy:  0.90 },
    { name: 'chillout',         fam: 'ambient',    fx:  0.10, fy:  0.50 },
    { name: 'trip-hop',         fam: 'ambient',    fx:  0.30, fy:  0.15 },
    { name: 'minimalism',       fam: 'ambient',    fx: -0.90, fy:  1.20 },
    { name: 'cinematic',        fam: 'ambient',    fx: -1.10, fy:  0.85 },
    { name: 'vaporwave',        fam: 'ambient',    fx:  0.55, fy:  0.65 },

    // Jazz / Soul / Groove
    { name: 'jazz',             fam: 'groove',     fx: -0.55, fy: -0.35 },
    { name: 'nu-jazz',          fam: 'groove',     fx:  0.05, fy: -0.20 },
    { name: 'bossa nova',       fam: 'groove',     fx: -0.85, fy: -0.15 },
    { name: 'latin jazz',       fam: 'groove',     fx: -0.50, fy: -0.85 },
    { name: 'funk',             fam: 'groove',     fx:  0.40, fy: -0.95 },
    { name: 'soul',             fam: 'groove',     fx: -0.15, fy: -0.75 },
    { name: 'disco',            fam: 'groove',     fx:  0.85, fy: -0.70 },
    { name: 'r&b',              fam: 'groove',     fx:  0.15, fy: -0.50 },
    { name: 'city pop',         fam: 'groove',     fx:  0.65, fy: -0.25 },
    { name: 'afrobeat',         fam: 'groove',     fx:  0.10, fy: -1.35 },

    // Hip-Hop / Dub
    { name: 'lo-fi hip hop',    fam: 'hiphop',     fx:  0.55, fy:  0.25 },
    { name: 'boom bap',         fam: 'hiphop',     fx:  0.85, fy: -1.05 },
    { name: 'trap',             fam: 'hiphop',     fx:  1.30, fy: -1.15 },
    { name: 'dub',              fam: 'hiphop',     fx:  0.45, fy:  0.05 },
    { name: 'reggae',           fam: 'hiphop',     fx: -0.15, fy: -1.15 },

    // Acoustic / Classical
    { name: 'classical',        fam: 'acoustic',   fx: -1.55, fy:  0.75 },
    { name: 'orchestral',       fam: 'acoustic',   fx: -1.50, fy:  1.15 },
    { name: 'baroque',          fam: 'acoustic',   fx: -1.75, fy:  0.40 },
    { name: 'piano solo',       fam: 'acoustic',   fx: -1.25, fy:  0.35 },
    { name: 'string quartet',   fam: 'acoustic',   fx: -1.65, fy:  0.05 },
    { name: 'folk',             fam: 'acoustic',   fx: -1.45, fy: -0.55 },
    { name: 'acoustic guitar',  fam: 'acoustic',   fx: -1.30, fy: -0.25 },
    { name: 'flamenco',         fam: 'acoustic',   fx: -1.20, fy: -0.90 },
    { name: 'blues',            fam: 'acoustic',   fx: -0.85, fy: -1.05 },

    // Rock / Guitar
    { name: 'indie rock',       fam: 'rock',       fx: -0.55, fy: -1.40 },
    { name: 'shoegaze',         fam: 'rock',       fx: -0.45, fy:  0.45 },
    { name: 'post-rock',        fam: 'rock',       fx: -0.85, fy:  0.45 },
    { name: 'psychedelic rock', fam: 'rock',       fx: -0.35, fy: -0.05 },
    { name: 'krautrock',        fam: 'rock',       fx:  0.20, fy:  1.25 },
    { name: 'metal',            fam: 'rock',       fx: -0.25, fy: -1.75 },
    { name: 'punk',             fam: 'rock',       fx:  0.30, fy: -1.65 },
]);

// Cyclic Jacobi symmetric eigendecomposition for N x N row-major Gram matrix.
function jacobi(Ain, n) {
    const A = Float64Array.from(Ain);
    const V = new Float64Array(n * n);
    for (let i = 0; i < n; i++) V[i * n + i] = 1;
    for (let sweep = 0; sweep < 90; sweep++) {
        let off = 0;
        for (let i = 0; i < n; i++) {
            for (let j = i + 1; j < n; j++) off += A[i * n + j] * A[i * n + j];
        }
        if (off < 1e-14) break;
        for (let p = 0; p < n; p++) {
            for (let q = p + 1; q < n; q++) {
                const apq = A[p * n + q];
                if (Math.abs(apq) < 1e-15) continue;
                const phi = 0.5 * Math.atan2(2 * apq, A[q * n + q] - A[p * n + p]);
                const c = Math.cos(phi), s = Math.sin(phi);
                for (let r = 0; r < n; r++) {
                    const x = A[r * n + p], y = A[r * n + q];
                    A[r * n + p] = c * x - s * y;
                    A[r * n + q] = s * x + c * y;
                }
                for (let r = 0; r < n; r++) {
                    const x = A[p * n + r], y = A[q * n + r];
                    A[p * n + r] = c * x - s * y;
                    A[q * n + r] = s * x + c * y;
                }
                for (let r = 0; r < n; r++) {
                    const x = V[r * n + p], y = V[r * n + q];
                    V[r * n + p] = c * x - s * y;
                    V[r * n + q] = s * x + c * y;
                }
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

/** Build fallback atlas before YuE2 loads (deterministic, smooth, zero GPU required). */
export function createFallbackAtlas() {
    const basis = getEmbedBasis();
    const K = NUM_PCS;
    const mean = Float32Array.from(basis.mean);
    const comps = basis.pcs.slice(0, K).map((v) => Float32Array.from(v));
    const std = new Array(K).fill(0.55);
    const range = [];
    for (let a = 0; a < K; a++) range.push([-2.1, 2.1]);

    const points = GENRE_LANDMARKS.map((g, idx) => {
        const coords = new Float64Array(K);
        coords[0] = g.fx;
        coords[1] = g.fy;
        // Gentle deterministic spread in PC3..PC8 so switching planes stays rich even offline
        coords[2] = Math.sin(idx * 1.7) * 1.1;
        coords[3] = Math.cos(idx * 2.3) * 1.1;
        coords[4] = Math.sin(idx * 0.9 + 1.2) * 0.8;
        coords[5] = Math.cos(idx * 1.3 + 0.5) * 0.8;
        return {
            name: g.name,
            fam: g.fam,
            color: (FAMILY_COLORS[g.fam] || FAMILY_COLORS.electronic).hex,
            rgb: (FAMILY_COLORS[g.fam] || FAMILY_COLORS.electronic).rgb,
            coords,
            embed: null,
        };
    });

    return {
        liveModel: false,
        dim: HIDDEN,
        slots: SLOTS,
        targetRms: basis.targetRms || 0.85,
        k: K,
        mean,
        comps,
        std,
        range,
        varExplained: [0.24, 0.16, 0.11, 0.09, 0.07, 0.06, 0.05, 0.04],
        points,
    };
}

/**
 * Build the true model-native Genre Embedding Atlas by querying `yue.embedTags(name, 12)`
 * for every landmark and running cyclic Jacobi PCA over YuE2-3B's actual embeddings.
 */
export function buildAtlasFromModel(yue) {
    if (!yue || !yue.loaded || typeof yue.embedTags !== 'function') {
        return createFallbackAtlas();
    }
    const basis = getEmbedBasis();
    const N = GENRE_LANDMARKS.length;
    const embeds = new Array(N);
    const pooled = new Array(N);
    for (let i = 0; i < N; i++) {
        const e = yue.embedTags(GENRE_LANDMARKS[i].name, SLOTS);
        embeds[i] = Float32Array.from(e);
        pooled[i] = meanPoolEmbed(embeds[i]);
    }

    // Center pooled 2048-D genre embeddings
    const mean = new Float32Array(HIDDEN);
    for (let i = 0; i < N; i++) {
        const v = pooled[i];
        for (let d = 0; d < HIDDEN; d++) mean[d] += v[d] / N;
    }
    const X = pooled.map((v) => {
        const r = new Float32Array(HIDDEN);
        for (let d = 0; d < HIDDEN; d++) r[d] = v[d] - mean[d];
        return r;
    });

    // N x N Gram matrix (N ~ 49 -> instant < 3ms!)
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
    const comps = [];
    const std = [];
    const range = [];
    const varExplained = [];
    const allCoords = Array.from({ length: N }, () => new Float64Array(K));

    for (let a = 0; a < K; a++) {
        const q = order[a];
        const comp = new Float32Array(HIDDEN);
        for (let i = 0; i < N; i++) {
            const u = V[i * N + q];
            const xi = X[i];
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
        comps.push(comp);
        std.push(sd);
        range.push([lo, hi]);
    }

    // Orient PC1 so electronic leans right (+X) and acoustic leans left (-X) for intuitive reading
    const orientAxis = (axis, posFam, negFam) => {
        let pSum = 0, pN = 0, nSum = 0, nN = 0;
        for (let i = 0; i < N; i++) {
            if (GENRE_LANDMARKS[i].fam === posFam) { pSum += allCoords[i][axis]; pN++; }
            if (GENRE_LANDMARKS[i].fam === negFam) { nSum += allCoords[i][axis]; nN++; }
        }
        if (pN && nN && (pSum / pN) < (nSum / nN)) {
            for (let d = 0; d < HIDDEN; d++) comps[axis][d] = -comps[axis][d];
            for (let i = 0; i < N; i++) allCoords[i][axis] = -allCoords[i][axis];
            const [lo, hi] = range[axis];
            range[axis] = [-hi, -lo];
        }
    };
    orientAxis(0, 'electronic', 'acoustic');
    orientAxis(1, 'ambient', 'rock');

    const points = GENRE_LANDMARKS.map((g, i) => ({
        name: g.name,
        fam: g.fam,
        color: (FAMILY_COLORS[g.fam] || FAMILY_COLORS.electronic).hex,
        rgb: (FAMILY_COLORS[g.fam] || FAMILY_COLORS.electronic).rgb,
        coords: allCoords[i],
        embed: embeds[i],
    }));

    return {
        liveModel: true,
        dim: HIDDEN,
        slots: SLOTS,
        targetRms: basis.targetRms || 0.85,
        k: K,
        mean,
        comps,
        std,
        range,
        varExplained,
        points,
    };
}

/** Project any [12, 2048] embedding (track codecs or text prompt) onto the atlas's 8D PCA. */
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

/** Compute the top-N nearest genres and smooth Gaussian weights for any 2D/8D map point. */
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
        // Tiny extra distance contribution from remaining axes when close in 2D
        let extra = 0;
        for (let k = 0; k < atlas.k; k++) {
            if (k === ax || k === ay) continue;
            const dk = (coords[k] || 0) - p.coords[k];
            extra += dk * dk * 0.06;
        }
        const w = Math.exp(-(d2 + extra) / twoSig2);
        scored.push({ index: i, point: p, dist2D: Math.sqrt(d2), weight: w });
    }
    scored.sort((a, b) => a.dist2D - b.dist2D);
    const top = scored.slice(0, maxItems);
    let sumW = 0;
    for (const t of top) sumW += t.weight;
    if (sumW < 1e-9) {
        top[0].weight = 1;
        sumW = 1;
    }
    for (const t of top) {
        t.share = t.weight / sumW;
        t.pct = Math.round(t.share * 100);
    }
    return top;
}

/** Human-readable musical summary for HUD & track cards ("dub techno" or "54% dub techno · 29% ambient · 17% trip-hop"). */
export function formatAtlasMix(atlas, coords, snappedName, planeAxes = [0, 1]) {
    if (snappedName) return snappedName;
    const nb = atlasNeighborhood(atlas, coords, planeAxes, 3).filter((x) => x.pct >= 12);
    if (!nb.length) return 'open manifold';
    if (nb.length === 1 || nb[0].pct >= 84) return nb[0].point.name;
    return nb.map((x) => `${x.pct}% ${x.point.name}`).join(' · ');
}

/**
 * Compile the current atlas coordinates + snapped genre + pinned anchors + drift
 * into a crisp, RMS-norm-matched [12, 2048] Float32Array ready for YuE2 `tagEmbeds`.
 */
export function buildAtlasTagEmbeds(atlas, state, rng, opts) {
    const o = opts || {};
    const plane = o.planeAxes || [0, 1];
    const rand = rng || Math.random;
    const K = atlas.slots || SLOTS;
    const H = atlas.dim || HIDDEN;
    const rms = atlas.targetRms || 0.85;
    const useDrift = !o.noDrift && (Number(state.drift) || 0) > 0.005;
    const driftAmt = useDrift ? Number(state.drift) : 0;

    // Effective coordinates with optional Gaussian drift for Song Radio variety
    const eff = new Float64Array(atlas.k);
    for (let k = 0; k < atlas.k; k++) {
        let v = Number(state.coords && state.coords[k]) || 0;
        if (driftAmt > 0.001) {
            const u1 = Math.max(1e-6, rand()), u2 = rand();
            v += Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2) * driftAmt * 0.45;
        }
        eff[k] = v;
    }

    const activeAnchors = (state.anchors || []).filter(
        (a) => a && a.embed && a.embed.length === K * H && (a.weight || 0) > 0.005
    );

    const out = new Float32Array(K * H);
    const snapped = !useDrift && state.snappedGenre
        ? atlas.points.find((p) => p.name === state.snappedGenre)
        : null;

    // 1. Base map vector: faithful genre snap OR smooth full-2048D neighborhood blend + PCA offset
    const mapBase = new Float32Array(K * H);
    let mapNorm = rms;

    if (atlas.liveModel && snapped && snapped.embed) {
        mapBase.set(snapped.embed);
    } else if (atlas.liveModel) {
        const nb = atlasNeighborhood(atlas, eff, plane, 6);
        // Blend the full [12, 2048] real embeddings of nearby genres
        const centroidCoords = new Float64Array(atlas.k);
        for (const item of nb) {
            const w = item.share;
            const e = item.point.embed;
            if (!e) continue;
            for (let i = 0; i < K * H; i++) mapBase[i] += w * e[i];
            for (let a = 0; a < atlas.k; a++) centroidCoords[a] += w * item.point.coords[a];
        }
        // Add residual musical PCA delta (captures depth sliders PC3..PC8 and outer-hull extrapolation)
        for (let a = 0; a < atlas.k; a++) {
            const delta = (eff[a] - centroidCoords[a]) * (atlas.std[a] || 0.5) * 0.72;
            if (Math.abs(delta) < 1e-5) continue;
            const comp = atlas.comps[a];
            for (let r = 0; r < K; r++) {
                const off = r * H;
                for (let j = 0; j < H; j++) mapBase[off + j] += delta * comp[j];
            }
        }
    } else {
        // Offline / pre-load fallback over bro.music.embedBasis
        const row = new Float32Array(H);
        for (let j = 0; j < H; j++) row[j] = atlas.mean[j];
        for (let a = 0; a < atlas.k; a++) {
            const s = eff[a] * 0.55 * rms;
            if (Math.abs(s) < 1e-5) continue;
            const comp = atlas.comps[a];
            for (let j = 0; j < H; j++) row[j] += s * comp[j];
        }
        for (let r = 0; r < K; r++) mapBase.set(row, r * H);
    }

    // 2. Mix with any active Pinned Anchors (if present)
    if (activeAnchors.length > 0) {
        let anchorW = 0;
        for (const a of activeAnchors) anchorW += a.weight;
        // Anchors carry their proportional share; map position remains a live blend partner
        const mapWeight = state.soloAnchor ? 0 : Math.max(0.25, 1.0 - Math.min(0.75, anchorW * 0.45));
        const total = anchorW + mapWeight;
        for (let i = 0; i < K * H; i++) {
            let v = (mapWeight / total) * mapBase[i];
            for (const a of activeAnchors) v += (a.weight / total) * a.embed[i];
            out[i] = v;
        }
    } else {
        out.set(mapBase);
    }

    // 3. RMS-norm-match every slot row to stay squarely on YuE2's embed_tokens manifold
    for (let r = 0; r < K; r++) {
        const off = r * H;
        let ss = 0;
        for (let j = 0; j < H; j++) ss += out[off + j] * out[off + j];
        const cur = Math.sqrt(ss);
        if (cur > 1e-8) {
            const sc = mapNorm / cur;
            for (let j = 0; j < H; j++) out[off + j] *= sc;
        }
    }

    const label = formatAtlasMix(atlas, eff, snapped ? snapped.name : null, plane);
    const mix = atlasNeighborhood(atlas, eff, plane, 3);
    return {
        tagEmbeds: out,
        coords: Array.from(eff),
        label,
        mix,
        snapped: snapped ? snapped.name : null,
        anchorCount: activeAnchors.length,
    };
}
