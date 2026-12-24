// What is asked, and what is never shown.

/**
 * A measure is one question, in the words people read. `one` is asked of a
 * thing by itself, from `low` (1) to `high` (5); `two` of two side by side.
 * A brief may name its own; every answer keeps the words it was asked in.
 */
export const LIKE = { key: 'like', one: 'How much do you like looking at it?', low: 'Not at all', high: 'I love it', two: 'Which do you like more?' };
export const EASY = { key: 'easy', one: 'How easy was it to find your way around?', low: 'I was lost', high: 'Very easy', two: 'Which was easier to use?' };

export const defaultMeasures = (kind) => (kind === 'app' ? [LIKE, EASY] : [LIKE]);

/** Things nobody is shown: they get turned away from, not looked at. Words that
    mean something else as often (fly, bug, tick) are left to whoever looks first. */
const NEVER = ('insect spider beetle ant bee wasp housefly moth butterfly dragonfly cockroach mosquito larva maggot caterpillar earthworm centipede ' +
    'millipede scorpion louse leech slug snail parasite gore blood wound entrails corpse carcass zombie rot vomit slime mold').split(' ');

/** The first word in `text` that is never shown, or ''. */
export function neverShown(text) {
    const words = text.toLowerCase().match(/[a-z]+/g) || [];
    return words.find((w) => NEVER.some((n) => w === n || w === n + 's' || w === n + 'es' || (n.endsWith('y') && w === n.slice(0, -1) + 'ies'))) || '';
}
