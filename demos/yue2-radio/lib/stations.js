// Stations & vocabularies: curated starter stations plus user-saved stations.
// Every station supports free-text vibe prompts, include/exclude chips,
// instrumental/wordless vocal texture control, Song Radio or Endless Flow mode,
// and steering knobs.

import { prefStore } from "/lib/kit/prefs.js";

export const VOCAB = {
    genres: [
        'pop', 'indie folk', 'City Pop', 'R&B', 'jazz-funk', 'rock', 'post-rock', 'metal',
        'hip hop', 'lo-fi', 'synthwave', 'EDM', 'house', 'nu-disco', 'country', 'blues',
        'soul', 'gospel', 'bossa nova', 'reggae', 'orchestral', 'ambient', 'downtempo', 'trip-hop',
    ],
    moods: [
        'warm', 'dreamy', 'melancholic', 'upbeat', 'energetic', 'tender', 'dark', 'euphoric',
        'nostalgic', 'hypnotic', 'aggressive', 'calm', 'joyful', 'bittersweet', 'epic', 'groovy',
    ],
    instruments: [
        'acoustic guitar', 'electric guitar', 'piano', 'Rhodes piano', 'analog synth', 'strings',
        'brass', 'saxophone', 'groovy bass', 'electric bass', 'upright bass', 'tight drums',
        '808', 'drum machine', 'violin', 'cello', 'pads', 'organ', 'flute', 'vibraphone',
    ],
    spaces: [
        'intimate', 'live room', 'wide stereo', 'vintage tape', 'lo-fi texture',
        'polished production', 'cinematic', 'warm analog', 'crisp',
    ],
    vocals: [
        'ethereal female vocal', 'warm female vocal', 'breathy vocal', 'falsetto',
        'warm male vocal', 'soulful vocal', 'choir', 'layered vocal harmonies', 'humming',
    ],
};

export const GENRE_KIT = {
    'pop': ['piano', 'analog synth', 'electric bass', 'tight drums'],
    'indie folk': ['acoustic guitar', 'violin', 'cello', 'piano'],
    'City Pop': ['Rhodes piano', 'groovy bass', 'electric guitar', 'brass', 'analog synth'],
    'R&B': ['Rhodes piano', 'groovy bass', '808', 'pads'],
    'jazz-funk': ['Rhodes piano', 'groovy bass', 'saxophone', 'brass', 'tight drums'],
    'rock': ['electric guitar', 'electric bass', 'tight drums', 'organ'],
    'post-rock': ['electric guitar', 'strings', 'pads', 'tight drums'],
    'metal': ['electric guitar', 'electric bass', 'tight drums'],
    'hip hop': ['808', 'drum machine', 'piano', 'Rhodes piano'],
    'lo-fi': ['Rhodes piano', 'drum machine', 'pads', 'electric bass'],
    'synthwave': ['analog synth', 'drum machine', 'pads', 'electric bass'],
    'EDM': ['analog synth', 'drum machine', '808', 'pads'],
    'house': ['analog synth', 'drum machine', 'piano', 'groovy bass'],
    'nu-disco': ['groovy bass', 'analog synth', 'strings', 'drum machine'],
    'country': ['acoustic guitar', 'violin', 'electric guitar', 'upright bass'],
    'blues': ['electric guitar', 'organ', 'electric bass', 'tight drums'],
    'soul': ['Rhodes piano', 'organ', 'brass', 'groovy bass'],
    'gospel': ['organ', 'piano', 'brass', 'tight drums'],
    'bossa nova': ['acoustic guitar', 'piano', 'saxophone', 'upright bass'],
    'reggae': ['organ', 'electric bass', 'electric guitar', 'tight drums'],
    'orchestral': ['strings', 'brass', 'cello', 'violin', 'flute'],
    'ambient': ['pads', 'analog synth', 'piano', 'strings'],
    'downtempo': ['pads', 'Rhodes piano', 'drum machine', 'groovy bass'],
    'trip-hop': ['drum machine', 'upright bass', 'pads', 'strings'],
};

export const GENRE_BPM = {
    'lo-fi': [72, 92], 'hip hop': [80, 100], 'R&B': [68, 96], 'soul': [74, 108],
    'blues': [68, 112], 'bossa nova': [108, 136], 'reggae': [72, 95], 'ambient': [60, 86],
    'orchestral': [62, 112], 'house': [118, 128], 'EDM': [120, 132], 'nu-disco': [110, 124],
    'metal': [105, 160], 'synthwave': [92, 122], 'downtempo': [75, 98], 'trip-hop': [76, 94],
    'City Pop': [102, 122], 'jazz-funk': [96, 120], 'post-rock': [78, 122], 'indie folk': [78, 112],
};

export function emptyStation(overrides) {
    return Object.assign({
        id: 'custom-' + Date.now(),
        name: 'Custom Station',
        builtin: false,
        mode: 'songs',               // 'songs' | 'endless'
        vibePrompt: '',              // free-text style/aesthetic prompt appended to every roll
        genres: [],                  // included genres (empty = any not excluded)
        excludeGenres: [],
        moods: [],
        excludeMoods: [],
        instruments: [],             // additive instruments (merged with genre kit, never replaces!)
        excludeInstruments: [],
        spaces: [],
        vocalMode: 'mix',            // 'instrumental' | 'wordless' | 'mix'
        vocaliseStyle: 'auto',       // 'auto' | 'ethereal' | 'humming' | 'rhythmic' | 'choir' | 'hybrid'
        vocal: '',                   // optional pinned vocal timbre
        bpm: null,                   // [lo, hi] or null
        cot: 'full',                 // 'full' | 'melody' | 'off'
        knobs: { energy: 0, density: 0, timbre: 0, arrangement: 0, texture: 0, percussion: 0 },
    }, overrides || {});
}

