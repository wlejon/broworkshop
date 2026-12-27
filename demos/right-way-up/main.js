// main.js — The Right Way Up: how a cat that is dropped on its back lands on its feet.
import { h } from '/lib/kit/dom.js';
import { setEssay } from '/lib/essay/index.js';
import { createBend, createDrums, createFall, createTwist } from './figures.js';

const fall = createFall(), drums = createDrums(), twisting = createTwist(), bend = createBend(), last = createFall({ way: true });

export const figures = { fall, drums, twisting, bend, last };
export const essay = setEssay({
    host: document.getElementById('page'), lang: 'en-GB', grow: true, lead: 30, noteLead: 20, indent: 26, divide: { itself: 'it-self', falling: 'fall-ing', nothing: 'noth-ing', being: 'being', having: 'having' },
    acts: { fall: () => fall.play(3.6), turn: drums.show, home: drums.home, big: drums.big, reach: twisting.reach, back: twisting.back, once: twisting.once, out: bend.out, round: bend.round, little: bend.little, eight: bend.eight, last: () => last.play(5) },
    blocks: [
        { rows: 6, wide: true, element: () => h('header', null, h('h1', null, 'The Right Way Up'), h('p.under', null, 'How a cat that is dropped on its back lands on its feet, with nothing to push against')) },
        { figure: fall.element, with: [
            { p: 'Drop a cat on its back and it lands on its feet. Everybody knows this, and hardly anybody has seen it, because it is over in a third of a second.[^From half a metre up. Please take the drawing’s word for it, and not a cat’s.] It is worth seeing slowly, for the sake of what is not there. Take hold of the cat and bring it down, or {let it fall|fall}. At the top it lies on its back and is not turning; nobody gave it a spin. At the bottom it is the right way up, and is not turning either. In between it had nothing to hold and nothing to kick but air, and it turned over.' },
            { p: 'That ought to trouble you. A book that is not spinning when it leaves your hand is not spinning when it reaches the floor. A stone does not roll over halfway down to land on its better side. There is a law about this, as strict as any we have, and a cat must keep it like a stone.' },
            { p: 'The cat has kept good minds busy. James Clerk Maxwell, who found out what light is, came back to Cambridge in 1870 to learn what he was remembered for. “There is a tradition in Trinity,” he wrote to his wife, “that when I was here I discovered a method of throwing a cat so as not to light on its feet, and that I used to throw cats out of windows.” He had to explain that “the proper object of research was to find how quick the cat would turn round”, and that two inches above a bed were enough.' },
            { p: 'In 1894 Étienne-Jules Marey, in Paris, had a camera that took many pictures in a second, and pointed it at a falling cat. Some had supposed that the animal cheats, and pushes itself off from the hands that let it go. The pictures said no: it begins without any turn at all. *Nature* printed them, and remarked that the look of offended dignity on the cat’s face at the end “indicates a want of interest in scientific investigation”.' },
        ] },
        { h: 'What the law says' },
        { figure: drums.element, with: [
            { p: 'Here are two drums on a rod, floating, with nothing else to touch. {Turn the near one|turn}, and watch the far one. It goes back. It always goes back, because whatever turned the near drum was braced against the far one. The law does not say that a thing in the air cannot turn. It says that its turnings, all added up, come to nothing.' },
            { p: 'What is added up is not only how far each part goes, but how hard it was to turn. {Make the far drum bigger|big}, and it answers with a small movement to the near one’s large one. That looks like a bargain. But {bring the near drum home|home}, and the far one comes home too, and there you are, just as you were. For a long time this seemed to be the end of the matter. Whatever a cat did with one half of itself it would have to undo with the other.' },
            { p: 'There is a gap in that, about the width of a cat. The drums are as hard to turn on the way back as they were on the way out. A cat need not be.' },
        ] },
        { h: 'Legs in, legs out' },
        { figure: twisting.element, with: [
            { p: 'Anyone who has spun on an office chair knows that with your arms held out you are slow, and with your arms pulled in you are quick. What sticks out is hard to turn. So let the cat {fold its front legs, stretch the hind ones, and twist|reach}. The front half is easy to turn now and goes a long way; the hind half is hard to turn, and goes back only a little.' },
            { p: 'Now it {changes its legs over and untwists|back}. This time it is the hind half that is easy, and it swings round to follow the front, while the front, with its legs out, gives back less than half of what it had. The cat is as straight as when it began, and it is facing another way. At no moment did the turnings add up to anything but nothing. They were only paid out at one rate and paid back at another.' },
            { p: 'This was Marey’s own answer, and it is a true one: you can see cats do it. But it is slow work. A cat’s legs are light. With legs like these {each go|once} is worth forty degrees,[^Here a half with its legs out is 2.6 times as hard to turn as with its legs in, and the twist is a right angle. With a real cat it is less.] so that it would take four or five of them to come from its back to its feet, and it has a third of a second. There must be something else.' },
        ] },
        { h: 'Once round the bend' },
        { figure: bend.element, with: [
            { p: 'In 1969 two engineers, Thomas Kane and M.~P. Scher, worked out something else, and it needs no legs. It needs a back that bends. Bend a thick rope between your two hands and roll it with your fingers. The rope stays bent, and the bend stays where it was; but every side of the rope comes in its turn to the inside of the bend. A cat can do that to itself. It bends toward its belly, then to one side, then over backwards, then to the other side, and is back at its belly, and it has never once been twisted.' },
            { p: 'Under the cat is a map of every way its back can bend. In the middle it is straight. The further out, the more it is bent, and the side you go to is the side it bends to. Put a finger on the map and move it, and the cat goes with you.' },
            { p: 'First {go out and come back the same way|out}. The cat bends and straightens, and lies on its back as before. Now go out, {once round, and home|round}. It has turned over.' },
            { p: 'The law was kept all the way. As the two halves roll, both in the same direction, the whole bent cat has to swing in the other direction to pay for it. But a bent cat is an awkward thing to swing, much harder than its halves are to roll, so it swings back less than they roll. The difference is the cat’s to keep.' },
            { p: 'A {little bend|little} is worth little. With a bend of seventy degrees one round is worth just half a turn, which is what a cat on its back is in need of.[^This cat is simpler than a cat: two stiff halves, each three times as hard to turn end over end as to roll. Real ones bend less backwards than sideways, mix this with their legs, and begin with the head.] Draw any shape you like. It does not matter how fast you go, or where you begin, or how crooked the line is. The cat turns by as much as you have gone round: by the red patch, and by nothing else.[^The rings of the map are spaced so that this is exactly so, as some maps of the world give every country its true size.] Go round the other way and it turns the other way. Go round {two patches in a figure of eight|eight}, one each way, and you have taken a great deal of trouble for nothing.' },
        ] },
        { h: 'Home by another way' },
        { figure: last.element, with: [
            { p: 'So the law and the cat are both right. We had taken the law to say more than it does. The turnings add up to nothing at every moment, and from that it seems to follow that they have come to nothing at the end. It does not follow.' },
            { p: 'You may have done this yourself, in a car. A car cannot go sideways. At no moment, while you park, do its wheels slide toward the kerb. But you go forward turning one way, and back turning the other, and when the wheels are straight again the car is standing a yard to the side of where it was. Nothing went sideways, and yet you are there. The car, like the cat, came back to the shape it had by another way than it left it, and what lies between the two ways is where it has got to.' },
            { p: 'Here is the fall {once more|last}, with its way on the map. The cat leaves the middle, goes round, and comes home, and the patch it has gone round is half a turn. It has pushed against nothing but itself. An astronaut out of reach of every wall can turn to face the door by the same means, more slowly, and has to be taught it.' },
            { p: 'No one has taught the cat. It had its third of a second, it spent it, and here it is on its feet, looking at us as if we had been the ones to do something odd.' },
        ] },
        { rows: 3, element: () => h('div') },
        { small: true, p: 'Maxwell’s letter and the words of *Nature* are quoted from histories of the problem, not from the originals. Kane and Scher’s paper is “A dynamical explanation of the falling cat phenomenon”, *International Journal of Solids and Structures*, 1969. The cats on this page are worked out from it as they move, and none was dropped.' },
        { rows: 3, element: () => h('div') },
    ],
});
