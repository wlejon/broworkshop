// Unbiased, Model-Aligned Music Director.
//
// Translates the Sound Sculptor surface (World A/B blend, calibrated deep-residual
// surface hints, Space fader, Voice-as-Instrument, Tempo BPM, Exclusions, and
// optional Natural Language Blend/Override) into rich YuE2-3B prompts without
// hidden save/skip taste bias — letting you genuinely explore the model.

import {
    CONCRETE_WORLDS, EXCLUSION_OPTIONS, findWorld, spacePhrase, surfaceHints,
} from "./palettes.js";
import { rngFrom, buildSheet, makeTrackTitle } from "./vocalise.js";

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const tempoFeel = (bpm) => (bpm < 82 ? 'slow unhurried' : bpm < 114 ? 'mid-tempo' : 'upbeat driving');

export function composeWorldStyle(preset, rng, chosenA, chosenB) {
    const wA = chosenA || findWorld(preset.worldA);
    const wB = chosenB !== undefined ? chosenB : (preset.worldB ? findWorld(preset.worldB) : null);
    const exPhrases = (preset.exclusions || [])
        .map((id) => EXCLUSION_OPTIONS.find((e) => e.id === id))
        .filter(Boolean)
        .map((e) => e.phrase);

    // Full natural-language override mode: user text drives [Tags] directly,
    // while deep residual knobs, Voice-as-Instrument & BPM still apply.
    if (preset.promptMode === 'override' && preset.promptText && preset.promptText.trim()) {
        return {
            worldA: wA,
            worldB: null,
            label: 'Custom Prompt',
            baseTags: preset.promptText.trim(),
            exPhrases,
        };
    }

    // Build coherent YuE2-native production description from World A (+ optional B blend).
    const blend = clamp(Number(preset.blend) || 0, 0, 0.5);
    let baseTags = wA.tags;
    let label = wA.name;
    if (wB && !wB.open && wB.id !== wA.id && blend >= 0.08) {
        const pctB = Math.round(blend * 100);
        const pctA = 100 - pctB;
        const bInst = (wB.instruments || []).slice(0, 2).join(' and ');
        if (blend >= 0.35) {
            baseTags = `${wA.tags}; fused with ${wB.genre} textures, ${bInst}, ${wB.mood} atmosphere`;
        } else {
            baseTags = `${wA.tags}; subtle hints of ${wB.genre} with ${bInst}`;
        }
        label = `${wA.name} ${pctA}% + ${wB.name} ${pctB}%`;
    }

    return { worldA: wA, worldB: wB, label, baseTags, exPhrases };
}

