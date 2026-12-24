// phones.js — the sounds words are made of, as a woman's mouth makes them.
// Named as in ARPAbet ('L IH T AH L' is "little"). Frequencies in Hz.
//
// Vowels: `f` the first four resonances; a glide has `to`, where it ends.
// Consonants: `kind`, `len` (s) how long one is, and by kind
//   glide   l r w y: a vowel's sort of sound, `f`, quieter by `voice`
//   nasal   m n ng: the mouth shut and the nose open
//   fric    breath through a narrow place: `hiss` [[Hz, width, level], ...], `air` its loudness, `voice` of the folds
//   stop    shut for `len`, then a `burst` of `hiss` and `puff` s of breath before the folds start
// `locus` [F2, k, F3]: where the second resonance comes from or goes to beside a
// vowel, F2 + k * (the vowel's); it is this, more than the noise, that says which consonant.

const v = (f, to) => ({ kind: 'vowel', f, to });
export const PHONES = {
    IY: v([400, 2700, 3300, 4250]), IH: v([480, 2300, 3050, 4200]), EY: v([530, 2250, 3000, 4200], [410, 2650, 3250, 4250]),
    EH: v([690, 2030, 2950, 4150]), AE: v([860, 1880, 2900, 4100]), AA: v([900, 1420, 2800, 4050]), AO: v([700, 1080, 2800, 4000]),
    AH: v([760, 1340, 2880, 4050]), AX: v([560, 1550, 2880, 4100]), UH: v([510, 1220, 2780, 4050]), UW: v([400, 1020, 2700, 4000]),
    ER: v([520, 1500, 1920, 3700]), OW: v([590, 1090, 2780, 4000], [430, 880, 2700, 4000]),
    AY: v([920, 1480, 2800, 4050], [440, 2350, 3050, 4200]), AW: v([880, 1450, 2800, 4050], [470, 1000, 2700, 4000]), OY: v([620, 1000, 2750, 4000], [440, 2300, 3050, 4200]),

    L: { kind: 'glide', len: 0.085, f: [380, 1450, 3150, 4100], voice: 0.55, move: 0.032 },
    LL: { kind: 'glide', len: 0.11, f: [450, 900, 2950, 4000], voice: 0.7, move: 0.10 },   // the one that ends a word
    R: { kind: 'glide', len: 0.09, f: [370, 1230, 1700, 3500], voice: 0.7, move: 0.09 },
    W: { kind: 'glide', len: 0.09, f: [340, 680, 2350, 3700], voice: 0.62, move: 0.09 },
    Y: { kind: 'glide', len: 0.08, f: [310, 2650, 3350, 4250], voice: 0.62, move: 0.09 },

    M: { kind: 'nasal', len: 0.095, f: [470, 1250, 2300, 3700], voice: 0.8, zero: 900, locus: [330, 0.72, 2600] },
    N: { kind: 'nasal', len: 0.09, f: [470, 1550, 2700, 3900], voice: 0.8, zero: 1500, locus: [1150, 0.42, 3000] },
    NG: { kind: 'nasal', len: 0.11, f: [470, 1950, 2750, 3900], voice: 0.8, zero: 2600, locus: [700, 0.85, 2750] },

    F: { kind: 'fric', len: 0.12, voice: 0, air: 0.45, hiss: [[1400, 1800, 0.6], [3800, 4500, 0.6], [8500, 7000, 0.45]], locus: [330, 0.72, 2600] },
    V: { kind: 'fric', len: 0.065, voice: 0.42, air: 0.18, hiss: [[1400, 1800, 0.6], [3800, 4500, 0.6], [8500, 7000, 0.4]], locus: [330, 0.72, 2600] },
    TH: { kind: 'fric', len: 0.10, voice: 0, air: 0.24, hiss: [[1700, 2200, 0.3], [6500, 5000, 0.7], [10000, 6000, 0.7]], locus: [1000, 0.45, 2950] },
    DH: { kind: 'fric', len: 0.05, voice: 0.48, air: 0.09, hiss: [[1700, 2200, 0.4], [6500, 5000, 0.7], [10000, 6000, 0.5]], locus: [1000, 0.45, 2950] },
    S: { kind: 'fric', len: 0.125, voice: 0, air: 0.6, hiss: [[4700, 1500, 0.25], [7600, 2400, 1], [10500, 3500, 0.7]], locus: [1150, 0.42, 3050] },
    Z: { kind: 'fric', len: 0.095, voice: 0.36, air: 0.24, hiss: [[4700, 1500, 0.25], [7600, 2400, 1], [10500, 3500, 0.6]], locus: [1150, 0.42, 3050] },
    SH: { kind: 'fric', len: 0.12, voice: 0, air: 0.42, hiss: [[2900, 900, 0.9], [4300, 1500, 0.8], [6800, 3000, 0.4]], locus: [1300, 0.45, 2900] },
    HH: { kind: 'breath', len: 0.075 },

    P: { kind: 'stop', len: 0.065, puff: 0.045, burst: 0.5, hiss: [[1100, 1600, 0.8], [3500, 4000, 0.4], [7000, 5000, 0.2]], locus: [330, 0.72, 2600] },
    B: { kind: 'stop', len: 0.06, puff: 0.006, burst: 0.5, hum: 0.035, hiss: [[1100, 1600, 0.8], [3500, 4000, 0.4], [7000, 5000, 0.1]], locus: [330, 0.72, 2600] },
    T: { kind: 'stop', len: 0.055, puff: 0.045, burst: 0.55, hiss: [[4300, 1800, 0.8], [6800, 3000, 0.9], [9500, 4000, 0.4]], locus: [1150, 0.42, 3050] },
    D: { kind: 'stop', len: 0.05, puff: 0.008, burst: 0.55, hum: 0.035, hiss: [[4200, 1800, 0.8], [6500, 3000, 0.7], [9500, 4000, 0.3]], locus: [1150, 0.42, 3050] },
    K: { kind: 'stop', len: 0.06, puff: 0.05, burst: 0.8, hiss: [[0, 500, 1], [4600, 2200, 0.35], [7500, 3500, 0.15]], locus: [700, 0.85, 2700] },
    G: { kind: 'stop', len: 0.055, puff: 0.018, burst: 0.65, hum: 0.035, hiss: [[0, 500, 1], [4600, 2200, 0.3], [7500, 3500, 0.1]], locus: [700, 0.85, 2700] },
};
PHONES.ZH = { ...PHONES.SH, len: 0.08, voice: 0.4, air: 0.2 };
PHONES.DX = { ...PHONES.D, len: 0.022, puff: 0.004, burst: 0.16, hum: 0.55 };   // the quick one in 'water'
PHONES.CH = { ...PHONES.SH, kind: 'stop', len: 0.05, puff: 0, burst: 0.5, hold: 0.07 };
PHONES.JH = { ...PHONES.SH, kind: 'stop', len: 0.045, puff: 0, burst: 0.36, hold: 0.045, hum: 0.035 };
