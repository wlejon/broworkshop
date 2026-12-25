// lib/survey/examples/box.js: a farm asks what a weekly box of vegetables should
// be: what matters most, which offer people would take, and which name they like.
// Everybody chooses by the worths written here, and by chance, so the reading can
// be held against them. The first of two names is taken a little more often.

import { Random } from '/lib/frame/random.js';
import { Answers, madeUp, survey } from '../index.js';

export const BOX = `# A weekly box of vegetables
about: Millbrook farm wants to sell a weekly box, and asks what should be in it before it plans the fields.
asker: Millbrook farm
anonymous: 5

matters. Which of these matters most to you in a weekly box, and which least?
best: 4 at a time, 6 times
- It was picked the same day
- I know what comes next week
- I can leave out what I dislike
- It has no plastic round it
- There are recipes with it
- I can skip a week
- It has fruit in it
- It has things I have never tried

offer. Which of these would you take?
help: Everything else about them is the same.
cards: 3 at a time, 8 times
- Price: £10 | £14 | £18 | £22
- Size: Small | Medium | Large
- Delivery: To the door | Pick up nearby
neither: None of them

name. Which name do you like better?
pairs: 6
- Millbrook Box
- The Weekly Dig
- Green Friday
- Field to Door
- Root and Leaf

home. How many people live in your home?
background
( ) 1
( ) 2
( ) 3 or more
`;

/** The worths people choose by. An offer's is the sum of its parts. */
export const WORTHS = {
    matters: [1.2, -0.2, 0.8, 0.3, -0.9, 0.5, -0.4, -1.3],
    offer: { pound: -0.15, Size: [0, 0.6, 0.9], Delivery: [0, -0.6], neither: -2.6 },
    /** The same in pounds: a medium box is worth 4 more than a small one, picking it up 4 less than the door. */
    pounds: { Medium: 4, Large: 6, 'Pick up nearby': -4 },
    name: [0.6, 0.1, -0.9, 0.5, -0.3], first: 0.3,
};
const PRICES = [10, 14, 18, 22];

/** The answers of people who chose to answer: `{ survey, answers, truth }`. */
export function box({ seed = 11, people = 400, path = null } = {}) {
    const s = survey(BOX), dice = new Random(seed), answers = new Answers(s, { how: 'open', path });
    const take = (worths) => { const e = worths.map(Math.exp), all = e.reduce((a, b) => a + b, 0); let u = dice.uniform() * all; for (let i = 0; i < e.length; i++) { u -= e[i]; if (u < 0) return i; } return e.length - 1; };
    for (let i = 0; i < people; i++) answers.add(madeUp(s, dice, (q) => {
        if (!q.design) return undefined;
        const version = dice.int(q.design.length), sets = q.design[version];
        return { version, picks: sets.map((set) => {
            if (q.id === 'matters') { const w = set.map((k) => WORTHS.matters[k]), best = take(w), rest = set.map((_, k) => k).filter((k) => k !== best); return [best, rest[take(rest.map((k) => -w[k]))]]; }
            if (q.id === 'name') return take([WORTHS.name[set[0]] + WORTHS.first, WORTHS.name[set[1]]]);
            const o = WORTHS.offer;
            return take([...set.map(([p, size, way]) => o.pound * PRICES[p] + o.Size[size] + o.Delivery[way]), o.neither]);
        }) };
    }), { save: false });
    answers.save();
    return { survey: s, answers, truth: WORTHS };
}
