// Direct Embedding-Layer Music Director (zero authored prompt recipes).
//
// Translates the live 8D model.embed_tokens surface + pinned track/prompt
// anchors (or optional raw Natural Language override) directly into YuE2
// stream requests.

import { buildTagEmbeds, formatCoords } from "./embed_surface.js";
import { rngFrom, buildSheet } from "./vocalise.js";

export function createDirector() {
    let seedBase = (Date.now() & 0x7fffffff) >>> 0;
    let trackSeq = 0;

    const nextSeed = () => {
        seedBase = (Math.imul(seedBase, 1103515245) + 12345) >>> 0;
        return (seedBase & 0x7fffffff) || 1;
    };

    function activeAnchorSummary(state) {
        const active = (state.anchors || []).filter((a) => a && a.embed && (a.weight || 0) > 0.005);
        if (!active.length) return '';
        let tot = 0;
        for (const a of active) tot += a.weight;
        return active.map((a) => `${a.label} ${Math.round((a.weight / tot) * 100)}%`).join(' + ');
    }

    /** Roll a fresh track directly from the Embedding Surface (or raw NL override). */
    function roll(state, seedOverride) {
        const seed = (seedOverride != null ? seedOverride : nextSeed()) >>> 0;
        const rng = rngFrom(seed);
        const seq = ++trackSeq;

        let instrumental = true;
        if (state.vocalMode === 'instrumental') instrumental = true;
        else if (state.vocalMode === 'wordless') instrumental = false;
        else instrumental = rng() < 0.55;

        const sheet = buildSheet({
            seed,
            genre: '',
            mood: '',
            instrumental,
            vocaliseStyle: state.vocaliseStyle || 'auto',
        });

        const useRawPrompt = state.promptMode === 'override' && state.promptText && state.promptText.trim().length > 0;
        if (useRawPrompt) {
            const raw = state.promptText.trim();
            return {
                seed,
                title: 'Prompt #' + seq,
                surfaceLabel: raw.slice(0, 64),
                instrumental,
                vocaliseStyle: sheet.vocaliseStyle,
                cot: state.cot || 'off',
                style: raw,
                tagEmbeds: null,
                coords: (state.coords || []).slice(),
                lyrics: sheet.lyrics,
                abc: '',
                origin: 'prompt',
            };
        }

        const built = buildTagEmbeds(state, rng);
        const aSum = activeAnchorSummary(state);
        const coordStr = formatCoords(built.coords);
        const title = aSum ? ('Morph #' + seq) : ('Point #' + seq);
        const surfaceLabel = aSum ? (aSum + ' · ' + coordStr) : coordStr;

        return {
            seed,
            title,
            surfaceLabel,
            instrumental,
            vocaliseStyle: sheet.vocaliseStyle,
            cot: state.cot || 'off',
            style: '',
            tagEmbeds: built.tagEmbeds,
            coords: built.coords,
            lyrics: sheet.lyrics,
            abc: '',
            origin: aSum ? 'anchor' : 'manifold',
        };
    }

    /** Queue a sibling variation at the exact same embedding tensor with a fresh seed. */
    function variationOf(src, state) {
        const seed = nextSeed();
        const sheet = buildSheet({
            seed,
            genre: '',
            mood: '',
            instrumental: src.instrumental,
            vocaliseStyle: src.vocaliseStyle || (state ? state.vocaliseStyle : 'auto'),
        });
        return Object.assign({}, src, {
            seed,
            title: src.title + ' (var)',
            lyrics: sheet.lyrics,
            abc: '',
            origin: 'variation',
        });
    }

    /**
     * Score-Locked Restyle: keep a track's exact ABC score (tempo & chords)
     * and re-voice it at the current Embedding Surface position!
     */
    function restyleScoreOf(src, abc, state) {
        const seed = nextSeed();
        const rng = rngFrom(seed);
        const built = buildTagEmbeds(state, rng, { noDrift: true });
        const sheet = buildSheet({
            seed,
            genre: '',
            mood: '',
            instrumental: src.instrumental,
            vocaliseStyle: src.vocaliseStyle || 'auto',
        });
        return {
            seed,
            title: (src.title || 'Track') + ' (revoiced)',
            surfaceLabel: 'Score-locked · ' + formatCoords(built.coords),
            instrumental: src.instrumental,
            vocaliseStyle: sheet.vocaliseStyle,
            cot: 'full',
            style: '',
            tagEmbeds: built.tagEmbeds,
            coords: built.coords,
            lyrics: sheet.lyrics,
            abc: abc || '',
            origin: 'restyle',
        };
    }

    /** One-off direct text request. */
    function customRequest(opts) {
        const seed = (opts.seed != null ? opts.seed : nextSeed()) >>> 0;
        const instrumental = opts.vocalMode === 'instrumental';
        const sheet = buildSheet({
            seed,
            title: (opts.title || '').trim(),
            genre: '',
            mood: '',
            instrumental,
            vocaliseStyle: opts.vocaliseStyle || 'auto',
            customLyrics: opts.customLyrics || '',
        });
        const style = String(opts.style || '').trim();
        return {
            seed,
            title: (opts.title || '').trim() || ('Request #' + (++trackSeq)),
            surfaceLabel: style.slice(0, 64),
            instrumental,
            vocaliseStyle: sheet.vocaliseStyle,
            cot: opts.cot || 'full',
            style,
            tagEmbeds: opts.tagEmbeds || null,
            coords: [],
            lyrics: sheet.lyrics,
            abc: opts.abc || '',
            origin: 'request',
        };
    }

    /** Convert a concept into a YuE2Stream song request object. */
    function toStreamSong(c, extra) {
        const song = {
            style: c.style || '',
            lyrics: c.lyrics,
            cot: c.cot || 'off',
            seed: c.seed,
            tag: c.title,
        };
        if (c.tagEmbeds) song.tagEmbeds = c.tagEmbeds;
        if (c.abc) song.abc = c.abc;
        if (extra) Object.assign(song, extra);
        return song;
    }

    return {
        nextSeed,
        roll,
        variationOf,
        restyleScoreOf,
        customRequest,
        toStreamSong,
    };
}
