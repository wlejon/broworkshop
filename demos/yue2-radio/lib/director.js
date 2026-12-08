// Dual-Atlas Embedding-Layer Music Director (Genres + Musical Instruments).
//
// Translates multi-spot selections on the Genre Atlas AND Instrument Atlas +
// pinned audio/text anchors (or optional Natural Language override) into YuE2
// stream requests.

import { buildTagEmbeds, formatCoords } from "./embed_surface.js";
import { buildDualAtlasTagEmbeds } from "./genre_atlas.js";
import { rngFrom, buildSheet } from "./vocalise.js";

function titleCase(s) {
    return String(s || '').replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function createDirector(opts) {
    const getAtlases = (opts && opts.getAtlases)
        || (opts && opts.getAtlas ? () => ({ genres: opts.getAtlas(), instruments: null }) : () => ({ genres: null, instruments: null }));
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

    function compileEmbeds(state, rng, buildOpts) {
        const { genres, instruments } = getAtlases();
        const plane = state.mapPlane === 'atlas34' ? [2, 3] : [0, 1];
        if ((genres || instruments) && state.mapPlane !== 'raw') {
            return buildDualAtlasTagEmbeds(genres, instruments, state, rng, Object.assign({ planeAxes: plane }, buildOpts || {}));
        }
        const raw = buildTagEmbeds(state, rng, buildOpts);
        return Object.assign(raw, {
            label: formatCoords(raw.coords),
            genreLabel: '',
            instLabel: '',
            genreNames: [],
            instNames: [],
        });
    }

    function roll(state, seedOverride) {
        const seed = (seedOverride != null ? seedOverride : nextSeed()) >>> 0;
        const rng = rngFrom(seed);
        const seq = ++trackSeq;

        let instrumental = true;
        if (state.vocalMode === 'instrumental') instrumental = true;
        else if (state.vocalMode === 'wordless') instrumental = false;
        else instrumental = rng() < 0.55;

        const sheet = buildSheet({
            seed, genre: '', mood: '', instrumental,
            vocaliseStyle: state.vocaliseStyle || 'auto',
        });

        const useRawPrompt = state.promptMode === 'override' && state.promptText && state.promptText.trim().length > 0;
        if (useRawPrompt) {
            const raw = state.promptText.trim();
            return {
                seed, title: 'Prompt #' + seq, surfaceLabel: raw.slice(0, 64),
                instrumental, vocaliseStyle: sheet.vocaliseStyle, cot: state.cot || 'off',
                style: raw, tagEmbeds: null, coords: (state.coords || []).slice(),
                lyrics: sheet.lyrics, abc: '', origin: 'prompt',
            };
        }

        const built = compileEmbeds(state, rng);
        const aSum = activeAnchorSummary(state);
        const gPart = (built.genreNames && built.genreNames.length)
            ? built.genreNames.slice(0, 2).map(titleCase).join(' × ')
            : '';
        const iPart = (built.instNames && built.instNames.length)
            ? built.instNames.slice(0, 2).map(titleCase).join(' + ')
            : '';
        const head = [gPart, iPart].filter(Boolean).join(' · ') || 'Atlas Point';
        const title = `${head} #${seq}`;
        const surfaceLabel = aSum ? `${built.label} · ◆ ${aSum}` : built.label;

        return {
            seed, title, surfaceLabel, instrumental, vocaliseStyle: sheet.vocaliseStyle,
            cot: state.cot || 'off', style: '', tagEmbeds: built.tagEmbeds,
            coords: built.coords, instCoords: built.instCoords || null,
            lyrics: sheet.lyrics, abc: '', origin: aSum ? 'anchor' : 'atlas',
        };
    }

    function variationOf(src, state) {
        const seed = nextSeed();
        const sheet = buildSheet({
            seed, genre: '', mood: '', instrumental: src.instrumental,
            vocaliseStyle: src.vocaliseStyle || (state ? state.vocaliseStyle : 'auto'),
        });
        return Object.assign({}, src, { seed, title: src.title + ' (var)', lyrics: sheet.lyrics, abc: '', origin: 'variation' });
    }

    function restyleScoreOf(src, abc, state) {
        const seed = nextSeed();
        const rng = rngFrom(seed);
        const built = compileEmbeds(state, rng, { noDrift: true });
        const sheet = buildSheet({
            seed, genre: '', mood: '', instrumental: src.instrumental,
            vocaliseStyle: src.vocaliseStyle || 'auto',
        });
        return {
            seed, title: (src.title || 'Track') + ' (revoiced)',
            surfaceLabel: 'Score-locked · ' + built.label,
            instrumental: src.instrumental, vocaliseStyle: sheet.vocaliseStyle,
            cot: 'full', style: '', tagEmbeds: built.tagEmbeds, coords: built.coords,
            lyrics: sheet.lyrics, abc: abc || '', origin: 'restyle',
        };
    }

    function customRequest(opts) {
        const seed = (opts.seed != null ? opts.seed : nextSeed()) >>> 0;
        const instrumental = opts.vocalMode === 'instrumental';
        const sheet = buildSheet({
            seed, title: (opts.title || '').trim(), genre: '', mood: '', instrumental,
            vocaliseStyle: opts.vocaliseStyle || 'auto', customLyrics: opts.customLyrics || '',
        });
        const style = String(opts.style || '').trim();
        return {
            seed, title: (opts.title || '').trim() || ('Request #' + (++trackSeq)),
            surfaceLabel: style.slice(0, 64), instrumental, vocaliseStyle: sheet.vocaliseStyle,
            cot: opts.cot || 'full', style, tagEmbeds: opts.tagEmbeds || null,
            coords: [], lyrics: sheet.lyrics, abc: opts.abc || '', origin: 'request',
        };
    }

    function toStreamSong(c, extra) {
        const song = { style: c.style || '', lyrics: c.lyrics, cot: c.cot || 'off', seed: c.seed, tag: c.title };
        if (c.tagEmbeds) song.tagEmbeds = c.tagEmbeds;
        if (c.abc) song.abc = c.abc;
        if (extra) Object.assign(song, extra);
        return song;
    }

    return { nextSeed, compileEmbeds, roll, variationOf, restyleScoreOf, customRequest, toStreamSong };
}
