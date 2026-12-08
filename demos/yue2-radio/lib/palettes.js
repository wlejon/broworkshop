// YuE2-native Sonic Worlds & Preset Store.
//
// Each World is authored in the rich production/instrumentation language
// YuE2-3B responds to cleanly (verified in YuE2-3B/assets/audio/examples.json
// and yue2-research), paired with calibrated deep-residual axis defaults.
// Worlds can be played solo or blended A <-> B with a continuous crossfader.

import { prefStore } from "/lib/kit/prefs.js";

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

export const EXCLUSION_OPTIONS = [
    { id: 'no-guitar', label: 'no electric guitar', phrase: 'no electric guitar' },
    { id: 'no-drums',  label: 'no drums',           phrase: 'no drums, beatless' },
    { id: 'no-synth',  label: 'no synth leads',     phrase: 'no synthesizer leads' },
    { id: 'no-brass',  label: 'no brass',           phrase: 'no brass' },
    { id: 'no-heavy',  label: 'no distortion',      phrase: 'clean tone, no distortion' },
];

export const SONIC_WORLDS = [
    {
        id: 'open-atlas',
        name: 'Open Atlas',
        short: 'Explore across worlds',
        open: true,
        bpm: [76, 124],
        genre: 'eclectic',
        mood: 'expressive',
        tags: 'rich musical arrangement, warm balanced mix',
        instruments: ['Rhodes piano', 'bass', 'strings', 'subtle percussion'],
        accent: '#e6a23c',
    },
    {
        id: 'midnight-tokyo',
        name: 'Midnight Tokyo',
        short: 'City Pop · Nu-Disco',
        bpm: [104, 122],
        genre: 'City Pop',
        mood: 'nostalgic',
        tags: '1980s City Pop and nu-disco, glossy chorus electric guitar, Rhodes piano, funky slap bass, warm analog synth pads, crisp snare, late night neon cruise',
        instruments: ['Rhodes piano', 'funky bass', 'chorus guitar', 'analog synth', 'brass hits'],
        accent: '#f0944d',
    },
    {
        id: 'dusty-rhodes',
        name: 'Dusty Rhodes',
        short: 'Lo-Fi · Neo-Soul',
        bpm: [74, 94],
        genre: 'neo-soul',
        mood: 'warm',
        tags: 'warm dusty Rhodes electric piano, mellow neo-soul chords, soft swung pocket drums, deep round bass, subtle vintage tape saturation',
        instruments: ['Rhodes piano', 'warm bass', 'mellow drums', 'tape pads'],
        accent: '#d9a05b',
    },
    {
        id: 'acoustic-room',
        name: 'Acoustic Room',
        short: 'Indie Folk · Chamber',
        bpm: [78, 108],
        genre: 'indie folk',
        mood: 'tender',
        tags: 'organic indie folk chamber arrangement, fingerpicked acoustic guitar, upright wood bass, warm cello and felt piano, natural human phrasing',
        instruments: ['acoustic guitar', 'upright bass', 'cello', 'felt piano'],
        accent: '#76c79a',
    },
    {
        id: 'analog-pulse',
        name: 'Analog Pulse',
        short: 'Synthwave · Outrun',
        bpm: [96, 122],
        genre: 'synthwave',
        mood: 'hypnotic',
        tags: 'analog synthwave, thick Juno bassline, shimmering arpeggios, wide retro pads, punchy gated drum machine, cinematic nocturnal drive',
        instruments: ['analog synth', 'synth bass', 'drum machine', 'arpeggio'],
        accent: '#59a8ff',
    },
    {
        id: 'cinema-horizon',
        name: 'Cinema Horizon',
        short: 'Post-Rock · Score',
        bpm: [70, 112],
        genre: 'post-rock',
        mood: 'cinematic',
        tags: 'widescreen cinematic post-rock, swelling orchestral strings, shimmering ambient guitars, emotional chord arcs, soaring dynamic builds',
        instruments: ['strings', 'ambient guitar', 'piano', 'cinematic drums'],
        accent: '#8d9eff',
    },
    {
        id: 'velvet-bossa',
        name: 'Velvet Bossa',
        short: 'Bossa · Cool Jazz',
        bpm: [106, 132],
        genre: 'bossa nova',
        mood: 'sunlit',
        tags: 'classic bossa nova and cool jazz, warm nylon-string guitar, brushed snare groove, mellow tenor saxophone, upright bass, sophisticated jazz chords',
        instruments: ['nylon guitar', 'upright bass', 'brushed drums', 'saxophone'],
        accent: '#e8b96a',
    },
    {
        id: 'deep-groove',
        name: 'Deep Groove',
        short: 'Deep House · Funk',
        bpm: [116, 126],
        genre: 'deep house',
        mood: 'groovy',
        tags: 'deep jazz-house groove, rolling four-on-the-floor kick, syncopated electric bass, warm Rhodes stabs, crisp shuffled hi-hats, danceable pocket',
        instruments: ['four-on-the-floor kick', 'Rhodes stabs', 'syncopated bass', 'analog pads'],
        accent: '#4fd1a5',
    },
    {
        id: 'nocturne-drift',
        name: 'Nocturne Drift',
        short: 'Ambient · Felt Piano',
        bpm: [62, 86],
        genre: 'ambient',
        mood: 'dreamy',
        tags: 'atmospheric ambient downtempo, evolving warm tape pads, intimate felt piano motifs, deep sub-bass swells, unhurried meditative flow',
        instruments: ['felt piano', 'tape pads', 'sub bass', 'soft textures'],
        accent: '#7aa7e8',
    },
    {
        id: 'trip-noir',
        name: 'Trip Noir',
        short: 'Trip-Hop · Dub',
        bpm: [76, 94],
        genre: 'trip-hop',
        mood: 'moody',
        tags: 'moody Bristol trip-hop, heavy swung breakbeat, resonant upright bass, smoky film-noir strings, dub tape echoes, dark velvet atmosphere',
        instruments: ['swung breakbeat', 'upright bass', 'noir strings', 'dub echoes'],
        accent: '#c77d9e',
    },
    {
        id: 'golden-soul',
        name: 'Golden Soul',
        short: '70s Soul · Organ',
        bpm: [78, 106],
        genre: 'soul',
        mood: 'soulful',
        tags: '1970s warm analog soul, Hammond B3 organ, rich Rhodes piano, punchy live pocket drums, warm horn section swells, deep electric bass',
        instruments: ['Hammond organ', 'Rhodes piano', 'warm horns', 'pocket drums'],
        accent: '#e08b4f',
    },
    {
        id: 'desert-fuzz',
        name: 'Desert Fuzz',
        short: 'Psych Rock · Blues',
        bpm: [96, 130],
        genre: 'psychedelic rock',
        mood: 'driving',
        tags: 'warm psychedelic desert rock, expressive tube electric guitar, swirling vintage organ, punchy live drum kit, melodic driving bassline',
        instruments: ['electric guitar', 'vintage organ', 'live drums', 'driving bass'],
        accent: '#e06c75',
    },
];

