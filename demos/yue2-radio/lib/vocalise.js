// Instrumental structures & rich wordless vocalise sheets for YuE2.
//
// YuE2 sings with great vocal timbre and musical phrasing while generated
// lyrics pull listeners out of immersion. This module treats voice as an
// instrument: pure instrumental arrangements plus five genre-aware wordless
// vocalise palettes (ethereal pads, intimate humming, rhythmic scat/chops,
// choir/anthemic, and hybrid instrumental-verse + wordless-chorus).

export const VOCAL_MODES = ['instrumental', 'wordless', 'mix'];
export const VOCALISE_STYLES = ['auto', 'ethereal', 'humming', 'rhythmic', 'choir', 'hybrid'];

/** Deterministic PRNG (mulberry32). */
export function rngFrom(seed) {
    let a = (seed >>> 0) || 1;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const pick = (rng, list) => list[Math.floor(rng() * list.length) % list.length];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ── Instrumental sheets ─────────────────────────────────────────────────────
const INST_SHEETS = [
    '[Intro]\n\n[Instrumental]\n\n[Interlude]\n\n[Instrumental]\n\n[Outro]\n',
    '[Intro]\n\n[Instrumental]\n\n[Bridge]\n\n[Instrumental]\n\n[Outro]\n',
    '[Intro]\n\n[Instrumental]\n\n[Interlude]\n\n[Instrumental]\n\n[Interlude]\n\n[Outro]\n',
];

// ── Wordless vocalise palettes ──────────────────────────────────────────────
// Each palette shapes syllable choice, phrase density, and breathing room.
const PALETTES = {
    ethereal: {
        syl: ['ooh', 'ah', 'oooh', 'aah', 'oh', 'mm'],
        voices: ['ethereal female vocal', 'breathy vocal', 'airy falsetto', 'warm female vocal'],
        line: (r) => {
            const a = pick(r, ['ooh', 'ah', 'oooh', 'oh']);
            const b = pick(r, ['ah', 'ooh', 'mm', 'aah']);
            return rngPickPattern(r, [
                () => cap(a) + ', ' + b,
                () => cap(a) + ' ' + a + ', ' + b,
                () => cap(a) + ' — ' + b + ' ' + a,
            ]);
        },
        hook: (r) => {
            const a = pick(r, ['oooh', 'ooh', 'ah']);
            const b = pick(r, ['aah', 'oh', 'mm']);
            return [cap(a) + ', ' + b, cap(a) + ' ' + b + ', ' + a, cap(b) + ', ' + a + ' ' + a];
        },
        shape: [
            ['Instrumental', 'Verse', 'Chorus', 'Interlude', 'Chorus'],
            ['Instrumental', 'Chorus', 'Interlude', 'Verse', 'Chorus'],
        ],
    },
    humming: {
        syl: ['mm', 'hmm', 'mmm', 'oo', 'oh'],
        voices: ['warm humming vocal', 'intimate male vocal', 'soft female vocal', 'gentle falsetto'],
        line: (r) => {
            const a = pick(r, ['mm', 'hmm', 'mmm']);
            const b = pick(r, ['mm', 'oo', 'hmm', 'oh']);
            return rngPickPattern(r, [
                () => cap(a) + ' ' + a + ', ' + b,
                () => cap(a) + ', ' + b + ' ' + a,
                () => cap(b) + ' ' + a + ' ' + a,
            ]);
        },
        hook: (r) => {
            const a = pick(r, ['mmm', 'hmm', 'mm']);
            const b = pick(r, ['oo', 'oh', 'mm']);
            return [cap(a) + ' ' + a + ', ' + b, cap(b) + ', ' + a + ' ' + b, cap(a) + ', ' + a + ' ' + a];
        },
        shape: [
            ['Verse', 'Chorus', 'Interlude', 'Verse', 'Chorus'],
            ['Instrumental', 'Verse', 'Chorus', 'Instrumental', 'Chorus'],
        ],
    },
    rhythmic: {
        syl: ['da', 'ba', 'la', 'na', 'do', 'pa', 'hey', 'oh'],
        voices: ['groovy female vocal', 'soulful male vocal', 'bright lead vocal', 'layered vocal harmonies'],
        line: (r) => {
            const a = pick(r, ['da', 'ba', 'la', 'na']);
            const b = pick(r, ['ba', 'da', 'do', 'la', 'oh']);
            return rngPickPattern(r, [
                () => cap(a) + ' ' + b + ' ' + a + ', ' + a + ' ' + b,
                () => cap(a) + ' ' + a + ' ' + b + ', ' + b + ' ' + a + ' ' + a,
                () => cap(a) + ' ' + b + ', ' + a + ' ' + b + ' ' + pick(r, ['oh', 'la', 'da']),
            ]);
        },
        hook: (r) => {
            const a = pick(r, ['la', 'da', 'na', 'ba']);
            const b = pick(r, ['da', 'ba', 'oh', 'la']);
            return [
                cap(a) + ' ' + a + ' ' + b + ', ' + a + ' ' + b,
                cap(b) + ' ' + a + ' ' + a + ', ' + a + ' ' + a,
                cap(a) + ' ' + b + ' ' + a + ', ' + pick(r, ['oh', 'hey', 'ooh']) + ' ' + a,
                cap(a) + ' ' + a + ', ' + b + ' ' + a,
            ];
        },
        shape: [
            ['Verse', 'Chorus', 'Interlude', 'Verse', 'Chorus', 'Chorus'],
            ['Verse', 'Pre-Chorus', 'Chorus', 'Instrumental', 'Chorus'],
        ],
    },
    choir: {
        syl: ['ah', 'oh', 'oo', 'aah', 'ooh'],
        voices: ['choir', 'layered choir vocal', 'soaring vocal harmonies', 'wordless choir'],
        line: (r) => {
            const a = pick(r, ['ah', 'oh', 'aah', 'ooh']);
            const b = pick(r, ['oo', 'ah', 'oh']);
            return cap(a) + ' ' + b + ', ' + a + ' ' + a;
        },
        hook: (r) => {
            const a = pick(r, ['aah', 'ooh', 'oh']);
            const b = pick(r, ['ah', 'oo', 'oh']);
            return [cap(a) + ', ' + b + ' ' + a, cap(b) + ' ' + a + ', ' + a + ' ' + b, cap(a) + ' ' + a + ', ' + b];
        },
        shape: [
            ['Instrumental', 'Chorus', 'Interlude', 'Bridge', 'Chorus'],
            ['Instrumental', 'Verse', 'Chorus', 'Instrumental', 'Chorus'],
        ],
    },
    // Hybrid: instrumental verses with a wordless vocal hook entering on the chorus.
    hybrid: {
        syl: ['ooh', 'ah', 'la', 'oh', 'mm'],
        voices: ['warm female vocal', 'breathy vocal', 'falsetto', 'layered vocal harmonies'],
        line: (r) => cap(pick(r, ['ooh', 'ah', 'mm'])) + ', ' + pick(r, ['ah', 'oh', 'ooh']),
        hook: (r) => {
            const a = pick(r, ['ooh', 'ah', 'la', 'oh']);
            const b = pick(r, ['ah', 'ooh', 'oh', 'mm']);
            return [
                cap(a) + ' ' + a + ', ' + b,
                cap(b) + ' ' + a + ', ' + a + ' ' + b,
                cap(a) + ', ' + b + ' ' + a,
            ];
        },
        shape: [
            ['Instrumental', 'Chorus', 'Instrumental', 'Chorus', 'Interlude', 'Chorus'],
            ['Instrumental', 'Chorus', 'Interlude', 'Instrumental', 'Chorus'],
        ],
    },
};

function rngPickPattern(rng, fns) { return pick(rng, fns)(); }

/** Pick the wordless palette that best suits a genre + mood when set to 'auto'. */
export function resolveVocaliseStyle(requested, genre, mood) {
    if (requested && requested !== 'auto' && PALETTES[requested]) return requested;
    const g = String(genre || '').toLowerCase();
    const m = String(mood || '').toLowerCase();
    if (g.includes('orchestral') || g.includes('gospel') || m === 'epic') return 'choir';
    if (g.includes('ambient') || g.includes('post-rock') || m === 'dreamy' || m === 'calm') return 'ethereal';
    if (g.includes('folk') || g.includes('lo-fi') || g.includes('blues') || m === 'tender' || m === 'intimate') return 'humming';
    if (g.includes('funk') || g.includes('disco') || g.includes('city pop') || g.includes('bossa') || g.includes('house') || g.includes('edm')) {
        return 'rhythmic';
    }
    return 'hybrid';
}

/** Suggest a vocal tag for a wordless concept when none is pinned. */
export function vocalTagFor(paletteName, rng) {
    const p = PALETTES[paletteName] || PALETTES.hybrid;
    return pick(rng, p.voices);
}

// ── Clean, evocative track titles (no Mad-Libs clichés) ─────────────────────
const TITLE_A = [
    'Amber', 'Velvet', 'Copper', 'Cobalt', 'Silver', 'Hollow', 'Distant', 'Quiet', 'Warm', 'Nocturne',
    'Drift', 'Glass', 'Soft', 'Paper', 'Late', 'Low', 'Bright', 'Pale', 'Golden', 'Static',
    'Slow', 'Clear', 'Deep', 'Midnight', 'Warmth', 'Dawn', 'Dusk', 'Rain', 'Cedar', 'Saffron',
];
const TITLE_B = [
    'Transit', 'Harbor', 'Signal', 'Horizon', 'Tape', 'Corridor', 'Current', 'Avenue', 'Room', 'Pulse',
    'Coast', 'Echo', 'Tide', 'Terrace', 'Drift', 'Skyline', 'Motion', 'Window', 'Garden', 'Frame',
    'Circuit', 'Channel', 'Loop', 'Shadow', 'Lantern', 'Passage', 'Bridge', 'Meadow', 'Station', 'Wave',
];

export function makeTrackTitle(rng, genre, mood) {
    const roll = rng();
    if (roll < 0.72) return pick(rng, TITLE_A) + ' ' + pick(rng, TITLE_B);
    if (roll < 0.90) return pick(rng, TITLE_A) + ' ' + cap(String(genre || 'Session').split(/\s+/)[0]);
    return cap(String(mood || 'Night')) + ' ' + pick(rng, TITLE_B);
}

/**
 * Build a YuE2 lyric sheet + title for an instrumental or wordless track.
 * Returns { title, lyrics, vocaliseStyle, vocalTag }.
 */
export function buildSheet(opts) {
    const rng = rngFrom((opts.seed ^ 0x9e3779b9) >>> 0);
    const title = opts.title || makeTrackTitle(rng, opts.genre, opts.mood);
    if (opts.customLyrics && opts.customLyrics.trim()) {
        const clean = opts.customLyrics.trimEnd() + '\n';
        return { title, lyrics: clean, vocaliseStyle: 'custom', vocalTag: opts.vocal || 'warm lead vocal' };
    }
    if (opts.instrumental) {
        return { title, lyrics: pick(rng, INST_SHEETS), vocaliseStyle: 'instrumental', vocalTag: 'instrumental' };
    }
    const styleKey = resolveVocaliseStyle(opts.vocaliseStyle, opts.genre, opts.mood);
    const pal = PALETTES[styleKey] || PALETTES.hybrid;
    const shape = pick(rng, pal.shape);
    const hook = pal.hook(rng);
    const blocks = ['[Intro]\n'];
    for (const sec of shape) {
        if (sec === 'Instrumental' || sec === 'Interlude') {
            blocks.push('[' + sec + ']\n');
        } else if (sec === 'Chorus') {
            blocks.push('[Chorus]\n' + hook.join('\n') + '\n');
        } else {
            const n = sec === 'Pre-Chorus' || sec === 'Bridge' ? 2 : 3;
            const lines = Array.from({ length: n }, () => pal.line(rng));
            blocks.push('[' + sec + ']\n' + lines.join('\n') + '\n');
        }
    }
    blocks.push('[Outro]\n');
    return {
        title,
        lyrics: blocks.join('\n'),
        vocaliseStyle: styleKey,
        vocalTag: opts.vocal || vocalTagFor(styleKey, rng),
    };
}

/** Short wordless vocalise sheet for YuE2Endless targets (null for pure instrumental). */
export function endlessVocaliseSheet(styleName, seed) {
    if (!styleName || styleName === 'instrumental') return null;
    const rng = rngFrom((seed ^ 0x517cc1b7) >>> 0);
    const pal = PALETTES[styleName] || PALETTES.ethereal;
    const hook = pal.hook(rng).slice(0, 2);
    return '[Instrumental]\n\n[Chorus]\n' + hook.join('\n') + '\n\n[Interlude]\n\n[Instrumental]\n';
}
