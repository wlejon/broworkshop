// lib/survey/examples/library.js: the members of a library asked about its hours
// and rooms. The answers are made from a seed by rules written here, so what the
// reading finds can be held against what is so. The old answer three times as
// often as the young and are more content, which is what weights are for.

import { Random } from '/lib/frame/random.js';
import { Answers, draw, madeUp, survey } from '../index.js';

export const LIBRARY = `# The library and you
about: Hill Street library asks its members about hours and rooms, to decide what to change next spring.
asker: Hill Street library
anonymous: 5
thanks: Thank you. What comes of it will hang beside the entrance.

## Your visits
visits. How many times did you come to the library in the last 4 weeks?
must
( ) Not at all
( ) Once or twice
( ) 3 to 5 times
( ) 6 times or more

uses. What did you do there?
if: visits is not "Not at all"
shuffle
[ ] Borrow or return books
[ ] Work or study
[ ] Read the papers
[ ] Meet somebody
[ ] other: Something else
[ ] alone: None of these

## Hours and rooms
hours. How satisfied or dissatisfied are you with the opening hours?
scale: satisfied
none: Don't know

wish. What one thing should change?
text: 3

staff. How far do you agree or disagree?
scale: agree
- The staff know where things are.
- The staff take time for me.
- reversed: Asking for help is a bother.
- The staff find what I need.
- I feel welcome at the desk.
- The library is near my home.

friend. Did you tell a friend about the library this year?
( ) Yes
( ) No
( ) Don't know

## About you
age. How old are you?
background
( ) Under 30
( ) 30 to 59
( ) 60 or older
( ) Prefer not to say
`;

/** What is so: shares of the ages among members, how often each age answers, and what each thinks. */
export const TRUTH = {
    members: 4000,
    ages: { 'Under 30': 0.25, '30 to 59': 0.45, '60 or older': 0.3 },
    answers: { 'Under 30': 0.25, '30 to 59': 0.4, '60 or older': 0.75 },
    /** The share that is satisfied with the hours. */
    content: { 'Under 30': 0.35, '30 to 59': 0.5, '60 or older': 0.8 },
    contentOfAll: 0.25 * 0.35 + 0.45 * 0.5 + 0.3 * 0.8,
    /** The same in every age. */
    friend: 0.6,
    odd: 'The library is near my home.',
    wishes: { hours: 0.45, noise: 0.3, books: 0.25 },
};

const WISHES = {
    hours: ['Please open on Sunday.', 'Longer opening in the evening, I work until six.', 'Open on Sunday morning, and longer in the evening.', 'Evening opening twice a week would help.', 'I can never come: open later in the evening!', 'Sunday opening.'],
    noise: ['The reading room is too noisy.', 'It is noisy near the stairs, a quiet room is missing.', 'A quiet room for reading, without telephones.', 'Too much noise from the reading room downstairs.', 'Make one room a quiet room.'],
    books: ['More new books.', 'New novels come too late.', 'More books in other languages.', 'Buy more new novels.', 'Books for small children, new ones.'],
};

/** The answers of the members who were drawn and answered: `{ survey, answers, targets, truth }`. */
export function library({ seed = 7, invited = 1200, path = null } = {}) {
    const s = survey(LIBRARY), dice = new Random(seed), ages = Object.keys(TRUTH.ages), answers = new Answers(s, { how: 'random', population: TRUTH.members, invited, path });
    const among = (shares) => { let u = dice.uniform(); const keys = Object.keys(shares); for (const k of keys) { u -= shares[k]; if (u < 0) return k; } return keys[keys.length - 1]; };
    const members = Array.from({ length: TRUTH.members }, (_, i) => ages[i < 1000 ? 0 : i < 2800 ? 1 : 2]);
    for (const m of draw(members, invited, { seed: seed + 1 })) {
        if (dice.uniform() >= TRUTH.answers[m]) continue;
        const likes = dice.normal(), step = (x) => Math.max(1, Math.min(5, Math.round(x)));
        answers.add(madeUp(s, dice, (q) => {
            if (q.id === 'age') return dice.uniform() < 0.03 ? 'Prefer not to say' : m;
            if (q.id === 'visits') return among({ 'Not at all': 0.2, 'Once or twice': 0.4, '3 to 5 times': 0.25, '6 times or more': 0.15 });
            if (q.id === 'hours') return dice.uniform() < TRUTH.content[m] ? 4 + dice.int(2) : 1 + dice.int(3);
            if (q.id === 'friend') return dice.uniform() < TRUTH.friend ? 'Yes' : 'No';
            if (q.id === 'staff') return Object.fromEntries(q.items.map((t, i) => { const x = step(3.3 + (t.text === TRUTH.odd ? 1.1 * dice.normal() : 0.9 * likes + 0.7 * dice.normal())); return [i, t.reversed ? 6 - x : x]; }));
            if (q.id === 'wish') { if (dice.uniform() < 0.4) return null; const list = WISHES[among(TRUTH.wishes)]; return list[dice.int(list.length)]; }
            return undefined;
        }), { save: false });
    }
    answers.save();
    return { survey: s, answers, targets: { age: TRUTH.ages }, truth: TRUTH };
}