export const CONCRETE_WORLDS = SONIC_WORLDS.filter((w) => !w.open);

export function findWorld(id) {
    return SONIC_WORLDS.find((w) => w.id === id) || SONIC_WORLDS[0];
}

/** Map the continuous Space fader [-1, 1] onto YuE2-verified room/reverb phrasing. */
export function spacePhrase(spaceVal) {
    const v = Number(spaceVal) || 0;
    if (v <= -0.6) return 'dry intimate close-mic studio room, direct punchy dry mix, no heavy reverb';
    if (v <= -0.2) return 'intimate close studio room, tight natural clarity';
    if (v >= 0.6)  return 'spacious lush cathedral hall reverb, wide cinematic stereo, atmospheric echoes';
    if (v >= 0.2)  return 'wide stereo soundstage, warm lush reverb';
    return '';
}

/** Light semantic phrasing reinforcement matching strong XY pad positions. */
export function surfaceHints(knobs) {
    if (!knobs) return [];
    const out = [];
    if ((knobs.electronic || 0) >= 0.65) out.push('electronic synthesizer textures');
    else if ((knobs.electronic || 0) <= -0.65) out.push('organic live acoustic instruments');
    if ((knobs.groove || 0) >= 0.55) out.push('tight syncopated rhythmic pocket');
    else if ((knobs.groove || 0) <= -0.75) out.push('floating beatless ambient drift');
    if ((knobs.valence || 0) >= 0.55) out.push('uplifting bright major harmony');
    else if ((knobs.valence || 0) <= -0.75) out.push('dark melancholic minor harmony');
    if ((knobs.density || 0) <= -0.75) out.push('sparse minimal arrangement');
    else if ((knobs.density || 0) >= 0.55) out.push('full layered arrangement');
    return out;
}

