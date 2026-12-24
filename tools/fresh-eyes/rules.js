// What is asked.

/**
 * A measure is one question about one thing, in the words people read, answered
 * with one to five stars; `words` is what each number of them says. A brief may
 * name its own, and cannot change them once it is there.
 */
export const LIKE = { key: 'like', one: 'How much do you like it?', words: ['Not at all', 'Not much', "It's fine", 'I like it', 'I love it'] };
export const EASY = { key: 'easy', one: 'How easy was it to find your way around?', words: ['I was lost', 'Hard', "It's fine", 'Easy', 'Very easy'] };

export const defaultMeasures = (kind) => (kind === 'app' ? [LIKE, EASY] : [LIKE]);
