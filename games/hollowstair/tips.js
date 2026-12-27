// tips.js — what is said to somebody new, one thing at a time, at the side of the stair,
// until they have done it.
export const TIPS = [
    { says: 'Drag creatures onto the stair: one kind in a row, or one number in different kinds. Three make a set.', done: (s, me, n) => n.laid > 0 },
    { says: 'Each acts on the beat of its number. ▲ strikes the keeper, ■ guards you on that beat alone, ● gives light, ◆ makes every ▲ after it stronger.', done: (s, me, n) => n.turns > 1 },
    { says: 'On every beat yours act first, then it strikes. Bring it down before the beat it strikes on, and that strike never comes.', done: (s, me, n) => n.turns > 2 },
    { says: 'Sets belong to everybody. Add to them, split them, build others out of them. Lay two that belong together, and whoever has the third gives it to you.', done: (s, me, n) => n.laid > 3 || n.turns > 2 },
    { says: 'Right-click a creature to show it to the others, a set to have a partner add to it, or a column to ask for guard or strikes there. One that somebody needs goes to them with a plain click, any other when you drop it on their name. “Wait” and “Go on” are said with a click too.', done: (s, me, n) => !s.seats.some((p) => p.in && !p.mate && p !== me) || n.shown > 0 || n.turns > 9 },
    { says: 'The signs at the keeper and beside each number are what it will do on that beat. They change as you move your sets.', done: (s, me, n) => n.turns > 3 },
    { says: 'One that fits nowhere: drop it on Swap for another, twice a turn.', done: (s, me, n) => me.swapped || n.turns > 5 },
    { says: 'Or drop it on Send alone: it acts once, on its beat, and then it is gone.', done: (s, me, n) => me.out >= 0 || n.turns > 7 },
];
export const SLEEP = 'These are asleep: they have struck. They still guard and give light, but strike again only when somebody adds to them or makes them into other sets than before.';
export const ABOUT = [['Ember', 'strikes for'], ['Tide', 'gives light'], ['Stone', 'guards'], ['Dusk', 'makes every ▲ after it stronger by']];