export function emptyPreset(overrides) {
    const o = overrides || {};
    return Object.assign({
        id: 'preset-' + Date.now(),
        name: 'Custom Mix',
        builtin: false,
        mode: 'songs',               // 'songs' | 'endless'
        worldA: 'open-atlas',
        worldB: '',                  // optional secondary world id
        blend: 0.35,                 // 0..0.5 weight of worldB when set
        space: 0,                    // -1 (dry close) .. +1 (lush wide hall)
        exclusions: [],              // array of EXCLUSION_OPTIONS ids
        promptMode: 'blend',         // 'blend' | 'override'
        promptText: '',              // optional natural-language prompt
        vocalMode: 'mix',            // 'instrumental' | 'mix' | 'wordless'
        vocaliseStyle: 'auto',       // 'auto' | 'ethereal' | 'humming' | 'rhythmic' | 'choir' | 'hybrid'
        bpm: null,                   // [lo, hi] or null
        cot: 'full',                 // 'full' | 'melody' | 'off'
        knobs: Object.assign({}, DEFAULT_KNOBS, o.knobs || {}),
    }, o, {
        knobs: Object.assign({}, DEFAULT_KNOBS, o.knobs || {}),
    });
}

export const BUILTIN_PRESETS = [
    emptyPreset({
        id: 'open-discovery',
        name: 'Open Discovery',
        builtin: true,
        worldA: 'open-atlas',
        vocalMode: 'mix',
    }),
    emptyPreset({
        id: 'midnight-cruise',
        name: 'Midnight Cruise',
        builtin: true,
        worldA: 'midnight-tokyo',
        worldB: 'dusty-rhodes',
        blend: 0.3,
        space: 0.25,
        vocalMode: 'mix',
        vocaliseStyle: 'rhythmic',
        bpm: [104, 120],
        knobs: { groove: 0.35, electronic: 0.25, valence: 0.2 },
    }),
    emptyPreset({
        id: 'acoustic-hum',
        name: 'Acoustic & Hum',
        builtin: true,
        worldA: 'acoustic-room',
        worldB: 'velvet-bossa',
        blend: 0.25,
        space: -0.35,
        vocalMode: 'wordless',
        vocaliseStyle: 'humming',
        bpm: [80, 112],
        knobs: { electronic: -0.9, density: -0.35, timbre: -0.25 },
    }),
    emptyPreset({
        id: 'tape-focus',
        name: 'Tape & Rhodes',
        builtin: true,
        worldA: 'dusty-rhodes',
        worldB: 'nocturne-drift',
        blend: 0.3,
        space: -0.15,
        vocalMode: 'instrumental',
        bpm: [74, 92],
        knobs: { timbre: -0.45, density: -0.25, groove: 0.15 },
    }),
    emptyPreset({
        id: 'widescreen-choir',
        name: 'Widescreen Choir',
        builtin: true,
        worldA: 'cinema-horizon',
        worldB: 'nocturne-drift',
        blend: 0.35,
        space: 0.75,
        vocalMode: 'wordless',
        vocaliseStyle: 'choir',
        bpm: [68, 108],
        knobs: { density: 0.35, groove: -0.55, valence: -0.2 },
    }),
    emptyPreset({
        id: 'endless-drift',
        name: 'Endless Drift',
        builtin: true,
        mode: 'endless',
        worldA: 'nocturne-drift',
        worldB: 'analog-pulse',
        blend: 0.35,
        space: 0.55,
        vocalMode: 'instrumental',
        bpm: [72, 96],
        knobs: { electronic: 0.45, groove: -0.65, timbre: -0.3 },
    }),
];

export function presetStore() {
    const prefs = prefStore('yue2-radio.presets.v2', { active: 'open-discovery', custom: [] });
    if (!Array.isArray(prefs.data.custom)) prefs.data.custom = [];

    const all = () => [...BUILTIN_PRESETS, ...prefs.data.custom.map((s) => emptyPreset(s))];
    const get = (id) => {
        const hit = all().find((s) => s.id === id) || BUILTIN_PRESETS[0];
        return emptyPreset(Object.assign({}, hit, {
            exclusions: (hit.exclusions || []).slice(),
            bpm: hit.bpm ? hit.bpm.slice() : null,
            knobs: Object.assign({}, DEFAULT_KNOBS, hit.knobs || {}),
        }));
    };

    return {
        all,
        get,
        activeId: () => prefs.data.active || 'open-discovery',
        setActive(id) { prefs.set({ active: id }); },
        saveCustom(preset) {
            const copy = emptyPreset(Object.assign({}, preset, { builtin: false }));
            if (!copy.id || BUILTIN_PRESETS.some((b) => b.id === copy.id)) {
                copy.id = 'custom-' + Date.now();
            }
            const list = prefs.data.custom.filter((s) => s.id !== copy.id);
            list.push(copy);
            prefs.set({ custom: list, active: copy.id });
            return copy;
        },
        deleteCustom(id) {
            const list = prefs.data.custom.filter((s) => s.id !== id);
            const active = prefs.data.active === id ? 'open-discovery' : prefs.data.active;
            prefs.set({ custom: list, active });
        },
    };
}
