// tips.js — what is said to somebody new, one thing at a time, at the side of the stair,
// until they have done it.
export const TIPS = [
    { says: 'Drag creatures onto the stair: one kind in a row, or one number in different kinds. Three make a set.', done: (s, me, n) => n.laid > 0 },
    { says: 'Sets belong to everybody. Add to them, split them, build others out of them.', done: (s, me, n) => n.laid > 1 || n.turns > 0 },
    { says: 'Each creature acts on the beat of its number. ▲ strikes, ■ guards, ● gives light, ◆ marks for those after it.', done: (s, me, n) => n.turns > 0 },
    { says: 'This is what the keeper will do, and on which beat. It changes as you move your sets.', done: (s, me, n) => n.turns > 1 },
    { says: 'One that fits nowhere: drop it here for another, twice a turn.', done: (s, me, n) => me.swapped || n.turns > 3 },
    { says: 'Or send it out alone: it acts once, on its beat, and then it is gone.', done: (s, me, n) => me.out >= 0 || n.turns > 5 },
];
export const ABOUT = [['Ember', 'strikes for'], ['Tide', 'gives light'], ['Stone', 'guards'], ['Dusk', 'marks']];
