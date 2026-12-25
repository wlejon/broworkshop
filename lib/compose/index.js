// lib/compose — writing music over bro.score. See README.md.

export { Line, Sheet, bassIn, barLength, chordAt, chords, dice, joined, line, part, tonesIn } from './core.js';
export { awayFrom, energyOf, phrase, plan, sonata, variations } from './plan.js';
export { OPERATIONS, develop, divide, fragment, head, liquidate, occurrences, rekey, sequence, tail, voicesOf } from './develop.js';
export { laid, weave } from './weave.js';
export { answer, entered, fugue, fugueFaults, invertible, strettos } from './fugue.js';
export { hands, harmonise, lead, parallels, progress, suspend } from './harmony.js';
export { FIGURES, contour, counter, figure, fit, sing, strike, vary } from './melody.js';
export { balance, breathOf, breathe, carry, doubled, placed, suits, whoFor } from './orchestra.js';
export { DRUMS, drums } from './drums.js';
export { fingered, fretting, reach } from './guitar.js';
export { interpret, leading, mark, phrasesOf } from './express.js';
export { measure, parallelsOf, report, review } from './review.js';
