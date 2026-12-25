// personal.js — one person's page with writing: who, what to read, and a feed.

import { listing, site, text } from '../index.js';

/** A pendulum and the arc it swings through. */
const PENDULUM = `<svg viewBox="0 0 720 420"><rect width="720" height="420" fill="#efe9dd"/><path d="M186 330A290 290 0 0 0 534 330" fill="none" stroke="#8b8172" stroke-width="2" stroke-dasharray="6 7"/><path d="M360 40V388" stroke="#8b8172" stroke-width="2" stroke-dasharray="6 7"/><g stroke="#3a3128" stroke-width="5" stroke-linecap="round"><path d="M360 40L213 291"/><path d="M330 40H390" stroke-width="9"/></g><circle cx="205" cy="304" r="34" fill="#9c5a24"/><circle cx="205" cy="304" r="20" fill="#c98544"/><path d="M360 130A90 90 0 0 1 314 118" fill="none" stroke="#9c5a24" stroke-width="4"/><circle cx="360" cy="40" r="8" fill="#9c5a24"/></svg>`;

const WRITING = [
    { title: 'Listen before you open it', date: '2026-11-09', description: 'What the sound of a clock tells you before any screw is turned.', markdown: `People bring me a clock and say that it has stopped. I put it on the bench, level it, give the pendulum a push and shut my eyes.

A healthy clock says *tick, tock* with the same silence on both sides. If it says *tick-tock, ... tick-tock*, limping, it is **out of beat**: the pendulum lets one tooth of the wheel go sooner than the other. It will run for a minute, or an hour, and stop. Nothing is worn, nothing is broken. Somebody moved it to dust the shelf.

## Setting the beat

1. Stand the clock where it is going to live. Do not trust the shelf; trust your ears.
2. Let the pendulum come to rest, then move it slowly to the left until you hear a tick. See how far it went.
3. Do the same to the right.
4. If the ways differ, bend the crutch, the thin arm behind the pendulum, a very little towards the side with the *longer* way.
5. Listen again.

A match under one foot of the case does as well, and is what I tell people on the telephone.

I charge nothing for this. It takes four minutes, and it is the only repair after which people look at me as though I had done magic.` },
    { title: 'Half a second a day for each degree', date: '2026-09-21', description: 'Why a clock with a steel pendulum loses in summer, worked out on the back of a bill.', picture: 'pendulum', alt: 'A drawing of a pendulum at the end of its swing, with its arc dashed', markdown: `A customer wrote that her clock loses in August and gains in January, and asked whether that was in her head. It is in the rod.

The time of a pendulum's swing goes with the square root of its length. Make it longer by some small share, and it slows by *half* that share. Steel grows by about 11.5 millionths for each degree Celsius, so the clock slows by about 5.75 millionths.

A day has 86,400 seconds. That makes

~~~text
86,400 s x 5.75 / 1,000,000 = 0.50 s a day, for each degree
~~~

Her hall is 12 degrees in January and 24 in August: six seconds a day, three minutes in a month. She had written "about three minutes".

## What was done about it

| Rod | Growth for each degree | Loss a day for each degree |
|---|---:|---:|
| Brass | 19 millionths | 0.82 s |
| Steel | 11.5 millionths | 0.50 s |
| Dry pine, along the grain | about 4 millionths | about 0.2 s |
| Invar | about 1 millionth | about 0.05 s |

Wood is the surprise. A varnished wooden rod, the cheapest there is, beats steel by far; it is damp that troubles it, more than heat.[^invar]

Harrison took another way in the 1720s: rods of brass and steel side by side, so arranged that the brass pushes the bob up by as much as the steel lets it down. It is called a gridiron, and it looks like one.

I wrote back that she could turn the nut under the bob in May and again in October. She answered that she would rather know what month it was by the clock.

[^invar]: An alloy of iron and nickel. Charles Guillaume had the Nobel prize in physics for it and its relations in 1920.` },
    { title: 'Four strokes for four', date: '2026-06-02', description: 'On clock faces that say IIII where a Roman would be marked wrong, and the stories told about it.', markdown: `Look at a clock with Roman numerals and you will most likely find IIII at the four and IX, properly, at the nine. I am asked about it once a week, and I have collected the answers people give *me*.

- **A king did it.** Louis XIV, or Charles V, or whoever is at hand, told his clockmaker that IV was wrong and would not hear otherwise. There is no record of it, and clocks had it before either.
- **It honours Jupiter.** IV begins IVPPITER. But the Romans wrote IIII quite happily, on gates and milestones, long after the god was at his height.
- **It balances the VIII.** Across the dial from the heavy VIII a thin IV looks lost. This one I believe, at least as a reason to *keep* it.
- **It saves metal.** With IIII a set of numerals takes twenty I's, four V's and four X's: four casts of the same mould. It is neat, and I have never seen the mould.

The dull answer is likely the true one. IIII was an ordinary way to write four for a very long time, clockmakers wrote it because everybody did, and then went on because clocks looked like that.

> The dial is the one part of a clock that nobody ever asks me to improve.

When I repaint a dial I put back what was there. Once it was IV, on a church, and I looked at it for a whole morning before I could do it.` },
    { title: 'The drawer of other people\u2019s screws', date: '2026-02-15', description: 'What thirty years of earlier repairs look like from the inside, and what I leave for the next one.', markdown: `Inside the back plate of an old clock there are often scratches: a name, a date, sometimes a price. Repairers signed their work where only another repairer would see it. The oldest I have found says *J. Pell cleand 1804*.

They left other things too. Solder where a pin should be. A screw from a sewing machine. Once, a sliver of a playing card, the seven of clubs, packed behind a wheel to take up the wear; it had done so for perhaps eighty years, and I put it back.

I used to be angry at these. Now I keep a drawer. When I take out a wrong screw, it goes in there with a slip that says where it was, for it kept a clock going in some year when nobody had the right one.

## What I do for the next one

- Nothing that cannot be undone. No glue where a taper pin will hold.
- What I replace goes into a small bag inside the case.
- A card behind the door, in pencil, says what I did and what I was *unsure* of. That second part is the useful one.

And I scratch nothing. But I can see why they did.` },
];

