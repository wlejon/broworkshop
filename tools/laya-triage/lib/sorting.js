// sorting.js — the piles and the marks, what a model is asked about each
// message for them, and where its answer puts the message.

export const PILES = [
    { name: 'Billing', what: 'invoices, charges, payments, refunds' },
    { name: 'Technical', what: 'bugs, outages, errors, broken features' },
    { name: 'Sales', what: 'pricing, quotes, new contracts, upgrades' },
    { name: 'Security', what: 'account compromise, suspicious logins, data exposure' },
    { name: 'Other', what: 'anything else' },
];

/** Yes or no about a message; those with the first one go on top of their pile. */
export const MARKS = [
    { name: 'urgent', ask: 'Is this blocking work or is there a hard deadline?' },
    { name: 'refund', ask: 'Does the customer ask for a refund or credit?' },
    { name: 'leaving', ask: 'Does the customer threaten to cancel or leave?' },
    { name: 'upset', ask: 'Is the customer angry or upset?' },
];

/** The pile of what the model is not sure enough of. */
export const UNSURE = 'You decide';

// What each model sorts best by, of the ways tried on 18 labelled English
// messages: the English one by names in small letters and the bare message (18
// right, 16 by names as written), the other by the names as written and the
// message as a mail (16 right, 14 by small letters).
const asked = (pile, reads) => (reads === 'english' ? pile.name.toLowerCase() : pile.name);

export function stateFor({ subject, body }, reads) {
    if (reads !== 'english') return { channel: 'email', subject, body };
    return subject ? { subject, body } : { body };
}

export function questionsFor(piles, marks, reads) {
    const q = { pile: { type: 'choice', instructions: 'Which of these does the message belong to?', criteria: Object.fromEntries(piles.map((p) => [asked(p, reads), p.what])) } };
    marks.forEach((m, i) => { q['mark' + i] = { type: 'noul', instructions: m.ask }; });
    return q;
}

/** What is kept of a model's answers: { guess, piles: { name: p }, marks: [p] }. */
export function answerOf(res, piles, marks, reads) {
    const a = res.answers.pile;
    return {
        guess: piles.find((p) => asked(p, reads) === a.choice).name,
        piles: Object.fromEntries(piles.map((p) => [p.name, a.probabilities[asked(p, reads)]])),
        marks: marks.map((_, i) => res.answers['mark' + i].noul),
    };
}

/** Where a message is: where a person put it, else where the model is sure enough it goes. */
export function pileOf({ put, answer }, enough) {
    return put || (answer.piles[answer.guess] >= enough ? answer.guess : UNSURE);
}

export const marksOf = (item, marks) => marks.filter((_, i) => item.answer.marks[i] >= 0.5).map((m) => m.name);

const ENGLISH = new Set('the and to of is are we you our my i it have has for with this that can not your please from when they there would at'.split(' '));
const OTHERS = new Set(('der die das und ist nicht wir ich sie ein eine den mit für auf uns bitte le les des et est pas nous vous je une dans pour el los las que por para una con no es '
    + 'il che non per di sono abbiamo het een van niet wij ik de en på och att det inte vi har ikke og jeg não um uma os nós do w nie się jest na proszę bir ve bu için').split(' '));

/** Which model reads a text: 'english', or 'multilingual' for other letters and other languages in the same ones. */
export function readerOf(text) {
    const letters = text.match(/\p{L}/gu) || [];
    if (letters.filter((c) => c > '\u024f').length > letters.length * 0.3) return 'multilingual';
    const words = text.toLowerCase().match(/\p{L}+/gu) || [], count = (set) => words.filter((w) => set.has(w)).length;
    return count(OTHERS) > count(ENGLISH) ? 'multilingual' : 'english';
}
