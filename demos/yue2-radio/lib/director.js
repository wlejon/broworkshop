// Adaptive Song Director & Session Taste Memory.
//
// Turns a Station recipe + session taste weights into fresh, varied song
// concepts tailored for instrumental + wordless listening. Fixes the old
// radio's restrictions:
//   - free-text vibe prompts combine naturally with structured tags
//   - include AND exclude filters (e.g. "any genre except metal")
//   - pinning instruments ADDS them to the genre kit rather than wiping the band
//   - implicit & explicit taste learning from skips, full listens, saves, and
//     "more like this" / "less like this" — transparent and resettable
//   - 1-click Variations (same vibe, new seed) and Score Restyles (same ABC
//     score rendered in a different genre / instrumentation)

import { VOCAB, GENRE_KIT, GENRE_BPM } from "./stations.js";
import { rngFrom, buildSheet, makeTrackTitle } from "./vocalise.js";

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const tempoFeel = (bpm) => (bpm < 84 ? 'slow' : bpm < 114 ? 'mid-tempo' : 'fast');

function weightedPick(rng, list, weightFn) {
    if (!list.length) return '';
    if (list.length === 1) return list[0];
    let total = 0;
    const ws = list.map((x) => { const w = Math.max(0.08, weightFn(x)); total += w; return w; });
    let r = rng() * total;
    for (let i = 0; i < list.length; i++) {
        r -= ws[i];
        if (r <= 0) return list[i];
    }
    return list[list.length - 1];
}

function pickMany(rng, pool, count, weightFn) {
    const rem = pool.slice(), out = [];
    while (rem.length && out.length < count) {
        const chosen = weightedPick(rng, rem, weightFn);
        out.push(chosen);
        rem.splice(rem.indexOf(chosen), 1);
    }
    return out;
}