export const personal = (more = {}) => site({
    name: 'Ines Calloway', url: 'https://inescalloway.example', author: 'Ines Calloway', description: 'I mend clocks in a former fish shop, and write about what I find in them.',
    design: { look: 'paper' }, menu: [['Writing', '/writing/'], ['Clocks', '/clocks/']],
    images: { pendulum: PENDULUM },
    collections: { writing: { path: '/writing/', title: 'Writing', description: 'Notes from the bench, a few times a year.', layout: 'article', feed: true, items: WRITING } },
    pages: {
        '/': { title: 'Ines Calloway', head: 'Ines Calloway: clocks, and writing about them', description: 'I mend clocks in a former fish shop, and write about what I find in them.', sections: [
            text(`I mend clocks that have a pendulum or a balance, in a shop that sold fish until 1998. On damp days one can still tell.

I learned it from my aunt, who had it from the navy. Before that I taught physics for eleven years, which is the same work with less brass. Between clocks I write down what I find in them.

If yours has stopped, [read this first](/writing/listen-before-you-open-it/ "Listen before you open it"): there is a fair chance that you can mend it yourself, for nothing. If not, [this is how I work](/clocks/).`),
            listing({ title: 'Lately written', from: 'writing', count: 3, more: ['All the writing', '/writing/'] }),
        ] },
        '/clocks/': { title: 'If you have a clock for me', description: 'What I take, what it costs, and how long you will be without it.', markdown: `I take wall, mantel and longcase clocks, and carriage clocks on a good day. I do not take watches, whose parts are smaller than my patience, nor anything with a battery.

## How it goes

1. You write to [ines@inescalloway.example](mailto:ines@inescalloway.example) with a photograph of the face and one of the back.
2. I look at it for nothing, and tell you what it needs and what that costs. You may say no.
3. It stays with me for six to ten weeks. Two of those it only runs, on my wall, being listened to.

## What it costs

| Work | From |
|---|---:|
| Setting the beat | nothing |
| Cleaning and oiling, eight-day clock | 140 |
| The same, with a strike | 210 |
| A new mainspring | 60 |
| A dial repainted | 320 |

> [!TIP] Before you carry it
> Take the pendulum off, always. A pendulum left on a moving clock breaks the thin spring that it hangs from, and that is a third of the repairs I see.

The work has a year's guarantee, if the clock was not dusted too hard.` },
    },
    footer: { last: 'Written by hand, in all senses. [Write to me](mailto:ines@inescalloway.example) or [follow the feed](/writing/feed.xml).' },
    ...more,
});