export function createDirector() {
    let seedBase = (Date.now() & 0x7fffffff) >>> 0;
    let lastWorldId = '';

    const nextSeed = () => {
        seedBase = (Math.imul(seedBase, 1103515245) + 12345) >>> 0;
        return (seedBase & 0x7fffffff) || 1;
    };

    function pickWorldForRoll(preset, rng) {
        const w = findWorld(preset.worldA);
        if (!w.open) return w;
        // Open Atlas: unbiased exploration across all concrete worlds (avoiding back-to-back repeat).
        const pool = CONCRETE_WORLDS.filter((x) => x.id !== lastWorldId);
        const picked = pool[Math.floor(rng() * pool.length)] || CONCRETE_WORLDS[0];
        lastWorldId = picked.id;
        return picked;
    }

    /** Roll a fresh song concept directly from the current Sound Sculptor preset. */
    function roll(preset, seedOverride) {
        const seed = (seedOverride != null ? seedOverride : nextSeed()) >>> 0;
        const rng = rngFrom(seed);

        const wA = pickWorldForRoll(preset, rng);
        const wB = preset.worldB && preset.worldB !== wA.id ? findWorld(preset.worldB) : null;
        const comp = composeWorldStyle(preset, rng, wA, wB);

        // Voice-as-Instrument: pure instrumental, wordless vocalise, or 50/50 mix.
        let instrumental = true;
        if (preset.vocalMode === 'instrumental') instrumental = true;
        else if (preset.vocalMode === 'wordless') instrumental = false;
        else instrumental = rng() < 0.55;

        // BPM: explicit preset range wins; else blend worldA & worldB natural ranges.
        let lo = wA.bpm[0], hi = wA.bpm[1];
        if (preset.bpm && preset.bpm.length === 2) {
            lo = preset.bpm[0]; hi = preset.bpm[1];
        } else if (wB && !wB.open && (preset.blend || 0) >= 0.1) {
            const b = clamp(preset.blend, 0, 0.5);
            lo = Math.round(wA.bpm[0] * (1 - b) + wB.bpm[0] * b);
            hi = Math.round(wA.bpm[1] * (1 - b) + wB.bpm[1] * b);
        }
        const bpm = Math.round(lo + rng() * Math.max(0, hi - lo));

        const sheet = buildSheet({
            seed,
            genre: wA.genre,
            mood: wA.mood,
            instrumental,
            vocaliseStyle: preset.vocaliseStyle || 'auto',
        });

        const parts = [
            comp.baseTags,
            sheet.vocalTag,
            spacePhrase(preset.space),
            ...surfaceHints(preset.knobs),
            preset.promptMode !== 'override' && preset.promptText ? preset.promptText.trim() : '',
            ...comp.exPhrases,
            tempoFeel(bpm),
            bpm + ' bpm',
        ].filter(Boolean);

        return {
            seed,
            title: sheet.title,
            worldId: wA.id,
            worldLabel: comp.label,
            genre: wA.genre,
            mood: wA.mood,
            instrumental,
            vocaliseStyle: sheet.vocaliseStyle,
            vocalTag: sheet.vocalTag,
            bpm,
            cot: preset.cot || 'full',
            style: parts.join(', '),
            lyrics: sheet.lyrics,
            abc: '',
            origin: 'preset',
        };
    }

    /** Create a "More like this" sibling concept with a fresh seed. */
    function variationOf(src, preset) {
        const seed = nextSeed();
        const rng = rngFrom(seed);
        const sheet = buildSheet({
            seed,
            genre: src.genre,
            mood: src.mood,
            instrumental: src.instrumental,
            vocaliseStyle: src.vocaliseStyle || (preset ? preset.vocaliseStyle : 'auto'),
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
     * Score-Locked Restyle: keep a song's ABC score (exact tempo & chords) and
     * render it in a different Sonic World (FINDINGS.md §8).
     */
    function restyleScoreOf(src, abc, targetWorldId, preset) {
        const seed = nextSeed();
        const rng = rngFrom(seed);
        let world = targetWorldId ? findWorld(targetWorldId) : null;
        if (!world || world.open) {
            const choices = CONCRETE_WORLDS.filter((w) => w.id !== src.worldId);
            world = choices[Math.floor(rng() * choices.length)] || CONCRETE_WORLDS[0];
        }
        const sheet = buildSheet({
            seed,
            genre: world.genre,
            mood: world.mood,
            instrumental: src.instrumental,
            vocaliseStyle: src.vocaliseStyle || 'auto',
        });
        const parts = [
            world.tags,
            sheet.vocalTag,
            preset ? spacePhrase(preset.space) : '',
            preset && preset.promptText ? preset.promptText.trim() : '',
        ].filter(Boolean);
        return {
            seed,
            title: (src.title || makeTrackTitle(rng, world.genre, world.mood)) + ' → ' + world.name,
            worldId: world.id,
            worldLabel: world.name + ' (score restyle)',
            genre: world.genre,
            mood: world.mood,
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
            worldId: 'custom',
            worldLabel: 'Custom Request',
            genre: opts.genre || 'custom',
            mood: opts.mood || '',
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

    return {
        nextSeed,
        roll,
        variationOf,
        restyleScoreOf,
        customRequest,
        toStreamSong,
    };
}