export const BUILTIN_STATIONS = [
    emptyStation({
        id: 'open-mix',
        name: 'Open Discovery',
        builtin: true,
        vibePrompt: 'rich arrangement, warm stereo mix',
        excludeGenres: ['metal', 'country'],
        vocalMode: 'mix',
        vocaliseStyle: 'auto',
    }),
    emptyStation({
        id: 'midnight-city-pop',
        name: 'Midnight City Pop',
        builtin: true,
        vibePrompt: '1980s Tokyo late night cruise, glossy analog warmth, crisp groove',
        genres: ['City Pop', 'nu-disco', 'jazz-funk'],
        moods: ['nostalgic', 'groovy', 'dreamy', 'upbeat'],
        instruments: ['Rhodes piano', 'groovy bass'],
        spaces: ['warm analog', 'wide stereo'],
        vocalMode: 'mix',
        vocaliseStyle: 'rhythmic',
        bpm: [104, 122],
    }),
    emptyStation({
        id: 'acoustic-humming',
        name: 'Acoustic & Humming',
        builtin: true,
        vibePrompt: 'organic acoustic room, fingerpicked warmth, human feel',
        genres: ['indie folk', 'bossa nova', 'blues'],
        moods: ['warm', 'tender', 'bittersweet', 'calm'],
        instruments: ['acoustic guitar'],
        spaces: ['intimate', 'live room'],
        vocalMode: 'wordless',
        vocaliseStyle: 'humming',
        bpm: [76, 112],
    }),
    emptyStation({
        id: 'lofi-tape',
        name: 'Vinyl & Rhodes',
        builtin: true,
        vibePrompt: 'dusty Rhodes chords, mellow swing, late night study session',
        genres: ['lo-fi', 'downtempo', 'trip-hop', 'R&B'],
        moods: ['calm', 'dreamy', 'warm', 'hypnotic'],
        instruments: ['Rhodes piano'],
        spaces: ['lo-fi texture', 'vintage tape'],
        vocalMode: 'mix',
        vocaliseStyle: 'ethereal',
        bpm: [72, 94],
    }),
    emptyStation({
        id: 'cinematic-postrock',
        name: 'Cinematic & Choir',
        builtin: true,
        vibePrompt: 'widescreen film score dynamics, soaring builds, lush reverb',
        genres: ['post-rock', 'orchestral', 'ambient'],
        moods: ['epic', 'melancholic', 'dreamy', 'euphoric'],
        instruments: ['strings', 'pads'],
        spaces: ['cinematic', 'wide stereo'],
        vocalMode: 'mix',
        vocaliseStyle: 'choir',
        bpm: [68, 118],
    }),
    emptyStation({
        id: 'analog-pulse',
        name: 'Analog Synthwave',
        builtin: true,
        vibePrompt: 'neon arpeggios, punchy retro drums, wide analog chorus',
        genres: ['synthwave', 'house', 'nu-disco'],
        moods: ['energetic', 'nostalgic', 'dark', 'hypnotic'],
        instruments: ['analog synth', 'drum machine'],
        spaces: ['warm analog', 'wide stereo'],
        vocalMode: 'instrumental',
        bpm: [100, 126],
    }),
    emptyStation({
        id: 'jazz-funk-pocket',
        name: 'Jazz-Funk Pocket',
        builtin: true,
        vibePrompt: 'tight rhythm section, live studio energy, horn stabs',
        genres: ['jazz-funk', 'soul', 'bossa nova'],
        moods: ['groovy', 'upbeat', 'warm', 'joyful'],
        instruments: ['groovy bass', 'tight drums'],
        spaces: ['live room', 'crisp'],
        vocalMode: 'mix',
        vocaliseStyle: 'rhythmic',
        bpm: [95, 122],
    }),
    emptyStation({
        id: 'endless-focus',
        name: 'Endless Flow',
        builtin: true,
        mode: 'endless',
        vibePrompt: 'evolving instrumental groove, warm analog pads, subtle percussion, seamless flow',
        genres: ['downtempo', 'lo-fi', 'ambient'],
        moods: ['hypnotic', 'warm', 'calm', 'dreamy'],
        instruments: ['Rhodes piano', 'pads'],
        spaces: ['warm analog', 'wide stereo'],
        vocalMode: 'instrumental',
        vocaliseStyle: 'ethereal',
        bpm: [82, 102],
    }),
];

export function cloneStation(s) {
    return JSON.parse(JSON.stringify(emptyStation(s)));
}

/** Persistent station library (built-ins + user-created/modified presets). */
export function stationStore() {
    const prefs = prefStore('yue2-radio.stations', { activeId: BUILTIN_STATIONS[0].id, custom: [] });
    const all = () => [...BUILTIN_STATIONS, ...(prefs.data.custom || [])];
    return {
        all,
        activeId: () => prefs.data.activeId || BUILTIN_STATIONS[0].id,
        get(id) { return cloneStation(all().find((s) => s.id === id) || BUILTIN_STATIONS[0]); },
        setActive(id) { prefs.set({ activeId: id }); },
        saveCustom(station) {
            const s = cloneStation(station);
            s.builtin = false;
            if (!s.id || BUILTIN_STATIONS.some((b) => b.id === s.id)) s.id = 'user-' + Date.now();
            const list = (prefs.data.custom || []).filter((x) => x.id !== s.id);
            list.push(s);
            prefs.set({ custom: list, activeId: s.id });
            return s;
        },
        deleteCustom(id) {
            const list = (prefs.data.custom || []).filter((x) => x.id !== id);
            const nextId = prefs.data.activeId === id ? BUILTIN_STATIONS[0].id : prefs.data.activeId;
            prefs.set({ custom: list, activeId: nextId });
        },
    };
}
