// What is asked.

/**
 * A measure is one question about one thing, in the words people read, answered
 * with one to five stars; `words` is what each number of them says. The question
 * is about the brief's purpose, which stands above the thing. A brief may name its
 * own, and cannot change them once it is there.
 */
export const FITS = { key: 'fits', one: 'How well does it do that?', words: ['Not at all', 'Barely', 'Partly', 'Well', 'Exactly that'] };
export const EASY = { key: 'easy', one: 'How easy was it to find your way around?', words: ['I was lost', 'Hard', 'It took a while', 'Easy', 'Very easy'] };

export const defaultMeasures = (kind) => (kind === 'app' ? [FITS, EASY] : [FITS]);