export function createDirector() {
    let seedBase = (Date.now() & 0x7fffffff) >>> 0;
    // Session taste weights: key -> float in [-2.5, +2.5]
    const taste = { genre: new Map(), mood: new Map(), instrument: new Map(), vocalMode: new Map() };
    const stats = { skips: 0, likes: 0, saves: 0, fulls: 0 };

    const nextSeed = () => {
        seedBase = (Math.imul(seedBase, 1103515245) + 12345) >>> 0;
        return (seedBase & 0x7fffffff) || 1;
    };

    const scoreOf = (bucket, key) => Math.exp(clamp((taste[bucket].get(key) || 0) * 0.75, -2.0, 2.0));
    const nudge = (bucket, key, delta) => {
        if (!key) return;
        const prev = taste[bucket].get(key) || 0;
        const next = clamp(prev + delta, -2.5, 2.5);
        if (Math.abs(next) < 0.02) taste[bucket].delete(key);
        else taste[bucket].set(key, next);
    };

    function applyFeedback(concept, delta) {
        if (!concept) return;
        nudge('genre', concept.genre, delta);
        nudge('mood', concept.mood, delta * 0.8);
        nudge('vocalMode', concept.instrumental ? 'instrumental' : 'wordless', delta * 0.45);
        for (const inst of (concept.instruments || []).slice(0, 3)) nudge('instrument', inst, delta * 0.45);
    }

    /** Roll a fresh concept from `station` + current session taste. */
    function roll(station, seedOverride) {
        const seed = (seedOverride != null ? seedOverride : nextSeed()) >>> 0;
        const rng = rngFrom(seed);

        // Genres: included set (minus excluded), else full vocab minus excluded.
        const exG = new Set(station.excludeGenres || []);
        let gPool = (station.genres && station.genres.length ? station.genres : VOCAB.genres).filter((g) => !exG.has(g));
        if (!gPool.length) gPool = VOCAB.genres;
        const genre = weightedPick(rng, gPool, (g) => scoreOf('genre', g));

        // Moods
        const exM = new Set(station.excludeMoods || []);
        let mPool = (station.moods && station.moods.length ? station.moods : VOCAB.moods).filter((m) => !exM.has(m));
        if (!mPool.length) mPool = VOCAB.moods;
        const mood = weightedPick(rng, mPool, (m) => scoreOf('mood', m));

        // Instruments: pinned instruments are ADDITIVE to the genre kit (never wipe the band!).
        const exI = new Set(station.excludeInstruments || []);
        const pinned = (station.instruments || []).filter((i) => !exI.has(i));
        const kit = (GENRE_KIT[genre] || VOCAB.instruments).filter((i) => !exI.has(i) && !pinned.includes(i));
        const extraCount = Math.max(0, (2 + (rng() < 0.55 ? 1 : 0)) - pinned.length);
        const instruments = [...pinned, ...pickMany(rng, kit, extraCount, (i) => scoreOf('instrument', i))].slice(0, 5);

        // Space / production aesthetic
        const space = station.spaces && station.spaces.length
            ? weightedPick(rng, station.spaces, () => 1)
            : (rng() < 0.55 ? VOCAB.spaces[Math.floor(rng() * VOCAB.spaces.length)] : '');

        // Vocal texture: instrumental vs wordless (weighted by taste in 'mix' mode).
        let instrumental = true;
        if (station.vocalMode === 'instrumental') instrumental = true;
        else if (station.vocalMode === 'wordless') instrumental = false;
        else {
            const wi = scoreOf('vocalMode', 'instrumental'), ww = scoreOf('vocalMode', 'wordless');
            instrumental = rng() < (wi / (wi + ww));
        }

        // BPM
        const [lo, hi] = station.bpm || GENRE_BPM[genre] || [76, 126];
        const bpm = Math.round(lo + rng() * Math.max(0, hi - lo));

        const sheet = buildSheet({
            seed,
            genre,
            mood,
            instrumental,
            vocaliseStyle: station.vocaliseStyle || 'auto',
            vocal: station.vocal || '',
        });

        const parts = [
            genre,
            mood,
            ...instruments,
            sheet.vocalTag,
            space,
            station.vibePrompt ? station.vibePrompt.trim() : '',
            tempoFeel(bpm),
            bpm + ' bpm',
        ].filter(Boolean);

        return {
            seed,
            title: sheet.title,
            genre,
            mood,
            instruments,
            space,
            instrumental,
            vocaliseStyle: sheet.vocaliseStyle,
            vocalTag: sheet.vocalTag,
            bpm,
            cot: station.cot || 'full',
            style: parts.join(', '),
            lyrics: sheet.lyrics,
            abc: '',
            origin: 'station',
        };
    }

    /** Create a "More like this" sibling concept with a fresh seed. */
    function variationOf(src, station) {
        const seed = nextSeed();
        const rng = rngFrom(seed);
        const sheet = buildSheet({
            seed,
            genre: src.genre,
            mood: src.mood,
            instrumental: src.instrumental,
            vocaliseStyle: src.vocaliseStyle || (station ? station.vocaliseStyle : 'auto'),
            vocal: src.instrumental ? '' : (src.vocalTag || ''),
        });
        const bpm = src.bpm ? clamp(src.bpm + Math.round((rng() - 0.5) * 8), 55, 180) : 100;
        const style = src.style.replace(/\b\d{2,3}\s*bpm\b/i, bpm + ' bpm');
        return Object.assign({}, src, {
            seed,
            title: sheet.title + ' (var)',
            bpm,
            style,
            lyrics: sheet.lyrics,
            abc: '',
            origin: 'variation',
        });
    }

    /**
     * Restyle / Cover: keep a song's ABC score (exact tempo & harmony) and render
     * it in a fresh genre & instrumentation (FINDINGS.md §8).
     */
    function restyleScoreOf(src, abc, targetGenre, station) {
        const seed = nextSeed();
        const rng = rngFrom(seed);
        const choices = VOCAB.genres.filter((g) => g !== src.genre);
        const genre = targetGenre || choices[Math.floor(rng() * choices.length)];
        const kit = GENRE_KIT[genre] || VOCAB.instruments;
        const instruments = pickMany(rng, kit, 3, (i) => scoreOf('instrument', i));
        const mood = src.mood || VOCAB.moods[Math.floor(rng() * VOCAB.moods.length)];
        const sheet = buildSheet({
            seed,
            genre,
            mood,
            instrumental: src.instrumental,
            vocaliseStyle: src.vocaliseStyle || 'auto',
        });
        const parts = [genre, mood, ...instruments, sheet.vocalTag, station && station.vibePrompt ? station.vibePrompt.trim() : ''].filter(Boolean);
        return {
            seed,
            title: (src.title || makeTrackTitle(rng, genre, mood)) + ' (' + genre + ')',
            genre,
            mood,
            instruments,
            space: src.space || '',
            instrumental: src.instrumental,
            vocaliseStyle: sheet.vocaliseStyle,
            vocalTag: sheet.vocalTag,
            bpm: src.bpm || 0,
            cot: 'full',
            style: parts.join(', '),
            lyrics: sheet.lyrics,
            abc: abc || '',
            origin: 'restyle',
        };
    }

    /** Build a one-off custom request directly from user text. */
    function customRequest(opts) {
        const seed = (opts.seed != null ? opts.seed : nextSeed()) >>> 0;
        const instrumental = opts.vocalMode === 'instrumental';
        const sheet = buildSheet({
            seed,
            title: (opts.title || '').trim(),
            genre: opts.genre || 'custom',
            mood: opts.mood || '',
            instrumental,
            vocaliseStyle: opts.vocaliseStyle || 'auto',
            customLyrics: opts.customLyrics || '',
        });
        const styleParts = [String(opts.style || '').trim()];
        if (!/vocal|instrumental|choir|humming/i.test(styleParts[0])) styleParts.push(sheet.vocalTag);
        return {
            seed,
            title: sheet.title,
            genre: opts.genre || 'custom',
            mood: opts.mood || '',
            instruments: [],
            space: '',
            instrumental,
            vocaliseStyle: sheet.vocaliseStyle,
            vocalTag: sheet.vocalTag,
            bpm: opts.bpm || 0,
            cot: opts.cot || 'full',
            style: styleParts.filter(Boolean).join(', '),
            lyrics: sheet.lyrics,
            abc: opts.abc || '',
            origin: 'request',
        };
    }

    /** Convert a concept into a YuE2Stream song request object. */
    function toStreamSong(c, extra) {
        const song = {
            style: c.style,
            lyrics: c.lyrics,
            cot: c.cot || 'full',
            seed: c.seed,
            tag: c.title,
        };
        if (c.abc) song.abc = c.abc;
        if (extra) Object.assign(song, extra);
        return song;
    }

    function topEntries(map, sign) {
        return [...map.entries()]
            .filter(([, v]) => (sign > 0 ? v >= 0.2 : v <= -0.2))
            .sort((a, b) => (sign > 0 ? b[1] - a[1] : a[1] - b[1]))
            .slice(0, 4)
            .map(([k, v]) => ({ key: k, score: Math.round(v * 10) / 10 }));
    }

    return {
        nextSeed,
        roll,
        variationOf,
        restyleScoreOf,
        customRequest,
        toStreamSong,
        recordSkip(concept, playedSec) {
            stats.skips++;
            // Quick skips (<10s) carry stronger negative signal than mid-song skips.
            const w = playedSec < 10 ? -0.35 : playedSec < 22 ? -0.18 : -0.06;
            applyFeedback(concept, w);
        },
        recordFull(concept) { stats.fulls++; applyFeedback(concept, 0.25); },
        recordSave(concept) { stats.saves++; applyFeedback(concept, 0.65); },
        recordMoreLike(concept) { stats.likes++; applyFeedback(concept, 0.55); },
        recordLessLike(concept) { stats.skips++; applyFeedback(concept, -0.55); },
        resetTaste() {
            for (const m of Object.values(taste)) m.clear();
            stats.skips = stats.likes = stats.saves = stats.fulls = 0;
        },
        tasteSummary() {
            return {
                stats: Object.assign({}, stats),
                liked: [...topEntries(taste.genre, 1), ...topEntries(taste.mood, 1)].slice(0, 5),
                avoided: [...topEntries(taste.genre, -1), ...topEntries(taste.mood, -1)].slice(0, 5),
            };
        },
    };
}
