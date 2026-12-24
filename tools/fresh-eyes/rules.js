// What is asked.

/**
 * A measure is one question about one thing, in the words people read, answered
 * with one to five stars; `words` is what each number of them says. Every brief
 * asks one or two of its own: the one thing its purpose comes down to, so plain
 * that nobody has to make up what it means ("How cute is it?"). How well the thing is
 * made is asked besides, so that the one is not taken for the other.
 */
export const MADE = { key: 'made', one: 'How well made is it?', words: ['Broken', 'Clumsy', 'Passable', 'Well made', 'Beautifully made'] };

export const asked = (own) => [...own, MADE];
