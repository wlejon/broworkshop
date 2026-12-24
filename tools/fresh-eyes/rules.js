// What is asked.

/**
 * A measure is one question, in the words people read. `one` is asked of a
 * thing by itself, from `low` (1) to `high` (5); `two` of two side by side.
 * A brief may name its own; every answer keeps the words it was asked in.
 */
export const LIKE = { key: 'like', one: 'How much do you like looking at it?', low: 'Not at all', high: 'I love it', two: 'Which do you like more?' };
export const EASY = { key: 'easy', one: 'How easy was it to find your way around?', low: 'I was lost', high: 'Very easy', two: 'Which was easier to use?' };

export const defaultMeasures = (kind) => (kind === 'app' ? [LIKE, EASY] : [LIKE]);
